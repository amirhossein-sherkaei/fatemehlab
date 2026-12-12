/**
 * Central product-media normalization and audit helpers.
 * Pure functions only: safe to use in Server Components, Client Components and tests.
 * This module never mutates product records or storage objects.
 */

export type ProductMediaInput = {
  mainImage?: unknown;
  gallery?: unknown;
  variantImages?: unknown;
  selectedVariantImage?: unknown;
};

export type ProductMediaCollection = {
  primaryImage: string | null;
  galleryImages: string[];
  variantImages: string[];
  images: string[];
  duplicateCount: number;
  invalidCount: number;
  totalReferences: number;
  hasMainImage: boolean;
};

function asStringList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * Accept same-origin absolute paths and HTTP(S) URLs only. Reject executable,
 * data, protocol-relative and credential-bearing references before rendering
 * or checking them in the browser.
 */
export function normalizeProductImageUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const candidate = value.trim();
  if (!candidate || candidate.length > 2048) return null;
  if (/[\u0000-\u001f\u007f]/.test(candidate) || candidate.includes('\\')) return null;

  if (candidate.startsWith('/')) {
    if (candidate.startsWith('//')) return null;
    return candidate;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || parsed.username || parsed.password) return null;
    return candidate;
  } catch {
    return null;
  }
}

function normalizeList(values: unknown[]): { urls: string[]; duplicateCount: number; invalidCount: number; totalReferences: number } {
  const urls: string[] = [];
  const seen = new Set<string>();
  let duplicateCount = 0;
  let invalidCount = 0;
  let totalReferences = 0;

  for (const value of values) {
    if (typeof value !== 'string' || value.trim().length === 0) continue;
    totalReferences += 1;
    const normalized = normalizeProductImageUrl(value);
    if (!normalized) {
      invalidCount += 1;
      continue;
    }
    if (seen.has(normalized)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(normalized);
    urls.push(normalized);
  }

  return { urls, duplicateCount, invalidCount, totalReferences };
}

export function buildProductMediaCollection(input: ProductMediaInput): ProductMediaCollection {
  const mainResult = normalizeList([input.mainImage]);
  const galleryResult = normalizeList(asStringList(input.gallery));
  const variantResult = normalizeList(asStringList(input.variantImages));
  const selectedResult = normalizeList([input.selectedVariantImage]);

  const mainImage = mainResult.urls[0] ?? null;
  const gallery = galleryResult.urls;
  const variants = variantResult.urls;
  const selectedVariantImage = selectedResult.urls[0] ?? null;
  const primaryImage = mainImage ?? gallery[0] ?? selectedVariantImage ?? variants[0] ?? null;

  const unique = (values: Array<string | null | undefined>) => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const value of values) {
      if (!value || seen.has(value)) continue;
      seen.add(value);
      result.push(value);
    }
    return result;
  };

  const images = unique([selectedVariantImage, primaryImage, ...gallery, ...variants]);
  const galleryImages = gallery.filter((image) => image !== primaryImage);
  const variantImages = variants.filter((image) => image !== primaryImage);
  const rawReferences = [input.mainImage, ...asStringList(input.gallery), ...asStringList(input.variantImages), input.selectedVariantImage]
    .filter((value) => typeof value === 'string' && value.trim().length > 0) as string[];
  const validReferences = rawReferences.map(normalizeProductImageUrl).filter((value): value is string => Boolean(value));
  const invalidCount = rawReferences.length - validReferences.length;
  const duplicateCount = validReferences.length - new Set(validReferences).size;

  return {
    primaryImage,
    galleryImages,
    variantImages,
    images,
    duplicateCount,
    invalidCount,
    totalReferences: rawReferences.length,
    hasMainImage: Boolean(mainImage),
  };
}

export type ProductMediaAudit = ProductMediaCollection & {
  hasImage: boolean;
  usesFallbackCover: boolean;
  issues: Array<'missing-image' | 'fallback-cover' | 'duplicate-images' | 'invalid-image-urls'>;
};

export function auditProductMedia(input: ProductMediaInput): ProductMediaAudit {
  const collection = buildProductMediaCollection(input);
  const issues: ProductMediaAudit['issues'] = [];
  const hasImage = collection.images.length > 0;
  const usesFallbackCover = !collection.hasMainImage && Boolean(collection.primaryImage);

  if (!hasImage) issues.push('missing-image');
  if (usesFallbackCover) issues.push('fallback-cover');
  if (collection.duplicateCount > 0) issues.push('duplicate-images');
  if (collection.invalidCount > 0) issues.push('invalid-image-urls');

  return { ...collection, hasImage, usesFallbackCover, issues };
}
