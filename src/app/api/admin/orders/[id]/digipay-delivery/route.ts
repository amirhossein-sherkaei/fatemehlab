import { NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  orderItems,
  orders,
  paymentAttempts,
  products,
  productVariants,
} from "@/db/schema";
import { db } from "@/lib/db";
import { verifyAdmin } from "@/lib/auth";
import { appendOrderEvent } from "@/lib/order-payment";
import { rejectCsrf, validateOrigin } from "@/lib/security";
import { buildDigipayDeliveryProducts, deliverDigipayPurchase, DigipayError } from "@/lib/digipay";

const bodySchema = z.object({
  invoiceNumber: z.string().trim().min(1).max(120).optional(),
  retryUnknown: z.boolean().optional().default(false),
});

type DeliveryType = 5 | 13;
type DeliveryPayload = {
  type: DeliveryType;
  trackingCode: string;
  invoiceNumber: string;
  deliveryDate: number;
  products: string[];
};
type DeliveryStatus = "not_sent" | "delivering" | "unknown" | "delivered";

function readMetadata(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value)
      ? value as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

function readDeliveryPayload(value: unknown): DeliveryPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  if (
    (payload.type !== 5 && payload.type !== 13)
    || typeof payload.trackingCode !== "string"
    || !payload.trackingCode.trim()
    || typeof payload.invoiceNumber !== "string"
    || !payload.invoiceNumber.trim()
    || typeof payload.deliveryDate !== "number"
    || !Number.isSafeInteger(payload.deliveryDate)
    || !Array.isArray(payload.products)
    || payload.products.length === 0
    || payload.products.some((item) => typeof item !== "string" || !item.trim())
  ) return null;

  return {
    type: payload.type,
    trackingCode: payload.trackingCode,
    invoiceNumber: payload.invoiceNumber,
    deliveryDate: payload.deliveryDate,
    products: payload.products as string[],
  };
}

async function updateDeliveryMetadata(
  attemptId: string,
  status: DeliveryStatus,
  details: Record<string, unknown> = {},
) {
  await db.transaction(async (tx) => {
    const [attempt] = await tx.select({
      gatewayMessage: paymentAttempts.gatewayMessage,
      status: paymentAttempts.status,
    }).from(paymentAttempts)
      .where(and(
        eq(paymentAttempts.id, attemptId),
        eq(paymentAttempts.status, "verified"),
      ))
      .limit(1);
    if (!attempt) return;

    const metadata = readMetadata(attempt.gatewayMessage);
    await tx.update(paymentAttempts).set({
      gatewayMessage: JSON.stringify({
        ...metadata,
        ...details,
        deliveryStatus: status,
        deliveryLastCheckedAt: new Date().toISOString(),
      }),
      updatedAt: new Date(),
      lastCheckedAt: new Date(),
    }).where(eq(paymentAttempts.id, attemptId));
  });
}

type Reservation =
  | { kind: "reserved"; attemptId: string; payload: DeliveryPayload; retry: boolean }
  | { kind: "already_delivered" }
  | { kind: "blocked"; status: number; message: string; retryable?: boolean };

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { valid } = validateOrigin(req);
  if (!valid) return rejectCsrf(req);

  try {
    await verifyAdmin();
    const { id } = await params;
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) {
      return NextResponse.json({ success: false, message: "شناسه سفارش معتبر نیست." }, { status: 400 });
    }

    const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ success: false, message: "شماره فاکتور معتبر نیست." }, { status: 400 });
    }

    // Read the delivered order's actual Persian product names and variant model,
    // not internal SKUs. The snapshot is persisted before any provider request.
    const lines = await db.select({
      name: products.name,
      quantity: orderItems.quantity,
      option1Name: productVariants.option1Name,
      option1Value: productVariants.option1Value,
      option2Name: productVariants.option2Name,
      option2Value: productVariants.option2Value,
    }).from(orderItems)
      .leftJoin(products, eq(orderItems.productId, products.id))
      .leftJoin(productVariants, eq(orderItems.productVariantId, productVariants.id))
      .where(eq(orderItems.orderId, id));
    let descriptions: string[] = [];
    let productSnapshotValid = true;
    try {
      descriptions = buildDigipayDeliveryProducts(lines);
    } catch {
      productSnapshotValid = false;
    }

    const reservation: Reservation = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${id}))`);
      const [order] = await tx.select({
        id: orders.id,
        status: orders.status,
        trackingCode: orders.trackingCode,
        paymentAuthority: orders.paymentAuthority,
      }).from(orders).where(eq(orders.id, id)).limit(1);

      if (!order) return { kind: "blocked", status: 404, message: "سفارش پیدا نشد." };
      if (order.status !== "delivered") {
        return { kind: "blocked", status: 409, message: "ثبت تحویل دیجی‌پی فقط پس از تحویل واقعی سفارش به مشتری مجاز است." };
      }

      const [attempt] = await tx.select({
        id: paymentAttempts.id,
        status: paymentAttempts.status,
        provider: paymentAttempts.provider,
        refId: paymentAttempts.refId,
        gatewayMessage: paymentAttempts.gatewayMessage,
        authority: paymentAttempts.authority,
      }).from(paymentAttempts)
        .where(and(eq(paymentAttempts.orderId, id), eq(paymentAttempts.provider, "digipay")))
        .orderBy(desc(paymentAttempts.attemptNumber))
        .limit(1);

      if (!attempt || attempt.status !== "verified" || !attempt.refId || !attempt.authority || order.paymentAuthority !== attempt.authority) {
        return { kind: "blocked", status: 409, message: "برای این سفارش پرداخت تأییدشدهٔ دیجی‌پی پیدا نشد." };
      }

      const metadata = readMetadata(attempt.gatewayMessage);
      const purchaseType = Number(metadata.purchaseType);
      if (purchaseType !== 5 && purchaseType !== 13) {
        return { kind: "blocked", status: 409, message: "این پرداخت از نوع اعتباری یا BNPL نیست و به تأیید تحویل دیجی‌پی نیاز ندارد." };
      }
      if (metadata.deliveryStatus === "delivered") {
        return { kind: "already_delivered" };
      }
      const deliveryStatus = metadata.deliveryStatus;
      const deliveryStartedAt = typeof metadata.deliveryStartedAt === "string"
        ? Date.parse(metadata.deliveryStartedAt)
        : Number.NaN;
      const staleDelivery = deliveryStatus === "delivering"
        && Number.isFinite(deliveryStartedAt)
        && Date.now() - deliveryStartedAt > 120_000;

      if (deliveryStatus === "delivering" && !staleDelivery) {
        return {
          kind: "blocked",
          status: 409,
          message: "درخواست ثبت تحویل هنوز در حال بررسی است؛ تا مشخص شدن نتیجه، درخواست هم‌زمان دیگری ارسال نکنید.",
        };
      }

      let payload: DeliveryPayload;
      let retry = false;
      if (deliveryStatus === "unknown" || staleDelivery) {
        if (!parsed.data.retryUnknown) {
          return {
            kind: "blocked",
            status: 409,
            retryable: true,
            message: "نتیجه ارسال قبلی قطعی نیست. درخواست ذخیره‌شده آمادهٔ تطبیق و ارسال مجدد امن است.",
          };
        }
        const saved = readDeliveryPayload(metadata.deliveryPayload);
        if (!saved || saved.trackingCode !== attempt.refId || saved.type !== purchaseType) {
          return {
            kind: "blocked",
            status: 409,
            message: "اطلاعات درخواست قبلی برای تکرار امن کامل نیست؛ پیش از هر اقدام با پشتیبانی دیجی‌پی تطبیق دهید.",
          };
        }
        payload = saved;
        retry = true;
      } else {
        if (!productSnapshotValid) {
          return {
            kind: "blocked",
            status: 409,
            message: "نام فارسی یا مدل یکی از کالاهای سفارش کامل نیست؛ هیچ درخواست تحویلی به دیجی‌پی ارسال نشد.",
          };
        }
        payload = {
          type: purchaseType,
          trackingCode: attempt.refId,
          invoiceNumber: parsed.data.invoiceNumber || order.trackingCode,
          deliveryDate: Date.now(),
          products: descriptions,
        };
      }

      await tx.update(paymentAttempts).set({
        gatewayMessage: JSON.stringify({
          ...metadata,
          purchaseType,
          deliveryStatus: "delivering",
          deliveryPayload: payload,
          deliveryStartedAt: new Date().toISOString(),
          deliveryRetryCount: Number(metadata.deliveryRetryCount || 0) + (retry ? 1 : 0),
        }),
        updatedAt: new Date(),
        lastCheckedAt: new Date(),
      }).where(and(
        eq(paymentAttempts.id, attempt.id),
        eq(paymentAttempts.status, "verified"),
      ));

      return { kind: "reserved", attemptId: attempt.id, payload, retry };
    });

    if (reservation.kind === "blocked") {
      return NextResponse.json({
        success: false,
        retryable: reservation.retryable === true,
        message: reservation.message,
      }, { status: reservation.status });
    }
    if (reservation.kind === "already_delivered") {
      return NextResponse.json({ success: true, alreadyDelivered: true, message: "تحویل این سفارش قبلاً در دیجی‌پی ثبت شده است." });
    }

    try {
      await deliverDigipayPurchase(reservation.payload);
    } catch (error) {
      const safeError = error instanceof DigipayError ? error : new DigipayError(
        "Unexpected DigiPay delivery response.",
        { code: "DIGIPAY_DELIVERY_UNEXPECTED", retryable: true },
      );
      const uncertain = safeError.retryable || safeError.code === "DIGIPAY_API_NETWORK";
      await updateDeliveryMetadata(reservation.attemptId, uncertain ? "unknown" : "not_sent", {
        deliveryLastError: safeError.code,
      });
      return NextResponse.json({
        success: false,
        uncertain,
        retryable: uncertain,
        message: uncertain
          ? "ارتباط هنگام ثبت تحویل قطع شد و نتیجه قطعی نیست. درخواست و اطلاعات همان تحویل ذخیره شده‌اند؛ می‌توانید پس از بررسی، ارسال مجدد امن را انتخاب کنید."
          : "دیجی‌پی درخواست تحویل را نپذیرفت. پس از بررسی خطا و اطلاعات سفارش می‌توانید دوباره تلاش کنید.",
      }, { status: uncertain ? 503 : 502 });
    }

    await updateDeliveryMetadata(reservation.attemptId, "delivered", {
      deliveryLastError: null,
      deliveryConfirmedAt: new Date().toISOString(),
    });

    await db.transaction(async (tx) => {
      await appendOrderEvent(tx, {
        orderId: id,
        actorType: "admin",
        eventType: "payment.digipay_delivery_confirmed",
        summary: "تحویل کالای خرید اعتباری در دیجی‌پی با پاسخ موفق سرویس ثبت شد.",
        metadata: {
          provider: "digipay",
          purchaseType: reservation.payload.type,
          invoiceNumber: reservation.payload.invoiceNumber,
          retry: reservation.retry,
          productCount: reservation.payload.products.length,
        },
      });
    });

    return NextResponse.json({ success: true, message: "تحویل سفارش در دیجی‌پی ثبت شد." });
  } catch (error) {
    console.error("[Admin Digipay Delivery]", error instanceof DigipayError ? error.code : "Unexpected error");
    return NextResponse.json({ success: false, message: "ثبت تحویل در دیجی‌پی انجام نشد." }, { status: 500 });
  }
}
