import { sql } from "drizzle-orm";
import { getDb } from "./db";

type Row = { count: number; window_start: Date };

/** Current count in the window (0 if the window has expired). */
export async function peekLimit(
  key: string,
  windowSec: number,
): Promise<{ count: number; retryAfterSec: number }> {
  const rows = (await getDb().execute(sql`
    SELECT count, window_start FROM rate_limits
    WHERE key = ${key} AND window_start > now() - make_interval(secs => ${windowSec})
  `)) as unknown as Row[];
  const r = rows[0];
  if (!r) return { count: 0, retryAfterSec: 0 };
  const elapsed = (Date.now() - new Date(r.window_start).getTime()) / 1000;
  return { count: r.count, retryAfterSec: Math.max(1, Math.ceil(windowSec - elapsed)) };
}

/** Adds one hit, starting a new window if the old one expired. Returns the new count. */
export async function hitLimit(key: string, windowSec: number): Promise<number> {
  const rows = (await getDb().execute(sql`
    INSERT INTO rate_limits (key, count, window_start) VALUES (${key}, 1, now())
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limits.window_start <= now() - make_interval(secs => ${windowSec})
                   THEN 1 ELSE rate_limits.count + 1 END,
      window_start = CASE WHEN rate_limits.window_start <= now() - make_interval(secs => ${windowSec})
                   THEN now() ELSE rate_limits.window_start END
    RETURNING count
  `)) as unknown as { count: number }[];
  return rows[0]?.count ?? 1;
}

export async function clearLimit(key: string): Promise<void> {
  await getDb().execute(sql`DELETE FROM rate_limits WHERE key = ${key}`);
}

export const LIMITS = {
  codeAttempt: { max: 10, windowSec: 10 * 60 },
  login: { max: 5, windowSec: 15 * 60 },
  linkBallotsPerIp: { windowSec: 60 * 60 },
} as const;
