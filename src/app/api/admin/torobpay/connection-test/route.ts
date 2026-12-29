import { NextResponse } from "next/server";
import { verifyAdmin } from "@/lib/auth";
import { getClientIp, rejectCsrf, validateOrigin } from "@/lib/security";
import { rateLimit } from "@/lib/rate-limit";
import {
  checkTorobPayEligibility,
  isTorobPayCredentialsConfigured,
  getTorobPayAccessToken,
  TorobPayError,
} from "@/lib/torobpay";

export const runtime = "nodejs";

const TEST_AMOUNT_RIAL = 200_000; // 20,000 Toman; read-only eligibility test.

export async function POST(req: Request) {
  const { valid } = validateOrigin(req);
  if (!valid) return rejectCsrf(req);

  try {
    await verifyAdmin();

    if (!isTorobPayCredentialsConfigured()) {
      return NextResponse.json({
        success: false,
        code: "TOROBPAY_CREDENTIALS_MISSING",
        message: "اطلاعات اتصال ترب‌پی در Environment محیط فعلی Vercel کامل نیست.",
      }, { status: 503 });
    }

    const limit = await rateLimit(
      "admin-torobpay-connection-test:" + getClientIp(req),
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

    // OAuth + read-only eligibility only. No order, payment token, verify or settle.
    await getTorobPayAccessToken();
    const eligibility = await checkTorobPayEligibility(TEST_AMOUNT_RIAL);

    return NextResponse.json({
      success: true,
      message: "احراز هویت و استعلام ترب‌پی با موفقیت انجام شد. هیچ سفارش یا پرداختی ساخته نشد.",
      eligible: eligibility.eligible === true,
      eligibilityMessage:
        typeof eligibility.title_message === "string" ? eligibility.title_message : null,
      eligibilityDescription:
        typeof eligibility.description === "string" ? eligibility.description : null,
      testAmountRial: TEST_AMOUNT_RIAL,
      testAmountToman: TEST_AMOUNT_RIAL / 10,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ success: false, message: "برای این عملیات وارد پنل مدیریت شوید." }, { status: 401 });
    }
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ success: false, message: "اجازه انجام این عملیات را ندارید." }, { status: 403 });
    }

    const code = error instanceof TorobPayError
      ? error.code || "TOROBPAY_CONNECTION_FAILED"
      : "TOROBPAY_CONNECTION_UNEXPECTED";

    console.error("[Admin TorobPay Connection Test]", { code });

    return NextResponse.json({
      success: false,
      code,
      message: error instanceof TorobPayError
        ? error.message
        : "آزمایش اتصال ترب‌پی با خطای غیرمنتظره مواجه شد.",
    }, { status: 502 });
  }
}
