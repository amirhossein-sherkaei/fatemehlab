'use client';

import dynamic from 'next/dynamic';
import type { DashboardChartDay } from '@/lib/admin-dashboard-metrics';

const DashboardCharts = dynamic(() => import('./DashboardCharts'), {
  ssr: false,
  loading: () => <div className="h-[300px] animate-pulse rounded-3xl border border-[#e9e5eb] bg-white" />,
});

export default function ChartsClientWrapper({ data }: { data: DashboardChartDay[] }) {
  return <DashboardCharts data={data} />;
}
