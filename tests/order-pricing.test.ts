import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  calculateCheckoutPricing,
  normalizeCheckoutFeeSettings,
  DEFAULT_CHECKOUT_FEE_SETTINGS,
} from '../src/lib/order-pricing';

test('converts Toman shipping settings to Rial and calculates tax after discounts', () => {
  const settings = normalizeCheckoutFeeSettings({
    shippingFeeEnabled: true,
    shippingFeeAmount: 200000,
    freeShippingThreshold: 0,
    taxRate: 10,
  });
  const result = calculateCheckoutPricing(30_750_000, 0, settings);
  assert.equal(result.netItemsAmount, 30_750_000);
  assert.equal(result.taxAmount, 3_075_000);
  assert.equal(result.shippingAmount, 2_000_000);
  assert.equal(result.totalAmount, 35_825_000);
});

test('free delivery threshold uses discounted merchandise amount', () => {
  const settings = normalizeCheckoutFeeSettings({
    shippingFeeEnabled: true,
    shippingFeeAmount: 35000,
    freeShippingThreshold: 40000,
    taxRate: 0,
  });
  const below = calculateCheckoutPricing(450000, 60000, settings);
  const atThreshold = calculateCheckoutPricing(460000, 60000, settings);
  assert.equal(below.shippingAmount, 350000);
  assert.equal(below.freeShippingApplied, false);
  assert.equal(atThreshold.netItemsAmount, 400000);
  assert.equal(atThreshold.shippingAmount, 0);
  assert.equal(atThreshold.freeShippingApplied, true);
});

test('shipping can be disabled and legacy/default tax stays at zero', () => {
  const settings = normalizeCheckoutFeeSettings({ shippingFeeEnabled: false, shippingFeeAmount: 90000 });
  const result = calculateCheckoutPricing(200000, 0, settings);
  assert.equal(result.shippingAmount, 0);
  assert.equal(result.taxAmount, 0);
  assert.equal(result.totalAmount, 200000);
  assert.equal(DEFAULT_CHECKOUT_FEE_SETTINGS.taxRate, 0);
});
