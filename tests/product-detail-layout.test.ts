import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const gallery = readFileSync('src/components/product/ProductGallery.tsx', 'utf8');
const css = readFileSync('src/app/globals.css', 'utf8');
const v2 = css.slice(css.lastIndexOf('FATEMEH BEAUTY LAND — PRODUCT DETAIL EXPERIENCE V2'));

test('gallery zoom control lives in its own toolbar, outside the image stage', () => {
  const toolbar = gallery.indexOf('fbl-v7-gallery__toolbar');
  const stage = gallery.indexOf('id="fbl-v7-gallery-stage"');
  const zoom = gallery.indexOf('className="fbl-v7-gallery__zoom"');
  assert.ok(toolbar >= 0 && stage > toolbar && zoom > toolbar && zoom < stage);
  const stageEnd = gallery.indexOf('</div>', stage);
  assert.ok(stageEnd > stage);
  assert.doesNotMatch(gallery.slice(stage, stageEnd), /fbl-v7-gallery__zoom|fbl-v7-gallery__stage-index|fbl-v7-gallery__arrow/);
});

test('thumbnail rail is rendered after the clean image stage', () => {
  const stage = gallery.indexOf('id="fbl-v7-gallery-stage"');
  const thumbs = gallery.indexOf('className="fbl-v7-gallery__thumb-rail"', stage);
  assert.ok(stage >= 0 && thumbs > stage);
  assert.match(v2, /flex-direction:\s*column\s*!important/);
  assert.match(v2, /position:\s*static\s*!important/);
});

test('promotional badges and image-overlay controls are removed from the gallery', () => {
  assert.match(v2, /\.fbl31-gallery-discount[\s\S]*?display:\s*none\s*!important/);
  assert.match(v2, /\.fbl-v7-gallery__stage-index[\s\S]*?display:\s*none\s*!important/);
  assert.match(v2, /background-image:\s*none\s*!important/);
});

test('desktop purchase quantity has no forced overflow beyond its grid track', () => {
  assert.match(v2, /grid-template-columns:\s*112px\s+minmax\(0,\s*1fr\)\s*!important/);
  assert.match(v2, /min-width:\s*0\s*!important;[\s\S]{0,140}flex:\s*0 0 112px\s*!important/);
  assert.match(v2, /grid-template-columns:\s*30px\s+minmax\(0,\s*1fr\)\s+30px/);
});
