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
 * FBL Product Gallery V4.
 * Preserves the existing image sources and behavior while improving keyboard,
 * touch, thumbnail orientation, reduced-motion and modal focus handling.
 */
export default function ProductGallery({ mainImage, gallery, name }: ProductGalleryProps) {
  const allImages = useMemo(
    () => Array.from(new Set([mainImage, ...(gallery || [])].filter((value): value is string => Boolean(value)))),
    [mainImage, gallery],
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const zoomButtonRef = useRef<HTMLButtonElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const thumbnailRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeImage = allImages[activeIndex] || null;

  useEffect(() => {
    setActiveIndex(0);
    setIsLightboxOpen(false);
    thumbnailRefs.current = [];
  }, [mainImage, name]);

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
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsLightboxOpen(false);
      }
      if (event.key === 'ArrowRight' && allImages.length > 1) {
        event.preventDefault();
        setActiveIndex((current) => (current + 1) % allImages.length);
      }
      if (event.key === 'ArrowLeft' && allImages.length > 1) {
        event.preventDefault();
        setActiveIndex((current) => (current - 1 + allImages.length) % allImages.length);
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((element) => element.offsetParent !== null);
        if (focusable.length === 0) return;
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
      if (previousFocus?.isConnected) previousFocus.focus();
      else zoomButtonRef.current?.focus();
    };
  }, [isLightboxOpen, allImages.length]);

  const previousImage = () => {
    if (allImages.length < 2) return;
    setActiveIndex((current) => (current - 1 + allImages.length) % allImages.length);
  };

  const nextImage = () => {
    if (allImages.length < 2) return;
    setActiveIndex((current) => (current + 1) % allImages.length);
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

  const handleTouchStart = (event: ReactTouchEvent<HTMLDivElement>) => {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (event: ReactTouchEvent<HTMLDivElement>) => {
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
      <div className="fl-gallery-main fbl-gallery-stage fbl-gallery-stage--empty grid place-items-center" role="img" aria-label={`تصویر ${name} هنوز ثبت نشده است`}>
        <div className="flex flex-col items-center gap-3 text-[#c18aa7]">
          <span className="grid h-16 w-16 place-items-center rounded-2xl border border-[#f0dce7] bg-white">
            <ImageOff size={25} strokeWidth={1.5} />
          </span>
          <span className="text-[11px]">تصویر این محصول هنوز ثبت نشده است</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <section className="fbl-product-gallery fbl-gallery-v4 space-y-3" aria-label={`گالری تصاویر ${name}`}>
        <div className="fbl-gallery-v4__topline">
          <span>نمای نزدیک محصول</span>
          {allImages.length > 1 && <span>{allImages.length.toLocaleString('fa-IR')} تصویر</span>}
        </div>
        <div
          ref={stageRef}
          className="fl-gallery-main fbl-gallery-stage fbl-gallery-stage--v4 group"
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
            sizes="(max-width: 767px) calc(100vw - 32px), (max-width: 1200px) 48vw, 560px"
            draggable={false}
            className="fbl-gallery-stage__image object-contain p-5 md:p-8 transition-transform duration-500 group-hover:scale-[1.012]"
          />

          <button
            ref={zoomButtonRef}
            type="button"
            onClick={() => setIsLightboxOpen(true)}
            className="fbl-gallery-zoom fbl-gallery-v4__zoom absolute bottom-3 left-3 z-10 inline-flex h-11 items-center gap-2 rounded-full border border-white/90 bg-white/95 px-4 text-xs font-bold text-[#6d5664] shadow-sm backdrop-blur transition hover:bg-white hover:text-[#c61d70]"
            aria-label="باز کردن تصویر محصول در اندازه بزرگ"
          >
            <ZoomIn size={17} aria-hidden="true" />
            بزرگ‌نمایی تصویر
          </button>

          {allImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={previousImage}
                className="fbl-gallery-arrow fbl-gallery-arrow--previous absolute right-3 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-white/90 bg-white/95 text-[#6d5664] shadow-sm backdrop-blur transition hover:text-[#c61d70]"
                aria-label="نمایش تصویر قبلی"
              >
                <ChevronRight size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={nextImage}
                className="fbl-gallery-arrow fbl-gallery-arrow--next absolute left-3 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-white/90 bg-white/95 text-[#6d5664] shadow-sm backdrop-blur transition hover:text-[#c61d70]"
                aria-label="نمایش تصویر بعدی"
              >
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <span className="fbl-gallery-counter fbl-gallery-v4__counter absolute bottom-4 right-3 z-10 rounded-full bg-[#28242b]/75 px-3 py-1.5 text-[10px] font-bold text-white" dir="ltr" aria-live="polite" aria-atomic="true">
                {activeIndex + 1} / {allImages.length}
              </span>
            </>
          )}
        </div>

        {allImages.length > 1 && (
          <div className="fl-gallery-thumbs fbl-gallery-thumbs fbl-gallery-v4__thumbs" aria-label="انتخاب تصویر محصول">
            {allImages.map((image, index) => (
              <button
                key={image}
                ref={(element) => { thumbnailRefs.current[index] = element; }}
                type="button"
                onClick={() => setActiveIndex(index)}
                className={`fl-gallery-thumb fbl-gallery-thumb fbl-gallery-v4__thumb relative ${activeIndex === index ? 'is-active' : ''}`}
                aria-label={`نمایش تصویر شماره ${index + 1}`}
                aria-pressed={activeIndex === index}
                aria-current={activeIndex === index ? 'true' : undefined}
              >
                <Image src={image} alt="" fill sizes="(max-width: 767px) 68px, 76px" className="object-contain p-1" draggable={false} />
              </button>
            ))}
          </div>
        )}
        <p className="fbl-gallery-v4__hint">برای دیدن جزئیات، تصویر را بزرگ کن یا بین تصاویر جابه‌جا شو.</p>
      </section>

      {isLightboxOpen && (
        <div
          ref={dialogRef}
          className="fbl-gallery-lightbox fbl-gallery-v4__lightbox fixed inset-0 z-[200] flex items-center justify-center bg-[#17131a]/[.97] p-3 backdrop-blur-md md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`نمایش تصاویر ${name}`}
          onClick={() => setIsLightboxOpen(false)}
        >
          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => setIsLightboxOpen(false)}
            className="absolute right-4 top-4 z-20 grid h-12 w-12 place-items-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            aria-label="بستن نمایشگر تصویر"
          >
            <X size={23} aria-hidden="true" />
          </button>
          {allImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={(event) => { event.stopPropagation(); previousImage(); }}
                className="absolute right-3 top-1/2 z-20 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 md:right-8"
                aria-label="تصویر قبلی"
              >
                <ChevronRight size={23} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={(event) => { event.stopPropagation(); nextImage(); }}
                className="absolute left-3 top-1/2 z-20 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 md:left-8"
                aria-label="تصویر بعدی"
              >
                <ChevronLeft size={23} aria-hidden="true" />
              </button>
            </>
          )}
          <div className="relative h-[82dvh] w-full max-w-5xl" onClick={(event) => event.stopPropagation()}>
            <Image src={activeImage} alt={`${name}، تصویر ${activeIndex + 1}`} fill sizes="100vw" priority className="object-contain" />
          </div>
          {allImages.length > 1 && (
            <span className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-white/10 px-4 py-2 text-xs font-bold text-white" dir="ltr" aria-live="polite" aria-atomic="true">
              {activeIndex + 1} / {allImages.length}
            </span>
          )}
        </div>
      )}
    </>
  );
}
