export type CheckoutFeeSettings = {
  shippingEnabled: boolean;
  shippingAmount: number;
  freeShippingThreshold: number;
  taxRate: number;
};

export const DEFAULT_CHECKOUT_FEE_SETTINGS: CheckoutFeeSettings = {
  shippingEnabled: true,
  shippingAmount: 0,
  freeShippingThreshold: 0,
  taxRate: 0,
};

const MAX_DATABASE_INTEGER = 2_147_483_647;

function safeMoney(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(MAX_DATABASE_INTEGER, Math.round(parsed));
}

/** Admin shipping amounts are entered in Toman; product/order amounts are stored in Rial. */
function tomanSettingToRial(value: unknown): number {
  return Math.min(MAX_DATABASE_INTEGER, safeMoney(value) * 10);
}

/** Normalize public JSON settings and legacy JSONB strings into a safe checkout shape. */
export function normalizeCheckoutFeeSettings(
  values: Record<string, unknown> | null | undefined,
): CheckoutFeeSettings {
  const source = values ?? {};
  const rawEnabled = source.shippingFeeEnabled;
  const shippingEnabled = rawEnabled === undefined
    ? DEFAULT_CHECKOUT_FEE_SETTINGS.shippingEnabled
    : rawEnabled === true || rawEnabled === 'true';

  const rawTaxRate = typeof source.taxRate === 'number' ? source.taxRate : Number(source.taxRate);
  const taxRate = Number.isFinite(rawTaxRate)
    ? Math.min(100, Math.max(0, Math.round(rawTaxRate * 100) / 100))
    : 0;

  return {
    shippingEnabled,
    shippingAmount: tomanSettingToRial(source.shippingFeeAmount),
    freeShippingThreshold: tomanSettingToRial(source.freeShippingThreshold),
    taxRate,
  };
}

export type CheckoutPricing = {
  itemsSubtotal: number;
  discountAmount: number;
  netItemsAmount: number;
  shippingAmount: number;
  taxAmount: number;
  taxRateBasisPoints: number;
  freeShippingApplied: boolean;
  totalAmount: number;
};

/**
 * Shipping is a flat per-order amount. Free shipping threshold is evaluated
 * against the discounted merchandise subtotal. Tax applies to merchandise
 * after coupon/loyalty discounts; shipping is deliberately excluded.
 */
export function calculateCheckoutPricing(
  itemsSubtotal: number,
  discountAmount: number,
  settings: CheckoutFeeSettings,
): CheckoutPricing {
  const safeSubtotal = safeMoney(itemsSubtotal);
  const safeDiscount = Math.min(safeSubtotal, safeMoney(discountAmount));
  const netItemsAmount = Math.max(0, safeSubtotal - safeDiscount);
  const freeShippingApplied = settings.shippingEnabled
    && settings.freeShippingThreshold > 0
    && netItemsAmount >= settings.freeShippingThreshold;
  const shippingAmount = settings.shippingEnabled && !freeShippingApplied
    ? safeMoney(settings.shippingAmount)
    : 0;
  const taxRateBasisPoints = Math.min(10_000, Math.max(0, Math.round(settings.taxRate * 100)));
  const taxAmount = Math.round((netItemsAmount * taxRateBasisPoints) / 10_000);
  const totalAmount = netItemsAmount + shippingAmount + taxAmount;

  return {
    itemsSubtotal: safeSubtotal,
    discountAmount: safeDiscount,
    netItemsAmount,
    shippingAmount,
    taxAmount,
    taxRateBasisPoints,
    freeShippingApplied,
    totalAmount,
  };
}
