'use client';

import { useEffect, useMemo, useState } from 'react';

type ProductSection = {
  id: string;
  label: string;
};

type ProductSectionNavProps = {
  sections: ProductSection[];
};

/**
 * V6 editorial section index. This remains anchor navigation rather than
 * horizontal tabs, so sections stay discoverable in the document flow.
 */
export default function ProductSectionNav({ sections }: ProductSectionNavProps) {
  const sectionKey = useMemo(
    () => sections.map((section) => section.id).join('|'),
    [sections],
  );
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '');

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
        const activationLine = Math.min(210, Math.max(118, window.innerHeight * 0.24));
        const passed = elements.filter((element) => element.getBoundingClientRect().top <= activationLine);
        const next = passed[passed.length - 1] ?? elements[0];
        if (next?.id) setActiveId((current) => current === next.id ? current : next.id);
      });
    };

    const observer = new IntersectionObserver(updateActiveSection, {
      root: null,
      rootMargin: '-118px 0px -62% 0px',
      threshold: [0, 0.08, 0.2, 0.45],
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

  const activeIndex = Math.max(0, sections.findIndex((section) => section.id === activeId));
  const progress = sections.length > 1 ? activeIndex / (sections.length - 1) : 1;

  return (
    <nav className="fbl-v6-section-nav" aria-label="دسترسی به بخش‌های صفحهٔ محصول">
      <span className="fbl-v6-section-nav__label">در این صفحه</span>
      <div className="fbl-v6-section-nav__track">
        <span
          className="fbl-v6-section-nav__progress"
          aria-hidden="true"
          style={{ transform: `scaleX(${progress})` }}
        />
        <div className="fbl-v6-section-nav__links">
          {sections.map((section, index) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              aria-current={activeId === section.id ? 'location' : undefined}
              className={activeId === section.id ? 'is-active' : undefined}
              onClick={() => setActiveId(section.id)}
            >
              <span className="fbl-v6-section-nav__number">{(index + 1).toLocaleString('fa-IR')}</span>
              <span>{section.label}</span>
            </a>
          ))}
        </div>
      </div>
    </nav>
  );
}
