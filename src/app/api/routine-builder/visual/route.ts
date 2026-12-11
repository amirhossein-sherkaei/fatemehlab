import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { siteSettings } from '@/db/schema';
import { generateArticleCover } from '@/lib/ai-image';
import { verifyAdmin } from '@/lib/auth';
import { validateOrigin, rejectCsrf, getClientIp } from '@/lib/security';
import { rateLimit } from '@/lib/rate-limit';
import { revalidatePath } from 'next/cache';

export const maxDuration = 60;
const SETTING_KEY = 'beautyRoutineHero';

export async function POST(request: Request) {
  const { valid: originValid } = validateOrigin(request);
  if (!originValid) return rejectCsrf(request);

  try {
    await verifyAdmin();
  } catch {
    return NextResponse.json({ success: false, message: 'دسترسی غیرمجاز.' }, { status: 401 });
  }

  const ip = getClientIp(request);
  const limit = await rateLimit(`beauty-routine-visual:${ip}`, { failClosedOnStoreError: true });
  if (limit.unavailable) {
    return NextResponse.json({ success: false, message: 'سرویس محدودسازی درخواست در دسترس نیست.' }, { status: 503 });
  }
  if (!limit.success) {
    return NextResponse.json({ success: false, message: 'درخواست تولید تصویر زیاد است. کمی بعد دوباره تلاش کنید.' }, { status: 429 });
  }

  try {
    const [existing] = await db.select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, SETTING_KEY))
      .limit(1);
    const current = existing?.value as { imageUrl?: unknown } | null | undefined;
    const submitted = await request.json().catch(() => ({})) as Record<string, unknown>;
    const force = submitted.force === true;

    if (!force && typeof current?.imageUrl === 'string' && current.imageUrl.startsWith('https://')) {
      return NextResponse.json({ success: true, imageUrl: current.imageUrl, reused: true }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const imageUrl = await generateArticleCover(
      'تصویر هویت بصری روتین‌ساز هوشمند فاطمه بیوتی لند',
      'skincare',
      {
        excerpt: 'A premium visual identity image for a personalized skincare and haircare routine discovery experience.',
        content: 'Create a refined editorial still life that communicates thoughtful daily skincare and haircare. The visual should feature a small, elegant selection of generic cosmetic textures and containers, warm porcelain ivory, restrained powder blush and dusty rose accents, soft diffused daylight, realistic shadows, tactile glass and ceramic details, sophisticated negative space. No readable text, no logos, no labels, no people, no medical imagery, no claims, no unrelated props. This is a fixed brand hero visual, not a depiction of any specific store product.',
        execution: {
          maxDurationMs: 52_000,
          artDirectionTimeoutMs: 6_000,
          imageTimeoutMs: 38_000,
          maxAttempts: 1,
        },
      },
    );

    const value = { imageUrl, generatedAt: new Date().toISOString(), generator: 'existing-article-cover-ai' };
    await db.insert(siteSettings)
      .values({ key: SETTING_KEY, value })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { value, updatedAt: new Date() },
      });

    revalidatePath('/routine-builder');
    revalidatePath('/');

    return NextResponse.json({ success: true, imageUrl, reused: false }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[beauty-routine-visual] generation failed', String((error as Error)?.message || error).slice(0, 160));
    const message = String((error as Error)?.message || '').includes('NOT_CONFIGURED')
      ? 'تنظیمات هوش مصنوعی تصویر یا فضای ذخیره‌سازی در سرور کامل نیست.'
      : 'ساخت تصویر اختصاصی صفحه ناموفق بود. بعداً دوباره تلاش کنید.';
    return NextResponse.json({ success: false, message }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
