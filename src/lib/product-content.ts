const unverifiedSeedDescriptions = new Set([
  'آبرسان و شفاف‌کننده پوست',
  'تقویت‌کننده و ضخیم‌کننده مو',
  'پاک‌سازی عمیق پوست',
  'پوشش طبیعی و ماندگار',
]);

const knownNonProductAssets = [
  'home-services.webp',
  'lumen.png.png',
];

/**
 * Keep editorial line breaks so the public product renderer can turn Markdown
 * into semantic headings, paragraphs and lists instead of flattening everything.
 */
export function getPublicProductDescription(description: string | null | undefined): string | null {
  const value = description
    ?.replace(/\r\n?/g, '\n')
    .replace(/[\t ]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!value) return null;

  const normalized = value.replace(/\s+/g, ' ').trim();
  if (unverifiedSeedDescriptions.has(normalized)) return null;
  return value;
}

/** Produce safe, compact plain text for snippets, metadata and structured data. */
export function getPlainProductText(value: string | null | undefined): string {
  if (!value) return '';

  const plain = value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*(?:[-*+]\s+|(?:\d+|[۰-۹٠-٩]+)[.)]\s+)/gm, '')
    .replace(/^\s*(?:---+|___+|\*\*\*+)\s*$/gm, ' ')
    .replace(/```[\w-]*\n?/g, ' ')
    .replace(/\*\*\*([\s\S]*?)\*\*\*/g, '$1')
    .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
    .replace(/__([\s\S]*?)__/g, '$1')
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '$1')
    .replace(/(?<!_)_([^_\n]+)_(?!_)/g, '$1')
    .replace(/~~([\s\S]*?)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return plain;
}

export function getPublicProductImage(image: string | null | undefined): string | null {
  if (!image) return null;
  const normalized = image.toLowerCase().split('?')[0];
  if (knownNonProductAssets.some((asset) => normalized.includes(asset))) return null;
  return image;
}

/**
 * Public product titles are plain text, even when an administrator accidentally
 * pastes Markdown into the product-name field.
 */
export function getPublicProductName(name: string | null | undefined): string {
  const plain = getPlainProductText(name)
    .replace(/^\\s*#+\\s*/, '')
    .replace(/\\s+/g, ' ')
    .trim();

  return plain || 'محصول';
}

export type ProductDiscountPresentation = {
  hasDiscount: boolean;
  discountPercent: number;
  savingsAmount: number;
};

/**
 * The single storefront discount rule used by detail pages, catalog cards and
 * selected-variant purchase panels. Only finite, positive prices are eligible.
 */
export function getProductDiscountPresentation(
  priceValue: unknown,
  compareAtPriceValue: unknown,
): ProductDiscountPresentation {
  const price = typeof priceValue === 'number' || (typeof priceValue === 'string' && priceValue.trim() !== '')
    ? Number(priceValue)
    : Number.NaN;
  const compareAtPrice = typeof compareAtPriceValue === 'number' || (typeof compareAtPriceValue === 'string' && compareAtPriceValue.trim() !== '')
    ? Number(compareAtPriceValue)
    : Number.NaN;

  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(compareAtPrice) || compareAtPrice <= price) {
    return { hasDiscount: false, discountPercent: 0, savingsAmount: 0 };
  }

  return {
    hasDiscount: true,
    discountPercent: Math.min(99, Math.max(1, Math.round(((compareAtPrice - price) / compareAtPrice) * 100))),
    savingsAmount: compareAtPrice - price,
  };
}
