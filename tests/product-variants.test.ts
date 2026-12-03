import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProductVariantLabel,
  calculateProductVariantAggregates,
  normalizeProductVariantOption,
} from '../src/lib/product-variant-utils';

test('builds one canonical variant label for single and two-option products', () => {
  assert.equal(buildProductVariantLabel({ option1Name: 'مدل', option1Value: '۱۰۱' }), 'مدل: ۱۰۱');
  assert.equal(buildProductVariantLabel({ option1Name: 'مدل', option1Value: '۱۰۱', option2Name: 'رنگ', option2Value: 'روشن' }), 'مدل: ۱۰۱ · رنگ: روشن');
});

test('normalizes Arabic/Persian letter variants and whitespace before comparing options', () => {
  assert.equal(normalizeProductVariantOption('  قهوه  '), normalizeProductVariantOption('قهوه'));
  assert.equal(normalizeProductVariantOption('كريم'), normalizeProductVariantOption('کریم'));
  assert.equal(normalizeProductVariantOption('ياسي'), normalizeProductVariantOption('یاسی'));
});

test('calculates the catalog minimum price and aggregate stock from active variants', () => {
  const result = calculateProductVariantAggregates([
    { price: 1_500_000, compareAtPrice: 1_800_000, stock: 4 },
    { price: 1_200_000, compareAtPrice: null, stock: 0 },
    { price: 1_350_000, compareAtPrice: 1_500_000, stock: 3 },
    { price: 100, compareAtPrice: 200, stock: 99, isActive: false },
  ]);
  assert.deepEqual(result, { price: 1_200_000, compareAtPrice: null, stock: 7 });
});

test('returns safe empty aggregates and rejects stock overflow', () => {
  assert.deepEqual(calculateProductVariantAggregates([]), { price: 0, compareAtPrice: null, stock: 0 });
  assert.throws(() => calculateProductVariantAggregates([
    { price: 100, stock: 2_147_483_647 },
    { price: 100, stock: 1 },
  ]), /VARIANT_STOCK_OVERFLOW/);
});
