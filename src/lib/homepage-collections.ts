/**
 * Homepage collections are deliberately keyed by published product slugs.
 * This keeps the storefront useful while existing product.categoryId values are null,
 * and requires no database migration. Keep the slug lists aligned with real products.
 */
export const HOMEPAGE_COLLECTIONS = [
  {
    key: 'hair',
    label: 'مراقبت مو',
    eyebrow: 'HAIR CARE',
    description: 'شامپو مورینگا و سرم دو فاز تقویت مو',
    slugs: ['serom2faz', 'shampoo-moringa'],
    icon: 'hair',
  },
  {
    key: 'skin',
    label: 'مراقبت پوست',
    eyebrow: 'SKIN CARE',
    description: 'سرم لیفتینگ، کرم‌های گاتیو و تونرهای ویتابلا',
    slugs: ['lifting', 'cheshm', 'kerembeaumemtic', 'Kerem_gateui', 'vitabla', 'toner-vitabla'],
    icon: 'skin',
  },
  {
    key: 'cleansing',
    label: 'پاکسازی پوست',
    eyebrow: 'CLEANSE',
    description: 'صابون کربن فعال و صابون روشن‌کننده بیز',
    slugs: ['sabonkarbon', 'exfoliating-soap'],
    icon: 'cleansing',
  },
  {
    key: 'makeup',
    label: 'آرایش صورت',
    eyebrow: 'MAKEUP',
    description: 'پنکیک مات ۱۰۱ بیز',
    slugs: ['pancake-101'],
    icon: 'makeup',
  },
] as const;

export type HomepageCollectionKey = (typeof HOMEPAGE_COLLECTIONS)[number]['key'];

export function getHomepageCollection(key: string) {
  return HOMEPAGE_COLLECTIONS.find((collection) => collection.key === key);
}
