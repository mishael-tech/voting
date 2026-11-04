import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getActiveElection } from "@/lib/election";
import { clientIp, hashIp } from "@/lib/ip";
import { hitLimit, LIMITS, peekLimit } from "@/lib/rate-limit";
import { submitSchema } from "@/lib/validation";
import { readVoteSession, VOTE_COOKIE } from "@/lib/vote/session";
import { submitBallot, validatePicks } from "@/lib/vote/submit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const session = await readVoteSession();
  if (!session) return json({ ok: false, error: "no_session" }, 401);

  const parsed = submitSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return json({ ok: false, error: "invalid_ballot", message: parsed.error.issues[0]?.message }, 400);
  }

  // Admin preview: validate like a real ballot, but never write anything.
  if (session.p) {
    const election = await getActiveElection();
    if (!election || election.id !== session.e) return json({ ok: false, error: "no_election" }, 404);
    const invalid = await validatePicks(election.id, election.allowSkip, parsed.data.picks);
    if (invalid && !invalid.ok) return json({ ok: false, error: invalid.error, message: invalid.message }, invalid.httpStatus);
    return json({ ok: true, preview: true });
  }

  let ipKey: string | null = null;
  let ipCap = 0;
  if (session.d) {
    const election = await getActiveElection();
    ipCap = election?.linkMaxBallotsPerIpPerHour ?? 0;
    if (ipCap > 0) {
      ipKey = `link_ballot:${hashIp(clientIp(req.headers))}`;
      const { count } = await peekLimit(ipKey, LIMITS.linkBallotsPerIp.windowSec);
      if (count >= ipCap) return json({ ok: false, error: "rate_limited" }, 429);
    }
  }

  const identity = session.c
    ? ({ mode: "code", codeId: session.c } as const)
    : session.d
      ? ({ mode: "link", deviceToken: session.d } as const)
      : null;
  if (!identity) return json({ ok: false, error: "no_session" }, 401);

  const result = await submitBallot(session.e, identity, parsed.data);
  if (!result.ok) {
    // A burnt code or device can never vote again, so drop the session.
    if (["code_used", "code_void", "device_used"].includes(result.error)) (await cookies()).delete(VOTE_COOKIE);
    const { httpStatus, ...body } = result;
    return json(body, httpStatus);
  }

  if (ipKey && !result.replay) await hitLimit(ipKey, LIMITS.linkBallotsPerIp.windowSec);
  (await cookies()).delete(VOTE_COOKIE);
  return json({ ok: true });
}
