import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

export default defineConfig({
  testDir: path.resolve(__dirname, "../.."),
  testMatch: "generate-deck-panel-layout.spec.ts",
  workers: 1,
  retries: 0,
  timeout: 20_000,
  reporter: "list",
  outputDir: path.resolve(__dirname, "../../../artifacts/pathway-K/K5-REVIEW-FIXES/browser-results"),
  use: { ...devices["Desktop Chrome"], trace: "on", screenshot: "on" },
});
