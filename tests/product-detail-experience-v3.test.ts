import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync('src/app/products/[slug]/page.tsx', 'utf8');
const gallery = readFileSync('src/components/product/ProductGallery.tsx', 'utf8');
const css = readFileSync('src/app/globals.css', 'utf8');
const v3 = css.slice(css.lastIndexOf('FATEMEH BEAUTY LAND — PRODUCT DETAIL EXPERIENCE V3'));

test('product hero uses the new editorial grid and removes legacy ornamental wrappers', () => {
  assert.match(page, /className="fbl33-hero"/);
  assert.match(page, /className="fbl33-hero-grid"/);
  assert.match(page, /fbl33-main/);
  assert.match(page, /fbl33-container/);
  assert.match(page, /fbl33-breadcrumb/);
  assert.match(page, /className="fbl33-gallery-column"/);
  assert.match(page, /className="fbl33-product-column"/);
  assert.doesNotMatch(page, /fbl29-editorial-mark|fbl29-gallery-orbit|fbl29-gallery-footnote|fbl29-gallery-caption/);
});

test('gallery stage follows the image natural ratio and keeps contain behavior', () => {
  assert.match(gallery, /const \[imageRatio, setImageRatio\] = useState\(1\.3\)/);
  assert.match(gallery, /style=\{\{ aspectRatio: `\$\{imageRatio\} \/ 1` \}\}/);
  assert.match(gallery, /naturalWidth \/ imageElement\.naturalHeight/);
  assert.match(gallery, /object-contain/);
});

test('purchase section keeps price, quantity and CTA in isolated non-overlapping tracks', () => {
  assert.match(page, /className="fbl33-price-row"/);
  assert.match(page, /className="fbl33-purchase-actions"/);
  assert.match(v3, /grid-template-columns:\s*108px\s+minmax\(0,1fr\)/);
  assert.match(v3, /min-width:\s*0\s*!important/);
});

test('mobile uses one primary fixed purchase CTA and retains compact product information', () => {
  assert.match(v3, /@media \(max-width:\s*767px\)/);
  assert.match(v3, /fbl33-purchase-actions \{ display:\s*none\s*!important/);
  assert.match(page, /fbl-v7-mobile-purchase/);
  assert.match(v3, /grid-template-columns:\s*minmax\(0,1fr\)/);
});

test('rating stars only render for approved reviews', () => {
  const proofBlock = page.slice(page.indexOf('className="fbl33-rating"'), page.indexOf('className="fbl33-stock"'));
  assert.match(proofBlock, /reviewCount > 0 &&/);
  assert.match(proofBlock, /ثبت اولین دیدگاه/);
});
