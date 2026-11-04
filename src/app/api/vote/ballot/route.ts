import { NextResponse } from "next/server";
import { getActiveElection, getBallot, publicElection } from "@/lib/election";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public ballot (categories + nominees). Cacheable for 60s at the edge. */
export async function GET() {
  const election = await getActiveElection();
  if (!election) return NextResponse.json({ error: "no_election" }, { status: 404 });
  const categories = await getBallot(election.id);
  const e = publicElection(election);
  return NextResponse.json(
    {
      election: { id: e.id, title: e.title, allowSkip: e.allowSkip, shuffleNominees: e.shuffleNominees, closesAt: e.closesAt },
      categories,
    },
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=60" } },
  );
}
