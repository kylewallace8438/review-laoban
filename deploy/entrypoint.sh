#!/bin/sh
# Runs the webhook receiver as the owner of the stack folder (not root), so the
# git objects, deploy log and .env edits it makes stay owned by your user. It
# keeps access to Docker through the socket's group.
set -e
STACK_DIR="${STACK_DIR:-/opt/review-laoban}"
RUN_UID="$(stat -c %u "$STACK_DIR")"
SOCK_GID="$(stat -c %g /var/run/docker.sock)"
export HOME=/tmp DOCKER_CONFIG=/tmp/.docker
exec su-exec "$RUN_UID:$SOCK_GID" node /deployer/webhook.mjs
