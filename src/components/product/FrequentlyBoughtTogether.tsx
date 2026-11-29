'use client';

import { useState } from 'react';
import SafeImage from '@/components/product/SafeImage';
import { useCartStore } from '@/store/cart';
import { formatToman } from '@/lib/currency';
import { Check, ShoppingBag, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

type Product = {
  id: string;
  name: string;
  slug: string;
  price: number;
  mainImage: string | null;
  stock?: number;
};

export default function FrequentlyBoughtTogether({
  currentProduct,
  fbtProducts,
}: {
  currentProduct: Product;
  fbtProducts: Product[];
}) {
  const { addBundle, openCart } = useCartStore();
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

  const allProducts = [currentProduct, ...recommendations];
  const [selectedIds, setSelectedIds] = useState<string[]>(() => [
    currentProduct.id,
    ...recommendations.map((product) => product.id),
  ]);

  const selectedProducts = allProducts.filter((product) =>
    selectedIds.includes(product.id),
  );
  const totalPrice = selectedProducts.reduce(
    (sum, product) => sum + product.price,
    0,
  );

  const toggleSelection = (productId: string) => {
    if (productId === currentProduct.id) return;
    setSelectedIds((current) =>
      current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId],
    );
  };

  const handleAddBundle = () => {
    if (selectedProducts.length === 0) return;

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

    toast.success('محصولات انتخاب‌شده به سبد خرید اضافه شدند');
    openCart();
  };

  if (
    recommendations.length === 0 ||
    currentProduct.price <= 0 ||
    (currentProduct.stock ?? 0) <= 0
  ) {
    return null;
  }

  return (
    <section className="fbl-bundle-section" aria-labelledby="fbl-bundle-title">
      <header className="fbl-bundle-section__header">
        <div className="fbl-bundle-section__heading">
          <span className="fbl-bundle-section__eyebrow">
            <Sparkles size={14} aria-hidden="true" />
            پیشنهادهای مکمل
          </span>
          <h2 id="fbl-bundle-title">یک انتخاب کامل‌تر</h2>
          <p>
            محصول اصلی را نگه دار و هر پیشنهاد مکملی را که نیاز داری به ترکیبت اضافه کن.
          </p>
        </div>
        <span className="fbl-bundle-section__count">
          {allProducts.length.toLocaleString('fa-IR')} انتخاب
        </span>
      </header>

      <div className="fbl-bundle-section__products" role="group" aria-label="انتخاب محصولات مکمل">
        {allProducts.map((product, index) => {
          const isMain = index === 0;
          const isSelected = selectedIds.includes(product.id);

          return (
            <button
              key={product.id}
              type="button"
              disabled={isMain}
              onClick={() => toggleSelection(product.id)}
              aria-pressed={isSelected}
              aria-label={
                isMain
                  ? `${product.name}، محصول اصلی و همیشه انتخاب‌شده`
                  : `${product.name}، ${
                      isSelected ? 'انتخاب‌شده؛ برای حذف لمس کنید' : 'برای افزودن لمس کنید'
                    }`
              }
              className={[
                'fbl-bundle-product',
                isSelected ? 'is-selected' : 'is-unselected',
                isMain ? 'is-main' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <span className="fbl-bundle-product__image">
                <SafeImage
                  src={product.mainImage}
                  alt=""
                  fill
                  sizes="88px"
                  className="object-contain p-2"
                />
              </span>

              <span className="fbl-bundle-product__content">
                <span className="fbl-bundle-product__kind">
                  {isMain ? 'محصول اصلی' : 'پیشنهاد مکمل'}
                </span>
                <span className="fbl-bundle-product__name">{product.name}</span>
                <span className="fbl-bundle-product__price">
                  {formatToman(product.price)}
                </span>
              </span>

              <span className="fbl-bundle-product__selection" aria-hidden="true">
                {isSelected ? <Check size={16} strokeWidth={2.6} /> : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className="fbl-bundle-summary" aria-live="polite">
        <div className="fbl-bundle-summary__total">
          <span className="fbl-bundle-summary__label">
            مجموع {selectedProducts.length.toLocaleString('fa-IR')} محصول انتخابی
          </span>
          <strong>{formatToman(totalPrice)}</strong>
        </div>
        <button
          type="button"
          onClick={handleAddBundle}
          disabled={selectedProducts.length === 0}
          className="fbl-bundle-summary__button"
        >
          <ShoppingBag size={19} aria-hidden="true" />
          افزودن انتخاب‌ها به سبد خرید
        </button>
      </div>
    </section>
  );
}
