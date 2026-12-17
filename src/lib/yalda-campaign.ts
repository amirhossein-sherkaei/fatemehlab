export type YaldaCampaignPageSettings = {
  eyebrow: string;
  title: string;
  subtitle: string;
  description: string;
  ctaLabel: string;
};

export const DEFAULT_YALDA_CAMPAIGN_PAGE: YaldaCampaignPageSettings = {
  eyebrow: 'شب یلدا، به وقت زیبایی',
  title: 'شب یلدا؛ بهانه‌ای برای درخشش تو',
  subtitle: 'جشن یلدای فاطمه بیوتی لند',
  description:
    'برای بلندترین شب سال، لحظه‌ای برای خودت و عزیزانت کنار بگذار. انتخاب‌های زیبایی و مراقبت پوست و مو را ببین و با خیال راحت محصول مناسب خودت را پیدا کن.',
  ctaLabel: 'دیدن انتخاب‌های یلدایی',
};

const limits: Record<keyof YaldaCampaignPageSettings, number> = {
  eyebrow: 70,
  title: 110,
  subtitle: 110,
  description: 480,
  ctaLabel: 48,
};

export function normalizeYaldaCampaignPage(value: unknown): YaldaCampaignPageSettings {
  const input = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

  return Object.fromEntries(
    (Object.keys(DEFAULT_YALDA_CAMPAIGN_PAGE) as Array<keyof YaldaCampaignPageSettings>).map((key) => {
      const candidate = typeof input[key] === 'string'
        ? input[key] as string
        : DEFAULT_YALDA_CAMPAIGN_PAGE[key];
      const normalized = candidate.replace(/[<>]/g, '').trim().slice(0, limits[key]);
      return [key, normalized || DEFAULT_YALDA_CAMPAIGN_PAGE[key]];
    }),
  ) as YaldaCampaignPageSettings;
}
