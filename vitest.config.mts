import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

// Pick up DATABASE_URL (and DB_PORT) from the local .env, like the app does.
if (existsSync(".env")) process.loadEnvFile(".env");

// Database tests use their own database (`<dev db>_test`) on the same Postgres
// server, so they never touch development data. Override with TEST_DATABASE_URL.
function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const base = new URL(process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/review_laoban");
  base.pathname = `${base.pathname.replace(/_test$/, "")}_test`;
  return base.toString();
}
// Read by tests/db/global-setup.ts, which runs in this process.
process.env.TEST_DATABASE_URL = testDatabaseUrl();

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts", "deploy/**/*.test.mjs"],
          environment: "node",
        },
      },
      {
        extends: true,
        test: {
          name: "db",
          include: ["tests/db/**/*.test.ts"],
          environment: "node",
          globalSetup: ["tests/db/global-setup.ts"],
          setupFiles: ["tests/db/setup.ts"],
          // All files share one test database, so run them one at a time.
          fileParallelism: false,
          env: { DATABASE_URL: process.env.TEST_DATABASE_URL },
        },
      },
    ],
  },
});
