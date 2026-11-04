import { and, count, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "../db";
import { getActiveElection } from "../election";
import { requireAdmin } from "./auth";

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

export const okResult = <T>(data?: T, message?: string): ActionResult<T> => ({ ok: true, data, message });
export const errResult = (error: string): ActionResult<never> => ({ ok: false, error });

/** Signed-in admin plus the active election, or an error result. */
export async function adminContext(opts: { owner?: boolean } = {}) {
  const me = await requireAdmin();
  if (opts.owner && me.role !== "owner") return { ok: false as const, error: "Only the owner can change this." };
  const election = await getActiveElection();
  if (!election) return { ok: false as const, error: "There is no active election yet." };
  return { ok: true as const, me, election };
}

export async function ballotCount(electionId: string): Promise<number> {
  const [r] = await getDb()
    .select({ n: count() })
    .from(schema.ballots)
    .where(eq(schema.ballots.electionId, electionId));
  return r?.n ?? 0;
}

/** True once the first ballot exists: only typo fixes and photos are allowed then. */
export async function isBallotLocked(electionId: string): Promise<boolean> {
  return (await ballotCount(electionId)) > 0;
}

export async function categoryBelongs(categoryId: string, electionId: string): Promise<boolean> {
  const r = await getDb()
    .select({ id: schema.categories.id })
    .from(schema.categories)
    .where(and(eq(schema.categories.id, categoryId), eq(schema.categories.electionId, electionId)));
  return r.length > 0;
}

/** Returns the nominee's category if the nominee belongs to the election. */
export async function nomineeCategory(nomineeId: string, electionId: string): Promise<string | null> {
  const r = await getDb()
    .select({ categoryId: schema.nominees.categoryId })
    .from(schema.nominees)
    .innerJoin(schema.categories, eq(schema.categories.id, schema.nominees.categoryId))
    .where(and(eq(schema.nominees.id, nomineeId), eq(schema.categories.electionId, electionId)));
  return r[0]?.categoryId ?? null;
}

export async function codesBelong(ids: string[], electionId: string): Promise<boolean> {
  if (ids.length === 0) return true;
  const r = await getDb()
    .select({ n: count() })
    .from(schema.voterCodes)
    .where(and(inArray(schema.voterCodes.id, ids), eq(schema.voterCodes.electionId, electionId)));
  return (r[0]?.n ?? 0) === ids.length;
}
