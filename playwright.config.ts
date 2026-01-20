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
    // Use LOCAL_TEST=true to test against localhost
    baseURL: process.env.LOCAL_TEST === "true"
      ? "http://localhost:3000"
      : "https://kronos.letsdoitsmartly.com",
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
