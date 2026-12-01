#!/usr/bin/env bash
# Deploys one commit of the app on the home server. Started by webhook.mjs, or by
# hand:  docker compose exec deployer /deployer/deploy.sh <full commit sha>
# To go back to an older commit on purpose:
#        docker compose exec -e FORCE=1 deployer /deployer/deploy.sh <older sha>
#
# Exit codes: 0 deployed, 10 skipped (already running / older), 1 failed and
# rolled back, 2 refused (bad sha or not on the deploy branch).
#
# 1. checks the commit is on main and newer than what is running
# 2. pulls ghcr.io/<repo>:<sha> (built and tested by GitHub Actions)
# 3. checks out that commit (compose file, migrations) and restarts the app
# 4. waits until /api/health reports that commit; otherwise rolls back
set -euo pipefail

SHA="${1:-}"
STACK_DIR="${STACK_DIR:-/opt/review-laoban}"
BRANCH="${DEPLOY_BRANCH:-main}"
IMAGE_REPO="${IMAGE_REPO:-ghcr.io/kylewallace8438/review-laoban}"
REPOSITORY="${GITHUB_REPOSITORY:-kylewallace8438/review-laoban}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"
# Services (re)started by a deploy. Never includes the deployer itself.
read -r -a SERVICES <<< "${DEPLOY_SERVICES:-db app tunnel}"

cd "$STACK_DIR"
compose() { docker compose --profile prod "$@"; }

# Optional: report the result as a commit status on GitHub ("deploy/home-server").
github_status() {
  [ -n "${GITHUB_STATUS_TOKEN:-}" ] || return 0
  curl -fsS -X POST "https://api.github.com/repos/$REPOSITORY/statuses/$SHA" \
    -H "Authorization: Bearer $GITHUB_STATUS_TOKEN" -H "Accept: application/vnd.github+json" \
    -d "{\"state\":\"$1\",\"context\":\"deploy/home-server\",\"description\":\"$2\"}" >/dev/null || true
}

# Updates APP_IMAGE in .env, writing in place so the file keeps its owner and mode.
set_image() {
  local updated
  updated="$(grep -v '^APP_IMAGE=' .env)"
  printf '%s\nAPP_IMAGE=%s\n' "$updated" "$1" > .env
}

running_version() {
  docker compose exec -T app wget -qO- http://127.0.0.1:3000/api/health 2>/dev/null \
    | sed -n 's/.*"version":"\([^"]*\)".*/\1/p'
}

# Waits until /api/health answers OK, and with version $1 when given.
wait_healthy() {
  local want="${1:-}" deadline=$((SECONDS + HEALTH_TIMEOUT)) got
  while [ $SECONDS -lt $deadline ]; do
    got="$(running_version)"
    if [ -n "$got" ] && { [ -z "$want" ] || [ "$got" = "$want" ]; }; then return 0; fi
    sleep 3
  done
  return 1
}

# Keeps the running and previous app images, removes older ones.
prune_images() {
  docker images "$IMAGE_REPO" --format '{{.Repository}}:{{.Tag}}' \
    | grep -vxF -e "$NEW_IMAGE" -e "${PREV_IMAGE:-none}" \
    | xargs -r docker rmi >/dev/null 2>&1 || true
}

[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "usage: deploy.sh <full 40-character commit sha>"; exit 2; }

git fetch --quiet origin "$BRANCH"
if ! git merge-base --is-ancestor "$SHA" "origin/$BRANCH"; then
  echo "$SHA is not on origin/$BRANCH, refusing to deploy"
  exit 2
fi

PREV_SHA="$(git rev-parse HEAD)"
PREV_IMAGE="$(sed -n 's/^APP_IMAGE=//p' .env | tail -n1)"
if [ "$PREV_SHA" = "$SHA" ] && [ "$PREV_IMAGE" = "$IMAGE_REPO:$SHA" ] && [ "$(running_version)" = "$SHA" ]; then
  echo "$SHA is already running"
  exit 10
fi
if [ "${FORCE:-}" != "1" ] && [ "$PREV_SHA" != "$SHA" ] && git merge-base --is-ancestor "$SHA" "$PREV_SHA"; then
  echo "$SHA is older than the running $PREV_SHA, skipping (FORCE=1 to deploy it anyway)"
  exit 10
fi

github_status pending "Deploying"
NEW_IMAGE="$IMAGE_REPO:$SHA"
echo "pulling $NEW_IMAGE"
docker pull --quiet "$NEW_IMAGE" >/dev/null || docker image inspect "$NEW_IMAGE" >/dev/null

echo "checking out $SHA (was $PREV_SHA)"
git checkout --quiet --detach "$SHA"
set_image "$NEW_IMAGE"

# Recreate only what changed. The deployer itself is never restarted from here.
compose up -d --no-build "${SERVICES[@]}"

if wait_healthy "$SHA"; then
  echo "healthy: /api/health reports $SHA"
  prune_images
  github_status success "Running on the home server"
  exit 0
fi

echo "new version did not become healthy within ${HEALTH_TIMEOUT}s; last app logs:"
docker compose logs --tail 40 app || true
echo "rolling back to $PREV_SHA ($PREV_IMAGE)"
git checkout --quiet --detach "$PREV_SHA"
if [ -n "$PREV_IMAGE" ]; then set_image "$PREV_IMAGE"; fi
compose up -d --no-build "${SERVICES[@]}"
if wait_healthy; then echo "rollback healthy"; else echo "rollback did not become healthy either, check the server"; fi
github_status failure "Deploy failed, rolled back"
exit 1
