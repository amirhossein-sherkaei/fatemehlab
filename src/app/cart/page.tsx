'use client';

import { useEffect, useState } from 'react';
import { useCartStore } from '@/store/cart';
import { formatToman } from '@/lib/currency';
import { Trash2, Plus, Minus, ArrowRight, Loader2, ReceiptText } from 'lucide-react';
import { ShieldCheck, ShoppingBag, Sparkles, Truck, PackageCheck } from '@/components/icons/StoreIconArt';
import Image from 'next/image';
import Link from 'next/link';
import Footer from '@/components/storefront/Footer';
import {
  calculateCheckoutPricing,
  DEFAULT_CHECKOUT_FEE_SETTINGS,
} from '@/lib/order-pricing';

/* FBL-CART-CHECKOUT-FEES-V1 */

export default function CartPage() {
  const { items, removeItem, updateQuantity, getTotalPrice, clearCart } = useCartStore();
  const [isMounted, setIsMounted] = useState(false);
  const [feeSettings, setFeeSettings] = useState(DEFAULT_CHECKOUT_FEE_SETTINGS);
  const [feeSettingsStatus, setFeeSettingsStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    let active = true;

    fetch('/api/checkout/fees', {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || data?.success !== true || !data.settings) {
          throw new Error('CHECKOUT_FEES_UNAVAILABLE');
        }
        if (!active) return;
        setFeeSettings(data.settings);
        setFeeSettingsStatus('ready');
      })
      .catch(() => {
        if (!active) return;
        setFeeSettingsStatus('error');
      });

    return () => {
      active = false;
    };
  }, []);

  if (!isMounted) {
    return (
      <div className="min-h-screen bg-background pt-32 flex justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#c61d70] border-t-transparent" />
      </div>
    );
  }

  const totalPrice = getTotalPrice();
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
  const hasUnavailableItems = items.some(
    (item) => typeof item.stock === 'number' && (item.stock <= 0 || item.quantity > item.stock),
  );
  const pricing = calculateCheckoutPricing(totalPrice, 0, feeSettings);
  const canContinue = !hasUnavailableItems && feeSettingsStatus === 'ready';

  const formatMoney = (amount: number) => formatToman(amount);
  const feeValue = (amount: number) => (
    feeSettingsStatus === 'ready' ? formatMoney(amount) : '—'
  );

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <main className="container-custom flex-1 py-6 pb-44 md:py-10 md:pb-12">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 md:mb-7">
          <div>
            <h1 className="text-2xl font-extrabold text-ink md:text-3xl">
              سبد خرید شما
              <span className="mr-2 text-sm font-semibold text-[#918a95]">
                ({totalUnits.toLocaleString('fa-IR')} کالا)
              </span>
            </h1>
            <p className="mt-1 text-xs text-[#8b818b]">جزئیات سفارش و هزینه‌های نهایی را پیش از تسویه بررسی کنید.</p>
          </div>
          <Link
            href="/products"
            data-fbl-cart-continue-link="true"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#ead6e2] bg-white/90 px-4 text-xs font-bold text-[#8f456d] shadow-sm transition hover:border-[#d89abc] hover:bg-[#fff5fa] hover:text-[#b62470] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c61d70]"
          >
            ادامه خرید <ArrowRight size={15} />
          </Link>
        </div>

        {items.length === 0 ? (
          <div className="glass-panel mx-auto flex max-w-md flex-col items-center justify-center p-10 text-center md:p-16">
            <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-white shadow-sm">
              <ShoppingBag className="h-9 w-9 text-muted" />
            </div>
            <h2 className="mb-2 text-xl font-bold text-ink md:text-2xl">سبد خرید شما خالی است</h2>
            <p className="mb-8 text-sm text-muted">هنوز محصولی به سبد خرید اضافه نکرده‌اید.</p>
            <Link href="/products" className="btn-primary w-full">
              مشاهده محصولات
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="space-y-3 lg:col-span-2" aria-label="محصولات سبد خرید">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="glass-panel flex items-center gap-3 rounded-2xl p-3.5 md:gap-4 md:p-4"
                >
                  <Link
                    href={`/products/${item.slug}`}
                    className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-oat md:h-24 md:w-24"
                    aria-label={`مشاهده ${item.name}`}
                  >
                    {item.mainImage ? (
                      <Image
                        src={item.mainImage}
                        alt={item.name}
                        fill
                        sizes="96px"
                        className="object-contain p-2"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Sparkles className="h-6 w-6 text-sage/30" />
                      </div>
                    )}
                  </Link>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/products/${item.slug}`}
                        className="line-clamp-2 text-sm font-bold text-ink transition hover:text-[#a51f66]"
                      >
                        {item.name}
                        {item.variantLabel && <small className="mt-1 block text-xs font-medium text-[#8b7c89]">{item.variantLabel}</small>}
                      </Link>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        className="-m-1.5 shrink-0 rounded-lg p-1.5 text-muted transition hover:bg-rose-50 hover:text-rose"
                        aria-label={`حذف ${item.name} از سبد خرید`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>

                    <p className="mt-1 text-[11px] text-muted">{formatMoney(item.price)} برای هر عدد</p>

                    {typeof item.stock === 'number' && (item.stock <= 0 || item.quantity > item.stock) && (
                      <p role="alert" className="mt-1 text-[10px] font-bold text-rose-600">
                        موجودی این محصول تغییر کرده؛ تعداد را اصلاح یا محصول را حذف کنید.
                      </p>
                    )}

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="flex items-center overflow-hidden rounded-lg border border-line bg-white">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          disabled={typeof item.stock === 'number' && item.quantity >= item.stock}
                          className="p-2 text-ink transition hover:bg-chalk disabled:cursor-not-allowed disabled:opacity-30"
                          aria-label="افزایش تعداد"
                        >
                          <Plus size={14} />
                        </button>
                        <span className="w-8 text-center text-sm font-bold tabular-nums">
                          {item.quantity.toLocaleString('fa-IR')}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          disabled={item.quantity <= 1}
                          className="p-2 text-ink transition hover:bg-chalk disabled:opacity-30"
                          aria-label="کاهش تعداد"
                        >
                          <Minus size={14} />
                        </button>
                      </div>
                      <strong className="text-sm font-extrabold text-ink tabular-nums">
                        {formatMoney(item.price * item.quantity)}
                      </strong>
                    </div>
                  </div>
                </article>
              ))}

              <button
                type="button"
                onClick={clearCart}
                className="mt-2 text-xs text-muted underline underline-offset-4 transition hover:text-rose"
              >
                پاک کردن سبد خرید
              </button>
            </section>

            <aside className="lg:col-span-1" aria-label="خلاصه مالی سفارش">
              <div className="sticky top-24 rounded-[26px] border border-[#eee8ed] bg-[#f7f6f7] p-5 shadow-[0_10px_30px_rgba(54,37,48,0.045)] md:p-6">
                <div className="mb-2 flex items-center gap-2 border-b border-[#e9e3e8] pb-4">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#b32670] shadow-sm">
                    <ReceiptText size={18} />
                  </span>
                  <div>
                    <h2 className="text-base font-black text-[#332b33]">خلاصه سفارش</h2>
                    <p className="mt-0.5 text-[10px] text-[#938793]">محاسبه شفاف هزینه‌ها</p>
                  </div>
                </div>

                <div className="divide-y divide-[#ebe5ea] text-sm">
                  <div className="flex items-center justify-between gap-4 py-3.5">
                    <span className="text-[#756b75]">قیمت کالاها</span>
                    <strong className="text-[#302832] tabular-nums">{formatMoney(pricing.itemsSubtotal)}</strong>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3.5">
                    <span className="flex items-center gap-2 text-[#756b75]">
                      <Truck size={15} className="text-[#a16a8a]" />
                      هزینه ارسال
                    </span>
                    <strong className={`tabular-nums ${feeSettingsStatus === 'ready' && pricing.shippingAmount === 0 ? 'text-emerald-600' : 'text-[#302832]'}`}>
                      {feeSettingsStatus === 'loading'
                        ? 'در حال محاسبه…'
                        : feeSettingsStatus === 'error'
                          ? 'نامشخص'
                          : pricing.shippingAmount > 0
                            ? formatMoney(pricing.shippingAmount)
                            : 'رایگان'}
                    </strong>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3.5">
                    <span className="flex items-center gap-2 text-[#756b75]">
                      <PackageCheck size={15} className="text-[#a16a8a]" />
                      هزینه بسته‌بندی
                    </span>
                    <strong className="font-bold text-emerald-600">رایگان</strong>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3.5">
                    <span className="text-[#756b75]">
                      مالیات و ارزش افزوده
                      {feeSettingsStatus === 'ready' && feeSettings.taxRate > 0 && (
                        <span className="mr-1 text-[11px] text-[#9b8e99]">
                          ({feeSettings.taxRate.toLocaleString('fa-IR', { maximumFractionDigits: 2 })}٪)
                        </span>
                      )}
                    </span>
                    <strong className="text-[#302832] tabular-nums">
                      {feeSettingsStatus === 'ready'
                        ? formatMoney(pricing.taxAmount)
                        : feeSettingsStatus === 'loading'
                          ? 'در حال محاسبه…'
                          : 'نامشخص'}
                    </strong>
                  </div>
                </div>

                {feeSettingsStatus === 'ready' && pricing.freeShippingApplied && (
                  <p className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-[11px] font-semibold leading-6 text-emerald-700">
                    ارسال رایگان برای مبلغ سبد خرید شما فعال شد.
                  </p>
                )}

                {feeSettingsStatus === 'error' && (
                  <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold leading-6 text-rose-700">
                    دریافت هزینه ارسال و مالیات با مشکل روبه‌رو شد. برای نمایش مبلغ دقیق، صفحه را تازه‌سازی کنید.
                  </p>
                )}

                <div className="mt-3 rounded-2xl border border-white bg-white px-4 py-4 shadow-[0_3px_12px_rgba(54,37,48,0.035)]">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-bold text-[#49404a]">مبلغ قابل پرداخت</span>
                    <strong className="text-lg font-black text-[#28212a] tabular-nums md:text-xl" aria-live="polite">
                      {feeValue(pricing.totalAmount)}
                    </strong>
                  </div>
                </div>

                <p className="mt-3 text-[10px] leading-6 text-[#8b818b]">
                  مبلغ نهایی در مرحله تسویه پس از اعمال کدهای تخفیف و امتیازهای باشگاه مشتریان به‌روزرسانی می‌شود.
                </p>

                {hasUnavailableItems ? (
                  <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-center text-xs font-bold leading-7 text-rose-700">
                    برای ادامه خرید، ابتدا تعداد کالاهای ناموجود یا بیش از موجودی را اصلاح کنید.
                  </div>
                ) : feeSettingsStatus === 'error' ? (
                  <button
                    type="button"
                    disabled
                    className="mt-5 inline-flex min-h-12 w-full cursor-not-allowed items-center justify-center gap-2 rounded-2xl bg-[#c61d70]/45 px-4 text-sm font-extrabold text-white"
                  >
                    محاسبه هزینه‌ها در دسترس نیست
                  </button>
                ) : feeSettingsStatus === 'loading' ? (
                  <button
                    type="button"
                    disabled
                    className="mt-5 inline-flex min-h-12 w-full cursor-wait items-center justify-center gap-2 rounded-2xl bg-[#c61d70]/75 px-4 text-sm font-extrabold text-white"
                  >
                    <Loader2 size={17} className="animate-spin" />
                    در حال محاسبه مبلغ نهایی
                  </button>
                ) : (
                  <Link
                    href="/checkout"
                    className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#c61d70] px-4 text-sm font-extrabold text-white shadow-[0_8px_20px_rgba(198,29,112,0.18)] transition hover:bg-[#a9155d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c61d70]"
                  >
                    ادامه و تسویه حساب <ArrowRight size={16} />
                  </Link>
                )}

                <div className="mt-4 flex items-center justify-center gap-2 text-xs text-[#8d818d]">
                  <ShieldCheck size={14} className="text-emerald-600" />
                  پرداخت امن و محاسبه شفاف هزینه‌ها
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      {items.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-[80] border-t border-[#eee6ec] bg-white/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(48,34,45,0.09)] backdrop-blur-xl lg:hidden">
          <div className="mx-auto flex max-w-7xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold text-[#8b808a]">مبلغ قابل پرداخت</p>
              <p className="mt-0.5 truncate text-base font-black text-[#302832] tabular-nums">
                {feeSettingsStatus === 'ready'
                  ? formatMoney(pricing.totalAmount)
                  : feeSettingsStatus === 'loading'
                    ? 'در حال محاسبه…'
                    : 'نامشخص'}
              </p>
            </div>

            {canContinue ? (
              <Link
                href="/checkout"
                className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#c61d70] px-5 text-sm font-extrabold text-white shadow-[0_7px_18px_rgba(198,29,112,0.2)] transition active:scale-[0.98]"
              >
                ادامه خرید <ArrowRight size={16} />
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex min-h-12 shrink-0 cursor-not-allowed items-center justify-center gap-2 rounded-2xl bg-[#c61d70]/45 px-4 text-xs font-extrabold text-white"
              >
                {hasUnavailableItems ? 'اصلاح موجودی' : 'در حال آماده‌سازی'}
              </button>
            )}
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
