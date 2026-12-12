'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  ImageOff,
  Images,
  Loader2,
  RefreshCw,
  ScanSearch,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

type MediaProductReport = {
  id: string;
  name: string;
  slug: string;
  status: string;
  hasVariants: boolean;
  variantCount: number;
  hasMainImage: boolean;
  primaryImage: string | null;
  images: string[];
  galleryImages: string[];
  variantImages: string[];
  totalReferences: number;
  duplicateCount: number;
  invalidCount: number;
  issues: string[];
};

type MediaSummary = {
  totalProducts: number;
  productsWithImages: number;
  productsWithoutImages: number;
  productsUsingFallbackCover: number;
  totalImageReferences: number;
  uniqueImageCount: number;
  duplicateReferences: number;
  invalidReferences: number;
  activeVariantImageReferences: number;
};

type MediaResponse = {
  success: boolean;
  message?: string;
  generatedAt?: string;
  summary?: MediaSummary;
  products?: MediaProductReport[];
};

type ScanResult = Record<string, boolean>;

function formatFa(value: number) {
  return value.toLocaleString('fa-IR');
}

function checkImageUrl(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = new window.Image();
    let settled = false;
    const timeout = window.setTimeout(() => finish(false), 10000);

    const finish = (loaded: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      probe.onload = null;
      probe.onerror = null;
      probe.removeAttribute('src');
      resolve(loaded);
    };

    probe.onload = () => finish(true);
    probe.onerror = () => finish(false);
    probe.decoding = 'async';
    probe.referrerPolicy = 'no-referrer';
    probe.src = url;
  });
}

function issueLabel(issue: string) {
  switch (issue) {
    case 'missing-image': return 'بدون تصویر قابل‌استفاده';
    case 'fallback-cover': return 'کاور از گالری انتخاب می‌شود';
    case 'duplicate-images': return 'تصاویر تکراری';
    case 'invalid-image-urls': return 'آدرس تصویر نامعتبر';
    default: return issue;
  }
}

export default function ProductMediaManagerPage() {
  const [products, setProducts] = useState<MediaProductReport[]>([]);
  const [summary, setSummary] = useState<MediaSummary | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ done: 0, total: 0 });
  const [scanResults, setScanResults] = useState<ScanResult>({});
  const [error, setError] = useState('');
  const [generatedAt, setGeneratedAt] = useState('');

  const loadReport = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/media', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
      });
      const data = await response.json() as MediaResponse;
      if (!response.ok || !data.success || !data.summary || !data.products) {
        throw new Error(data.message || 'دریافت گزارش تصاویر ناموفق بود.');
      }
      setProducts(data.products);
      setSummary(data.summary);
      setGeneratedAt(data.generatedAt || '');
      setScanResults({});
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'خطای نامشخص در دریافت گزارش تصاویر');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('fa-IR');
    if (!query) return products;
    return products.filter((product) =>
      product.name.toLocaleLowerCase('fa-IR').includes(query) ||
      product.slug.toLocaleLowerCase('en-US').includes(query),
    );
  }, [products, search]);

  const brokenImageCount = useMemo(
    () => Object.values(scanResults).filter((loaded) => !loaded).length,
    [scanResults],
  );

  const runImageScan = async () => {
    const urls = Array.from(new Set(products.flatMap((product) => product.images)));
    if (urls.length === 0) return;

    setScanning(true);
    setScanResults({});
    setScanProgress({ done: 0, total: urls.length });
    const results: ScanResult = {};
    let cursor = 0;
    let completed = 0;

    const worker = async () => {
      while (cursor < urls.length) {
        const index = cursor;
        cursor += 1;
        const url = urls[index];
        results[url] = await checkImageUrl(url);
        completed += 1;
        setScanProgress({ done: completed, total: urls.length });
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(5, urls.length) }, () => worker()));
      setScanResults(results);
    } finally {
      setScanning(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-3 text-sm font-bold text-[#8b6379]">
        <Loader2 className="animate-spin" size={22} /> در حال بررسی ساختار تصاویر محصولات...
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-28" dir="rtl">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#f2d4e4] bg-[#fff3f9] px-3 py-1 text-[11px] font-black text-[#b32670]">
            <Sparkles size={14} /> PRODUCT MEDIA INTELLIGENCE
          </div>
          <h1 className="text-xl font-black text-[#30232c] md:text-2xl">مرکز هوشمند تصاویر محصولات</h1>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-[#857583]">
            تمام تصاویر کاور، گالری و تنوع‌های محصولات از یک مسیر مرکزی جمع‌آوری می‌شوند؛ محصولات جدید هم بدون طراحی یا تنظیم جداگانه، خودکار وارد همین سیستم می‌شوند.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void loadReport(true)} disabled={refreshing || scanning} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#ead8e2] bg-white px-4 py-2.5 text-xs font-black text-[#6d5062] shadow-sm disabled:opacity-50">
            {refreshing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} به‌روزرسانی فهرست
          </button>
          <button type="button" onClick={() => void runImageScan()} disabled={scanning || products.length === 0} className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-[#c20d68] to-[#e72f88] px-4 py-2.5 text-xs font-black text-white shadow-lg shadow-[#c20d68]/20 disabled:opacity-50">
            {scanning ? <Loader2 size={16} className="animate-spin" /> : <ScanSearch size={16} />} بررسی واقعی آدرس تصاویر
          </button>
        </div>
      </div>

      {error ? (
        <div role="alert" className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700">
          <AlertCircle size={20} /> {error}
          <button type="button" onClick={() => void loadReport()} className="mr-auto underline underline-offset-4">تلاش دوباره</button>
        </div>
      ) : null}

      {summary ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <div className="rounded-2xl border border-[#eedce6] bg-white/90 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold text-[#887587]"><Images size={17} className="text-[#c61d70]" /> کل محصولات</div>
            <strong className="mt-3 block text-2xl font-black text-[#30232c]">{formatFa(summary.totalProducts)}</strong>
            <span className="mt-1 block text-[11px] text-[#9b8b98]">محصولات پیش‌نویس و منتشرشده</span>
          </div>
          <div className="rounded-2xl border border-[#eedce6] bg-white/90 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold text-[#887587]"><CheckCircle2 size={17} className="text-emerald-600" /> دارای تصویر</div>
            <strong className="mt-3 block text-2xl font-black text-emerald-700">{formatFa(summary.productsWithImages)}</strong>
            <span className="mt-1 block text-[11px] text-[#9b8b98]">حداقل یک تصویر قابل‌نمایش</span>
          </div>
          <div className="rounded-2xl border border-[#eedce6] bg-white/90 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold text-[#887587]"><ImageOff size={17} className="text-rose-600" /> بدون تصویر</div>
            <strong className="mt-3 block text-2xl font-black text-rose-700">{formatFa(summary.productsWithoutImages)}</strong>
            <span className="mt-1 block text-[11px] text-[#9b8b98]">نیازمند بررسی مدیر</span>
          </div>
          <div className="rounded-2xl border border-[#eedce6] bg-white/90 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold text-[#887587]"><ScanSearch size={17} className="text-[#c61d70]" /> تصاویر یکتا</div>
            <strong className="mt-3 block text-2xl font-black text-[#30232c]">{formatFa(summary.uniqueImageCount)}</strong>
            <span className="mt-1 block text-[11px] text-[#9b8b98]">کاور، گالری و تصاویر تنوع‌ها</span>
          </div>
        </div>
      ) : null}

      <section className="rounded-2xl border border-[#ead8e2] bg-white/90 p-4 shadow-sm md:p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-black text-[#362735]">سلامت رسانه‌ها</h2>
            <p className="mt-1 text-xs leading-6 text-[#8c7b89]">گزارش ساختاری از دیتابیس به‌علاوهٔ اسکن واقعی بارگذاری تصویر در مرورگر.</p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-bold">
            <span className="rounded-lg bg-[#fff4f9] px-3 py-2 text-[#a51f66]">کاور جایگزین: {formatFa(summary?.productsUsingFallbackCover || 0)}</span>
            <span className="rounded-lg bg-amber-50 px-3 py-2 text-amber-700">تکراری: {formatFa(summary?.duplicateReferences || 0)}</span>
            <span className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">آدرس نامعتبر: {formatFa(summary?.invalidReferences || 0)}</span>
            {Object.keys(scanResults).length > 0 ? <span className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">بارگذاری ناموفق: {formatFa(brokenImageCount)}</span> : null}
          </div>
        </div>
        {scanning ? (
          <div className="mt-4 space-y-2" aria-live="polite">
            <div className="flex justify-between text-xs font-bold text-[#74566a]"><span>در حال بررسی تصویرها</span><span>{formatFa(scanProgress.done)} از {formatFa(scanProgress.total)}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-[#f7e8f0]"><div className="h-full rounded-full bg-gradient-to-l from-[#c20d68] to-[#ee68a5] transition-[width]" style={{ width: `${scanProgress.total ? (scanProgress.done / scanProgress.total) * 100 : 0}%` }} /></div>
          </div>
        ) : null}
        {!scanning && Object.keys(scanResults).length > 0 ? (
          <div className={`mt-4 rounded-xl px-3 py-2.5 text-xs font-bold ${brokenImageCount ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`} role="status">
            {brokenImageCount ? `${formatFa(brokenImageCount)} تصویر بارگذاری نشد؛ هیچ فایلی حذف یا تغییر داده نشده است.` : `هر ${formatFa(Object.keys(scanResults).length)} آدرس بررسی‌شده با موفقیت بارگذاری شد.`}
          </div>
        ) : null}
        <p className="mt-4 rounded-xl border border-[#f3e7ed] bg-[#fffafd] p-3 text-[11px] leading-6 text-[#8e7c89]">
          <ShieldCheck size={14} className="ml-1 inline text-emerald-600" /> این مرکز فقط گزارش می‌گیرد و تصاویر را بررسی می‌کند؛ هیچ محصول، فایل یا تصویر اصلی را خودکار حذف، جایگزین یا جابه‌جا نمی‌کند.
        </p>
      </section>

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-black text-[#362735]">فهرست تصاویر محصولات <span className="mr-1 text-xs font-bold text-[#a58f9e]">({formatFa(filteredProducts.length)})</span></h2>
          <label className="relative block w-full sm:max-w-xs">
            <Search size={16} className="absolute right-3 top-3 text-[#a58f9e]" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="جستجوی نام یا شناسه محصول..." className="w-full rounded-xl border border-[#ead8e2] bg-white py-2.5 pl-3 pr-9 text-xs outline-none focus:border-[#cf4d8b]" />
          </label>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#e7d4df] bg-white/70 p-10 text-center text-sm text-[#927f8c]">محصولی با این عبارت پیدا نشد.</div>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {filteredProducts.map((product) => {
              const brokenCount = product.images.filter((url) => scanResults[url] === false).length;
              const issues = [...product.issues];
              if (brokenCount > 0) issues.push('broken-images');
              return (
                <article key={product.id} className="rounded-2xl border border-[#eadde5] bg-white/95 p-4 shadow-sm">
                  <div className="flex items-start gap-3">
                    <div className="relative grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-[#f0dfe8] bg-[#fff7fb]">
                      {product.primaryImage ? <img src={product.primaryImage} alt={product.name} loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-contain" /> : <ImageOff size={22} className="text-[#c7aebb]" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-black text-[#362735]">{product.name}</h3>
                        <span className={`rounded-full px-2 py-1 text-[9px] font-black ${product.status === 'published' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{product.status === 'published' ? 'منتشرشده' : 'پیش‌نویس'}</span>
                      </div>
                      <p className="mt-1 truncate text-[10px] text-[#988696]" dir="ltr">{product.slug}</p>
                      <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-bold text-[#7b6878]">
                        <span>{formatFa(product.images.length)} تصویر</span>
                        <span>·</span>
                        <span>{formatFa(product.variantImages.length)} تصویر تنوع</span>
                        <span>·</span>
                        <span>{product.hasMainImage ? 'کاور مستقل دارد' : 'کاور از تصویر جایگزین'}</span>
                      </div>
                    </div>
                    <Link href={`/admin/products/${product.id}`} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#f0dbe7] bg-[#fff7fb] px-2.5 py-2 text-[10px] font-black text-[#ac246b]" aria-label={`ویرایش ${product.name}`}>
                      ویرایش <ExternalLink size={12} />
                    </Link>
                  </div>
                  {product.images.length > 1 ? (
                    <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                      {product.images.slice(0, 8).map((image) => (
                        <div key={image} className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#f0e2e9] bg-[#fffafd]">
                          <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-contain" />
                        </div>
                      ))}
                      {product.images.length > 8 ? <span className="self-center text-[10px] font-bold text-[#9a8795]">+{formatFa(product.images.length - 8)}</span> : null}
                    </div>
                  ) : null}
                  {issues.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {issues.map((issue) => (
                        <span key={issue} className={`rounded-lg px-2 py-1 text-[9px] font-bold ${issue === 'missing-image' || issue === 'invalid-image-urls' || issue === 'broken-images' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>
                          {issue === 'broken-images' ? `${formatFa(brokenCount)} تصویر بارگذاری نشد` : issueLabel(issue)}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700"><CheckCircle2 size={13} /> ساختار تصاویر کامل است</div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {generatedAt ? <p className="text-left text-[10px] text-[#ad9aa8]">آخرین گزارش: {new Date(generatedAt).toLocaleString('fa-IR')}</p> : null}
    </div>
  );
}
