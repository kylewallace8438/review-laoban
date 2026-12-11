// GitHub webhook receiver for home-server deploys.
//
// GitHub sends a "workflow_run" event when CI finishes. A verified event for a
// successful CI run on main starts deploy.sh with that commit. Deploys run one at
// a time; if more arrive meanwhile, only the newest is deployed next.
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { deployDecision, verifySignature } from "./webhook-lib.mjs";

const config = {
  secret: process.env.WEBHOOK_SECRET ?? "",
  repository: process.env.GITHUB_REPOSITORY ?? "kylewallace8438/review-laoban",
  workflowName: process.env.CI_WORKFLOW_NAME ?? "CI",
  branch: process.env.DEPLOY_BRANCH ?? "main",
  port: Number(process.env.PORT ?? 9000),
  stackDir: process.env.STACK_DIR ?? "/opt/review-laoban",
};

if (config.secret.length < 32) {
  console.error("WEBHOOK_SECRET must be set (32+ characters, e.g. `openssl rand -hex 32`).");
  process.exit(1);
}

const logDir = `${config.stackDir}/.deploy`;
mkdirSync(logDir, { recursive: true });
function log(line) {
  const entry = `[${new Date().toISOString()}] ${line}\n`;
  process.stdout.write(entry);
  appendFileSync(`${logDir}/deploy.log`, entry);
}

const state = { running: null, pending: null, last: null };
const recentDeliveries = [];

function startDeploy(sha) {
  if (state.running) {
    state.pending = sha;
    log(`deploy of ${sha.slice(0, 7)} queued (busy with ${state.running.slice(0, 7)})`);
    return;
  }
  state.running = sha;
  log(`deploying ${sha}`);
  const child = spawn("/deployer/deploy.sh", [sha], { cwd: config.stackDir, env: process.env });
  child.stdout.on("data", (d) => log(String(d).trimEnd()));
  child.stderr.on("data", (d) => log(String(d).trimEnd()));
  child.on("close", (code) => {
    const outcome = code === 0 ? "deployed" : code === 10 ? "skipped" : "failed";
    state.last = { sha, outcome, at: new Date().toISOString() };
    log(`deploy of ${sha.slice(0, 7)} ${outcome}${outcome === "failed" ? ` (exit ${code})` : ""}`);
    state.running = null;
    if (state.pending) {
      const next = state.pending;
      state.pending = null;
      startDeploy(next);
    }
  });
}

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

createServer((req, res) => {
  if (req.method === "GET" && req.url === "/healthz") {
    return send(res, 200, { ok: true, running: state.running, pending: state.pending, last: state.last });
  }
  if (req.method !== "POST" || req.url !== "/hooks/github") return send(res, 404, { error: "not found" });

  const chunks = [];
  let size = 0;
  req.on("data", (chunk) => {
    size += chunk.length;
    if (size > 5_000_000) req.destroy();
    else chunks.push(chunk);
  });
  req.on("end", () => {
    const raw = Buffer.concat(chunks);
    if (!verifySignature(config.secret, raw, req.headers["x-hub-signature-256"])) {
      log(`rejected request with bad signature from ${req.headers["cf-connecting-ip"] ?? req.socket.remoteAddress}`);
      return send(res, 401, { error: "bad signature" });
    }

    const delivery = String(req.headers["x-github-delivery"] ?? "");
    if (delivery && recentDeliveries.includes(delivery)) return send(res, 200, { ok: true, duplicate: true });
    recentDeliveries.push(delivery);
    if (recentDeliveries.length > 200) recentDeliveries.shift();

    let payload;
    try {
      payload = JSON.parse(raw.toString("utf8"));
    } catch {
      return send(res, 400, { error: "invalid JSON" });
    }

    const decision = deployDecision(String(req.headers["x-github-event"]), payload, config);
    if (!decision.deploy) return send(res, 200, { ok: true, deploy: false, reason: decision.reason });

    // Answer right away (GitHub waits at most 10s) and deploy in the background.
    startDeploy(decision.sha);
    send(res, 202, { ok: true, deploy: true, sha: decision.sha });
  });
}).listen(config.port, () => {
  log(`webhook receiver listening on :${config.port} for ${config.repository}@${config.branch}`);
  // On start (first install, reboot, after `docker compose down`), make sure the
  // checked-out commit is live. A no-op when it already is.
  try {
    const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: config.stackDir, encoding: "utf8" }).trim();
    startDeploy(head);
  } catch (e) {
    log(`could not read the checked-out commit: ${e.message}`);
  }
});
