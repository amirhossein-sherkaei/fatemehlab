'use client';

import { useState, type Dispatch, type SetStateAction } from 'react';
import { ImagePlus, Loader2, Plus, ToggleLeft, ToggleRight, Trash2 } from 'lucide-react';
import { formatNumberInput, parseNumberInput } from '@/lib/format';

export type ProductVariantFormValue = {
  id?: string;
  option1Name: string;
  option1Value: string;
  option2Name: string;
  option2Value: string;
  sku: string;
  price: number;
  compareAtPrice: number | null;
  stock: number;
  image: string;
};

type Props = {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  value: ProductVariantFormValue[];
  onChange: Dispatch<SetStateAction<ProductVariantFormValue[]>>;
  onUploadingChange?: (uploading: boolean) => void;
};

function emptyVariant(option1Name = 'مدل', option2Name = 'رنگ'): ProductVariantFormValue {
  return {
    option1Name,
    option1Value: '',
    option2Name,
    option2Value: '',
    sku: '',
    price: 0,
    compareAtPrice: null,
    stock: 0,
    image: '',
  };
}

const normalizeDigits = (value: string) => value
  .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
  .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));

export default function ProductVariantEditor({ enabled, onEnabledChange, value, onChange, onUploadingChange }: Props) {
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  const first = value[0];
  const option1Name = first?.option1Name || 'مدل';
  const option2Name = first ? first.option2Name : 'رنگ';

  const updateRow = (index: number, patch: Partial<ProductVariantFormValue>) => {
    onChange((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
  };

  const updateOptionName = (field: 'option1Name' | 'option2Name', next: string) => {
    onChange((current) => current.map((row) => ({ ...row, [field]: next, ...(field === 'option2Name' && !next.trim() ? { option2Value: '' } : {}) })));
  };

  const addRow = () => {
    onChange((current) => current.length >= 200 ? current : [...current, emptyVariant(current[0]?.option1Name || 'مدل', current[0]?.option2Name ?? 'رنگ')]);
  };
  const removeRow = (index: number) => onChange((current) => current.filter((_, rowIndex) => rowIndex !== index));

  const uploadVariantImage = async (index: number, file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      window.alert('فقط فایل تصویری قابل انتخاب است.');
      return;
    }
    setUploadingIndex(index);
    onUploadingChange?.(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await fetch('/api/upload', { method: 'POST', body });
      const result = await response.json();
      if (!response.ok || typeof result.url !== 'string') throw new Error(result.message || 'آپلود تصویر ناموفق بود.');
      updateRow(index, { image: result.url });
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'آپلود تصویر ناموفق بود.');
    } finally {
      setUploadingIndex(null);
      onUploadingChange?.(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-[#eadfe7] bg-[#fffafd] p-4 md:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-black text-[#332b33]">تنوع‌ها و مشخصات هر مدل</h3>
          <p className="mt-1 text-xs leading-6 text-[#887b87]">برای محصولاتی مانند پنکیک، هر ترکیب مدل و رنگ قیمت، موجودی، شناسه و تصویر مستقل دارد. قیمت و موجودی کلی محصول در سایت از تنوع‌های فعال محاسبه می‌شود.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!enabled) onChange((current) => current.length === 0 ? [emptyVariant()] : current);
            onEnabledChange(!enabled);
          }}
          className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${enabled ? 'border-[#c61d70]/20 bg-[#fff0f7] text-[#a51f66]' : 'border-[#e8e2e8] bg-white text-[#655a65] hover:border-[#c61d70]/30'}`}
          aria-pressed={enabled}
        >
          {enabled ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
          {enabled ? 'مدیریت تنوع‌ها فعال است' : 'فعال‌سازی تنوع محصول'}
        </button>
      </div>

      {enabled ? (
        <>
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#eee5ec] bg-white p-3 md:grid-cols-2">
            <label className="space-y-1.5 text-xs font-bold text-[#5e5360]">
              نام گزینه اول
              <input value={option1Name} onChange={(event) => updateOptionName('option1Name', event.target.value)} maxLength={40} placeholder="مثلاً مدل" className="w-full rounded-lg border border-[#e9e2e8] bg-[#fcfafc] px-3 py-2.5 text-sm font-medium outline-none focus:border-[#c61d70]/50" />
            </label>
            <label className="space-y-1.5 text-xs font-bold text-[#5e5360]">
              نام گزینه دوم (اختیاری)
              <input value={option2Name} onChange={(event) => updateOptionName('option2Name', event.target.value)} maxLength={40} placeholder="مثلاً رنگ" className="w-full rounded-lg border border-[#e9e2e8] bg-[#fcfafc] px-3 py-2.5 text-sm font-medium outline-none focus:border-[#c61d70]/50" />
            </label>
          </div>

          <div className="space-y-3">
            {value.map((variant, index) => (
              <article key={variant.id || `new-variant-${index}`} className="space-y-3 rounded-xl border border-[#ece5eb] bg-white p-3 md:p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-black text-[#463b46]">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#fff0f7] text-[#b32670]">{(index + 1).toLocaleString('fa-IR')}</span>
                    تنوع محصول
                  </div>
                  <button type="button" onClick={() => removeRow(index)} disabled={value.length <= 1 || uploadingIndex !== null} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-30" aria-label="حذف تنوع">
                    <Trash2 size={14} /> حذف
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1.5 text-xs font-bold text-[#655b65]">
                    {option1Name || 'گزینه اول'} *
                    <input required value={variant.option1Value} onChange={(event) => updateRow(index, { option1Value: event.target.value })} maxLength={80} placeholder={option1Name === 'مدل' ? 'مثلاً شماره ۱۰۱' : 'مقدار گزینه'} className="w-full rounded-lg border border-[#e9e2e8] bg-[#fcfafc] px-3 py-2.5 text-sm font-medium outline-none focus:border-[#c61d70]/50" />
                  </label>
                  {option2Name.trim() && (
                    <label className="space-y-1.5 text-xs font-bold text-[#655b65]">
                      {option2Name} *
                      <input required value={variant.option2Value} onChange={(event) => updateRow(index, { option2Value: event.target.value })} maxLength={80} placeholder="مثلاً روشن، متوسط یا تیره" className="w-full rounded-lg border border-[#e9e2e8] bg-[#fcfafc] px-3 py-2.5 text-sm font-medium outline-none focus:border-[#c61d70]/50" />
                    </label>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="space-y-1.5 text-xs font-bold text-[#655b65]">
                    قیمت فروش (تومان) *
                    <input required type="text" inputMode="numeric" dir="ltr" value={variant.price > 0 ? formatNumberInput(variant.price) : ''} onChange={(event) => updateRow(index, { price: parseNumberInput(normalizeDigits(event.target.value)) || 0 })} className="w-full rounded-lg border border-[#e9e2e8] bg-[#fcfafc] px-3 py-2.5 text-sm font-semibold tabular-nums outline-none focus:border-[#c61d70]/50" />
                  </label>
                  <label className="space-y-1.5 text-xs font-bold text-[#655b65]">
                    قیمت قبل از تخفیف
                    <input type="text" inputMode="numeric" dir="ltr" value={formatNumberInput(variant.compareAtPrice ?? '')} onChange={(event) => updateRow(index, { compareAtPrice: parseNumberInput(normalizeDigits(event.target.value)) || null })} className="w-full rounded-lg border border-[#e9e2e8] bg-[#fcfafc] px-3 py-2.5 text-sm font-medium tabular-nums outline-none focus:border-[#c61d70]/50" />
                  </label>
                  <label className="space-y-1.5 text-xs font-bold text-[#655b65]">
                    موجودی همین تنوع *
                    <input required type="text" inputMode="numeric" dir="ltr" value={formatNumberInput(variant.stock)} onChange={(event) => updateRow(index, { stock: parseNumberInput(normalizeDigits(event.target.value)) || 0 })} className="w-full rounded-lg border border-[#e9e2e8] bg-[#fcfafc] px-3 py-2.5 text-sm font-semibold tabular-nums outline-none focus:border-[#c61d70]/50" />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                  <label className="space-y-1.5 text-xs font-bold text-[#655b65]">
                    شناسه کالا (SKU، اختیاری)
                    <input dir="ltr" value={variant.sku} onChange={(event) => updateRow(index, { sku: event.target.value })} maxLength={80} placeholder="مثلاً PAN-101-LT" className="w-full rounded-lg border border-[#e9e2e8] bg-[#fcfafc] px-3 py-2.5 text-sm font-medium outline-none focus:border-[#c61d70]/50" />
                  </label>
                  <div className="flex items-center gap-2">
                    {variant.image ? (
                      <div className="relative h-12 w-12 overflow-hidden rounded-lg border border-[#ece5eb] bg-[#fcfafc]">
                        <img src={variant.image} alt={`تصویر ${variant.option1Value}`} className="h-full w-full object-contain" />
                        <button type="button" onClick={() => updateRow(index, { image: '' })} className="absolute -right-0.5 -top-0.5 rounded-bl-md bg-rose-600 px-1 text-[10px] text-white">×</button>
                      </div>
                    ) : null}
                    <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#d9cbd7] bg-[#fffafd] px-3 py-2.5 text-xs font-bold text-[#a51f66] hover:bg-[#fff3f8]">
                      {uploadingIndex === index ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} />}
                      تصویر تنوع
                      <input type="file" accept="image/*" className="hidden" disabled={uploadingIndex !== null} onChange={(event) => uploadVariantImage(index, event.target.files?.[0])} />
                    </label>
                  </div>
                </div>
                {variant.price <= 0 && <p className="text-[11px] font-semibold text-rose-600">قیمت فروش باید بیشتر از صفر باشد.</p>}
                {variant.price > 0 && variant.compareAtPrice != null && variant.compareAtPrice <= variant.price && (
                  <p className="text-[11px] font-semibold text-rose-600">قیمت قبل از تخفیف باید از قیمت فروش بیشتر باشد.</p>
                )}
              </article>
            ))}
          </div>

          <button type="button" onClick={addRow} disabled={value.length >= 200} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#d9cbd7] bg-white px-4 py-3 text-xs font-bold text-[#a51f66] transition hover:border-[#c61d70]/50 hover:bg-[#fff8fb] disabled:cursor-not-allowed disabled:opacity-40">
            <Plus size={16} /> {value.length >= 200 ? 'حداکثر ۲۰۰ تنوع مجاز است' : 'افزودن مدل یا رنگ جدید'}
          </button>
          <p className="text-[11px] leading-6 text-[#8b7e89]">قیمت و موجودی کلی محصول در کاتالوگ از کمترین قیمت و مجموع موجودی تنوع‌های فعال محاسبه می‌شود. در صفحه خرید، مشتری باید یک ترکیب دقیق انتخاب کند. تنوع‌های حذف‌شده برای حفظ سابقه سفارش‌ها به‌صورت غیرفعال نگهداری می‌شوند.</p>
        </>
      ) : (
        <p className="rounded-xl bg-white px-3 py-3 text-xs leading-6 text-[#8b7e89]">این محصول مثل قبل، یک قیمت و یک موجودی کلی دارد. با فعال‌سازی تنوع‌ها می‌توانی برای هر مدل یا رنگ قیمت و موجودی جداگانه ثبت کنی.</p>
      )}
    </section>
  );
}
