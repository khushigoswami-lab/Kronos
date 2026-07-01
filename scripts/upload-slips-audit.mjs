#!/usr/bin/env node
/**
 * Reusable manual uploader for a BNI "Slips Audit" Excel export.
 *
 * WHY THIS EXISTS
 * ---------------
 * The automated worker scrapes the Slips Audit from BNI Connect. When that is
 * unavailable (portal change, outage, or you simply have the Excel in hand),
 * this script lets you push a Slips Audit spreadsheet straight into production.
 *
 * It does NOT write to the database directly. It rebuilds the report as the
 * BNI "View on screen" HTML that the worker would have submitted, and POSTs it
 * to the SAME internal endpoint the worker uses
 * (/api/internal/bni-fetch/submit). That means the data goes through the exact
 * production pipeline: member matching, the slipsDraft cache, and the 50%
 * deactivation safety guard. No bypasses, no divergent logic.
 *
 * EXPECTED EXCEL COLUMNS (header row; matched by NAME, order-independent):
 *   First Name | Last Name | PALMS | RGI | RGO | RRI | RRO | V | 1-2-1 | TYFCB | CEU | T
 *   - "PALMS"  = single attendance letter (P/A/L/M/S)
 *   - "1-2-1"  = one-to-ones. Excel often auto-converts the text "1-2-1" into a
 *                date serial (e.g. 36923 -> "2/1/01"); this script detects a
 *                non-text header in that position and relabels it "1-2-1".
 *
 * USAGE
 *   WORKER_API_KEY=... node scripts/upload-slips-audit.mjs \
 *     --file Book1.xlsx \
 *     --meeting-date 2026-07-01 \
 *     --job-id <uuid-of-an-existing-PROCESSING-or-COMPLETED-fetch-job> \
 *     [--status Draft]            # Draft (default) caches as slipsDraft; Complete clears it
 *     [--report-month 2026-07]    # defaults to the meeting-date's month
 *     [--url https://kronos.letsdoitsmartly.com]
 *     [--dry-run]                 # print the generated HTML + payload, do not POST
 *
 * The endpoint requires a real fetch-job id (it updates that job's status +
 * history). Reuse the id of any recent SLIPS_AUDIT job for the chapter; the
 * submit handler accepts jobs in PROCESSING or COMPLETED state.
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const XLSX = require("xlsx");

// ---- arg parsing -----------------------------------------------------------
function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        args[key] = true; // boolean flag
      } else {
        args[key] = next;
        i++;
      }
    }
  }
  return args;
}

const args = parseArgs(process.argv);
const FILE = args.file;
const MEETING_DATE = args["meeting-date"];
const JOB_ID = args["job-id"];
const STATUS = args.status || "Draft";
const URL = (args.url || "https://kronos.letsdoitsmartly.com").replace(/\/+$/, "");
const DRY_RUN = !!args["dry-run"];
const API_KEY = process.env.WORKER_API_KEY;

function fail(msg) {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
}

if (!FILE) fail("--file <xlsx> is required");
if (!MEETING_DATE || !/^\d{4}-\d{2}-\d{2}$/.test(MEETING_DATE))
  fail("--meeting-date YYYY-MM-DD is required (drives the scoring period)");
if (!/^(Draft|Complete)$/i.test(STATUS)) fail("--status must be Draft or Complete");
if (!DRY_RUN && !JOB_ID) fail("--job-id <uuid> is required (unless --dry-run)");
if (!DRY_RUN && !API_KEY) fail("WORKER_API_KEY env var is required (unless --dry-run)");

const REPORT_MONTH = args["report-month"] || MEETING_DATE.slice(0, 7);

// ---- canonical header mapping ----------------------------------------------
// Keep only columns the BNI HTML parser understands. Pass each through under a
// header name it recognises. Anything we don't recognise is dropped from the
// table (it would be ignored by the parser anyway), EXCEPT the one-to-ones
// column whose header Excel commonly mangles into a date/number.
const CANON = {
  "first name": "First Name",
  "last name": "Last Name",
  palms: "PALMS",
  rgi: "RGI",
  rgo: "RGO",
  rri: "RRI",
  rro: "RRO",
  v: "V",
  "1-2-1": "1-2-1",
  "121": "1-2-1",
  tyfcb: "TYFCB",
  ceu: "CEU",
  t: "T",
};

function canonHeader(raw) {
  // Excel mangles "1-2-1" into a date serial / Date object — relabel it.
  if (raw instanceof Date) return "1-2-1";
  if (typeof raw === "number") return "1-2-1";
  const key = String(raw).toLowerCase().trim();
  return CANON[key] || null; // null => column dropped
}

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// ---- read + transform ------------------------------------------------------
const wb = XLSX.read(readFileSync(FILE), { type: "buffer", cellDates: false });
const sheet = wb.Sheets[wb.SheetNames[0]];
const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, blankrows: false });
if (rows.length < 2) fail("spreadsheet has no data rows");

const rawHeaders = rows[0];
const canonHeaders = rawHeaders.map(canonHeader);
const keepIdx = canonHeaders
  .map((h, i) => (h ? i : -1))
  .filter((i) => i >= 0);

const headerCells = keepIdx.map((i) => canonHeaders[i]);
if (!headerCells.includes("First Name") || !headerCells.includes("Last Name"))
  fail("could not find First Name / Last Name columns");

const dataRows = rows.slice(1).filter((r) => {
  const fi = keepIdx[headerCells.indexOf("First Name")];
  return r[fi] !== undefined && String(r[fi]).trim() !== "";
});

// ---- build BNI "View on screen" HTML ---------------------------------------
const th = headerCells.map((h) => `<th>${esc(h)}</th>`).join("");
const trs = dataRows
  .map((r) => {
    const tds = keepIdx
      .map((i) => {
        const v = r[i];
        return `<td>${v === undefined || v === null ? "" : esc(v)}</td>`;
      })
      .join("");
    return `<tr>${tds}</tr>`;
  })
  .join("\n");

const html = [
  `<!-- SLIPS AUDIT REPORT -->`,
  `<!-- Meeting Date: ${MEETING_DATE} -->`,
  `<!-- Status: ${STATUS[0].toUpperCase()}${STATUS.slice(1).toLowerCase()} -->`,
  `<!-- DATA TABLE -->`,
  `<table border="1"><thead><tr>${th}</tr></thead><tbody>`,
  trs,
  `</tbody></table>`,
].join("\n");

console.log(
  `Parsed ${dataRows.length} member rows; columns kept: ${headerCells.join(", ")}`
);
console.log(`Meeting date: ${MEETING_DATE} (month ${REPORT_MONTH}); status: ${STATUS}`);

if (DRY_RUN) {
  console.log("\n----- DRY RUN: generated HTML -----\n");
  console.log(html);
  console.log("\n(no request sent)");
  process.exit(0);
}

// ---- submit ----------------------------------------------------------------
const body = {
  jobId: JOB_ID,
  reportType: "SLIPS_AUDIT",
  htmlContent: html,
  reportMonth: REPORT_MONTH,
  workerId: "manual-upload-script",
};

const res = await fetch(`${URL}/api/internal/bni-fetch/submit`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
  body: JSON.stringify(body),
});

const text = await res.text();
let json;
try {
  json = JSON.parse(text);
} catch {
  json = text;
}

console.log(`\nHTTP ${res.status}`);
console.log(typeof json === "string" ? json : JSON.stringify(json, null, 2));
process.exit(res.ok && json && json.success ? 0 : 1);
