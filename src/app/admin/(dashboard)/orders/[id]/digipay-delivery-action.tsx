"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Truck } from "lucide-react";

type Props = {
  orderId: string;
  invoiceNumber: string;
  initialStatus?: "not_sent" | "delivered" | "unknown" | "delivering";
};

export default function DigipayDeliveryAction({
  orderId,
  invoiceNumber,
  initialStatus = "not_sent",
}: Props) {
  const [status, setStatus] = useState(initialStatus);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const submit = async (retryUnknown = false) => {
    if (
      loading
      || status === "delivered"
      || status === "delivering"
      || (status === "unknown" && !retryUnknown)
    ) return;
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/orders/${orderId}/digipay-delivery`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ invoiceNumber, retryUnknown }),
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        if (data?.uncertain) setStatus("unknown");
        throw new Error(data?.message || "ثبت تحویل در دیجی‌پی انجام نشد.");
      }
      setStatus("delivered");
      setMessage(data.message || "تحویل در دیجی‌پی ثبت شد.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ارتباط با دیجی‌پی برقرار نشد.");
    } finally {
      setLoading(false);
    }
  };

  if (status === "delivered") {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
        <CheckCircle2 size={17} />
        تحویل اعتباری در دیجی‌پی ثبت شده است.
      </div>
    );
  }

  if (status === "delivering") {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-6 text-amber-800">
        درخواست ثبت تحویل در حال بررسی است. تا مشخص شدن نتیجه، درخواست هم‌زمان دیگری ارسال نکنید.
      </div>
    );
  }

  if (status === "unknown") {
    return (
      <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-6 text-amber-900">
        <p>نتیجه ارسال قبلی قطعی نیست. اطلاعات همان درخواست ذخیره شده است. طبق رفتار idempotent سرویس تحویل دیجی‌پی، ارسال مجدد با همان اطلاعات انجام می‌شود و نباید تحویل جدیدی ایجاد کند.</p>
        <button
          type="button"
          onClick={() => submit(true)}
          disabled={loading}
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-amber-300 bg-white px-4 py-2 font-bold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? <Loader2 size={15} className="animate-spin" /> : <Truck size={15} />}
          {loading ? "در حال تطبیق و ارسال مجدد..." : "تطبیق و ارسال مجدد امن"}
        </button>
        {message && <p role="status" className="text-[11px] leading-6 text-amber-900">{message}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-2xl border border-[#ecd5e0] bg-[#fff9fc] p-4">
      <div>
        <p className="text-sm font-black text-[#49263a]">ثبت تحویل خرید اعتباری در دیجی‌پی</p>
        <p className="mt-1 text-[11px] leading-6 text-[#876d7b]">این مرحله را فقط پس از تحویل واقعی کالا به مشتری انجام بده.</p>
      </div>
      <button
        type="button"
        onClick={() => submit(false)}
        disabled={loading}
        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#9f205a] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#7e1747] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? <Loader2 size={15} className="animate-spin" /> : <Truck size={15} />}
        {loading ? "در حال ثبت تحویل..." : "تأیید تحویل در دیجی‌پی"}
      </button>
      {message && <p role="status" className="text-[11px] leading-6 text-rose-700">{message}</p>}
    </div>
  );
}
