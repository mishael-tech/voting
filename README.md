# Love & Money Voting

A standalone, mobile-first voting app for the **Love & Money award night (11 December 2026)**.
The committee enters categories and nominees and hands out one-time codes. Youths vote on
their phones, and the nominee with the most votes in each category wins. Results stay hidden
until voting closes, then go up on a projector.

It runs at **$0** on free tiers: Vercel or Netlify, plus a free Postgres (Neon or Supabase).

- [DEPLOY.md](DEPLOY.md): free-tier deployment
- [RUNBOOK.md](RUNBOOK.md): committee operations before, during and after voting
- [PLAN.md](PLAN.md): structure, milestones and design decisions

## Features

**Voters** (`/vote`)
- Enter a code (or scan the slip QR, which prefills it). Input auto-uppercases and auto-formats to `LM-XXX-XXX`.
- One category per screen: tap a nominee, a check appears, and the ballot auto-advances after 400ms. Back, Skip and Next sit in a sticky thumb-zone bar, and swipe works too.
- A bottom sheet lets voters jump to any category. A review screen comes before submit.
- Picks save to the phone as voters go, so a voter who leaves resumes later ("Welcome back").
- Offline banner. Submit retries with backoff and waits for a connection if the phone is offline.
- Screens for: not open yet (with countdown), paused, closed, invalid/used/void code, rate-limited, and server error with retry.
- Light and dark themes follow the system setting. Respects reduced motion.

**Committee** (`/admin`)
- **Overview:** status, voting window, live turnout (polls every 15s) with a ballots-over-time sparkline, pause/resume, close now, pre-flight checklist, and a preview of the ballot that never saves votes.
- **Categories:** add, rename, delete, reorder (drag or up/down), inline nominees, bulk paste, and photos (cropped to 640×640 WebP ≤120KB in the browser). Editing locks to typo fixes and photos once the first ballot is cast.
- **Codes:** generate batches of 1–2000 at any time (idempotent), filter, search and void, CSV export, *Copy for WhatsApp*, and printable A4 slips (3×7 per page with QR codes).
- **Results:** locked until voting closes. Then ranked tallies with bars, **TIE** badges, tie resolution with a required note, and CSV export.
- **Reveal:** full-screen projector mode. Space/→/click to advance, ← to go back, F for full screen. The committee chooses the category order. Each category shows its title, then nominees one by one, a suspense beat, and the winner.
- **Settings:** branding (name, tagline, accent colour with an AA contrast check, logo, closing line), ballot options, access mode and window (owner only), and committee accounts (owner only).

## Architecture

```
Browser ── Next.js App Router (Vercel / Netlify functions, Node runtime)
              ├─ Server components render pages with data (fast first paint on 3G)
              ├─ Route handlers: /api/vote/{session,ballot,submit}, /api/admin/*, /api/health
              ├─ Server actions for admin mutations (built-in origin check = CSRF protection)
              └─ middleware.ts: admin route guard + sliding 12h session
           ── Postgres (Neon / Supabase) via postgres-js + Drizzle ORM
           ── Image storage adapter: db (default) | cloudinary | vercel-blob | supabase
```

- **Stateless:** no long-running processes, no in-memory state, no required cron jobs. Whether voting is open is computed from `opens_at`, `closes_at` and `is_paused` on every request.
- **Sessions:** signed (`jose`, HS256), httpOnly, SameSite=Lax cookies, Secure in production. The voter session lasts 2h. The admin session lasts 12h, with sliding renewal.
- **Rate limits** live in Postgres (`rate_limits`): 10 failed code attempts per IP hash per 10 minutes, 5 failed logins per email per 15 minutes, and an optional per-IP-hash hourly cap in link mode. Raw IPs are never stored; only `sha256(salt + ip)`.
- **Passwords:** argon2id (`@node-rs/argon2`, prebuilt binaries). No public sign-up and no reset email. The owner resets passwords from Settings.
- **Security headers:** CSP, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `nosniff`, and `no-store` on admin pages.
- **Audit log:** batches generated, codes voided or exported, settings changed, pause/close, results viewed or exported, ties resolved, admins added or removed.

### Atomic submit

In code mode, a ballot is submitted in **one SQL statement**. That statement claims the code
(`unused → used`), inserts the ballot and inserts all votes, and only does so while the election
is open. A single statement is atomic on any driver, including HTTP drivers that lack
interactive transactions. Twenty concurrent submits with the same code produce exactly one
ballot; this is tested.

The voter's device sends a `submissionId` (UUID), which becomes the ballot's ID. If a double
tap or a lost response causes a retry, the code is already used **and** that ballot exists, so
the voter sees success instead of "already used".

## Anonymity guarantee

**The database contains no link between a voting code and a ballot.**

- `ballots` has no column referencing `voter_codes`, and no foreign key joins them, in either direction. A test asserts this.
- Codes carry no names, phone numbers or emails.
- The code is marked `used` and an unrelated ballot is inserted in the same statement.
- Timestamps are coarsened so they can't be matched up: a code's `used_at` is rounded to the **hour**, and a ballot's `submitted_at` to the **minute**.
- The code ID lives only in the voter's signed, httpOnly session cookie, which is deleted after submit. It is never logged.
- The local draft is keyed by a one-way hash, not the code.

Limitation: someone with direct, low-level access to the database server could in theory
infer insertion order from physical storage, or from logs if statement logging were turned on.
The app never exposes this, and free-tier managed Postgres doesn't log statement parameters by
default.

## Seeding: demo for testing, then the real list

There are two seed commands. `pnpm db:seed` on its own just lists them.

### 1. Demo, for the committee to test and give feedback

```bash
pnpm db:seed:demo                       # demo election: real names, 30 tester codes, open 14 days
pnpm db:seed:demo --votes 40            # + 40 fake ballots so turnout/results aren't empty
pnpm db:seed:demo --votes 40 --closed   # ...and close voting, to try Results, ties and the Reveal
pnpm db:seed:demo --reset               # throw the demo away and build a fresh one
pnpm db:seed:demo --remove              # delete the demo completely (before going live)
pnpm db:seed:demo --help
```

- The demo is a **separate election** (`love-and-money-demo`) that uses the **real** categories and nominees, so testers can check every name's spelling too. Test votes never touch the real election.
- It prints the vote and admin links, a shared **demo admin** login (`demo.admin@lovemoney.test` with a random password, shown once), and one code per tester.
- While the demo runs, it is the active election. The official election is paused and comes back on `--remove`. `--remove` also deletes the demo's codes, test votes, uploaded photos and the demo admin login.
- **Safety:** the demo won't start if the real election already has ballots or has an open or scheduled voting window. On a remote database (Neon/Supabase) it needs `--yes`.

### 2. The official list

```bash
pnpm db:seed:nominees             # clears the demo, then loads / updates seed/nominees.seed.json
pnpm db:seed:nominees --fresh     # clean slate: also wipes the official categories + nominees first
pnpm db:seed:nominees --dry-run   # show what would change, write nothing
pnpm db:seed:nominees --overwrite # apply the file's values where the database differs
pnpm db:seed:nominees --prune     # also delete categories/nominees that aren't in the file
```

`seed/nominees.seed.json` holds the committee's approved list: 10 awards × Male/Female = 20
categories and 51 nominees. Names are stored exactly as written.

- **The demo is deleted first, automatically** (test votes, codes, demo photos, demo login). On a remote database this needs `--yes`.
- `--fresh` deletes every category and nominee in the official election, plus their uploaded photos, before loading the file. Use it for a clean slate. Voting codes are kept, in case slips are already printed.
- It targets the election `love-and-money-2026`. It creates the election if needed (active, code mode, no voting window), or re-activates it if it was switched off. It never changes other elections,.
- One transaction. The file is validated first: every category needs 2+ nominees, slugs must be unique, and no category may repeat a name.
- **It refuses to run once anyone has voted.** After that, edit in the admin panel.
- **It never silently overwrites admin edits.** If an existing category or nominee differs from the file (a title fixed in the admin, a reorder), it stops and lists the differences. Fix the file, or use `--overwrite`. If a name was corrected in the admin panel, it stops too, instead of adding the old spelling as a second nominee.
- Without `--prune`, extra categories or nominees are kept and listed as warnings. Photos and subtitles added in the admin are always kept.
- If the database is unreachable, missing tables or rejecting the password, the scripts say so and tell you the fix (for example, "start Docker Desktop, then `docker start lm-voting-pg`").

Each category has an `award_group` ("Most Influential") and a `division` (male/female). The
ballot shows the award as the heading with a Male/Female pill, the jump sheet groups rows by
award, and the reveal runs award by award, Male then Female. Admins can edit both fields on the
Categories tab.

## Local setup

Requirements: Node 20+, pnpm 12 (`corepack enable`), and Docker (for a local Postgres) or any Postgres URL.

```bash
pnpm install
docker run -d --name lm-voting-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=voting -p 5433:5432 postgres:16-alpine
cp .env.example .env        # then fill the three secrets (command is in the file)
#   DATABASE_URL=postgres://postgres:postgres@localhost:5433/voting
pnpm db:migrate
pnpm db:seed:demo           # demo for testing (prints codes + logins), or:
pnpm db:seed:nominees       # the official list only
pnpm dev                    # http://localhost:3000
```

- Voters: <http://localhost:3000/vote>. Get a code from **Admin → Codes**.
- Admin: <http://localhost:3000/admin>. Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`. The demo seed also prints a demo admin login.

### Tests

```bash
pnpm test            # unit (no database needed)
pnpm test:all        # unit + integration (creates <db>_test automatically)
pnpm e2e             # Playwright, Pixel 5 viewport (creates voting_e2e, builds and starts the app)
```

CI (GitHub Actions, free) runs the typecheck, all Vitest suites against a Postgres service, and Playwright.

## Free-tier budget

About 500 voters × 15 categories comes to roughly **8k vote rows, well under 1MB**. Photos for
150 nominees at 80KB each come to about **12MB**. Both sit far inside every free tier. Voter
pages ship about 105–110KB of JS (gzipped), under the 120KB target.

**Lighthouse (mobile, `/vote`)**, measured locally with `next start`: Accessibility **100**,
Performance **86–90** (it varies between runs). What's left is mostly React/Next.js startup time
under Lighthouse's simulated slow phone. The web font isn't preloaded and uses
`display: optional`, so text never waits for it. Re-check on the deployed site, where the CDN,
HTTP/2 and Brotli usually score higher:
`npx lighthouse https://<domain>/vote --form-factor=mobile --only-categories=performance,accessibility`.

## Project layout

See [PLAN.md](PLAN.md#folder-structure).
