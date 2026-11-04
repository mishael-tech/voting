import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Avatar, Badge, buttonClass, Card } from "@/components/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { audit } from "@/lib/audit";
import { getActiveElection, resultsUnlocked, votingStatus } from "@/lib/election";
import { getResults, getTurnout } from "@/lib/results";
import { formatWAT } from "@/lib/time";
import { TieResolver } from "./TieResolver";

export const metadata: Metadata = { title: "Results" };
export const dynamic = "force-dynamic";

export default async function ResultsPage() {
  const me = await requireAdmin();
  const election = await getActiveElection();
  if (!election) return <Card>Create the election from the Overview tab first.</Card>;

  if (!resultsUnlocked(election)) {
    const t = await getTurnout(election.id);
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-extrabold">Results</h1>
        <Card className="space-y-2 text-center">
          <Icon name="lock" className="mx-auto h-10 w-10 text-muted" />
          <h2 className="text-lg font-extrabold">Tallies are locked until voting closes</h2>
          <p className="text-muted">
            {votingStatus(election) === "unscheduled"
              ? "Set a closing time in Settings."
              : `Voting closes ${formatWAT(election.closesAt)}. You can also close it early from the Overview tab.`}
          </p>
          <p className="pt-2 text-sm">
            So far: <strong>{t.ballots}</strong> ballots
            {election.accessMode === "code" && (
              <>
                {" "}
                · <strong>{t.codesUsed}</strong> of {t.codesIssued} codes used
              </>
            )}
          </p>
        </Card>
      </div>
    );
  }

  const [results, turnout] = await Promise.all([getResults(election.id), getTurnout(election.id)]);
  await audit(me.id, "results.viewed");
  const unresolved = results.filter((r) => r.isTie && !r.winnerId).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold">Results</h1>
          <p className="text-sm text-muted">
            {turnout.ballots} ballots · closed {formatWAT(election.closesAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/api/admin/results/export" className={buttonClass("secondary", "sm")}>
            <Icon name="download" /> Export CSV
          </a>
          <Link href="/admin/vote/reveal" className={buttonClass("wine", "sm")}>
            <Icon name="monitor" /> Reveal screen
          </Link>
        </div>
      </div>
      {unresolved > 0 && (
        <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm font-semibold text-warning" role="status">
          {unresolved} categor{unresolved === 1 ? "y has a tie" : "ies have ties"} to resolve before the reveal.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {results.map((r) => (
          <Card key={r.categoryId} className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-extrabold">{r.title}</h2>
              <div className="flex shrink-0 gap-1">
                {r.isTie && <Badge tone={r.winnerId ? "neutral" : "warning"}>{r.winnerId ? "Tie resolved" : "TIE"}</Badge>}
                <Badge>{r.totalVotes} votes</Badge>
              </div>
            </div>
            {r.totalVotes === 0 ? (
              <p className="text-sm text-muted">No votes in this category.</p>
            ) : (
              <ol className="space-y-2.5">
                {r.ranked.map((n) => {
                  const winner = n.id === r.winnerId;
                  return (
                    <li key={n.id} className="grid grid-cols-[2rem_1fr] items-center gap-x-2.5">
                      <Avatar name={n.name} url={n.photoUrl} className="h-8 w-8 rounded-full text-[10px]" />
                      <div className="min-w-0">
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                          <span className="truncate font-semibold">
                            {winner && <span aria-label="Winner">🏆 </span>}
                            {n.name}
                          </span>
                          <span className="shrink-0 tabular-nums text-muted">
                            <span className="font-bold text-fg">{n.votes}</span> · {n.pct.toFixed(0)}%
                          </span>
                        </div>
                        <div className="mt-1 h-2 rounded-full bg-surface-2" aria-hidden>
                          <div
                            className="h-2 rounded-full"
                            style={{
                              width: `${Math.max(n.pct, n.votes ? 2 : 0)}%`,
                              background: winner || r.tiedIds.includes(n.id) ? "var(--ring)" : "var(--muted)",
                              opacity: winner || r.tiedIds.includes(n.id) ? 1 : 0.45,
                            }}
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {r.isTie && (
              <TieResolver
                categoryId={r.categoryId}
                tied={r.ranked.filter((n) => r.tiedIds.includes(n.id)).map((n) => ({ id: n.id, name: n.name }))}
                current={r.resolution}
              />
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
