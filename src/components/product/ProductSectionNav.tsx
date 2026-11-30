'use client';

import { useEffect, useMemo, useState } from 'react';

type ProductSection = {
  id: string;
  label: string;
};

type ProductSectionNavProps = {
  sections: ProductSection[];
};

/** Scroll-aware section navigation for long product-detail pages. */
export default function ProductSectionNav({ sections }: ProductSectionNavProps) {
  const sectionKey = useMemo(() => sections.map((section) => section.id).join('|'), [sections]);
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '');

  useEffect(() => {
    const ids = sectionKey.split('|').filter(Boolean);
    if (!ids.length) return;

    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element instanceof HTMLElement);

    if (!elements.length) return;

    setActiveId(elements[0].id);

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

        if (visible[0]?.target instanceof HTMLElement) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        root: null,
        rootMargin: '-112px 0px -68% 0px',
        threshold: [0, 0.1, 0.25],
      },
    );

    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [sectionKey]);

  if (sections.length === 0) return null;

  return (
    <nav className="fbl-product-quick-nav fbl-product-quick-nav--v4" aria-label="دسترسی سریع به اطلاعات محصول">
      <span className="fbl-product-quick-nav__label">در این صفحه</span>
      {sections.map((section) => (
        <a
          key={section.id}
          href={`#${section.id}`}
          aria-current={activeId === section.id ? 'location' : undefined}
          className={activeId === section.id ? 'is-active' : undefined}
        >
          {section.label}
        </a>
      ))}
    </nav>
  );
}
