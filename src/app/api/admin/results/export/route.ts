import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/admin/auth";
import { audit } from "@/lib/audit";
import { getActiveElection, resultsUnlocked } from "@/lib/election";
import { getResults, resultsCsv } from "@/lib/results";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await adminFromRequest();
  if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const election = await getActiveElection();
  if (!election) return NextResponse.json({ error: "no_election" }, { status: 404 });
  if (!resultsUnlocked(election)) return NextResponse.json({ error: "Results are locked until voting closes." }, { status: 403 });

  const csv = resultsCsv(await getResults(election.id));
  await audit(admin.id, "results.exported");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${election.slug}-results.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
