/** Supported bundle/auto paths retain interleave asset traversal; B12 retired
 * the old global route with bodyless 410 responses for every legacy verb. */
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");

function read(rel) {
  return readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

const BUNDLE_ROUTE = "src/app/api/ppt/generate-bundle/route.ts";
const AUTO_GEN_ROUTE = "src/app/api/ppt/auto-generate/route.ts";
const STANDALONE_ROUTE = "src/app/api/ppt/route.ts";

// Helper: extract the skipFromDeck assignment expression body (between `=` and
// the terminating semicolon). Lets us test the M26 invariant without false
// positives from the M27 post-walk usage of isInterleaveOnlySlide elsewhere
// in the same file.
function skipFromDeckExpression(src) {
  const m = src.match(/const\s+skipFromDeck\s*=\s*([\s\S]*?);/);
  return m ? m[1] : null;
}

// ── Bundle path ─────────────────────────────────────────────────────────────
test("generate-bundle skipFromDeck does NOT OR with isInterleaveOnlySlide (M26 invariant)", () => {
  const src = read(BUNDLE_ROUTE);
  const importBlock = src.match(/from\s+["']@\/lib\/ppt\/slide-asset-check["']/);
  assert.ok(importBlock, "expected an import from @/lib/ppt/slide-asset-check");
  const expr = skipFromDeckExpression(src);
  assert.ok(expr !== null, "expected `const skipFromDeck = ...;` in bundle route");
  assert.ok(
    !/isInterleaveOnlySlide/.test(expr),
    "generate-bundle skipFromDeck (enabled-dict computation) must not include isInterleaveOnlySlide — that breaks asset embedding (M26 narrowed M21 to fix C41)"
  );
});

// ── Auto-generate path ──────────────────────────────────────────────────────
test("auto-generate skipFromDeck does NOT OR with isInterleaveOnlySlide (M26 invariant)", () => {
  const src = read(AUTO_GEN_ROUTE);
  const expr = skipFromDeckExpression(src);
  assert.ok(expr !== null, "expected `const skipFromDeck = ...;` in auto-generate route");
  assert.ok(
    !/isInterleaveOnlySlide/.test(expr),
    "auto-generate skipFromDeck (enabled-dict computation) must not include isInterleaveOnlySlide — that breaks asset embedding (M26 narrowed M21 to fix C41)"
  );
});

test("retired global PPT verbs return bodyless 410 without reading a request or importing mutable dependencies", async () => {
  const nativeRequire = createRequire(import.meta.url);
  const exports = {};
  const imports = [];
  const source = ts.transpileModule(read(STANDALONE_ROUTE), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  new Function("require", "exports", source)((name) => {
    imports.push(name);
    assert.equal(name, "next/server", "retired route may not load database, renderer, filesystem or provider modules");
    return nativeRequire(name);
  }, exports);
  const unreadableRequest = new Proxy({}, { get() { throw Error("retired route accessed request"); } });
  for (const verb of ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
    const response = await exports[verb](unreadableRequest);
    assert.equal(response.status, 410, verb);
    assert.equal(await response.text(), "", verb);
  }
  assert.deepEqual(imports, ["next/server"]);
});

test("slideHasMissingRequiredAsset remains wired in both supported routes", () => {
  for (const rel of [BUNDLE_ROUTE, AUTO_GEN_ROUTE]) {
    const src = read(rel);
    assert.ok(
      /slideHasMissingRequiredAsset\s*\(/.test(src),
      `${rel} must still call slideHasMissingRequiredAsset(...) — M26 only narrows isInterleaveOnlySlide`
    );
    assert.ok(
      /from\s+["']@\/lib\/ppt\/slide-asset-check["']/.test(src),
      `${rel} must still import from @/lib/ppt/slide-asset-check`
    );
  }
});
