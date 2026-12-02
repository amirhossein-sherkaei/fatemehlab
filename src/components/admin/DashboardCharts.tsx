'use client';

import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';
import { formatDashboardToman } from '@/lib/admin-dashboard-metrics';

type ChartDay = { date: string; fullDate: string; revenue: number; orders: number };

type TooltipProps = { active?: boolean; payload?: Array<{ value?: number; dataKey?: string }>; label?: string };

function RevenueTooltip({ active, payload, label }: TooltipProps) {
  const value = payload?.find((item) => item.dataKey === 'revenue')?.value;
  if (!active || typeof value !== 'number') return null;
  return (
    <div className="rounded-xl border border-[#e9e5eb] bg-white/95 p-3 text-xs shadow-xl backdrop-blur-md" dir="rtl">
      <p className="mb-2 font-bold text-[#28242b]">{label}</p>
      <p className="font-black text-[#c61d70]">درآمد کالاها: {formatDashboardToman(value)}</p>
    </div>
  );
}

function OrdersTooltip({ active, payload, label }: TooltipProps) {
  const value = payload?.find((item) => item.dataKey === 'orders')?.value;
  if (!active || typeof value !== 'number') return null;
  return (
    <div className="rounded-xl border border-[#e9e5eb] bg-white/95 p-3 text-xs shadow-xl backdrop-blur-md" dir="rtl">
      <p className="mb-2 font-bold text-[#28242b]">{label}</p>
      <p className="font-black text-blue-600">سفارش‌های ثبت‌شده: {value.toLocaleString('fa-IR')} عدد</p>
    </div>
  );
}

export default function DashboardCharts({ data }: { data: ChartDay[] }) {
  const hasRevenue = data.some((item) => item.revenue > 0);
  const hasOrders = data.some((item) => item.orders > 0);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section className="min-w-0 rounded-3xl border border-[#e9e5eb] bg-white p-5 shadow-sm" aria-label="نمودار درآمد هفت روز اخیر">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm font-black text-[#28242b]">
            <span className="h-2 w-2 rounded-full bg-[#c61d70]" /> روند درآمد قطعی ۷ روز اخیر
          </h3>
          {!hasRevenue && <span className="text-[10px] text-[#918a95]">هنوز فروش پرداخت‌شده‌ای ثبت نشده</span>}
        </div>
        <div className="h-[260px] w-full min-w-0" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 12, right: 12, left: 4, bottom: 4 }}>
              <defs>
                <linearGradient id="fblRevenueFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#c61d70" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#c61d70" stopOpacity={0.015} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#f0edf1" />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#77717b' }} axisLine={false} tickLine={false} tickMargin={10} />
              <YAxis tick={{ fontSize: 10, fill: '#77717b' }} axisLine={false} tickLine={false} tickFormatter={(value: number) => Math.round(value / 10).toLocaleString('fa-IR')} width={66} domain={[0, 'auto']} />
              <Tooltip content={<RevenueTooltip />} cursor={{ stroke: '#e8bfd2', strokeDasharray: '3 3' }} />
              <Area type="monotone" dataKey="revenue" stroke="#c61d70" strokeWidth={3} fill="url(#fblRevenueFill)" activeDot={{ r: 5, strokeWidth: 2 }} isAnimationActive />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="min-w-0 rounded-3xl border border-[#e9e5eb] bg-white p-5 shadow-sm" aria-label="نمودار تعداد سفارش هفت روز اخیر">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm font-black text-[#28242b]">
            <span className="h-2 w-2 rounded-full bg-blue-500" /> تعداد سفارش‌های ثبت‌شده در ۷ روز اخیر
          </h3>
          {!hasOrders && <span className="text-[10px] text-[#918a95]">سفارشی در این بازه ثبت نشده</span>}
        </div>
        <div className="h-[260px] w-full min-w-0" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 12, right: 12, left: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#f0edf1" />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#77717b' }} axisLine={false} tickLine={false} tickMargin={10} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#77717b' }} axisLine={false} tickLine={false} width={34} domain={[0, 'auto']} />
              <Tooltip content={<OrdersTooltip />} cursor={{ fill: '#f5f7fb' }} />
              <Bar dataKey="orders" fill="#4c82d8" radius={[7, 7, 0, 0]} maxBarSize={38} isAnimationActive />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
