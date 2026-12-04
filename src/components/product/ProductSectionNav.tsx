'use client';

import { useEffect, useRef, useState } from 'react';

type ProductSection = { id: string; label: string };
type ProductSectionNavProps = { sections: ProductSection[] };

type LayoutMetrics = {
  headerHeight: number;
  navHeight: number;
  activationLine: number;
};

/**
 * Product chapter navigation for the storefront.
 *
 * - Anchors remain real links for native navigation, keyboard use and deep links.
 * - The sticky offset is measured from the real storefront header, not guessed
 *   from breakpoints, so the chapter bar never covers the header.
 * - The active link follows the chapter under the reading line.
 * - On narrow screens the active link is kept inside the horizontal rail without
 *   scrolling the document itself.
 */
export default function ProductSectionNav({ sections }: ProductSectionNavProps) {
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '');
  const navRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pendingTargetRef = useRef<string | null>(null);
  const sectionKey = sections.map((section) => section.id).join('|');

  useEffect(() => {
    const ids = sectionKey.split('|').filter(Boolean);
    if (!ids.length) return;

    const root = document.querySelector<HTMLElement>('.fbl-product-detail-page--v20');
    const header = document.querySelector<HTMLElement>('.fbl-header-couture');
    const nav = navRef.current;

    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element instanceof HTMLElement);

    if (!elements.length || !nav) return;

    let frame = 0;
    let metrics: LayoutMetrics = {
      headerHeight: window.innerWidth <= 900 ? 70 : 86,
      navHeight: window.innerWidth <= 767 ? 52 : 60,
      activationLine: window.innerWidth <= 900 ? 148 : 170,
    };

    const measureLayout = () => {
      const measuredHeader = header?.getBoundingClientRect().height ?? 0;
      const measuredNav = nav.getBoundingClientRect().height;
      const headerHeight = Math.ceil(measuredHeader || (window.innerWidth <= 900 ? 70 : 86));
      const navHeight = Math.ceil(measuredNav || (window.innerWidth <= 767 ? 52 : 60));

      metrics = {
        headerHeight,
        navHeight,
        activationLine: headerHeight + navHeight + 20,
      };

      root?.style.setProperty('--fbl-v20-sticky-offset', `${headerHeight}px`);
      root?.style.setProperty('--fbl-v20-anchor-gap', `${navHeight + 14}px`);
    };

    const updateActiveSection = () => {
      if (frame) return;

      frame = window.requestAnimationFrame(() => {
        frame = 0;

        const atPageEnd =
          window.scrollY + window.innerHeight >=
          document.documentElement.scrollHeight - 48;

        const pendingId = pendingTargetRef.current;
        if (pendingId) {
          const pendingElement = document.getElementById(pendingId);
          if (pendingElement && pendingElement.getBoundingClientRect().top > metrics.activationLine + 12) {
            setActiveId((current) => (current === pendingId ? current : pendingId));
            return;
          }
          pendingTargetRef.current = null;
        }

        let next = elements[0];

        if (atPageEnd) {
          next = elements[elements.length - 1];
        } else {
          for (const element of elements) {
            if (element.getBoundingClientRect().top <= metrics.activationLine) {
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

    const handleHashChange = () => {
      const hashId = window.location.hash.slice(1);
      if (ids.includes(hashId)) {
        pendingTargetRef.current = hashId;
        setActiveId(hashId);
      }
      updateActiveSection();
    };

    const cancelPendingNavigation = () => {
      pendingTargetRef.current = null;
    };

    const handleResize = () => {
      measureLayout();
      updateActiveSection();
    };

    const initialHash = window.location.hash.slice(1);
    if (ids.includes(initialHash)) setActiveId(initialHash);
    else setActiveId(ids[0]);

    measureLayout();
    updateActiveSection();

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(handleResize)
      : null;

    if (header) resizeObserver?.observe(header);
    resizeObserver?.observe(nav);

    window.addEventListener('scroll', updateActiveSection, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('orientationchange', handleResize, { passive: true });
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('wheel', cancelPendingNavigation, { passive: true });
    window.addEventListener('touchstart', cancelPendingNavigation, { passive: true });

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      window.removeEventListener('scroll', updateActiveSection);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('wheel', cancelPendingNavigation);
      window.removeEventListener('touchstart', cancelPendingNavigation);
      root?.style.removeProperty('--fbl-v20-sticky-offset');
      root?.style.removeProperty('--fbl-v20-anchor-gap');
    };
  }, [sectionKey]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || !activeId || window.innerWidth > 900) return;

    const activeLink = Array.from(track.querySelectorAll<HTMLAnchorElement>('a[data-section-id]'))
      .find((link) => link.dataset.sectionId === activeId);

    if (!activeLink) return;

    const trackRect = track.getBoundingClientRect();
    const linkRect = activeLink.getBoundingClientRect();
    const inset = 12;
    let delta = 0;

    if (linkRect.left < trackRect.left + inset) {
      delta = linkRect.left - trackRect.left - inset;
    } else if (linkRect.right > trackRect.right - inset) {
      delta = linkRect.right - trackRect.right + inset;
    }

    if (Math.abs(delta) > 1) {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      track.scrollBy({ left: delta, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }, [activeId]);

  if (sections.length < 2) return null;

  return (
    <nav
      ref={navRef}
      className="fbl-v20-product-tabs fbl-v21-product-tabs"
      aria-label="بخش‌های صفحهٔ محصول"
    >
      <div ref={trackRef} className="fbl-v20-product-tabs__track">
        {sections.map((section) => {
          const isActive = activeId === section.id;

          return (
            <a
              key={section.id}
              href={`#${section.id}`}
              data-section-id={section.id}
              aria-controls={section.id}
              className={isActive ? 'is-active' : undefined}
              aria-current={isActive ? 'location' : undefined}
              onClick={() => {
                pendingTargetRef.current = section.id;
                setActiveId(section.id);
              }}
            >
              <span>{section.label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
