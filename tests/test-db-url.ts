/** TEST_DATABASE_URL, or DATABASE_URL with the database name swapped for "<name>_test". */
export function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error("Set TEST_DATABASE_URL or DATABASE_URL to run tests.");
  const u = new URL(base);
  const name = u.pathname.replace(/^\//, "") || "postgres";
  u.pathname = `/${name.endsWith("_test") ? name : `${name}_test`}`;
  return u.toString();
}
