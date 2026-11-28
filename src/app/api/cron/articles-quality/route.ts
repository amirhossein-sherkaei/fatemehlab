import { NextResponse } from 'next/server';
import { runArticleQualitySweep } from '@/lib/article-quality';

export const maxDuration = 60;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || cronSecret.length < 16) {
    console.error('[cron/articles-quality] CRON_SECRET is not configured or is too short.');
    return NextResponse.json({ success: false, message: 'Server misconfigured' }, { status: 500 });
  }

  if (request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await runArticleQualitySweep({ maxAiReviews: 2 });
    console.info('[cron/articles-quality] sweep complete', result);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error('[cron/articles-quality] sweep failed', error);
    return NextResponse.json({ success: false, message: 'Article quality sweep failed.' }, { status: 500 });
  }
}
