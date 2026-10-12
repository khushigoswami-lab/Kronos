// Runs in a fresh Node process, outside Vitest's module transforms/mocks.
// Only authentication, persistence and score recalculation are replaced.
// Routes, XLSX, PDF detection/parsing, validation and matching stay real.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const ts = require("typescript");
const { palmsPdf, sponsorWorkbook } = require("./fixtures.cjs");

const mode = process.argv[2];
const root = path.resolve(__dirname, "../../..");
const chapterId = "11111111-2222-4333-8444-555555555555";
const chapter = { id: chapterId, name: "Fixture Chapter", bniCredential: null };
const rows = [];
const session = { user: { id: "fixture-admin", role: "CHAPTER_ADMIN", chapterId } };
const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (mode.includes("without-canvas") && request.startsWith("@napi-rs/canvas")) {
    const error = new Error("Native canvas unavailable in runtime fixture");
    error.code = "MODULE_NOT_FOUND";
    throw error;
  }
  if (request === "@/lib/auth") return { auth: async () => session };
  if (request === "@/lib/authorization/chapter-action") {
    return { authorizeChapterAction: async () => ({ ok: true, actor: { userId: session.user.id } }) };
  }
  if (request === "@/lib/chapter-api-access") return { userMayAccessChapterRoute: async () => true };
  if (request === "@/lib/scoring/calculator") {
    return { recalculateAllScores: async () => ({ monthsProcessed: 1, membersProcessed: 1 }) };
  }
  if (request === "@/lib/prisma") {
    return { prisma: {
      chapter: { findUnique: async () => chapter },
      member: { findMany: async () => [{ id: "fixture-member", firstName: "Ada", lastName: "Fixture" }] },
      importBatch: { create: async () => ({ id: "fixture-batch" }), update: async () => ({ id: "fixture-batch" }) },
      rawActivityData: {
        findFirst: async ({ where }) => rows.find((row) => row.memberId === where.memberId && row.reportMonth === where.reportMonth) || null,
        create: async ({ data }) => { const row = { id: `raw-${rows.length}`, ...data }; rows.push(row); return row; },
        update: async ({ where, data }) => { const row = rows.find((row) => row.id === where.id); Object.assign(row, data); return row; },
      },
    } };
  }
  if (request.startsWith("@/")) request = path.join(root, "src", request.slice(2));
  return originalLoad.call(this, request, parent, isMain);
};
Module._extensions[".ts"] = function compile(module, filename) {
  const source = fs.readFileSync(filename, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: filename,
  });
  module._compile(outputText, filename);
};

async function run() {
  assert.equal(typeof globalThis.DOMMatrix, "undefined", "fixture must start without browser globals");
  if (mode === "excel-without-canvas") {
    const { NextRequest } = require("next/server");
    const routes = [
      require(path.join(root, "src/app/api/chapters/[chapterId]/import/preview/route.ts")),
      require(path.join(root, "src/app/api/chapters/[chapterId]/import/route.ts")),
    ];
    const workbook = sponsorWorkbook();
    for (const route of routes) {
      const body = new FormData();
      body.append("file", new File([workbook], "fixture-sponsor.xlsx"));
      body.append("reportType", "SPONSOR");
      const request = new NextRequest(`http://localhost/api/chapters/${chapterId}/import`, { method: "POST", body });
      const response = await route.POST(request, { params: Promise.resolve({ chapterId }) });
      const json = await response.json();
      assert.equal(response.status, 200, JSON.stringify(json));
      assert.equal(json.success, true);
      if (json.data.reportType) {
        assert.equal(json.data.reportType, "SPONSOR");
        assert.equal(json.data.memberMatches.matched.length, 1);
        assert.equal(json.data.fileInfo.sponsorRecordCount, 1);
      } else {
        assert.equal(json.data.dataImported.sponsorsUpdated, 1);
        assert.equal(rows.length, 1);
        assert.equal(rows[0].sponsorships, 1);
        // A period Excel workbook cannot prove a lifetime total.
        assert.equal(Object.hasOwn(rows[0].rawRowData, "lifetimeSponsorships"), false);
        assert.match(json.data.warnings.join(" "), /lifetime.*preserv/i);
      }
    }
    assert.equal(typeof globalThis.DOMMatrix, "undefined");
  } else {
    const { parsePdfBuffer } = require(path.join(root, "src/lib/import/pdf-parser.ts"));
    const data = mode === "invalid-pdf" ? new TextEncoder().encode("%PDF-1.4\ninvalid").buffer : palmsPdf();
    const result = await parsePdfBuffer(data);
    if (mode === "pdf") {
      assert.equal(result.success, true, result.error);
      assert.equal(result.data.type, "PALMS");
      assert.equal(result.data.metadata.chapterName, "Fixture Chapter");
      assert.equal(result.data.metadata.dateFrom, "01-10-2026");
      assert.equal(result.data.metadata.dateTo, "31-10-2026");
      assert.deepEqual(result.data.rows, [{
        firstName: "Ada", lastName: "Fixture", presentCount: 4, absentCount: 0, lateCount: 1,
        medicalCount: 0, substituteCount: 0, referralsGivenInside: 2, referralsGivenOutside: 3,
        referralsReceivedInside: 4, referralsReceivedOutside: 5, visitors: 6, oneToOnes: 7,
        tyfcbValue: 800, ceus: 9,
      }]);
      // The route and processor can parse the same input in succession.
      assert.ok(data.byteLength > 0);
      assert.deepEqual((await parsePdfBuffer(data)).data, result.data);
    } else {
      assert.equal(result.success, false);
      assert.match(result.error, mode.includes("without-canvas") ? /Failed to parse PDF:.*DOMMatrix/ : /Failed to parse PDF:.*Invalid PDF/i);
    }
  }
  process.stdout.write(`PASS ${mode}\n`);
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
