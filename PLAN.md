# PLAN — Love & Money Voting Platform

A standalone Next.js app for the Love & Money award night (11 Dec 2026).
Committee manages categories, nominees and one-time codes; youths vote anonymously;
results unlock after close and are revealed on a projector.

## Folder structure

```
src/
  app/
    page.tsx                         → redirect to /vote
    vote/                            voter flow (public, tiny JS)
      page.tsx                       entry: code input / start button / intro
      ballot/page.tsx                one-category-per-screen stepper
      review/page.tsx                review + submit
      done/page.tsx                  confetti + closing line
      closed/page.tsx                not open / closed / paused (+ countdown)
    admin/
      login/page.tsx
      change-password/page.tsx       forced on first login with a temp password
      vote/(shell)/                  pages that share the admin shell (tabs/sidebar)
        page.tsx                     Overview: status, turnout, pre-flight, quick actions
        categories/page.tsx          categories + nominees CRUD, reorder, photos, bulk add
        codes/page.tsx               generate batches, list/filter/void, export, copy
        results/page.tsx             tallies (locked until close), ties, CSV
        settings/page.tsx            branding, access mode, window, ballot options, admins
      vote/(bare)/                   full-screen pages without the shell
        codes/print/page.tsx         A4 3×7 slips with QR codes
        reveal/page.tsx              projector reveal
    api/
      vote/session|ballot|submit     voter endpoints
      admin/turnout|codes/export|results/export|upload
      images/[id]                    serves images for the zero-config "db" storage provider
      health
  lib/
    db/schema.ts, db/index.ts        Drizzle schema + postgres-js client
    codes.ts                         alphabet, generation, normalization, formatting
    election.ts                      active election + status computed from timestamps
    vote/session.ts, vote/submit.ts  signed voter session, atomic submit
    admin/auth.ts, admin/actions/*   admin session, role checks, server actions
    rate-limit.ts, ip.ts, audit.ts, tally.ts, time.ts, color.ts, validation.ts
    storage/                         uploadImage adapter: db | cloudinary | vercel-blob | supabase
  components/                        small hand-rolled UI set
  middleware.ts                      admin route guard + sliding session renewal
drizzle/                             SQL migrations (generated, committed)
scripts/                             migrate.ts, seed.ts
tests/unit, tests/integration        Vitest
e2e/                                 Playwright (Pixel 5)
```

## Migration order

1. `0000_init`: admins → elections → categories → nominees → code_batches → voter_codes →
   ballots → votes → rate_limits → tie_resolutions → audit_log → images, plus indexes,
   checks, composite FKs and the "one active election" partial unique index.

Later schema changes are new numbered migrations made with `drizzle-kit generate`.

## Milestones

- **M1** setup, schema, migrations, seed, admin auth (login, sessions, first-owner bootstrap)
- **M2** categories/nominees admin, image upload adapter, branding settings
- **M3** code generation (idempotent), management, voiding, print, CSV, WhatsApp copy
- **M4** voter flow, atomic submit, link mode
- **M5** turnout polling, results, ties, reveal
- **M6** hardening (headers, rate limits, audit), tests, docs, CI

## Decisions where the spec leaves room

| Topic | Decision | Why |
|---|---|---|
| DB driver | `postgres` (postgres-js) for **both** Neon and Supabase, via the pooled URL | One code path; works on Vercel/Netlify Node functions; allows real transactions for admin work and local Docker testing. The vote submit is still a single SQL statement, so it stays atomic on any driver. |
| Framework version | Next.js 15 (App Router), React 19 | Mature and stable on Vercel and Netlify. |
| Admin mutations | Server Actions | Built-in origin check gives CSRF protection; less boilerplate. Route handlers are used for polling, CSV and uploads, each with an origin check. |
| Branding storage | Columns on `elections` (`tagline`, `accent_color`, `logo_url`, `done_message`) | Branding belongs to a program; a new election can be rebranded with no code changes. |
| First-login password change | `admins.must_change_password` | Required for invited members. |
| Idempotent code generation | `code_batches.request_id` (unique). A retry with the same ID tops up the same batch instead of creating a new one. | Spec §5. |
| Idempotent submit | The client sends a `submissionId` (UUID) which becomes the ballot ID. If the code is already used **and** a ballot with that ID exists, the retry is answered with success. | A double tap or a retry after a dropped response shows "done", not "already used". The ID is chosen by the voter's device, and the DB still holds no code→ballot link. |
| Window/pause check inside the submit SQL | The claim only happens `WHERE EXISTS (election open)` | Closes the race between the app-level check and the write. |
| Empty ballot | At least one pick is required | A ballot with every category skipped adds nothing and would burn the code by mistake. |
| Missing `closes_at` | Voting is treated as not open ("not scheduled") | Correctness is computed only from timestamps. |
| Image storage | Adapter with `db` (default, zero-config: bytes in Postgres, served with immutable cache headers), `cloudinary`, `vercel-blob`, `supabase` | Works out of the box locally and at $0. About 12MB of photos fits easily in any free Postgres. |
| Timezone input | Admin datetime inputs are read as WAT (+01:00; Lagos has no DST) | Matches what the committee sees. |
| Reveal state | Category order/selection is stored in `localStorage` on the reveal machine | The spec says client-side only. |
| Ballot API caching | `GET /api/vote/ballot` is public with `s-maxage=60`. The ballot page is server-rendered with the same data so the first paint needs no extra round trip on 3G. | Spec §3 plus performance. |
