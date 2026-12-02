import { NextResponse } from 'next/server';
import { inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { siteSettings } from '@/db/schema';
import { normalizeCheckoutFeeSettings } from '@/lib/order-pricing';

const CHECKOUT_SETTING_KEYS = [
  'shippingFeeEnabled',
  'shippingFeeAmount',
  'freeShippingThreshold',
  'taxRate',
] as const;

export async function GET() {
  try {
    const rows = await db.select({ key: siteSettings.key, value: siteSettings.value })
      .from(siteSettings)
      .where(inArray(siteSettings.key, [...CHECKOUT_SETTING_KEYS]));
    const values = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    return NextResponse.json(
      { success: true, settings: normalizeCheckoutFeeSettings(values) },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
    );
  } catch (error) {
    console.error('[checkout/fees]', error);
    return NextResponse.json({ success: false, message: 'دریافت هزینه‌های سفارش ممکن نشد.' }, { status: 503 });
  }
}
