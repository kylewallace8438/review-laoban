import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run a production build against a separate `<dev db>_e2e`
// database. No email is sent: the server prints emails to its log, which is
// written to SERVER_LOG and read by the tests (tests/e2e/helpers.ts).
if (existsSync(".env")) process.loadEnvFile(".env");

const PORT = 3100;
const baseURL = `http://localhost:${PORT}`;
const dbUrl = new URL(process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/review_laoban");
dbUrl.pathname = `${dbUrl.pathname.replace(/_e2e$/, "")}_e2e`;
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? dbUrl.toString();
export const SERVER_LOG = ".e2e/server.log";
process.env.E2E_SERVER_LOG = SERVER_LOG;
process.env.E2E_DATABASE_URL = E2E_DATABASE_URL;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    locale: "vi-VN",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Crisp's script host never resolves in tests: the widget's queued commands stay inspectable
        // in window.$crisp and nothing is sent to Crisp.
        launchOptions: { args: ["--host-resolver-rules=MAP client.crisp.chat ~NOTFOUND"] },
      },
    },
  ],
  webServer: {
    command: `mkdir -p .e2e && node tests/e2e/prepare-db.mjs && npm run build && npx next start --port ${PORT} > ${SERVER_LOG} 2>&1`,
    url: baseURL,
    timeout: 300_000,
    // Always start a fresh server: reusing one would skip the e2e database and log file.
    reuseExistingServer: false,
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      BETTER_AUTH_URL: baseURL,
      BETTER_AUTH_SECRET: "e2e-secret-not-for-production-0123456789",
      // Emails go to the server log; no third-party sign-in or bot check during tests.
      RESEND_API_KEY: "",
      GOOGLE_CLIENT_ID: "",
      FACEBOOK_CLIENT_ID: "",
      ZALO_APP_ID: "",
      TURNSTILE_SECRET_KEY: "",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
      R2_ACCOUNT_ID: "",
      // A made-up Crisp id turns the widget on; tests block client.crisp.chat so nothing loads from it.
      CRISP_WEBSITE_ID: "e2e-crisp-website",
    },
  },
});
