import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { orders, paymentAttempts } from "@/db/schema";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/security";
import {
  appendOrderEvent,
  cancelPendingOrderInTransaction,
  finalizePaymentInTransaction,
  isSettledOrderStatus,
} from "@/lib/order-payment";
import {
  TorobPayError,
  getTorobPayPaymentStatus,
  settleTorobPayPayment,
  verifyTorobPayPayment,
} from "@/lib/torobpay";

type TorobPayCallback = { transactionId: string; state: "OK" | "FAILED"; amount: number };
type PaymentMetadata = { paymentToken?: string; redirectUrl?: string; transactionId?: string; callbackReceivedAt?: string };
type ProviderStatus = { status?: string; amount?: number | string; transactionId?: string };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function baseUrl(): string {
  const explicit = process.env.TOROBPAY_CALLBACK_BASE_URL?.trim();
  if (explicit) return new URL(explicit).origin;
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL) return "https://" + process.env.VERCEL_URL;
  return new URL(process.env.NEXT_PUBLIC_BASE_URL || "https://fatemehbeautyland.ir").origin;
}

function orderSuccess(orderId: string, trackingCode: string) {
  const target = new URL("/order/success", baseUrl());
  target.searchParams.set("id", orderId);
  target.searchParams.set("code", trackingCode);
  return NextResponse.redirect(target, { status: 303 });
}

function orderFailure(reason: string, orderId?: string) {
  const target = new URL("/order/failure", baseUrl());
  target.searchParams.set("reason", reason);
  if (orderId) target.searchParams.set("orderId", orderId);
  return NextResponse.redirect(target, { status: 303 });
}

function parseMetadata(raw: string | null): PaymentMetadata {
  if (!raw) return {};
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    return {
      paymentToken: typeof data.paymentToken === "string" ? data.paymentToken : undefined,
      redirectUrl: typeof data.redirectUrl === "string" ? data.redirectUrl : undefined,
      transactionId: typeof data.transactionId === "string" ? data.transactionId : undefined,
      callbackReceivedAt: typeof data.callbackReceivedAt === "string" ? data.callbackReceivedAt : undefined,
    };
  } catch { return {}; }
}

function providerStatusMatches(
  status: ProviderStatus,
  transactionId: string,
  amount: number,
): boolean {
  return status.transactionId === transactionId && Number(status.amount) === amount;
}

async function getMatchingProviderStatus(paymentToken: string, transactionId: string, amount: number) {
  const status = await getTorobPayPaymentStatus(paymentToken);
  if (!providerStatusMatches(status, transactionId, amount)) {
    throw new TorobPayError("TorobPay status did not match the stored order snapshot", "TOROBPAY_STATUS_MISMATCH");
  }
  return { ...status, status: String(status.status || "").toUpperCase() };
}

async function markUnknown(input: { orderId: string; attemptId: string; authority: string; message: string }) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${input.orderId}))`);
    const [order] = await tx.select({ status: orders.status, paymentAuthority: orders.paymentAuthority })
      .from(orders).where(eq(orders.id, input.orderId)).limit(1);
    const [attempt] = await tx.select({ status: paymentAttempts.status, gatewayMessage: paymentAttempts.gatewayMessage })
      .from(paymentAttempts).where(and(eq(paymentAttempts.id, input.attemptId), eq(paymentAttempts.authority, input.authority))).limit(1);
    if (!order || !attempt || isSettledOrderStatus(order.status) || order.status === "cancelled" || attempt.status === "verified" || attempt.status === "reversed") return;

    let previousMetadata: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(attempt.gatewayMessage || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) previousMetadata = parsed as Record<string, unknown>;
    } catch { /* Preserve no unparseable content; known provider token metadata is JSON. */ }

    await tx.update(paymentAttempts).set({
      status: "unknown",
      gatewayMessage: JSON.stringify({
        ...previousMetadata,
        reconciliationRequired: true,
        lastReconciliationMessage: input.message.slice(0, 700),
        lastReconciliationAt: new Date().toISOString(),
      }),
      lastCheckedAt: new Date(),
      updatedAt: new Date(),
    }).where(and(eq(paymentAttempts.id, input.attemptId), eq(paymentAttempts.authority, input.authority)));
    await appendOrderEvent(tx, {
      orderId: input.orderId,
      actorType: "gateway",
      eventType: "payment.torobpay_verification_unknown",
      summary: "نتیجه تأیید پرداخت ترب‌پی قطعی نشد؛ سفارش برای جلوگیری از پرداخت تکراری در حالت بررسی باقی ماند.",
      metadata: { provider: "torobpay" },
    });
  });
}

async function reconcileDefinitiveRevert(input: {
  orderId: string;
  attemptId: string;
  authority: string;
  transactionId: string;
  amount: number;
  status: ProviderStatus;
}): Promise<boolean> {
  if (
    String(input.status.status || "").toUpperCase() !== "REVERT" ||
    !providerStatusMatches(input.status, input.transactionId, input.amount)
  ) return false;

  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${input.orderId}))`);
    const [current] = await tx.select({
      status: orders.status,
      totalAmount: orders.totalAmount,
      paymentAuthority: orders.paymentAuthority,
    }).from(orders).where(eq(orders.id, input.orderId)).limit(1);
    const [attempt] = await tx.select({ status: paymentAttempts.status, amount: paymentAttempts.amount })
      .from(paymentAttempts).where(and(
        eq(paymentAttempts.id, input.attemptId),
        eq(paymentAttempts.orderId, input.orderId),
        eq(paymentAttempts.authority, input.authority),
      )).limit(1);

    if (!current || !attempt || current.status !== "pending" || current.paymentAuthority !== input.authority ||
      current.totalAmount !== input.amount || attempt.amount !== input.amount ||
      ["verified", "reversed"].includes(attempt.status)) return false;

    const cancelled = await cancelPendingOrderInTransaction(tx, input.orderId, {
      actorType: "system",
      expectedAuthority: input.authority,
      summary: "ترب‌پی وضعیت REVERT را برای همین شناسه تراکنش و مبلغ تأیید کرد؛ سفارش و منابع رزروشده آزاد شدند.",
    });
    if (!cancelled) return false;

    await tx.update(paymentAttempts).set({
      status: "reversed",
      refId: input.transactionId,
      gatewayCode: 0,
      gatewayMessage: JSON.stringify({ providerStatus: "REVERT", transactionId: input.transactionId, amount: input.amount }),
      lastCheckedAt: new Date(),
      updatedAt: new Date(),
    }).where(and(eq(paymentAttempts.id, input.attemptId), eq(paymentAttempts.authority, input.authority)));

    await appendOrderEvent(tx, {
      orderId: input.orderId,
      actorType: "gateway",
      eventType: "payment.torobpay_reverted",
      fromStatus: "pending",
      toStatus: "cancelled",
      summary: "نتیجه ناموفق ترب‌پی از طریق استعلام سروربه‌سرور REVERT تأیید شد.",
      metadata: { provider: "torobpay", transactionId: input.transactionId, amount: input.amount },
    });
    return true;
  });
}

async function parseCallback(req: Request): Promise<TorobPayCallback | null> {
  const contentType = req.headers.get("content-type")?.toLowerCase() || "";
  let values: Record<string, unknown> = {};

  if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    form?.forEach((value, key) => { if (typeof value === "string") values[key] = value; });
  } else if (contentType.includes("application/json")) {
    const body = await req.json().catch(() => null);
    if (body && typeof body === "object" && !Array.isArray(body)) values = body as Record<string, unknown>;
  } else {
    const raw = await req.text().catch(() => "");
    try { values = JSON.parse(raw) as Record<string, unknown>; }
    catch { new URLSearchParams(raw).forEach((value, key) => { values[key] = value; }); }
  }

  const transactionId = typeof values.transactionId === "string" ? values.transactionId.trim() : "";
  const state = typeof values.state === "string" ? values.state.trim().toUpperCase() : "";
  const rawAmount = values.amount;
  const amount = typeof rawAmount === "number" ? rawAmount : Number(typeof rawAmount === "string" ? rawAmount.trim() : NaN);

  if (!UUID_PATTERN.test(transactionId) || !["OK", "FAILED"].includes(state) || !Number.isSafeInteger(amount) || amount <= 0) return null;
  return { transactionId, state: state as "OK" | "FAILED", amount };
}

async function handleCallback(req: Request) {
  const callback = await parseCallback(req);
  if (!callback) return orderFailure("missing_params");

  const ip = getClientIp(req);
  const limit = await rateLimit("torobpay-callback:" + ip + ":" + callback.transactionId, { failClosedOnStoreError: true });
  if (limit.unavailable || !limit.success) return orderFailure("server_error");

  const [attempt] = await db.select({
    id: paymentAttempts.id,
    orderId: paymentAttempts.orderId,
    provider: paymentAttempts.provider,
    amount: paymentAttempts.amount,
    status: paymentAttempts.status,
    authority: paymentAttempts.authority,
    gatewayMessage: paymentAttempts.gatewayMessage,
    lastCheckedAt: paymentAttempts.lastCheckedAt,
  }).from(paymentAttempts).where(and(
    eq(paymentAttempts.requestKey, callback.transactionId),
    eq(paymentAttempts.provider, "torobpay"),
  )).limit(1);

  if (!attempt?.authority || !attempt.authority.startsWith("torobpay:")) return orderFailure("order_not_found");

  const [order] = await db.select({
    id: orders.id,
    status: orders.status,
    totalAmount: orders.totalAmount,
    trackingCode: orders.trackingCode,
    paymentAuthority: orders.paymentAuthority,
  }).from(orders).where(eq(orders.id, attempt.orderId)).limit(1);
  if (!order) return orderFailure("order_not_found");

  if (isSettledOrderStatus(order.status) && order.paymentAuthority === attempt.authority) return orderSuccess(order.id, order.trackingCode);
  if (order.status === "cancelled" && attempt.status === "reversed") return orderFailure("payment_failed", order.id);
  if (order.status !== "pending" || order.paymentAuthority !== attempt.authority || attempt.amount !== order.totalAmount || callback.amount !== order.totalAmount) {
    await markUnknown({ orderId: order.id, attemptId: attempt.id, authority: attempt.authority, message: "TorobPay callback did not match the stored order snapshot." });
    return orderFailure("security_error", order.id);
  }

  const metadata = parseMetadata(attempt.gatewayMessage);
  if (!metadata.paymentToken || metadata.transactionId !== callback.transactionId) {
    await markUnknown({ orderId: order.id, attemptId: attempt.id, authority: attempt.authority, message: "TorobPay payment token metadata is missing or does not match the callback transaction." });
    return orderFailure("verify_failed", order.id);
  }

  if (callback.state === "FAILED") {
    let failureStatus: ProviderStatus;
    try {
      failureStatus = await getMatchingProviderStatus(metadata.paymentToken, callback.transactionId, order.totalAmount);
    } catch (error) {
      await markUnknown({
        orderId: order.id,
        attemptId: attempt.id,
        authority: attempt.authority,
        message: error instanceof TorobPayError ? error.code || error.message : "TOROBPAY_FAILURE_RECONCILIATION_UNEXPECTED",
      });
      return orderFailure("payment_processing", order.id);
    }

    if (failureStatus.status === "REVERT") {
      const cancelled = await reconcileDefinitiveRevert({
        orderId: order.id,
        attemptId: attempt.id,
        authority: attempt.authority,
        transactionId: callback.transactionId,
        amount: callback.amount,
        status: failureStatus,
      });
      if (cancelled) return orderFailure("payment_failed", order.id);
      await markUnknown({
        orderId: order.id,
        attemptId: attempt.id,
        authority: attempt.authority,
        message: "TorobPay reported REVERT, but the local order could not be safely cancelled.",
      });
      return orderFailure("payment_processing", order.id);
    }

    if (failureStatus.status !== "SETTLE") {
      await markUnknown({
        orderId: order.id,
        attemptId: attempt.id,
        authority: attempt.authority,
        message: `TorobPay FAILURE callback; provider status is ${failureStatus.status || "UNKNOWN"}, not a definitive REVERT or SETTLE.`,
      });
      return orderFailure("payment_processing", order.id);
    }
    // The provider's matching SETTLE status is authoritative even if a stale
    // or contradictory FAILURE callback arrives. Continue through normal
    // local finalization rather than leaving a paid transaction unresolved.
  }

  // Claim the callback to avoid concurrent verify/settle calls. A stale claim
  // can be retried after two minutes if the server terminated mid-processing.
  const claim = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${order.id}))`);
    const [current] = await tx.select({ status: orders.status, paymentAuthority: orders.paymentAuthority, totalAmount: orders.totalAmount })
      .from(orders).where(eq(orders.id, order.id)).limit(1);
    const [currentAttempt] = await tx.select({ status: paymentAttempts.status, lastCheckedAt: paymentAttempts.lastCheckedAt })
      .from(paymentAttempts).where(eq(paymentAttempts.id, attempt.id)).limit(1);
    if (!current || !currentAttempt) return "conflict" as const;
    if (isSettledOrderStatus(current.status) && current.paymentAuthority === attempt.authority) return "paid" as const;
    if (current.status !== "pending" || current.paymentAuthority !== attempt.authority || current.totalAmount !== callback.amount) return "conflict" as const;
    const stale = currentAttempt.status === "in_bank" && currentAttempt.lastCheckedAt && Date.now() - currentAttempt.lastCheckedAt.getTime() > 120_000;
    if (currentAttempt.status === "in_bank" && !stale) return "busy" as const;
    if (!["awaiting_customer", "unknown", "requesting", "in_bank"].includes(currentAttempt.status)) return "conflict" as const;
    await tx.update(paymentAttempts).set({
      status: "in_bank",
      gatewayMessage: JSON.stringify({ ...metadata, callbackReceivedAt: new Date().toISOString() }),
      lastCheckedAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(paymentAttempts.id, attempt.id));
    return "claimed" as const;
  });

  if (claim === "paid") return orderSuccess(order.id, order.trackingCode);
  if (claim === "busy") return orderFailure("payment_processing", order.id);
  if (claim !== "claimed") return orderFailure("verification_conflict", order.id);

  let finalized = false;
  try {
    // Status is authoritative for recovery when a previous callback completed
    // Verify/Settle but the local transaction did not finish.
    let providerStatus = await getMatchingProviderStatus(metadata.paymentToken, callback.transactionId, order.totalAmount);

    if (providerStatus.status === "PENDING") {
      const verified = await verifyTorobPayPayment(metadata.paymentToken);
      if (verified.transactionId !== callback.transactionId) {
        throw new TorobPayError("TorobPay verify transactionId did not match", "TOROBPAY_VERIFY_MISMATCH");
      }
      providerStatus = await getMatchingProviderStatus(metadata.paymentToken, callback.transactionId, order.totalAmount);
    }

    if (providerStatus.status === "VERIFY") {
      const settled = await settleTorobPayPayment(metadata.paymentToken);
      if (typeof settled.transactionId === "string" && settled.transactionId !== callback.transactionId) {
        throw new TorobPayError("TorobPay settle transactionId did not match", "TOROBPAY_SETTLE_MISMATCH");
      }
      providerStatus = await getMatchingProviderStatus(metadata.paymentToken, callback.transactionId, order.totalAmount);
    }

    if (providerStatus.status === "REVERT") {
      const cancelled = await reconcileDefinitiveRevert({
        orderId: order.id,
        attemptId: attempt.id,
        authority: attempt.authority,
        transactionId: callback.transactionId,
        amount: callback.amount,
        status: providerStatus,
      });
      if (cancelled) return orderFailure("payment_failed", order.id);
      throw new TorobPayError("TorobPay reported REVERT but the local order could not be safely cancelled", "TOROBPAY_REVERT_CONFLICT");
    }

    if (providerStatus.status !== "SETTLE") {
      throw new TorobPayError(`TorobPay provider status is ${providerStatus.status || "UNKNOWN"}, expected SETTLE`, "TOROBPAY_NOT_SETTLED");
    }

    finalized = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${order.id}))`);
      const [current] = await tx.select({ status: orders.status, totalAmount: orders.totalAmount, paymentAuthority: orders.paymentAuthority })
        .from(orders).where(eq(orders.id, order.id)).limit(1);
      if (!current) return false;
      if (isSettledOrderStatus(current.status)) return current.paymentAuthority === attempt.authority;
      if (current.status !== "pending" || current.paymentAuthority !== attempt.authority || current.totalAmount !== callback.amount) return false;

      const settled = await finalizePaymentInTransaction(tx, order.id, attempt.authority!, callback.transactionId, "gateway");
      if (!settled) return false;

      await tx.update(paymentAttempts).set({
        status: "verified",
        refId: callback.transactionId,
        gatewayCode: 100,
        verifiedAt: new Date(),
        lastCheckedAt: new Date(),
        updatedAt: new Date(),
        gatewayMessage: JSON.stringify({ transactionId: callback.transactionId, providerStatus: "SETTLE", verification: "verified", settlement: "settled" }),
      }).where(and(eq(paymentAttempts.id, attempt.id), eq(paymentAttempts.authority, attempt.authority!)));

      await appendOrderEvent(tx, {
        orderId: order.id,
        actorType: "gateway",
        eventType: "payment.torobpay_verified",
        fromStatus: "pending",
        toStatus: "paid",
        summary: "پرداخت اعتباری ترب‌پی پس از Verify و تأیید وضعیت SETTLE سمت سرور نهایی شد.",
        metadata: { provider: "torobpay", transactionId: callback.transactionId, amount: callback.amount },
      });
      return true;
    });
  } catch (error) {
    await markUnknown({
      orderId: order.id,
      attemptId: attempt.id,
      authority: attempt.authority,
      message: error instanceof TorobPayError ? error.code || error.message : "TOROBPAY_VERIFY_SETTLE_UNEXPECTED",
    });
    return orderFailure("verify_failed", order.id);
  }

  if (!finalized) {
    await markUnknown({ orderId: order.id, attemptId: attempt.id, authority: attempt.authority, message: "Verified and settled payment could not be finalized against the current order state." });
    return orderFailure("verification_conflict", order.id);
  }
  return orderSuccess(order.id, order.trackingCode);
}

export async function POST(req: Request) {
  try {
    return await handleCallback(req);
  } catch (error) {
    console.error("[TorobPay Callback POST]", error instanceof TorobPayError ? error.code || "TOROBPAY_ERROR" : "Unexpected error");
    return orderFailure("server_error");
  }
}
