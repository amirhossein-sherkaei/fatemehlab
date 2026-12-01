import { randomUUID } from 'node:crypto';
import { put } from '@vercel/blob';
import { generateArticleCoverArtDirection, extractCoverSourceText } from '@/lib/ai-cover-art-direction';

// FBL_ARTICLE_COVER_AUTOMATION_V17 — fixed brand identity + bounded scheduled generation.

const CLOUDFLARE_API_URL = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-1-schnell`;

const CATEGORY_VISUALS: Record<string, string> = {
  skincare: 'a focused skincare still life with the exact relevant skincare product, a clear glass serum dropper, a soft water or gel texture and only topic-relevant supporting ingredients',
  haircare: 'a premium haircare still life with the specific treatment bottle, flowing glossy hair strands, a refined comb and an ingredient detail relevant to the topic',
  makeup: 'a refined makeup editorial still life with the exact cosmetic items relevant to the article, elegant powder texture, precise pigment and carefully controlled makeup tools',
  'buying-guide': 'a clear editorial comparison of the actual beauty product types discussed in the article, arranged as distinct relevant objects with no unrelated props',
  education: 'a specific beauty-editorial still life built from recognizable skincare, haircare or makeup objects that directly represent the article topic',
};

const GENERIC_VISUAL_PATTERN = /\b(office|workspace|writing desk|office desk|laptop|notebook|stationery|meeting room|paperwork|keyboard|computer screen|business meeting|person working|generic abstract|abstract geometric|geometric blobs|random geometric shapes)\b/i;

/**
 * The permanent Fatemeh Beauty Land cover system.
 * Only the article-specific subject and composition may vary between covers.
 */
const FATEMEH_BEAUTY_COVER_IDENTITY = [
  'FATEMEH BEAUTY LAND SIGNATURE STYLE — same across every cover: warm porcelain ivory and powder-blush base, restrained dusty-rose and muted-berry accents; botanical sage only when genuinely relevant.',
  'Soft diffused warm-neutral daylight from upper-left, gentle realistic shadows, consistent warm white balance and refined editorial contrast.',
  'Matte ivory ceramic or stone, clear or subtle rose glass, realistic cosmetic textures; premium photoreal editorial still life, intentional asymmetry and clean negative space.',
  'One article-specific hero subject plus 1–3 relevant props. Keep palette, lighting, materials and photographic grade constant; vary the actual subject to match the article exactly.',
].join(' ');

export interface ArticleCoverExecutionOptions {
  /** Hard budget for model calls before the final Blob upload. */
  maxDurationMs?: number;
  /** Per-provider timeout for article-specific art direction. */
  artDirectionTimeoutMs?: number;
  /** Timeout for one Cloudflare image-generation request. */
  imageTimeoutMs?: number;
  /** Number of composition attempts. Scheduled automation should use 1. */
  maxAttempts?: number;
}

export interface ArticleCoverContext {
  excerpt?: string | null;
  content?: string | null;
  execution?: ArticleCoverExecutionOptions;
}

function normalizePersian(value: string): string {
  return value
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200e\u200f\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeFallbackVisualConcept(title: string, category: string, excerpt: string, content: string): string {
  const source = normalizePersian(`${title} ${excerpt} ${content}`).toLowerCase();
  const rules: Array<{ pattern: RegExp; concept: string }> = [
    {
      pattern: /ضد.?آفتاب|spf|uva|uvb|اشعه.*آفتاب|محافظت.*آفتاب/,
      concept: 'A premium sunscreen tube as the unmistakable hero object, accompanied by a clear protective skincare texture and a controlled shaft of natural sunlight passing through glass; a precise cosmetic still life that communicates daily UV protection.',
    },
    {
      pattern: /هیالورون|آبرسان|آبرسانی|خشکی پوست|پوست خشک|سرامید|رطوبت/,
      concept: 'A hydrating skincare serum dropper beside a translucent cushion of water and a rich clear gel texture, with delicate droplets on pale rose glass; a tactile close-up that communicates moisture, barrier care and supple hydrated skin.',
    },
    {
      pattern: /رتینول|لایه.?بردار|aha|bha|سالیسیلیک|گلیکولیک|لک پوست|تیرگی پوست/,
      concept: 'A focused active-skincare treatment still life with an amber serum dropper, a clear exfoliating toner bottle and a luminous macro gel droplet on rose stone; precise cosmetic textures suggest a careful targeted skincare routine.',
    },
    {
      pattern: /ویتامین.?سی|نیاسینامید|آنتی.?اکسیدان|ترکیبات فعال|مواد موثر|پارابن|سولفات|عطر.*محصول/,
      concept: 'A macro beauty-science still life showing a clear serum bottle, a luminous ingredient droplet and carefully selected botanical or mineral raw materials that match the article subject; sophisticated glass and precise tactile details.',
    },
    {
      pattern: /جوش|آکنه|منافذ|پوست چرب|سبوم|جوش.?سرسیاه/,
      concept: 'A targeted skincare still life with a gentle cleanser bottle, a clear niacinamide-style serum dropper and a fresh translucent gel texture on cool pale stone; the composition communicates pore care and balanced skin without showing a face.',
    },
    {
      pattern: /تونر|پاک.?کننده|پاکسازی|میسلار|شوینده|آرایش.*پاک/,
      concept: 'A facial-cleansing editorial still life with a toner bottle, neatly placed cotton pads, a clear cleansing-water splash and a soft glass reflection; the objects are arranged to make the cleansing ritual immediately recognizable.',
    },
    {
      pattern: /ریزش مو|شوره|موخوره|شامپو|ماسک مو|مراقبت مو|موهای خشک|موهای فر|کراتین مو/,
      concept: 'A premium haircare still life with a shampoo or treatment bottle, a sculptural flowing strand of glossy hair, a refined wide-tooth comb and a small ingredient detail; warm directional light emphasizes hair texture and care.',
    },
    {
      pattern: /پنکیک|کرم پودر|رژ لب|ریمل|سایه چشم|آرایش|میکاپ|کانسیلر|براش آرایشی/,
      concept: 'A polished makeup editorial still life featuring the exact cosmetic format implied by the article, with a powder compact or pigment swatch, a precise makeup brush and refined rose-beige color accents; no unrelated objects.',
    },
    {
      pattern: /مقایسه|تفاوت|راهنمای خرید|انتخاب.*محصول|بهترین.*محصول|کدام.*بهتر/,
      concept: 'A clear editorial comparison of two or three distinct beauty products relevant to the article title, each with a recognizable form and contrasting texture; balanced product styling on pale stone, with no text or unrelated props.',
    },
  ];

  const matched = rules.find((rule) => rule.pattern.test(source));
  if (matched) return matched.concept;
  const categoryConcept = CATEGORY_VISUALS[category] || CATEGORY_VISUALS.education;
  const specificTitle = title.replace(/[\r\n"`]/g, ' ').slice(0, 130).trim();
  return `${categoryConcept}; make the central subject specifically illustrate this exact article title: "${specificTitle}", using only recognizable beauty-care objects and textures relevant to the supplied article context.`;
}

function buildCoverPrompt(
  title: string,
  excerpt: string,
  visualConcept: string,
  composition: 'hero' | 'close-up' | 'overhead',
): string {
  const safeTitle = title.replace(/[\r\n"`]/g, ' ').replace(/\s+/g, ' ').slice(0, 110).trim();
  const safeExcerpt = excerpt.replace(/[\r\n"`]/g, ' ').replace(/\s+/g, ' ').slice(0, 70).trim();
  const safeConcept = visualConcept.replace(/\s+/g, ' ').slice(0, 330).trim();
  const compositionText = composition === 'hero'
    ? 'Hero composition, one unmistakable central subject.'
    : composition === 'close-up'
      ? 'Close-up composition emphasizing the exact product, ingredient and tactile texture.'
      : 'Overhead editorial still life with deliberate, spacious arrangement.';

  const prompt = [
    `Create a premium photorealistic editorial cover photograph for Fatemeh Beauty Land. EXACT ARTICLE TOPIC: ${safeTitle}.`,
    safeExcerpt ? `ARTICLE CONTEXT: ${safeExcerpt}.` : '',
    `ARTICLE-SPECIFIC SCENE: ${safeConcept}.`,
    compositionText,
    FATEMEH_BEAUTY_COVER_IDENTITY,
    'The visible hero subject must immediately and specifically communicate this article, not merely its broad category. Brand identity is expressed through consistent art direction, never by replacing the subject.',
    'Exclude: office, desk, workspace, laptop, notebook, papers, stationery, calendar, keyboard, computer, business scene, people, faces, hands, readable text, letters, typography, logos, labels, watermarks, unrelated flowers, generic abstract shapes and decorative gradients.',
  ].filter(Boolean).join(' ');

  // Cloudflare FLUX.1 Schnell accepts a 2,048-character prompt. Keep a safe margin.
  if (prompt.length <= 1_850) return prompt;
  const overflow = prompt.length - 1_850;
  const shortenedConcept = safeConcept.slice(0, Math.max(160, safeConcept.length - overflow - 2));
  const shortenedPrompt = prompt.replace(safeConcept, shortenedConcept);
  return shortenedPrompt.length <= 1_850 ? shortenedPrompt : shortenedPrompt.slice(0, 1_850);
}

async function attemptGenerate(prompt: string, timeoutMs = 90_000): Promise<Buffer> {
  const response = await fetch(CLOUDFLARE_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({ prompt, steps: 6 }),
  });

  if (!response.ok) {
    const errText = await response.text();
    const err = new Error(`Cloudflare image generation failed (${response.status}): ${errText.slice(0, 240)}`) as Error & { status?: number; nsfw?: boolean };
    err.status = response.status;
    err.nsfw = /NSFW|8007/i.test(errText);
    throw err;
  }

  const contentType = response.headers.get('content-type') || '';
  let buffer: Buffer;
  if (contentType.includes('application/json')) {
    const data = await response.json() as { success?: boolean; result?: { image?: string } };
    if (!data.success || typeof data.result?.image !== 'string') {
      throw new Error('Cloudflare returned an invalid image payload.');
    }
    buffer = Buffer.from(data.result.image, 'base64');
  } else {
    buffer = Buffer.from(await response.arrayBuffer());
  }

  if (buffer.length < 12_000) throw new Error('Generated cover image is unexpectedly small.');
  return buffer;
}

export async function generateArticleCover(
  title: string,
  category: string,
  context: ArticleCoverContext = {},
): Promise<string> {
  if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_API_TOKEN) {
    throw new Error('CLOUDFLARE_IMAGE_AI_NOT_CONFIGURED');
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error('VERCEL_BLOB_NOT_CONFIGURED');
  }

  const startedAt = Date.now();
  const execution = context.execution;
  const maxDurationMs = execution?.maxDurationMs;
  const remainingMs = () => maxDurationMs == null ? Number.POSITIVE_INFINITY : maxDurationMs - (Date.now() - startedAt);

  const safeTitle = extractCoverSourceText(title).slice(0, 240);
  const excerpt = extractCoverSourceText(context.excerpt).slice(0, 900);
  const articleText = extractCoverSourceText(context.content).slice(0, 4200);
  if (!safeTitle) throw new Error('ARTICLE_TITLE_REQUIRED_FOR_COVER');

  let visualConcept = '';
  const artDirectionTimeoutMs = Math.max(1_500, Math.min(execution?.artDirectionTimeoutMs ?? 18_000, Math.floor(remainingMs() / 2)));
  if (remainingMs() > (artDirectionTimeoutMs * 2) + 10_000) {
    try {
      visualConcept = await generateArticleCoverArtDirection({
        title: safeTitle,
        category,
        excerpt,
        content: articleText,
        requestTimeoutMs: artDirectionTimeoutMs,
      });
      if (GENERIC_VISUAL_PATTERN.test(visualConcept)) throw new Error('GENERIC_VISUAL_CONCEPT_REJECTED');
      console.info(`[article-cover] Subject-specific art direction ready for: ${safeTitle}`);
    } catch (error) {
      console.warn('[article-cover] AI art direction unavailable; using topic-aware fallback:', String((error as Error)?.message || error).slice(0, 160));
      visualConcept = makeFallbackVisualConcept(safeTitle, category, excerpt, articleText);
    }
  } else {
    console.warn('[article-cover] Not enough execution budget for LLM art direction; using topic-aware fallback.');
    visualConcept = makeFallbackVisualConcept(safeTitle, category, excerpt, articleText);
  }

  const compositions: Array<'hero' | 'close-up' | 'overhead'> = ['hero', 'close-up', 'overhead'];
  const maxAttempts = Math.max(1, Math.min(compositions.length, execution?.maxAttempts ?? compositions.length));
  const selectedCompositions = compositions.slice(0, maxAttempts);
  let lastError: unknown;

  for (let index = 0; index < selectedCompositions.length; index++) {
    try {
      const remaining = remainingMs();
      const imageTimeoutMs = Math.max(2_000, Math.min(execution?.imageTimeoutMs ?? 90_000, remaining - 7_000));
      if (remaining <= 8_000) throw new Error('ARTICLE_COVER_EXECUTION_BUDGET_EXHAUSTED');

      const prompt = buildCoverPrompt(safeTitle, excerpt, visualConcept, selectedCompositions[index]);
      const image = await attemptGenerate(prompt, imageTimeoutMs);
      const filename = `article-covers/fbl-editorial-v1/${Date.now()}-${randomUUID()}.jpg`;
      const blob = await put(filename, image, {
        access: 'public',
        contentType: 'image/jpeg',
        token: process.env.BLOB_READ_WRITE_TOKEN,
      });
      console.info(`[article-cover] Generated and stored a brand-consistent, topic-specific cover: ${blob.url}`);
      return blob.url;
    } catch (error) {
      lastError = error;
      const status = (error as Error & { status?: number }).status;
      const nsfw = Boolean((error as Error & { nsfw?: boolean }).nsfw);
      const retryable = nsfw || status === 429 || (typeof status === 'number' && status >= 500);
      console.warn(`[article-cover] Image attempt ${index + 1}/${selectedCompositions.length} failed: ${String((error as Error)?.message || error).slice(0, 180)}`);
      if (!retryable || index === selectedCompositions.length - 1 || remainingMs() < 12_000) break;
      await new Promise((resolve) => setTimeout(resolve, 900 * (index + 1)));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('ARTICLE_COVER_GENERATION_FAILED');
}
