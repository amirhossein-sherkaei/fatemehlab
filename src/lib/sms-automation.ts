import 'server-only';
import { after } from 'next/server';
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, lt, notExists, or, sql } from 'drizzle-orm';
import { Smsir } from 'sms-typescript';
import { db } from '@/lib/db';
import { customers, orders, paymentAttempts, products, siteSettings, smsOutbox, stockNotifications } from '@/db/schema';

import {
  DEFAULT_SMS_SETTINGS,
  normalizeIranMobile,
  parseSmsAutomationSettings,
  SMS_TEMPLATE_KEYS,
  type SmsAutomationSettings,
  type SmsEventKey,
  type SmsTemplateKey,
} from '@/lib/sms-automation-settings';
export { DEFAULT_SMS_SETTINGS, normalizeIranMobile, parseSmsAutomationSettings };

export const SMS_SETTINGS_KEY = 'smsAutomation';

function normalizeDigits(value: unknown): string {
  return String(value ?? '')
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/\D/g, '');
}

function positiveId(value: unknown): number | null {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function safeText(value: unknown, max = 500): string {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Isolate SMS enqueue work from order/payment transactions with a PostgreSQL savepoint. */
async function runSmsSavepoint<T>(
  tx: any,
  label: string,
  work: (savepoint: any) => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await tx.transaction(async (savepoint: any) => work(savepoint));
  } catch (error) {
    console.error(`[sms/${label}] enqueue skipped; business transaction preserved:`, safeText((error as any)?.message ?? 'queue_error', 180));
    return fallback;
  }
}

export async function getSmsAutomationSettings(executor: any = db): Promise<SmsAutomationSettings> {
  const [row] = await executor.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, SMS_SETTINGS_KEY)).limit(1);
  return parseSmsAutomationSettings(row?.value);
}

export async function saveSmsAutomationSettings(nextValue: unknown): Promise<SmsAutomationSettings> {
  const next = parseSmsAutomationSettings(nextValue);
  await db.insert(siteSettings).values({ key: SMS_SETTINGS_KEY, value: next })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value: next, updatedAt: new Date() } });

  // Previously blocked customer messages become eligible after their template IDs are configured.
  const templateToEvent: Record<SmsTemplateKey, SmsEventKey> = {
    orderReceived: 'customerOrderReceived', paymentConfirmed: 'customerPaymentConfirmed', paymentFailed: 'customerPaymentFailed',
    processing: 'customerProcessing', shipped: 'customerShipped', delivered: 'customerDelivered',
    cancelled: 'customerCancelled', refunded: 'customerRefunded', supportReply: 'customerSupportReply',
    backInStock: 'customerBackInStock',
  };
  for (const key of SMS_TEMPLATE_KEYS) {
    const templateId = next.templateIds[key] ?? getEnvironmentTemplateId(key);
    if (templateId && next.events[templateToEvent[key]]) {
      const eventType = templateToEvent[key];
      await db.update(smsOutbox).set({ status: 'pending', templateId, lastError: null, nextAttemptAt: new Date(), updatedAt: new Date() })
        .where(and(eq(smsOutbox.status, 'blocked'), eq(smsOutbox.eventType, eventType), eq(smsOutbox.messageType, 'template'), sql`${smsOutbox.lastError} LIKE 'template_not_configured:%'`));
    }
  }
  // Re-enable messages deliberately paused because their event was disabled before dispatch.
  if (next.enabled) {
    for (const eventType of Object.keys(next.events) as SmsEventKey[]) {
      if (!next.events[eventType]) continue;
      await db.update(smsOutbox).set({ status: 'pending', lastError: null, nextAttemptAt: new Date(), updatedAt: new Date() })
        .where(and(eq(smsOutbox.status, 'blocked'), eq(smsOutbox.eventType, eventType), eq(smsOutbox.lastError, 'event_disabled_before_dispatch')));
    }
  }
  if (next.enabled && next.events.customerBackInStock) {
    const pendingRestocks = await db.select({ id: products.id, name: products.name })
      .from(products).innerJoin(stockNotifications, eq(stockNotifications.productId, products.id))
      .where(and(gt(products.stock, 0), eq(products.status, 'published'), eq(stockNotifications.status, 'pending')))
      .limit(500);
    const uniqueProducts = new Map<string, string>();
    for (const product of pendingRestocks) uniqueProducts.set(product.id, product.name);
    for (const [id, name] of uniqueProducts) await db.transaction((tx) => enqueueRestockNotifications(tx, { id, name }));
  }
  return next;
}

function getEnvironmentTemplateId(key: SmsTemplateKey): number | null {
  const envNames: Record<SmsTemplateKey, string> = {
    orderReceived: 'SMSIR_ORDER_RECEIVED_TEMPLATE_ID',
    paymentConfirmed: 'SMSIR_PAYMENT_CONFIRMED_TEMPLATE_ID',
    paymentFailed: 'SMSIR_PAYMENT_FAILED_TEMPLATE_ID',
    processing: 'SMSIR_PROCESSING_TEMPLATE_ID',
    shipped: 'SMSIR_ORDER_TEMPLATE_ID',
    delivered: 'SMSIR_DELIVERED_TEMPLATE_ID',
    cancelled: 'SMSIR_CANCELLED_TEMPLATE_ID',
    refunded: 'SMSIR_REFUNDED_TEMPLATE_ID',
    supportReply: 'SMSIR_SUPPORT_TEMPLATE_ID',
    backInStock: 'SMSIR_STOCK_TEMPLATE_ID',
  };
  return positiveId(process.env[envNames[key]]);
}

export async function enqueueAdminSms(
  tx: any,
  input: { idempotencyKey: string; eventType: SmsEventKey; messageText: string; metadata?: Record<string, string | number | boolean | null> },
): Promise<void> {
  await runSmsSavepoint(tx, 'enqueue-admin', async (savepoint) => {
    const settings = await getSmsAutomationSettings(savepoint);
    if (!settings.enabled || !settings.events[input.eventType]) return false;
    for (const recipient of settings.adminPhones) {
      await savepoint.insert(smsOutbox).values({
        idempotencyKey: `${input.idempotencyKey}:admin:${recipient}`,
        eventType: input.eventType,
        recipientType: 'admin',
        recipient,
        messageType: 'text',
        messageText: safeText(input.messageText, 1200),
        metadata: input.metadata ?? {},
      }).onConflictDoNothing({ target: smsOutbox.idempotencyKey });
    }
    return true;
  }, false);
}

export async function enqueueCustomerSms(
  tx: any,
  input: {
    idempotencyKey: string;
    eventType: SmsEventKey;
    templateKey: SmsTemplateKey;
    recipient: string;
    params: Array<{ name: string; value: string | number }>;
    sourceType?: string;
    sourceId?: string;
    metadata?: Record<string, string | number | boolean | null>;
  },
): Promise<void> {
  const phone = normalizeIranMobile(input.recipient);
  if (!phone) return;
  await runSmsSavepoint(tx, 'enqueue-customer', async (savepoint) => {
    const settings = await getSmsAutomationSettings(savepoint);
    if (!settings.enabled || !settings.events[input.eventType]) return false;
    const templateId = settings.templateIds[input.templateKey] ?? getEnvironmentTemplateId(input.templateKey);
    const blocked = !templateId;
    const params = input.params.slice(0, 10).map((param) => ({ name: safeText(param.name, 50), value: safeText(param.value, 25) }));
    await savepoint.insert(smsOutbox).values({
      idempotencyKey: `${input.idempotencyKey}:customer:${phone}`,
      eventType: input.eventType,
      recipientType: 'customer',
      recipient: phone,
      messageType: 'template',
      templateId,
      templateParams: params,
      sourceType: input.sourceType ?? null,
      sourceId: input.sourceId ?? null,
      status: blocked ? 'blocked' : 'pending',
      lastError: blocked ? `template_not_configured:${input.templateKey}` : null,
      metadata: input.metadata ?? {},
    }).onConflictDoNothing({ target: smsOutbox.idempotencyKey });
    return true;
  }, false);
}

export async function enqueueRestockNotifications(tx: any, product: { id: string; name: string }): Promise<number> {
  return runSmsSavepoint(tx, 'restock-notifications', async (savepoint) => {
    const pending = await savepoint.select({ id: stockNotifications.id, phoneOrEmail: stockNotifications.phoneOrEmail })
      .from(stockNotifications)
      .where(and(eq(stockNotifications.productId, product.id), eq(stockNotifications.status, 'pending')))
      .orderBy(asc(stockNotifications.createdAt)).limit(100);
    let queued = 0;
    for (const request of pending) {
      const phone = normalizeIranMobile(request.phoneOrEmail);
      if (!phone) continue; // Email is not sent until a provider is configured.
      await enqueueCustomerSms(savepoint, {
        idempotencyKey: `stock-restock:${request.id}`,
        eventType: 'customerBackInStock',
        templateKey: 'backInStock',
        recipient: phone,
        params: [{ name: 'ProductName', value: product.name.slice(0, 25) }],
        sourceType: 'stock_notification',
        sourceId: request.id,
        metadata: { productId: product.id },
      });
      queued++;
    }
    return queued;
  }, 0);
}

function getSmsir(): Smsir {
  const apiKey = process.env.SMSIR_API_KEY;
  const rawLine = process.env.SMSIR_LINE_NUMBER;
  const line = normalizeDigits(rawLine);
  const lineNumber = Number(line);
  if (!apiKey || !Number.isSafeInteger(lineNumber) || lineNumber <= 0) {
    throw new Error('SMS_PROVIDER_NOT_CONFIGURED');
  }
  return new Smsir(apiKey, lineNumber);
}

function errorStatus(error: any): number | null {
  const candidate = Number(error?.response?.status ?? error?.status ?? error?.statusCode ?? error?.response?.data?.statusCode);
  return Number.isFinite(candidate) && candidate > 0 ? candidate : null;
}

function nextRetry(attempt: number): Date {
  const minutes = [1, 5, 15, 60, 180][Math.min(Math.max(attempt - 1, 0), 4)];
  return new Date(Date.now() + minutes * 60_000);
}

async function markFailure(row: typeof smsOutbox.$inferSelect, error: unknown, responseStatus?: number | null) {
  const statusCode = responseStatus ?? errorStatus(error);
  const message = safeText((error as any)?.response?.data?.message ?? (error as any)?.message ?? 'SMS_PROVIDER_ERROR', 300);
  const transient = statusCode === 429 || (statusCode !== null && statusCode >= 500);
  const noResponse = statusCode === null;
  const canRetry = transient && row.attempts < row.maxAttempts;
  await db.update(smsOutbox).set({
    status: canRetry ? 'retry' : noResponse ? 'unknown' : 'failed',
    nextAttemptAt: canRetry ? nextRetry(row.attempts) : row.nextAttemptAt,
    lockedAt: null,
    lastError: message,
    updatedAt: new Date(),
  }).where(eq(smsOutbox.id, row.id));
}

export async function processSmsOutboxBatch(limit = 10, onlyMessageId?: string): Promise<{ processed: number; sent: number; failed: number; unknown: number }> {
  const summary = { processed: 0, sent: 0, failed: 0, unknown: 0 };
  const boundedLimit = Math.min(25, Math.max(1, Math.trunc(limit)));
  const staleBefore = new Date(Date.now() - 10 * 60_000);
  // A worker that vanished while the provider call was in flight is ambiguous: never auto-send it again.
  await db.update(smsOutbox).set({ status: 'unknown', lockedAt: null, lastError: 'worker_lease_expired_delivery_unknown', updatedAt: new Date() })
    .where(and(eq(smsOutbox.status, 'processing'), lt(smsOutbox.updatedAt, staleBefore)));

  for (let index = 0; index < boundedLimit; index++) {
    const workerSettings = await getSmsAutomationSettings();
    const eligibility = workerSettings.enabled
      ? inArray(smsOutbox.status, ['pending', 'retry'])
      : and(inArray(smsOutbox.status, ['pending', 'retry']), eq(smsOutbox.eventType, 'adminTest'));
    const claimed = await db.transaction(async (tx) => {
      const [row] = await tx.select().from(smsOutbox)
        .where(and(eligibility, lte(smsOutbox.nextAttemptAt, new Date()), ...(onlyMessageId ? [eq(smsOutbox.id, onlyMessageId)] : [])))
        .orderBy(asc(smsOutbox.createdAt))
        .limit(1)
        .for('update', { skipLocked: true });
      if (!row) return null;
      const [updated] = await tx.update(smsOutbox).set({
        status: 'processing', attempts: sql`${smsOutbox.attempts} + 1`, lockedAt: new Date(), updatedAt: new Date(),
      }).where(eq(smsOutbox.id, row.id)).returning();
      return updated ?? null;
    });
    if (!claimed) break;

    summary.processed++;
    // Re-check live settings after claiming the row. A toggle may have changed while it was queued.
    const dispatchSettings = await getSmsAutomationSettings();
    const claimedEvent = claimed.eventType as SmsEventKey;
    if (claimed.eventType !== 'adminTest' && (!dispatchSettings.enabled || !dispatchSettings.events[claimedEvent])) {
      await db.update(smsOutbox).set({
        status: 'blocked', lockedAt: null, lastError: 'event_disabled_before_dispatch', updatedAt: new Date(),
      }).where(eq(smsOutbox.id, claimed.id));
      summary.failed++;
      continue;
    }
    try {
      const sms = getSmsir();
      let response: any;
      if (claimed.messageType === 'template') {
        if (!claimed.templateId || claimed.templateId <= 0) {
          await db.update(smsOutbox).set({ status: 'blocked', lockedAt: null, lastError: 'template_not_configured', updatedAt: new Date() }).where(eq(smsOutbox.id, claimed.id));
          summary.failed++;
          continue;
        }
        response = await sms.sendVerifyCode(claimed.recipient, claimed.templateId, claimed.templateParams ?? []);
      } else {
        response = await sms.sendBulk(claimed.messageText || '', [claimed.recipient]);
      }

      const providerStatus = Number(response?.status);
      const data = response?.data ?? {};
      const messageIds = Array.isArray(data?.messageIds) ? data.messageIds : [];
      const messageIdValue = data?.messageId ?? messageIds[0] ?? null;
      const messageId = messageIdValue !== null && messageIdValue !== undefined && Number(messageIdValue) > 0 ? String(messageIdValue) : null;
      const packId = data?.packId ? String(data.packId).slice(0, 120) : null;
      const cost = Number(data?.cost);

      if (providerStatus !== 1 || (messageIdValue !== null && messageIdValue !== undefined && Number(messageIdValue) <= 0) || (Array.isArray(data?.messageIds) && messageIds.length > 0 && (Number(messageIds[0]) === 0 || messageIds[0] == null))) {
        const providerMessage = safeText(response?.message ?? data?.message ?? (Number(messageIds[0]) === 0 ? 'شماره مقصد در فهرست مسدود سرویس است.' : 'SMS_PROVIDER_REJECTED'), 300);
        await db.update(smsOutbox).set({ status: 'failed', lockedAt: null, lastError: providerMessage, providerPackId: packId, updatedAt: new Date() }).where(eq(smsOutbox.id, claimed.id));
        summary.failed++;
        continue;
      }

      await db.update(smsOutbox).set({
        status: 'sent', lockedAt: null, lastError: null,
        providerMessageId: messageId,
        providerPackId: packId,
        providerCost: Number.isFinite(cost) ? String(data?.cost) : null,
        sentAt: new Date(), updatedAt: new Date(),
      }).where(eq(smsOutbox.id, claimed.id));
      if (claimed.sourceType === 'stock_notification' && claimed.sourceId) {
        await db.update(stockNotifications).set({ status: 'notified' })
          .where(and(eq(stockNotifications.id, claimed.sourceId), eq(stockNotifications.status, 'pending')));
      }
      summary.sent++;
    } catch (error) {
      if ((error as any)?.message === 'SMS_PROVIDER_NOT_CONFIGURED') {
        await db.update(smsOutbox).set({ status: 'blocked', lockedAt: null, lastError: 'SMSIR_API_KEY_OR_LINE_MISSING', updatedAt: new Date() }).where(eq(smsOutbox.id, claimed.id));
        summary.failed++;
        continue;
      }
      await markFailure(claimed, error);
      const state = errorStatus(error) === null ? 'unknown' : 'failed';
      if (state === 'unknown') summary.unknown++;
      else summary.failed++;
    }
  }
  return summary;
}


export function scheduleSmsOutboxProcessing(limit = 6): void {
  after(async () => {
    try {
      await processSmsOutboxBatch(limit);
    } catch (error) {
      console.error('[sms/outbox-after]', safeText((error as any)?.message ?? 'worker_failed', 200));
    }
  });
}

export async function refreshSmsDeliveryStatuses(limit = 30): Promise<{ checked: number; updated: number }> {
  const rows = await db.select({ id: smsOutbox.id, providerMessageId: smsOutbox.providerMessageId, deliveryState: smsOutbox.deliveryState })
    .from(smsOutbox)
    .where(and(eq(smsOutbox.status, 'sent'), isNotNull(smsOutbox.providerMessageId), or(isNull(smsOutbox.deliveryCheckedAt), lt(smsOutbox.deliveryCheckedAt, new Date(Date.now() - 60 * 60_000)))))
    .orderBy(sql`${smsOutbox.deliveryCheckedAt} ASC NULLS FIRST`, asc(smsOutbox.sentAt)).limit(Math.min(100, Math.max(1, limit)));
  if (rows.length === 0) return { checked: 0, updated: 0 };
  const sms = getSmsir();
  let updated = 0;
  for (const row of rows) {
    const messageId = positiveId(row.providerMessageId);
    if (messageId === null) {
      // SMS.ir reportMessage expects a numeric message ID. Skip malformed IDs safely.
      await db.update(smsOutbox).set({ deliveryCheckedAt: new Date(), updatedAt: new Date() }).where(eq(smsOutbox.id, row.id));
      continue;
    }
    try {
      const result: any = await sms.reportMessage(messageId);
      const state = Number(result?.data?.deliveryState ?? result?.data?.DeliveryState);
      if (Number.isFinite(state) && state !== row.deliveryState) {
        await db.update(smsOutbox).set({ deliveryState: state, deliveryCheckedAt: new Date(), updatedAt: new Date() }).where(eq(smsOutbox.id, row.id));
        updated++;
      } else {
        await db.update(smsOutbox).set({ deliveryCheckedAt: new Date() }).where(eq(smsOutbox.id, row.id));
      }
    } catch (error) {
      // Throttle failed report lookups too; otherwise a provider outage is polled every 15 minutes forever.
      await db.update(smsOutbox).set({ deliveryCheckedAt: new Date(), updatedAt: new Date() }).where(eq(smsOutbox.id, row.id));
      console.warn('[sms/delivery-report]', safeText((error as any)?.message ?? 'report_failed', 160));
    }
  }
  return { checked: rows.length, updated };
}

export async function getSmsProviderDiagnostics(): Promise<{ configured: boolean; credit: unknown; lines: unknown; error?: string }> {
  let sms: Smsir;
  try {
    sms = getSmsir();
  } catch {
    return { configured: false, credit: null, lines: null, error: 'SMSIR_API_KEY یا SMSIR_LINE_NUMBER تنظیم نشده است.' };
  }
  try {
    const [creditResult, lineResult] = await Promise.allSettled([sms.getCredit(), sms.getLineNumbers()]);
    const credit = creditResult.status === 'fulfilled' ? creditResult.value?.data ?? null : null;
    const lines = lineResult.status === 'fulfilled' ? lineResult.value?.data ?? null : null;
    const errors = [creditResult, lineResult].filter((result) => result.status === 'rejected').map((result: any) => safeText(result.reason?.message ?? 'خطای سرویس', 120));
    return { configured: true, credit, lines, ...(errors.length ? { error: errors.join(' | ') } : {}) };
  } catch (error) {
    return { configured: true, credit: null, lines: null, error: safeText((error as any)?.message ?? 'اتصال به SMS.ir برقرار نشد.', 240) };
  }
}

function tehranDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const read = (key: string) => parts.find((part) => part.type === key)?.value ?? '00';
  return { year: Number(read('year')), month: Number(read('month')), day: Number(read('day')), hour: Number(read('hour')), minute: Number(read('minute')) };
}



/**
 * Check SMS.ir credit at most once per hour and notify each admin at most once per Tehran day.
 * SMS.ir's credit endpoint returns remaining message credit (not a Rial amount).
 */
export async function enqueueLowCreditSmsAlertIfNeeded(): Promise<{ checked: boolean; credit: number | null; queued: number }> {
  const settings = await getSmsAutomationSettings();
  if (!settings.enabled || !settings.events.adminLowCredit || settings.adminPhones.length === 0 || settings.thresholds.creditLowRemainingSms <= 0) {
    return { checked: false, credit: null, queued: 0 };
  }

  const now = new Date();
  const lease = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('fatemehlab:sms-credit-monitor'))`);
    const [state] = await tx.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, 'smsAutomationCreditMonitor')).limit(1);
    const previous = state?.value && typeof state.value === 'object' ? state.value as Record<string, unknown> : {};
    const lastChecked = typeof previous.lastCheckedAt === 'string' ? Date.parse(previous.lastCheckedAt) : NaN;
    if (Number.isFinite(lastChecked) && now.getTime() - lastChecked < 60 * 60_000) return false;
    await tx.insert(siteSettings).values({ key: 'smsAutomationCreditMonitor', value: { ...previous, lastCheckedAt: now.toISOString() } })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value: { ...previous, lastCheckedAt: now.toISOString() }, updatedAt: now } });
    return true;
  });
  if (!lease) return { checked: false, credit: null, queued: 0 };

  let credit: number;
  try {
    const response: any = await getSmsir().getCredit();
    if (Number(response?.status) !== 1) throw new Error('SMSIR_CREDIT_LOOKUP_FAILED');
    credit = Number(response?.data);
    if (!Number.isFinite(credit) || credit < 0) throw new Error('SMSIR_CREDIT_VALUE_INVALID');
  } catch (error) {
    console.warn('[sms/credit-monitor]', safeText((error as any)?.message ?? 'credit_lookup_failed', 160));
    return { checked: true, credit: null, queued: 0 };
  }

  await db.insert(siteSettings).values({ key: 'smsAutomationCreditMonitor', value: { lastCheckedAt: now.toISOString(), lastKnownCredit: credit } })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value: { lastCheckedAt: now.toISOString(), lastKnownCredit: credit }, updatedAt: now } });
  if (credit > settings.thresholds.creditLowRemainingSms) return { checked: true, credit, queued: 0 };

  const parts = tehranDateParts(now);
  const dayKey = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
  let queued = 0;
  await db.transaction(async (tx) => {
    for (const phone of settings.adminPhones) {
      const inserted = await tx.insert(smsOutbox).values({
        idempotencyKey: `sms-low-credit:${dayKey}:${phone}`,
        eventType: 'adminLowCredit', recipientType: 'admin', recipient: phone,
        messageType: 'text',
        messageText: `هشدار کاهش اعتبار پنل پیامک\nاعتبار باقی‌مانده SMS.ir: ${credit.toLocaleString('fa-IR')} پیامک\nآستانه هشدار: ${settings.thresholds.creditLowRemainingSms.toLocaleString('fa-IR')} پیامک\nبرای جلوگیری از توقف اطلاع‌رسانی‌ها، پنل پیامکی را شارژ کنید.`,
        metadata: { credit, threshold: settings.thresholds.creditLowRemainingSms, tehranDate: dayKey },
      }).onConflictDoNothing({ target: smsOutbox.idempotencyKey }).returning({ id: smsOutbox.id });
      queued += inserted.length;
    }
  });
  return { checked: true, credit, queued };
}

export async function enqueueDailySmsSummaryIfDue(): Promise<boolean> {
  const settings = await getSmsAutomationSettings();
  if (!settings.enabled || !settings.dailyReport.enabled || !settings.events.adminDailySummary || settings.adminPhones.length === 0) return false;
  const parts = tehranDateParts();
  // Run on the first worker tick at or after the selected Tehran hour; Schedules may add jitter.
  if (parts.hour < settings.dailyReport.hour) return false;
  const dayKey = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
  const startUtc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day) - 210 * 60_000);
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60_000);
  const [summary] = await db.select({
    orders: sql<number>`count(*)::int`.mapWith(Number),
    paid: sql<number>`count(*) filter (where ${orders.status} in ('paid','processing','shipped','delivered'))::int`.mapWith(Number),
    pending: sql<number>`count(*) filter (where ${orders.status} = 'pending')::int`.mapWith(Number),
    cancelled: sql<number>`count(*) filter (where ${orders.status} = 'cancelled')::int`.mapWith(Number),
    revenue: sql<number>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.status} in ('paid','processing','shipped','delivered')), 0)::bigint`.mapWith(Number),
  }).from(orders).where(and(sql`${orders.createdAt} >= ${startUtc}`, lt(orders.createdAt, endUtc)));
  const revenueToman = Math.round(Number(summary?.revenue ?? 0) / 10);
  const message = [
    'گزارش روزانه فاطمه بیوتی لند',
    `تاریخ: ${dayKey}`,
    `کل سفارش‌ها: ${summary?.orders ?? 0}`,
    `پرداخت‌شده: ${summary?.paid ?? 0}`,
    `در انتظار پرداخت: ${summary?.pending ?? 0}`,
    `لغوشده: ${summary?.cancelled ?? 0}`,
    `جمع مبالغ سفارش‌های پرداخت‌شده: ${revenueToman.toLocaleString('fa-IR')} تومان`,
  ].join('\n');
  await db.transaction(async (tx) => {
    for (const phone of settings.adminPhones) {
      await tx.insert(smsOutbox).values({
        idempotencyKey: `daily-summary:${dayKey}:${phone}`,
        eventType: 'adminDailySummary', recipientType: 'admin', recipient: phone,
        messageType: 'text', messageText: message, metadata: { tehranDate: dayKey },
      }).onConflictDoNothing({ target: smsOutbox.idempotencyKey });
    }
  });
  return true;
}

export async function enqueueStaleUnpaidOrderAlerts(): Promise<number> {
  const settings = await getSmsAutomationSettings();
  if (!settings.enabled || !settings.events.adminUnpaidOrder || settings.adminPhones.length === 0) return 0;
  const cutoff = new Date(Date.now() - settings.thresholds.unpaidOrderAfterMinutes * 60_000);
  const unresolvedAttempts = db.select({ one: sql`1` }).from(paymentAttempts).where(and(
    eq(paymentAttempts.orderId, orders.id),
    inArray(paymentAttempts.status, ['requesting', 'unknown', 'awaiting_customer', 'in_bank', 'verified']),
  ));
  const staleOrders = await db.select({
    id: orders.id, trackingCode: orders.trackingCode, phone: orders.phone,
    totalAmount: orders.totalAmount, createdAt: orders.createdAt,
  }).from(orders).where(and(
    eq(orders.status, 'pending'),
    isNull(orders.paymentAuthority),
    lte(orders.createdAt, cutoff),
    notExists(unresolvedAttempts),
  )).orderBy(asc(orders.createdAt)).limit(100);
  if (staleOrders.length === 0) return 0;
  let queued = 0;
  await db.transaction(async (tx) => {
    for (const order of staleOrders) {
      const amountToman = Math.round(Number(order.totalAmount || 0) / 10);
      for (const phone of settings.adminPhones) {
        const inserted = await tx.insert(smsOutbox).values({
          idempotencyKey: `unpaid-order-reminder:${order.id}:${phone}`,
          eventType: 'adminUnpaidOrder', recipientType: 'admin', recipient: phone,
          messageType: 'text',
          messageText: `یادآوری سفارش پرداخت‌نشده\nکد: ${safeText(order.trackingCode, 40)}\nموبایل مشتری: ${safeText(order.phone, 20)}\nمبلغ: ${amountToman.toLocaleString('fa-IR')} تومان\nزمان ثبت: ${new Date(order.createdAt).toLocaleString('fa-IR')}\nپنل: fatemehbeautyland.ir/admin/orders`,
          sourceType: 'order', sourceId: order.id, metadata: { orderId: order.id, ageMinutes: settings.thresholds.unpaidOrderAfterMinutes },
        }).onConflictDoNothing({ target: smsOutbox.idempotencyKey }).returning({ id: smsOutbox.id });
        queued += inserted.length;
      }
    }
  });
  return queued;
}

export async function enqueueAdminTestSms(phoneInput: string): Promise<string> {
  const phone = normalizeIranMobile(phoneInput);
  if (!phone) throw new Error('شماره موبایل معتبر نیست.');
  const idempotencyKey = `manual-test:${randomUUID()}`;
  const [created] = await db.insert(smsOutbox).values({
    idempotencyKey, eventType: 'adminTest', recipientType: 'admin', recipient: phone,
    messageType: 'text', messageText: 'پیام آزمایشی پنل پیامکی فاطمه بیوتی لند؛ اتصال SMS.ir برقرار است.',
    metadata: { source: 'admin_test' },
  }).returning({ id: smsOutbox.id });
  if (!created) throw new Error('SMS_TEST_QUEUE_INSERT_FAILED');
  return created.id;
}

export async function getSmsOutboxSnapshot() {
  const [counts] = await db.select({
    pending: sql<number>`count(*) filter (where ${smsOutbox.status} in ('pending','retry'))::int`.mapWith(Number),
    sent: sql<number>`count(*) filter (where ${smsOutbox.status} = 'sent')::int`.mapWith(Number),
    failed: sql<number>`count(*) filter (where ${smsOutbox.status} = 'failed')::int`.mapWith(Number),
    blocked: sql<number>`count(*) filter (where ${smsOutbox.status} = 'blocked')::int`.mapWith(Number),
    unknown: sql<number>`count(*) filter (where ${smsOutbox.status} = 'unknown')::int`.mapWith(Number),
  }).from(smsOutbox);
  const recent = await db.select({
    id: smsOutbox.id, eventType: smsOutbox.eventType, recipientType: smsOutbox.recipientType,
    recipient: smsOutbox.recipient, status: smsOutbox.status, attempts: smsOutbox.attempts,
    providerMessageId: smsOutbox.providerMessageId, providerCost: smsOutbox.providerCost, deliveryState: smsOutbox.deliveryState,
    lastError: smsOutbox.lastError, sentAt: smsOutbox.sentAt, createdAt: smsOutbox.createdAt,
    messageText: smsOutbox.messageText, templateId: smsOutbox.templateId,
  }).from(smsOutbox).orderBy(desc(smsOutbox.createdAt)).limit(100);
  return { counts: counts ?? { pending: 0, sent: 0, failed: 0, blocked: 0, unknown: 0 }, recent };
}

export async function retrySmsOutboxMessage(id: string): Promise<boolean> {
  const [current] = await db.select({ status: smsOutbox.status, lastError: smsOutbox.lastError })
    .from(smsOutbox).where(eq(smsOutbox.id, id)).limit(1);
  if (!current || !['failed', 'blocked'].includes(current.status)) return false;
  // Configuration/event blocks have their own safe recovery path; don't let a manual click bypass it.
  if (current.status === 'blocked' && (current.lastError === 'event_disabled_before_dispatch' || current.lastError?.startsWith('template_not_configured:'))) return false;
  const [updated] = await db.update(smsOutbox).set({
    status: 'pending', attempts: 0, nextAttemptAt: new Date(), lockedAt: null, lastError: null, updatedAt: new Date(),
  }).where(and(eq(smsOutbox.id, id), eq(smsOutbox.status, current.status))).returning({ id: smsOutbox.id });
  return Boolean(updated);
}


/**
 * Called by appendOrderEvent inside the business transaction. All queue writes are
 * isolated by nested PostgreSQL savepoints so an SMS subsystem failure cannot
 * abort the order/payment transaction. A later scheduled sweep can recover alerts.
 */
async function dispatchOrderSmsEventInSavepoint(
  tx: any,
  event: { orderId: string; eventType: string; eventId?: string; fromStatus?: string | null; toStatus?: string | null },
): Promise<void> {
  const [order] = await tx.select({
    id: orders.id, trackingCode: orders.trackingCode, shippingTrackingCode: orders.shippingTrackingCode, firstName: orders.firstName, lastName: orders.lastName,
    phone: orders.phone, totalAmount: orders.totalAmount, status: orders.status,
  }).from(orders).where(eq(orders.id, event.orderId)).limit(1);
  if (!order) return;
  const amountToman = Math.round(Number(order.totalAmount || 0) / 10);
  const amountText = amountToman.toLocaleString('fa-IR');
  const orderCode = safeText(order.trackingCode, 40);
  const customerName = safeText(`${order.firstName} ${order.lastName}`, 70);
  const statusText: Record<string, string> = {
    pending: 'در انتظار پرداخت', paid: 'پرداخت‌شده', processing: 'در حال آماده‌سازی',
    shipped: 'ارسال‌شده', delivered: 'تحویل‌شده', cancelled: 'لغوشده',
  };

  if (event.eventType === 'order.created') {
    await enqueueAdminSms(tx, {
      idempotencyKey: `order-created:${order.id}`, eventType: 'adminNewOrder',
      messageText: `سفارش جدید فاطمه بیوتی لند\nکد: ${orderCode}\nمشتری: ${customerName}\nموبایل: ${order.phone}\nمبلغ: ${amountText} تومان\nوضعیت: ${statusText[order.status] ?? order.status}\nپنل: fatemehbeautyland.ir/admin/orders`,
      metadata: { orderId: order.id, status: order.status, amountToman },
    });
    const settings = await getSmsAutomationSettings(tx);
    if (amountToman > 0 && amountToman >= settings.thresholds.highValueToman) {
      await enqueueAdminSms(tx, {
        idempotencyKey: `order-high-value:${order.id}`, eventType: 'adminHighValueOrder',
        messageText: `هشدار سفارش با مبلغ بالا\nکد: ${orderCode}\nمشتری: ${customerName}\nمبلغ: ${amountText} تومان\nوضعیت: ${statusText[order.status] ?? order.status}`,
        metadata: { orderId: order.id, amountToman },
      });
    }
    await enqueueCustomerSms(tx, {
      idempotencyKey: `order-received:${order.id}`, eventType: 'customerOrderReceived', templateKey: 'orderReceived',
      recipient: order.phone, params: [
        { name: 'OrderCode', value: orderCode }, { name: 'Amount', value: String(amountToman) },
        { name: 'PaymentStatus', value: statusText[order.status] ?? order.status },
      ], sourceType: 'order', sourceId: order.id, metadata: { orderId: order.id },
    });
    return;
  }

  if (event.eventType === 'payment.verified') {
    await enqueueAdminSms(tx, {
      idempotencyKey: `payment-verified:${order.id}`, eventType: 'adminPaymentConfirmed',
      messageText: `پرداخت سفارش تأیید شد\nکد سفارش: ${orderCode}\nمشتری: ${customerName}\nمبلغ: ${amountText} تومان\nپنل: fatemehbeautyland.ir/admin/orders`,
      metadata: { orderId: order.id, amountToman },
    });
    await enqueueCustomerSms(tx, {
      idempotencyKey: `customer-payment-verified:${order.id}`, eventType: 'customerPaymentConfirmed', templateKey: 'paymentConfirmed',
      recipient: order.phone, params: [{ name: 'OrderCode', value: orderCode }, { name: 'Amount', value: String(amountToman) }],
      sourceType: 'order', sourceId: order.id,
    });
    return;
  }

  if (event.eventType === 'payment.failed') {
    await enqueueAdminSms(tx, {
      idempotencyKey: `payment-failed:${event.eventId ?? order.id}`, eventType: 'adminPaymentFailure',
      messageText: `هشدار عدم موفقیت پرداخت\nکد سفارش: ${orderCode}\nمبلغ: ${amountText} تومان\nوضعیت سفارش: ${statusText[order.status] ?? order.status}\nدر صورت نیاز وضعیت را در زیبال بررسی کنید.`,
      metadata: { orderId: order.id, amountToman },
    });
    await enqueueCustomerSms(tx, {
      idempotencyKey: `customer-payment-failed:${event.eventId ?? order.id}`, eventType: 'customerPaymentFailed', templateKey: 'paymentFailed',
      recipient: order.phone, params: [{ name: 'OrderCode', value: orderCode }], sourceType: 'order', sourceId: order.id,
    });
    return;
  }

  const toStatus = event.toStatus ?? (event.eventType === 'order.cancelled' || event.eventType === 'order.refund_recorded_and_cancelled' ? 'cancelled' : null);
  if (!toStatus) return;
  if (event.eventType === 'order.status_changed' && toStatus !== 'cancelled') {
    const labels: Record<string, string> = { paid: 'پرداخت‌شده', processing: 'در حال آماده‌سازی', shipped: 'ارسال‌شده', delivered: 'تحویل‌شده' };
    await enqueueAdminSms(tx, {
      idempotencyKey: `order-status-admin:${event.eventId ?? `${order.id}:${event.fromStatus ?? 'none'}:${toStatus}`}`,
      eventType: 'adminOrderStatusChanged',
      messageText: `تغییر وضعیت سفارش\nکد: ${orderCode}\nمشتری: ${customerName}\nاز: ${labels[event.fromStatus ?? ''] ?? event.fromStatus ?? '—'}\nبه: ${labels[toStatus] ?? toStatus}\nپنل: fatemehbeautyland.ir/admin/orders`,
      metadata: { orderId: order.id, fromStatus: event.fromStatus ?? null, toStatus },
    });
  }
  if (toStatus === 'cancelled') {
    const refund = event.eventType === 'order.refund_recorded_and_cancelled';
    await enqueueAdminSms(tx, {
      idempotencyKey: `order-cancelled:${order.id}:${event.eventType}`, eventType: 'adminCancelledOrder',
      messageText: `${refund ? 'سفارش لغو و بازپرداخت دستی ثبت شد' : 'سفارش لغو شد'}\nکد سفارش: ${orderCode}\nمشتری: ${customerName}\nمبلغ: ${amountText} تومان`,
      metadata: { orderId: order.id, refund },
    });
    await enqueueCustomerSms(tx, {
      idempotencyKey: `customer-${refund ? 'refund' : 'cancel'}:${order.id}`,
      eventType: refund ? 'customerRefunded' : 'customerCancelled',
      templateKey: refund ? 'refunded' : 'cancelled', recipient: order.phone,
      params: refund
        ? [{ name: 'OrderCode', value: orderCode }, { name: 'Amount', value: String(amountToman) }]
        : [{ name: 'OrderCode', value: orderCode }],
      sourceType: 'order', sourceId: order.id,
    });
    return;
  }

  const statusMap: Record<string, { eventType: SmsEventKey; templateKey: SmsTemplateKey; params: Array<{ name: string; value: string }> }> = {
    processing: { eventType: 'customerProcessing', templateKey: 'processing', params: [{ name: 'OrderCode', value: orderCode }] },
    shipped: { eventType: 'customerShipped', templateKey: 'shipped', params: [{ name: 'OrderCode', value: orderCode }, { name: 'ShippingTrackingCode', value: safeText(order.shippingTrackingCode, 25) }] },
    delivered: { eventType: 'customerDelivered', templateKey: 'delivered', params: [{ name: 'OrderCode', value: orderCode }] },
  };
  const mapped = statusMap[toStatus];
  if (mapped && (toStatus !== 'shipped' || Boolean(order.shippingTrackingCode))) await enqueueCustomerSms(tx, {
    idempotencyKey: `customer-status:${order.id}:${toStatus}`, eventType: mapped.eventType,
    templateKey: mapped.templateKey, recipient: order.phone, params: mapped.params,
    sourceType: 'order', sourceId: order.id, metadata: { status: toStatus },
  });
}


export async function dispatchOrderSmsEvent(
  tx: any,
  event: { orderId: string; eventType: string; eventId?: string; fromStatus?: string | null; toStatus?: string | null },
): Promise<void> {
  await runSmsSavepoint(tx, 'dispatch-order-event', async (savepoint) => {
    await dispatchOrderSmsEventInSavepoint(savepoint, event);
    return true;
  }, false);
}
