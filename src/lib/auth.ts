import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { db, schema } from "@/db";
import { zalo } from "./zalo";

// A provider is enabled only when its credentials are set, so local development
// works with whichever providers you have registered.
const socialProviders: Parameters<typeof betterAuth>[0]["socialProviders"] = {};
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  socialProviders.google = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    prompt: "select_account",
  };
}
if (process.env.FACEBOOK_CLIENT_ID && process.env.FACEBOOK_CLIENT_SECRET) {
  socialProviders.facebook = {
    clientId: process.env.FACEBOOK_CLIENT_ID,
    clientSecret: process.env.FACEBOOK_CLIENT_SECRET,
  };
}

const zaloEnabled = Boolean(process.env.ZALO_APP_ID && process.env.ZALO_SECRET_KEY);

export const enabledProviders = [
  ...Object.keys(socialProviders),
  ...(zaloEnabled ? ["zalo"] : []),
] as ("google" | "facebook" | "zalo")[];

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  // No passwords and no SMS: identity comes only from Google, Facebook or Zalo.
  emailAndPassword: { enabled: false },
  socialProviders,
  account: {
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      // Zalo users have a placeholder email, so linking Google/Facebook to a Zalo
      // account (or the reverse) needs different emails. Linking only happens
      // explicitly from the signed-in account page.
      allowDifferentEmails: true,
      disableImplicitLinking: true,
    },
  },
  user: {
    additionalFields: {
      role: { type: "string", input: false, defaultValue: "user" },
    },
  },
  plugins: [
    ...(zaloEnabled
      ? [
          genericOAuth({
            config: [
              zalo({ appId: process.env.ZALO_APP_ID!, secretKey: process.env.ZALO_SECRET_KEY! }),
            ],
          }),
        ]
      : []),
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
