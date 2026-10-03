import { defineConfig } from "@playwright/test";
export default defineConfig({ testDir: "./tests", testMatch: "bni-bulk-slide-links.spec.ts", fullyParallel: false, workers: 1, outputDir: "./test-results/bulk-slide-links", reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:55528", screenshot: "only-on-failure", trace: "retain-on-failure" },
  webServer: { command: "node node_modules/vite/bin/vite.js --config tests/fixtures/bulk-slide-links/vite.config.ts --host 127.0.0.1 --port 55528 --strictPort", url: "http://127.0.0.1:55528/tests/fixtures/bulk-slide-links/", reuseExistingServer: false },
  projects: [{ name: "desktop", use: { viewport: { width: 1440, height: 900 } } }, { name: "mobile", use: { viewport: { width: 375, height: 812 } } }],
});
