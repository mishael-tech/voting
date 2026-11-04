import { and, asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import QRCode from "qrcode";
import { requireAdmin } from "@/lib/admin/auth";
import { codeLink, formatCode } from "@/lib/code-format";
import { getDb, schema } from "@/lib/db";
import { getActiveElection } from "@/lib/election";
import { env } from "@/lib/env";
import { formatWAT } from "@/lib/time";
import { uuid } from "@/lib/validation";
import { PrintButton } from "./PrintButton";

export const metadata: Metadata = { title: "Print code slips" };
export const dynamic = "force-dynamic";

const PER_PAGE = 21; // 3 × 7 on A4

export default async function PrintPage({ searchParams }: { searchParams: Promise<{ batch?: string; all?: string }> }) {
  await requireAdmin();
  const election = await getActiveElection();
  const { batch, all } = await searchParams;
  if (!election || !batch || !uuid.safeParse(batch).success) return <p className="p-6">Choose a batch to print.</p>;

  const [b] = await getDb()
    .select()
    .from(schema.codeBatches)
    .where(and(eq(schema.codeBatches.id, batch), eq(schema.codeBatches.electionId, election.id)));
  if (!b) return <p className="p-6">Batch not found.</p>;

  const where = [eq(schema.voterCodes.batchId, batch)];
  if (!all) where.push(eq(schema.voterCodes.status, "unused"));
  const codes = await getDb()
    .select({ code: schema.voterCodes.code })
    .from(schema.voterCodes)
    .where(and(...where))
    .orderBy(asc(schema.voterCodes.code));

  const base = env.appUrl();
  const host = base.replace(/^https?:\/\//, "");
  const slips = await Promise.all(
    codes.map(async ({ code }) => ({
      code,
      svg: await QRCode.toString(codeLink(base, code), { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }),
    })),
  );
  const pages: (typeof slips)[] = [];
  for (let i = 0; i < slips.length; i += PER_PAGE) pages.push(slips.slice(i, i + PER_PAGE));

  return (
    <div className="print-root">
      <style>{`
        @page { size: A4; margin: 8mm; }
        .print-root { background: #fff; color: #000; }
        .sheet { width: 194mm; height: 281mm; display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(7, 1fr); margin: 0 auto 10mm; break-after: page; }
        .sheet:last-child { break-after: auto; }
        .slip { border: 0.3mm dashed #888; padding: 2.5mm 3mm; display: grid; grid-template-columns: 22mm 1fr; gap: 2.5mm; align-items: center; overflow: hidden; }
        .slip svg { width: 22mm; height: 22mm; display: block; }
        .slip .prog { font-size: 7.5pt; font-weight: 800; line-height: 1.1; }
        .slip .code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 13pt; font-weight: 800; letter-spacing: 0.04em; margin: 1mm 0; white-space: nowrap; }
        .slip .ins, .slip .due { font-size: 6.5pt; line-height: 1.2; }
        @media screen { .print-root { padding: 16px 0; background: #e5e5e5; } .sheet { background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,.15); padding: 0; } }
        @media print { .no-print { display: none !important; } }
      `}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[194mm] flex-wrap items-center justify-between gap-3 px-4 text-black">
        <div>
          <h1 className="text-lg font-extrabold">{b.label}</h1>
          <p className="text-sm">
            {slips.length} {all ? "" : "unused "}codes · {pages.length} page{pages.length === 1 ? "" : "s"} · QR links point to{" "}
            <strong>{host}</strong>
          </p>
        </div>
        <PrintButton />
      </div>
      {pages.map((p, i) => (
        <section key={i} className="sheet" aria-label={`Page ${i + 1}`}>
          {p.map((s) => (
            <div key={s.code} className="slip">
              <div dangerouslySetInnerHTML={{ __html: s.svg }} />
              <div>
                <div className="prog">{election.title}</div>
                <div className="code">{formatCode(s.code)}</div>
                <div className="ins">Scan or visit {host}/vote</div>
                <div className="due">Vote by {formatWAT(election.closesAt)}</div>
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
