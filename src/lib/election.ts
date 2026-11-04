import { asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { Election } from "./db/schema";

export type VotingStatus = "open" | "scheduled" | "unscheduled" | "paused" | "closed";

type Window = Pick<Election, "opensAt" | "closesAt" | "isPaused">;

/** Computed from timestamps at request time. No cron jobs. */
export function votingStatus(e: Window, now = new Date()): VotingStatus {
  if (e.closesAt && now >= e.closesAt) return "closed";
  if (e.isPaused) return "paused";
  if (!e.closesAt) return "unscheduled";
  if (e.opensAt && now < e.opensAt) return "scheduled";
  return "open";
}

/** True when `token` matches the election's shareable preview link (constant-time compare). */
export function previewTokenMatches(e: Pick<Election, "previewToken">, token: string | null | undefined): boolean {
  if (!e.previewToken || !token || token.length !== e.previewToken.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ e.previewToken.charCodeAt(i);
  return diff === 0;
}

export function resultsUnlocked(e: Pick<Election, "closesAt">, now = new Date()): boolean {
  return !!e.closesAt && now >= e.closesAt;
}

export async function getActiveElection(): Promise<Election | null> {
  const rows = await getDb()
    .select()
    .from(schema.elections)
    .where(eq(schema.elections.isActive, true))
    .limit(1);
  return rows[0] ?? null;
}

export type BallotNominee = {
  id: string;
  name: string;
  subtitle: string | null;
  photoUrl: string | null;
};
export type BallotCategory = {
  id: string;
  title: string;
  description: string | null;
  /** Male/Female pairing: "Most Influential". Null for ungrouped categories. */
  awardGroup: string | null;
  division: "male" | "female" | null;
  nominees: BallotNominee[];
};

/** Categories with nominees, in ballot order. */
export async function getBallot(electionId: string): Promise<BallotCategory[]> {
  const db = getDb();
  const cats = await db
    .select()
    .from(schema.categories)
    .where(eq(schema.categories.electionId, electionId))
    .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.title));
  if (cats.length === 0) return [];
  const noms = await db
    .select()
    .from(schema.nominees)
    .where(
      inArray(
        schema.nominees.categoryId,
        cats.map((c) => c.id),
      ),
    )
    .orderBy(asc(schema.nominees.sortOrder), asc(schema.nominees.name));
  return cats.map((c) => ({
    id: c.id,
    title: c.title,
    description: c.description,
    awardGroup: c.awardGroup,
    division: (c.division as "male" | "female" | null) ?? null,
    nominees: noms
      .filter((n) => n.categoryId === c.id)
      .map((n) => ({ id: n.id, name: n.name, subtitle: n.subtitle, photoUrl: n.photoUrl })),
  }));
}

/** Branding and config that the voter screens need. */
export function publicElection(e: Election) {
  return {
    id: e.id,
    title: e.title,
    tagline: e.tagline,
    accentColor: e.accentColor,
    logoUrl: e.logoUrl,
    accessMode: e.accessMode as "code" | "link",
    allowSkip: e.allowSkip,
    shuffleNominees: e.shuffleNominees,
    codePrefix: e.codePrefix,
    opensAt: e.opensAt?.toISOString() ?? null,
    closesAt: e.closesAt?.toISOString() ?? null,
    doneMessage: e.doneMessage,
  };
}
export type PublicElection = ReturnType<typeof publicElection>;
