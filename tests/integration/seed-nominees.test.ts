import { readFileSync } from "node:fs";
import { asc, count, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, schema } from "@/lib/db";
import { nomineesSeedSchema, SeedAbort, seedNominees, type NomineesSeed } from "@/lib/seed/nominees";
import { resetDb } from "./helpers";

const DATA = JSON.parse(readFileSync("seed/nominees.seed.json", "utf8")) as NomineesSeed;
const db = () => getDb();

async function counts() {
  const [e] = await db().select({ n: count() }).from(schema.elections);
  const [c] = await db().select({ n: count() }).from(schema.categories);
  const [n] = await db().select({ n: count() }).from(schema.nominees);
  return { elections: e!.n, categories: c!.n, nominees: n!.n };
}

beforeEach(resetDb);
afterAll(async () => {
  await getDb().$client.end();
});

describe("official nominee seed", () => {
  it("the data file is valid: 20 categories, 51 nominees (24 male, 27 female)", () => {
    const parsed = nomineesSeedSchema.parse(DATA);
    expect(parsed.categories).toHaveLength(20);
    const total = (d: string) =>
      parsed.categories.filter((c) => c.division === d).reduce((s, c) => s + c.nominees.length, 0);
    expect(total("male")).toBe(24);
    expect(total("female")).toBe(27);
  });

  it("seeds an empty database: 1 election, 20 categories, 51 nominees", async () => {
    const r = await seedNominees(DATA);
    expect(r.electionCreated).toBe(true);
    expect(r.categories).toMatchObject({ total: 20, inserted: 20, updated: 0 });
    expect(r.nominees).toMatchObject({ total: 51, inserted: 51, updated: 0 });
    expect(await counts()).toEqual({ elections: 1, categories: 20, nominees: 51 });

    const [e] = await db().select().from(schema.elections);
    expect(e).toMatchObject({ slug: "love-and-money-2026", title: "Love & Money Awards 2026", accessMode: "code", isActive: true, opensAt: null, closesAt: null });
  });

  it("is idempotent: a second run changes nothing", async () => {
    await seedNominees(DATA);
    const r = await seedNominees(DATA);
    expect(r.electionCreated).toBe(false);
    expect(r.categories).toMatchObject({ inserted: 0, updated: 0 });
    expect(r.nominees).toMatchObject({ inserted: 0, updated: 0 });
    expect(r.warnings).toEqual([]);
    expect(await counts()).toEqual({ elections: 1, categories: 20, nominees: 51 });
  });

  it("keeps admin-added photos on re-run", async () => {
    await seedNominees(DATA);
    await db().update(schema.nominees).set({ photoUrl: "/api/images/x" }).where(eq(schema.nominees.name, "Prince"));
    await seedNominees(DATA);
    const [p] = await db().select().from(schema.nominees).where(eq(schema.nominees.name, "Prince"));
    expect(p!.photoUrl).toBe("/api/images/x");
  });

  it("aborts once a ballot exists, leaving the database unchanged", async () => {
    await seedNominees(DATA);
    const [e] = await db().select().from(schema.elections);
    await db().insert(schema.ballots).values({ electionId: e!.id });
    const changed: NomineesSeed = structuredClone(DATA);
    changed.categories[0]!.nominees.push({ name: "Someone New", sort_order: 3 });
    changed.categories[1]!.title = "Renamed";
    await expect(seedNominees(changed)).rejects.toThrow(SeedAbort);
    await expect(seedNominees(changed)).rejects.toThrow("Voting has started; edit nominees in the admin panel instead.");
    expect(await counts()).toEqual({ elections: 1, categories: 20, nominees: 51 });
    const titles = await db().select({ t: schema.categories.title }).from(schema.categories);
    expect(titles.map((t) => t.t)).not.toContain("Renamed");
  });

  it("leaves extra categories with a warning, and removes them with --prune", async () => {
    await seedNominees(DATA);
    const [e] = await db().select().from(schema.elections);
    await db().insert(schema.categories).values({ electionId: e!.id, title: "Hand-made Category", sortOrder: 99 });

    const keep = await seedNominees(DATA);
    expect(keep.warnings.join("\n")).toContain("Hand-made Category");
    expect((await counts()).categories).toBe(21);

    const pruned = await seedNominees(DATA, { prune: true });
    expect(pruned.categories.pruned).toBe(1);
    expect(await counts()).toEqual({ elections: 1, categories: 20, nominees: 51 });
  });

  it("stores every name exactly as in the JSON, in order", async () => {
    await seedNominees(DATA);
    const cats = await db().select().from(schema.categories).orderBy(asc(schema.categories.sortOrder));
    expect(cats.map((c) => c.slug)).toEqual(DATA.categories.map((c) => c.slug));
    for (const [i, c] of cats.entries()) {
      const want = DATA.categories[i]!;
      expect(c).toMatchObject({ title: want.title, awardGroup: want.award, division: want.division, description: null });
      const noms = await db()
        .select()
        .from(schema.nominees)
        .where(eq(schema.nominees.categoryId, c.id))
        .orderBy(asc(schema.nominees.sortOrder));
      expect(noms.map((n) => n.name)).toEqual(want.nominees.map((n) => n.name));
      expect(noms.every((n) => n.photoUrl === null && n.subtitle === null)).toBe(true);
    }
  });

  it("does not change another active election, and refuses to create a second active one", async () => {
    await db().insert(schema.elections).values({ slug: "other", title: "Other", isActive: true });
    await expect(seedNominees(DATA)).rejects.toThrow(SeedAbort);
    const all = await db().select().from(schema.elections);
    expect(all).toHaveLength(1);
    expect(all[0]!.isActive).toBe(true);
  });
});

describe("official nominee seed: edge cases", () => {
  it("never silently overwrites edits made in the admin panel", async () => {
    await seedNominees(DATA);
    await db().update(schema.categories).set({ title: "Most Influential (Male) edited" }).where(eq(schema.categories.slug, "most-influential-male"));
    await db().update(schema.categories).set({ sortOrder: 99 }).where(eq(schema.categories.slug, "outspoken-female"));

    const err = await seedNominees(DATA).catch((e) => e);
    expect(err).toBeInstanceOf(SeedAbort);
    expect(String(err.message)).toContain("2 existing row(s) differ");
    expect(String(err.message)).toContain("position 99 → 18");
    const [still] = await db().select().from(schema.categories).where(eq(schema.categories.slug, "most-influential-male"));
    expect(still!.title).toBe("Most Influential (Male) edited"); // unchanged

    const dry = await seedNominees(DATA, { dryRun: true });
    expect(dry.changes).toHaveLength(2);

    const r = await seedNominees(DATA, { overwrite: true });
    expect(r.categories.updated).toBe(2);
    const [fixed] = await db().select().from(schema.categories).where(eq(schema.categories.slug, "most-influential-male"));
    expect(fixed!.title).toBe("Most Influential (Male)");
  });

  it("stops instead of adding a duplicate when a name was fixed in the admin panel", async () => {
    await seedNominees(DATA);
    await db().update(schema.nominees).set({ name: "Rose Anyanwu" }).where(eq(schema.nominees.name, "Rose Anyawu"));
    const err = await seedNominees(DATA).catch((e) => e);
    expect(err).toBeInstanceOf(SeedAbort);
    expect(String(err.message)).toContain('file has "Rose Anyawu"');
    expect(String(err.message)).toContain('database has "Rose Anyanwu"');
    expect((await counts()).nominees).toBe(51); // no duplicate added

    await seedNominees(DATA, { prune: true });
    const names = (await db().select({ n: schema.nominees.name }).from(schema.nominees)).map((x) => x.n);
    expect(names).toContain("Rose Anyawu");
    expect(names).toHaveLength(51);
  });

  it("--dry-run reports the changes and writes nothing", async () => {
    const r = await seedNominees(DATA, { dryRun: true });
    expect(r.dryRun).toBe(true);
    expect(r.categories.inserted).toBe(20);
    expect(r.nominees.inserted).toBe(51);
    expect(await counts()).toEqual({ elections: 0, categories: 0, nominees: 0 });
  });

  it("re-activates the official election when it was switched off and nothing else is active", async () => {
    await seedNominees(DATA);
    await db().update(schema.elections).set({ isActive: false });
    const r = await seedNominees(DATA);
    expect(r.electionActivated).toBe(true);
    const [e] = await db().select().from(schema.elections);
    expect(e!.isActive).toBe(true);
  });

  it("points at --remove when the demo election is the active one", async () => {
    await seedNominees(DATA);
    await db().update(schema.elections).set({ isActive: false });
    await db().insert(schema.elections).values({ slug: "love-and-money-demo", title: "Demo", isActive: true });
    await expect(seedNominees(DATA)).rejects.toThrow("pnpm db:seed:demo --remove");
  });

  it("--fresh wipes categories, nominees and their photos, keeps codes, and reloads the file", async () => {
    await seedNominees(DATA);
    const [e] = await db().select().from(schema.elections);
    await db().insert(schema.categories).values({ electionId: e!.id, title: "Hand-made", sortOrder: 50 });
    await db().update(schema.categories).set({ title: "Edited title" }).where(eq(schema.categories.slug, "best-dancer-male"));
    const [img] = await db().insert(schema.images).values({ contentType: "image/webp", data: Buffer.from("x") }).returning();
    await db().update(schema.nominees).set({ photoUrl: `/api/images/${img!.id}` }).where(eq(schema.nominees.name, "Prince"));
    const [batch] = await db().insert(schema.codeBatches).values({ electionId: e!.id, label: "Printed", quantity: 1 }).returning();
    await db().insert(schema.voterCodes).values({ electionId: e!.id, batchId: batch!.id, code: "LM222222" });

    const r = await seedNominees(DATA, { fresh: true });
    expect(r.categories).toMatchObject({ pruned: 21, inserted: 20, updated: 0 });
    expect(r.changes).toEqual([]);
    expect(await counts()).toEqual({ elections: 1, categories: 20, nominees: 51 });
    const titles = (await db().select({ t: schema.categories.title }).from(schema.categories)).map((x) => x.t);
    expect(titles).not.toContain("Edited title");
    expect(titles).not.toContain("Hand-made");
    expect(await db().select().from(schema.images)).toHaveLength(0);
    expect(await db().select().from(schema.voterCodes)).toHaveLength(1); // printed slips still work
  });

  it("--fresh still refuses once anyone has voted", async () => {
    await seedNominees(DATA);
    const [e] = await db().select().from(schema.elections);
    await db().insert(schema.ballots).values({ electionId: e!.id });
    await expect(seedNominees(DATA, { fresh: true })).rejects.toThrow("Voting has started");
    expect((await counts()).categories).toBe(20);
  });

  it("dry-run can preview past an active demo without touching it", async () => {
    await seedNominees(DATA);
    await db().update(schema.elections).set({ isActive: false });
    await db().insert(schema.elections).values({ slug: "love-and-money-demo", title: "Demo", isActive: true });
    const r = await seedNominees(DATA, { dryRun: true, ignoreDemo: true });
    expect(r.electionActivated).toBe(true);
    const active = await db().select().from(schema.elections).where(eq(schema.elections.isActive, true));
    expect(active.map((x) => x.slug)).toEqual(["love-and-money-demo"]); // rolled back
  });

  it("matches admin reordering (1-based) without reporting changes", async () => {
    await seedNominees(DATA);
    // What the admin's reorder action writes for an unchanged order:
    const cats = await db().select().from(schema.categories).orderBy(asc(schema.categories.sortOrder));
    for (const [i, c] of cats.entries()) {
      await db().update(schema.categories).set({ sortOrder: i + 1 }).where(eq(schema.categories.id, c.id));
    }
    const r = await seedNominees(DATA);
    expect(r.changes).toEqual([]);
  });
});

describe("seed data validation (zod)", () => {
  it("rejects a category with only 1 nominee", () => {
    const bad = structuredClone(DATA);
    bad.categories[0]!.nominees = bad.categories[0]!.nominees.slice(0, 1);
    expect(nomineesSeedSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects a duplicate slug", () => {
    const bad = structuredClone(DATA);
    bad.categories[1]!.slug = bad.categories[0]!.slug;
    expect(nomineesSeedSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects duplicate names within a category", () => {
    const bad = structuredClone(DATA);
    bad.categories[0]!.nominees[1]!.name = bad.categories[0]!.nominees[0]!.name;
    expect(nomineesSeedSchema.safeParse(bad).success).toBe(false);
  });
});
