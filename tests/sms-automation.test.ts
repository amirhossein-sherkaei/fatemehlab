import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SMS_SETTINGS, normalizeIranMobile, parseSmsAutomationSettings, SMS_EVENT_KEYS } from '../src/lib/sms-automation-settings';

test('normalizes Iranian mobile numbers from common formats', () => {
  assert.equal(normalizeIranMobile('09123456789'), '09123456789');
  assert.equal(normalizeIranMobile('+989123456789'), '09123456789');
  assert.equal(normalizeIranMobile('9123456789'), '09123456789');
  assert.equal(normalizeIranMobile('۰۹۱۲۳۴۵۶۷۸۹'), '09123456789');
  assert.equal(normalizeIranMobile('٠٩١٢٣٤٥٦٧٨٩'), '09123456789');
  assert.equal(normalizeIranMobile('02112345678'), '');
  assert.equal(normalizeIranMobile('0912345'), '');
});

test('returns safe defaults for invalid or absent settings', () => {
  const settings = parseSmsAutomationSettings(null);
  assert.equal(settings.enabled, false);
  assert.deepEqual(settings.adminPhones, []);
  assert.equal(settings.thresholds.lowStock, 5);
  assert.equal(settings.thresholds.highValueToman, 3_000_000);
  assert.equal(settings.thresholds.unpaidOrderAfterMinutes, 60);
  assert.equal(settings.thresholds.creditLowRemainingSms, 100);
  assert.deepEqual(settings.templateIds, DEFAULT_SMS_SETTINGS.templateIds);
});

test('normalizes and deduplicates up to five admin phones', () => {
  const settings = parseSmsAutomationSettings({
    adminPhones: ['09123456789', '+989123456789', '09351234567', 'bad', '09121111111', '09122222222', '09123333333', '09124444444'],
  });
  assert.deepEqual(settings.adminPhones, ['09123456789', '09351234567', '09121111111', '09122222222', '09123333333']);
});

test('clamps thresholds and accepts only valid template IDs and boolean event overrides', () => {
  const settings = parseSmsAutomationSettings({
    enabled: true,
    events: { adminNewOrder: false, customerPaymentFailed: false, unknownEvent: true },
    thresholds: { lowStock: 5000, highValueToman: -10, unpaidOrderAfterMinutes: 5, creditLowRemainingSms: 2000000 },
    dailyReport: { enabled: true, hour: 27 },
    templateIds: { orderReceived: '123', paymentFailed: -4, unknownTemplate: 88 },
  });
  assert.equal(settings.enabled, true);
  assert.equal(settings.events.adminNewOrder, false);
  assert.equal(settings.events.customerPaymentFailed, false);
  assert.equal(settings.events.adminUnpaidOrder, true);
  assert.equal(settings.thresholds.lowStock, 1000);
  assert.equal(settings.thresholds.highValueToman, 0);
  assert.equal(settings.thresholds.unpaidOrderAfterMinutes, 15);
  assert.equal(settings.thresholds.creditLowRemainingSms, 1000000);
  assert.equal(settings.dailyReport.hour, 23);
  assert.equal(settings.templateIds.orderReceived, 123);
  assert.equal(settings.templateIds.paymentFailed, null);
});


test('enables service and operations notifications by default but keeps daily summaries opt-in', () => {
  const settings = parseSmsAutomationSettings(null);
  assert.equal(settings.events.adminNewOrder, true);
  assert.equal(settings.events.adminPaymentConfirmed, true);
  assert.equal(settings.events.customerOrderReceived, true);
  assert.equal(settings.events.customerShipped, true);
  assert.equal(settings.events.adminLowCredit, true);
  assert.equal(settings.events.adminDailySummary, false);
  assert.equal(settings.dailyReport.enabled, false);
  assert.ok(SMS_EVENT_KEYS.every((key) => !/campaign|abandonedCart|loyalty|winBack/i.test(key)));
});

test('zero credit threshold disables the low-credit watchdog', () => {
  const settings = parseSmsAutomationSettings({ thresholds: { creditLowRemainingSms: 0 } });
  assert.equal(settings.thresholds.creditLowRemainingSms, 0);
});
