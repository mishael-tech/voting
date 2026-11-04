import { redirect } from "next/navigation";
import { getActiveElection, getBallot, publicElection, votingStatus } from "@/lib/election";
import { draftKeyFor, readVoteSession } from "@/lib/vote/session";

/** Shared loader for /vote/ballot and /vote/review. Redirects when the voter can't vote. */
export async function loadBallotPage() {
  const [session, election] = await Promise.all([readVoteSession(), getActiveElection()]);
  if (!election || !session || session.e !== election.id) redirect("/vote");
  if (!session.p && votingStatus(election) !== "open") redirect("/vote/closed");
  const categories = await getBallot(election.id);
  const e = publicElection(election);
  return {
    election: { id: e.id, title: e.title, allowSkip: e.allowSkip, shuffle: e.shuffleNominees },
    categories,
    draftKey: draftKeyFor(session),
    seed: session.s,
    preview: !!session.p,
  };
}
