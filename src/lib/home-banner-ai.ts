import 'server-only';

import { randomInt, randomUUID } from 'node:crypto';
import { put } from '@vercel/blob';
import { and, desc, eq, gt } from 'drizzle-orm';
import { db } from '@/lib/db';
import { categories, products, siteSettings } from '@/db/schema';
import { generateArticleCoverArtDirection } from '@/lib/ai-cover-art-direction';
import {
  cleanHomeBannerConfig,
  createDefaultHomeBannerConfig,
  HOME_BANNER_AI_RETAIN_COUNT,
  HOME_BANNER_MAX_SLIDES,
  HOME_BANNER_SETTING_KEY,
  type HomeBannerConfig,
  type HomeBannerSlide,
} from '@/lib/home-banner-config';

// FBL_HOME_BANNER_AI_V18 — coherent FBL campaign generation for the homepage carousel.
const FLUX2_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const FLUX1_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const IMAGE_TIMEOUT_MS = 34_000;

const BRAND_SIGNATURE = [
  'A single coherent signature art direction for one premium beauty retailer; identical visual identity across every campaign.',
  'Restrained palette: warm porcelain ivory, powder blush, dusty rose and muted berry; botanical sage only when relevant.',
  'Premium photoreal commercial beauty photography, soft diffused warm-neutral daylight from upper left, matching white balance, realistic contact shadows, refined glass highlights, tactile stone and matte ceramic materials.',
  'Keep the same photographic grade, light direction, material language and restrained luxury styling in every image; change only the article/product-specific hero subject and relevant props.',
].join(' ');

const FALLBACK_SCENES: Record<string, string[]> = {
  skincare: [
    'A luminous skincare hero composition: one unbranded frosted-glass serum bottle with a precise glass dropper, a sculptural translucent gel ribbon and a few clear water droplets on warm ivory stone, powder-rose glass reflections, tactile macro detail.',
    'An elegant skincare ritual still life with an unbranded moisturizer jar, a clear serum bottle and a silky cream texture swatch, softly folded ivory fabric and a subtle blush ceramic surface, premium studio product photography.',
    'A high-end beauty-science still life with a clear treatment bottle, a carefully staged active-ingredient texture represented by translucent spheres and a clean water-glass refraction, exact skincare subject, restrained rose and ivory palette.',
  ],
  haircare: [
    'A premium haircare campaign with an unbranded treatment bottle, one sculptural flowing strand of glossy healthy hair, a refined wide-tooth comb and a small relevant botanical ingredient detail, warm ivory stone and dusty-rose glass.',
    'A luxurious hair-repair still life featuring a matte ivory hair mask jar, a glossy curved hair strand and a rich silky treatment texture, soft diffused studio light and controlled reflections.',
  ],
  makeup: [
    'A luxury makeup editorial still life with an unbranded powder compact, a precise pigment texture and one elegant makeup brush, refined soft rose-beige color accents, clean ivory stone and premium fashion-beauty photography.',
    'A premium color cosmetics campaign featuring a sculptural lipstick form with no writing, a soft pigment swipe and a satin makeup texture on blush ceramic, dramatic but soft studio highlights.',
  ],
  perfume: [
    'A refined fragrance campaign with a sculptural unbranded glass perfume bottle, luminous clear glass refractions, a subtle botanical note relevant to the scent and warm ivory stone, elegant editorial lighting.',
  ],
  body: [
    'A premium body-care campaign with an unbranded body lotion bottle, a velvety cream texture and a smooth warm-stone surface, powder-blush glass accents and soft luxury studio light.',
  ],
  general: [
    'A premium curated beauty discovery campaign: a small harmonious arrangement of one skincare bottle, one elegant makeup compact and one haircare treatment form, each unbranded and clearly recognizable, warm ivory ceramic and dusty-rose accents.',
    'A refined beauty essentials editorial: three carefully selected unbranded cosmetic forms with distinctive realistic materials, clear serum glass, matte cream ceramic and a subtle botanical detail, one cohesive high-end campaign scene.',
  ],
};

type CampaignProduct = {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  description: string | null;
  ingredients: string | null;
  usage: string | null;
  skinType: string | null;
  categoryName: string | null;
  categorySlug: string | null;
  isFeatured: boolean;
};

type BannerCampaign = {
  title: string;
  alt: string;
  href: string;
  category: 'skincare' | 'haircare' | 'makeup' | 'education';
  visualCategory: keyof typeof FALLBACK_SCENES;
  productId?: string;
  campaignKey: string;
  sourceText: string;
};

function normalizeText(value: string | null | undefined): string {
  return (value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/[\u200e\u200f\uFEFF]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferVisualCategory(product: CampaignProduct): keyof typeof FALLBACK_SCENES {
  const text = `${product.categoryName || ''} ${product.categorySlug || ''} ${product.name} ${product.description || ''} ${product.ingredients || ''}`.toLowerCase();
  if (/عطر|ادکلن|پرفیوم|fragrance|perfume/.test(text)) return 'perfume';
  if (/مو|شامپو|ماسک مو|سرم مو|hair|shampoo|conditioner|haircare/.test(text)) return 'haircare';
  if (/آرایش|میکاپ|ریمل|رژ|پنکیک|کرم پودر|کانسیلر|makeup|lipstick|mascara/.test(text)) return 'makeup';
  if (/بدن|بادی|body|لوسیون بدن/.test(text)) return 'body';
  return 'skincare';
}

function artDirectionCategory(category: keyof typeof FALLBACK_SCENES): 'skincare' | 'haircare' | 'makeup' | 'education' {
  if (category === 'haircare') return 'haircare';
  if (category === 'makeup') return 'makeup';
  if (category === 'skincare' || category === 'body' || category === 'perfume') return 'skincare';
  return 'education';
}

async function loadCandidateProducts(): Promise<CampaignProduct[]> {
  return db.select({
    id: products.id,
    name: products.name,
    slug: products.slug,
    brand: products.brand,
    description: products.description,
    ingredients: products.ingredients,
    usage: products.usage,
    skinType: products.skinType,
    categoryName: categories.name,
    categorySlug: categories.slug,
    isFeatured: products.isFeatured,
  })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(and(eq(products.status, 'published'), gt(products.stock, 0)))
    .orderBy(desc(products.isFeatured), desc(products.updatedAt))
    .limit(60);
}

async function createCampaign(config: HomeBannerConfig): Promise<BannerCampaign> {
  const productsList = await loadCandidateProducts();
  if (productsList.length) {
    const recentProductIds = new Set(config.slides
      .filter((slide) => slide.origin === 'ai' && slide.campaignProductId)
      .map((slide) => slide.campaignProductId));
    const freshCandidates = productsList.filter((item) => !recentProductIds.has(item.id));
    const pool = freshCandidates.length ? freshCandidates : productsList;
    const featured = pool.filter((item) => item.isFeatured);
    const finalPool = featured.length && randomInt(0, 100) < 70 ? featured : pool;
    const product = finalPool[randomInt(0, finalPool.length)];
    const visualCategory = inferVisualCategory(product);
    const category = artDirectionCategory(visualCategory);
    const productName = normalizeText(product.name).slice(0, 100);
    const details = [product.description, product.ingredients, product.usage, product.skinType]
      .map((value) => normalizeText(value))
      .filter(Boolean)
      .join(' | ')
      .slice(0, 2400);

    return {
      title: `کمپین تصویری · ${productName}`.slice(0, 100),
      alt: `تصویر تبلیغاتی اختصاصی فاطمه بیوتی لند برای ${productName}`.slice(0, 160),
      href: `/products/${product.slug}`,
      category,
      visualCategory,
      productId: product.id,
      campaignKey: `product:${product.id}:${Date.now()}`,
      sourceText: details || `محصول زیبایی با نام ${productName} در دسته ${product.categoryName || 'مراقبت و زیبایی'}`,
    };
  }

  const fallbackCategories = Object.keys(FALLBACK_SCENES) as Array<keyof typeof FALLBACK_SCENES>;
  const visualCategory = fallbackCategories[randomInt(0, fallbackCategories.length)];
  const PersianLabels: Record<keyof typeof FALLBACK_SCENES, string> = {
    skincare: 'مراقبت پوست', haircare: 'مراقبت مو', makeup: 'آرایش', perfume: 'عطر و رایحه', body: 'مراقبت بدن', general: 'زیبایی و مراقبت',
  };
  return {
    title: `کمپین تصویری · ${PersianLabels[visualCategory]}`,
    alt: `تصویر تبلیغاتی ${PersianLabels[visualCategory]} با هویت بصری فاطمه بیوتی لند`,
    href: '/products',
    category: artDirectionCategory(visualCategory),
    visualCategory,
    campaignKey: `editorial:${visualCategory}:${Date.now()}`,
    sourceText: `A luxury beauty retail campaign focused on ${visualCategory} products, tactile cosmetic materials and the specific recognizable objects of this beauty category.`,
  };
}

function fallbackVisualConcept(campaign: BannerCampaign): string {
  // Topic-aware English fallback. The Persian product title is used only for matching;
  // it is never inserted into the image-model prompt.
  const source = `${campaign.title} ${campaign.sourceText}`.toLowerCase();
  const topicRules: Array<{ pattern: RegExp; concept: string }> = [
    { pattern: /ضد.?آفتاب|spf|uva|uvb|محافظت.*آفتاب/, concept: 'A premium sunscreen tube as the unmistakable hero object, accompanied by a clear protective skincare texture and a controlled shaft of natural sunlight passing through glass; a precise daily sun-care campaign still life.' },
    { pattern: /هیالورون|آبرسان|خشکی پوست|پوست خشک|سرامید|رطوبت/, concept: 'A hydrating skincare serum dropper beside a translucent cushion of water and a rich clear gel texture, delicate droplets on pale rose glass; a tactile close-up communicating moisture and skin-barrier care.' },
    { pattern: /رتینول|لایه.?بردار|aha|bha|سالیسیلیک|گلیکولیک|لک پوست|تیرگی پوست/, concept: 'A targeted active-skincare still life with an amber treatment serum, a clear exfoliating toner bottle and a luminous macro gel droplet on rose stone; precise cosmetic textures and restrained clinical elegance.' },
    { pattern: /ویتامین.?سی|نیاسینامید|آنتی.?اکسیدان|ترکیبات فعال|مواد موثر|پارابن|سولفات/, concept: 'A macro beauty-science still life with a clear serum bottle, one luminous ingredient droplet and carefully selected botanical or mineral raw materials relevant to the active ingredient; sophisticated glass and tactile detail.' },
    { pattern: /جوش|آکنه|منافذ|پوست چرب|سبوم|جوش.?سرسیاه/, concept: 'A targeted skincare still life with a gentle cleanser bottle, a clear balancing serum dropper and a fresh translucent gel texture on pale stone; recognizable pore-care objects, clean water detail and no face.' },
    { pattern: /تونر|پاک.?کننده|پاکسازی|میسلار|شوینده|آرایش.*پاک/, concept: 'A facial-cleansing editorial still life with a toner bottle, neatly placed cotton pads, a clear cleansing-water splash and soft glass reflections; instantly recognizable cleansing ritual objects.' },
    { pattern: /ریزش مو|شوره|موخوره|شامپو|ماسک مو|مراقبت مو|موهای خشک|موهای فر|کراتین مو/, concept: 'A premium haircare still life with a treatment bottle, one sculptural flowing strand of glossy hair, a refined wide-tooth comb and a relevant ingredient detail; warm directional light emphasizes hair texture.' },
    { pattern: /پنکیک|کرم پودر|رژ لب|ریمل|سایه چشم|آرایش|میکاپ|کانسیلر|براش آرایشی/, concept: 'A polished makeup editorial still life featuring the exact cosmetic format implied by the campaign, a powder or pigment texture, one precise makeup brush and refined rose-beige color accents; no unrelated objects.' },
    { pattern: /عطر|ادکلن|پرفیوم|رایحه/, concept: 'A refined fragrance campaign with one sculptural unbranded glass perfume bottle, luminous clear-glass refractions and a single botanical note relevant to the scent; warm ivory stone and elegant editorial lighting.' },
  ];
  const matched = topicRules.find((rule) => rule.pattern.test(source));
  if (matched) return matched.concept;
  const options = FALLBACK_SCENES[campaign.visualCategory] || FALLBACK_SCENES.general;
  return options[randomInt(0, options.length)];
}

function buildBannerPrompt(campaign: BannerCampaign, visualConcept: string): string {
  const safeConcept = visualConcept.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!safeConcept || /[\u0600-\u06FF]/.test(safeConcept)) {
    throw new Error('HOME_BANNER_AI_PROMPT_MUST_BE_ENGLISH');
  }
  const categoryLabel: Record<BannerCampaign['visualCategory'], string> = {
    skincare: 'skincare and skin-barrier care',
    haircare: 'haircare and hair treatments',
    makeup: 'color cosmetics and makeup',
    perfume: 'fragrance and perfumery',
    body: 'body care',
    general: 'beauty essentials',
  };
  const prefix = [
    'Create an exceptionally polished photoreal commercial homepage hero photograph for a premium beauty retailer; this is one image in a coherent, art-directed brand campaign series.',
    `CAMPAIGN CATEGORY: ${categoryLabel[campaign.visualCategory]}.`,
    BRAND_SIGNATURE,
    'Wide panoramic landscape image, 1536x640 composition; keep the hero product cluster inside the central safe area for desktop and mobile crops.',
  ].join(' ');
  const suffix = [
    'ABSOLUTELY NO TEXT of any kind or language: no Persian or Latin letters, no numbers, typography, slogans, logos, brand names, labels, package printing, pseudo-writing, UI, poster copy, signatures or watermarks. All packaging must be completely blank and unbranded.',
    'Exclude people, faces, hands, offices, desks, laptops, notebooks, paperwork, stationery, keyboards, computers, meeting rooms, generic abstract geometry and unrelated props.',
  ].join(' ');
  const budget = Math.max(130, 1_850 - prefix.length - suffix.length - 40);
  const scene = safeConcept.slice(0, Math.min(560, budget));
  const prompt = `${prefix} CAMPAIGN-SPECIFIC HERO SCENE: ${scene}. ${suffix}`;
  return prompt.length <= 1_900 ? prompt : `${prefix} HERO SCENE: ${scene.slice(0, 220)}. ${suffix}`.slice(0, 1_900);
}

function extractImageBuffer(payload: unknown): Buffer {
  if (payload && typeof payload === 'object') {
    const root = payload as { result?: { image?: unknown }; image?: unknown; success?: boolean };
    const image = root.result?.image ?? root.image;
    if (typeof image === 'string' && image.length > 1000) {
      const buffer = Buffer.from(image, 'base64');
      if (buffer.length >= 20_000) return buffer;
    }
  }
  throw new Error('HOME_BANNER_AI_INVALID_IMAGE_RESPONSE');
}

async function readImageResponse(response: Response): Promise<Buffer> {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return extractImageBuffer(await response.json());
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 20_000) throw new Error('HOME_BANNER_AI_INVALID_BINARY_IMAGE');
  return buffer;
}

async function generateWithFlux2(prompt: string): Promise<Buffer> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) throw new Error('CLOUDFLARE_IMAGE_AI_NOT_CONFIGURED');

  const form = new FormData();
  form.set('prompt', prompt);
  form.set('width', '1536');
  form.set('height', '640');
  form.set('guidance', '4');

  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${FLUX2_MODEL}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
    signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text();
    const error = new Error(`FLUX2_${response.status}: ${body.slice(0, 180)}`) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return readImageResponse(response);
}

async function generateWithFlux1Fallback(prompt: string): Promise<Buffer> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) throw new Error('CLOUDFLARE_IMAGE_AI_NOT_CONFIGURED');

  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${FLUX1_MODEL}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, steps: 8 }),
    signal: AbortSignal.timeout(24_000),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`FLUX1_FALLBACK_${response.status}: ${body.slice(0, 180)}`);
  }
  return readImageResponse(response);
}

async function generateBannerBytes(prompt: string): Promise<Buffer> {
  try {
    return await generateWithFlux2(prompt);
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    // Fall back only when the account/model endpoint is unavailable or rejects the new model schema.
    if (status !== 400 && status !== 404 && status !== 405 && status !== 415) throw error;
    console.warn('[home-banner-ai] FLUX.2 Klein unavailable; falling back to the existing FLUX.1 Schnell model.');
    return generateWithFlux1Fallback(prompt);
  }
}

async function ensureBannerSettingRow(): Promise<void> {
  const defaults = createDefaultHomeBannerConfig();
  await db.insert(siteSettings)
    .values({ key: HOME_BANNER_SETTING_KEY, value: defaults })
    .onConflictDoNothing();
}

export async function getHomeBannerConfig(): Promise<HomeBannerConfig> {
  await ensureBannerSettingRow();
  const [row] = await db.select({ value: siteSettings.value })
    .from(siteSettings)
    .where(eq(siteSettings.key, HOME_BANNER_SETTING_KEY))
    .limit(1);
  return cleanHomeBannerConfig(row?.value) ?? createDefaultHomeBannerConfig();
}

async function persistGeneratedSlide(slide: HomeBannerSlide): Promise<HomeBannerConfig> {
  await ensureBannerSettingRow();
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, HOME_BANNER_SETTING_KEY))
      .for('update');
    const config = cleanHomeBannerConfig(row?.value);
    if (!config) throw new Error('HOME_BANNER_CONFIG_INVALID');

    let slides = [...config.slides];
    const aiSlides = () => slides
      .filter((item) => item.origin === 'ai')
      .sort((a, b) => Date.parse(a.generatedAt || '') - Date.parse(b.generatedAt || ''));

    while (slides.length >= HOME_BANNER_MAX_SLIDES || aiSlides().length >= HOME_BANNER_AI_RETAIN_COUNT) {
      const oldestAi = aiSlides()[0];
      if (!oldestAi) throw new Error('HOME_BANNER_SLIDER_FULL_MANUAL_SLIDES_PROTECTED');
      slides = slides.filter((item) => item.id !== oldestAi.id);
      if (slides.length < HOME_BANNER_MAX_SLIDES && aiSlides().length < HOME_BANNER_AI_RETAIN_COUNT) break;
    }

    slides.push({ ...slide, order: slides.length, active: true });
    slides = slides.map((item, order) => ({ ...item, order }));
    const nextConfig: HomeBannerConfig = { ...config, slides };

    await tx.update(siteSettings)
      .set({ value: nextConfig, updatedAt: new Date() })
      .where(eq(siteSettings.key, HOME_BANNER_SETTING_KEY));

    return nextConfig;
  });
}

export async function generateAndPublishHomeBanner(): Promise<{ slide: HomeBannerSlide; config: HomeBannerConfig }> {
  const currentConfig = await getHomeBannerConfig();
  if (currentConfig.slides.length >= HOME_BANNER_MAX_SLIDES
    && !currentConfig.slides.some((slide) => slide.origin === 'ai')) {
    throw new Error('HOME_BANNER_SLIDER_FULL_MANUAL_SLIDES_PROTECTED');
  }

  const campaign = await createCampaign(currentConfig);
  let visualConcept = fallbackVisualConcept(campaign);
  try {
    visualConcept = await generateArticleCoverArtDirection({
      title: campaign.title,
      category: campaign.category,
      excerpt: campaign.sourceText.slice(0, 900),
      content: campaign.sourceText.slice(0, 3200),
      requestTimeoutMs: 4_000,
    });
  } catch (error) {
    console.warn('[home-banner-ai] Topic-specific text art direction unavailable; deterministic campaign direction used:', String((error as Error)?.message || error).slice(0, 140));
  }

  const prompt = buildBannerPrompt(campaign, visualConcept);
  const bytes = await generateBannerBytes(prompt);
  const generatedAt = new Date().toISOString();
  const fileName = `home-banners/ai/fatemeh-signature-v1/${Date.now()}-${randomUUID()}.png`;
  const blob = await put(fileName, bytes, {
    access: 'public',
    contentType: 'image/png',
    token: process.env.BLOB_READ_WRITE_TOKEN,
    addRandomSuffix: true,
  });

  const slide: HomeBannerSlide = {
    id: `ai-${randomUUID()}`,
    title: campaign.title,
    image: blob.url,
    alt: campaign.alt,
    href: campaign.href,
    active: true,
    order: 99,
    objectPosition: 'center center',
    origin: 'ai',
    generatedAt,
    campaignKey: campaign.campaignKey,
    ...(campaign.productId ? { campaignProductId: campaign.productId } : {}),
  };

  const config = await persistGeneratedSlide(slide);
  console.info(`[home-banner-ai] Generated branded homepage banner (${campaign.visualCategory}) and appended it to the active slider.`);
  return { slide, config };
}
