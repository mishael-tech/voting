import { and, asc, eq, type SQL } from "drizzle-orm";
import { NextResponse } from "next/server";
import { adminFromRequest } from "@/lib/admin/auth";
import { audit } from "@/lib/audit";
import { codeLink, formatCode } from "@/lib/code-format";
import { getDb, schema } from "@/lib/db";
import { getActiveElection } from "@/lib/election";
import { env } from "@/lib/env";
import { uuid } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const admin = await adminFromRequest();
  if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const election = await getActiveElection();
  if (!election) return NextResponse.json({ error: "no_election" }, { status: 404 });

  const batch = new URL(req.url).searchParams.get("batch");
  const where: SQL[] = [eq(schema.voterCodes.electionId, election.id)];
  if (batch) {
    if (!uuid.safeParse(batch).success) return NextResponse.json({ error: "bad_batch" }, { status: 400 });
    where.push(eq(schema.voterCodes.batchId, batch));
  }
  const rows = await getDb()
    .select({ code: schema.voterCodes.code, status: schema.voterCodes.status, batch: schema.codeBatches.label })
    .from(schema.voterCodes)
    .innerJoin(schema.codeBatches, eq(schema.codeBatches.id, schema.voterCodes.batchId))
    .where(and(...where))
    .orderBy(asc(schema.codeBatches.createdAt), asc(schema.voterCodes.code));

  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const base = env.appUrl();
  const csv =
    "code,display,link,status,batch\n" +
    rows.map((r) => [r.code, formatCode(r.code), codeLink(base, r.code), r.status, esc(r.batch)].join(",")).join("\n") +
    "\n";
  await audit(admin.id, "codes.exported", { format: "csv", batchId: batch, count: rows.length });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="codes${batch ? "-" + batch.slice(0, 8) : ""}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
