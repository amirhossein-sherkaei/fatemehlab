import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Vazirmatn } from "next/font/google";
import { Toaster } from "sonner";
import BottomNav from "@/components/storefront/BottomNav";
import YaldaThemeController from "@/components/storefront/YaldaThemeController";
import CartDrawer from "@/components/storefront/CartDrawer";
import QuickViewModal from "@/components/storefront/QuickViewModal";
import AuroraBackground from "@/components/storefront/AuroraBackground";
import PwaInstallPrompt from "@/components/storefront/PwaInstallPrompt";
import FloatingSupportButton from "@/components/storefront/FloatingSupportButton";
import PromoBarWrapper from "@/components/storefront/PromoBarWrapper";
import HideOnRoutes from "@/components/shared/HideOnRoutes";
import WebVitals from "@/components/shared/WebVitals";
import RouteProgress from "@/components/shared/RouteProgress";
import ScrollToTop from "@/components/shared/ScrollToTop";
import "./globals.css";
import "./homepage-atelier.css";
import "./ux-polish.css";
import "./yalda-night-1405.css";
import "./storefront-beauty-polish.css";
import "./fbl-motion-experience.css";

const vazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  variable: "--font-vazirmatn",
  display: "swap",
  adjustFontFallback: true,
  preload: true,
});

const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://fatemehbeautyland.ir";

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: {
    default: "فاطمه بیوتی لند | فروشگاه آنلاین محصولات آرایشی و مراقبتی",
    template: "%s | فاطمه بیوتی لند",
  },
  description: "محصولات آرایشی و مراقبت پوست و مو را با بررسی مشخصات، تصاویر، قیمت و موجودی در فاطمه بیوتی لند انتخاب کنید.",
  keywords: ["فروشگاه آرایشی", "محصولات بهداشتی", "مراقبت پوست", "فاطمه بیوتی لند", "خرید آنلاین لوازم آرایشی"],
  authors: [{ name: "فاطمه بیوتی لند", url: baseUrl }],
  creator: "فاطمه بیوتی لند",
  publisher: "فاطمه بیوتی لند",
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-video-preview": -1, "max-image-preview": "large", "max-snippet": -1 },
  },

  openGraph: {
    type: "website",
    locale: "fa_IR",
    url: baseUrl,
    siteName: "فاطمه بیوتی لند",
    title: "فاطمه بیوتی لند | فروشگاه لوکس محصولات آرایشی و بهداشتی",
    description: "خرید آنلاین محصولات آرایشی و مراقبت پوست با تضمین اصالت و ارسال سریع.",
  },
  twitter: {
    card: "summary_large_image",
    title: "فاطمه بیوتی لند",
    description: "فروشگاه لوکس محصولات آرایشی و بهداشتی",
  },
  icons: {
    icon: "/logo.png",
    shortcut: "/logo.png",
    apple: "/logo.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#183f37",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

const jsonLdGraph = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${baseUrl}/#organization`,
      name: "فاطمه بیوتی لند",
      url: baseUrl,
      logo: `${baseUrl}/logo.png`,
      contactPoint: {
        "@type": "ContactPoint",
        telephone: "+989905316327",
        contactType: "customer service",
        areaServed: "IR",
        availableLanguage: "Persian",
      },
      sameAs: ["https://instagram.com/fatemeh_beauty_landd", "https://rubika.ir/fatemeh_beauty_land"],
    },
    {
      "@type": "WebSite",
      "@id": `${baseUrl}/#website`,
      url: baseUrl,
      name: "فاطمه بیوتی لند",
      publisher: { "@id": `${baseUrl}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: `${baseUrl}/products?q={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "Store",
      "@id": `${baseUrl}/#store`,
      name: "فاطمه بیوتی لند",
      image: `${baseUrl}/logo.png`,
      url: baseUrl,
      telephone: "+989905316327",
      address: {
        "@type": "PostalAddress",
        addressLocality: "تهران",
        addressCountry: "IR",
      },
      priceRange: "$$",
    },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa-IR" dir="rtl" className={vazirmatn.variable}>
      <head>
        <link rel="preconnect" href="https://public.blob.vercel-storage.com" />
        <link rel="dns-prefetch" href="https://public.blob.vercel-storage.com" />
        <link rel="preconnect" href="https://gateway.zibal.ir" />
        <link rel="dns-prefetch" href="https://gateway.zibal.ir" />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdGraph) }} />
      </head>
      <body className="min-h-[100dvh] font-sans text-foreground overflow-x-hidden fbl-yalda-night-1405">
        <YaldaThemeController />
        <RouteProgress />
        <Suspense fallback={null}>
          <HideOnRoutes hiddenOn={["/cart", "/checkout"]}>
            <PromoBarWrapper />
          </HideOnRoutes>
        </Suspense>
        <Toaster position="top-center" richColors theme="light" closeButton />
        <AuroraBackground />
        <WebVitals />
        <CartDrawer />
        <QuickViewModal />
        <FloatingSupportButton />
        <PwaInstallPrompt />
        {children}
        <Suspense fallback={null}><BottomNav /></Suspense>
              <ScrollToTop />
      </body>
    </html>
  );
}
