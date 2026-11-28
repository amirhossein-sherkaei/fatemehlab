import { NextResponse } from 'next/server';
import { validateOrigin, rejectCsrf } from '@/lib/security';
import { verifyAdmin } from '@/lib/auth';
import { runArticleQualityCheck, restoreArticleBeforeQualityFix } from '@/lib/article-quality';

export const maxDuration = 40;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { valid: originValid } = validateOrigin(req);
  if (!originValid) return rejectCsrf(req);

  try {
    await verifyAdmin();
    const { id } = await params;
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) {
      return NextResponse.json({ success: false, message: 'شناسه مقاله معتبر نیست.' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    if (body?.action === 'restore') {
      const content = await restoreArticleBeforeQualityFix(id);
      return NextResponse.json({ success: true, restored: true, content });
    }

    const report = await runArticleQualityCheck(id, { allowAI: true });
    return NextResponse.json({ success: true, report });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, message: 'دسترسی غیرمجاز.' }, { status: 401 });
    }
    if (error?.message === 'ARTICLE_NOT_FOUND') {
      return NextResponse.json({ success: false, message: 'مقاله پیدا نشد.' }, { status: 404 });
    }
    if (error?.message === 'NO_RESTORE_VERSION') {
      return NextResponse.json({ success: false, message: 'نسخه پشتیبان قابل‌بازگردانی وجود ندارد.' }, { status: 409 });
    }
    console.error('[admin/article-quality]', error);
    return NextResponse.json({ success: false, message: 'بررسی کیفیت مقاله ناموفق بود.' }, { status: 500 });
  }
}
