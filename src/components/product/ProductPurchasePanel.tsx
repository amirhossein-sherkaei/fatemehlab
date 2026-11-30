import Link from 'next/link';
import { CheckCircle2, ChevronLeft, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { formatToman } from '@/lib/currency';
import AddToCartButton from '@/app/products/[slug]/add-to-cart';
import StockNotifyButton from '@/components/product/StockNotifyButton';
import WishlistButton from '@/components/storefront/WishlistButton';
import ShareButton from '@/components/storefront/ShareButton';

type PurchaseProduct = {
  id: string;
  name: string;
  slug: string;
  price: number;
  stock: number;
  mainImage: string | null;
};

type ProductPurchasePanelProps = {
  product: PurchaseProduct;
  isPriced: boolean;
  isAvailable: boolean;
  hasDiscount: boolean;
  discountPercent: number;
  savingsAmount: number;
};

/**
 * V6 purchase decision panel.
 * It deliberately delegates cart, wishlist, stock-notification and share
 * behavior to the existing storefront components; no commerce payload changes.
 */
export default function ProductPurchasePanel({
  product,
  isPriced,
  isAvailable,
  hasDiscount,
  discountPercent,
  savingsAmount,
}: ProductPurchasePanelProps) {
  return (
    <section className="fbl-v6-purchase-card" id="product-purchase" aria-labelledby="fbl-v6-purchase-title">
      <div className="fbl-v6-purchase-card__topline">
        <div>
          <span className="fbl-v6-purchase-card__eyebrow">انتخاب و خرید</span>
          <h2 id="fbl-v6-purchase-title">قیمت و ثبت سفارش</h2>
        </div>
      </div>

      <div className="fbl-v6-price-block">
        <div className="fbl-v6-price-block__main">
          <span className="fbl-v6-price-block__label">قیمت محصول</span>
          <strong className="fbl-v6-price-block__value">
            {isPriced ? formatToman(product.price) : 'به‌زودی'}
          </strong>
          {hasDiscount && (
            <span className="fbl-v6-price-block__old-price">
              {formatToman(product.price + savingsAmount)}
            </span>
          )}
        </div>

        {hasDiscount && (
          <div className="fbl-v6-discount-badge" aria-label={`${discountPercent.toLocaleString('fa-IR')} درصد تخفیف`}>
            <span>{discountPercent.toLocaleString('fa-IR')}٪</span>
            <small>تخفیف</small>
          </div>
        )}
      </div>

      {hasDiscount && (
        <p className="fbl-v6-savings-line">
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>میزان صرفه‌جویی شما</span>
          <strong>{formatToman(savingsAmount)}</strong>
        </p>
      )}

      <div className="fbl-v6-purchase-card__actions">
        {isAvailable ? (
          <AddToCartButton product={product} />
        ) : product.stock > 0 && !isPriced ? (
          <div className="fbl-v6-unpriced-message" role="status">
            قیمت این محصول هنوز ثبت نشده است.
          </div>
        ) : (
          <StockNotifyButton productId={product.id} />
        )}
      </div>

      <div className="fbl-v6-secondary-actions">
        <WishlistButton productId={product.id} variant="button" className="fbl-v6-wishlist-button" />
        <ShareButton title={product.name} />
      </div>

      <div className="fbl-v6-purchase-assurances" aria-label="اطلاعات خرید">
        <div className="fbl-v6-purchase-assurance">
          <ShieldCheck size={18} aria-hidden="true" />
          <span><strong>پرداخت امن</strong><small>از طریق درگاه پرداخت فروشگاه</small></span>
        </div>
        <Link href="/policies/shipping" className="fbl-v6-purchase-assurance">
          <Truck size={18} aria-hidden="true" />
          <span><strong>شرایط ارسال</strong><small>جزئیات روش و شرایط ارسال</small></span>
          <ChevronLeft size={15} aria-hidden="true" />
        </Link>
        <Link href="/policies/returns" className="fbl-v6-purchase-assurance">
          <RotateCcw size={18} aria-hidden="true" />
          <span><strong>قوانین بازگشت</strong><small>مطالعهٔ شرایط بازگشت کالا</small></span>
          <ChevronLeft size={15} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
