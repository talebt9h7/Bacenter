import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

/**
 * Supabase's pooler on port 5432 is *session* mode: every open client holds one of only 15 server sessions,
 * so under load new serverless instances waited and timed out ("Connection terminated due to connection
 * timeout"). Port 6543 on the same host is *transaction* mode, which shares server connections between
 * queries; this app uses no session state (no SET, LISTEN, advisory locks or named prepared statements), so
 * it runs there unchanged. Set DATABASE_SESSION_MODE=1 to keep the URL as given.
 */
function poolerUrl(raw: string) {
  if (process.env.DATABASE_SESSION_MODE === '1') return raw;
  try {
    const url = new URL(raw);
    if (url.hostname.endsWith('.pooler.supabase.com') && (url.port === '5432' || url.port === '')) { url.port = '6543'; return url.toString(); }
  } catch { /* not a URL: use as is */ }
  return raw;
}

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool({
    connectionString: poolerUrl(databaseUrl),
    // Transaction mode allows many clients; two per instance lets parallel queries on one page run together.
    max: 2,
    min: 0,
    idleTimeoutMillis: 30_000,
    // The Supabase pooler occasionally takes several seconds to authenticate a new connection.
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

export const db = drizzle(pool);
