import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditProductMedia,
  buildProductMediaCollection,
  normalizeProductImageUrl,
} from '../src/lib/product-media';

test('accepts safe same-origin and HTTP(S) image URLs only', () => {
  assert.equal(normalizeProductImageUrl('/uploads/product.webp'), '/uploads/product.webp');
  assert.equal(normalizeProductImageUrl('https://store.public.blob.vercel-storage.com/image.webp'), 'https://store.public.blob.vercel-storage.com/image.webp');
  assert.equal(normalizeProductImageUrl('//example.com/image.webp'), null);
  assert.equal(normalizeProductImageUrl('javascript:alert(1)'), null);
  assert.equal(normalizeProductImageUrl('data:image/png;base64,abc'), null);
  assert.equal(normalizeProductImageUrl('https://user:pass@example.com/image.webp'), null);
  assert.equal(normalizeProductImageUrl('ftp://example.com/image.webp'), null);
});

test('builds one deduplicated gallery from the cover, product gallery and every active variant image', () => {
  const media = buildProductMediaCollection({
    mainImage: 'https://cdn.example.com/cover.webp',
    gallery: [
      'https://cdn.example.com/side.webp',
      'https://cdn.example.com/cover.webp',
      'https://cdn.example.com/detail.webp',
    ],
    variantImages: [
      'https://cdn.example.com/blue.webp',
      'https://cdn.example.com/pink.webp',
      'https://cdn.example.com/blue.webp',
    ],
  });

  assert.equal(media.primaryImage, 'https://cdn.example.com/cover.webp');
  assert.deepEqual(media.images, [
    'https://cdn.example.com/cover.webp',
    'https://cdn.example.com/side.webp',
    'https://cdn.example.com/detail.webp',
    'https://cdn.example.com/blue.webp',
    'https://cdn.example.com/pink.webp',
  ]);
  assert.deepEqual(media.variantImages, [
    'https://cdn.example.com/blue.webp',
    'https://cdn.example.com/pink.webp',
  ]);
  assert.equal(media.duplicateCount, 2);
});

test('uses the first valid gallery or variant image as a visual fallback when the cover is empty', () => {
  const fromGallery = buildProductMediaCollection({ gallery: ['', '/uploads/first.webp', '/uploads/second.webp'] });
  assert.equal(fromGallery.primaryImage, '/uploads/first.webp');
  assert.equal(fromGallery.hasMainImage, false);

  const fromVariant = buildProductMediaCollection({ variantImages: ['https://cdn.example.com/variant.webp'] });
  assert.equal(fromVariant.primaryImage, 'https://cdn.example.com/variant.webp');
});

test('audits missing covers, duplicate references and invalid image URLs without mutating input', () => {
  const input = {
    mainImage: null,
    gallery: ['/uploads/one.webp', '/uploads/one.webp', 'javascript:alert(1)'],
    variantImages: [],
  };
  const audit = auditProductMedia(input);
  assert.equal(audit.hasImage, true);
  assert.equal(audit.usesFallbackCover, true);
  assert.equal(audit.primaryImage, '/uploads/one.webp');
  assert.equal(audit.duplicateCount, 1);
  assert.equal(audit.invalidCount, 1);
  assert.deepEqual(audit.issues, ['fallback-cover', 'duplicate-images', 'invalid-image-urls']);
  assert.deepEqual(input.gallery, ['/uploads/one.webp', '/uploads/one.webp', 'javascript:alert(1)']);
});

test('reports products with no usable images', () => {
  const audit = auditProductMedia({ mainImage: 'data:image/png;base64,abc', gallery: ['   '], variantImages: [] });
  assert.equal(audit.hasImage, false);
  assert.equal(audit.primaryImage, null);
  assert.deepEqual(audit.issues, ['missing-image', 'invalid-image-urls']);
});


test('puts the currently selected variant image first while keeping the full product media collection', () => {
  const media = buildProductMediaCollection({
    mainImage: '/uploads/cover.webp',
    gallery: ['/uploads/side.webp'],
    variantImages: ['/uploads/pink.webp', '/uploads/blue.webp'],
    selectedVariantImage: '/uploads/blue.webp',
  });

  assert.equal(media.primaryImage, '/uploads/cover.webp');
  assert.equal(media.images[0], '/uploads/blue.webp');
  assert.deepEqual(media.images, [
    '/uploads/blue.webp',
    '/uploads/cover.webp',
    '/uploads/side.webp',
    '/uploads/pink.webp',
  ]);
});

test('counts duplicate references across the cover, gallery and active variants together', () => {
  const media = buildProductMediaCollection({
    mainImage: '/uploads/shared.webp',
    gallery: ['/uploads/shared.webp'],
    variantImages: ['/uploads/shared.webp', '/uploads/variant.webp'],
  });

  assert.equal(media.duplicateCount, 2);
  assert.equal(media.images.filter((url) => url === '/uploads/shared.webp').length, 1);
});
