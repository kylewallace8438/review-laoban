#!/usr/bin/env bash
# Zero-downtime deploy of one commit on the home server (blue/green). Run by the
# "deploy" job in .github/workflows/ci.yml on the self-hosted runner, or by hand:
#   STACK_DIR=/opt/review-laoban deploy/deploy.sh <full commit sha>
# To go back to an older commit on purpose:
#   FORCE=1 STACK_DIR=/opt/review-laoban deploy/deploy.sh <older sha>
# Run it from a copy of the script outside STACK_DIR (CI uses its own checkout):
# it checks out other commits in STACK_DIR, which would rewrite it mid-run.
#
# The app runs as two colors, app_blue and app_green; the proxy (which answers as
# app:3000 for the tunnel) sends traffic to exactly one. A deploy:
#   1. checks the commit is on main and newer than the one live
#   2. pulls ghcr.io/<repo>:<sha> (built and tested by GitHub Actions)
#   3. starts the idle color with it, next to the live one (migrations run there)
#   4. waits until the idle color's /api/health reports the new commit
#   5. switches the proxy to it (graceful: in-flight requests finish)
#   6. stops the old color after its requests have drained
# If step 4 fails, the proxy never switches: users keep the old version.
#
# Exit codes: 0 deployed, 10 skipped (already live / older), 1 failed (old
# version still serving), 2 refused (bad sha or not on the deploy branch).
set -euo pipefail

SHA="${1:-}"
STACK_DIR="${STACK_DIR:-/opt/review-laoban}"
BRANCH="${DEPLOY_BRANCH:-main}"
IMAGE_REPO="${IMAGE_REPO:-ghcr.io/kylewallace8438/review-laoban}"
PROJECT="${COMPOSE_PROJECT_NAME:-review-laoban}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-180}"
DRAIN_SECONDS="${DRAIN_SECONDS:-15}"
STATE_DIR="$STACK_DIR/.deploy"

cd "$STACK_DIR"
mkdir -p "$STATE_DIR"
compose() { docker compose --profile prod --profile app "$@"; }

# Sets KEY=value in .env, writing in place so the file keeps its owner and mode.
set_env() {
  local rest
  rest="$(grep -v "^$1=" .env || true)"
  printf '%s\n%s=%s\n' "$rest" "$1" "$2" > .env
}
get_env() { sed -n "s/^$1=//p" .env | tail -n1; }

color_var() { [ "$1" = blue ] && echo APP_IMAGE_BLUE || echo APP_IMAGE_GREEN; }
other_color() { [ "$1" = blue ] && echo green || echo blue; }

health_version() { sed -n 's/.*"ok":true,"version":"\([^"]*\)".*/\1/p'; }

# Commit reported by a color's /api/health, empty when it isn't up and healthy.
version_of() {
  compose exec -T "app_$1" wget -qO- http://127.0.0.1:3000/api/health 2>/dev/null | health_version || true
}

# The single "app" container from before blue/green, if it's still running.
legacy_app() {
  docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=app"
}

# Waits until color $1 reports commit $2.
wait_healthy() {
  local deadline=$((SECONDS + HEALTH_TIMEOUT))
  while [ $SECONDS -lt $deadline ]; do
    [ "$(version_of "$1")" = "$2" ] && return 0
    sleep 2
  done
  return 1
}

# Points the proxy at a color: graceful reload if it runs, otherwise starts it
# (only now, so it never answers before a healthy color exists).
switch_proxy() {
  printf 'reverse_proxy app_%s:3000 {\n\tflush_interval -1\n}\n' "$1" > "$STATE_DIR/upstream.caddy"
  if [ -n "$(compose ps -q --status running proxy)" ]; then
    local out
    out="$(compose exec -T proxy caddy reload --config /etc/caddy/Caddyfile 2>&1)" || { echo "$out"; return 1; }
  fi
  compose up -d --no-build proxy
  echo "$1" > "$STATE_DIR/active-color"
}

# Keeps the images used by either color, removes older ones.
prune_images() {
  docker images "$IMAGE_REPO" --format '{{.Repository}}:{{.Tag}}' \
    | grep -vxF -e "$(get_env APP_IMAGE_BLUE)" -e "$(get_env APP_IMAGE_GREEN)" \
    | xargs -r docker rmi >/dev/null 2>&1 || true
}

[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "usage: deploy.sh <full 40-character commit sha>"; exit 2; }

git fetch --quiet origin "$BRANCH"
if ! git merge-base --is-ancestor "$SHA" "origin/$BRANCH"; then
  echo "$SHA is not on origin/$BRANCH, refusing to deploy"
  exit 2
fi

# What is serving now: a color, or (once, when switching to blue/green) the old single app.
ACTIVE="$(cat "$STATE_DIR/active-color" 2>/dev/null || true)"
case "$ACTIVE" in blue|green) ;; *) ACTIVE="" ;; esac
LIVE_VERSION=""
[ -n "$ACTIVE" ] && LIVE_VERSION="$(version_of "$ACTIVE")"
[ -n "$LIVE_VERSION" ] || ACTIVE=""
LEGACY="$(legacy_app)"
if [ -z "$ACTIVE" ] && [ -n "$LEGACY" ]; then
  LIVE_VERSION="$(docker exec "$LEGACY" wget -qO- http://127.0.0.1:3000/api/health 2>/dev/null | health_version || true)"
fi
PREV_SHA="$(git rev-parse HEAD)"

if [ -n "$ACTIVE" ] && [ "$LIVE_VERSION" = "$SHA" ]; then
  echo "$SHA is already live on app_$ACTIVE"
  exit 10
fi
if [ -n "$LIVE_VERSION" ] && [ "${FORCE:-}" != "1" ] && [ "$PREV_SHA" != "$SHA" ] \
   && git merge-base --is-ancestor "$SHA" "$PREV_SHA"; then
  echo "$SHA is older than the live $PREV_SHA, skipping (FORCE=1 to deploy it anyway)"
  exit 10
fi

if [ -n "$ACTIVE" ]; then TARGET="$(other_color "$ACTIVE")"; else TARGET=blue; fi
TARGET_VAR="$(color_var "$TARGET")"
TARGET_PREV_IMAGE="$(get_env "$TARGET_VAR")"
NEW_IMAGE="$IMAGE_REPO:$SHA"
LIVE_DESC=""
if [ -n "$ACTIVE" ]; then LIVE_DESC="app_$ACTIVE"; elif [ -n "$LEGACY" ]; then LIVE_DESC="the old app container"; fi

echo "pulling $NEW_IMAGE"
docker pull --quiet "$NEW_IMAGE" >/dev/null || docker image inspect "$NEW_IMAGE" >/dev/null

echo "checking out $SHA (was $PREV_SHA)"
git checkout --quiet --detach "$SHA"
set_env "$TARGET_VAR" "$NEW_IMAGE"

compose up -d --no-build db
echo "starting app_$TARGET with the new version${LIVE_DESC:+ ($LIVE_DESC keeps serving)}"
compose up -d --no-build --force-recreate "app_$TARGET"

if ! wait_healthy "$TARGET" "$SHA"; then
  echo "app_$TARGET did not become healthy within ${HEALTH_TIMEOUT}s; last logs:"
  compose logs --tail 40 "app_$TARGET" || true
  compose stop "app_$TARGET" >/dev/null 2>&1 || true
  git checkout --quiet --detach "$PREV_SHA"
  if [ -n "$TARGET_PREV_IMAGE" ]; then set_env "$TARGET_VAR" "$TARGET_PREV_IMAGE"; fi
  if [ -n "$LIVE_DESC" ]; then
    echo "traffic was not switched: $LIVE_DESC (${LIVE_VERSION:-unknown version}) is still serving"
  else
    echo "nothing is serving: the first version failed to start"
  fi
  exit 1
fi

echo "app_$TARGET is healthy, switching the proxy to it"
switch_proxy "$TARGET"
# Started only if missing: recreating it would drop the site for a few seconds.
compose up -d --no-build --no-recreate tunnel

if [ -n "$LIVE_DESC" ]; then
  echo "draining $LIVE_DESC for ${DRAIN_SECONDS}s, then stopping it"
  sleep "$DRAIN_SECONDS"
  if [ -n "$ACTIVE" ]; then compose stop "app_$ACTIVE" >/dev/null; fi
  # The old single app answered as app:3000 too; from now on only the proxy does.
  if [ -n "$LEGACY" ]; then docker stop -t 30 "$LEGACY" >/dev/null && docker rm "$LEGACY" >/dev/null; fi
fi

prune_images
echo "live: $SHA on app_$TARGET"
