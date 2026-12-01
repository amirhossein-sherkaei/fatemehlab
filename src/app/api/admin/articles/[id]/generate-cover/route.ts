import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { articles } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { generateArticleCover } from '@/lib/ai-image';
import { verifyAdmin } from '@/lib/auth';
import { validateOrigin, rejectCsrf, getClientIp } from '@/lib/security';
import { rateLimit } from '@/lib/rate-limit';

const ARTICLE_CATEGORIES = new Set(['education', 'buying-guide', 'skincare', 'haircare', 'makeup']);

function boundedText(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== 'string') return fallback;
  const clean = value.trim();
  return clean ? clean.slice(0, maxLength) : fallback;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { valid: originValid } = validateOrigin(request);
  if (!originValid) return rejectCsrf(request);

  try {
    await verifyAdmin();
  } catch {
    return NextResponse.json({ success: false, message: 'دسترسی غیرمجاز' }, { status: 401 });
  }

  const ip = getClientIp(request);
  const limit = await rateLimit(`article-cover:${ip}`);
  if (!limit.success) {
    return NextResponse.json({ success: false, message: 'تعداد درخواست‌های تولید تصویر زیاد است.' }, { status: 429 });
  }

  try {
    const { id } = await params;
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) {
      return NextResponse.json({ success: false, message: 'شناسه مقاله معتبر نیست.' }, { status: 400 });
    }

    const [article] = await db.select({
      id: articles.id,
      title: articles.title,
      category: articles.category,
      excerpt: articles.excerpt,
      content: articles.content,
    }).from(articles).where(eq(articles.id, id)).limit(1);

    if (!article) return NextResponse.json({ success: false, message: 'مقاله یافت نشد' }, { status: 404 });

    const submitted = await request.json().catch(() => ({})) as Record<string, unknown>;
    const title = boundedText(submitted.title, article.title, 240);
    const excerpt = boundedText(submitted.excerpt, article.excerpt || '', 1500);
    const content = boundedText(submitted.content, article.content, 24_000);
    const requestedCategory = boundedText(submitted.category, article.category, 80);
    const category = ARTICLE_CATEGORIES.has(requestedCategory) ? requestedCategory : article.category;

    if (!title) return NextResponse.json({ success: false, message: 'عنوان مقاله برای تولید کاور خالی است.' }, { status: 400 });

    const coverImage = await generateArticleCover(title, category, { excerpt, content });
    await db.update(articles).set({ coverImage, updatedAt: new Date() }).where(eq(articles.id, id));

    return NextResponse.json({
      success: true,
      coverImage,
      message: 'کاور اختصاصی بر اساس موضوع و محتوای مقاله تولید شد.',
    });
  } catch (error) {
    console.error('[admin/article-cover]', error);
    const detail = String((error as Error)?.message || '');
    const message = detail.includes('NOT_CONFIGURED')
      ? 'تنظیمات سرویس تولید تصویر یا فضای ذخیره‌سازی کامل نیست.'
      : 'تولید تصویر کاور ناموفق بود. لطفاً دوباره تلاش کنید.';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
