import type { MetadataRoute } from 'next';
import { db } from '@/lib/db';
import { products, articles } from '@/db/schema';
import { eq } from 'drizzle-orm';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || 'https://fatemehbeautyland.ir').replace(/\/+$/, '');

  const staticRoutes: MetadataRoute.Sitemap = [
    '', '/about', '/products', '/journal', '/routine-builder', '/contact', '/faq',
    '/policies/privacy', '/policies/returns', '/policies/shipping',
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    changeFrequency: route === '' ? 'weekly' as const : 'monthly' as const,
    priority: route === '' ? 1 : route === '/products' || route === '/journal' || route === '/routine-builder' ? 0.9 : 0.6,
  }));

  const [productsResult, articlesResult] = await Promise.allSettled([
    db.select({ slug: products.slug, updatedAt: products.updatedAt, mainImage: products.mainImage })
      .from(products).where(eq(products.status, 'published')),
    db.select({ slug: articles.slug, updatedAt: articles.updatedAt, coverImage: articles.coverImage })
      .from(articles).where(eq(articles.status, 'published')),
  ]);

  const allProducts = productsResult.status === 'fulfilled' ? productsResult.value : [];
  const allArticles = articlesResult.status === 'fulfilled' ? articlesResult.value : [];
  if (productsResult.status === 'rejected') console.error('[sitemap] Product routes unavailable:', productsResult.reason);
  if (articlesResult.status === 'rejected') console.error('[sitemap] Article routes unavailable:', articlesResult.reason);

  const productRoutes: MetadataRoute.Sitemap = allProducts.map((product) => ({
    url: `${baseUrl}/products/${product.slug}`,
    ...(product.updatedAt ? { lastModified: product.updatedAt } : {}),
    changeFrequency: 'weekly',
    priority: 0.8,
    ...(product.mainImage ? { images: [product.mainImage] } : {}),
  }));

  const articleRoutes: MetadataRoute.Sitemap = allArticles.map((article) => ({
    url: `${baseUrl}/journal/${article.slug}`,
    ...(article.updatedAt ? { lastModified: article.updatedAt } : {}),
    changeFrequency: 'monthly',
    priority: 0.7,
    ...(article.coverImage ? { images: [article.coverImage] } : {}),
  }));

  return [...staticRoutes, ...productRoutes, ...articleRoutes];
}
