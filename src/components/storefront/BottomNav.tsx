'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpen,
  House,
  LayoutGrid,
  ShoppingCart,
  Truck,
  UserRound,
} from '@/components/icons/StoreIconArt';
import type { LucideIcon } from 'lucide-react';
import { useCartStore } from '@/store/cart';
import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type CSSProperties } from 'react';

type NavItem = {
  href: string;
  label: string;
  displayLabel: string;
  icon: LucideIcon;
  match: 'exact' | 'prefix';
  accent: string;
};

const ITEMS: NavItem[] = [
  { href: '/', label: 'خانه', displayLabel: 'خانه', icon: House, match: 'exact', accent: '#b8a5ed' },
  { href: '/products', label: 'دسته‌بندی‌ها', displayLabel: 'دسته‌ها', icon: LayoutGrid, match: 'prefix', accent: '#8fcbd5' },
  { href: '/journal', label: 'مجله و مقالات', displayLabel: 'مجله', icon: BookOpen, match: 'prefix', accent: '#c6addd' },
  { href: '/cart', label: 'سبد خرید', displayLabel: 'سبد خرید', icon: ShoppingCart, match: 'prefix', accent: '#d8b982' },
  { href: '/track', label: 'رهگیری سفارش', displayLabel: 'رهگیری', icon: Truck, match: 'prefix', accent: '#9cc8b8' },
  { href: '/account', label: 'حساب کاربری', displayLabel: 'حساب', icon: UserRound, match: 'prefix', accent: '#aab7e7' },
];

function matchesPath(item: NavItem, pathname: string) {
  return item.match === 'exact'
    ? pathname === item.href
    : pathname === item.href || pathname.startsWith(item.href + '/');
}

export default function BottomNav() {
  const pathname = usePathname();
  const cartItems = useCartStore((state) => state.items);
  const [mounted, setMounted] = useState(false);
  const [pulseHref, setPulseHref] = useState<string | null>(null);
  const [cartUpdated, setCartUpdated] = useState(false);
  const previousPath = useRef(pathname);
  const previousCartCount = useRef(0);
  const hasObservedCart = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const cartCount = mounted
    ? cartItems.reduce((total, item) => total + item.quantity, 0)
    : 0;

  useEffect(() => {
    if (!mounted || previousPath.current === pathname) return;

    previousPath.current = pathname;
    const activeItem = ITEMS.find((item) => matchesPath(item, pathname));
    if (!activeItem) return;

    setPulseHref(activeItem.href);
    const timeoutId = window.setTimeout(() => setPulseHref(null), 720);
    return () => window.clearTimeout(timeoutId);
  }, [pathname, mounted]);

  // The Zustand cart is the source of truth. A count increase is the reliable
  // global signal available here; no synthetic product-flight animation is used.
  useEffect(() => {
    if (!mounted) {
      previousCartCount.current = cartCount;
      return;
    }

    // Ignore the first persisted-cart hydration; only react to later changes.
    if (!hasObservedCart.current) {
      hasObservedCart.current = true;
      previousCartCount.current = cartCount;
      return;
    }

    const increased = cartCount > previousCartCount.current;
    previousCartCount.current = cartCount;
    if (!increased) return;

    setCartUpdated(true);
    const timeoutId = window.setTimeout(() => setCartUpdated(false), 620);
    return () => window.clearTimeout(timeoutId);
  }, [cartCount, mounted]);

  // The account area has its own purpose-built navigation. Checkout stays focused.
  const isProductDetail = pathname.startsWith('/products/') && pathname !== '/products';
  const isHidden =
    pathname.startsWith('/admin') ||
    pathname === '/checkout' ||
    pathname.startsWith('/checkout/') ||
    pathname.startsWith('/account') ||
    isProductDetail;

  if (!mounted || isHidden) return null;

  const activeIndex = Math.max(0, ITEMS.findIndex((item) => matchesPath(item, pathname)));
  const activeItem = ITEMS[activeIndex];
  const surfaceStyle = {
    '--fbl-aurora-offset': `${(activeIndex * 100) / ITEMS.length}%`,
    '--fbl-aurora-accent': activeItem.accent,
  } as CSSProperties;

  return createPortal(
    <nav
      className="fbl-aurora-nav md:hidden"
      dir="rtl"
      aria-label="ناوبری اصلی فروشگاه"
    >
      <div className="fbl-aurora-nav__surface" style={surfaceStyle}>
        <span className="fbl-aurora-nav__indicator" aria-hidden="true" />
        {ITEMS.map((item) => {
          const active = item.href === activeItem.href;
          const isCart = item.href === '/cart';
          const showCartBadge = isCart && cartCount > 0;
          const accessibleLabel = isCart
            ? cartCount > 0
              ? `${item.label}، ${cartCount.toLocaleString('fa-IR')} کالا`
              : 'سبد خرید، خالی'
            : item.label;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={[
                'fbl-aurora-nav__item',
                active ? 'is-active' : '',
                pulseHref === item.href ? 'is-prism-pulsing' : '',
                isCart && cartUpdated ? 'is-cart-updated' : '',
              ].filter(Boolean).join(' ')}
              aria-label={accessibleLabel}
              aria-current={active ? 'page' : undefined}
              title={item.label}
              prefetch={null}
            >
              <span className="fbl-aurora-nav__icon-wrap" aria-hidden="true">
                <Icon size={23} className="fbl-aurora-nav__icon" />
                {showCartBadge && (
                  <span className="fbl-aurora-nav__badge" aria-live="polite">
                    {cartCount > 99 ? '۹۹+' : cartCount.toLocaleString('fa-IR')}
                  </span>
                )}
              </span>
              <span className="fbl-aurora-nav__label">{item.displayLabel}</span>
            </Link>
          );
        })}
      </div>
    </nav>,
    document.body,
  );
}
