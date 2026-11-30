'use client';

import { useEffect, useMemo, useState } from 'react';

type ProductSection = {
  id: string;
  label: string;
};

type ProductSectionNavProps = {
  sections: ProductSection[];
};

/** A scroll-aware, keyboard-accessible index for product information. */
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
        const activationLine = Math.min(190, Math.max(112, window.innerHeight * 0.22));
        const passed = elements.filter((element) => element.getBoundingClientRect().top <= activationLine);
        const next = passed[passed.length - 1] ?? elements[0];
        if (next?.id) setActiveId((current) => current === next.id ? current : next.id);
      });
    };

    const observer = new IntersectionObserver(
      updateActiveSection,
      {
        root: null,
        rootMargin: '-112px 0px -58% 0px',
        threshold: [0, 0.08, 0.2],
      },
    );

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
    <nav
      className="fbl-product-quick-nav fbl-product-quick-nav--v4 fbl-product-quick-nav--v5"
      aria-label="فهرست اطلاعات محصول"
    >
      <span className="fbl-product-quick-nav__label">دسترسی سریع</span>
      <div className="fbl-product-quick-nav__links">
        {sections.map((section) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            aria-current={activeId === section.id ? 'location' : undefined}
            className={activeId === section.id ? 'is-active' : undefined}
            onClick={() => setActiveId(section.id)}
          >
            {section.label}
          </a>
        ))}
      </div>
    </nav>
  );
}
