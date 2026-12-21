import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const stylesheet = readFileSync('src/app/storefront-beauty-polish.css', 'utf8');
const layout = readFileSync('src/app/layout.tsx', 'utf8');

test('every everyday storefront polish selector is explicitly disabled during the Yalda theme', () => {
  assert.ok(stylesheet.includes('body:not(.fbl-yalda-night-1405)'));
  assert.ok((stylesheet.match(/body:not\(\.fbl-yalda-night-1405\)/g) ?? []).length >= 80);
  assert.doesNotMatch(stylesheet, /(^|\n)\s*\.fbl-yalda-night-1405\s*\{/);
});

test('the everyday polish stylesheet loads after the independent Yalda stylesheet', () => {
  const yaldaImport = layout.indexOf('import "./yalda-night-1405.css";');
  const polishImport = layout.indexOf('import "./storefront-beauty-polish.css";');
  assert.ok(yaldaImport >= 0, 'Yalda stylesheet import remains present');
  assert.ok(polishImport > yaldaImport, 'everyday polish is loaded after the Yalda stylesheet');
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
  assert.ok(stylesheet.includes('body:not(.fbl-yalda-night-1405):has(.fbl-home-premium) .container-custom'));
  assert.equal(stylesheet.includes('body:not(.fbl-yalda-night-1405) .container-custom {'), false);
});
