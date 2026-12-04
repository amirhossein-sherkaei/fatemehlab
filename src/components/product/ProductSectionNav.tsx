'use client';

import { useEffect, useMemo, useState } from 'react';

type ProductSection = { id: string; label: string };
type ProductSectionNavProps = { sections: ProductSection[] };

/**
 * Marketplace-style in-page section navigation.
 * Anchors remain real links so direct hashes, keyboard use and no-JS fallbacks
 * continue to work; IntersectionObserver only reflects the current chapter.
 */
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

    let frame = 0;

    const updateActiveSection = () => {
      if (frame) cancelAnimationFrame(frame);

      frame = requestAnimationFrame(() => {
        const documentElement = document.documentElement;
        const atPageEnd =
          window.scrollY + window.innerHeight >= documentElement.scrollHeight - 48;

        let next = elements[0];

        if (atPageEnd) {
          next = elements[elements.length - 1];
        } else {
          const activationLine = window.innerWidth <= 767 ? 138 : 168;

          for (const element of elements) {
            if (element.getBoundingClientRect().top <= activationLine) {
              next = element;
            } else {
              break;
            }
          }
        }

        if (next?.id) {
          setActiveId((current) => (current === next.id ? current : next.id));
        }
      });
    };

    const hashId = window.location.hash.slice(1);
    if (hashId && ids.includes(hashId)) setActiveId(hashId);
    else updateActiveSection();

    const observer = new IntersectionObserver(updateActiveSection, {
      root: null,
      rootMargin: '-126px 0px -58% 0px',
      threshold: [0, 0.06, 0.14],
    });

    elements.forEach((element) => observer.observe(element));
    window.addEventListener('scroll', updateActiveSection, { passive: true });
    window.addEventListener('resize', updateActiveSection, { passive: true });
    window.addEventListener('hashchange', updateActiveSection);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', updateActiveSection);
      window.removeEventListener('resize', updateActiveSection);
      window.removeEventListener('hashchange', updateActiveSection);
    };
  }, [sectionKey]);

  if (sections.length < 2) return null;

  return (
    <nav className="fbl-v20-product-tabs" aria-label="بخش‌های صفحهٔ محصول">
      <div className="fbl-v20-product-tabs__track">
        {sections.map((section) => {
          const isActive = activeId === section.id;

          return (
            <a
              key={section.id}
              href={`#${section.id}`}
              className={isActive ? 'is-active' : undefined}
              aria-current={isActive ? 'location' : undefined}
              onClick={() => setActiveId(section.id)}
            >
              <span>{section.label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
