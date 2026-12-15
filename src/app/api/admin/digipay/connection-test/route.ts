import { NextResponse } from "next/server";
import { verifyAdmin } from "@/lib/auth";
import { getClientIp, rejectCsrf, validateOrigin } from "@/lib/security";
import { rateLimit } from "@/lib/rate-limit";
import {
  DigipayError,
  isDigipayCredentialsConfigured,
  testDigipayConnection,
} from "@/lib/digipay";

export async function POST(req: Request) {
  const { valid } = validateOrigin(req);
  if (!valid) return rejectCsrf(req);

  try {
    await verifyAdmin();

    if (!isDigipayCredentialsConfigured()) {
      return NextResponse.json({
        success: false,
        code: "DIGIPAY_CREDENTIALS_MISSING",
        message: "چهار متغیر احراز هویت دیجی‌پی هنوز در Environment بخش Preview پروژه Vercel تنظیم نشده‌اند.",
      }, { status: 503 });
    }

    const limit = await rateLimit(
      "admin-digipay-connection-test:" + getClientIp(req),
      { failClosedOnStoreError: true },
    );
    if (limit.unavailable) {
      return NextResponse.json({
        success: false,
        message: "سرویس کنترل امنیتی موقتاً در دسترس نیست.",
      }, { status: 503 });
    }
    if (!limit.success) {
      return NextResponse.json({
        success: false,
        message: "تعداد دفعات آزمایش اتصال زیاد است. یک دقیقه دیگر دوباره تلاش کنید.",
      }, { status: 429 });
    }

    const connection = await testDigipayConnection();

    return NextResponse.json({
      success: true,
      environment: connection.environment,
      tokenValidForSeconds: connection.tokenValidForSeconds,
      message: connection.environment === "uat"
        ? "ورود به محیط آزمایشی دیجی‌پی موفق بود. هنوز هیچ تیکت یا پرداختی ساخته نشده است."
        : "ورود به محیط عملیاتی دیجی‌پی موفق بود. این بررسی هیچ تیکت یا پرداختی ایجاد نکرد.",
    });
  } catch (error) {
    const code = error instanceof DigipayError ? error.code : "DIGIPAY_CONNECTION_UNEXPECTED";
    const status = code === "DIGIPAY_AUTH_REJECTED"
      ? 401
      : code.includes("CONFIG") || code === "DIGIPAY_CONFIG_MISSING"
        ? 503
        : code === "DIGIPAY_AUTH_NETWORK" || code === "DIGIPAY_API_NETWORK"
          ? 502
          : 500;

    console.error("[Admin DigiPay Connection Test]", {
      code,
      httpStatus: error instanceof DigipayError ? error.httpStatus : null,
    });

    return NextResponse.json({
      success: false,
      code,
      message: error instanceof DigipayError
        ? error.message
        : "آزمایش اتصال دیجی‌پی با خطای غیرمنتظره مواجه شد.",
    }, { status });
  }
}
