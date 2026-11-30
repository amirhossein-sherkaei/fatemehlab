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
import { ChevronLeft, ChevronRight, ImageOff, Maximize2, X } from 'lucide-react';

type ProductGalleryProps = {
  mainImage: string | null;
  gallery: string[] | null;
  name: string;
};

type TouchPoint = {
  x: number;
  y: number;
};

/**
 * FBL Product Gallery V6 — image-first editorial gallery.
 * Image sources, swipe direction, keyboard controls and focus behavior are
 * intentionally kept client-side; no image URL or commerce data is changed.
 */
export default function ProductGallery({ mainImage, gallery, name }: ProductGalleryProps) {
  const allImages = useMemo(
    () => Array.from(new Set([mainImage, ...(gallery || [])].filter((value): value is string => Boolean(value)))),
    [mainImage, gallery],
  );
  const imageSignature = allImages.join('\u001f');

  const [activeIndex, setActiveIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const touchStartRef = useRef<TouchPoint | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const zoomButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const thumbnailRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lightboxThumbnailRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeImage = allImages[activeIndex] || null;
  const imageCountLabel = `${(activeIndex + 1).toLocaleString('fa-IR')} از ${allImages.length.toLocaleString('fa-IR')}`;

  useEffect(() => {
    setActiveIndex(0);
    setIsLightboxOpen(false);
    thumbnailRefs.current = [];
    lightboxThumbnailRefs.current = [];
  }, [imageSignature, name]);

  useEffect(() => {
    const activeThumbnail = thumbnailRefs.current[activeIndex];
    if (!activeThumbnail) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activeThumbnail.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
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
  }, [isLightboxOpen, imageSignature, allImages.length]);

  useEffect(() => {
    if (!isLightboxOpen) return;
    const activeThumbnail = lightboxThumbnailRefs.current[activeIndex];
    if (!activeThumbnail) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activeThumbnail.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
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

  const closeLightbox = () => setIsLightboxOpen(false);

  const handleStageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || allImages.length < 2) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      previousImage();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      nextImage();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openLightbox();
    }
  };

  const handleTouchStart = (event: ReactTouchEvent<HTMLElement>) => {
    const touch = event.touches[0];
    touchStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const handleTouchEnd = (event: ReactTouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    const touch = event.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !touch || allImages.length < 2) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) < 46 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;

    if (deltaX > 0) previousImage();
    else nextImage();
  };

  if (!activeImage) {
    return (
      <section className="fbl-v6-gallery fbl-v6-gallery--empty" aria-label={`گالری ${name}`}>
        <div className="fbl-v6-gallery__empty-state" role="img" aria-label={`تصویر ${name} هنوز ثبت نشده است`}>
          <span className="fbl-v6-gallery__empty-icon"><ImageOff size={28} strokeWidth={1.4} /></span>
          <strong>تصویر این محصول هنوز ثبت نشده است</strong>
          <span>تصاویر محصول پس از ثبت در این بخش نمایش داده می‌شوند.</span>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="fbl-v6-gallery" aria-label={`گالری تصاویر ${name}`}>
        <div className="fbl-v6-gallery__heading">
          <span className="fbl-v6-gallery__eyebrow">VISUAL DETAILS</span>
          <span className="fbl-v6-gallery__count">{allImages.length.toLocaleString('fa-IR')} تصویر محصول</span>
        </div>

        <div className="fbl-v6-gallery__layout">
          <div className="fbl-v6-gallery__stage-wrap">
            <div
              id="fbl-product-gallery-stage"
              className="fbl-v6-gallery__stage"
              role="group"
              tabIndex={0}
              aria-label={`تصویر ${imageCountLabel}. برای جابه‌جایی از کلیدهای جهت‌نما استفاده کن.`}
              aria-roledescription="گالری تصاویر"
              aria-keyshortcuts="ArrowLeft ArrowRight Enter"
              onKeyDown={handleStageKeyDown}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              <div className="fbl-v6-gallery__stage-wash" aria-hidden="true" />
              <Image
                key={activeImage}
                src={activeImage}
                alt={`${name}، تصویر ${activeIndex + 1}`}
                fill
                priority={activeIndex === 0}
                sizes="(max-width: 767px) calc(100vw - 28px), (max-width: 1100px) 52vw, 660px"
                draggable={false}
                className="fbl-v6-gallery__image"
              />

              <div className="fbl-v6-gallery__stage-topline" aria-hidden="true">
                <span>PRODUCT VIEW</span>
                <span>{imageCountLabel}</span>
              </div>

              <button
                ref={zoomButtonRef}
                type="button"
                onClick={openLightbox}
                className="fbl-v6-gallery__zoom"
                aria-label="باز کردن نمایشگر بزرگ تصاویر محصول"
                aria-haspopup="dialog"
              >
                <Maximize2 size={17} aria-hidden="true" />
                <span>بزرگ‌نمایی تصویر</span>
              </button>

              {allImages.length > 1 && (
                <>
                  <button type="button" onClick={previousImage} className="fbl-v6-gallery__arrow is-previous" aria-label="نمایش تصویر قبلی">
                    <ChevronRight size={20} aria-hidden="true" />
                  </button>
                  <button type="button" onClick={nextImage} className="fbl-v6-gallery__arrow is-next" aria-label="نمایش تصویر بعدی">
                    <ChevronLeft size={20} aria-hidden="true" />
                  </button>
                  <div className="fbl-v6-gallery__progress" aria-hidden="true">
                    <span style={{ width: `${((activeIndex + 1) / allImages.length) * 100}%` }} />
                  </div>
                </>
              )}
            </div>
          </div>

          {allImages.length > 1 && (
            <div className="fbl-v6-gallery__thumb-rail" role="group" aria-label="انتخاب مستقیم تصویر محصول">
              {allImages.map((image, index) => (
                <button
                  key={image}
                  ref={(element) => { thumbnailRefs.current[index] = element; }}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  className={`fbl-v6-gallery__thumb ${activeIndex === index ? 'is-active' : ''}`}
                  aria-label={`نمایش تصویر ${index + 1} از ${allImages.length}`}
                  aria-pressed={activeIndex === index}
                  aria-controls="fbl-product-gallery-stage"
                >
                  <Image src={image} alt="" fill sizes="(max-width: 767px) 68px, 76px" className="fbl-v6-gallery__thumb-image" draggable={false} />
                  <span className="fbl-v6-gallery__thumb-number">{(index + 1).toLocaleString('fa-IR')}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="fbl-v6-gallery__caption">
          <span className="fbl-v6-gallery__caption-mark" aria-hidden="true" />
          <p>تصاویر ثبت‌شدهٔ این محصول را برای بررسی ظاهر و جزئیات آن مرور کن.</p>
        </div>
      </section>

      {isLightboxOpen && (
        <div
          ref={dialogRef}
          className="fbl-v6-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`نمایش بزرگ تصاویر ${name}`}
          tabIndex={-1}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeLightbox();
          }}
        >
          <header className="fbl-v6-lightbox__header">
            <button ref={closeButtonRef} type="button" onClick={closeLightbox} className="fbl-v6-lightbox__close" aria-label="بستن نمایشگر تصویر">
              <X size={22} aria-hidden="true" />
            </button>
            <div className="fbl-v6-lightbox__heading">
              <span className="fbl-v6-lightbox__eyebrow">PRODUCT GALLERY</span>
              <strong>{name}</strong>
            </div>
            <span className="fbl-v6-lightbox__counter" dir="ltr" aria-live="polite" aria-atomic="true">{activeIndex + 1} / {allImages.length}</span>
          </header>

          <div className="fbl-v6-lightbox__stage" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
            {allImages.length > 1 && (
              <>
                <button type="button" onClick={previousImage} className="fbl-v6-lightbox__arrow is-previous" aria-label="تصویر قبلی">
                  <ChevronRight size={25} aria-hidden="true" />
                </button>
                <button type="button" onClick={nextImage} className="fbl-v6-lightbox__arrow is-next" aria-label="تصویر بعدی">
                  <ChevronLeft size={25} aria-hidden="true" />
                </button>
              </>
            )}
            <div className="fbl-v6-lightbox__image-frame">
              <Image
                key={activeImage}
                src={activeImage}
                alt={`${name}، تصویر ${activeIndex + 1}`}
                fill
                sizes="(max-width: 900px) 100vw, 88vw"
                priority
                draggable={false}
                className="fbl-v6-lightbox__image"
              />
            </div>
          </div>

          {allImages.length > 1 && (
            <div className="fbl-v6-lightbox__thumbs" role="group" aria-label="انتخاب مستقیم تصویر">
              {allImages.map((image, index) => (
                <button
                  key={image}
                  ref={(element) => { lightboxThumbnailRefs.current[index] = element; }}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  className={`fbl-v6-lightbox__thumb ${activeIndex === index ? 'is-active' : ''}`}
                  aria-label={`انتخاب تصویر ${index + 1} از ${allImages.length}`}
                  aria-pressed={activeIndex === index}
                >
                  <Image src={image} alt="" fill sizes="60px" className="object-contain p-1" draggable={false} />
                </button>
              ))}
            </div>
          )}
          <p className="fbl-v6-lightbox__hint">برای مرور تصاویر از کلیدهای جهت‌نما، لمس یا انتخاب بندانگشتی‌ها استفاده کن.</p>
        </div>
      )}
    </>
  );
}
