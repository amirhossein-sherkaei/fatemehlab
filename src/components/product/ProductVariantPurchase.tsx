'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { Check, PackageCheck } from 'lucide-react';
import AddToCartButton from '@/app/products/[slug]/add-to-cart';
import WishlistButton from '@/components/storefront/WishlistButton';
import ShareButton from '@/components/storefront/ShareButton';
import { formatToman } from '@/lib/currency';
import { buildProductVariantLabel } from '@/lib/product-variant-utils';

type ProductBase = {
  id: string;
  name: string;
  slug: string;
  price: number;
  stock: number;
  mainImage: string | null;
  compareAtPrice?: number | null;
};

export type ProductVariantOption = {
  id: string;
  option1Name: string;
  option1Value: string;
  option2Name: string;
  option2Value: string;
  sku: string | null;
  price: number;
  compareAtPrice: number | null;
  stock: number;
  image: string | null;
};

const COLOR_SWATCHES: Record<string, string> = {
  'سفید': '#ffffff', white: '#ffffff',
  'مشکی': '#222222', black: '#222222',
  'قهوه ای': '#8b5e3c', 'قهوه‌ای': '#8b5e3c', brown: '#8b5e3c',
  'شکلاتی': '#5a3524', chocolate: '#5a3524',
  'کرم': '#f0dfc2', cream: '#f0dfc2', beige: '#ddc7a2', 'بژ': '#ddc7a2',
  'صورتی': '#e99ab8', pink: '#e99ab8', 'هلویی': '#f4b08f', peach: '#f4b08f',
  'قرمز': '#d93445', red: '#d93445', 'زرشکی': '#7d2947', maroon: '#7d2947',
  'آبی': '#3986d7', blue: '#3986d7', 'سرمه ای': '#243b68', 'سرمه‌ای': '#243b68', navy: '#243b68',
  'سبز': '#4f956b', green: '#4f956b', 'زیتونی': '#7c8150', olive: '#7c8150',
  'زرد': '#efc84a', yellow: '#efc84a', 'نارنجی': '#ed8738', orange: '#ed8738',
  'بنفش': '#8e63b8', purple: '#8e63b8', 'یاسی': '#b5a0d4', lilac: '#b5a0d4',
  'طلایی': '#c5a04d', gold: '#c5a04d', 'نقره ای': '#bfc3ca', 'نقره‌ای': '#bfc3ca', silver: '#bfc3ca',
  'خاکستری': '#8e9198', gray: '#8e9198', grey: '#8e9198',
};

function getColorSwatch(value: string) {
  const normalized = value.trim().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').toLocaleLowerCase('fa-IR');
  return COLOR_SWATCHES[normalized] || COLOR_SWATCHES[normalized.replace(/ی/g, 'ي')] || null;
}

type ContextValue = {
  product: ProductBase;
  variants: ProductVariantOption[];
  selected: ProductVariantOption | null;
  selectModel: (value: string) => void;
  selectColor: (value: string) => void;
};

const ProductVariantContext = createContext<ContextValue | null>(null);

export function ProductVariantProvider({ product, variants, children }: {
  product: ProductBase;
  variants: ProductVariantOption[];
  children: ReactNode;
}) {
  const activeVariants = useMemo(() => variants, [variants]);
  const [selectedId, setSelectedId] = useState(activeVariants.find((variant) => variant.stock > 0 && variant.price > 0)?.id || activeVariants[0]?.id || '');
  const selected = activeVariants.find((variant) => variant.id === selectedId) || activeVariants[0] || null;

  const selectModel = (value: string) => {
    const candidates = activeVariants.filter((variant) => variant.option1Value === value);
    if (!candidates.length) return;
    const sameColor = candidates.find((variant) => variant.option2Value === selected?.option2Value && variant.stock > 0 && variant.price > 0);
    const available = candidates.find((variant) => variant.stock > 0 && variant.price > 0);
    setSelectedId((sameColor || available || candidates[0]).id);
  };

  const selectColor = (value: string) => {
    const candidates = activeVariants.filter((variant) => variant.option1Value === selected?.option1Value && variant.option2Value === value);
    const selectedCandidate = candidates[0];
    if (selectedCandidate) setSelectedId(selectedCandidate.id);
  };

  return (
    <ProductVariantContext.Provider value={{ product, variants: activeVariants, selected, selectModel, selectColor }}>
      {children}
    </ProductVariantContext.Provider>
  );
}

function useVariantContext() {
  const value = useContext(ProductVariantContext);
  if (!value) throw new Error('ProductVariantProvider is missing');
  return value;
}

export function useCurrentProductVariant() {
  return useVariantContext().selected;
}

function VariantSelectors() {
  const { variants, selected, selectModel, selectColor } = useVariantContext();
  if (!selected || variants.length === 0) return null;
  const modelName = selected.option1Name || 'مدل';
  const colorName = selected.option2Name;
  const isColorOption = /رنگ/.test(colorName.replace(/[يى]/g, 'ی').replace(/ك/g, 'ک'));
  const models = Array.from(new Set(variants.map((variant) => variant.option1Value)));
  const colors = Array.from(new Set(variants.filter((variant) => variant.option1Value === selected.option1Value).map((variant) => variant.option2Value).filter(Boolean)));

  return (
    <div className="fbl-variant-selector space-y-4" aria-label="انتخاب مدل و رنگ محصول">
      <div>
        <div className="mb-2 flex items-center justify-between gap-2 text-sm">
          <span className="font-bold text-[#3d3440]">{modelName}</span>
          <span className="text-xs text-[#8b7c89]">{selected.option1Value}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {models.map((model) => {
            const current = selected.option1Value === model;
            const hasAvailableVariant = variants.some((variant) => variant.option1Value === model && variant.stock > 0 && variant.price > 0);
            const hasPricedVariant = variants.some((variant) => variant.option1Value === model && variant.price > 0);
            return (
              <button key={model} type="button" onClick={() => selectModel(model)} aria-pressed={current} aria-label={`${model}${hasAvailableVariant ? '' : '، فعلاً قابل سفارش نیست'}`} className={`rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${current ? 'border-[#bd2d78] bg-[#fff1f7] text-[#9f205f] shadow-sm' : 'border-[#e8e1e7] bg-white text-[#5e5360] hover:border-[#d58aae]'} ${!hasAvailableVariant ? 'border-dashed opacity-65' : ''}`}>
                {model}{!hasAvailableVariant ? <span className="mr-1 text-[10px]">({hasPricedVariant ? 'ناموجود' : 'قیمت ثبت نشده'})</span> : null}
              </button>
            );
          })}
        </div>
      </div>
      {colorName && colors.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between gap-2 text-sm">
            <span className="font-bold text-[#3d3440]">{colorName}</span>
            <span className="text-xs text-[#8b7c89]">{selected.option2Value}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {colors.map((color) => {
              const current = selected.option2Value === color;
              const colorVariant = variants.find((variant) => variant.option1Value === selected.option1Value && variant.option2Value === color);
              const available = Boolean(colorVariant && colorVariant.stock > 0 && colorVariant.price > 0);
              const swatch = isColorOption ? getColorSwatch(color) : null;
              return (
                <button key={color} type="button" onClick={() => selectColor(color)} aria-pressed={current} aria-label={`${color}${available ? '' : '، فعلاً قابل سفارش نیست'}`} className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${current ? 'border-[#bd2d78] bg-[#fff1f7] text-[#9f205f] shadow-sm' : 'border-[#e8e1e7] bg-white text-[#5e5360] hover:border-[#d58aae]'} ${!available ? 'border-dashed opacity-70' : ''}`}>
                  {colorVariant?.image ? <img src={colorVariant.image} alt="" className="h-5 w-5 rounded-md border border-black/10 object-cover" /> : isColorOption && swatch ? <span className="h-4 w-4 rounded-full border border-black/10 shadow-inner" style={{ backgroundColor: swatch }} aria-hidden="true" /> : null}
                  <span>{color}</span>
                  {!available ? <small className="text-[10px] text-[#9a8795]">{colorVariant?.price ? 'ناموجود' : 'قیمت ندارد'}</small> : null}
                  {current ? <Check size={13} aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {selected.image && (
        <div className="flex items-center gap-3 rounded-xl border border-[#eee5ec] bg-white p-2.5">
          <img src={selected.image} alt={`تصویر ${selected.option1Value} ${selected.option2Value}`} className="h-14 w-14 rounded-lg bg-[#fcfafc] object-contain" />
          <div className="min-w-0"><p className="text-xs font-bold text-[#574d58]">تصویر تنوع انتخاب‌شده</p><p className="mt-1 truncate text-[11px] text-[#8b7d88]">{[selected.option1Value, selected.option2Value].filter(Boolean).join(' · ')}</p></div>
        </div>
      )}
    </div>
  );
}

export function ProductVariantPurchasePanel({ product }: { product: ProductBase }) {
  const { variants, selected } = useVariantContext();
  if (!variants.length) {
    return <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-3 text-sm leading-6 text-rose-700" role="status">این محصول دارای تنوع است، اما در حال حاضر هیچ ترکیب فعالی برای خرید ثبت نشده است. لطفاً با پشتیبانی فروشگاه تماس بگیرید.</p>;
  }
  if (!selected) return <p className="text-sm text-[#887b87]">در حال حاضر تنوع فعالی برای این محصول ثبت نشده است.</p>;
  const hasPrice = selected.price > 0;
  const hasDiscount = hasPrice && selected.compareAtPrice != null && selected.compareAtPrice > selected.price;
  const discount = hasDiscount && selected.compareAtPrice ? Math.round((1 - selected.price / selected.compareAtPrice) * 100) : 0;
  const label = buildProductVariantLabel(selected);

  return (
    <>
      <div className="mb-4 space-y-4">
        <VariantSelectors />
        <div className="fbl-v7-price-heading">
          <div><span className="fbl-v7-section-label">قیمت تنوع انتخاب‌شده</span><div className="fbl-v7-price-line"><strong className="fbl-v7-current-price">{hasPrice ? formatToman(selected.price) : 'به‌زودی'}</strong>{hasDiscount && selected.compareAtPrice ? <span className="fbl-v7-old-price">{formatToman(selected.compareAtPrice)}</span> : null}</div></div>
          {hasDiscount ? <div className="fbl-v7-discount"><span>{discount.toLocaleString('fa-IR')}٪ تخفیف</span><small>قیمت ویژه همین تنوع</small></div> : null}
        </div>
        {selected.sku ? <div className="flex items-center justify-between gap-3 text-[11px] text-[#8b7c89]"><span>شناسه این تنوع</span><code dir="ltr" className="rounded-md bg-[#f7f3f6] px-2 py-1 font-semibold text-[#655565]">{selected.sku}</code></div> : null}
        <div className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-xs ${selected.stock > 0 ? 'bg-[#f0f8f2] text-[#39734a]' : 'bg-[#fff4f4] text-[#a34c55]'}`}>
          <span className="inline-flex items-center gap-1.5 font-semibold"><PackageCheck size={15} />{selected.stock > 0 ? 'موجود و آماده سفارش' : 'این ترکیب فعلاً ناموجود است'}</span>
          <span>موجودی: {selected.stock.toLocaleString('fa-IR')} عدد</span>
        </div>
      </div>
      <div className="fbl-v7-actions hidden md:grid">
        {hasPrice && selected.stock > 0 ? <AddToCartButton product={{ ...product, id: product.id, variantId: selected.id, variantLabel: label, sku: selected.sku, price: selected.price, stock: selected.stock, mainImage: selected.image || product.mainImage }} /> : <div className="fbl-v7-unpriced" role="status">{selected.stock <= 0 ? 'این مدل و رنگ در حال حاضر موجود نیست.' : 'قیمت این تنوع هنوز ثبت نشده است.'}</div>}
        <div className="fbl-v7-secondary-actions"><WishlistButton productId={product.id} variant="button" className="fbl-v7-wishlist" /><ShareButton title={product.name} /></div>
      </div>
    </>
  );
}

export function ProductVariantMobilePurchaseBar({ product }: { product: ProductBase }) {
  const { variants, selected } = useVariantContext();
  const variant = selected;
  const price = variant?.price ?? 0;
  const compareAtPrice = variant?.compareAtPrice ?? null;
  const stock = variant?.stock ?? 0;
  const label = variant ? buildProductVariantLabel(variant) : undefined;
  const hasDiscount = price > 0 && compareAtPrice != null && compareAtPrice > price;
  const summaryImage = variant?.image || product.mainImage;
  const discountPercent = hasDiscount && compareAtPrice ? Math.round((1 - price / compareAtPrice) * 100) : 0;
  return (
    <div className="fbl-v7-mobile-purchase" role="region" aria-label={`خرید و دسترسی سریع ${product.name}`}>
      <div className="fbl-v7-mobile-purchase__inner">
        <div className="fbl-v7-mobile-purchase__action">
          {variant && price > 0 && stock > 0 ? <AddToCartButton product={{ ...product, variantId: variant.id, variantLabel: label, sku: variant.sku, price, stock, mainImage: variant.image || product.mainImage }} showQuantity={false} mode="quick" /> : <div className="fbl-v7-mobile-purchase__unpriced" role="status">{!variant ? 'تنوع فعالی ثبت نشده' : stock <= 0 ? 'ناموجود' : 'قیمت ثبت نشده'}</div>}
        </div>
        <div className="fbl-v7-mobile-purchase__tools" role="group" aria-label="عملیات محصول">
          <WishlistButton productId={product.id} variant="icon" className="fbl-v7-mobile-purchase__tool fbl-v7-mobile-purchase__tool--wishlist" />
          <span className="fbl-v7-mobile-purchase__share"><ShareButton title={product.name} /></span>
        </div>
        <div className="fbl-v7-mobile-purchase__summary" aria-live="polite">
          <span className="fbl-v7-mobile-purchase__summary-media">
            {summaryImage ? <Image src={summaryImage} alt="" width={54} height={54} sizes="54px" loading="lazy" /> : <span aria-hidden="true">F</span>}
          </span>
          <span className="fbl-v7-mobile-purchase__summary-copy">
            <strong>{product.name}</strong>
            {variant ? <small>{[variant.option1Value, variant.option2Value].filter(Boolean).join(' · ')}</small> : null}
            <span className="fbl-v7-mobile-purchase__summary-prices">
              <b>{price > 0 ? formatToman(price) : 'به‌زودی'}</b>
              {hasDiscount && compareAtPrice ? <del>{formatToman(compareAtPrice)}</del> : null}
              {hasDiscount ? <em>{discountPercent.toLocaleString('fa-IR')}٪</em> : null}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
