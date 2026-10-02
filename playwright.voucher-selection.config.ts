import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: "voucher-selection.spec.ts",
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  workers: 1,
  reporter: "list",
  timeout: 60_000,
  use: {
    baseURL: process.env.BNI_VOUCHER_BASE_URL || "http://localhost:3056",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "voucher-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "voucher-firefox", use: { ...devices["Desktop Firefox"] } },
  ],
});
