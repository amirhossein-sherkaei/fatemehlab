'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Gift, Heart, Menu, Send, ShoppingBag, X } from 'lucide-react';
import { useCartStore } from '@/store/cart';
import UserMenuButton from './UserMenuButton';
import InstantSearch from './InstantSearch';

const navigation = [
  { href: '/products', label: 'محصولات' },
  { href: '/routine-builder', label: 'روتین‌ساز' },
  { href: '/about', label: 'درباره فاطمه بیوتی لند' },
  { href: '/journal', label: 'مجله' },
  { href: '/track', label: 'رهگیری سفارش' },
  { href: '/faq', label: 'راهنمای خرید' },
];

export default function Header() {
  const pathname = usePathname();
  const items = useCartStore((state) => state.items);
  const openCart = useCartStore((state) => state.openCart);
  const [isMounted, setIsMounted] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => setIsMounted(true), []);

  useEffect(() => {
    const updateScrollState = () => {
      const next = window.scrollY > 10;
      setIsScrolled((current) => (current === next ? current : next));
    };

    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
    return () => window.removeEventListener('scroll', updateScrollState);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const cartCount = isMounted
    ? items.reduce((total, item) => total + item.quantity, 0)
    : 0;
  const isCartPage = pathname === '/cart' || pathname === '/checkout';
  const isProductDetailPage = pathname.startsWith('/products/') && pathname !== '/products/';

  const closeOverlays = () => setMobileMenuOpen(false);

  return (
    <>
      {isProductDetailPage && (
        <div className="fbl-v36-announcement hidden md:flex" dir="rtl" aria-label="پیام فروشگاه">
          <span className="fbl-v36-announcement__copy"><Gift size={14} aria-hidden="true" /> خریدی دلنشین، از انتخاب تا دریافت سفارش</span>
          <span className="fbl-v36-announcement__social">
            <a href="https://instagram.com/fatemeh_beauty_landd" target="_blank" rel="noreferrer" aria-label="اینستاگرام فاطمه بیوتی لند"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="18" cy="6" r="0.8" fill="currentColor" stroke="none" />
              </svg></a>
            <a href="https://rubika.ir/fatemeh_beauty_land" target="_blank" rel="noreferrer" aria-label="روبیکای فاطمه بیوتی لند"><Send size={14} /></a>
          </span>
        </div>
      )}
      <header
        data-fbl-header-scroll="true"
        data-scrolled={isScrolled ? 'true' : 'false'}
        className={`fbl-store-header fbl-header-couture sticky top-0 z-50 w-full border-b border-[#e9e5eb] bg-white/90 backdrop-blur-xl${isProductDetailPage ? ' fbl-product-header-v36' : ''}`}
      >
        <div className={`fbl-store-header-inner fbl-header-layout container-custom flex h-16 items-center justify-between gap-2 md:h-[74px]${isProductDetailPage ? ' fbl-v36-header-inner' : ''}`}>

          {/* در صفحه محصول از نشان نوشتاری تصویری تأییدشدهٔ برند استفاده می‌شود. */}
          <div className={`fbl-store-brand flex shrink-0 flex-col items-start gap-0${isProductDetailPage ? ' fbl-v36-store-brand' : ''}`}>
            <Link href="/" className="fbl-brand-link flex items-center gap-2" aria-label="صفحه اصلی فاطمه بیوتی لند">
              {isProductDetailPage ? (
                <span className="fbl-v36-brand-wordmark relative block shrink-0">
                  <Image src="/images/fbl36-brand-wordmark.webp" alt="Fatemeh Beauty Land — فاطمه بیوتی لند" fill sizes="(max-width: 767px) 140px, 190px" priority />
                </span>
              ) : (
                <>
                  <span className="fbl-store-brand-mark fbl-brand-mark-couture relative h-9 w-9 shrink-0 overflow-hidden rounded-full border border-[#f1dce7] bg-white">
                    <Image src="/logo.png" alt="نشان فاطمه بیوتی لند" fill sizes="48px" priority />
                  </span>
                  <span className="fbl-store-brand-copy fbl-brand-copy-couture flex flex-col whitespace-nowrap">
                    <span className="text-sm font-black leading-tight text-[#28242b]">فاطمه بیوتی لند</span>
                    <span className="fbl-header-brand-en hidden text-[8px] font-bold tracking-widest text-[#a49ba5] md:block" dir="ltr">FATEMEH BEAUTY LAND</span>
                  </span>
                </>
              )}
            </Link>
            <Link
              href="/journal"
              className={`fbl-mobile-journal-brand-link md:hidden${isProductDetailPage ? ' fbl-v36-journal-link' : ''}`}
              aria-label="رفتن به مجله و مقالات فاطمه بیوتی لند"
              aria-current={pathname.startsWith('/journal') ? 'page' : undefined}
            >
              مجله و مقالات
            </Link>
          </div>

          {/* ناوبری دسکتاپ */}
          <nav className="fbl-store-nav fbl-header-navigation hidden md:flex items-center gap-6" aria-label="ناوبری اصلی">
            {navigation.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="fbl-header-nav-link text-xs font-bold text-[#625c66] hover:text-[#c61d70] transition-colors"
                aria-current={pathname === item.href || pathname.startsWith(`${item.href}/`) ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* ابزارهای موبایل در صفحه محصول به دو گروه چپ و راست تقسیم می‌شوند. */}
          <div className={`fbl-header-controls${isProductDetailPage ? ' fbl-v36-header-controls' : ''}`}>
            {isProductDetailPage && (
              <div className="fbl-v36-mobile-left md:hidden">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="fbl-menu-trigger fbl-v36-icon-button"
                  aria-label="باز کردن منو"
                  aria-expanded={mobileMenuOpen}
                  title="منو"
                >
                  <Menu size={21} strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  onClick={openCart}
                  className="fbl-v36-mobile-cart fbl-v36-icon-button relative"
                  aria-label="سبد خرید"
                  title="سبد خرید"
                >
                  <ShoppingBag size={21} strokeWidth={1.8} />
                  {cartCount > 0 && !isCartPage && <span className="fbl-cart-badge">{cartCount.toLocaleString('fa-IR')}</span>}
                </button>
              </div>
            )}

            <div className={`fbl-header-action-island${isProductDetailPage ? ' fbl-v36-action-island' : ''}`} role="group" aria-label="ابزارهای فروشگاه">
              <div className="fbl-header-search-slot shrink-0"><InstantSearch /></div>
              {isProductDetailPage ? (
                <div className="fbl-v36-desktop-account"><UserMenuButton /></div>
              ) : <UserMenuButton />}
              <Link
                href="/account/wishlist"
                className={`fbl-mobile-header-wishlist${isProductDetailPage ? ' fbl-v36-wishlist' : ' hidden'}`}
                aria-label="علاقه‌مندی‌ها"
                title="علاقه‌مندی‌ها"
              >
                <Heart size={20} strokeWidth={1.8} aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={openCart}
                className={`fbl-cart-action relative${isProductDetailPage ? ' fbl-v36-desktop-cart' : ''}`}
                aria-label="سبد خرید"
                title="سبد خرید"
              >
                <ShoppingBag size={19} strokeWidth={1.75} />
                {cartCount > 0 && !isCartPage && (
                  <span className="fbl-cart-badge">
                    {cartCount.toLocaleString('fa-IR')}
                  </span>
                )}
              </button>
            </div>

            {!isProductDetailPage && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="fbl-menu-trigger md:hidden"
                aria-label="باز کردن منو"
                aria-expanded={mobileMenuOpen}
                title="منو"
              >
                <Menu size={20} strokeWidth={1.8} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* منوی موبایل */}
      {mobileMenuOpen && (
        <div className="fbl-mobile-menu-overlay fixed inset-0 z-[100] md:hidden" role="dialog" aria-modal="true">
          <div className="fbl-mobile-menu-backdrop absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={closeOverlays} />
          <div className="fbl-mobile-menu-panel relative flex h-full w-[280px] max-w-[80vw] flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-300 ml-auto">
            <div className="fbl-mobile-menu-head flex h-16 shrink-0 items-center justify-between border-b border-[#e9e5eb] px-4">
              <span className="text-sm font-black text-[#28242b]">منوی سایت</span>
              <button onClick={closeOverlays} className="p-2 bg-[#f8f7fa] rounded-xl text-[#77717b]" aria-label="بستن منو">
                <X size={20} />
              </button>
            </div>
            <nav className="fbl-mobile-menu-nav flex-1 overflow-y-auto p-4 space-y-1" aria-label="ناوبری موبایل">
              {navigation.map((item) => (
                <Link key={item.href} href={item.href} onClick={closeOverlays} aria-current={pathname === item.href || pathname.startsWith(`${item.href}/`) ? 'page' : undefined} className="fbl-mobile-menu-link block px-4 py-3 text-sm font-bold text-[#28242b] hover:bg-[#f8f7fa] rounded-xl transition-colors">
                  {item.label}
                </Link>
              ))}
              <div className="h-px bg-[#e9e5eb] my-2" />
              <Link href="/account" onClick={closeOverlays} className="block px-4 py-3 text-sm font-bold text-[#28242b] hover:bg-[#f8f7fa] rounded-xl transition-colors">حساب کاربری</Link>
              <button onClick={() => { closeOverlays(); openCart(); }} className="w-full text-right px-4 py-3 text-sm font-bold text-[#28242b] hover:bg-[#f8f7fa] rounded-xl transition-colors">سبد خرید</button>
            </nav>
          </div>
        </div>
      )}
    </>
  );
}