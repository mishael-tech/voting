import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type DB = PostgresJsDatabase<typeof schema> & { $client: postgres.Sql };

const globalForDb = globalThis as unknown as { __lmDb?: DB };

function create(): DB {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, {
    // Poolers (Neon pooled / Supabase transaction mode) don't keep prepared statements.
    prepare: false,
    max: Number(process.env.DB_POOL_MAX ?? (process.env.NODE_ENV === "production" ? 3 : 10)),
    idle_timeout: 20,
    connect_timeout: 15,
    onnotice: () => {},
  });
  return drizzle(client, { schema }) as DB;
}

/** Lazily created so that `next build` works without a database. */
export function getDb(): DB {
  if (!globalForDb.__lmDb) globalForDb.__lmDb = create();
  return globalForDb.__lmDb;
}

export { schema };
