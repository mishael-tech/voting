# Deploying for $0

You need: a GitHub repo with this code, a free Postgres (Neon **or** Supabase), and a free host
(Vercel **or** Netlify). It takes about 20 minutes.

> Print code slips **after** the final domain is set. The QR codes contain the full URL.

## 1. Database: Neon (recommended)

1. Sign up at <https://neon.tech>, then create a project (region: closest to Lagos, e.g. *AWS Europe (Frankfurt)*).
2. **Dashboard → Connection details →** turn on **Pooled connection** and copy the URL. It contains `-pooler` and ends with `?sslmode=require`. This is your `DATABASE_URL`.
3. Run migrations and (optionally) the demo seed from your computer:
   ```bash
   DATABASE_URL="postgres://…-pooler…/neondb?sslmode=require" pnpm db:migrate
   # optional committee test run first (remote databases need --yes):
   DATABASE_URL="…" pnpm db:seed:demo --votes 40 --yes
   # …collect feedback, then switch to the real list (this deletes the demo first):
   DATABASE_URL="…" pnpm db:seed:nominees --yes
   ```
   (`pnpm drizzle-kit migrate` works too.)
4. Neon's free tier auto-suspends when idle and wakes on the next query (about 1s), so no keep-alive is needed. **On the day:** open `/api/health` once, about 10 minutes before voting opens, to warm it up.

Then sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` (the owner account is created on first login)
and set the voting window in **Settings**. If you ran the demo on production, `db:seed:nominees` deletes it, including the demo admin login and all test votes.

## 1b. Database: Supabase (alternative)

1. Create a project at <https://supabase.com>.
2. **Project Settings → Database → Connection string → Transaction pooler** (port **6543**). Use that as `DATABASE_URL`. The app already disables prepared statements for poolers.
3. Run `pnpm db:migrate` as above.
4. **Free projects pause after about 7 days of inactivity.** In the weeks before the event, either open the app now and then, or enable the included keep-alive: in GitHub, go to **Settings → Secrets and variables → Actions → Variables** and add `HEALTH_URL = https://<your-domain>/api/health`. The workflow `.github/workflows/keepalive.yml` pings it every 3 days. The app does not depend on this for correctness.

## 2. Secrets

Generate three random secrets:

```bash
node -e "for (const n of ['VOTE_SESSION_SECRET','ADMIN_SESSION_SECRET','IP_HASH_SALT']) console.log(n+'='+require('crypto').randomBytes(32).toString('base64url'))"
```

| Variable | Value |
|---|---|
| `DATABASE_URL` | pooled URL from step 1 |
| `VOTE_SESSION_SECRET`, `ADMIN_SESSION_SECRET`, `IP_HASH_SALT` | from the command above |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | the first owner account |
| `NEXT_PUBLIC_APP_URL` | your final URL, e.g. `https://lovemoney.vercel.app` (no trailing slash) |
| `IMAGE_STORAGE_PROVIDER` | `db` (default), `cloudinary`, `vercel-blob` or `supabase` |

`NEXT_PUBLIC_APP_URL` is used in QR codes and WhatsApp links, and is baked in at build time.
If you change it, **redeploy**.

## 3. Host: Vercel

1. <https://vercel.com> → **Add New → Project** → import the GitHub repo. Vercel detects Next.js.
2. Add the environment variables from step 2 (Production and Preview).
3. Deploy. All routes use the Node.js runtime except `middleware.ts` (Edge), which only verifies a JWT and never touches the database.
4. pnpm version: the repo pins `pnpm@12.8.1` in `packageManager`. If the install step complains, add the env var `ENABLE_EXPERIMENTAL_COREPACK=1`.
5. Open `https://<app>/api/health`. It should return `{"ok":true}`.

## 3b. Host: Netlify

1. <https://app.netlify.com> → **Add new site → Import an existing project** → pick the repo.
2. Netlify detects Next.js and uses its **Next.js Runtime** automatically (build command `pnpm build`, publish directory `.next`). There's no plugin to install manually.
3. Add the same environment variables. Netlify sends the client IP in `x-nf-client-connection-ip`, and the app reads it.
4. Differences from Vercel: function cold starts can be slightly slower, and `vercel-blob` storage won't be available, so use `db`, `cloudinary` or `supabase` for images.

## 4. Image storage

- **`db` (default, zero setup):** photos are stored in Postgres and served from `/api/images/<id>` with a one-year immutable cache. About 12MB for 150 nominees, which is fine on any free tier.
- **Cloudinary:** create a free account, then set `IMAGE_STORAGE_PROVIDER=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`.
- **Vercel Blob:** in the Vercel project, go to **Storage → Create → Blob** and connect it (this adds `BLOB_READ_WRITE_TOKEN`). Then set `IMAGE_STORAGE_PROVIDER=vercel-blob`.
- **Supabase Storage:** create a **public** bucket (e.g. `nominees`), then set `IMAGE_STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_BUCKET`. Redeploy so the CSP allows the Supabase image host.

## 5. Custom domain (optional)

1. Add the domain in Vercel or Netlify and follow their DNS steps.
2. Set `NEXT_PUBLIC_APP_URL` to the new domain and **redeploy**.
3. **Regenerating QR codes:** printed slips point to the URL that was set when they were printed. If the domain changes after printing, either keep the old domain redirecting to the new one, or reprint: **Codes → Print slips** on each batch generates fresh QR codes from the current URL. The codes themselves don't change.

## Checklist before going live

- [ ] `/api/health` returns ok
- [ ] Signed in as owner; changed the default password if you used a placeholder
- [ ] Election title, branding and voting window set (WAT)
- [ ] Final domain set, **then** slips printed
