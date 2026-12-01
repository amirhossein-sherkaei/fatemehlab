import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { generateAndPublishHomeBanner, getHomeBannerConfig } from '@/lib/home-banner-ai';
import { getLatestAiBannerDate } from '@/lib/home-banner-config';

export const maxDuration = 60;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || cronSecret.length < 16) {
    console.error('[cron/home-banners] CRON_SECRET is missing or too short.');
    return NextResponse.json({ success: false, message: 'Server misconfigured' }, { status: 500 });
  }
  if (request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await getHomeBannerConfig();
    if (!config.aiAutomation.enabled) {
      return NextResponse.json({ success: true, skipped: true, reason: 'automation_disabled' });
    }

    const latest = getLatestAiBannerDate(config);
    const intervalMs = config.aiAutomation.everyDays * 24 * 60 * 60 * 1000;
    if (latest && Date.now() - latest.getTime() < intervalMs) {
      return NextResponse.json({
        success: true,
        skipped: true,
        reason: 'interval_not_reached',
        nextEligibleAt: new Date(latest.getTime() + intervalMs).toISOString(),
      });
    }

    const result = await generateAndPublishHomeBanner();
    revalidatePath('/');
    revalidatePath('/admin/banners');
    console.info('[cron/home-banners] One new branded AI banner was generated and published.', result.slide.id);
    return NextResponse.json({ success: true, generated: true, slideId: result.slide.id });
  } catch (error) {
    console.error('[cron/home-banners] generation failed:', String((error as Error)?.message || error));
    return NextResponse.json({ success: false, message: 'Homepage banner automation failed.' }, { status: 500 });
  }
}
