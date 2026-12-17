'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { Droplets, Package, ShieldCheck, Sparkles, Star } from '@/components/icons/StoreIconArt';

function readHashTarget() {
  const value = window.location.hash.slice(1);
  try { return decodeURIComponent(value); } catch { return value; }
}

export type ProductSectionIcon = 'package' | 'droplets' | 'sparkles' | 'shield-check' | 'star';

const SECTION_ICONS: Record<ProductSectionIcon, LucideIcon> = {
  package: Package,
  droplets: Droplets,
  sparkles: Sparkles,
  'shield-check': ShieldCheck,
  star: Star,
};

export type ProductSectionDisclosureProps = {
  id: string;
  title: string;
  description: string;
  eyebrow?: string;
  meta?: string;
  icon: ProductSectionIcon;
  initialOpen?: boolean;
  variant?: 'default' | 'warning';
  children: ReactNode;
};

/**
 * Native, keyboard-accessible disclosure for mobile product information.
 * Sections are expanded on desktop and progressively collapsed on compact screens.
 */
export default function ProductSectionDisclosure({
  id,
  title,
  description,
  eyebrow = 'جزئیات محصول',
  meta,
  icon,
  initialOpen = false,
  variant = 'default',
  children,
}: ProductSectionDisclosureProps) {
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  const headingId = `${id}-disclosure-heading`;
  const descriptionId = `${id}-disclosure-description`;
  const contentId = `${id}-disclosure-content`;
  const Icon = SECTION_ICONS[icon];

  useEffect(() => {
    const details = detailsRef.current;
    if (!details) return;

    const compactViewport = window.matchMedia('(max-width: 1023px)');

    const syncViewportState = () => {
      const hashTarget = readHashTarget();
      details.open = compactViewport.matches
        ? initialOpen || hashTarget === id
        : true;
    };

    const revealHashTarget = () => {
      if (readHashTarget() !== id) return;
      details.open = true;
      requestAnimationFrame(() => {
        details.scrollIntoView({
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          block: 'start',
        });
      });
    };

    syncViewportState();
    compactViewport.addEventListener('change', syncViewportState);
    window.addEventListener('hashchange', revealHashTarget);

    return () => {
      compactViewport.removeEventListener('change', syncViewportState);
      window.removeEventListener('hashchange', revealHashTarget);
    };
  }, [id, initialOpen]);

  return (
    <details
      ref={detailsRef}
      id={id}
      className={`fbl-product-section-disclosure fbl-product-section-disclosure--v16 ${variant === 'warning' ? 'fbl-product-section-disclosure--warning' : ''}`.trim()}
      aria-labelledby={headingId}
      open
    >
      <summary
        className="fbl-product-section-disclosure__summary"
        aria-controls={contentId}
        aria-describedby={descriptionId}
      >
        <span className="fbl-product-section-disclosure__icon" aria-hidden="true">
          <Icon size={19} strokeWidth={1.8} />
        </span>
        <span className="fbl-product-section-disclosure__copy">
          <span className="fbl-product-section-disclosure__eyebrow">{eyebrow}</span>
          <h3 id={headingId}>{title}</h3>
          <span id={descriptionId} className="fbl-product-section-disclosure__description">
            {description}
          </span>
        </span>
        <span
          className="fbl-product-section-disclosure__meta"
          aria-hidden={!meta || undefined}
          data-empty={!meta ? 'true' : undefined}
        >
          {meta || '\u00a0'}
        </span>
        <span className="fbl-product-section-disclosure__chevron" aria-hidden="true">
          <ChevronDown size={17} strokeWidth={1.9} />
        </span>
      </summary>
      <div id={contentId} className="fbl-product-section-disclosure__content">
        {children}
      </div>
    </details>
  );
}
