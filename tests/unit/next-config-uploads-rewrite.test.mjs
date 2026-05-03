// tests/unit/next-config-uploads-rewrite.test.mjs
//
// Bug B regression test: next.config.ts must rewrite /uploads/* requests to
// /api/uploads/* as an afterFiles fallthrough. Without this, files uploaded
// to /public/uploads/slide-content/ via the slide-manager UI after the latest
// deploy return 404 because Next.js standalone mode indexes /public at
// container startup and never re-scans.
//
// Pattern: source-grep regression test, same as next-config-body-cap.test.mjs.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const NEXT_CONFIG = join(__dirname, "..", "..", "next.config.ts");
const src = readFileSync(NEXT_CONFIG, "utf-8");

test("next.config.ts has rewrites() that maps /uploads/:path* to /api/uploads/:path* in afterFiles", () => {
  // 1. Has a rewrites function
  assert.ok(/rewrites\s*\(\s*\)\s*\{/.test(src), "rewrites() must be defined");
  // 2. Returns an afterFiles array
  assert.ok(/afterFiles\s*:\s*\[/.test(src), "rewrites() must return afterFiles");
  // 3. Has the /uploads source
  assert.ok(
    /source\s*:\s*['"`]\/uploads\/:path\*['"`]/.test(src),
    "afterFiles must include source: '/uploads/:path*'",
  );
  // 4. Has the /api/uploads destination
  assert.ok(
    /destination\s*:\s*['"`]\/api\/uploads\/:path\*['"`]/.test(src),
    "afterFiles must include destination: '/api/uploads/:path*'",
  );
});
