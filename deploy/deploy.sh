#!/usr/bin/env bash
# Zero-downtime deploy of one commit on the home server (blue/green).
# Started by webhook.mjs, or by hand:
#        docker compose exec deployer /deployer/deploy.sh <full commit sha>
# To go back to an older commit on purpose:
#        docker compose exec -e FORCE=1 deployer /deployer/deploy.sh <older sha>
#
# The app runs as two colors, app_blue and app_green; the proxy sends traffic to
# exactly one. A deploy:
#   1. checks the commit is on main and newer than the one running
#   2. pulls ghcr.io/<repo>:<sha> (built and tested by GitHub Actions)
#   3. starts the idle color with it, next to the live one (migrations run there)
#   4. waits until the idle color's /api/health reports the new commit
#   5. switches the proxy to it (graceful: in-flight requests finish)
#   6. stops the old color after its requests have drained
# If step 4 fails, the proxy never switches: users keep the old version.
#
# Exit codes: 0 deployed, 10 skipped (already running / older), 1 failed (old
# version still serving), 2 refused (bad sha or not on the deploy branch).
set -euo pipefail

SHA="${1:-}"
STACK_DIR="${STACK_DIR:-/opt/review-laoban}"
BRANCH="${DEPLOY_BRANCH:-main}"
IMAGE_REPO="${IMAGE_REPO:-ghcr.io/kylewallace8438/review-laoban}"
REPOSITORY="${GITHUB_REPOSITORY:-kylewallace8438/review-laoban}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-180}"
DRAIN_SECONDS="${DRAIN_SECONDS:-15}"
STATE_DIR="$STACK_DIR/.deploy"
# Infrastructure kept running by every deploy (never the deployer itself).
read -r -a INFRA <<< "${DEPLOY_INFRA:-db proxy tunnel}"

cd "$STACK_DIR"
mkdir -p "$STATE_DIR"
compose() { docker compose --profile prod --profile app "$@"; }

# Optional: report the result as a commit status on GitHub ("deploy/home-server").
github_status() {
  [ -n "${GITHUB_STATUS_TOKEN:-}" ] || return 0
  curl -fsS -X POST "https://api.github.com/repos/$REPOSITORY/statuses/$SHA" \
    -H "Authorization: Bearer $GITHUB_STATUS_TOKEN" -H "Accept: application/vnd.github+json" \
    -d "{\"state\":\"$1\",\"context\":\"deploy/home-server\",\"description\":\"$2\"}" >/dev/null || true
}

# Sets KEY=value in .env, writing in place so the file keeps its owner and mode.
set_env() {
  local rest
  rest="$(grep -v "^$1=" .env || true)"
  printf '%s\n%s=%s\n' "$rest" "$1" "$2" > .env
}
get_env() { sed -n "s/^$1=//p" .env | tail -n1; }

color_var() { [ "$1" = blue ] && echo APP_IMAGE_BLUE || echo APP_IMAGE_GREEN; }
other_color() { [ "$1" = blue ] && echo green || echo blue; }

# Commit reported by a color's /api/health, empty when it isn't up and healthy.
version_of() {
  compose exec -T "app_$1" wget -qO- http://127.0.0.1:3000/api/health 2>/dev/null \
    | sed -n 's/.*"ok":true,"version":"\([^"]*\)".*/\1/p' || true
}

# Waits until color $1 reports commit $2 (or any healthy version when $2 is empty).
wait_healthy() {
  local color="$1" want="${2:-}" deadline=$((SECONDS + HEALTH_TIMEOUT)) got
  while [ $SECONDS -lt $deadline ]; do
    got="$(version_of "$color")"
    if [ -n "$got" ] && { [ -z "$want" ] || [ "$got" = "$want" ]; }; then return 0; fi
    sleep 2
  done
  return 1
}

# Points the proxy at a color with a graceful reload (no dropped requests).
switch_proxy() {
  printf 'reverse_proxy app_%s:3000 {\n\tflush_interval -1\n}\n' "$1" > "$STATE_DIR/upstream.caddy"
  compose exec -T proxy caddy reload --config /etc/caddy/Caddyfile >/dev/null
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

ACTIVE="$(cat "$STATE_DIR/active-color" 2>/dev/null || true)"
case "$ACTIVE" in blue|green) ;; *) ACTIVE="" ;; esac
LIVE_VERSION=""
[ -n "$ACTIVE" ] && LIVE_VERSION="$(version_of "$ACTIVE")"
PREV_SHA="$(git rev-parse HEAD)"

if [ "$LIVE_VERSION" = "$SHA" ]; then
  echo "$SHA is already live on $ACTIVE"
  exit 10
fi
if [ -n "$LIVE_VERSION" ] && [ "${FORCE:-}" != "1" ] && [ "$PREV_SHA" != "$SHA" ] \
   && git merge-base --is-ancestor "$SHA" "$PREV_SHA"; then
  echo "$SHA is older than the live $PREV_SHA, skipping (FORCE=1 to deploy it anyway)"
  exit 10
fi

# With nothing live (first start, or after the app was stopped), use blue.
if [ -n "$LIVE_VERSION" ]; then TARGET="$(other_color "$ACTIVE")"; else TARGET="${ACTIVE:-blue}"; ACTIVE=""; fi
TARGET_VAR="$(color_var "$TARGET")"
TARGET_PREV_IMAGE="$(get_env "$TARGET_VAR")"
NEW_IMAGE="$IMAGE_REPO:$SHA"

github_status pending "Deploying"
echo "pulling $NEW_IMAGE"
docker pull --quiet "$NEW_IMAGE" >/dev/null || docker image inspect "$NEW_IMAGE" >/dev/null

echo "checking out $SHA (was $PREV_SHA)"
git checkout --quiet --detach "$SHA"
set_env "$TARGET_VAR" "$NEW_IMAGE"

compose up -d --no-build "${INFRA[@]}"
echo "starting app_$TARGET with the new version${ACTIVE:+ (app_$ACTIVE keeps serving)}"
compose up -d --no-build --force-recreate "app_$TARGET"

if ! wait_healthy "$TARGET" "$SHA"; then
  echo "app_$TARGET did not become healthy within ${HEALTH_TIMEOUT}s; last logs:"
  compose logs --tail 40 "app_$TARGET" || true
  compose stop "app_$TARGET" >/dev/null 2>&1 || true
  git checkout --quiet --detach "$PREV_SHA"
  if [ -n "$TARGET_PREV_IMAGE" ]; then set_env "$TARGET_VAR" "$TARGET_PREV_IMAGE"; fi
  if [ -n "$ACTIVE" ]; then
    echo "proxy was not switched: app_$ACTIVE ($LIVE_VERSION) is still serving"
  else
    echo "nothing is serving: the first version failed to start"
  fi
  github_status failure "New version unhealthy, not switched"
  exit 1
fi

echo "app_$TARGET is healthy, switching the proxy to it"
switch_proxy "$TARGET"

if [ -n "$ACTIVE" ]; then
  echo "draining app_$ACTIVE for ${DRAIN_SECONDS}s, then stopping it"
  sleep "$DRAIN_SECONDS"
  compose stop "app_$ACTIVE" >/dev/null
fi

prune_images
echo "live: $SHA on app_$TARGET"
github_status success "Live on the home server"
