'use client';

import { useMemo, useState } from 'react';
import SafeImage from '@/components/product/SafeImage';
import { useCartStore } from '@/store/cart';
import { formatToman } from '@/lib/currency';
import { Check, CheckCheck, Plus } from 'lucide-react';
import { ShoppingBag, Sparkles } from '@/components/icons/StoreIconArt';
import { toast } from 'sonner';
import { getPublicProductName } from '@/lib/product-content';

type Product = {
  id: string;
  name: string;
  slug: string;
  price: number;
  mainImage: string | null;
  stock?: number;
  hasVariants?: boolean;
};

type FrequentlyBoughtTogetherProps = {
  currentProduct: Product;
  fbtProducts: Product[];
};

/**
 * FBL Product Commerce Experience V4.
 * The current product is fixed; every complementary product is opt-in.
 * Cart payload and store actions intentionally remain unchanged.
 */
export default function FrequentlyBoughtTogether({
  currentProduct,
  fbtProducts,
}: FrequentlyBoughtTogetherProps) {
  const addBundle = useCartStore((state) => state.addBundle);
  const openCart = useCartStore((state) => state.openCart);

  const recommendations = useMemo(
    () =>
      Array.from(
        new Map(
          fbtProducts
            .filter(
              (product) =>
                product.id !== currentProduct.id &&
                !product.hasVariants &&
                product.price > 0 &&
                (product.stock ?? 0) > 0,
            )
            .map((product) => [product.id, product]),
        ).values(),
      ),
    [currentProduct.id, fbtProducts],
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedExtras = recommendations.filter((product) => selectedIds.includes(product.id));
  const selectedProducts = [currentProduct, ...selectedExtras];
  const totalPrice = selectedProducts.reduce((sum, product) => sum + product.price, 0);
  const everyExtraSelected = recommendations.length > 0 && selectedExtras.length === recommendations.length;

  if (
    currentProduct.hasVariants ||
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
      everyExtraSelected ? [] : recommendations.map((product) => product.id),
    );
  };

  const handleAddBundle = () => {
    if (selectedExtras.length === 0) return;

    addBundle(
      selectedProducts.map((product) => ({
        id: product.id,
        name: getPublicProductName(product.name),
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
    <section className="fbl-bundle-section fbl-bundle-v4" aria-labelledby="fbl-bundle-title">
      <header className="fbl-bundle-v4__header">
        <div className="fbl-bundle-v4__intro">
          <span className="fbl-bundle-v4__eyebrow">
            <Sparkles size={14} aria-hidden="true" />
            بر اساس سفارش‌های تکمیل‌شده
          </span>
          <h2 id="fbl-bundle-title">محصولات همراه این محصول</h2>
          <p>این گزینه‌ها در سفارش‌های تکمیل‌شده همراه این محصول ثبت شده‌اند؛ فقط مواردی که خودت انتخاب کنی به سبد اضافه می‌شوند.</p>
        </div>
        <div className="fbl-bundle-v4__tools">
          <span className="fbl-bundle-v4__available-count">
            {recommendations.length.toLocaleString('fa-IR')} گزینه برای انتخاب
          </span>
          {recommendations.length > 1 && (
            <button
              type="button"
              className="fbl-bundle-v4__select-all"
              onClick={toggleAll}
              aria-pressed={everyExtraSelected}
            >
              <CheckCheck size={15} aria-hidden="true" />
              {everyExtraSelected ? 'حذف انتخاب‌ها' : 'انتخاب همه'}
            </button>
          )}
        </div>
      </header>

      <div className="fbl-bundle-v4__layout">
        <div className="fbl-bundle-v4__choices" role="group" aria-label="محصول اصلی و گزینه‌های پیشنهادی">
          <article className="fbl-bundle-v4__main-product">
            <span className="fbl-bundle-v4__main-badge">
              <Check size={13} aria-hidden="true" />
              محصول اصلی
            </span>
            <span className="fbl-bundle-v4__image">
              <SafeImage
                src={currentProduct.mainImage}
                alt=""
                fill
                sizes="(max-width: 640px) 76px, 104px"
                className="object-contain p-2"
              />
            </span>
            <span className="fbl-bundle-v4__product-content">
              <span className="fbl-bundle-v4__product-role">در این ترکیب ثابت است</span>
              <span className="fbl-bundle-v4__product-name">{getPublicProductName(currentProduct.name)}</span>
              <strong className="fbl-bundle-v4__product-price">{formatToman(currentProduct.price)}</strong>
            </span>
            <span className="fbl-bundle-v4__fixed-indicator" aria-hidden="true">
              <Check size={17} />
            </span>
          </article>

          {recommendations.map((product) => {
            const isSelected = selectedIds.includes(product.id);
            return (
              <button
                key={product.id}
                type="button"
                onClick={() => toggleSelection(product.id)}
                aria-pressed={isSelected}
                aria-label={`${getPublicProductName(product.name)}، ${formatToman(product.price)}، ${isSelected ? 'انتخاب شده؛ برای حذف از ترکیب لمس کنید' : 'اختیاری؛ برای افزودن به ترکیب لمس کنید'}`}
                className={`fbl-bundle-v4__option ${isSelected ? 'is-selected' : ''}`}
              >
                <span className="fbl-bundle-v4__image">
                  <SafeImage
                    src={product.mainImage}
                    alt=""
                    fill
                    sizes="(max-width: 640px) 76px, 104px"
                    className="object-contain p-2"
                  />
                </span>
                <span className="fbl-bundle-v4__product-content">
                  <span className="fbl-bundle-v4__product-role">
                    {isSelected ? 'به ترکیب اضافه شده' : 'پیشنهاد اختیاری'}
                  </span>
                  <span className="fbl-bundle-v4__product-name">{getPublicProductName(product.name)}</span>
                  <strong className="fbl-bundle-v4__product-price">{formatToman(product.price)}</strong>
                </span>
                <span className="fbl-bundle-v4__toggle" aria-hidden="true">
                  {isSelected ? <Check size={17} strokeWidth={2.8} /> : <Plus size={17} />}
                </span>
              </button>
            );
          })}
        </div>

        <aside className="fbl-bundle-v4__summary" aria-label="خلاصه ترکیب انتخابی">
          <div className="fbl-bundle-v4__summary-top">
            <span className="fbl-bundle-v4__summary-caption">خلاصه انتخاب تو</span>
            <span className="fbl-bundle-v4__summary-count" aria-live="polite" aria-atomic="true">
              {(selectedExtras.length + 1).toLocaleString('fa-IR')} محصول
            </span>
          </div>
          <div className="fbl-bundle-v4__summary-total" aria-live="polite" aria-atomic="true">
            <span>مجموع قیمت</span>
            <strong>{formatToman(totalPrice)}</strong>
          </div>
          <p className="fbl-bundle-v4__summary-note">
            {selectedExtras.length === 0
              ? 'در حال حاضر فقط محصول اصلی در انتخاب توست.'
              : `${selectedExtras.length.toLocaleString('fa-IR')} گزینه به ترکیب انتخابی تو اضافه شده است.`}
          </p>
          <button
            type="button"
            onClick={handleAddBundle}
            disabled={selectedExtras.length === 0}
            className="fbl-bundle-v4__submit"
          >
            <ShoppingBag size={19} aria-hidden="true" />
            {selectedExtras.length === 0 ? 'انتخاب یک گزینه برای ادامه' : 'افزودن ترکیب به سبد خرید'}
          </button>
          <span className="fbl-bundle-v4__disclaimer">هیچ گزینه‌ای بدون انتخاب تو به سبد اضافه نمی‌شود.</span>
        </aside>
      </div>
    </section>
  );
}
