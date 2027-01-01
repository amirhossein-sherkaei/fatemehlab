'use client';

import { getImageProps } from 'next/image';
import Link from 'next/link';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type TouchEvent,
} from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';

export type HomeBanner = {
  id: string;
  image: string;
  mobileImage?: string;
  alt: string;
  href?: string;
  objectPosition?: string;
};

type HomeBannerCarouselProps = {
  slides: HomeBanner[];
  interval?: number;
  autoPlay?: boolean;
};

const SWIPE_THRESHOLD = 44;

function formatSlideNumber(value: number) {
  return value.toLocaleString('fa-IR', {
    minimumIntegerDigits: 2,
    maximumFractionDigits: 0,
    useGrouping: false,
  });
}

export default function HomeBannerCarousel({
  slides,
  interval = 5600,
  autoPlay = true,
}: HomeBannerCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  // FBL_HOME_BANNER_RESPONSIVE_V30: preserve each slide's real desktop/mobile artwork ratio.
  const [slideAspectRatios, setSlideAspectRatios] = useState<Record<string, number>>({});
  const [isManuallyPaused, setIsManuallyPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const total = slides.length;

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setPrefersReducedMotion(media.matches);

    updatePreference();
    media.addEventListener('change', updatePreference);
    return () => media.removeEventListener('change', updatePreference);
  }, []);

  useEffect(() => {
    if (total < 2 || !autoPlay || isManuallyPaused || isHovered || prefersReducedMotion) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setActiveIndex((current) => (current + 1) % total);
      }
    }, Math.max(4000, interval));

    return () => window.clearInterval(timer);
  }, [autoPlay, interval, isHovered, isManuallyPaused, prefersReducedMotion, total]);

  useEffect(() => {
    if (activeIndex >= total && total > 0) setActiveIndex(0);
  }, [activeIndex, total]);

  if (total === 0) return null;

  const isAutoRotating = autoPlay && total > 1 && !isManuallyPaused && !isHovered && !prefersReducedMotion;
  const currentNumber = formatSlideNumber(activeIndex + 1);
  const totalNumber = formatSlideNumber(total);

  const goTo = (index: number) => {
    if (total < 2) return;
    setActiveIndex(((index % total) + total) % total);
    setIsManuallyPaused(true);
  };

  const handleArrowClick = (event: MouseEvent<HTMLButtonElement>, index: number) => {
    event.preventDefault();
    event.stopPropagation();
    goTo(index);
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const startX = touchStartX.current;
    touchStartX.current = null;
    if (startX === null || total < 2) return;

    const endX = event.changedTouches[0]?.clientX ?? startX;
    const distance = endX - startX;
    if (Math.abs(distance) < SWIPE_THRESHOLD) return;

    // In RTL, a leftward swipe advances to the next campaign.
    goTo(activeIndex + (distance < 0 ? 1 : -1));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || total < 2) return;

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goTo(activeIndex + 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goTo(activeIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      goTo(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      goTo(total - 1);
    }
  };

  return (
    <section
      className="fbl-home-banner-v24"
      dir="rtl"
      aria-label="پیشنهادها و بنرهای فاطمه بیوتی لند"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={(event) => {
        const target = event.target as HTMLElement;
        // Focusing the rotation control itself must not invert the requested action.
        if (!target.closest('.fbl-home-banner-v24__action--motion')) {
          setIsManuallyPaused(true);
        }
      }}
    >
      <div
        className="fbl-home-banner-v24__stage"
        id="fbl-home-banner-v24-stage"
        style={{ aspectRatio: String(slideAspectRatios[String(slides[activeIndex]?.id)] ?? 16 / 9) }}
        role="group"
        aria-roledescription="اسلایدر"
        aria-label={`بنر ${currentNumber} از ${totalNumber}`}
        tabIndex={0}
        data-current-slide={activeIndex + 1}
        onKeyDown={handleKeyDown}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => { touchStartX.current = null; }}
      >
        {slides.map((slide, index) => {
          const isActive = index === activeIndex;
          const altText = slide.alt || 'پیشنهاد ویژه فاطمه بیوتی لند';
          const desktopImage = getImageProps({
            src: slide.image,
            alt: altText,
            width: 1672,
            height: 941,
            quality: 82,
            sizes: '100vw',
          });
          const mobileImage = slide.mobileImage
            ? getImageProps({
                src: slide.mobileImage,
                alt: altText,
                width: 750,
                height: 422,
                quality: 82,
                sizes: '100vw',
              })
            : null;

          return (
            <div
              key={slide.id}
              className={`fbl-home-banner-v24__slide${isActive ? ' is-active' : ''}`}
              role="group"
              aria-roledescription="اسلاید"
              aria-label={`بنر ${formatSlideNumber(index + 1)} از ${totalNumber}`}
              aria-hidden={!isActive}
            >
              <Link
                href={slide.href || '/products'}
                className="fbl-home-banner-v24__link"
                aria-label={altText}
                tabIndex={isActive ? 0 : -1}
                draggable={false}
              >
                <picture className="fbl-home-banner-v24__picture">
                  {mobileImage && (
                    <source
                      media="(max-width: 767px)"
                      srcSet={mobileImage.props.srcSet}
                      sizes={mobileImage.props.sizes}
                    />
                  )}
                  <img
                    {...desktopImage.props}
                    className="fbl-home-banner-v24__image"
                    style={{ objectPosition: slide.objectPosition || 'center center' }}
                    onLoad={(event) => {
                      const image = event.currentTarget;
                      if (image.naturalWidth > 0 && image.naturalHeight > 0) {
                        const ratio = image.naturalWidth / image.naturalHeight;
                        setSlideAspectRatios((current) => ({
                          ...current,
                          [slide.id]: ratio,
                        }));
                      }
                    }}
                    loading={index === 0 ? 'eager' : 'lazy'}
                    fetchPriority={index === 0 ? 'high' : 'auto'}
                    decoding="async"
                    draggable={false}
                  />
                </picture>
              </Link>
            </div>
          );
        })}
      </div>

      {total > 1 && (
        <div className="fbl-home-banner-v24__controlbar" aria-label="کنترل بنرها">
          <div className="fbl-home-banner-v24__counter" aria-hidden="true">
            <span className="is-current">{currentNumber}</span>
            <span className="is-separator">/</span>
            <span>{totalNumber}</span>
          </div>

          <div className="fbl-home-banner-v24__pagination" role="group" aria-label="انتخاب بنر">
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                className={`fbl-home-banner-v24__dot${index === activeIndex ? ' is-active' : ''}`}
                onClick={() => goTo(index)}
                aria-label={`رفتن به بنر ${formatSlideNumber(index + 1)}`}
                aria-current={index === activeIndex ? 'true' : undefined}
                aria-controls="fbl-home-banner-v24-stage"
              >
                <span aria-hidden="true" />
              </button>
            ))}
          </div>

          <div className="fbl-home-banner-v24__actions">
            <button
              type="button"
              className="fbl-home-banner-v24__action"
              onClick={(event) => handleArrowClick(event, activeIndex - 1)}
              aria-controls="fbl-home-banner-v24-stage"
              aria-label="بنر قبلی"
              title="بنر قبلی"
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            {autoPlay && !prefersReducedMotion && (
              <button
                type="button"
                className="fbl-home-banner-v24__action fbl-home-banner-v24__action--motion"
                aria-controls="fbl-home-banner-v24-stage"
                onClick={() => setIsManuallyPaused((current) => !current)}
                aria-label={isManuallyPaused ? 'ادامه تغییر خودکار بنرها' : 'توقف تغییر خودکار بنرها'}
                aria-pressed={isManuallyPaused}
                title={isManuallyPaused ? 'ادامه پخش خودکار' : 'توقف پخش خودکار'}
              >
                {isManuallyPaused
                  ? <Play size={15} aria-hidden="true" />
                  : <Pause size={15} aria-hidden="true" />}
              </button>
            )}
            <button
              type="button"
              className="fbl-home-banner-v24__action"
              onClick={(event) => handleArrowClick(event, activeIndex + 1)}
              aria-controls="fbl-home-banner-v24-stage"
              aria-label="بنر بعدی"
              title="بنر بعدی"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <span className="sr-only" aria-live={isAutoRotating ? 'off' : 'polite'} aria-atomic="true">
        بنر {currentNumber} از {totalNumber}
      </span>
    </section>
  );
}
