import Link from "next/link";
import { buttonClass } from "@/components/ui";
import { getActiveElection, votingStatus } from "@/lib/election";
import { formatWAT } from "@/lib/time";
import { BrandHeader } from "../BrandHeader";
import { Countdown } from "./Countdown";

export default async function ClosedPage() {
  const election = await getActiveElection();
  const status = election ? votingStatus(election) : "unscheduled";

  let heading = "Voting isn't open yet";
  let body: React.ReactNode = "Check back soon.";
  if (status === "scheduled" && election?.opensAt) {
    heading = "Voting opens soon";
    body = (
      <>
        <p>
          Voting opens <strong className="text-fg">{formatWAT(election.opensAt)}</strong> (WAT).
        </p>
        <Countdown to={election.opensAt.toISOString()} />
      </>
    );
  } else if (status === "paused") {
    heading = "Voting is paused";
    body = "The committee has paused voting for a moment. Your picks are saved on this phone. Please try again shortly.";
  } else if (status === "closed") {
    heading = "Voting has closed";
    body = (
      <>
        Voting closed {formatWAT(election?.closesAt)}. Thank you!
        <br />
        <strong className="mt-4 block text-fg">{election?.doneMessage}</strong>
      </>
    );
  } else if (status === "open") {
    heading = "Voting is open";
    body = "Head back to start voting.";
  }

  return (
    <main className="min-h-dvh">
      <BrandHeader title={election?.title ?? "Love & Money Awards"} tagline={election?.tagline} logoUrl={election?.logoUrl} compact />
      <div className="mx-auto max-w-md px-4 py-10 text-center">
        <h2 className="text-2xl font-extrabold">{heading}</h2>
        <div className="mt-3 space-y-4 text-muted">{body}</div>
        {(status === "paused" || status === "open" || status === "scheduled") && (
          <Link href="/vote" className={buttonClass("primary", "lg", "mt-8 w-full")}>
            {status === "open" ? "Start voting" : "Try again"}
          </Link>
        )}
      </div>
    </main>
  );
}
