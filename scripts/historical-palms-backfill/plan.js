"use strict";
const C = require("./common");
async function main() { const runId = process.argv[2]; if (!runId) throw new Error("usage: node plan.js <unique-run-id>"); const chapterId = process.env.BACKFILL_CHAPTER_ID; if (!chapterId) throw new Error("BACKFILL_CHAPTER_ID is required"); const audit = await C.api("GET", `/api/chapters/${chapterId}/bni-fetch/historical-palms/audit`); if (audit.queuedOrProcessing.count) throw new Error("queued or processing fetch jobs block planning"); const file = C.writeBaseline(runId, { schema: 1, capturedAt: new Date().toISOString(), audit, sha256: C.hash(audit) }); console.log(`baseline: ${file}`); }
main().catch((e) => { console.error(`plan blocked: ${e.message}`); process.exitCode = 1; });
