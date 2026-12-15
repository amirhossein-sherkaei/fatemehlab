"use client";

import { type KeyboardEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpLeft,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import SafeImage from "@/components/product/SafeImage";
import QuickViewButton from "@/components/storefront/QuickViewButton";
import { formatToman } from "@/lib/currency";

export type HomeShelfProduct = {
  id: string;
  slug: string;
  name: string;
  brand: string | null;
  description: string | null;
  price: number;
  compareAtPrice: number | null;
  stock: number;
  mainImage: string | null;
  hasVariants?: boolean;
};

type HomeProductShelfProps = {
  eyebrow: string;
  title: string;
  description: string;
  products: HomeShelfProduct[];
  variant?: "new" | "featured" | "sale" | "bestseller";
  actionHref?: string;
  actionLabel?: string;
  layout?: "rail" | "grid";
};

type RtlScrollType = "negative" | "reverse" | "default";
type RailMetrics = {
  canScroll: boolean;
  canPrevious: boolean;
  canNext: boolean;
  progress: number;
  visibleStart: number;
  visibleEnd: number;
};

const INITIAL_METRICS: RailMetrics = {
  canScroll: false,
  canPrevious: false,
  canNext: false,
  progress: 0,
  visibleStart: 1,
  visibleEnd: 1,
};

let cachedRtlScrollType: RtlScrollType | null = null;

function getRtlScrollType(): RtlScrollType {
  if (cachedRtlScrollType) return cachedRtlScrollType;

  const outer = document.createElement("div");
  const inner = document.createElement("div");
  outer.dir = "rtl";
  outer.style.cssText = "position:absolute;top:-9999px;width:4px;height:1px;overflow:scroll;visibility:hidden;";
  inner.style.cssText = "width:8px;height:1px;";
  outer.appendChild(inner);
  document.body.appendChild(outer);

  if (outer.scrollLeft > 0) {
    cachedRtlScrollType = "default";
  } else {
    outer.scrollLeft = 1;
    cachedRtlScrollType = outer.scrollLeft === 0 ? "negative" : "reverse";
  }

  outer.remove();
  return cachedRtlScrollType;
}

function getLogicalScrollOffset(element: HTMLElement): number {
  const max = Math.max(0, element.scrollWidth - element.clientWidth);
  if (getComputedStyle(element).direction !== "rtl") {
    return Math.max(0, Math.min(max, element.scrollLeft));
  }

  const raw = element.scrollLeft;
  const type = getRtlScrollType();
  const logical = type === "negative" ? -raw : type === "reverse" ? raw : max - raw;
  return Math.max(0, Math.min(max, logical));
}

function setLogicalScrollOffset(
  element: HTMLElement,
  logicalOffset: number,
  behavior: ScrollBehavior = "smooth",
) {
  const max = Math.max(0, element.scrollWidth - element.clientWidth);
  const logical = Math.max(0, Math.min(max, logicalOffset));
  let physical = logical;

  if (getComputedStyle(element).direction === "rtl") {
    const type = getRtlScrollType();
    physical = type === "negative" ? -logical : type === "reverse" ? logical : max - logical;
  }

  element.scrollTo({ left: physical, behavior });
}

/**
 * A stable, non-cloning product rail. Product order never changes; customers
 * control movement with native touch/trackpad scrolling or explicit arrows.
 */
export default function HomeProductShelf({
  eyebrow,
  title,
  description,
  products,
  variant = "featured",
  actionHref = "/products",
  actionLabel = "مشاهده همه محصولات",
  layout = "rail",
}: HomeProductShelfProps) {
  const isGrid = layout === "grid";
  const sectionRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const railId = useId();
  const titleId = `${railId}-title`;
  const [metrics, setMetrics] = useState<RailMetrics>(INITIAL_METRICS);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const uniqueProducts = useMemo(() => {
    const seen = new Set<string>();
    return products.filter((product) => {
      if (!product?.id || seen.has(product.id)) return false;
      seen.add(product.id);
      return true;
    });
  }, [products]);

  const updateRailMetrics = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;

    const count = uniqueProducts.length;
    const maxOffset = Math.max(0, rail.scrollWidth - rail.clientWidth);
    const logicalOffset = getLogicalScrollOffset(rail);
    const canScroll = count > 1 && maxOffset > 4;
    const railRect = rail.getBoundingClientRect();
    const visibleIndexes = Array.from(rail.querySelectorAll<HTMLElement>("[data-rail-card='true']"))
      .filter((card) => {
        const rect = card.getBoundingClientRect();
        const visibleWidth = Math.min(rect.right, railRect.right) - Math.max(rect.left, railRect.left);
        return visibleWidth > Math.min(28, rect.width * 0.18);
      })
      .map((card) => Number(card.dataset.railIndex))
      .filter((index) => Number.isInteger(index) && index >= 0 && index < count);

    const nextMetrics: RailMetrics = {
      canScroll,
      canPrevious: canScroll && logicalOffset > 3,
      canNext: canScroll && logicalOffset < maxOffset - 3,
      progress: maxOffset > 0 ? Math.max(0, Math.min(100, (logicalOffset / maxOffset) * 100)) : 0,
      visibleStart: visibleIndexes.length ? Math.min(...visibleIndexes) + 1 : 1,
      visibleEnd: visibleIndexes.length ? Math.max(...visibleIndexes) + 1 : Math.max(1, count),
    };

    setMetrics((current) => {
      const unchanged = current.canScroll === nextMetrics.canScroll
        && current.canPrevious === nextMetrics.canPrevious
        && current.canNext === nextMetrics.canNext
        && Math.abs(current.progress - nextMetrics.progress) < 0.75
        && current.visibleStart === nextMetrics.visibleStart
        && current.visibleEnd === nextMetrics.visibleEnd;
      return unchanged ? current : nextMetrics;
    });
  }, [uniqueProducts.length]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;

    let frame = 0;
    const scheduleMetricsUpdate = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        updateRailMetrics();
      });
    };

    updateRailMetrics();
    rail.addEventListener("scroll", scheduleMetricsUpdate, { passive: true });
    window.addEventListener("resize", scheduleMetricsUpdate, { passive: true });

    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(scheduleMetricsUpdate)
      : null;
    observer?.observe(rail);
    rail.querySelectorAll<HTMLElement>("[data-rail-card='true']").forEach((card) => observer?.observe(card));

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      rail.removeEventListener("scroll", scheduleMetricsUpdate);
      window.removeEventListener("resize", scheduleMetricsUpdate);
      observer?.disconnect();
    };
  }, [uniqueProducts, updateRailMetrics]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPreference = () => setPrefersReducedMotion(media.matches);
    syncPreference();
    media.addEventListener("change", syncPreference);
    return () => media.removeEventListener("change", syncPreference);
  }, []);

  const scrollRail = useCallback((direction: "next" | "previous") => {
    const rail = railRef.current;
    if (!rail || uniqueProducts.length < 2) return;

    const firstCard = rail.querySelector<HTMLElement>("[data-rail-card='true']");
    if (!firstCard) return;

    const styles = window.getComputedStyle(rail);
    const gap = Number.parseFloat(styles.columnGap || styles.gap || "0") || 0;
    const step = Math.max(160, Math.round(firstCard.getBoundingClientRect().width + gap));
    const current = getLogicalScrollOffset(rail);
    const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
    const target = direction === "next"
      ? Math.min(max, current + step)
      : Math.max(0, current - step);

    if (Math.abs(target - current) < 1) return;
    setLogicalScrollOffset(rail, target, prefersReducedMotion ? "auto" : "smooth");
  }, [prefersReducedMotion, uniqueProducts.length]);

  const handleRailKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      scrollRail("next");
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      scrollRail("previous");
    } else if (event.key === "Home") {
      event.preventDefault();
      const rail = railRef.current;
      if (rail) setLogicalScrollOffset(rail, 0, prefersReducedMotion ? "auto" : "smooth");
    } else if (event.key === "End") {
      event.preventDefault();
      const rail = railRef.current;
      if (rail) setLogicalScrollOffset(rail, rail.scrollWidth - rail.clientWidth, prefersReducedMotion ? "auto" : "smooth");
    }
  }, [prefersReducedMotion, scrollRail]);

  if (!uniqueProducts.length) return null;

  const renderProductCard = (product: HomeShelfProduct, index: number) => {
    const hasPrice = Number.isFinite(product.price) && product.price > 0;
    const isAvailable = hasPrice && product.stock > 0;
    const hasDiscount = hasPrice
      && typeof product.compareAtPrice === "number"
      && Number.isFinite(product.compareAtPrice)
      && product.compareAtPrice > product.price;
    const discountPercent = hasDiscount
      ? Math.round(((product.compareAtPrice! - product.price) / product.compareAtPrice!) * 100)
      : 0;
    const badgeLabel = hasDiscount
      ? `${discountPercent.toLocaleString("fa-IR")}٪ تخفیف`
      : variant === "new" ? "تازه‌رسیده"
        : variant === "bestseller" ? "پرفروش"
          : variant === "featured" ? "انتخاب فروشگاه" : null;

    return (
      <article
        className="fl-shelf-card fbl-luxe-product-card fbl-editorial-product-card"
        key={product.id}
        data-rail-card="true"
        data-rail-index={index}
        data-product-id={product.id}
      >
        <div className="fl-shelf-media fbl-luxe-product-card__media">
          <Link href={`/products/${product.slug}`} className="fl-shelf-image-link" aria-label={`مشاهده ${product.name}`}>
            <SafeImage
              src={product.mainImage}
              alt={product.name}
              fill
              sizes="(max-width: 420px) 76vw, (max-width: 680px) 72vw, (max-width: 1050px) 28vw, 280px"
            />
          </Link>

          <span className="fbl-luxe-product-card__index" aria-hidden="true">
            {(index + 1).toLocaleString("fa-IR", { minimumIntegerDigits: 2, useGrouping: false })}
          </span>

          {badgeLabel && (
            <span className={`fl-shelf-badge fbl-luxe-product-card__badge ${hasDiscount ? "is-sale" : ""}`}>
              {variant === "featured" && !hasDiscount && <Sparkles size={12} aria-hidden="true" />}
              {badgeLabel}
            </span>
          )}

          {!isAvailable && (
            <span className="fl-shelf-stock-badge">
              {hasPrice ? "ناموجود" : "قیمت ثبت نشده"}
            </span>
          )}

          <div className="fl-shelf-card-actions">
            <QuickViewButton product={product} />
          </div>
        </div>

        <div className="fl-shelf-info fbl-luxe-product-card__info">
          <div className="fbl-luxe-product-card__identity">
            {product.brand && <span className="fl-shelf-brand">{product.brand}</span>}
            <Link href={`/products/${product.slug}`} className="fl-shelf-name fbl-luxe-product-card__name">
              {product.name}
            </Link>
            <p className="fl-shelf-description fbl-luxe-product-card__description">
              {product.description || "مشاهده مشخصات و جزئیات محصول"}
            </p>
          </div>

          <div className="fl-shelf-price-area fbl-luxe-product-card__purchase">
            <div className="fbl-luxe-product-card__price-stack">
              {hasDiscount && <del className="fl-shelf-old-price">{formatToman(product.compareAtPrice!)}</del>}
              <div className="fl-shelf-price-row">
                <strong className={hasDiscount ? "has-discount" : ""}>
                  {hasPrice ? (
                    <>
                      {product.hasVariants && <small className="fbl-editorial-from-price">شروع از</small>}
                      {formatToman(product.price)}
                    </>
                  ) : "قیمت ثبت نشده"}
                </strong>
                <span className={`fl-shelf-status ${isAvailable ? "" : "is-out"}`}>
                  {isAvailable ? "موجود" : hasPrice ? "ناموجود" : "به‌زودی"}
                </span>
              </div>
            </div>

            <Link href={`/products/${product.slug}`} className="fl-shelf-cta fbl-luxe-product-card__cta">
              <span>مشاهده محصول</span>
              <ArrowUpLeft size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </article>
    );
  };

  const visibleRange = metrics.visibleStart === metrics.visibleEnd
    ? `${metrics.visibleStart.toLocaleString("fa-IR")} از ${uniqueProducts.length.toLocaleString("fa-IR")}`
    : `${metrics.visibleStart.toLocaleString("fa-IR")}–${metrics.visibleEnd.toLocaleString("fa-IR")} از ${uniqueProducts.length.toLocaleString("fa-IR")}`;

  return (
    <section
      ref={sectionRef}
      className="container-custom fl-section fl-home-shelf fbl-luxe-shelf fbl-luxe-shelf--editorial"
      data-shelf-variant={variant}
      aria-labelledby={titleId}
    >
      <div className="fl-section-head fl-home-shelf-head fbl-luxe-shelf__head">
        <div className="min-w-0 fbl-luxe-shelf__intro">
          <span className="fl-section-kicker fbl-luxe-shelf__eyebrow">
            <i aria-hidden="true" />{eyebrow}
          </span>
          <h2 id={titleId} className="fl-section-title">{title}</h2>
          <p className="fl-section-note">{description}</p>
        </div>

        <div className="fl-home-shelf-tools fbl-luxe-shelf__tools">
          <Link href={actionHref} className="fl-text-link fbl-luxe-shelf__all">
            {actionLabel}
            <ArrowLeft size={15} aria-hidden="true" />
          </Link>

          {!isGrid && metrics.canScroll && (
            <div className="fbl-luxe-shelf__controls" aria-label="کنترل نوار محصولات">
              <button
                type="button"
                className="fbl-luxe-shelf__arrow"
                onClick={() => scrollRail("previous")}
                disabled={!metrics.canPrevious}
                aria-label={`محصولات قبلی در ${title}`}
                aria-controls={railId}
                title="محصولات قبلی"
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="fbl-luxe-shelf__arrow"
                onClick={() => scrollRail("next")}
                disabled={!metrics.canNext}
                aria-label={`محصولات بعدی در ${title}`}
                aria-controls={railId}
                title="محصولات بعدی"
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="fbl-luxe-shelf__rail-frame">
        <div
          id={railId}
          className={`fl-product-rail fbl-luxe-rail fbl-editorial-rail ${isGrid ? "fbl-home-product-grid" : ""}`}
          ref={railRef}
          dir="rtl"
          tabIndex={0}
          role="region"
          aria-label={`محصولات بخش ${title}`}
          aria-roledescription="نوار محصولات افقی"
          onKeyDown={handleRailKeyDown}
        >
          {uniqueProducts.map(renderProductCard)}
        </div>
      </div>

      {!isGrid && metrics.canScroll && (
        <div className="fbl-luxe-shelf__progress-row">
          <span className="fbl-luxe-shelf__progress-caption">برای دیدن محصولات بیشتر، افقی حرکت کنید</span>
          <div className="fbl-luxe-shelf__progress-meta">
            <span className="fbl-luxe-shelf__counter" aria-hidden="true">{visibleRange}</span>
            <div
              className="fbl-luxe-shelf__progress-track"
              role="progressbar"
              aria-label={`میزان پیمایش نوار ${title}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(metrics.progress)}
              aria-valuetext={`محصولات ${visibleRange}`}
            >
              <span
                className="fbl-luxe-shelf__progress-fill"
                style={{ width: `${metrics.progress}%` }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
