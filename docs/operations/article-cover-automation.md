# Article cover automation

## What runs

Vercel Cron invokes `GET /api/cron/article-covers` once per day at `04:30 UTC`.
The endpoint requires `Authorization: Bearer <CRON_SECRET>` and processes at most one cover per invocation so the image workflow stays within a conservative 60-second function budget.

## Queue behavior

- Articles in `published` status are prioritized before drafts.
- Articles without a cover are queued after they have a meaningful title and at least 80 characters of text.
- Legacy auto-generated covers from the previous `ai-cover-*` and `article-covers/<timestamp>-<uuid>.jpg` patterns are regenerated in the current brand system.
- User-uploaded/manual covers are never replaced.
- A content hash and source-cover comparison protect against overwriting a newer edit or manual cover.
- Failed jobs retry with increasing delays. After four failed attempts, the job is delayed for 30 days before another controlled retry.
- The queue is idempotent and uses row locking plus an attempt counter to prevent duplicate workers from committing stale results.

## Brand identity

All generated covers share the Fatemeh Beauty Land editorial signature: warm porcelain ivory and powder-blush base, restrained dusty-rose and muted-berry accents, soft warm-neutral upper-left studio daylight, gentle shadows, tactile ceramic/stone and clear-glass materials, premium photoreal still-life photography, intentional asymmetry and clean negative space. The actual hero subject and 1–3 supporting objects are derived from each article's title, summary and body. Palette and art direction stay consistent; subject matter must not be generic or copied between articles.

## Required Production environment variables

- `CRON_SECRET` — a random secret with at least 16 characters, configured in Vercel Production Environment Variables. Do not commit it or share it in chat.
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`
- `BLOB_READ_WRITE_TOKEN`
- Existing text art-direction credentials (`LLM7_API_KEY` and/or Cloudflare credentials) remain optional individually; if both text providers are unavailable, the deterministic article-keyword fallback is used.

After setting `CRON_SECRET` or changing any environment variable, redeploy Production so the function and Cron receive the updated environment.
