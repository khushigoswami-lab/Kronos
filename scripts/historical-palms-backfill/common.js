"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ROOT = path.join(process.cwd(), "artifacts", "historical-palms-backfill");
const MONTHS = ["2026-02", "2026-03", "2026-04"];
function runDirectory(runId) { if (!/^[A-Za-z0-9][A-Za-z0-9._-]{7,79}$/.test(runId)) throw new Error("run id must be a safe unique identifier"); return path.join(ROOT, runId); }
function writeBaseline(runId, value) { const dir = runDirectory(runId); fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); const file = path.join(dir, "before.json"); fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx", mode: 0o600 }); return file; }
function readBaseline(runId) { return JSON.parse(fs.readFileSync(path.join(runDirectory(runId), "before.json"), "utf8")); }
function hash(value) { return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex"); }
async function api(method, pathname, body) { const base = process.env.BACKFILL_BASE_URL; const cookie = process.env.BACKFILL_COOKIE; if (!base || !cookie) throw new Error("BACKFILL_BASE_URL and BACKFILL_COOKIE are required"); if (method !== "GET" && process.env.HISTORICAL_PALMS_ALLOW_WRITE !== "1") throw new Error("write mode requires HISTORICAL_PALMS_ALLOW_WRITE=1"); const response = await fetch(new URL(pathname, base), { method, headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }); const json = await response.json().catch(() => null); if (!response.ok) throw new Error(`${method} ${pathname} -> ${response.status}`); return json; }
module.exports = { MONTHS, api, hash, readBaseline, runDirectory, writeBaseline };
