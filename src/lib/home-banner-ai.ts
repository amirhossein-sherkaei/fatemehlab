import 'server-only';

import { randomInt, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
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

// FBL_HOME_BANNER_AI_V18_0_2 — exact product-reference campaigns with high-impact hero art direction.
// FBL_HOME_BANNER_AI_V18 — coherent FBL campaign generation for the homepage carousel.
const FLUX2_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const FLUX1_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const IMAGE_TIMEOUT_MS = 34_000;

const BRAND_SIGNATURE = [
  'FATEMEH BEAUTY LAND signature campaign language: instantly recognizable premium beauty advertising, not a generic ecommerce catalogue photograph.',
  'Consistent brand color grade across the whole campaign family: luminous warm porcelain and pearl ivory, powder blush, confident dusty rose, restrained deep berry accents, with botanical sage only when the actual product story calls for it.',
  'A distinctive editorial lighting signature: sculpted warm key light from upper-left, bright controlled specular highlights, dimensional soft shadows, luminous glass, rich tactile materials and crisp premium retouching.',
  'Use a sophisticated blend of beauty-editorial art direction and high-conversion global cosmetics advertising: confident, sensorial, polished, vivid and expensive-looking without neon, clutter or fantasy effects.',
  'Keep the same color science, highlight roll-off, shadow character, material quality and camera language in every campaign; vary the product-specific set design and visual story, never the brand identity.',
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
  mainImage: string | null;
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
  referenceImageUrl?: string;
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
    mainImage: products.mainImage,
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
    const imageReadyProducts = productsList.filter((item) => Boolean(item.mainImage));
    const eligibleProducts = imageReadyProducts.length ? imageReadyProducts : productsList;
    const recentProductIds = new Set(config.slides
      .filter((slide) => slide.origin === 'ai' && slide.campaignProductId)
      .map((slide) => slide.campaignProductId));
    const freshCandidates = eligibleProducts.filter((item) => !recentProductIds.has(item.id));
    const pool = freshCandidates.length ? freshCandidates : eligibleProducts;
    const featured = pool.filter((item) => item.isFeatured);
    const finalPool = featured.length && randomInt(0, 100) < 70 ? featured : pool;
    const product = finalPool[randomInt(0, finalPool.length)];
    const visualCategory = inferVisualCategory(product);
    const category = artDirectionCategory(visualCategory);
    const productName = normalizeText(product.name).slice(0, 100);
    const details = [
      productName,
      product.brand ? `برند محصول: ${normalizeText(product.brand)}` : '',
      product.categoryName ? `دسته محصول: ${normalizeText(product.categoryName)}` : '',
      product.description,
      product.ingredients,
      product.usage,
      product.skinType,
    ]
      .map((value) => normalizeText(value))
      .filter(Boolean)
      .join(' | ')
      .slice(0, 3200);

    return {
      title: `کمپین تصویری · ${productName}`.slice(0, 100),
      alt: `تصویر تبلیغاتی اختصاصی فاطمه بیوتی لند برای ${productName}`.slice(0, 160),
      href: `/products/${product.slug}`,
      category,
      visualCategory,
      productId: product.id,
      campaignKey: `product:${product.id}:${Date.now()}`,
      sourceText: details || `محصول زیبایی با نام ${productName} در دسته ${product.categoryName || 'مراقبت و زیبایی'}`,
      ...(product.mainImage ? { referenceImageUrl: product.mainImage } : {}),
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
  const compositions = [
    'Use a bold three-quarter camera angle: the hero product sits just right of center, large and unmistakable, with a sweeping category-relevant texture moving diagonally through the foreground and layered sculptural set pieces behind it.',
    'Use a dynamic left-weighted campaign composition: the hero product is large in the left-center, with a controlled splash, fabric movement or pigment gesture creating visual momentum across the full panoramic frame.',
    'Use an immersive close-wide editorial composition: the exact hero product dominates the central third, with one beautiful macro texture in the foreground and two carefully controlled depth layers behind it.',
  ];
  const composition = compositions[randomInt(0, compositions.length)];
  const prefix = [
    'Create a world-class, full-bleed, photorealistic advertising hero image for FATEMEH BEAUTY LAND, a premium beauty retailer. This must look like a major cosmetics launch campaign photographed by an elite commercial beauty studio, never like a plain catalogue packshot or a small product floating in an empty beige room.',
    `CAMPAIGN CATEGORY: ${categoryLabel[campaign.visualCategory]}.`,
    BRAND_SIGNATURE,
    'PANORAMIC ART DIRECTION: exact 1536x640 wide landscape banner, 2.4:1 aspect ratio. Fill the entire canvas with intentional visual storytelling; no giant empty pastel void, no tiny centered object, no poster layout and no blank copy-space area.',
    'VISUAL HIERARCHY: one instantly readable hero product, large and premium, occupying roughly 45–60 percent of the image height. Build a rich but disciplined three-layer scene: tactile foreground detail, sharply focused hero product in the middle plane, and a sophisticated contextual background. Use decisive scale, strong silhouette, depth, controlled contrast and a memorable visual hook.',
    composition,
  ].join(' ');
  const referenceInstruction = campaign.referenceImageUrl
    ? 'PRODUCT REFERENCE IMAGE: input image 0 is the actual product sold by this store. Preserve its recognizable physical identity with high fidelity: exact package silhouette, proportions, cap or closure shape, primary packaging colors, color blocking and product form. Re-stage that same product as a premium advertising hero. Do not replace it with a generic bottle, compact or unrelated package. Do not invent branding or readable label text; keep the label area clean, minimal and typographically blank.'
    : 'PRODUCT ACCURACY: depict the exact product format and category implied by the campaign concept; never substitute an unrelated generic cosmetic object.';
  const suffix = [
    referenceInstruction,
    'CAMPAIGN ENERGY: use two or three purposeful, product-relevant visual ingredients only — for example a glossy hair ribbon, a precise gel or cream swipe, suspended water droplets, a sculptural powder cloud, pigment dust, satin folds, botanical material or a luminous glass refraction. These elements must create an unforgettable commercial image, not clutter.',
    'NO TEXT AT ALL: no Persian or Latin letters, no numbers, no typography, no slogans, no logo, no brand name, no readable label, no package printing, no pseudo-writing, no watermark, no signature, no UI and no poster copy. All visible typography must be absent.',
    'STRICT EXCLUSIONS: no office, no desk, no laptop, no notebook, no stationery, no paperwork, no computer, no generic abstract geometry, no random props, no unrelated products, no people, no faces and no hands.',
    'Professional global beauty advertising photography, precise realistic product geometry, believable material response, refined retouching, natural contact shadows, premium highlight control, crisp focal detail, rich dimensionality and a sophisticated finish.',
  ].join(' ');
  const budget = Math.max(180, 3_900 - prefix.length - referenceInstruction.length - suffix.length - 40);
  const scene = safeConcept.slice(0, Math.min(850, budget));
  const prompt = `${prefix} ARTICLE- AND PRODUCT-SPECIFIC VISUAL STORY: ${scene}. ${suffix}`;
  return prompt.length <= 3_900 ? prompt : `${prefix} VISUAL STORY: ${scene.slice(0, 360)}. ${suffix}`.slice(0, 3_900);
}

const MAX_REFERENCE_BYTES = 6 * 1024 * 1024;
const REFERENCE_TIMEOUT_MS = 8_000;

type SharpPipeline = {
  rotate(): SharpPipeline;
  resize(width: number, height: number, options: { fit: 'contain'; background: string; withoutEnlargement: boolean }): SharpPipeline;
  jpeg(options: { quality: number }): SharpPipeline;
  toBuffer(): Promise<Buffer>;
};
type SharpFactory = (input: Buffer) => SharpPipeline;

function loadSharpFactory(): SharpFactory {
  const requireFromNext = createRequire(path.join(process.cwd(), 'node_modules', 'next', 'package.json'));
  const loaded = requireFromNext('sharp') as SharpFactory | { default?: SharpFactory };
  const factory = typeof loaded === 'function' ? loaded : loaded.default;
  if (typeof factory !== 'function') throw new Error('HOME_BANNER_SHARP_UNAVAILABLE');
  return factory;
}

function isAllowedProductReferenceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    const hostname = url.hostname.toLowerCase();
    return hostname === 'public.blob.vercel-storage.com'
      || hostname.endsWith('.public.blob.vercel-storage.com')
      || hostname === 'fatemehbeautyland.ir'
      || hostname === 'www.fatemehbeautyland.ir'
      || hostname === 'fatemehlab.vercel.app';
  } catch {
    return false;
  }
}

async function prepareProductReferenceImage(referenceUrl?: string): Promise<Buffer | null> {
  if (!referenceUrl) return null;
  if (!isAllowedProductReferenceUrl(referenceUrl)) {
    throw new Error('HOME_BANNER_PRODUCT_REFERENCE_HOST_NOT_ALLOWED');
  }

  try {
    const response = await fetch(referenceUrl, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(REFERENCE_TIMEOUT_MS),
      headers: { Accept: 'image/jpeg,image/png,image/webp,image/avif' },
    });
    if (!response.ok) throw new Error(`REFERENCE_HTTP_${response.status}`);
    const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(contentType)) {
      throw new Error('REFERENCE_CONTENT_TYPE_UNSUPPORTED');
    }
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > MAX_REFERENCE_BYTES) throw new Error('REFERENCE_IMAGE_TOO_LARGE');
    const sourceBytes = Buffer.from(await response.arrayBuffer());
    if (sourceBytes.length < 1_000 || sourceBytes.length > MAX_REFERENCE_BYTES) {
      throw new Error('REFERENCE_IMAGE_SIZE_INVALID');
    }
    const sharp = loadSharpFactory();
    const reference = await sharp(sourceBytes)
      .rotate()
      .resize(480, 480, { fit: 'contain', background: '#ffffff', withoutEnlargement: true })
      .jpeg({ quality: 88 })
      .toBuffer();
    if (reference.length < 1_000 || reference.length > 1_500_000) {
      throw new Error('REFERENCE_IMAGE_CONVERSION_INVALID');
    }
    return reference;
  } catch (error) {
    console.error('[home-banner-ai] Exact product reference preparation failed; refusing to publish a generic substitute:', String((error as Error)?.message || error).slice(0, 180));
    throw new Error('HOME_BANNER_PRODUCT_REFERENCE_PREPARATION_FAILED');
  }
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

async function generateWithFlux2(prompt: string, productReference?: Buffer | null): Promise<Buffer> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) throw new Error('CLOUDFLARE_IMAGE_AI_NOT_CONFIGURED');

  const form = new FormData();
  form.set('prompt', prompt);
  form.set('width', '1536');
  form.set('height', '640');
  form.set('guidance', '4.5');
  if (productReference) {
    form.set('input_image_0', new Blob([new Uint8Array(productReference)], { type: 'image/jpeg' }), 'actual-product-reference.jpg');
  }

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

async function generateBannerBytes(prompt: string, productReference?: Buffer | null): Promise<Buffer> {
  try {
    return await generateWithFlux2(prompt, productReference);
  } catch (error) {
    // Never discard an available real product reference: a text-only fallback would
    // recreate the generic fictional packaging this refinement is designed to fix.
    if (productReference) throw error;
    const status = (error as Error & { status?: number }).status;
    if (status !== 400 && status !== 404 && status !== 405 && status !== 415) throw error;
    console.warn('[home-banner-ai] FLUX.2 Klein unavailable; falling back to the existing FLUX.1 Schnell model without a product reference.');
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
  const productReference = await prepareProductReferenceImage(campaign.referenceImageUrl);
  const bytes = await generateBannerBytes(prompt, productReference);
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
  console.info(`[home-banner-ai] Generated signature campaign banner (${campaign.visualCategory}); exact product reference: ${productReference ? 'used' : 'unavailable'}.`);
  return { slide, config };
}
