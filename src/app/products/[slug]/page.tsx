import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { and, eq, ne, inArray, sql, desc } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import {
  ChevronLeft,
  ShieldCheck,
  Package,
  CheckCircle2,
  Truck,
  RotateCcw,
  ArrowUpLeft,
  Star,
} from 'lucide-react';
import { db } from '@/lib/db';
import { products, productVariants, orderItems, orders, reviews } from '@/db/schema';
import { formatToman } from '@/lib/currency';
import { getPlainProductText, getPublicProductDescription, getPublicProductImage } from '@/lib/product-content';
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
  const image = getPublicProductImage(product.mainImage);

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
  const publicDescription = getPublicProductDescription(product.description);
  const publicDescriptionText = getPlainProductText(publicDescription);
  const descriptionLength = publicDescriptionText.length;
  const descriptionWordBreak = publicDescriptionText ? publicDescriptionText.lastIndexOf(' ', 190) : -1;
  const descriptionCutAt = descriptionLength > 210
    ? (descriptionWordBreak > 135 ? descriptionWordBreak : 175)
    : descriptionLength;
  const descriptionPreview = publicDescriptionText ? publicDescriptionText.slice(0, descriptionCutAt).trim() : '';
  const descriptionRemainder = publicDescriptionText ? publicDescriptionText.slice(descriptionCutAt).trim() : '';
  const publicMainImage = getPublicProductImage(product.mainImage);
  const publicGallery = (product.gallery || [])
    .map((image) => getPublicProductImage(image))
    .filter((image): image is string => Boolean(image));
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://fatemehbeautyland.ir';
  const productImages = Array.from(new Set([publicMainImage, ...publicGallery].filter((image): image is string => Boolean(image))));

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
    { id: 'product-specifications', label: 'مشخصات' },
    ...(hasExpertContent ? [{ id: 'product-expert-review', label: 'بررسی تخصصی' }] : []),
    { id: 'product-reviews', label: 'دیدگاه‌ها' },
    ...(hasRecommendationContent ? [{ id: 'product-recommendations', label: 'پیشنهادها' }] : []),
  ];

  return (
    <ProductVariantProvider product={product} variants={activeProductVariants}>
    <div className="fbl-product-detail-page fbl-product-detail-page--v7 fbl-product-detail-page--v7-1 fbl-product-detail-page--v20 fbl-product-detail-page--v8 fbl-product-detail-page--v30 min-h-screen flex flex-col">
      <RecentlyViewedTracker product={product} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLdProduct) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLdBreadcrumb) }} />
      <Header />

      <main className="fbl30-main flex-1 has-purchase-bar">
        <div className="fbl30-container">
          <nav aria-label="مسیر صفحه محصول" className="fbl30-breadcrumb">
            <Link href="/">خانه</Link>
            <ChevronLeft size={13} aria-hidden="true" />
            <Link href="/products">محصولات</Link>
            <ChevronLeft size={13} aria-hidden="true" />
            <span aria-current="page">{product.name}</span>
          </nav>

          <section className="fbl30-hero" aria-label="معرفی و خرید محصول">
            <div className="fbl30-gallery-column">
              <div className="fbl30-gallery-heading">
                <span>تصاویر محصول</span>
                <span className="fbl30-gallery-heading__rule" aria-hidden="true" />
                <span className="fbl30-gallery-heading__hint">برای دیدن جزئیات، تصویر را لمس کن</span>
              </div>
              <ProductGallery
                key={product.id}
                mainImage={publicMainImage}
                gallery={publicGallery}
                name={product.name}
              />
              <div className="fbl30-gallery-note">
                <span className="fbl30-gallery-note__mark" aria-hidden="true" />
                <span>تصاویر مربوط به همین محصول</span>
              </div>
            </div>

            <div className="fbl30-product-identity">
                {product.brand && <div className="fbl30-brand">{product.brand}</div>}
                <h1 className="fbl30-title">{product.name}</h1>
                <div className="fbl30-rating" aria-label={reviewCount > 0
                  ? `امتیاز ${averageRating.toLocaleString('fa-IR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} از ۵ بر اساس ${reviewCount.toLocaleString('fa-IR')} دیدگاه تأییدشده`
                  : 'هنوز دیدگاه تأییدشده‌ای برای این محصول ثبت نشده است'}>
                  <span className="fbl30-rating__stars" aria-hidden="true">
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
                  ) : <span>هنوز دیدگاهی ثبت نشده است</span>}
                  <a href="#product-reviews">{reviewCount > 0 ? 'مشاهدهٔ دیدگاه‌ها' : 'ثبت اولین دیدگاه'}</a>
                </div>
            </div>

            <div className="fbl30-product-column">
              <div className="fbl30-availability-row">
                <span
                  className={`fbl30-stock ${hasVariants ? (hasAvailableVariant ? 'is-available' : 'is-out-of-stock') : isAvailable ? 'is-available' : product.stock > 0 ? 'is-unpriced' : 'is-out-of-stock'}`}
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
                  ) : <>در حال حاضر ناموجود</>}
                </span>
                {product.sku && <span className="fbl30-sku">کد محصول: <code dir="ltr">{product.sku}</code></span>}
              </div>

              {(product.skinType || product.countryOfOrigin) && (
                <div className="fbl30-facts" aria-label="اطلاعات کلیدی محصول">
                  {product.skinType && (
                    <div className="fbl30-fact">
                      <span className="fbl30-fact__label">مناسب برای</span>
                      <strong>{product.skinType}</strong>
                    </div>
                  )}
                  {product.countryOfOrigin && (
                    <div className="fbl30-fact">
                      <span className="fbl30-fact__label">کشور سازنده</span>
                      <strong>{product.countryOfOrigin}</strong>
                    </div>
                  )}
                </div>
              )}

              <section className="fbl30-purchase" aria-label="قیمت و خرید محصول">
                <div className="fbl30-purchase__heading">
                  <div>
                    <span>سفارش محصول</span>
                    <h2>{hasVariants ? 'مدل و رنگ دلخواهت را انتخاب کن' : 'خرید این محصول'}</h2>
                  </div>
                  <span className="fbl30-purchase__secure"><ShieldCheck size={17} aria-hidden="true" /> درگاه پرداخت آنلاین</span>
                </div>

                {hasVariants ? (
                  <div className="fbl30-variant-host">
                    <ProductVariantPurchasePanel product={product} />
                  </div>
                ) : (
                  <>
                    <div className="fbl30-price-row">
                      <div className="fbl30-price">
                        <span className="fbl30-price__label">قیمت قابل پرداخت</span>
                        <div className="fbl30-price__amount">
                          <strong>{isPriced ? formatToman(product.price) : 'به‌زودی'}</strong>
                          <span>تومان</span>
                        </div>
                        {hasDiscount && product.compareAtPrice && <del>{formatToman(product.compareAtPrice)} تومان</del>}
                      </div>
                      {hasDiscount && (
                        <div className="fbl30-discount">
                          <strong>{discountPercent.toLocaleString('fa-IR')}٪</strong>
                          <span>تخفیف</span>
                        </div>
                      )}
                    </div>
                    <div className="fbl30-purchase__actions">
                      {isAvailable ? (
                        <AddToCartButton product={product} />
                      ) : product.stock > 0 && !isPriced ? (
                        <div className="fbl-v7-unpriced" role="status">قیمت این محصول هنوز ثبت نشده است.</div>
                      ) : <StockNotifyButton productId={product.id} />}
                      <div className="fbl30-product-tools">
                        <WishlistButton productId={product.id} variant="icon" className="fbl-v7-wishlist" />
                        <ShareButton title={product.name} />
                      </div>
                    </div>
                  </>
                )}

                <div className="fbl30-purchase__assurances">
                  <span><ShieldCheck size={15} aria-hidden="true" /> پرداخت آنلاین</span>
                  <span><Truck size={15} aria-hidden="true" /> اطلاعات ارسال</span>
                  <span><RotateCcw size={15} aria-hidden="true" /> قوانین بازگشت کالا</span>
                </div>
                <div className="fbl30-purchase__links">
                  <Link href="/policies/shipping">شرایط و هزینهٔ ارسال <ChevronLeft size={14} aria-hidden="true" /></Link>
                  <Link href="/policies/returns">شرایط بازگشت کالا <ChevronLeft size={14} aria-hidden="true" /></Link>
                </div>
              </section>

              {publicDescription && (
                <section className="fbl30-summary" aria-label="خلاصه معرفی محصول">
                  <div className="fbl30-summary__heading">
                    <span className="fbl30-summary__line" aria-hidden="true" />
                    <h2>دربارهٔ محصول</h2>
                  </div>
                  <p>{descriptionPreview}{descriptionRemainder ? '…' : ''}</p>
                  {descriptionRemainder && (
                    <details className="fbl30-summary__more">
                      <summary>خواندن توضیحات کامل <ChevronLeft size={14} aria-hidden="true" /></summary>
                      <ProductRichText content={publicDescription || descriptionRemainder} className="fbl-v13-description__rich" />
                    </details>
                  )}
                </section>
              )}
            </div>
          </section>


          <div className="fbl-v20-product-information fbl30-information">
            <ProductSectionNav sections={sections} />

            <div className="fbl-v20-product-information__chapters fbl30-chapters">
              <section
                id="product-specifications"
                className="fbl-v20-chapter fbl-v20-specifications"
                aria-labelledby="fbl-v20-specifications-title"
                tabIndex={-1}
              >
                <div className="fbl-v20-chapter-heading">
                  <div>
                    <span className="fbl-v20-chapter-heading__eyebrow">اطلاعات محصول</span>
                    <h2 id="fbl-v20-specifications-title">مشخصات محصول</h2>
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

              {hasExpertContent && (
                <section
                  id="product-expert-review"
                  className="fbl-v20-chapter fbl-v20-expert-review"
                  aria-labelledby="fbl-v20-expert-review-title"
                  tabIndex={-1}
                >
                  <div className="fbl-v20-chapter-heading">
                    <div>
                      <span className="fbl-v20-chapter-heading__eyebrow">راهنمای استفاده</span>
                      <h2 id="fbl-v20-expert-review-title">بررسی تخصصی</h2>
                    </div>
                    <p>ترکیبات، روش مصرف و نکته‌های مهم این محصول را بخوان.</p>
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
                id="product-reviews"
                className="fbl-v20-chapter fbl-v20-reviews"
                aria-label="دیدگاه خریداران دربارهٔ محصول"
                tabIndex={-1}
              >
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
                      <span className="fbl-v20-chapter-heading__eyebrow">پیشنهادهای فروشگاه</span>
                      <h2 id="fbl-v20-recommendations-title">پیشنهادها</h2>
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
          <div className="fbl-v7-mobile-purchase__price" aria-live="polite">
            {hasDiscount && <span className="fbl-v7-mobile-purchase__discount">{discountPercent.toLocaleString('fa-IR')}٪ تخفیف</span>}
            <strong>{isPriced ? formatToman(product.price) : 'به‌زودی'}</strong>
            {hasDiscount && product.compareAtPrice && <del>{formatToman(product.compareAtPrice)}</del>}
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
          <div className="fbl-v7-mobile-purchase__action">
            {isAvailable ? (
              <AddToCartButton product={product} showQuantity={false} />
            ) : product.stock > 0 && !isPriced ? (
              <div className="fbl-v7-mobile-purchase__unpriced" role="status">قیمت این محصول هنوز ثبت نشده است</div>
            ) : (
              <StockNotifyButton productId={product.id} />
            )}
          </div>
        </div>
      </div>

      )}

      <Footer />
    </div>
    </ProductVariantProvider>
  );
}
