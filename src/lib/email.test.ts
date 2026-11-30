import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// email.ts reads its settings when imported, so each test loads a fresh copy.
async function loadEmail(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return import("./email");
}

const message = { to: "lan@example.com", subject: "Xác nhận", text: "Bấm vào liên kết" };
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("sendEmail", () => {
  it("sends through Resend when an API key is set", async () => {
    const { sendEmail } = await loadEmail({
      RESEND_API_KEY: "re_test",
      EMAIL_FROM: "Review <onboarding@resend.dev>",
    });
    await sendEmail(message);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test");
    expect(JSON.parse(init.body as string)).toEqual({ from: "Review <onboarding@resend.dev>", ...message });
  });

  it("prints the email to the server log without an API key", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const { sendEmail } = await loadEmail({ RESEND_API_KEY: "" });
    await sendEmail(message);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(log.mock.calls[0][0]).toContain("lan@example.com");
    log.mockRestore();
  });

  it("throws when the provider rejects the email", async () => {
    fetchMock.mockResolvedValueOnce(new Response("domain not verified", { status: 403 }));
    const { sendEmail } = await loadEmail({ RESEND_API_KEY: "re_test" });
    await expect(sendEmail(message)).rejects.toThrow("403");
  });
});

describe("email templates", () => {
  it("include the user's name and the link", async () => {
    const { verificationEmail, resetPasswordEmail } = await loadEmail({});
    expect(verificationEmail("Lan", "https://x/verify").text).toContain("Chào Lan");
    expect(verificationEmail("Lan", "https://x/verify").text).toContain("https://x/verify");
    expect(resetPasswordEmail("Lan", "https://x/reset").text).toContain("https://x/reset");
  });
});
