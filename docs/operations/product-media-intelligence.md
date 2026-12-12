# Product Media Intelligence

The product detail route remains the single shared renderer for every product (`/products/[slug]`). The product-media utility consolidates the cover image, gallery references and active variant images, removes duplicate URLs for display, rejects unsafe URL schemes, and selects a safe fallback cover when `mainImage` is empty.

New products automatically use the same renderer as soon as the existing product form saves their `mainImage`, `gallery`, and variant images. There is no per-product page, mapping table, database migration, upload rewrite, or manual theme assignment.

The admin route `/admin/media` reads the current product and active-variant references. Its browser scan checks image loadability only when an administrator explicitly starts it, with five concurrent requests and a ten-second per-image timeout. It does not mutate product rows, delete Blob objects, replace image URLs, or guess which unassigned image belongs to which product.

The API is protected by `verifyAdmin()` and returns `Cache-Control: private, no-store`. No environment variables or storage permissions are required.
