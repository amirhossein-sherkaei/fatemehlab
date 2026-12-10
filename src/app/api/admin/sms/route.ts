import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAdmin } from '@/lib/auth';
import { validateOrigin, rejectCsrf } from '@/lib/security';
import { rateLimit } from '@/lib/rate-limit';
import { normalizeIranMobile } from '@/lib/sms-automation';
import {
  DEFAULT_SMS_SETTINGS,
  enqueueAdminTestSms,
  getSmsAutomationSettings,
  getSmsOutboxSnapshot,
  getSmsProviderDiagnostics,
  parseSmsAutomationSettings,
  processSmsOutboxBatch,
  refreshSmsDeliveryStatuses,
  retrySmsOutboxMessage,
  saveSmsAutomationSettings,
} from '@/lib/sms-automation';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const settingsSchema = z.object({
  enabled: z.boolean(),
  adminPhones: z.array(z.string().max(32)).max(5),
  events: z.record(z.string(), z.boolean()),
  thresholds: z.object({ lowStock: z.number().int().min(0).max(1000), highValueToman: z.number().int().min(0).max(2_000_000_000), unpaidOrderAfterMinutes: z.number().int().min(15).max(1440), creditLowRemainingSms: z.number().int().min(0).max(1000000) }),
  dailyReport: z.object({ enabled: z.boolean(), hour: z.number().int().min(0).max(23) }),
  templateIds: z.record(z.string(), z.union([z.number().int().positive(), z.null()])),
});

export async function GET() {
  try {
    await verifyAdmin();
    const [settings, snapshot, diagnostics] = await Promise.all([
      getSmsAutomationSettings(),
      getSmsOutboxSnapshot(),
      getSmsProviderDiagnostics(),
    ]);
    return NextResponse.json({ success: true, settings, snapshot, diagnostics, defaults: DEFAULT_SMS_SETTINGS }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED' || error?.message === 'FORBIDDEN') return NextResponse.json({ message: 'دسترسی غیرمجاز' }, { status: 401 });
    console.error('[admin/sms/get]', String(error?.message || 'unknown'));
    return NextResponse.json({ message: 'دریافت اطلاعات مرکز پیامک ناموفق بود. ابتدا مهاجرت پایگاه داده را اجرا کنید.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { valid } = validateOrigin(req);
  if (!valid) return rejectCsrf(req);
  try {
    await verifyAdmin();
    const body = await req.json();
    const action = typeof body?.action === 'string' ? body.action : '';

    if (action === 'saveSettings') {
      const parsed = settingsSchema.safeParse(body.settings);
      if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message || 'تنظیمات پیامک معتبر نیست.' }, { status: 400 });
      const settings = await saveSmsAutomationSettings(parseSmsAutomationSettings(parsed.data));
      return NextResponse.json({ success: true, settings, message: 'تنظیمات ذخیره شد.' });
    }

    if (action === 'testSend') {
      const phone = z.string().min(8).max(32).safeParse(body.phone);
      if (!phone.success || !normalizeIranMobile(phone.data)) return NextResponse.json({ message: 'شماره مقصد معتبر نیست.' }, { status: 400 });
      const limit = await rateLimit(`admin-sms-test:${normalizeIranMobile(phone.data)}`, { failClosedOnStoreError: true });
      if (!limit.success) return NextResponse.json({ message: 'برای جلوگیری از ارسال ناخواسته، دفعات تست محدود شده است. کمی بعد دوباره امتحان کنید.' }, { status: 429 });
      const messageId = await enqueueAdminTestSms(phone.data);
      const result = await processSmsOutboxBatch(1, messageId);
      return NextResponse.json({ success: true, messageId, result, message: 'پیامک آزمایشی برای همین شماره پردازش شد؛ نتیجه را در تاریخچه ببینید.' });
    }

    if (action === 'process') {
      const result = await processSmsOutboxBatch(20);
      return NextResponse.json({ success: true, result, message: 'صف پیامک پردازش شد.' });
    }

    if (action === 'retry') {
      const id = z.string().uuid().safeParse(body.id);
      if (!id.success) return NextResponse.json({ message: 'شناسه پیامک معتبر نیست.' }, { status: 400 });
      const retried = await retrySmsOutboxMessage(id.data);
      if (!retried) return NextResponse.json({ message: 'این پیامک در وضعیت قابل ارسال مجدد نیست. پیامک نامشخص عمداً برای جلوگیری از ارسال تکراری، خودکار تکرار نمی‌شود.' }, { status: 409 });
      const result = await processSmsOutboxBatch(1, id.data);
      return NextResponse.json({ success: true, result, message: 'همین پیامک برای ارسال مجدد پردازش شد.' });
    }

    if (action === 'refreshDelivery') {
      const result = await refreshSmsDeliveryStatuses(40);
      return NextResponse.json({ success: true, result, message: 'گزارش تحویل از SMS.ir به‌روزرسانی شد.' });
    }

    if (action === 'refreshProvider') {
      const diagnostics = await getSmsProviderDiagnostics();
      return NextResponse.json({ success: true, diagnostics });
    }

    return NextResponse.json({ message: 'عملیات درخواستی شناخته نشد.' }, { status: 400 });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED' || error?.message === 'FORBIDDEN') return NextResponse.json({ message: 'دسترسی غیرمجاز' }, { status: 401 });
    console.error('[admin/sms/post]', String(error?.message || 'unknown'));
    return NextResponse.json({ message: 'عملیات مرکز پیامک انجام نشد.' }, { status: 500 });
  }
}
