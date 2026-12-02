import { NextResponse } from 'next/server';
import { validateOrigin, rejectCsrf } from '@/lib/security';
import { db } from '@/lib/db';
import { siteSettings } from '@/db/schema';
import { revalidatePath } from 'next/cache';
import { verifyAdmin } from '@/lib/auth';

export async function GET() {
  try {
    await verifyAdmin();
    const settings = await db.select().from(siteSettings);
    return NextResponse.json({ success: true, settings });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED' || error?.message === 'FORBIDDEN') {
      return NextResponse.json({ message: 'دسترسی غیرمجاز' }, { status: 401 });
    }
    return NextResponse.json({ message: 'خطا در دریافت تنظیمات' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const { valid: originValid } = validateOrigin(req);
    if (!originValid) return rejectCsrf(req);

    await verifyAdmin();
    const body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ message: 'ساختار تنظیمات معتبر نیست.' }, { status: 400 });
    }

    if (Object.prototype.hasOwnProperty.call(body, 'shippingFeeEnabled')) {
      const enabled = body.shippingFeeEnabled;
      if (enabled === 'true') body.shippingFeeEnabled = true;
      else if (enabled === 'false') body.shippingFeeEnabled = false;
      else if (typeof enabled !== 'boolean') {
        return NextResponse.json({ message: 'وضعیت هزینه ارسال معتبر نیست.' }, { status: 400 });
      }
    }
    for (const key of ['shippingFeeAmount', 'freeShippingThreshold'] as const) {
      if (Object.prototype.hasOwnProperty.call(body, key)) {
        const value = typeof body[key] === 'number' ? body[key] : Number(body[key]);
        if (!Number.isSafeInteger(value) || value < 0 || value > 2_147_483_647) {
          return NextResponse.json({ message: 'مبالغ ارسال باید عدد صحیح و غیرمنفی باشند.' }, { status: 400 });
        }
        body[key] = value;
      }
    }
    if (Object.prototype.hasOwnProperty.call(body, 'taxRate')) {
      const value = typeof body.taxRate === 'number' ? body.taxRate : Number(body.taxRate);
      if (!Number.isFinite(value) || value < 0 || value > 100 || Math.round(value * 100) !== value * 100) {
        return NextResponse.json({ message: 'نرخ مالیات باید بین صفر تا ۱۰۰ و حداکثر با دو رقم اعشار باشد.' }, { status: 400 });
      }
      body.taxRate = value;
    }

    const entries = Object.entries(body);

    for (const [key, value] of entries) {
      await db.insert(siteSettings)
        .values({ key, value })
        .onConflictDoUpdate({
          target: siteSettings.key,
          set: { value, updatedAt: new Date() },
        });
    }

    revalidatePath('/admin/settings');
    revalidatePath('/');

    return NextResponse.json({ success: true });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED' || error?.message === 'FORBIDDEN') {
      return NextResponse.json({ message: 'دسترسی غیرمجاز' }, { status: 401 });
    }
    return NextResponse.json({ message: 'خطا در ذخیره تنظیمات' }, { status: 500 });
  }
}