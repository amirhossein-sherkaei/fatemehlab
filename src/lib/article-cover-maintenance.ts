import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, lt, lte, or, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { articles, articleCoverGenerationJobs } from '@/db/schema';
import { db } from '@/lib/db';
import { generateArticleCover } from '@/lib/ai-image';

// FBL_ARTICLE_COVER_AUTOMATION_V17 — daily, idempotent, concurrency-safe cover maintenance.

const LEGACY_AI_COVER_PATTERN = String.raw`(^|/)ai-cover-[0-9]+\.jpg([?#].*)?$|(^|/)article-covers/[0-9]+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg([?#].*)?$`;
const MIN_ARTICLE_TEXT_LENGTH = 80;
const MAX_AUTOMATIC_ATTEMPTS = 4;
const STALE_PROCESSING_MINUTES = 20;

function buildArticleHash(input: {
  title: string;
  category: string;
  excerpt: string | null;
  content: string;
}): string {
  return createHash('sha256')
    .update([input.title, input.category, input.excerpt ?? '', input.content].join('\u001f'), 'utf8')
    .digest('hex');
}

function safeErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/(token|secret|api[_-]?key)=\S+/gi, '$1=[redacted]')
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 600);
}

function currentCoverMatchesSource(sourceCoverUrl: string | null) {
  return sourceCoverUrl === null
    ? sql`${articles.coverImage} IS NULL`
    : eq(articles.coverImage, sourceCoverUrl);
}

async function enqueueMissingAndLegacyCovers(): Promise<number> {
  const candidates = await db.select({
    id: articles.id,
    title: articles.title,
    category: articles.category,
    excerpt: articles.excerpt,
    content: articles.content,
    coverImage: articles.coverImage,
  })
    .from(articles)
    .where(and(
      inArray(articles.status, ['draft', 'published']),
      sql`(
        NULLIF(BTRIM(${articles.coverImage}), '') IS NULL
        OR ${articles.coverImage} ~* ${LEGACY_AI_COVER_PATTERN}
      )`,
      sql`CHAR_LENGTH(BTRIM(${articles.title})) >= 3`,
      sql`CHAR_LENGTH(REGEXP_REPLACE(COALESCE(${articles.content}, ''), '<[^>]+>', ' ', 'g')) >= ${MIN_ARTICLE_TEXT_LENGTH}`,
    ))
    .orderBy(asc(articles.createdAt));

  if (!candidates.length) return 0;

  const rows = candidates.map((article) => ({
    articleId: article.id,
    sourceCoverUrl: article.coverImage,
    contentHash: buildArticleHash(article),
  }));

  const resetWhenSourceChanged = sql`(
    ${articleCoverGenerationJobs.sourceCoverUrl} IS DISTINCT FROM EXCLUDED.source_cover_url
    OR ${articleCoverGenerationJobs.contentHash} IS DISTINCT FROM EXCLUDED.content_hash
    OR ${articleCoverGenerationJobs.status} IN ('completed', 'skipped')
  )`;

  await db.insert(articleCoverGenerationJobs)
    .values(rows)
    .onConflictDoUpdate({
      target: articleCoverGenerationJobs.articleId,
      set: {
        sourceCoverUrl: sql`EXCLUDED.source_cover_url`,
        contentHash: sql`EXCLUDED.content_hash`,
        status: sql`CASE WHEN ${resetWhenSourceChanged} THEN 'pending' ELSE ${articleCoverGenerationJobs.status} END`,
        attemptCount: sql`CASE WHEN ${resetWhenSourceChanged} THEN 0 ELSE ${articleCoverGenerationJobs.attemptCount} END`,
        nextAttemptAt: sql`CASE WHEN ${resetWhenSourceChanged} THEN NOW() ELSE ${articleCoverGenerationJobs.nextAttemptAt} END`,
        lockedAt: sql`CASE WHEN ${resetWhenSourceChanged} THEN NULL ELSE ${articleCoverGenerationJobs.lockedAt} END`,
        completedAt: sql`CASE WHEN ${resetWhenSourceChanged} THEN NULL ELSE ${articleCoverGenerationJobs.completedAt} END`,
        generatedCoverUrl: sql`CASE WHEN ${resetWhenSourceChanged} THEN NULL ELSE ${articleCoverGenerationJobs.generatedCoverUrl} END`,
        lastError: sql`CASE WHEN ${resetWhenSourceChanged} THEN NULL ELSE ${articleCoverGenerationJobs.lastError} END`,
        updatedAt: new Date(),
      },
    });

  return candidates.length;
}

interface ClaimedArticleCoverJob {
  articleId: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string | null;
  content: string;
  sourceCoverUrl: string | null;
  contentHash: string;
  articleStatus: string;
  attemptCount: number;
}

async function claimNextCoverJob(): Promise<ClaimedArticleCoverJob | null> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - STALE_PROCESSING_MINUTES * 60_000);

  return db.transaction(async (tx) => {
    const [job] = await tx.select({
      articleId: articleCoverGenerationJobs.articleId,
      title: articles.title,
      slug: articles.slug,
      category: articles.category,
      excerpt: articles.excerpt,
      content: articles.content,
      sourceCoverUrl: articleCoverGenerationJobs.sourceCoverUrl,
      contentHash: articleCoverGenerationJobs.contentHash,
      articleStatus: articles.status,
    })
      .from(articleCoverGenerationJobs)
      .innerJoin(articles, eq(articleCoverGenerationJobs.articleId, articles.id))
      .where(and(
        inArray(articles.status, ['draft', 'published']),
        sql`${articles.coverImage} IS NOT DISTINCT FROM ${articleCoverGenerationJobs.sourceCoverUrl}`,
        or(
          and(
            inArray(articleCoverGenerationJobs.status, ['pending', 'failed', 'paused']),
            lte(articleCoverGenerationJobs.nextAttemptAt, now),
          ),
          and(
            eq(articleCoverGenerationJobs.status, 'processing'),
            lt(articleCoverGenerationJobs.lockedAt, staleBefore),
          ),
        ),
        sql`CHAR_LENGTH(REGEXP_REPLACE(COALESCE(${articles.content}, ''), '<[^>]+>', ' ', 'g')) >= ${MIN_ARTICLE_TEXT_LENGTH}`,
      ))
      .orderBy(
        sql`CASE WHEN ${articles.status} = 'published' THEN 0 ELSE 1 END`,
        asc(articles.createdAt),
      )
      .limit(1)
      .for('update', { skipLocked: true });

    if (!job) return null;

    const [claimed] = await tx.update(articleCoverGenerationJobs)
      .set({
        status: 'processing',
        attemptCount: sql`${articleCoverGenerationJobs.attemptCount} + 1`,
        lockedAt: now,
        lastAttemptAt: now,
        updatedAt: now,
      })
      .where(eq(articleCoverGenerationJobs.articleId, job.articleId))
      .returning({ attemptCount: articleCoverGenerationJobs.attemptCount });

    if (!claimed) return null;
    return { ...job, attemptCount: claimed.attemptCount };
  });
}

async function markCoverFailure(job: ClaimedArticleCoverJob, error: unknown) {
  const now = new Date();
  const paused = job.attemptCount >= MAX_AUTOMATIC_ATTEMPTS;
  const retryDelayDays = Math.min(2 ** Math.max(0, job.attemptCount - 1), 4);
  const nextAttemptAt = new Date(now.getTime() + (paused ? 30 : retryDelayDays) * 24 * 60 * 60_000);

  await db.update(articleCoverGenerationJobs)
    .set({
      status: paused ? 'paused' : 'failed',
      nextAttemptAt,
      lockedAt: null,
      lastError: safeErrorMessage(error),
      updatedAt: now,
    })
    .where(and(
      eq(articleCoverGenerationJobs.articleId, job.articleId),
      eq(articleCoverGenerationJobs.status, 'processing'),
      eq(articleCoverGenerationJobs.contentHash, job.contentHash),
      eq(articleCoverGenerationJobs.attemptCount, job.attemptCount),
    ));
}

async function processOneCover(job: ClaimedArticleCoverJob) {
  const coverImage = await generateArticleCover(job.title, job.category, {
    excerpt: job.excerpt,
    content: job.content,
    execution: {
      maxDurationMs: 50_000,
      artDirectionTimeoutMs: 5_500,
      imageTimeoutMs: 32_000,
      maxAttempts: 1,
    },
  });

  // Commit only if the queued source, article text and claim are still current.
  // This prevents a slow generation from overwriting a manually changed cover or a newer draft.
  const commitResult = await db.transaction(async (tx) => {
    const [currentJob] = await tx.select({
      status: articleCoverGenerationJobs.status,
      sourceCoverUrl: articleCoverGenerationJobs.sourceCoverUrl,
      contentHash: articleCoverGenerationJobs.contentHash,
      attemptCount: articleCoverGenerationJobs.attemptCount,
    })
      .from(articleCoverGenerationJobs)
      .where(eq(articleCoverGenerationJobs.articleId, job.articleId))
      .for('update');

    if (!currentJob || currentJob.status !== 'processing'
      || currentJob.sourceCoverUrl !== job.sourceCoverUrl
      || currentJob.contentHash !== job.contentHash
      || currentJob.attemptCount !== job.attemptCount) {
      return { status: 'stale' as const, slug: null };
    }

    const updated = await tx.update(articles)
      .set({ coverImage, updatedAt: new Date() })
      .where(and(
        eq(articles.id, job.articleId),
        eq(articles.title, job.title),
        eq(articles.category, job.category),
        eq(articles.content, job.content),
        eq(articles.status, job.articleStatus),
        sql`${articles.excerpt} IS NOT DISTINCT FROM ${job.excerpt}`,
        currentCoverMatchesSource(job.sourceCoverUrl),
      ))
      .returning({ slug: articles.slug });

    if (!updated.length) {
      await tx.update(articleCoverGenerationJobs)
        .set({
          status: 'skipped',
          lockedAt: null,
          lastError: 'The article content or cover changed while generation was running; the newer/manual data was preserved.',
          updatedAt: new Date(),
        })
        .where(and(
          eq(articleCoverGenerationJobs.articleId, job.articleId),
          eq(articleCoverGenerationJobs.status, 'processing'),
          eq(articleCoverGenerationJobs.contentHash, job.contentHash),
          eq(articleCoverGenerationJobs.attemptCount, job.attemptCount),
        ));
      return { status: 'skipped' as const, slug: null };
    }

    await tx.update(articleCoverGenerationJobs)
      .set({
        status: 'completed',
        generatedCoverUrl: coverImage,
        completedAt: new Date(),
        lockedAt: null,
        lastError: null,
        updatedAt: new Date(),
      })
      .where(and(
        eq(articleCoverGenerationJobs.articleId, job.articleId),
        eq(articleCoverGenerationJobs.status, 'processing'),
        eq(articleCoverGenerationJobs.contentHash, job.contentHash),
        eq(articleCoverGenerationJobs.attemptCount, job.attemptCount),
      ));

    return { status: 'generated' as const, slug: updated[0].slug };
  });

  if (commitResult.status !== 'generated') {
    return { status: 'skipped' as const, articleId: job.articleId };
  }

  revalidatePath('/journal');
  revalidatePath(`/journal/${commitResult.slug}`);
  revalidatePath('/admin/articles');

  return { status: 'generated' as const, articleId: job.articleId, coverImage };
}

/**
 * Daily, bounded maintenance sweep. It queues every eligible missing or legacy-AI cover,
 * atomically claims jobs to prevent duplicate concurrent generation, and processes a
 * small number per invocation to stay within Vercel Cron function budgets.
 */
export async function runMissingArticleCoversSweep(options: { maxCoversPerRun?: number } = {}) {
  const maxCoversPerRun = Math.max(1, Math.min(2, options.maxCoversPerRun ?? 1));
  const scanned = await enqueueMissingAndLegacyCovers();
  const results: Array<{ status: 'generated' | 'skipped' | 'failed'; articleId: string; coverImage?: string; error?: string }> = [];

  for (let index = 0; index < maxCoversPerRun; index++) {
    const job = await claimNextCoverJob();
    if (!job) break;

    try {
      const result = await processOneCover(job);
      results.push(result);
    } catch (error) {
      await markCoverFailure(job, error);
      results.push({ status: 'failed', articleId: job.articleId, error: safeErrorMessage(error) });
      console.error(`[article-cover-maintenance] generation failed for ${job.articleId}:`, safeErrorMessage(error));
    }
  }

  return {
    scanned,
    processed: results.length,
    generated: results.filter((item) => item.status === 'generated').length,
    skipped: results.filter((item) => item.status === 'skipped').length,
    failed: results.filter((item) => item.status === 'failed').length,
    results,
  };
}
