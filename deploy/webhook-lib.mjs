import { createHmac, timingSafeEqual } from "node:crypto";

/** Checks GitHub's `X-Hub-Signature-256` header (HMAC-SHA256 of the raw body). */
export function verifySignature(secret, rawBody, header) {
  if (typeof header !== "string" || !header.startsWith("sha256=")) return false;
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`);
  const received = Buffer.from(header);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/**
 * Decides whether a webhook should trigger a deploy. Only a successful run of the
 * CI workflow on the deploy branch of this repository, started by a push or a
 * manual "Run workflow" (never a pull request or fork), deploys. Returns { deploy: true, sha } or { deploy: false, reason }.
 */
export function deployDecision(event, payload, { repository, workflowName, branch }) {
  if (event === "ping") return { deploy: false, reason: "ping" };
  if (event !== "workflow_run") return { deploy: false, reason: `ignored event ${event}` };

  const run = payload?.workflow_run;
  if (payload?.action !== "completed") return { deploy: false, reason: `action ${payload?.action}` };
  if (payload?.repository?.full_name !== repository) return { deploy: false, reason: "other repository" };
  if (!run) return { deploy: false, reason: "no workflow_run" };
  if (run.name !== workflowName) return { deploy: false, reason: `workflow ${run.name}` };
  if (run.conclusion !== "success") return { deploy: false, reason: `conclusion ${run.conclusion}` };
  if (run.event !== "push" && run.event !== "workflow_dispatch") return { deploy: false, reason: `triggered by ${run.event}` };
  if (run.head_branch !== branch) return { deploy: false, reason: `branch ${run.head_branch}` };
  if (run.head_repository?.full_name !== repository) return { deploy: false, reason: "head from another repository" };
  if (!/^[0-9a-f]{40}$/.test(run.head_sha ?? "")) return { deploy: false, reason: "invalid sha" };

  return { deploy: true, sha: run.head_sha };
}
