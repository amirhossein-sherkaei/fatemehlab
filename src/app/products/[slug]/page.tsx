import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { and, eq, ne, inArray, sql, desc } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  Droplets,
  Globe2,
  Package,
  Sparkles,
} from 'lucide-react';
import { db } from '@/lib/db';
import { products, orderItems } from '@/db/schema';
import { formatToman } from '@/lib/currency';
import { getPublicProductDescription, getPublicProductImage } from '@/lib/product-content';
import Header from '@/components/storefront/Header';
import Footer from '@/components/storefront/Footer';
import AddToCartButton from './add-to-cart';
import StockNotifyButton from '@/components/product/StockNotifyButton';
import ProductGallery from '@/components/product/ProductGallery';
import ProductSectionNav from '@/components/product/ProductSectionNav';
import ProductReviews from '@/components/storefront/ProductReviews';
import FrequentlyBoughtTogether from '@/components/product/FrequentlyBoughtTogether';
import RecentlyViewedTracker from '@/components/storefront/RecentlyViewedTracker';
import ProductPurchasePanel from '@/components/product/ProductPurchasePanel';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [product] = await db.select().from(products).where(eq(products.slug, slug)).limit(1);
  if (!product || product.status !== 'published') return { title: 'محصول یافت نشد' };

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://fatemehbeautyland.ir';
  const productUrl = `${baseUrl}/products/${product.slug}`;
  const title = product.name;
  const description = product.description || `خرید ${product.name} از فاطمه بیوتی لند با تضمین اصالت.`;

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
      images: product.mainImage ? [{ url: product.mainImage, width: 800, height: 800, alt: product.name }] : [],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: product.mainImage ? [product.mainImage] : [],
    },
  };
}

export const instant = false;

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [product] = await db.select().from(products).where(eq(products.slug, slug)).limit(1);

  if (!product || product.status !== 'published') notFound();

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
  const publicMainImage = getPublicProductImage(product.mainImage);
  const publicGallery = (product.gallery || [])
    .map((image) => getPublicProductImage(image))
    .filter((image): image is string => Boolean(image));

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://fatemehbeautyland.ir';
  const jsonLdProduct = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    image: publicMainImage ? [publicMainImage] : [],
    description: publicDescription || product.name,
    sku: product.sku || product.id,
    brand: { '@type': 'Brand', name: product.brand || 'فاطمه بیوتی لند' },
    offers: isPriced ? {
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

  const relatedProducts = await db.select().from(products)
    .where(and(eq(products.status, 'published'), ne(products.id, product.id)))
    .limit(4);
  const specs = Array.isArray(product.specifications) ? product.specifications : [];
  const hasProductDetails = specs.length > 0 || Boolean(product.ingredients || product.usage || product.warnings);

  // Existing co-purchase discovery is preserved exactly; only its presentation changes.
  let fbtProducts: any[] = [];
  try {
    const ordersWithProduct = await db.select({ orderId: orderItems.orderId })
      .from(orderItems)
      .where(eq(orderItems.productId, product.id))
      .limit(50);
    const orderIds = ordersWithProduct.map((order) => order.orderId);

    if (orderIds.length > 0) {
      const otherItems = await db.select({ productId: orderItems.productId })
        .from(orderItems)
        .where(and(inArray(orderItems.orderId, orderIds), ne(orderItems.productId, product.id)))
        .groupBy(orderItems.productId)
        .orderBy(desc(sql`count(*)`))
        .limit(2);

      const fbtIds = otherItems.map((item) => item.productId);
      if (fbtIds.length > 0) {
        fbtProducts = await db.select().from(products)
          .where(and(inArray(products.id, fbtIds), eq(products.status, 'published')));
      }
    }

    if (fbtProducts.length === 0) {
      fbtProducts = await db.select().from(products)
        .where(and(eq(products.status, 'published'), ne(products.id, product.id)))
        .limit(2);
    }
  } catch (error) {
    console.error('FBT Error:', error);
  }

  const productSections = [
    ...(hasProductDetails ? [{ id: 'product-information', label: 'راهنمای محصول' }] : []),
    ...(specs.length > 0 ? [{ id: 'product-specifications', label: 'مشخصات' }] : []),
    ...(product.ingredients ? [{ id: 'product-ingredients', label: 'ترکیبات' }] : []),
    ...(product.usage ? [{ id: 'product-usage', label: 'روش استفاده' }] : []),
    ...(product.warnings ? [{ id: 'product-warnings', label: 'هشدارها' }] : []),
    { id: 'product-reviews', label: 'دیدگاه‌ها' },
  ];

  return (
    <div dir="rtl" className={`fbl-product-detail-page fbl-product-detail-page--v6 min-h-screen flex flex-col ${isPriced ? 'has-v6-mobile-buybar' : ''}`}>
      <RecentlyViewedTracker product={product} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdProduct) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdBreadcrumb) }} />
      <Header />

      <main className={`fbl-v6-main flex-1 ${isPriced ? 'has-purchase-bar' : ''}`}>
        <div className="fbl-v6-container container-custom">
          <nav aria-label="مسیر صفحه محصول" className="fbl-v6-breadcrumb">
            <Link href="/">خانه</Link>
            <ChevronLeft size={13} aria-hidden="true" />
            <Link href="/products">محصولات</Link>
            <ChevronLeft size={13} aria-hidden="true" />
            <span aria-current="page">{product.name}</span>
          </nav>

          <div className="fbl-v6-edition-line" aria-hidden="true">
            <span>FATEMEH BEAUTY LAND</span>
            <span>THE PRODUCT EDIT <i /> ۰۱</span>
          </div>

          <section className="fbl-v6-hero" aria-labelledby="fbl-v6-product-title">
            <div className="fbl-v6-visual-column">
              <ProductGallery
                key={product.id}
                mainImage={publicMainImage}
                gallery={publicGallery}
                name={product.name}
              />
              <div className="fbl-v6-visual-note">
                <span className="fbl-v6-visual-note__index">01</span>
                <p>تصاویر و جزئیات دیداری محصول</p>
              </div>
            </div>

            <div className="fbl-v6-decision-column">
              <header className="fbl-v6-product-heading">
                <div className="fbl-v6-product-heading__eyebrow">
                  {product.brand && <span className="fbl-v6-brand">{product.brand}</span>}
                  <span className="fbl-v6-heading-rule" aria-hidden="true" />
                  <span className="fbl-v6-heading-caption">شناخت محصول</span>
                </div>
                <h1 id="fbl-v6-product-title">{product.name}</h1>
                <div className="fbl-v6-product-meta">
                  <span className={`fbl-v6-stock-state ${isAvailable ? 'is-available' : product.stock > 0 ? 'is-unpriced' : 'is-unavailable'}`} role="status">
                    {isAvailable ? (
                      <><CheckCircle2 size={15} aria-hidden="true" /> موجود در انبار</>
                    ) : product.stock > 0 ? (
                      <>قیمت به‌زودی اعلام می‌شود</>
                    ) : (
                      <><AlertCircle size={15} aria-hidden="true" /> ناموجود</>
                    )}
                  </span>
                  {product.sku && <span className="fbl-v6-product-sku"><span>شناسه</span><b dir="ltr">{product.sku}</b></span>}
                </div>
              </header>

              {publicDescription && (
                <div className="fbl-v6-description">
                  <span className="fbl-v6-description__label">دربارهٔ محصول</span>
                  <p>{publicDescription}</p>
                </div>
              )}

              {(product.skinType || product.countryOfOrigin) && (
                <div className="fbl-v6-at-a-glance" aria-label="اطلاعات کلیدی محصول">
                  {product.skinType && (
                    <div className="fbl-v6-at-a-glance__item">
                      <span className="fbl-v6-at-a-glance__icon"><Sparkles size={17} aria-hidden="true" /></span>
                      <span><small>مناسب برای</small><strong>{product.skinType}</strong></span>
                    </div>
                  )}
                  {product.countryOfOrigin && (
                    <div className="fbl-v6-at-a-glance__item">
                      <span className="fbl-v6-at-a-glance__icon"><Globe2 size={17} aria-hidden="true" /></span>
                      <span><small>کشور سازنده</small><strong>{product.countryOfOrigin}</strong></span>
                    </div>
                  )}
                </div>
              )}

              <ProductPurchasePanel
                product={product}
                isPriced={isPriced}
                isAvailable={isAvailable}
                hasDiscount={hasDiscount}
                discountPercent={discountPercent}
                savingsAmount={savingsAmount}
              />
            </div>
          </section>

          <ProductSectionNav sections={productSections} />

          {hasProductDetails && (
            <section id="product-information" className="fbl-v6-information" aria-labelledby="fbl-v6-information-title">
              <div className="fbl-v6-section-intro">
                <div className="fbl-v6-section-intro__index">02 <span>/ PRODUCT NOTES</span></div>
                <div className="fbl-v6-section-intro__copy">
                  <span className="fbl-v6-section-intro__eyebrow">A CLOSER LOOK</span>
                  <h2 id="fbl-v6-information-title">جزئیاتِ انتخاب</h2>
                  <p>اطلاعات ثبت‌شدهٔ محصول را یک‌جا و با ترتیب روشن مرور کن.</p>
                </div>
                <span className="fbl-v6-section-intro__ornament" aria-hidden="true">F.</span>
              </div>

              <div className="fbl-v6-detail-grid">
                {specs.length > 0 && (
                  <section id="product-specifications" className="fbl-v6-detail-card fbl-v6-detail-card--specs" aria-labelledby="fbl-v6-specs-title">
                    <header className="fbl-v6-detail-card__header">
                      <span className="fbl-v6-detail-card__number">۰۱</span>
                      <div>
                        <span className="fbl-v6-detail-card__eyebrow">PRODUCT PROFILE</span>
                        <h3 id="fbl-v6-specs-title">مشخصات محصول</h3>
                        <p>جزئیات ثبت‌شده برای این محصول</p>
                      </div>
                    </header>
                    <dl className="fbl-v6-spec-list">
                      {specs.map((spec, index) => (
                        <div className="fbl-v6-spec-row" key={`${spec.key}-${index}`}>
                          <dt>{spec.key}</dt>
                          <dd dir="auto">{spec.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                )}

                {product.ingredients && (
                  <section id="product-ingredients" className="fbl-v6-detail-card fbl-v6-detail-card--ingredients" aria-labelledby="fbl-v6-ingredients-title">
                    <header className="fbl-v6-detail-card__header">
                      <span className="fbl-v6-detail-card__number">۰۲</span>
                      <div>
                        <span className="fbl-v6-detail-card__eyebrow">FORMULA & INGREDIENTS</span>
                        <h3 id="fbl-v6-ingredients-title"><Droplets size={18} aria-hidden="true" /> ترکیبات</h3>
                        <p>ترکیبات اعلام‌شده برای محصول</p>
                      </div>
                    </header>
                    <div className="fbl-v6-detail-card__body" dir="auto">{product.ingredients}</div>
                  </section>
                )}

                {product.usage && (
                  <section id="product-usage" className="fbl-v6-detail-card fbl-v6-detail-card--usage" aria-labelledby="fbl-v6-usage-title">
                    <header className="fbl-v6-detail-card__header">
                      <span className="fbl-v6-detail-card__number">۰۳</span>
                      <div>
                        <span className="fbl-v6-detail-card__eyebrow">HOW TO USE</span>
                        <h3 id="fbl-v6-usage-title"><Sparkles size={18} aria-hidden="true" /> روش استفاده</h3>
                        <p>راهنمای استفادهٔ ثبت‌شده برای محصول</p>
                      </div>
                    </header>
                    <div className="fbl-v6-detail-card__body" dir="auto">{product.usage}</div>
                  </section>
                )}

                {product.warnings && (
                  <section id="product-warnings" className="fbl-v6-detail-card fbl-v6-detail-card--warnings" aria-labelledby="fbl-v6-warnings-title">
                    <header className="fbl-v6-detail-card__header">
                      <span className="fbl-v6-detail-card__number">۰۴</span>
                      <div>
                        <span className="fbl-v6-detail-card__eyebrow">PLEASE NOTE</span>
                        <h3 id="fbl-v6-warnings-title"><AlertCircle size={18} aria-hidden="true" /> هشدارهای ایمنی</h3>
                        <p>نکات احتیاطی ثبت‌شده برای محصول</p>
                      </div>
                    </header>
                    <div className="fbl-v6-detail-card__body" dir="auto">{product.warnings}</div>
                  </section>
                )}
              </div>
            </section>
          )}

          <section id="product-reviews" className="fbl-v6-reviews" aria-label="دیدگاه‌ها و امتیازهای خریداران">
            <div className="fbl-v6-reviews__intro">
              <span className="fbl-v6-reviews__eyebrow">CUSTOMER VOICES</span>
              <p>تجربه‌های ثبت‌شدهٔ خریداران را بخوان و دیدگاه خودت را به اشتراک بگذار.</p>
            </div>
            <ProductReviews productId={product.id} />
          </section>

          <section className="fbl-v6-complementary" aria-label="پیشنهادهای تکمیلی">
            <FrequentlyBoughtTogether key={product.id} currentProduct={product} fbtProducts={fbtProducts} />
          </section>

          {relatedProducts.length > 0 && (
            <section className="fbl-v6-related" aria-labelledby="fbl-v6-related-title">
              <div className="fbl-v6-related__heading">
                <div>
                  <span className="fbl-v6-related__eyebrow">CONTINUE EXPLORING</span>
                  <h2 id="fbl-v6-related-title">محصولات دیگر فروشگاه</h2>
                </div>
                <Link href="/products" className="fbl-v6-related__all">مشاهدهٔ همهٔ محصولات <ChevronLeft size={16} aria-hidden="true" /></Link>
              </div>
              <div className="fbl-v6-related__grid">
                {relatedProducts.map((related) => {
                  const relatedImage = getPublicProductImage(related.mainImage);
                  return (
                    <Link key={related.id} href={`/products/${related.slug}`} className="fbl-v6-related-card">
                      <div className="fbl-v6-related-card__media">
                        {relatedImage ? (
                          <Image
                            src={relatedImage}
                            alt={related.name}
                            fill
                            sizes="(max-width: 767px) 44vw, (max-width: 1100px) 24vw, 260px"
                            className="fbl-v6-related-card__image"
                          />
                        ) : (
                          <Package size={31} aria-hidden="true" />
                        )}
                        <span className="fbl-v6-related-card__index">{String(relatedProducts.indexOf(related) + 1).padStart(2, '0')}</span>
                      </div>
                      <div className="fbl-v6-related-card__body">
                        {related.brand && <span className="fbl-v6-related-card__brand">{related.brand}</span>}
                        <h3>{related.name}</h3>
                        <div className="fbl-v6-related-card__price">
                          <strong>{related.price > 0 ? formatToman(related.price) : 'به‌زودی'}</strong>
                          <span aria-hidden="true"><ChevronLeft size={16} /></span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </main>

      {isPriced && (
        <div className="fbl-v6-mobile-buybar" role="region" aria-label={`خرید ${product.name}`}>
          <div className="fbl-v6-mobile-buybar__price">
            <span>قیمت نهایی</span>
            <strong>{formatToman(product.price)}</strong>
            {hasDiscount && product.compareAtPrice && <del>{formatToman(product.compareAtPrice)}</del>}
          </div>
          <div className="fbl-v6-mobile-buybar__action">
            {isAvailable ? <AddToCartButton product={product} showQuantity={false} /> : <StockNotifyButton productId={product.id} />}
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
