-- FATEMEH BEAUTY LAND — checkout shipping and tax snapshots
-- Safe additive migration. Existing orders remain NULL so their historical
-- invoices do not incorrectly claim that shipping was free or tax was zero.

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS shipping_amount INTEGER,
  ADD COLUMN IF NOT EXISTS tax_amount INTEGER,
  ADD COLUMN IF NOT EXISTS tax_rate_basis_points INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_shipping_amount_nonnegative' AND conrelid = 'orders'::regclass) THEN
    ALTER TABLE orders ADD CONSTRAINT orders_shipping_amount_nonnegative
      CHECK (shipping_amount IS NULL OR shipping_amount >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_tax_amount_nonnegative' AND conrelid = 'orders'::regclass) THEN
    ALTER TABLE orders ADD CONSTRAINT orders_tax_amount_nonnegative
      CHECK (tax_amount IS NULL OR tax_amount >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_tax_rate_basis_points_valid' AND conrelid = 'orders'::regclass) THEN
    ALTER TABLE orders ADD CONSTRAINT orders_tax_rate_basis_points_valid
      CHECK (tax_rate_basis_points IS NULL OR tax_rate_basis_points BETWEEN 0 AND 10000);
  END IF;
END $$;
