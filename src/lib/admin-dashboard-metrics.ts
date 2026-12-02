export const SETTLED_ORDER_STATUSES = ['paid', 'processing', 'shipped', 'delivered'] as const;

export type DashboardChartDay = {
  date: string;
  fullDate: string;
  revenue: number;
  orders: number;
};

export type DashboardChartOrder = {
  totalAmount: number;
  shippingAmount?: number | null;
  taxAmount?: number | null;
  status: string;
  createdAt: Date | string;
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Returns a calendar key in the store's business timezone, independent of the Vercel region. */
export function getTehranDateKey(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function shiftDateKey(dateKey: string, offsetDays: number): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  if (![year, month, day].every(Number.isFinite)) return '';
  const shifted = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

export function buildLast7Days(referenceDate: Date = new Date()): DashboardChartDay[] {
  const todayKey = getTehranDateKey(referenceDate);
  if (!todayKey) return [];

  return Array.from({ length: 7 }, (_, index) => {
    const fullDate = shiftDateKey(todayKey, index - 6);
    // Use local noon in Tehran for a stable Persian label, avoiding UTC date rollover.
    const labelDate = new Date(`${fullDate}T12:00:00+03:30`);
    return {
      date: new Intl.DateTimeFormat('fa-IR', {
        timeZone: 'Asia/Tehran',
        month: 'short',
        day: 'numeric',
      }).format(labelDate),
      fullDate,
      revenue: 0,
      orders: 0,
    };
  });
}

export function getTehranDayStart(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00+03:30`);
}

/**
 * Order volume counts every recorded order, including pending and cancelled records.
 * Revenue counts only settled statuses and excludes shipping and VAT from store revenue.
 */
export function aggregateDashboardChartData(
  rows: DashboardChartOrder[],
  days: DashboardChartDay[],
): DashboardChartDay[] {
  const result = days.map((day) => ({ ...day, revenue: 0, orders: 0 }));
  const byDate = new Map(result.map((day) => [day.fullDate, day]));
  const settled = new Set<string>(SETTLED_ORDER_STATUSES);

  for (const order of rows) {
    const key = getTehranDateKey(order.createdAt);
    const day = byDate.get(key);
    if (!day) continue;

    day.orders += 1;
    if (settled.has(order.status)) {
      const merchandiseRevenue = Math.max(
        0,
        Number(order.totalAmount || 0) - Number(order.shippingAmount || 0) - Number(order.taxAmount || 0),
      );
      day.revenue += merchandiseRevenue;
    }
  }

  return result;
}

export function formatDashboardToman(rialAmount: number): string {
  const safeAmount = Number.isFinite(rialAmount) ? rialAmount : 0;
  return `${Math.round(safeAmount / 10).toLocaleString('fa-IR')} تومان`;
}
