'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

export interface GeneratedArticleDraft {
  title: string;
  slug: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  content: string;
  provider: string;
  model: string;
  wordCount: number;
}

type Props = {
  title: string;
  category: string;
  excerpt: string;
  currentContent: string;
  onGenerated: (draft: GeneratedArticleDraft) => void;
  onGeneratingChange?: (busy: boolean) => void;
};

export default function ArticleAIDraftPanel({
  title,
  category,
  excerpt,
  currentContent,
  onGenerated,
  onGeneratingChange,
}: Props) {
  const [brief, setBrief] = useState('');
  const [generating, setGenerating] = useState(false);
  const [lastModel, setLastModel] = useState('');

  const handleGenerate = async () => {
    if (title.trim().length < 3) {
      toast.error('ابتدا عنوان مقاله را وارد کنید.');
      return;
    }
    if (currentContent.trim() && !window.confirm('متن موجود در ویرایشگر با پیش‌نویس جدید جایگزین می‌شود. تا زمانی که مقاله را ذخیره نکنید، هیچ تغییری در سایت ثبت نمی‌شود. ادامه می‌دهید؟')) {
      return;
    }

    setGenerating(true);
    onGeneratingChange?.(true);
    const toastId = toast.loading('در حال نگارش پیش‌نویس مقاله با هوش مصنوعی...');

    try {
      const response = await fetch('/api/admin/articles/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), category, excerpt: excerpt.trim(), brief: brief.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success || !data?.draft?.content) {
        throw new Error(data?.message || 'تولید پیش‌نویس مقاله ناموفق بود.');
      }

      onGenerated(data.draft as GeneratedArticleDraft);
      setLastModel(`${data.draft.provider} · ${data.draft.model}`);
      toast.success(`پیش‌نویس آماده شد؛ ${Number(data.draft.wordCount || 0).toLocaleString('fa-IR')} کلمه`, { id: toastId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'ارتباط با سرویس هوش مصنوعی برقرار نشد.', { id: toastId });
    } finally {
      setGenerating(false);
      onGeneratingChange?.(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-[#efd6e3] bg-gradient-to-br from-white via-[#fffafd] to-[#fff2f8] shadow-[0_12px_32px_rgba(105,45,77,0.055)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#f2e2eb] px-4 py-4 md:px-5">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#a92b68] text-white shadow-[0_7px_18px_rgba(169,43,104,0.2)]">
            <Sparkles size={19} />
          </div>
          <div>
            <h3 className="font-black text-[#352632]">نویسنده هوشمند مقاله</h3>
            <p className="mt-1 text-xs leading-6 text-[#806e7a]">تولید پیش‌نویس کامل فارسی، ساختار مقاله و اطلاعات سئو بر اساس موضوع شما</p>
          </div>
        </div>
        <span className="rounded-full border border-[#ecd7e2] bg-white/80 px-3 py-1 text-[10px] font-bold text-[#9b4771]">AI DRAFT STUDIO</span>
      </div>

      <div className="space-y-3 p-4 md:p-5">
        <label className="block space-y-2">
          <span className="text-xs font-bold text-[#594653]">راهنمای اختصاصی مدیر (اختیاری)</span>
          <textarea
            value={brief}
            onChange={(event) => setBrief(event.target.value)}
            rows={3}
            maxLength={2400}
            placeholder="مثلاً مخاطب مقاله چه کسانی هستند؟ روی چه نکاتی تأکید شود؟ چه ادعاها یا اطلاعاتی باید حتماً بررسی شوند؟"
            className="w-full resize-y rounded-xl border border-[#eadde5] bg-white px-3.5 py-3 text-sm leading-7 text-[#433640] outline-none transition placeholder:text-[#b09eaa] focus:border-[#c56d98] focus:ring-4 focus:ring-[#c56d98]/10"
          />
        </label>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-[11px] leading-6 text-[#877783]">
            <p>موضوع از عنوان، خلاصه و راهنمای مدیر گرفته می‌شود.</p>
            {lastModel && <p className="mt-1 flex items-center gap-1.5 text-[#8b3f66]"><CheckCircle2 size={13} /> آخرین مدل موفق: {lastModel}</p>}
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || title.trim().length < 3}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-[#8f2458] to-[#bd4d83] px-5 py-3 text-xs font-black text-white shadow-[0_8px_20px_rgba(169,43,104,0.2)] transition hover:-translate-y-0.5 hover:shadow-[0_12px_24px_rgba(169,43,104,0.24)] disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {generating ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {generating ? 'در حال نگارش مقاله...' : 'تولید پیش‌نویس مقاله'}
          </button>
        </div>

        <div role="note" className="flex gap-2.5 rounded-xl border border-[#ead7aa] bg-[#fffaf0] p-3.5 text-[#72562a]">
          <AlertTriangle size={17} className="mt-0.5 shrink-0 text-[#ad7b20]" />
          <p className="text-[11px] leading-6">
            <strong>هشدار صحت محتوا:</strong> متن هوش مصنوعی ممکن است شامل اطلاعات نادرست، ناقص یا ادعاهای تأییدنشده باشد. ترکیبات محصولات، اطلاعات علمی، روش مصرف، آمار و توصیه‌های پوستی را حتماً بررسی و اصلاح کنید. این خروجی فقط در ویرایشگر قرار می‌گیرد و خودکار ذخیره یا منتشر نمی‌شود.
          </p>
        </div>
      </div>
    </section>
  );
}
