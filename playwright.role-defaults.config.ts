import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests", testMatch: "bni-role-defaults.spec.ts", fullyParallel: false, workers: 1,
  outputDir: "./test-results/role-defaults", reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:55527", screenshot: "only-on-failure", trace: "retain-on-failure" },
  webServer: { command: "node node_modules/vite/bin/vite.js --config tests/fixtures/role-defaults-editor/vite.config.ts --host 127.0.0.1 --port 55527 --strictPort", url: "http://127.0.0.1:55527/tests/fixtures/role-defaults-editor/", reuseExistingServer: false },
  projects: [{ name: "desktop", use: { viewport: { width: 1440, height: 900 } } }, { name: "mobile", use: { viewport: { width: 375, height: 812 } } }],
});
