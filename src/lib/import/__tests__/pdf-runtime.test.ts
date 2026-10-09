import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("import runtime with the pinned PDF package (no PDF mocks)", () => {
  it.each([
    ["excel-without-canvas", "previews and imports a sponsor workbook without DOMMatrix or native canvas"],
    ["pdf", "extracts a real PALMS PDF using the v2 API"],
    ["invalid-pdf", "reports the real parser error for malformed PDF data"],
    ["pdf-without-canvas", "reports a missing PDF runtime through the existing error contract"],
  ])("%s: %s", (mode) => {
    const output = execFileSync(process.execPath, [
      path.resolve("tests/fixtures/import-runtime/server.cjs"), mode,
    ], { encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "pipe"] });
    expect(output).toContain(`PASS ${mode}`);
  }, 35_000);
});
