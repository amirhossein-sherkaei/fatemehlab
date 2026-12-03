import dotenv from 'dotenv';
import postgres from 'postgres';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

// Prefer a direct connection when the provider exposes one. Secrets are never printed.
dotenv.config({ path: resolve(process.cwd(), '.env.local') });
dotenv.config({ path: resolve(process.cwd(), '.env'), override: false });

const databaseUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DIRECT_URL and DATABASE_URL are missing. No database changes were made.');
  process.exit(2);
}

let endpoint;
try {
  endpoint = new URL(databaseUrl);
} catch {
  console.error('The configured database URL is invalid. No database changes were made.');
  process.exit(2);
}

const migrationPath = resolve(process.cwd(), 'scripts/migrations/20261203_product_variants.sql');
const migration = await readFile(migrationPath, 'utf8');
// The SQL file is also safe to run directly; remove its outer transaction markers
// because this runner wraps the body in postgres.js begin/commit.
const migrationBody = migration
  .replace(/(^|\r?\n)\s*BEGIN\s*;\s*/i, '$1')
  .replace(/\s*COMMIT\s*;\s*$/i, '');
const sql = postgres(databaseUrl, {
  prepare: false,
  max: 1,
  connect_timeout: 15,
  idle_timeout: 5,
  onnotice: () => {},
});

function allTrue(values) {
  return Object.values(values).every(Boolean);
}

try {
  const [base] = await sql`
    SELECT
      to_regclass('public.products') IS NOT NULL AS products_ready,
      to_regclass('public.order_items') IS NOT NULL AS order_items_ready,
      to_regclass('public.orders') IS NOT NULL AS orders_ready,
      to_regclass('public.product_variants') IS NOT NULL AS variants_table_exists
  `;
  if (!base?.products_ready || !base?.order_items_ready || !base?.orders_ready) {
    throw new Error('REQUIRED_STORE_TABLES_MISSING');
  }

  const [before] = await sql`
    SELECT
      (SELECT count(*)::int FROM products) AS products_count,
      (SELECT count(*)::int FROM orders) AS orders_count,
      (SELECT count(*)::int FROM order_items) AS order_items_count
  `;

  const [columns] = await sql`
    SELECT
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name='has_variants') AS products_has_variants,
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='order_items' AND column_name='product_variant_id') AS order_items_variant_id,
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='order_items' AND column_name='variant_label') AS order_items_variant_label,
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='order_items' AND column_name='variant_sku') AS order_items_variant_sku
  `;

  let variantColumns = {};
  if (base.variants_table_exists) {
    const rows = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema='public' AND table_name='product_variants'
    `;
    const present = new Set(rows.map((row) => row.column_name));
    variantColumns = Object.fromEntries([
      'id','product_id','option1_name','option1_value','option2_name','option2_value',
      'sku','price','compare_at_price','stock','image','is_active','sort_order','created_at','updated_at',
    ].map((column) => [column, present.has(column)]));
  }

  const [indexes] = await sql`
    SELECT
      to_regclass('public.product_variants_product_idx') IS NOT NULL AS product_idx,
      to_regclass('public.product_variants_product_options_unique') IS NOT NULL AS options_unique,
      to_regclass('public.product_variants_sku_unique') IS NOT NULL AS sku_unique,
      to_regclass('public.order_items_variant_idx') IS NOT NULL AS order_items_variant_idx
  `;
  const [foreignKey] = await sql`
    SELECT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname='order_items_product_variant_id_fkey'
        AND conrelid='public.order_items'::regclass
        AND contype='f'
    ) AS exists
  `;

  const variantSchemaReady = base.variants_table_exists
    && allTrue(variantColumns)
    && allTrue(columns)
    && allTrue(indexes)
    && Boolean(foreignKey?.exists);

  console.log('\nFATEMEH BEAUTY LAND — PRODUCT VARIANTS V1 DATABASE PREFLIGHT');
  console.log(`Database host: ${endpoint.hostname}`);
  console.log(`Database name: ${decodeURIComponent(endpoint.pathname.replace(/^\//, '')) || '(default)'}`);
  console.log(`Products: ${before.products_count}`);
  console.log(`Orders: ${before.orders_count}`);
  console.log(`Order items: ${before.order_items_count}`);

  if (variantSchemaReady) {
    console.log('\nProduct variants schema is already complete. No database changes were made.');
    process.exitCode = 0;
  } else {
    if (base.variants_table_exists && !allTrue(variantColumns)) {
      throw new Error('PARTIAL_PRODUCT_VARIANTS_TABLE_FOUND');
    }

    console.log('\nThis is an additive migration. It adds has_variants, creates product_variants, and adds nullable variant snapshot fields to order_items.');
    console.log('It does not change product prices/stocks, existing order totals, payment records, customers, or existing order-item values.');
    const rl = createInterface({ input, output });
    let approval;
    try {
      approval = await rl.question('\nConfirm this is the intended FatemehLab database. Type APPLY PRODUCT VARIANTS V1: ');
    } finally {
      rl.close();
    }

    if (approval.trim() !== 'APPLY PRODUCT VARIANTS V1') {
      console.log('Cancelled. No database changes were made.');
    } else {
      await sql.begin(async (tx) => {
        await tx.unsafe(migrationBody);
        const [verified] = await tx`
          SELECT
            to_regclass('public.product_variants') IS NOT NULL AS variants_table,
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name='has_variants') AS has_variants,
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='order_items' AND column_name='product_variant_id') AS variant_id,
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='order_items' AND column_name='variant_label') AS variant_label,
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='order_items' AND column_name='variant_sku') AS variant_sku,
            EXISTS (SELECT 1 FROM pg_constraint WHERE conname='order_items_product_variant_id_fkey' AND conrelid='public.order_items'::regclass AND contype='f') AS variant_fk,
            to_regclass('public.product_variants_product_idx') IS NOT NULL AS product_idx,
            to_regclass('public.product_variants_product_options_unique') IS NOT NULL AS options_idx,
            to_regclass('public.product_variants_sku_unique') IS NOT NULL AS sku_idx,
            to_regclass('public.order_items_variant_idx') IS NOT NULL AS order_variant_idx
        `;
        if (!allTrue(verified)) throw new Error('PRODUCT_VARIANTS_MIGRATION_VERIFICATION_FAILED');
      });

      const [after] = await sql`
        SELECT
          (SELECT count(*)::int FROM products) AS products_count,
          (SELECT count(*)::int FROM orders) AS orders_count,
          (SELECT count(*)::int FROM order_items) AS order_items_count
      `;
      if (before.products_count !== after.products_count
        || before.orders_count !== after.orders_count
        || before.order_items_count !== after.order_items_count) {
        throw new Error('UNEXPECTED_EXISTING_ROW_COUNT_CHANGE');
      }

      console.log('\nSUCCESS — Product Variants V1 schema applied and verified.');
      console.log(`Products unchanged: ${after.products_count}`);
      console.log(`Orders unchanged: ${after.orders_count}`);
      console.log(`Order items unchanged: ${after.order_items_count}`);
    }
  }
} catch (error) {
  console.error('\nProduct variants migration failed. The migration transaction was rolled back when applicable.');
  console.error(error instanceof Error ? error.message : 'Unknown database error');
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 }).catch(() => {});
}
