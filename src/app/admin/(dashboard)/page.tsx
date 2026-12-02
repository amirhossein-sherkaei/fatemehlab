import { Suspense } from 'react';
import { db } from '@/lib/db';
import { orders, orderItems, products } from '@/db/schema';
import {
  ShoppingBag,
  AlertCircle,
  Plus,
  Activity,
  DollarSign,
  TrendingUp,
  Clock,
  ArrowUpRight,
  Images,
  ClipboardList,
} from 'lucide-react';
import Link from 'next/link';
import { desc, eq, sql, gte, inArray, ne } from 'drizzle-orm';
import ChartsClientWrapper from '@/components/admin/ChartsClientWrapper';
import {
  aggregateDashboardChartData,
  buildLast7Days,
  formatDashboardToman,
  getTehranDayStart,
  SETTLED_ORDER_STATUSES,
} from '@/lib/admin-dashboard-metrics';

export const instant = false;

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: 'در انتظار پرداخت',
  paid: 'پرداخت‌شده',
  processing: 'در حال پردازش',
  shipped: 'ارسال‌شده',
  delivered: 'تحویل‌شده',
  cancelled: 'لغوشده',
};

function DashboardSkeleton() {
  return <div className="p-8 text-center text-[#77717b] animate-pulse">در حال بارگذاری داشبورد...</div>;
}

async function DashboardContent() {
  let allProducts: Array<{ id: string; stock: number }> = [];
  let recentOrders: Array<{
    id: string;
    firstName: string;
    lastName: string;
    trackingCode: string;
    totalAmount: number;
    status: string;
    createdAt: Date;
  }> = [];
  let topItems: Array<{ productId: string; name: string; totalSold: number }> = [];
  let totalRevenue = 0;
  let totalOrders = 0;
  let activeOrderCount = 0;
  let activeOrderValue = 0;

  try {
    allProducts = await db.select({ id: products.id, stock: products.stock }).from(products);
  } catch (error) {
    console.error('[dashboard/products]', error);
  }

  try {
    recentOrders = await db.select({
      id: orders.id,
      firstName: orders.firstName,
      lastName: orders.lastName,
      trackingCode: orders.trackingCode,
      totalAmount: orders.totalAmount,
      status: orders.status,
      createdAt: orders.createdAt,
    }).from(orders).orderBy(desc(orders.createdAt), desc(orders.id)).limit(50);
  } catch (error) {
    console.error('[dashboard/recent-orders]', error);
  }

  // Total orders are operational volume, not just paid orders. Cancelled orders remain
  // part of the historical total; financial KPIs below only use settled orders.
  try {
    const [orderCount] = await db.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(orders);
    totalOrders = Number(orderCount?.count ?? 0);
  } catch (error) {
    console.error('[dashboard/order-count]', error);
  }

  try {
    const [summary] = await db.select({
      totalRevenue: sql<number>`coalesce(sum(greatest(${orders.totalAmount} - coalesce(${orders.shippingAmount}, 0) - coalesce(${orders.taxAmount}, 0), 0)), 0)`.mapWith(Number),
    }).from(orders).where(inArray(orders.status, [...SETTLED_ORDER_STATUSES]));
    totalRevenue = Number(summary?.totalRevenue ?? 0);
  } catch (error) {
    console.error('[dashboard/settled-summary]', error);
  }

  try {
    const [activeSummary] = await db.select({
      orderCount: sql<number>`count(*)`.mapWith(Number),
      orderValue: sql<number>`coalesce(sum(greatest(${orders.totalAmount} - coalesce(${orders.shippingAmount}, 0) - coalesce(${orders.taxAmount}, 0), 0)), 0)`.mapWith(Number),
    }).from(orders).where(ne(orders.status, 'cancelled'));
    activeOrderCount = Number(activeSummary?.orderCount ?? 0);
    activeOrderValue = Number(activeSummary?.orderValue ?? 0);
  } catch (error) {
    console.error('[dashboard/active-average]', error);
  }

  const lowStockProducts = allProducts.filter((product) => product.stock > 0 && product.stock <= 5);
  const outOfStockProducts = allProducts.filter((product) => product.stock === 0);

  const chartDays = buildLast7Days();
  let chartData = chartDays;
  try {
    const chartStart = chartDays[0] ? getTehranDayStart(chartDays[0].fullDate) : new Date();
    const chartOrders = await db.select({
      totalAmount: orders.totalAmount,
      shippingAmount: orders.shippingAmount,
      taxAmount: orders.taxAmount,
      status: orders.status,
      createdAt: orders.createdAt,
    }).from(orders).where(gte(orders.createdAt, chartStart));
    chartData = aggregateDashboardChartData(chartOrders, chartDays);
  } catch (error) {
    console.error('[dashboard/chart]', error);
  }

  try {
    topItems = await db
      .select({
        productId: orderItems.productId,
        name: orderItems.productName,
        totalSold: sql<number>`coalesce(sum(${orderItems.quantity}), 0)`.mapWith(Number),
      })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .where(inArray(orders.status, [...SETTLED_ORDER_STATUSES]))
      .groupBy(orderItems.productId, orderItems.productName)
      .orderBy(desc(sql`sum(${orderItems.quantity})`))
      .limit(5);
  } catch (error) {
    console.error('[dashboard/top-products]', error);
  }

  const avgOrderValue = activeOrderCount > 0 ? Math.round(activeOrderValue / activeOrderCount) : 0;
  const stats = [
    { title: 'درآمد ثبت‌شده', value: formatDashboardToman(totalRevenue), icon: DollarSign, color: 'text-emerald-600', bg: 'bg-emerald-50' },
    { title: 'میانگین سبد سفارش‌های فعال', value: formatDashboardToman(avgOrderValue), icon: TrendingUp, color: 'text-blue-600', bg: 'bg-blue-50' },
    { title: 'کل سفارش‌ها', value: totalOrders.toLocaleString('fa-IR'), icon: ShoppingBag, color: 'text-[#c61d70]', bg: 'bg-[#fff0f7]' },
    { title: 'هشدار موجودی', value: (lowStockProducts.length + outOfStockProducts.length).toLocaleString('fa-IR'), icon: AlertCircle, color: 'text-amber-600', bg: 'bg-amber-50' },
  ];

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-[#28242b] flex items-center gap-2">
            تحلیل داده‌های فروشگاه <Activity size={22} className="text-[#c61d70]" />
          </h1>
          <p className="mt-1 text-xs text-[#77717b]">نمای کلی از سفارش‌ها و درآمد قطعی فروشگاه</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/admin/orders" className="inline-flex items-center gap-2 rounded-xl border border-[#f2d7e5] bg-[#fff0f7] px-4 py-2.5 text-xs font-black text-[#c61d70] shadow-sm transition-all hover:-translate-y-0.5 hover:bg-[#ffe5f1] hover:shadow-md">
              <ClipboardList size={16} /> مشاهده و مدیریت سفارش‌ها
            </Link>
            <Link href="/admin/banners" className="inline-flex items-center gap-2 rounded-xl border border-[#e9e5eb] bg-white px-4 py-2.5 text-xs font-black text-[#625763] shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
              <Images size={16} /> مدیریت اسلایدرهای صفحه اصلی
            </Link>
          </div>
        </div>
        <Link href="/admin/products/new" className="flex items-center gap-2 rounded-xl bg-[#c61d70] px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-[#c61d70]/20 hover:bg-[#a9155d] transition-colors">
          <Plus size={18} /> محصول جدید
        </Link>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.title} className="min-w-0 rounded-3xl border border-[#e9e5eb] bg-white p-4 md:p-5 shadow-sm transition-shadow hover:shadow-md">
              <div className={`grid h-10 w-10 md:h-12 md:w-12 place-items-center rounded-2xl ${stat.bg} ${stat.color} mb-3`}>
                <Icon size={22} className="md:w-6 md:h-6" />
              </div>
              <p className="text-[11px] md:text-xs font-bold text-[#77717b]">{stat.title}</p>
              <p className="mt-1 break-words text-lg md:text-xl font-black text-[#28242b]">{stat.value}</p>
            </div>
          );
        })}
      </div>

      <ChartsClientWrapper data={chartData} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 bg-white rounded-3xl border border-[#e9e5eb] p-5 shadow-sm">
          <h3 className="text-sm font-black text-[#28242b] mb-4 flex items-center gap-2">
            <ArrowUpRight size={16} className="text-emerald-500" /> ۵ محصول پرفروش
          </h3>
          <div className="space-y-3">
            {topItems.length === 0 ? (
              <p className="text-xs text-[#77717b] text-center py-4">پس از ثبت سفارش‌های پرداخت‌شده، محصولات پرفروش نمایش داده می‌شوند.</p>
            ) : (
              topItems.map((item, index) => (
                <div key={item.productId} className="flex items-center gap-3">
                  <span className="w-5 h-5 flex items-center justify-center bg-[#fafafc] border border-[#e9e5eb] rounded-md text-[10px] font-bold text-[#77717b]">{(index + 1).toLocaleString('fa-IR')}</span>
                  <div className="flex-1 min-w-0"><p className="text-xs font-bold text-[#28242b] truncate">{item.name}</p></div>
                  <span className="text-[10px] font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">{Number(item.totalSold).toLocaleString('fa-IR')} عدد</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-3xl border border-[#e9e5eb] p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-black text-[#28242b] flex items-center gap-2"><Clock size={16} className="text-[#c61d70]" /> آخرین سفارش‌ها</h3>
            <Link href="/admin/orders" className="text-[10px] font-bold text-[#c61d70] hover:underline">مشاهده همه</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="text-[#77717b] border-b border-[#e9e5eb]">
                <tr>
                  <th className="pb-3 font-medium">مشتری</th>
                  <th className="pb-3 font-medium">کد رهگیری</th>
                  <th className="pb-3 font-medium">مبلغ</th>
                  <th className="pb-3 font-medium">وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f0f2]">
                {recentOrders.filter((order) => order.status !== 'cancelled').slice(0, 4).map((order) => (
                  <tr key={order.id} className="hover:bg-[#fafafc]">
                    <td className="py-3 font-bold text-[#28242b]">{order.firstName} {order.lastName}</td>
                    <td className="py-3 font-mono text-[#77717b]" dir="ltr">{order.trackingCode}</td>
                    <td className="py-3 font-bold">{formatDashboardToman(order.totalAmount)}</td>
                    <td className="py-3"><span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${order.status === 'delivered' ? 'bg-emerald-50 text-emerald-600' : order.status === 'pending' ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-600'}`}>{ORDER_STATUS_LABELS[order.status] || order.status}</span></td>
                  </tr>
                ))}
                {recentOrders.every((order) => order.status === 'cancelled') && (
                  <tr><td colSpan={4} className="py-8 text-center text-[#918a95]">هنوز سفارش فعالی ثبت نشده است.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

import AdminGuard from '@/components/admin/AdminGuard';

export default function AdminDashboard() {
  return (
    <AdminGuard>
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent />
      </Suspense>
    </AdminGuard>
  );
}
