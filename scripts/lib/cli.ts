// Shared helpers for the command-line scripts: flags, friendly DB errors, remote-DB guard.
import { sql } from "drizzle-orm";
import { getDb } from "../../src/lib/db";

export class CliError extends Error {}

export const args = process.argv.slice(2);
export const hasFlag = (name: string) => args.includes(`--${name}`);
export function flagValue(name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (!v || v.startsWith("--")) throw new CliError(`--${name} needs a value.`);
  return v;
}
export function intFlag(name: string, def: number, min: number, max: number): number {
  const raw = flagValue(name);
  if (raw === undefined) return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw new CliError(`--${name} must be a whole number from ${min} to ${max}.`);
  return n;
}
export function rejectUnknownFlags(known: string[]) {
  const withValues = new Set(known.filter((k) => k.endsWith("=")).map((k) => k.slice(0, -1)));
  const plain = new Set(known.filter((k) => !k.endsWith("=")));
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    const name = a.replace(/^--/, "");
    if (withValues.has(name)) {
      i++;
      continue;
    }
    if (!a.startsWith("--") || !plain.has(name)) {
      throw new CliError(`Unknown option "${a}". Valid options: ${known.map((k) => "--" + k.replace(/=$/, " <value>")).join(", ")}`);
    }
  }
}

function dbUrl(): URL | null {
  try {
    return process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
  } catch {
    return null;
  }
}

export function describeDb(): string {
  const u = dbUrl();
  return u ? `${u.hostname}:${u.port || 5432}${u.pathname}` : "(DATABASE_URL not set)";
}

/** Anything that isn't this machine counts as remote (Neon, Supabase, a server). */
export function isRemoteDb(): boolean {
  const h = dbUrl()?.hostname ?? "";
  return !["localhost", "127.0.0.1", "::1", "[::1]", "host.docker.internal"].includes(h);
}

/** Turns low-level Postgres/network errors into a sentence with the fix. */
export function friendlyDbError(e: unknown): string | null {
  const err = e as { code?: string; message?: string; cause?: unknown; errors?: unknown[] };
  const causes: { code?: string; message?: string }[] = [];
  const walk = (x: unknown, depth = 0) => {
    if (!x || depth > 5) return;
    const y = x as { code?: string; message?: string; cause?: unknown; errors?: unknown[] };
    causes.push(y);
    walk(y.cause, depth + 1);
    y.errors?.forEach((z) => walk(z, depth + 1));
  };
  walk(err);
  const codes = new Set(causes.map((c) => c.code).filter(Boolean));
  const where = describeDb();
  if (!process.env.DATABASE_URL) return "DATABASE_URL isn't set. Copy .env.example to .env and fill it in.";
  if (codes.has("ECONNREFUSED")) {
    return (
      `Can't reach the database at ${where} (connection refused).\n` +
      (isRemoteDb()
        ? "  Check DATABASE_URL and that the database is running."
        : "  The local database isn't running. Start Docker Desktop, wait until it says 'Engine running', then run:\n" +
          "    docker start lm-voting-pg")
    );
  }
  if (codes.has("ENOTFOUND") || codes.has("EAI_AGAIN")) return `Can't find the database host in ${where}. Check DATABASE_URL and your internet connection.`;
  if (codes.has("ETIMEDOUT") || codes.has("CONNECT_TIMEOUT"))
    return `Timed out connecting to ${where}. A sleeping Neon/Supabase database can take a few seconds to wake: try again.`;
  if (codes.has("28P01")) return `The database rejected the username or password in DATABASE_URL (${where}).`;
  if (codes.has("3D000")) return `The database in DATABASE_URL doesn't exist (${where}). Create it, then run: pnpm db:migrate`;
  if (codes.has("42P01") || codes.has("42703"))
    return "The database tables are missing or out of date. Run: pnpm db:migrate";
  return null;
}

/** Fails fast with a clear message before doing any work. */
export async function checkDatabase(): Promise<void> {
  if (!process.env.DATABASE_URL) throw new CliError(friendlyDbError(null)!);
  try {
    await getDb().execute(sql`select 1 from elections limit 1`);
  } catch (e) {
    throw new CliError(friendlyDbError(e) ?? `Database check failed: ${(e as Error).message}`);
  }
}

/** Runs a script body with consistent error output and a clean exit. */
export function run(main: () => Promise<void>) {
  main()
    .catch((e) => {
      const msg = e instanceof CliError ? e.message : friendlyDbError(e);
      if (msg) console.error(`\n✖ ${msg}\n`);
      else console.error(e);
      process.exitCode = 1;
    })
    .finally(async () => {
      try {
        await getDb().$client.end({ timeout: 2 });
      } catch {
        /* never connected */
      }
    });
}
