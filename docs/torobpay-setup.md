# TorobPay CPG integration

## Required database migration

Apply `scripts/migrations/20261229_torobpay_order_province.sql` to the production database **before deploying this code**. It adds a nullable `orders.province` snapshot so historical orders remain valid. New checkout submissions require a province and save it with the order.

## Server environment

The existing Vercel variables are used by the integration:

- `TOROBPAY_CLIENT_ID`
- `TOROBPAY_CLIENT_SECRET`
- `TOROBPAY_USERNAME`
- `TOROBPAY_PASSWORD`
- `TOROBPAY_BASE_URL` (must be exactly `https://cpg.torobpay.com`)

Optional: `TOROBPAY_DEFAULT_CATEGORY` sets the category string sent for every cart item; its fallback is `other`. The available CPG material requires `category` to be a string but does not publish a closed enum. A third-party TorobPay helper also documents `other` as its default. The integration therefore uses the configurable category code rather than guessing from local category names or slugs.

## Payment flow

Checkout calls the CPG eligibility endpoint for the exact order amount. When eligible, the customer may select TorobPay. The request creates and persists a payment attempt before redirecting the customer. The callback is POST-only and expects `transactionId`, `state`, and `amount` as form fields.

For a successful callback, the server checks the provider status and stored amount/transaction ID, runs Verify when needed, runs Settle, and only finalizes the local order after the status endpoint reports `SETTLE` for the same transaction and amount. Repeated callbacks can recover when a prior Verify/Settle completed but local finalization did not.

For a failed callback, local stock, coupons, points, and the payment authority are released only after the provider status endpoint reports `REVERT` for the exact transaction ID and amount. If a callback says `FAILED` but the provider reports a matching `SETTLE`, the authoritative settled status is used and local finalization continues. Unknown outcomes keep the order reserved to prevent duplicate payments.

All order and CPG amounts are sent in rial. The implementation does not multiply stored amounts by ten.

## Deployment order

1. Apply the province SQL migration.
2. Install/commit the source changes.
3. Deploy from the intended branch.
4. Test with an eligible amount and a real CPG merchant account before enabling customer traffic.

The installer does not run SQL, commit, push, or deploy automatically.
