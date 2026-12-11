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

export default async function RoutineBuilderPage() {
  let heroImage: string | null = null;
  let canGenerateVisual = false;

  try {
    const [setting] = await db.select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, 'beautyRoutineHero'))
      .limit(1);
    const value = setting?.value as { imageUrl?: unknown } | null | undefined;
    if (typeof value?.imageUrl === 'string' && value.imageUrl.startsWith('https://')) {
      heroImage = value.imageUrl;
    }
  } catch (error) {
    console.error('[routine-builder] hero setting unavailable:', String((error as Error)?.message || error).slice(0, 100));
  }

  try {
    await verifyAdmin();
    canGenerateVisual = true;
  } catch {
    canGenerateVisual = false;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#fcfaf9]">
      <Header />
      <main className="flex-1">
        <RoutineBuilder initialHeroImage={heroImage} canGenerateVisual={canGenerateVisual} />
      </main>
      <Footer />
    </div>
  );
}
