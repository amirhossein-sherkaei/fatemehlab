import defaultBanners from '@/data/home-banners.json';

export const HOME_BANNER_SETTING_KEY = 'homeBannerConfig';
export const HOME_BANNER_MAX_SLIDES = 12;
export const HOME_BANNER_AI_RETAIN_COUNT = 4;

export type HomeBannerSlide = {
  id: string;
  title: string;
  image: string;
  mobileImage?: string;
  alt: string;
  href: string;
  active: boolean;
  order: number;
  objectPosition: string;
  origin?: 'manual' | 'ai';
  generatedAt?: string;
  campaignKey?: string;
  campaignProductId?: string;
};

export type HomeBannerAiAutomation = {
  enabled: boolean;
  everyDays: 3 | 5 | 7 | 14;
};

export type HomeBannerConfig = {
  slides: HomeBannerSlide[];
  autoPlay: boolean;
  intervalMs: number;
  aiAutomation: HomeBannerAiAutomation;
};

export function createDefaultHomeBannerConfig(): HomeBannerConfig {
  return {
    slides: (defaultBanners as Array<{ id: string; image: string; mobileImage?: string; alt: string; href?: string }>).map((item, index) => ({
      id: item.id,
      title: `بنر ${index + 1}`,
      image: item.image,
      ...(item.mobileImage ? { mobileImage: item.mobileImage } : {}),
      alt: item.alt || `بنر تبلیغاتی ${index + 1} فاطمه بیوتی لند`,
      href: item.href || '/products',
      active: true,
      order: index,
      objectPosition: 'center center',
      origin: 'manual',
    })),
    autoPlay: true,
    intervalMs: 5600,
    aiAutomation: { enabled: true, everyDays: 3 },
  };
}

function isSafeImageSource(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  if (value.startsWith('/banners/') && !value.startsWith('//') && !value.includes('\\')) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.toLowerCase().endsWith('.public.blob.vercel-storage.com');
  } catch {
    return false;
  }
}

function isSafeHref(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 500 || value.includes('\\')) return false;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function cleanHomeBannerConfig(input: unknown): HomeBannerConfig | null {
  if (!input || typeof input !== 'object') return null;
  const value = input as Record<string, unknown>;
  if (!Array.isArray(value.slides) || value.slides.length > HOME_BANNER_MAX_SLIDES) return null;

  const ids = new Set<string>();
  const slides: HomeBannerSlide[] = [];
  for (let index = 0; index < value.slides.length; index += 1) {
    const raw = value.slides[index] as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') return null;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const image = raw.image;
    const mobileImage = raw.mobileImage;
    const alt = typeof raw.alt === 'string' ? raw.alt.trim() : '';
    const href = raw.href;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || ids.has(id)) return null;
    if (!isSafeImageSource(image)) return null;
    if (mobileImage !== undefined && mobileImage !== '' && !isSafeImageSource(mobileImage)) return null;
    if (!alt || alt.length > 160 || !isSafeHref(href)) return null;
    ids.add(id);

    const allowedPositions = ['center center', 'center top', 'center bottom', 'left center', 'right center'];
    const objectPosition = typeof raw.objectPosition === 'string' && allowedPositions.includes(raw.objectPosition)
      ? raw.objectPosition
      : 'center center';
    const origin = raw.origin === 'ai' && typeof raw.generatedAt === 'string' && Number.isFinite(Date.parse(raw.generatedAt))
      ? 'ai'
      : 'manual';

    slides.push({
      id,
      title: typeof raw.title === 'string' ? raw.title.trim().slice(0, 100) : `بنر ${index + 1}`,
      image,
      ...(typeof mobileImage === 'string' && mobileImage ? { mobileImage } : {}),
      alt,
      href,
      active: raw.active !== false,
      order: Number.isInteger(raw.order) ? Math.max(0, Math.min(99, Number(raw.order))) : index,
      objectPosition,
      origin,
      ...(origin === 'ai' ? {
        generatedAt: String(raw.generatedAt),
        ...(typeof raw.campaignKey === 'string' ? { campaignKey: raw.campaignKey.slice(0, 120) } : {}),
        ...(typeof raw.campaignProductId === 'string' ? { campaignProductId: raw.campaignProductId.slice(0, 80) } : {}),
      } : {}),
    });
  }

  slides.sort((a, b) => a.order - b.order);
  const rawInterval = Number(value.intervalMs);
  const intervalMs = Number.isFinite(rawInterval) ? Math.max(3500, Math.min(15000, Math.round(rawInterval))) : 5600;
  const rawAutomation = value.aiAutomation && typeof value.aiAutomation === 'object'
    ? value.aiAutomation as Record<string, unknown>
    : {};
  const allowedCadences = [3, 5, 7, 14] as const;
  const everyDays = allowedCadences.includes(Number(rawAutomation.everyDays) as (typeof allowedCadences)[number])
    ? Number(rawAutomation.everyDays) as HomeBannerAiAutomation['everyDays']
    : 3;

  return {
    slides,
    autoPlay: value.autoPlay !== false,
    intervalMs,
    aiAutomation: {
      enabled: rawAutomation.enabled !== false,
      everyDays,
    },
  };
}

export function getLatestAiBannerDate(config: HomeBannerConfig): Date | null {
  const latest = config.slides
    .filter((slide) => slide.origin === 'ai' && slide.generatedAt)
    .map((slide) => Date.parse(slide.generatedAt!))
    .filter(Number.isFinite)
    .sort((a, b) => b - a)[0];
  return latest ? new Date(latest) : null;
}
