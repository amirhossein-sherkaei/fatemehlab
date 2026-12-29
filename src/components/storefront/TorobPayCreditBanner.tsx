'use client';

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, Loader2, ShieldCheck } from "lucide-react";
import TorobPayLogo from "@/components/storefront/TorobPayLogo";

type Props = {
  selected: boolean;
  amount: number;
  province: string;
  onSelect: () => void;
  onUnavailable: () => void;
  onProvinceChange: (value: string) => void;
};

type Availability = "loading" | "available" | "unavailable";

export default function TorobPayCreditBanner({
  selected,
  amount,
  province,
  onSelect,
  onUnavailable,
  onProvinceChange,
}: Props) {
  const [result, setResult] = useState<{ amount: number; status: Availability } | null>(null);
  const onUnavailableRef = useRef(onUnavailable);
  const validAmount = Number.isSafeInteger(amount) && amount > 0;
  const availability: Availability = !validAmount
    ? "unavailable"
    : result?.amount === amount
      ? result.status
      : "loading";

  useEffect(() => {
    onUnavailableRef.current = onUnavailable;
  }, [onUnavailable]);

  useEffect(() => {
    const controller = new AbortController();
    if (!validAmount) {
      onUnavailableRef.current();
      return () => controller.abort();
    }

    fetch(`/api/torobpay/payment/availability?amount=${encodeURIComponent(String(amount))}`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        return response.ok && data?.success === true && data?.eligible === true;
      })
      .then((eligible) => {
        if (controller.signal.aborted) return;
        setResult({ amount, status: eligible ? "available" : "unavailable" });
        if (!eligible) onUnavailableRef.current();
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setResult({ amount, status: "unavailable" });
        onUnavailableRef.current();
      });

    return () => controller.abort();
  }, [amount, validAmount]);

  if (availability === "unavailable") return null;

  return (
    <div
      dir="rtl"
      className={`fbl-torobpay-credit-banner ${selected ? "is-selected" : ""}`}
    >
      <button
        type="button"
        onClick={onSelect}
        disabled={availability !== "available"}
        aria-pressed={selected}
        className={`fbl-torobpay-credit-banner__choice ${selected ? "is-selected" : ""}`}
      >
        <span
          aria-hidden="true"
          className="fbl-torobpay-credit-banner__radio"
        >
          {selected ? <span className="h-2.5 w-2.5 rounded-full bg-[#795a44]" /> : null}
        </span>
        <span className="fbl-torobpay-credit-banner__mark">
          <TorobPayLogo width={54} height={50} />
        </span>
        <span className="fbl-torobpay-credit-banner__copy">
          <span className="fbl-torobpay-credit-banner__eyebrow">
            <span>روش پرداخت اعتباری</span>
            <span className="fbl-torobpay-credit-banner__status">
              {availability === "loading" ? <><Loader2 size={12} className="animate-spin" aria-hidden="true" /> در حال بررسی</> : <><span aria-hidden="true" /> قابل انتخاب</>}
            </span>
          </span>
          <span className="fbl-torobpay-credit-banner__title-row">
            <strong>پرداخت اعتباری با ترب‌پی</strong>
            <span>خرید اعتباری</span>
          </span>
          <span className="fbl-torobpay-credit-banner__description">
            {availability === "loading"
              ? "در حال بررسی امکان خرید اعتباری برای مبلغ سفارش..."
              : "پس از ثبت سفارش، ادامه فرایند و بررسی شرایط اعتبار در محیط ترب‌پی انجام می‌شود."}
          </span>
          <span className="fbl-torobpay-credit-banner__meta"><ShieldCheck size={14} aria-hidden="true" /> بررسی شرایط اعتبار در محیط ترب‌پی</span>
        </span>
        <span className="fbl-torobpay-credit-banner__selection" aria-hidden="true">
          {selected ? <><Check size={15} /> انتخاب شده</> : availability === "loading" ? <>در حال بررسی <Loader2 size={13} className="animate-spin" /></> : <>انتخاب این روش <ChevronLeft size={15} /></>}
        </span>
      </button>

      {selected ? (
        <label className="fbl-torobpay-credit-banner__province">
          استان محل دریافت سفارش
          <input
            type="text"
            value={province}
            onChange={(event) => onProvinceChange(event.target.value)}
            required
            maxLength={80}
            autoComplete="address-level1"
            placeholder="مثلاً تهران"
            className="fbl-torobpay-credit-banner__province-input"
          />
          <span className="fbl-torobpay-credit-banner__province-help">
            این اطلاعات برای ثبت درخواست ترب‌پی لازم است.
          </span>
        </label>
      ) : null}
    </div>
  );
}