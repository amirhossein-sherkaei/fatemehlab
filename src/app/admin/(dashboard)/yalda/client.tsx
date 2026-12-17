'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowUpLeft, Check, Eye, EyeOff, Loader2, Palette, RotateCcw, Save, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { DEFAULT_YALDA_CAMPAIGN_PAGE, type YaldaCampaignPageSettings } from '@/lib/yalda-campaign';

type SettingsResponse = { page: YaldaCampaignPageSettings; pageEnabled: boolean; themeEnabled: boolean };
const inputClass = 'mt-2 w-full rounded-2xl border border-[#e9e3ea] bg-white px-4 py-3 text-sm font-medium text-[#302832] outline-none transition placeholder:text-[#b6aeb8] focus:border-[#c61d70] focus:ring-4 focus:ring-[#c61d70]/10';
const labelClass = 'block text-sm font-extrabold text-[#423843]';

export default function YaldaAdminClient() {
  const router = useRouter();
  const [page, setPage] = useState<YaldaCampaignPageSettings>(DEFAULT_YALDA_CAMPAIGN_PAGE);
  const [pageEnabled, setPageEnabled] = useState(true);
  const [themeEnabled, setThemeEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<'page' | 'theme' | null>(null);

  const updatePage = (key: keyof YaldaCampaignPageSettings, value: string) => setPage((current) => ({ ...current, [key]: value }));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/yalda', { cache: 'no-store' });
      if (response.status === 401) { router.replace('/admin/login'); return; }
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'دریافت تنظیمات انجام نشد.');
      setPage(result.page || DEFAULT_YALDA_CAMPAIGN_PAGE);
      setPageEnabled(result.pageEnabled !== false);
      setThemeEnabled(result.themeEnabled !== false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'خطا در دریافت تنظیمات یلدا');
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  const save = async (overrides?: Partial<SettingsResponse>) => {
    setSaving(true);
    try {
      const response = await fetch('/api/admin/yalda', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          page: overrides?.page ?? page,
          pageEnabled: overrides?.pageEnabled ?? pageEnabled,
          themeEnabled: overrides?.themeEnabled ?? themeEnabled,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'ذخیره تنظیمات انجام نشد.');
      setPage(result.page || page);
      setPageEnabled(result.pageEnabled !== false);
      setThemeEnabled(result.themeEnabled !== false);
      toast.success('تنظیمات یلدا ذخیره شد.');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'ذخیره تنظیمات انجام نشد.');
    } finally { setSaving(false); }
  };

  const remove = async (target: 'page' | 'theme') => {
    const message = target === 'page'
      ? 'صفحهٔ یلدا از دسترس مشتری خارج می‌شود و متن‌های اختصاصی آن پاک می‌شوند. ادامه می‌دهی؟'
      : 'تم یلدا از تمام صفحات فروشگاه برداشته می‌شود. صفحهٔ اختصاصی یلدا مستقل باقی می‌ماند. ادامه می‌دهی؟';
    if (!window.confirm(message)) return;
    setDeleting(target);
    try {
      const response = await fetch('/api/admin/yalda?target=' + target, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'حذف انجام نشد.');
      if (target === 'page') {
        setPageEnabled(false); setPage(DEFAULT_YALDA_CAMPAIGN_PAGE);
        toast.success('صفحهٔ کمپین از فروشگاه حذف شد.');
      } else {
        setThemeEnabled(false);
        toast.success('تم یلدا از ظاهر فروشگاه برداشته شد.');
      }
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'حذف انجام نشد.');
    } finally { setDeleting(null); }
  };

  const restore = async (target: 'page' | 'theme') => {
    if (target === 'page') await save({ page: DEFAULT_YALDA_CAMPAIGN_PAGE, pageEnabled: true });
    else await save({ themeEnabled: true });
  };

  if (loading) return <div className="flex min-h-[55vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-[#c61d70]" /></div>;

  return (
    <div dir="rtl" className="mx-auto w-full max-w-[1180px] space-y-6 pb-24">
      <header className="relative overflow-hidden rounded-[30px] bg-[linear-gradient(115deg,#143a32,#205747_58%,#183b31)] p-6 text-white shadow-[0_20px_50px_rgba(19,58,49,.16)] sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -left-12 -top-20 h-64 w-64 rounded-full border border-[#e8c981]/30 shadow-[0_0_0_20px_rgba(232,201,129,.06),0_0_0_44px_rgba(232,201,129,.04)]" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#e7ca8e]/40 bg-white/10 px-3 py-1.5 text-[11px] font-black text-[#f4d99e]"><Sparkles size={14} /> پنل مدیریت مناسبت‌ها</span>
            <h1 className="mt-4 text-2xl font-black tracking-tight sm:text-3xl">مدیریت جشن یلدای فاطمه بیوتی لند</h1>
            <p className="mt-2 max-w-xl text-sm leading-7 text-white/75">محتوای صفحهٔ اختصاصی، نمایش کمپین و تم سراسری را جداگانه کنترل کن. این بخش هیچ تغییری در سفارش‌ها، قیمت‌ها یا پرداخت ایجاد نمی‌کند.</p>
          </div>
          <Link href="/yalda" target="_blank" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-2xl border border-[#e7ca8e]/60 bg-[#fff8e9] px-4 text-sm font-black text-[#29483c] transition hover:-translate-y-0.5 hover:bg-white">پیش‌نمایش صفحه <ArrowUpLeft size={16} /></Link>
        </div>
        <div className="relative mt-7 grid grid-cols-2 gap-3 sm:max-w-[480px]">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-3"><span className="text-[11px] text-white/65">وضعیت صفحهٔ کمپین</span><strong className="mt-1 flex items-center gap-2 text-sm">{pageEnabled ? <><Check size={15} className="text-[#b9dba8]" /> فعال</> : <><EyeOff size={15} /> حذف‌شده</>}</strong></div>
          <div className="rounded-2xl border border-white/15 bg-white/10 p-3"><span className="text-[11px] text-white/65">وضعیت تم سراسری</span><strong className="mt-1 flex items-center gap-2 text-sm">{themeEnabled ? <><Check size={15} className="text-[#b9dba8]" /> فعال</> : <><EyeOff size={15} /> خاموش</>}</strong></div>
        </div>
      </header>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,.8fr)]">
        <div className="rounded-[26px] border border-[#ece7ed] bg-white p-5 shadow-[0_12px_35px_rgba(45,34,48,.045)] sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#f0ecf1] pb-5">
            <div><span className="text-[11px] font-black tracking-wide text-[#b33459]">01 / CAMPAIGN PAGE</span><h2 className="mt-1 text-xl font-black text-[#302832]">محتوای صفحهٔ اختصاصی یلدا</h2><p className="mt-1 text-xs leading-6 text-[#88808a]">متن‌هایی که مخاطب در صفحهٔ عمومی /yalda می‌بیند.</p></div>
            <span className={pageEnabled ? 'rounded-full bg-[#eaf4e8] px-3 py-1.5 text-[11px] font-black text-[#356a43]' : 'rounded-full bg-[#fff0e8] px-3 py-1.5 text-[11px] font-black text-[#9b4b30]'}>{pageEnabled ? 'منتشرشده' : 'از دسترس خارج'}</span>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>متن بالای عنوان<input className={inputClass} value={page.eyebrow} maxLength={70} onChange={(event) => updatePage('eyebrow', event.target.value)} /></label>
            <label className={labelClass}>زیرعنوان کمپین<input className={inputClass} value={page.subtitle} maxLength={110} onChange={(event) => updatePage('subtitle', event.target.value)} /></label>
            <label className={labelClass + ' sm:col-span-2'}>عنوان اصلی صفحه<input className={inputClass} value={page.title} maxLength={110} onChange={(event) => updatePage('title', event.target.value)} /></label>
            <label className={labelClass + ' sm:col-span-2'}>توضیحات<textarea className={inputClass + ' min-h-32 resize-y leading-7'} value={page.description} maxLength={480} onChange={(event) => updatePage('description', event.target.value)} /><span className="mt-1 block text-left text-[10px] font-medium text-[#a49ba5]">{page.description.length} / 480</span></label>
            <label className={labelClass}>متن دکمهٔ اصلی<input className={inputClass} value={page.ctaLabel} maxLength={48} onChange={(event) => updatePage('ctaLabel', event.target.value)} /></label>
            <div className="flex items-end"><Link href="/yalda" target="_blank" className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[#dfe8d8] bg-[#f3f6ed] px-4 text-sm font-extrabold text-[#315442] hover:bg-[#eaf1e4]">مشاهدهٔ صفحه <Eye size={16} /></Link></div>
          </div>
          <div className="mt-6 flex flex-col gap-3 border-t border-[#f0ecf1] pt-5 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={() => setPageEnabled((value) => !value)} className={pageEnabled ? 'inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[#e8c9cc] bg-[#fff5f4] px-4 text-sm font-extrabold text-[#9d3e51]' : 'inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[#cfe1ce] bg-[#eff7ed] px-4 text-sm font-extrabold text-[#356a43]'}>{pageEnabled ? <EyeOff size={16} /> : <Eye size={16} />}{pageEnabled ? 'پنهان‌کردن صفحه' : 'فعال‌کردن صفحه'}</button>
            <div className="flex flex-wrap gap-2">
              {!pageEnabled && <button type="button" disabled={saving} onClick={() => void restore('page')} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[#e8e2eb] px-4 text-sm font-bold text-[#6f6572] disabled:opacity-50"><RotateCcw size={15} /> بازگردانی پیش‌فرض</button>}
              <button type="button" disabled={saving} onClick={() => void save()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-[#c61d70] px-5 text-sm font-black text-white shadow-lg shadow-[#c61d70]/15 transition hover:bg-[#a9155d] disabled:opacity-50">{saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} ذخیره تغییرات</button>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-dashed border-[#efd7d6] bg-[#fff9f7] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-2 text-[#96514c]"><AlertTriangle size={17} className="mt-0.5 shrink-0" /><p className="text-xs leading-6">حذف صفحه، آدرس /yalda را برای مشتریان از دسترس خارج می‌کند. تم سراسری فروشگاه مستقل باقی می‌ماند.</p></div>
            <button type="button" onClick={() => void remove('page')} disabled={deleting !== null} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-[#eacaca] bg-white px-3 text-xs font-black text-[#a33d4b] hover:bg-[#fff0ef] disabled:opacity-50">{deleting === 'page' ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} حذف صفحه</button>
          </div>
        </div>

        <aside className="space-y-5">
          <div className="rounded-[26px] border border-[#e1e9dc] bg-[linear-gradient(145deg,#fffdf7,#f1f5e9)] p-5 shadow-[0_12px_35px_rgba(45,34,48,.04)] sm:p-6">
            <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#1d4b3d] text-[#f2d89d]"><Palette size={20} /></span><div><span className="text-[10px] font-black text-[#a33b55]">02 / STOREFRONT THEME</span><h2 className="text-lg font-black text-[#284438]">تم سراسری یلدا</h2></div></div>
            <p className="mt-4 text-xs leading-7 text-[#6c796d]">این گزینه ظاهر یلدایی را در صفحات فروشگاه روشن یا خاموش می‌کند. صفحهٔ اختصاصی /yalda مستقل از این تنظیم است.</p>
            <button type="button" onClick={() => setThemeEnabled((value) => !value)} className={themeEnabled ? 'mt-5 flex min-h-12 w-full items-center justify-between rounded-2xl border border-[#b8cdb0] bg-white px-4 text-sm font-black text-[#315c45]' : 'mt-5 flex min-h-12 w-full items-center justify-between rounded-2xl border border-[#e5dadd] bg-white px-4 text-sm font-black text-[#8d5960]'} aria-pressed={themeEnabled}>
              <span className="flex items-center gap-2">{themeEnabled ? <Eye size={17} /> : <EyeOff size={17} />}{themeEnabled ? 'تم یلدا روشن است' : 'تم یلدا خاموش است'}</span>
              <span className={themeEnabled ? 'relative h-6 w-11 rounded-full bg-[#2e6a4e]' : 'relative h-6 w-11 rounded-full bg-[#c6bbc2]'}><span className={themeEnabled ? 'absolute right-1 top-1 h-4 w-4 rounded-full bg-white shadow' : 'absolute right-6 top-1 h-4 w-4 rounded-full bg-white shadow'} /></span>
            </button>
            <button type="button" onClick={() => void save({ themeEnabled })} disabled={saving} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[#214b3d] px-4 text-sm font-black text-white hover:bg-[#183d32] disabled:opacity-50">{saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} ذخیره وضعیت تم</button>
            <div className="mt-4 border-t border-[#dce5d6] pt-4"><p className="text-[11px] leading-6 text-[#788276]">خاموش‌کردن تم، فقط ظاهر مناسبتی را برمی‌دارد؛ محتوا، عکس‌ها، محصولات و عملیات فروشگاه حذف نمی‌شوند.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {!themeEnabled && <button type="button" onClick={() => void restore('theme')} disabled={saving} className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-[#cfdcc8] bg-white px-3 text-xs font-black text-[#315c45] disabled:opacity-50"><RotateCcw size={14} /> بازگردانی تم</button>}
                <button type="button" onClick={() => void remove('theme')} disabled={deleting !== null} className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-[#e6cece] bg-white px-3 text-xs font-black text-[#a33d4b] hover:bg-[#fff3f2] disabled:opacity-50">{deleting === 'theme' ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} حذف تم از فروشگاه</button>
              </div>
            </div>
          </div>

          <div className="rounded-[26px] border border-[#eee8e0] bg-white p-5 shadow-[0_12px_35px_rgba(45,34,48,.04)]">
            <span className="text-[10px] font-black tracking-wide text-[#b4874b]">LIVE PREVIEW</span>
            <div className="mt-3 overflow-hidden rounded-[20px] bg-[linear-gradient(120deg,#143a32,#245b49)] p-5 text-white">
              <span className="inline-flex rounded-full border border-[#f0d7a1]/60 bg-white/10 px-3 py-1 text-[10px] font-bold text-[#f4dda9]">{page.eyebrow || 'شب یلدا'}</span>
              <h3 className="mt-4 text-xl font-black leading-[1.8]">{page.title || DEFAULT_YALDA_CAMPAIGN_PAGE.title}</h3>
              <p className="mt-2 text-xs font-bold text-[#f4d49b]">{page.subtitle}</p>
              <p className="mt-3 line-clamp-4 text-[11px] leading-7 text-white/75">{page.description}</p>
              <span className="mt-4 inline-flex rounded-xl bg-[#fff5df] px-3 py-2 text-[10px] font-black text-[#284638]">{page.ctaLabel}</span>
            </div>
            <p className="mt-3 text-[11px] leading-6 text-[#99909a]">پیش‌نمایش متن‌هاست؛ برای دیدن صفحهٔ واقعی از دکمهٔ بالای همین صفحه استفاده کن.</p>
          </div>
        </aside>
      </section>
    </div>
  );
}
