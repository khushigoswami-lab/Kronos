// Regression test for the proxyClientMaxBodySize bump in next.config.ts.
//
// Background: yesterday's prod incident — 16 MB pptx uploads failed with
// "Failed to parse body as FormData" 500s. Root cause: Next.js 16 default
// proxyClientMaxBodySize is 10 MB; multipart bodies got silently truncated
// before the route handler ran, so request.formData() threw.
//
// VIDEO_MAX_BYTES (the largest per-type validator cap) is 600 MB, so the
// framework cap must be ≥ that for all upload types to reach the validator.
//
// This test pins the value so a careless edit doesn't silently regress.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { VIDEO_MAX_BYTES } from "../../src/lib/uploads/slide-content-upload.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, "..", "..");
const NEXT_CONFIG = join(REPO_ROOT, "next.config.ts");

test("next.config.ts sets proxyClientMaxBodySize >= VIDEO_MAX_BYTES", () => {
  const src = readFileSync(NEXT_CONFIG, "utf-8");
  // Match the integer literal after `proxyClientMaxBodySize:`.
  const m = src.match(/proxyClientMaxBodySize\s*:\s*(\d+)/);
  assert.ok(
    m,
    "next.config.ts must set experimental.proxyClientMaxBodySize as an integer literal " +
      "(verified runtime key in Next.js 16.1.1; '600mb' string form is not accepted).",
  );
  const configured = Number.parseInt(m[1], 10);
  assert.ok(
    configured >= VIDEO_MAX_BYTES,
    `proxyClientMaxBodySize=${configured} must be >= VIDEO_MAX_BYTES (${VIDEO_MAX_BYTES}). ` +
      `Otherwise large videos fail the framework body parser before the per-type validator runs.`,
  );
});

test("next.config.ts uses the runtime-honored key name (proxyClientMaxBodySize, not the docs-alias middlewareClientMaxBodySize)", () => {
  const src = readFileSync(NEXT_CONFIG, "utf-8");
  assert.match(
    src,
    /proxyClientMaxBodySize/,
    "Must use proxyClientMaxBodySize — Next.js 16.1.1 does not honor middlewareClientMaxBodySize at runtime.",
  );
});
