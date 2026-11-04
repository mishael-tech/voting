import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { testDatabaseUrl } from "./test-db-url";

/** Creates the test database if needed and applies migrations. */
export default async function setup() {
  let url: string;
  try {
    url = testDatabaseUrl();
  } catch {
    return; // unit tests can run without a database
  }
  const u = new URL(url);
  const dbName = u.pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const root = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  try {
    const exists = await root`select 1 from pg_database where datname = ${dbName}`;
    if (exists.length === 0) await root.unsafe(`create database "${dbName}"`);
  } catch (e) {
    console.warn("Could not create the test database (integration tests will fail):", (e as Error).message);
    await root.end();
    return;
  }
  await root.end();
  const client = postgres(url, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  await client.end();
}
