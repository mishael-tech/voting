// pnpm db:seed:demo [--codes 30] [--votes 0] [--days 14] [--closed] [--reset] [--remove] [--yes]
//
// A practice election for the committee to try everything before the real vote.
import "dotenv/config";
import { randomInt } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { codeLink, formatCode } from "../src/lib/code-format";
import { createDemo, DEMO_ADMIN_EMAIL, removeDemo } from "../src/lib/seed/demo";
import { nomineesSeedSchema, SeedAbort } from "../src/lib/seed/nominees";
import { formatWAT } from "../src/lib/time";
import { args, checkDatabase, CliError, describeDb, flagValue, hasFlag, intFlag, isRemoteDb, rejectUnknownFlags, run } from "./lib/cli";

const HELP = `
Set up a DEMO election for the committee to test (separate from the real one).

  pnpm db:seed:demo                     create the demo (30 codes, open for 14 days)
  pnpm db:seed:demo --votes 40          also cast 40 fake ballots so results aren't empty
  pnpm db:seed:demo --votes 40 --closed ...and close voting, to try Results, ties and the Reveal
  pnpm db:seed:demo --codes 50          number of codes for testers (default 30)
  pnpm db:seed:demo --days 7            how long voting stays open (default 14)
  pnpm db:seed:demo --reset             delete the existing demo and build a fresh one
  pnpm db:seed:demo --remove            delete the demo only (db:seed:nominees also does this)
  --yes                                 required when DATABASE_URL points at a remote database

The demo uses the real categories and nominees from seed/nominees.seed.json,
so testers can also check the spelling of every name.
`;

const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

function password(): string {
  const a = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 12 }, () => a[randomInt(a.length)]).join("");
}

run(async () => {
  if (hasFlag("help")) return void console.log(HELP);
  rejectUnknownFlags(["codes=", "votes=", "days=", "closed", "reset", "remove", "yes", "file=", "help"]);
  const remove = hasFlag("remove");
  if (remove && args.some((a) => ["--codes", "--votes", "--days", "--closed", "--reset"].includes(a))) {
    throw new CliError("--remove can't be combined with other options.");
  }
  const codes = intFlag("codes", 30, 0, 2000);
  const votes = intFlag("votes", 0, 0, 2000);
  const days = intFlag("days", 14, 1, 90);
  const closed = hasFlag("closed");
  if (closed && votes === 0) console.warn("⚠ --closed without --votes: results will be empty. Try --votes 40 --closed.");

  console.log(`Database: ${describeDb()}`);
  if (isRemoteDb() && !hasFlag("yes")) {
    throw new CliError(
      `This is a remote database (${describeDb()}).\n` +
        `  The demo ${remove ? "will be deleted" : "will become the active election"} there, and everyone with the link will see it.\n` +
        "  If that's what you want, re-run with --yes",
    );
  }
  await checkDatabase();

  if (remove) {
    const r = await removeDemo();
    console.log(r.removed ? "✔ Demo election deleted (codes, test votes, demo photos and the demo admin login)." : "Nothing to remove: there is no demo election.");
    if (r.reactivated) console.log(`✔ "${r.reactivated}" is the active election again.`);
    else console.log("Next: pnpm db:seed:nominees to load the official list.");
    return;
  }

  const file = path.resolve(flagValue("file") ?? "seed/nominees.seed.json");
  if (!existsSync(file)) throw new CliError(`Seed file not found: ${file}`);
  const parsed = nomineesSeedSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (!parsed.success) throw new CliError(`Invalid seed data in ${path.basename(file)}: ${parsed.error.issues[0]?.message}`);

  const adminPassword = password();
  let r;
  try {
    r = await createDemo({
      data: parsed.data,
      codes,
      votes,
      days,
      closed,
      reset: hasFlag("reset"),
      adminPassword,
      ownerEmail: process.env.ADMIN_EMAIL,
      ownerPassword: process.env.ADMIN_PASSWORD,
    });
  } catch (e) {
    if (e instanceof SeedAbort) throw new CliError(`${e.message}\nNothing was changed.`);
    throw e;
  }

  if (r.status === "exists") {
    console.log(`\nThe demo already exists ("${r.electionTitle}", ${r.ballots} ballots so far). Nothing was changed.`);
    console.log(`Unused tester codes: ${r.unusedCodes.length}`);
    for (const c of r.unusedCodes.slice(0, 10)) console.log(`  ${formatCode(c)}   ${codeLink(appUrl, c)}`);
    console.log("\nTo start over (new codes, new demo admin password): pnpm db:seed:demo --reset");
    return;
  }

  const line = "─".repeat(64);
  console.log(`\n${line}\n DEMO READY · ${r.electionTitle}\n${line}`);
  console.log(` ${r.categories} categories · ${r.nominees} nominees (copied from the official list)`);
  if (r.deactivated.length) console.log(` Paused while the demo runs: ${r.deactivated.join(", ")} (comes back with --remove)`);
  console.log(
    r.closed
      ? ` Voting is CLOSED (${r.votesCast} fake ballots). Results and Reveal are unlocked.`
      : ` Voting is OPEN until ${formatWAT(r.closesAt)} (WAT)${r.votesCast ? ` · ${r.votesCast} fake ballots already cast` : ""}`,
  );
  console.log(`\n VOTE        ${appUrl}/vote`);
  console.log(` ADMIN       ${appUrl}/admin`);
  console.log(`   Demo admin login: ${DEMO_ADMIN_EMAIL} / ${adminPassword}   (shown once)`);
  if (r.ownerCreated) console.log(`   Owner login: ${r.ownerCreated} / the ADMIN_PASSWORD from your .env`);
  else console.log("   Owners/admins you already created can sign in as usual.");
  if (r.codes.length) {
    console.log(`\n ${r.codes.length} TESTER CODES (one per person; each votes once):`);
    r.codes.forEach((c, i) => console.log(`  ${String(i + 1).padStart(3)}. ${formatCode(c)}   ${codeLink(appUrl, c)}`));
    console.log("   (Also in Admin → Codes: Print slips, CSV, Copy for WhatsApp.)");
  }
  console.log(`\n WHEN TESTING IS DONE\n   pnpm db:seed:nominees   (deletes this demo, then loads the real list)\n${line}`);
});
