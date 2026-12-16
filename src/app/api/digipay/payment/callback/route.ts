import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { orders, paymentAttempts } from "@/db/schema";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/security";
import {
  appendOrderEvent,
  finalizePaymentInTransaction,
  isSettledOrderStatus,
} from "@/lib/order-payment";
import {
  DigipayError,
  expectedDigipayPaymentGateway,
  verifyDigipayPurchase,
  type DigipayPurchaseType,
} from "@/lib/digipay";

type CallbackValues = {
  amount: number;
  providerId: string;
  trackingCode: string | null;
  result: string;
  type: DigipayPurchaseType;
};

const ALLOWED_TYPES = new Set<number>([5, 11, 13, 24]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function baseUrl(): string {
  if (process.env.DIGIPAY_CALLBACK_BASE_URL?.trim()) {
    return new URL(process.env.DIGIPAY_CALLBACK_BASE_URL).origin;
  }
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL) {
    return "https://" + process.env.VERCEL_URL;
  }
  return new URL(process.env.NEXT_PUBLIC_BASE_URL || "https://fatemehbeautyland.ir").origin;
}

function orderSuccess(orderId: string, orderTrackingCode: string) {
  const target = new URL("/order/success", baseUrl());
  target.searchParams.set("id", orderId);
  target.searchParams.set("code", orderTrackingCode);
  return NextResponse.redirect(target, { status: 303 });
}

function orderFailure(reason: string, orderId?: string) {
  const target = new URL("/order/failure", baseUrl());
  target.searchParams.set("reason", reason);
  if (orderId) target.searchParams.set("orderId", orderId);
  return NextResponse.redirect(target, { status: 303 });
}

function onlyText(value: FormDataEntryValue | string | null): string {
  return typeof value === "string" ? value.trim() : "";
}

async function parseCallback(req: Request): Promise<CallbackValues | null> {
  const url = new URL(req.url);
  const values = new Map<string, string>();

  if (req.method === "GET") {
    url.searchParams.forEach((value, key) => values.set(key, value));
  } else {
    const contentType = req.headers.get("content-type")?.toLowerCase() || "";
    if (contentType.includes("application/json")) {
      const body = await req.json().catch(() => null);
      if (body && typeof body === "object" && !Array.isArray(body)) {
        for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
          if (typeof value === "string" || typeof value === "number") values.set(key, String(value));
        }
      }
    } else if (contentType.includes("multipart/form-data") || contentType.includes("application/x-www-form-urlencoded")) {
      const form = await req.formData().catch(() => null);
      form?.forEach((value, key) => {
        if (typeof value === "string") values.set(key, value);
      });
    } else {
      const raw = await req.text().catch(() => "");
      try {
        const body = JSON.parse(raw) as Record<string, unknown>;
        for (const [key, value] of Object.entries(body)) {
          if (typeof value === "string" || typeof value === "number") values.set(key, String(value));
        }
      } catch {
        new URLSearchParams(raw).forEach((value, key) => values.set(key, value));
      }
    }
    url.searchParams.forEach((value, key) => {
      if (!values.has(key)) values.set(key, value);
    });
  }

  const amount = Number(values.get("amount"));
  const type = Number(values.get("type"));
  const providerId = onlyText(values.get("providerId") ?? null);
  const trackingCode = onlyText(values.get("trackingCode") ?? null) || null;
  const result = onlyText(values.get("result") ?? null).toUpperCase();

  if (
    !Number.isSafeInteger(amount)
    || amount <= 0
    || !UUID_PATTERN.test(providerId)
    || !ALLOWED_TYPES.has(type)
    || !["SUCCESS", "FAILURE"].includes(result)
  ) {
    return null;
  }

  return {
    amount,
    providerId,
    trackingCode,
    result,
    type: type as DigipayPurchaseType,
  };
}

async function markUnknown(input: {
  orderId: string;
  attemptId: string;
  authority: string;
  message: string;
  type: number;
  trackingCode: string | null;
}) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${input.orderId}))`);
    await tx.update(paymentAttempts).set({
      status: "unknown",
      refId: input.trackingCode,
      gatewayCode: input.type,
      gatewayMessage: input.message.slice(0, 1000),
      lastCheckedAt: new Date(),
      updatedAt: new Date(),
    }).where(and(
      eq(paymentAttempts.id, input.attemptId),
      eq(paymentAttempts.authority, input.authority),
    ));
    await appendOrderEvent(tx, {
      orderId: input.orderId,
      actorType: "gateway",
      eventType: "payment.digipay_verification_unknown",
      summary: "نتیجه تأیید پرداخت دیجی‌پی قطعی نشد؛ وضعیت سفارش برای جلوگیری از پرداخت تکراری در حالت بررسی باقی ماند.",
      metadata: {
        provider: "digipay",
        purchaseType: input.type,
        hasTrackingCode: Boolean(input.trackingCode),
      },
    });
  });
}

async function handleEmptyGetCallback(providerId: string, req: Request) {
  if (!UUID_PATTERN.test(providerId)) return orderFailure("missing_params");

  const ip = getClientIp(req);
  const limit = await rateLimit(
    "digipay-empty-callback:" + ip + ":" + providerId,
    { failClosedOnStoreError: true },
  );
  if (limit.unavailable || !limit.success) return orderFailure("server_error");

  const [lookup] = await db.select({ orderId: paymentAttempts.orderId })
    .from(paymentAttempts).where(and(
      eq(paymentAttempts.requestKey, providerId),
      eq(paymentAttempts.provider, "digipay"),
    )).limit(1);
  if (!lookup?.orderId) return orderFailure("order_not_found");

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${lookup.orderId}))`);
    const [attempt] = await tx.select({
      id: paymentAttempts.id,
      orderId: paymentAttempts.orderId,
      status: paymentAttempts.status,
      authority: paymentAttempts.authority,
      gatewayMessage: paymentAttempts.gatewayMessage,
    }).from(paymentAttempts).where(and(
      eq(paymentAttempts.requestKey, providerId),
      eq(paymentAttempts.provider, "digipay"),
      eq(paymentAttempts.orderId, lookup.orderId),
    )).limit(1);

    if (!attempt?.authority || !attempt.authority.startsWith("digipay:")) {
      return { kind: "missing" as const };
    }

    const [order] = await tx.select({
      id: orders.id,
      status: orders.status,
      trackingCode: orders.trackingCode,
      paymentAuthority: orders.paymentAuthority,
    }).from(orders).where(eq(orders.id, attempt.orderId)).limit(1);

    if (!order) return { kind: "missing" as const };
    if (isSettledOrderStatus(order.status) && order.paymentAuthority === attempt.authority) {
      return { kind: "paid" as const, orderId: order.id, trackingCode: order.trackingCode };
    }
    if (order.status !== "pending" || order.paymentAuthority !== attempt.authority) {
      return { kind: "conflict" as const, orderId: order.id };
    }

    // An empty GET is a cancellation/exit signal, not proof of failure or payment.
    // Keep the order authority reserved and mark the attempt for reconciliation.
    if (attempt.status !== "unknown") {
      const previous = (() => {
        try {
          const parsed = JSON.parse(attempt.gatewayMessage || "{}");
          return parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? parsed as Record<string, unknown>
            : {};
        } catch {
          return {};
        }
      })();
      await tx.update(paymentAttempts).set({
        status: "unknown",
        gatewayMessage: JSON.stringify({
          ...previous,
          callbackOutcome: "EMPTY_GET",
          callbackReceivedAt: new Date().toISOString(),
          reconciliationRequired: true,
        }),
        lastCheckedAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(paymentAttempts.id, attempt.id));
      await appendOrderEvent(tx, {
        orderId: order.id,
        actorType: "gateway",
        eventType: "payment.digipay_callback_empty",
        summary: "بازگشت خالی از دیجی‌پی دریافت شد؛ وضعیت پرداخت برای تطبیق نگه داشته شد و سفارش آزاد نشد.",
        metadata: { provider: "digipay", providerId },
      });
    }

    return { kind: "pending" as const, orderId: order.id };
  });

  if (result.kind === "paid") return orderSuccess(result.orderId, result.trackingCode);
  if (result.kind === "missing") return orderFailure("order_not_found");
  if (result.kind === "conflict") return orderFailure("security_error", result.orderId);
  return orderFailure("payment_processing", result.orderId);
}

async function handleCallback(req: Request) {
  const requestUrl = new URL(req.url);
  if (
    req.method === "GET"
    && requestUrl.searchParams.has("providerId")
    && !requestUrl.searchParams.has("amount")
    && !requestUrl.searchParams.has("type")
    && !requestUrl.searchParams.has("trackingCode")
  ) {
    return handleEmptyGetCallback(requestUrl.searchParams.get("providerId") || "", req);
  }

  let callback: CallbackValues | null;
  try {
    callback = await parseCallback(req);
  } catch {
    return orderFailure("missing_params");
  }
  if (!callback) return orderFailure("missing_params");

  const ip = getClientIp(req);
  const limit = await rateLimit(
    "digipay-callback:" + ip + ":" + callback.providerId,
    { failClosedOnStoreError: true },
  );
  if (limit.unavailable || !limit.success) {
    return orderFailure("server_error");
  }

  const [attempt] = await db.select({
    id: paymentAttempts.id,
    orderId: paymentAttempts.orderId,
    provider: paymentAttempts.provider,
    amount: paymentAttempts.amount,
    status: paymentAttempts.status,
    authority: paymentAttempts.authority,
    gatewayMessage: paymentAttempts.gatewayMessage,
  }).from(paymentAttempts)
    .where(and(
      eq(paymentAttempts.requestKey, callback.providerId),
      eq(paymentAttempts.provider, "digipay"),
    ))
    .limit(1);

  if (!attempt || !attempt.authority || !attempt.authority.startsWith("digipay:")) {
    return orderFailure("order_not_found");
  }

  const [order] = await db.select({
    id: orders.id,
    status: orders.status,
    totalAmount: orders.totalAmount,
    trackingCode: orders.trackingCode,
    paymentAuthority: orders.paymentAuthority,
  }).from(orders).where(eq(orders.id, attempt.orderId)).limit(1);

  if (!order) return orderFailure("order_not_found");

  if (isSettledOrderStatus(order.status) && order.paymentAuthority === attempt.authority) {
    return orderSuccess(order.id, order.trackingCode);
  }

  if (
    order.status !== "pending"
    || order.paymentAuthority !== attempt.authority
    || attempt.amount !== order.totalAmount
    || callback.amount !== order.totalAmount
  ) {
    return orderFailure("security_error", order.id);
  }

  if (callback.result === "FAILURE") {
    // The callback alone is not authoritative enough to release an order
    // for a second payment. Keep the reservation until it is reconciled.
    await markUnknown({
      orderId: order.id,
      attemptId: attempt.id,
      authority: attempt.authority,
      message: "Digipay sent FAILURE callback; awaiting reconciliation before releasing the order.",
      type: callback.type,
      trackingCode: callback.trackingCode,
    });
    return orderFailure("payment_processing", order.id);
  }

  if (!callback.trackingCode) {
    await markUnknown({
      orderId: order.id,
      attemptId: attempt.id,
      authority: attempt.authority,
      message: "Digipay SUCCESS callback did not include trackingCode.",
      type: callback.type,
      trackingCode: null,
    });
    return orderFailure("verify_failed", order.id);
  }

  let verified: Awaited<ReturnType<typeof verifyDigipayPurchase>>;
  try {
    verified = await verifyDigipayPurchase({
      trackingCode: callback.trackingCode,
      providerId: callback.providerId,
      type: callback.type,
    });
  } catch (error) {
    await markUnknown({
      orderId: order.id,
      attemptId: attempt.id,
      authority: attempt.authority,
      message: error instanceof DigipayError ? error.code : "DIGIPAY_VERIFY_UNEXPECTED",
      type: callback.type,
      trackingCode: callback.trackingCode,
    });
    return orderFailure("verify_failed", order.id);
  }

  const verifiedAmount = Number(verified.amount);
  const verifiedPaymentGateway = Number(verified.paymentGateway);
  const expectedGateway = expectedDigipayPaymentGateway(callback.type);
  const gatewayMatches = expectedGateway === undefined
    || verifiedPaymentGateway === expectedGateway;
  const verificationMatches =
    verified.result?.status === 0
    && verified.providerId === callback.providerId
    && verified.trackingCode === callback.trackingCode
    && Number.isSafeInteger(verifiedAmount)
    && verifiedAmount === order.totalAmount
    && gatewayMatches;

  if (!verificationMatches) {
    await markUnknown({
      orderId: order.id,
      attemptId: attempt.id,
      authority: attempt.authority,
      message: "Digipay verify response did not match the stored order snapshot.",
      type: callback.type,
      trackingCode: callback.trackingCode,
    });
    return orderFailure("verify_failed", order.id);
  }

  const finalized = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${order.id}))`);
    const [current] = await tx.select({
      status: orders.status,
      totalAmount: orders.totalAmount,
      paymentAuthority: orders.paymentAuthority,
    }).from(orders).where(eq(orders.id, order.id)).limit(1);

    if (!current) return false;
    if (isSettledOrderStatus(current.status)) return current.paymentAuthority === attempt.authority;
    if (
      current.status !== "pending"
      || current.paymentAuthority !== attempt.authority
      || current.totalAmount !== callback.amount
    ) {
      return false;
    }

    await tx.update(paymentAttempts).set({
      gatewayMessage: JSON.stringify({
        purchaseType: callback.type,
        paymentGateway: verified.paymentGateway ?? null,
      }),
      lastCheckedAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(paymentAttempts.id, attempt.id));

    const settled = await finalizePaymentInTransaction(
      tx,
      order.id,
      attempt.authority!,
      callback.trackingCode,
      "gateway",
    );
    if (!settled) return false;

    await tx.update(paymentAttempts).set({
      status: "verified",
      refId: callback.trackingCode,
      gatewayCode: callback.type,
      verifiedAt: new Date(),
      lastCheckedAt: new Date(),
      updatedAt: new Date(),
      gatewayMessage: JSON.stringify({
        purchaseType: callback.type,
        paymentGateway: verified.paymentGateway ?? null,
      }),
    }).where(and(
      eq(paymentAttempts.id, attempt.id),
      eq(paymentAttempts.authority, attempt.authority!),
    ));

    await appendOrderEvent(tx, {
      orderId: order.id,
      actorType: "gateway",
      eventType: "payment.digipay_verified",
      fromStatus: "pending",
      toStatus: "paid",
      summary: "پرداخت UPG دیجی‌پی پس از تأیید سروربه‌سرور نهایی شد.",
      metadata: {
        provider: "digipay",
        purchaseType: callback.type,
        paymentGateway: verified.paymentGateway ?? null,
      },
    });
    return true;
  });

  if (!finalized) return orderFailure("verification_conflict", order.id);
  return orderSuccess(order.id, order.trackingCode);
}

export async function GET(req: Request) {
  try {
    return await handleCallback(req);
  } catch (error) {
    console.error("[Digipay Callback GET]", error instanceof DigipayError ? error.code : "Unexpected error");
    return orderFailure("server_error");
  }
}

export async function POST(req: Request) {
  try {
    return await handleCallback(req);
  } catch (error) {
    console.error("[Digipay Callback POST]", error instanceof DigipayError ? error.code : "Unexpected error");
    return orderFailure("server_error");
  }
}
