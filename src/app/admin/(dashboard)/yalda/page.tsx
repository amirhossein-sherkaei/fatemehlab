import { Suspense } from 'react';
import YaldaAdminClient from './client';

export const dynamic = 'force-dynamic';

function Loading() {
  return <div className="flex min-h-[50vh] items-center justify-center"><div className="h-9 w-9 animate-spin rounded-full border-4 border-[#c61d70] border-t-transparent" /></div>;
}

export default function YaldaAdminPage() {
  return <Suspense fallback={<Loading />}><YaldaAdminClient /></Suspense>;
}
