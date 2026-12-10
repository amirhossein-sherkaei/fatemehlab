import { NextResponse } from 'next/server';
import { validateOrigin, rejectCsrf } from '@/lib/security';
import { db } from '@/lib/db';
import { products } from '@/db/schema';
import { productVariantsInputSchema, syncProductVariants } from '@/lib/admin-product-variants';
import { eq, sql } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { verifyAdmin } from '@/lib/auth';
import { tomanToRial } from '@/lib/currency';
import { enqueueAdminSms, enqueueRestockNotifications, getSmsAutomationSettings, scheduleSmsOutboxProcessing } from '@/lib/sms-automation';
import { z } from 'zod';

const updateSchema = z.object({
  name: z.string().min(2).max(200),
  slug: z.string().min(2).max(200),
  sku: z.string().optional().nullable(),
  brand: z.string().optional().nullable(),
  countryOfOrigin: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  price: z.number().int().min(0).max(214748364),
  compareAtPrice: z.union([z.number().int().positive().max(214748364), z.null()]).optional(),
  stock: z.number().int().min(0).max(2147483647),
  status: z.enum(['draft', 'published']),
  mainImage: z.string().optional().nullable(),
  gallery: z.array(z.string()).optional().default([]),
  specifications: z.array(z.object({ key: z.string(), value: z.string() })).optional().default([]),
  ingredients: z.string().optional().nullable(),
  usage: z.string().optional().nullable(),
  skinType: z.string().optional().nullable(),
  expiryDate: z.string().optional().nullable(),
  warnings: z.string().optional().nullable(),
  hasVariants: z.boolean().optional(),
  variants: productVariantsInputSchema.shape.variants,
});

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { valid: originValid } = validateOrigin(req);
    if (!originValid) return rejectCsrf(req);

    await verifyAdmin();
    const { id } = await params;
    const parsed = updateSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ message: parsed.error.issues[0]?.message || 'اطلاعات محصول معتبر نیست.' }, { status: 400 });
    }

    const data = parsed.data;
    if (data.hasVariants !== true && data.compareAtPrice != null && data.compareAtPrice <= data.price) {
      return NextResponse.json({ message: 'قیمت قبل از تخفیف باید بیشتر از قیمت فروش باشد.' }, { status: 400 });
    }

    const updateValues = {
      name: data.name,
      slug: data.slug,
      ...(data.sku !== undefined ? { sku: data.sku || null } : {}),
      brand: data.brand || null,
      countryOfOrigin: data.countryOfOrigin || null,
      description: data.description || null,
      price: tomanToRial(data.price),
      compareAtPrice: data.compareAtPrice == null ? null : tomanToRial(data.compareAtPrice),
      stock: data.stock,
      status: data.status,
      mainImage: data.mainImage || null,
      gallery: data.gallery,
      specifications: data.specifications,
      ingredients: data.ingredients || null,
      usage: data.usage || null,
      skinType: data.skinType || null,
      expiryDate: data.expiryDate || null,
      warnings: data.warnings || null,
      updatedAt: new Date(),
    };

    const updatedProduct = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM products WHERE id = ${id} FOR UPDATE`);
      const [before] = await tx.select({ id: products.id, name: products.name, stock: products.stock }).from(products).where(eq(products.id, id)).limit(1);
      const [updated] = await tx.update(products)
        .set(updateValues)
        .where(eq(products.id, id))
        .returning();
      if (!updated) return null;
      if (data.hasVariants !== undefined) {
        await syncProductVariants(tx, id, data.variants || [], data.hasVariants);
      }
      const [fresh] = await tx.select().from(products).where(eq(products.id, id)).limit(1);
      if (before && fresh) {
        const settings = await getSmsAutomationSettings(tx);
        const eventKey = fresh.updatedAt instanceof Date ? fresh.updatedAt.getTime() : Date.now();
        if (before.stock > 0 && fresh.stock === 0) {
          await enqueueAdminSms(tx, {
            idempotencyKey: `inventory-manual-out:${id}:${eventKey}`,
            eventType: 'adminOutOfStock',
            messageText: `هشدار اتمام موجودی\nمحصول: ${fresh.name}\nموجودی محصول توسط مدیر به صفر رسید.\nپنل: fatemehbeautyland.ir/admin/products`,
            metadata: { productId: id, stock: 0 },
          });
        } else if (fresh.stock > 0 && fresh.stock <= settings.thresholds.lowStock && before.stock > settings.thresholds.lowStock) {
          await enqueueAdminSms(tx, {
            idempotencyKey: `inventory-manual-low:${id}:${eventKey}`,
            eventType: 'adminLowStock',
            messageText: `هشدار موجودی کم\nمحصول: ${fresh.name}\nموجودی فعلی: ${fresh.stock}`, 
            metadata: { productId: id, stock: fresh.stock },
          });
        }
        if (before.stock <= 0 && fresh.stock > 0) {
          await enqueueRestockNotifications(tx, { id: fresh.id, name: fresh.name });
        }
      }
      return fresh;
    });

    if (!updatedProduct) {
      return NextResponse.json({ message: 'محصول موردنظر پیدا نشد.' }, { status: 404 });
    }

    scheduleSmsOutboxProcessing(15);
    revalidateTag('products', 'max');
    revalidatePath('/admin/products');
    revalidatePath('/products');
    revalidatePath('/products/' + updatedProduct.slug);
    revalidatePath('/');

    return NextResponse.json({ success: true, product: updatedProduct });
  } catch (error: any) {
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ message: 'دسترسی غیرمجاز' }, { status: 401 });
    if (error?.cause?.code === '23505' || error?.code === '23505') return NextResponse.json({ message: 'شناسه محصول، ترکیب تنوع یا SKU تکراری است.' }, { status: 400 });
    if (String(error?.message || '').startsWith('VARIANT_')) {
      const messages: Record<string, string> = { VARIANT_REQUIRED: 'برای محصول دارای تنوع، حداقل یک ترکیب ثبت کنید.', VARIANT_OPTION_NAMES_MISMATCH: 'نام گزینه‌ها باید در تمام تنوع‌ها یکسان باشد.', VARIANT_OPTION_VALUE_REQUIRED: 'مقدار گزینه دوم را کامل کنید.', VARIANT_OPTION2_NAME_REQUIRED: 'برای مقدار گزینه دوم، نام گزینه دوم را وارد کنید.', VARIANT_DUPLICATE_COMBINATION: 'ترکیب مدل و رنگ تکراری است.', VARIANT_DUPLICATE_SKU: 'شناسه کالا (SKU) در تنوع‌ها تکراری است.', VARIANT_DUPLICATE_ID: 'یک تنوع دوبار در فرم ارسال شده است؛ صفحه را تازه‌سازی کنید.', VARIANT_HAS_ORDER_HISTORY: 'مشخصات مدلی که سفارش قبلی دارد قابل تغییر نیست؛ آن را حذف و یک تنوع جدید با مشخصات تازه اضافه کنید.', VARIANT_COMPARE_PRICE_INVALID: 'قیمت قبل از تخفیف هر تنوع باید بیشتر از قیمت فروش آن باشد.', VARIANT_PRICE_REQUIRED: 'قیمت فروش هر تنوع باید بیشتر از صفر باشد.', VARIANT_STOCK_OVERFLOW: 'مجموع موجودی تنوع‌ها از حد مجاز قابل ذخیره بیشتر است.', VARIANT_ID_NOT_OWNED: 'شناسه یکی از تنوع‌ها متعلق به این محصول نیست.' };
      return NextResponse.json({ message: messages[error.message] || 'اطلاعات تنوع محصول معتبر نیست.' }, { status: 400 });
    }
    console.error('[admin/products/update]', error);
    return NextResponse.json({ message: 'خطا در ویرایش محصول' }, { status: 500 });
  }
}
