'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Droplets,
  Flower2,
  Heart,
  LoaderCircle,
  MoonStar,
  PackageCheck,
  RefreshCw,
  RotateCcw,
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
type ProfileType = 'dry' | 'oily' | 'combination' | 'normal' | 'sensitive' | 'unknown' | 'colored' | 'curly';
type Goal = 'hydration' | 'oil-balance' | 'daily-care' | 'radiance' | 'scalp-care' | 'frizz-control' | 'color-care';
type Budget = '500000' | '1000000' | '2000000' | 'any';
type Complexity = 'minimal' | 'balanced';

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
  { value: 'curly', label: 'فر یا مجعد', note: 'توجه به بافت و نظم مو' },
  { value: 'unknown', label: 'مطمئن نیستم', note: 'پیشنهاد ساده و محافظه‌کارانه' },
];

const skinGoals: Array<{ value: Goal; label: string; icon: typeof Droplets; description: string }> = [
  { value: 'hydration', label: 'رطوبت‌رسانی', icon: Droplets, description: 'توجه به حس نرمی و رطوبت پوست' },
  { value: 'oil-balance', label: 'تعادل چربی', icon: Waves, description: 'مراقبت متعادل و بدون زیاده‌روی' },
  { value: 'daily-care', label: 'مراقبت روزانه', icon: SunMedium, description: 'یک برنامه ساده و قابل‌تداوم' },
  { value: 'radiance', label: 'شفافیت ظاهری', icon: Sparkles, description: 'تمرکز بر ظاهر شاداب و یکدست' },
];

const hairGoals: Array<{ value: Goal; label: string; icon: typeof Droplets; description: string }> = [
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

export default function RoutineBuilder({ initialHeroImage, canGenerateVisual }: Props) {
  const [routineType, setRoutineType] = useState<RoutineType>('skin');
  const [profileType, setProfileType] = useState<ProfileType | ''>('');
  const [goal, setGoal] = useState<Goal | ''>('');
  const [budget, setBudget] = useState<Budget>('1000000');
  const [complexity, setComplexity] = useState<Complexity>('minimal');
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
  const canContinue = step === 1 || (step === 2 && Boolean(profileType)) || (step === 3 && Boolean(goal));

  const purchasableProducts = useMemo(
    () => routine?.products.filter((product) => !product.hasVariants && product.stock > 0) || [],
    [routine],
  );

  const handleRoutineTypeChange = (next: RoutineType) => {
    setRoutineType(next);
    setProfileType('');
    setGoal('');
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
        body: JSON.stringify({ routineType, profileType, goal, budget, complexity }),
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
              <div><strong>۳</strong><span>مرحله ساده</span></div>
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
            <div className={styles.stepCounter}><strong>{step.toLocaleString('fa-IR')}</strong><span>از ۳</span></div>
          </div>

          <div className={styles.progressTrack} aria-label={`مرحله ${step} از ۳`}>
            {[1, 2, 3].map((item) => <span key={item} className={item <= step ? styles.progressActive : ''} />)}
          </div>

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
                  <div><h3>{routineType === 'skin' ? 'نوع پوستت را چطور توصیف می‌کنی؟' : 'جنس موهایت به کدام گزینه نزدیک‌تر است؟'}</h3><p>اگر مطمئن نیستی، گزینه آخر انتخاب مناسبی است.</p></div>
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
                  <div><h3>اولویت و محدوده انتخابت را مشخص کن</h3><p>تا پیشنهاد نهایی کاربردی و متناسب با بودجه باشد.</p></div>
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>هدف اصلی تو چیست؟</label>
                  <div className={styles.goalGrid}>
                    {goalOptions.map((option) => {
                      const Icon = option.icon;
                      return (
                        <button key={option.value} type="button" onClick={() => setGoal(option.value)} aria-pressed={goal === option.value} className={`${styles.goalCard} ${goal === option.value ? styles.goalSelected : ''}`}>
                          <Icon size={20} strokeWidth={1.6} />
                          <span><strong>{option.label}</strong><small>{option.description}</small></span>
                          {goal === option.value && <CheckCircle2 size={17} className={styles.goalCheck} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.formColumns}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>محدوده بودجه برای محصولات</label>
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
                    <label className={styles.formLabel}>چه مقدار سادگی می‌پسندی؟</label>
                    <div className={styles.complexityList}>
                      <button type="button" onClick={() => setComplexity('minimal')} aria-pressed={complexity === 'minimal'} className={`${styles.complexityOption} ${complexity === 'minimal' ? styles.complexitySelected : ''}`}>
                        <span className={styles.complexityIcon}><Sparkles size={18} /></span>
                        <span><strong>ساده و کوتاه</strong><small>فقط مراحل ضروری</small></span>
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

                {error && <div className={styles.errorBox} role="alert">{error}</div>}
                <div className={styles.stepFooter}>
                  <button type="button" className={styles.backButton} onClick={() => setStep(2)} disabled={loading}><ArrowRight size={16} /> بازگشت</button>
                  <button type="button" className={styles.primaryButton} onClick={handleGenerate} disabled={!canContinue || loading}>
                    {loading ? <><LoaderCircle className="animate-spin" size={18} /> در حال ساخت پیشنهاد…</> : <>ساخت روتین اختصاصی من <WandSparkles size={17} /></>}
                  </button>
                </div>
                <p className={styles.formPrivacy}><ShieldCheck size={14} /> پاسخ‌های این فرم ذخیره نمی‌شوند؛ فقط برای ساخت همین پیشنهاد به سرویس هوش مصنوعی فرستاده می‌شوند.</p>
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
              <span className={styles.sectionKicker}>YOUR PERSONAL ROUTINE</span>
              <button type="button" className={styles.resetButton} onClick={resetRoutine}><RotateCcw size={15} /> ویرایش انتخاب‌ها</button>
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
                                  <b>{formatToman(item.product.price)}</b>
                                  {item.product.usage && <p className={styles.usageText}><span>روش مصرف ثبت‌شده:</span> {item.product.usage}</p>}
                                  {item.product.warnings && <p className={styles.warningText}><ShieldCheck size={13} /> {item.product.warnings}</p>}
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

            <div className={styles.summaryPanel}>
              <div className={styles.summaryCopy}>
                <span className={styles.sectionKicker}>YOUR ROUTINE EDIT</span>
                <h3>انتخاب‌هایت را یک‌جا ببین</h3>
                <p>محصولات تکراری فقط یک‌بار محاسبه شده‌اند. برای محصولاتی که تنوع دارند، انتخاب مدل در صفحه اختصاصی انجام می‌شود.</p>
              </div>
              <div className={styles.summaryTotal}>
                <small>مجموع قیمت محصولات منتخب</small>
                <strong>{routine.totalPriceToman.toLocaleString('fa-IR')} <i>تومان</i></strong>
                <span>قیمت‌ها بر اساس موجودی فعلی فروشگاه هستند.</span>
              </div>
              <div className={styles.summaryActions}>
                <button type="button" onClick={addRoutineBundle} disabled={purchasableProducts.length === 0 || bundleAdded} className={styles.primaryButton}>
                  {bundleAdded ? <><Check size={17} /> به سبد اضافه شد</> : <><ShoppingBag size={17} /> افزودن محصولات قابل‌خرید به سبد</>}
                </button>
                <button type="button" className={styles.secondaryButton} onClick={() => window.print()}>چاپ روتین <ChevronDown size={15} /></button>
              </div>
              <p className={styles.resultDisclaimer}><ShieldCheck size={14} /> {routine.disclaimer}</p>
            </div>
          </section>
        )}

        {error && step !== 3 && !routine && !loading && <div className={styles.errorBox} role="alert">{error}</div>}

        <section className={styles.bottomNote}>
          <div className={styles.bottomNoteIcon}><ShieldCheck size={20} /></div>
          <div><strong>انتخاب آگاهانه، نه نسخه درمانی</strong><p>این ابزار بر اساس اطلاعاتی که انتخاب می‌کنی و مشخصات ثبت‌شده محصولات، پیشنهاد عمومی مراقبت زیبایی می‌سازد. اگر پوست یا موی تو دچار مشکل شدید یا مداوم است، نظر متخصص را در اولویت قرار بده.</p></div>
        </section>
      </div>
    </div>
  );
}
