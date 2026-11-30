'use client';

import { useEffect, useMemo, useState } from 'react';

function formatFaNumber(value: number, minimumDigits = 1) {
  return value.toLocaleString('fa-IR', { useGrouping: false, minimumIntegerDigits: minimumDigits });
}

type ProductSection = {
  id: string;
  label: string;
};

type ProductSectionNavProps = {
  sections: ProductSection[];
};

/** A compact, scroll-aware table of contents for product information. */
export default function ProductSectionNav({ sections }: ProductSectionNavProps) {
  const sectionKey = useMemo(() => sections.map((section) => section.id).join('|'), [sections]);
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '');
  const activeIndex = Math.max(0, sections.findIndex((section) => section.id === activeId));
  const progress = sections.length > 1 ? ((activeIndex + 1) / sections.length) * 100 : 100;

  useEffect(() => {
    const ids = sectionKey.split('|').filter(Boolean);
    if (!ids.length) return;

    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element instanceof HTMLElement);
    if (!elements.length) return;

    let frame = 0;
    const updateActiveSection = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const activationLine = Math.min(210, Math.max(118, window.innerHeight * 0.23));
        const passed = elements.filter((element) => element.getBoundingClientRect().top <= activationLine);
        const next = passed[passed.length - 1] ?? elements[0];
        if (next?.id) setActiveId((current) => current === next.id ? current : next.id);
      });
    };

    const observer = new IntersectionObserver(updateActiveSection, {
      root: null,
      rootMargin: '-112px 0px -58% 0px',
      threshold: [0, 0.08, 0.2],
    });

    elements.forEach((element) => observer.observe(element));
    window.addEventListener('scroll', updateActiveSection, { passive: true });
    window.addEventListener('resize', updateActiveSection, { passive: true });
    updateActiveSection();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', updateActiveSection);
      window.removeEventListener('resize', updateActiveSection);
    };
  }, [sectionKey]);

  if (sections.length === 0) return null;

  return (
    <nav className="fbl-v7-section-nav" aria-label="فهرست اطلاعات محصول">
      <div className="fbl-v7-section-nav__topline">
        <span className="fbl-v7-section-nav__label">راهنمای این صفحه</span>
        <span className="fbl-v7-section-nav__position" dir="ltr">
          {formatFaNumber(activeIndex + 1, 2)} / {formatFaNumber(sections.length, 2)}
        </span>
      </div>
      <div className="fbl-v7-section-nav__links">
        {sections.map((section, index) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            aria-current={activeId === section.id ? 'location' : undefined}
            className={activeId === section.id ? 'is-active' : undefined}
            onClick={() => setActiveId(section.id)}
          >
            <span className="fbl-v7-section-nav__number" dir="ltr">{formatFaNumber(index + 1, 2)}</span>
            <span>{section.label}</span>
          </a>
        ))}
      </div>
      <div className="fbl-v7-section-nav__progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>
    </nav>
  );
}
