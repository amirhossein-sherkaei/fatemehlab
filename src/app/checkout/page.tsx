'use client';

import { useState, useEffect } from 'react';
import { useCartStore } from '@/store/cart';
import { formatToman } from '@/lib/currency';
import { Loader2, ArrowRight, Check, Plus, X } from 'lucide-react';
import { ShieldCheck, MapPin, User, Phone, Home, TicketPercent, AlertCircle } from '@/components/icons/StoreIconArt';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import Footer from '@/components/storefront/Footer';
import DigipayCreditBanner from '@/components/storefront/DigipayCreditBanner';
import TorobPayLogo from '@/components/storefront/TorobPayLogo';
import ZibalLogo from '@/components/storefront/ZibalLogo';
import { calculateCheckoutPricing, DEFAULT_CHECKOUT_FEE_SETTINGS } from '@/lib/order-pricing';

function CheckoutBrand() {
  return (
    <header className="border-b border-[#eadce6] bg-white/95 shadow-[0_4px_18px_rgba(68,38,58,0.045)] backdrop-blur-xl">
      <div className="container-custom flex min-h-[68px] items-center justify-between gap-3">
        <Link href="/" aria-label="بازگشت به فروشگاه فاطمه بیوتی لند" className="group inline-flex min-h-11 items-center gap-3 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#a92768]">
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#ead8e4] bg-white shadow-sm">
            <Image src="/logo.png" alt="" fill sizes="40px" priority className="object-contain p-1" />
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-black tracking-tight text-[#342633]">فاطمه بیوتی لند</span>
            <span dir="ltr" className="text-[7px] font-bold tracking-[0.16em] text-[#9b7890]">FATEMEH BEAUTY LAND</span>
          </span>
        </Link>
        <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#eadce6] bg-[#fff8fb] px-3 text-[11px] font-bold text-[#785e70]">
          <ShieldCheck size={15} className="text-[#a66b88]" /> پرداخت امن
        </span>
      </div>
    </header>
  );
}

export default function CheckoutPage() {
  const router = useRouter();
  const { items, getTotalPrice, clearCart } = useCartStore();
  const [isMounted, setIsMounted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [useNewAddress, setUseNewAddress] = useState(true);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number; description: string } | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [loyaltyPoints, setLoyaltyPoints] = useState(0);
  const [usePoints, setUsePoints] = useState(false);
  const [paymentProvider, setPaymentProvider] = useState<'zibal' | 'digipay' | 'torobpay'>('zibal');
  const [digipayAvailability, setDigipayAvailability] = useState<'loading' | 'available' | 'unavailable'>('loading');
  const [torobPayAvailability, setTorobPayAvailability] = useState<'loading' | 'available' | 'unavailable'>('loading');
  const [pointsToUse, setPointsToUse] = useState(0);
  const [feeSettings, setFeeSettings] = useState(DEFAULT_CHECKOUT_FEE_SETTINGS);
  const [feeSettingsStatus, setFeeSettingsStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  const [formData, setFormData] = useState({
    firstName: '', lastName: '', phone: '', address: '', province: '', city: '', postalCode: '', notes: '',
  });

  const couponDiscountAmount = appliedCoupon?.discount ?? 0;
  const maxRedeemablePoints = Math.min(
    loyaltyPoints,
    Math.floor(Math.max(0, getTotalPrice() - couponDiscountAmount) / 10000)
  );
  const effectiveUsedPoints = usePoints ? Math.min(Math.max(0, pointsToUse), maxRedeemablePoints) : 0;
  const effectivePointsDiscount = effectiveUsedPoints * 10000;
  const pricing = calculateCheckoutPricing(
    getTotalPrice(),
    couponDiscountAmount + effectivePointsDiscount,
    feeSettings,
  );

  useEffect(() => {
    let active = true;

    fetch('/api/digipay/payment/availability', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('DIGIPAY_AVAILABILITY_UNAVAILABLE');

        const data = await response.json();

        return data?.success === true && data?.available === true;
      })
      .then((available) => {
        if (!active) return;

        setDigipayAvailability(available ? 'available' : 'unavailable');

        if (!available) setPaymentProvider('zibal');
      })
      .catch(() => {
        if (!active) return;

        setDigipayAvailability('unavailable');
        setPaymentProvider('zibal');
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!Number.isSafeInteger(pricing.totalAmount) || pricing.totalAmount <= 0) {
      setTorobPayAvailability('unavailable');
      setPaymentProvider((current) => current === 'torobpay' ? 'zibal' : current);
      return () => { active = false; };
    }

    setTorobPayAvailability('loading');
    const query = new URLSearchParams({ amount: String(pricing.totalAmount) });
    fetch(`/api/torobpay/payment/availability?${query.toString()}`, {
      method: 'GET', cache: 'no-store', credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('TOROBPAY_AVAILABILITY_UNAVAILABLE');
        const data = await response.json();
        return data?.success === true && data?.available === true;
      })
      .then((available) => {
        if (!active) return;
        setTorobPayAvailability(available ? 'available' : 'unavailable');
        if (!available) setPaymentProvider((current) => current === 'torobpay' ? 'zibal' : current);
      })
      .catch(() => {
        if (!active) return;
        setTorobPayAvailability('unavailable');
        setPaymentProvider((current) => current === 'torobpay' ? 'zibal' : current);
      });

    return () => { active = false; };
  }, [pricing.totalAmount]);

  useEffect(() => {
    setIsMounted(true);
    // پاکسازی state تخفیف هنگام ورود تازه به تسویه‌حساب
    setAppliedCoupon(null);
    setCouponCode('');
    setUsePoints(false);
    setPointsToUse(0);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/checkout/fees', { cache: 'no-store', credentials: 'same-origin' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || data?.success !== true || !data.settings) throw new Error('CHECKOUT_FEES_UNAVAILABLE');
        if (!active) return;
        setFeeSettings(data.settings);
        setFeeSettingsStatus('ready');
      })
      .catch(() => {
        if (!active) return;
        setFeeSettingsStatus('error');
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (pointsToUse > maxRedeemablePoints) setPointsToUse(maxRedeemablePoints);
  }, [pointsToUse, maxRedeemablePoints]);
  // 🛡️ اعتبارسنجی مجدد کد تخفیف وقتی سبد خرید تغییر می‌کند
  useEffect(() => {
    if (!appliedCoupon) return;

    const revalidate = async () => {
      try {
        const res = await fetch('/api/coupons/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: appliedCoupon.code, orderAmount: getTotalPrice() }),
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
          setAppliedCoupon(null);
          setCouponCode('');
          setCouponError(data.message || 'کد تخفیف به دلیل تغییر سبد خرید حذف شد');
          toast.error('کد تخفیف به دلیل تغییر مبلغ سبد خرید حذف شد');
        } else {
          setAppliedCoupon({ code: data.coupon.code, discount: data.discount, description: data.coupon.description || '' });
        }
      } catch {
        // خطای شبکه را نادیده می‌گیریم
      }
    };

    revalidate();
  }, [getTotalPrice(), appliedCoupon?.code]); // فقط وقتی مبلغ یا کد تغییر کند

    useEffect(() => {
    fetch('/api/account/me')
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data?.success) {
          router.replace('/account/login?redirect=/checkout');
        } else {
          setCheckingAuth(false);

          // ✅ پر کردن خودکار فرم با اطلاعات ثبت‌نام کاربر
          if (data.customer) {
            const nameParts = (data.customer.name || '').trim().split(' ');
            const firstName = nameParts[0] || '';
            const lastName = nameParts.slice(1).join(' ') || '';

            setFormData(prev => ({
              ...prev,
              firstName: prev.firstName || firstName,
              lastName: prev.lastName || lastName,
              phone: prev.phone || data.customer.phone || '',
            }));

          if (typeof data.customer.loyaltyPoints === 'number' && data.customer.loyaltyPoints > 0) {
            setLoyaltyPoints(data.customer.loyaltyPoints);
          }
          }
        }
      })
      .catch(() => {
        router.replace('/account/login?redirect=/checkout');
      });
  }, [router]);

  // دریافت آدرس‌های ذخیره‌شده
  useEffect(() => {
    fetch('/api/account/addresses')
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data?.success && data.addresses.length > 0) {
          setSavedAddresses(data.addresses);
          const defaultAddr = data.addresses.find((a: any) => a.isDefault) || data.addresses[0];
          setSelectedAddressId(defaultAddr.id);
          setUseNewAddress(false);
        }
      })
      .catch(() => {});
  }, []);

  // پر کردن فرم با آدرس انتخاب‌شده
  useEffect(() => {
    if (!useNewAddress && selectedAddressId) {
      const addr = savedAddresses.find(a => a.id === selectedAddressId);
      if (addr) {
        setFormData({
          firstName: addr.firstName,
          lastName: addr.lastName,
          phone: addr.phone,
          address: addr.address,
          province: addr.province || '',
          city: addr.city,
          postalCode: addr.postalCode,
          notes: '',
        });
      }
    }
  }, [selectedAddressId, useNewAddress, savedAddresses]);

  useEffect(() => {
    if (isMounted && items.length === 0 && !isSubmitting) {
      router.replace('/cart');
    }
  }, [isMounted, items.length, router, isSubmitting]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

    const applyCoupon = async () => {
    if (!couponCode.trim()) return;
    setApplyingCoupon(true);
    setCouponError('');
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponCode.trim(), orderAmount: getTotalPrice() }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAppliedCoupon({ code: data.coupon.code, discount: data.discount, description: data.coupon.description || '' });
        toast.success('کد تخفیف اعمال شد: ' + formatToman(data.discount) + ' تخفیف');
      } else {
        setCouponError(data.message || 'کد نامعتبر است');
        setAppliedCoupon(null);
      }
    } catch {
      setCouponError('خطا در ارتباط با سرور');
    } finally {
      setApplyingCoupon(false);
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon(null); setCouponCode(''); setCouponError('');
    toast.info('کد تخفیف حذف شد');
  };
const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0 || loading || isSubmitting) return;
    if (feeSettingsStatus !== 'ready') {
      toast.error('هزینه‌های سفارش دریافت نشده‌اند. صفحه را تازه‌سازی کنید و دوباره تلاش کنید.');
      return;
    }

    setLoading(true);
    setIsSubmitting(true);
    const toastId = toast.loading(paymentProvider === 'digipay' ? 'در حال ثبت سفارش و اتصال به دیجی‌پی...' : paymentProvider === 'torobpay' ? 'در حال ثبت سفارش و اتصال به ترب‌پی...' : 'در حال ثبت سفارش و اتصال به درگاه بانکی...');
    let createdOrderId: string | null = null;
    const idempotencyStorageKey = 'fatemehlab:checkout-order-attempt';
    let idempotencyKey = '';
    try {
      const existingKey = sessionStorage.getItem(idempotencyStorageKey);
      idempotencyKey = existingKey && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(existingKey)
        ? existingKey
        : crypto.randomUUID();
      sessionStorage.setItem(idempotencyStorageKey, idempotencyKey);
    } catch {
      idempotencyKey = crypto.randomUUID();
    }

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ idempotencyKey, customer: formData, cartItems: items.map((item) => ({ id: item.productId || item.id, variantId: item.variantId, expectedPrice: item.price, expectedVariantLabel: item.variantLabel || null, quantity: item.quantity })), couponCode: appliedCoupon?.code || null, usedPoints: effectiveUsedPoints }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data?.code === 'ORDER_ATTEMPT_EXPIRED' || data?.code === 'IDEMPOTENCY_KEY_REUSED' || data?.code === 'CART_PRICE_CHANGED' || data?.code === 'CART_VARIANT_CHANGED') {
          try { sessionStorage.removeItem(idempotencyStorageKey); } catch {}
        }
        throw new Error(data.message || 'خطا در ثبت سفارش');
      }
      createdOrderId = typeof data.orderId === 'string' ? data.orderId : null;
      if (!createdOrderId || typeof data.trackingCode !== 'string') {
        throw new Error('پاسخ ثبت سفارش معتبر نیست. لطفاً وضعیت سفارش‌های خود را بررسی کنید.');
      }

      // The server has confirmed which order belongs to this checkout attempt.
      // Remove the retry key only after receiving that durable order identity.
      try { sessionStorage.removeItem(idempotencyStorageKey); } catch {}

      if (data.alreadyPaid === true) {
        clearCart();
        try { localStorage.removeItem('checkout-draft'); } catch {}
        toast.success('این سفارش قبلاً پرداخت و تأیید شده است.', { id: toastId });
        router.replace(`/order/success?id=${encodeURIComponent(data.orderId)}&code=${encodeURIComponent(data.trackingCode)}`);
        return;
      }

      // Once the order exists, the basket is no longer the source of truth.
      // Clear it before contacting the gateway so a gateway outage cannot leave
      // the same items ready for an accidental second order.
      clearCart();
      try { localStorage.removeItem('checkout-draft'); } catch {}

      if (data.paymentRequired === false) {
        toast.success('سفارش بدون نیاز به پرداخت آنلاین ثبت شد.', { id: toastId });
        router.replace(`/order/success?id=${encodeURIComponent(data.orderId)}&code=${encodeURIComponent(data.trackingCode)}`);
        return;
      }

      const paymentRequestPath = paymentProvider === 'digipay'
        ? '/api/digipay/payment/request'
        : paymentProvider === 'torobpay'
          ? '/api/torobpay/payment/request'
          : '/api/payment/request';
      const payRes = await fetch(paymentRequestPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ orderId: data.orderId }),
      });
      const payData = await payRes.json();

      if (!payRes.ok) throw new Error(payData.message || 'خطا در اتصال به درگاه');

      if (typeof payData.redirectUrl !== 'string') {
        throw new Error('نشانی امن درگاه معتبر نیست. سفارش شما ثبت شده و از بخش سفارش‌های حساب کاربری قابل ادامه است.');
      }
      const paymentDestination = new URL(payData.redirectUrl, window.location.origin);
      const isTrustedZibal = paymentProvider === 'zibal'
        && paymentDestination.protocol === 'https:'
        && paymentDestination.origin === 'https://gateway.zibal.ir'
        && /^\/start\/\d{1,16}$/.test(paymentDestination.pathname)
        && !paymentDestination.username
        && !paymentDestination.password;
      const allowedDigipayHosts = new Set(['www.mydigipay.com', 'web.mydigipay.com', 'uatweb.mydigipay.info']);
      const isTrustedDigipay = paymentProvider === 'digipay'
        && paymentDestination.protocol === 'https:'
        && allowedDigipayHosts.has(paymentDestination.hostname.toLowerCase())
        && paymentDestination.pathname.startsWith('/web-pay/')
        && !paymentDestination.username
        && !paymentDestination.password;
      const isTrustedTorobPay = paymentProvider === 'torobpay'
        && paymentDestination.protocol === 'https:'
        && ((paymentDestination.hostname.toLowerCase() === "torobpay.com" || paymentDestination.hostname.toLowerCase().endsWith(".torobpay.com")) && (paymentDestination.port === "" || paymentDestination.port === "443"))
        && !paymentDestination.username
        && !paymentDestination.password;
      const isOwnSuccessPage = paymentDestination.origin === window.location.origin && paymentDestination.pathname === '/order/success';
      if (!isTrustedZibal && !isTrustedDigipay && !isTrustedTorobPay && !isOwnSuccessPage) {
        throw new Error('نشانی مقصد پرداخت معتبر نیست. سفارش شما در حساب کاربری باقی مانده است.');
      }
      toast.success('در حال انتقال به مقصد امن پرداخت...', { id: toastId });
      window.location.replace(paymentDestination.toString());

    } catch (err: any) {
      toast.error(err.message || 'خطا در ارتباط با سرور', { id: toastId });
      if (createdOrderId) {
        router.push('/order/failure?reason=payment_request_failed&orderId=' + encodeURIComponent(createdOrderId));
        return;
      }
      setIsSubmitting(false);
      setLoading(false);
    }
  };

  if (!isMounted || checkingAuth) return (
    <div className="min-h-screen bg-[#fafafc]" dir="rtl" aria-busy="true" aria-live="polite">
      <CheckoutBrand />
      <main className="container-custom py-10">
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="h-8 w-44 animate-pulse rounded-lg bg-[#eee8ee]" />
          <div className="grid gap-5 md:grid-cols-[1.2fr_.8fr]">
            <div className="h-[420px] animate-pulse rounded-3xl border border-[#e9e5eb] bg-white" />
            <div className="h-[320px] animate-pulse rounded-3xl border border-[#e9e5eb] bg-white" />
          </div>
        </div>
      </main>
    </div>
  );
  if (items.length === 0 && !isSubmitting) return null;

  const paymentActionLabel = paymentProvider === 'digipay' ? 'ادامه به دیجی‌پی' : paymentProvider === 'torobpay' ? 'ادامه به ترب‌پی' : 'ادامه به درگاه زیبال';
  const paymentActionHint = paymentProvider === 'digipay'
    ? 'پس از ثبت سفارش، ادامهٔ فرایند و بررسی شرایط اعتبار در دیجی‌پی انجام می‌شود.'
    : paymentProvider === 'torobpay'
      ? 'پس از ثبت سفارش، شرایط خرید اعتباری در ترب‌پی بررسی می‌شود.'
      : 'پس از ثبت سفارش، به درگاه بانکی امن زیبال منتقل می‌شوید.';

  return (
    <div className="fbl-checkout min-h-screen bg-[#fafafc] flex flex-col">
      <CheckoutBrand />
      <div className="fbl-checkout-credit-notices">
        <div className="fbl-checkout-digipay-notice" role="note" aria-label="اطلاع‌رسانی پرداخت اعتباری دیجی‌پی">
          <span className="fbl-checkout-digipay-notice__mark">
            <Image src="/images/partners/digipay-mark.svg" alt="نشان دیجی‌پی" width={43} height={43} sizes="43px" />
          </span>
          <span className="fbl-checkout-digipay-notice__copy">
            <strong>امکان پرداخت اعتباری با دیجی‌پی</strong>
            <small>وضعیت دسترسی برای این سفارش در بخش انتخاب روش پرداخت مشخص می‌شود.</small>
          </span>
          <Link href="#checkout-payment-method-title" className="fbl-checkout-digipay-notice__action">
            مشاهده روش پرداخت <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
        <div className="fbl-checkout-torobpay-notice" role="note" aria-label="اطلاع‌رسانی پرداخت اعتباری ترب‌پی">
          <span className="fbl-checkout-torobpay-notice__mark"><TorobPayLogo width={54} height={38} /></span>
          <span className="fbl-checkout-torobpay-notice__copy">
            <strong>امکان پرداخت اعتباری با ترب‌پی</strong>
            <small>واجد شرایط بودن سفارش برای این روش در بخش انتخاب درگاه بررسی می‌شود.</small>
          </span>
          <Link href="#checkout-payment-method-title" className="fbl-checkout-torobpay-notice__action">
            مشاهده روش پرداخت <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>
      <main className="fbl-checkout__main flex-1 container-custom py-6 md:py-10 pb-32 md:pb-10">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div>
            <p className="mb-1 text-[10px] font-bold tracking-[.14em] text-[#a77c94]">SECURE CHECKOUT</p>
            <h1 className="text-2xl font-black text-[#28242b] md:text-3xl">تسویه‌حساب</h1>
          </div>
          <Link href="/cart" className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[#e9e5eb] bg-white px-3 text-xs font-bold text-[#77717b] transition-colors hover:border-[#c61d70]/40 hover:text-[#c61d70]">
            <ArrowRight size={16} /> بازگشت به سبد
          </Link>
        </div>

        <ol className="mb-6 grid grid-cols-3 overflow-hidden rounded-2xl border border-[#eadfe7] bg-white shadow-[0_5px_22px_rgba(68,38,58,.035)]" aria-label="مراحل خرید">
          <li className="flex items-center gap-2 border-l border-[#eee5ec] bg-[#fff8fb] px-3 py-3 text-[#a92768] sm:px-4">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#a92768] text-xs font-black text-white">۱</span>
            <span className="min-w-0"><strong className="block text-[11px]">اطلاعات ارسال</strong><small className="block text-[9px] text-[#977b8f]">گیرنده و آدرس</small></span>
          </li>
          <li className="flex items-center gap-2 border-l border-[#eee5ec] px-3 py-3 text-[#77717b] sm:px-4">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#f5eff4] text-xs font-black">۲</span>
            <span className="min-w-0"><strong className="block text-[11px]">بررسی سفارش</strong><small className="block text-[9px] text-[#a69aa5]">مبلغ و تخفیف‌ها</small></span>
          </li>
          <li className="flex items-center gap-2 px-3 py-3 text-[#77717b] sm:px-4">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#f5eff4] text-xs font-black">۳</span>
            <span className="min-w-0"><strong className="block text-[11px]">پرداخت امن</strong><small className="block text-[9px] text-[#a69aa5]">تأیید درگاه</small></span>
          </li>
        </ol>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5 lg:gap-10">
          <div className="lg:col-span-3">
            <section className="fbl-checkout-payment" aria-labelledby="checkout-payment-method-title">
              <div className="fbl-checkout-payment__heading">
                <span className="fbl-checkout-payment__eyebrow">PAYMENT METHOD</span>
                <div>
                  <h2 id="checkout-payment-method-title">روش پرداخت را انتخاب کنید</h2>
                  <p>روش پرداخت را انتخاب کنید؛ مبلغ نهایی سفارش پیش از انتقال به درگاه نمایش داده می‌شود.</p>
                </div>
                <span className="fbl-checkout-payment__secure"><ShieldCheck size={15} aria-hidden="true" /> پرداخت امن</span>
              </div>

              <fieldset className="fbl-checkout-payment__options" aria-describedby="checkout-payment-help">
                <legend className="sr-only">انتخاب درگاه پرداخت</legend>

                <label className={`fbl-checkout-payment__option ${paymentProvider === 'zibal' ? 'is-selected' : ''}`}>
                  <input
                    form="checkout-form"
                    type="radio"
                    name="paymentProvider"
                    value="zibal"
                    checked={paymentProvider === 'zibal'}
                    onChange={() => setPaymentProvider('zibal')}
                  />
                  <span className="fbl-checkout-payment__provider-mark fbl-checkout-payment__provider-mark--zibal">
                    <ZibalLogo size={34} />
                  </span>
                  <span className="fbl-checkout-payment__option-copy">
                    <span className="fbl-checkout-payment__option-title">پرداخت آنلاین بانکی <small>زیبال</small></span>
                    <span className="fbl-checkout-payment__option-description">پرداخت یک‌مرحله‌ای با کارت بانکی عضو شبکه شتاب.</span>
                    <span className="fbl-checkout-payment__option-meta">انتقال به درگاه بانکی زیبال</span>
                  </span>
                  <span className="fbl-checkout-payment__selected" aria-hidden="true"><Check size={15} /></span>
                </label>

                <DigipayCreditBanner
                  selected={paymentProvider === 'digipay'}
                  availability={digipayAvailability}
                  onSelect={() => {
                    if (digipayAvailability === 'available') setPaymentProvider('digipay');
                  }}
                />

                <label className={`fbl-checkout-payment__option ${paymentProvider === 'torobpay' ? 'is-selected' : ''} ${torobPayAvailability !== 'available' ? 'opacity-60' : ''}`}>
                  <input
                    form="checkout-form"
                    type="radio"
                    name="paymentProvider"
                    value="torobpay"
                    checked={paymentProvider === 'torobpay'}
                    disabled={torobPayAvailability !== 'available'}
                    onChange={() => {
                      if (torobPayAvailability === 'available') setPaymentProvider('torobpay');
                    }}
                  />
                  <span className="fbl-checkout-payment__provider-mark fbl-checkout-payment__provider-mark--torobpay"><TorobPayLogo width={54} height={50} /></span>
                  <span className="fbl-checkout-payment__option-copy">
                    <span className="fbl-checkout-payment__option-title">پرداخت اعتباری <small>ترب‌پی</small></span>
                    <span className="fbl-checkout-payment__option-description">خرید اعتباری با بررسی صلاحیت مبلغ سفارش.</span>
                    <span className="fbl-checkout-payment__option-meta">
                      {torobPayAvailability === 'loading' ? 'در حال بررسی امکان خرید اعتباری…' : torobPayAvailability === 'available' ? 'انتقال امن به ترب‌پی' : 'در حال حاضر برای این مبلغ در دسترس نیست'}
                    </span>
                  </span>
                  <span className="fbl-checkout-payment__selected" aria-hidden="true"><Check size={15} /></span>
                </label>
              </fieldset>

              <p id="checkout-payment-help" className="fbl-checkout-payment__footnote">
                با فشردن دکمهٔ ادامه، سفارش ثبت می‌شود و سپس به درگاه انتخابی منتقل خواهید شد. اطلاعات کارت بانکی یا اعتبار در محیط همان ارائه‌دهنده وارد می‌شود.
              </p>
            </section>

            <form id="checkout-form" onSubmit={handleSubmit} className="bg-white rounded-3xl border border-[#e9e5eb] p-5 md:p-8 space-y-6">

              {/* انتخاب آدرس ذخیره‌شده */}
              {savedAddresses.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-[#e9e5eb] pb-4">
                    <h2 className="text-lg font-black text-[#28242b] flex items-center gap-2">
                      <MapPin size={20} className="text-[#c61d70]" /> آدرس ارسال
                    </h2>
                  </div>

                  <div className="grid gap-2">
                    {savedAddresses.map(addr => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => { setUseNewAddress(false); setSelectedAddressId(addr.id); }}
                        className={`text-right p-4 rounded-xl border-2 transition-all ${!useNewAddress && selectedAddressId === addr.id ? 'border-[#c61d70] bg-[#fff0f7]' : 'border-[#e9e5eb] bg-white hover:border-[#c61d70]/40'}`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold text-sm text-[#28242b]">{addr.title}</span>
                          {!useNewAddress && selectedAddressId === addr.id && <Check size={16} className="text-[#c61d70]" />}
                        </div>
                        <p className="text-xs text-[#77717b] line-clamp-1">{addr.firstName} {addr.lastName} - {addr.province}، {addr.city}</p>
                        <p className="text-[10px] text-[#918a95] line-clamp-1 mt-1">{addr.address}</p>
                      </button>
                    ))}

                    <button
                      type="button"
                      onClick={() => setUseNewAddress(true)}
                      className={`flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed transition-all ${useNewAddress ? 'border-[#c61d70] bg-[#fff0f7] text-[#c61d70]' : 'border-[#e9e5eb] text-[#77717b] hover:border-[#c61d70]/40'}`}
                    >
                      <Plus size={16} /> ارسال به آدرس جدید
                    </button>
                  </div>
                </div>
              )}

              {/* فرم آدرس (وقتی آدرس جدید انتخاب شد) */}
              {useNewAddress && (
                <div className="space-y-4 pt-4 border-t border-[#e9e5eb]">
                  {savedAddresses.length > 0 && <h3 className="font-black text-sm text-[#28242b]">اطلاعات آدرس جدید</h3>}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-[#28242b]">نام *</label>
                      <input type="text" name="firstName" value={formData.firstName} onChange={handleChange} required className="w-full px-4 py-3 bg-[#f8f7fa] border border-[#e9e5eb] rounded-xl focus:bg-white focus:border-[#c61d70] focus:ring-2 focus:ring-[#c61d70]/20 outline-none text-base" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-[#28242b]">نام خانوادگی *</label>
                      <input type="text" name="lastName" value={formData.lastName} onChange={handleChange} required className="w-full px-4 py-3 bg-[#f8f7fa] border border-[#e9e5eb] rounded-xl focus:bg-white focus:border-[#c61d70] focus:ring-2 focus:ring-[#c61d70]/20 outline-none text-base" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-[#28242b]">شماره تماس *</label>
                      <input type="tel" name="phone" value={formData.phone} onChange={handleChange} required dir="ltr" className="w-full px-4 py-3 bg-[#f8f7fa] border border-[#e9e5eb] rounded-xl focus:bg-white focus:border-[#c61d70] focus:ring-2 focus:ring-[#c61d70]/20 outline-none text-base text-left" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-[#28242b]">کد پستی *</label>
                      <input type="text" name="postalCode" value={formData.postalCode} onChange={handleChange} required dir="ltr" className="w-full px-4 py-3 bg-[#f8f7fa] border border-[#e9e5eb] rounded-xl focus:bg-white focus:border-[#c61d70] focus:ring-2 focus:ring-[#c61d70]/20 outline-none text-base text-left" />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-bold text-[#28242b]">استان *</label>
                    <input type="text" name="province" value={formData.province} onChange={handleChange} required maxLength={100} className="w-full px-4 py-3 bg-[#f8f7fa] border border-[#e9e5eb] rounded-xl focus:bg-white focus:border-[#c61d70] focus:ring-2 focus:ring-[#c61d70]/20 outline-none text-base" />
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-bold text-[#28242b]">شهر *</label>
                    <input type="text" name="city" value={formData.city} onChange={handleChange} required className="w-full px-4 py-3 bg-[#f8f7fa] border border-[#e9e5eb] rounded-xl focus:bg-white focus:border-[#c61d70] focus:ring-2 focus:ring-[#c61d70]/20 outline-none text-base" />
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-bold text-[#28242b]">آدرس کامل پستی *</label>
                    <textarea name="address" value={formData.address} onChange={handleChange} required rows={3} className="w-full px-4 py-3 bg-[#f8f7fa] border border-[#e9e5eb] rounded-xl focus:bg-white focus:border-[#c61d70] focus:ring-2 focus:ring-[#c61d70]/20 outline-none text-base resize-none"></textarea>
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-4 border-t border-[#e9e5eb]">
                <label className="text-sm font-bold text-[#28242b]">توضیحات سفارش (اختیاری)</label>
                <textarea name="notes" value={formData.notes} onChange={handleChange} rows={2} className="w-full px-4 py-3 bg-[#f8f7fa] border border-[#e9e5eb] rounded-xl focus:bg-white focus:border-[#c61d70] focus:ring-2 focus:ring-[#c61d70]/20 outline-none text-base resize-none"></textarea>
              </div>
            </form>

          </div>

          {/* خلاصه سفارش */}
          <div className="lg:col-span-2">
            <div className="bg-white rounded-3xl border border-[#e9e5eb] p-5 md:p-6 sticky top-24">
              <h3 className="text-lg font-black text-[#28242b] mb-4 pb-4 border-b border-[#e9e5eb]">خلاصه سفارش</h3>
              <div className="fbl-checkout-summary__payment">
                <span>روش انتخابی</span>
                <strong>{paymentProvider === 'digipay' ? 'پرداخت اعتباری دیجی‌پی' : paymentProvider === 'torobpay' ? 'پرداخت اعتباری ترب‌پی' : 'پرداخت بانکی زیبال'}</strong>
              </div>

              <div className="fbl-checkout-summary__items space-y-3 mb-6">
                {items.map((item) => (
                  <div key={item.id} className="flex justify-between items-center text-sm">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 flex items-center justify-center bg-[#f8f7fa] border border-[#e9e5eb] rounded-lg text-xs font-bold">{item.quantity.toLocaleString('fa-IR')}×</span>
                      <span className="text-[#77717b] font-medium truncate max-w-[150px]">{item.name}{item.variantLabel ? <small className="block text-[10px] text-[#9a8f99]">{item.variantLabel}</small> : null}</span>
                    </div>
                    <span className="font-bold text-[#28242b] whitespace-nowrap">{formatToman(item.price * item.quantity)}</span>
                  </div>
                ))}
              </div>

              <div className="border-t border-[#e9e5eb] pt-4 space-y-3 text-sm">
                <div className="flex justify-between gap-3 text-[#77717b]">
                  <span>جمع کل کالاها</span>
                  <span className="font-bold">{formatToman(getTotalPrice())}</span>
                </div>
                {couponDiscountAmount > 0 && (
                  <div className="flex justify-between gap-3 text-rose-600">
                    <span>تخفیف کد خرید</span><strong>{formatToman(couponDiscountAmount)}</strong>
                  </div>
                )}
                {effectivePointsDiscount > 0 && (
                  <div className="flex justify-between gap-3 text-rose-600">
                    <span>تخفیف امتیاز باشگاه</span><strong>{formatToman(effectivePointsDiscount)}</strong>
                  </div>
                )}
                <div className="flex justify-between gap-3 text-[#77717b]">
                  <span>مبلغ کالا پس از تخفیف</span>
                  <strong className="text-[#28242b]">{formatToman(pricing.netItemsAmount)}</strong>
                </div>
                <div className="flex justify-between gap-3 text-[#77717b]">
                  <span>هزینه ارسال</span>
                  <strong className={pricing.shippingAmount > 0 ? 'text-[#28242b]' : 'text-emerald-600'}>
                    {feeSettingsStatus === 'ready' ? (pricing.shippingAmount > 0 ? formatToman(pricing.shippingAmount) : 'رایگان') : 'در حال محاسبه…'}
                  </strong>
                </div>
                <div className="flex justify-between gap-3 text-[#77717b]">
                  <span>مالیات{feeSettings.taxRate > 0 ? ` (${feeSettings.taxRate.toLocaleString('fa-IR', { maximumFractionDigits: 2 })}٪)` : ''}</span>
                  <strong className="text-[#28242b]">{feeSettingsStatus !== 'ready' ? 'در حال محاسبه…' : feeSettings.taxRate > 0 ? formatToman(pricing.taxAmount) : 'محاسبه نمی‌شود'}</strong>
                </div>
                {feeSettings.freeShippingThreshold > 0 && feeSettings.shippingEnabled && (
                  <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[10px] leading-5 text-emerald-700">
                    با رسیدن مبلغ کالا پس از تخفیف به {formatToman(feeSettings.freeShippingThreshold)}، ارسال رایگان می‌شود.
                  </p>
                )}
                {feeSettingsStatus === 'error' && (
                  <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-[10px] leading-5 text-rose-700">
                    دریافت هزینه ارسال و مالیات با خطا روبه‌رو شد. صفحه را تازه‌سازی کنید.
                  </p>
                )}
                <p className="rounded-lg bg-[#faf7f9] px-3 py-2 text-[10px] leading-5 text-[#806f7b]">
                  مالیات بر مبلغ کالا پس از اعمال تخفیف‌ها محاسبه می‌شود؛ هزینه ارسال جداگانه به مبلغ سفارش افزوده می‌شود.
                </p>
              </div>

              {/* Coupon Section */}
              <div className="border-t border-[#e9e5eb] mt-4 pt-4 space-y-3">
                {appliedCoupon ? (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-bold text-emerald-700">کد اعمال شده:</span>
                        <span className="font-mono font-black text-sm text-emerald-700">{appliedCoupon.code}</span>
                      </div>
                      <p className="text-xs font-bold text-emerald-700">تخفیف: {formatToman(appliedCoupon.discount)}</p>
                    </div>
                    <button type="button" onClick={removeCoupon} className="text-rose-500 text-xs font-bold hover:underline">حذف</button>
                  </div>
                ) : (
                  <div>
                    <label className="text-xs font-bold text-[#28242b] mb-2 block">کد تخفیف دارید؟</label>
                    <div className="flex gap-2">
                      <input type="text" value={couponCode} onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponError(''); }} placeholder="کد تخفیف" className="flex-1 px-4 py-2.5 bg-[#f8f7fa] border border-[#e9e5eb] rounded-xl text-sm font-mono outline-none focus:border-[#c61d70]" dir="ltr" />
                      <button type="button" onClick={applyCoupon} disabled={applyingCoupon || !couponCode.trim()} className="px-4 py-2.5 bg-[#28242b] text-white text-xs font-bold rounded-xl disabled:opacity-40 shrink-0">
                        {applyingCoupon ? '...' : 'اعمال'}
                      </button>
                    </div>
                    {couponError && <p className="text-[10px] text-rose-500 mt-1.5">{couponError}</p>}
                  </div>
                )}
              </div>

                            {/* بخش استفاده از امتیاز */}
              {loyaltyPoints > 0 && (
                <div className="border-t border-[#e9e5eb] mt-4 pt-4 space-y-3">
                  <label className="flex items-center justify-between cursor-pointer group">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={usePoints}
                        onChange={(e) => {
                          setUsePoints(e.target.checked);
                          setPointsToUse(e.target.checked ? maxRedeemablePoints : 0);
                        }}
                        className="w-4 h-4 accent-[#c61d70]"
                      />
                      <span className="text-xs font-bold text-[#28242b] group-hover:text-[#c61d70] transition-colors">استفاده از امتیازات باشگاه مشتریان</span>
                    </div>
                    <span className="text-[10px] font-black text-[#c61d70] bg-[#fff0f7] px-2 py-1 rounded-md">{loyaltyPoints.toLocaleString('fa-IR')} امتیاز</span>
                  </label>

                  {usePoints && (
                    <div className="bg-[#fff0f7] rounded-xl p-3 border border-[#f2d7e5] animate-in slide-in-from-top-2">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-[#28242b]">تعداد امتیاز برای استفاده:</span>
                        <span className="text-xs font-black text-[#c61d70]">{effectiveUsedPoints.toLocaleString('fa-IR')} امتیاز</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={maxRedeemablePoints}
                        value={pointsToUse}
                        onChange={(e) => setPointsToUse(parseInt(e.target.value))}
                        className="w-full accent-[#c61d70]"
                      />
                      <p className="text-[10px] text-[#77717b] mt-2">تخفیف امتیاز: {formatToman(effectivePointsDiscount)}</p>
                    </div>
                  )}
                </div>
              )}
              {appliedCoupon && (
                <div className="border-t border-[#e9e5eb] mt-3 pt-3 flex justify-between text-sm">
                  <span className="text-[#77717b]">جمع پس از تخفیف‌ها</span>
                  <span className="font-bold text-emerald-600">{formatToman(pricing.netItemsAmount)}</span>
                </div>
              )}

              <div className="border-t border-[#e9e5eb] mt-4 pt-4 flex justify-between items-center mb-6">
                <span className="font-bold text-[#28242b]">مبلغ قابل پرداخت</span>
                <span className="font-black text-xl text-[#c61d70]" aria-live="polite">
                  {feeSettingsStatus === 'ready' ? formatToman(pricing.totalAmount) : feeSettingsStatus === 'error' ? 'قابل محاسبه نیست' : 'در حال محاسبه…'}
                </span>
              </div>

              <button type="submit" form="checkout-form" disabled={loading || isSubmitting || feeSettingsStatus !== 'ready'} className="fbl-checkout-summary__submit w-full min-h-[54px] bg-[#c61d70] text-white text-base font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-[#a9155d] transition-colors disabled:opacity-50 shadow-lg shadow-[#c61d70]/30">
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}
                {loading ? 'در حال ثبت سفارش…' : paymentActionLabel}
              </button>
              <p className="fbl-checkout-summary__next-step">{paymentActionHint}</p>

              <div className="mt-4 flex items-center justify-center gap-2 text-xs text-[#77717b]">
                <ShieldCheck className="w-4 h-4 text-[#c61d70]" /> اطلاعات پرداخت فقط در محیط امن ارائه‌دهنده انتخابی وارد می‌شود
              </div>
            </div>
          </div>
        </div>
      </main>

      <div className="fbl-checkout-mobile-action md:hidden fixed bottom-0 left-0 right-0 z-[60] bg-white/95 backdrop-blur-xl border-t border-[#e9e5eb] px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-[0_-8px_30px_rgba(40,36,43,.06)]" aria-label="ادامه فرایند پرداخت">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] text-[#77717b] mb-0.5">مبلغ نهایی سفارش</p>
            <p className="text-base font-black text-[#28242b] whitespace-nowrap">{feeSettingsStatus === 'ready' ? formatToman(pricing.totalAmount) : feeSettingsStatus === 'error' ? 'قابل محاسبه نیست' : 'در حال محاسبه…'}</p>
          </div>
          <button type="submit" form="checkout-form" disabled={loading || isSubmitting || feeSettingsStatus !== 'ready'} className="fbl-checkout-mobile-action__button flex-1 max-w-[220px] min-h-[50px] bg-[#c61d70] text-white text-sm font-black rounded-xl disabled:opacity-50">
            {loading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : paymentActionLabel}
          </button>
        </div>
      </div>

      <div className="hidden md:block"><Footer /></div>
    </div>
  );
}