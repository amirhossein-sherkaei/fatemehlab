import { NextResponse } from 'next/server';
import { validateOrigin, rejectCsrf } from '@/lib/security';
import { db } from '@/lib/db';
import { articles } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { verifyAdmin } from '@/lib/auth';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { articleQualityChecks } from '@/db/schema';
import { sanitizeArticleContent } from '@/lib/article-content-sanitize';

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { valid: originValid } = validateOrigin(req);
  if (!originValid) return rejectCsrf(req);
  try {
    await verifyAdmin();
    const { id } = await params;
    await db.delete(articles).where(eq(articles.id, id));
    revalidatePath('/journal');
    revalidatePath('/admin/articles');
    return NextResponse.json({ success: true });
  } catch (error: any) {
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ message: 'دسترسی غیرمجاز' }, { status: 401 });
    return NextResponse.json({ message: 'خطا در حذف مقاله' }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { valid: originValid } = validateOrigin(req);
  if (!originValid) return rejectCsrf(req);
  try {
    await verifyAdmin();
    const { id } = await params;
    const schema = z.object({
      title: z.string().min(3).max(200),
      slug: z.string().min(2).max(200).regex(/^[a-z0-9-]+$/),
      excerpt: z.string().max(600).optional().nullable(),
      content: z.string().min(10),
      category: z.string().min(1).max(80),
      coverImage: z.string().max(2048).optional().nullable(),
      status: z.enum(['draft', 'published']),
      readTime: z.string().max(40).optional().nullable(),
      author: z.string().max(100).optional().nullable(),
      featured: z.boolean().optional(),
      editorsPick: z.boolean().optional(),
      seoTitle: z.string().max(200).optional().nullable(),
      seoDescription: z.string().max(320).optional().nullable(),
    });
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0].message }, { status: 400 });
    const body = parsed.data;
    const [currentArticle] = await db.select({ slug: articles.slug })
      .from(articles).where(eq(articles.id, id)).limit(1);
    if (!currentArticle) return NextResponse.json({ message: 'مقاله یافت نشد.' }, { status: 404 });

    const safeContent = sanitizeArticleContent(body.content);
    const contentHash = createHash('sha256').update(safeContent, 'utf8').digest('hex');
    await db.transaction(async (tx) => {
      const updated = await tx.update(articles)
        .set({ ...body, content: safeContent, featured: body.featured ?? false, editorsPick: body.editorsPick ?? false, updatedAt: new Date() })
        .where(eq(articles.id, id))
        .returning({ id: articles.id });
      if (!updated.length) throw new Error('ARTICLE_NOT_FOUND');

      await tx.insert(articleQualityChecks).values({
        articleId: id,
        contentHash,
        status: 'pending',
        score: null,
        issues: [],
        summary: 'مقاله ویرایش شد و برای بررسی مجدد در صف قرار گرفت.',
        originalContent: null,
        correctedContent: null,
        checkedAt: null,
        updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: articleQualityChecks.articleId,
        set: {
          contentHash,
          status: 'pending',
          score: null,
          issues: [],
          summary: 'مقاله ویرایش شد و برای بررسی مجدد در صف قرار گرفت.',
          originalContent: null,
          correctedContent: null,
          checkedAt: null,
          updatedAt: new Date(),
        },
      });
    });

    revalidatePath('/journal');
    revalidatePath(`/journal/${currentArticle.slug}`);
    revalidatePath(`/journal/${body.slug}`);
    revalidatePath('/admin/articles');

    return NextResponse.json({ success: true, qualityStatus: 'pending' });
  } catch (error: any) {
    if (error.message === 'UNAUTHORIZED') return NextResponse.json({ message: 'دسترسی غیرمجاز' }, { status: 401 });
    if (error?.cause?.code === '23505') return NextResponse.json({ message: 'این شناسه قبلاً استفاده شده است.' }, { status: 400 });
    return NextResponse.json({ message: 'خطا در ویرایش مقاله' }, { status: 500 });
  }
}