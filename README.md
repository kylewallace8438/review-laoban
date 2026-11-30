# Review Lão Bản

A forum-style review site for **services** in Vietnam. Users post reviews with pros, cons and photos; others comment and vote. Service providers can claim their page with a verified account and reply officially to reviews.

Built to run on Cloudflare's free tier plus one ~$5/month VPS.

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router, server actions), one codebase for pages + API |
| Database | PostgreSQL 17 + Drizzle ORM; search uses `unaccent` + `pg_trgm` (no search server) |
| Sign-in | Better Auth: email + password (verified by email link), Google, Facebook, Zalo. No SMS |
| Photos | Cloudflare R2 (resized to WebP with `sharp` on upload) |
| Email | Resend free tier (prints to the server log in development) |
| Bot check | Cloudflare Turnstile |
| Hosting | Docker Compose on one VPS, exposed through Cloudflare Tunnel |

## Features

- **Reviews**: title, provider, 1–5 rating, recommend yes/no, pros and cons lists, quick pro/con tags, details, up to 6 photos
- **Providers**: pages are created by users while writing a review (`unclaimed`) or claimed by the business; rating, recommend % and most-mentioned tags are shown at the top
- **Verified accounts**: claim → admin checks proof by hand → ✓ badge, profile editing, and "official reply" label on comments. Businesses can't edit or delete reviews.
- **Search**: providers and reviews, accent-insensitive ("nap gas dieu hoa" finds "nạp gas điều hòa"), typo-tolerant provider autocomplete, verified-only filter
- **Accounts**: email sign-up with verification link, password reset, and linking Google, Facebook and Zalo to one account from `/account`. Google/Facebook users can add a password from `/account` too
- **Moderation** (`/admin`): approve or reject claims, hide reported reviews and comments, merge duplicate provider pages

## Local development

Requirements: Node 24, Docker.

```bash
cp .env.example .env          # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
npm install
npm run db:up                 # Postgres in Docker (set DB_PORT in .env if 5432 is taken)
npm run db:migrate
npm run db:seed               # starter categories and pro/con tags
npm run dev                   # http://localhost:3000
```

Email sign-up works out of the box: without `RESEND_API_KEY`, verification and password-reset emails are printed to the dev server log, so copy the link from there. Google, Facebook and Zalo are enabled once their keys are in `.env` (see the comments there for redirect URLs).

After signing in once, make yourself an admin:

```bash
npm run make-admin -- you@example.com
```

Zalo users have no email; use the user id from the `user` table instead.

### Changing the database schema

Edit `src/db/schema.ts`, then:

```bash
npm run db:generate
npm run db:migrate
```

Search triggers and helper functions live in `drizzle/0001_search.sql`.

## Testing

| Command | What it runs | Needs |
|---|---|---|
| `npm run test:unit` | Helpers, Zalo provider, email routing (network mocked) | nothing |
| `npm run test:db` | Search SQL, rating stats, server actions against real Postgres | `npm run db:up` |
| `npm test` | Both of the above | `npm run db:up` |
| `npm run test:e2e` | Playwright in a real browser: sign-up → email verification → sign-in, password reset, writing and searching reviews | `npm run db:up`, once: `npx playwright install chromium` |

Tests never touch your development data: database tests use `<db>_test`, end-to-end tests rebuild `<db>_e2e` on every run, send no real email, and read the links from the test server's log (`.e2e/server.log`). CI runs all three on every push to `main`, before the Docker image is built.

## Sign-in providers

Email + password needs no setup for development. For production, create a free [Resend](https://resend.com) account, verify your domain, and set `RESEND_API_KEY` and `EMAIL_FROM`. Accounts must click the verification link before they can sign in.

| Provider | Where to register | Callback URL |
|---|---|---|
| Google | Google Cloud Console → Credentials → OAuth client (Web) | `<BETTER_AUTH_URL>/api/auth/callback/google` |
| Facebook | developers.facebook.com → App → Facebook Login | `<BETTER_AUTH_URL>/api/auth/callback/facebook` |
| Zalo | developers.zalo.me → Quản lý ứng dụng → Đăng nhập | `<BETTER_AUTH_URL>/api/auth/callback/zalo` |

Zalo uses OAuth v4 with non-standard parameters, so it's implemented in `src/lib/zalo.ts`. It shares only id, name and avatar. Zalo-only accounts get a placeholder email `<zalo-id>@zalo.invalid`.

## Deploying to a VPS

1. **VPS**: Ubuntu with Docker installed. Add 1–2 GB of swap on small plans.
2. **Cloudflare**: add your domain, then create a tunnel in Zero Trust → Networks → Tunnels. Point its public hostname at `http://app:3000` and copy the tunnel token.
3. **On the VPS**:
   ```bash
   mkdir ~/review-laoban && cd ~/review-laoban
   # copy docker-compose.yml and .env.example from this repo, then:
   cp .env.example .env   # fill in production values, strong POSTGRES_PASSWORD, CLOUDFLARE_TUNNEL_TOKEN
   echo <github-token-with-read:packages> | docker login ghcr.io -u <github-user> --password-stdin
   docker compose --profile prod up -d
   ```
   The app container applies pending migrations on start. Then seed once, and after signing in on the live site, make yourself admin:
   ```bash
   docker compose exec app node scripts/seed.mjs
   docker compose exec app node scripts/make-admin.mjs you@example.com
   ```
4. **GitHub Actions** (`.github/workflows/deploy.yml`): every push to `main` lints, typechecks and builds the image to `ghcr.io/kylewallace8438/review-laoban`. To deploy automatically too, add repository secrets `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` and the variable `DEPLOY_ENABLED=true`.

### Backups

Add a nightly cron job on the VPS that runs `pg_dump` and uploads the file to an R2 bucket (for example with `rclone`). Test a restore once.

## Project layout

```
src/app/            pages, server actions (actions.ts), API routes
src/components/     shared UI
src/db/             Drizzle schema and client
tests/db/           database tests (Vitest)
tests/e2e/          end-to-end tests (Playwright)
src/lib/            auth, Zalo provider, R2 uploads, queries, helpers
drizzle/            SQL migrations
scripts/            migrate, seed, make-admin (plain Node, also run in the container)
```
