import { readFileSync } from "node:fs";
import { count, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, schema } from "@/lib/db";
import { resultsUnlocked, votingStatus } from "@/lib/election";
import { createDemo, DEMO_ADMIN_EMAIL, DEMO_SLUG, removeDemo } from "@/lib/seed/demo";
import { SeedAbort, seedNominees, type NomineesSeed } from "@/lib/seed/nominees";
import { resetDb } from "./helpers";

const DATA = JSON.parse(readFileSync("seed/nominees.seed.json", "utf8")) as NomineesSeed;
const db = () => getDb();
const base = {
  data: DATA,
  codes: 10,
  votes: 0,
  days: 14,
  closed: false,
  reset: false,
  adminPassword: "demo-pass-123",
  ownerEmail: "owner@example.com",
  ownerPassword: "owner-pass-123",
};
const total = async (t: typeof schema.ballots | typeof schema.categories | typeof schema.voterCodes) =>
  (await db().select({ n: count() }).from(t))[0]!.n;

beforeEach(resetDb);
afterAll(async () => {
  await getDb().$client.end();
});

describe("demo seed", () => {
  it("creates an open demo with the real list, tester codes, an owner and a demo admin", async () => {
    const r = await createDemo(base);
    if (r.status !== "created") throw new Error("expected created");
    expect(r.categories).toBe(20);
    expect(r.nominees).toBe(51);
    expect(r.codes).toHaveLength(10);
    expect(r.ownerCreated).toBe("owner@example.com");
    const [demo] = await db().select().from(schema.elections).where(eq(schema.elections.slug, DEMO_SLUG));
    expect(demo!.isActive).toBe(true);
    expect(votingStatus(demo!)).toBe("open");
    const admins = await db().select().from(schema.admins);
    expect(admins.map((a) => a.email).sort()).toEqual([DEMO_ADMIN_EMAIL, "owner@example.com"]);
  });

  it("casts fake ballots through the real submit path and can close voting", async () => {
    const r = await createDemo({ ...base, votes: 25, closed: true });
    if (r.status !== "created") throw new Error("expected created");
    expect(r.votesCast).toBe(25);
    expect(await total(schema.ballots)).toBe(25);
    expect(r.codes).toHaveLength(10); // tester codes stay unused
    const [demo] = await db().select().from(schema.elections).where(eq(schema.elections.slug, DEMO_SLUG));
    expect(resultsUnlocked(demo!)).toBe(true);
  });

  it("does nothing when the demo already exists, and --reset rebuilds it", async () => {
    const first = await createDemo(base);
    const again = await createDemo(base);
    expect(again.status).toBe("exists");
    const reset = await createDemo({ ...base, reset: true });
    if (first.status !== "created" || reset.status !== "created") throw new Error("expected created");
    expect(reset.codes).not.toEqual(first.codes);
    expect(await db().select().from(schema.elections).where(eq(schema.elections.slug, DEMO_SLUG))).toHaveLength(1);
  });

  it("pauses the official election while the demo runs, and --remove brings it back", async () => {
    await seedNominees(DATA); // official, no voting window yet
    const r = await createDemo({ ...base, votes: 5 });
    if (r.status !== "created") throw new Error("expected created");
    expect(r.deactivated).toEqual(["Love & Money Awards 2026"]);

    expect(await removeDemo()).toEqual({ removed: true, reactivated: "Love & Money Awards 2026" });
    const elections = await db().select().from(schema.elections);
    expect(elections.map((e) => [e.slug, e.isActive])).toEqual([["love-and-money-2026", true]]);
    expect(await total(schema.ballots)).toBe(0);
    expect(await total(schema.voterCodes)).toBe(0);
    expect(await total(schema.categories)).toBe(20); // only the official ones
    expect(await db().select().from(schema.admins).where(eq(schema.admins.email, DEMO_ADMIN_EMAIL))).toHaveLength(0);
    // The official seed is still clean afterwards.
    expect((await seedNominees(DATA)).changes).toEqual([]);
  });

  it("refuses to take over an election that has real ballots", async () => {
    await seedNominees(DATA);
    const [official] = await db().select().from(schema.elections);
    await db().insert(schema.ballots).values({ electionId: official!.id });
    await expect(createDemo(base)).rejects.toThrow(SeedAbort);
    expect(await db().select().from(schema.elections)).toHaveLength(1);
  });

  it("refuses to take over an election whose voting window is open or scheduled", async () => {
    await seedNominees(DATA);
    await db()
      .update(schema.elections)
      .set({ opensAt: new Date(Date.now() + 86400_000), closesAt: new Date(Date.now() + 2 * 86400_000) });
    await expect(createDemo(base)).rejects.toThrow("scheduled");
    await db().update(schema.elections).set({ opensAt: null });
    await expect(createDemo(base)).rejects.toThrow("open right now");
  });

  it("deletes photos uploaded to demo nominees when removed", async () => {
    await createDemo(base);
    const [img] = await db().insert(schema.images).values({ contentType: "image/webp", data: Buffer.from("x") }).returning();
    await db().update(schema.nominees).set({ photoUrl: `/api/images/${img!.id}` }).where(eq(schema.nominees.name, "Prince"));
    await removeDemo();
    expect(await db().select().from(schema.images)).toHaveLength(0);
    expect(await db().select().from(schema.nominees)).toHaveLength(0);
  });

  it("--remove with no demo is a harmless no-op", async () => {
    expect(await removeDemo()).toEqual({ removed: false, reactivated: null });
  });
});
