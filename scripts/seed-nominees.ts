// pnpm db:seed:nominees [--fresh] [--dry-run] [--overwrite] [--prune] [--yes] [--file seed/nominees.seed.json]
//
// Loads the committee's official categories and nominees. Clears the demo first. Safe to re-run.
import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../src/lib/db";
import { DEMO_SLUG, removeDemo } from "../src/lib/seed/demo";
import { formatSeedSummary, nomineesSeedSchema, SeedAbort, seedNominees } from "../src/lib/seed/nominees";
import { checkDatabase, CliError, describeDb, flagValue, hasFlag, isRemoteDb, rejectUnknownFlags, run } from "./lib/cli";

const HELP = `
Seed the official Love & Money categories and nominees.

  pnpm db:seed:nominees             delete the demo (if any), then load / update from seed/nominees.seed.json
  pnpm db:seed:nominees --fresh     clean slate: delete ALL categories and nominees in the official election first
                                    (voting codes are kept, in case slips are printed)
  pnpm db:seed:nominees --dry-run   show what would change, write nothing
  pnpm db:seed:nominees --overwrite apply the file's values to rows that differ (e.g. edited in the admin)
  pnpm db:seed:nominees --prune     also delete categories/nominees that aren't in the file
  pnpm db:seed:nominees --file x    use a different JSON file
  --yes                             required to delete the demo on a remote database

It refuses to run once anyone has voted in the official election. After that, edit names in the admin panel.
`;

run(async () => {
  if (hasFlag("help")) return void console.log(HELP);
  rejectUnknownFlags(["fresh", "dry-run", "prune", "overwrite", "yes", "file=", "help"]);
  const dryRun = hasFlag("dry-run");
  const fresh = hasFlag("fresh");
  const file = path.resolve(flagValue("file") ?? "seed/nominees.seed.json");
  if (!existsSync(file)) throw new CliError(`Seed file not found: ${file}`);

  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new CliError(`${path.basename(file)} isn't valid JSON: ${(e as Error).message}`);
  }
  const parsed = nomineesSeedSchema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".") || "(file)"}: ${i.message}`).join("\n");
    throw new CliError(`Invalid seed data in ${path.basename(file)}:\n${issues}\nNothing was changed.`);
  }

  console.log(`Database: ${describeDb()}`);
  await checkDatabase();

  // 1. Clear the demo first, so test data never sits next to the real list.
  const [demo] = await getDb().select().from(schema.elections).where(eq(schema.elections.slug, DEMO_SLUG));
  if (demo) {
    if (dryRun) {
      console.log(`Would delete the demo election "${demo.title}" first (dry run: kept). Preview below assumes it's gone.`);
    } else {
      if (isRemoteDb() && !hasFlag("yes")) {
        throw new CliError(
          `The demo election "${demo.title}" exists on this remote database (${describeDb()}).\n` +
            "  This command deletes it first (test votes, codes, demo login). Re-run with --yes to go ahead.",
        );
      }
      await removeDemo();
      console.log("✔ Deleted the demo election (test votes, codes, demo photos, demo admin login).");
    }
  }

  // 2. Load the real list.
  try {
    const r = await seedNominees(parsed.data, {
      fresh,
      prune: hasFlag("prune"),
      overwrite: hasFlag("overwrite"),
      dryRun,
      ignoreDemo: dryRun && !!demo,
    });
    if (fresh && r.categories.pruned) console.log(`${dryRun ? "Would clear" : "✔ Cleared"} ${r.categories.pruned} existing categories (fresh start).`);
    if (r.changes.length) console.log(`${dryRun ? "Would update" : "Updated"}:\n${r.changes.join("\n")}`);
    for (const w of r.warnings) console.warn(`⚠ ${w}`);
    console.log(`✔ ${formatSeedSummary(r)}`);
    if (dryRun) return;
    if (r.electionCreated) console.log(`✔ Created the election "${parsed.data.election.title}".`);
    if (r.electionActivated) console.log(`✔ "${parsed.data.election.title}" is the active election.`);
    console.log("\nNext: sign in at /admin → Settings → set the voting window, then Codes → generate a batch.");
  } catch (e) {
    if (e instanceof SeedAbort) {
      throw new CliError(`${e.message}\nThe official list was not changed${demo && !dryRun ? " (the demo was already deleted)" : ""}.`);
    }
    throw e;
  }
});
