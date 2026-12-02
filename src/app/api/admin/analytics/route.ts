import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { orders, orderItems, products } from '@/db/schema';
import { desc, eq, sql, inArray, gte, ne } from 'drizzle-orm';
import { verifyAdmin } from '@/lib/auth';
import {
  aggregateDashboardChartData,
  buildLast7Days,
  getTehranDayStart,
  SETTLED_ORDER_STATUSES,
} from '@/lib/admin-dashboard-metrics';

export async function GET() {
  try {
    await verifyAdmin();

    const [orderCount] = await db.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(orders);
    const [settledSummary] = await db.select({
      totalRevenue: sql<number>`coalesce(sum(greatest(${orders.totalAmount} - coalesce(${orders.shippingAmount}, 0) - coalesce(${orders.taxAmount}, 0), 0)), 0)`.mapWith(Number),
    }).from(orders).where(inArray(orders.status, [...SETTLED_ORDER_STATUSES]));
    const [activeSummary] = await db.select({
      orderCount: sql<number>`count(*)`.mapWith(Number),
      orderValue: sql<number>`coalesce(sum(greatest(${orders.totalAmount} - coalesce(${orders.shippingAmount}, 0) - coalesce(${orders.taxAmount}, 0), 0)), 0)`.mapWith(Number),
    }).from(orders).where(ne(orders.status, 'cancelled'));

    const [pending] = await db.select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(orders).where(inArray(orders.status, ['pending', 'processing']));

    const chartDays = buildLast7Days();
    const chartStart = chartDays[0] ? getTehranDayStart(chartDays[0].fullDate) : new Date();
    const chartOrders = await db.select({
      totalAmount: orders.totalAmount,
      shippingAmount: orders.shippingAmount,
      taxAmount: orders.taxAmount,
      status: orders.status,
      createdAt: orders.createdAt,
    }).from(orders).where(gte(orders.createdAt, chartStart));
    const chartData = aggregateDashboardChartData(chartOrders, chartDays);

    const topItems = await db.select({
      productId: orderItems.productId,
      name: orderItems.productName,
      totalSold: sql<number>`coalesce(sum(${orderItems.quantity}), 0)`.mapWith(Number),
      revenue: sql<number>`coalesce(sum(${orderItems.quantity} * ${orderItems.price}), 0)`.mapWith(Number),
    }).from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .where(inArray(orders.status, [...SETTLED_ORDER_STATUSES]))
      .groupBy(orderItems.productId, orderItems.productName)
      .orderBy(desc(sql`sum(${orderItems.quantity})`))
      .limit(5);

    const productIds = [...new Set(topItems.map((item) => item.productId))];
    const productRows = productIds.length
      ? await db.select({ id: products.id, mainImage: products.mainImage, slug: products.slug })
          .from(products).where(inArray(products.id, productIds))
      : [];
    const productMap = new Map(productRows.map((item) => [item.id, item]));
    const topProducts = topItems.map((item) => ({
      ...item,
      mainImage: productMap.get(item.productId)?.mainImage,
      slug: productMap.get(item.productId)?.slug,
    }));

    const totalRevenue = Number(settledSummary?.totalRevenue ?? 0);
    const activeOrderCount = Number(activeSummary?.orderCount ?? 0);
    const activeOrderValue = Number(activeSummary?.orderValue ?? 0);
    return NextResponse.json({
      success: true,
      kpi: {
        totalRevenue,
        totalOrders: Number(orderCount?.count ?? 0),
        avgOrderValue: activeOrderCount > 0 ? Math.round(activeOrderValue / activeOrderCount) : 0,
        pendingCount: Number(pending?.count ?? 0),
      },
      chartData,
      topProducts,
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
  } catch (error) {
    console.error('[admin/analytics]', error);
    return NextResponse.json({ message: 'خطا در دریافت گزارش فروش' }, { status: 500 });
  }
}
