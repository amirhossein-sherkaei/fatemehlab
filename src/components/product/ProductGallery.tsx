'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import Image from 'next/image';
import { useCurrentProductVariant } from '@/components/product/ProductVariantPurchase';
import { buildProductMediaCollection } from '@/lib/product-media';
import { ChevronLeft, ChevronRight, ImageOff, Maximize2, X } from 'lucide-react';

function formatFaNumber(value: number, minimumDigits = 1) {
  return value.toLocaleString('fa-IR', { useGrouping: false, minimumIntegerDigits: minimumDigits });
}

type ProductGalleryProps = {
  mainImage: string | null;
  gallery: string[] | null;
  variantImages?: string[];
  name: string;
};

/**
 * V7 gallery: a visual-first gallery with a desktop thumbnail rail and a
 * mobile thumbnail strip. Original image sources remain untouched.
 */
export default function ProductGallery({ mainImage, gallery, variantImages = [], name }: ProductGalleryProps) {
  const selectedVariant = useCurrentProductVariant();
  const allImages = useMemo(
    () => buildProductMediaCollection({
      mainImage,
      gallery,
      variantImages,
      selectedVariantImage: selectedVariant?.image,
    }).images,
    [selectedVariant?.image, mainImage, gallery, variantImages],
  );
  const imageSignature = allImages.join('\u001f');
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const touchStartX = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const zoomButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const thumbnailRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lightboxThumbnailRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeImage = allImages[activeIndex] || null;

  useEffect(() => {
    setActiveIndex(0);
    setIsLightboxOpen(false);
    thumbnailRefs.current = [];
    lightboxThumbnailRefs.current = [];
  }, [imageSignature, name]);

  useEffect(() => {
    const activeThumbnail = thumbnailRefs.current[activeIndex];
    if (!activeThumbnail) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activeThumbnail.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  }, [activeIndex]);

  useEffect(() => {
    if (!isLightboxOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsLightboxOpen(false);
        return;
      }
      if (event.key === 'ArrowRight' && allImages.length > 1) {
        event.preventDefault();
        setActiveIndex((current) => (current - 1 + allImages.length) % allImages.length);
        return;
      }
      if (event.key === 'ArrowLeft' && allImages.length > 1) {
        event.preventDefault();
        setActiveIndex((current) => (current + 1) % allImages.length);
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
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
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      const previousFocus = previousFocusRef.current;
      if (previousFocus?.isConnected) previousFocus.focus();
      else zoomButtonRef.current?.focus();
      previousFocusRef.current = null;
    };
  }, [isLightboxOpen, imageSignature]);

  useEffect(() => {
    if (!isLightboxOpen) return;
    const activeThumbnail = lightboxThumbnailRefs.current[activeIndex];
    if (!activeThumbnail) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activeThumbnail.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  }, [activeIndex, isLightboxOpen]);

  const previousImage = () => {
    if (allImages.length < 2) return;
    setActiveIndex((current) => (current - 1 + allImages.length) % allImages.length);
  };

  const nextImage = () => {
    if (allImages.length < 2) return;
    setActiveIndex((current) => (current + 1) % allImages.length);
  };

  const openLightbox = () => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setIsLightboxOpen(true);
  };

  const handleStageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || allImages.length < 2) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      previousImage();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      nextImage();
    }
  };

  const handleTouchStart = (event: ReactTouchEvent<HTMLElement>) => {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (event: ReactTouchEvent<HTMLElement>) => {
    const start = touchStartX.current;
    const end = event.changedTouches[0]?.clientX;
    touchStartX.current = null;
    if (start === null || typeof end !== 'number' || allImages.length < 2) return;
    const delta = end - start;
    if (Math.abs(delta) < 44) return;
    if (delta > 0) previousImage();
    else nextImage();
  };

  if (!activeImage) {
    return (
      <section className="fbl-v7-gallery" aria-label={`گالری تصاویر ${name}`}>
        <div className="fbl-v7-gallery__empty" role="img" aria-label={`تصویر ${name} هنوز ثبت نشده است`}>
          <span className="fbl-v7-gallery__empty-icon"><ImageOff size={28} strokeWidth={1.4} aria-hidden="true" /></span>
          <strong>تصویر این محصول هنوز ثبت نشده است</strong>
          <span>به‌محض ثبت تصویر، این بخش به‌روزرسانی می‌شود.</span>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="fbl-v7-gallery" aria-label={`گالری تصاویر ${name}`}>
        <div className="fbl-v7-gallery__topline">
          <span className="fbl-v7-gallery__topline-label">نمای نزدیک محصول</span>
          <span className="fbl-v7-gallery__count" dir="ltr">
            {formatFaNumber(activeIndex + 1, 2)} <i>/</i> {formatFaNumber(allImages.length, 2)}
          </span>
        </div>

        <div className="fbl-v7-gallery__layout">
          {allImages.length > 1 && (
            <div className="fbl-v7-gallery__thumb-rail" role="group" aria-label="انتخاب تصویر محصول">
              {allImages.map((image, index) => (
                <button
                  key={image}
                  ref={(element) => { thumbnailRefs.current[index] = element; }}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  className={`fbl-v7-gallery__thumb ${activeIndex === index ? 'is-active' : ''}`}
                  aria-label={`نمایش تصویر ${formatFaNumber(index + 1)} از ${formatFaNumber(allImages.length)}`}
                  aria-pressed={activeIndex === index}
                  aria-controls="fbl-v7-gallery-stage"
                >
                  <Image src={image} alt="" fill sizes="(max-width: 767px) 68px, 82px" className="object-contain" draggable={false} />
                  <span className="fbl-v7-gallery__thumb-index" aria-hidden="true">{formatFaNumber(index + 1, 2)}</span>
                </button>
              ))}
            </div>
          )}

          <div
            id="fbl-v7-gallery-stage"
            className="fbl-v7-gallery__stage"
            role="group"
            tabIndex={0}
            aria-label={`تصویر ${formatFaNumber(activeIndex + 1)} از ${formatFaNumber(allImages.length)}. برای جابه‌جایی از کلیدهای جهت‌نما استفاده کن.`}
            aria-roledescription="گالری تصاویر"
            aria-keyshortcuts="ArrowLeft ArrowRight"
            onKeyDown={handleStageKeyDown}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <Image
              key={activeImage}
              src={activeImage}
              alt={`${name}، تصویر ${formatFaNumber(activeIndex + 1)}`}
              fill
              priority={activeIndex === 0}
              sizes="(max-width: 767px) calc(100vw - 28px), (max-width: 1100px) 55vw, 760px"
              draggable={false}
              className="fbl-v7-gallery__image object-contain"
            />
            <button
              ref={zoomButtonRef}
              type="button"
              className="fbl-v7-gallery__zoom"
              onClick={openLightbox}
              aria-label="باز کردن تصویر در نمایشگر بزرگ"
              aria-haspopup="dialog"
            >
              <Maximize2 size={16} aria-hidden="true" />
              <span>بزرگ‌نمایی</span>
            </button>
            {allImages.length > 1 && (
              <>
                <button type="button" className="fbl-v7-gallery__arrow is-previous" onClick={previousImage} aria-label="تصویر قبلی">
                  <ChevronRight size={21} aria-hidden="true" />
                </button>
                <button type="button" className="fbl-v7-gallery__arrow is-next" onClick={nextImage} aria-label="تصویر بعدی">
                  <ChevronLeft size={21} aria-hidden="true" />
                </button>
              </>
            )}
            <span className="fbl-v7-gallery__stage-index" dir="ltr" aria-live="polite" aria-atomic="true">
              {formatFaNumber(activeIndex + 1)} / {formatFaNumber(allImages.length)}
            </span>
          </div>
        </div>

      </section>

      {isLightboxOpen && (
        <div
          ref={dialogRef}
          className="fbl-v7-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`نمایش تصاویر ${name}`}
          tabIndex={-1}
          onClick={(event) => {
            if (event.target === event.currentTarget) setIsLightboxOpen(false);
          }}
        >
          <div className="fbl-v7-lightbox__top">
            <button ref={closeButtonRef} type="button" className="fbl-v7-lightbox__close" onClick={() => setIsLightboxOpen(false)} aria-label="بستن نمایشگر تصویر">
              <X size={22} aria-hidden="true" />
            </button>
            <span className="fbl-v7-lightbox__title">{name}</span>
            <span className="fbl-v7-lightbox__counter" dir="ltr" aria-live="polite">{formatFaNumber(activeIndex + 1)} / {formatFaNumber(allImages.length)}</span>
          </div>

          <div className="fbl-v7-lightbox__stage" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
            {allImages.length > 1 && (
              <>
                <button type="button" className="fbl-v7-lightbox__arrow is-previous" onClick={previousImage} aria-label="تصویر قبلی">
                  <ChevronRight size={25} aria-hidden="true" />
                </button>
                <button type="button" className="fbl-v7-lightbox__arrow is-next" onClick={nextImage} aria-label="تصویر بعدی">
                  <ChevronLeft size={25} aria-hidden="true" />
                </button>
              </>
            )}
            <div className="fbl-v7-lightbox__image">
              <Image src={activeImage} alt={`${name}، تصویر ${formatFaNumber(activeIndex + 1)}`} fill sizes="(max-width: 900px) 100vw, 88vw" priority draggable={false} className="object-contain" />
            </div>
          </div>

          {allImages.length > 1 && (
            <div className="fbl-v7-lightbox__thumbs" role="group" aria-label="انتخاب مستقیم تصویر">
              {allImages.map((image, index) => (
                <button
                  key={image}
                  ref={(element) => { lightboxThumbnailRefs.current[index] = element; }}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  className={`fbl-v7-lightbox__thumb ${activeIndex === index ? 'is-active' : ''}`}
                  aria-label={`انتخاب تصویر ${formatFaNumber(index + 1)} از ${formatFaNumber(allImages.length)}`}
                  aria-pressed={activeIndex === index}
                >
                  <Image src={image} alt="" fill sizes="64px" className="object-contain" draggable={false} />
                </button>
              ))}
            </div>
          )}
          <p className="fbl-v7-lightbox__help">برای جابه‌جایی از کلیدهای جهت‌نما یا لمس صفحه استفاده کن.</p>
        </div>
      )}
    </>
  );
}
