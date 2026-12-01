import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { generateAndPublishHomeBanner } from '@/lib/home-banner-ai';
import { verifyAdmin } from '@/lib/auth';
import { getClientIp, rejectCsrf, validateOrigin } from '@/lib/security';
import { rateLimit } from '@/lib/rate-limit';

export const maxDuration = 60;

export async function POST(request: Request) {
  const origin = validateOrigin(request);
  if (!origin.valid) return rejectCsrf(request);

  try {
    await verifyAdmin();
    const limit = await rateLimit(`home-banner-ai:${getClientIp(request)}`, { failClosedOnStoreError: true });
    if (limit.unavailable) {
      return NextResponse.json({ success: false, message: 'سرویس محدودسازی درخواست موقتاً در دسترس نیست.' }, { status: 503 });
    }
    if (!limit.success) {
      return NextResponse.json({ success: false, message: 'تعداد درخواست‌های تولید تصویر زیاد است؛ کمی بعد دوباره تلاش کن.' }, { status: 429 });
    }

    const result = await generateAndPublishHomeBanner();
    revalidatePath('/');
    revalidatePath('/admin/banners');
    return NextResponse.json({
      success: true,
      slide: result.slide,
      config: result.config,
      message: 'بنر هوشمند ساخته و به اسلایدر فعال اضافه شد.',
    });
  } catch (error) {
    if (error instanceof Error && ['UNAUTHORIZED', 'FORBIDDEN'].includes(error.message)) {
      return NextResponse.json({ success: false, message: 'دسترسی غیرمجاز' }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'HOME_BANNER_AI_FAILED';
    const capacity = message === 'HOME_BANNER_SLIDER_FULL_MANUAL_SLIDES_PROTECTED';
    console.error('[admin/home-banner-ai]', message);
    return NextResponse.json({
      success: false,
      message: capacity
        ? 'اسلایدر پر است و بنر دستی برای جایگزینی وجود ندارد؛ ابتدا یک اسلاید را حذف یا غیرفعال کن.'
        : 'تولید بنر ناموفق بود. اتصال Cloudflare AI و Vercel Blob را بررسی کن و دوباره تلاش کن.',
    }, { status: capacity ? 409 : 500 });
  }
}
