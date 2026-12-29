-- TorobPay requires the checkout province as part of its payment-token request.
-- Nullable for historical orders; new checkout submissions validate and persist it.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS province text;
