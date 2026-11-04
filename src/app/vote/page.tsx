import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin/auth";
import { getActiveElection, getBallot, previewTokenMatches, publicElection, votingStatus } from "@/lib/election";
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

  // ?preview=1 → signed-in admin. ?preview=<token> → anyone with the shareable link.
  const previewToken = sp.preview && sp.preview !== "1" && previewTokenMatches(election, sp.preview) ? sp.preview : null;
  const preview = !!previewToken || (sp.preview === "1" && !!(await getAdmin()));
  const deadLink = !!sp.preview && !preview;
  if (deadLink) {
    return (
      <main className="min-h-dvh">
        <BrandHeader title={election.title} tagline={election.tagline} logoUrl={election.logoUrl} compact />
        <div className="mx-auto max-w-md px-4 py-10 text-center">
          <h2 className="text-2xl font-extrabold">This preview link isn&apos;t active</h2>
          <p className="mt-3 text-muted">
            {sp.preview === "1"
              ? "This preview is for signed-in committee admins. Ask the committee for the shareable preview link."
              : "It may have been replaced or turned off. Ask the committee for the current link."}
          </p>
        </div>
      </main>
    );
  }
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
          previewToken={previewToken}
          resumable={resumable}
        />
        <p className="mt-6 text-center text-sm text-muted">
          Voting closes <strong className="text-fg">{formatWAT(e.closesAt)}</strong> (WAT)
        </p>
      </div>
    </main>
  );
}
