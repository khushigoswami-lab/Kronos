import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "save-order.playwright.ts",
  workers: 1,
  retries: 0,
  timeout: 180_000,
  outputDir: "artifacts/ppt-tuesday-20261013/daytime/B1/browser-results",
  reporter: [["line"]],
  use: { headless: true, viewport: { width: 1440, height: 2600 }, trace: "off", video: "off", screenshot: "off" },
});
