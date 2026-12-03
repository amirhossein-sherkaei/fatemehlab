-- FBL Product Variants V1
-- Additive migration: preserves existing products and historical order lines.
BEGIN;

ALTER TABLE products ADD COLUMN IF NOT EXISTS has_variants boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  option1_name text NOT NULL DEFAULT 'مدل',
  option1_value text NOT NULL,
  option2_name text NOT NULL DEFAULT '',
  option2_value text NOT NULL DEFAULT '',
  sku text,
  price integer NOT NULL DEFAULT 0,
  compare_at_price integer,
  stock integer NOT NULL DEFAULT 0,
  image text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamp without time zone NOT NULL DEFAULT now(),
  updated_at timestamp without time zone NOT NULL DEFAULT now(),
  CONSTRAINT product_variants_price_nonnegative CHECK (price >= 0),
  CONSTRAINT product_variants_stock_nonnegative CHECK (stock >= 0),
  CONSTRAINT product_variants_compare_price_positive CHECK (compare_at_price IS NULL OR compare_at_price > price)
);

CREATE INDEX IF NOT EXISTS product_variants_product_idx
  ON product_variants(product_id, is_active, sort_order);
CREATE UNIQUE INDEX IF NOT EXISTS product_variants_product_options_unique
  ON product_variants(product_id, option1_value, option2_value);
CREATE UNIQUE INDEX IF NOT EXISTS product_variants_sku_unique
  ON product_variants(sku);

ALTER TABLE order_items ADD COLUMN IF NOT EXISTS product_variant_id uuid;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS variant_label text;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS variant_sku text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'order_items_product_variant_id_fkey'
      AND conrelid = 'order_items'::regclass
  ) THEN
    ALTER TABLE order_items
      ADD CONSTRAINT order_items_product_variant_id_fkey
      FOREIGN KEY (product_variant_id) REFERENCES product_variants(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS order_items_variant_idx ON order_items(product_variant_id);

COMMIT;
