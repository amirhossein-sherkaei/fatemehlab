import { NextResponse } from 'next/server';
import { createHmac } from 'node:crypto';
import { db } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';
import { reviews, orders, orderItems, reviewVotes } from '@/db/schema';
import { and, eq, desc, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentCustomer } from '@/lib/customer-auth';
import { validateOrigin, rejectCsrf, isAllowedVercelBlobUrl, getClientIp } from '@/lib/security';

const reviewSchema = z.object({
  productId: z.string().uuid(),
  name: z.string().trim().min(2).max(100),
  email: z.union([z.string().email().max(254), z.literal('')]).optional(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(10).max(3000),
  images: z.array(z.string().url().max(2048)).max(5).optional().default([]),
});

export async function POST(req: Request) {
  const { valid } = validateOrigin(req);
  if (!valid) return rejectCsrf(req);
  try {
    const ip = getClientIp(req);
    const limit = await rateLimit('review-submit:' + ip);
    if (!limit.success) return NextResponse.json({ success: false, message: 'شما اخیراً نظر ثبت کرده‌اید. لطفاً کمی صبر کنید.' }, { status: 429 });

    const parsed = reviewSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message || 'اطلاعات نظر معتبر نیست.' }, { status: 400 });
    const validated = parsed.data;
    if (validated.images.some((url) => !isAllowedVercelBlobUrl(url))) {
      return NextResponse.json({ success: false, message: 'آدرس یکی از تصاویر معتبر نیست.' }, { status: 400 });
    }

    let verifiedPurchase = false;
    const currentCustomer = await getCurrentCustomer();
    if (currentCustomer) {
      const [purchased] = await db.select({ id: orderItems.id }).from(orderItems)
        .innerJoin(orders, eq(orderItems.orderId, orders.id))
        .where(and(eq(orderItems.productId, validated.productId), eq(orders.status, 'delivered'), eq(orders.customerId, currentCustomer.id)))
        .limit(1);
      verifiedPurchase = Boolean(purchased);
    }

    await db.insert(reviews).values({
      productId: validated.productId,
      name: currentCustomer?.name || validated.name,
      email: currentCustomer?.email || validated.email || null,
      rating: validated.rating,
      comment: validated.comment,
      images: validated.images,
      verifiedPurchase,
      status: 'pending',
    });
    return NextResponse.json({ success: true, message: 'نظر شما ثبت شد و پس از تأیید نمایش داده می‌شود.' });
  } catch (error) {
    console.error('[reviews/create]', error);
    return NextResponse.json({ success: false, message: 'خطا در ثبت نظر' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId');
    const sort = searchParams.get('sort') || 'newest';
    const ratingFilter = searchParams.get('rating');
    const requestedPage = Number(searchParams.get('page') || '1');
    const requestedLimit = Number(searchParams.get('limit') || '100');
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const limit = Number.isSafeInteger(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 100;

    if (!productId || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(productId)) {
      return NextResponse.json({ success: false, message: 'شناسه محصول معتبر نیست' }, { status: 400 });
    }

    const conditions = [eq(reviews.productId, productId), eq(reviews.status, 'approved')];
    if (ratingFilter && ratingFilter !== 'all') {
      const rating = Number(ratingFilter);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return NextResponse.json({ success: false, message: 'فیلتر امتیاز معتبر نیست.' }, { status: 400 });
      }
      conditions.push(eq(reviews.rating, rating));
    }

    let orderBy = desc(reviews.createdAt);
    if (sort === 'helpful') orderBy = desc(reviews.helpfulCount);
    if (sort === 'highest') orderBy = desc(reviews.rating);
    if (sort === 'lowest') orderBy = sql`${reviews.rating} asc`;

    const [approvedReviews, aggregate, filteredAggregate] = await Promise.all([
      db.select({
        id: reviews.id,
        name: reviews.name,
        rating: reviews.rating,
        comment: reviews.comment,
        images: reviews.images,
        verifiedPurchase: reviews.verifiedPurchase,
        helpfulCount: reviews.helpfulCount,
        notHelpfulCount: reviews.notHelpfulCount,
        adminReply: reviews.adminReply,
        adminReplyAt: reviews.adminReplyAt,
        createdAt: reviews.createdAt,
      }).from(reviews).where(and(...conditions)).orderBy(orderBy, desc(reviews.createdAt))
        .limit(limit).offset((page - 1) * limit),
      db.select({
        total: sql<number>`count(*)::int`,
        average: sql<number | string | null>`avg(${reviews.rating})`,
        five: sql<number>`count(*) FILTER (WHERE ${reviews.rating} = 5)::int`,
        four: sql<number>`count(*) FILTER (WHERE ${reviews.rating} = 4)::int`,
        three: sql<number>`count(*) FILTER (WHERE ${reviews.rating} = 3)::int`,
        two: sql<number>`count(*) FILTER (WHERE ${reviews.rating} = 2)::int`,
        one: sql<number>`count(*) FILTER (WHERE ${reviews.rating} = 1)::int`,
      }).from(reviews).where(and(
        eq(reviews.productId, productId),
        eq(reviews.status, 'approved'),
      )),
      db.select({ total: sql<number>`count(*)::int` })
        .from(reviews).where(and(...conditions)),
    ]);

    const total = Number(aggregate[0]?.total ?? 0);
    const filteredTotal = Number(filteredAggregate[0]?.total ?? 0);
    const average = aggregate[0]?.average == null ? null : Number(aggregate[0].average);

    return NextResponse.json({
      success: true,
      reviews: approvedReviews,
      pagination: {
        page,
        limit,
        total: filteredTotal,
        hasMore: page * limit < filteredTotal,
      },
      stats: {
        total,
        average: average == null ? null : average.toFixed(1),
        distribution: {
          5: Number(aggregate[0]?.five ?? 0),
          4: Number(aggregate[0]?.four ?? 0),
          3: Number(aggregate[0]?.three ?? 0),
          2: Number(aggregate[0]?.two ?? 0),
          1: Number(aggregate[0]?.one ?? 0),
        },
      },
    });
  } catch (error) {
    console.error('[reviews/list]', error);
    return NextResponse.json({ success: false, message: 'خطا در دریافت نظرات' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const { valid } = validateOrigin(req);
  if (!valid) return rejectCsrf(req);
  try {
    const ip = getClientIp(req);
    const limit = await rateLimit('review-vote:' + ip);
    if (!limit.success) return NextResponse.json({ success: false, message: 'تعداد درخواست‌ها زیاد است' }, { status: 429 });

    const schema = z.object({ id: z.string().uuid(), action: z.enum(['helpful', 'not-helpful']) });
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ success: false, message: 'درخواست رأی معتبر نیست.' }, { status: 400 });

    const currentCustomer = await getCurrentCustomer();
    const voterIdentity = currentCustomer ? `customer:${currentCustomer.id}` : `ip:${ip}`;
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return NextResponse.json({ success: false, message: 'ثبت رأی موقتاً در دسترس نیست.' }, { status: 503 });
    }

    const { id, action } = parsed.data;
    // Store only an HMAC, never the raw IP. The unique DB index makes retries idempotent.
    const voterHash = createHmac('sha256', secret)
      .update(`fbl-review-vote-v1:${id}:${voterIdentity}`)
      .digest('hex');

    const result = await db.transaction(async (tx) => {
      const [createdVote] = await tx.insert(reviewVotes).values({
        reviewId: id,
        voterHash,
        action,
      }).onConflictDoNothing().returning({ id: reviewVotes.id });

      if (!createdVote) return { kind: 'duplicate' as const };

      const [updated] = await tx.update(reviews)
        .set(action === 'helpful'
          ? { helpfulCount: sql`${reviews.helpfulCount} + 1` }
          : { notHelpfulCount: sql`${reviews.notHelpfulCount} + 1` })
        .where(and(eq(reviews.id, id), eq(reviews.status, 'approved')))
        .returning({ id: reviews.id });

      if (!updated) throw new Error('REVIEW_NOT_FOUND_FOR_VOTE');
      return { kind: 'success' as const };
    });

    if (result.kind === 'duplicate') {
      return NextResponse.json({ success: false, code: 'REVIEW_ALREADY_VOTED', message: 'قبلاً دربارهٔ این دیدگاه رأی داده‌اید.' }, { status: 409 });
    }
    return NextResponse.json({ success: true });
  } catch (error: any) {
    if (error?.message === 'REVIEW_NOT_FOUND_FOR_VOTE') {
      return NextResponse.json({ success: false, message: 'نظر موردنظر یافت نشد.' }, { status: 404 });
    }
    console.error('[reviews/vote]', error);
    return NextResponse.json({ success: false, message: 'خطا در ثبت رأی' }, { status: 500 });
  }
}
