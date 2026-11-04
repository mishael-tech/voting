import { and, count, desc, eq, ilike, type SQL } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Badge, buttonClass, Card } from "@/components/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { formatCode } from "@/lib/code-format";
import { getDb, schema } from "@/lib/db";
import { getActiveElection } from "@/lib/election";
import { codeStats } from "@/lib/results";
import { formatWAT } from "@/lib/time";
import { BatchActions, CodeTable, GenerateForm } from "./CodesClient";

export const metadata: Metadata = { title: "Codes" };

const PAGE_SIZE = 50;

export default async function CodesPage({
  searchParams,
}: {
  searchParams: Promise<{ batch?: string; status?: string; q?: string; page?: string }>;
}) {
  await requireAdmin();
  const election = await getActiveElection();
  if (!election) return <Card>Create the election from the Overview tab first.</Card>;
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const batches = await codeStats(election.id);

  const where: SQL[] = [eq(schema.voterCodes.electionId, election.id)];
  if (sp.batch && batches.some((b) => b.id === sp.batch)) where.push(eq(schema.voterCodes.batchId, sp.batch));
  if (sp.status === "unused" || sp.status === "used" || sp.status === "void") where.push(eq(schema.voterCodes.status, sp.status));
  const q = (sp.q ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  if (q) where.push(ilike(schema.voterCodes.code, `%${q}%`));

  const db = getDb();
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: schema.voterCodes.id,
        code: schema.voterCodes.code,
        status: schema.voterCodes.status,
        batchId: schema.voterCodes.batchId,
      })
      .from(schema.voterCodes)
      .where(and(...where))
      .orderBy(desc(schema.voterCodes.createdAt), schema.voterCodes.code)
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(schema.voterCodes).where(and(...where)),
  ]);
  const batchLabel = new Map(batches.map((b) => [b.id, b.label]));
  const pages = Math.max(1, Math.ceil((total?.n ?? 0) / PAGE_SIZE));
  const qs = (p: number) => {
    const u = new URLSearchParams();
    if (sp.batch) u.set("batch", sp.batch);
    if (sp.status) u.set("status", sp.status);
    if (sp.q) u.set("q", sp.q);
    u.set("page", String(p));
    return `?${u}`;
  };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Voting codes</h1>
      {election.accessMode === "link" && (
        <Alert tone="warning">Voting is in open-link mode, so codes aren&apos;t needed right now.</Alert>
      )}
      <GenerateForm prefix={election.codePrefix} />

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold">Batches</h2>
        {batches.length === 0 && <p className="text-muted">No codes yet.</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          {batches.map((b) => (
            <Card key={b.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate font-bold">{b.label}</h3>
                  <p className="text-xs text-muted">{formatWAT(b.created_at)}</p>
                </div>
                <Badge>{b.total} codes</Badge>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-lg bg-surface-2 p-2">
                  <dt className="text-xs text-muted">Unused</dt>
                  <dd className="font-extrabold tabular-nums">{b.unused}</dd>
                </div>
                <div className="rounded-lg bg-surface-2 p-2">
                  <dt className="text-xs text-muted">Used</dt>
                  <dd className="font-extrabold tabular-nums">{b.used}</dd>
                </div>
                <div className="rounded-lg bg-surface-2 p-2">
                  <dt className="text-xs text-muted">Void</dt>
                  <dd className="font-extrabold tabular-nums">{b.void}</dd>
                </div>
              </dl>
              <BatchActions batchId={b.id} label={b.label} unused={b.unused} />
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold">All codes</h2>
        <form className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]" role="search">
          <input
            name="q"
            defaultValue={sp.q ?? ""}
            placeholder="Search code"
            aria-label="Search code"
            className="min-h-11 rounded-xl border border-line bg-surface px-3 font-mono uppercase"
            autoCapitalize="characters"
          />
          <select name="batch" defaultValue={sp.batch ?? ""} aria-label="Batch" className="min-h-11 rounded-xl border border-line bg-surface px-3">
            <option value="">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
          <select name="status" defaultValue={sp.status ?? ""} aria-label="Status" className="min-h-11 rounded-xl border border-line bg-surface px-3">
            <option value="">Any status</option>
            <option value="unused">Unused</option>
            <option value="used">Used</option>
            <option value="void">Void</option>
          </select>
          <button className={buttonClass("secondary")}>Filter</button>
        </form>
        <CodeTable
          rows={rows.map((r) => ({ ...r, display: formatCode(r.code), batch: batchLabel.get(r.batchId) ?? "" }))}
        />
        <nav className="flex items-center justify-between text-sm" aria-label="Pagination">
          <span className="text-muted">
            {total?.n ?? 0} codes · page {page} of {pages}
          </span>
          <span className="flex gap-2">
            {page > 1 && (
              <Link className={buttonClass("secondary", "sm")} href={qs(page - 1)}>
                Previous
              </Link>
            )}
            {page < pages && (
              <Link className={buttonClass("secondary", "sm")} href={qs(page + 1)}>
                Next
              </Link>
            )}
          </span>
        </nav>
      </section>
    </div>
  );
}
