import { NextResponse } from 'next/server';
import { runMissingArticleCoversSweep } from '@/lib/article-cover-maintenance';

// FBL_ARTICLE_COVER_AUTOMATION_V17

// One image per daily execution keeps the job within conservative Vercel function limits.
export const maxDuration = 60;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || cronSecret.length < 16) {
    console.error('[cron/article-covers] CRON_SECRET is missing or too short.');
    return NextResponse.json({ success: false, message: 'Server misconfigured' }, { status: 500 });
  }

  if (request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await runMissingArticleCoversSweep({ maxCoversPerRun: 1 });
    console.info('[cron/article-covers] daily sweep complete', result);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error('[cron/article-covers] daily sweep failed', error);
    return NextResponse.json({ success: false, message: 'Article cover maintenance failed.' }, { status: 500 });
  }
}
