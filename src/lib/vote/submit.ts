import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "../db";
import { getBallot, votingStatus, type VotingStatus } from "../election";
import type { SubmitInput } from "../validation";

export type SubmitError =
  | "no_election"
  | "wrong_mode"
  | VotingStatus // not "open"
  | "invalid_ballot"
  | "missing_categories"
  | "code_used"
  | "code_void"
  | "code_unknown"
  | "device_used"
  | "rate_limited";

export type SubmitResult =
  | { ok: true; ballotId: string; replay: boolean; preview?: boolean }
  | { ok: false; error: SubmitError; httpStatus: number; message?: string };

type Identity = { mode: "code"; codeId: string } | { mode: "link"; deviceToken: string };

const fail = (error: SubmitError, httpStatus: number, message?: string): SubmitResult => ({
  ok: false,
  error,
  httpStatus,
  message,
});

/** Checks every pick against the election's categories and nominees. */
export async function validatePicks(
  electionId: string,
  allowSkip: boolean,
  picks: SubmitInput["picks"],
): Promise<SubmitResult | null> {
  const ballot = await getBallot(electionId);
  const byCategory = new Map(ballot.map((c) => [c.id, new Set(c.nominees.map((n) => n.id))]));
  for (const p of picks) {
    const noms = byCategory.get(p.categoryId);
    if (!noms) return fail("invalid_ballot", 400, "A category is not part of this ballot.");
    if (!noms.has(p.nomineeId)) return fail("invalid_ballot", 400, "A nominee is not in that category.");
  }
  if (!allowSkip && picks.length < ballot.length) {
    return fail("missing_categories", 400, "Please make a pick in every category.");
  }
  return null;
}

const csv = (xs: string[]) => xs.join(",");

/**
 * Submits a whole ballot in ONE SQL statement, so it is atomic on any driver
 * (including HTTP drivers without interactive transactions).
 *
 * Code mode: the code is claimed (`unused` → `used`) and an unrelated ballot is inserted
 * in the same statement. Nothing in the database links the two.
 * Timestamps are coarsened (code: hour, ballot: minute) so they cannot be matched either.
 */
export async function submitBallot(
  electionId: string,
  identity: Identity,
  input: SubmitInput,
): Promise<SubmitResult> {
  const db = getDb();
  const [election] = await db
    .select()
    .from(schema.elections)
    .where(and(eq(schema.elections.id, electionId), eq(schema.elections.isActive, true)));
  if (!election) return fail("no_election", 404);
  if (election.accessMode !== identity.mode) return fail("wrong_mode", 409);

  const status = votingStatus(election);
  if (status !== "open") return fail(status, 403);

  const invalid = await validatePicks(electionId, election.allowSkip, input.picks);
  if (invalid) return invalid;

  const cats = csv(input.picks.map((p) => p.categoryId));
  const noms = csv(input.picks.map((p) => p.nomineeId));
  const openElection = sql`
    SELECT id FROM elections
     WHERE id = ${electionId} AND is_active AND NOT is_paused
       AND access_mode = ${identity.mode}
       AND closes_at IS NOT NULL AND closes_at > now()
       AND (opens_at IS NULL OR opens_at <= now())`;
  const insertVotes = sql`
    new_votes AS (
      INSERT INTO votes (id, ballot_id, election_id, category_id, nominee_id)
      SELECT gen_random_uuid(), nb.id, nb.election_id, v.category_id, v.nominee_id
        FROM new_ballot nb,
             unnest(string_to_array(${cats}, ',')::uuid[],
                    string_to_array(${noms}, ',')::uuid[]) AS v(category_id, nominee_id)
      RETURNING 1
    )
    SELECT nb.id AS ballot_id, (SELECT count(*) FROM new_votes)::int AS vote_count FROM new_ballot nb`;

  const query =
    identity.mode === "code"
      ? sql`
    WITH open_election AS (${openElection}),
    claimed AS (
      UPDATE voter_codes
         SET status = 'used', used_at = date_trunc('hour', now())
       WHERE id = ${identity.codeId}
         AND election_id IN (SELECT id FROM open_election)
         AND status = 'unused'
      RETURNING election_id
    ),
    new_ballot AS (
      INSERT INTO ballots (id, election_id, submitted_at)
      SELECT ${input.submissionId}::uuid, election_id, date_trunc('minute', now()) FROM claimed
      RETURNING id, election_id
    ),
    ${insertVotes}`
      : sql`
    WITH open_election AS (${openElection}),
    new_ballot AS (
      INSERT INTO ballots (id, election_id, device_token, submitted_at)
      SELECT ${input.submissionId}::uuid, id, ${identity.deviceToken}, date_trunc('minute', now())
        FROM open_election
      ON CONFLICT (election_id, device_token) DO NOTHING
      RETURNING id, election_id
    ),
    ${insertVotes}`;

  let rows: { ballot_id: string; vote_count: number }[];
  try {
    rows = (await db.execute(query)) as unknown as typeof rows;
  } catch (e) {
    // A retry that reuses the same submissionId hits the ballots primary key.
    if (isUniqueViolation(e) && (await ballotExists(input.submissionId, electionId))) {
      return { ok: true, ballotId: input.submissionId, replay: true };
    }
    throw e;
  }

  if (rows[0]) return { ok: true, ballotId: rows[0].ballot_id, replay: false };

  // Nothing was written. Work out why.
  if (await ballotExists(input.submissionId, electionId)) {
    // Our own earlier attempt already succeeded (double tap, or the response got lost).
    return { ok: true, ballotId: input.submissionId, replay: true };
  }
  const [fresh] = await db.select().from(schema.elections).where(eq(schema.elections.id, electionId));
  const freshStatus = fresh ? votingStatus(fresh) : "closed";
  if (freshStatus !== "open") return fail(freshStatus, 403);

  if (identity.mode === "link") return fail("device_used", 409);
  const [code] = await db
    .select({ status: schema.voterCodes.status })
    .from(schema.voterCodes)
    .where(eq(schema.voterCodes.id, identity.codeId));
  if (!code) return fail("code_unknown", 404);
  if (code.status === "void") return fail("code_void", 410);
  return fail("code_used", 409);
}

async function ballotExists(id: string, electionId: string): Promise<boolean> {
  const r = await getDb()
    .select({ id: schema.ballots.id })
    .from(schema.ballots)
    .where(and(eq(schema.ballots.id, id), eq(schema.ballots.electionId, electionId)));
  return r.length > 0;
}

function isUniqueViolation(e: unknown): boolean {
  const code = (e as { code?: string; cause?: { code?: string } })?.code ??
    (e as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}
