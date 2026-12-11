import { Suspense } from 'react';
import type { Metadata } from 'next';
import { eq } from 'drizzle-orm';
import Header from '@/components/storefront/Header';
import Footer from '@/components/storefront/Footer';
import RoutineBuilder from './RoutineBuilder';
import { db } from '@/lib/db';
import { siteSettings } from '@/db/schema';
import { verifyAdmin } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'روتین‌ساز هوشمند پوست و مو | فاطمه بیوتی لند',
  description: 'با چند انتخاب ساده، یک برنامه مراقبت پوست یا مو بر اساس محصولات واقعی و موجود فاطمه بیوتی لند دریافت کنید.',
  alternates: { canonical: '/routine-builder' },
  openGraph: {
    title: 'روتین‌ساز هوشمند | فاطمه بیوتی لند',
    description: 'پیشنهاد شخصی‌سازی‌شده مراقبت پوست و مو با کمک هوش مصنوعی و اطلاعات واقعی محصولات فروشگاه.',
    type: 'website',
    url: '/routine-builder',
    siteName: 'فاطمه بیوتی لند',
    locale: 'fa_IR',
  },
};

/**
 * Runtime-only data access is isolated behind the page's Suspense boundary.
 * This lets Next.js prerender the stable storefront shell while resolving
 * database settings and the request-bound admin cookie at request time.
 */
async function RoutineBuilderRuntimeContent() {
  let heroImage: string | null = null;
  let canGenerateVisual = false;

  try {
    const [setting] = await db
      .select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, 'beautyRoutineHero'))
      .limit(1);

    const value = setting?.value as { imageUrl?: unknown } | null | undefined;
    if (typeof value?.imageUrl === 'string' && value.imageUrl.startsWith('https://')) {
      heroImage = value.imageUrl;
    }
  } catch (error) {
    console.error(
      '[routine-builder] hero setting unavailable:',
      String((error as Error)?.message || error).slice(0, 100),
    );
  }

  try {
    await verifyAdmin();
    canGenerateVisual = true;
  } catch {
    canGenerateVisual = false;
  }

  return (
    <RoutineBuilder
      initialHeroImage={heroImage}
      canGenerateVisual={canGenerateVisual}
    />
  );
}

function RoutineBuilderFallback() {
  return (
    <section
      className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
      role="status"
      aria-live="polite"
      aria-label="در حال آماده‌سازی روتین‌ساز"
    >
      <div className="mx-auto max-w-3xl space-y-5 text-center">
        <div className="mx-auto h-3 w-28 animate-pulse rounded-full bg-[#f1dce7]" />
        <div className="mx-auto h-10 w-3/4 max-w-xl animate-pulse rounded-2xl bg-[#f3e9ed]" />
        <div className="mx-auto h-4 w-2/3 max-w-md animate-pulse rounded-full bg-[#f4edef]" />
        <div className="mx-auto mt-10 grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="h-32 animate-pulse rounded-3xl border border-[#f0e5e9] bg-white" />
          <div className="h-32 animate-pulse rounded-3xl border border-[#f0e5e9] bg-white" />
          <div className="h-32 animate-pulse rounded-3xl border border-[#f0e5e9] bg-white" />
        </div>
        <p className="pt-3 text-sm text-[#8f7d86]">در حال آماده‌سازی استودیو زیبایی شما…</p>
      </div>
    </section>
  );
}

export default function RoutineBuilderPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#fcfaf9]">
      <Header />
      <main className="flex-1">
        <Suspense fallback={<RoutineBuilderFallback />}>
          <RoutineBuilderRuntimeContent />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
