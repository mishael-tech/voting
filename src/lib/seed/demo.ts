import { randomUUID } from "node:crypto";
import { and, asc, count, eq, inArray, like, ne } from "drizzle-orm";
import { generateBatch } from "../admin/code-batches";
import { hashPassword } from "../admin/password";
import { getDb, schema } from "../db";
import { getBallot, votingStatus } from "../election";
import { submitBallot } from "../vote/submit";
import { SeedAbort, seedNominees, type NomineesSeed } from "./nominees";

/** The demo is its own election, so test votes can never mix with the real one. */
export const DEMO_SLUG = "love-and-money-demo";
export const DEMO_ADMIN_EMAIL = "demo.admin@lovemoney.test";
export const OFFICIAL_SLUG = "love-and-money-2026";

export type DemoOptions = {
  data: NomineesSeed; // categories + nominees to copy into the demo
  codes: number; // codes for committee members to vote with
  votes: number; // fake ballots so turnout/results aren't empty
  days: number; // how long voting stays open
  closed: boolean; // close voting straight away (to try Results + Reveal)
  reset: boolean; // delete an existing demo and rebuild it
  adminPassword: string; // password for the shared demo admin login
  ownerEmail?: string;
  ownerPassword?: string;
};

export type DemoResult =
  | { status: "exists"; electionTitle: string; unusedCodes: string[]; ballots: number }
  | {
      status: "created";
      electionTitle: string;
      categories: number;
      nominees: number;
      codes: string[];
      votesCast: number;
      closed: boolean;
      closesAt: Date;
      deactivated: string[];
      ownerCreated: string | null;
    };

async function demoElection() {
  const [e] = await getDb().select().from(schema.elections).where(eq(schema.elections.slug, DEMO_SLUG));
  return e ?? null;
}

async function unusedCodes(electionId: string, label: string) {
  const rows = await getDb()
    .select({ code: schema.voterCodes.code })
    .from(schema.voterCodes)
    .innerJoin(schema.codeBatches, eq(schema.codeBatches.id, schema.voterCodes.batchId))
    .where(and(eq(schema.voterCodes.electionId, electionId), eq(schema.voterCodes.status, "unused"), eq(schema.codeBatches.label, label)))
    .orderBy(asc(schema.voterCodes.code));
  return rows.map((r) => r.code);
}

const CODES_LABEL = "Demo: committee testing";
const VOTES_LABEL = "Demo: pre-filled votes";

export async function createDemo(opts: DemoOptions): Promise<DemoResult> {
  const db = getDb();
  const existing = await demoElection();
  if (existing && !opts.reset) {
    const [b] = await db.select({ n: count() }).from(schema.ballots).where(eq(schema.ballots.electionId, existing.id));
    return { status: "exists", electionTitle: existing.title, unusedCodes: await unusedCodes(existing.id, CODES_LABEL), ballots: b?.n ?? 0 };
  }
  if (existing) await removeDemo({ reactivate: false });

  // Safety: the demo takes over as the active election. Never do that to a real vote in progress.
  const others = await db
    .select()
    .from(schema.elections)
    .where(and(eq(schema.elections.isActive, true), ne(schema.elections.slug, DEMO_SLUG)));
  for (const o of others) {
    const [b] = await db.select({ n: count() }).from(schema.ballots).where(eq(schema.ballots.electionId, o.id));
    if ((b?.n ?? 0) > 0) {
      throw new SeedAbort(`"${o.title}" already has ${b!.n} real ballot(s). The demo would hide it from voters, so it won't run.`);
    }
    const st = votingStatus(o);
    if (st === "open" || st === "scheduled") {
      throw new SeedAbort(
        `"${o.title}" has its voting window ${st === "open" ? "open right now" : "scheduled"}. ` +
          "The demo would take its place, so it won't run. Clear that window in Settings first, or test on a separate database.",
      );
    }
  }

  const now = Date.now();
  const closesAt = new Date(now + opts.days * 24 * 60 * 60 * 1000);
  await db.transaction(async (tx) => {
    if (others.length) {
      await tx.update(schema.elections).set({ isActive: false }).where(inArray(schema.elections.id, others.map((o) => o.id)));
    }
    await tx.insert(schema.elections).values({
      slug: DEMO_SLUG,
      isActive: true,
      title: "Love & Money Awards 2026 · DEMO",
      tagline: "Test run · votes here don't count",
      accessMode: "code",
      opensAt: new Date(now - 60_000),
      closesAt,
    });
  });

  // Same categories and nominees as the real list, copied into the demo election.
  const seeded = await seedNominees({ ...opts.data, election: { slug: DEMO_SLUG, title: "Love & Money Awards 2026 · DEMO" } });
  const [demo] = await db.select().from(schema.elections).where(eq(schema.elections.slug, DEMO_SLUG));

  // Logins: the owner (only if there are no admins at all yet) and a shared demo admin.
  let ownerCreated: string | null = null;
  const [{ n: adminCount } = { n: 0 }] = await db.select({ n: count() }).from(schema.admins);
  if (adminCount === 0 && opts.ownerEmail && opts.ownerPassword) {
    await db.insert(schema.admins).values({
      email: opts.ownerEmail.trim().toLowerCase(),
      name: "Owner",
      role: "owner",
      passwordHash: await hashPassword(opts.ownerPassword),
    });
    ownerCreated = opts.ownerEmail;
  }
  const demoHash = await hashPassword(opts.adminPassword);
  await db
    .insert(schema.admins)
    .values({ email: DEMO_ADMIN_EMAIL, name: "Demo Admin", role: "admin", passwordHash: demoHash, mustChangePassword: false })
    .onConflictDoUpdate({ target: schema.admins.email, set: { passwordHash: demoHash, role: "admin", mustChangePassword: false } });

  // Codes for the committee.
  if (opts.codes > 0) {
    await generateBatch({ electionId: demo!.id, label: CODES_LABEL, quantity: opts.codes, requestId: randomUUID(), adminId: null });
  }

  // Fake ballots, cast through the real submit path (so they behave exactly like real votes).
  let votesCast = 0;
  if (opts.votes > 0) {
    const { batchId } = await generateBatch({ electionId: demo!.id, label: VOTES_LABEL, quantity: opts.votes, requestId: randomUUID(), adminId: null });
    const codes = await db.select({ id: schema.voterCodes.id }).from(schema.voterCodes).where(eq(schema.voterCodes.batchId, batchId));
    const ballot = await getBallot(demo!.id);
    for (const c of codes) {
      const picks = ballot
        .filter(() => Math.random() > 0.1) // ~10% skip each category
        .map((cat) => {
          // Lean towards earlier nominees so most categories have a clear winner (some ties still happen).
          const w = cat.nominees.map((_, i) => 1 / (i + 1));
          let r = Math.random() * w.reduce((a, b) => a + b, 0);
          const idx = w.findIndex((x) => (r -= x) <= 0);
          return { categoryId: cat.id, nomineeId: cat.nominees[Math.max(0, idx)]!.id };
        });
      if (picks.length === 0) picks.push({ categoryId: ballot[0]!.id, nomineeId: ballot[0]!.nominees[0]!.id });
      const r = await submitBallot(demo!.id, { mode: "code", codeId: c.id }, { submissionId: randomUUID(), picks });
      if (r.ok) votesCast++;
    }
  }

  let finalClose = closesAt;
  if (opts.closed) {
    finalClose = new Date();
    await db.update(schema.elections).set({ closesAt: finalClose }).where(eq(schema.elections.id, demo!.id));
  }

  return {
    status: "created",
    electionTitle: demo!.title,
    categories: seeded.categories.total,
    nominees: seeded.nominees.total,
    codes: await unusedCodes(demo!.id, CODES_LABEL),
    votesCast,
    closed: opts.closed,
    closesAt: finalClose,
    deactivated: others.map((o) => o.title),
    ownerCreated,
  };
}

/**
 * Deletes the demo election and everything in it (codes, ballots, votes, photos uploaded to it)
 * plus the demo admin login. Then re-activates the official election if nothing else is active.
 */
export async function removeDemo(opts: { reactivate?: boolean } = {}): Promise<{ removed: boolean; reactivated: string | null }> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [demo] = await tx.select().from(schema.elections).where(eq(schema.elections.slug, DEMO_SLUG));
    if (demo) {
      // Photos stored in the DB ("db" storage provider) for demo nominees and the demo logo.
      const photos = await tx
        .select({ url: schema.nominees.photoUrl })
        .from(schema.nominees)
        .innerJoin(schema.categories, eq(schema.categories.id, schema.nominees.categoryId))
        .where(and(eq(schema.categories.electionId, demo.id), like(schema.nominees.photoUrl, "/api/images/%")));
      const ids = [...photos.map((p) => p.url), demo.logoUrl]
        .filter((u): u is string => !!u && u.startsWith("/api/images/"))
        .map((u) => u.slice("/api/images/".length))
        .filter((id) => /^[0-9a-f-]{36}$/i.test(id));
      // Votes reference categories without cascade, so remove ballots (and their votes) first.
      await tx.delete(schema.ballots).where(eq(schema.ballots.electionId, demo.id));
      await tx.delete(schema.elections).where(eq(schema.elections.id, demo.id));
      if (ids.length) await tx.delete(schema.images).where(inArray(schema.images.id, ids));
    }
    await tx.delete(schema.admins).where(eq(schema.admins.email, DEMO_ADMIN_EMAIL));

    let reactivated: string | null = null;
    if (opts.reactivate !== false) {
      const [active] = await tx.select().from(schema.elections).where(eq(schema.elections.isActive, true));
      if (!active) {
        const [official] = await tx.select().from(schema.elections).where(eq(schema.elections.slug, OFFICIAL_SLUG));
        if (official) {
          await tx.update(schema.elections).set({ isActive: true }).where(eq(schema.elections.id, official.id));
          reactivated = official.title;
        }
      }
    }
    return { removed: !!demo, reactivated };
  });
}
