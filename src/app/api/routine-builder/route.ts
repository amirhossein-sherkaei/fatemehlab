import { NextResponse } from 'next/server';
import { and, desc, eq, gt, gte } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { categories, products } from '@/db/schema';
import { generateBeautyRoutineDraft } from '@/lib/ai-text';
import { getPlainProductText, getPublicProductImage } from '@/lib/product-content';
import { validateOrigin, rejectCsrf, getClientIp } from '@/lib/security';
import { rateLimit } from '@/lib/rate-limit';

export const maxDuration = 45;

const requestSchema = z.object({
  routineType: z.enum(['skin', 'hair']),
  profileType: z.enum(['dry', 'oily', 'combination', 'normal', 'sensitive', 'unknown', 'colored', 'curly']),
  goal: z.enum(['hydration', 'oil-balance', 'daily-care', 'radiance', 'scalp-care', 'frizz-control', 'color-care']),
  budget: z.enum(['500000', '1000000', '2000000', 'any']),
  complexity: z.enum(['minimal', 'balanced']),
}).strict().superRefine((value, context) => {
  const skinGoals = new Set(['hydration', 'oil-balance', 'daily-care', 'radiance']);
  const hairGoals = new Set(['hydration', 'daily-care', 'scalp-care', 'frizz-control', 'color-care']);
  const skinProfiles = new Set(['dry', 'oily', 'combination', 'normal', 'sensitive', 'unknown']);
  const hairProfiles = new Set(['dry', 'oily', 'normal', 'colored', 'curly', 'unknown']);

  if (value.routineType === 'skin' && (!skinGoals.has(value.goal) || !skinProfiles.has(value.profileType))) {
    context.addIssue({ code: 'custom', message: 'انتخاب‌های روتین پوست با هم سازگار نیستند.' });
  }
  if (value.routineType === 'hair' && (!hairGoals.has(value.goal) || !hairProfiles.has(value.profileType))) {
    context.addIssue({ code: 'custom', message: 'انتخاب‌های روتین مو با هم سازگار نیستند.' });
  }
});

const generatedSchema = z.object({
  title: z.string().trim().min(3).max(100),
  intro: z.string().trim().min(12).max(700),
  profileSummary: z.string().trim().min(3).max(300),
  sections: z.array(z.object({
    kind: z.enum(['morning', 'evening', 'washday', 'weekly']),
    title: z.string().trim().min(2).max(90),
    summary: z.string().trim().max(320),
    steps: z.array(z.object({
      productId: z.string().max(80).nullable(),
      title: z.string().trim().min(2).max(90),
      reason: z.string().trim().min(4).max(360),
    })).max(4),
  })).min(1).max(3),
  tips: z.array(z.string().trim().min(4).max(280)).max(5),
  provider: z.string().optional(),
});

function normalizedText(value: unknown): string {
  return getPlainProductText(typeof value === 'string' ? value : '')
    .replace(/[\u200e\u200f\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isRelevantProduct(product: {
  name: string;
  categoryName: string | null;
  categorySlug: string | null;
  description: string | null;
  skinType: string | null;
}, routineType: 'skin' | 'hair'): boolean {
  const source = normalizedText([
    product.name,
    product.categoryName,
    product.categorySlug,
    product.description,
    product.skinType,
  ].filter(Boolean).join(' ')).toLocaleLowerCase('fa-IR');
  const hairSignal = /مو|hair|shampoo|شامپو|نرم.?کننده|ماسک.?مو/.test(source);
  const skinSignal = /پوست|skin|skincare|صورت|تونر|سرم|کرم|پاک.?کننده|صابون|آبرسان/.test(source);
  return routineType === 'hair' ? hairSignal : skinSignal && !hairSignal;
}

function isCautiousSensitiveSkinCandidate(product: {
  name: string;
  categoryName: string | null;
  ingredients: string | null;
  warnings: string | null;
}): boolean {
  const source = normalizedText([
    product.name,
    product.categoryName,
    product.ingredients,
    product.warnings,
  ].filter(Boolean).join(' ')).toLocaleLowerCase('fa-IR');
  const fragranceAware = source.replace(/بدون عطر|فاقد عطر|بدون رایحه|فاقد رایحه|fragrance.?free|parfum.?free/gi, '');
  const explicitlyUnsuitable = /(برای پوست حساس مناسب نیست|روی پوست حساس استفاده نشود|عدم مصرف برای پوست حساس|برای پوست.?های حساس توصیه نمی.?شود)/i.test(source);
  // Conservatively keep stronger exfoliating/retinoid and fragranced products out of the sensitive-skin shortlist.
  const strongerActives = /(رتینول|رتینوئید|retinol|retinoid|گلیکولیک|glycolic|سالیسیلیک|salicylic|لاکتیک اسید|lactic acid|aha|bha|pha|لایه.?بردار|اسکراب|benzoyl peroxide|بنزوئیل پراکسید)/i.test(fragranceAware);
  const fragrance = /(parfum|fragrance|perfume|عطر|رایحه)/i.test(fragranceAware);
  return !explicitlyUnsuitable && !strongerActives && !fragrance;
}

function profileLabel(profileType: string, routineType: 'skin' | 'hair'): string {
  const labels: Record<string, string> = {
    dry: routineType === 'skin' ? 'پوست خشک' : 'موی خشک',
    oily: routineType === 'skin' ? 'پوست چرب' : 'موی چرب',
    combination: 'پوست مختلط',
    normal: routineType === 'skin' ? 'پوست معمولی' : 'موی معمولی',
    sensitive: 'پوست حساس',
    unknown: 'نوع نامشخص',
    colored: 'موی رنگ‌شده',
    curly: 'موی فر یا مجعد',
  };
  return labels[profileType] || 'نوع نامشخص';
}

function goalLabel(goal: string): string {
  const labels: Record<string, string> = {
    hydration: 'رطوبت‌رسانی و مراقبت ملایم',
    'oil-balance': 'مراقبت متعادل از پوست چرب و مختلط',
    'daily-care': 'مراقبت روزانه و ساده',
    radiance: 'شفافیت ظاهری و یکنواختی ظاهر پوست',
    'scalp-care': 'مراقبت از پوست سر',
    'frizz-control': 'مدیریت وز و نظم ظاهری مو',
    'color-care': 'مراقبت از موهای رنگ‌شده',
  };
  return labels[goal] || 'مراقبت روزانه';
}

export async function POST(request: Request) {
  const { valid: originValid } = validateOrigin(request);
  if (!originValid) return rejectCsrf(request);

  const ip = getClientIp(request);
  const limit = await rateLimit(`beauty-routine:${ip}`, { failClosedOnStoreError: true });
  if (limit.unavailable) {
    return NextResponse.json({ success: false, message: 'سرویس محدودسازی درخواست موقتاً در دسترس نیست. کمی بعد دوباره تلاش کنید.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!limit.success) {
    return NextResponse.json({ success: false, message: 'درخواست‌های ساخت روتین در این بازه زیاد شده است. کمی بعد دوباره امتحان کنید.' }, { status: 429, headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const parsed = requestSchema.parse(await request.json());
    const rows = await db.select({
      id: products.id,
      name: products.name,
      slug: products.slug,
      brand: products.brand,
      description: products.description,
      price: products.price,
      stock: products.stock,
      hasVariants: products.hasVariants,
      mainImage: products.mainImage,
      ingredients: products.ingredients,
      usage: products.usage,
      skinType: products.skinType,
      warnings: products.warnings,
      categoryName: categories.name,
      categorySlug: categories.slug,
    })
      .from(products)
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(and(
        eq(products.status, 'published'),
        gte(products.stock, 1),
        gt(products.price, 0),
      ))
      .orderBy(desc(products.isFeatured), desc(products.createdAt))
      .limit(100);

    const budgetToman = parsed.budget === 'any' ? null : Number(parsed.budget);
    const relevant = rows.filter((product) =>
      isRelevantProduct(product, parsed.routineType) &&
      !(parsed.routineType === 'skin' && parsed.profileType === 'sensitive' && !isCautiousSensitiveSkinCandidate(product))
    );
    const inBudget = budgetToman === null
      ? relevant
      : relevant.filter((product) => product.price <= budgetToman * 10);

    if (relevant.length === 0) {
      return NextResponse.json({
        success: false,
        message: parsed.routineType === 'skin'
          ? 'در حال حاضر محصول منتشرشده و موجود با اطلاعات کافی برای ساخت روتین پوست در فروشگاه پیدا نشد.'
          : 'در حال حاضر محصول منتشرشده و موجود با اطلاعات کافی برای ساخت روتین مو در فروشگاه پیدا نشد.',
      }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
    }

    if (inBudget.length === 0) {
      return NextResponse.json({
        success: false,
        message: 'در حال حاضر محصول مرتبط و موجودی در محدوده بودجه انتخاب‌شده پیدا نشد. بودجه بالاتر یا گزینه «بدون محدودیت» را انتخاب کنید.',
      }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
    }

    const candidates = inBudget.slice(0, 40);
    const catalog = candidates.map((product) => ({
      id: product.id,
      name: normalizedText(product.name).slice(0, 130),
      brand: normalizedText(product.brand).slice(0, 80),
      category: normalizedText(product.categoryName || product.categorySlug || '').slice(0, 80),
      description: normalizedText(product.description).slice(0, 420),
      skinType: normalizedText(product.skinType).slice(0, 100),
      ingredients: normalizedText(product.ingredients).slice(0, 850),
      usage: normalizedText(product.usage).slice(0, 450),
      warnings: normalizedText(product.warnings).slice(0, 420),
      priceToman: Math.round(product.price / 10),
    }));

    const budgetLabel = budgetToman === null ? 'بدون محدودیت مشخص' : `حداکثر ${budgetToman.toLocaleString('fa-IR')} تومان`;
    const generated = await generateBeautyRoutineDraft({
      routineType: parsed.routineType,
      profileType: profileLabel(parsed.profileType, parsed.routineType),
      goal: goalLabel(parsed.goal),
      budgetLabel,
      complexity: parsed.complexity,
      catalog,
    });

    const draft = generatedSchema.parse(generated);
    const candidatesById = new Map(candidates.map((product) => [product.id, product] as const));
    const selected = new Map<string, (typeof candidates)[number]>();
    let selectedTotalToman = 0;

    const sections = draft.sections.map((section) => ({
      kind: section.kind,
      title: normalizedText(section.title).slice(0, 90),
      summary: normalizedText(section.summary).slice(0, 320),
      steps: section.steps.slice(0, 4).flatMap((step) => {
        const product = step.productId ? candidatesById.get(step.productId) : null;
        if (step.productId && !product) {
          console.warn('[beauty-routine] AI referenced a product outside the supplied catalogue; ignored.');
          return [{
            title: normalizedText(step.title).slice(0, 90),
            reason: 'برای این مرحله، محصولی از فهرست موجود فروشگاه با اطمینان کافی تأیید نشد.',
            product: null,
          }];
        }

        let eligibleProduct = product;
        let reason = normalizedText(step.reason).slice(0, 360);
        if (product && !selected.has(product.id)) {
          const priceToman = Math.round(product.price / 10);
          if (budgetToman !== null && selectedTotalToman + priceToman > budgetToman) {
            eligibleProduct = null;
            reason = 'برای حفظ محدوده بودجه انتخاب‌شده، این مرحله بدون محصول مشخص نمایش داده شده است. می‌توانی بودجه بالاتری انتخاب کنی.';
          } else {
            selected.set(product.id, product);
            selectedTotalToman += priceToman;
          }
        }
        if (product && selected.has(product.id)) eligibleProduct = product;

        return [{
          title: normalizedText(step.title).slice(0, 90),
          reason,
          product: eligibleProduct ? {
            id: eligibleProduct.id,
            name: eligibleProduct.name,
            slug: eligibleProduct.slug,
            brand: eligibleProduct.brand,
            price: eligibleProduct.price,
            priceToman: Math.round(eligibleProduct.price / 10),
            stock: eligibleProduct.stock,
            hasVariants: eligibleProduct.hasVariants,
            mainImage: getPublicProductImage(eligibleProduct.mainImage),
            usage: normalizedText(eligibleProduct.usage).slice(0, 650),
            warnings: normalizedText(eligibleProduct.warnings).slice(0, 450),
            skinType: normalizedText(eligibleProduct.skinType).slice(0, 100),
          } : null,
        }];
      }),
    }));

    const selectedProducts = Array.from(selected.values()).map((product) => ({
      id: product.id,
      name: product.name,
      slug: product.slug,
      brand: product.brand,
      price: product.price,
      priceToman: Math.round(product.price / 10),
      stock: product.stock,
      hasVariants: product.hasVariants,
      mainImage: getPublicProductImage(product.mainImage),
      usage: normalizedText(product.usage).slice(0, 650),
      warnings: normalizedText(product.warnings).slice(0, 450),
    }));

    if (selectedProducts.length === 0) {
      return NextResponse.json({
        success: false,
        message: 'هوش مصنوعی نتوانست از محصولات موجود فروشگاه گزینه‌ای با تطبیق کافی پیدا کند. لطفاً نوع هدف را تغییر دهید یا بعداً دوباره تلاش کنید.',
      }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
    }

    const totalPriceToman = selectedProducts.reduce((sum, product) => sum + product.priceToman, 0);
    if (budgetToman !== null && totalPriceToman > budgetToman) {
      throw new Error('ROUTINE_BUDGET_GUARD_FAILED');
    }
    const response = NextResponse.json({
      success: true,
      routine: {
        title: normalizedText(draft.title).slice(0, 100),
        intro: normalizedText(draft.intro).slice(0, 700),
        profileSummary: normalizedText(draft.profileSummary).slice(0, 300),
        sections,
        tips: draft.tips.map((tip) => normalizedText(tip).slice(0, 280)).filter(Boolean).slice(0, 5),
        products: selectedProducts,
        totalPriceToman,
        disclaimer: 'این پیشنهاد یک راهنمای عمومی مراقبت زیبایی است، نه تشخیص یا درمان پزشکی. روش مصرف و هشدارهای درج‌شده در صفحه هر محصول را ملاک قرار دهید. در صورت بروز حساسیت یا مشکل مداوم، با متخصص پوست مشورت کنید.',
      },
    }, { headers: { 'Cache-Control': 'no-store' } });
    return response;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, message: error.issues[0]?.message || 'انتخاب‌های فرم معتبر نیستند.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    if (error instanceof Error && error.message === 'ROUTINE_BUDGET_GUARD_FAILED') {
      return NextResponse.json({ success: false, message: 'مجموع محصولات پیشنهادی از بودجه انتخاب‌شده بیشتر است. لطفاً گزینه بودجه بالاتر را انتخاب کنید.' }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
    }
    if (error instanceof Error && error.message === 'AI_NOT_CONFIGURED') {
      return NextResponse.json({ success: false, message: 'سرویس هوش مصنوعی در محیط سرور پیکربندی نشده است.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    console.error('[beauty-routine] generation failed', String((error as Error)?.message || error).slice(0, 180));
    return NextResponse.json({ success: false, message: 'ساخت روتین موقتاً ناموفق بود. لطفاً دوباره تلاش کنید.' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
