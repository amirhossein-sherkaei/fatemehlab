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
import Image from 'next/image';
import styles from './home-page.module.css';
import { ArrowLeft, ArrowUpLeft, BadgeCheck, PackageCheck, Search, Sparkles, Droplets, Flame, Heart, Wind, Star, Headset, ShieldCheck } from 'lucide-react';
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
import { categories, siteSettings, orderItems, orders } from '@/db/schema';
import { desc, eq, inArray, sql } from 'drizzle-orm';
export const instant = false;

const getCategoryIcon = (slug: string) => {
  const s = slug.toLowerCase();
  if (s.includes('skin') || s.includes('care') || s.includes('پوست')) return Droplets;
  if (s.includes('makeup') || s.includes('آرایش')) return Sparkles;
  if (s.includes('hair') || s.includes('مو')) return Wind;
  if (s.includes('perfume') || s.includes('عطر')) return Flame;
  if (s.includes('body') || s.includes('بدن')) return Heart;
  return Star;
};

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

  const dbCategories = await db.select().from(categories).orderBy(desc(categories.createdAt)).limit(24);
  const categoryCounts = new Map<string, number>();
  for (const product of dbProducts) {
    if (product.categoryId) {
      categoryCounts.set(product.categoryId, (categoryCounts.get(product.categoryId) ?? 0) + 1);
    }
  }
  const categoriesWithProducts = dbCategories
    .map((category) => ({ ...category, productCount: categoryCounts.get(category.id) ?? 0 }))
    .filter((category) => category.productCount > 0)
    .slice(0, 6);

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
      .where(inArray(orders.status, ['paid', 'processing', 'shipped', 'delivered']))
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
  const homeBannerSlides: ManagedBanner[] = Array.isArray(managedBannerConfig?.slides)
    ? managedBannerConfig.slides
        .filter((slide) => slide && slide.active !== false && typeof slide.image === 'string' && typeof slide.id === 'string')
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    : (homeBanners as ManagedBanner[]);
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
  const homepageCategoryImages = new Map<string, string>();
  for (const product of dbProducts) {
    if (!product.categoryId || typeof product.mainImage !== 'string' || homepageCategoryImages.has(product.categoryId)) continue;
    const publicImage = getPublicProductImage(product.mainImage);
    if (publicImage) homepageCategoryImages.set(product.categoryId, publicImage);
  }

  return (
    <div className="min-h-screen flex flex-col relative">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdHomeFaq) }} />
      <Header />
      <main className="flex-1 relative z-10">
<section className={styles.hero} aria-labelledby="fbl-home-hero-title">
          <div className={styles.heroMedia}>
            <picture>
              <source media="(max-width: 680px)" srcSet="/images/homepage/home-hero-mobile.webp" />
              <Image
                src="/images/homepage/home-hero-desktop.webp"
                alt="چیدمان لوکس محصولات آرایشی و مراقبت پوست در فضایی صورتی و گل‌آرایی‌شده"
                fill
                priority
                sizes="100vw"
                className={styles.heroImage}
              />
            </picture>
          </div>
          <div className={styles.heroOverlay} aria-hidden="true" />
          <div className={styles.heroContent}>
            <div className={styles.heroBrandLine} aria-label="Fatemeh Beauty Land">
              <span className={styles.heroBrandMark}>F</span>
              <span>FATEMEH BEAUTY LAND</span>
              <span className={styles.heroBrandRule} aria-hidden="true" />
              <span>BEAUTY / CARE</span>
            </div>
            <p className={styles.heroKicker}>زیبایی، از انتخاب‌های کوچک آغاز می‌شود</p>
            <h1 id="fbl-home-hero-title" className={styles.heroTitle}>
              زیبایی را با <span>حس خوب</span> انتخاب کن.
            </h1>
            <p className={styles.heroDescription}>
              محصولات آرایشی و مراقبتی را با آرامش بررسی کن؛ جزئیات، تصاویر، قیمت و موجودی هر محصول کنار هم قرار گرفته‌اند تا انتخابی آگاهانه‌تر داشته باشی.
            </p>
            <div className={styles.heroActions}>
              <Link href="/products" className={styles.primaryButton}>
                مشاهده محصولات
                <ArrowLeft size={16} aria-hidden="true" />
              </Link>
              <Link href="/about" className={styles.secondaryButton}>
                آشنایی با فروشگاه
              </Link>
            </div>
            <div className={styles.heroProof}>
              <span><BadgeCheck size={15} aria-hidden="true" /> اطلاعات شفاف محصول</span>
              <span><Search size={15} aria-hidden="true" /> بررسی آسان</span>
              <span><PackageCheck size={15} aria-hidden="true" /> پیگیری سفارش</span>
            </div>
          </div>
        </section>

        <div className={styles.content}>
          <section className={styles.trustStrip} aria-label="امکانات خرید از فاطمه بیوتی لند">
            <div className={styles.trustItem}>
              <span className={styles.trustIcon}><BadgeCheck size={20} aria-hidden="true" /></span>
              <span className={styles.trustText}><strong>اطلاعات شفاف کالا</strong><small>مشخصات و تصاویر محصول</small></span>
            </div>
            <div className={styles.trustItem}>
              <span className={styles.trustIcon}><ShieldCheck size={20} aria-hidden="true" /></span>
              <span className={styles.trustText}><strong>پرداخت آنلاین</strong><small>از طریق درگاه پرداخت</small></span>
            </div>
            <div className={styles.trustItem}>
              <span className={styles.trustIcon}><PackageCheck size={20} aria-hidden="true" /></span>
              <span className={styles.trustText}><strong>رهگیری سفارش</strong><small>مشاهده وضعیت خرید</small></span>
            </div>
            <div className={styles.trustItem}>
              <span className={styles.trustIcon}><Headset size={20} aria-hidden="true" /></span>
              <span className={styles.trustText}><strong>پشتیبانی فروشگاه</strong><small>همراهی در مسیر خرید</small></span>
            </div>
          </section>

          {categoriesWithProducts.length > 0 && (
            <section className={styles.section} aria-labelledby="fbl-home-categories-title">
              <div className={styles.sectionHeader}>
                <div className={styles.sectionHeadingCopy}>
                  <span className={styles.eyebrow}>DISCOVER YOUR FAVORITES</span>
                  <h2 id="fbl-home-categories-title" className={styles.sectionTitle}>دنیای زیبایی، با سلیقهٔ تو</h2>
                  <p className={styles.sectionDescription}>از میان دسته‌بندی‌های فروشگاه، مسیر موردعلاقه‌ات را انتخاب کن.</p>
                </div>
                <Link href="/products" className={styles.textLink}>
                  همه دسته‌ها
                  <ArrowUpLeft size={15} aria-hidden="true" />
                </Link>
              </div>
              <div className={styles.categoryGrid}>
                {categoriesWithProducts.map((category, index) => {
                  const Icon = getCategoryIcon(category.slug);
                  const categoryImage = homepageCategoryImages.get(category.id);
                  return (
                    <Link
                      key={category.id}
                      href={`/products?category=${encodeURIComponent(category.slug)}`}
                      className={styles.categoryCard}
                      aria-label={`مشاهده محصولات دسته ${category.name}`}
                    >
                      <span className={styles.categoryImage}>
                        {categoryImage ? (
                          <SafeImage
                            src={categoryImage}
                            alt={`نمونه‌ای از محصولات دسته ${category.name}`}
                            fill
                            sizes="(max-width: 680px) 30vw, (max-width: 1024px) 30vw, 190px"
                          />
                        ) : (
                          <span className={styles.categoryFallback}><Icon size={26} strokeWidth={1.55} aria-hidden="true" /></span>
                        )}
                      </span>
                      <span className={styles.categoryInfo}>
                        <strong>{category.name}</strong>
                        <small>{category.productCount.toLocaleString('fa-IR')} محصول</small>
                      </span>
                      <span className={styles.categoryArrow} aria-hidden="true"><ArrowLeft size={14} /></span>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {homeBannerSlides.length > 0 && (
            <section className={styles.campaignSection} aria-labelledby="fbl-home-campaign-title">
              <div className={styles.sectionHeader}>
                <div className={styles.sectionHeadingCopy}>
                  <span className={styles.eyebrow}>THE LATEST EDIT</span>
                  <h2 id="fbl-home-campaign-title" className={styles.sectionTitle}>پیشنهادهای ویژه فروشگاه</h2>
                  <p className={styles.sectionDescription}>تازه‌ترین بنرها و پیشنهادهای ثبت‌شده در فروشگاه.</p>
                </div>
              </div>
              <div className={styles.campaignFrame}>
                <HomeBannerCarousel slides={homeBannerSlides} interval={homeBannerInterval} autoPlay={homeBannerAutoPlay} />
              </div>
            </section>
          )}

          {homepageDiscountedProducts.length > 0 && (
            <section className={styles.shelfSection} aria-label="محصولات تخفیف‌دار">
              <HomeProductShelf
                eyebrow="SPECIAL OFFERS"
                title="پیشنهادهای تخفیف‌دار"
                description="محصولاتی که قیمت قبلی و قیمت فروش آن‌ها در فروشگاه ثبت شده است."
                products={homepageDiscountedProducts.map(toShelfProduct)}
                variant="sale"
                actionLabel="مشاهده همه تخفیف‌ها"
                actionHref="/products"
              />
            </section>
          )}

          {homepageBestSellerProducts.length > 0 && (
            <section className={styles.shelfSection} aria-label="پرفروش‌های فروشگاه">
              <HomeProductShelf
                eyebrow="CUSTOMER FAVORITES"
                title="محبوب‌های فروشگاه"
                description="محصولاتی که در سفارش‌های پرداخت‌شده و در حال انجام بیشتر انتخاب شده‌اند."
                products={homepageBestSellerProducts.map(toShelfProduct)}
                variant="bestseller"
                actionLabel="مشاهده همه محصولات"
              />
            </section>
          )}

          <section className={styles.editorial} aria-labelledby="fbl-home-editorial-title">
            <div className={styles.editorialMedia}>
              <Image
                src="/images/homepage/home-editorial.webp"
                alt="محصولات مراقبت پوست در کنار گل‌های صورتی و پارچه لطیف"
                fill
                sizes="(max-width: 680px) 100vw, 1320px"
              />
            </div>
            <div className={styles.editorialOverlay} aria-hidden="true" />
            <div className={styles.editorialContent}>
              <span className={styles.eyebrow}>A MOMENT FOR YOURSELF</span>
              <h2 id="fbl-home-editorial-title">مراقبت از خود، از همین‌جا آغاز می‌شود.</h2>
              <p>برای انتخاب محصولات آرایشی و مراقبتی، وقت بگذار؛ جزئیات هر محصول را ببین و آنچه با نیازت هماهنگ است پیدا کن.</p>
              <Link href="/products" className={styles.editorialAction}>
                دیدن محصولات مراقبتی
                <ArrowLeft size={15} aria-hidden="true" />
              </Link>
            </div>
          </section>

          {homepageNewProducts.length > 0 ? (
            <section className={styles.shelfSection} aria-label="تازه‌رسیده‌های فروشگاه">
              <HomeProductShelf
                eyebrow="NEW ARRIVALS"
                title="تازه‌رسیده‌ها"
                description="جدیدترین محصولات منتشرشده در فاطمه بیوتی لند."
                products={homepageNewProducts.map(toShelfProduct)}
                variant="new"
                actionLabel="مشاهده همه محصولات"
              />
            </section>
          ) : (
            <section className={styles.shelfSection}>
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
            <section className={styles.shelfSection} aria-label="محصولات منتخب فروشگاه">
              <HomeProductShelf
                eyebrow="STORE EDIT"
                title="انتخاب فاطمه بیوتی لند"
                description="محصولاتی که در پنل مدیریت به‌عنوان پیشنهاد منتخب مشخص شده‌اند."
                products={homepageFeaturedProducts.map(toShelfProduct)}
                variant="featured"
                actionLabel="مشاهده محصولات منتخب"
              />
            </section>
          )}

          <section className={styles.faqSection} aria-labelledby="fbl-home-faq-title">
            <div className={styles.faqHeader}>
              <span className={styles.eyebrow}>HELP / FAQ</span>
              <h2 id="fbl-home-faq-title" className={styles.sectionTitle}>پاسخ چند سؤال کاربردی</h2>
              <p className={styles.sectionDescription} style={{ marginInline: 'auto' }}>پیش از انتخاب و ثبت سفارش، پاسخ نکته‌های مهم را ببین.</p>
            </div>
            <div className={styles.faqList}>
              <details className={styles.faqItem}>
                <summary>چطور از قیمت و موجودی محصول مطلع شوم؟</summary>
                <div className={styles.faqAnswer}>قیمت و وضعیت موجودی در صفحه اختصاصی محصول نمایش داده می‌شود. اگر قیمت محصول ثبت نشده باشد، امکان افزودن آن به سبد خرید فعال نخواهد بود.</div>
              </details>
              <details className={styles.faqItem}>
                <summary>چطور سفارش خود را ثبت کنم؟</summary>
                <div className={styles.faqAnswer}>محصول دارای قیمت و موجودی را انتخاب کنید، به سبد خرید اضافه کنید و مراحل تسویه‌حساب را تکمیل کنید.</div>
              </details>
              <details className={styles.faqItem}>
                <summary>چطور وضعیت سفارش را پیگیری کنم؟</summary>
                <div className={styles.faqAnswer}>پس از ثبت سفارش، از صفحه رهگیری سفارش و با اطلاعات درخواستی، وضعیت سفارش خود را بررسی کنید.</div>
              </details>
            </div>
            <div className={styles.faqMore}>
              <Link href="/faq" className={styles.textLink}>مشاهده راهنمای خرید <ArrowUpLeft size={15} aria-hidden="true" /></Link>
            </div>
          </section>

          <div className={styles.recentlyViewed}>
            <RecentlyViewed />
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}