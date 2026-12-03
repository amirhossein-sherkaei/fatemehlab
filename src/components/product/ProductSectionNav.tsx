'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Droplets,
  GitCompareArrows,
  MessageCircle,
  Package,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

type ProductSection = { id: string; label: string };
type ProductSectionNavProps = { sections: ProductSection[] };

const SECTION_ICONS: Record<string, LucideIcon> = {
  'product-specifications': Package,
  'product-ingredients': Droplets,
  'product-usage': Sparkles,
  'product-warnings': ShieldCheck,
  'product-reviews': MessageCircle,
  'product-comparison': GitCompareArrows,
};

/**
 * A compact, scroll-aware index for long product pages.
 * It remains a navigation landmark (not an ARIA tab widget), so native links,
 * URL hashes, keyboard activation, and browser history keep working naturally.
 */
export default function ProductSectionNav({ sections }: ProductSectionNavProps) {
  const sectionKey = useMemo(() => sections.map((section) => section.id).join('|'), [sections]);
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '');
  const trackRef = useRef<HTMLDivElement | null>(null);

  const activeIndex = Math.max(0, sections.findIndex((section) => section.id === activeId));
  const progress = sections.length > 0 ? ((activeIndex + 1) / sections.length) * 100 : 0;
  const sectionPosition = `${(activeIndex + 1).toLocaleString('fa-IR')} از ${sections.length.toLocaleString('fa-IR')}`;

  useEffect(() => {
    const ids = sectionKey.split('|').filter(Boolean);
    if (!ids.length) return;

    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element instanceof HTMLElement);

    if (!elements.length) return;

    let frame = 0;

    const updateActiveSection = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const documentElement = document.documentElement;
        const atPageEnd = window.scrollY + window.innerHeight >= documentElement.scrollHeight - 48;

        if (atPageEnd) {
          const lastId = elements[elements.length - 1]?.id;
          if (lastId) setActiveId((current) => current === lastId ? current : lastId);
          return;
        }

        const activationLine = Math.min(230, Math.max(118, window.innerHeight * 0.2));
        let next = elements[0];

        for (const element of elements) {
          if (element.getBoundingClientRect().top <= activationLine) next = element;
          else break;
        }

        if (next?.id) setActiveId((current) => current === next.id ? current : next.id);
      });
    };

    const hashId = window.location.hash.slice(1);
    if (hashId && ids.includes(hashId)) setActiveId(hashId);
    else updateActiveSection();

    const observer = new IntersectionObserver(updateActiveSection, {
      root: null,
      rootMargin: '-118px 0px -52% 0px',
      threshold: [0, 0.05, 0.14],
    });

    elements.forEach((element) => observer.observe(element));
    window.addEventListener('scroll', updateActiveSection, { passive: true });
    window.addEventListener('resize', updateActiveSection, { passive: true });

    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', updateActiveSection);
      window.removeEventListener('resize', updateActiveSection);
    };
  }, [sectionKey]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || !activeId) return;

    const activeLink = track.querySelector<HTMLElement>('a[aria-current="location"]');
    if (!activeLink) return;

    const trackRect = track.getBoundingClientRect();
    const linkRect = activeLink.getBoundingClientRect();
    const inset = 9;
    let delta = 0;

    if (linkRect.left < trackRect.left + inset) {
      delta = linkRect.left - (trackRect.left + inset);
    } else if (linkRect.right > trackRect.right - inset) {
      delta = linkRect.right - (trackRect.right - inset);
    }

    if (Math.abs(delta) < 1) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollBy({ left: delta, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [activeId]);

  if (sections.length === 0) return null;

  return (
    <nav className="fbl-v7-section-nav fbl-v14-section-nav" aria-label="راهنمای بخش‌های محصول">
      <div className="fbl-v14-section-nav__heading">
        <span className="fbl-v14-section-nav__heading-mark" aria-hidden="true">
          <Package size={16} strokeWidth={1.8} />
        </span>
        <span className="fbl-v14-section-nav__heading-copy">
          <strong>راهنمای محصول</strong>
          <small>دسترسی سریع به جزئیات</small>
        </span>
        <span className="fbl-v14-section-nav__position" aria-live="polite">{sectionPosition}</span>
      </div>

      <div ref={trackRef} className="fbl-v14-section-nav__track" dir="rtl" aria-label="بخش‌های این محصول">
        {sections.map((section) => {
          const SectionIcon = SECTION_ICONS[section.id] ?? Package;
          const isActive = activeId === section.id;

          return (
            <a
              key={section.id}
              href={`#${section.id}`}
              aria-current={isActive ? 'location' : undefined}
              className={isActive ? 'is-active' : undefined}
              onClick={() => setActiveId(section.id)}
            >
              <span className="fbl-v14-section-nav__item-icon" aria-hidden="true">
                <SectionIcon size={15} strokeWidth={1.85} />
              </span>
              <span className="fbl-v14-section-nav__item-label">{section.label}</span>
            </a>
          );
        })}
      </div>

      <div
        className="fbl-v14-section-nav__progress"
        role="progressbar"
        aria-label="موقعیت مطالعه در بخش‌های محصول"
        aria-valuemin={1}
        aria-valuemax={sections.length}
        aria-valuenow={activeIndex + 1}
      >
        <span style={{ width: `${progress}%` }} />
      </div>
    </nav>
  );
}
