import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { siteSettings } from '@/db/schema';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const [setting] = await db.select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, 'yaldaThemeEnabled'))
      .limit(1);
    const enabled = typeof setting?.value === 'boolean' ? setting.value : true;
    return NextResponse.json({ enabled }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch {
    // Keep the server-rendered theme during a temporary settings-store outage.
    return NextResponse.json({ enabled: true }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  }
}
