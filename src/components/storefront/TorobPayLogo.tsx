'use client';

/* eslint-disable @next/next/no-img-element */
import { useState } from "react";

type Props = {
  width?: number;
  height?: number;
  className?: string;
};

const TOROBPAY_LOGO_URL = "https://ps.w.org/torobpay-for-woocommerce/assets/icon.svg?rev=3650079";

export default function TorobPayLogo({ width = 84, height = 44, className = "" }: Props) {
  const [imageFailed, setImageFailed] = useState(false);

  if (imageFailed) {
    return (
      <span
        role="img"
        aria-label="لوگوی ترب‌پی"
        className={`fbl-torobpay-logo-fallback ${className}`}
        style={{ width, height }}
      >
        <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
          <rect x="2" y="2" width="36" height="36" rx="12" fill="#9ce76a" />
          <circle cx="20" cy="20" r="11" fill="none" stroke="#174a20" strokeWidth="4.2" />
          <path d="M19 8c1-4 5-6 8-5-1 4-4 7-8 7" fill="#174a20" />
          <circle cx="29" cy="29" r="3" fill="#ff7e6f" />
        </svg>
        <strong>ترب‌پی</strong>
      </span>
    );
  }

  return (
    <img
      src={TOROBPAY_LOGO_URL}
      alt="لوگوی ترب‌پی"
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      referrerPolicy="strict-origin-when-cross-origin"
      onError={() => setImageFailed(true)}
      className={className}
      style={{ width, height, objectFit: "contain" }}
    />
  );
}