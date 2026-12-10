import dotenv from 'dotenv';
import postgres from 'postgres';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

dotenv.config({ path: resolve(process.cwd(), '.env.local') });
dotenv.config({ path: resolve(process.cwd(), '.env'), override: false });

const databaseUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DIRECT_URL and DATABASE_URL are missing. No database changes were made.');
  process.exit(2);
}
let endpoint;
try { endpoint = new URL(databaseUrl); }
catch {
  console.error('The configured database URL is invalid. No database changes were made.');
  process.exit(2);
}

const migrationPath = resolve(process.cwd(), 'scripts/migrations/20261210_sms_automation_v1.sql');
const migration = await readFile(migrationPath, 'utf8');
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

const requiredColumns = [
  'id','idempotency_key','event_type','recipient_type','recipient','message_type','message_text',
  'template_id','template_params','source_type','source_id','status','attempts','max_attempts',
  'next_attempt_at','locked_at','provider_message_id','provider_pack_id','provider_cost',
  'delivery_state','delivery_checked_at','last_error','metadata','sent_at','created_at','updated_at',
];
const requiredIndexes = [
  'sms_outbox_status_next_idx','sms_outbox_created_idx','sms_outbox_event_idx',
  'sms_outbox_recipient_idx','sms_outbox_provider_message_idx',
];

try {
  const [base] = await sql`
    SELECT
      to_regclass('public.site_settings') IS NOT NULL AS site_settings_ready,
      to_regclass('public.orders') IS NOT NULL AS orders_ready,
      to_regclass('public.customers') IS NOT NULL AS customers_ready,
      to_regclass('public.products') IS NOT NULL AS products_ready,
      to_regclass('public.support_tickets') IS NOT NULL AS support_tickets_ready
  `;
  if (!base?.site_settings_ready || !base?.orders_ready || !base?.customers_ready || !base?.products_ready || !base?.support_tickets_ready) {
    throw new Error('REQUIRED_STORE_TABLES_MISSING');
  }

  const [orderColumnState] = await sql`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='orders' AND column_name='shipping_tracking_code'
    ) AS shipping_tracking_ready
  `;

  const existingTable = await sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='sms_outbox'
  `;
  const existingColumns = new Set(existingTable.map((row) => row.column_name));
  const tableExists = existingColumns.size > 0;
  if (tableExists && requiredColumns.some((column) => !existingColumns.has(column))) {
    throw new Error('PARTIAL_SMS_OUTBOX_TABLE_FOUND — schema mismatch; no changes were made.');
  }

  const [counts] = await sql`
    SELECT
      (SELECT count(*)::int FROM orders) AS orders_count,
      (SELECT count(*)::int FROM customers) AS customers_count,
      (SELECT count(*)::int FROM products) AS products_count
  `;

  console.log('\nFATEMEH BEAUTY LAND — SMS AUTOMATION V1 DATABASE PREFLIGHT');
  console.log(`Database host: ${endpoint.hostname}`);
  console.log(`Database name: ${decodeURIComponent(endpoint.pathname.replace(/^\//, '')) || '(default)'}`);
  console.log(`Orders unchanged: ${counts.orders_count}`);
  console.log(`Customers unchanged: ${counts.customers_count}`);
  console.log(`Products unchanged: ${counts.products_count}`);

  const indexRows = tableExists ? await sql`
    SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename='sms_outbox'
  ` : [];
  const indexes = new Set(indexRows.map((row) => row.indexname));
  const ready = tableExists && requiredColumns.every((column) => existingColumns.has(column)) && requiredIndexes.every((name) => indexes.has(name)) && Boolean(orderColumnState?.shipping_tracking_ready);

  if (ready) {
    console.log('\nSMS outbox schema is already complete. No database changes were made.');
  } else {
    console.log('\nThis additive migration creates public.sms_outbox, its indexes, and a nullable orders.shipping_tracking_code column.');
    console.log('It does not modify existing order, payment, customer, product, inventory, or OTP values, and does not change environment variables.');
    const rl = createInterface({ input, output });
    let approval;
    try {
      approval = await rl.question('\nConfirm this is the intended FatemehLab database. Type APPLY SMS AUTOMATION V1: ');
    } finally { rl.close(); }
    if (approval.trim() !== 'APPLY SMS AUTOMATION V1') {
      console.log('Cancelled. No database changes were made.');
    } else {
      await sql.begin(async (tx) => {
        await tx.unsafe(migrationBody);
        const rows = await tx`
          SELECT column_name FROM information_schema.columns
          WHERE table_schema='public' AND table_name='sms_outbox'
        `;
        const columns = new Set(rows.map((row) => row.column_name));
        const indexRowsAfter = await tx`
          SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename='sms_outbox'
        `;
        const indexesAfter = new Set(indexRowsAfter.map((row) => row.indexname));
        const [orderColumnAfter] = await tx`
          SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name='shipping_tracking_code') AS ready
        `;
        if (!requiredColumns.every((column) => columns.has(column)) || !requiredIndexes.every((name) => indexesAfter.has(name)) || !orderColumnAfter?.ready) {
          throw new Error('SMS_AUTOMATION_SCHEMA_VERIFICATION_FAILED');
        }
      });
      const [after] = await sql`
        SELECT
          (SELECT count(*)::int FROM orders) AS orders_count,
          (SELECT count(*)::int FROM customers) AS customers_count,
          (SELECT count(*)::int FROM products) AS products_count,
          to_regclass('public.sms_outbox') IS NOT NULL AS sms_table_ready
      `;
      if (!after.sms_table_ready || counts.orders_count !== after.orders_count || counts.customers_count !== after.customers_count || counts.products_count !== after.products_count) {
        throw new Error('UNEXPECTED_EXISTING_DATA_CHANGE');
      }
      console.log('\nSUCCESS — SMS Automation V1 schema applied and verified.');
      console.log(`Existing orders unchanged: ${after.orders_count}`);
      console.log(`Existing customers unchanged: ${after.customers_count}`);
      console.log(`Existing products unchanged: ${after.products_count}`);
    }
  }
} catch (error) {
  console.error('\nSMS automation migration failed. The migration transaction was rolled back when applicable.');
  console.error(error instanceof Error ? error.message : 'Unknown database error');
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 }).catch(() => {});
}
