'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft } from 'lucide-react';

type ProductSection = { id: string; label: string };
type ProductSectionNavProps = { sections: ProductSection[] };

/**
 * Desktop-only table of contents for the expanded product information layout.
 * Mobile users navigate the same information through visible vertical disclosure rows.
 */
export default function ProductSectionNav({ sections }: ProductSectionNavProps) {
  const sectionKey = useMemo(() => sections.map((section) => section.id).join('|'), [sections]);
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '');
  const activeIndex = Math.max(0, sections.findIndex((section) => section.id === activeId));
  const activeSection = sections[activeIndex];
  const progress = sections.length > 0 ? ((activeIndex + 1) / sections.length) * 100 : 0;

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
        const atPageEnd = window.scrollY + window.innerHeight >= documentElement.scrollHeight - 40;
        let next = elements[0];

        if (atPageEnd) {
          next = elements[elements.length - 1];
        } else {
          const activationLine = Math.max(150, Math.min(250, window.innerHeight * 0.24));
          for (const element of elements) {
            if (element.getBoundingClientRect().top <= activationLine) next = element;
            else break;
          }
        }

        if (next?.id) setActiveId((current) => current === next.id ? current : next.id);
      });
    };

    const hashId = window.location.hash.slice(1);
    if (hashId && ids.includes(hashId)) setActiveId(hashId);
    else updateActiveSection();

    const observer = new IntersectionObserver(updateActiveSection, {
      root: null,
      rootMargin: '-132px 0px -56% 0px',
      threshold: [0, 0.05, 0.12],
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

  if (sections.length < 2) return null;

  return (
    <nav className="fbl-v7-section-nav fbl-v14-section-nav fbl-v15-section-nav" aria-label="فهرست اطلاعات محصول">
      <div className="fbl-v15-section-nav__header">
        <span className="fbl-v15-section-nav__eyebrow">راهنمای مطالعه</span>
        <div className="fbl-v15-section-nav__title-row">
          <h2>در این صفحه</h2>
          <span className="fbl-v15-section-nav__counter" aria-live="polite">
            {String(activeIndex + 1).padStart(2, '0').replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)])}
            <span aria-hidden="true"> / </span>
            {String(sections.length).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)])}
          </span>
        </div>
        <p>برای رفتن مستقیم به هر بخش، آن را انتخاب کن.</p>
      </div>

      <ol className="fbl-v15-section-nav__list">
        {sections.map((section, index) => {
          const isActive = activeId === section.id;
          const number = String(index + 1)
            .padStart(2, '0')
            .replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

          return (
            <li key={section.id} className={isActive ? 'is-active' : undefined}>
              <a
                href={`#${section.id}`}
                aria-current={isActive ? 'location' : undefined}
                onClick={() => setActiveId(section.id)}
              >
                <span className="fbl-v15-section-nav__number" aria-hidden="true">{number}</span>
                <span className="fbl-v15-section-nav__label">{section.label}</span>
                <ChevronLeft className="fbl-v15-section-nav__arrow" size={15} strokeWidth={1.8} aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ol>

      <div
        className="fbl-v15-section-nav__progress"
        role="progressbar"
        aria-label="موقعیت مطالعه در اطلاعات محصول"
        aria-valuemin={1}
        aria-valuemax={sections.length}
        aria-valuenow={activeIndex + 1}
      >
        <span style={{ width: `${progress}%` }} />
      </div>

      <div className="fbl-v15-section-nav__footer">
        <span>در حال مشاهده</span>
        <strong>{activeSection?.label ?? 'اطلاعات محصول'}</strong>
      </div>
    </nav>
  );
}
