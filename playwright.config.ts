import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [["html"], ["list"]],
  timeout: 60000,
  use: {
    // Default to localhost for local development
    // Set PROD_TEST=true to test against production
    baseURL: process.env.PROD_TEST === "true"
      ? "https://kronos.letsdoitsmartly.com"
      : "http://localhost:3000",
    trace: "on",
    screenshot: "on",
    video: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"] },
    },
  ],
});
