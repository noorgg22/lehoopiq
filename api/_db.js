import postgres from 'postgres';

/**
 * Shared database connection for API routes. Reused across requests in the
 * same function instance. Returns null when no database is configured, so
 * routes can fall back to reading ESPN directly.
 */
let sql;
export function db() {
  if (sql !== undefined) return sql;
  const url = process.env.POSTGRES_URL ?? process.env.DATABASE_URL;
  if (!url) { sql = null; return sql; }
  const local = /localhost|127\.0\.0\.1/.test(url);
  // Supabase's pooled connection (POSTGRES_URL) needs prepare: false.
  sql = postgres(url, { ssl: local ? false : 'require', max: 3, idle_timeout: 20, prepare: false, onnotice: () => {} });
  return sql;
}
