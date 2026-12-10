import { NextResponse } from 'next/server';
import { enqueueDailySmsSummaryIfDue, enqueueLowCreditSmsAlertIfNeeded, enqueueStaleUnpaidOrderAlerts, processSmsOutboxBatch, refreshSmsDeliveryStatuses } from '@/lib/sms-automation';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

async function runSmsAutomationCron(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || cronSecret.length < 16) {
    console.error('[cron/sms-outbox] CRON_SECRET is missing or too short.');
    return NextResponse.json({ success: false, message: 'Server misconfigured' }, { status: 500 });
  }
  if (request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  try {
    const dailySummaryQueued = await enqueueDailySmsSummaryIfDue();
    const creditAlert = await enqueueLowCreditSmsAlertIfNeeded();
    const unpaidOrderAlertsQueued = await enqueueStaleUnpaidOrderAlerts();
    const queue = await processSmsOutboxBatch(15);
    const delivery = await refreshSmsDeliveryStatuses(15);
    return NextResponse.json({ success: true, dailySummaryQueued, creditAlert, unpaidOrderAlertsQueued, queue, delivery });
  } catch (error) {
    console.error('[cron/sms-outbox] worker failed:', String((error as Error)?.message || 'unknown'));
    return NextResponse.json({ success: false, message: 'SMS automation worker failed.' }, { status: 500 });
  }
}

// Vercel Cron invokes GET requests. POST is kept for manual/compatible invocations.
export async function GET(request: Request) { return runSmsAutomationCron(request); }
export async function POST(request: Request) { return runSmsAutomationCron(request); }
