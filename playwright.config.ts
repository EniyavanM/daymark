import { defineConfig, devices } from "@playwright/test";

const origin = `http://127.0.0.1:${process.env.TRACKER_TEST_PORT ?? 4173}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: origin, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "pnpm exec tsx scripts/test-server.ts",
    url: `${origin}/health`,
    reuseExistingServer: false,
    timeout: 60000,
  },
});
