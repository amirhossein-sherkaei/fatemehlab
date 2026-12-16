import type { Metadata } from 'next';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  title: 'خرید محصولات آرایشی و مراقبت پوست و مو',
  description: 'در فاطمه بیوتی لند محصولات آرایشی، مراقبت پوست و مو را با بررسی مشخصات، تصاویر، قیمت و موجودی انتخاب کنید و سفارش خود را آنلاین ثبت کنید.',
  openGraph: {
    title: 'خرید محصولات آرایشی و مراقبت پوست و مو | فاطمه بیوتی لند',
    description: 'مشاهده و مقایسه محصولات آرایشی و مراقبتی همراه با مشخصات، قیمت و وضعیت موجودی.',
    type: 'website',
    url: '/',
    siteName: 'فاطمه بیوتی لند',
    locale: 'fa_IR',
  },
  twitter: { card: 'summary_large_image' },
};
import Link from 'next/link';
import styles from './home-page.module.css';
import { ArrowLeft, ArrowUpLeft, BadgeCheck, BookOpenText, PackageCheck, Search, Sparkles, Droplets, Wind, Leaf, type LucideIcon } from 'lucide-react';
import Header from '@/components/storefront/Header';
import HomeBannerCarousel from '@/components/storefront/HomeBannerCarousel';
import homeBanners from '@/data/home-banners.json';
import Footer from '@/components/storefront/Footer';
import RecentlyViewed from '@/components/storefront/RecentlyViewed';
import HomeProductShelf from '@/components/storefront/HomeProductShelf';
import SafeImage from '@/components/product/SafeImage';
import { getCachedPublishedProducts } from '@/lib/products';
import { getPublicProductDescription, getPublicProductImage } from '@/lib/product-content';
import { db } from '@/lib/db';
import { siteSettings, orderItems, orders } from '@/db/schema';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { HOMEPAGE_COLLECTIONS } from '@/lib/homepage-collections';
export const instant = false;

const jsonLdHomeFaq = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    { "@type": "Question", name: "چطور از قیمت و موجودی محصول مطلع شوم؟", acceptedAnswer: { "@type": "Answer", text: "قیمت و وضعیت موجودی در صفحه اختصاصی محصول نمایش داده می‌شود." } },
    { "@type": "Question", name: "چطور سفارش خود را ثبت کنم؟", acceptedAnswer: { "@type": "Answer", text: "محصول را انتخاب کنید، به سبد خرید اضافه کنید و مراحل تسویه‌حساب را تکمیل کنید." } },
    { "@type": "Question", name: "چطور وضعیت سفارش را پیگیری کنم؟", acceptedAnswer: { "@type": "Answer", text: "از صفحه رهگیری سفارش و با اطلاعات درخواستی، وضعیت سفارش خود را بررسی کنید." } }
  ]
};

export default async function Home() {
  const dbProducts = await getCachedPublishedProducts();
  const newProducts = dbProducts.filter((product) => product.price > 0).slice(0, 8);
  const featuredProducts = dbProducts.filter((product) => product.isFeatured && product.price > 0).slice(0, 8);
  const discountedProducts = dbProducts
    .filter((product) =>
      product.price > 0 &&
      product.stock > 0 &&
      typeof product.compareAtPrice === 'number' &&
      product.compareAtPrice > product.price
    )
    .sort((a, b) => {
      const aDiscount = (a.compareAtPrice! - a.price) / a.compareAtPrice!;
      const bDiscount = (b.compareAtPrice! - b.price) / b.compareAtPrice!;
      return bDiscount - aDiscount;
    })
    .slice(0, 8);

  // Collections are derived from real published products, not categoryId. Existing rows currently
  // have null categoryId, so this creates useful, truthful navigation without touching the database.
  const homepageCollections = HOMEPAGE_COLLECTIONS.map((collection) => {
    const collectionProducts = dbProducts.filter((product) =>
      product.price > 0 && collection.slugs.some((slug) => slug === product.slug)
    );
    const representative = collectionProducts.find((product) => product.stock > 0 && product.mainImage)
      ?? collectionProducts.find((product) => product.mainImage)
      ?? collectionProducts[0];
    return { ...collection, products: collectionProducts, representative };
  }).filter((collection) => collection.products.length > 0 && Boolean(collection.representative));
  const visibleProductCount = dbProducts.filter((product) => product.price > 0).length;

  // رتبه‌بندی پرفروش‌ها فقط بر اساس سفارش‌هایی که پرداختشان تأیید شده است.
  let bestSellerRows: Array<{ productId: string; totalSold: number }> = [];
  try {
    bestSellerRows = await db
      .select({
        productId: orderItems.productId,
        totalSold: sql<number>`coalesce(sum(${orderItems.quantity}), 0)`.mapWith(Number),
      })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .where(inArray(orders.status, ['paid', 'processing', 'delivered']))
      .groupBy(orderItems.productId)
      .orderBy(desc(sql`sum(${orderItems.quantity})`))
      .limit(12);
  } catch (error) {
    console.error('[homepage] Unable to calculate best sellers:', error);
  }

  const publishedProductsById = new Map<string, (typeof dbProducts)[number]>(
    dbProducts.map((product) => [product.id, product] as const)
  );
  const bestSellerProducts = bestSellerRows
    .map((row) => publishedProductsById.get(row.productId))
    .filter((product): product is (typeof dbProducts)[number] =>
      Boolean(product && product.price > 0 && product.stock > 0)
    )
    .slice(0, 8);

  const toShelfProduct = (product: (typeof dbProducts)[number]) => ({
    id: product.id,
    slug: product.slug,
    name: product.name,
    brand: product.brand,
    description: getPublicProductDescription(product.description),
    price: product.price,
    compareAtPrice: product.compareAtPrice,
    stock: product.stock,
    mainImage: getPublicProductImage(product.mainImage),
    hasVariants: product.hasVariants,
  });
  const homeBannerSetting = await db.select({ value: siteSettings.value })
    .from(siteSettings)
    .where(eq(siteSettings.key, 'homeBannerConfig'))
    .limit(1)
    .then((rows) => rows[0]);
  type ManagedBanner = { id: string; image: string; mobileImage?: string; alt: string; href?: string; active?: boolean; order?: number; objectPosition?: string };
  type ManagedBannerConfig = { slides?: ManagedBanner[]; autoPlay?: boolean; intervalMs?: number };
  const managedBannerConfig = homeBannerSetting?.value as ManagedBannerConfig | null | undefined;
  const bannerCollectionTargets = HOMEPAGE_COLLECTIONS.map((collection) => `/products?collection=${collection.key}`);
  const rawHomeBannerSlides: ManagedBanner[] = Array.isArray(managedBannerConfig?.slides)
    ? managedBannerConfig.slides
        .filter((slide) => slide && slide.active !== false && typeof slide.image === 'string' && typeof slide.id === 'string')
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    : (homeBanners as ManagedBanner[]);
  const homeBannerSlides: ManagedBanner[] = rawHomeBannerSlides.map((slide, index) => {
    const configuredHref = typeof slide.href === 'string' ? slide.href.trim() : '';
    const hasSpecificDestination = configuredHref !== '' && configuredHref !== '/products' && configuredHref !== '/products/';
    return {
      ...slide,
      href: hasSpecificDestination ? configuredHref : bannerCollectionTargets[index % bannerCollectionTargets.length],
    };
  });
  const homeBannerInterval = typeof managedBannerConfig?.intervalMs === 'number' ? managedBannerConfig.intervalMs : 5600;
  const homeBannerAutoPlay = managedBannerConfig?.autoPlay !== false;
  // هر محصول فقط در یک ویترین صفحه اصلی نمایش داده شود.
  // اولویت نمایش: تخفیف‌دار، پرفروش، تازه‌رسیده و سپس منتخب فروشگاه.
  const usedHomepageProductIds = new Set<string>();
  const takeUniqueHomepageProducts = (products: typeof dbProducts) => {
    const selected = products
      .filter((product) => !usedHomepageProductIds.has(product.id))
      .slice(0, 8);
    for (const product of selected) usedHomepageProductIds.add(product.id);
    return selected;
  };
  const homepageDiscountedProducts = takeUniqueHomepageProducts(discountedProducts);
  const homepageBestSellerProducts = takeUniqueHomepageProducts(bestSellerProducts);
  const homepageNewProducts = takeUniqueHomepageProducts(newProducts);
  const homepageFeaturedProducts = takeUniqueHomepageProducts(featuredProducts);

  return (
    <div className={`${styles.page} min-h-screen flex flex-col relative`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdHomeFaq) }} />
      <Header />
      <main className={`${styles.main} flex-1 relative z-10`}>

        <section className={styles.signatureHero} aria-labelledby="fbl-signature-title">
          <div className={styles.signatureHeroContent}>
            <span className={styles.signatureEyebrow}><i aria-hidden="true" /> FATEMEH BEAUTY LAND / BEAUTY & CARE</span>
            <h1 id="fbl-signature-title">زیبایی، در انتخاب آگاهانه معنا پیدا می‌کند.</h1>
            <p>از مراقبت مو و پوست تا آرایش صورت؛ محصولات منتشرشده را همراه با تصویر، مشخصات، قیمت و موجودی بررسی کنید.</p>
            <div className={styles.signatureActions}>
              <Link href="/products" className={styles.signaturePrimary}>مشاهده همه محصولات <ArrowLeft size={17} aria-hidden="true" /></Link>
              <Link href="/faq" className={styles.signatureSecondary}>راهنمای خرید <ArrowUpLeft size={16} aria-hidden="true" /></Link>
            </div>
            <div className={styles.signatureMeta}>
              <span><PackageCheck size={15} aria-hidden="true" /> {visibleProductCount.toLocaleString('fa-IR')} محصول منتشرشده</span>
              <span><BadgeCheck size={15} aria-hidden="true" /> مشخصات و قیمت ثبت‌شده</span>
            </div>
          </div>
          <div className={styles.signatureStamp} aria-hidden="true"><Sparkles size={19} /><span>CARE</span><b>BEAUTY</b><span>YOU</span></div>
        </section>

        {homepageCollections.length > 0 && (
          <section className={styles.collectionSection} aria-labelledby="fbl-collection-title">
            <div className={styles.sectionHeading}>
              <div>
                <span className={styles.sectionEyebrow}>SHOP BY ROUTINE</span>
                <h2 id="fbl-collection-title">از کدام بخش شروع کنیم؟</h2>
                <p>هر مجموعه فقط محصولاتی را نشان می‌دهد که همین حالا در فروشگاه منتشر شده‌اند.</p>
              </div>
              <Link href="/products" className={styles.sectionAll}>همه محصولات <ArrowLeft size={15} aria-hidden="true" /></Link>
            </div>
            <div className={styles.collectionGrid}>
              {homepageCollections.map((collection, index) => {
                const Icon: LucideIcon = collection.icon === 'hair'
                  ? Wind
                  : collection.icon === 'skin'
                    ? Droplets
                    : collection.icon === 'cleansing'
                      ? Leaf
                      : Sparkles;
                const representative = collection.representative!;
                return (
                  <Link key={collection.key} href={`/products?collection=${collection.key}`} className={styles.collectionCard}>
                    <div className={styles.collectionCopy}>
                      <span className={styles.collectionIndex}>{String(index + 1).padStart(2, '0')} / {collection.eyebrow}</span>
                      <span className={styles.collectionIcon}><Icon size={20} strokeWidth={1.7} aria-hidden="true" /></span>
                      <strong>{collection.label}</strong>
                      <small>{collection.description}</small>
                      <span className={styles.collectionCount}>{collection.products.length.toLocaleString('fa-IR')} محصول <ArrowLeft size={13} aria-hidden="true" /></span>
                    </div>
                    <span className={styles.collectionVisual}>
                      <SafeImage
                        src={getPublicProductImage(representative.mainImage)}
                        alt={representative.name}
                        fill
                        sizes="(max-width: 680px) 42vw, 22vw"
                      />
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <section className="container-custom">
          <div className={styles.trustGrid} aria-label="راهنمای خدمات فروشگاه">
            <Link href="/faq" className={styles.trustLink}><span><BookOpenText size={18} /></span><b>راهنمای خرید</b><small>پاسخ پرسش‌های شما</small></Link>
            <Link href="/policies/shipping" className={styles.trustLink}><span><PackageCheck size={18} /></span><b>روش‌های ارسال</b><small>اطلاعات ارسال سفارش</small></Link>
            <Link href="/policies/returns" className={styles.trustLink}><span><BadgeCheck size={18} /></span><b>شرایط مرجوعی</b><small>قوانین بازگشت کالا</small></Link>
            <Link href="/track" className={styles.trustLink}><span><Search size={18} /></span><b>پیگیری سفارش</b><small>وضعیت سفارش ثبت‌شده</small></Link>
          </div>
        </section>

        {homeBannerSlides.length > 0 && (
          <section className={styles.adminCampaign} aria-labelledby="fbl-admin-campaign-title">
            <div className={styles.sectionHeading}>
              <div>
                <span className={styles.sectionEyebrow}>FROM THE STORE</span>
                <h2 id="fbl-admin-campaign-title">پیشنهادهای فروشگاه</h2>
                <p>بنرهای فعال مدیریت فروشگاه؛ مقصد اختصاصی یا مجموعه مرتبط هر پیشنهاد را باز می‌کنند.</p>
              </div>
            </div>
            <HomeBannerCarousel slides={homeBannerSlides} interval={homeBannerInterval} autoPlay={homeBannerAutoPlay} />
          </section>
        )}


        {homepageDiscountedProducts.length > 0 && (
          <HomeProductShelf
            eyebrow="SPECIAL OFFERS"
            title="پیشنهادهای تخفیف‌دار"
            description="محصولاتی که قیمت قبلی و قیمت فروش آن‌ها در فروشگاه ثبت شده است."
            products={homepageDiscountedProducts.map(toShelfProduct)}
            variant="sale"
            actionLabel="مشاهده همه تخفیف‌ها"
            actionHref="/products?offers=1"
          />
        )}

        {homepageBestSellerProducts.length > 0 && (
          <HomeProductShelf
            eyebrow="CUSTOMER FAVORITES"
            title="پرفروش‌های فروشگاه"
            description="مرتب‌شده بر اساس تعداد اقلام سفارش‌های با پرداخت تأییدشده در فروشگاه."
            products={homepageBestSellerProducts.map(toShelfProduct)}
            variant="bestseller"
            actionLabel="مشاهده پرفروش‌ها"
            actionHref="/products?sort=bestselling"
          />
        )}

        {homepageNewProducts.length > 0 ? (
          <HomeProductShelf
            eyebrow="NEW ARRIVALS"
            title="تازه‌رسیده‌ها"
            description="جدیدترین محصولات منتشرشده در فاطمه بیوتی لند."
            products={homepageNewProducts.map(toShelfProduct)}
            variant="new"
            actionLabel="مشاهده تازه‌رسیده‌ها"
            actionHref="/products?sort=newest"
          />
        ) : (
          <section className="container-custom fl-section">
            <div className="fl-empty-state">
              <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[#fff0f7] text-[#c61d70]">
                <PackageCheck size={22} />
              </div>
              <h2 className="text-sm font-bold text-[#28242b]">محصولی برای نمایش ثبت نشده است</h2>
              <p className="mt-2 text-xs text-[#77717b]">پس از انتشار محصولات قیمت‌گذاری‌شده از پنل مدیریت، آن‌ها در این بخش نمایش داده می‌شوند.</p>
            </div>
          </section>
        )}

        {homepageFeaturedProducts.length > 0 && (
          <HomeProductShelf
            eyebrow="STORE EDIT"
            title="انتخاب فاطمه بیوتی لند"
            description="محصولاتی که در پنل مدیریت به‌عنوان پیشنهاد منتخب مشخص شده‌اند."
            products={homepageFeaturedProducts.map(toShelfProduct)}
            variant="featured"
            actionLabel="مشاهده محصولات منتخب"
            actionHref="/products?featured=1"
          />
        )}
        <section className="container-custom pb-10">
          <div className="fl-editorial-panel bg-white/60 backdrop-blur-md">
            <div className="fl-editorial-visual" aria-hidden="true" />
            <div className="fl-editorial-copy">
              <span className="fl-section-kicker">A BETTER WAY TO CHOOSE</span>
              <h2>قبل از انتخاب، جزئیات را ببینید.</h2>
              <p>نام محصول، توضیحات ثبت‌شده، تصاویر، مشخصات و وضعیت موجودی را در یک صفحه بررسی کنید. فاطمه بیوتی لند تلاش می‌کند مسیر آشنایی با محصول و ثبت سفارش را روشن و قابل فهم نگه دارد.</p>
              <Link href="/faq" className="btn-primary mt-5 w-fit">راهنمای انتخاب و خرید <ArrowLeft size={15} /></Link>
            </div>
          </div>
        </section>

        <section className="container-custom fl-section pt-8">
          <div className="max-w-3xl mx-auto">
            <div className="mb-5 text-center">
              <span className="fl-section-kicker">HELP / FAQ</span>
              <h2 className="fl-section-title">پاسخ چند سؤال کاربردی</h2>
            </div>
            <div className="fl-faq-list">
              <details className="fl-faq-item bg-white/60 backdrop-blur-md"><summary>چطور از قیمت و موجودی محصول مطلع شوم؟</summary><div className="fl-faq-answer">قیمت و وضعیت موجودی در صفحه اختصاصی محصول نمایش داده می‌شود. اگر قیمت محصول ثبت نشده باشد، امکان افزودن آن به سبد خرید فعال نخواهد بود.</div></details>
              <details className="fl-faq-item bg-white/60 backdrop-blur-md"><summary>چطور سفارش خود را ثبت کنم؟</summary><div className="fl-faq-answer">محصول دارای قیمت و موجودی را انتخاب کنید، به سبد خرید اضافه کنید و مراحل تسویه‌حساب را تکمیل کنید.</div></details>
              <details className="fl-faq-item bg-white/60 backdrop-blur-md"><summary>چطور وضعیت سفارش را پیگیری کنم؟</summary><div className="fl-faq-answer">پس از ثبت سفارش، از صفحه رهگیری سفارش و با اطلاعات درخواستی، وضعیت سفارش خود را بررسی کنید.</div></details>
            </div>
            <div className="mt-5 text-center"><Link href="/faq" className="fl-text-link">مشاهده راهنمای خرید <ArrowUpLeft size={15} /></Link></div>
          </div>
        </section>

        <RecentlyViewed />

      </main>
      <Footer />
    </div>
  );
}