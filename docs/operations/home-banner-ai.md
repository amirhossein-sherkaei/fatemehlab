# Home banner AI automation — V18

## What it does

- Generates wide, photorealistic homepage campaign visuals using published products as the preferred campaign subject.
- Keeps a single Fatemeh Beauty Land visual identity across the campaign set: porcelain ivory, powder blush, dusty rose and restrained muted-berry accents; stable light direction, material language and photographic treatment.
- Changes the product/hero subject by campaign; the image-model prompt is English-only (Persian article/product text is used by the text art director, never copied into the image prompt) and explicitly forbids all text, letters, numbers, labels, logos, brand names and watermarks. Image models can still occasionally hallucinate tiny marks, so generated banners should be visually reviewed before long-term use.
- Provides one-click generation for one or three banners in the admin slider screen.
- Keeps up to four AI-generated slides, replacing only the oldest AI-generated slide when rotation is needed. Manually uploaded slides are never auto-deleted.
- Runs a daily Vercel Cron poll. The saved cadence (3, 5, 7 or 14 days) determines when the next single banner may be generated.

## Runtime requirements

- `CRON_SECRET` must be configured in Vercel Production and match the bearer secret Vercel sends to Cron routes.
- `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` must be configured for Workers AI.
- `BLOB_READ_WRITE_TOKEN` must be configured for public image storage.
- Existing V17 article art-direction text providers are reused when available; category/product-specific deterministic scene prompts are the safe fallback.

## Image generation

- Primary: Cloudflare Workers AI `@cf/black-forest-labs/flux-2-klein-4b` in multipart mode at 1536x640 (landscape hero composition).
- Compatibility fallback: the existing `@cf/black-forest-labs/flux-1-schnell` model if the Klein endpoint rejects/does not expose the requested schema.
- Generated images intentionally contain no in-image copy. Any Persian marketing copy should be placed as HTML/UI overlay later, not rasterized into the image.

## Safety and retention

- Existing site-setting key `homeBannerConfig` is extended; no new DB table or destructive migration is required.
- Manual slides are protected. If all 12 slots are occupied by manual slides, AI generation fails safely and asks the admin to free a slot.
- The admin generate endpoint requires admin auth, valid origin/CSRF checks and rate limiting.
- Cron requires `Authorization: Bearer $CRON_SECRET`.
- Daily polling is one route invocation per day; no background loop is used.
- The homepage keeps using the existing HomeBannerCarousel component; AI slides are appended to the same settings config and revalidated.
