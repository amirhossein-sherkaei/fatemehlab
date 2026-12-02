import { NextResponse } from 'next/server';
import { and, desc, eq, gt, ilike, or, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orders } from '@/db/schema';
import { verifyAdmin } from '@/lib/auth';

const PAGE_SIZE = 40;
const ALLOWED_STATUSES = new Set(['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}


export async function GET(req: Request) {
  try {
    await verifyAdmin();
    const url = new URL(req.url);

    // Lightweight unread badge endpoint. The cursor is local to the administrator's
    // browser; opening the unfiltered orders list advances it to the latest visible order.
    if (url.searchParams.get('summary') === '1') {
      const afterAtRaw = url.searchParams.get('afterAt');
      const afterIdRaw = url.searchParams.get('afterId');
      const afterAt = afterAtRaw ? new Date(afterAtRaw) : null;
      const unreadWhere = afterAt && !Number.isNaN(afterAt.getTime())
        ? afterIdRaw && UUID_PATTERN.test(afterIdRaw)
          ? or(
              gt(orders.createdAt, afterAt),
              and(eq(orders.createdAt, afterAt), gt(orders.id, afterIdRaw)),
            )
          : gt(orders.createdAt, afterAt)
        : undefined;

      const [countResult] = await db.select({ total: sql<number>`count(*)`.mapWith(Number) })
        .from(orders).where(unreadWhere);

      return NextResponse.json({
        success: true,
        unreadCount: Number(countResult?.total ?? 0),
      }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
    }

    const pageRaw = Number.parseInt(url.searchParams.get('page') || '1', 10);
    const page = Number.isFinite(pageRaw) ? Math.max(1, Math.min(100_000, pageRaw)) : 1;
    const search = (url.searchParams.get('search') || '').trim().slice(0, 80);
    const requestedStatus = url.searchParams.get('status') || 'all';
    const status = ALLOWED_STATUSES.has(requestedStatus) ? requestedStatus : 'all';

    const filters = [];
    if (status !== 'all') filters.push(eq(orders.status, status));
    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      filters.push(or(
        ilike(orders.trackingCode, pattern),
        ilike(orders.phone, pattern),
        ilike(orders.firstName, pattern),
        ilike(orders.lastName, pattern),
        sql`(${orders.firstName} || ' ' || ${orders.lastName}) ILIKE ${pattern}`,
      ));
    }
    const whereClause = filters.length ? and(...filters) : undefined;

    const [countResult] = await db.select({ total: sql<number>`count(*)`.mapWith(Number) })
      .from(orders).where(whereClause);
    const total = Number(countResult?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const effectivePage = Math.min(page, totalPages);
    const pageOrders = await db.select({
      id: orders.id,
      trackingCode: orders.trackingCode,
      firstName: orders.firstName,
      lastName: orders.lastName,
      phone: orders.phone,
      totalAmount: orders.totalAmount,
      status: orders.status,
      createdAt: orders.createdAt,
    }).from(orders)
      .where(whereClause)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(PAGE_SIZE)
      .offset((effectivePage - 1) * PAGE_SIZE);

    const latestOrder = status === 'all' && !search && effectivePage === 1 ? pageOrders[0] : null;
    const latestOrderCursor = latestOrder
      ? { id: latestOrder.id, createdAt: latestOrder.createdAt.toISOString() }
      : null;
    return NextResponse.json({
      success: true,
      orders: pageOrders,
      latestOrderCursor,
      pagination: { page: effectivePage, pageSize: PAGE_SIZE, total, totalPages },
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
  } catch (error) {
    if (error instanceof Error && error.message !== 'UNAUTHORIZED') {
      console.error('[admin/orders:list]', error);
    }
    const status = error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 500;
    return NextResponse.json({ message: status === 401 ? 'دسترسی غیرمجاز' : 'خطا در دریافت سفارش‌ها' }, { status });
  }
}
