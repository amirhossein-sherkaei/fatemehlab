import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  calculateCheckoutPricing,
  normalizeCheckoutFeeSettings,
  DEFAULT_CHECKOUT_FEE_SETTINGS,
} from '../src/lib/order-pricing';

test('adds a flat delivery fee and calculates tax after discounts', () => {
  const settings = normalizeCheckoutFeeSettings({
    shippingFeeEnabled: true,
    shippingFeeAmount: 45000,
    freeShippingThreshold: 0,
    taxRate: 10,
  });
  const result = calculateCheckoutPricing(500000, 50000, settings);
  assert.equal(result.netItemsAmount, 450000);
  assert.equal(result.taxAmount, 45000);
  assert.equal(result.shippingAmount, 45000);
  assert.equal(result.totalAmount, 540000);
});

test('free delivery threshold uses discounted merchandise amount', () => {
  const settings = normalizeCheckoutFeeSettings({
    shippingFeeEnabled: true,
    shippingFeeAmount: 35000,
    freeShippingThreshold: 400000,
    taxRate: 0,
  });
  const below = calculateCheckoutPricing(450000, 60000, settings);
  const atThreshold = calculateCheckoutPricing(460000, 60000, settings);
  assert.equal(below.shippingAmount, 35000);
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
