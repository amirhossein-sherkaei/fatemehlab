import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateDashboardChartData,
  buildLast7Days,
  getTehranDateKey,
  getTehranDayStart,
} from '../src/lib/admin-dashboard-metrics';
import { getPlainProductText, getPublicProductDescription } from '../src/lib/product-content';

test('dashboard date keys follow Tehran local calendar instead of the deployment UTC date', () => {
  assert.equal(getTehranDateKey('2026-12-01T21:15:00.000Z'), '2026-12-02');
  const days = buildLast7Days(new Date('2026-12-02T12:00:00.000Z'));
  assert.equal(days.length, 7);
  assert.equal(days[6].fullDate, '2026-12-02');
  assert.equal(days[0].fullDate, '2026-11-26');
  assert.equal(getTehranDayStart(days[0].fullDate).toISOString(), '2026-11-25T20:30:00.000Z');
});

test('dashboard order volume includes pending orders while revenue includes only settled merchandise net of fees', () => {
  const days = buildLast7Days(new Date('2026-12-02T12:00:00.000Z'));
  const result = aggregateDashboardChartData([
    { createdAt: '2026-12-02T08:00:00.000Z', status: 'pending', totalAmount: 2_000_000, shippingAmount: 200_000, taxAmount: 180_000 },
    { createdAt: '2026-12-02T09:00:00.000Z', status: 'paid', totalAmount: 1_280_000, shippingAmount: 200_000, taxAmount: 80_000 },
    { createdAt: '2026-12-02T10:00:00.000Z', status: 'cancelled', totalAmount: 900_000, shippingAmount: 0, taxAmount: 0 },
  ], days);
  const today = result.find((day) => day.fullDate === '2026-12-02');
  assert.ok(today);
  assert.equal(today.orders, 3);
  assert.equal(today.revenue, 1_000_000);
});

test('product excerpts remove Markdown decoration but retain meaningful Persian text', () => {
  const source = '### معرفی محصول\n**پاکسازی عمیق پوست**\n۱. استفاده صحیح\n- مناسب انواع پوست';
  assert.equal(getPlainProductText(source), 'معرفی محصول پاکسازی عمیق پوست استفاده صحیح مناسب انواع پوست');
  assert.equal(getPublicProductDescription('   آبرسان و شفاف‌کننده پوست   '), null);
  assert.equal(getPublicProductDescription('### عنوان\nمتن محصول'), '### عنوان\nمتن محصول');
});
