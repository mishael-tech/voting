import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/admin/auth";
import { getActiveElection, votingStatus } from "@/lib/election";
import { getTurnout } from "@/lib/results";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Turnout only (never tallies). Polled every 15s; ETag keeps unchanged replies tiny. */
export async function GET(req: Request) {
  const admin = await adminFromRequest();
  if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const election = await getActiveElection();
  if (!election) return NextResponse.json({ error: "no_election" }, { status: 404 });

  const body = JSON.stringify({ status: votingStatus(election), turnout: await getTurnout(election.id) });
  const etag = `"${createHash("sha1").update(body).digest("base64url")}"`;
  const headers = { ETag: etag, "Cache-Control": "private, no-cache" };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(body, { headers: { ...headers, "Content-Type": "application/json" } });
}
