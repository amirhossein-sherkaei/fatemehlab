'use client';

import { useState } from 'react';
import { useCartStore } from '@/store/cart';
import { ShoppingBag, Loader2, Check, Plus, Minus, Zap, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';

type CartProduct = {
  id: string;
  name: string;
  slug: string;
  price: number;
  stock: number;
  mainImage: string | null;
  variantId?: string;
  variantLabel?: string;
  sku?: string | null;
};

type AddToCartButtonProps = {
  product: CartProduct;
  /** Hide the quantity stepper when the CTA sits in a narrow mobile purchase strip. */
  showQuantity?: boolean;
  /** Reference-matched quick-purchase treatment for the sticky mobile CTA only. */
  mode?: 'default' | 'quick';
};

export default function AddToCartButton({
  product,
  showQuantity = true,
  mode = 'default',
}: AddToCartButtonProps) {
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(false);
  const [added, setAdded] = useState(false);
  const addItem = useCartStore((state) => state.addItem);
  const openCart = useCartStore((state) => state.openCart);

  const hasPrice = product.price > 0;
  const hasStock = product.stock > 0;
  const canPurchase = hasPrice && hasStock;
  const safeQuantity = Math.min(Math.max(quantity, 1), Math.max(product.stock, 1));

  const handleAdd = () => {
    if (!canPurchase || loading || added) return;
    setLoading(true);

    window.setTimeout(() => {
      addItem(
        {
          id: product.variantId ? `${product.id}::${product.variantId}` : product.id,
          productId: product.id,
          variantId: product.variantId,
          variantLabel: product.variantLabel,
          sku: product.sku ?? null,
          name: product.name,
          slug: product.slug,
          price: product.price,
          mainImage: product.mainImage,
          stock: product.stock,
        },
        safeQuantity,
      );

      setLoading(false);
      setAdded(true);
      toast.success(`${safeQuantity.toLocaleString('fa-IR')} عدد به سبد خرید اضافه شد`, {
        action: {
          label: 'مشاهده سبد',
          onClick: () => openCart(),
        },
        duration: 3000,
      });
      openCart();
      window.setTimeout(() => setAdded(false), 2000);
    }, 350);
  };

  return (
    <div className={`fbl-add-to-cart ${showQuantity && canPurchase ? 'has-quantity' : 'button-only'}`}>
      {showQuantity && canPurchase && (
        <div className="fbl-add-to-cart__quantity" aria-label="انتخاب تعداد محصول">
          <button
            type="button"
            onClick={() => setQuantity((current) => Math.max(1, current - 1))}
            disabled={safeQuantity <= 1 || loading}
            className="fbl-add-to-cart__stepper-button"
            aria-label="کاهش تعداد"
          >
            <Minus size={17} aria-hidden="true" />
          </button>
          <span className="fbl-add-to-cart__quantity-value" aria-live="polite">
            {safeQuantity.toLocaleString('fa-IR')}
          </span>
          <button
            type="button"
            onClick={() => setQuantity((current) => Math.min(product.stock, current + 1))}
            disabled={safeQuantity >= product.stock || loading}
            className="fbl-add-to-cart__stepper-button"
            aria-label="افزایش تعداد"
          >
            <Plus size={17} aria-hidden="true" />
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={handleAdd}
        disabled={!canPurchase || loading || added}
        className={`fbl-add-to-cart__submit ${mode === 'quick' ? 'fbl-add-to-cart__submit--quick' : ''} ${added ? 'is-added' : ''} ${!canPurchase ? 'is-unavailable' : ''}`}
        aria-live="polite"
      >
        {loading ? (
          <><Loader2 size={20} className="animate-spin" aria-hidden="true" /><span>در حال افزودن…</span></>
        ) : added ? (
          <><Check size={20} aria-hidden="true" /><span>به سبد اضافه شد</span></>
        ) : canPurchase ? (
          mode === 'quick' ? (
            <><span className="fbl-add-to-cart__quick-arrow"><ChevronRight size={19} aria-hidden="true" /></span><Zap size={19} aria-hidden="true" /><span>خرید مطمئن و سریع</span></>
          ) : (
            <><ShoppingBag size={20} aria-hidden="true" /><span>افزودن به سبد خرید</span></>
          )
        ) : !hasPrice ? (
          <span>در انتظار قیمت</span>
        ) : (
          <span>ناموجود</span>
        )}
      </button>
    </div>
  );
}
