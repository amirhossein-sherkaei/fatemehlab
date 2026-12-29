/* eslint-disable @next/next/no-img-element */
type Props = {
  width?: number;
  height?: number;
  className?: string;
};

const TOROBPAY_LOGO_URL = "https://ps.w.org/torobpay-for-woocommerce/assets/icon.svg?rev=3650079";

export default function TorobPayLogo({ width = 84, height = 44, className = "" }: Props) {
  return (
    <img
      src={TOROBPAY_LOGO_URL}
      alt="لوگوی ترب‌پی"
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      referrerPolicy="strict-origin-when-cross-origin"
      className={className}
      style={{ width, height, objectFit: "contain" }}
    />
  );
}