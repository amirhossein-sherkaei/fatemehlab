import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { articleQualityChecks, articles } from '@/db/schema';
import { sanitizeArticleContent, extractArticlePlainText } from '@/lib/article-content-sanitize';
import { formatArticleStructureOnly } from '@/lib/ai-text';

type ArticleRecord = typeof articles.$inferSelect;

export type ArticleQualityStatus = 'pending' | 'clean' | 'auto_fixed' | 'needs_review' | 'failed';

export interface ArticleQualityReport {
  articleId: string;
  status: ArticleQualityStatus;
  score: number;
  wordCount: number;
  paragraphCount: number;
  headingCount: number;
  issues: string[];
  summary: string;
  updated: boolean;
  aiAttempted: boolean;
  canRestore: boolean;
  content?: string;
}

function hashContent(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function wordCount(value: string): number {
  return value.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
}

function assessArticle(content: string, excerpt: string | null | undefined) {
  const text = extractArticlePlainText(content);
  const words = wordCount(text);
  const headings = (content.match(/<h2\b/gi) ?? []).length;
  const paragraphs = [...content.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((match) =>
    wordCount(extractArticlePlainText(match[1])),
  );
  const longParagraphs = paragraphs.filter((count) => count > 95).length;
  const lists = (content.match(/<(?:ul|ol)\b/gi) ?? []).length;
  const images = (content.match(/<img\b/gi) ?? []).length;
  const issues: string[] = [];
  let score = 100;

  if (words < 80) {
    issues.push('محتوای مقاله بسیار کوتاه است و ممکن است پاسخ کاملی به نیاز خواننده ندهد.');
    score -= 20;
  }
  if (words >= 180 && headings === 0) {
    issues.push('برای این حجم متن، تیترهای میان‌متنی وجود ندارد؛ مقاله به بخش‌های قابل اسکن نیاز دارد.');
    score -= 24;
  } else if (words >= 500 && headings < 2) {
    issues.push('تعداد تیترهای میان‌متنی برای مقاله بلند کافی نیست.');
    score -= 14;
  }
  if (longParagraphs > 0) {
    issues.push(`${longParagraphs.toLocaleString('fa-IR')} پاراگراف طولانی شناسایی شد؛ بهتر است در مرز جمله‌ها تقسیم شوند.`);
    score -= Math.min(24, longParagraphs * 12);
  }
  if (words >= 550 && lists === 0) {
    issues.push('برای نکات یا مراحل قابل‌فهرست، استفاده از فهرست نشانه‌دار یا شماره‌دار می‌تواند خوانایی را بهتر کند.');
    score -= 7;
  }
  if (!excerpt?.trim()) {
    issues.push('خلاصه مقاله خالی است؛ خلاصه کوتاه و اختصاصی برای صفحه مجله و توضیحات سئو ثبت شود.');
    score -= 8;
  }
  if (words >= 500 && images === 0) {
    issues.push('در بدنه مقاله تصویر توضیحی وجود ندارد؛ در صورت داشتن تصویر مرتبط و معتبر، افزودن آن مفید است.');
    score -= 4;
  }

  const requiresAiFormatting = (words >= 180 && headings === 0) || longParagraphs > 0;
  return {
    score: Math.max(0, Math.min(100, score)),
    words,
    paragraphs: paragraphs.length,
    headings,
    issues,
    requiresAiFormatting,
  };
}

function aiFormattingConfigured(): boolean {
  return Boolean(process.env.LLM7_API_KEY || (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN));
}

async function upsertQualityState(values: typeof articleQualityChecks.$inferInsert) {
  await db.insert(articleQualityChecks).values(values).onConflictDoUpdate({
    target: articleQualityChecks.articleId,
    set: {
      contentHash: values.contentHash,
      status: values.status,
      score: values.score ?? null,
      issues: values.issues ?? [],
      summary: values.summary ?? null,
      originalContent: values.originalContent ?? null,
      correctedContent: values.correctedContent ?? null,
      checkedAt: values.checkedAt ?? null,
      updatedAt: new Date(),
    },
  });
}

export async function queueArticleQualityCheck(articleId: string, content: string): Promise<void> {
  await upsertQualityState({
    articleId,
    contentHash: hashContent(content),
    status: 'pending',
    score: null,
    issues: [],
    summary: 'مقاله ذخیره شد و در صف بررسی کیفیت قرار گرفت.',
    originalContent: null,
    correctedContent: null,
    checkedAt: null,
    updatedAt: new Date(),
  });
}

function normalizedVisibleText(content: string): string {
  return extractArticlePlainText(content)
    .replace(/[\u064A]/g, 'ی')
    .replace(/[\u0643]/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function runArticleQualityCheck(
  articleId: string,
  options: { allowAI?: boolean } = {},
): Promise<ArticleQualityReport> {
  const [article] = await db.select().from(articles).where(eq(articles.id, articleId)).limit(1);
  if (!article) throw new Error('ARTICLE_NOT_FOUND');

  const originalContent = article.content;
  let finalContent = sanitizeArticleContent(originalContent);
  let assessment = assessArticle(finalContent, article.excerpt);
  let issues = [...assessment.issues];
  let aiAttempted = false;
  let aiDeferred = false;
  let aiFailed = false;

  if (assessment.requiresAiFormatting && options.allowAI === false) aiDeferred = true;
  if (assessment.requiresAiFormatting && options.allowAI !== false && !aiFormattingConfigured()) aiDeferred = true;

  if (assessment.requiresAiFormatting && options.allowAI !== false && aiFormattingConfigured()) {
    aiAttempted = true;
    try {
      const candidate = sanitizeArticleContent(await formatArticleStructureOnly(article.title, article.category, finalContent));
      const sameText = normalizedVisibleText(finalContent) === normalizedVisibleText(candidate);
      const candidateAssessment = assessArticle(candidate, article.excerpt);
      if (sameText && candidateAssessment.score > assessment.score && candidate.length > 0) {
        finalContent = candidate;
        assessment = candidateAssessment;
        issues = [...assessment.issues];
      } else {
        issues.push('پیشنهاد هوش مصنوعی به دلیل تغییر احتمالی متن یا بهبود ناکافی، خودکار اعمال نشد. بازبینی مدیر لازم است.');
      }
    } catch {
      aiFailed = true;
      issues.push('بازبینی هوشمند موقتاً در دسترس نبود؛ قالب‌بندی امن انجام شد و بررسی هوشمند در نوبت بعد تکرار می‌شود.');
    }
  }

  const contentChanged = finalContent !== originalContent;
  if (contentChanged) {
    const updated = await db.update(articles)
      .set({ content: finalContent, updatedAt: new Date() })
      .where(and(eq(articles.id, articleId), eq(articles.content, originalContent)))
      .returning({ slug: articles.slug });

    if (!updated.length) throw new Error('ARTICLE_CHANGED_DURING_REVIEW');
    revalidatePath('/journal');
    revalidatePath(`/journal/${article.slug}`);
  }

  const finalAssessment = assessArticle(finalContent, article.excerpt);
  const needsAnotherAiPass = finalAssessment.requiresAiFormatting && (aiDeferred || aiFailed);
  const status: ArticleQualityStatus = needsAnotherAiPass
    ? 'pending'
    : (finalAssessment.issues.length === 0 ? (contentChanged ? 'auto_fixed' : 'clean') : 'needs_review');
  const summary = status === 'auto_fixed'
    ? 'ساختار مقاله با حفظ کامل متن اصلاح شد.'
    : status === 'clean'
      ? 'ساختار مقاله بررسی شد و ایراد مهمی در خوانایی پیدا نشد.'
      : status === 'pending'
        ? 'بررسی ساختاری انجام شد؛ نوبت قالب‌بندی هوشمند در اجرای بعدی ادامه پیدا می‌کند.'
        : 'برخی موارد به بازبینی سردبیر نیاز دارند؛ متن اصلی بدون بازنویسی محتوایی حفظ شده است.';

  await upsertQualityState({
    articleId,
    contentHash: hashContent(finalContent),
    status,
    score: finalAssessment.score,
    issues: issues.length ? issues : finalAssessment.issues,
    summary,
    originalContent: contentChanged ? originalContent : null,
    correctedContent: contentChanged ? finalContent : null,
    checkedAt: status === 'pending' ? null : new Date(),
    updatedAt: new Date(),
  });

  return {
    articleId,
    status,
    score: finalAssessment.score,
    wordCount: finalAssessment.words,
    paragraphCount: finalAssessment.paragraphs,
    headingCount: finalAssessment.headings,
    issues: issues.length ? issues : finalAssessment.issues,
    summary,
    updated: contentChanged,
    aiAttempted,
    canRestore: contentChanged,
    content: contentChanged ? finalContent : undefined,
  };
}

export async function restoreArticleBeforeQualityFix(articleId: string): Promise<string> {
  const [record] = await db.select().from(articleQualityChecks)
    .where(eq(articleQualityChecks.articleId, articleId)).limit(1);
  if (!record?.originalContent) throw new Error('NO_RESTORE_VERSION');

  const [article] = await db.select({ slug: articles.slug })
    .from(articles).where(eq(articles.id, articleId)).limit(1);
  if (!article) throw new Error('ARTICLE_NOT_FOUND');

  const previous = record.originalContent;
  await db.update(articles).set({ content: previous, updatedAt: new Date() }).where(eq(articles.id, articleId));
  await queueArticleQualityCheck(articleId, previous);
  revalidatePath('/journal');
  revalidatePath(`/journal/${article.slug}`);
  return previous;
}

export async function runArticleQualitySweep(options: { maxAiReviews?: number } = {}) {
  const maxAiReviews = Math.max(0, Math.min(3, options.maxAiReviews ?? 2));
  const allArticles: Pick<ArticleRecord, 'id' | 'title' | 'slug' | 'content' | 'category' | 'excerpt'>[] = await db
    .select({ id: articles.id, title: articles.title, slug: articles.slug, content: articles.content, category: articles.category, excerpt: articles.excerpt })
    .from(articles)
    .orderBy(desc(articles.updatedAt))
    .limit(300);

  let scanned = 0;
  let processed = 0;
  let autoFixed = 0;
  let needsReview = 0;
  let queuedForNextRun = 0;
  let failed = 0;
  let aiReviews = 0;
  const qualityRows = await db.select().from(articleQualityChecks);
  const qualityByArticleId = new Map(qualityRows.map((row) => [row.articleId, row]));

  for (const article of allArticles) {
    scanned++;
    const existing = qualityByArticleId.get(article.id);
    const currentHash = hashContent(article.content);
    const isPending = existing?.status === 'pending' || existing?.status === 'failed';
    const isChanged = !existing || existing.contentHash !== currentHash;
    if (!isPending && !isChanged) continue;

    const safeContent = sanitizeArticleContent(article.content);
    const assessment = assessArticle(safeContent, article.excerpt);
    const hasAiBudget = !assessment.requiresAiFormatting || (aiFormattingConfigured() && aiReviews < maxAiReviews);
    if (assessment.requiresAiFormatting && hasAiBudget && aiFormattingConfigured()) aiReviews++;

    try {
      const report = await runArticleQualityCheck(article.id, { allowAI: hasAiBudget });
      processed++;
      if (report.status === 'auto_fixed') autoFixed++;
      if (report.status === 'needs_review') needsReview++;
      if (report.status === 'pending') queuedForNextRun++;
    } catch (error) {
      failed++;
      const message = error instanceof Error ? error.message : 'Unknown quality-check error';
      console.error(`[article-quality] failed for ${article.slug}:`, message);
      await upsertQualityState({
        articleId: article.id,
        contentHash: currentHash,
        status: 'failed',
        score: null,
        issues: ['بررسی خودکار با خطای فنی متوقف شد؛ اجرای بعدی یا بررسی دستی لازم است.'],
        summary: 'بررسی این مقاله با خطای فنی پایان یافت.',
        originalContent: null,
        correctedContent: null,
        checkedAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }

  return { scanned, processed, autoFixed, needsReview, queuedForNextRun, failed, aiReviews };
}

export async function getArticleQualityState(articleId: string) {
  const [record] = await db.select().from(articleQualityChecks)
    .where(eq(articleQualityChecks.articleId, articleId)).orderBy(desc(articleQualityChecks.updatedAt)).limit(1);
  return record ?? null;
}
