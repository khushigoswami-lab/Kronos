// Run after `npm run build`. Tests the same standalone output copied by Docker.
// HTTP requests are anonymous and must retain the real JSON 401 auth boundary.
// The source-runtime suite separately exercises authenticated Excel processing.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const Module = require("node:module");
const net = require("node:net");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const ts = require("typescript");
const { palmsPdf, sponsorWorkbook } = require("../../tests/fixtures/import-runtime/fixtures.cjs");

async function run() {
  const root = path.resolve(__dirname, "../..");
  const standalone = path.join(root, ".next/standalone");
  assert.ok(fs.existsSync(path.join(standalone, "server.js")), "run npm run build first");
  const socket = net.createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const child = spawn(process.execPath, [
    "--require", path.join(root, "tests/fixtures/import-runtime/without-canvas.cjs"),
    path.join(standalone, "server.js"),
  ], {
    cwd: standalone,
    env: { ...process.env, NODE_ENV: "production", PORT: String(port), HOSTNAME: "127.0.0.1",
      AUTH_SECRET: "f07-packaged-runtime-fixture-only", NEXTAUTH_SECRET: "f07-packaged-runtime-fixture-only",
      NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", (chunk) => { logs += chunk; });
  child.stderr.on("data", (chunk) => { logs += chunk; });
  const closed = once(child, "close");
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`standalone startup timeout: ${logs}`)), 30_000);
      child.once("error", (error) => { clearTimeout(timeout); reject(error); });
      child.once("exit", (code) => { clearTimeout(timeout); reject(new Error(`standalone exited ${code}: ${logs}`)); });
      child.stdout.on("data", () => {
        if (logs.includes("Ready in")) { clearTimeout(timeout); resolve(); }
      });
    });
    for (const route of ["import/preview", "import", "import/detect"]) {
      const body = new FormData();
      body.append("file", new File([sponsorWorkbook()], "fixture-sponsor.xlsx"));
      body.append("reportType", "SPONSOR");
      const response = await fetch(`http://127.0.0.1:${port}/api/chapters/11111111-2222-4333-8444-555555555555/${route}`, {
        method: "POST", body, signal: AbortSignal.timeout(30_000),
      });
      assert.equal(response.status, 401, `${route}: ${await response.clone().text()}\n${logs}`);
      assert.match(response.headers.get("content-type"), /application\/json/);
      assert.equal((await response.json()).error, "Unauthorized");
      process.stdout.write(`PASS packaged ${route}: JSON 401 with native canvas unavailable\n`);
    }
    assert.doesNotMatch(logs, /ReferenceError: DOMMatrix/);
  } finally {
    child.kill();
    await closed;
  }

  // Resolve and execute the unchanged application parser against only the
  // packaged dependencies, to catch missing worker/native files in tracing.
  const filename = path.join(standalone, "f07-parser-probe.mjs");
  const originalLoad = Module._load;
  Module._load = function load(request, parent, isMain) {
    if (request.startsWith("@napi-rs/canvas")) {
      const resolved = Module._resolveFilename(request, parent);
      assert.ok(resolved.startsWith(standalone + path.sep), `${request} fell back to host dependencies`);
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    fs.writeFileSync(filename, ts.transpileModule(fs.readFileSync(path.join(root, "src/lib/import/pdf-parser.ts"), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText + "\nexport const pdfEntry = import.meta.resolve('pdf-parse');\n");
    const parser = await import(pathToFileURL(filename).href);
    assert.ok(parser.pdfEntry.startsWith(pathToFileURL(standalone + path.sep).href), "pdf-parse missing from standalone");
    const result = await parser.parsePdfBuffer(palmsPdf());
    assert.equal(result.success, true, result.error);
    assert.equal(result.data.metadata.chapterName, "Fixture Chapter");
    assert.equal(result.data.rows.length, 1);
    assert.equal(result.data.rows[0].firstName, "Ada");
    assert.equal(result.data.rows[0].tyfcbValue, 800);
    process.stdout.write("PASS PALMS PDF with standalone native dependency and worker files\n");
  } finally {
    Module._load = originalLoad;
    fs.unlinkSync(filename);
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
