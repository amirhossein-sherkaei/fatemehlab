'use client';

import { useState } from 'react';
import SafeImage from '@/components/product/SafeImage';
import { useCartStore } from '@/store/cart';
import { formatToman } from '@/lib/currency';
import { Check, CheckCheck, ShoppingBag, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

type Product = {
  id: string;
  name: string;
  slug: string;
  price: number;
  mainImage: string | null;
  stock?: number;
};

type FrequentlyBoughtTogetherProps = {
  currentProduct: Product;
  fbtProducts: Product[];
};

/**
 * FBL Product Commerce Experience V3
 * Complementary products are opt-in. The primary product is never removable.
 */
export default function FrequentlyBoughtTogether({
  currentProduct,
  fbtProducts,
}: FrequentlyBoughtTogetherProps) {
  const addBundle = useCartStore((state) => state.addBundle);
  const openCart = useCartStore((state) => state.openCart);

  const recommendations = Array.from(
    new Map(
      fbtProducts
        .filter(
          (product) =>
            product.id !== currentProduct.id &&
            product.price > 0 &&
            (product.stock ?? 0) > 0,
        )
        .map((product) => [product.id, product]),
    ).values(),
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([currentProduct.id]);
  const selectedExtras = recommendations.filter((product) => selectedIds.includes(product.id));
  const selectedProducts = [currentProduct, ...selectedExtras];
  const totalPrice = selectedProducts.reduce((sum, product) => sum + product.price, 0);
  const everyExtraSelected = recommendations.length > 0 && selectedExtras.length === recommendations.length;

  if (
    recommendations.length === 0 ||
    currentProduct.price <= 0 ||
    (currentProduct.stock ?? 0) <= 0
  ) {
    return null;
  }

  const toggleSelection = (productId: string) => {
    setSelectedIds((current) =>
      current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId],
    );
  };

  const toggleAll = () => {
    setSelectedIds(
      everyExtraSelected
        ? [currentProduct.id]
        : [currentProduct.id, ...recommendations.map((product) => product.id)],
    );
  };

  const handleAddBundle = () => {
    // Add-on products require an explicit customer choice; no preselected upsells.
    if (selectedExtras.length === 0) return;

    addBundle(
      selectedProducts.map((product) => ({
        id: product.id,
        name: product.name,
        slug: product.slug,
        price: product.price,
        mainImage: product.mainImage,
        stock: product.stock,
      })),
    );

    toast.success(`${selectedProducts.length.toLocaleString('fa-IR')} محصول به سبد خرید اضافه شد`);
    openCart();
  };

  return (
    <section className="fbl-bundle-section" aria-labelledby="fbl-bundle-title">
      <header className="fbl-bundle-section__header">
        <div className="fbl-bundle-section__heading">
          <span className="fbl-bundle-section__eyebrow">
            <Sparkles size={14} aria-hidden="true" />
            پیشنهادهای مکمل
          </span>
          <h2 id="fbl-bundle-title">روتینت را کامل‌تر کن</h2>
          <p>
            محصول اصلی ثابت است؛ هر محصول مکملی را که واقعاً نیاز داری، خودت انتخاب کن.
          </p>
        </div>
        <div className="fbl-bundle-section__header-actions">
          <span className="fbl-bundle-section__count">
            {recommendations.length.toLocaleString('fa-IR')} پیشنهاد
          </span>
          {recommendations.length > 1 && (
            <button
              type="button"
              className="fbl-bundle-select-all"
              onClick={toggleAll}
              aria-pressed={everyExtraSelected}
            >
              <CheckCheck size={14} aria-hidden="true" />
              {everyExtraSelected ? 'لغو انتخاب مکمل‌ها' : 'انتخاب همه'}
            </button>
          )}
        </div>
      </header>

      <div className="fbl-bundle-section__products" role="group" aria-label="انتخاب محصولات مکمل">
        <div
          className="fbl-bundle-product is-selected is-main"
          role="group"
          aria-label={`${currentProduct.name}، محصول اصلی و ثابت در این ترکیب`}
        >
          <span className="fbl-bundle-product__image">
            <SafeImage
              src={currentProduct.mainImage}
              alt=""
              fill
              sizes="(max-width: 520px) 72px, 88px"
              className="object-contain p-2"
            />
          </span>
          <span className="fbl-bundle-product__content">
            <span className="fbl-bundle-product__kind">محصول اصلی · انتخاب‌شده</span>
            <span className="fbl-bundle-product__name">{currentProduct.name}</span>
            <span className="fbl-bundle-product__price">{formatToman(currentProduct.price)}</span>
          </span>
          <span className="fbl-bundle-product__selection" aria-hidden="true">
            <Check size={16} strokeWidth={2.6} />
          </span>
        </div>

        {recommendations.map((product) => {
          const isSelected = selectedIds.includes(product.id);
          return (
            <button
              key={product.id}
              type="button"
              onClick={() => toggleSelection(product.id)}
              aria-pressed={isSelected}
              aria-label={`${product.name}، ${formatToman(product.price)}، ${
                isSelected ? 'انتخاب‌شده؛ برای حذف لمس کنید' : 'برای افزودن به ترکیب لمس کنید'
              }`}
              className={[
                'fbl-bundle-product',
                isSelected ? 'is-selected' : 'is-unselected',
              ].join(' ')}
            >
              <span className="fbl-bundle-product__image">
                <SafeImage
                  src={product.mainImage}
                  alt=""
                  fill
                  sizes="(max-width: 520px) 72px, 88px"
                  className="object-contain p-2"
                />
              </span>
              <span className="fbl-bundle-product__content">
                <span className="fbl-bundle-product__kind">
                  {isSelected ? 'به ترکیب اضافه شد' : 'اختیاری · پیشنهاد مکمل'}
                </span>
                <span className="fbl-bundle-product__name">{product.name}</span>
                <span className="fbl-bundle-product__price">{formatToman(product.price)}</span>
              </span>
              <span className="fbl-bundle-product__selection" aria-hidden="true">
                {isSelected ? <Check size={16} strokeWidth={2.6} /> : <span className="fbl-bundle-product__plus">+</span>}
              </span>
            </button>
          );
        })}
      </div>

      <div className="fbl-bundle-summary" aria-live="polite" aria-atomic="true">
        <div className="fbl-bundle-summary__total">
          <span className="fbl-bundle-summary__label">
            {selectedExtras.length === 0
              ? 'برای افزودن ترکیب، یک مکمل انتخاب کن'
              : `${selectedProducts.length.toLocaleString('fa-IR')} محصول انتخاب‌شده`}
          </span>
          <strong>{formatToman(totalPrice)}</strong>
          <span className="fbl-bundle-summary__note">مجموع قیمت محصول اصلی و انتخاب‌های تو</span>
        </div>
        <button
          type="button"
          onClick={handleAddBundle}
          disabled={selectedExtras.length === 0}
          className="fbl-bundle-summary__button"
        >
          <ShoppingBag size={19} aria-hidden="true" />
          {selectedExtras.length === 0
            ? 'ابتدا یک مکمل انتخاب کن'
            : 'افزودن ترکیب به سبد خرید'}
        </button>
      </div>
    </section>
  );
}
