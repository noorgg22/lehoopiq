/**
 * Applies supabase/migrations/*.sql in order, once each, and records what ran.
 *   DATABASE_URL=... node scripts/pipeline/migrate.mjs
 */
import { readdir, readFile } from 'node:fs/promises';
import postgres from 'postgres';

const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL;
if (!url) throw new Error('Set DATABASE_URL (or POSTGRES_URL).');
const local = /localhost|127\.0\.0\.1/.test(url);
const sql = postgres(url, { ssl: local ? false : 'require', max: 1, onnotice: () => {}, prepare: false });
const dir = new URL('../../supabase/migrations/', import.meta.url);

try {
  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const done = new Set((await sql`select name from schema_migrations`).map(r => r.name));
  for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    const text = await readFile(new URL(file, dir), 'utf8');
    await sql.begin(async tx => {
      await tx.unsafe(text);
      await tx`insert into schema_migrations (name) values (${file})`;
    });
    console.log(`Applied ${file}`);
  }
  console.log('Database is up to date.');
} finally {
  await sql.end();
}
