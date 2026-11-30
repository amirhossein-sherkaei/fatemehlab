import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { and, eq, ne, inArray, sql, desc } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { ChevronLeft, ShieldAlert, Sparkles, Droplets, Package, CheckCircle2, Truck, RotateCcw } from 'lucide-react';
import { db } from '@/lib/db';
import { products, orderItems } from '@/db/schema';
import { formatToman } from '@/lib/currency';
import { getPublicProductDescription, getPublicProductImage } from '@/lib/product-content';
import Header from '@/components/storefront/Header';
import Footer from '@/components/storefront/Footer';
import AddToCartButton from './add-to-cart';
import ProductGallery from '@/components/product/ProductGallery';
import ProductSectionNav from '@/components/product/ProductSectionNav';
import StockNotifyButton from '@/components/product/StockNotifyButton';
import WishlistButton from '@/components/storefront/WishlistButton';
import ProductReviews from '@/components/storefront/ProductReviews';
import FrequentlyBoughtTogether from '@/components/product/FrequentlyBoughtTogether';
import ShareButton from '@/components/storefront/ShareButton';
import RecentlyViewedTracker from '@/components/storefront/RecentlyViewedTracker';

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
  const publicGallery = (product.gallery || []).map((img) => getPublicProductImage(img)).filter((img): img is string => Boolean(img));

    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://fatemehbeautyland.ir';
  const jsonLdProduct = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    image: publicMainImage ? [publicMainImage] : [],
    description: publicDescription || product.name,
    sku: product.sku || product.id,
    brand: { "@type": "Brand", name: product.brand || "فاطمه بیوتی لند" },
    offers: isPriced ? {
      "@type": "Offer",
      url: `${baseUrl}/products/${product.slug}`,
      priceCurrency: "IRR",
      price: product.price,
      availability: product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      seller: { "@type": "Organization", name: "فاطمه بیوتی لند" },
    } : undefined,
  };

  const jsonLdBreadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "خانه", item: baseUrl },
      { "@type": "ListItem", position: 2, name: "محصولات", item: `${baseUrl}/products` },
      { "@type": "ListItem", position: 3, name: product.name, item: `${baseUrl}/products/${product.slug}` },
    ],
  };

  const relatedProducts = await db.select().from(products).where(and(eq(products.status, 'published'), ne(products.id, product.id))).limit(4);
  const specs = Array.isArray(product.specifications) ? product.specifications : [];
  const hasProductDetails = specs.length > 0 || Boolean(product.ingredients || product.usage || product.warnings);

  // محاسبه هوشمند محصولات خریداری‌شده با هم
  let fbtProducts: any[] = [];
  try {
    const ordersWithProduct = await db.select({ orderId: orderItems.orderId }).from(orderItems).where(eq(orderItems.productId, product.id)).limit(50);
    const orderIds = ordersWithProduct.map(o => o.orderId);

    if (orderIds.length > 0) {
      const otherItems = await db.select({ productId: orderItems.productId })
        .from(orderItems)
        .where(and(inArray(orderItems.orderId, orderIds), ne(orderItems.productId, product.id)))
        .groupBy(orderItems.productId)
        .orderBy(desc(sql`count(*)`))
        .limit(2);
      
      const fbtIds = otherItems.map(i => i.productId);
      if (fbtIds.length > 0) {
        fbtProducts = await db.select().from(products).where(and(inArray(products.id, fbtIds), eq(products.status, 'published')));
      }
    }

    if (fbtProducts.length === 0) {
      fbtProducts = await db.select().from(products).where(and(eq(products.status, 'published'), ne(products.id, product.id))).limit(2);
    }
  } catch (e) {
    console.error('FBT Error:', e);
  }

  return (
    <div className="fbl-product-detail-page fbl-product-detail-page--v5 min-h-screen flex flex-col bg-[#fafafc]">
      <RecentlyViewedTracker product={product} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdProduct) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdBreadcrumb) }} />
      <Header />
      <main className={`fbl-product-detail-main flex-1 ${isPriced ? 'has-purchase-bar' : ''} pb-32 md:pb-12`}>
        <div className="container-custom px-4 md:px-6 py-6">
          
          <nav aria-label="مسیر صفحه محصول" className="fbl-product-breadcrumb flex items-center gap-2 text-[11px] text-[#918a95] mb-6 whitespace-nowrap overflow-x-auto">
            <Link href="/" className="hover:text-[#c61d70]">خانه</Link>
            <ChevronLeft size={12} />
            <Link href="/products" className="hover:text-[#c61d70]">محصولات</Link>
            <ChevronLeft size={12} />
            <span aria-current="page" className="text-[#28242b] font-bold truncate">{product.name}</span>
          </nav>

          <div className="fbl-product-hero grid grid-cols-1 lg:grid-cols-2 gap-8 md:gap-12">
            {/* گالری تعاملی محصول */}
            <ProductGallery
              key={product.id}
              mainImage={publicMainImage}
              gallery={publicGallery}
              name={product.name}
            />


            {/* اطلاعات و خرید */}
            <div className="fbl-product-information flex flex-col">
              {product.brand && (
                <span className="fbl-product-brand text-[11px] font-bold text-[#c61d70] mb-2">{product.brand}</span>
              )}
              <h1 className="fbl-product-title text-2xl md:text-4xl font-black text-[#28242b] leading-[1.4] mb-3">{product.name}</h1>
              
              <div className="fbl-product-status-row fbl-product-status-row--v5 flex items-center gap-3 mb-4">
                <span
                  className={`fbl-product-stock-status ${isAvailable ? 'is-available' : product.stock > 0 ? 'is-unpriced' : 'is-out-of-stock'}`}
                  role="status"
                >
                  {isAvailable ? (
                    <><CheckCircle2 size={13} aria-hidden="true" /> موجود در انبار</>
                  ) : product.stock > 0 ? (
                    <>قیمت به‌زودی اعلام می‌شود</>
                  ) : (
                    <>ناموجود</>
                  )}
                </span>
                {product.sku && (
                  <span className="fbl-product-sku" dir="ltr">
                    <span>SKU</span> {product.sku}
                  </span>
                )}
              </div>

              {publicDescription && (
                <div className="fbl-product-description-block">
                  <span className="fbl-product-description-block__label">دربارهٔ محصول</span>
                  <p className="fbl-product-description text-[#77717b] text-sm leading-loose mb-6">
                    {publicDescription}
                  </p>
                </div>
              )}

              {(product.skinType || product.countryOfOrigin) && (
                <div className="fbl-product-facts" aria-label="اطلاعات کلیدی محصول">
                  {product.skinType && (
                    <div className="fbl-product-fact">
                      <span className="fbl-product-fact__label">مناسب برای</span>
                      <strong className="fbl-product-fact__value">{product.skinType}</strong>
                    </div>
                  )}
                  {product.countryOfOrigin && (
                    <div className="fbl-product-fact">
                      <span className="fbl-product-fact__label">کشور سازنده</span>
                      <strong className="fbl-product-fact__value">{product.countryOfOrigin}</strong>
                    </div>
                  )}
                </div>
              )}

              <div className="fbl-product-price-card fbl-product-price-card--v5 bg-white rounded-2xl border border-[#f0dce7] p-5 md:p-6 mb-6 shadow-[0_12px_34px_rgba(67,35,57,.06)]">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
                  <div>
                    <span className="block text-xs text-[#918a95] mb-2">قیمت نهایی محصول</span>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="fbl-product-current-price text-2xl md:text-3xl font-black text-[#28242b]">
                        {isPriced ? formatToman(product.price) : 'به زودی'}
                      </span>
                      {hasDiscount && product.compareAtPrice && (
                        <span className="text-sm font-semibold text-[#a49ba5] line-through decoration-rose-300">
                          {formatToman(product.compareAtPrice)}
                        </span>
                      )}
                    </div>
                  </div>
                  {hasDiscount && (
                    <div className="fbl-product-discount-stack">
                      <span className="inline-flex items-center rounded-full bg-[#fff0f7] px-3 py-1.5 text-xs font-black text-[#c61d70]">
                        {discountPercent.toLocaleString('fa-IR')}٪ تخفیف
                      </span>
                      <span className="fbl-product-savings-note">
                        صرفه‌جویی {formatToman(savingsAmount)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="fbl-product-actions hidden md:grid gap-3">
                  <div className="w-full min-w-0">
                    {isAvailable ? (
                      <AddToCartButton product={product} />
                    ) : product.stock > 0 && !isPriced ? (
                      <div className="fbl-product-unpriced-note" role="status">
                        قیمت این محصول هنوز ثبت نشده است.
                      </div>
                    ) : (
                      <StockNotifyButton productId={product.id} />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <WishlistButton productId={product.id} variant="button" className="min-h-12 min-w-[140px] flex-1" />
                    <ShareButton title={product.name} />
                  </div>
                </div>
                <div className="fbl-product-assurance mt-4 grid grid-cols-2 gap-2 border-t border-[#f1e9ef] pt-4 text-[10px] font-medium text-[#77717b]">
                  <span className="flex items-center gap-1.5"><CheckCircle2 size={13} className="text-emerald-500" /> وضعیت موجودی محصول</span>
                  <span className="flex items-center gap-1.5"><ShieldAlert size={13} className="text-[#c61d70]" /> پرداخت از درگاه امن</span>
                </div>
                <div className="fbl-product-policy-links" aria-label="اطلاعات ارسال و بازگشت کالا">
                  <Link href="/policies/shipping" className="fbl-product-policy-link">
                    <Truck size={16} aria-hidden="true" />
                    <span>شرایط ارسال</span>
                    <ChevronLeft size={14} aria-hidden="true" />
                  </Link>
                  <Link href="/policies/returns" className="fbl-product-policy-link">
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>قوانین بازگشت</span>
                    <ChevronLeft size={14} aria-hidden="true" />
                  </Link>
                </div>
              </div>

            </div>
          </div>

          <ProductSectionNav
            sections={[
              ...(specs.length > 0 ? [{ id: 'product-specifications', label: 'مشخصات' }] : []),
              ...(product.ingredients ? [{ id: 'product-ingredients', label: 'ترکیبات' }] : []),
              ...(product.usage ? [{ id: 'product-usage', label: 'روش استفاده' }] : []),
              ...(product.warnings ? [{ id: 'product-warnings', label: 'هشدارها' }] : []),
              { id: 'product-reviews', label: 'دیدگاه‌ها' },
            ]}
          />
          {hasProductDetails && (
            <>
              <div className="fbl-product-content-heading">
            <span className="fbl-product-content-heading__eyebrow">PRODUCT GUIDE</span>
            <h2 id="fbl-product-content-title">راهنمای محصول</h2>
            <p>مشخصات و اطلاعات ثبت‌شدهٔ محصول را پیش از انتخاب بررسی کن.</p>
          </div>

          <div className="fbl-product-detail-sections fbl-product-detail-sections--v5">
            {specs.length > 0 && (
              <section
                id="product-specifications"
                className="fbl-product-detail-panel fbl-product-detail-panel--specifications"
                aria-labelledby="fbl-product-specifications-title"
              >
                <div className="fbl-product-detail-panel__heading">
                  <span className="fbl-product-detail-panel__index">01</span>
                  <div>
                    <h2 id="fbl-product-specifications-title">مشخصات محصول</h2>
                    <p>جزئیات ثبت‌شده برای این محصول</p>
                  </div>
                </div>
                <dl className="fbl-product-spec-list">
                  {specs.map((spec, i) => (
                    <div className="fbl-product-spec-row" key={`${spec.key}-${i}`}>
                      <dt>{spec.key}</dt>
                      <dd dir="auto">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {product.ingredients && (
              <section
                id="product-ingredients"
                className="fbl-product-detail-panel"
                aria-labelledby="fbl-product-ingredients-title"
              >
                <div className="fbl-product-detail-panel__heading">
                  <span className="fbl-product-detail-panel__index">02</span>
                  <div>
                    <h2 id="fbl-product-ingredients-title"><Droplets size={17} aria-hidden="true" /> ترکیبات</h2>
                    <p>ترکیبات اعلام‌شده برای محصول</p>
                  </div>
                </div>
                <p className="fbl-product-detail-panel__body">{product.ingredients}</p>
              </section>
            )}

            {product.usage && (
              <section
                id="product-usage"
                className="fbl-product-detail-panel"
                aria-labelledby="fbl-product-usage-title"
              >
                <div className="fbl-product-detail-panel__heading">
                  <span className="fbl-product-detail-panel__index">03</span>
                  <div>
                    <h2 id="fbl-product-usage-title"><Sparkles size={17} aria-hidden="true" /> روش استفاده</h2>
                    <p>راهنمای استفادهٔ ثبت‌شده برای محصول</p>
                  </div>
                </div>
                <p className="fbl-product-detail-panel__body">{product.usage}</p>
              </section>
            )}

            {product.warnings && (
              <section
                id="product-warnings"
                className="fbl-product-detail-panel fbl-product-detail-panel--warning"
                aria-labelledby="fbl-product-warnings-title"
              >
                <div className="fbl-product-detail-panel__heading">
                  <span className="fbl-product-detail-panel__index">04</span>
                  <div>
                    <h2 id="fbl-product-warnings-title"><ShieldAlert size={17} aria-hidden="true" /> هشدارهای ایمنی</h2>
                    <p>نکات احتیاطی ثبت‌شده برای محصول</p>
                  </div>
                </div>
                <p className="fbl-product-detail-panel__body">{product.warnings}</p>
              </section>
            )}
              </div>
            </>
          )}

          <div id="product-reviews" className="fbl-product-reviews-anchor fbl-product-reviews-anchor--v5">
            <ProductReviews productId={product.id} />
          </div>

          <FrequentlyBoughtTogether key={product.id} currentProduct={product} fbtProducts={fbtProducts} />

          {relatedProducts.length > 0 && (
            <section className="fbl-related-products mt-16 md:mt-24 border-t border-[#e9e5eb] pt-10" aria-labelledby="fbl-related-title">
              <h2 id="fbl-related-title" className="fbl-related-products__title text-xl font-black text-[#28242b] mb-6">شاید این محصولات هم برات جالب باشن</h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {relatedProducts.map(p => (
                  <Link key={p.id} href={`/products/${p.slug}`} className="fbl-related-product-card group bg-white rounded-xl border border-[#e9e5eb] overflow-hidden hover:shadow-lg transition-all">
                    <div className="relative aspect-square bg-[#fafafc]">
                      {getPublicProductImage(p.mainImage) ? (
                        <Image src={getPublicProductImage(p.mainImage)!} alt={p.name} fill sizes="(max-width: 767px) 45vw, (max-width: 1024px) 23vw, 280px" className="object-contain p-3" />
                      ) : (
                        <Package size={32} className="absolute inset-0 m-auto text-[#c61d70]/20" />
                      )}
                    </div>
                    <div className="p-3">
                      <h3 className="text-xs font-bold text-[#28242b] group-hover:text-[#c61d70] truncate">{p.name}</h3>
                      <span className="text-[11px] font-black text-[#c61d70] mt-1 block">{p.price > 0 ? formatToman(p.price) : 'به زودی'}</span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

        </div>
      </main>

      {isPriced && (
        <div
          className="fbl-product-purchase-bar fbl-product-purchase-bar--v5 md:hidden"
          role="region"
          aria-label={`خرید ${product.name}`}
        >
          <div className="fbl-product-purchase-bar__inner container-custom px-4">
            <div className="fbl-product-purchase-bar__price" aria-live="polite">
              <div className="fbl-product-purchase-bar__price-top">
                <span className="fbl-product-purchase-bar__label">قیمت نهایی</span>
                {hasDiscount && (
                  <span className="fbl-product-purchase-bar__discount">
                    {discountPercent.toLocaleString('fa-IR')}٪ تخفیف
                  </span>
                )}
              </div>
              <strong className="fbl-product-purchase-bar__current-price">
                {formatToman(product.price)}
              </strong>
              {hasDiscount && product.compareAtPrice && (
                <span className="fbl-product-purchase-bar__old-price">
                  {formatToman(product.compareAtPrice)}
                </span>
              )}
            </div>
            <div className="fbl-product-purchase-bar__action">
              {isAvailable ? (
                <AddToCartButton product={product} showQuantity={false} />
              ) : (
                <StockNotifyButton productId={product.id} />
              )}
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}