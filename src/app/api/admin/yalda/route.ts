import { NextResponse } from 'next/server';
import { eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { siteSettings } from '@/db/schema';
import { verifyAdmin } from '@/lib/auth';
import { normalizeYaldaCampaignPage } from '@/lib/yalda-campaign';
import { validateOrigin, rejectCsrf } from '@/lib/security';
import { revalidatePath } from 'next/cache';

export const dynamic = 'force-dynamic';

const PAGE_KEY = 'yaldaCampaignPage';
const PAGE_ENABLED_KEY = 'yaldaCampaignPageEnabled';
const THEME_ENABLED_KEY = 'yaldaThemeEnabled';
const MANAGED_KEYS = [PAGE_KEY, PAGE_ENABLED_KEY, THEME_ENABLED_KEY];

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export async function GET() {
  try {
    await verifyAdmin();
    const rows = await db.select({ key: siteSettings.key, value: siteSettings.value })
      .from(siteSettings)
      .where(inArray(siteSettings.key, MANAGED_KEYS));

    const values = new Map(rows.map((row) => [row.key, row.value]));
    return NextResponse.json({
      success: true,
      page: normalizeYaldaCampaignPage(values.get(PAGE_KEY)),
      pageEnabled: readBoolean(values.get(PAGE_ENABLED_KEY), true),
      themeEnabled: readBoolean(values.get(THEME_ENABLED_KEY), true),
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED' || error?.message === 'FORBIDDEN') {
      return NextResponse.json({ message: 'دسترسی غیرمجاز' }, { status: 401 });
    }
    return NextResponse.json({ message: 'خطا در دریافت تنظیمات یلدا' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const { valid } = validateOrigin(req);
    if (!valid) return rejectCsrf(req);
    await verifyAdmin();

    const body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ message: 'ساختار اطلاعات معتبر نیست.' }, { status: 400 });
    }

    const pageEnabled = readBoolean(body.pageEnabled, true);
    const themeEnabled = readBoolean(body.themeEnabled, true);
    const page = normalizeYaldaCampaignPage(body.page);

    await db.insert(siteSettings).values({ key: PAGE_KEY, value: page })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value: page, updatedAt: new Date() } });
    await db.insert(siteSettings).values({ key: PAGE_ENABLED_KEY, value: pageEnabled })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value: pageEnabled, updatedAt: new Date() } });
    await db.insert(siteSettings).values({ key: THEME_ENABLED_KEY, value: themeEnabled })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value: themeEnabled, updatedAt: new Date() } });

    revalidatePath('/yalda');
    revalidatePath('/');
    revalidatePath('/admin/yalda');
    return NextResponse.json({ success: true, page, pageEnabled, themeEnabled });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED' || error?.message === 'FORBIDDEN') {
      return NextResponse.json({ message: 'دسترسی غیرمجاز' }, { status: 401 });
    }
    return NextResponse.json({ message: 'ذخیره تنظیمات یلدا ناموفق بود.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { valid } = validateOrigin(req);
    if (!valid) return rejectCsrf(req);
    await verifyAdmin();

    const target = new URL(req.url).searchParams.get('target');
    if (target === 'page') {
      await db.delete(siteSettings).where(eq(siteSettings.key, PAGE_KEY));
      await db.insert(siteSettings).values({ key: PAGE_ENABLED_KEY, value: false })
        .onConflictDoUpdate({ target: siteSettings.key, set: { value: false, updatedAt: new Date() } });
    } else if (target === 'theme') {
      await db.insert(siteSettings).values({ key: THEME_ENABLED_KEY, value: false })
        .onConflictDoUpdate({ target: siteSettings.key, set: { value: false, updatedAt: new Date() } });
    } else {
      return NextResponse.json({ message: 'بخش درخواستی معتبر نیست.' }, { status: 400 });
    }

    revalidatePath('/yalda');
    revalidatePath('/');
    revalidatePath('/admin/yalda');
    return NextResponse.json({ success: true, target });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED' || error?.message === 'FORBIDDEN') {
      return NextResponse.json({ message: 'دسترسی غیرمجاز' }, { status: 401 });
    }
    return NextResponse.json({ message: 'حذف بخش یلدا انجام نشد.' }, { status: 500 });
  }
}
