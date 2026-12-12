import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { products, productVariants } from '@/db/schema';
import { verifyAdmin } from '@/lib/auth';
import { auditProductMedia, normalizeProductImageUrl } from '@/lib/product-media';

export async function GET() {
  try {
    await verifyAdmin();

    const [productRows, variantRows] = await Promise.all([
      db.select({
        id: products.id,
        name: products.name,
        slug: products.slug,
        status: products.status,
        hasVariants: products.hasVariants,
        mainImage: products.mainImage,
        gallery: products.gallery,
        updatedAt: products.updatedAt,
      }).from(products).orderBy(desc(products.updatedAt)),
      db.select({
        productId: productVariants.productId,
        image: productVariants.image,
      }).from(productVariants)
        .where(eq(productVariants.isActive, true))
        .orderBy(asc(productVariants.sortOrder)),
    ]);

    const variantsByProduct = new Map<string, Array<{ image: string | null }>>();
    for (const variant of variantRows) {
      const current = variantsByProduct.get(variant.productId) || [];
      current.push({ image: variant.image });
      variantsByProduct.set(variant.productId, current);
    }

    const uniqueUrls = new Set<string>();
    let totalImageReferences = 0;
    let duplicateReferences = 0;
    let invalidReferences = 0;
    let productsWithImages = 0;
    let productsWithoutImages = 0;
    let productsUsingFallbackCover = 0;
    let activeVariantImageReferences = 0;

    const reports = productRows.map((product) => {
      const variants = variantsByProduct.get(product.id) || [];
      const audit = auditProductMedia({
        mainImage: product.mainImage,
        gallery: product.gallery,
        variantImages: variants.map((variant) => variant.image),
      });

      totalImageReferences += audit.totalReferences;
      duplicateReferences += audit.duplicateCount;
      invalidReferences += audit.invalidCount;
      activeVariantImageReferences += variants.filter((variant) => Boolean(normalizeProductImageUrl(variant.image))).length;
      for (const image of audit.images) uniqueUrls.add(image);
      if (audit.hasImage) productsWithImages += 1;
      else productsWithoutImages += 1;
      if (audit.usesFallbackCover) productsUsingFallbackCover += 1;

      return {
        id: product.id,
        name: product.name,
        slug: product.slug,
        status: product.status,
        hasVariants: product.hasVariants,
        variantCount: variants.length,
        hasMainImage: audit.hasMainImage,
        primaryImage: audit.primaryImage,
        images: audit.images,
        galleryImages: audit.galleryImages,
        variantImages: audit.variantImages,
        totalReferences: audit.totalReferences,
        duplicateCount: audit.duplicateCount,
        invalidCount: audit.invalidCount,
        issues: audit.issues,
        updatedAt: product.updatedAt,
      };
    });

    return NextResponse.json({
      success: true,
      generatedAt: new Date().toISOString(),
      summary: {
        totalProducts: reports.length,
        productsWithImages,
        productsWithoutImages,
        productsUsingFallbackCover,
        totalImageReferences,
        uniqueImageCount: uniqueUrls.size,
        duplicateReferences,
        invalidReferences,
        activeVariantImageReferences,
      },
      products: reports,
    }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (error) {
    if (error instanceof Error && (error.message === 'UNAUTHORIZED' || error.message === 'FORBIDDEN')) {
      return NextResponse.json({ success: false, message: 'دسترسی غیرمجاز' }, { status: error.message === 'FORBIDDEN' ? 403 : 401 });
    }
    console.error('[admin/media]', error);
    return NextResponse.json({ success: false, message: 'خطا در بررسی تصاویر محصولات' }, { status: 500 });
  }
}
