import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../../scripts/historical-palms-backfill/common.js");
test("immutable baseline refuses an existing run receipt", () => {
  const id = `test-${Date.now()}-baseline`; const file = C.writeBaseline(id, { ok: true });
  assert.throws(() => C.writeBaseline(id, { ok: false }), { code: "EEXIST" });
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
});
