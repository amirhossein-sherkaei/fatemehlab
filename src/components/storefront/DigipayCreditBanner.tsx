'use client';

import Image from 'next/image';
import { Check, ChevronLeft, Loader2 } from 'lucide-react';
import { ShieldCheck } from '@/components/icons/StoreIconArt';

type DigipayAvailability = 'loading' | 'available' | 'unavailable';

type DigipayCreditBannerProps = {
  selected: boolean;
  availability: DigipayAvailability;
  onSelect: () => void;
};

/**
 * Checkout-only DigiPay choice. The checkout page owns availability checks;
 * this component remains visible but never selectable until the API confirms it.
 */
export default function DigipayCreditBanner({
  selected,
  availability,
  onSelect,
}: DigipayCreditBannerProps) {
  const isAvailable = availability === 'available';
  const isLoading = availability === 'loading';

  return (
    <label
      className={`fbl-digipay-credit-banner fbl-payment-choice fbl-payment-choice--digipay ${selected ? 'is-selected' : ''} ${!isAvailable ? 'is-disabled' : ''} ${isLoading ? 'is-loading' : ''}`}
      aria-disabled={!isAvailable}
      title={!isAvailable ? 'درگاه اعتباری دیجی‌پی در حال حاضر قابل انتخاب نیست.' : 'انتخاب پرداخت اعتباری دیجی‌پی'}
    >
      <input
        form="checkout-form"
        type="radio"
        name="paymentProvider"
        value="digipay"
        checked={selected}
        disabled={!isAvailable}
        onChange={onSelect}
      />
      <span className="fbl-digipay-credit-banner__mark">
        <Image
          src="/images/partners/digipay-mark.svg"
          alt="نشان دیجی‌پی"
          width={52}
          height={52}
          sizes="52px"
        />
      </span>
      <span className="fbl-digipay-credit-banner__copy">
        <span className={`fbl-digipay-credit-banner__eyebrow fbl-digipay-credit-banner__eyebrow--${availability}`}>
          <span>روش پرداخت اعتباری</span>
          {isAvailable ? (
            <span className="fbl-digipay-credit-banner__available"><i aria-hidden="true" /> قابل انتخاب</span>
          ) : isLoading ? (
            <span className="fbl-digipay-credit-banner__status"><Loader2 size={12} className="animate-spin" aria-hidden="true" /> در حال بررسی دسترسی</span>
          ) : (
            <span className="fbl-digipay-credit-banner__status">فعلاً در دسترس نیست</span>
          )}
        </span>
        <span className="fbl-digipay-credit-banner__title-row">
          <strong>پرداخت اعتباری با دیجی‌پی</strong>
          <span className="fbl-digipay-credit-banner__credit-badge">اعتباری</span>
        </span>
        <span className="fbl-digipay-credit-banner__description">
          {isAvailable
            ? 'پس از ثبت سفارش به دیجی‌پی منتقل می‌شوید؛ شرایط استفاده از اعتبار در همان محیط بررسی می‌شود.'
            : isLoading
              ? 'در حال بررسی امکان پرداخت اعتباری برای این سفارش هستیم. وضعیت انتخاب به‌محض دریافت پاسخ مشخص می‌شود.'
              : 'امکان پرداخت اعتباری این سفارش در حال حاضر تأیید نشده است؛ برای ادامه، درگاه بانکی زیبال را انتخاب کنید.'}
        </span>
        <span className="fbl-digipay-credit-banner__meta">
          <ShieldCheck size={14} aria-hidden="true" />
          {isAvailable
            ? 'تکمیل فرایند و بررسی اعتبار در محیط دیجی‌پی'
            : 'نمایش این معرفی به معنی تأیید اعتبار یا فعال‌بودن درگاه نیست'}
        </span>
      </span>
      <span className="fbl-digipay-credit-banner__selection" aria-hidden="true">
        {selected ? (
          <><Check size={15} /> انتخاب شده</>
        ) : isAvailable ? (
          <>انتخاب این روش <ChevronLeft size={15} /></>
        ) : isLoading ? (
          <>در حال بررسی <Loader2 size={13} className="animate-spin" /></>
        ) : (
          <>غیرفعال</>
        )}
      </span>
    </label>
  );
}
