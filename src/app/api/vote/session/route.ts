import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin/auth";
import { normalizeCode } from "@/lib/code-format";
import { getDb, schema } from "@/lib/db";
import { getActiveElection, previewTokenMatches, votingStatus } from "@/lib/election";
import { clientIp, hashIp } from "@/lib/ip";
import { hitLimit, LIMITS, peekLimit } from "@/lib/rate-limit";
import { sessionRequestSchema } from "@/lib/validation";
import {
  DEVICE_COOKIE,
  deviceCookieOptions,
  draftKeyFor,
  signVoteSession,
  VOTE_COOKIE,
  voteCookieOptions,
} from "@/lib/vote/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (error: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error, ...extra }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Starts a voting session.
 * Code mode: validates the code (does NOT consume it). Link mode: issues a device token.
 */
export async function POST(req: Request) {
  const body = sessionRequestSchema.safeParse(await req.json().catch(() => ({})));
  if (!body.success) return err("bad_request", 400);

  const election = await getActiveElection();
  if (!election) return err("no_election", 404);
  const jar = await cookies();

  // Preview: a sandbox session that never writes votes. Allowed for a signed-in admin,
  // or for anyone holding the election's shareable preview link.
  if (body.data.preview) {
    const viaLink = previewTokenMatches(election, body.data.previewToken);
    if (!viaLink && !(await getAdmin())) {
      if (body.data.previewToken) {
        // Count wrong link tokens like wrong codes, so links can't be guessed.
        const key = `code_attempt:${hashIp(clientIp(req.headers))}`;
        const { count } = await peekLimit(key, LIMITS.codeAttempt.windowSec);
        if (count >= LIMITS.codeAttempt.max) return err("rate_limited", 429);
        await hitLimit(key, LIMITS.codeAttempt.windowSec);
      }
      return err("preview_unavailable", 403);
    }
    const s = { e: election.id, p: 1 as const };
    const token = await signVoteSession(s);
    jar.set(VOTE_COOKIE, token, voteCookieOptions());
    return NextResponse.json({ ok: true, draftKey: draftKeyFor({ ...s, s: "" }), preview: true });
  }

  const status = votingStatus(election);
  if (status !== "open") return err(status, 403);

  if (election.accessMode === "link") {
    const existing = jar.get(DEVICE_COOKIE)?.value ?? body.data.deviceToken;
    const deviceToken = existing && /^[0-9a-f-]{36}$/i.test(existing) ? existing : randomUUID();
    const voted = await getDb()
      .select({ id: schema.ballots.id })
      .from(schema.ballots)
      .where(and(eq(schema.ballots.electionId, election.id), eq(schema.ballots.deviceToken, deviceToken)));
    jar.set(DEVICE_COOKIE, deviceToken, deviceCookieOptions());
    if (voted.length > 0) return err("device_used", 409, { deviceToken });
    const s = { e: election.id, d: deviceToken };
    jar.set(VOTE_COOKIE, await signVoteSession(s), voteCookieOptions());
    return NextResponse.json({ ok: true, deviceToken, draftKey: draftKeyFor({ ...s, s: "" }) });
  }

  // Code mode. Rate limit failed attempts per hashed IP (raw IPs are never stored).
  const key = `code_attempt:${hashIp(clientIp(req.headers))}`;
  const { count, retryAfterSec } = await peekLimit(key, LIMITS.codeAttempt.windowSec);
  if (count >= LIMITS.codeAttempt.max) return err("rate_limited", 429, { retryAfterSec });

  const code = normalizeCode(body.data.code ?? "", election.codePrefix);
  const [row] = code
    ? await getDb()
        .select({ id: schema.voterCodes.id, status: schema.voterCodes.status })
        .from(schema.voterCodes)
        .where(and(eq(schema.voterCodes.electionId, election.id), eq(schema.voterCodes.code, code)))
    : [];

  if (!row || row.status !== "unused") {
    await hitLimit(key, LIMITS.codeAttempt.windowSec);
    if (!row) return err("not_found", 404);
    return row.status === "used" ? err("used", 409) : err("void", 410);
  }

  const s = { e: election.id, c: row.id };
  jar.set(VOTE_COOKIE, await signVoteSession(s), voteCookieOptions());
  return NextResponse.json({ ok: true, draftKey: draftKeyFor({ ...s, s: "" }) });
}
