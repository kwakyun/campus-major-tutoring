import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env.CI);
const webPort = process.env.E2E_WEB_PORT ?? "3000";
const apiPort = process.env.E2E_API_PORT ?? "4000";
const webBaseUrl = `http://localhost:${webPort}`;
const apiBaseUrl = `http://localhost:${apiPort}`;
const reuseExistingServer = process.env.E2E_REUSE_SERVER === "true";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  workers: 1,
  fullyParallel: false,
  retries: isCI ? 1 : 0,
  timeout: 45_000,
  reporter: isCI ? [["html", { open: "never" }], ["list"]] : [["list"]],
  use: {
    baseURL: webBaseUrl,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: "node apps/api/dist_app/main.js",
      url: `${apiBaseUrl}/health`,
      reuseExistingServer,
      timeout: 60_000,
      env: {
        PORT: apiPort,
        APP_ENV: "local",
        PERSISTENCE_MODE: "memory",
        PAYMENT_MODE: "fake",
        AI_PROVIDER_MODE: "disabled",
        SEASON_ANCHOR_MODE: "off",
        COMPLETION_ANCHOR_MODE: "off",
        STORAGE_MODE: "local",
      },
    },
    {
      command: `pnpm --filter @campus-major-tutoring/web exec next start -p ${webPort}`,
      url: webBaseUrl,
      reuseExistingServer,
      timeout: 60_000,
      env: {
        NEXT_PUBLIC_API_BASE_URL: apiBaseUrl,
      },
    },
  ],
});
