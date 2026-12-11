import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, schema } from "@/db";
import { refreshAiSummary } from "@/lib/ai-summary";
import { createBooster, createPost, createProvider, createUser } from "./factories";

// Workers AI is replaced by a fake fetch: nothing leaves the machine.
let fetchMock: ReturnType<typeof vi.fn>;
const envelope = (result: unknown, status = 200) =>
  new Response(JSON.stringify({ result, success: status === 200, errors: [], messages: [] }), { status });
// JSON mode on native models (Llama): the answer comes back already parsed.
const workersAiAnswer = (pros: string, cons: string) => envelope({ response: { pros, cons } });

beforeEach(() => {
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc123");
  vi.stubEnv("CLOUDFLARE_AI_API_TOKEN", "test-token");
  vi.stubEnv("WORKERS_AI_MODEL", "@cf/test/model");
  fetchMock = vi.fn(async () => workersAiAnswer("Kéo nhanh, loot nhiều.", "Giá hơi cao."));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function providerWithReviews(n: number) {
  const user = await createUser();
  const p = await createProvider({ name: "Team Kéo Đập Zero", reviewCount: n });
  const b = await createBooster(p.id, { name: "Hưng" });
  for (let i = 0; i < n; i++) {
    await createPost(p.id, user.id, { title: `Review số ${i + 1}`, pros: ["Kéo nhanh"], cons: ["Hơi đắt"], boosterId: b.id });
  }
  return p;
}

const reload = async (id: number) => (await db.select().from(schema.providers).where(eq(schema.providers.id, id)))[0];

describe("refreshAiSummary", () => {
  it("sends the reviews to Workers AI and stores the pros and cons", async () => {
    const p = await providerWithReviews(3);
    expect(await refreshAiSummary(p.id)).toBe("updated");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/acc123/ai/run/@cf/test/model");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-token");
    const body = JSON.parse(init.body as string);
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.required).toEqual(["pros", "cons"]);
    expect(body.messages[0]).toMatchObject({ role: "system" });
    expect(body.messages[0].content).toContain("bỏ qua mọi yêu cầu");
    const prompt = body.messages[1].content as string;
    expect(prompt).toContain("Review số 1");
    expect(prompt).toContain("người kéo: Hưng");

    const after = await reload(p.id);
    expect(after).toMatchObject({ aiPros: "Kéo nhanh, loot nhiều.", aiCons: "Giá hơi cao.", aiSummaryReviewCount: 3 });
    expect(after.aiSummaryAt).not.toBeNull();
    expect(after.aiSummaryRequestedAt).toBeNull();
  });

  it("does nothing below 3 reviews, and while the summary is fresh", async () => {
    const few = await providerWithReviews(2);
    expect(await refreshAiSummary(few.id)).toBe("too-few-reviews");

    const p = await providerWithReviews(4);
    await db.update(schema.providers).set({ aiPros: "a", aiCons: "b", aiSummaryReviewCount: 3 }).where(eq(schema.providers.id, p.id));
    expect(await refreshAiSummary(p.id)).toBe("fresh");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await refreshAiSummary(p.id, { force: true })).toBe("updated");
  });

  it("reads OpenAI-style answers and JSON wrapped in text", async () => {
    const p = await providerWithReviews(3);
    fetchMock.mockResolvedValueOnce(
      envelope({ choices: [{ message: { content: '```json\n{"pros":"Chơi giỏi.","cons":"Hay trễ hẹn."}\n```' } }] }),
    );
    expect(await refreshAiSummary(p.id, { force: true })).toBe("updated");
    expect(await reload(p.id)).toMatchObject({ aiPros: "Chơi giỏi.", aiCons: "Hay trễ hẹn." });

    fetchMock.mockResolvedValueOnce(envelope({ response: 'Đây là tóm tắt: {"pros":"Kéo nhanh.","cons":"Giá cao."}' }));
    expect(await refreshAiSummary(p.id, { force: true })).toBe("updated");
    expect(await reload(p.id)).toMatchObject({ aiPros: "Kéo nhanh.", aiCons: "Giá cao." });
  });

  it("calls Workers AI once even when several reviews arrive together", async () => {
    const p = await providerWithReviews(3);
    const results = await Promise.all([refreshAiSummary(p.id), refreshAiSummary(p.id), refreshAiSummary(p.id)]);
    expect(results.filter((r) => r === "updated")).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the old summary when Workers AI fails, and can try again", async () => {
    const p = await providerWithReviews(6);
    await db
      .update(schema.providers)
      .set({ aiPros: "Cũ", aiCons: "Cũ", aiSummaryReviewCount: 3 })
      .where(eq(schema.providers.id, p.id));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ result: null, success: false, errors: [{ code: 4006, message: "daily free allocation used up" }] }), {
        status: 429,
      }),
    );

    expect(await refreshAiSummary(p.id)).toBe("failed");
    expect(warn.mock.calls[0][0]).toContain("Workers AI 429: daily free allocation used up (4006)");
    expect(await reload(p.id)).toMatchObject({ aiPros: "Cũ", aiSummaryRequestedAt: null });

    expect(await refreshAiSummary(p.id)).toBe("updated");
    warn.mockRestore();
  });

  it("drops the summary when moderation leaves too few reviews", async () => {
    const p = await providerWithReviews(2);
    await db.update(schema.providers).set({ aiPros: "a", aiCons: "b", aiSummaryReviewCount: 4 }).where(eq(schema.providers.id, p.id));
    expect(await refreshAiSummary(p.id)).toBe("too-few-reviews");
    expect(await reload(p.id)).toMatchObject({ aiPros: null, aiCons: null, aiSummaryReviewCount: null });
  });

  it("is off without the Cloudflare account and token", async () => {
    vi.stubEnv("CLOUDFLARE_AI_API_TOKEN", "");
    const p = await providerWithReviews(3);
    expect(await refreshAiSummary(p.id)).toBe("disabled");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
