import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { siteSettings } from '@/db/schema';
import { verifyAdmin } from '@/lib/auth';
import { rejectCsrf, validateOrigin } from '@/lib/security';
import {
  cleanHomeBannerConfig,
  createDefaultHomeBannerConfig,
  HOME_BANNER_SETTING_KEY,
} from '@/lib/home-banner-config';

// FBL_HOME_BANNER_AI_V18 — preserve AI provenance and automation preferences.

export async function GET() {
  try {
    await verifyAdmin();
    const [row] = await db.select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, HOME_BANNER_SETTING_KEY))
      .limit(1);
    const saved = row?.value ? cleanHomeBannerConfig(row.value) : null;
    return NextResponse.json({
      success: true,
      config: saved ?? createDefaultHomeBannerConfig(),
      usingDefaults: !saved,
    });
  } catch (error) {
    if (error instanceof Error && ['UNAUTHORIZED', 'FORBIDDEN'].includes(error.message)) {
      return NextResponse.json({ success: false, message: 'دسترسی غیرمجاز' }, { status: 401 });
    }
    console.error('[ADMIN_BANNERS_GET]', error);
    return NextResponse.json({ success: false, message: 'دریافت تنظیمات اسلایدر انجام نشد.' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const origin = validateOrigin(req);
  if (!origin.valid) return rejectCsrf(req);

  try {
    await verifyAdmin();
    const body = await req.json();
    const config = cleanHomeBannerConfig(body);
    if (!config) {
      return NextResponse.json({
        success: false,
        message: 'اطلاعات بنرها نامعتبر است. تصویر، متن جایگزین، لینک و تنظیم تولید خودکار را بررسی کن.',
      }, { status: 400 });
    }

    await db.insert(siteSettings)
      .values({ key: HOME_BANNER_SETTING_KEY, value: config })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { value: config, updatedAt: new Date() },
      });

    revalidatePath('/');
    revalidatePath('/admin/banners');
    return NextResponse.json({ success: true, config });
  } catch (error) {
    if (error instanceof Error && ['UNAUTHORIZED', 'FORBIDDEN'].includes(error.message)) {
      return NextResponse.json({ success: false, message: 'دسترسی غیرمجاز' }, { status: 401 });
    }
    console.error('[ADMIN_BANNERS_PUT]', error);
    return NextResponse.json({ success: false, message: 'ذخیره تنظیمات اسلایدر انجام نشد.' }, { status: 500 });
  }
}
