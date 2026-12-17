'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, House, LayoutGrid, ShoppingCart, Truck, UserRound } from '@/components/icons/StoreIconArt';
import type { LucideIcon } from 'lucide-react';
import { useCartStore } from '@/store/cart';
import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';

type NavItem = {
  href: string;
  label: string;
  displayLabel: string;
  icon: LucideIcon;
  match: 'exact' | 'prefix';
};

// RTL order is intentional: the six primary customer destinations remain stable.
// The visible labels are short for mobile clarity; aria-label keeps the full names.
const ITEMS: NavItem[] = [
  { href: '/', label: 'خانه', displayLabel: 'خانه', icon: House, match: 'exact' },
  { href: '/products', label: 'دسته‌بندی‌ها', displayLabel: 'دسته‌ها', icon: LayoutGrid, match: 'prefix' },
  { href: '/journal', label: 'مجله و مقالات', displayLabel: 'مجله', icon: BookOpen, match: 'prefix' },
  { href: '/cart', label: 'سبد خرید', displayLabel: 'سبد خرید', icon: ShoppingCart, match: 'prefix' },
  { href: '/track', label: 'رهگیری سفارش', displayLabel: 'رهگیری', icon: Truck, match: 'prefix' },
  { href: '/account', label: 'حساب کاربری', displayLabel: 'حساب', icon: UserRound, match: 'prefix' },
];

export default function BottomNav() {
  const pathname = usePathname();
  const cartItems = useCartStore((state) => state.items);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const cartCount = mounted
    ? cartItems.reduce((total, item) => total + item.quantity, 0)
    : 0;

  // The account area has its own purpose-built navigation. Checkout stays focused.
  const isProductDetail = pathname.startsWith('/products/') && pathname !== '/products';
  const isHidden =
    pathname.startsWith('/admin') ||
    pathname === '/checkout' ||
    pathname.startsWith('/checkout/') ||
    pathname.startsWith('/account') ||
    isProductDetail;

  if (!mounted || isHidden) return null;

  return createPortal(
    <nav
      className="fbl-digikala-grade-dock-v9 fbl-bottom-nav-managed fbl-store-icon-dock md:hidden"
      dir="rtl"
      aria-label="ناوبری اصلی فروشگاه"
    >
      <div className="fbl-digikala-grade-dock-v9__surface">
        {ITEMS.map((item) => {
          const active = item.match === 'exact'
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(item.href + '/');
          const Icon = item.icon;
          const showCartBadge = item.href === '/cart' && cartCount > 0;
          const accessibleLabel = showCartBadge
            ? `${item.label}، ${cartCount.toLocaleString('fa-IR')} کالا`
            : item.label;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={
                'fbl-digikala-grade-dock-v9__item' +
                (active ? ' is-active' : '')
              }
              aria-label={accessibleLabel}
              aria-current={active ? 'page' : undefined}
              title={item.label}
              prefetch={null}
            >
              <span className="fbl-digikala-grade-dock-v9__icon" aria-hidden="true">
                <Icon size={34} className="fbl-store-icon-dock__art" />
                {showCartBadge && (
                  <span className="fbl-digikala-grade-dock-v9__badge">
                    {cartCount > 99 ? '۹۹+' : cartCount.toLocaleString('fa-IR')}
                  </span>
                )}
              </span>
              <span className="fbl-digikala-grade-dock-v9__label" aria-hidden="true">
                {item.displayLabel}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>,
    document.body,
  );
}
