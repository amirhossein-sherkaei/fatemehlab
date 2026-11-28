import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAdmin } from '@/lib/auth';
import { validateOrigin, rejectCsrf, getClientIp } from '@/lib/security';
import { rateLimit } from '@/lib/rate-limit';
import { generateArticleDraft } from '@/lib/ai-text';
import { sanitizeArticleContent, extractArticlePlainText } from '@/lib/article-content-sanitize';

export const maxDuration = 60;

const requestSchema = z.object({
  title: z.string().trim().min(3, 'عنوان مقاله حداقل ۳ حرف باشد.').max(180),
  category: z.enum(['education', 'buying-guide', 'skincare', 'haircare', 'makeup']),
  excerpt: z.string().trim().max(700).optional().default(''),
  brief: z.string().trim().max(2400).optional().default(''),
  targetKeywords: z.array(z.string().trim().min(1).max(70)).max(8).optional().default([]),
});

export async function POST(request: Request) {
  const { valid: originValid } = validateOrigin(request);
  if (!originValid) return rejectCsrf(request);

  try {
    await verifyAdmin();
  } catch {
    return NextResponse.json({ success: false, message: 'برای تولید مقاله باید وارد پنل مدیریت شوید.' }, { status: 401 });
  }

  const ip = getClientIp(request);
  const limit = await rateLimit(`article-ai-draft:${ip}`, { failClosedOnStoreError: true });
  if (limit.unavailable) {
    return NextResponse.json({ success: false, message: 'سرویس محدودسازی درخواست فعلاً در دسترس نیست. کمی بعد دوباره تلاش کنید.' }, { status: 503 });
  }
  if (!limit.success) {
    return NextResponse.json({ success: false, message: 'تعداد درخواست‌های تولید مقاله زیاد است. یک دقیقه دیگر دوباره تلاش کنید.' }, { status: 429 });
  }

  try {
    const body = requestSchema.parse(await request.json());
    const draft = await generateArticleDraft(body);
    const safeContent = sanitizeArticleContent(draft.content);
    const wordCount = extractArticlePlainText(safeContent).split(/\s+/).filter(Boolean).length;

    if (wordCount < 250) {
      return NextResponse.json({ success: false, message: 'متن تولیدشده کوتاه یا ناقص بود. دوباره تلاش کنید یا موضوع را دقیق‌تر بنویسید.' }, { status: 502 });
    }

    return NextResponse.json({
      success: true,
      draft: { ...draft, content: safeContent, wordCount },
      notice: 'این متن پیش‌نویس هوش مصنوعی است و پیش از انتشار باید توسط مدیر بررسی شود.',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, message: error.issues[0]?.message || 'اطلاعات ورودی معتبر نیست.' }, { status: 400 });
    }
    if (error instanceof Error && error.message === 'AI_NOT_CONFIGURED') {
      return NextResponse.json({ success: false, message: 'سرویس تولید متن در محیط سرور کامل پیکربندی نشده است. تنظیمات Cloudflare Workers AI یا کلید LLM7 را بررسی کنید.' }, { status: 503 });
    }
    if (error instanceof Error && error.message === 'AI_GENERATED_CONTENT_TOO_SHORT') {
      return NextResponse.json({ success: false, message: 'مدل متن کاملی برنگرداند. دوباره تلاش کنید.' }, { status: 502 });
    }
    console.error('[admin/article-ai-draft] generation failed', error);
    return NextResponse.json({ success: false, message: 'تولید مقاله ناموفق بود. اتصال مدل را بررسی کنید و دوباره تلاش کنید.' }, { status: 502 });
  }
}
