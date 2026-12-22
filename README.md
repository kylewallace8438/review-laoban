# Review Lão Bản

A review site for **Delta Force carry services** ("kéo phó bản"): players hire other players to carry them through raids, and leave reviews of the service afterwards so others can pick a trustworthy one. Users post reviews with pros, cons and photos; others comment and vote. Service providers can claim their page with a verified account and reply officially to reviews.

Built to run on Cloudflare's free tier plus one small server (a home server here).

## The domain

- **Provider** (nơi cung cấp dịch vụ): a shop or team selling carries. It can have **several boosters** (người kéo) working under it.
- **Price per hour**: what the provider (or each booster) charges for one hour of carrying.
- **Popularity** (độ nổi tiếng): how much a provider is talked about and hired, e.g. recent review activity.
- **Reputation** (uy tín): shown by the rating together with how many reviews it is based on, so 4.8 from 200 reviews ranks above 5.0 from 2.
- **AI summary**: the system sends a provider's reviews to a free AI API and stores a short summary of the common **pros** and **cons**, shown at the top of the provider page.

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router, server actions), one codebase for pages + API |
| Database | PostgreSQL 17 + Drizzle ORM; search uses `unaccent` + `pg_trgm` (no search server) |
| Sign-in | Better Auth: email + password (verified by email link), Google, Facebook, Zalo. No SMS |
| Photos | Cloudflare R2 (resized to WebP with `sharp` on upload) |
| Email | Resend free tier (prints to the server log in development) |
| Bot check | Cloudflare Turnstile |
| Hosting | Docker Compose on a home server, exposed through Cloudflare Tunnel; deployed by a self-hosted GitHub Actions runner |

## Features

- **Reviews**: title, provider, 1–5 rating, recommend yes/no, pros and cons lists, quick pro/con tags, details, up to 6 photos
- **Providers**: pages are created by users while writing a review (`unclaimed`) or claimed by the business; rating, review count, recommend %, the provider's own price (per hour or per match), its boosters' price range per hour, its contacts (any number of platform + value pairs, e.g. Zalo, Discord), reviews in the last 30 days and most-mentioned tags are shown at the top
- **Boosters**: each provider lists its boosters (người kéo) with their own price per hour, rating and review count. Reviewers pick the booster who carried them, or add a new one with the price they paid; verified owners manage the list. Clicking a booster shows only reviews about them
- **AI pros/cons summary**: once a provider has 3 reviews, its latest reviews (up to 60) are sent to Cloudflare Workers AI (free daily allocation, no credit card) and a short pros paragraph and cons paragraph is stored and shown on the page. It refreshes in the background after every 3 new or hidden reviews; staff can regenerate it. Off without `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_API_TOKEN`
- **Browse** (`/dich-vu`): all providers sorted by reputation (rating weighted by review count), popularity (reviews in the last 30 days) or lowest price, with a max-price filter per hour or per match (`don-vi=gio|tran`). Per hour counts the cheaper of the provider's hourly price and its cheapest booster; per match counts only per-match prices
- **Provider area** (`/nha-cung-cap`): a carry business signs in with a normal account and creates its own page (name, contacts, price per hour or per match, services). It owns the page at once (profile, boosters, prices) while the page shows "Chờ xác minh"; admins are to be notified of new pages (not built yet) and give the verified badge. "Trang dịch vụ của tôi" in the avatar menu lists the user's pages. Each account has one page, created or claimed (a claim approved after the account got another page is rejected instead), and can't review the page it manages
- **Verified accounts**: claim → admin checks proof by hand → "Đã xác minh" badge, profile editing, and "official reply" label on comments (verified pages only). Businesses can't edit or delete reviews.
- **Search**: providers, boosters and reviews, accent-insensitive ("hung ban tia" finds "Hưng Bắn Tỉa"), typo-tolerant provider autocomplete, sort and price filters, verified-only filter
- **Accounts**: email sign-up with verification link, password reset, and linking Google, Facebook and Zalo to one account from `/account`. Google/Facebook users can add a password from `/account` too
- **Live chat and bug reports**: Crisp chat widget (free plan, no credit card) when `CRISP_WEBSITE_ID` is set, read at runtime so no rebuild is needed. Signed-in users appear in Crisp with their name and email (not Zalo placeholder emails); signing out resets the conversation. A "Báo cáo lỗi" button (bottom-left, for everyone) opens the chat and sends "Báo cáo lỗi Review Lão Bản" with the current page URL attached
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

For the AI summary, set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_API_TOKEN` (a token from the "Workers AI" template; see `.env.example`). The free plan gives 10,000 Neurons a day, roughly 40 summaries with the default Llama 3.3 70B; past that, calls fail until 00:00 UTC and the old summary stays. No credit card is needed.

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

## Deploying

Pushes to `main` deploy automatically to the home server with zero downtime: GitHub Actions tests the commit and publishes its image, then a self-hosted runner on the server starts it next to the live version and switches traffic over once it's healthy (blue/green behind a Caddy proxy). A release that never gets healthy is never switched to. Setup and day-to-day use: **[deploy/README.md](deploy/README.md)**.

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
deploy/             home-server deploy script (run by the CI deploy job)
docs/               design references, e.g. the Delta Force color palette (docs/delta-force-brand.md)
```
