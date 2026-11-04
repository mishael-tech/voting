import { and, count, eq, inArray, isNull, ne, notInArray, or } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db";

/* ------------------------------ Data validation ------------------------------ */

// Names are kept exactly as the committee wrote them: no trimming or case changes.
const exactName = z
  .string()
  .min(1)
  .max(80)
  .refine((s) => s === s.trim(), "Name has leading or trailing spaces");

export const nomineesSeedSchema = z
  .object({
    election: z.object({
      slug: z.string().regex(/^[a-z0-9-]+$/),
      title: z.string().min(1).max(80),
    }),
    categories: z
      .array(
        z.object({
          slug: z.string().regex(/^[a-z0-9-]+$/, "Slug must be lowercase letters, digits and dashes"),
          title: z.string().min(1).max(80),
          award: z.string().min(1).max(80),
          division: z.enum(["male", "female"]),
          award_order: z.number().int().min(0),
          sort_order: z.number().int().min(0),
          nominees: z
            .array(z.object({ name: exactName, sort_order: z.number().int().min(0) }))
            .min(2, "Every category needs at least 2 nominees")
            .refine((ns) => new Set(ns.map((n) => n.name)).size === ns.length, "Duplicate nominee name in category"),
        }),
      )
      .min(1)
      .refine((cs) => new Set(cs.map((c) => c.slug)).size === cs.length, "Category slugs must be unique"),
  })
  .strict();

export type NomineesSeed = z.infer<typeof nomineesSeedSchema>;

/* ------------------------------ Seed ------------------------------ */

/** A safe, expected stop (nothing was written). The message is meant for the person running the script. */
export class SeedAbort extends Error {}

/** Thrown inside the transaction to roll back a --dry-run. */
class DryRunRollback extends Error {
  constructor(public result: SeedResult) {
    super("dry run");
  }
}

export type SeedResult = {
  electionCreated: boolean;
  electionActivated: boolean;
  dryRun: boolean;
  categories: { total: number; inserted: number; updated: number; pruned: number };
  nominees: { total: number; inserted: number; updated: number; pruned: number };
  warnings: string[];
  /** Existing rows whose values differ from the file ("field: old → new"). */
  changes: string[];
};

export type SeedOptions = {
  /** Apply the file's values to existing categories/nominees that differ (e.g. after edits in the admin panel). */
  overwrite?: boolean;
  /** Delete categories/nominees in this election that aren't in the data. */
  prune?: boolean;
  /** Work out every change, then roll back. */
  dryRun?: boolean;
  /** Delete ALL categories and nominees in this election first (and their stored photos), then load the file. */
  fresh?: boolean;  /** Dry-run preview only: act as if the demo election were already removed. */
  ignoreDemo?: boolean;
};

/**
 * Upserts the categories and nominees in ONE transaction.
 * Categories match by (election, slug); nominees by (category, name).
 * Refuses to run once any ballot exists for the election.
 */
export async function seedNominees(data: NomineesSeed, opts: SeedOptions = {}): Promise<SeedResult> {
  const parsed = nomineesSeedSchema.parse(data);
  try {
    return await getDb().transaction(async (tx) => {
      const result: SeedResult = {
        electionCreated: false,
        electionActivated: false,
        dryRun: !!opts.dryRun,
        categories: { total: parsed.categories.length, inserted: 0, updated: 0, pruned: 0 },
        nominees: { total: 0, inserted: 0, updated: 0, pruned: 0 },
        warnings: [],
        changes: [],
      };

      // 1. Election, by slug. Other elections are never changed.
      let [election] = await tx
        .select()
        .from(schema.elections)
        .where(eq(schema.elections.slug, parsed.election.slug))
        .for("update");
      let [otherActive] = await tx
        .select()
        .from(schema.elections)
        .where(
          and(
            eq(schema.elections.isActive, true),
            election ? ne(schema.elections.id, election.id) : undefined,
          ),
        );
      if (opts.ignoreDemo && opts.dryRun && otherActive?.slug === "love-and-money-demo") {
        // Preview as if the demo were gone (rolled back at the end of the dry run).
        await tx.update(schema.elections).set({ isActive: false }).where(eq(schema.elections.id, otherActive.id));
        otherActive = undefined;
      }
      const blockedBy = (what: string) =>
        new SeedAbort(
          `Another election is active ("${otherActive!.title}", slug ${otherActive!.slug}), so this one can't be ${what}. ` +
            (otherActive!.slug === "love-and-money-demo"
              ? "Remove the demo first: pnpm db:seed:demo --remove"
              : "Deactivate it first; this seed won't change other elections."),
        );

      if (!election) {
        if (otherActive) throw blockedBy("created as the active election");
        [election] = await tx
          .insert(schema.elections)
          .values({ slug: parsed.election.slug, title: parsed.election.title, accessMode: "code", isActive: true })
          .returning();
        result.electionCreated = true;
      } else if (!election.isActive) {
        // Exists but switched off (e.g. while the demo was active). Bring it back if nothing else is active.
        if (otherActive) throw blockedBy("re-activated");
        await tx.update(schema.elections).set({ isActive: true, updatedAt: new Date() }).where(eq(schema.elections.id, election.id));
        result.electionActivated = true;
      }
      const electionId = election!.id;

      // 2. Guard: never edit a ballot that people are voting on.
      const [ballots] = await tx
        .select({ n: count() })
        .from(schema.ballots)
        .where(eq(schema.ballots.electionId, electionId));
      if ((ballots?.n ?? 0) > 0) {
        throw new SeedAbort("Voting has started; edit nominees in the admin panel instead.");
      }

      // 2b. --fresh: clean slate. Codes are kept (slips may already be printed).
      if (opts.fresh) {
        const photos = await tx
          .select({ url: schema.nominees.photoUrl })
          .from(schema.nominees)
          .innerJoin(schema.categories, eq(schema.categories.id, schema.nominees.categoryId))
          .where(eq(schema.categories.electionId, electionId));
        const imageIds = photos
          .map((p) => p.url)
          .filter((u): u is string => !!u && u.startsWith("/api/images/"))
          .map((u) => u.slice("/api/images/".length))
          .filter((id) => /^[0-9a-f-]{36}$/i.test(id));
        const removed = await tx
          .delete(schema.categories)
          .where(eq(schema.categories.electionId, electionId))
          .returning({ id: schema.categories.id });
        if (imageIds.length) await tx.delete(schema.images).where(inArray(schema.images.id, imageIds));
        result.categories.pruned = removed.length;
      }

      // 3. Categories.
      const existing = await tx.select().from(schema.categories).where(eq(schema.categories.electionId, electionId));
      const bySlug = new Map(existing.filter((c) => c.slug).map((c) => [c.slug!, c]));
      const categoryIds = new Map<string, string>();

      for (const c of parsed.categories) {
        const want = { title: c.title, awardGroup: c.award, division: c.division, sortOrder: c.sort_order };
        const cur = bySlug.get(c.slug);
        if (!cur) {
          const [row] = await tx
            .insert(schema.categories)
            .values({ electionId, slug: c.slug, ...want })
            .returning({ id: schema.categories.id });
          categoryIds.set(c.slug, row!.id);
          result.categories.inserted++;
        } else {
          categoryIds.set(c.slug, cur.id);
          const diffs = [
            cur.title !== want.title && `title "${cur.title}" → "${want.title}"`,
            cur.awardGroup !== want.awardGroup && `award "${cur.awardGroup ?? ""}" → "${want.awardGroup}"`,
            cur.division !== want.division && `division ${cur.division ?? "none"} → ${want.division}`,
            cur.sortOrder !== want.sortOrder && `position ${cur.sortOrder} → ${want.sortOrder}`,
          ].filter(Boolean);
          if (diffs.length) {
            result.changes.push(`  ${c.title}: ${diffs.join("; ")}`);
            await tx.update(schema.categories).set(want).where(eq(schema.categories.id, cur.id));
            result.categories.updated++;
          }
        }
      }

      // 4. Nominees. Photos and subtitles added later by admins are left alone.
      const renames: string[] = [];
      for (const c of parsed.categories) {
        const categoryId = categoryIds.get(c.slug)!;
        const curNoms = await tx.select().from(schema.nominees).where(eq(schema.nominees.categoryId, categoryId));
        const byName = new Map(curNoms.map((n) => [n.name, n]));
        const keep = c.nominees.map((n) => n.name);
        const stale = curNoms.filter((n) => !keep.includes(n.name));
        const missing = c.nominees.filter((n) => !byName.has(n.name));

        // A name in the file that's missing from the DB *and* a DB name that's missing from the file
        // usually means someone fixed the spelling in the admin panel. Inserting would put both on the ballot.
        if (!opts.prune && stale.length && missing.length) {
          renames.push(
            `  "${c.title}": file has ${missing.map((n) => `"${n.name}"`).join(", ")}; ` +
              `database has ${stale.map((n) => `"${n.name}"`).join(", ")}`,
          );
          continue;
        }

        for (const n of c.nominees) {
          result.nominees.total++;
          const cur = byName.get(n.name);
          if (!cur) {
            await tx.insert(schema.nominees).values({ categoryId, name: n.name, sortOrder: n.sort_order });
            result.nominees.inserted++;
          } else if (cur.sortOrder !== n.sort_order) {
            result.changes.push(`  ${c.title} › ${n.name}: position ${cur.sortOrder} → ${n.sort_order}`);
            await tx.update(schema.nominees).set({ sortOrder: n.sort_order }).where(eq(schema.nominees.id, cur.id));
            result.nominees.updated++;
          }
        }

        if (stale.length) {
          if (opts.prune) {
            await tx
              .delete(schema.nominees)
              .where(and(eq(schema.nominees.categoryId, categoryId), notInArray(schema.nominees.name, keep)));
            result.nominees.pruned += stale.length;
          } else {
            result.warnings.push(`Nominees not in the file (kept) in "${c.title}": ${stale.map((n) => n.name).join(", ")}`);
          }
        }
      }
      // Existing rows that differ: maybe the file changed, maybe someone edited them in the admin panel.
      // Never overwrite those silently.
      if (result.changes.length && !opts.overwrite && !opts.dryRun) {
        throw new SeedAbort(
          `${result.changes.length} existing row(s) differ from the file (maybe edited in the admin panel):\n` +
            result.changes.slice(0, 25).join("\n") +
            (result.changes.length > 25 ? `\n  …and ${result.changes.length - 25} more` : "") +
            "\nTo keep the database as it is, update seed/nominees.seed.json to match." +
            "\nTo apply the file's values instead, re-run with --overwrite (preview first with --dry-run).",
        );
      }
      if (renames.length) {
        throw new SeedAbort(
          "Some names differ between the file and the database (probably fixed in the admin panel).\n" +
            "Re-running would add the old spelling back as a second nominee:\n" +
            renames.join("\n") +
            "\nUpdate seed/nominees.seed.json to match, or run with --prune to replace the database names with the file's.",
        );
      }

      // 5. Categories in this election that aren't in the data.
      const seededSlugs = parsed.categories.map((c) => c.slug);
      const staleCats = existing.filter((c) => !c.slug || !seededSlugs.includes(c.slug));
      if (staleCats.length) {
        if (opts.prune) {
          await tx
            .delete(schema.categories)
            .where(
              and(
                eq(schema.categories.electionId, electionId),
                or(isNull(schema.categories.slug), notInArray(schema.categories.slug, seededSlugs)),
              ),
            );
          result.categories.pruned = staleCats.length;
        } else {
          result.warnings.push(
            `Categories not in the file (kept; run with --prune to remove): ${staleCats.map((c) => c.title).join(", ")}`,
          );
        }
      }

      if (opts.dryRun) throw new DryRunRollback(result);
      return result;
    });
  } catch (e) {
    if (e instanceof DryRunRollback) return e.result;
    throw e;
  }
}

export function formatSeedSummary(r: SeedResult): string {
  const c = r.categories;
  const n = r.nominees;
  const pruned = (x: number) => (x ? `, ${x} pruned` : "");
  return (
    `${r.dryRun ? "[dry run, nothing written] " : ""}` +
    `${c.total} categories (${c.inserted} inserted, ${c.updated} updated${pruned(c.pruned)}), ` +
    `${n.total} nominees (${n.inserted} inserted, ${n.updated} updated${pruned(n.pruned)})`
  );
}
