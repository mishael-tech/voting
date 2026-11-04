import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin/auth";
import { getActiveElection, getBallot, publicElection, votingStatus } from "@/lib/election";
import { formatWAT } from "@/lib/time";
import { readVoteSession } from "@/lib/vote/session";
import { BrandHeader } from "./BrandHeader";
import { Entry } from "./Entry";

export default async function VotePage({ searchParams }: { searchParams: Promise<{ c?: string; preview?: string }> }) {
  const sp = await searchParams;
  const election = await getActiveElection();
  if (!election) {
    return (
      <main>
        <BrandHeader title="Love & Money Awards" />
        <p className="px-4 py-10 text-center text-muted">Voting hasn&apos;t been set up yet. Check back soon.</p>
      </main>
    );
  }

  const preview = sp.preview === "1" && !!(await getAdmin());
  if (!preview && votingStatus(election) !== "open") redirect("/vote/closed");

  const [ballot, session] = await Promise.all([getBallot(election.id), readVoteSession()]);
  const e = publicElection(election);
  const resumable = !!session && session.e === election.id && !session.p;

  return (
    <main className="min-h-dvh">
      <BrandHeader title={e.title} tagline={e.tagline} logoUrl={e.logoUrl} />
      <div className="mx-auto -mt-8 max-w-md px-4 pb-10">
        <Entry
          mode={e.accessMode}
          prefix={e.codePrefix}
          prefill={sp.c ?? ""}
          categoryCount={ballot.length}
          preview={preview}
          resumable={resumable}
        />
        <p className="mt-6 text-center text-sm text-muted">
          Voting closes <strong className="text-fg">{formatWAT(e.closesAt)}</strong> (WAT)
        </p>
      </div>
    </main>
  );
}
