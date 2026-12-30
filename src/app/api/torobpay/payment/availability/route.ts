import { NextResponse } from "next/server";
import { getClientIp } from "@/lib/security";
import { rateLimit } from "@/lib/rate-limit";
import {
  checkTorobPayEligibility,
  isTorobPayAmountSupported,
  isTorobPayCredentialsConfigured,
  TorobPayError,
} from "@/lib/torobpay";

export async function GET(req: Request) {
  const ip = getClientIp(req);
  const limit = await rateLimit("torobpay-availability:" + ip, { failClosedOnStoreError: true });
  if (limit.unavailable) {
    return NextResponse.json({ success: false, available: false, message: "سامانه بررسی اعتبار موقتاً در دسترس نیست." }, { status: 503 });
  }
  if (!limit.success) {
    return NextResponse.json({ success: false, available: false, message: "تعداد درخواست‌ها زیاد است." }, { status: 429 });
  }

  const amount = Number(new URL(req.url).searchParams.get("amount"));
  if (!isTorobPayAmountSupported(amount)) {
    return NextResponse.json({ success: true, available: false, reason: "amount_not_supported" });
  }
  if (!isTorobPayCredentialsConfigured()) {
    return NextResponse.json({ success: true, available: false, reason: "not_configured" });
  }

  try {
    const result = await checkTorobPayEligibility(amount);
    return NextResponse.json({
      success: true,
      available: result.eligible === true,
      titleMessage: typeof result.title_message === "string" ? result.title_message : null,
      description: typeof result.description === "string" ? result.description : null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[TorobPay Availability]", error instanceof TorobPayError
      ? {
          code: error.code,
          retryable: error.retryable,
          message: error.message.slice(0, 200),
        }
      : {
          name: error instanceof Error ? error.name : "UnknownError",
          message: error instanceof Error ? error.message.slice(0, 200) : "Unexpected error",
        });
    return NextResponse.json({ success: false, available: false, reason: "provider_unavailable" }, { status: 503 });
  }
}
