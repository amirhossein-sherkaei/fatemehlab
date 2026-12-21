'use client';

import Image from 'next/image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { GitCompareArrows, Package, Scale } from '@/components/icons/StoreIconArt';
import { getPublicProductName } from '@/lib/product-content';

type CompareSpecification = {
  key: string;
  value: string;
};

export type ProductCompareItem = {
  id: string;
  name: string;
  image: string | null;
  brand: string | null;
  price: number;
  stock: number;
  skinType: string | null;
  countryOfOrigin: string | null;
  specifications: CompareSpecification[];
};

type ProductComparisonProps = {
  currentProduct: ProductCompareItem;
  candidates: ProductCompareItem[];
};

type CompareRow = {
  key: string;
  label: string;
  values: string[];
  isDifferent: boolean;
};

function normalizeKey(value: string) {
  return value
    .trim()
    .replace(/[\u064A\u0649]/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('fa-IR');
}

function normalizeValue(value: string) {
  return value.trim().replace(/[\u064A\u0649]/g, 'ی').replace(/\u0643/g, 'ک').replace(/\s+/g, ' ').toLocaleLowerCase('fa-IR');
}

function formatToman(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 'قیمت ثبت نشده';
  return `${Math.round(value).toLocaleString('fa-IR')} تومان`;
}

function getAvailability(product: ProductCompareItem) {
  if (product.stock > 0 && product.price > 0) return 'موجود در انبار';
  if (product.stock > 0 && product.price <= 0) return 'موجود؛ در انتظار ثبت قیمت';
  return 'ناموجود';
}

function productSpecMap(product: ProductCompareItem) {
  const map = new Map<string, { label: string; value: string }>();
  product.specifications.forEach((specification) => {
    const key = normalizeKey(specification.key);
    const value = specification.value.trim();
    if (key && value && !map.has(key)) map.set(key, { label: specification.key.trim(), value });
  });
  return map;
}

function buildRows(products: ProductCompareItem[]): CompareRow[] {
  const fixedRows: Array<{ key: string; label: string; getValue: (product: ProductCompareItem) => string }> = [
    { key: 'brand', label: 'برند', getValue: (product) => product.brand?.trim() || 'ثبت نشده' },
    { key: 'price', label: 'قیمت', getValue: (product) => formatToman(product.price) },
    { key: 'availability', label: 'وضعیت موجودی', getValue: getAvailability },
    { key: 'skinType', label: 'نوع پوست', getValue: (product) => product.skinType?.trim() || 'ثبت نشده' },
    { key: 'countryOfOrigin', label: 'کشور سازنده', getValue: (product) => product.countryOfOrigin?.trim() || 'ثبت نشده' },
  ];

  const rows = fixedRows.map((row) => ({
    key: row.key,
    label: row.label,
    values: products.map(row.getValue),
  }));

  const specificationMaps = products.map(productSpecMap);
  const allKeys = new Map<string, string>();
  specificationMaps.forEach((map) => {
    map.forEach((value, key) => {
      if (!allKeys.has(key)) allKeys.set(key, value.label);
    });
  });

  allKeys.forEach((label, key) => {
    rows.push({
      key: `spec:${key}`,
      label,
      values: specificationMaps.map((map) => map.get(key)?.value || 'ثبت نشده'),
    });
  });

  return rows.map((row) => {
    const uniqueValues = new Set(row.values.map(normalizeValue));
    return { ...row, isDifferent: uniqueValues.size > 1 };
  });
}

function CompareProductImage({ product, sizes }: { product: ProductCompareItem; sizes: string }) {
  return product.image ? (
    <Image src={product.image} alt={getPublicProductName(product.name)} fill sizes={sizes} className="object-contain" />
  ) : (
    <span className="fbl-v8-compare-image-fallback" aria-hidden="true"><Package size={25} /></span>
  );
}

export default function ProductComparison({ currentProduct, candidates }: ProductComparisonProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  const [limitMessage, setLimitMessage] = useState('');
  const [isMounted, setIsMounted] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);

  const selectedProducts = useMemo(
    () => candidates.filter((candidate) => selectedIds.includes(candidate.id)),
    [candidates, selectedIds],
  );
  const comparedProducts = useMemo(
    () => [currentProduct, ...selectedProducts],
    [currentProduct, selectedProducts],
  );
  const allRows = useMemo(() => buildRows(comparedProducts), [comparedProducts]);
  const differentRows = useMemo(() => allRows.filter((row) => row.isDifferent), [allRows]);
  const visibleRows = showAllRows ? allRows : differentRows;

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (!isDialogOpen || !isMounted) return;

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsDialogOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0);

      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      if (openButtonRef.current?.isConnected) openButtonRef.current.focus();
      else if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [isDialogOpen, isMounted]);

  const toggleCandidate = (id: string) => {
    setLimitMessage('');
    if (selectedIds.includes(id)) {
      setSelectedIds((current) => current.filter((value) => value !== id));
      return;
    }
    if (selectedIds.length >= 3) {
      setLimitMessage('برای مقایسه می‌توانی محصول فعلی را با حداکثر سه محصول دیگر بررسی کنی.');
      return;
    }
    setSelectedIds((current) => [...current, id]);
  };



  if (candidates.length === 0) return null;

  return (
    <section id="product-comparison" className="fbl-v8-compare" aria-labelledby="fbl-v8-compare-title">
      <div className="fbl-v8-compare-heading">
        <div className="fbl-v8-compare-heading__copy">
          <span className="fbl-v8-compare-kicker"><Scale size={14} aria-hidden="true" /> ابزار انتخاب آگاهانه</span>
          <h2 id="fbl-v8-compare-title">قبل از انتخاب، مقایسه کن</h2>
          <p>مشخصات ثبت‌شدهٔ این محصول را کنار گزینه‌های دیگر ببین و تفاوت‌ها را راحت‌تر تشخیص بده.</p>
        </div>
        <span className="fbl-v8-compare-heading__note">مقایسه بر پایهٔ اطلاعات ثبت‌شده</span>
      </div>

      <div className="fbl-v8-compare-current">
        <span className="fbl-v8-compare-current__label">محصولی که در حال مشاهدهٔ آن هستی</span>
        <div className="fbl-v8-compare-current__product">
          <span className="fbl-v8-compare-current__image"><CompareProductImage product={currentProduct} sizes="64px" /></span>
          <span className="fbl-v8-compare-current__name">{getPublicProductName(currentProduct.name)}</span>
          <span className="fbl-v8-compare-current__price">{formatToman(currentProduct.price)}</span>
          <span className="fbl-v8-compare-current__check"><Check size={15} aria-hidden="true" /> محصول فعلی</span>
        </div>
      </div>

      <div className="fbl-v8-compare-options" role="group" aria-label="انتخاب محصولات برای مقایسه">
        {candidates.map((candidate) => {
          const isSelected = selectedIds.includes(candidate.id);
          const isDisabled = !isSelected && selectedIds.length >= 3;
          return (
            <button
              key={candidate.id}
              type="button"
              className={`fbl-v8-compare-option ${isSelected ? 'is-selected' : ''}`}
              aria-pressed={isSelected}
              aria-label={`${isSelected ? 'حذف از مقایسه' : 'افزودن به مقایسه'}: ${getPublicProductName(candidate.name)}`}
              disabled={isDisabled}
              onClick={() => toggleCandidate(candidate.id)}
            >
              <span className="fbl-v8-compare-option__image"><CompareProductImage product={candidate} sizes="(max-width: 767px) 76px, 94px" /></span>
              <span className="fbl-v8-compare-option__copy">
                {candidate.brand && <span className="fbl-v8-compare-option__brand">{candidate.brand}</span>}
                <strong>{getPublicProductName(candidate.name)}</strong>
                <span className="fbl-v8-compare-option__price">{formatToman(candidate.price)}</span>
              </span>
              <span className="fbl-v8-compare-option__action">
                {isSelected ? <><Check size={14} aria-hidden="true" /> انتخاب شد</> : <><Plus size={14} aria-hidden="true" /> مقایسه</>}
              </span>
            </button>
          );
        })}
      </div>

      <p className="fbl-v8-compare-limit" aria-live="polite">{limitMessage || 'برای شروع، حداقل یک محصول دیگر را انتخاب کن. حداکثر سه گزینهٔ دیگر قابل انتخاب است.'}</p>

      {isMounted && selectedProducts.length > 0 && typeof document !== 'undefined' && createPortal(
        <div className="fbl-product-detail-page--v8 fbl-v8-compare-portal">
          <div className="fbl-v8-compare-dock" role="region" aria-label="محصولات انتخاب‌شده برای مقایسه">
            <div className="fbl-v8-compare-dock__summary">
              <span className="fbl-v8-compare-dock__icon"><GitCompareArrows size={19} aria-hidden="true" /></span>
              <span className="fbl-v8-compare-dock__copy">
                <strong>{(selectedProducts.length + 1).toLocaleString('fa-IR')} محصول برای مقایسه</strong>
                <span>{selectedProducts.map((item) => getPublicProductName(item.name)).join('، ')}</span>
              </span>
            </div>
            <div className="fbl-v8-compare-dock__actions">
              <button ref={openButtonRef} type="button" className="fbl-v8-compare-dock__open" onClick={() => setIsDialogOpen(true)}>
                مشاهدهٔ مقایسه <ChevronDown size={16} aria-hidden="true" />
              </button>
              <button type="button" className="fbl-v8-compare-dock__clear" onClick={() => { setSelectedIds([]); setLimitMessage(''); }} aria-label="پاک کردن انتخاب‌های مقایسه">
                <X size={17} aria-hidden="true" />
              </button>
            </div>
          </div>

          {isDialogOpen && (
            <div className="fbl-v8-compare-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsDialogOpen(false); }}>
              <div
                ref={dialogRef}
                className="fbl-v8-compare-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="fbl-v8-compare-dialog-title"
                tabIndex={-1}
              >
                <header className="fbl-v8-compare-dialog__header">
                  <div>
                    <span className="fbl-v8-compare-kicker"><GitCompareArrows size={14} aria-hidden="true" /> مقایسهٔ محصولات</span>
                    <h2 id="fbl-v8-compare-dialog-title">تفاوت‌ها را کنار هم ببین</h2>
                    <p>مقایسه فقط از اطلاعات ثبت‌شدهٔ هر محصول استفاده می‌کند.</p>
                  </div>
                  <button ref={closeButtonRef} type="button" className="fbl-v8-compare-dialog__close" onClick={() => setIsDialogOpen(false)} aria-label="بستن مقایسه">
                    <X size={20} aria-hidden="true" />
                  </button>
                </header>

                <div className="fbl-v8-compare-dialog__toolbar">
                  <span>{comparedProducts.length.toLocaleString('fa-IR')} محصول انتخاب شده</span>
                  <button type="button" className="fbl-v8-compare-filter" aria-pressed={!showAllRows} onClick={() => setShowAllRows((value) => !value)}>
                    {showAllRows ? 'نمایش فقط تفاوت‌ها' : 'نمایش همهٔ مشخصات'}
                  </button>
                </div>

                <div className="fbl-v8-compare-table-wrap" tabIndex={0} role="region" aria-label="جدول مقایسه؛ در موبایل به‌صورت افقی پیمایش کنید">
                  <table className="fbl-v8-compare-table">
                    <thead>
                      <tr>
                        <th scope="col" className="fbl-v8-compare-table__row-label">ویژگی</th>
                        {comparedProducts.map((item, index) => (
                          <th scope="col" key={item.id} className="fbl-v8-compare-table__product-head">
                            <div className="fbl-v8-compare-table__product-image"><CompareProductImage product={item} sizes="72px" /></div>
                            <strong>{getPublicProductName(item.name)}</strong>
                            {index === 0 && <span className="fbl-v8-compare-table__current">محصول فعلی</span>}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.map((row) => (
                        <tr key={row.key} className={row.isDifferent ? 'is-different' : ''}>
                          <th scope="row" className="fbl-v8-compare-table__row-label">{row.label}</th>
                          {row.values.map((value, index) => (
                            <td key={`${row.key}-${comparedProducts[index].id}`} className={row.isDifferent ? 'is-different' : ''}>
                              {value === 'ثبت نشده' ? <span className="fbl-v8-compare-missing">ثبت نشده</span> : value}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {!showAllRows && differentRows.length === 0 && (
                  <div className="fbl-v8-compare-empty-differences">
                    <Check size={18} aria-hidden="true" />
                    <span>در اطلاعات ثبت‌شده، تفاوتی پیدا نشد.</span>
                    <button type="button" onClick={() => setShowAllRows(true)}>نمایش همهٔ مشخصات</button>
                  </div>
                )}
                {showAllRows && allRows.length === 0 && <p className="fbl-v8-compare-empty-differences">هنوز مشخصاتی برای مقایسه ثبت نشده است.</p>}
                <footer className="fbl-v8-compare-dialog__footer">
                  <span>اطلاعات ثبت‌نشده به‌صورت «ثبت نشده» نمایش داده می‌شود.</span>
                  <button type="button" onClick={() => setIsDialogOpen(false)}>بازگشت به صفحهٔ محصول</button>
                </footer>
              </div>
            </div>
          )}
        </div>,
        document.body,
      )}

    </section>
  );
}
