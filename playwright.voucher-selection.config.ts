import { defineConfig, devices } from "@playwright/test";

const fixtureOrigin = "http://localhost:3056";

function fixtureBaseUrl(value: string): string {
  let candidate: URL;
  try {
    candidate = new URL(value);
  } catch {
    throw new Error(`BNI_VOUCHER_BASE_URL must use the loopback fixture origin ${fixtureOrigin}.`);
  }

  if (
    candidate.origin !== fixtureOrigin ||
    candidate.username ||
    candidate.password ||
    candidate.pathname !== "/" ||
    candidate.search ||
    candidate.hash
  ) {
    throw new Error(`BNI_VOUCHER_BASE_URL must use the loopback fixture origin ${fixtureOrigin}.`);
  }

  return fixtureOrigin;
}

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
    baseURL: fixtureBaseUrl(process.env.BNI_VOUCHER_BASE_URL || fixtureOrigin),
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "voucher-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "voucher-firefox", use: { ...devices["Desktop Firefox"] } },
  ],
});
