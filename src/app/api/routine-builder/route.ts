import { NextResponse } from 'next/server';
import { and, desc, eq, gt, gte, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { categories, productVariants, products } from '@/db/schema';
import { generateBeautyRoutineDraft } from '@/lib/ai-text';
import { getPlainProductText, getPublicProductImage } from '@/lib/product-content';
import { validateOrigin, rejectCsrf, getClientIp } from '@/lib/security';
import { rateLimit } from '@/lib/rate-limit';

export const maxDuration = 45;

const requestSchema = z.object({
  routineType: z.enum(['skin', 'hair']),
  profileType: z.enum(['dry', 'oily', 'combination', 'normal', 'sensitive', 'unknown', 'colored']),
  hairTexture: z.enum(['straight', 'wavy', 'curly', 'coily', 'unknown']).default('unknown'),
  goal: z.enum(['hydration', 'oil-balance', 'daily-care', 'radiance', 'scalp-care', 'frizz-control', 'color-care']),
  budget: z.enum(['500000', '1000000', '2000000', 'any']),
  complexity: z.enum(['minimal', 'balanced']),
  fragrancePreference: z.enum(['any', 'prefer-fragrance-free']).default('any'),
  ingredientPreferences: z.array(z.enum(['essential-oils', 'denatured-alcohol', 'retinoids', 'exfoliating-acids'])).max(4).default([]),
}).strict().superRefine((value, context) => {
  const skinGoals = new Set(['hydration', 'oil-balance', 'daily-care', 'radiance']);
  const hairGoals = new Set(['hydration', 'daily-care', 'scalp-care', 'frizz-control', 'color-care']);
  const skinProfiles = new Set(['dry', 'oily', 'combination', 'normal', 'sensitive', 'unknown']);
  const hairProfiles = new Set(['dry', 'oily', 'normal', 'colored', 'unknown']);

  if (value.routineType === 'skin' && (!skinGoals.has(value.goal) || !skinProfiles.has(value.profileType))) {
    context.addIssue({ code: 'custom', message: 'انتخاب‌های روتین پوست با هم سازگار نیستند.' });
  }
  if (value.routineType === 'hair' && (!hairGoals.has(value.goal) || !hairProfiles.has(value.profileType))) {
    context.addIssue({ code: 'custom', message: 'انتخاب‌های روتین مو با هم سازگار نیستند.' });
  }
  if (value.routineType === 'skin' && value.hairTexture !== 'unknown') {
    context.addIssue({ code: 'custom', message: 'بافت مو فقط برای روتین مو قابل انتخاب است.' });
  }
});

const generatedSchema = z.object({
  title: z.string().trim().min(3).max(100),
  intro: z.string().trim().min(12).max(700),
  profileSummary: z.string().trim().min(3).max(300),
  routinePrinciple: z.string().trim().min(8).max(360).default('این برنامه با اولویت سادگی، اطلاعات ثبت‌شده محصولات و انتخاب‌های شما چیده شده است.'),
  editorialNotes: z.array(z.string().trim().min(4).max(240)).max(3).default([]),
  sections: z.array(z.object({
    kind: z.enum(['morning', 'evening', 'washday', 'weekly']),
    title: z.string().trim().min(2).max(90),
    summary: z.string().trim().max(320),
    steps: z.array(z.object({
      productId: z.string().max(80).nullable(),
      title: z.string().trim().min(2).max(90),
      reason: z.string().trim().min(4).max(360),
    }).strict()).max(4),
  }).strict()).min(1).max(3),
  tips: z.array(z.string().trim().min(4).max(280)).max(5),
  provider: z.string().optional(),
}).strict();

function normalizedText(value: unknown): string {
  return getPlainProductText(typeof value === 'string' ? value : '')
    .replace(/[\u200e\u200f\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyProductDomain(product: {
  name: string;
  categoryName: string | null;
  categorySlug: string | null;
  description: string | null;
}, routineType: 'skin' | 'hair'): boolean {
  const category = normalizedText(`${product.categoryName || ''} ${product.categorySlug || ''}`).toLocaleLowerCase('fa-IR');
  const name = normalizedText(product.name).toLocaleLowerCase('fa-IR');
  const description = normalizedText(product.description).toLocaleLowerCase('fa-IR');
  const hairPattern = /مو|hair|shampoo|شامپو|conditioner|نرم.?کننده|ماسک.?مو|hair.?mask|سرم.?مو|روغن.?مو|hair.?oil|leave.?in|curl.?cream|اسپری.?مو|hair.?care/;
  const skinPattern = /پوست|skin|skincare|صورت|تونر|سرم(?!\s*مو)|کرم|صابون|پاک.?کننده|شوینده.?صورت|آبرسان|مرطوب.?کننده|ضد.?آفتاب|فیس.?واش|face.?wash|facial/;

  const categoryHair = hairPattern.test(category);
  const categorySkin = skinPattern.test(category);
  if (categoryHair !== categorySkin) return routineType === 'hair' ? categoryHair : categorySkin;

  const nameHair = hairPattern.test(name);
  const nameSkin = skinPattern.test(name);
  if (nameHair !== nameSkin) return routineType === 'hair' ? nameHair : nameSkin;

  // Description is a final fallback only when it explicitly identifies the product's use.
  const explicitHair = /(برای مو|مخصوص مو|موی سر|hair care|for hair|شامپو|ماسک مو|نرم.?کننده مو)/i.test(description);
  const explicitSkin = /(برای پوست|مخصوص پوست|پوست صورت|برای صورت|skin care|for face|تونر صورت|شوینده صورت)/i.test(description);
  if (explicitHair !== explicitSkin) return routineType === 'hair' ? explicitHair : explicitSkin;
  return false;
}

function isCautiousSensitiveSkinCandidate(product: {
  name: string;
  categoryName: string | null;
  ingredients: string | null;
  warnings: string | null;
}): boolean {
  const identity = normalizedText(`${product.name} ${product.categoryName || ''}`).toLocaleLowerCase('fa-IR');
  const warnings = normalizedText(product.warnings).toLocaleLowerCase('fa-IR');
  const ingredients = normalizedText(product.ingredients).toLocaleLowerCase('fa-IR');
  if (!ingredients) return false;
  const explicitlyUnsuitable = /(برای پوست حساس مناسب نیست|روی پوست حساس استفاده نشود|عدم مصرف برای پوست حساس|برای پوست.?های حساس توصیه نمی.?شود)/i.test(warnings);
  const strongerActives = /(رتینول|رتینوئید|retinol|retinoid|گلیکولیک|glycolic|سالیسیلیک|salicylic|لاکتیک اسید|lactic acid|\baha\b|\bbha\b|\bpha\b|لایه.?بردار|اسکراب|benzoyl peroxide|بنزوئیل پراکسید|peeling)/i.test(ingredients);
  const fragrance = getFragranceStatus(product.ingredients) === 'listed';
  const exfoliatingProduct = /(اسکراب|لایه.?بردار|پیلینگ|peel|exfoliat)/i.test(identity);
  return !explicitlyUnsuitable && !strongerActives && !fragrance && !exfoliatingProduct;
}

type FragranceStatus = 'listed' | 'not-listed-in-recorded-ingredients' | 'not-recorded';
function getFragranceStatus(ingredients: string | null): FragranceStatus {
  const source = normalizedText(ingredients).toLocaleLowerCase('fa-IR');
  if (!source) return 'not-recorded';
  const cleaned = source.replace(/بدون عطر|فاقد عطر|بدون رایحه|فاقد رایحه|fragrance.?free|parfum.?free/gi, '');
  return /(parfum|fragrance|perfume|aroma|عطر|رایحه|اسانس|limonene|linalool|geraniol|citronellol|eugenol|cinnamal|coumarin|alpha.?isomethyl ionone|hexyl cinnamal|benzyl salicylate|hydroxycitronellal|citral|farnesol|anisyl alcohol|benzyl benzoate|benzyl cinnamate|isoeugenol|methyl 2-octynoate|essential oils?|lavandula angustifolia oil|melaleuca alternifolia leaf oil|tea tree oil|eucalyptus globulus leaf oil|mentha piperita oil|peppermint oil|citrus limon peel oil|bergamot oil|rosmarinus officinalis leaf oil|rosemary oil|pelargonium graveolens flower oil|cananga odorata flower oil|lemongrass oil|cedrus atlantica bark oil)/i.test(cleaned)
    ? 'listed'
    : 'not-listed-in-recorded-ingredients';
}

type IngredientPreference = 'essential-oils' | 'denatured-alcohol' | 'retinoids' | 'exfoliating-acids';

const ingredientPreferenceRules: Record<IngredientPreference, { label: string; pattern: RegExp }> = {
  'essential-oils': {
    label: 'روغن‌های اسانسی',
    pattern: /(essential oils?|aromatic oils?|lavandula angustifolia oil|lavandula oil|melaleuca alternifolia leaf oil|tea tree oil|eucalyptus globulus leaf oil|mentha piperita oil|peppermint oil|citrus limon peel oil|bergamot oil|rosmarinus officinalis leaf oil|rosemary oil|pelargonium graveolens flower oil|geranium oil|cananga odorata flower oil|ylang.?ylang oil|cymbopogon flexuosus oil|lemongrass oil|cedrus atlantica bark oil|juniperus communis fruit oil|salvia sclarea oil|clary sage oil|thymus vulgaris oil|thyme oil|origanum vulgare oil|oregano oil|روغن اسانسی|اسانس طبیعی)/i,
  },
  'denatured-alcohol': {
    label: 'الکل دناتوره / اتانول',
    pattern: /(alcohol denat\.?|sd alcohol|denatured alcohol|ethyl alcohol|ethanol|الکل دناتوره|اتانول)/i,
  },
  retinoids: {
    label: 'رتینوئیدها',
    pattern: /(retinol|retinaldehyde|retinal|retinyl palmitate|retinyl propionate|retinyl acetate|retinyl linoleate|hydroxypinacolone retinoate|tretinoin|adapalene|tazarotene|trifarotene|retinoic acid|رتینول|رتینوئید|رتینال)/i,
  },
  'exfoliating-acids': {
    label: 'اسیدهای لایه‌بردار',
    pattern: /(glycolic acid|salicylic acid|lactic acid|mandelic acid|gluconolactone|lactobionic acid|aha\b|bha\b|pha\b|polyhydroxy acid|گلیکولیک اسید|سالیسیلیک اسید|لاکتیک اسید|ماندلیک اسید)/i,
  },
};

function getIngredientPreferenceConflicts(ingredients: string | null, preferences: IngredientPreference[]): string[] {
  if (preferences.length === 0) return [];
  const source = normalizedText(ingredients);
  if (!source) return preferences.map((preference) => ingredientPreferenceRules[preference].label);
  return preferences
    .filter((preference) => ingredientPreferenceRules[preference].pattern.test(source))
    .map((preference) => ingredientPreferenceRules[preference].label);
}

type SuitabilityStatus = 'documented-match' | 'not-documented' | 'not-explicitly-matched';
type GoalEvidenceStatus = 'documented-match' | 'general-care' | 'not-documented';
type GoalEvidence = {
  status: GoalEvidenceStatus;
  label: string;
  source: string;
  evidenceExcerpt: string;
};

function getSuitabilityEvidence(skinType: string | null, profileType: string): { status: SuitabilityStatus; label: string; explicitMismatch: boolean } {
  const source = normalizedText(skinType).toLocaleLowerCase('fa-IR');
  if (!source) return { status: 'not-documented', label: 'تناسب اختصاصی با نوع پوست یا مو در مشخصات ثبت نشده است.', explicitMismatch: false };
  if (profileType === 'unknown') return { status: 'not-explicitly-matched', label: `اطلاعات ثبت‌شده فروشگاه: ${normalizedText(skinType)}`, explicitMismatch: false };
  const tokens: Record<string, RegExp> = {
    dry: /خشک|\bdry\b/,
    oily: /چرب|\boily\b/,
    combination: /مختلط|\bcombination\b/,
    normal: /معمولی|\bnormal\b/,
    sensitive: /حساس|\bsensitive\b/,
    colored: /رنگ.?شده|رنگ شده|\bcolou?red\b|color.?treated/,
  };
  const profileMarkers = /(خشک|\bdry\b|چرب|\boily\b|مختلط|\bcombination\b|معمولی|\bnormal\b|حساس|\bsensitive\b|رنگ.?شده|\bcolou?red\b)/i;
  const genericFit = /همه انواع پوست|انواع پوست|تمام انواع پوست|all skin types|همه انواع مو|انواع مو|تمام انواع مو|all hair types|برای انواع پوست|مناسب انواع پوست/i.test(source);
  const selectedToken = tokens[profileType];
  const clauses = source.split(/[،؛;,.!؟?\n]+|\b(?:but|except|however)\b|اما|ولی/gi).map((part) => part.trim()).filter(Boolean);
  const negativeSuitability = /(نامناسب|غیر.?مناسب|(?:مناسب|متناسب|سازگار).{0,24}(?:نیست|نمی.?باشد|نمی.?شود)|(?:نیست|نمی.?باشد|نمی.?شود).{0,24}(?:مناسب|متناسب|سازگار)|عدم توصیه|توصیه نمی.?شود|استفاده نشود|نباید استفاده|پرهیز شود|اجتناب شود|ممنوع)/i;
  const profileAlternatives: Record<string, string> = {
    dry: 'خشک|\\bdry\\b', oily: 'چرب|\\boily\\b', combination: 'مختلط|\\bcombination\\b',
    normal: 'معمولی|\\bnormal\\b', sensitive: 'حساس|\\bsensitive\\b', colored: 'رنگ.?شده|\\bcolou?red\\b',
  };
  const selectedIsExplicitlyExcluded = Boolean(selectedToken && (
    clauses.some((clause) => selectedToken.test(clause) && negativeSuitability.test(clause)) ||
    new RegExp(`(?:بجز|به[\\u200c ]?جز|به[\\u200c ]?غیر از|به استثنای|مگر|except|excluding).{0,28}(?:${profileAlternatives[profileType] || 'a^'})`, 'i').test(source)
  ));
  if (!selectedIsExplicitlyExcluded && (genericFit || (selectedToken && selectedToken.test(source)))) {
    return { status: 'documented-match', label: `در مشخصات فروشگاه ذکر شده: ${normalizedText(skinType)}`, explicitMismatch: false };
  }
  const explicitMismatch = selectedIsExplicitlyExcluded || profileMarkers.test(source);
  return {
    status: 'not-explicitly-matched',
    label: `تناسب انتخاب‌شده به‌طور مشخص تأیید نشده؛ اطلاعات ثبت‌شده: ${normalizedText(skinType)}`,
    explicitMismatch,
  };
}

function getGoalEvidence(product: {
  name: string;
  categoryName: string | null;
  categorySlug: string | null;
  description: string | null;
  usage: string | null;
  specifications: unknown;
}, goal: string): GoalEvidence {
  const sources: Array<{ label: string; text: string }> = [
    { label: 'عنوان محصول', text: normalizedText(product.name) },
    { label: 'دسته‌بندی فروشگاه', text: normalizedText(`${product.categoryName || ''} ${product.categorySlug || ''}`) },
    { label: 'توضیحات ثبت‌شده فروشگاه', text: normalizedText(product.description) },
    { label: 'روش مصرف ثبت‌شده', text: normalizedText(product.usage) },
  ];
  if (Array.isArray(product.specifications)) {
    for (const item of product.specifications.slice(0, 8)) {
      const key = normalizedText(item?.key);
      const value = normalizedText(item?.value);
      if (key || value) sources.push({ label: `مشخصات ${key}`.trim(), text: value });
    }
  }

  // Daily care is intentionally a general category-level match, not a claim of a specific effect.
  if (goal === 'daily-care') {
    const categoryText = normalizedText(`${product.categoryName || ''} ${product.categorySlug || ''}`);
    return {
      status: 'general-care',
      label: 'در چارچوب مراقبت عمومی و بر اساس دسته‌بندی ثبت‌شده بررسی شده است؛ ادعای اثر اختصاصی ندارد.',
      source: categoryText ? 'دسته‌بندی فروشگاه' : 'نوع محصول',
      evidenceExcerpt: (categoryText || normalizedText(product.name)).slice(0, 180),
    };
  }

  const patterns: Record<string, RegExp> = {
    hydration: /(آبرسان|رطوبت.?رسان|مرطوب.?کننده|آبرسانی|moisturiz(?:er|ing)|hydrati(?:ng|on)|hydrate)/i,
    'oil-balance': /(کنترل چربی|تنظیم چربی|متعادل.?کننده چربی|کاهش چربی|oil.?control|sebum control|mattifying|مات.?کننده)/i,
    radiance: /(روشن.?کننده|شفافیت|درخشان|یکنواخت.?کننده|brightening|radiance|even.?tone)/i,
    'scalp-care': /(پوست سر|اسکالپ|scalp|مراقبت از پوست سر)/i,
    'frizz-control': /(وز مو|ضد.?وز|کنترل وز|frizz.?control|anti.?frizz|smoothing)/i,
    'color-care': /(مو.?های رنگ.?شده|موی رنگ.?شده|رنگ.?شده|محافظ.?رنگ|color.?protect|colour.?protect|color.?treated|colour.?treated)/i,
  };
  const pattern = patterns[goal];
  if (!pattern) return { status: 'not-documented', label: 'برای این هدف، شواهد صریحی در اطلاعات ثبت‌شده محصول پیدا نشد.', source: '', evidenceExcerpt: '' };
  const match = sources.find((source) => {
    if (!source.text) return false;
    const occurrence = source.text.match(pattern);
    if (!occurrence || occurrence.index === undefined) return false;
    const before = source.text.slice(Math.max(0, occurrence.index - 8), occurrence.index);
    const after = source.text.slice(occurrence.index + occurrence[0].length, occurrence.index + occurrence[0].length + 22);
    const directlyNegated = /(?:فاقد|بدون|not|without)\s*$/i.test(before) || /^(?:\s*)(?:نیست|نمی.?باشد|ندارد|توصیه نمی.?شود|not suitable|not intended)/i.test(after);
    return !directlyNegated;
  });
  if (!match) return { status: 'not-documented', label: 'برای این هدف، شواهد مثبت و صریحی در اطلاعات ثبت‌شده محصول پیدا نشد؛ بنابراین محصول به‌عنوان پیشنهاد اختصاصی انتخاب نمی‌شود.', source: '', evidenceExcerpt: '' };
  const occurrence = match.text.match(pattern)?.[0] || '';
  return {
    status: 'documented-match',
    label: `عبارت مرتبط در ${match.label} پیدا شد؛ این فقط بازتاب اطلاعات فروشگاه است و تأیید مستقل اثربخشی نیست.`,
    source: match.label,
    evidenceExcerpt: occurrence ? `${occurrence} — ${match.text.slice(0, 150)}`.slice(0, 180) : match.text.slice(0, 180),
  };
}

function productDataCoverage(product: {
  categoryName: string | null;
  categorySlug: string | null;
  brand: string | null;
  description: string | null;
  skinType: string | null;
  ingredients: string | null;
  usage: string | null;
  warnings: string | null;
  mainImage: string | null;
  price: number;
  stock: number;
  countryOfOrigin: string | null;
  specifications: unknown;
}): { score: number; label: string; fields: Record<string, boolean> } {
  const fields = {
    category: Boolean(normalizedText(product.categoryName || product.categorySlug)),
    brand: Boolean(normalizedText(product.brand)),
    description: Boolean(normalizedText(product.description)),
    suitability: Boolean(normalizedText(product.skinType)),
    ingredients: Boolean(normalizedText(product.ingredients)),
    usage: Boolean(normalizedText(product.usage)),
    warnings: Boolean(normalizedText(product.warnings)),
    image: Boolean(normalizedText(product.mainImage)),
    price: Number.isFinite(product.price) && product.price > 0,
    stock: Number.isFinite(product.stock) && product.stock > 0,
    specifications: Array.isArray(product.specifications) && product.specifications.length > 0,
    countryOfOrigin: Boolean(normalizedText(product.countryOfOrigin)),
  };
  const score = Math.round((Object.values(fields).filter(Boolean).length / Object.keys(fields).length) * 100);
  const label = score >= 84 ? 'فیلدهای بیشتری ثبت شده' : score >= 50 ? 'بخشی از اطلاعات ثبت شده' : 'اطلاعات ثبت‌شده محدود است';
  return { score, label, fields };
}

function safeGeneratedText(value: string, fallback: string, maxLength: number): string {
  const text = normalizedText(value).slice(0, maxLength);
  const unsupportedClaim = /(درمان(?:ی)?\s*(?:قطعی|آکنه|جوش|اگزما|روزاسه|درماتیت|ریزش مو|لک|بیماری)|(?:رفع|از بین بردن)\s*(?:کامل|قطعی)?\s*(?:آکنه|جوش|اگزما|لک|چین.?و.?چروک)|جلوگیری قطعی|تضمین(?: نتیجه)?|نتیجه تضمینی|نتیجه فوری|صددرصد نتیجه)/i;
  return text && !unsupportedClaim.test(text) ? text : fallback;
}

function buildProductEvidenceReason(product: { goalEvidence: GoalEvidence; suitability: { status: SuitabilityStatus } }): string {
  const evidence = product.goalEvidence;
  const goalText = evidence.evidenceExcerpt ? `در «${evidence.source}» محصول عبارت «${evidence.evidenceExcerpt}» ثبت شده است.` : 'دلیل انتخاب فقط بر پایه داده‌های ثبت‌شده فروشگاه است.';
  const suitabilityText = product.suitability.status === 'documented-match'
    ? 'تناسب انتخاب‌شده نیز در فیلد تناسب محصول ذکر شده است.'
    : 'تناسب اختصاصی با نوع انتخاب‌شده از اطلاعات ثبت‌شده قابل تأیید نیست.';
  const goalDisclaimer = evidence.status === 'general-care'
    ? 'این انتخاب در دسته مراقبت عمومی قرار می‌گیرد و ادعای اثر اختصاصی ندارد.'
    : 'وجود این عبارت در اطلاعات فروشگاه به‌تنهایی اثربخشی یا نتیجه را تضمین نمی‌کند.';
  return `${goalText} ${suitabilityText} ${goalDisclaimer}`.slice(0, 360);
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
  };
  return labels[profileType] || 'نوع نامشخص';
}

function hairTextureLabel(texture: string): string {
  const labels: Record<string, string> = {
    straight: 'صاف',
    wavy: 'موج‌دار',
    curly: 'فر',
    coily: 'فر فشرده',
    unknown: 'نامشخص',
  };
  return labels[texture] || 'نامشخص';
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
    const published = await db.select({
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
      countryOfOrigin: products.countryOfOrigin,
      specifications: products.specifications,
      categoryName: categories.name,
      categorySlug: categories.slug,
    })
      .from(products)
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.status, 'published'))
      .orderBy(desc(products.isFeatured), desc(products.createdAt))
      .limit(120);

    // Variant stock is considered separately: a parent product may have zero base stock
    // while one or more active variants remain sellable.
    const variantProductIds = published.filter((product) => product.hasVariants).map((product) => product.id);
    const variantRows = variantProductIds.length > 0
      ? await db.select({ productId: productVariants.productId, price: productVariants.price, stock: productVariants.stock })
          .from(productVariants)
          .where(and(
            inArray(productVariants.productId, variantProductIds),
            eq(productVariants.isActive, true),
            gte(productVariants.stock, 1),
            gt(productVariants.price, 0),
          ))
      : [];

    const variantSummary = new Map<string, { minPrice: number; stock: number; count: number }>();
    for (const variant of variantRows) {
      const current = variantSummary.get(variant.productId);
      if (!current) {
        variantSummary.set(variant.productId, { minPrice: variant.price, stock: variant.stock, count: 1 });
      } else {
        current.minPrice = Math.min(current.minPrice, variant.price);
        current.stock += variant.stock;
        current.count += 1;
      }
    }

    const inventoryReady = published
      .map((product) => {
        const variants = variantSummary.get(product.id);
        const effectiveStock = product.hasVariants ? (variants?.stock || 0) : product.stock;
        const effectivePrice = product.hasVariants && variants ? variants.minPrice : product.price;
        return { ...product, effectiveStock, effectivePrice, availableVariantCount: variants?.count || 0, priceFromVariant: Boolean(product.hasVariants && variants) };
      })
      .filter((product) => product.effectiveStock > 0 && product.effectivePrice > 0);

    const relevant = inventoryReady.filter((product) =>
      classifyProductDomain(product, parsed.routineType) &&
      !(parsed.routineType === 'skin' && parsed.profileType === 'sensitive' && !isCautiousSensitiveSkinCandidate(product))
    );
    const budgetToman = parsed.budget === 'any' ? null : Number(parsed.budget);
    const inBudget = budgetToman === null
      ? relevant
      : relevant.filter((product) => product.effectivePrice <= budgetToman * 10);

    const withFragranceStatus = inBudget.map((product) => ({ ...product, fragranceStatus: getFragranceStatus(product.ingredients) }));
    const fragranceCandidates = parsed.fragrancePreference === 'prefer-fragrance-free'
      ? withFragranceStatus.filter((product) => product.fragranceStatus === 'not-listed-in-recorded-ingredients')
      : withFragranceStatus;
    const preferenceCandidates = fragranceCandidates.filter((product) =>
      getIngredientPreferenceConflicts(product.ingredients, parsed.ingredientPreferences).length === 0
    );

    const scoredCandidates = preferenceCandidates.map((product) => {
      const dataCoverage = productDataCoverage(product);
      const suitability = getSuitabilityEvidence(product.skinType, parsed.profileType);
      const goalEvidence = getGoalEvidence(product, parsed.goal);
      return { ...product, dataCoverage, suitability, goalEvidence };
    });
    const candidates = scoredCandidates.filter((product) => {
      const profileCanBeSupported = parsed.profileType === 'unknown' || product.suitability.status === 'documented-match';
      const goalCanBeSupported = product.goalEvidence.status === 'documented-match' || (parsed.goal === 'daily-care' && product.goalEvidence.status === 'general-care');
      return !product.suitability.explicitMismatch && profileCanBeSupported && goalCanBeSupported &&
        !(parsed.routineType === 'skin' && parsed.profileType === 'sensitive' && product.suitability.status !== 'documented-match');
    }).sort((a, b) => {
      const fitScore = (item: typeof a) => item.suitability.status === 'documented-match' ? 2 : item.suitability.status === 'not-explicitly-matched' ? 1 : 0;
      return fitScore(b) - fitScore(a) || b.dataCoverage.score - a.dataCoverage.score || Number(Boolean(b.usage)) - Number(Boolean(a.usage)) || Number(Boolean(b.ingredients)) - Number(Boolean(a.ingredients));
    }).slice(0, 24);

    const noProductReason = candidates.length > 0 ? null
      : relevant.length === 0 ? 'در حال حاضر محصول منتشرشده و موجودی که با اطمینان به حوزه انتخاب‌شده تعلق داشته باشد پیدا نشد.'
      : inBudget.length === 0 ? 'محصول مرتبط و موجودی در محدوده بودجه انتخاب‌شده پیدا نشد؛ برای جلوگیری از پیشنهاد خارج از بودجه، نتیجه بدون محصول فروشگاهی ساخته شد.'
      : fragranceCandidates.length === 0 ? 'در فهرست ترکیبات ثبت‌شده، گزینه‌ای که ترجیح رایحه را برآورده کند پیدا نشد. نبود نام رایحه هم تضمین بی‌عطر بودن محصول نیست.'
      : preferenceCandidates.length === 0 ? 'با ترجیحات ترکیبات انتخاب‌شده و اطلاعات موجود فروشگاه، گزینه قابل‌بررسی کافی پیدا نشد.'
      : 'در داده‌های ثبت‌شده فروشگاه، محصولی که هم هدف انتخابی و هم تناسب پروفایل را به‌طور روشن پشتیبانی کند پیدا نشد.';

    const catalog = candidates.map((product) => ({
      id: product.id,
      name: normalizedText(product.name).slice(0, 130),
      brand: normalizedText(product.brand).slice(0, 80),
      category: normalizedText(product.categoryName || product.categorySlug || '').slice(0, 100),
      description: normalizedText(product.description).slice(0, 520),
      recordedSuitability: normalizedText(product.skinType).slice(0, 160),
      suitabilityEvidence: product.suitability.status,
      goalEvidence: product.goalEvidence,
      ingredients: normalizedText(product.ingredients).slice(0, 900),
      fragranceEvidence: product.fragranceStatus,
      usage: normalizedText(product.usage).slice(0, 420),
      warnings: normalizedText(product.warnings).slice(0, 360),
      specifications: Array.isArray(product.specifications)
        ? product.specifications.slice(0, 5).map((item) => ({ key: normalizedText(item?.key).slice(0, 55), value: normalizedText(item?.value).slice(0, 120) }))
        : [],
      priceToman: Math.round(product.effectivePrice / 10),
      variantBasedPrice: product.priceFromVariant,
      dataCoverageScore: product.dataCoverage.score,
    }));

    const budgetLabel = budgetToman === null ? 'بدون محدودیت مشخص' : `حداکثر ${budgetToman.toLocaleString('fa-IR')} تومان`;
    const generated = await generateBeautyRoutineDraft({
      routineType: parsed.routineType,
      profileType: profileLabel(parsed.profileType, parsed.routineType),
      hairTexture: parsed.routineType === 'hair' ? hairTextureLabel(parsed.hairTexture) : 'نامرتبط با روتین پوست',
      goal: goalLabel(parsed.goal),
      budgetLabel,
      complexity: parsed.complexity,
      fragrancePreference: parsed.fragrancePreference,
      ingredientPreferences: parsed.ingredientPreferences.map((preference) => ingredientPreferenceRules[preference].label),
      catalog,
    });

    const draft = generatedSchema.parse(generated);
    const allowedKinds = parsed.routineType === 'skin'
      ? new Set(['morning', 'evening', 'weekly'])
      : new Set(['washday', 'weekly', 'morning']);
    let validSections = draft.sections.filter((section) => allowedKinds.has(section.kind) && section.steps.length > 0);
    if (validSections.length === 0 && candidates.length === 0) {
      validSections = [{
        kind: parsed.routineType === 'skin' ? 'morning' : 'washday',
        title: 'شروع ساده و محتاطانه',
        summary: 'چون شواهد کافی برای معرفی محصول فروشگاه پیدا نشد، این بخش فقط راهنمای عمومی است.',
        steps: [{ productId: null, title: parsed.routineType === 'skin' ? 'مراقبت پایه پوست' : 'مراقبت پایه مو', reason: 'برنامه را ساده نگه دار و فقط از روش‌های عمومی متناسب با نیاز خود استفاده کن؛ برای انتخاب محصول خاص، اطلاعات معتبر و کامل آن لازم است.' }],
      }];
    }
    if (validSections.length === 0) throw new Error('AI_ROUTINE_SECTIONS_INVALID');

    const candidatesById = new Map(candidates.map((product) => [product.id, product] as const));
    const selected = new Map<string, (typeof candidates)[number]>();
    const maxProducts = parsed.complexity === 'minimal' ? 3 : 4;
    let selectedTotalToman = 0;

    const sections = validSections.map((section) => ({
      kind: section.kind,
      title: safeGeneratedText(section.title, 'مرحله پیشنهادی', 90),
      summary: safeGeneratedText(section.summary, 'این بخش از برنامه بر اساس انتخاب‌های شما تنظیم شده است.', 320),
      steps: section.steps.slice(0, 4).map((step) => {
        const requestedProduct = step.productId ? candidatesById.get(step.productId) : null;
        if (step.productId && !requestedProduct) {
          return {
            title: safeGeneratedText(step.title, 'مرحله مراقبت', 90),
            reason: 'محصولی از فهرست موجود فروشگاه برای این مرحله تأیید نشد؛ این بخش را بدون پیشنهاد محصول در نظر بگیر.',
            product: null,
          };
        }

        let chosenProduct = requestedProduct;
        let reason = requestedProduct
          ? buildProductEvidenceReason(requestedProduct)
          : safeGeneratedText(step.reason, 'این مرحله برای ساده و منظم نگه‌داشتن برنامه در نظر گرفته شده است.', 360);
        if (requestedProduct && !selected.has(requestedProduct.id)) {
          const priceToman = Math.round(requestedProduct.effectivePrice / 10);
          if (selected.size >= maxProducts) {
            chosenProduct = null;
            reason = 'برای جلوگیری از شلوغ‌شدن روتین، تعداد محصولات پیشنهادی محدود نگه داشته شده است.';
          } else if (budgetToman !== null && selectedTotalToman + priceToman > budgetToman) {
            chosenProduct = null;
            reason = 'برای رعایت سقف بودجه، این مرحله بدون محصول فروشگاهی نمایش داده می‌شود.';
          } else {
            selected.set(requestedProduct.id, requestedProduct);
            selectedTotalToman += priceToman;
          }
        }
        if (requestedProduct && selected.has(requestedProduct.id)) chosenProduct = requestedProduct;

        const productData = chosenProduct ? {
          id: chosenProduct.id,
          name: chosenProduct.name,
          slug: chosenProduct.slug,
          brand: chosenProduct.brand,
          price: chosenProduct.effectivePrice,
          priceToman: Math.round(chosenProduct.effectivePrice / 10),
          stock: chosenProduct.effectiveStock,
          hasVariants: chosenProduct.hasVariants,
          availableVariantCount: chosenProduct.availableVariantCount,
          priceFromVariant: chosenProduct.priceFromVariant,
          mainImage: getPublicProductImage(chosenProduct.mainImage),
          description: normalizedText(chosenProduct.description).slice(0, 650),
          ingredients: normalizedText(chosenProduct.ingredients).slice(0, 1400),
          usage: normalizedText(chosenProduct.usage).slice(0, 650),
          warnings: normalizedText(chosenProduct.warnings).slice(0, 500),
          skinType: normalizedText(chosenProduct.skinType).slice(0, 180),
          countryOfOrigin: normalizedText(chosenProduct.countryOfOrigin).slice(0, 100),
          specifications: Array.isArray(chosenProduct.specifications)
            ? chosenProduct.specifications.slice(0, 8).map((item) => ({ key: normalizedText(item?.key).slice(0, 70), value: normalizedText(item?.value).slice(0, 160) }))
            : [],
          dataCoverage: chosenProduct.dataCoverage,
          suitabilityEvidence: chosenProduct.suitability,
          fragranceEvidence: chosenProduct.fragranceStatus,
          goalEvidence: chosenProduct.goalEvidence,
        } : null;

        return {
          title: safeGeneratedText(step.title, 'مرحله مراقبت', 90),
          reason: chosenProduct ? reason : safeGeneratedText(reason, 'این مرحله بدون محصول مشخص پیشنهاد شده است.', 360),
          product: productData,
        };
      }),
    }));

    // De-duplicate products selected by the model and keep prices anchored to the DB snapshot.
    const selectedProducts = Array.from(selected.values()).map((product) => ({
      id: product.id,
      name: product.name,
      slug: product.slug,
      brand: product.brand,
      price: product.effectivePrice,
      priceToman: Math.round(product.effectivePrice / 10),
      stock: product.effectiveStock,
      hasVariants: product.hasVariants,
      availableVariantCount: product.availableVariantCount,
      priceFromVariant: product.priceFromVariant,
      mainImage: getPublicProductImage(product.mainImage),
      description: normalizedText(product.description).slice(0, 650),
      ingredients: normalizedText(product.ingredients).slice(0, 1400),
      usage: normalizedText(product.usage).slice(0, 650),
      warnings: normalizedText(product.warnings).slice(0, 500),
      skinType: normalizedText(product.skinType).slice(0, 180),
      countryOfOrigin: normalizedText(product.countryOfOrigin).slice(0, 100),
      specifications: Array.isArray(product.specifications)
        ? product.specifications.slice(0, 5).map((item) => ({ key: normalizedText(item?.key).slice(0, 55), value: normalizedText(item?.value).slice(0, 120) }))
        : [],
      dataCoverage: product.dataCoverage,
      suitabilityEvidence: product.suitability,
      fragranceEvidence: product.fragranceStatus,
      goalEvidence: product.goalEvidence,
    }));

    const totalPriceToman = selectedProducts.reduce((sum, product) => sum + product.priceToman, 0);
    if (budgetToman !== null && totalPriceToman > budgetToman) throw new Error('ROUTINE_BUDGET_GUARD_FAILED');
    const averageCoverage = selectedProducts.length > 0
      ? Math.round(selectedProducts.reduce((sum, product) => sum + product.dataCoverage.score, 0) / selectedProducts.length)
      : 0;
    const productsWithoutUsage = selectedProducts.filter((product) => !product.usage).length;
    const productsWithoutIngredients = selectedProducts.filter((product) => !product.ingredients).length;
    const productsWithoutSuitability = selectedProducts.filter((product) => !product.skinType).length;

    const response = NextResponse.json({
      success: true,
      routine: {
        title: safeGeneratedText(draft.title, 'روتین پیشنهادی تو', 100),
        intro: safeGeneratedText(draft.intro, 'این برنامه با توجه به انتخاب‌های شما و اطلاعات فعلی محصولات موجود فروشگاه تنظیم شده است.', 700),
        profileSummary: safeGeneratedText(draft.profileSummary, 'پیشنهاد بر اساس انتخاب‌های ثبت‌شده شما ساخته شده است.', 300),
        routinePrinciple: safeGeneratedText(draft.routinePrinciple, 'اصل این برنامه، سادگی و تکیه بر اطلاعات واقعی ثبت‌شده محصولات است.', 360),
        editorialNotes: draft.editorialNotes.map((note) => safeGeneratedText(note, '', 240)).filter(Boolean).slice(0, 3),
        sections,
        tips: draft.tips.map((tip) => safeGeneratedText(tip, '', 280)).filter(Boolean).slice(0, 5),
        products: selectedProducts,
        totalPriceToman,
        catalogQuality: {
          averageCoverage,
          productsReviewed: selectedProducts.length,
          productsWithoutUsage,
          productsWithoutIngredients,
          productsWithoutSuitability,
          note: 'درصد تکمیل، فقط وجود اطلاعات در فیلدهای فروشگاه را نشان می‌دهد و به معنی ارزیابی علمی یا تضمین اثربخشی محصول نیست.',
        },
        productSelectionNote: selectedProducts.length > 0
          ? 'فقط محصولاتی پیشنهاد شده‌اند که در زمان ساخت برنامه منتشرشده، دارای موجودی و دارای شواهد ثبت‌شده برای هدف انتخابی بوده‌اند. قیمت و موجودی ممکن است تغییر کند؛ پیش از خرید صفحه محصول و سبد را بررسی کن. ترجیحات ترکیبات فقط با فهرست ثبت‌شده مقایسه می‌شوند؛ کامل نبودن فهرست به معنی نبود یک ماده نیست.'
          : (noProductReason || 'محصولی با شواهد کافی برای این ترکیب انتخابی پیدا نشد. این برنامه به‌صورت راهنمای عمومی و بدون پیشنهاد خرید نمایش داده می‌شود.'),
        noProductReason: selectedProducts.length === 0 ? noProductReason : null,
        references: [
          { label: 'راهنمای عمومی مراقبت پوست', organization: 'American Academy of Dermatology', url: 'https://www.aad.org/public/everyday-care/skin-care-basics/care/skin-care-budget' },
          { label: 'راهنمای عمومی مراقبت مو', organization: 'American Academy of Dermatology', url: 'https://www.aad.org/public/everyday-care/hair-scalp-care/hair/healthy-hair-tips' },
          { label: 'اطلاعات درباره رایحه در محصولات آرایشی', organization: 'U.S. Food and Drug Administration', url: 'https://www.fda.gov/cosmetics/cosmetic-ingredients/fragrances-cosmetics' },
        ],
        disclaimer: 'این برنامه راهنمای عمومی مراقبت زیبایی است و تشخیص، پیشگیری یا درمان پزشکی محسوب نمی‌شود. ویژگی‌ها، ترکیبات، روش مصرف و هشدارهای نمایش‌داده‌شده صرفاً بازتاب اطلاعات ثبت‌شده فروشگاه‌اند؛ کامل نبودن اطلاعات به معنی بی‌خطر بودن محصول نیست. برای حساسیت یا مشکل شدید و مداوم، نظر متخصص را در اولویت قرار بده.',
      },
    }, { headers: { 'Cache-Control': 'no-store' } });
    return response;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, message: error.issues[0]?.message || 'انتخاب‌های فرم معتبر نیستند.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    if (error instanceof Error && error.message === 'ROUTINE_BUDGET_GUARD_FAILED') {
      return NextResponse.json({ success: false, message: 'مجموع محصولات پیشنهادی از بودجه انتخاب‌شده بیشتر است. لطفاً گزینه بودجه بالاتر را انتخاب کن.' }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
    }
    if (error instanceof Error && error.message === 'AI_NOT_CONFIGURED') {
      return NextResponse.json({ success: false, message: 'سرویس هوش مصنوعی در محیط سرور پیکربندی نشده است.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    if (error instanceof Error && error.message === 'AI_ROUTINE_SECTIONS_INVALID') {
      return NextResponse.json({ success: false, message: 'ساختار برنامه تولیدشده با نوع روتین سازگار نبود. لطفاً دوباره تلاش کن.' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }
    console.error('[beauty-routine] generation failed', String((error as Error)?.message || error).slice(0, 180));
    return NextResponse.json({ success: false, message: 'ساخت روتین موقتاً ناموفق بود. لطفاً دوباره تلاش کن.' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
