#!/bin/sh
# Runs the webhook receiver as the owner of the stack folder (not root), so the
# git objects, deploy log and .env edits it makes stay owned by your user. It
# keeps access to Docker through the socket's group.
set -e
STACK_DIR="${STACK_DIR:-/opt/review-laoban}"

# The stack must be mounted at the same path it has on the host (see docker-compose.yml).
HOST_PATH="$(docker inspect -f "{{range .Mounts}}{{if eq .Destination \"$STACK_DIR\"}}{{.Source}}{{end}}{{end}}" "$(hostname)" 2>/dev/null || true)"
if [ "$HOST_PATH" != "$STACK_DIR" ]; then
  echo "STACK_DIR is $STACK_DIR but the stack folder is ${HOST_PATH:-unknown} on the host."
  echo "Set STACK_DIR=${HOST_PATH:-<the folder's real path>} in .env, then: docker compose --profile prod up -d deployer"
  exit 1
fi

RUN_UID="$(stat -c %u "$STACK_DIR")"
SOCK_GID="$(stat -c %g /var/run/docker.sock)"
export HOME=/tmp DOCKER_CONFIG=/tmp/.docker
exec su-exec "$RUN_UID:$SOCK_GID" node /deployer/webhook.mjs
