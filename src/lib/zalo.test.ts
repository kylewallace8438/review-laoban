import type { OAuth2Tokens } from "better-auth";
import { afterEach, describe, expect, it, vi } from "vitest";
import { zalo } from "./zalo";

const config = zalo({ appId: "12345", secretKey: "s3cret" });

function mockFetch(body: unknown, status = 200) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("zalo provider config", () => {
  it("uses Zalo's v4 authorize endpoint with app_id and no PKCE", () => {
    expect(config.authorizationUrl).toBe("https://oauth.zaloapp.com/v4/permission");
    expect(config.authorizationUrlParams).toEqual({ app_id: "12345" });
    expect(config.pkce).toBe(false);
  });
});

describe("zalo getToken", () => {
  it("sends the secret in a secret_key header and app_id in the form body", async () => {
    const fetch = mockFetch({ access_token: "AT", refresh_token: "RT", expires_in: "3600" });
    const tokens = await config.getToken!({ code: "the-code", redirectURI: "http://x/cb" });

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://oauth.zaloapp.com/v4/access_token");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).secret_key).toBe("s3cret");
    const body = new URLSearchParams(init.body as string);
    expect(Object.fromEntries(body)).toEqual({ code: "the-code", app_id: "12345", grant_type: "authorization_code" });

    expect(tokens.accessToken).toBe("AT");
    expect(tokens.refreshToken).toBe("RT");
    // expires_in arrives as a string of seconds
    const ms = tokens.accessTokenExpiresAt!.getTime() - Date.now();
    expect(ms).toBeGreaterThan(3500 * 1000);
    expect(ms).toBeLessThanOrEqual(3600 * 1000);
  });

  it("throws when Zalo returns an error instead of a token", async () => {
    mockFetch({ error: -14019, error_name: "Invalid code" });
    await expect(config.getToken!({ code: "bad", redirectURI: "http://x/cb" })).rejects.toThrow("Invalid code");
  });
});

describe("zalo getUserInfo", () => {
  const tokens = { accessToken: "AT" } as OAuth2Tokens;

  it("passes the token in an access_token header and maps the profile", async () => {
    const fetch = mockFetch({
      error: 0,
      message: "Success",
      id: "998877",
      name: "Lan Nguyễn",
      picture: { data: { url: "https://zalo.example/avatar.jpg" } },
    });
    const user = await config.getUserInfo!(tokens);

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("https://graph.zalo.me/v2.0/me?fields=id,name,picture");
    expect((init.headers as Record<string, string>).access_token).toBe("AT");
    expect(user).toEqual({
      id: "998877",
      name: "Lan Nguyễn",
      image: "https://zalo.example/avatar.jpg",
      email: "998877@zalo.invalid",
      emailVerified: false,
    });
  });

  it("returns null when Zalo reports an error", async () => {
    mockFetch({ error: 210, message: "User not visible" });
    expect(await config.getUserInfo!(tokens)).toBeNull();
  });

  it("returns null without an access token", async () => {
    expect(await config.getUserInfo!({} as OAuth2Tokens)).toBeNull();
  });
});
