import type { Metadata } from "next";
import Link from "next/link";
import { BrandStyle } from "@/components/BrandStyle";
import { requireAdmin } from "@/lib/admin/auth";
import { audit } from "@/lib/audit";
import { getActiveElection, getBallot, resultsUnlocked } from "@/lib/election";
import { getResults } from "@/lib/results";
import { Reveal, type RevealCategory } from "./Reveal";

export const metadata: Metadata = { title: "Reveal" };
export const dynamic = "force-dynamic";

export default async function RevealPage() {
  const me = await requireAdmin();
  const election = await getActiveElection();
  if (!election || !resultsUnlocked(election)) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#12060c] p-6 text-center text-white">
        <h1 className="text-3xl font-extrabold">The reveal unlocks when voting closes.</h1>
        <Link href="/admin/vote" className="rounded-xl bg-white/10 px-5 py-3 font-semibold">
          Back to admin
        </Link>
      </main>
    );
  }
  const [ballot, results] = await Promise.all([getBallot(election.id), getResults(election.id)]);
  await audit(me.id, "results.viewed", { screen: "reveal" });
  const byId = new Map(results.map((r) => [r.categoryId, r]));
  const categories: RevealCategory[] = ballot.map((c) => {
    const r = byId.get(c.id)!;
    const counts = new Map(r.ranked.map((n) => [n.id, n]));
    return {
      id: c.id,
      title: c.title,
      awardGroup: c.awardGroup,
      division: c.division,
      description: c.description,
      nominees: c.nominees.map((n) => ({ id: n.id, name: n.name, subtitle: n.subtitle, photoUrl: n.photoUrl })),
      winnerId: r.winnerId,
      blocked: r.isTie && !r.winnerId ? "tie" : r.totalVotes === 0 ? "novotes" : null,
      winnerVotes: r.winnerId ? (counts.get(r.winnerId)?.votes ?? 0) : 0,
      winnerPct: r.winnerId ? (counts.get(r.winnerId)?.pct ?? 0) : 0,
    };
  });
  // Default reveal order: award by award (first appearance on the ballot), Male then Female.
  const awardRank = new Map<string, number>();
  ballot.forEach((c, i) => c.awardGroup && !awardRank.has(c.awardGroup) && awardRank.set(c.awardGroup, i));
  const rank = (c: RevealCategory, i: number) => (c.awardGroup ? awardRank.get(c.awardGroup)! : i);
  const div = (c: RevealCategory) => (c.division === "male" ? 0 : c.division === "female" ? 1 : 0);
  const ordered = categories
    .map((c, i) => ({ c, i }))
    .sort((a, b) => rank(a.c, a.i) - rank(b.c, b.i) || div(a.c) - div(b.c) || a.i - b.i)
    .map((x) => x.c);
  return (
    <>
      <BrandStyle accent={election.accentColor} />
      <Reveal
        electionId={election.id}
        title={election.title}
        logoUrl={election.logoUrl}
        showCounts={election.showVoteCountsOnReveal}
        categories={ordered}
      />
    </>
  );
}
