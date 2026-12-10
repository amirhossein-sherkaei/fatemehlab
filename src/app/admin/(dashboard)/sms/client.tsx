'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, BellRing, CheckCircle2, Clock3, CreditCard, Loader2,
  MessageSquareText, Package, RefreshCw, RotateCcw, Save, Send, ShieldCheck,
  Smartphone, Ticket, Truck, XCircle, Zap,
} from 'lucide-react';
import { toast } from 'sonner';

type EventKey =
  | 'adminNewOrder' | 'adminPaymentConfirmed' | 'adminCancelledOrder' | 'adminHighValueOrder'
  | 'adminLowStock' | 'adminOutOfStock' | 'adminNewTicket' | 'adminLowCredit' | 'adminPaymentFailure' | 'adminOrderStatusChanged' | 'adminUnpaidOrder' | 'adminDailySummary'
  | 'customerOrderReceived' | 'customerPaymentConfirmed' | 'customerPaymentFailed' | 'customerProcessing' | 'customerShipped'
  | 'customerDelivered' | 'customerCancelled' | 'customerRefunded' | 'customerSupportReply' | 'customerBackInStock';
type TemplateKey = 'orderReceived' | 'paymentConfirmed' | 'paymentFailed' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'refunded' | 'supportReply' | 'backInStock';
type Settings = {
  enabled: boolean;
  adminPhones: string[];
  events: Record<EventKey, boolean>;
  thresholds: { lowStock: number; highValueToman: number; unpaidOrderAfterMinutes: number; creditLowRemainingSms: number };
  dailyReport: { enabled: boolean; hour: number };
  templateIds: Record<TemplateKey, number | null>;
};
type SmsRow = {
  id: string; eventType: string; recipientType: string; recipient: string; status: string;
  attempts: number; providerMessageId?: string | null; providerCost?: string | null; deliveryState?: number | null;
  lastError?: string | null; sentAt?: string | null; createdAt: string;
  messageText?: string | null; templateId?: number | null;
};
type Payload = {
  success: boolean; settings: Settings;
  snapshot: { counts: { pending: number; sent: number; failed: number; blocked: number; unknown: number }; recent: SmsRow[] };
  diagnostics: { configured: boolean; credit: unknown; lines: unknown; error?: string };
};

const adminEvents: Array<{ key: EventKey; title: string; description: string }> = [
  { key: 'adminNewOrder', title: 'سفارش جدید', description: 'بلافاصله بعد از ثبت سفارش' },
  { key: 'adminPaymentConfirmed', title: 'پرداخت موفق', description: 'بعد از تأیید قطعی در سرور' },
  { key: 'adminCancelledOrder', title: 'لغو سفارش', description: 'لغو یا ثبت بازپرداخت سفارش' },
  { key: 'adminHighValueOrder', title: 'سفارش با مبلغ بالا', description: 'براساس سقف مبلغ تعیین‌شده' },
  { key: 'adminLowStock', title: 'موجودی کم', description: 'عبور موجودی به زیر آستانه' },
  { key: 'adminOutOfStock', title: 'اتمام موجودی', description: 'رسیدن موجودی محصول به صفر' },
  { key: 'adminNewTicket', title: 'تیکت جدید', description: 'ثبت تیکت توسط مشتری' },
  { key: 'adminLowCredit', title: 'اعتبار کم پنل پیامک', description: 'هشدار روزانه با عبور از حد اعتبار باقی‌مانده' },
  { key: 'adminPaymentFailure', title: 'خطای قطعی پرداخت', description: 'فقط پس از اعلام نتیجه قطعی ناموفق از درگاه' },
  { key: 'adminOrderStatusChanged', title: 'تغییر وضعیت سفارش', description: 'تغییرات مهم وضعیت سفارش‌ها' },
  { key: 'adminUnpaidOrder', title: 'سفارش پرداخت‌نشده', description: 'یادآوری یک‌باره پس از مهلت تعیین‌شده، بدون تراکنش فعال' },
  { key: 'adminDailySummary', title: 'گزارش روزانه', description: 'خلاصه سفارش‌ها در ساعت تنظیم‌شده' },
];

const customerEvents: Array<{ key: EventKey; title: string; description: string }> = [
  { key: 'customerOrderReceived', title: 'ثبت سفارش', description: 'رسید سفارش و وضعیت اولیه' },
  { key: 'customerPaymentConfirmed', title: 'تأیید پرداخت', description: 'پس از تأیید قطعی پرداخت' },
  { key: 'customerPaymentFailed', title: 'عدم تکمیل پرداخت', description: 'فقط پس از اعلام قطعی ناموفق از درگاه' },
  { key: 'customerProcessing', title: 'آماده‌سازی سفارش', description: 'شروع پردازش سفارش' },
  { key: 'customerShipped', title: 'ارسال بسته', description: 'همراه کد رهگیری' },
  { key: 'customerDelivered', title: 'تحویل سفارش', description: 'ثبت وضعیت تحویل‌شده' },
  { key: 'customerCancelled', title: 'لغو سفارش', description: 'اطلاع‌رسانی لغو' },
  { key: 'customerRefunded', title: 'ثبت بازپرداخت', description: 'بعد از ثبت بازپرداخت دستی' },
  { key: 'customerSupportReply', title: 'پاسخ پشتیبانی', description: 'پس از پاسخ مدیر به تیکت' },
  { key: 'customerBackInStock', title: 'موجودشدن محصول', description: 'به درخواست ثبت‌شده مشتری' },
];

const templateFields: Array<{ key: TemplateKey; title: string; tokens: string }> = [
  { key: 'orderReceived', title: 'ثبت سفارش', tokens: 'OrderCode, Amount, PaymentStatus' },
  { key: 'paymentConfirmed', title: 'پرداخت موفق', tokens: 'OrderCode, Amount' },
  { key: 'paymentFailed', title: 'پرداخت ناموفق', tokens: 'OrderCode' },
  { key: 'processing', title: 'شروع آماده‌سازی', tokens: 'OrderCode' },
  { key: 'shipped', title: 'ارسال بسته', tokens: 'OrderCode, ShippingTrackingCode' },
  { key: 'delivered', title: 'تحویل سفارش', tokens: 'OrderCode' },
  { key: 'cancelled', title: 'لغو سفارش', tokens: 'OrderCode' },
  { key: 'refunded', title: 'بازپرداخت', tokens: 'OrderCode, Amount' },
  { key: 'supportReply', title: 'پاسخ پشتیبانی', tokens: 'Subject' },
  { key: 'backInStock', title: 'موجودی مجدد', tokens: 'ProductName' },
];

const statusLabel: Record<string, string> = {
  pending: 'در صف', processing: 'در حال ارسال', retry: 'ارسال مجدد زمان‌بندی‌شده', sent: 'ارسال‌شده',
  failed: 'ناموفق', blocked: 'نیازمند تنظیم', unknown: 'نامشخص',
};
const eventLabel: Record<string, string> = { adminTest: 'پیامک آزمایشی', ...Object.fromEntries([...adminEvents, ...customerEvents].map((item) => [item.key, item.title])) };
const deliveryLabel: Record<number, string> = {
  1: 'رسیده', 2: 'نرسیده به گوشی', 3: 'رسیده به مخابرات',
  4: 'نرسیده به مخابرات', 5: 'رسیده به اپراتور', 6: 'ناموفق', 7: 'فهرست سیاه', 8: 'نامشخص',
};

function prettyDate(value?: string | null) {
  if (!value) return '—';
  try { return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)); }
  catch { return '—'; }
}
function errorText(value?: string | null) {
  if (!value) return '';
  if (value.includes('template_not_configured')) return 'شناسه قالب خدماتی تنظیم نشده است.';
  if (value.includes('SMSIR_API_KEY_OR_LINE_MISSING')) return 'اطلاعات اتصال SMS.ir روی سرور تنظیم نشده است.';
  if (value.includes('event_disabled_before_dispatch')) return 'رویداد پیش از ارسال غیرفعال شده است؛ با فعال‌کردن دوباره رویداد، صف آزاد می‌شود.';
  return value;
}

export default function SmsCenterClient() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [phonesText, setPhonesText] = useState('');
  const [testPhone, setTestPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [search, setSearch] = useState('');

  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await fetch('/api/admin/sms', { cache: 'no-store', credentials: 'same-origin' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'دریافت اطلاعات ناموفق بود.');
      setPayload(data);
      setSettings(data.settings);
      setPhonesText((data.settings.adminPhones || []).join('\n'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'خطا در دریافت اطلاعات مرکز پیامک');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const runAction = async (action: string, extra: Record<string, unknown> = {}, successMessage?: string) => {
    setBusy(action);
    try {
      const response = await fetch('/api/admin/sms', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin', body: JSON.stringify({ action, ...extra }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'عملیات ناموفق بود.');
      toast.success(successMessage || data.message || 'انجام شد.');
      await refresh(true);
      return data;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'خطای نامشخص');
      return null;
    } finally {
      setBusy('');
    }
  };

  const update = (fn: (current: Settings) => Settings) => setSettings((current) => current ? fn(current) : current);

  const save = async () => {
    if (!settings) return;
    const adminPhones = phonesText.split(/[\n,،;；]+/).map((value) => value.trim()).filter(Boolean);
    await runAction('saveSettings', { settings: { ...settings, adminPhones } }, 'تنظیمات مرکز پیامک ذخیره شد.');
  };

  const recent = useMemo(() => {
    const rows = payload?.snapshot?.recent || [];
    const normalized = search.trim().toLowerCase();
    if (!normalized) return rows;
    return rows.filter((row) => [row.recipient, row.eventType, row.status, row.messageText, row.lastError]
      .some((value) => String(value || '').toLowerCase().includes(normalized)));
  }, [payload, search]);

  const counts = payload?.snapshot?.counts;
  const diagnostics = payload?.diagnostics;

  if (loading && !payload) {
    return <div className="flex min-h-[60vh] items-center justify-center gap-3 text-sm font-bold text-[#79717c]"><Loader2 className="animate-spin" /> در حال بارگذاری مرکز پیامک...</div>;
  }

  if (!settings || !payload) {
    return <div className="mx-auto max-w-3xl p-6"><div className="rounded-3xl border border-rose-100 bg-white p-6 text-center"><AlertTriangle className="mx-auto mb-3 text-rose-500" size={32} /><h1 className="text-lg font-black">مرکز پیامک بارگذاری نشد</h1><p className="mt-2 text-sm text-[#77717b]">احتمالاً مهاجرت دیتابیس هنوز اجرا نشده است. پس از اجرای آن، دوباره تلاش کن.</p><button onClick={() => void refresh()} className="mt-5 rounded-xl bg-[#c61d70] px-5 py-3 text-sm font-bold text-white">تلاش دوباره</button></div></div>;
  }

  const metricCards = [
    { title: 'در صف / انتظار مجدد', value: counts?.pending ?? 0, icon: Clock3, tone: 'text-amber-600 bg-amber-50' },
    { title: 'ارسال‌شده', value: counts?.sent ?? 0, icon: CheckCircle2, tone: 'text-emerald-600 bg-emerald-50' },
    { title: 'ناموفق', value: counts?.failed ?? 0, icon: XCircle, tone: 'text-rose-600 bg-rose-50' },
    { title: 'نیازمند تنظیم', value: counts?.blocked ?? 0, icon: AlertTriangle, tone: 'text-orange-600 bg-orange-50' },
    { title: 'وضعیت نامشخص', value: counts?.unknown ?? 0, icon: ShieldCheck, tone: 'text-slate-600 bg-slate-100' },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-3 pb-12 pt-20 md:px-7 md:pt-8" dir="rtl">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-black text-[#c61d70]"><MessageSquareText size={16} /> مرکز ارتباطات فروشگاه</div>
          <h1 className="text-2xl font-black tracking-tight text-[#28242b]">مدیریت هوشمند پیامک</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#817984]">کنترل هشدارهای مدیر، پیام‌های خدماتی مشتریان، صف ارسال و گزارش تحویل SMS.ir.</p>
        </div>
        <button onClick={() => void refresh()} disabled={loading || !!busy} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[#eee5eb] bg-white px-4 py-3 text-sm font-bold text-[#514953] shadow-sm hover:bg-[#fff7fb] disabled:opacity-50"><RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> تازه‌سازی</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {metricCards.map((metric) => <div key={metric.title} className="rounded-2xl border border-[#eee8ed] bg-white p-4 shadow-[0_4px_18px_rgba(40,20,35,0.03)]"><div className="flex items-center justify-between"><span className="text-xs font-bold text-[#817984]">{metric.title}</span><span className={`rounded-xl p-2 ${metric.tone}`}><metric.icon size={18} /></span></div><div className="mt-3 text-2xl font-black tabular-nums text-[#28242b]">{Number(metric.value).toLocaleString('fa-IR')}</div></div>)}
      </div>

      <section className="grid gap-4 xl:grid-cols-[1.05fr_.95fr]">
        <div className="rounded-3xl border border-[#eee8ed] bg-white p-5 shadow-[0_8px_30px_rgba(40,20,35,0.04)]">
          <div className="flex items-center justify-between gap-3"><div><h2 className="font-black text-[#302a32]">اتصال سرویس پیامکی</h2><p className="mt-1 text-xs text-[#8a818c]">کلید API فقط از متغیرهای امن سرور خوانده می‌شود.</p></div><span className={`rounded-full px-3 py-1.5 text-xs font-black ${diagnostics?.configured ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{diagnostics?.configured ? 'اطلاعات اتصال موجود است' : 'اتصال تنظیم نشده'}</span></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-[#faf8fa] p-4"><div className="flex items-center gap-2 text-xs font-bold text-[#817984]"><CreditCard size={15} /> اعتبار حساب</div><div className="mt-2 text-lg font-black text-[#312b33]">{diagnostics?.credit == null ? '—' : typeof diagnostics.credit === 'object' ? JSON.stringify(diagnostics.credit) : `${Number(diagnostics.credit).toLocaleString('fa-IR')} پیامک`}</div><p className="mt-1 text-[11px] text-[#9a929c]">تعداد پیامک قابل ارسال مطابق پاسخ API؛ این مقدار مبلغ ریالی نیست.</p></div>
            <div className="rounded-2xl bg-[#faf8fa] p-4"><div className="flex items-center gap-2 text-xs font-bold text-[#817984]"><Smartphone size={15} /> خطوط ارسال</div><div className="mt-2 break-all text-sm font-bold text-[#312b33]">{diagnostics?.lines == null ? '—' : JSON.stringify(diagnostics.lines)}</div></div>
          </div>
          {diagnostics?.error && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-800">{diagnostics.error}</p>}
          <div className="mt-4 flex flex-wrap gap-2"><button onClick={() => void runAction('refreshProvider')} disabled={!!busy} className="rounded-xl border border-[#eee5eb] px-4 py-2.5 text-xs font-bold text-[#514953] disabled:opacity-50">بررسی دوباره اتصال</button><button onClick={() => void runAction('refreshDelivery')} disabled={!!busy} className="inline-flex items-center gap-2 rounded-xl border border-[#eee5eb] px-4 py-2.5 text-xs font-bold text-[#514953] disabled:opacity-50"><Activity size={14} /> به‌روزرسانی وضعیت تحویل</button></div>
        </div>

        <div className="rounded-3xl border border-[#eee8ed] bg-white p-5 shadow-[0_8px_30px_rgba(40,20,35,0.04)]">
          <div className="flex items-center gap-2"><Zap size={18} className="text-[#c61d70]" /><h2 className="font-black text-[#302a32]">عملیات سریع</h2></div>
          <p className="mt-1 text-xs leading-6 text-[#8a818c]">ارسال آزمایشی هزینه پیامک دارد. فقط شماره‌ای را وارد کن که اجازه دریافت پیامک آن را داری.</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row"><input value={testPhone} onChange={(event) => setTestPhone(event.target.value)} placeholder="مثلاً 0912xxxxxxx" className="min-w-0 flex-1 rounded-xl border border-[#eee5eb] bg-[#fdfbfd] px-3 py-3 text-sm outline-none focus:border-[#d65c9b]" /><button onClick={() => void runAction('testSend', { phone: testPhone })} disabled={!!busy || !testPhone.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#c61d70] px-4 py-3 text-xs font-black text-white shadow-md shadow-[#c61d70]/15 disabled:opacity-50"><Send size={15} /> ارسال تست</button></div>
          <button onClick={() => void runAction('process')} disabled={!!busy} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#fff0f7] px-4 py-3 text-sm font-black text-[#c61d70] disabled:opacity-50"><RotateCcw size={16} /> پردازش دستی صف پیامک</button>
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#f8f6f8] p-3 text-[11px] leading-5 text-[#807783]"><ShieldCheck size={15} className="mt-0.5 shrink-0" /> پیامک‌هایی که نتیجه ارسالشان نامشخص باشد خودکار تکرار نمی‌شوند تا از ارسال دوباره و هزینه اضافی جلوگیری شود.</div>
        </div>
      </section>

      <section className="rounded-3xl border border-[#eee8ed] bg-white p-5 shadow-[0_8px_30px_rgba(40,20,35,0.04)]">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><div><h2 className="font-black text-[#302a32]">تنظیمات اتوماسیون</h2><p className="mt-1 text-xs text-[#8a818c]">ابتدا شماره مدیر و شناسه قالب‌های خدماتی را وارد کن؛ سپس سیستم را فعال کن.</p></div><button onClick={() => void save()} disabled={!!busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#c61d70] px-5 py-3 text-sm font-black text-white disabled:opacity-50"><Save size={16} /> ذخیره تنظیمات</button></div>

        <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-[#f2d7e5] bg-[#fff8fc] p-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="font-black text-[#312b33]">فعال‌سازی ارسال خودکار</div><p className="mt-1 text-xs leading-5 text-[#8a7885]">تا زمانی که فعال نشود، رویدادهای جدید پیامک ارسال نمی‌کنند.</p></div><button type="button" onClick={() => update((current) => ({ ...current, enabled: !current.enabled }))} className={`relative h-8 w-14 rounded-full transition-colors ${settings.enabled ? 'bg-[#c61d70]' : 'bg-[#d8d2d8]'}`} aria-label="فعال‌سازی پیامک"><span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${settings.enabled ? 'right-1' : 'right-7'}`} /></button></div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div className="space-y-3"><div className="flex items-center gap-2"><BellRing size={17} className="text-[#c61d70]" /><h3 className="font-black text-[#38313a]">گیرندگان هشدار مدیر</h3></div><textarea value={phonesText} onChange={(event) => setPhonesText(event.target.value)} rows={4} placeholder={'0912xxxxxxx\n0935xxxxxxx'} className="w-full rounded-2xl border border-[#eee5eb] bg-[#fdfbfd] p-3 text-sm outline-none focus:border-[#d65c9b]" /><p className="text-[11px] leading-5 text-[#938a95]">حداکثر ۵ شماره ایرانی؛ هر شماره در یک خط. این شماره‌ها فقط برای هشدارهای مدیریتی هستند.</p></div>
          <div className="space-y-3"><div className="flex items-center gap-2"><Package size={17} className="text-[#c61d70]" /><h3 className="font-black text-[#38313a]">آستانه‌های هوشمند</h3></div><label className="block text-xs font-bold text-[#716873]">هشدار موجودی کم (تعداد باقی‌مانده)<input type="number" min={0} max={1000} value={settings.thresholds.lowStock} onChange={(event) => update((current) => ({ ...current, thresholds: { ...current.thresholds, lowStock: Number(event.target.value) } }))} className="mt-2 w-full rounded-xl border border-[#eee5eb] bg-[#fdfbfd] px-3 py-3 text-sm outline-none focus:border-[#d65c9b]" /></label><label className="block text-xs font-bold text-[#716873]">سفارش با مبلغ بالا (تومان)<input type="number" min={0} max={2000000000} value={settings.thresholds.highValueToman} onChange={(event) => update((current) => ({ ...current, thresholds: { ...current.thresholds, highValueToman: Number(event.target.value) } }))} className="mt-2 w-full rounded-xl border border-[#eee5eb] bg-[#fdfbfd] px-3 py-3 text-sm outline-none focus:border-[#d65c9b]" /></label><label className="block text-xs font-bold text-[#716873]">یادآوری سفارش پرداخت‌نشده (دقیقه)<input type="number" min={15} max={1440} value={settings.thresholds.unpaidOrderAfterMinutes} onChange={(event) => update((current) => ({ ...current, thresholds: { ...current.thresholds, unpaidOrderAfterMinutes: Number(event.target.value) } }))} className="mt-2 w-full rounded-xl border border-[#eee5eb] bg-[#fdfbfd] px-3 py-3 text-sm outline-none focus:border-[#d65c9b]" /><span className="mt-1 block text-[10px] leading-5 text-[#958c97]">حداقل ۱۵ دقیقه؛ سفارش دارای تلاش پرداخت فعال یا نامشخص یادآوری نمی‌شود. برای هر سفارش فقط یک هشدار ثبت می‌شود.</span></label><label className="block text-xs font-bold text-[#716873]">هشدار اعتبار باقی‌مانده SMS.ir (تعداد پیامک)<input type="number" min={0} max={1000000} value={settings.thresholds.creditLowRemainingSms} onChange={(event) => update((current) => ({ ...current, thresholds: { ...current.thresholds, creditLowRemainingSms: Number(event.target.value) } }))} className="mt-2 w-full rounded-xl border border-[#eee5eb] bg-[#fdfbfd] px-3 py-3 text-sm outline-none focus:border-[#d65c9b]" /><span className="mt-1 block text-[10px] leading-5 text-[#958c97]">صفر یعنی غیرفعال؛ بررسی حداکثر هر ساعت و هشدار حداکثر یک‌بار در روز انجام می‌شود.</span></label></div>
        </div>

        <div className="mt-7 grid gap-6 xl:grid-cols-2">
          <div><div className="mb-3 flex items-center gap-2"><BellRing size={17} className="text-[#c61d70]" /><h3 className="font-black text-[#38313a]">رویدادهای مدیریتی</h3></div><div className="space-y-2">{adminEvents.map((item) => <label key={item.key} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#f0ebf0] px-3 py-3 hover:bg-[#fff9fc]"><span><span className="block text-sm font-bold text-[#39323b]">{item.title}</span><span className="mt-1 block text-[11px] text-[#958c97]">{item.description}</span></span><input type="checkbox" checked={settings.events[item.key]} onChange={(event) => update((current) => ({ ...current, events: { ...current.events, [item.key]: event.target.checked } }))} className="h-4 w-4 accent-[#c61d70]" /></label>)}</div></div>
          <div><div className="mb-3 flex items-center gap-2"><Smartphone size={17} className="text-[#c61d70]" /><h3 className="font-black text-[#38313a]">رویدادهای مشتری</h3></div><div className="space-y-2">{customerEvents.map((item) => <label key={item.key} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#f0ebf0] px-3 py-3 hover:bg-[#fff9fc]"><span><span className="block text-sm font-bold text-[#39323b]">{item.title}</span><span className="mt-1 block text-[11px] text-[#958c97]">{item.description}</span></span><input type="checkbox" checked={settings.events[item.key]} onChange={(event) => update((current) => ({ ...current, events: { ...current.events, [item.key]: event.target.checked } }))} className="h-4 w-4 accent-[#c61d70]" /></label>)}</div></div>
        </div>

        <div className="mt-7 rounded-2xl border border-[#f0ebf0] p-4"><div className="flex items-center gap-2"><Truck size={17} className="text-[#c61d70]" /><h3 className="font-black text-[#38313a]">گزارش روزانه پیامکی</h3></div><div className="mt-4 grid gap-3 sm:grid-cols-[1fr_180px]"><label className="flex items-center gap-3 text-sm font-bold text-[#48414a]"><input type="checkbox" checked={settings.dailyReport.enabled} onChange={(event) => update((current) => ({ ...current, dailyReport: { ...current.dailyReport, enabled: event.target.checked } }))} className="h-4 w-4 accent-[#c61d70]" /> ارسال خلاصه روزانه سفارش‌ها به مدیر</label><label className="text-xs font-bold text-[#716873]">ساعت تهران<select value={settings.dailyReport.hour} onChange={(event) => update((current) => ({ ...current, dailyReport: { ...current.dailyReport, hour: Number(event.target.value) } }))} className="mt-2 w-full rounded-xl border border-[#eee5eb] bg-white px-3 py-2.5 text-sm">{Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:۰۰</option>)}</select></label></div><p className="mt-3 text-[11px] leading-5 text-[#958c97]">گزارش شامل تعداد کل، پرداخت‌شده، در انتظار پرداخت، لغوشده و جمع مبلغ سفارش‌های پرداخت‌شده همان روز است.</p></div>

        <div className="mt-7"><div className="flex items-center gap-2"><Ticket size={17} className="text-[#c61d70]" /><h3 className="font-black text-[#38313a]">شناسه قالب‌های خدماتی SMS.ir</h3></div><p className="mt-2 text-xs leading-6 text-[#8a818c]">برای ارسال پیامک به مشتری، قالب خدماتی را در پنل SMS.ir بساز و شناسه عددی آن را اینجا وارد کن. نام متغیرها باید دقیقاً مطابق ستون زیر باشد. کد ورود فعلی فروشگاه مستقل باقی می‌ماند.</p><div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{templateFields.map((field) => <label key={field.key} className="rounded-xl border border-[#f0ebf0] p-3"><span className="block text-sm font-bold text-[#39323b]">{field.title}</span><span className="mt-1 block text-[10px] text-[#9a929c]">متغیرها: {field.tokens}</span><input type="number" min={1} value={settings.templateIds[field.key] ?? ''} onChange={(event) => update((current) => ({ ...current, templateIds: { ...current.templateIds, [field.key]: event.target.value ? Number(event.target.value) : null } }))} placeholder="شناسه عددی قالب" className="mt-3 w-full rounded-lg border border-[#eee5eb] bg-[#fdfbfd] px-3 py-2.5 text-sm outline-none focus:border-[#d65c9b]" /></label>)}</div><div className="mt-3 rounded-xl bg-amber-50 px-3 py-3 text-[11px] leading-6 text-amber-900">مقادیر متغیرها حداکثر ۲۵ نویسه محدود شده‌اند. اگر شناسه قالب خالی باشد، پیامک در صف مسدود می‌ماند تا قالب تنظیم شود؛ هیچ متن جایگزینی ارسال نمی‌شود.</div></div>
        <div className="mt-6 flex justify-end"><button onClick={() => void save()} disabled={!!busy} className="inline-flex items-center gap-2 rounded-xl bg-[#c61d70] px-6 py-3 text-sm font-black text-white shadow-md shadow-[#c61d70]/15 disabled:opacity-50"><Save size={16} /> ذخیره همه تنظیمات</button></div>
      </section>

      <section className="rounded-3xl border border-[#eee8ed] bg-white p-5 shadow-[0_8px_30px_rgba(40,20,35,0.04)]">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><div><h2 className="font-black text-[#302a32]">تاریخچه و صف پیامک‌ها</h2><p className="mt-1 text-xs text-[#8a818c]">۱۰۰ پیامک اخیر، شامل پیام‌های خدماتی، هشدارهای مدیر و وضعیت گزارش تحویل.</p></div><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="جست‌وجو در گیرنده، رویداد یا خطا..." className="w-full rounded-xl border border-[#eee5eb] bg-[#fdfbfd] px-3 py-2.5 text-xs outline-none focus:border-[#d65c9b] sm:max-w-xs" /></div>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[900px] text-right text-xs"><thead><tr className="border-b border-[#eee8ed] text-[#8a818c]"><th className="px-3 py-3 font-bold">رویداد</th><th className="px-3 py-3 font-bold">گیرنده</th><th className="px-3 py-3 font-bold">زمان</th><th className="px-3 py-3 font-bold">وضعیت</th><th className="px-3 py-3 font-bold">تحویل</th><th className="px-3 py-3 font-bold">هزینه</th><th className="px-3 py-3 font-bold">تلاش</th><th className="px-3 py-3 font-bold">عملیات</th></tr></thead><tbody>{recent.map((row) => <tr key={row.id} className="border-b border-[#f4f0f4] align-top last:border-0"><td className="px-3 py-3"><div className="font-bold text-[#423a44]">{eventLabel[row.eventType] || row.eventType}</div><div className="mt-1 text-[10px] text-[#a097a2]">{row.recipientType === 'admin' ? 'مدیر' : 'مشتری'}</div>{row.lastError && <div className="mt-1 max-w-64 text-[10px] leading-5 text-rose-600">{errorText(row.lastError)}</div>}</td><td className="px-3 py-3 font-mono text-[#5e5661]">{row.recipient}</td><td className="px-3 py-3 whitespace-nowrap text-[#817984]">{prettyDate(row.createdAt)}</td><td className="px-3 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-black ${row.status === 'sent' ? 'bg-emerald-50 text-emerald-700' : row.status === 'failed' ? 'bg-rose-50 text-rose-700' : row.status === 'unknown' ? 'bg-slate-100 text-slate-700' : row.status === 'blocked' ? 'bg-amber-50 text-amber-800' : 'bg-[#fff3e2] text-[#9b681e]'}`}>{statusLabel[row.status] || row.status}</span></td><td className="px-3 py-3 text-[#817984]">{row.deliveryState == null ? 'در انتظار گزارش' : deliveryLabel[row.deliveryState] || `کد ${row.deliveryState}`}</td><td className="px-3 py-3 tabular-nums text-[#817984]">{row.providerCost ? Number(row.providerCost).toLocaleString('fa-IR') : '—'}</td><td className="px-3 py-3 tabular-nums text-[#817984]">{row.attempts}</td><td className="px-3 py-3">{row.status === 'failed' || (row.status === 'blocked' && !String(row.lastError || '').includes('template_not_configured') && !String(row.lastError || '').includes('event_disabled_before_dispatch')) ? <button onClick={() => void runAction('retry', { id: row.id })} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded-lg border border-[#f2d7e5] px-2.5 py-1.5 font-bold text-[#c61d70] disabled:opacity-50"><RotateCcw size={12} /> ارسال مجدد</button> : row.status === 'unknown' ? <span className="text-[10px] text-[#8d8590]">برای جلوگیری از پیامک تکراری، نیازمند بررسی دستی است.</span> : '—'}</td></tr>)}{recent.length === 0 && <tr><td colSpan={8} className="px-3 py-12 text-center text-sm text-[#9a929c]">هنوز پیامکی در تاریخچه ثبت نشده است.</td></tr>}</tbody></table></div>
      </section>

      <div className="flex items-start gap-2 rounded-2xl border border-[#eee8ed] bg-[#fcfafc] p-4 text-[11px] leading-6 text-[#837a85]"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-600" /> کلید API و شماره خط از محیط امن سرور خوانده می‌شود و در مرورگر نمایش داده نمی‌شود. پیام‌های نامشخص خودکار دوباره ارسال نمی‌شوند؛ این سیاست برای جلوگیری از دوباره‌فرستادن پیامک و کسر اعتبار تکراری است.</div>
    </div>
  );
}
