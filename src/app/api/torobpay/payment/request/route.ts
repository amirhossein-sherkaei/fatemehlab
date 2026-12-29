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
  createTorobPayPayment,
  isTorobPayAmountSupported,
  isTorobPayCredentialsConfigured,
  TorobPayError,
  type TorobPayCartItem,
} from "@/lib/torobpay";
import { isExpiredUnopenedTorobPayAttempt } from "@/lib/torobpay-attempt-recovery";

const bodySchema = z.object({ orderId: z.string().uuid() });
const AUTHORITY_PREFIX = "torobpay:";

type Reservation =
  | { kind: "paid"; orderId: string; trackingCode: string }
  | { kind: "existing"; orderId: string; trackingCode: string; redirectUrl: string }
  | {
      kind: "create";
      orderId: string;
      trackingCode: string;
      amount: number;
      phone: string;
      fullName: string;
      address: string;
      province: string;
      city: string;
      postalCode: string;
      discountAmount: number;
      shippingAmount: number;
      taxAmount: number;
      attemptId: string;
      transactionId: string;
      authority: string;
    }
  | { kind: "blocked"; status: number; uncertain: boolean; message: string };

type PaymentMetadata = { paymentToken?: string; redirectUrl?: string; transactionId?: string };

function parsePaymentMetadata(raw: string | null): PaymentMetadata {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    return {
      paymentToken: typeof value.paymentToken === "string" ? value.paymentToken : undefined,
      redirectUrl: typeof value.redirectUrl === "string" ? value.redirectUrl : undefined,
      transactionId: typeof value.transactionId === "string" ? value.transactionId : undefined,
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
  const explicit = process.env.TOROBPAY_CALLBACK_BASE_URL?.trim();
  if (explicit) {
    const url = new URL(explicit);
    if (url.protocol !== "https:") throw new TorobPayError("TOROBPAY_CALLBACK_BASE_URL must use HTTPS");
    return url.origin;
  }
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL) {
    return "https://" + process.env.VERCEL_URL;
  }
  const url = new URL(process.env.NEXT_PUBLIC_BASE_URL || "https://fatemehbeautyland.ir");
  if (url.protocol !== "https:") throw new TorobPayError("Payment callback URL must use HTTPS");
  return url.origin;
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
      firstName: orders.firstName,
      lastName: orders.lastName,
      address: orders.address,
      province: orders.province,
      city: orders.city,
      postalCode: orders.postalCode,
      discountAmount: orders.discountAmount,
      shippingAmount: orders.shippingAmount,
      taxAmount: orders.taxAmount,
    }).from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
      .limit(1);

    if (!order) return { kind: "blocked", status: 404, uncertain: false, message: "سفارش موردنظر پیدا نشد." };
    if (isSettledOrderStatus(order.status)) return { kind: "paid", orderId: order.id, trackingCode: order.trackingCode };
    if (order.status !== "pending") return { kind: "blocked", status: 409, uncertain: false, message: "وضعیت فعلی سفارش اجازه پرداخت نمی‌دهد." };
    if (!isTorobPayAmountSupported(order.totalAmount)) {
      return { kind: "blocked", status: 409, uncertain: false, message: "مبلغ سفارش خارج از محدوده خرید اعتباری ترب‌پی است." };
    }
    if (!order.province?.trim()) {
      return { kind: "blocked", status: 422, uncertain: false, message: "استان آدرس سفارش ثبت نشده است. سفارش را با انتخاب استان کامل کنید." };
    }

    if (order.paymentAuthority) {
      const [activeAttempt] = await tx.select({
        id: paymentAttempts.id,
        provider: paymentAttempts.provider,
        status: paymentAttempts.status,
        gatewayMessage: paymentAttempts.gatewayMessage,
        updatedAt: paymentAttempts.updatedAt,
      }).from(paymentAttempts)
        .where(and(
          eq(paymentAttempts.orderId, order.id),
          eq(paymentAttempts.authority, order.paymentAuthority),
        ))
        .limit(1);

      const canRecoverExpiredUnopenedAttempt = Boolean(activeAttempt) && isExpiredUnopenedTorobPayAttempt({
        provider: activeAttempt!.provider,
        status: activeAttempt!.status,
        gatewayMessage: activeAttempt!.gatewayMessage,
        updatedAt: activeAttempt!.updatedAt,
      });

      if (activeAttempt && canRecoverExpiredUnopenedAttempt) {
        const recoveredAt = new Date();
        const [failedAttempt] = await tx.update(paymentAttempts).set({
          status: "failed",
          gatewayMessage: JSON.stringify({
            errorCode: "TOROBPAY_UNTRUSTED_PAYMENT_URL",
            recoveredAsExpiredUnopened: true,
          }),
          lastCheckedAt: recoveredAt,
          updatedAt: recoveredAt,
        }).where(and(
          eq(paymentAttempts.id, activeAttempt.id),
          eq(paymentAttempts.orderId, order.id),
          eq(paymentAttempts.authority, order.paymentAuthority),
          eq(paymentAttempts.status, "unknown"),
        )).returning({ id: paymentAttempts.id });

        if (!failedAttempt) {
          return {
            kind: "blocked", status: 409, uncertain: true,
            message: "وضعیت تلاش قبلی هم‌زمان تغییر کرد؛ برای جلوگیری از پرداخت تکراری، دوباره وضعیت سفارش را بررسی کنید.",
          };
        }

        const [released] = await tx.update(orders).set({ paymentAuthority: null })
          .where(and(eq(orders.id, order.id), eq(orders.paymentAuthority, order.paymentAuthority)))
          .returning({ id: orders.id });
        if (!released) {
          throw new Error("TorobPay recovery lost the matching order payment authority; transaction rolled back.");
        }

        await appendOrderEvent(tx, {
          orderId: order.id,
          actorType: "system",
          eventType: "payment.torobpay_unopened_attempt_expired",
          summary: "تلاش قبلی ترب‌پی به صفحه پرداخت منتقل نشده بود و پس از پایان مهلت درگاه، برای تلاش تازه تعیین‌تکلیف شد.",
          metadata: { provider: "torobpay", attemptId: activeAttempt.id, recoveredAfterMinutes: 20 },
        });
      } else {
        if (activeAttempt?.provider === "torobpay" && activeAttempt.status === "awaiting_customer") {
          const saved = parsePaymentMetadata(activeAttempt.gatewayMessage);
          const redirectUrl = typeof saved.redirectUrl === "string" ? saved.redirectUrl : "";
          if (redirectUrl) {
            return { kind: "existing", orderId: order.id, trackingCode: order.trackingCode, redirectUrl };
          }
        }

        return {
          kind: "blocked", status: 409, uncertain: true,
          message: "برای این سفارش یک تلاش پرداخت فعال یا تعیین‌تکلیف‌نشده وجود دارد. برای جلوگیری از پرداخت تکراری، ابتدا وضعیت همان پرداخت باید بررسی شود.",
        };
      }
    }
    const [latest] = await tx.select({
      attemptNumber: paymentAttempts.attemptNumber,
      provider: paymentAttempts.provider,
      status: paymentAttempts.status,
    }).from(paymentAttempts)
      .where(eq(paymentAttempts.orderId, order.id))
      .orderBy(desc(paymentAttempts.attemptNumber))
      .limit(1);

    if (latest && isUnresolvedPaymentAttempt(latest.status)) {
      return {
        kind: "blocked", status: 409, uncertain: true,
        message: latest.provider === "zibal"
          ? "برای این سفارش یک تلاش پرداخت زیبال هنوز تعیین‌تکلیف نشده است. ابتدا وضعیت همان تراکنش را بررسی کنید."
          : "یک تلاش پرداخت قبلی هنوز تعیین‌تکلیف نشده است؛ پرداخت تازه‌ای ساخته نشد.",
      };
    }

    const attemptNumber = (latest?.attemptNumber ?? 0) + 1;
    const transactionId = randomUUID();
    const authority = AUTHORITY_PREFIX + transactionId;
    const [attempt] = await tx.insert(paymentAttempts).values({
      orderId: order.id,
      requestKey: transactionId,
      attemptNumber,
      provider: "torobpay",
      amount: order.totalAmount,
      status: "requesting",
      authority,
      requestedAt: new Date(),
      updatedAt: new Date(),
    }).returning({ id: paymentAttempts.id, requestKey: paymentAttempts.requestKey });

    const [reserved] = await tx.update(orders).set({ paymentAuthority: authority })
      .where(and(eq(orders.id, order.id), eq(orders.status, "pending"), sql`${orders.paymentAuthority} IS NULL`))
      .returning({ id: orders.id });
    if (!reserved) {
      await tx.update(paymentAttempts).set({ status: "failed", gatewayMessage: "Payment authority reservation conflict.", updatedAt: new Date() })
        .where(eq(paymentAttempts.id, attempt.id));
      return { kind: "blocked", status: 409, uncertain: false, message: "وضعیت سفارش هم‌زمان تغییر کرد؛ صفحه را تازه‌سازی کنید." };
    }

    await appendOrderEvent(tx, {
      orderId: order.id,
      actorType: "customer",
      actorId: customerId,
      eventType: "payment.torobpay_request_started",
      summary: "درخواست ایجاد پرداخت اعتباری ترب‌پی ثبت شد.",
      metadata: { provider: "torobpay", attemptNumber, amount: order.totalAmount },
    });

    return {
      kind: "create",
      orderId: order.id,
      trackingCode: order.trackingCode,
      amount: order.totalAmount,
      phone: order.phone,
      fullName: `${order.firstName} ${order.lastName}`.trim(),
      address: order.address,
      province: order.province,
      city: order.city,
      postalCode: order.postalCode,
      discountAmount: order.discountAmount ?? 0,
      shippingAmount: order.shippingAmount ?? 0,
      taxAmount: order.taxAmount ?? 0,
      attemptId: attempt.id,
      transactionId: attempt.requestKey,
      authority,
    };
  });
}

async function markRequestFailure(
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
      eventType: options.status === "unknown" ? "payment.torobpay_request_unknown" : "payment.torobpay_request_failed",
      summary: options.status === "unknown"
        ? "نتیجه ایجاد پرداخت ترب‌پی نامشخص است؛ شناسه تلاش برای جلوگیری از پرداخت تکراری حفظ شد."
        : "ایجاد پرداخت ترب‌پی انجام نشد و امکان تلاش مجدد برای سفارش آزاد شد.",
      metadata: { provider: "torobpay", attemptId: reservation.attemptId, releaseAuthority: options.releaseAuthority },
    });
  });
}

async function getTorobPayCart(orderId: string): Promise<TorobPayCartItem[]> {
  const rows = await db.select({
    id: orderItems.id,
    name: orderItems.productName,
    amount: orderItems.price,
    count: orderItems.quantity,
    categoryName: categories.name,
    categorySlug: categories.slug,
  }).from(orderItems)
    .leftJoin(products, eq(orderItems.productId, products.id))
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(eq(orderItems.orderId, orderId));

  if (!rows.length) throw new TorobPayError("سبد سفارش برای ساخت درخواست ترب‌پی خالی است.", "TOROBPAY_CART_EMPTY");

  // The available CPG document requires category but does not publish its enum.
  // Avoid sending arbitrary localized category names/slugs; use a merchant-configurable
  // provider category code, defaulting to the common "other" value.
  const providerCategory = process.env.TOROBPAY_DEFAULT_CATEGORY?.trim() || "other";
  return rows.map((row) => {
    if (!row.id || !row.name?.trim() || !Number.isSafeInteger(row.amount) || row.amount <= 0 || !Number.isSafeInteger(row.count) || row.count <= 0) {
      throw new TorobPayError("اطلاعات یکی از اقلام سفارش برای ترب‌پی معتبر نیست.", "TOROBPAY_CART_INVALID");
    }
    return {
      id: row.id,
      name: row.name.trim(),
      count: row.count,
      amount: row.amount,
      category: providerCategory,
      commissionType: 0,
    };
  });
}

export async function POST(req: Request) {
  const { valid } = validateOrigin(req);
  if (!valid) return rejectCsrf(req);

  if (!isTorobPayCredentialsConfigured()) {
    return NextResponse.json({ success: false, message: "اتصال ترب‌پی هنوز در تنظیمات امن سرور فعال نشده است." }, { status: 503 });
  }

  try {
    const ip = getClientIp(req);
    const ipLimit = await rateLimit("torobpay-payment-request:" + ip, { failClosedOnStoreError: true });
    if (ipLimit.unavailable) return NextResponse.json({ success: false, message: "سامانه کنترل درخواست‌های پرداخت موقتاً در دسترس نیست." }, { status: 503 });
    if (!ipLimit.success) return NextResponse.json({ success: false, message: "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید." }, { status: 429 });

    const customer = await getCurrentCustomer();
    if (!customer) return NextResponse.json({ success: false, message: "برای ادامه پرداخت ابتدا وارد حساب کاربری شوید." }, { status: 401 });

    const customerLimit = await rateLimit("torobpay-payment-customer:" + customer.id, { failClosedOnStoreError: true });
    if (customerLimit.unavailable) return NextResponse.json({ success: false, message: "سامانه کنترل درخواست‌های پرداخت موقتاً در دسترس نیست." }, { status: 503 });
    if (!customerLimit.success) return NextResponse.json({ success: false, message: "درخواست‌های پرداخت شما بیش از حد مجاز است. کمی بعد تلاش کنید." }, { status: 429 });

    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ success: false, message: "شناسه سفارش معتبر نیست." }, { status: 400 });

    const reservation = await reserveOrInspect(parsed.data.orderId, customer.id);
    if (reservation.kind === "blocked") {
      return NextResponse.json({ success: false, uncertain: reservation.uncertain, message: reservation.message }, { status: reservation.status });
    }
    if (reservation.kind === "paid") {
      const success = new URL("/order/success", callbackBaseUrl());
      success.searchParams.set("id", reservation.orderId);
      success.searchParams.set("code", reservation.trackingCode);
      return NextResponse.json({ success: true, paid: true, redirectUrl: success.toString() });
    }
    if (reservation.kind === "existing") return NextResponse.json({ success: true, redirectUrl: reservation.redirectUrl, resumed: true });

    let payment: Awaited<ReturnType<typeof createTorobPayPayment>>;
    try {
      const phone = normalizeIranMobile(reservation.phone);
      if (!phone) throw new TorobPayError("شماره همراه سفارش معتبر نیست.", "TOROBPAY_PHONE_INVALID");

      const cartItems = await getTorobPayCart(reservation.orderId);
      const returnUrl = new URL("/api/torobpay/payment/callback", callbackBaseUrl()).toString();
      payment = await createTorobPayPayment({
        amount: reservation.amount,
        discountAmount: reservation.discountAmount > 0 ? reservation.discountAmount : undefined,
        returnURL: returnUrl,
        transactionId: reservation.transactionId,
        cartList: [{
          cartId: reservation.orderId,
          totalAmount: reservation.amount + reservation.discountAmount,
          taxAmount: reservation.taxAmount,
          shippingAmount: reservation.shippingAmount,
          isTaxIncluded: true,
          isShipmentIncluded: true,
          cartItems,
        }],
        address: reservation.address,
        postalCode: reservation.postalCode,
        customer_full_name: reservation.fullName,
        city: reservation.city,
        province: reservation.province,
        registration_phone_number: phone,
        mobile: phone,
      });
    } catch (error) {
      const safeError = error instanceof TorobPayError ? error : new TorobPayError("ایجاد پرداخت ترب‌پی با خطای غیرمنتظره مواجه شد.", "TOROBPAY_UNEXPECTED");
      const uncertain = safeError.retryable;
      await markRequestFailure(reservation, {
        status: uncertain ? "unknown" : "failed",
        message: safeError.code || safeError.message,
        releaseAuthority: !uncertain,
      });
      console.error("[TorobPay Payment Request]", { code: safeError.code || "TOROBPAY_ERROR", retryable: uncertain });
      return NextResponse.json({
        success: false,
        uncertain,
        message: uncertain
          ? "نتیجه درخواست قبلی ترب‌پی مشخص نیست. برای جلوگیری از پرداخت تکراری، تلاش تازه‌ای ساخته نشد. وضعیت سفارش را بررسی کنید."
          : safeError.message,
      }, { status: uncertain ? 503 : 502 });
    }

    // If the provider issued a token but local persistence fails, keep the
    // authority reserved: the customer may already be able to pay.
    try {
      const persisted = await db.update(paymentAttempts).set({
        status: "awaiting_customer",
        gatewayMessage: JSON.stringify({
          transactionId: reservation.transactionId,
          paymentToken: payment.paymentToken,
          redirectUrl: payment.paymentPageUrl,
        }),
        updatedAt: new Date(),
        lastCheckedAt: new Date(),
      }).where(and(
        eq(paymentAttempts.id, reservation.attemptId),
        eq(paymentAttempts.authority, reservation.authority),
        eq(paymentAttempts.status, "requesting"),
      )).returning({ id: paymentAttempts.id });

      if (!persisted.length) {
        return NextResponse.json({
          success: false,
          uncertain: true,
          message: "پرداخت در ترب‌پی ساخته شده اما وضعیت آن در فروشگاه تأیید نشد. برای جلوگیری از پرداخت تکراری، پیش از تلاش مجدد وضعیت سفارش را بررسی کنید.",
        }, { status: 503 });
      }
    } catch {
      console.error("[TorobPay Payment Persistence]", "Payment token was created but local persistence failed.");
      return NextResponse.json({
        success: false,
        uncertain: true,
        message: "پرداخت در ترب‌پی ساخته شده اما ثبت وضعیت آن در فروشگاه کامل نشد. برای جلوگیری از پرداخت تکراری، لطفاً وضعیت سفارش را با پشتیبانی بررسی کنید.",
      }, { status: 503 });
    }

    return NextResponse.json({ success: true, redirectUrl: payment.paymentPageUrl });
  } catch (error) {
    console.error("[TorobPay Payment Request]", error instanceof TorobPayError ? { code: error.code } : "Unexpected error");
    return NextResponse.json({
      success: false,
      message: error instanceof TorobPayError ? error.message : "درخواست پرداخت ترب‌پی با خطای سرور مواجه شد.",
    }, { status: error instanceof TorobPayError && (error.code || "").includes("CONFIG") ? 503 : 500 });
  }
}
