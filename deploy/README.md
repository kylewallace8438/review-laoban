# Deploying to the home server

Every push to `main` is tested by GitHub Actions and, if it passes, deployed to the home server automatically by a **self-hosted GitHub Actions runner** on that server (the same setup as bike-parts). The server never builds the app and needs no open ports: the runner connects out to GitHub and waits for jobs.

```
push to main ──► GitHub Actions "CI": lint, typecheck, unit + DB tests, e2e
                   └─► build: image ghcr.io/kylewallace8438/review-laoban:<sha>
                         └─► deploy (runs-on: [self-hosted, review-laoban])
                               │ on the home server: deploy/deploy.sh <sha>
                               │ git checkout <sha>, docker pull
                               ▼
        idle color (app_blue / app_green) starts next to the live one
                               │ /api/health reports <sha>?
                 yes: proxy switches to it, old color drains and stops
                 no:  proxy never switches, users keep the old version, job fails
```

| Piece | File |
|---|---|
| CI workflow (tests, image build, deploy job) | `.github/workflows/ci.yml` |
| Stack: Postgres, app_blue / app_green, proxy, Cloudflare Tunnel | `docker-compose.yml` |
| Proxy that sends traffic to the live color | `deploy/proxy/Caddyfile` |
| Blue/green deploy script | `deploy/deploy.sh` |
| Health endpoint (reports the running commit) | `src/app/api/health/route.ts` |

## One-time setup

### 1. Server

An amd64 Linux machine with Docker Engine and the Compose plugin. Your user must be able to run `docker` (in the `docker` group).

```bash
sudo mkdir -p /opt/review-laoban && sudo chown "$USER": /opt/review-laoban
git clone https://github.com/kylewallace8438/review-laoban.git /opt/review-laoban
cd /opt/review-laoban
cp .env.example .env && chmod 600 .env
```

Use a separate clone from the one you develop in: deploys check out exact commits there. To put it elsewhere, set a repository variable `DEPLOY_DIR` (GitHub → Settings → Secrets and variables → Actions → Variables) to its path.

Edit `.env` for production:

| Setting | Value |
|---|---|
| `BETTER_AUTH_URL` | `https://<your domain>` |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `POSTGRES_PASSWORD` | a long random password |
| `RESEND_API_KEY`, `EMAIL_FROM` | your Resend key and an address on your verified domain |
| `CLOUDFLARE_TUNNEL_TOKEN` | from step 2 |
| Google / Facebook / Zalo / R2 / Turnstile | as needed |

`DATABASE_URL` in `.env` is ignored in production: Compose gives the app container its own URL pointing at the `db` service.

### 2. Cloudflare Tunnel

Cloudflare dashboard → **Zero Trust → Networks → Tunnels → Create a tunnel** (type *Cloudflared*). Copy the token into `CLOUDFLARE_TUNNEL_TOKEN`, then add a **public hostname**: `<your domain>` (e.g. `kwapp.site`) → `HTTP` → `app:3000`. That name belongs to the proxy (a network alias), which forwards to whichever app color is live.

### 3. Start the stack

Deploy the current `main` once by hand (later deploys come from CI). From your development clone, so the script isn't inside the folder it checks out:

```bash
STACK_DIR=/opt/review-laoban ~/projects/review-laoban/deploy/deploy.sh "$(git -C /opt/review-laoban rev-parse origin/main)"
cd /opt/review-laoban
docker compose exec "app_$(cat .deploy/active-color)" node scripts/seed.mjs   # categories and quick tags, once
```

The image for that commit must exist on GHCR, i.e. CI has built it.

### 4. Self-hosted runner

A runner registered for a personal repository serves only that repository, so this repo needs its own runner next to bike-parts' one (`~/actions-runner`). Get a token from GitHub → this repo → **Settings → Actions → Runners → New self-hosted runner** (Linux, x64), then:

```bash
mkdir ~/actions-runner-review-laoban && cd ~/actions-runner-review-laoban
tar xzf ~/actions-runner/actions-runner-linux-x64-*.tar.gz   # or download the tarball GitHub shows
./config.sh --url https://github.com/kylewallace8438/review-laoban --token <TOKEN> \
  --name "$(hostname)-review-laoban" --labels review-laoban --unattended
sudo ./svc.sh install "$USER" && sudo ./svc.sh start
```

The `review-laoban` label is what the deploy job asks for. The runner shows as *Idle* on the Runners page once it's connected.

**Public repository:** a pull request from a fork could change the workflow to run its own code on this runner. Under **Settings → Actions → General → Fork pull request workflows**, choose *Require approval for all external contributors*, and don't approve runs you haven't read.

## Everyday use

- **Deploy:** push to `main`. When the tests and image build pass, the `deploy` job runs on the server. Pull requests are tested but never deployed.
- **Watch:** the `deploy` job's log in the Actions tab. Deployments are also listed under the repo's **Environments → production**.
- **Redeploy:** re-run the `deploy` job of that CI run, or on the server:
  ```bash
  STACK_DIR=/opt/review-laoban ~/projects/review-laoban/deploy/deploy.sh <full commit sha>
  ```
- **Roll back on purpose** to an older commit (normally older commits are skipped):
  ```bash
  FORCE=1 STACK_DIR=/opt/review-laoban ~/projects/review-laoban/deploy/deploy.sh <older commit sha>
  ```
  Run the script from a copy outside `/opt/review-laoban`, since it checks out other commits there.

## How a deploy works

1. The `deploy` job runs only for pushes to `main`, after `build`, and only one at a time.
2. `deploy.sh` refuses commits that aren't on `origin/main`, skips commits older than the live one, pulls `ghcr.io/…:<sha>` and checks out that commit in the stack folder (so the compose file matches).
3. The app runs as two colors, `app_blue` and `app_green`; normally only one is up. The script starts the idle color with the new image (`APP_IMAGE_BLUE` / `APP_IMAGE_GREEN` in `.env`) while the live one keeps serving. Database migrations run when that container starts.
4. It waits up to 3 minutes for the new color's `/api/health` to report the new commit. If that doesn't happen, it stops the new color, restores the previous commit, and the job fails: the proxy was never switched, so users keep the old version the whole time.
5. Otherwise it points the Caddy proxy at the new color with a graceful reload (requests in flight finish on the old one), waits 15 seconds for the old color to drain, and stops it. The live color is recorded in `.deploy/active-color`.
6. It keeps the images of both colors and deletes older ones.

## Things to know

- **No downtime per deploy.** The new version starts next to the old one and gets traffic only once it's healthy. Pages opened on the old version do a full reload on their next navigation (`NEXT_DEPLOYMENT_ID`), instead of mixing old and new code.
- **Switching an existing server to blue/green.** The first deploy of this setup finds the old single `app` container, starts `app_blue` next to it, starts the proxy, then removes the old container. Requests can fail for well under a second while the proxy starts; after that, deploys don't drop requests. The tunnel's public hostname stays `app:3000`.
- **Run commands in the app** with the live color: `docker compose exec "app_$(cat .deploy/active-color)" <command>`.
- **The tunnel is never recreated by a deploy** (that would drop the site for a few seconds). After changing its settings in `docker-compose.yml`, apply them by hand: `docker compose --profile prod up -d tunnel`.
- **Keep migrations backward compatible.** For a short while both versions run against the same database, and a rollback runs the previous code against the already-migrated database. Add columns and tables freely; remove or rename them in a later release, once no running code uses them.
- **Don't edit files in `/opt/review-laoban`** except `.env`. Deploys check out exact commits there (a "detached HEAD"), and local changes would block them.
- **The runner controls Docker.** It runs as your user, which is in the `docker` group, so anything a workflow job runs on it is effectively root on the server. That's why the deploy job never runs for pull requests, and why fork pull requests need approval.
- **Backups:** add a nightly cron job, e.g. `docker compose exec -T db pg_dump -U postgres review_laoban | gzip > ~/backups/review-$(date +%F).sql.gz`, and copy the files off the server (for example to R2 with `rclone`).
