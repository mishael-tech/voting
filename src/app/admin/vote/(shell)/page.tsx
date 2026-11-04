import { count, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Alert, Badge, buttonClass, Card } from "@/components/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { ballotCount } from "@/lib/admin/context";
import { getDb, schema } from "@/lib/db";
import { getActiveElection, getBallot, votingStatus, type VotingStatus } from "@/lib/election";
import { getTurnout } from "@/lib/results";
import { formatWAT } from "@/lib/time";
import { CreateElectionButton, VotingControls } from "./OverviewActions";
import { PreviewLinkCard } from "./PreviewLinkCard";
import { TurnoutCard } from "./TurnoutCard";

export const metadata: Metadata = { title: "Overview" };

const STATUS_LABEL: Record<VotingStatus, { text: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  open: { text: "Voting open", tone: "success" },
  scheduled: { text: "Scheduled", tone: "neutral" },
  unscheduled: { text: "Window not set", tone: "warning" },
  paused: { text: "Paused", tone: "warning" },
  closed: { text: "Closed", tone: "danger" },
};

export default async function OverviewPage() {
  const me = await requireAdmin();
  const election = await getActiveElection();
  if (!election) {
    return (
      <Card className="space-y-3">
        <h1 className="text-xl font-extrabold">Welcome</h1>
        <p className="text-muted">There's no election yet. Create one to start adding categories.</p>
        {me.role === "owner" ? <CreateElectionButton /> : <p className="text-sm">Ask the owner to create it.</p>}
      </Card>
    );
  }

  const status = votingStatus(election);
  const [ballot, turnout, ballots, codeRows] = await Promise.all([
    getBallot(election.id),
    getTurnout(election.id),
    ballotCount(election.id),
    getDb().select({ n: count() }).from(schema.voterCodes).where(eq(schema.voterCodes.electionId, election.id)),
  ]);
  const mode = election.accessMode as "code" | "link";
  const thin = ballot.filter((c) => c.nominees.length < 2);
  const noPhotos = ballot.flatMap((c) => c.nominees).filter((n) => !n.photoUrl).length;
  const checks: { ok: boolean; label: string; warn?: boolean; href: string }[] = [
    { ok: ballot.length > 0, label: `${ballot.length} categories on the ballot`, href: "/admin/vote/categories" },
    {
      ok: ballot.length > 0 && thin.length === 0,
      label: thin.length ? `${thin.length} categories have fewer than 2 nominees` : "Every category has at least 2 nominees",
      href: "/admin/vote/categories",
    },
    {
      ok: !!election.closesAt,
      label: election.closesAt ? `Voting window set` : "Set the voting window",
      href: "/admin/vote/settings",
    },
    ...(mode === "code"
      ? [{ ok: (codeRows[0]?.n ?? 0) > 0, label: `${codeRows[0]?.n ?? 0} codes generated`, href: "/admin/vote/codes" }]
      : []),
    {
      ok: noPhotos === 0,
      warn: true,
      label: noPhotos ? `${noPhotos} nominees have no photo (initials will show)` : "All nominees have photos",
      href: "/admin/vote/categories",
    },
  ];
  const s = STATUS_LABEL[status];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold">Overview</h1>
        <Badge tone={s.tone} className="text-sm">
          {s.text}
        </Badge>
      </div>

      {ballots > 0 && status !== "closed" && (
        <Alert tone="warning">
          {ballots} ballot{ballots === 1 ? " has" : "s have"} been cast. Categories and nominees are locked; you can still fix typos and photos.
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4">
          <div>
            <h2 className="font-extrabold">Voting window</h2>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted">Opens</dt>
              <dd>{election.opensAt ? formatWAT(election.opensAt) : "As soon as the closing time is set"}</dd>
              <dt className="text-muted">Closes</dt>
              <dd>{formatWAT(election.closesAt)}</dd>
              <dt className="text-muted">Access</dt>
              <dd>{mode === "code" ? "One-time codes" : "Open link (weaker)"}</dd>
            </dl>
            <p className="mt-1 text-xs text-muted">All times are WAT (Lagos).</p>
          </div>
          <VotingControls status={status} isPaused={election.isPaused} />
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Link href="/vote?preview=1" target="_blank" className={buttonClass("secondary", "sm")}>
              <Icon name="eye" /> Preview ballot
            </Link>
            {mode === "code" && (
              <Link href="/admin/vote/codes" className={buttonClass("secondary", "sm")}>
                <Icon name="ticket" /> Codes
              </Link>
            )}
            {status === "closed" && (
              <Link href="/admin/vote/reveal" className={buttonClass("wine", "sm")}>
                <Icon name="monitor" /> Open reveal screen
              </Link>
            )}
          </div>
        </Card>

        <TurnoutCard initial={{ status, turnout }} accessMode={mode} />
      </div>

      <PreviewLinkCard token={election.previewToken} appUrl={process.env.NEXT_PUBLIC_APP_URL ?? ""} />

      <Card>
        <h2 className="font-extrabold">Pre-flight checklist</h2>
        <ul className="mt-3 divide-y divide-line">
          {checks.map((c) => (
            <li key={c.label}>
              <Link href={c.href} className="flex min-h-12 items-center gap-3 py-2">
                <span
                  className={
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full " +
                    (c.ok ? "bg-success-soft text-success" : c.warn ? "bg-warning-soft text-warning" : "bg-danger-soft text-danger")
                  }
                >
                  <Icon name={c.ok ? "check" : "x"} className="h-4 w-4" label={c.ok ? "Done" : c.warn ? "Warning" : "To do"} />
                </span>
                <span className="flex-1 text-sm">{c.label}</span>
                <Icon name="right" className="h-4 w-4 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
