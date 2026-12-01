import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { deployDecision, verifySignature } from "./webhook-lib.mjs";

const secret = "a".repeat(40);
const sign = (body, key = secret) => `sha256=${createHmac("sha256", key).update(body).digest("hex")}`;

describe("verifySignature", () => {
  const body = Buffer.from('{"hello":"world"}');

  it("accepts GitHub's HMAC-SHA256 signature of the raw body", () => {
    expect(verifySignature(secret, body, sign(body))).toBe(true);
  });

  it("rejects a signature made with another secret", () => {
    expect(verifySignature(secret, body, sign(body, "b".repeat(40)))).toBe(false);
  });

  it("rejects a modified body", () => {
    expect(verifySignature(secret, Buffer.from('{"hello":"there"}'), sign(body))).toBe(false);
  });

  it.each([undefined, "", "sha1=abc", "sha256=", "sha256=zz"])("rejects a missing or malformed header %s", (header) => {
    expect(verifySignature(secret, body, header)).toBe(false);
  });
});

describe("deployDecision", () => {
  const config = { repository: "kylewallace8438/review-laoban", workflowName: "CI", branch: "main" };
  const sha = "0123456789abcdef0123456789abcdef01234567";
  const payload = (run = {}, extra = {}) => ({
    action: "completed",
    repository: { full_name: config.repository },
    workflow_run: {
      name: "CI",
      conclusion: "success",
      event: "push",
      head_branch: "main",
      head_sha: sha,
      head_repository: { full_name: config.repository },
      ...run,
    },
    ...extra,
  });

  it("deploys a successful CI run from a push to main", () => {
    expect(deployDecision("workflow_run", payload(), config)).toEqual({ deploy: true, sha });
  });

  it("deploys a manual run of CI on main", () => {
    expect(deployDecision("workflow_run", payload({ event: "workflow_dispatch" }), config).deploy).toBe(true);
  });

  it.each([
    ["a failed run", payload({ conclusion: "failure" })],
    ["a cancelled run", payload({ conclusion: "cancelled" })],
    ["a run that only started", payload({}, { action: "requested" })],
    ["another workflow", payload({ name: "Release" })],
    ["another branch", payload({ head_branch: "feature/x" })],
    ["a pull request run", payload({ event: "pull_request" })],
    ["a fork", payload({ head_repository: { full_name: "someone/review-laoban" } })],
    ["another repository", payload({}, { repository: { full_name: "someone/other" } })],
    ["a malformed sha", payload({ head_sha: "main; rm -rf /" })],
  ])("ignores %s", (_label, body) => {
    expect(deployDecision("workflow_run", body, config).deploy).toBe(false);
  });

  it("ignores other events, including GitHub's ping", () => {
    expect(deployDecision("ping", {}, config)).toEqual({ deploy: false, reason: "ping" });
    expect(deployDecision("push", payload(), config).deploy).toBe(false);
  });
});
