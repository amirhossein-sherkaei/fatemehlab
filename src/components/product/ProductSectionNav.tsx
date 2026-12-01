'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

type ProductSection = { id: string; label: string };
type ProductSectionNavProps = { sections: ProductSection[] };

/* FBL V14 SECTION RAIL — horizontal-only reveal, no document jump. */
export default function ProductSectionNav({ sections }: ProductSectionNavProps) {
  const sectionKey = useMemo(() => sections.map((section) => section.id).join('|'), [sections]);
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '');
  const trackRef = useRef<HTMLDivElement | null>(null);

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
        const activationLine = Math.min(220, Math.max(126, window.innerHeight * 0.22));
        let next = elements[0];
        for (const element of elements) {
          if (element.getBoundingClientRect().top <= activationLine) next = element;
          else break;
        }
        if (next?.id) setActiveId((current) => current === next.id ? current : next.id);
      });
    };

    const observer = new IntersectionObserver(updateActiveSection, {
      root: null,
      rootMargin: '-124px 0px -54% 0px',
      threshold: [0, 0.06, 0.16],
    });
    elements.forEach((element) => observer.observe(element));
    window.addEventListener('scroll', updateActiveSection, { passive: true });
    window.addEventListener('resize', updateActiveSection, { passive: true });
    updateActiveSection();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', updateActiveSection);
      window.removeEventListener('resize', updateActiveSection);
    };
  }, [sectionKey]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || !activeId || window.matchMedia('(min-width: 768px)').matches) return;
    const activeLink = track.querySelector<HTMLElement>('a[aria-current="location"]');
    if (!activeLink) return;

    const trackRect = track.getBoundingClientRect();
    const linkRect = activeLink.getBoundingClientRect();
    const inset = 10;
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
      <div ref={trackRef} className="fbl-v14-section-nav__track" dir="rtl">
        {sections.map((section) => (
          <a key={section.id} href={`#${section.id}`}
            aria-current={activeId === section.id ? 'location' : undefined}
            className={activeId === section.id ? 'is-active' : undefined}
            onClick={() => setActiveId(section.id)}>
            <span>{section.label}</span>
          </a>
        ))}
      </div>
    </nav>
  );
}