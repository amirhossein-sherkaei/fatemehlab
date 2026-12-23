import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getProductDiscountPresentation,
  getPublicProductName,
} from '../src/lib/product-content';

test('renders Markdown product titles as clean storefront text', () => {
  assert.equal(
    getPublicProductName('# **پک مراقبت ضدلک و روشن‌کننده پوست** ✨ **یک هدیه جذاب**'),
    'پک مراقبت ضدلک و روشن‌کننده پوست ✨ یک هدیه جذاب',
  );
});

test('removes heading and inline formatting markers without losing Persian text', () => {
  assert.equal(
    getPublicProductName('### __سرم آبرسان__ و *روشن‌کننده* پوست'),
    'سرم آبرسان و روشن‌کننده پوست',
  );
});

test('returns a safe fallback for empty or markup-only product names', () => {
  assert.equal(getPublicProductName('   '), 'محصول');
  assert.equal(getPublicProductName('***'), 'محصول');
});

test('uses one rounded discount presentation for the same price pair', () => {
  const expected = { hasDiscount: true, discountPercent: 12, savingsAmount: 604000 };
  assert.deepEqual(getProductDiscountPresentation(4_396_000, 5_000_000), expected);
  assert.deepEqual(getProductDiscountPresentation('4396000', '5000000'), expected);
});

test('calculates a 13 percent discount consistently', () => {
  assert.deepEqual(
    getProductDiscountPresentation(4_350_000, 5_000_000),
    { hasDiscount: true, discountPercent: 13, savingsAmount: 650_000 },
  );
});

test('rejects invalid, zero, negative and non-discount price pairs', () => {
  for (const [price, compareAt] of [
    [0, 100],
    [-1, 100],
    [100, 100],
    [101, 100],
    [Number.NaN, 100],
    [100, Number.POSITIVE_INFINITY],
    [null, 100],
    [100, null],
  ] as const) {
    assert.deepEqual(
      getProductDiscountPresentation(price, compareAt),
      { hasDiscount: false, discountPercent: 0, savingsAmount: 0 },
    );
  }
});

test('never displays a 100 percent discount for a positive current price', () => {
  assert.equal(getProductDiscountPresentation(1, 100).discountPercent, 99);
});
