import type { GenericOAuthConfig } from "better-auth/plugins/generic-oauth";

// Zalo Social API, OAuth v4.
// Docs: https://developers.zalo.me/docs/social-api/tham-khao/user-access-token-v4
// Zalo's request shapes are non-standard (`app_id` instead of `client_id`, the secret
// in a `secret_key` header), so token exchange and profile fetch are done by hand.
const AUTHORIZE_URL = "https://oauth.zaloapp.com/v4/permission";
const TOKEN_URL = "https://oauth.zaloapp.com/v4/access_token";
const PROFILE_URL = "https://graph.zalo.me/v2.0/me?fields=id,name,picture.type(large)";

type ZaloTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: string;
  error?: number;
  error_name?: string;
  error_description?: string;
};

type ZaloProfile = {
  error: number;
  message: string;
  id: string;
  name: string;
  picture?: { data?: { url?: string } };
};

export function zalo(options: { appId: string; secretKey: string }): GenericOAuthConfig<"zalo"> {
  return {
    providerId: "zalo",
    name: "Zalo",
    clientId: options.appId,
    clientSecret: options.secretKey,
    authorizationUrl: AUTHORIZE_URL,
    authorizationUrlParams: { app_id: options.appId },
    // Zalo documents its code_challenge as standard Base64 rather than the base64url
    // that PKCE S256 uses, so PKCE is left off; `state` still protects the redirect.
    pkce: false,
    async getToken({ code }) {
      const res = await fetch(TOKEN_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          secret_key: options.secretKey,
        },
        body: new URLSearchParams({
          code,
          app_id: options.appId,
          grant_type: "authorization_code",
        }),
      });
      const data = (await res.json()) as ZaloTokenResponse;
      if (!res.ok || !data.access_token) {
        throw new Error(`Zalo token exchange failed: ${data.error_name ?? data.error ?? res.status}`);
      }
      return {
        tokenType: "Bearer",
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        accessTokenExpiresAt: data.expires_in
          ? new Date(Date.now() + Number(data.expires_in) * 1000)
          : undefined,
      };
    },
    async getUserInfo(tokens) {
      if (!tokens.accessToken) return null;
      const res = await fetch(PROFILE_URL, { headers: { access_token: tokens.accessToken } });
      const profile = (await res.json()) as ZaloProfile;
      if (!res.ok || profile.error !== 0 || !profile.id) return null;
      return {
        id: profile.id,
        name: profile.name,
        image: profile.picture?.data?.url,
        // Zalo never shares email; the user table needs a unique one.
        email: `${profile.id}@zalo.invalid`,
        emailVerified: false,
      };
    },
  };
}
