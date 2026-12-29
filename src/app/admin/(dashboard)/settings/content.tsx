'use client';

import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { Save, Loader2, Store, ShieldCheck, CreditCard, Info, Sparkles, Trash2, Truck, PlugZap, CheckCircle2, XCircle } from 'lucide-react';
import PersianDatePicker from '@/components/shared/PersianDatePicker';
import TorobPayLogo from '@/components/storefront/TorobPayLogo';

/** Accepts Persian/Arabic digits in text inputs and normalizes them for the API. */
function normalizeNumericSettingInput(value: string, allowDecimal = false): string {
  const normalized = value
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[٬,،\s]/g, '')
    .replace(/٫/g, '.')
    .replace(/[^0-9.]/g, '');

  if (!allowDecimal) return normalized.replace(/\./g, '');
  const decimalIndex = normalized.indexOf('.');
  if (decimalIndex < 0) return normalized;
  const integerPart = normalized.slice(0, decimalIndex);
  const decimalPart = normalized.slice(decimalIndex + 1).replace(/\./g, '').slice(0, 2);
  return `${integerPart}.${decimalPart}`;
}

export default function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<Record<string, any>>({});
  
  // استیت‌های مربوط به نوار تبلیغاتی
  const [promoText, setPromoText] = useState('');
  const [promoLabel, setPromoLabel] = useState('پیشنهاد ویژه');
  const [promoLink, setPromoLink] = useState('/products');
  const [promoExpiresAt, setPromoExpiresAt] = useState<Date | null>(null);
  const [promoActive, setPromoActive] = useState(true);
  const [torobpayTesting, setTorobpayTesting] = useState(false);
  const [torobpayConnection, setTorobpayConnection] = useState<{
    status: 'idle' | 'success' | 'error';
    message: string;
    eligible?: boolean;
    eligibilityMessage?: string | null;
    eligibilityDescription?: string | null;
    testAmountToman?: number;
  }>({ status: 'idle', message: '' });
  const [digipayTesting, setDigipayTesting] = useState(false);
  const [digipayConnection, setDigipayConnection] = useState<{
    status: 'idle' | 'success' | 'error';
    message: string;
    environment?: string;
    tokenValidForSeconds?: number;
    brandConfigurationPresent?: boolean;
    paymentsEnabled?: boolean;
  }>({ status: 'idle', message: '' });

  useEffect(() => {
    fetch('/api/admin/settings')
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          const map: Record<string, any> = {};
          data.settings.forEach((s: any) => { map[s.key] = s.value; });
          setSettings(map);
          setPromoText(map.promoBarText || '');
          setPromoLabel(map.promoBarLabel || 'پیشنهاد ویژه');
          setPromoLink(map.promoBarLink || '/products');
          if (map.promoBarExpiresAt) {
            setPromoExpiresAt(new Date(map.promoBarExpiresAt));
          }
          if (map.promoBarActive !== undefined) {
            setPromoActive(map.promoBarActive === true || map.promoBarActive === 'true');
          }
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleChange = (key: string, value: any) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          ...settings, 
          promoBarText: promoText,
          promoBarLabel: promoLabel,
          promoBarLink: promoLink,
          promoBarExpiresAt: promoExpiresAt ? promoExpiresAt.toISOString() : null,
          promoBarActive: promoActive
        }),
      });
      if (res.ok) toast.success('تنظیمات با موفقیت ذخیره شد');
      else toast.error('خطا در ذخیره تنظیمات');
    } catch {
      toast.error('خطا در ارتباط با سرور');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePromo = async () => {
    if (!confirm('آیا از حذف کامل نوار تبلیغاتی مطمئن هستید؟')) return;
    setPromoText('');
    setPromoLabel('پیشنهاد ویژه');
    setPromoLink('/products');
    setPromoExpiresAt(null);
    setPromoActive(false);
    
    const newSettings = { ...settings, promoBarText: '', promoBarLabel: 'پیشنهاد ویژه', promoBarLink: '/products', promoBarExpiresAt: null, promoBarActive: false };
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newSettings),
      });
      if (res.ok) toast.success('نوار تبلیغاتی با موفقیت حذف شد');
      else toast.error('خطا در حذف');
    } catch {
      toast.error('خطا در ارتباط با سرور');
    }
  };

  const handleDigipayConnectionTest = async () => {
    if (digipayTesting) return;
    setDigipayTesting(true);
    setDigipayConnection({ status: 'idle', message: '' });
    try {
      const response = await fetch('/api/admin/digipay/connection-test', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        const message = data?.message || 'اتصال به سرویس احراز هویت دیجی‌پی برقرار نشد.';
        setDigipayConnection({ status: 'error', message });
        toast.error(message);
        return;
      }

      setDigipayConnection({
        status: 'success',
        message: data.message || 'احراز هویت دیجی‌پی موفق بود.',
        environment: data.environment,
        tokenValidForSeconds: Number(data.tokenValidForSeconds) || 0,
        brandConfigurationPresent: data.brandConfigurationPresent === true,
        paymentsEnabled: data.paymentsEnabled === true,
      });
      toast.success('اتصال احراز هویت دیجی‌پی موفق بود');
    } catch {
      const message = 'ارتباط با سرور فروشگاه برقرار نشد؛ وضعیت اتصال بررسی نشد.';
      setDigipayConnection({ status: 'error', message });
      toast.error(message);
    } finally {
      setDigipayTesting(false);
    }
  };

  const handleTorobPayConnectionTest = async () => {
    if (torobpayTesting) return;
    setTorobpayTesting(true);
    setTorobpayConnection({ status: 'idle', message: '' });
    try {
      const response = await fetch('/api/admin/torobpay/connection-test', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        const message = data?.message || 'اتصال به سرویس ترب‌پی برقرار نشد.';
        setTorobpayConnection({ status: 'error', message });
        toast.error(message);
        return;
      }

      setTorobpayConnection({
        status: 'success',
        message: data.message || 'ارتباط با ترب‌پی موفق بود.',
        eligible: data.eligible === true,
        eligibilityMessage: data.eligibilityMessage ?? null,
        eligibilityDescription: data.eligibilityDescription ?? null,
        testAmountToman: Number(data.testAmountToman) || 20_000,
      });
      toast.success('آزمایش اتصال ترب‌پی موفق بود');
    } catch {
      const message = 'ارتباط با سرور فروشگاه برقرار نشد؛ وضعیت اتصال بررسی نشد.';
      setTorobpayConnection({ status: 'error', message });
      toast.error(message);
    } finally {
      setTorobpayTesting(false);
    }
  };

  if (loading) return <div className="p-12 text-center text-[#77717b] flex flex-col items-center"><Loader2 className="w-8 h-8 animate-spin text-[#c61d70] mb-4" /><span>در حال بارگذاری...</span></div>;

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24 md:pb-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-[#28242b] md:text-2xl">تنظیمات فروشگاه</h1>
          <p className="mt-1 text-xs text-[#77717b] md:text-sm">اطلاعات پایه، تجارت، امنیت و بازاریابی را اینجا مدیریت کنید.</p>
        </div>
        <button onClick={handleSave} disabled={saving} className="hidden items-center gap-2 rounded-xl bg-[#28242b] px-6 py-2.5 text-sm font-bold text-white shadow-lg transition-transform hover:-translate-y-0.5 disabled:opacity-50 md:flex">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          ذخیره تغییرات
        </button>
      </div>

      <section className="rounded-3xl border border-[#e9d8e2] bg-white p-5 shadow-sm md:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-black text-[#342633]">
              <PlugZap size={18} className="text-[#c61d70]" />
              اتصال به دیجی‌پی (UPG)
            </h2>
            <p className="mt-2 text-xs leading-6 text-[#806f7b]">
              این مرحله فقط چهار مشخصه احراز هویت را با سرویس دیجی‌پی بررسی می‌کند؛ هیچ سفارش، تیکت یا پرداختی ساخته نمی‌شود.
            </p>
            <p className="mt-2 text-[10px] leading-5 text-[#918a95]">
              چهار متغیر DIGIPAY_CLIENT_ID، DIGIPAY_CLIENT_SECRET، DIGIPAY_USERNAME و DIGIPAY_PASSWORD باید در Environment محیط مربوطه در Vercel ثبت شده باشند. مقادیر محرمانه را در تنظیمات فروشگاه یا کد سایت وارد نکن.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDigipayConnectionTest}
            disabled={digipayTesting}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#9f205a] px-5 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-[#7e1747] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {digipayTesting ? <Loader2 size={15} className="animate-spin" /> : <PlugZap size={15} />}
            {digipayTesting ? 'در حال آزمایش اتصال...' : 'آزمایش اتصال دیجی‌پی'}
          </button>
        </div>

        {digipayConnection.status === 'success' && (
          <div role="status" className="mt-4 flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 sm:flex-row sm:items-center">
            <CheckCircle2 size={18} className="shrink-0" />
            <div className="min-w-0">
              <p className="font-bold">{digipayConnection.message}</p>
              <p className="mt-1 text-[10px]">
                محیط: {digipayConnection.environment === 'uat' ? 'آزمایشی (UAT)' : 'عملیاتی'} · اعتبار تقریبی توکن: {Math.floor((digipayConnection.tokenValidForSeconds || 0) / 60)} دقیقه
              </p>
              <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-bold">
                <span className={`rounded-full px-2 py-1 ${digipayConnection.brandConfigurationPresent ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {digipayConnection.brandConfigurationPresent ? 'پیکربندی پایه برند موجود است' : 'نگاشت برند UPG تکمیل نشده'}
                </span>
                <span className={`rounded-full px-2 py-1 ${digipayConnection.paymentsEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {digipayConnection.paymentsEnabled ? 'پرداخت فروشگاهی فعال' : 'پرداخت فروشگاهی خاموش'}
                </span>
              </div>
            </div>
          </div>
        )}
        {digipayConnection.status === 'error' && (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs leading-6 text-rose-800">
            <XCircle size={18} className="mt-0.5 shrink-0" />
            <span>{digipayConnection.message}</span>
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-[#e6e1d9] bg-white p-5 shadow-sm md:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-black text-[#342633]">
              <TorobPayLogo width={68} height={38} /> اتصال به ترب‌پی (CPG)
            </h2>
            <p className="mt-2 text-xs leading-6 text-[#716a63]">
              این آزمایش ورود امن به API ترب‌پی و استعلام واجدشرایط‌بودن مبلغ نمونهٔ ۲۰٬۰۰۰ تومان را بررسی می‌کند.
              هیچ سفارش، توکن پرداخت یا تراکنشی ایجاد نمی‌شود.
            </p>
            <p className="mt-2 text-[10px] leading-5 text-[#918a95]">
              متغیرهای TOROBPAY_CLIENT_ID، TOROBPAY_CLIENT_SECRET، TOROBPAY_USERNAME،
              TOROBPAY_PASSWORD و TOROBPAY_BASE_URL باید در Environment همان محیط در Vercel تنظیم باشند.
              مقادیر محرمانه را در پنل فروشگاه یا کد سایت وارد نکن.
            </p>
          </div>
          <button
            type="button"
            onClick={handleTorobPayConnectionTest}
            disabled={torobpayTesting}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#4b4038] px-5 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-[#352d28] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {torobpayTesting ? <Loader2 size={15} className="animate-spin" /> : <PlugZap size={15} />}
            {torobpayTesting ? 'در حال آزمایش اتصال...' : 'آزمایش اتصال ترب‌پی'}
          </button>
        </div>

        {torobpayConnection.status === 'success' && (
          <div role="status" className="mt-4 flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
            <div className="flex items-start gap-2">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-bold">{torobpayConnection.message}</p>
                <p className="mt-1 text-[10px]">
                  OAuth و استعلام فقط‌خواندنی مبلغ {Number(torobpayConnection.testAmountToman || 20_000).toLocaleString('fa-IR')} تومان بررسی شدند.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pr-6 text-[10px] font-bold">
              <span className="rounded-full bg-emerald-100 px-2 py-1 text-emerald-800">
                احراز هویت موفق
              </span>
              <span
                className={torobpayConnection.eligible
                  ? "rounded-full bg-emerald-100 px-2 py-1 text-emerald-800"
                  : "rounded-full bg-amber-100 px-2 py-1 text-amber-800"}
              >
                {torobpayConnection.eligible ? 'مبلغ نمونه واجد شرایط است' : 'مبلغ نمونه واجد شرایط اعلام نشد'}
              </span>
            </div>
            {(torobpayConnection.eligibilityMessage || torobpayConnection.eligibilityDescription) && (
              <p className="pr-6 text-[10px] leading-5 text-emerald-900">
                {torobpayConnection.eligibilityMessage || torobpayConnection.eligibilityDescription}
              </p>
            )}
          </div>
        )}
        {torobpayConnection.status === 'error' && (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs leading-6 text-rose-800">
            <XCircle size={18} className="mt-0.5 shrink-0" />
            <span>{torobpayConnection.message}</span>
          </div>
        )}
      </section>

      <div className="grid gap-5 md:gap-6">
        {/* General Settings */}
        <div className="rounded-3xl border border-[#e9e5eb] bg-white p-5 shadow-sm md:p-6">
          <h2 className="mb-5 flex items-center gap-2 border-b border-[#e9e5eb] pb-4 text-sm font-black text-[#28242b]"><Store size={18} className="text-[#c61d70]"/> اطلاعات عمومی</h2>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#28242b]">نام فروشگاه</label>
              <input type="text" value={settings.siteName || ''} onChange={e => handleChange('siteName', e.target.value)} className="w-full rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-sm outline-none transition-colors focus:border-[#c61d70] focus:bg-white" placeholder="مثلاً فاطمه بیوتی لند" />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#28242b]">شماره تماس</label>
              <input type="text" value={settings.phone || ''} onChange={e => handleChange('phone', e.target.value)} className="w-full rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-left text-sm outline-none transition-colors focus:border-[#c61d70] focus:bg-white" dir="ltr" placeholder="0990..." />
            </div>
            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-bold text-[#28242b]">آدرس فیزیکی</label>
              <input type="text" value={settings.address || ''} onChange={e => handleChange('address', e.target.value)} className="w-full rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-sm outline-none transition-colors focus:border-[#c61d70] focus:bg-white" placeholder="تهران، ..." />
            </div>
          </div>
        </div>

        {/* Commerce Settings */}
        <div className="rounded-3xl border border-[#e9e5eb] bg-white p-5 shadow-sm md:p-6">
          <h2 className="mb-5 flex items-center gap-2 border-b border-[#e9e5eb] pb-4 text-sm font-black text-[#28242b]"><CreditCard size={18} className="text-[#c61d70]"/> تنظیمات تجارت</h2>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#28242b]">واحد پول</label>
              <select value={settings.currency || 'IRR'} onChange={e => handleChange('currency', e.target.value)} className="w-full cursor-pointer rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-sm outline-none focus:border-[#c61d70] focus:bg-white">
                <option value="IRR">ریال</option>
                <option value="IRT">تومان</option>
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#28242b] flex items-center gap-1">نرخ مالیات (٪) <Info size={12} className="text-[#918a95]"/></label>
              <input type="text" inputMode="decimal" autoComplete="off" spellCheck={false} maxLength={6} value={settings.taxRate ?? ''} onChange={e => handleChange('taxRate', normalizeNumericSettingInput(e.target.value, true))} className="w-full rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-left text-sm outline-none transition-colors focus:border-[#c61d70] focus:bg-white" dir="ltr" />
              <p className="text-[10px] leading-5 text-[#918a95]">نرخ صفر یعنی مالیات به سفارش اضافه نمی‌شود. مالیات روی مبلغ کالا پس از تخفیف‌ها محاسبه می‌شود و هزینه ارسال در پایه مالیات لحاظ نمی‌شود. ارقام فارسی و انگلیسی قابل تایپ هستند.</p>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-[#e9e5eb] bg-white p-5 shadow-sm md:p-6">
          <h2 className="mb-5 flex items-center gap-2 border-b border-[#e9e5eb] pb-4 text-sm font-black text-[#28242b]"><Truck size={18} className="text-[#c61d70]"/> تنظیمات ارسال و تحویل
          </h2>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#342633]">هزینه ثابت ارسال</h3>
              <p className="mt-1 text-[10px] leading-5 text-[#806f7b]">هزینه برای هر سفارش ثبت‌شده محاسبه می‌شود؛ مبلغ سفارش‌های قبلی تغییر نخواهد کرد.</p>
            </div>
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#eadce6] bg-[#fff9fc] px-3 text-xs font-bold text-[#493747]">
              <input type="checkbox" checked={settings.shippingFeeEnabled !== false && settings.shippingFeeEnabled !== 'false'} onChange={e => handleChange('shippingFeeEnabled', e.target.checked)} className="h-4 w-4 accent-[#c61d70]" />
              محاسبه هزینه ارسال
            </label>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#28242b]">هزینه ارسال هر سفارش (تومان)</label>
              <input type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={10} disabled={settings.shippingFeeEnabled === false || settings.shippingFeeEnabled === 'false'} value={settings.shippingFeeAmount ?? ''} onChange={e => handleChange('shippingFeeAmount', normalizeNumericSettingInput(e.target.value))} className="w-full rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-left text-sm outline-none transition-colors focus:border-[#c61d70] focus:bg-white disabled:cursor-not-allowed disabled:opacity-50" dir="ltr" />
              <p className="text-[10px] leading-5 text-[#918a95]">مبلغ را مستقیم با صفحه‌کلید فارسی یا انگلیسی وارد کنید.</p>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#28242b]">حداقل مبلغ کالا برای ارسال رایگان (تومان)</label>
              <input type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={10} disabled={settings.shippingFeeEnabled === false || settings.shippingFeeEnabled === 'false'} value={settings.freeShippingThreshold ?? ''} onChange={e => handleChange('freeShippingThreshold', normalizeNumericSettingInput(e.target.value))} className="w-full rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-left text-sm outline-none transition-colors focus:border-[#c61d70] focus:bg-white disabled:cursor-not-allowed disabled:opacity-50" dir="ltr" />
              <p className="text-[10px] leading-5 text-[#918a95]">ملاک این حد، مبلغ کالا پس از اعمال تخفیف‌هاست؛ صفر یعنی ارسال رایگان خودکار غیرفعال است.</p>
            </div>
          </div>
        </div>

        {/* Security Settings */}
        <div className="rounded-3xl border border-[#e9e5eb] bg-white p-5 shadow-sm md:p-6">
          <h2 className="mb-5 flex items-center gap-2 border-b border-[#e9e5eb] pb-4 text-sm font-black text-[#28242b]"><ShieldCheck size={18} className="text-[#c61d70]"/> امنیت و دسترسی</h2>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#28242b]">وضعیت فروشگاه</label>
              <select value={settings.storeStatus || 'open'} onChange={e => handleChange('storeStatus', e.target.value)} className="w-full cursor-pointer rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-sm outline-none focus:border-[#c61d70] focus:bg-white">
                <option value="open">باز (فعال)</option>
                <option value="closed">بسته (تعمیرات)</option>
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#28242b]">حداقل مبلغ سفارش (تومان)</label>
              <input type="number" value={settings.minOrderAmount || 0} onChange={e => handleChange('minOrderAmount', Number(e.target.value))} className="w-full rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-left text-sm outline-none transition-colors focus:border-[#c61d70] focus:bg-white" dir="ltr" />
            </div>
          </div>
        </div>

        {/* Promotion Settings */}
        <div className="rounded-3xl border border-[#e9e5eb] bg-white p-5 shadow-sm md:p-6">
          <div className="flex items-center justify-between mb-5 border-b border-[#e9e5eb] pb-4">
            <h2 className="flex items-center gap-2 text-sm font-black text-[#28242b]">
              <Sparkles size={18} className="text-[#c61d70]"/> نوار تبلیغاتی بالای سایت
            </h2>
            {(promoText || promoExpiresAt) && (
              <button onClick={handleDeletePromo} className="flex items-center gap-1.5 text-xs font-bold text-rose-500 hover:bg-rose-50 px-3 py-1.5 rounded-lg transition-colors">
                <Trash2 size={14} />
                حذف نوار
              </button>
            )}
          </div>
          
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* سوییچ فعال/غیرفعال */}
            <div className="space-y-2 md:col-span-2 pb-4 border-b border-[#e9e5eb]">
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-xs font-bold text-[#28242b] block">وضعیت نمایش نوار</label>
                  <p className="text-[10px] text-[#77717b] mt-1">
                    {promoActive ? 'نوار در حال حاضر در سایت فعال است' : 'نوار در سایت غیرفعال شده است'}
                  </p>
                </div>
                <button 
                  type="button"
                  onClick={() => setPromoActive(!promoActive)}
                  className={`relative w-14 h-7 rounded-full transition-all duration-300 shrink-0 ${promoActive ? 'bg-[#c61d70] shadow-lg shadow-[#c61d70]/30' : 'bg-[#e9e5eb]'}`}
                  aria-label="تغییر وضعیت"
                >
                  <span className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow-md transition-all duration-300 ${promoActive ? 'right-1' : 'right-8'}`} />
                </button>
              </div>
            </div>

            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-bold text-[#28242b]">متن نوار تبلیغاتی</label>
              <input 
                type="text" 
                value={promoText} 
                onChange={e => setPromoText(e.target.value)} 
                className="w-full rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-sm outline-none transition-colors focus:border-[#c61d70] focus:bg-white" 
                placeholder="مثلاً: ارسال رایگان برای خرید بالای ۵۰۰ هزار تومان" 
              />
              <p className="text-[10px] text-[#77717b]">متن کامل نمایش داده می‌شود و در موبایل به‌صورت چندخطی می‌شکند؛ کوتاه و روشن بنویسید.</p>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#28242b]">برچسب کوچک کمپین</label>
              <input
                type="text"
                value={promoLabel}
                onChange={e => setPromoLabel(e.target.value)}
                maxLength={32}
                className="w-full rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-sm outline-none transition-colors focus:border-[#c61d70] focus:bg-white"
                placeholder="مثلاً: پیشنهاد ویژه"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#28242b]">لینک مقصد نوار</label>
              <input
                type="text"
                value={promoLink}
                onChange={e => setPromoLink(e.target.value)}
                className="w-full rounded-xl border border-[#e9e5eb] bg-[#f8f7fa] px-4 py-3 text-left text-sm outline-none transition-colors focus:border-[#c61d70] focus:bg-white"
                dir="ltr"
                placeholder="/products یا https://..."
              />
              <p className="text-[10px] text-[#77717b]">مسیر داخلی مثل /products یا یک نشانی HTTPS معتبر.</p>
            </div>
            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-bold text-[#28242b]">تاریخ و ساعت پایان کمپین (اختیاری)</label>
              <PersianDatePicker
                value={promoExpiresAt}
                onChange={setPromoExpiresAt}
                withTime={true}
                placeholder="انتخاب تاریخ و ساعت..."
              />
              <p className="text-[10px] text-[#77717b]">اگر تنظیم شود، یک تایمر شمارش معکوس در نوار نمایش داده می‌شود و پس از آن به طور خودکار حذف می‌شود.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Mobile Save Bar */}
      <div className="fixed bottom-24 left-3 right-3 z-40 md:hidden">
        <button onClick={handleSave} disabled={saving} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#28242b] py-3.5 text-sm font-bold text-white shadow-2xl transition-transform active:scale-[0.98] disabled:opacity-50">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          ذخیره تغییرات
        </button>
      </div>
    </div>
  );
}