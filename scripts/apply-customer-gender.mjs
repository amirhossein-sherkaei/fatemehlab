import dotenv from 'dotenv';
import postgres from 'postgres';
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
try {
  endpoint = new URL(databaseUrl);
} catch {
  console.error('The configured database URL is invalid.');
  process.exit(2);
}

const sql = postgres(databaseUrl, {
  prepare: false,
  max: 1,
  connect_timeout: 15,
  idle_timeout: 5,
  onnotice: () => {},
});

try {
  const [base] = await sql`
    SELECT to_regclass('public.customers') IS NOT NULL AS ready
  `;
  if (!base?.ready) throw new Error('CUSTOMERS_TABLE_NOT_FOUND');

  const [before] = await sql`
    SELECT
      count(*)::int AS customers_count,
      count(*) FILTER (WHERE avatar IS NOT NULL)::int AS avatars_count
    FROM public.customers
  `;

  const [state] = await sql`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema='public'
        AND table_name='customers'
        AND column_name='gender'
    ) AS ready
  `;

  console.log('\nCUSTOMER GENDER AVATAR V1');
  console.log(`Database host: ${endpoint.hostname}`);
  console.log(`Database name: ${decodeURIComponent(endpoint.pathname.replace(/^\//, ''))}`);
  console.log(`Customers: ${before.customers_count}`);
  console.log(`Uploaded avatars: ${before.avatars_count}`);

  if (state?.ready) {
    console.log('\nThe gender column already exists. No database changes were made.');
  } else {
    console.log('\nThis adds exactly one nullable column: public.customers.gender.');
    console.log('Existing customer rows and uploaded avatar URLs are not changed.');
    console.log('Orders, payments, products and inventory are not changed.');

    const rl = createInterface({ input, output });
    let approval;
    try {
      approval = await rl.question(
        '\nConfirm this is the database used by the Vercel Preview deployment. Type APPLY CUSTOMER GENDER AVATAR V1: '
      );
    } finally {
      rl.close();
    }

    if (approval.trim() !== 'APPLY CUSTOMER GENDER AVATAR V1') {
      console.log('Cancelled. No database changes were made.');
      process.exitCode = 3;
    } else {
      await sql.begin(async (tx) => {
        await tx`ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS gender text`;

        const [verified] = await tx`
          SELECT EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema='public'
              AND table_name='customers'
              AND column_name='gender'
          ) AS ready
        `;

        if (!verified?.ready) throw new Error('MIGRATION_VERIFICATION_FAILED');
      });

      const [after] = await sql`
        SELECT
          count(*)::int AS customers_count,
          count(*) FILTER (WHERE avatar IS NOT NULL)::int AS avatars_count
        FROM public.customers
      `;

      if (
        before.customers_count !== after.customers_count ||
        before.avatars_count !== after.avatars_count
      ) {
        throw new Error('UNEXPECTED_EXISTING_DATA_CHANGE');
      }

      console.log('\nSUCCESS — gender column created and verified.');
      console.log(`Customers unchanged: ${after.customers_count}`);
      console.log(`Uploaded avatars unchanged: ${after.avatars_count}`);
    }
  }
} catch (error) {
  console.error('\nMigration failed.');
  console.error(error instanceof Error ? error.message : 'Unknown database error');
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 }).catch(() => {});
}