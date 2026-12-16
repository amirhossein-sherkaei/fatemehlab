import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  categories,
  orderItems,
  orders,
  paymentAttempts,
  products,
  productVariants,
} from "@/db/schema";
import { db } from "@/lib/db";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp, rejectCsrf, validateOrigin } from "@/lib/security";
import {
  appendOrderEvent,
  isSettledOrderStatus,
  isUnresolvedPaymentAttempt,
} from "@/lib/order-payment";
import {
  buildDigipayBasketItems,
  createDigipayTicket,
  DigipayError,
  isDigipayBasketConfigured,
  isDigipayCredentialsConfigured,
  isDigipayPaymentsEnabled,
  type DigipayBasketLineInput,
} from "@/lib/digipay";

const bodySchema = z.object({ orderId: z.string().uuid() });
const AUTHORITY_PREFIX = "digipay:";

type Reservation =
  | { kind: "paid"; orderId: string; trackingCode: string }
  | { kind: "existing"; orderId: string; trackingCode: string; redirectUrl: string }
  | { kind: "create"; orderId: string; trackingCode: string; amount: number; phone: string; providerId: string; authority: string; attemptId: string }
  | { kind: "blocked"; status: number; uncertain: boolean; message: string };

function parseTicketMetadata(raw: string | null): { ticket?: string; redirectUrl?: string } {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    return {
      ticket: typeof value.ticket === "string" ? value.ticket : undefined,
      redirectUrl: typeof value.redirectUrl === "string" ? value.redirectUrl : undefined,
    };
  } catch {
    return {};
  }
}

function normalizeIranMobile(value: string): string {
  const digits = value
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/\D/g, "");
  if (/^09\d{9}$/.test(digits)) return digits;
  if (/^989\d{9}$/.test(digits)) return "0" + digits.slice(2);
  if (/^9\d{9}$/.test(digits)) return "0" + digits;
  return "";
}

function callbackBaseUrl(): string {
  const explicitlyConfigured = process.env.DIGIPAY_CALLBACK_BASE_URL?.trim();
  if (explicitlyConfigured) return new URL(explicitlyConfigured).origin;
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL) {
    return "https://" + process.env.VERCEL_URL;
  }
  return new URL(process.env.NEXT_PUBLIC_BASE_URL || "https://fatemehbeautyland.ir").origin;
}

async function getBasketLines(orderId: string): Promise<DigipayBasketLineInput[]> {
  const rows = await db.select({
    productId: orderItems.productId,
    quantity: orderItems.quantity,
    lineSku: orderItems.variantSku,
    productSku: products.sku,
    brand: products.brand,
    categorySlug: categories.slug,
    liveVariantSku: productVariants.sku,
  })
    .from(orderItems)
    .leftJoin(products, eq(orderItems.productId, products.id))
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(productVariants, eq(orderItems.productVariantId, productVariants.id))
    .where(eq(orderItems.orderId, orderId));

  if (!rows.length) {
    throw new DigipayError("سبد سفارش برای ساخت تیکت دیجی‌پی خالی است.", {
      code: "DIGIPAY_BASKET_EMPTY",
    });
  }

  return rows.map((row) => ({
    productCode: row.lineSku || row.liveVariantSku || row.productSku || "",
    brandKey: row.brand,
    categoryKey: row.categorySlug,
    count: row.quantity,
  }));
}

async function reserveOrInspect(orderId: string, customerId: string): Promise<Reservation> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${orderId}))`);

    const [order] = await tx.select({
      id: orders.id,
      customerId: orders.customerId,
      status: orders.status,
      totalAmount: orders.totalAmount,
      trackingCode: orders.trackingCode,
      paymentAuthority: orders.paymentAuthority,
      phone: orders.phone,
    }).from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
      .limit(1);

    if (!order) {
      return { kind: "blocked", status: 404, uncertain: false, message: "سفارش موردنظر پیدا نشد." };
    }
    if (isSettledOrderStatus(order.status)) {
      return { kind: "paid", orderId: order.id, trackingCode: order.trackingCode };
    }
    if (order.status !== "pending") {
      return { kind: "blocked", status: 409, uncertain: false, message: "وضعیت فعلی سفارش اجازه پرداخت نمی‌دهد." };
    }
    if (!Number.isSafeInteger(order.totalAmount) || order.totalAmount <= 0) {
      return { kind: "blocked", status: 409, uncertain: false, message: "مبلغ سفارش برای پرداخت دیجی‌پی معتبر نیست." };
    }

    if (order.paymentAuthority) {
      const [activeAttempt] = await tx.select({
        id: paymentAttempts.id,
        provider: paymentAttempts.provider,
        status: paymentAttempts.status,
        gatewayMessage: paymentAttempts.gatewayMessage,
      }).from(paymentAttempts)
        .where(and(
          eq(paymentAttempts.orderId, order.id),
          eq(paymentAttempts.authority, order.paymentAuthority),
        ))
        .limit(1);

      if (activeAttempt?.provider === "digipay" && activeAttempt.status === "awaiting_customer") {
        const saved = parseTicketMetadata(activeAttempt.gatewayMessage);
        if (saved.redirectUrl) {
          return {
            kind: "existing",
            orderId: order.id,
            trackingCode: order.trackingCode,
            redirectUrl: saved.redirectUrl,
          };
        }
      }

      return {
        kind: "blocked",
        status: 409,
        uncertain: true,
        message: "برای این سفارش یک تلاش پرداخت فعال یا تعیین‌تکلیف‌نشده وجود دارد. برای جلوگیری از پرداخت تکراری، ابتدا وضعیت همان پرداخت باید بررسی شود.",
      };
    }

    const [latest] = await tx.select({
      id: paymentAttempts.id,
      attemptNumber: paymentAttempts.attemptNumber,
      provider: paymentAttempts.provider,
      status: paymentAttempts.status,
    }).from(paymentAttempts)
      .where(eq(paymentAttempts.orderId, order.id))
      .orderBy(desc(paymentAttempts.attemptNumber))
      .limit(1);

    if (latest && isUnresolvedPaymentAttempt(latest.status)) {
      return {
        kind: "blocked",
        status: 409,
        uncertain: true,
        message: latest.provider === "zibal"
          ? "برای این سفارش یک تلاش پرداخت زیبال هنوز تعیین‌تکلیف نشده است. ابتدا وضعیت همان تراکنش را بررسی کنید."
          : "یک تلاش پرداخت قبلی هنوز تعیین‌تکلیف نشده است؛ پرداخت تازه ساخته نشد.",
      };
    }

    const attemptNumber = (latest?.attemptNumber ?? 0) + 1;
    const providerId = randomUUID();
    const authority = AUTHORITY_PREFIX + providerId;
    const [attempt] = await tx.insert(paymentAttempts).values({
      orderId: order.id,
      requestKey: providerId,
      attemptNumber,
      provider: "digipay",
      amount: order.totalAmount,
      status: "requesting",
      authority,
      requestedAt: new Date(),
      updatedAt: new Date(),
    }).returning({
      id: paymentAttempts.id,
      requestKey: paymentAttempts.requestKey,
    });

    const [reserved] = await tx.update(orders).set({ paymentAuthority: authority })
      .where(and(eq(orders.id, order.id), eq(orders.status, "pending"), sql`${orders.paymentAuthority} IS NULL`))
      .returning({ id: orders.id });
    if (!reserved) {
      await tx.update(paymentAttempts).set({
        status: "failed",
        gatewayMessage: "Payment authority reservation conflict.",
        updatedAt: new Date(),
      }).where(eq(paymentAttempts.id, attempt.id));
      return {
        kind: "blocked",
        status: 409,
        uncertain: false,
        message: "وضعیت سفارش هم‌زمان تغییر کرد؛ صفحه را تازه‌سازی و وضعیت سفارش را بررسی کنید.",
      };
    }

    await appendOrderEvent(tx, {
      orderId: order.id,
      actorType: "customer",
      actorId: customerId,
      eventType: "payment.digipay_request_started",
      summary: "درخواست ایجاد تیکت پرداخت یکپارچه دیجی‌پی ثبت شد.",
      metadata: {
        provider: "digipay",
        attemptNumber,
        amount: order.totalAmount,
      },
    });

    return {
      kind: "create",
      orderId: order.id,
      trackingCode: order.trackingCode,
      amount: order.totalAmount,
      phone: order.phone,
      providerId: attempt.requestKey,
      authority,
      attemptId: attempt.id,
    };
  });
}

async function settleTicketFailure(
  reservation: Extract<Reservation, { kind: "create" }>,
  options: { status: "failed" | "unknown"; message: string; releaseAuthority: boolean },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${reservation.orderId}))`);
    await tx.update(paymentAttempts).set({
      status: options.status,
      gatewayMessage: options.message.slice(0, 1000),
      lastCheckedAt: new Date(),
      updatedAt: new Date(),
    }).where(and(
      eq(paymentAttempts.id, reservation.attemptId),
      eq(paymentAttempts.orderId, reservation.orderId),
      eq(paymentAttempts.authority, reservation.authority),
    ));

    if (options.releaseAuthority) {
      await tx.update(orders).set({ paymentAuthority: null })
        .where(and(eq(orders.id, reservation.orderId), eq(orders.paymentAuthority, reservation.authority)));
    }

    await appendOrderEvent(tx, {
      orderId: reservation.orderId,
      actorType: "system",
      eventType: options.status === "unknown" ? "payment.digipay_request_unknown" : "payment.digipay_request_failed",
      summary: options.status === "unknown"
        ? "نتیجه ایجاد تیکت دیجی‌پی نامشخص است؛ شناسه تلاش برای جلوگیری از پرداخت تکراری حفظ شد."
        : "ایجاد تیکت دیجی‌پی انجام نشد و امکان تلاش مجدد برای سفارش آزاد شد.",
      metadata: {
        provider: "digipay",
        attemptId: reservation.attemptId,
        releaseAuthority: options.releaseAuthority,
      },
    });
  });
}

export async function POST(req: Request) {
  const { valid } = validateOrigin(req);
  if (!valid) return rejectCsrf(req);

  if (!isDigipayPaymentsEnabled()) {
    return NextResponse.json({
      success: false,
      code: "DIGIPAY_PAYMENTS_DISABLED",
      message: "پرداخت اعتباری دیجی‌پی در حال حاضر فعال نیست.",
    }, { status: 503 });
  }

  try {
    if (!isDigipayCredentialsConfigured()) {
      return NextResponse.json({
        success: false,
        message: "اتصال دیجی‌پی هنوز در تنظیمات امن سرور فعال نشده است.",
      }, { status: 503 });
    }

    if (!isDigipayBasketConfigured()) {
      return NextResponse.json({
        success: false,
        message: "اطلاعات کاتالوگ پذیرنده دیجی‌پی (شناسه فروشنده، تأمین‌کننده، برند و دسته‌بندی) هنوز کامل نشده است.",
      }, { status: 503 });
    }

    const ip = getClientIp(req);
    const ipLimit = await rateLimit("digipay-payment-request:" + ip, { failClosedOnStoreError: true });
    if (ipLimit.unavailable) {
      return NextResponse.json({ success: false, message: "سامانه کنترل درخواست‌های پرداخت موقتاً در دسترس نیست." }, { status: 503 });
    }
    if (!ipLimit.success) {
      return NextResponse.json({ success: false, message: "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید." }, { status: 429 });
    }

    const customer = await getCurrentCustomer();
    if (!customer) {
      return NextResponse.json({ success: false, message: "برای ادامه پرداخت ابتدا وارد حساب کاربری شوید." }, { status: 401 });
    }

    const customerLimit = await rateLimit("digipay-payment-customer:" + customer.id, { failClosedOnStoreError: true });
    if (customerLimit.unavailable) {
      return NextResponse.json({ success: false, message: "سامانه کنترل درخواست‌های پرداخت موقتاً در دسترس نیست." }, { status: 503 });
    }
    if (!customerLimit.success) {
      return NextResponse.json({ success: false, message: "درخواست‌های پرداخت شما بیش از حد مجاز است. کمی بعد تلاش کنید." }, { status: 429 });
    }

    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ success: false, message: "شناسه سفارش معتبر نیست." }, { status: 400 });
    }

    const reservation = await reserveOrInspect(parsed.data.orderId, customer.id);
    if (reservation.kind === "blocked") {
      return NextResponse.json({
        success: false,
        uncertain: reservation.uncertain,
        message: reservation.message,
      }, { status: reservation.status });
    }
    if (reservation.kind === "paid") {
      const success = new URL("/order/success", callbackBaseUrl());
      success.searchParams.set("id", reservation.orderId);
      success.searchParams.set("code", reservation.trackingCode);
      return NextResponse.json({ success: true, paid: true, redirectUrl: success.toString() });
    }
    if (reservation.kind === "existing") {
      return NextResponse.json({ success: true, redirectUrl: reservation.redirectUrl, resumed: true });
    }

    let ticket: Awaited<ReturnType<typeof createDigipayTicket>>;
    try {
      const phone = normalizeIranMobile(reservation.phone);
      if (!phone) {
        throw new DigipayError("شماره همراه ثبت‌شده برای سفارش معتبر نیست.", { code: "DIGIPAY_PHONE_INVALID" });
      }

      const basketLines = await getBasketLines(reservation.orderId);
      const basketItems = buildDigipayBasketItems(basketLines);
      const callback = new URL("/api/digipay/payment/callback", callbackBaseUrl());
      callback.searchParams.set("providerId", reservation.providerId);
      const callbackUrl = callback.toString();

      ticket = await createDigipayTicket({
        providerId: reservation.providerId,
        amount: reservation.amount,
        cellNumber: phone,
        callbackUrl,
        basketItems,
      });
    } catch (error) {
      const safeError = error instanceof DigipayError ? error : new DigipayError(
        "ایجاد تیکت پرداخت دیجی‌پی با خطای غیرمنتظره مواجه شد.",
        { code: "DIGIPAY_UNEXPECTED" },
      );
      // Ticket endpoint network/5xx errors can have an unknown outcome.
      // Auth/config/catalog errors happen before a ticket can exist and are safe to release.
      const uncertain = safeError.code === "DIGIPAY_API_NETWORK"
        || (
          safeError.code === "DIGIPAY_API_HTTP_ERROR"
          && (safeError.retryable || safeError.httpStatus === 200 || safeError.httpStatus == null)
        );
      await settleTicketFailure(reservation, {
        status: uncertain ? "unknown" : "failed",
        message: safeError.code,
        releaseAuthority: !uncertain,
      });
      console.error("[Digipay Ticket]", {
        code: safeError.code,
        httpStatus: safeError.httpStatus,
        retryable: safeError.retryable,
      });
      return NextResponse.json({
        success: false,
        uncertain,
        message: uncertain
          ? "نتیجه درخواست قبلی دیجی‌پی مشخص نیست. برای جلوگیری از پرداخت تکراری، تلاش تازه‌ای ساخته نشد. وضعیت سفارش را بررسی کنید."
          : safeError.message,
      }, { status: uncertain ? 503 : 502 });
    }

    // Persist the ticket after it has been issued. A database failure here must
    // never release the order authority: the customer may already be able to pay.
    try {
      await db.update(paymentAttempts).set({
        status: "awaiting_customer",
        refId: ticket.ticket,
        gatewayCode: 11,
        gatewayMessage: JSON.stringify({
          ticket: ticket.ticket,
          redirectUrl: ticket.redirectUrl,
          purchaseType: null,
        }),
        updatedAt: new Date(),
        lastCheckedAt: new Date(),
      }).where(and(
        eq(paymentAttempts.id, reservation.attemptId),
        eq(paymentAttempts.authority, reservation.authority),
        eq(paymentAttempts.status, "requesting"),
      ));
    } catch (error) {
      console.error("[Digipay Ticket Persistence]", "Ticket was created but local persistence failed.");
      return NextResponse.json({
        success: false,
        uncertain: true,
        message: "تیکت دیجی‌پی ایجاد شده اما ثبت وضعیت آن در فروشگاه کامل نشد. برای جلوگیری از پرداخت تکراری، لطفاً قبل از هر تلاش تازه وضعیت سفارش را با پشتیبانی بررسی کنید.",
      }, { status: 503 });
    }

    return NextResponse.json({ success: true, redirectUrl: ticket.redirectUrl });
  } catch (error) {
    console.error("[Digipay Payment Request]", error instanceof DigipayError ? {
      code: error.code,
      httpStatus: error.httpStatus,
    } : "Unexpected error");
    return NextResponse.json({
      success: false,
      message: error instanceof DigipayError
        ? error.message
        : "درخواست پرداخت دیجی‌پی با خطای سرور مواجه شد.",
    }, { status: error instanceof DigipayError && error.code.includes("CONFIG") ? 503 : 500 });
  }
}
