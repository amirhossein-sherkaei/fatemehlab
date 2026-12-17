'use client';

import Image from 'next/image';
import { Check, ChevronLeft, ShieldCheck } from 'lucide-react';

type DigipayCreditBannerProps = {
  selected: boolean;
  onSelect: () => void;
};

/**
 * Checkout-only DigiPay payment choice.
 * Availability is owned by CheckoutPage; this component never makes a second request.
 */
export default function DigipayCreditBanner({ selected, onSelect }: DigipayCreditBannerProps) {
  return (
    <label className={`fbl-digipay-credit-banner ${selected ? 'is-selected' : ''}`}>
      <input
        form="checkout-form"
        type="radio"
        name="paymentProvider"
        value="digipay"
        checked={selected}
        onChange={onSelect}
      />
      <span className="fbl-digipay-credit-banner__mark">
        <Image
          src="/images/partners/digipay-mark.svg"
          alt="نشان دیجی‌پی"
          width={48}
          height={48}
          sizes="48px"
        />
      </span>
      <span className="fbl-digipay-credit-banner__copy">
        <span className="fbl-digipay-credit-banner__eyebrow">
          <span>روش پرداخت اعتباری</span>
          <span className="fbl-digipay-credit-banner__available"><i aria-hidden="true" /> قابل انتخاب</span>
        </span>
        <span className="fbl-digipay-credit-banner__title-row">
          <strong>پرداخت اعتباری با دیجی‌پی</strong>
          <span className="fbl-digipay-credit-banner__credit-badge">اعتباری</span>
        </span>
        <span className="fbl-digipay-credit-banner__description">
          پس از ثبت سفارش به دیجی‌پی منتقل می‌شوید؛ امکان استفاده از اعتبار در همان مرحله و طبق شرایط حساب شما بررسی می‌شود.
        </span>
        <span className="fbl-digipay-credit-banner__meta">
          <ShieldCheck size={13} aria-hidden="true" /> بررسی و تکمیل پرداخت در محیط دیجی‌پی
        </span>
      </span>
      <span className="fbl-digipay-credit-banner__selection" aria-hidden="true">
        {selected ? <><Check size={15} /> انتخاب شده</> : <>انتخاب این روش <ChevronLeft size={15} /></>}
      </span>
    </label>
  );
}
