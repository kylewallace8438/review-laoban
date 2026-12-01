# Deploying to the home server

Every push to `main` is tested by GitHub Actions and, if it passes, deployed to the home server automatically. The server never builds anything and needs no open ports.

```
push to main ──► GitHub Actions "CI": lint, typecheck, unit + DB tests, e2e
                   └─► image ghcr.io/kylewallace8438/review-laoban:<sha>
                              │
        GitHub webhook "Workflow runs" (sent when CI finishes, signed with a secret)
                              ▼
Cloudflare ──► Tunnel ──► deploy.<domain> ──► deployer container
                                                 │ verifies signature, CI passed, branch main
                                                 │ git checkout <sha>, docker pull, compose up
                                                 ▼
                                   app restarts ──► /api/health reports <sha>?
                                                     yes: done   no: roll back
```

| Piece | File |
|---|---|
| CI workflow (tests, image build) | `.github/workflows/ci.yml` |
| Stack: Postgres, app, Cloudflare Tunnel, deployer | `docker-compose.yml` |
| Webhook receiver | `deploy/webhook.mjs`, `deploy/webhook-lib.mjs` |
| Deploy + rollback script | `deploy/deploy.sh` |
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

Edit `.env` for production:

| Setting | Value |
|---|---|
| `BETTER_AUTH_URL` | `https://<your domain>` |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `POSTGRES_PASSWORD` | a long random password |
| `RESEND_API_KEY`, `EMAIL_FROM` | your Resend key and an address on your verified domain |
| `CLOUDFLARE_TUNNEL_TOKEN` | from step 2 |
| `DEPLOY_WEBHOOK_SECRET` | `openssl rand -hex 32`, also pasted into GitHub in step 4 |
| Google / Facebook / Zalo / R2 / Turnstile | as needed |

`DATABASE_URL` in `.env` is ignored in production: Compose gives the app container its own URL pointing at the `db` service.

### 2. Cloudflare Tunnel

Cloudflare dashboard → **Zero Trust → Networks → Tunnels → Create a tunnel** (type *Cloudflared*). Copy the token into `CLOUDFLARE_TUNNEL_TOKEN`, then add two **public hostnames**:

| Hostname | Service |
|---|---|
| `<your domain>` (e.g. `kwapp.site`) | `HTTP` → `app:3000` |
| `deploy.<your domain>` | `HTTP` → `deployer:9000` |

`app` and `deployer` are the service names in `docker-compose.yml`; the tunnel container reaches them on the stack's Docker network.

Optional hardening: a Cloudflare WAF custom rule for `deploy.<your domain>` that blocks everything except `POST /hooks/github` from GitHub's webhook IP ranges (the `hooks` list at https://api.github.com/meta). The signature check already rejects anything not signed with your secret.

### 3. Start the stack

```bash
cd /opt/review-laoban
docker compose --profile prod up -d --build
docker compose exec app node scripts/seed.mjs      # categories and quick tags, once
```

The first start runs the latest image from GHCR. Check `https://deploy.<your domain>/healthz` returns `{"ok":true,...}`.

### 4. GitHub webhook

GitHub repo → **Settings → Webhooks → Add webhook**:

| Field | Value |
|---|---|
| Payload URL | `https://deploy.<your domain>/hooks/github` |
| Content type | `application/json` |
| Secret | the `DEPLOY_WEBHOOK_SECRET` from `.env` |
| Events | *Let me select individual events* → only **Workflow runs** |

GitHub sends a ping right away. Under **Recent Deliveries** it should show a `200` response.

### 5. Optional: deploy status on GitHub

Create a fine-grained token (GitHub → Settings → Developer settings → Fine-grained tokens) limited to this repository with **Commit statuses: Read and write**. Put it in `GITHUB_STATUS_TOKEN` and run `docker compose --profile prod up -d deployer`. Each commit then shows a `deploy/home-server` check: pending, success, or failure.

## Everyday use

- **Deploy:** push to `main`. When CI passes, the server deploys within seconds. Pull requests are tested but never deployed.
- **Watch:** `docker compose logs -f deployer`, or `.deploy/deploy.log` in the stack folder. `https://deploy.<your domain>/healthz` shows the running and last deploy.
- **Redeploy:** open the CI run's webhook delivery in GitHub (Settings → Webhooks → Recent Deliveries) and click **Redeliver**, or:
  ```bash
  docker compose exec deployer /deployer/deploy.sh <full commit sha>
  ```
- **Roll back on purpose** to an older commit (normally older commits are skipped):
  ```bash
  docker compose exec -e FORCE=1 deployer /deployer/deploy.sh <older commit sha>
  ```

## How a deploy works

1. The receiver checks the `X-Hub-Signature-256` HMAC with your secret, then that the event is a **successful** run of the **CI** workflow, on **main**, from **this repository** (not a fork or pull request). Anything else is ignored.
2. It answers GitHub immediately and deploys in the background, one at a time. If several commits arrive during a deploy, only the newest is deployed next.
3. `deploy.sh` refuses commits that aren't on `origin/main`, skips commits older than the one running, pulls `ghcr.io/…:<sha>`, checks out that commit (so the compose file matches), sets `APP_IMAGE` in `.env`, and restarts the changed services. Database migrations run when the app container starts.
4. It waits up to 2 minutes for `/api/health` to report the new commit. If that doesn't happen, it restores the previous commit and image and restarts them.
5. It keeps the current and previous app images and deletes older ones.

## Things to know

- **Short downtime per deploy.** There is one app container, so it's down for the few seconds the new one takes to start. Cloudflare shows an error page during that window.
- **Keep migrations backward compatible.** A rollback runs the previous code against the already-migrated database. Add columns and tables freely; remove or rename them in a later release, once no running code uses them.
- **Don't edit files in `/opt/review-laoban`** except `.env`. The deployer checks out exact commits there (a "detached HEAD"), and local changes would block it.
- **Changes to `deploy/` don't deploy themselves.** The deployer can't safely restart itself, so after such a change run `docker compose --profile prod up -d --build deployer` on the server.
- **The deployer controls Docker.** It mounts the Docker socket, which is equivalent to root on the server. That's why every request must carry a valid signature, and why the deploy hostname should only be reachable through the tunnel. It runs as the owner of the stack folder, so files it changes stay owned by your user.
- **Backups:** add a nightly cron job, e.g. `docker compose exec -T db pg_dump -U postgres review_laoban | gzip > ~/backups/review-$(date +%F).sql.gz`, and copy the files off the server (for example to R2 with `rclone`).
