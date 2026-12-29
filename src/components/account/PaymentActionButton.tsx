"use client";

import { useState } from "react";
import TorobPayLogo from "@/components/storefront/TorobPayLogo";
import { Loader2 } from "lucide-react";
import { CreditCard, ShieldCheck, WalletCards } from '@/components/icons/StoreIconArt';

type Props = {
  orderId: string;
  compact?: boolean;
  className?: string;
  label?: string;
  digipayEnabled?: boolean;
  torobpayEnabled?: boolean;
  province?: string;
};

function validatePaymentDestination(rawUrl: string): URL {
  const destination = new URL(rawUrl, window.location.origin);
  const ownSuccessPage = destination.origin === window.location.origin
    && destination.pathname === "/order/success"
    && Boolean(destination.searchParams.get("id"))
    && Boolean(destination.searchParams.get("code"));
  const gatewayPath = /^\/start\/\d{1,16}$/;
  const trustedGateway = destination.protocol === "https:"
    && destination.origin === "https://gateway.zibal.ir"
    && gatewayPath.test(destination.pathname)
    && !destination.username
    && !destination.password;
  if (!ownSuccessPage && !trustedGateway) {
    throw new Error("نشانی مقصد پرداخت معتبر نیست؛ برای امنیت شما انتقال انجام نشد.");
  }
  return destination;
}

function validateDigipayDestination(rawUrl: string): URL {
  const destination = new URL(rawUrl);
  const allowedHosts = ["mydigipay.com", "mydigipay.info"];
  const hostAllowed = allowedHosts.some((domain) =>
    destination.hostname === domain || destination.hostname.endsWith("." + domain),
  );
  if (
    destination.protocol !== "https:"
    || !hostAllowed
    || !destination.pathname.startsWith("/web-pay/")
    || destination.username
    || destination.password
  ) {
    throw new Error("نشانی مقصد دیجی‌پی معتبر نیست؛ انتقال برای امنیت شما متوقف شد.");
  }
  return destination;
}
function validateTorobPayDestination(rawUrl: string): URL {
  const destination = new URL(rawUrl);
  if (
    destination.protocol !== "https:"
    || destination.hostname.toLowerCase() !== "cpg.torobpay.com"
    || (destination.port !== "" && destination.port !== "443")
    || destination.username
    || destination.password
  ) {
    throw new Error("نشانی مقصد ترب‌پی معتبر نیست؛ انتقال برای امنیت شما متوقف شد.");
  }
  return destination;
}
export default function PaymentActionButton({
  orderId,
  compact = false,
  className = "",
  label = "ادامه پرداخت امن",
  digipayEnabled = false,
  torobpayEnabled = false,
  province = "",
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isUncertain, setIsUncertain] = useState(false);
  const [digipayLoading, setDigipayLoading] = useState(false);
  const [digipayError, setDigipayError] = useState("");
  const [digipayUncertain, setDigipayUncertain] = useState(false);
  const [torobpayLoading, setTorobpayLoading] = useState(false);
  const [torobpayError, setTorobpayError] = useState("");
  const [torobpayUncertain, setTorobpayUncertain] = useState(false);

  const continueZibalPayment = async () => {
    if (loading || digipayLoading || torobpayLoading) return;
    setLoading(true);
    setError("");
    setIsUncertain(false);

    try {
      const response = await fetch("/api/payment/request", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ orderId }),
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success || typeof data?.redirectUrl !== "string") {
        setIsUncertain(Boolean(data?.uncertain) || response.status >= 500);
        throw new Error(data?.message || "امکان ادامه پرداخت وجود ندارد. وضعیت سفارش را دوباره بررسی کنید.");
      }
      const destination = validatePaymentDestination(data.redirectUrl);
      window.location.replace(destination.toString());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ارتباط با سرور برقرار نشد. دوباره تلاش کنید.");
      setLoading(false);
    }
  };

  const continueDigipayPayment = async () => {
    if (loading || digipayLoading || torobpayLoading) return;
    setDigipayLoading(true);
    setDigipayError("");
    setDigipayUncertain(false);

    try {
      const response = await fetch("/api/digipay/payment/request", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ orderId }),
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success || typeof data?.redirectUrl !== "string") {
        setDigipayUncertain(Boolean(data?.uncertain) || response.status >= 500);
        throw new Error(data?.message || "امکان ایجاد پرداخت دیجی‌پی وجود ندارد. وضعیت سفارش را بررسی کنید.");
      }
      const destination = validateDigipayDestination(data.redirectUrl);
      window.location.replace(destination.toString());
    } catch (cause) {
      setDigipayError(cause instanceof Error ? cause.message : "ارتباط با دیجی‌پی برقرار نشد. دوباره وضعیت سفارش را بررسی کنید.");
      setDigipayLoading(false);
    }
  };


  const continueTorobPayPayment = async () => {
    if (loading || digipayLoading || torobpayLoading) return;
    if (!province?.trim()) {
      setTorobpayError("استان سفارش ذخیره نشده است؛ برای ادامه پرداخت با پشتیبانی تماس بگیرید.");
      return;
    }
    setTorobpayLoading(true);
    setTorobpayError("");
    setTorobpayUncertain(false);

    try {
      const response = await fetch("/api/torobpay/payment/request", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ orderId, province }),
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success || typeof data?.redirectUrl !== "string") {
        setTorobpayUncertain(Boolean(data?.uncertain) || response.status >= 500);
        throw new Error(data?.message || "امکان ایجاد پرداخت ترب‌پی وجود ندارد. وضعیت سفارش را بررسی کنید.");
      }
      const destination = validateTorobPayDestination(data.redirectUrl);
      window.location.replace(destination.toString());
    } catch (cause) {
      setTorobpayError(cause instanceof Error ? cause.message : "ارتباط با ترب‌پی برقرار نشد. دوباره وضعیت سفارش را بررسی کنید.");
      setTorobpayLoading(false);
    }
  };
  const buttonWidth = compact ? "whitespace-nowrap" : "w-full sm:w-auto";

  return (
    <div className={className}>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button
          type="button"
          onClick={continueZibalPayment}
          disabled={loading || digipayLoading || torobpayLoading}
          aria-busy={loading}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#c61d70] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#a9155d] disabled:cursor-not-allowed disabled:opacity-60 ${buttonWidth}`}
        >
          {loading ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />}
          {loading ? "در حال اتصال به زیبال..." : label}
          {!loading && <ShieldCheck size={14} aria-hidden="true" />}
        </button>
        <button
          type="button"
          hidden={!digipayEnabled}
          onClick={continueDigipayPayment}
          disabled={loading || digipayLoading || torobpayLoading}
          aria-busy={digipayLoading}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#d8b6c8] bg-white px-4 py-2.5 text-xs font-bold text-[#7d2850] shadow-sm transition-colors hover:border-[#bd6a91] hover:bg-[#fff5f9] disabled:cursor-not-allowed disabled:opacity-60 ${buttonWidth}`}
        >
          {digipayLoading ? <Loader2 size={15} className="animate-spin" /> : <WalletCards size={15} />}
          {digipayLoading ? "در حال اتصال به دیجی‌پی..." : "اعتباری و اقساطی با دیجی‌پی"}
          {!digipayLoading && <ShieldCheck size={14} aria-hidden="true" />}
        </button>
        <button
          type="button"
          hidden={!torobpayEnabled || !province?.trim()}
          onClick={continueTorobPayPayment}
          disabled={loading || digipayLoading || torobpayLoading}
          aria-busy={torobpayLoading}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#d7e9ca] bg-[#f7fff1] px-4 py-2.5 text-xs font-bold text-[#3d6332] shadow-sm transition-colors hover:border-[#9bc77c] hover:bg-[#effbe6] disabled:cursor-not-allowed disabled:opacity-60 ${buttonWidth} fbl-torobpay-retry`}
        >
          {torobpayLoading ? <Loader2 size={15} className="animate-spin" /> : <TorobPayLogo width={54} height={28} />}
          {torobpayLoading ? "در حال اتصال به ترب‌پی..." : "پرداخت اعتباری با ترب‌پی"}
          {!torobpayLoading && <ShieldCheck size={14} aria-hidden="true" />}
        </button>
      </div>
      {error && (
        <p role="alert" aria-live="polite" className={`mt-2 max-w-sm text-right text-[11px] leading-6 ${isUncertain ? "text-amber-700" : "text-rose-600"}`}>
          {error}
          {isUncertain && " تا مشخص‌شدن نتیجه، پرداخت تازه‌ای انجام ندهید."}
        </p>
      )}
      {torobpayError && (
        <p role="alert" aria-live="polite" className={`mt-2 max-w-sm text-right text-[11px] leading-6 ${torobpayUncertain ? "text-amber-700" : "text-rose-600"}`}>
          {torobpayError}
          {torobpayUncertain && " تا مشخص‌شدن نتیجه، پرداخت تازه‌ای انجام ندهید."}
        </p>
      )}      {digipayError && (
        <p role="alert" aria-live="polite" className={`mt-2 max-w-sm text-right text-[11px] leading-6 ${digipayUncertain ? "text-amber-700" : "text-rose-600"}`}>
          {digipayError}
          {digipayUncertain && " تا مشخص‌شدن نتیجه، پرداخت تازه‌ای انجام ندهید."}
        </p>
      )}
    </div>
  );
}
