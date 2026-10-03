/* eslint-disable @typescript-eslint/no-require-imports -- This direct Node test covers the executable fixture boundary. */

const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

const { childEnvironment } = require("./voucher-selection-fixture.cjs");
const root = path.resolve(__dirname, "..");

test("fixture child environment removes OTP bypass and provider credentials", () => {
  const keys = [
    "NEXT_PUBLIC_BYPASS_PROFILE_OTP",
    "BYPASS_PROFILE_OTP",
    "REQUIRE_PROFILE_OTP",
    "RESEND_API_KEY",
    "WORKER_SECRET",
  ];
  const before = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  try {
    for (const key of keys) process.env[key] = "fixture-should-scrub-this";
    const environment = childEnvironment();
    for (const key of keys) assert.equal(environment[key], undefined);
    assert.equal(environment.NEXT_TELEMETRY_DISABLED, "1");
  } finally {
    for (const key of keys) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  }
});

test("browser fixture config rejects a foreign BNI_VOUCHER_BASE_URL before tests run", () => {
  const result = spawnSync(
    process.execPath,
    [
      path.join(root, "node_modules", "@playwright", "test", "cli.js"),
      "test",
      "--config",
      "playwright.voucher-selection.config.ts",
      "--list",
    ],
    {
      cwd: root,
      env: { ...process.env, BNI_VOUCHER_BASE_URL: "https://fixture-escape.invalid" },
      encoding: "utf8",
    },
  );

  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}\n${result.stderr}`, /loopback fixture origin/i);
});

test("browser fixture config accepts only its canonical loopback origin", () => {
  const result = spawnSync(
    process.execPath,
    [
      path.join(root, "node_modules", "@playwright", "test", "cli.js"),
      "test",
      "--config",
      "playwright.voucher-selection.config.ts",
      "--list",
    ],
    {
      cwd: root,
      env: { ...process.env, BNI_VOUCHER_BASE_URL: "http://localhost:3056" },
      encoding: "utf8",
    },
  );

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
