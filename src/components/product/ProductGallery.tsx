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
import { ChevronLeft, ChevronRight, ImageOff, X, ZoomIn } from 'lucide-react';

type ProductGalleryProps = {
  mainImage: string | null;
  gallery: string[] | null;
  name: string;
};

/**
 * FBL Product Gallery V5.
 * Keeps the existing product image sources and adds direct image selection
 * inside the lightbox, safer focus handling, keyboard navigation and touch swipes.
 */
export default function ProductGallery({ mainImage, gallery, name }: ProductGalleryProps) {
  const allImages = useMemo(
    () => Array.from(new Set([mainImage, ...(gallery || [])].filter((value): value is string => Boolean(value)))),
    [mainImage, gallery],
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

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activeThumbnail.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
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

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activeThumbnail.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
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
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setIsLightboxOpen(true);
  };

  const closeLightbox = () => setIsLightboxOpen(false);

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
      <div
        className="fl-gallery-main fbl-gallery-stage fbl-gallery-stage--empty fbl-gallery-stage--v5"
        role="img"
        aria-label={`تصویر ${name} هنوز ثبت نشده است`}
      >
        <div className="fbl-gallery-empty-state">
          <span className="fbl-gallery-empty-state__icon">
            <ImageOff size={25} strokeWidth={1.5} />
          </span>
          <span>تصویر این محصول هنوز ثبت نشده است</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <section className="fbl-product-gallery fbl-gallery-v4 fbl-gallery-v5" aria-label={`گالری تصاویر ${name}`}>
        <div className="fbl-gallery-v4__topline fbl-gallery-v5__topline">
          <span>گالری محصول</span>
          <span>
            {allImages.length.toLocaleString('fa-IR')} تصویر
            {allImages.length > 1 ? ' · انتخاب تصویر دلخواه' : ''}
          </span>
        </div>

        <div
          id="fbl-product-gallery-stage"
          className="fl-gallery-main fbl-gallery-stage fbl-gallery-stage--v4 fbl-gallery-stage--v5 group"
          role="group"
          tabIndex={0}
          aria-label={`تصویر ${activeIndex + 1} از ${allImages.length}. برای جابه‌جایی از کلیدهای جهت‌نما استفاده کن.`}
          aria-roledescription="گالری تصاویر"
          aria-keyshortcuts="ArrowLeft ArrowRight"
          onKeyDown={handleStageKeyDown}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <Image
            key={activeImage}
            src={activeImage}
            alt={`${name}، تصویر ${activeIndex + 1}`}
            fill
            priority={activeIndex === 0}
            sizes="(max-width: 767px) calc(100vw - 32px), (max-width: 1200px) 48vw, 600px"
            draggable={false}
            className="fbl-gallery-stage__image fbl-gallery-stage__image--v5 object-contain transition-transform duration-500 group-hover:scale-[1.012]"
          />

          <button
            ref={zoomButtonRef}
            type="button"
            onClick={openLightbox}
            className="fbl-gallery-v4__zoom fbl-gallery-v5__zoom"
            aria-label="باز کردن گالری تصاویر در اندازه بزرگ"
            aria-haspopup="dialog"
          >
            <ZoomIn size={17} aria-hidden="true" />
            <span>مشاهدهٔ بزرگ‌تر</span>
          </button>

          {allImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={previousImage}
                className="fbl-gallery-arrow fbl-gallery-arrow--previous fbl-gallery-v5__arrow"
                aria-label="نمایش تصویر قبلی"
              >
                <ChevronRight size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={nextImage}
                className="fbl-gallery-arrow fbl-gallery-arrow--next fbl-gallery-v5__arrow"
                aria-label="نمایش تصویر بعدی"
              >
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <span className="fbl-gallery-v4__counter fbl-gallery-v5__counter" dir="ltr" aria-live="polite" aria-atomic="true">
                {activeIndex + 1} / {allImages.length}
              </span>
            </>
          )}
        </div>

        {allImages.length > 1 && (
          <div className="fbl-gallery-v4__thumbs fbl-gallery-v5__thumbs" role="group" aria-label="انتخاب تصویر محصول">
            {allImages.map((image, index) => (
              <button
                key={image}
                ref={(element) => { thumbnailRefs.current[index] = element; }}
                type="button"
                onClick={() => setActiveIndex(index)}
                className={`fbl-gallery-v4__thumb fbl-gallery-v5__thumb ${activeIndex === index ? 'is-active' : ''}`}
                aria-label={`نمایش تصویر ${index + 1} از ${allImages.length}`}
                aria-pressed={activeIndex === index}
                aria-controls="fbl-product-gallery-stage"
              >
                <Image
                  src={image}
                  alt=""
                  fill
                  sizes="(max-width: 767px) 72px, 84px"
                  className="object-contain p-1"
                  draggable={false}
                />
              </button>
            ))}
          </div>
        )}

        <p className="fbl-gallery-v4__hint fbl-gallery-v5__hint">
          {allImages.length > 1
            ? 'برای بررسی جزئیات، تصویر را انتخاب کن یا آن را بزرگ‌نمایی کن.'
            : 'برای بررسی جزئیات، تصویر محصول را بزرگ‌نمایی کن.'}
        </p>
      </section>

      {isLightboxOpen && (
        <div
          ref={dialogRef}
          className="fbl-gallery-lightbox fbl-gallery-v5__lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`نمایش تصاویر ${name}`}
          tabIndex={-1}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeLightbox();
          }}
        >
          <div className="fbl-gallery-v5__lightbox-top">
            <button
              ref={closeButtonRef}
              type="button"
              onClick={closeLightbox}
              className="fbl-gallery-v5__close"
              aria-label="بستن نمایشگر تصویر"
            >
              <X size={22} aria-hidden="true" />
            </button>
            <span className="fbl-gallery-v5__lightbox-title">{name}</span>
            <span className="fbl-gallery-v5__lightbox-count" dir="ltr" aria-live="polite" aria-atomic="true">
              {activeIndex + 1} / {allImages.length}
            </span>
          </div>

          <div
            className="fbl-gallery-v5__lightbox-stage"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {allImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={previousImage}
                  className="fbl-gallery-v5__lightbox-arrow is-previous"
                  aria-label="تصویر قبلی"
                >
                  <ChevronRight size={24} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={nextImage}
                  className="fbl-gallery-v5__lightbox-arrow is-next"
                  aria-label="تصویر بعدی"
                >
                  <ChevronLeft size={24} aria-hidden="true" />
                </button>
              </>
            )}
            <div className="fbl-gallery-v5__lightbox-image">
              <Image
                src={activeImage}
                alt={`${name}، تصویر ${activeIndex + 1}`}
                fill
                sizes="(max-width: 900px) 100vw, 88vw"
                priority
                draggable={false}
                className="object-contain"
              />
            </div>
          </div>

          {allImages.length > 1 && (
            <div className="fbl-gallery-v5__lightbox-thumbs" role="group" aria-label="انتخاب مستقیم تصویر">
              {allImages.map((image, index) => (
                <button
                  key={image}
                  ref={(element) => { lightboxThumbnailRefs.current[index] = element; }}
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    setActiveIndex(index);
                  }}
                  className={`fbl-gallery-v5__lightbox-thumb ${activeIndex === index ? 'is-active' : ''}`}
                  aria-label={`انتخاب تصویر ${index + 1} از ${allImages.length}`}
                  aria-pressed={activeIndex === index}
                >
                  <Image src={image} alt="" fill sizes="64px" className="object-contain p-1" draggable={false} />
                </button>
              ))}
            </div>
          )}
          <p className="fbl-gallery-v5__lightbox-help">برای جابه‌جایی می‌توانی از کلیدهای جهت‌نما یا لمس تصویر استفاده کنی.</p>
        </div>
      )}
    </>
  );
}
