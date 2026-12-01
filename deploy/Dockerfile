# Webhook receiver + deploy tools. Built on the server from this repo:
#   docker compose --profile prod up -d --build deployer
FROM node:24-alpine
RUN apk add --no-cache bash curl git su-exec docker-cli docker-cli-compose \
 && git config --system --add safe.directory '*'
WORKDIR /deployer
COPY webhook-lib.mjs webhook.mjs deploy.sh entrypoint.sh ./
EXPOSE 9000
# Starts as root only to look up the folder owner and socket group, then drops to them.
CMD ["/deployer/entrypoint.sh"]
