import { NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  orderEvents,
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
import { deliverDigipayPurchase, DigipayError } from "@/lib/digipay";

const bodySchema = z.object({
  invoiceNumber: z.string().trim().min(1).max(120).optional(),
});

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

function productCode(value: {
  lineSku: string | null;
  variantSku: string | null;
  productSku: string | null;
  productId: string;
}): string {
  return (value.lineSku || value.variantSku || value.productSku || "").trim();
}

type DeliveryReservation =
  | { kind: "reserved"; orderId: string; attemptId: string; type: 5 | 13; trackingCode: string; invoiceNumber: string }
  | { kind: "already_delivered" }
  | { kind: "blocked"; status: number; message: string };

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

    const reservation = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${id}))`);
      const [order] = await tx.select({
        id: orders.id,
        status: orders.status,
        trackingCode: orders.trackingCode,
        paymentAuthority: orders.paymentAuthority,
      }).from(orders).where(eq(orders.id, id)).limit(1);

      if (!order) return { kind: "blocked" as const, status: 404, message: "سفارش پیدا نشد." };
      if (order.status !== "delivered") {
        return { kind: "blocked" as const, status: 409, message: "ثبت تحویل دیجی‌پی فقط پس از تحویل واقعی سفارش به مشتری مجاز است." };
      }

      const [attempt] = await tx.select({
        id: paymentAttempts.id,
        amount: paymentAttempts.amount,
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
        return { kind: "blocked" as const, status: 409, message: "برای این سفارش پرداخت تأییدشدهٔ دیجی‌پی پیدا نشد." };
      }

      const metadata = readMetadata(attempt.gatewayMessage);
      const purchaseType = Number(metadata.purchaseType);
      if (purchaseType !== 5 && purchaseType !== 13) {
        return { kind: "blocked" as const, status: 409, message: "این پرداخت از نوع اعتباری یا BNPL نیست و به تأیید تحویل دیجی‌پی نیاز ندارد." };
      }
      if (metadata.deliveryStatus === "delivered") {
        return { kind: "already_delivered" as const };
      }
      if (["delivering", "unknown"].includes(String(metadata.deliveryStatus || ""))) {
        return {
          kind: "blocked" as const,
          status: 409,
          message: "نتیجه ارسال قبلیِ تحویل به دیجی‌پی قطعی نیست. برای جلوگیری از ثبت تکراری، ارسال خودکار دوباره مسدود شده است.",
        };
      }

      const nextMetadata = {
        ...metadata,
        purchaseType,
        deliveryStatus: "delivering",
        deliveryStartedAt: new Date().toISOString(),
      };
      await tx.update(paymentAttempts).set({
        gatewayMessage: JSON.stringify(nextMetadata),
        updatedAt: new Date(),
      }).where(eq(paymentAttempts.id, attempt.id));

      return {
        kind: "reserved" as const,
        orderId: order.id,
        attemptId: attempt.id,
        type: purchaseType as 5 | 13,
        trackingCode: attempt.refId,
        invoiceNumber: parsed.data.invoiceNumber || order.trackingCode,
      };
    });

    if (reservation.kind === "blocked") {
      return NextResponse.json({ success: false, message: reservation.message }, { status: reservation.status });
    }
    if (reservation.kind === "already_delivered") {
      return NextResponse.json({ success: true, alreadyDelivered: true, message: "تحویل این سفارش قبلاً در دیجی‌پی ثبت شده است." });
    }

    const lines = await db.select({
      productId: orderItems.productId,
      lineSku: orderItems.variantSku,
      productSku: products.sku,
      variantSku: productVariants.sku,
    }).from(orderItems)
      .leftJoin(products, eq(orderItems.productId, products.id))
      .leftJoin(productVariants, eq(orderItems.productVariantId, productVariants.id))
      .where(eq(orderItems.orderId, reservation.orderId));

    const productCodesByLine = lines.map(productCode);
    if (!productCodesByLine.length || productCodesByLine.some((code) => !code)) {
      await releaseDeliveryReservation(reservation.attemptId, "not_sent", "One or more order lines have no DigiPay product code/SKU.");
      return NextResponse.json({
        success: false,
        message: "برای یک یا چند کالای سفارش، SKU واقعی ثبت نشده است. ابتدا کد کالاها را تکمیل کنید؛ هیچ تحویل ناقصی به دیجی‌پی ارسال نشد.",
      }, { status: 409 });
    }
    const productCodes = [...new Set(productCodesByLine)];

    try {
      await deliverDigipayPurchase({
        trackingCode: reservation.trackingCode,
        type: reservation.type,
        invoiceNumber: reservation.invoiceNumber,
        deliveryDate: Date.now(),
        products: productCodes,
      });
    } catch (error) {
      const safeError = error instanceof DigipayError ? error : new DigipayError(
        "Unexpected Digipay delivery response.",
        { code: "DIGIPAY_DELIVERY_UNEXPECTED", retryable: true },
      );
      const uncertain = safeError.retryable || safeError.code === "DIGIPAY_API_NETWORK";
      await releaseDeliveryReservation(
        reservation.attemptId,
        uncertain ? "unknown" : "not_sent",
        safeError.code,
      );
      return NextResponse.json({
        success: false,
        uncertain,
        message: uncertain
          ? "ارتباط هنگام ثبت تحویل قطع شد و نتیجه قطعی نیست؛ برای جلوگیری از ثبت تکراری، درخواست دوباره مسدود شد."
          : "دیجی‌پی درخواست تحویل را نپذیرفت. پس از بررسی اطلاعات می‌توانید دوباره تلاش کنید.",
      }, { status: uncertain ? 503 : 502 });
    }

    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:payment'), hashtext(${reservation.orderId}))`);
      const [attempt] = await tx.select({
        gatewayMessage: paymentAttempts.gatewayMessage,
        status: paymentAttempts.status,
      }).from(paymentAttempts).where(eq(paymentAttempts.id, reservation.attemptId)).limit(1);
      if (!attempt || attempt.status !== "verified") return;

      const metadata = readMetadata(attempt.gatewayMessage);
      await tx.update(paymentAttempts).set({
        gatewayMessage: JSON.stringify({
          ...metadata,
          purchaseType: reservation.type,
          deliveryStatus: "delivered",
          deliveryCompletedAt: new Date().toISOString(),
          invoiceNumber: reservation.invoiceNumber,
        }),
        updatedAt: new Date(),
      }).where(eq(paymentAttempts.id, reservation.attemptId));

      await appendOrderEvent(tx, {
        orderId: reservation.orderId,
        actorType: "admin",
        eventType: "digipay.delivery_completed",
        summary: "تحویل سفارش اعتباری در سامانه دیجی‌پی با موفقیت ثبت شد.",
        metadata: {
          provider: "digipay",
          purchaseType: reservation.type,
          productCount: productCodes.length,
        },
      });
    });

    return NextResponse.json({ success: true, message: "تحویل سفارش در دیجی‌پی ثبت شد." });
  } catch (error) {
    console.error("[Admin Digipay Delivery]", error instanceof DigipayError ? error.code : "Unexpected error");
    return NextResponse.json({ success: false, message: "ثبت تحویل در دیجی‌پی انجام نشد." }, { status: 500 });
  }
}

async function releaseDeliveryReservation(
  attemptId: string,
  deliveryStatus: "not_sent" | "unknown",
  message: string,
) {
  await db.transaction(async (tx) => {
    const [attempt] = await tx.select({
      gatewayMessage: paymentAttempts.gatewayMessage,
      status: paymentAttempts.status,
    }).from(paymentAttempts)
      .where(and(eq(paymentAttempts.id, attemptId), eq(paymentAttempts.status, "verified")))
      .limit(1);
    if (!attempt) return;

    const metadata = readMetadata(attempt.gatewayMessage);
    await tx.update(paymentAttempts).set({
      gatewayMessage: JSON.stringify({
        ...metadata,
        deliveryStatus,
        deliveryLastError: message.slice(0, 200),
        deliveryLastCheckedAt: new Date().toISOString(),
      }),
      updatedAt: new Date(),
    }).where(eq(paymentAttempts.id, attemptId));
  });
}
