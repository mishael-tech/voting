import { randomUUID } from "node:crypto";
import { count, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { generateBatch } from "@/lib/admin/code-batches";
import { getDb, schema } from "@/lib/db";
import { submitBallot } from "@/lib/vote/submit";
import { makeElection, picksFor, resetDb } from "./helpers";

const db = () => getDb();
const ballotCount = async () => (await db().select({ n: count() }).from(schema.ballots))[0]!.n;

beforeEach(resetDb);
afterAll(async () => {
  await getDb().$client.end();
});

describe("atomic submit (code mode)", () => {
  it("20 concurrent submits with the same code produce exactly 1 ballot", async () => {
    const { election, categories, codes } = await makeElection({ codes: 1 });
    const codeId = codes[0]!.id;
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        submitBallot(election.id, { mode: "code", codeId }, { submissionId: randomUUID(), picks: picksFor(categories) }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error === "code_used")).toHaveLength(19);
    expect(await ballotCount()).toBe(1);
    const [v] = await db().select({ n: count() }).from(schema.votes);
    expect(v!.n).toBe(categories.length);
    const [c] = await db().select().from(schema.voterCodes).where(eq(schema.voterCodes.id, codeId));
    expect(c!.status).toBe("used");
  });

  it("a double tap (same submissionId) succeeds once and replays as success", async () => {
    const { election, categories, codes } = await makeElection({ codes: 1 });
    const input = { submissionId: randomUUID(), picks: picksFor(categories) };
    const [a, b] = await Promise.all([
      submitBallot(election.id, { mode: "code", codeId: codes[0]!.id }, input),
      submitBallot(election.id, { mode: "code", codeId: codes[0]!.id }, input),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect([a, b].filter((r) => r.ok && r.replay)).toHaveLength(1);
    expect(await ballotCount()).toBe(1);
  });

  it("a used code returns 409", async () => {
    const { election, categories, codes } = await makeElection({ codes: 1 });
    const id = { mode: "code" as const, codeId: codes[0]!.id };
    expect((await submitBallot(election.id, id, { submissionId: randomUUID(), picks: picksFor(categories) })).ok).toBe(true);
    const again = await submitBallot(election.id, id, { submissionId: randomUUID(), picks: picksFor(categories, 1) });
    expect(again).toMatchObject({ ok: false, error: "code_used", httpStatus: 409 });
    expect(await ballotCount()).toBe(1);
  });

  it("a voided code is rejected", async () => {
    const { election, categories, codes } = await makeElection({ codes: 1 });
    await db().update(schema.voterCodes).set({ status: "void" });
    const r = await submitBallot(election.id, { mode: "code", codeId: codes[0]!.id }, { submissionId: randomUUID(), picks: picksFor(categories) });
    expect(r).toMatchObject({ ok: false, error: "code_void" });
    expect(await ballotCount()).toBe(0);
  });

  it("a nominee from the wrong category is rejected (app check and DB constraint)", async () => {
    const { election, categories, codes } = await makeElection({ codes: 1 });
    const bad = [{ categoryId: categories[0]!.id, nomineeId: categories[1]!.nominees[0]! }];
    const r = await submitBallot(election.id, { mode: "code", codeId: codes[0]!.id }, { submissionId: randomUUID(), picks: bad });
    expect(r).toMatchObject({ ok: false, error: "invalid_ballot" });
    expect(await ballotCount()).toBe(0);
    const [c] = await db().select().from(schema.voterCodes);
    expect(c!.status).toBe("unused"); // the code was not burnt

    // The composite foreign key is the final safeguard.
    const [ballot] = await db().insert(schema.ballots).values({ electionId: election.id }).returning();
    await expect(
      db().insert(schema.votes).values({ ballotId: ballot!.id, electionId: election.id, ...bad[0]! }),
    ).rejects.toThrow();
  });

  it("requires every category when skipping is off", async () => {
    const { election, categories, codes } = await makeElection({ codes: 1, allowSkip: false });
    const r = await submitBallot(election.id, { mode: "code", codeId: codes[0]!.id }, { submissionId: randomUUID(), picks: picksFor(categories).slice(1) });
    expect(r).toMatchObject({ ok: false, error: "missing_categories" });
  });

  it("rejects submits outside the window and while paused", async () => {
    const { election, categories, codes } = await makeElection({ codes: 3 });
    const sub = (codeId: string) =>
      submitBallot(election.id, { mode: "code", codeId }, { submissionId: randomUUID(), picks: picksFor(categories) });
    const set = (v: Partial<typeof schema.elections.$inferInsert>) =>
      db().update(schema.elections).set(v).where(eq(schema.elections.id, election.id));

    await set({ closesAt: new Date(Date.now() - 1000) });
    expect(await sub(codes[0]!.id)).toMatchObject({ ok: false, error: "closed" });

    await set({ opensAt: new Date(Date.now() + 3600_000), closesAt: new Date(Date.now() + 7200_000) });
    expect(await sub(codes[1]!.id)).toMatchObject({ ok: false, error: "scheduled" });

    await set({ opensAt: null, isPaused: true });
    expect(await sub(codes[2]!.id)).toMatchObject({ ok: false, error: "paused" });

    expect(await ballotCount()).toBe(0);
    const unused = await db().select().from(schema.voterCodes).where(eq(schema.voterCodes.status, "unused"));
    expect(unused).toHaveLength(3);
  });
});

describe("link mode", () => {
  it("allows one ballot per device", async () => {
    const { election, categories } = await makeElection({ mode: "link" });
    const deviceToken = randomUUID();
    const sub = () =>
      submitBallot(election.id, { mode: "link", deviceToken }, { submissionId: randomUUID(), picks: picksFor(categories) });
    const results = await Promise.all(Array.from({ length: 10 }, sub));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error === "device_used")).toHaveLength(9);
    // A different device can still vote.
    const other = await submitBallot(election.id, { mode: "link", deviceToken: randomUUID() }, { submissionId: randomUUID(), picks: picksFor(categories) });
    expect(other.ok).toBe(true);
    expect(await ballotCount()).toBe(2);
  });

  it("rejects a code session when the election is in link mode", async () => {
    const { election, categories } = await makeElection({ mode: "link" });
    const r = await submitBallot(election.id, { mode: "code", codeId: randomUUID() }, { submissionId: randomUUID(), picks: picksFor(categories) });
    expect(r).toMatchObject({ ok: false, error: "wrong_mode" });
  });
});

describe("anonymity guarantee", () => {
  it("ballots has no column or foreign key referencing voter_codes", async () => {
    const cols = (await db().execute(sql`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'ballots'
    `)) as unknown as { column_name: string }[];
    expect(cols.map((c) => c.column_name).sort()).toEqual(["device_token", "election_id", "id", "submitted_at"]);

    const fks = (await db().execute(sql`
      SELECT conrelid::regclass::text AS from_table, confrelid::regclass::text AS to_table
        FROM pg_constraint WHERE contype = 'f'
         AND ((conrelid = 'ballots'::regclass AND confrelid = 'voter_codes'::regclass)
           OR (conrelid = 'votes'::regclass AND confrelid = 'voter_codes'::regclass)
           OR (conrelid = 'voter_codes'::regclass AND confrelid IN ('ballots'::regclass, 'votes'::regclass)))
    `)) as unknown as unknown[];
    expect(fks).toHaveLength(0);

    const codeCols = (await db().execute(sql`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'voter_codes'
    `)) as unknown as { column_name: string }[];
    expect(codeCols.map((c) => c.column_name)).not.toContain("ballot_id");
  });

  it("stores coarse timestamps so a code's used_at can't be matched to a ballot", async () => {
    const { election, categories, codes } = await makeElection({ codes: 1 });
    await submitBallot(election.id, { mode: "code", codeId: codes[0]!.id }, { submissionId: randomUUID(), picks: picksFor(categories) });
    const [c] = await db().select().from(schema.voterCodes);
    const [b] = await db().select().from(schema.ballots);
    expect(c!.usedAt!.getUTCMinutes()).toBe(0);
    expect(c!.usedAt!.getUTCSeconds()).toBe(0);
    expect(b!.submittedAt.getUTCSeconds()).toBe(0);
  });
});

describe("code batches", () => {
  it("are idempotent per request ID", async () => {
    const { election } = await makeElection();
    const requestId = randomUUID();
    const input = { electionId: election.id, label: "Sunday", quantity: 120, requestId, adminId: null };
    const [a, b] = await Promise.all([generateBatch(input), generateBatch(input)]);
    expect(a.batchId).toBe(b.batchId);
    const [n] = await db().select({ n: count() }).from(schema.voterCodes);
    expect(n!.n).toBe(120);
    const batches = await db().select().from(schema.codeBatches);
    expect(batches).toHaveLength(1);
  });

  it("can add more batches later with unique codes", async () => {
    const { election } = await makeElection({ codes: 200 });
    await generateBatch({ electionId: election.id, label: "Top-up", quantity: 300, requestId: randomUUID(), adminId: null });
    const rows = await db().select({ code: schema.voterCodes.code }).from(schema.voterCodes);
    expect(rows).toHaveLength(500);
    expect(new Set(rows.map((r) => r.code)).size).toBe(500);
  });
});
