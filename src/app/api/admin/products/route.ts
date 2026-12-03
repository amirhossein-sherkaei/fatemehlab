import { NextResponse } from 'next/server';
import { validateOrigin, rejectCsrf } from '@/lib/security';
import { db } from '@/lib/db';
import { products } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { productVariantsInputSchema, syncProductVariants } from '@/lib/admin-product-variants';
import { revalidatePath, revalidateTag } from 'next/cache';
import { verifyAdmin } from '@/lib/auth';
import { z } from 'zod';
import { tomanToRial } from '@/lib/currency';

const productSchema = z.object({
  name: z.string().min(2, 'نام محصول حداقل ۲ حرف باشد'),
  slug: z.string().min(2, 'شناسه حداقل ۲ حرف باشد').regex(/^[a-z0-9-]+$/, 'شناسه نامعتبر است'),
  sku: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  price: z.coerce.number().int().min(0, 'قیمت نمی‌تواند منفی باشد').max(214748364, 'قیمت از سقف قابل ذخیره بیشتر است'),
  compareAtPrice: z.preprocess(
    (value) => value === '' || value === null || value === undefined ? null : Number(value),
    z.number().int().positive().max(214748364).nullable(),
  ).optional(),
  stock: z.coerce.number().int().min(0, 'موجودی نمی‌تواند منفی باشد').max(2147483647),
  status: z.enum(['draft', 'published']),
  mainImage: z.string().optional().nullable(),
  gallery: z.array(z.string()).optional().default([]),
  specifications: z.array(z.object({ key: z.string(), value: z.string() })).optional().default([]),
  ingredients: z.string().optional().nullable(),
  usage: z.string().optional().nullable(),
  ...productVariantsInputSchema.shape,
});

function variantErrorMessage(code: string) {
  const messages: Record<string, string> = {
    VARIANT_REQUIRED: 'برای محصول دارای تنوع، حداقل یک ترکیب ثبت کنید.',
    VARIANT_OPTION_NAMES_MISMATCH: 'نام گزینه‌ها باید در تمام تنوع‌ها یکسان باشد.',
    VARIANT_OPTION_VALUE_REQUIRED: 'مقدار گزینه دوم را کامل کنید.',
    VARIANT_OPTION2_NAME_REQUIRED: 'برای مقدار گزینه دوم، نام گزینه دوم را وارد کنید.',
    VARIANT_DUPLICATE_COMBINATION: 'ترکیب مدل و رنگ تکراری است.',
    VARIANT_DUPLICATE_SKU: 'شناسه کالا (SKU) در تنوع‌ها تکراری است.',
    VARIANT_DUPLICATE_ID: 'یک تنوع دوبار در فرم ارسال شده است؛ صفحه را تازه‌سازی کنید.',
    VARIANT_HAS_ORDER_HISTORY: 'مشخصات مدلی که سفارش قبلی دارد قابل تغییر نیست؛ آن را حذف و یک تنوع جدید با مشخصات تازه اضافه کنید.',
    VARIANT_COMPARE_PRICE_INVALID: 'قیمت قبل از تخفیف هر تنوع باید بیشتر از قیمت فروش آن باشد.',
    VARIANT_PRICE_REQUIRED: 'قیمت فروش هر تنوع باید بیشتر از صفر باشد.',
    VARIANT_STOCK_OVERFLOW: 'مجموع موجودی تنوع‌ها از حد مجاز قابل ذخیره بیشتر است.',
    VARIANT_ID_NOT_OWNED: 'شناسه یکی از تنوع‌ها متعلق به این محصول نیست.',
  };
  return messages[code] || 'اطلاعات تنوع محصول معتبر نیست.';
}

export async function POST(req: Request) {
  try {
    const { valid: originValid } = validateOrigin(req);
    if (!originValid) return rejectCsrf(req);

    await verifyAdmin();
    const body = await req.json();
    const validated = productSchema.parse(body);
    if (!validated.hasVariants && validated.compareAtPrice != null && validated.compareAtPrice <= validated.price) {
      return NextResponse.json({ message: 'قیمت قبل از تخفیف باید بیشتر از قیمت فروش باشد.' }, { status: 400 });
    }

    const { hasVariants, variants, ...productData } = validated;
    const newProduct = await db.transaction(async (tx) => {
      const [created] = await tx.insert(products).values({
        ...productData,
        price: tomanToRial(productData.price),
        compareAtPrice: productData.compareAtPrice == null ? null : tomanToRial(productData.compareAtPrice),
      }).returning();
      if (hasVariants) await syncProductVariants(tx, created.id, variants || [], true);
      const [fresh] = await tx.select().from(products).where(eq(products.id, created.id)).limit(1);
      return fresh;
    });

    revalidateTag('products', 'max');
    revalidatePath('/admin/products');
    revalidatePath('/');

    return NextResponse.json({ success: true, product: newProduct });
  } catch (error: any) {
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ message: 'دسترسی غیرمجاز' }, { status: 401 });
    if (error instanceof z.ZodError) return NextResponse.json({ message: error.issues[0].message }, { status: 400 });
    if (error?.cause?.code === '23505' || error?.code === '23505') return NextResponse.json({ message: 'شناسه محصول، ترکیب تنوع یا SKU تکراری است.' }, { status: 400 });
    if (String(error?.message || '').startsWith('VARIANT_')) return NextResponse.json({ message: variantErrorMessage(error.message) }, { status: 400 });
    return NextResponse.json({ message: 'خطا در ثبت محصول' }, { status: 500 });
  }
}