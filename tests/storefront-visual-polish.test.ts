import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const stylesheet = readFileSync('src/app/storefront-beauty-polish.css', 'utf8');
const layout = readFileSync('src/app/layout.tsx', 'utf8');

test('the everyday storefront polish is active for the standard experience', () => {
  assert.ok(stylesheet.includes('body {'));
  assert.equal(stylesheet.includes('body:not('), false);
});

test('the layout loads the standard storefront polish with a neutral body shell', () => {
  assert.ok(layout.includes('import "./storefront-beauty-polish.css";'));
  assert.ok(layout.includes('<body className="min-h-[100dvh] font-sans text-foreground overflow-x-hidden">'));
});

test('the polish includes the shared storefront, catalog, product-card, footer and mobile systems', () => {
  for (const selector of [
    '.fbl-store-header',
    '.fbl-home-banner-v24',
    '.fl-home-category-card',
    '.fbl-luxe-shelf',
    '.fbl-product-grid',
    '.fbl-product-card',
    '.fbl-signature-footer-v3',
    '.fbl-digikala-grade-dock-v9',
  ]) {
    assert.ok(stylesheet.includes(selector), `missing style target ${selector}`);
  }
});

test('mobile layouts and reduced-motion accessibility are covered', () => {
  assert.ok(stylesheet.includes('@media (max-width: 1100px)'));
  assert.ok(stylesheet.includes('@media (max-width: 767px)'));
  assert.ok(stylesheet.includes('@media (max-width: 380px)'));
  assert.ok(stylesheet.includes('@media (prefers-reduced-motion: reduce)'));
});


test('category artwork keeps a dedicated text-safe area and shared containers stay storefront-scoped', () => {
  assert.ok(stylesheet.includes('padding-inline-end: 124px !important;'));
  assert.ok(stylesheet.includes('body:has(.fbl-home-premium) .container-custom'));
  assert.equal(stylesheet.includes('body .container-custom {'), false);
});
