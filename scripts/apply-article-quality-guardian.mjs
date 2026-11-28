import 'dotenv/config';
import postgres from 'postgres';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is missing. No database changes were made.');
  process.exit(1);
}

let parsed;
try {
  parsed = new URL(databaseUrl);
} catch {
  console.error('DATABASE_URL is not a valid URL. No database changes were made.');
  process.exit(1);
}

const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, '')).split('/')[0] || '(unknown)';
console.log('\nFATEMEH BEAUTY LAND — ARTICLE QUALITY GUARDIAN DATABASE MIGRATION');
console.log(`Database host: ${parsed.hostname}`);
console.log(`Database name: ${databaseName}`);
console.log('This migration creates only the article_quality_checks table and its index.');
console.log('It does not modify article bodies, products, orders, customers, or payment records.');

const rl = createInterface({ input, output });
const answer = await rl.question('\nVerify that this is the intended Production database. Type APPLY-ARTICLE-QUALITY-SCHEMA to continue: ');
rl.close();
if (answer.trim() !== 'APPLY-ARTICLE-QUALITY-SCHEMA') {
  console.log('Cancelled. No database changes were made.');
  process.exit(0);
}

const migration = await readFile(new URL('./migrations/20261127_article_quality_guardian.sql', import.meta.url), 'utf8');
const sql = postgres(databaseUrl, { prepare: false, max: 1, connect_timeout: 10 });
try {
  await sql.begin(async (transaction) => {
    await transaction.unsafe(migration);
  });
  const [result] = await sql`SELECT to_regclass('public.article_quality_checks') AS table_name`;
  if (!result?.table_name) throw new Error('The article_quality_checks table was not found after migration.');
  console.log('\nSUCCESS — article_quality_checks is ready.');
} catch (error) {
  console.error('\nMIGRATION FAILED. The transaction was rolled back.');
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
