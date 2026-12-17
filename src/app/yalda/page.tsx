import { Suspense } from 'react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { products, productVariants, siteSettings } from '@/db/schema';
import { formatToman } from '@/lib/currency';
import { normalizeYaldaCampaignPage } from '@/lib/yalda-campaign';
import styles from './page.module.css';


export const metadata: Metadata = {
  title: 'جشن یلدای فاطمه بیوتی لند',
  description: 'انتخاب‌های زیبایی و مراقبت پوست و مو برای بلندترین شب سال.',
  openGraph: {
    title: 'جشن یلدای فاطمه بیوتی لند',
    description: 'شب یلدا، به وقت زیبایی و حال خوب.',
    images: ['/images/seasonal/yalda-night-still-life.svg'],
  },
};

type ProductCardData = {
  id: string;
  slug: string;
  name: string;
  brand: string | null;
  description: string | null;
  price: number;
  image: string | null;
  featured: boolean;
};

async function YaldaCampaignContent() {
  const [pageSetting, enabledSetting] = await Promise.all([
    db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, 'yaldaCampaignPage')).limit(1),
    db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, 'yaldaCampaignPageEnabled')).limit(1),
  ]);

  if (enabledSetting[0] && enabledSetting[0].value === false) notFound();
  const copy = normalizeYaldaCampaignPage(pageSetting[0]?.value);

  const catalog = await db.select({
    id: products.id,
    slug: products.slug,
    name: products.name,
    brand: products.brand,
    description: products.description,
    price: products.price,
    stock: products.stock,
    hasVariants: products.hasVariants,
    mainImage: products.mainImage,
    isFeatured: products.isFeatured,
    createdAt: products.createdAt,
  })
    .from(products)
    .where(eq(products.status, 'published'))
    .orderBy(desc(products.isFeatured), desc(products.createdAt))
    .limit(36);

  const productIds = catalog.map((product) => product.id);
  const variants = productIds.length
    ? await db.select({
        productId: productVariants.productId,
        price: productVariants.price,
        stock: productVariants.stock,
        image: productVariants.image,
        isActive: productVariants.isActive,
      }).from(productVariants).where(inArray(productVariants.productId, productIds))
    : [];

  const variantsByProduct = new Map<string, typeof variants>();
  for (const variant of variants) {
    const current = variantsByProduct.get(variant.productId) || [];
    current.push(variant);
    variantsByProduct.set(variant.productId, current);
  }

  const cards: ProductCardData[] = catalog.flatMap((product) => {
    if (product.hasVariants) {
      const active = (variantsByProduct.get(product.id) || [])
        .filter((variant) => variant.isActive && variant.price > 0 && variant.stock > 0)
        .sort((a, b) => a.price - b.price);
      if (!active.length) return [];
      return [{
        id: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        description: product.description,
        price: active[0].price,
        image: product.mainImage || active.find((variant) => variant.image)?.image || null,
        featured: product.isFeatured,
      }];
    }
    if (product.price <= 0 || product.stock <= 0) return [];
    return [{
      id: product.id,
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      description: product.description,
      price: product.price,
      image: product.mainImage,
      featured: product.isFeatured,
    }];
  }).slice(0, 8);

  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroGlow} aria-hidden="true" />
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}><span /> {copy.eyebrow}</span>
          <p className={styles.brandLine}>{copy.subtitle}</p>
          <h1>{copy.title}</h1>
          <p className={styles.description}>{copy.description}</p>
          <div className={styles.heroActions}>
            <a href="#yalda-products" className={styles.primaryAction}>{copy.ctaLabel}<span aria-hidden="true">←</span></a>
            <Link href="/products" className={styles.secondaryAction}>همهٔ محصولات فروشگاه</Link>
          </div>
          <div className={styles.heroFootnote}><span /> حال خوب، از انتخاب‌های کوچک شروع می‌شود.</div>
        </div>
        <div className={styles.heroArtwork} aria-hidden="true">
          <Image src="/images/seasonal/yalda-night-still-life.svg" alt="" fill priority sizes="(max-width: 760px) 90vw, 48vw" className={styles.heroImage} />
        </div>
        <div className={styles.heroBottom} aria-hidden="true">
          <span>یلدا ۱۴۰۵</span><i /><span>قصه، انار، زیبایی</span><i /><span>FATEMEH BEAUTY LAND</span>
        </div>
      </section>

      <section className={styles.introStrip} aria-label="ویژگی‌های خرید">
        <div><b>۰۱</b><span><strong>انتخاب آگاهانه</strong><small>مشاهدهٔ مشخصات و قیمت هر محصول</small></span></div>
        <div><b>۰۲</b><span><strong>موجودی واقعی</strong><small>نمایش کالاهای قابل سفارش</small></span></div>
        <div><b>۰۳</b><span><strong>خرید از فروشگاه</strong><small>ثبت سفارش در مسیر امن فروشگاه</small></span></div>
      </section>

      <section className={styles.story} aria-labelledby="yalda-story-title">
        <div className={styles.storyMark} aria-hidden="true">✦</div>
        <div>
          <span className={styles.sectionKicker}>A NIGHT TO REMEMBER</span>
          <h2 id="yalda-story-title">بلندترین شب سال، برای لحظه‌های قشنگ‌تر</h2>
          <p>از رنگ سرخ انار تا عطر قصه‌های قدیمی؛ یلدا یادمان می‌آورد که زیبایی در توجه به خودمان و کسانی است که دوستشان داریم.</p>
        </div>
        <div className={styles.storySeal} aria-hidden="true"><span>YALDA</span><strong>۱۴۰۵</strong><small>شبِ انار</small></div>
      </section>

      <section id="yalda-products" className={styles.productsSection}>
        <div className={styles.sectionHead}>
          <div><span className={styles.sectionKicker}>THE YALDA EDIT</span><h2>انتخاب‌های زیبایی برای شب یلدا</h2><p>محصولات منتشرشده و دارای موجودی را ببین؛ جزئیات و قیمت نهایی در صفحهٔ هر محصول در دسترس است.</p></div>
          <Link href="/products" className={styles.allProducts}>همهٔ محصولات <span aria-hidden="true">←</span></Link>
        </div>
        {cards.length > 0 ? (
          <div className={styles.productGrid}>
            {cards.map((product, index) => (
              <article key={product.id} className={styles.productCard}>
                <Link href={'/products/' + product.slug} className={styles.productImage}>
                  {product.image ? <Image src={product.image} alt={product.name} fill sizes="(max-width: 640px) 46vw, (max-width: 1000px) 30vw, 250px" /> : <span className={styles.imageFallback}>FBL</span>}
                  <span className={styles.productIndex}>{String(index + 1).padStart(2, '0')}</span>
                </Link>
                <div className={styles.productInfo}>
                  <span className={styles.productBrand}>{product.brand || 'FATEMEH BEAUTY LAND'}</span>
                  <h3><Link href={'/products/' + product.slug}>{product.name}</Link></h3>
                  <p>{product.description?.replace(/[#*\n]/g, ' ').slice(0, 92) || 'برای مشاهدهٔ مشخصات و جزئیات بیشتر، صفحهٔ محصول را ببینید.'}</p>
                  <div className={styles.productBottom}><strong>{formatToman(product.price)}</strong><Link href={'/products/' + product.slug} aria-label={'مشاهده ' + product.name}>مشاهده <span aria-hidden="true">←</span></Link></div>
                </div>
                {product.featured && <span className={styles.featuredTag}>منتخب فروشگاه</span>}
              </article>
            ))}
          </div>
        ) : (
          <div className={styles.emptyProducts}><span>✦</span><strong>انتخاب‌های تازه در راه‌اند</strong><p>فعلاً محصول قابل سفارش برای نمایش در این مجموعه وجود ندارد. همهٔ محصولات فروشگاه را ببین.</p><Link href="/products">رفتن به فروشگاه</Link></div>
        )}
      </section>

      <section className={styles.closing}>
        <div className={styles.closingArt} aria-hidden="true" />
        <div><span className={styles.sectionKicker}>A LITTLE GIFT OF CARE</span><h2>امشب، کمی بیشتر به خودت برس.</h2><p>برای دیدن دنیای محصولات آرایشی و مراقبت پوست و مو، به فروشگاه سر بزن.</p></div>
        <Link href="/products">ورود به فروشگاه <span aria-hidden="true">←</span></Link>
      </section>
      <p className={styles.signature}>جشن یلدای فاطمه بیوتی لند <span>·</span> برای شب‌هایی که به یاد می‌مانند</p>
    </main>
  );
}
function YaldaCampaignLoading() {
  return (
    <main className={styles.page}>
      <section className="flex min-h-[70vh] items-center justify-center px-5 text-center" role="status" aria-live="polite">
        <div className="rounded-[28px] border border-[#e7d8d0] bg-white/85 px-8 py-10 shadow-sm">
          <span aria-hidden="true" className="mx-auto mb-4 block h-8 w-8 animate-spin rounded-full border-2 border-[#b72e49] border-t-transparent" />
          <p className="text-sm font-bold text-[#5b3b38]">در حال آماده‌سازی جشن یلدا...</p>
        </div>
      </section>
    </main>
  );
}

export default function YaldaCampaignPage() {
  return (
    <Suspense fallback={<YaldaCampaignLoading />}>
      <YaldaCampaignContent />
    </Suspense>
  );
}