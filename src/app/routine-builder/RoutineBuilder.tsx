'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen as BookOpenIcon,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Droplets,
  Flower2,
  Heart,
  Leaf,
  LoaderCircle,
  MoonStar,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  SunMedium,
  WandSparkles,
  Waves,
  Wind,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCartStore } from '@/store/cart';
import { formatToman } from '@/lib/currency';
import SafeImage from '@/components/product/SafeImage';
import styles from './routine-builder.module.css';

type RoutineType = 'skin' | 'hair';
type ProfileType = 'dry' | 'oily' | 'combination' | 'normal' | 'sensitive' | 'unknown' | 'colored';
type Goal = 'hydration' | 'oil-balance' | 'daily-care' | 'radiance' | 'scalp-care' | 'frizz-control' | 'color-care';
type Budget = '500000' | '1000000' | '2000000' | 'any';
type Complexity = 'minimal' | 'balanced';
type FragrancePreference = 'any' | 'prefer-fragrance-free';
type IngredientPreference = 'essential-oils' | 'denatured-alcohol' | 'retinoids' | 'exfoliating-acids';
type HairTexture = 'straight' | 'wavy' | 'curly' | 'coily' | 'unknown';

type RoutineProduct = {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  price: number;
  priceToman: number;
  stock: number;
  hasVariants: boolean;
  mainImage: string | null;
  usage: string;
  warnings: string;
  description: string;
  ingredients: string;
  countryOfOrigin: string;
  specifications: Array<{ key: string; value: string }>;
  availableVariantCount: number;
  priceFromVariant: boolean;
  dataCoverage: { score: number; label: string; fields: Record<string, boolean> };
  suitabilityEvidence: { status: string; label: string };
  goalEvidence: { status: 'documented-match' | 'general-care' | 'not-documented'; label: string; source: string; evidenceExcerpt: string };
  fragranceEvidence: string;
};

type RoutineStep = {
  title: string;
  reason: string;
  product: RoutineProduct | null;
};

type RoutineSection = {
  kind: 'morning' | 'evening' | 'washday' | 'weekly';
  title: string;
  summary: string;
  steps: RoutineStep[];
};

type RoutineResult = {
  title: string;
  intro: string;
  profileSummary: string;
  sections: RoutineSection[];
  tips: string[];
  products: RoutineProduct[];
  totalPriceToman: number;
  routinePrinciple: string;
  editorialNotes: string[];
  catalogQuality: {
    averageCoverage: number;
    productsReviewed: number;
    productsWithoutUsage: number;
    productsWithoutIngredients: number;
    productsWithoutSuitability: number;
    note: string;
  };
  productSelectionNote: string;
  noProductReason: string | null;
  references: Array<{ label: string; organization: string; url: string }>;
  disclaimer: string;
};

type Props = {
  initialHeroImage: string | null;
  canGenerateVisual: boolean;
};

const skinProfiles: Array<{ value: ProfileType; label: string; note: string }> = [
  { value: 'dry', label: 'خشک', note: 'احساس کشیدگی یا کمبود رطوبت' },
  { value: 'oily', label: 'چرب', note: 'براق‌شدن سریع پوست' },
  { value: 'combination', label: 'مختلط', note: 'چربی بیشتر در ناحیه T' },
  { value: 'normal', label: 'معمولی', note: 'بدون خشکی یا چربی غالب' },
  { value: 'sensitive', label: 'حساس', note: 'واکنش‌پذیری بیشتر به بعضی محصولات' },
  { value: 'unknown', label: 'مطمئن نیستم', note: 'برای شروع، انتخابی محتاطانه‌تر' },
];

const hairProfiles: Array<{ value: ProfileType; label: string; note: string }> = [
  { value: 'dry', label: 'خشک', note: 'نیازمند مراقبت رطوبتی بیشتر' },
  { value: 'oily', label: 'چرب', note: 'چرب‌شدن سریع ریشه مو' },
  { value: 'normal', label: 'معمولی', note: 'بدون خشکی یا چربی غالب' },
  { value: 'colored', label: 'رنگ‌شده', note: 'مراقبت ملایم از موهای رنگ‌شده' },
  { value: 'unknown', label: 'مطمئن نیستم', note: 'پیشنهاد ساده و محافظه‌کارانه' },
];

const ingredientPreferenceOptions: Array<{ value: IngredientPreference; label: string; note: string }> = [
  { value: 'essential-oils', label: 'روغن‌های اسانسی', note: 'مثل اسانس‌های گیاهی ثبت‌شده' },
  { value: 'denatured-alcohol', label: 'الکل دناتوره / اتانول', note: 'Alcohol Denat. و اتانول ثبت‌شده' },
  { value: 'retinoids', label: 'رتینوئیدها', note: 'مثل رتینول و رتینال' },
  { value: 'exfoliating-acids', label: 'اسیدهای لایه‌بردار', note: 'مثل AHA و BHA ثبت‌شده' },
];

const hairTextureOptions: Array<{ value: HairTexture; label: string; note: string }> = [
  { value: 'straight', label: 'صاف', note: 'بدون حالت موج‌دار مشخص' },
  { value: 'wavy', label: 'موج‌دار', note: 'دارای موج طبیعی' },
  { value: 'curly', label: 'فر', note: 'فرهای مشخص و حلقه‌ای' },
  { value: 'coily', label: 'فر فشرده', note: 'فرهای ریز و متراکم' },
  { value: 'unknown', label: 'مطمئن نیستم', note: 'بدون محدودیت در پیشنهاد' },
];

const skinGoals: Array<{ value: Goal; label: string; icon: typeof Droplets; description: string }> = [
  { value: 'hydration', label: 'رطوبت‌رسانی', icon: Droplets, description: 'توجه به حس نرمی و رطوبت پوست' },
  { value: 'oil-balance', label: 'تعادل چربی', icon: Waves, description: 'مراقبت متعادل و بدون زیاده‌روی' },
  { value: 'daily-care', label: 'مراقبت روزانه', icon: SunMedium, description: 'یک برنامه ساده و قابل‌تداوم' },
  { value: 'radiance', label: 'شفافیت ظاهری', icon: Sparkles, description: 'تمرکز بر ظاهر شاداب و یکدست' },
];

const hairGoals: Array<{ value: Goal; label: string; icon: typeof Droplets; description: string }> = [
  { value: 'daily-care', label: 'مراقبت روزمره', icon: SunMedium, description: 'برنامه ساده بدون ادعای اثر اختصاصی' },
  { value: 'hydration', label: 'رطوبت‌رسانی', icon: Droplets, description: 'توجه به نرمی و لطافت مو' },
  { value: 'scalp-care', label: 'مراقبت از پوست سر', icon: Flower2, description: 'انتخابی متناسب با وضعیت پوست سر' },
  { value: 'frizz-control', label: 'مدیریت وز مو', icon: Wind, description: 'توجه به نظم و حالت ظاهری مو' },
  { value: 'color-care', label: 'مراقبت از موی رنگ‌شده', icon: Heart, description: 'روتین ساده برای موی رنگ‌شده' },
];

const budgetOptions: Array<{ value: Budget; label: string; note: string }> = [
  { value: '500000', label: 'تا ۵۰۰ هزار تومان', note: 'اقتصادی' },
  { value: '1000000', label: 'تا ۱ میلیون تومان', note: 'متعادل' },
  { value: '2000000', label: 'تا ۲ میلیون تومان', note: 'انتخاب‌های بیشتر' },
  { value: 'any', label: 'بدون محدودیت', note: 'اولویت با تناسب' },
];

function getSectionIcon(kind: RoutineSection['kind']) {
  if (kind === 'morning') return SunMedium;
  if (kind === 'evening') return MoonStar;
  if (kind === 'washday') return Droplets;
  return Clock3;
}

function getMissingProductFields(fields: Record<string, boolean>): string[] {
  const labels: Record<string, string> = {
    category: 'دسته‌بندی',
    description: 'توضیحات',
    suitability: 'تناسب نوع پوست یا مو',
    brand: 'برند',
    image: 'تصویر محصول',
    price: 'قیمت معتبر',
    stock: 'موجودی',
    specifications: 'مشخصات تکمیلی',
    countryOfOrigin: 'کشور سازنده',
    ingredients: 'ترکیبات',
    usage: 'روش مصرف',
    warnings: 'هشدارها',
  };
  return Object.entries(fields)
    .filter(([, isRecorded]) => !isRecorded)
    .map(([key]) => labels[key] || key);
}

export default function RoutineBuilder({ initialHeroImage, canGenerateVisual }: Props) {
  const [routineType, setRoutineType] = useState<RoutineType>('skin');
  const [profileType, setProfileType] = useState<ProfileType | ''>('');
  const [goal, setGoal] = useState<Goal | ''>('');
  const [budget, setBudget] = useState<Budget>('1000000');
  const [complexity, setComplexity] = useState<Complexity>('minimal');
  const [fragrancePreference, setFragrancePreference] = useState<FragrancePreference>('any');
  const [ingredientPreferences, setIngredientPreferences] = useState<IngredientPreference[]>([]);
  const [hairTexture, setHairTexture] = useState<HairTexture>('unknown');
  const [shareBusy, setShareBusy] = useState(false);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [visualLoading, setVisualLoading] = useState(false);
  const [heroImage, setHeroImage] = useState(initialHeroImage);
  const [error, setError] = useState('');
  const [routine, setRoutine] = useState<RoutineResult | null>(null);
  const [addedProducts, setAddedProducts] = useState<string[]>([]);
  const [bundleAdded, setBundleAdded] = useState(false);
  const addItem = useCartStore((state) => state.addItem);
  const addBundle = useCartStore((state) => state.addBundle);
  const openCart = useCartStore((state) => state.openCart);

  const profileOptions = routineType === 'skin' ? skinProfiles : hairProfiles;
  const goalOptions = routineType === 'skin' ? skinGoals : hairGoals;
  const canContinue = step === 1 || (step === 2 && Boolean(profileType)) || (step === 3 && Boolean(goal)) || step === 4;

  const purchasableProducts = useMemo(
    () => routine?.products.filter((product) => !product.hasVariants && product.stock > 0) || [],
    [routine],
  );

  const handleRoutineTypeChange = (next: RoutineType) => {
    setRoutineType(next);
    setProfileType('');
    setGoal('');
    setHairTexture('unknown');
  };

  const handleGenerate = async () => {
    if (!profileType || !goal) {
      setError('لطفاً نوع پوست یا مو و هدف اصلی را انتخاب کنید.');
      return;
    }

    setLoading(true);
    setError('');
    setRoutine(null);
    setAddedProducts([]);
    setBundleAdded(false);

    try {
      const response = await fetch('/api/routine-builder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ routineType, profileType, hairTexture: routineType === 'hair' ? hairTexture : 'unknown', goal, budget, complexity, fragrancePreference, ingredientPreferences }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success || !payload?.routine) {
        throw new Error(payload?.message || 'ساخت روتین انجام نشد. دوباره تلاش کنید.');
      }
      setRoutine(payload.routine as RoutineResult);
      window.setTimeout(() => {
        document.getElementById('routine-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'ارتباط با سرویس هوش مصنوعی برقرار نشد.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateVisual = async () => {
    if (!canGenerateVisual || visualLoading) return;
    setVisualLoading(true);
    setError('');
    try {
      const response = await fetch('/api/routine-builder/visual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: Boolean(heroImage) }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success || typeof payload.imageUrl !== 'string') {
        throw new Error(payload?.message || 'ساخت تصویر اختصاصی انجام نشد.');
      }
      setHeroImage(payload.imageUrl);
      toast.success(payload.reused ? 'تصویر موجود دوباره استفاده شد.' : 'تصویر اختصاصی روتین‌ساز آماده شد.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'ساخت تصویر ناموفق بود.');
    } finally {
      setVisualLoading(false);
    }
  };

  const addOneProduct = (product: RoutineProduct) => {
    if (product.hasVariants) return;
    addItem({
      id: product.id,
      productId: product.id,
      hasVariants: false,
      name: product.name,
      slug: product.slug,
      price: product.price,
      mainImage: product.mainImage,
      stock: product.stock,
    }, 1);
    setAddedProducts((current) => current.includes(product.id) ? current : [...current, product.id]);
    toast.success(`${product.name} به سبد خرید اضافه شد.`);
  };

  const addRoutineBundle = () => {
    if (purchasableProducts.length === 0 || bundleAdded) return;
    addBundle(purchasableProducts.map((product) => ({
      id: product.id,
      productId: product.id,
      hasVariants: false,
      name: product.name,
      slug: product.slug,
      price: product.price,
      mainImage: product.mainImage,
      stock: product.stock,
    })));
    setBundleAdded(true);
    toast.success('محصولات قابل‌افزودن روتین به سبد خرید اضافه شدند.');
    openCart();
  };

  const buildRoutineShareText = () => {
    if (!routine) return '';
    const sections = routine.sections.map((section) => {
      const steps = section.steps.map((item) => {
        const productLabel = item.product ? ` — ${item.product.name} (${formatToman(item.product.price)})` : '';
        return `• ${item.title}${productLabel}\n  ${item.reason}`;
      }).join('\n');
      return `${section.title}\n${section.summary}\n${steps}`;
    }).join('\n\n');
    return [
      `روتین پیشنهادی من | فاطمه بیوتی لند`,
      routine.title,
      routine.intro,
      sections,
      routine.products.length > 0 ? `مجموع محصولات منتخب: ${routine.totalPriceToman.toLocaleString('fa-IR')} تومان` : 'برای این انتخاب‌ها محصول فروشگاهی با شواهد کافی پیشنهاد نشد؛ این برنامه صرفاً راهنمای عمومی است.',
      fragrancePreference === 'prefer-fragrance-free' ? 'ترجیح رایحه: نام رایحه در فهرست ترکیبات ثبت‌شده دیده نشود' : '',
      ingredientPreferences.length > 0 ? `ترجیحات ترکیبات: ${ingredientPreferenceOptions.filter((item) => ingredientPreferences.includes(item.value)).map((item) => item.label).join('، ')}` : '',
      `مبنای اطلاعات: ${routine.catalogQuality.averageCoverage.toLocaleString('fa-IR')}٪ تکمیل فیلدهای ثبت‌شده فروشگاه؛ این عدد ارزیابی علمی محصول نیست.`,
      'این پیشنهاد راهنمای عمومی مراقبت زیبایی است و جایگزین نظر متخصص نیست.',
      'راهنمای پوست: https://www.aad.org/public/everyday-care/skin-care-basics/care/skin-care-budget',
      'راهنمای مو: https://www.aad.org/public/everyday-care/hair-scalp-care/hair/healthy-hair-tips',
      'اطلاعات رایحه در محصولات آرایشی: https://www.fda.gov/cosmetics/cosmetic-ingredients/fragrances-cosmetics',
      'fatemehbeautyland.ir/routine-builder',
    ].filter(Boolean).join('\n\n');
  };

  const handleShareRoutine = async () => {
    if (!routine || shareBusy) return;
    setShareBusy(true);
    try {
      const text = buildRoutineShareText();
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: 'روتین من | فاطمه بیوتی لند', text });
        toast.success('روتین برای اشتراک‌گذاری آماده شد.');
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        toast.success('متن روتین کپی شد.');
      } else {
        throw new Error('SHARE_UNAVAILABLE');
      }
    } catch (shareError) {
      if (shareError instanceof Error && shareError.name === 'AbortError') return;
      toast.error('اشتراک‌گذاری در این مرورگر در دسترس نیست. از گزینه چاپ استفاده کن.');
    } finally {
      setShareBusy(false);
    }
  };

  const resetRoutine = () => {
    setRoutine(null);
    setError('');
    setStep(1);
    setAddedProducts([]);
    setBundleAdded(false);
  };

  return (
    <div className={styles.page}>
      <div className={styles.ambient} aria-hidden="true" />
      <div className={styles.container}>
        <section className={styles.hero} aria-labelledby="routine-hero-title">
          <div className={styles.heroCopy}>
            <div className={styles.eyebrow}><span /> FATEMEH BEAUTY LAND <i /> PERSONAL CARE STUDIO</div>
            <p className={styles.heroOverline}>یک انتخاب آگاهانه، از شناخت بهتر شروع می‌شود</p>
            <h1 id="routine-hero-title" className={styles.heroTitle}>
              روتین زیبایی تو،<br /><em>با انتخاب‌های دقیق‌تر.</em>
            </h1>
            <p className={styles.heroDescription}>
              چند سؤال کوتاه را پاسخ بده؛ دستیار هوشمند ما با بررسی اطلاعات محصولات واقعی و موجود فروشگاه، یک برنامه ساده و متناسب با انتخاب‌هایت پیشنهاد می‌دهد.
            </p>
            <div className={styles.heroActions}>
              <button type="button" className={styles.primaryButton} onClick={() => document.getElementById('routine-form')?.scrollIntoView({ behavior: 'smooth' })}>
                ساخت روتین من <ArrowLeft size={17} />
              </button>
              <span className={styles.heroTrust}><ShieldCheck size={16} /> بدون نیاز به ثبت‌نام</span>
            </div>
            <div className={styles.heroMetrics}>
              <div><strong>۴</strong><span>مرحله شخصی‌سازی</span></div>
              <div><strong>AI</strong><span>پیشنهاد هوشمند</span></div>
              <div><strong>واقعی</strong><span>محصولات موجود فروشگاه</span></div>
            </div>
            {canGenerateVisual && !heroImage && (
              <button type="button" className={styles.visualAdminButton} onClick={handleGenerateVisual} disabled={visualLoading}>
                {visualLoading ? <LoaderCircle className="animate-spin" size={15} /> : <WandSparkles size={15} />}
                تولید تصویر اختصاصی با هوش مصنوعی فعلی
              </button>
            )}
          </div>

          <div className={styles.heroVisual}>
            {heroImage ? (
              <>
                <SafeImage src={heroImage} alt="تصویر اختصاصی روتین‌ساز فاطمه بیوتی لند" fill priority className={styles.heroImage} sizes="(max-width: 900px) 100vw, 45vw" />
                <div className={styles.heroImageOverlay} />
              </>
            ) : (
              <div className={styles.heroArtwork} aria-hidden="true">
                <span className={styles.artHaloOne} />
                <span className={styles.artHaloTwo} />
                <span className={styles.artOrbOne} />
                <span className={styles.artOrbTwo} />
                <div className={styles.artGlass}><Droplets size={43} strokeWidth={1.15} /></div>
                <div className={styles.artPetal}><Flower2 size={37} strokeWidth={1.1} /></div>
                <div className={styles.artBottle}><span /><i /><b /></div>
                <div className={styles.artSignature}>FBL <small>BEAUTY RITUALS</small></div>
              </div>
            )}
            <div className={styles.heroVisualLabel}>
              <span className={styles.visualLabelIcon}><Sparkles size={15} /></span>
              <div><strong>روتین متناسب با تو</strong><small>پیشنهاد بر پایه اطلاعات محصول</small></div>
              <BadgeCheck size={18} />
            </div>
            {canGenerateVisual && heroImage && (
              <button type="button" className={styles.regenerateVisualButton} onClick={handleGenerateVisual} disabled={visualLoading}>
                {visualLoading ? <LoaderCircle className="animate-spin" size={14} /> : <RefreshCw size={14} />}
                بازسازی تصویر
              </button>
            )}
          </div>
        </section>

        <section className={styles.principles} aria-label="ویژگی‌های روتین‌ساز">
          <div><span><ShieldCheck size={18} /></span><div><strong>پیشنهاد محتاطانه</strong><small>بدون تشخیص یا ادعای درمان</small></div></div>
          <div><span><PackageCheck size={18} /></span><div><strong>محصولات واقعی</strong><small>بر اساس موجودی و قیمت فروشگاه</small></div></div>
          <div><span><Heart size={18} /></span><div><strong>بدون شلوغی</strong><small>تعداد محصول فقط به‌اندازه نیاز</small></div></div>
        </section>

        <section id="routine-form" className={styles.builderSection} aria-labelledby="builder-title">
          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.sectionKicker}>YOUR PERSONAL BEAUTY ROUTINE</span>
              <h2 id="builder-title">از خودت شروع کن</h2>
              <p>پاسخ‌ها فقط برای ساخت همین پیشنهاد استفاده می‌شوند و در حساب کاربری ذخیره نمی‌شوند.</p>
            </div>
            <div className={styles.stepCounter}><strong>{step.toLocaleString('fa-IR')}</strong><span>از ۴ مرحله</span></div>
          </div>

          <nav className={styles.stepNav} aria-label={`مرحله ${step} از ۴`}>
            {[
              { number: 1, label: 'نوع روتین' },
              { number: 2, label: 'شناخت پوست یا مو' },
              { number: 3, label: 'هدف مراقبت' },
              { number: 4, label: 'ترجیحات و بودجه' },
            ].map((item) => (
              <div key={item.number} className={`${styles.stepNavItem} ${step === item.number ? styles.stepNavActive : ''} ${step > item.number ? styles.stepNavDone : ''}`} aria-current={step === item.number ? 'step' : undefined}>
                <span>{step > item.number ? <Check size={13} /> : item.number.toLocaleString('fa-IR')}</span>
                <small>{item.label}</small>
              </div>
            ))}
          </nav>

          <div className={styles.formCard}>
            {step === 1 && (
              <div className={styles.formStep}>
                <div className={styles.stepHeading}>
                  <span className={styles.stepIndex}>01</span>
                  <div><h3>برای کدام روتین برنامه می‌خواهی؟</h3><p>اول حوزه مراقبت را انتخاب کن.</p></div>
                </div>
                <div className={styles.choiceGrid}>
                  <button type="button" onClick={() => handleRoutineTypeChange('skin')} aria-pressed={routineType === 'skin'} className={`${styles.choiceCard} ${routineType === 'skin' ? styles.choiceSelected : ''}`}>
                    <span className={styles.choiceIcon}><Droplets size={25} strokeWidth={1.55} /></span>
                    <strong>مراقبت از پوست</strong>
                    <small>شناخت نوع پوست و انتخاب مراقبت روزانه</small>
                    <span className={styles.choiceCheck}>{routineType === 'skin' && <Check size={15} />}</span>
                  </button>
                  <button type="button" onClick={() => handleRoutineTypeChange('hair')} aria-pressed={routineType === 'hair'} className={`${styles.choiceCard} ${routineType === 'hair' ? styles.choiceSelected : ''}`}>
                    <span className={styles.choiceIcon}><Wind size={25} strokeWidth={1.55} /></span>
                    <strong>مراقبت از مو</strong>
                    <small>انتخاب برنامه‌ای ساده برای جنس و نیاز مو</small>
                    <span className={styles.choiceCheck}>{routineType === 'hair' && <Check size={15} />}</span>
                  </button>
                </div>
                <div className={styles.stepFooter}>
                  <span className={styles.helperText}>می‌توانی بعداً نوع روتین را تغییر بدهی.</span>
                  <button type="button" className={styles.primaryButton} onClick={() => setStep(2)}>ادامه <ArrowLeft size={17} /></button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className={styles.formStep}>
                <div className={styles.stepHeading}>
                  <span className={styles.stepIndex}>02</span>
                  <div><h3>{routineType === 'skin' ? 'نوع پوستت را چطور توصیف می‌کنی؟' : 'وضعیت کلی موهایت به کدام گزینه نزدیک‌تر است؟'}</h3><p>اگر مطمئن نیستی، گزینه آخر انتخاب مناسبی است.</p></div>
                </div>
                <div className={styles.profileGrid}>
                  {profileOptions.map((option) => (
                    <button type="button" key={option.value} onClick={() => setProfileType(option.value)} aria-pressed={profileType === option.value} className={`${styles.profileCard} ${profileType === option.value ? styles.profileSelected : ''}`}>
                      <span className={styles.profileRadio}>{profileType === option.value && <i />}</span>
                      <strong>{option.label}</strong>
                      <small>{option.note}</small>
                    </button>
                  ))}
                </div>
                {routineType === 'hair' && (
                  <div className={styles.texturePanel}>
                    <div className={styles.textureHeading}><strong>بافت طبیعی مو</strong><small>این انتخاب فقط به شخصی‌سازی توضیحات کمک می‌کند؛ تناسب محصول فقط از اطلاعات ثبت‌شده فروشگاه سنجیده می‌شود.</small></div>
                    <div className={styles.textureGrid}>
                      {hairTextureOptions.map((option) => (
                        <button type="button" key={option.value} aria-pressed={hairTexture === option.value} onClick={() => setHairTexture(option.value)} className={`${styles.textureOption} ${hairTexture === option.value ? styles.textureSelected : ''}`}>
                          <strong>{option.label}</strong><small>{option.note}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className={styles.stepFooter}>
                  <button type="button" className={styles.backButton} onClick={() => setStep(1)}><ArrowRight size={16} /> بازگشت</button>
                  <button type="button" className={styles.primaryButton} onClick={() => setStep(3)} disabled={!profileType}>ادامه <ArrowLeft size={17} /></button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className={styles.formStep}>
                <div className={styles.stepHeading}>
                  <span className={styles.stepIndex}>03</span>
                  <div><h3>دوست داری روتینت روی چه چیزی تمرکز کند؟</h3><p>یک هدف اصلی انتخاب کن تا پیشنهادها پراکنده و بیش‌ازحد نشوند.</p></div>
                </div>
                <div className={styles.goalGrid}>
                  {goalOptions.map((option) => {
                    const Icon = option.icon;
                    return (
                      <button key={option.value} type="button" onClick={() => setGoal(option.value)} aria-pressed={goal === option.value} className={`${styles.goalCard} ${goal === option.value ? styles.goalSelected : ''}`}>
                        <span className={styles.goalIconWrap}><Icon size={21} strokeWidth={1.6} /></span>
                        <span><strong>{option.label}</strong><small>{option.description}</small></span>
                        {goal === option.value && <CheckCircle2 size={18} className={styles.goalCheck} />}
                      </button>
                    );
                  })}
                </div>
                <div className={styles.stepFooter}>
                  <button type="button" className={styles.backButton} onClick={() => setStep(2)}><ArrowRight size={16} /> بازگشت</button>
                  <button type="button" className={styles.primaryButton} onClick={() => setStep(4)} disabled={!goal}>تنظیم ترجیحات <ArrowLeft size={17} /></button>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className={styles.formStep}>
                <div className={styles.stepHeading}>
                  <span className={styles.stepIndex}>04</span>
                  <div><h3>روتینی انتخاب کن که واقعاً بتوانی ادامه‌اش بدهی</h3><p>بودجه، میزان سادگی و ترجیح مربوط به رایحه را مشخص کن.</p></div>
                </div>

                <div className={styles.formColumns}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>بودجه کل محصولات</label>
                    <div className={styles.budgetList}>
                      {budgetOptions.map((option) => (
                        <button key={option.value} type="button" onClick={() => setBudget(option.value)} aria-pressed={budget === option.value} className={`${styles.budgetOption} ${budget === option.value ? styles.budgetSelected : ''}`}>
                          <span><strong>{option.label}</strong><small>{option.note}</small></span>
                          <i>{budget === option.value && <Check size={13} />}</i>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>سبک روتین</label>
                    <div className={styles.complexityList}>
                      <button type="button" onClick={() => setComplexity('minimal')} aria-pressed={complexity === 'minimal'} className={`${styles.complexityOption} ${complexity === 'minimal' ? styles.complexitySelected : ''}`}>
                        <span className={styles.complexityIcon}><Sparkles size={18} /></span>
                        <span><strong>مینیمال و سریع</strong><small>مراحل کمتر و اجرای آسان‌تر</small></span>
                        <i>{complexity === 'minimal' && <Check size={13} />}</i>
                      </button>
                      <button type="button" onClick={() => setComplexity('balanced')} aria-pressed={complexity === 'balanced'} className={`${styles.complexityOption} ${complexity === 'balanced' ? styles.complexitySelected : ''}`}>
                        <span className={styles.complexityIcon}><Flower2 size={18} /></span>
                        <span><strong>متعادل و کامل‌تر</strong><small>چند مرحله بیشتر، بدون افراط</small></span>
                        <i>{complexity === 'balanced' && <Check size={13} />}</i>
                      </button>
                    </div>
                  </div>
                </div>

                <div className={styles.preferencePanel}>
                  <div className={styles.preferenceHeading}>
                    <span className={styles.preferenceIcon}><Leaf size={19} /></span>
                    <div><strong>ترجیح درباره رایحه</strong><small>این انتخاب یک ترجیح خرید است، نه تضمین عدم حساسیت.</small></div>
                  </div>
                  <div className={styles.preferenceOptions}>
                    <button type="button" aria-pressed={fragrancePreference === 'any'} onClick={() => setFragrancePreference('any')} className={`${styles.preferenceOption} ${fragrancePreference === 'any' ? styles.preferenceSelected : ''}`}>
                      <span className={styles.preferenceRadio}>{fragrancePreference === 'any' && <i />}</span>
                      <span><strong>محدودیتی ندارم</strong><small>همه گزینه‌های مرتبط بررسی شوند</small></span>
                    </button>
                    <button type="button" aria-pressed={fragrancePreference === 'prefer-fragrance-free'} onClick={() => setFragrancePreference('prefer-fragrance-free')} className={`${styles.preferenceOption} ${fragrancePreference === 'prefer-fragrance-free' ? styles.preferenceSelected : ''}`}>
                      <span className={styles.preferenceRadio}>{fragrancePreference === 'prefer-fragrance-free' && <i />}</span>
                      <span><strong>ترجیح می‌دهم بدون عطر باشد</strong><small>نام رایحه در فهرست ثبت‌شده بررسی می‌شود؛ نبود آن تضمین بی‌عطر بودن نیست</small></span>
                    </button>
                  </div>
                  <p className={styles.preferenceFootnote}>حتی عبارت‌هایی مثل «بدون بو» همیشه تضمین نمی‌کنند که هیچ ترکیب رایحه‌ای وجود ندارد؛ ملاک این فیلتر فقط فهرست ترکیبات ثبت‌شده محصول است و جای بررسی برچسب کامل یا مشاوره تخصصی را نمی‌گیرد.</p>
                </div>
                <div className={styles.ingredientPreferencePanel}>
                  <div className={styles.ingredientPreferenceHeading}>
                    <span className={styles.ingredientPreferenceIcon}><Leaf size={18} /></span>
                    <div><strong>ترکیباتی که ترجیح می‌دهی در فهرست محصول نباشند</strong><small>این‌ها ترجیحات انتخاب محصول‌اند، نه تشخیص حساسیت یا توصیه پزشکی.</small></div>
                  </div>
                  <div className={styles.ingredientPreferenceGrid}>
                    {ingredientPreferenceOptions.map((option) => {
                      const selected = ingredientPreferences.includes(option.value);
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setIngredientPreferences((current) => selected ? current.filter((value) => value !== option.value) : [...current, option.value])}
                          className={`${styles.ingredientPreferenceOption} ${selected ? styles.ingredientPreferenceSelected : ''}`}
                        >
                          <span className={styles.ingredientPreferenceCheck}>{selected && <Check size={13} />}</span>
                          <span><strong>{option.label}</strong><small>{option.note}</small></span>
                        </button>
                      );
                    })}
                  </div>
                  <p className={styles.ingredientPreferenceFootnote}>اگر فهرست ترکیبات محصول ثبت نشده باشد، آن محصول برای ترجیحات انتخاب‌شده پیشنهاد نمی‌شود. نبود نام یک ماده در فهرست ثبت‌شده، تضمین نبود آن در محصول نیست.</p>
                </div>

                {error && <div className={styles.errorBox} role="alert">{error}</div>}
                <div className={styles.stepFooter}>
                  <button type="button" className={styles.backButton} onClick={() => setStep(3)} disabled={loading}><ArrowRight size={16} /> بازگشت</button>
                  <button type="button" className={styles.primaryButton} onClick={handleGenerate} disabled={!canContinue || loading}>
                    {loading ? <><LoaderCircle className="animate-spin" size={18} /> در حال ساخت پیشنهاد…</> : <>طراحی روتین من <WandSparkles size={17} /></>}
                  </button>
                </div>
                <p className={styles.formPrivacy}><ShieldCheck size={14} /> پاسخ‌ها برای ساخت همین پیشنهاد پردازش می‌شوند و در حساب کاربری ذخیره نمی‌شوند.</p>
              </div>
            )}
          </div>
        </section>

        {loading && (
          <section className={styles.loadingPanel} aria-live="polite">
            <div className={styles.loadingOrb}><WandSparkles size={28} /></div>
            <strong>در حال چیدن روتین تو…</strong>
            <p>محصولات موجود، اطلاعات ثبت‌شده و انتخاب‌هایت در حال بررسی هستند.</p>
            <div className={styles.loadingBar}><span /></div>
          </section>
        )}

        {routine && !loading && (
          <section id="routine-results" className={styles.results} aria-labelledby="routine-result-title">
            <div className={styles.resultTopline}>
              <div className={styles.resultToplineCopy}><span className={styles.sectionKicker}>YOUR PERSONAL ROUTINE</span><small>قابل تنظیم دوباره و مبتنی بر محصولات فعلی فروشگاه</small></div>
              <div className={styles.resultTools}>
                <button type="button" className={styles.shareButton} onClick={handleShareRoutine} disabled={shareBusy}><Share2 size={15} /> {shareBusy ? 'آماده‌سازی…' : 'اشتراک‌گذاری'}</button>
                <button type="button" className={styles.resetButton} onClick={resetRoutine}><RotateCcw size={15} /> ویرایش انتخاب‌ها</button>
              </div>
            </div>
            <div className={styles.resultHero}>
              <div className={styles.resultSeal}><Sparkles size={21} /><span>FBL</span></div>
              <div className={styles.resultHeroText}>
                <span className={styles.resultBadge}><CheckCircle2 size={14} /> پیشنهاد اختصاصی آماده شد</span>
                <h2 id="routine-result-title">{routine.title}</h2>
                <p>{routine.intro}</p>
                <div className={styles.profileSummary}><BadgeCheck size={15} /> {routine.profileSummary}</div>
              </div>
            </div>

            <section className={styles.resultInsights} aria-label="منطق پیشنهاد">
              <div className={styles.insightMark}><Sparkles size={19} /></div>
              <div className={styles.insightBody}>
                <span className={styles.sectionKicker}>THE ROUTINE EDIT</span>
                <h3>منطق انتخاب این برنامه</h3>
                <p>{routine.routinePrinciple}</p>
                {routine.editorialNotes.length > 0 && <ul>{routine.editorialNotes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
              </div>
            </section>

            <div className={styles.catalogQualityPanel}>
              <div className={styles.catalogQualityIcon}><ShieldCheck size={18} /></div>
              <div className={styles.catalogQualityCopy}>
                <strong>شفافیت اطلاعات محصولات</strong>
                <p>{routine.products.length > 0 ? `${routine.catalogQuality.averageCoverage.toLocaleString('fa-IR')}٪ از فیلدهای اطلاعاتی محصولات منتخب ثبت شده‌اند.` : 'برای این انتخاب، محصولی با شواهد و اطلاعات کافی انتخاب نشد؛ بنابراین امتیاز تکمیل محصولی محاسبه نشده است.'} این عدد فقط میزان ثبت فیلدها را نشان می‌دهد؛ نه دقت، کیفیت علمی یا اثربخشی محصولات.</p>
                {routine.products.length > 0 && <small>{routine.catalogQuality.productsWithoutIngredients.toLocaleString('fa-IR')} محصول بدون فهرست ترکیبات ثبت‌شده · {routine.catalogQuality.productsWithoutUsage.toLocaleString('fa-IR')} محصول بدون روش مصرف ثبت‌شده</small>}
              </div>
            </div>

            {routine.products.length === 0 && (
              <div className={styles.noProductsNotice} role="status">
                <span className={styles.noProductsIcon}><ShieldCheck size={20} /></span>
                <div>
                  <strong>این بار، پیشنهاد خرید ندادیم.</strong>
                  <p>{routine.noProductReason || 'برای دقیق‌ماندن، این روتین بدون معرفی محصول فروشگاهی نمایش داده می‌شود.'}</p>
                  <button type="button" onClick={resetRoutine} className={styles.noProductsAction}>تغییر انتخاب‌ها و تلاش دوباره</button>
                </div>
              </div>
            )}

            <div className={styles.routineMeta} aria-label="خلاصه انتخاب‌های شما">
              <span>{routineType === 'skin' ? 'مراقبت پوست' : 'مراقبت مو'}</span>
              <span>{profileOptions.find((item) => item.value === profileType)?.label || 'پروفایل انتخابی'}</span>
              {routineType === 'hair' && hairTexture !== 'unknown' && <span>بافت {hairTextureOptions.find((item) => item.value === hairTexture)?.label}</span>}
              <span>{goalOptions.find((item) => item.value === goal)?.label || 'هدف انتخابی'}</span>
              <span>{complexity === 'minimal' ? 'روتین مینیمال' : 'روتین متعادل'}</span>
              {fragrancePreference === 'prefer-fragrance-free' && <span>ترجیح بدون عطر</span>}
              {ingredientPreferences.map((value) => ingredientPreferenceOptions.find((item) => item.value === value)?.label).filter(Boolean).map((label) => <span key={label}>ترجیح: {label}</span>)}
            </div>

            <div className={styles.resultSectionHeading}>
              <div><span className={styles.sectionKicker}>YOUR DAILY RITUAL</span><h3>مراحل پیشنهادی</h3></div>
              <span className={styles.productCount}>{routine.products.length.toLocaleString('fa-IR')} محصول منتخب</span>
            </div>

            <div className={styles.routineSections}>
              {routine.sections.map((section, sectionIndex) => {
                const Icon = getSectionIcon(section.kind);
                return (
                  <section key={`${section.kind}-${sectionIndex}`} className={styles.routineSection}>
                    <div className={styles.routineSectionHead}>
                      <span className={styles.routineSectionIcon}><Icon size={20} /></span>
                      <div><h4>{section.title}</h4><p>{section.summary}</p></div>
                    </div>
                    <div className={styles.routineSteps}>
                      {section.steps.map((item, index) => (
                        <article key={`${item.product?.id || item.title}-${index}`} className={styles.routineStep}>
                          <div className={styles.stepNumber}>{(index + 1).toLocaleString('fa-IR')}</div>
                          <div className={styles.stepDetails}>
                            <h5>{item.title}</h5>
                            <p>{item.reason}</p>
                            {item.product && (
                              <div className={styles.stepProduct}>
                                <div className={styles.stepProductImage}>
                                  <SafeImage src={item.product.mainImage} alt={item.product.name} fill sizes="(max-width: 700px) 32vw, 150px" />
                                </div>
                                <div className={styles.stepProductInfo}>
                                  <span className={styles.stepProductEyebrow}>محصول پیشنهادی فروشگاه</span>
                                  <strong>{item.product.name}</strong>
                                  {item.product.brand && <small>{item.product.brand}</small>}
                                  <b>{item.product.priceFromVariant ? 'شروع از ' : ''}{formatToman(item.product.price)}</b>
                                  {item.product.hasVariants && item.product.availableVariantCount > 0 && <small className={styles.variantAvailability}>{item.product.availableVariantCount.toLocaleString('fa-IR')} تنوع دارای موجودی</small>}
                                  <span className={`${styles.productEvidenceBadge} ${item.product.suitabilityEvidence.status === 'documented-match' ? styles.productEvidenceMatch : styles.productEvidenceUnknown}`}>
                                    {item.product.suitabilityEvidence.status === 'documented-match' ? 'تناسب ذکرشده در مشخصات فروشگاه' : 'تناسب اختصاصی تأیید نشده'}
                                  </span>
                                  <span className={`${styles.goalEvidenceBadge} ${item.product.goalEvidence.status === 'documented-match' ? styles.goalEvidenceMatch : styles.goalEvidenceGeneral}`}>
                                    {item.product.goalEvidence.status === 'documented-match' ? 'شاهد مرتبط با هدف ثبت شده' : 'مراقبت عمومی؛ بدون ادعای اثر اختصاصی'}
                                  </span>
                                  {item.product.usage && <p className={styles.usageText}><span>روش مصرف ثبت‌شده:</span> {item.product.usage}</p>}
                                  {item.product.warnings && <p className={styles.warningText}><ShieldCheck size={13} /> {item.product.warnings}</p>}
                                  <details className={styles.evidenceDetails}>
                                    <summary>مبنای اطلاعات و ترکیبات محصول <ChevronDown size={14} /></summary>
                                    <div className={styles.evidenceBody}>
                                      <div className={styles.evidenceCoverage}><span>تکمیل فیلدهای اطلاعاتی</span><strong>{item.product.dataCoverage.score.toLocaleString('fa-IR')}٪</strong><small>{item.product.dataCoverage.label}؛ نه امتیاز علمی محصول</small></div>
                                      {getMissingProductFields(item.product.dataCoverage.fields).length > 0 && <p className={styles.evidenceCaution}><strong>اطلاعات ثبت‌نشده:</strong> {getMissingProductFields(item.product.dataCoverage.fields).join('، ')}</p>}
                                      <p><strong>تناسب ثبت‌شده:</strong> {item.product.suitabilityEvidence.label}</p>
                                      <p><strong>شاهد مرتبط با هدف:</strong> {item.product.goalEvidence.label}</p>
                                      {item.product.goalEvidence.evidenceExcerpt && <p><strong>{item.product.goalEvidence.source}:</strong> {item.product.goalEvidence.evidenceExcerpt}</p>}
                                      {item.product.description && <p><strong>توضیحات فروشگاه:</strong> {item.product.description}</p>}
                                      {item.product.ingredients && <p><strong>ترکیبات ثبت‌شده:</strong> {item.product.ingredients}</p>}
                                      <p><strong>وضعیت رایحه در اطلاعات ثبت‌شده:</strong> {item.product.fragranceEvidence === 'listed' ? 'نام رایحه در فهرست ترکیبات ثبت شده است.' : item.product.fragranceEvidence === 'not-listed-in-recorded-ingredients' ? 'نام رایحه در فهرست ترکیبات ثبت‌شده دیده نشد؛ این موضوع تضمین عدم وجود رایحه یا عدم حساسیت نیست.' : 'فهرست ترکیبات ثبت نشده و وضعیت رایحه نامشخص است.'}</p>
                                      {!item.product.ingredients && <p><strong>ترکیبات:</strong> فهرست ترکیبات در اطلاعات فروشگاه ثبت نشده است.</p>}
                                      {item.product.countryOfOrigin && <p><strong>کشور سازنده ثبت‌شده:</strong> {item.product.countryOfOrigin}</p>}
                                      {item.product.specifications.length > 0 && <div className={styles.evidenceSpecs}>{item.product.specifications.map((spec, specIndex) => <p key={specIndex}><strong>{spec.key}:</strong> {spec.value}</p>)}</div>}
                                      {!item.product.warnings && <p className={styles.evidenceCaution}>بخش هشدار در اطلاعات فروشگاه تکمیل نشده است؛ نبود هشدار ثبت‌شده به معنی بی‌خطر بودن محصول نیست.</p>}
                                      {item.product.priceFromVariant && <p>قیمت نمایش‌داده‌شده، پایین‌ترین قیمت تنوع موجود است؛ قیمت نهایی پس از انتخاب تنوع مشخص می‌شود.</p>}
                                    </div>
                                  </details>
                                  <div className={styles.productActions}>
                                    {item.product.hasVariants ? (
                                      <Link href={`/products/${item.product.slug}`} className={styles.productLink}>انتخاب تنوع و مشاهده <ArrowLeft size={14} /></Link>
                                    ) : (
                                      <button type="button" onClick={() => addOneProduct(item.product!)} disabled={addedProducts.includes(item.product.id)} className={styles.addProductButton}>
                                        {addedProducts.includes(item.product.id) ? <><Check size={14} /> اضافه شد</> : <><ShoppingBag size={14} /> افزودن به سبد</>}
                                      </button>
                                    )}
                                    <Link href={`/products/${item.product.slug}`} className={styles.detailLink}>جزئیات محصول</Link>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>

            {routine.tips.length > 0 && (
              <div className={styles.tipsPanel}>
                <div className={styles.tipsTitle}><Sparkles size={18} /><strong>چند نکته برای اجرای بهتر</strong></div>
                <ul>{routine.tips.map((tip, index) => <li key={index}>{tip}</li>)}</ul>
              </div>
            )}

            <div className={`${styles.summaryPanel} ${routine.products.length === 0 ? styles.summaryPanelEmpty : ''}`}>
              <div className={styles.summaryCopy}>
                <span className={styles.sectionKicker}>YOUR ROUTINE EDIT</span>
                <h3>{routine.products.length > 0 ? 'انتخاب‌هایت را یک‌جا ببین' : 'برنامه مراقبتی تو آماده است'}</h3>
                <p>{routine.products.length > 0 ? 'محصولات تکراری فقط یک‌بار محاسبه شده‌اند. برای محصولاتی که تنوع دارند، انتخاب مدل در صفحه اختصاصی انجام می‌شود.' : 'هیچ محصولی صرفاً برای تکمیل سبد پیشنهاد نشده است. می‌توانی با تغییر هدف یا بودجه دوباره بررسی کنی.'}</p>
              </div>
              {routine.products.length > 0 ? (
                <div className={styles.summaryTotal}>
                  <small>{routine.products.some((product) => product.priceFromVariant) ? 'حداقل مجموع قیمت محصولات منتخب' : 'مجموع قیمت محصولات منتخب'}</small>
                  <strong>{routine.totalPriceToman.toLocaleString('fa-IR')} <i>تومان</i></strong>
                  <span>قیمت‌ها بر اساس موجودی فعلی فروشگاه هستند.</span>
                </div>
              ) : (
                <div className={styles.summaryTotal}><small>وضعیت پیشنهاد محصولات</small><strong>بدون پیشنهاد خرید</strong><span>این انتخاب خرید اجباری ندارد.</span></div>
              )}
              <div className={styles.summaryActions}>
                {routine.products.length > 0 && <button type="button" onClick={addRoutineBundle} disabled={purchasableProducts.length === 0 || bundleAdded} className={styles.primaryButton}>
                  {bundleAdded ? <><Check size={17} /> به سبد اضافه شد</> : <><ShoppingBag size={17} /> افزودن محصولات قابل‌خرید به سبد</>}
                </button>}
                <button type="button" className={styles.secondaryButton} onClick={() => window.print()}>چاپ روتین <ChevronDown size={15} /></button>
              </div>
              <p className={styles.resultSelectionNote}>{routine.productSelectionNote}</p>
              <p className={styles.resultDisclaimer}><ShieldCheck size={14} /> {routine.disclaimer}</p>
            </div>

            {routine.references.length > 0 && (
              <section className={styles.referencePanel} aria-labelledby="routine-references-title">
                <div className={styles.referencePanelHeading}>
                  <span><BookOpenIcon /></span>
                  <div><strong id="routine-references-title">مطالعه بیشتر از منابع معتبر</strong><small>راهنمای عمومی است؛ نه تأیید یا ارزیابی هیچ محصول فروشگاه</small></div>
                </div>
                <div className={styles.referenceLinks}>
                  {routine.references.map((reference) => (
                    <a key={reference.url} href={reference.url} target="_blank" rel="noopener noreferrer">
                      <span><strong>{reference.label}</strong><small>{reference.organization}</small></span><ArrowLeft size={15} />
                    </a>
                  ))}
                </div>
              </section>
            )}
          </section>
        )}

        {error && step !== 3 && !routine && !loading && <div className={styles.errorBox} role="alert">{error}</div>}

        <section className={styles.editorialNotes} aria-label="راهنمای استفاده از روتین‌ساز">
          <div className={styles.editorialIntro}>
            <span className={styles.sectionKicker}>A MORE CONSIDERED BEAUTY ROUTINE</span>
            <h2>مراقبت خوب، از انتخاب آگاهانه شروع می‌شود.</h2>
            <p>روتین‌ساز، محصولات منتشرشده و قابل فروش را بررسی می‌کند. هرجا اطلاعات محصول ناقص باشد، محدودیت را صریح نشان می‌دهد و چیزی را حدس نمی‌زند.</p>
          </div>
          <div className={styles.editorialCards}>
            <article className={styles.editorialCard}><span><PackageCheck size={19} /></span><strong>محصولات قابل بررسی</strong><p>پیشنهادها از کالاهای منتشرشده و دارای موجودی ساخته می‌شوند.</p></article>
            <article className={styles.editorialCard}><span><ShieldCheck size={19} /></span><strong>شفافیت در اطلاعات</strong><p>ترکیبات، روش مصرف، تناسب ثبت‌شده و هشدارها از داده‌های خود محصول نمایش داده می‌شوند.</p></article>
            <article className={styles.editorialCard}><span><CircleHelp size={19} /></span><strong>بدون وعده درمان</strong><p>این ابزار برای راهنمایی عمومی مراقبت است، نه تشخیص یا درمان پزشکی.</p></article>
          </div>
        </section>

        <section className={styles.bottomNote}>
          <div className={styles.bottomNoteIcon}><ShieldCheck size={20} /></div>
          <div><strong>انتخاب آگاهانه، نه نسخه درمانی</strong><p>این ابزار بر اساس اطلاعاتی که انتخاب می‌کنی و مشخصات ثبت‌شده محصولات، پیشنهاد عمومی مراقبت زیبایی می‌سازد. اگر پوست یا موی تو دچار مشکل شدید یا مداوم است، نظر متخصص را در اولویت قرار بده.</p></div>
        </section>
      </div>
    </div>
  );
}
