import { execSync } from "node:child_process";
import "dotenv/config";
import postgres from "postgres";
import { E2E_OWNER, e2eDatabaseUrl } from "./e2e-env";

/** Fresh e2e database: create, migrate, wipe, seed (12 categories, 50 codes). */
export default async function globalSetup() {
  const url = e2eDatabaseUrl();
  const root = new URL(url);
  const name = root.pathname.slice(1);
  root.pathname = "/postgres";
  const admin = postgres(root.toString(), { max: 1, onnotice: () => {} });
  const exists = await admin`select 1 from pg_database where datname = ${name}`;
  if (exists.length === 0) await admin.unsafe(`create database "${name}"`);
  await admin.end();

  const env = { ...process.env, DATABASE_URL: url, ADMIN_EMAIL: E2E_OWNER.email, ADMIN_PASSWORD: E2E_OWNER.password };
  execSync("pnpm db:migrate", { env, stdio: "inherit" });
  const db = postgres(url, { max: 1, onnotice: () => {} });
  await db.unsafe(`TRUNCATE votes, ballots, voter_codes, code_batches, tie_resolutions, nominees, categories,
    elections, rate_limits, audit_log, images, admins RESTART IDENTITY CASCADE`);
  await db.end();
  execSync("pnpm db:seed:demo", { env, stdio: "inherit" });
}
