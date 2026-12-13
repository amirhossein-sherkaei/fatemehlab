import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { and, eq, ne, inArray, sql, desc } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import {
  ChevronLeft,
  ShieldCheck,
  Sparkles,
  Droplets,
  Package,
  CheckCircle2,
  Truck,
  RotateCcw,
  ArrowUpLeft,
  Leaf,
  Maximize2,
  BadgeCheck,
  Star,
} from 'lucide-react';
import { db } from '@/lib/db';
import { products, productVariants, orderItems, orders, reviews } from '@/db/schema';
import { formatToman } from '@/lib/currency';
import { getPlainProductText, getPublicProductDescription, getPublicProductImage } from '@/lib/product-content';
import { buildProductMediaCollection } from '@/lib/product-media';
import ProductRichText from '@/components/product/ProductRichText';
import Header from '@/components/storefront/Header';
import Footer from '@/components/storefront/Footer';
import AddToCartButton from './add-to-cart';
import ProductGallery from '@/components/product/ProductGallery';
import ProductComparison from '@/components/product/ProductComparison';
import ProductSectionNav from '@/components/product/ProductSectionNav';
import StockNotifyButton from '@/components/product/StockNotifyButton';
import WishlistButton from '@/components/storefront/WishlistButton';
import ProductReviews from '@/components/storefront/ProductReviews';
import FrequentlyBoughtTogether from '@/components/product/FrequentlyBoughtTogether';
import ShareButton from '@/components/storefront/ShareButton';
import RecentlyViewedTracker from '@/components/storefront/RecentlyViewedTracker';
import { ProductVariantMobilePurchaseBar, ProductVariantProvider, ProductVariantPurchasePanel } from '@/components/product/ProductVariantPurchase';

function safeJsonLd(value: unknown) {
  return (JSON.stringify(value) ?? 'null').replace(/</g, '\\u003c');
}


type PublicComparisonSpecification = { key: string; value: string };

function normalizeComparisonKey(value: string) {
  return value.trim().replace(/[\u064A\u0649]/g, 'ی').replace(/\u0643/g, 'ک').replace(/\s+/g, ' ').toLocaleLowerCase('fa-IR');
}

function toPublicComparisonSpecifications(value: unknown): PublicComparisonSpecification[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const record = item as Record<string, unknown>;
    const key = typeof record.key === 'string' ? record.key.trim() : '';
    const rawValue = record.value;
    const text = typeof rawValue === 'string' || typeof rawValue === 'number' ? String(rawValue).trim() : '';
    return key && text ? [{ key, value: text }] : [];
  });
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [product] = await db.select().from(products).where(and(eq(products.slug, slug), eq(products.status, 'published'))).limit(1);
  if (!product) return { title: 'محصول یافت نشد', robots: { index: false, follow: false } };

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://fatemehbeautyland.ir';
  const productUrl = `${baseUrl}/products/${product.slug}`;
  const title = product.name;
  const description = getPlainProductText(getPublicProductDescription(product.description)) || `اطلاعات و قیمت ${product.name} در فاطمه بیوتی لند.`;
  const metadataMedia = buildProductMediaCollection({
    mainImage: getPublicProductImage(product.mainImage),
    gallery: Array.isArray(product.gallery) ? product.gallery.map((item) => getPublicProductImage(item)) : [],
  });
  const image = metadataMedia.primaryImage;

  return {
    title,
    description,
    alternates: { canonical: productUrl },
    openGraph: {
      title,
      description,
      url: productUrl,
      siteName: 'فاطمه بیوتی لند',
      locale: 'fa_IR',
      type: 'website',
      ...(image ? { images: [{ url: image, width: 800, height: 800, alt: product.name }] } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
  };
}

export const instant = false;

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [product] = await db.select().from(products).where(eq(products.slug, slug)).limit(1);

  if (!product || product.status !== 'published') notFound();
  const activeProductVariants = await db.select().from(productVariants)
    .where(and(eq(productVariants.productId, product.id), eq(productVariants.isActive, true)))
    .orderBy(productVariants.sortOrder);

  // Aggregate only approved reviews in PostgreSQL; never expose pending moderation data.
  const [approvedRatingStats] = await db.select({
    total: sql<number>`count(*)::int`,
    average: sql<number | string | null>`avg(${reviews.rating})`,
  }).from(reviews).where(and(
    eq(reviews.productId, product.id),
    eq(reviews.status, 'approved'),
  ));
  const reviewCount = Number(approvedRatingStats?.total ?? 0);
  const averageRating = reviewCount > 0 ? Number(approvedRatingStats?.average ?? 0) : 0;

  const hasVariants = Boolean(product.hasVariants || activeProductVariants.length > 0);
  const hasAvailableVariant = activeProductVariants.some((variant) => variant.price > 0 && variant.stock > 0);
  const isPriced = product.price > 0;
  const isAvailable = product.stock > 0 && isPriced;
  const hasDiscount = isPriced && typeof product.compareAtPrice === 'number' && product.compareAtPrice > product.price;
  const discountPercent = hasDiscount && product.compareAtPrice
    ? Math.round(((product.compareAtPrice - product.price) / product.compareAtPrice) * 100)
    : 0;
  const savingsAmount = hasDiscount && product.compareAtPrice
    ? product.compareAtPrice - product.price
    : 0;
  const publicDescription = getPublicProductDescription(product.description);
  const publicDescriptionText = getPlainProductText(publicDescription);
  const descriptionLength = publicDescriptionText.length;
  const descriptionWordBreak = publicDescriptionText ? publicDescriptionText.lastIndexOf(' ', 190) : -1;
  const descriptionCutAt = descriptionLength > 210
    ? (descriptionWordBreak > 135 ? descriptionWordBreak : 175)
    : descriptionLength;
  const descriptionPreview = publicDescriptionText ? publicDescriptionText.slice(0, descriptionCutAt).trim() : '';
  const descriptionRemainder = publicDescriptionText ? publicDescriptionText.slice(descriptionCutAt).trim() : '';
  const productMedia = buildProductMediaCollection({
    mainImage: getPublicProductImage(product.mainImage),
    gallery: Array.isArray(product.gallery) ? product.gallery.map((image) => getPublicProductImage(image)) : [],
    variantImages: activeProductVariants.map((variant) => getPublicProductImage(variant.image)),
  });
  const publicMainImage = productMedia.primaryImage;
  const publicGallery = productMedia.galleryImages;
  const publicVariantImages = productMedia.variantImages;
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://fatemehbeautyland.ir';
  const productImages = productMedia.images;

  const jsonLdProduct = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    image: productImages,
    description: publicDescriptionText || product.name,
    sku: product.sku || product.id,
    brand: { '@type': 'Brand', name: product.brand || 'فاطمه بیوتی لند' },
    aggregateRating: reviewCount > 0 ? {
      '@type': 'AggregateRating',
      ratingValue: Number(averageRating.toFixed(1)),
      reviewCount,
      bestRating: 5,
      worstRating: 1,
    } : undefined,
    offers: activeProductVariants.length > 0 ? {
      '@type': 'AggregateOffer',
      url: `${baseUrl}/products/${product.slug}`,
      priceCurrency: 'IRR',
      lowPrice: Math.min(...activeProductVariants.map((variant) => variant.price)),
      highPrice: Math.max(...activeProductVariants.map((variant) => variant.price)),
      offerCount: activeProductVariants.length,
      offers: activeProductVariants.map((variant) => ({
        '@type': 'Offer',
        url: `${baseUrl}/products/${product.slug}`,
        priceCurrency: 'IRR',
        price: variant.price,
        sku: variant.sku || undefined,
        availability: variant.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      })),
      seller: { '@type': 'Organization', name: 'فاطمه بیوتی لند' },
    } : hasVariants ? undefined : isPriced ? {
      '@type': 'Offer',
      url: `${baseUrl}/products/${product.slug}`,
      priceCurrency: 'IRR',
      price: product.price,
      availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: { '@type': 'Organization', name: 'فاطمه بیوتی لند' },
    } : undefined,
  };

  const jsonLdBreadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'خانه', item: baseUrl },
      { '@type': 'ListItem', position: 2, name: 'محصولات', item: `${baseUrl}/products` },
      { '@type': 'ListItem', position: 3, name: product.name, item: `${baseUrl}/products/${product.slug}` },
    ],
  };

  // Build a bounded discovery pool, then rank by real product attributes.
  // Products with no meaningful relationship are intentionally not presented as related.
  const relatedProductPool = await db.select().from(products)
    .where(and(eq(products.status, 'published'), ne(products.id, product.id)))
    .orderBy(desc(products.updatedAt), desc(products.createdAt))
    .limit(60);
  const currentSpecificationKeys = new Set(
    toPublicComparisonSpecifications(product.specifications)
      .map((item) => normalizeComparisonKey(item.key)),
  );
  const normalizedBrand = normalizeComparisonKey(product.brand || '');
  const normalizedSkinType = normalizeComparisonKey(product.skinType || '');
  const relatedProducts = relatedProductPool
    .map((candidate) => {
      let relevance = 0;
      if (product.categoryId && candidate.categoryId === product.categoryId) relevance += 100;
      if (normalizedBrand && normalizeComparisonKey(candidate.brand || '') === normalizedBrand) relevance += 28;
      if (normalizedSkinType && normalizeComparisonKey(candidate.skinType || '') === normalizedSkinType) relevance += 22;
      const candidateKeys = toPublicComparisonSpecifications(candidate.specifications)
        .map((item) => normalizeComparisonKey(item.key));
      const sharedKeys = candidateKeys.filter((key) => currentSpecificationKeys.has(key)).length;
      relevance += Math.min(sharedKeys, 6) * 5;
      return { product: candidate, relevance, sharedKeys };
    })
    .filter((entry) => entry.relevance > 0)
    .sort((left, right) => right.relevance - left.relevance
      || right.sharedKeys - left.sharedKeys
      || Number(right.product.isFeatured) - Number(left.product.isFeatured)
      || right.product.updatedAt.getTime() - left.product.updatedAt.getTime())
    .slice(0, 4)
    .map((entry) => entry.product);
  const specificationRows = [
    ...toPublicComparisonSpecifications(product.specifications),
    ...(product.brand ? [{ key: 'برند', value: product.brand }] : []),
    ...(product.skinType ? [{ key: 'نوع پوست', value: product.skinType }] : []),
    ...(product.countryOfOrigin ? [{ key: 'کشور سازنده', value: product.countryOfOrigin }] : []),
    ...(product.sku ? [{ key: 'شناسه محصول', value: product.sku }] : []),
  ].filter((item, index, all) =>
    all.findIndex((candidate) => normalizeComparisonKey(candidate.key) === normalizeComparisonKey(item.key)) === index,
  );
  const hasExpertContent = Boolean(publicDescription || product.ingredients || product.usage || product.warnings);

  // Only surface comparison candidates that share at least two registered spec keys
  // with the current product. This avoids presenting unrelated catalog items as peers.
  const comparisonSpecifications = toPublicComparisonSpecifications(product.specifications);
  const currentSpecKeys = new Set(comparisonSpecifications.map((specification) => normalizeComparisonKey(specification.key)));
  const comparisonCurrentProduct = {
    id: product.id,
    name: product.name,
    image: publicMainImage,
    brand: product.brand || null,
    price: Number(product.price || 0),
    stock: Number(product.stock || 0),
    skinType: product.skinType || null,
    countryOfOrigin: product.countryOfOrigin || null,
    specifications: comparisonSpecifications,
  };
  const comparisonCandidates = relatedProductPool.map((candidate) => {
    const candidateSpecifications = toPublicComparisonSpecifications(candidate.specifications);
    const candidateSpecKeys = new Set(candidateSpecifications.map((specification) => normalizeComparisonKey(specification.key)));
    const sharedSpecificationCount = Array.from(currentSpecKeys).filter((key) => candidateSpecKeys.has(key)).length;
    return {
      id: candidate.id,
      name: candidate.name,
      image: getPublicProductImage(candidate.mainImage),
      brand: candidate.brand || null,
      price: Number(candidate.price || 0),
      stock: Number(candidate.stock || 0),
      skinType: candidate.skinType || null,
      countryOfOrigin: candidate.countryOfOrigin || null,
      specifications: candidateSpecifications,
      sharedSpecificationCount,
    };
  }).filter((candidate) => candidate.sharedSpecificationCount >= 2)
    .sort((left, right) => right.sharedSpecificationCount - left.sharedSpecificationCount)
    .slice(0, 8)
    .map(({ sharedSpecificationCount, ...candidate }) => candidate);

  // Co-purchase suggestions must be backed by settled orders only.
  // Never label arbitrary catalogue items as frequently bought together.
  let fbtProducts: Array<typeof products.$inferSelect> = [];
  try {
    const settledOrderStatuses = ['paid', 'processing', 'shipped', 'delivered'];
    const ordersWithProduct = await db.select({ orderId: orderItems.orderId })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .where(and(
        eq(orderItems.productId, product.id),
        inArray(orders.status, settledOrderStatuses),
      ))
      .orderBy(desc(orders.createdAt))
      .limit(200);
    const orderIds = Array.from(new Set(ordersWithProduct.map((order) => order.orderId)));

    if (orderIds.length > 0) {
      const otherItems = await db.select({ productId: orderItems.productId })
        .from(orderItems)
        .innerJoin(orders, eq(orderItems.orderId, orders.id))
        .where(and(
          inArray(orderItems.orderId, orderIds),
          inArray(orders.status, settledOrderStatuses),
          ne(orderItems.productId, product.id),
        ))
        .groupBy(orderItems.productId)
        .orderBy(desc(sql`count(*)`))
        .limit(6);

      const fbtIds = otherItems.map((item) => item.productId);
      if (fbtIds.length > 0) {
        const matchingProducts = await db.select().from(products)
          .where(and(
            inArray(products.id, fbtIds),
            eq(products.status, 'published'),
          ));
        const productById = new Map(matchingProducts.map((item) => [item.id, item]));
        fbtProducts = fbtIds
          .map((id) => productById.get(id))
          .filter((item): item is typeof products.$inferSelect => Boolean(item))
          .filter((item) => !item.hasVariants && item.price > 0 && item.stock > 0)
          .slice(0, 2);
      }
    }
  } catch (error) {
    console.error('[product/co-purchase-recommendations]', error);
    fbtProducts = [];
  }

  const hasAvailableRecommendations = !hasVariants && isAvailable && fbtProducts.length > 0;

  const hasRecommendationContent = Boolean(
    comparisonCandidates.length > 0 || hasAvailableRecommendations || relatedProducts.length > 0,
  );

  // The tabs mirror the familiar marketplace information architecture.
  // Each item is a real in-page destination, not a content toggle.
  const sections = [
    ...(hasExpertContent ? [{ id: 'product-expert-review', label: 'توضیحات محصول' }] : []),
    { id: 'product-specifications', label: 'مشخصات فنی' },
    { id: 'product-reviews', label: 'نظرات مشتریان' },
    ...(hasRecommendationContent ? [{ id: 'product-recommendations', label: 'محصولات مشابه' }] : []),
  ];

  return (
    <ProductVariantProvider product={product} variants={activeProductVariants}>
    <div data-fbl-product-design="v36" className="fbl-product-detail-page fbl-product-detail-page--v5 fbl-product-detail-page--v7 fbl-product-detail-page--v7-1 fbl-product-detail-page--v8 fbl-product-detail-page--v9 fbl-product-detail-page--v20 fbl-product-detail-page--v26 fbl-product-detail-page--v261 fbl-product-detail-page--v27 fbl-product-detail-page--v29 fbl-product-detail-page--v31 fbl-product-detail-page--v32 fbl-product-detail-page--v36 min-h-screen flex flex-col">
      <RecentlyViewedTracker product={product} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLdProduct) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLdBreadcrumb) }} />
      <div className="fbl31-announcement" aria-label="پیام فروشگاه">
        <span className="fbl31-announcement__mark" aria-hidden="true">F</span>
        <span>فاطمه بیوتی لند</span>
        <i aria-hidden="true" />
        <strong>زیبایی با انتخاب آگاهانه، خرید با آرامش</strong>
      </div>
      <Header />

      <main className="fbl-product-detail-main fbl-v7-main flex-1 has-purchase-bar">
        <div className="fbl-v7-container container-custom">
          <nav aria-label="مسیر صفحه محصول" className="fbl-v7-breadcrumb">
            <Link href="/">خانه</Link>
            <ChevronLeft size={13} aria-hidden="true" />
            <Link href="/products">محصولات</Link>
            <ChevronLeft size={13} aria-hidden="true" />
            <span aria-current="page">{product.name}</span>
          </nav>

          <section className="fbl29-hero" aria-label="معرفی و خرید محصول">
            <div className="fbl29-hero-grid">
              <div className="fbl29-media-column">
                <div className="fbl29-editorial-mark">
                  <span className="fbl29-editorial-mark__logo">
                    <Image src="/logo.png" alt="" width={38} height={38} sizes="38px" />
                  </span>
                  <span className="fbl29-editorial-mark__copy">
                    <strong>فاطمه بیوتی لند</strong>
                    <small>انتخاب آگاهانه، زیبایی ماندگار</small>
                  </span>
                  <span className="fbl29-editorial-mark__line" aria-hidden="true" />
                  <span className="fbl29-editorial-mark__english">BEAUTY / CARE</span>
                </div>

                <div className="fbl29-gallery-frame">
                  {hasDiscount && (
                    <span className="fbl31-gallery-discount" aria-label={`${discountPercent.toLocaleString('fa-IR')} درصد تخفیف`}>
                      <strong>{discountPercent.toLocaleString('fa-IR')}٪</strong>
                      <span>تخفیف</span>
                    </span>
                  )}
                  {product.isFeatured && <span className="fbl31-gallery-featured">انتخاب ویژه</span>}
                  <span className="fbl29-gallery-orbit fbl29-gallery-orbit--one" aria-hidden="true" />
                  <span className="fbl29-gallery-orbit fbl29-gallery-orbit--two" aria-hidden="true" />
                  <div className="fbl29-gallery-topline">
                    <span><Sparkles size={14} aria-hidden="true" /> نمای نزدیک محصول</span>
                    <span className="fbl29-gallery-topline__index">01 <i>/</i> VISUAL</span>
                  </div>
                  <ProductGallery
                    key={product.id}
                    mainImage={publicMainImage}
                    gallery={publicGallery}
                    variantImages={publicVariantImages}
                    name={product.name}
                  />
                  <div className="fbl29-gallery-footnote">
                    <span className="fbl29-gallery-footnote__dot" />
                    <span>برای مشاهدهٔ جزئیات، تصویر را بزرگ کن یا بین نماها جابه‌جا شو.</span>
                    <Maximize2 size={15} aria-hidden="true" />
                  </div>
                </div>

                <div className="fbl29-gallery-caption">
                  <span className="fbl29-gallery-caption__number">01</span>
                  <span className="fbl29-gallery-caption__text">تصاویر ثبت‌شده برای همین محصول</span>
                  <span className="fbl29-gallery-caption__rule" />
                </div>
              </div>

              <div className="fbl29-product-column">
                <div className="fbl29-product-overline">
                  <span className="fbl29-product-overline__spark"><Sparkles size={13} aria-hidden="true" /></span>
                  <span>جزئیات محصول</span>
                  <span className="fbl29-product-overline__rule" />
                  <span className="fbl29-product-overline__index">PRODUCT / {product.sku || 'FBL'}</span>
                </div>
                {product.isFeatured && (
                  <span className="fbl36-featured-badge">
                    <Sparkles size={13} aria-hidden="true" />
                    انتخاب ویژهٔ فروشگاه
                  </span>
                )}

                {product.brand && (
                  <div className="fbl29-brand-line">
                    <span className="fbl29-brand-line__label">برند</span>
                    <strong>{product.brand}</strong>
                  </div>
                )}

                <h1 className="fbl29-title">{product.name}</h1>
                {descriptionPreview && (
                  <p className="fbl31-product-lead">{descriptionPreview}{descriptionRemainder ? '…' : ''}</p>
                )}

                <div className="fbl31-social-proof">
                <div className="fbl29-rating" aria-label={reviewCount > 0
                  ? `امتیاز ${averageRating.toLocaleString('fa-IR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} از ۵ بر اساس ${reviewCount.toLocaleString('fa-IR')} دیدگاه تأییدشده`
                  : 'هنوز دیدگاه تأییدشده‌ای برای این محصول ثبت نشده است'}>
                  <span className="fbl29-rating__stars" aria-hidden="true">
                    {Array.from({ length: 5 }, (_, index) => (
                      <Star
                        key={index}
                        size={15}
                        strokeWidth={1.8}
                        className={reviewCount > 0 && index < Math.round(averageRating) ? 'is-filled' : ''}
                      />
                    ))}
                  </span>
                  {reviewCount > 0 ? (
                    <>
                      <strong>{averageRating.toLocaleString('fa-IR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</strong>
                      <span>{reviewCount.toLocaleString('fa-IR')} دیدگاه تأییدشده</span>
                    </>
                  ) : (
                    <span>هنوز دیدگاهی برای این محصول ثبت نشده</span>
                  )}
                  <a href="#product-reviews">{reviewCount > 0 ? 'خواندن دیدگاه‌ها' : 'ثبت اولین دیدگاه'}</a>
                </div>

                <div className="fbl29-status-row">
                  <span
                    className={`fbl29-stock ${hasVariants ? (hasAvailableVariant ? 'is-available' : 'is-out-of-stock') : isAvailable ? 'is-available' : product.stock > 0 ? 'is-unpriced' : 'is-out-of-stock'}`}
                    role="status"
                  >
                    {hasVariants ? (
                      hasAvailableVariant
                        ? <><CheckCircle2 size={14} aria-hidden="true" /> قیمت و موجودی پس از انتخاب تنوع</>
                        : <>فعلاً تنوع قابل سفارش موجود نیست</>
                    ) : isAvailable ? (
                      <><CheckCircle2 size={14} aria-hidden="true" /> موجود و آمادهٔ سفارش</>
                    ) : product.stock > 0 ? (
                      <>قیمت به‌زودی اعلام می‌شود</>
                    ) : (
                      <>در حال حاضر ناموجود</>
                    )}
                  </span>
                  {product.sku && <span className="fbl29-sku"><span>کد محصول</span><code dir="ltr">{product.sku}</code></span>}
                </div>

                </div>

                <div className="fbl29-trust-strip" aria-label="خدمات خرید فروشگاه">
                  <span><ShieldCheck size={15} aria-hidden="true" /><small>پرداخت آنلاین امن</small></span>
                  <span><BadgeCheck size={15} aria-hidden="true" /><small>اطلاعات شفاف محصول</small></span>
                  <span><Truck size={15} aria-hidden="true" /><small>اطلاعات ارسال سفارش</small></span>
                </div>

                {(product.skinType || product.countryOfOrigin) && (
                  <div className="fbl29-facts" aria-label="اطلاعات کلیدی محصول">
                    {product.skinType && (
                      <div className="fbl29-fact">
                        <span className="fbl29-fact__icon"><Droplets size={17} aria-hidden="true" /></span>
                        <span className="fbl29-fact__copy"><small>مناسب برای</small><strong>{product.skinType}</strong></span>
                      </div>
                    )}
                    {product.countryOfOrigin && (
                      <div className="fbl29-fact">
                        <span className="fbl29-fact__icon"><Package size={17} aria-hidden="true" /></span>
                        <span className="fbl29-fact__copy"><small>کشور سازنده</small><strong>{product.countryOfOrigin}</strong></span>
                      </div>
                    )}
                  </div>
                )}

                <section className="fbl29-purchase-card" aria-label="قیمت و خرید محصول">
                  <div className="fbl29-purchase-card__heading">
                    <div>
                      <span className="fbl29-purchase-card__eyebrow">انتخاب و سفارش</span>
                      <h2>{hasVariants ? 'ابتدا مدل دلخواهت را انتخاب کن' : 'این محصول را سفارش بده'}</h2>
                    </div>
                    <span className="fbl29-purchase-card__seal"><ShieldCheck size={18} aria-hidden="true" /><small>خرید امن</small></span>
                  </div>

                  {hasVariants ? (
                    <div className="fbl29-variant-host">
                      <ProductVariantPurchasePanel product={product} />
                    </div>
                  ) : (
                    <>
                      <div className="fbl29-price-block">
                        <div className="fbl29-price-block__main">
                          <span>قیمت نهایی</span>
                          <strong>{isPriced ? formatToman(product.price) : 'به‌زودی'}</strong>
                          <small>تومان</small>
                          {hasDiscount && product.compareAtPrice && <del>{formatToman(product.compareAtPrice)}</del>}
                        </div>
                        {hasDiscount && (
                          <div className="fbl29-discount-stamp">
                            <strong>{discountPercent.toLocaleString('fa-IR')}٪</strong>
                            <span>تخفیف</span>
                            <small>{formatToman(savingsAmount)} صرفه‌جویی</small>
                          </div>
                        )}
                      </div>
                      <div className="fbl29-purchase-actions">
                        {isAvailable ? (
                          <AddToCartButton product={product} />
                        ) : product.stock > 0 && !isPriced ? (
                          <div className="fbl-v7-unpriced" role="status">قیمت این محصول هنوز ثبت نشده است.</div>
                        ) : (
                          <StockNotifyButton productId={product.id} />
                        )}
                      </div>
                      <div className="fbl29-purchase-tools">
                        <WishlistButton productId={product.id} variant="button" className="fbl-v7-wishlist" />
                        <ShareButton title={product.name} />
                      </div>
                    </>
                  )}

                  <p className="fbl29-shipping-note"><Truck size={15} aria-hidden="true" /> هزینه و بازهٔ تحویل با توجه به شهر مقصد، پیش از نهایی‌کردن سفارش مشخص می‌شود.</p>
                  <div className="fbl29-policy-links">
                    <Link href="/policies/shipping"><span className="fbl29-policy-links__icon"><Package size={16} aria-hidden="true" /></span><span><strong>شرایط ارسال</strong><small>جزئیات تحویل سفارش</small></span><ChevronLeft size={16} aria-hidden="true" /></Link>
                    <Link href="/policies/returns"><span className="fbl29-policy-links__icon"><RotateCcw size={16} aria-hidden="true" /></span><span><strong>قوانین بازگشت</strong><small>شرایط مرجوعی کالا</small></span><ChevronLeft size={16} aria-hidden="true" /></Link>
                  </div>
                </section>

                {publicDescription && (
                  <div className="fbl29-description-card">
                    <div className="fbl29-description-card__heading"><span><Leaf size={15} aria-hidden="true" /></span><strong>دربارهٔ این محصول</strong><small>در یک نگاه</small></div>
                    <p>{descriptionPreview}{descriptionRemainder ? '…' : ''}</p>
                    {descriptionRemainder && (
                      <details className="fbl29-description-more">
                        <summary>مطالعهٔ توضیحات کامل <ChevronLeft size={14} aria-hidden="true" /></summary>
                        <ProductRichText content={publicDescription || descriptionRemainder} className="fbl-v13-description__rich" />
                      </details>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          <nav className="fbl31-service-strip" aria-label="خدمات و راهنمای خرید فروشگاه">
            <Link href="/policies/shipping" className="fbl31-service-strip__item">
              <span className="fbl31-service-strip__icon"><Truck size={20} aria-hidden="true" /></span>
              <span><strong>اطلاعات ارسال</strong><small>جزئیات زمان و هزینهٔ تحویل</small></span>
            </Link>
            <Link href="/faq" className="fbl31-service-strip__item">
              <span className="fbl31-service-strip__icon"><ShieldCheck size={20} aria-hidden="true" /></span>
              <span><strong>پرداخت از درگاه بانکی</strong><small>راهنمای خرید و پرداخت</small></span>
            </Link>
            <Link href="/policies/returns" className="fbl31-service-strip__item">
              <span className="fbl31-service-strip__icon"><RotateCcw size={20} aria-hidden="true" /></span>
              <span><strong>شرایط بازگشت</strong><small>قوانین و جزئیات مرجوعی</small></span>
            </Link>
            <Link href="/contact" className="fbl31-service-strip__item">
              <span className="fbl31-service-strip__icon"><Package size={20} aria-hidden="true" /></span>
              <span><strong>پشتیبانی مشتریان</strong><small>پاسخ‌گویی و پیگیری سفارش</small></span>
            </Link>
          </nav>

          <div className="fbl-v20-product-information">
            <ProductSectionNav sections={sections} />

            <div className="fbl-v20-product-information__chapters">
              {hasExpertContent && (
                <section
                  id="product-expert-review"
                  className="fbl-v20-chapter fbl-v20-expert-review"
                  aria-labelledby="fbl-v20-expert-review-title"
                  tabIndex={-1}
                >
                  <div className="fbl-v20-chapter-heading">
                    <div>
                      <span className="fbl-v20-chapter-heading__eyebrow">راهنمای انتخاب و استفاده</span>
                      <h2 id="fbl-v20-expert-review-title">توضیحات محصول</h2>
                    </div>
                    <p>با شناخت ترکیبات و شیوهٔ مصرف، آگاهانه‌تر انتخاب کن.</p>
                  </div>

                  <div className="fbl31-editorial-banner">
                    <div className="fbl31-editorial-banner__media">
                      <Image
                        src="/images/fbl31-beauty-editorial.webp"
                        alt="تصویر ادیتوریال مراقبت و زیبایی مو"
                        fill
                        sizes="(max-width: 767px) 42vw, 36vw"
                        className="fbl31-editorial-banner__image"
                      />
                    </div>
                    <div className="fbl31-editorial-banner__copy">
                      <span className="fbl31-editorial-banner__eyebrow">FATEMEH BEAUTY LAND · BEAUTY JOURNAL</span>
                      <h3>زیبایی، از انتخاب آگاهانه آغاز می‌شود.</h3>
                      <p>{descriptionPreview || 'اطلاعات و ویژگی‌های این محصول را با دقت بررسی کن و آگاهانه انتخاب کن.'}</p>
                      <Link href="/journal">مطالعهٔ مجلهٔ زیبایی <ArrowUpLeft size={15} aria-hidden="true" /></Link>
                    </div>
                  </div>
                  <div className="fbl-v20-editorial-content">
                    {publicDescription && (
                      <article className="fbl-v20-editorial-block">
                        <h3>معرفی محصول</h3>
                        <ProductRichText content={publicDescription} className="fbl-v20-richtext" />
                      </article>
                    )}

                    {product.ingredients && (
                      <article className="fbl-v20-editorial-block">
                        <h3>ترکیبات</h3>
                        <ProductRichText content={product.ingredients} className="fbl-v20-richtext" />
                      </article>
                    )}

                    {product.usage && (
                      <article className="fbl-v20-editorial-block">
                        <h3>روش استفاده</h3>
                        <ProductRichText content={product.usage} className="fbl-v20-richtext" />
                      </article>
                    )}

                    {product.warnings && (
                      <article className="fbl-v20-editorial-block fbl-v20-editorial-block--warning">
                        <h3>هشدارها و نکات ایمنی</h3>
                        <ProductRichText content={product.warnings} className="fbl-v20-richtext" />
                      </article>
                    )}
                  </div>
                </section>
              )}

              <section
                id="product-specifications"
                className="fbl-v20-chapter fbl-v20-specifications"
                aria-labelledby="fbl-v20-specifications-title"
                tabIndex={-1}
              >
                <div className="fbl-v20-chapter-heading">
                  <div>
                    <span className="fbl-v20-chapter-heading__eyebrow">اطلاعات ثبت‌شدهٔ محصول</span>
                    <h2 id="fbl-v20-specifications-title">مشخصات فنی</h2>
                  </div>
                  <span className="fbl-v20-chapter-heading__meta">
                    {specificationRows.length.toLocaleString('fa-IR')} مورد
                  </span>
                </div>

                {specificationRows.length > 0 ? (
                  <div className="fbl-v20-specification-table-wrap">
                    <table className="fbl-v20-specification-table">
                      <tbody>
                        {specificationRows.map((specification, index) => (
                          <tr key={`${specification.key}-${index}`}>
                            <th scope="row">{specification.key}</th>
                            <td dir="auto">{specification.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="fbl-v20-empty-state">هنوز مشخصات تکمیلی برای این محصول ثبت نشده است.</p>
                )}
              </section>

              <section
                id="product-reviews"
                className="fbl-v20-chapter fbl-v20-reviews"
                aria-label="دیدگاه خریداران دربارهٔ محصول"
                tabIndex={-1}
              >
                <div className="fbl-v20-reviews-intro">
                  <span className="fbl-v20-chapter-heading__eyebrow">تجربهٔ واقعی خریداران</span>
                  <p>امتیازها و تجربه‌های ثبت‌شده دربارهٔ همین محصول.</p>
                </div>

                <div className="fbl-v20-reviews-shell">
                  <ProductReviews productId={product.id} />
                </div>
              </section>

              {hasRecommendationContent && (
                <section
                  id="product-recommendations"
                  className="fbl-v20-chapter fbl-v20-recommendations"
                  aria-labelledby="fbl-v20-recommendations-title"
                  tabIndex={-1}
                >
                  <div className="fbl-v20-chapter-heading">
                    <div>
                      <span className="fbl-v20-chapter-heading__eyebrow">انتخاب‌های مرتبط</span>
                      <h2 id="fbl-v20-recommendations-title">محصولات مشابه</h2>
                    </div>
                    <p>محصولات مرتبط و گزینه‌هایی برای تکمیل انتخابت.</p>
                  </div>

                  <div className="fbl-v20-recommendation-content">
                    {comparisonCandidates.length > 0 && (
                      <div className="fbl-v20-comparison-section">
                        <ProductComparison
                          currentProduct={comparisonCurrentProduct}
                          candidates={comparisonCandidates}
                        />
                      </div>
                    )}

                    {hasAvailableRecommendations && (
                      <section
                        className="fbl-v7-cross-sell"
                        aria-label="محصولاتی که در سفارش‌های تکمیل‌شده همراه این محصول خریداری شده‌اند"
                      >
                        <FrequentlyBoughtTogether
                          key={product.id}
                          currentProduct={{ ...product, hasVariants }}
                          fbtProducts={fbtProducts}
                        />
                      </section>
                    )}

                    {relatedProducts.length > 0 && (
                      <section
                        className="fbl-v7-related fbl-v7-related--v16 fbl-v17-related-products"
                        aria-labelledby="fbl-v7-related-title"
                      >
                        <div className="fbl-v7-related-heading">
                          <div>
                            <span className="fbl-v7-section-label">از فروشگاه بیشتر ببین</span>
                            <h2 id="fbl-v7-related-title">محصولات مرتبط</h2>
                            <p>بر اساس دسته، برند، نوع پوست و مشخصات مشترک مرتب شده‌اند.</p>
                          </div>
                          <Link href="/products" className="fbl-v7-related-all">
                            همهٔ محصولات <ArrowUpLeft size={16} aria-hidden="true" />
                          </Link>
                        </div>
                        <div className="fbl-v7-related-grid">
                          {relatedProducts.map((related) => {
                            const relatedImage = getPublicProductImage(related.mainImage);
                            return (
                              <Link
                                key={related.id}
                                href={`/products/${related.slug}`}
                                className="fbl-v7-related-card"
                              >
                                <div className="fbl-v7-related-card__image">
                                  {relatedImage ? (
                                    <Image
                                      src={relatedImage}
                                      alt={related.name}
                                      fill
                                      sizes="(max-width: 767px) 46vw, (max-width: 1100px) 23vw, 300px"
                                      className="object-contain"
                                    />
                                  ) : (
                                    <Package size={32} aria-hidden="true" />
                                  )}
                                  <span className="fbl-v7-related-card__arrow">
                                    <ArrowUpLeft size={16} aria-hidden="true" />
                                  </span>
                                </div>
                                <div className="fbl-v7-related-card__copy">
                                  <h3>{related.name}</h3>
                                  <span>
                                    {related.hasVariants ? (
                                      <small className="ml-1 text-[10px] font-semibold text-[#8b7c89]">شروع از</small>
                                    ) : null}
                                    {related.price > 0 ? formatToman(related.price) : 'به‌زودی'}
                                  </span>
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      </section>
                    )}
                  </div>
                </section>
              )}
            </div>
          </div>

        </div>
      </main>

      {hasVariants ? (
        <ProductVariantMobilePurchaseBar product={product} />
      ) : (
      <div className="fbl-v7-mobile-purchase" role="region" aria-label={`خرید و دسترسی سریع ${product.name}`}>
        <div className="fbl-v7-mobile-purchase__inner">
          <div className="fbl-v7-mobile-purchase__action">
            {isAvailable ? (
              <AddToCartButton product={product} showQuantity={false} mode="quick" />
            ) : product.stock > 0 && !isPriced ? (
              <div className="fbl-v7-mobile-purchase__unpriced" role="status">قیمت این محصول هنوز ثبت نشده است</div>
            ) : (
              <StockNotifyButton productId={product.id} />
            )}
          </div>
          <div className="fbl-v7-mobile-purchase__tools" role="group" aria-label="عملیات محصول">
            <WishlistButton
              productId={product.id}
              variant="icon"
              className="fbl-v7-mobile-purchase__tool fbl-v7-mobile-purchase__tool--wishlist"
            />
            <span className="fbl-v7-mobile-purchase__share">
              <ShareButton title={product.name} />
            </span>
          </div>
          <div className="fbl-v7-mobile-purchase__summary" aria-live="polite">
            <span className="fbl-v7-mobile-purchase__summary-media">
              {publicMainImage ? (
                <Image src={publicMainImage} alt="" width={54} height={54} sizes="54px" loading="lazy" />
              ) : (
                <Package size={22} aria-hidden="true" />
              )}
            </span>
            <span className="fbl-v7-mobile-purchase__summary-copy">
              <strong>{product.name}</strong>
              <span className="fbl-v7-mobile-purchase__summary-prices">
                <b>{isPriced ? formatToman(product.price) : 'به‌زودی'}</b>
                {hasDiscount && product.compareAtPrice ? <del>{formatToman(product.compareAtPrice)}</del> : null}
                {hasDiscount ? <em>{discountPercent.toLocaleString('fa-IR')}٪</em> : null}
              </span>
            </span>
          </div>
        </div>
      </div>

      )}

      <Footer />
    </div>
    </ProductVariantProvider>
  );
}
