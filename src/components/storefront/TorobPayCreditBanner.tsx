'use client';

import { useEffect, useRef, useState } from "react";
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
      className={[
        "mt-3 rounded-2xl border p-4 transition-colors",
        selected
          ? "border-[#9a765d] bg-[#f7f2ec] shadow-sm"
          : "border-[#e8e2db] bg-white hover:border-[#cfc2b5]",
      ].join(" ")}
    >
      <button
        type="button"
        onClick={onSelect}
        disabled={availability !== "available"}
        aria-pressed={selected}
        className="flex w-full items-start gap-3 text-right disabled:cursor-wait disabled:opacity-70"
      >
        <span
          aria-hidden="true"
          className={[
            "mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
            selected ? "border-[#795a44]" : "border-[#bdb5ad]",
          ].join(" ")}
        >
          {selected ? <span className="h-2.5 w-2.5 rounded-full bg-[#795a44]" /> : null}
        </span>
        <span className="mt-1 flex h-12 w-[88px] shrink-0 items-center justify-center rounded-xl border border-[#d9e8d0] bg-white px-2">
          <TorobPayLogo width={78} height={42} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-[#292521]">پرداخت اعتباری ترب‌پی</span>
          <span className="mt-1 block text-xs leading-6 text-[#716a63]">
            {availability === "loading"
              ? "در حال بررسی امکان خرید اعتباری برای مبلغ سفارش..."
              : "شرایط خرید اعتباری برای مبلغ فعلی تأیید شده است."}
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-[#eee6dc] px-2.5 py-1 text-[10px] font-semibold text-[#71563f]">
          خرید اعتباری
        </span>
      </button>

      {selected ? (
        <label className="mt-4 block text-xs font-semibold text-[#514a43]">
          استان محل دریافت سفارش
          <input
            type="text"
            value={province}
            onChange={(event) => onProvinceChange(event.target.value)}
            required
            maxLength={80}
            autoComplete="address-level1"
            placeholder="مثلاً تهران"
            className="mt-2 w-full rounded-xl border border-[#d8cec4] bg-white px-3 py-3 text-sm font-normal text-[#292521] outline-none transition focus:border-[#9a765d] focus:ring-2 focus:ring-[#9a765d]/15"
          />
          <span className="mt-1 block font-normal leading-5 text-[#817970]">
            این اطلاعات برای ثبت درخواست ترب‌پی لازم است.
          </span>
        </label>
      ) : null}
    </div>
  );
}