# Fatemeh Beauty Land — SEO corrections

This package contains a source-level SEO correction pass based on the supplied JetSEO report.

## Updated
- Homepage title and description now target shopping intent while remaining distinct from the visible H1.
- Added dedicated Open Graph and Twitter image routes (`opengraph-image.tsx`, `twitter-image.tsx`).
- Product metadata now queries only published products and omits empty social image arrays.
- Article metadata now queries only published articles and includes canonical, Open Graph, and Twitter metadata.
- Account, admin, cart, checkout, and order-tracking areas are marked `noindex` where applicable.
- Robots rules disallow private admin/API endpoints without blocking Next.js static assets or preventing crawlers from reading `noindex` on account/cart/checkout/tracking pages.
- Sitemap no longer lists order tracking, no longer marks every static URL as modified on every request, and loads published product/article URLs independently so one failed query does not suppress the other.
- Homepage logo alternative text is more descriptive.

## Intentionally not changed
- Zibal payment, relay, order, checkout, refund, database, and customer data code.
- AMP (not required for this project).
- hreflang (no alternate language versions were present in the supplied source).
- JavaScript chunk count as a standalone target (not a valid performance objective by itself).
- The Rubika footer icon uses empty alt text intentionally because the containing link has an accessible label and adjacent visible text; it is decorative in that context.
- Compression configuration: `compress: true` already exists in `next.config.ts`; a live response-header check is needed before changing infrastructure settings.

## Validation status
- Modified TS/TSX files passed TypeScript transpilation/syntax diagnostics.
- Full Next.js build and project test suite were not run in this environment because dependencies are not installed and package-registry access was unavailable.
- A production deployment and Search Console re-crawl have not been performed.

- Replaced generated Persian Open Graph and Twitter images with static PNG metadata files to avoid Satori OpenType shaping failures.
