import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { and, asc, count, eq, gt, gte, ilike, inArray, lte, max, or, SQL } from 'drizzle-orm';
import { db } from '@/lib/db';
import { categories, products } from '@/db/schema';
import { getProductSortOrder, PRODUCT_PAGE_SIZE, productCatalogSelection } from '@/lib/product-catalog';
import Header from '@/components/storefront/Header';
import Footer from '@/components/storefront/Footer';
import AdvancedFilters from '@/components/storefront/AdvancedFilters';
import LoadMoreProducts from '@/components/storefront/LoadMoreProducts';
import { ArrowLeft, ArrowUpLeft, CheckCircle2, Search, SlidersHorizontal } from 'lucide-react';
import { HOMEPAGE_COLLECTIONS, getHomepageCollection } from '@/lib/homepage-collections';

export const metadata: Metadata = {
  title: 'محصولات آرایشی و بهداشتی',
  description: 'کالکشن محصولات آرایشی و مراقبتی فاطمه بیوتی لند؛ جست‌وجو، مقایسه و انتخاب آگاهانه محصولات.',
  alternates: { canonical: '/products' },
};

export const instant = false;

type ProductSearchParams = {
  q?: string;
  category?: string;
  skinTypes?: string;
  brands?: string;
  minPrice?: string;
  maxPrice?: string;
  inStock?: string;
  sort?: string;
  collection?: string;
  offers?: string;
  featured?: string;
};

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<ProductSearchParams>;
}) {
  const params = await searchParams;
  const {
    q = '',
    category = '',
    skinTypes = '',
    brands = '',
    minPrice,
    maxPrice,
    inStock,
    sort = 'newest',
    collection = '',
    offers = '',
    featured = '',
  } = params;

  const searchTerm = q.trim().slice(0, 120);
  const [brandRows, skinTypeRows, priceRows, categoryRows] = await Promise.all([
    db.select({ brand: products.brand }).from(products)
      .where(and(eq(products.status, 'published'), gt(products.price, 0)))
      .groupBy(products.brand).orderBy(asc(products.brand)),
    db.select({ skinType: products.skinType }).from(products)
      .where(and(eq(products.status, 'published'), gt(products.price, 0)))
      .groupBy(products.skinType).orderBy(asc(products.skinType)),
    db.select({ maxPrice: max(products.price) }).from(products)
      .where(and(eq(products.status, 'published'), gt(products.price, 0))),
    db.select({ id: categories.id, name: categories.name, slug: categories.slug })
      .from(categories)
      .innerJoin(products, eq(categories.id, products.categoryId))
      .where(and(eq(products.status, 'published'), gt(products.price, 0)))
      .groupBy(categories.id, categories.name, categories.slug)
      .orderBy(asc(categories.name)),
  ]);

  const uniqueBrands = brandRows.map((row) => row.brand).filter((value): value is string => Boolean(value?.trim()));
  const uniqueSkinTypes = skinTypeRows.map((row) => row.skinType).filter((value): value is string => Boolean(value?.trim()));
  const highestPrice = Math.max(Number(priceRows[0]?.maxPrice ?? 0), 5_000_000);
  const selectedCategory = categoryRows.find((item) => item.slug === category);
  const selectedCollection = collection ? getHomepageCollection(collection) : undefined;
  const invalidCategory = Boolean(category && !selectedCategory);
  const invalidCollection = Boolean(collection && !selectedCollection);

  const conditions: SQL[] = [eq(products.status, 'published')];
  if (searchTerm) {
    conditions.push(or(
      ilike(products.name, `%${searchTerm}%`),
      ilike(products.description, `%${searchTerm}%`),
      ilike(products.brand, `%${searchTerm}%`),
    )!);
  }
  if (selectedCategory) conditions.push(eq(products.categoryId, selectedCategory.id));
  if (selectedCollection) conditions.push(inArray(products.slug, [...selectedCollection.slugs]), gt(products.price, 0));
  if (offers === '1') {
    conditions.push(gt(products.price, 0), gt(products.compareAtPrice, products.price), gte(products.stock, 1));
  }
  if (featured === '1') {
    conditions.push(eq(products.isFeatured, true), gt(products.price, 0));
  }

  const brandList = brands.split(',').map((value) => value.trim()).filter(Boolean);
  if (brandList.length > 0) conditions.push(inArray(products.brand, brandList));

  const skinTypeList = skinTypes.split(',').map((value) => value.trim()).filter(Boolean);
  if (skinTypeList.length > 0) conditions.push(inArray(products.skinType, skinTypeList));

  const minPriceValue = minPrice && Number.isFinite(Number(minPrice)) ? Math.max(0, Math.floor(Number(minPrice))) : null;
  const maxPriceValue = maxPrice && Number.isFinite(Number(maxPrice)) ? Math.max(0, Math.floor(Number(maxPrice))) : null;
  if (minPriceValue !== null) conditions.push(gte(products.price, minPriceValue));
  if (maxPriceValue !== null) conditions.push(lte(products.price, maxPriceValue));
  if (inStock === 'true') {
    conditions.push(gte(products.stock, 1), gt(products.price, 0));
  }

  let dbProducts: any[] = [];
  let totalResults = 0;
  if (!invalidCategory && !invalidCollection) {
    const [countRows, productRows] = await Promise.all([
      db.select({ total: count() }).from(products).where(and(...conditions)),
      db.select(productCatalogSelection).from(products).where(and(...conditions))
        .orderBy(...getProductSortOrder(sort)).limit(PRODUCT_PAGE_SIZE),
    ]);
    totalResults = Number(countRows[0]?.total ?? 0);
    dbProducts = productRows;
  }

  const filterData = {
    categories: categoryRows,
    brands: uniqueBrands,
    skinTypes: uniqueSkinTypes,
    maxPrice: highestPrice,
  };

  const initialQueryParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (typeof value === 'string' && value.trim()) initialQueryParams.set(key, value);
  });
  const initialQuery = initialQueryParams.toString();

  const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || 'https://fatemehbeautyland.ir').replace(/\/+$/, '');
  const jsonLdCollection = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'محصولات فاطمه بیوتی لند',
    description: 'کالکشن محصولات آرایشی و مراقبتی فاطمه بیوتی لند',
    url: `${baseUrl}/products`,
    numberOfItems: totalResults,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: totalResults,
      itemListElement: dbProducts.map((product, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: `${baseUrl}/products/${product.slug}`,
        name: product.name,
      })),
    },
  };

  return (
    <div className="fbl-catalog-page fbl-catalog-page--v261 fbl-catalog-page--v27 min-h-screen flex flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdCollection) }} />
      <Header />
      <main className="flex-1 pb-24 md:pb-16">
        <section className="fbl-catalog-hero fbl-catalog-hero--v261">
          <div className="fbl-catalog-hero__ornament" aria-hidden="true" />
          <div className="container-custom fbl-catalog-hero__inner">
            <nav className="fbl-catalog-breadcrumb" aria-label="مسیر صفحه">
              <Link href="/">خانه</Link>
              <ArrowLeft size={13} aria-hidden="true" />
              <span aria-current="page">محصولات</span>
            </nav>
            <div className="fbl-catalog-hero__copy">
              <span className="fbl-catalog-eyebrow" dir="ltr"><i aria-hidden="true" /><span>FATEMEH BEAUTY LAND</span><b>/</b><span>THE COLLECTION</span></span>
              <h1>زیبایی، با انتخابی آگاهانه.</h1>
              <p>محصولات را با آرامش ببینید، جزئیات را مقایسه کنید و انتخابی متناسب با نیاز خود داشته باشید.</p>
              <div className="fbl-catalog-hero__footnote" aria-label="مراقبت روزانه با انتخاب آگاهانه">
                <span>مراقبت روزانه</span>
                <span aria-hidden="true" />
                <strong>انتخاب آگاهانه</strong>
              </div>
            </div>
            <div className="fbl-catalog-hero__seal" aria-hidden="true">
              <Image
                src="/logo.png"
                alt=""
                width={120}
                height={120}
                sizes="120px"
                className="fbl-catalog-hero__seal-logo"
              />
              <small>CARE · BEAUTY · YOU</small>
            </div>
          </div>
        </section>

        <section className="container-custom fbl-catalog-main fbl-catalog-main--v261 px-4 md:px-6" aria-labelledby="fbl-catalog-section-title">
          <div className="fbl-catalog-overview fbl-catalog-overview--v261">
            <div className="fbl-catalog-overview__copy">
              <span className="fbl-catalog-overline">DISCOVER YOUR ROUTINE</span>
              <h2 id="fbl-catalog-section-title">انتخابی که با نیازت هماهنگ است</h2>
              <p>نام محصول، برند یا نیاز مراقبتی‌ات را جست‌وجو کن؛ بعد نتایج را با فیلترهای دقیق‌تر محدود کن.</p>
            </div>
            <form action="/products" method="get" role="search" className="fbl-catalog-search fbl-catalog-search--v261">
              <label className="sr-only" htmlFor="fbl-product-search">جست‌وجوی محصولات</label>
              <Search size={19} aria-hidden="true" />
              <input id="fbl-product-search" type="search" name="q" defaultValue={searchTerm}
                placeholder="نام محصول یا برند..." autoComplete="off" />
              {category && <input type="hidden" name="category" value={category} />}
              {collection && <input type="hidden" name="collection" value={collection} />}
              {offers && <input type="hidden" name="offers" value={offers} />}
              {featured && <input type="hidden" name="featured" value={featured} />}
              {brands && <input type="hidden" name="brands" value={brands} />}
              {skinTypes && <input type="hidden" name="skinTypes" value={skinTypes} />}
              {minPrice && <input type="hidden" name="minPrice" value={minPrice} />}
              {maxPrice && <input type="hidden" name="maxPrice" value={maxPrice} />}
              {inStock && <input type="hidden" name="inStock" value={inStock} />}
              {sort && <input type="hidden" name="sort" value={sort} />}
              <button type="submit" aria-label="جست‌وجوی محصولات"><span>جست‌وجو</span><ArrowUpLeft size={18} aria-hidden="true" /></button>
            </form>
          </div>

          <div className="fbl-catalog-discovery-points" aria-label="امکانات جست‌وجوی محصولات">
            <div><span className="fbl-catalog-discovery-points__icon"><Search size={16} aria-hidden="true" /></span><span><strong>جست‌وجوی سریع</strong><small>نام محصول یا برند</small></span></div>
            <div><span className="fbl-catalog-discovery-points__icon"><SlidersHorizontal size={16} aria-hidden="true" /></span><span><strong>فیلترهای دقیق</strong><small>برند، نوع پوست و قیمت</small></span></div>
            <div><span className="fbl-catalog-discovery-points__icon"><CheckCircle2 size={16} aria-hidden="true" /></span><span><strong>انتخاب آگاهانه</strong><small>بررسی موجودی و جزئیات</small></span></div>
          </div>

          <nav className="container-custom mt-5 flex flex-wrap items-center gap-2 rounded-2xl border border-[#ead4df] bg-white/80 p-3 shadow-[0_6px_20px_rgba(106,45,73,.04)]" aria-label="مجموعه‌های واقعی فروشگاه">
            <span className="ml-1 text-[10px] font-black text-[#815b6d]">مجموعه‌های فروشگاه</span>
            <Link href="/products" className={`rounded-full border px-3 py-2 text-[10px] font-extrabold transition-colors ${!collection ? 'border-[#a92c66] bg-[#a92c66] text-white' : 'border-[#ecd8e2] bg-[#fff8fb] text-[#775565] hover:border-[#c77c9e]'}`}>همه</Link>
            {HOMEPAGE_COLLECTIONS.map((item) => (
              <Link key={item.key} href={`/products?collection=${item.key}`} className={`rounded-full border px-3 py-2 text-[10px] font-extrabold transition-colors ${collection === item.key ? 'border-[#a92c66] bg-[#a92c66] text-white' : 'border-[#ecd8e2] bg-[#fff8fb] text-[#775565] hover:border-[#c77c9e]'}`}>
                {item.label}
              </Link>
            ))}
          </nav>

          {categoryRows.length > 0 && (
            <nav className="fbl-catalog-category-rail fbl-catalog-category-rail--v261" aria-label="دسته‌بندی سریع محصولات">
              <span className="fbl-catalog-category-rail__label">دسته‌بندی‌ها</span>
              <Link href="/products" className={!category ? 'is-active' : ''}>همه محصولات</Link>
              {categoryRows.map((item) => {
                const nextParams = new URLSearchParams(initialQuery);
                nextParams.set('category', item.slug);
                return <Link key={item.id} href={`/products?${nextParams.toString()}`} className={category === item.slug ? 'is-active' : ''}>{item.name}</Link>;
              })}
            </nav>
          )}

          <div className="fbl-catalog-results-heading fbl-catalog-results-heading--v27" aria-live="polite">
            <div>
              <span className="fbl-catalog-overline">THE BEAUTY EDIT</span>
              <h2>{selectedCategory?.name || selectedCollection?.label || (offers === '1' ? 'پیشنهادهای تخفیف‌دار' : featured === '1' ? 'محصولات منتخب فروشگاه' : searchTerm ? `نتایج جست‌وجوی «${searchTerm}»` : 'همهٔ محصولات')}</h2>
              <p>{selectedCollection?.description || (offers === '1' ? 'محصولات دارای قیمت قبلی و قیمت فروش ثبت‌شده و موجودی قابل سفارش.' : featured === '1' ? 'محصولاتی که در پنل مدیریت به‌عنوان منتخب مشخص شده‌اند.' : 'محصولات را مقایسه کن و جزئیات هر انتخاب را پیش از خرید ببین.')}</p>
            </div>
            <div className="fbl-catalog-results-heading__count">
              <strong>{totalResults.toLocaleString('fa-IR')}</strong>
              <span>نتیجه</span>
            </div>
          </div>

          <div className="fbl-catalog-results-layout fbl-catalog-results-layout--v261">
            <AdvancedFilters data={filterData} totalResults={totalResults} />
            {dbProducts.length === 0 ? (
              <div className="fbl-catalog-empty" role="status" aria-live="polite">
                <span className="fbl-catalog-empty__icon"><Search size={25} aria-hidden="true" /></span>
                <span className="fbl-catalog-overline">NO MATCHING PRODUCTS</span>
                <h2>محصولی با این مشخصات پیدا نشد.</h2>
                <p>عبارت جست‌وجو را کوتاه‌تر کن یا فیلترهای انتخاب‌شده را بردار تا گزینه‌های بیشتری ببینی.</p>
                <Link href="/products">حذف همهٔ فیلترها و مشاهدهٔ محصولات <ArrowLeft size={15} aria-hidden="true" /></Link>
              </div>
            ) : (
              <LoadMoreProducts
                key={JSON.stringify(params)}
                initialProducts={dbProducts as any[]}
                queryString={initialQuery}
                initialHasMore={totalResults > dbProducts.length}
              />
            )}
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
