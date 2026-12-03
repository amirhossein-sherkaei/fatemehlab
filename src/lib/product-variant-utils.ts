export type ProductVariantLabelInput = {
  option1Name: string;
  option1Value: string;
  option2Name?: string | null;
  option2Value?: string | null;
};

export type ProductVariantAggregateInput = {
  price: number;
  compareAtPrice?: number | null;
  stock: number;
  isActive?: boolean;
};

/** Normalize Persian/Arabic spelling and whitespace before comparing option values. */
export function normalizeProductVariantOption(value: string) {
  return value.trim()
    .replace(/[\u064A\u0649]/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('fa-IR');
}

/** Shared immutable display label used by the product page, cart and order API. */
export function buildProductVariantLabel(variant: ProductVariantLabelInput) {
  return [
    `${variant.option1Name}: ${variant.option1Value}`,
    variant.option2Name && variant.option2Value
      ? `${variant.option2Name}: ${variant.option2Value}`
      : '',
  ].filter(Boolean).join(' · ');
}

/** Compute the parent product's catalog price and stock from all active variants. */
export function calculateProductVariantAggregates(variants: ProductVariantAggregateInput[]) {
  const active = variants.filter((variant) => variant.isActive !== false);
  if (active.length === 0) {
    return { price: 0, compareAtPrice: null as number | null, stock: 0 };
  }

  const lowestPriceVariant = active.reduce((lowest, item) => item.price < lowest.price ? item : lowest, active[0]);
  const stock = active.reduce((sum, item) => sum + item.stock, 0);
  if (!Number.isSafeInteger(stock) || stock < 0 || stock > 2_147_483_647) {
    throw new Error('VARIANT_STOCK_OVERFLOW');
  }

  return {
    price: lowestPriceVariant.price,
    compareAtPrice: lowestPriceVariant.compareAtPrice ?? null,
    stock,
  };
}
