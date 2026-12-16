'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CreditCard } from 'lucide-react';

export default function DigipayCreditBanner() {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    let active = true;

    fetch('/api/digipay/payment/availability', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        if (!response.ok) return false;

        const data = await response.json();

        return data?.success === true && data?.available === true;
      })
      .then((isAvailable) => {
        if (active) setAvailable(isAvailable);
      })
      .catch(() => {
        if (active) setAvailable(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (!available) return null;

  return (
    <aside className="border-y border-[#f2dce7] bg-gradient-to-r from-[#fff8fb] via-white to-[#faf7ff]">
      <div className="container-custom flex min-h-[58px] items-center justify-between gap-3 py-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f7eaf1] text-[#a51f63]">
            <CreditCard size={17} />
          </span>

          <div className="min-w-0">
            <p className="text-[11px] font-black leading-5 text-[#342633]">
              امکان پرداخت اعتباری با دیجی‌پی
            </p>

            <p className="text-[10px] leading-5 text-[#947d8c]">
              روش پرداخت را در مرحله تسویه‌حساب انتخاب کنید.
            </p>
          </div>
        </div>

        <Link
          href="/products"
          className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[10px] font-black text-[#a51f63] transition-colors hover:bg-[#faeaf2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a51f63]"
        >
          مشاهده محصولات
          <ArrowLeft size={13} />
        </Link>
      </div>

      <p className="container-custom -mt-1 pb-2 text-[9px] leading-5 text-[#947d8c]">
        استفاده از اعتبار، به اعتبار فعال و شرایط تأییدشده توسط دیجی‌پی بستگی دارد.
      </p>
    </aside>
  );
}