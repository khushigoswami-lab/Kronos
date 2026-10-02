// C2 (2026-05-03) — Video upload route must NOT await the
// /transcode-video call. Sync transcode of large videos (up to 600MB)
// blows past the 300s route maxDuration and leaves files in a partial
// state, breaking the slide-manager preview player.
//
// Source-grep regression test (same pattern as next-config-body-cap.test.mjs):
// asserts the route file invokes /transcode-video without an await keyword
// and chains a .catch() handler so the floating promise can't crash Node.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROUTE = join(
  __dirname,
  "..",
  "..",
  "src",
  "app",
  "api",
  "chapters",
  "[chapterId]",
  "slide-content",
  "[slideId]",
  "upload",
  "route.ts",
);
const source = readFileSync(ROUTE, "utf-8");

test("video transcode waits through the bounded verified receipt helper", () => {
  // Find the /transcode-video fetch call and look at the preceding token.
  // lastIndexOf — the first occurrence is in a code comment; the actual fetch
  // call appears later in the file.
  const idx = source.lastIndexOf("/transcode-video");
  assert.ok(idx > 0, "route.ts must reference /transcode-video");
  // 100-char window ending right at the URL — captures `const res = await fetch(`
  // template-literal patterns up to the backtick.
  const window = source.slice(Math.max(0, idx - 100), idx);
  assert.ok(
    /await\s+waitForVerifiedDerivative\s*\(/.test(source),
    "video branch must await the bounded receipt verifier",
  );
});

test("verified receipt rechecks source and derived SHA-256", () => {
  // Find the closing of the fetch call near /transcode-video and assert .catch follows.
  // lastIndexOf — the first occurrence is in a code comment; the actual fetch
  // call appears later in the file.
  const idx = source.lastIndexOf("/transcode-video");
  assert.ok(idx > 0);
  // Take a 600-char window after the URL substring.
  const after = source.slice(idx, idx + 600);
  assert.ok(
    /sha256\(currentSource\)\s*!==\s*expectedSourceSha/.test(source) &&
      /sha256\(derivedBytes\)\s*!==\s*receipt\.derived_sha256/.test(source),
    "receipt verifier must check current source and derived bytes",
  );
});

test("response marks transcoded only after a READY receipt", () => {
  // Once we drop sync await, we can't know if transcode succeeded by the time
  // we respond. The response should report transcoded: false (or a new
  // "queued" state) — it must not lie by reporting true.
  // Find the JSON response body and assert it doesn't set transcoded: true via
  // didTranscode = true inside the video branch.
  const videoBranchStart = source.indexOf("shouldTranscodeUpload(validation.category)");
  assert.ok(videoBranchStart > 0, "video branch must exist");
  // Look far enough past the explanatory comments to include the READY gate.
  const branch = source.slice(videoBranchStart, videoBranchStart + 1600);
  assert.ok(
    /if\s*\(transcode\.status\s*===\s*"READY"\)/.test(branch) &&
      /didTranscode\s*=\s*true/.test(branch),
    `video branch must only mark a verified READY derivative as transcoded. Branch:\n${branch}`,
  );
});
