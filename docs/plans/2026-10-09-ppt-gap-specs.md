# PPT gap specs: the work the three phase plans do not cover (9 Oct 2026)

> **Planning only.** Nothing here has been built. No server was touched.
> **For:** the one-day build on 9 Oct by parallel agents, with Khushi verifying. Same format as the Phase 1 plan: why, check before building, root cause with file and line, change, failing test first, three-part verification, size, dependencies, files touched.
> **Code read at:** `gitlab/next` `8f6669b7` (8 Oct 2026). Only docs changed since `1abb6598`, so the line numbers in the three phase plans still hold for code. The main checkout is stale and was not used.
> **Marks:** CONFIRMED means I read it in the code (or in the real BNI files for F08). HYPOTHESIS means it still needs the check named in the task.
> **Rules that bind every task** (`CLAUDE.md`): never truncate PPT text (shrink the font); title case; R&T and Weekly follow seating order; exact-match member names; pin every dependency; verify on staging before calling it done.

## 1. The gap tasks

Size: S = under a day for one agent, M = 1 to 3 days, L = longer than one day. "Day 1" says whether one agent can finish it on 9 Oct.

| ID | Task | Size | Day 1 | Depends on | Touches (main files) |
|---|---|---|---|---|---|
| F02-MIN | Re-enable uses the meeting-day ramp; migration; tests; no Settings UI | S | Yes | none | `bni-automation/commands.ts`, `prisma/schema.prisma`, new migration, `worker/src/queue/scheduler.ts` (comment), worker and unit tests |
| N09 | Wednesday-morning date default | S | Yes | none | `ppt/GenerateDeckPanel.tsx`, `ppt/PptDownloadHeaderButton.tsx`, `showrunner/meeting-data.ts`, new `ppt/default-meeting-date.ts` |
| N02-MIN | Exactly one download, no server result | S | Yes | N09 (same files) | `hooks/usePptGenerationJob.ts`, `GenerateDeckPanel.tsx`, `PptDownloadHeaderButton.tsx`, 3 tests |
| N01-MIN | Failing slide is skipped and logged; rest of deck builds; no UI, no schema change | M | Yes | none | `ppt-service/slide_templates.py`, `ppt-service/full_generation.py`, new pytest |
| F11-A | One strict date helper | S | Yes | none | new `src/lib/dates/strict-date.ts` and test |
| F07 | Sponsor import: recalculate scores, self-explaining failures, parser fix by evidence | M | MR 1 yes; MR 2 needs the production reads and a report sample | F11-A (branch B only); F02-MIN (branch D) | `internal/bni-fetch/submit/route.ts`, `lib/import/html-parser.ts`, tests, fixture |
| F08 | Upload page reads PALMS Excel correctly (header row, columns, medical, Total row, keeps existing data) | M | Yes (PALMS); Sponsor Excel in MR 2 | F11-A (Sponsor Excel only) | `lib/import/report-types.ts`, `excel-parser.ts`, `processor.ts`, `import/preview/route.ts`, 5 tests |
| F10 | Green Smiley: three consecutive calendar months, active members only | S | Yes | none | `ppt/generators/rules-based.ts`, `ppt/rules-based-counts.ts`, new `rules/previous-calendar-months.mjs`, 2 tests |
| K04-EARLY | Slide copies follow the original, without live layouts | L | API, Python and tests yes; UI and script tight | none (UI after Phase 2 T8 if ready); N01-MIN merged first (same Python files) | schema + migration, new `copy-follows-original.mjs`, `auto-generate/route.ts`, `preview-slide` route, `ppt-service/full_generation.py`, clone/PUT/DELETE routes, 2 new routes, `slide-manager/page.tsx`, conversion script |
| M06 | R&T order 1-2-1s, Referrals, CEUs: check and lock with a test | S | Yes | none | `ppt-service/tests/*` (code only if a path is wrong) |
| M09 | Red card at the start of Weekly: identify, then fix paint order | S-M | Yes | none (same file as N01-MIN) | `ppt-service/slide_templates.py`, `master_layout.py`, new test |
| L13 | Success Story: all members on one names-only slide | M | Python half yes | owner answer "no photos" (default yes); Phase 3 J05 exclusion | `templates_misc.py`, `slide_templates.py`, `ppt/types.ts`, `designation-slide-count.mjs`, `designation-core.mjs`, `role-defaults.*`, script |
| L14 | Empty Weekly/R&T slides: blank-slide report and empty-roster rule | M | Yes | N09 | new `scripts/deck_blank_report.py`, `auto-generate/route.ts`, tests |
| K02 | PowerPoint Embed: stored as .pptx, no silent dead button, ZIP contract test | M | Yes | none | `uploads/slide-content-upload.mjs`, `ppt/bundle.ts`, tests |
| N05 | No-truncation, title-case and 0.1 in guard across all templates | M | Yes | none | `ppt-service/linked_layout.py`, `theme.py` (title case), 3 new tests |
| N06 | Red photo frames trimmed in LT20: check, fix the raw-picture paths if needed | S-M | Check yes | none | `templates_weekly.py`, `linked_layout.py`, `master_layout.py`, `test_r5_trim.py` |
| N07-N08 | End-to-end media: inspector, one deck with all media, poster and unreadable-video fallbacks | M | Yes | K02; Q01 anthem video uploaded | new `tests/deck_media_check.py`, `test_media_deck_e2e.py`, `templates_weekly.py`, `theme.py` |
| J11 | LT20 follow-ups: keep-out value 2.588 data edit and guard test (posters and fallback are in N07-N08) | S | Yes | none | new fixture, `test_p11_keepout.py` |
| K07 | Assignments: reproduce the save and link failures, fix what shows | S-M | Yes | Phase 2 T13 (permission part) | `hooks/useRoleSlideLinks.ts`, `RoleDefinitionDialog.tsx`, `assignments/page.tsx` |
| K08 | Bulk linking: automatic for clear matches, text preview, one entry point | M | Tight | K07 | `role-slide-link-suggestions.ts`, `BulkSlideLinkDialog.tsx`, `assignments/page.tsx` |
| F11-B | Apply strict dates to import, scoring and the deck cutoff | M | Yes | F11-A; F07 MR 1 merged first | `submit/route.ts`, `report-types.ts`, `validator.ts`, `meeting-days.ts`, `auto-generate/cutoff.ts`, `photo-ring-color.mjs` |
| M10 | Public R&T page: PIN check on the server, swap engine, page, log | L | M10-0 yes; rest needs a sample deck | owner's sample deck; B11 for old pages | `public/[token]/verify-pin`, new `ppt-service/rnt_swap.py`, new public page and routes, one table |

**22 task entries.** Section 6.14 lists the items I checked and why they are not specified here.

## 2. How to run these in parallel on 9 Oct

**Release deadlines.** F02-MIN must be in production before Tue 13 Oct 20:00 IST. N09 before Wed 14 Oct morning. Nothing deploys to production in the freeze (Tue 20:00 IST until the 21:30 lock has finished).

**Lanes (different files, so they can run at once).**

| Lane | Tasks, in order | Why this order |
|---|---|---|
| A. Deck panels | N09, then N02-MIN | Same three files |
| B. Worker and schema | F02-MIN | Alone; separate migration folder (do not stack other migrations on it) |
| C. Renderer core (`slide_templates.py`, `full_generation.py`) | N01-MIN, then M09, then the Python part of K04-EARLY | N01-MIN and K04-EARLY both edit `full_generation.py`; M09 edits `slide_templates.py` |
| D. Import and scores | F11-A, then F07 MR 1, then F11-B; F08 beside them; F10 beside them | F07 and F11-B share `submit/route.ts`; F08 and F07 share nothing; F10 only touches `rules-based.ts` |
| E. Slide Manager and generation route | K04-EARLY API, then UI; L14 | K04-EARLY and L14 both edit `auto-generate/route.ts` in different places; merge K04-EARLY first |
| F. Other renderer work | N05, N06, N07-N08, K02, L13, M06, J11 | Different Python files; N05 and N07-N08 both touch `theme.py` and `templates_weekly.py` lines far apart; rebase after each merge |
| G. Assignments | K07, then K08 | Same files |
| H. Public page | M10-0 then M10-1 and M10-2 | New files |

**Hot files and what else edits them.**

| File | Gap tasks | Phase tasks that also edit it | Rule |
|---|---|---|---|
| `src/app/api/ppt/auto-generate/route.ts` | K04-EARLY, L14 | Phase 1 N01 B3 (`report_cutoff`) and K01 (`pre_omitted_slides`); Phase 2 T3, T4, T6 (strict order) | Our edits are small and in other parts of the file. Rebase on whichever merged last |
| `GenerateDeckPanel.tsx`, `PptDownloadHeaderButton.tsx` | N09, N02-MIN | Phase 1 N01 B2 (warning list), Phase 2 T3 and T5 (T5 deletes the panel) | N09, then N02-MIN, then the rest |
| `slide-manager/page.tsx` | K04-EARLY UI | Phase 2 T3, T5, T8, T11; Phase 3 K05/K06 | Copy parts only; tell the T8 author |
| `ppt-service/slide_templates.py` | N01-MIN, M09 | Phase 1 N01 B3, L11, L12, L15 | N01-MIN first; B3 should reuse its flag and names |
| `ppt-service/full_generation.py` | N01-MIN, K04-EARLY | Phase 1 N01 B3 | N01-MIN first |
| `src/app/api/internal/bni-fetch/submit/route.ts` | F07, F11-B | Phase 1 I02-basic | F07, then F11-B; I02-basic edits other loops |
| `prisma/schema.prisma` and migrations | F02-MIN, K04-EARLY, M10 | Phase 1 I02 (`waitingForBni`), Phase 2 T2/T4/T12/T14, Phase 3 | One migration per MR; rebase before generating the folder |

**Evidence limits to state in every MR.** Staging cannot run BNI fetches. Production cannot be read by the developer; the owner or the person with access runs the SELECTs. Python tests do not run in CI; paste the local pytest output.

## 3. Data tasks (they feed the deck)

### Task F07. Sponsor import: sponsors never reach the scores or the Clubs slides

**Why it matters.** Sponsor data feeds three things on the deck.
1. The Clubs & Recognition slides (Silver, Gold, Vilfredo, Double, Triple and Four Diamonds). They read `rawRowData.lifetimeSponsorships` of the latest month (`src/lib/ppt/generators/rules-based.ts:552-631`). With no value, the slide count is zero and the health note says "lifetimeSponsorships key absent in raw data - re-run worker fetch" (`src/lib/ppt/rules-based-counts.ts:182`).
2. The sponsor points in every member's score (`MonthlyScore.sponsorScore`, `sponsorCount`). Those drive the Traffic Lights board slide, the Green Smiley colours and the label "N Green - M Sponsors" on "Membership Added This Week" (`src/lib/ppt/generators/data-driven.ts:96-107`, `totalSp`).
3. Nothing else in the deck. The Visitor report is a different import and the deck never reads it (see 6.14).

The owner says sponsor points are 0 for everyone and the import has failed daily since 4 Oct. Today the worker fetches the report and the submit route has a SPONSOR branch. So the cause is not "no code". It is one of the four causes below. We do not know which yet.

**Check before building (a person with production read access runs these and pastes the output in the MR).** Read only.

1. Did it fail, and how?
   ```sql
   SELECT "createdAt", "reportMonth", success, "errorMessage", "recordsFound", "recordsImported",
          metadata->'unmatchedSponsors' AS unmatched
   FROM "BniFetchHistory"
   WHERE "chapterId" = '<Kronos id>' AND "reportType" = 'SPONSOR' AND "createdAt" > '2026-10-01'
   ORDER BY "createdAt";
   ```
2. Is anything stored?
   ```sql
   SELECT "reportMonth", count(*) AS rows,
          count(*) FILTER (WHERE sponsorships > 0) AS with_sponsorships,
          coalesce(sum(sponsorships),0) AS total_sponsorships,
          count(*) FILTER (WHERE "rawRowData" ? 'lifetimeSponsorships') AS with_lifetime
   FROM "RawActivityData"
   WHERE "chapterId" = '<Kronos id>' AND "reportType" = 'MONTHLY' AND "reportMonth" >= '2026-02'
   GROUP BY 1 ORDER BY 1;
   ```
3. Do scores see it?
   ```sql
   SELECT month, count(*) FILTER (WHERE "sponsorCount" > 0) AS with_sponsors, coalesce(sum("sponsorScore"),0) AS points
   FROM "MonthlyScore" WHERE "chapterId" = '<Kronos id>' GROUP BY 1 ORDER BY 1;
   ```
4. Do SPONSOR jobs run at all? After the 6 Oct lock a job is created as `[SPONSOR, VISITOR]` only (`worker/src/__tests__/rt-lock-create-filter.test.ts:67-91`).
   ```sql
   SELECT id, "triggerType", "reportTypes", status, attempts, "lastError", "completedAt"
   FROM "BniFetchJob" WHERE "chapterId" = '<Kronos id>' AND 'SPONSOR' = ANY("reportTypes") AND "createdAt" > '2026-10-01'
   ORDER BY "createdAt";
   ```
5. Get a real report shape. Someone with a BNI Connect login opens Chapter Reports, Sponsor Report, "View on screen" (same steps as `worker/src/browser/report-download.ts:759-790`) and saves the page as HTML. The developer replaces every person name with "Member N" (keep tags, ids and dates) and commits the result as a fixture. Without it Branch A cannot be fixed with a real test.

**Decision table (read the output of 1 to 4, pick the branch).**

| Branch | What the rows show | Cause | Fix |
|---|---|---|---|
| A | `success = false`, error "No recognized sponsor groups in the report", "Could not find sponsor data table" or "Content does not appear to be a Sponsor Report" | The parser does not recognise the real report HTML (HYPOTHESIS: BNI changed the markup, or the worker grabbed the wrong frame) | Fix `parseSponsorTable` against the fixture from step 5 |
| B | `success = true`, `recordsFound > 0`, `recordsImported = 0` or a long `unmatched` list, and `with_sponsorships = 0` | Dates not read (HYPOTHESIS: `findDateCell` accepts only `dd/mm/yyyy`, so every record is dropped from the month counts) or names not matched (matching is exact by design) | Accept the real date format with the strict parser (see F11-A). Do not add fuzzy matching |
| C | `success = true`, `with_sponsorships > 0`, but `MonthlyScore.sponsorCount = 0` | CONFIRMED in code: scores are never recalculated after a sponsor import (below) | Change 1 |
| D | No SPONSOR history rows after 4 Oct | The job is not created or never claimed | Not a sponsor bug. It is F02 (Task F02-MIN) or the lock filter. Report to the coordinator |

**Root cause and current code (code at gitlab/next 8f6669b7).**
- CONFIRMED: `src/app/api/internal/bni-fetch/submit/route.ts:187` returns `recalculate: null` for SPONSOR. PALMS returns `"PALMS"` (line 145) and Slips Audit `"SLIPS_AUDIT"` (line 238). The score recalculation runs only for those two (lines 251-259). The worker sorts the job as PALMS, then SPONSOR, then SLIPS_AUDIT (`worker/src/queue/processor.ts:132-139`). So the PALMS recalculation runs before sponsors are saved. The Slips Audit one runs after, but a job without Slips Audit never recalculates. After the 21:30 lock the daily job is `[SPONSOR, VISITOR]` only, so sponsor numbers can never reach a score. This is Branch C and it is real whatever the other branches show.
- CONFIRMED: the import writes per-month counts with `updateMany` on rows that already exist (route.ts:744-755). A sponsor-only job in a new month, before PALMS created that month's rows, stores no monthly count. `lifetimeSponsorships` is written only to the row of the job's `reportMonth` (route.ts:758-769), and only `if (existing)`.
- CONFIRMED: the first step wipes `sponsorships` to 0 for the whole chapter over the rolling window before writing (route.ts:716-725). So a partial or wrong parse wipes good data. The 3 Oct guard (commit 7037af56) only protects against an EMPTY parse, not a partly wrong one.
- CONFIRMED: the parser needs `__TOC_<n>` row ids to find sponsor rows (`src/lib/import/html-parser.ts:676`, `726`) and `dd/mm/yyyy` dates (`findDateCell`, html-parser.ts:812-820). Both are guesses about BNI's HTML. The only tests use hand-made HTML (`src/lib/import/__tests__/sponsor-extraction.test.ts`).
- CONFIRMED: when the import fails, nobody can see why. `BniFetchHistory.metadata` holds only `workerId` and `unmatchedSponsors` (route.ts:168).

**Change.**
1. Recalculate after a good sponsor import. In `submit/route.ts`: widen the type at line 57 to `"PALMS" | "SPONSOR" | "SLIPS_AUDIT" | null`, return `recalculate: imported.success ? "SPONSOR" : null` at line 187, and add a third `if` after line 259 that awaits `recalculateAllScores(accepted.chapterId)` with the same `.catch` log. Do not change the R&T lock logic: sponsors are not R&T data (`worker/src/queue/rt-lock.ts:47`).
2. Make the next failure explain itself. `processSponsorHtml` returns a `diagnostics` object. Save it in the history `metadata`. It holds counts only, never names: `tables`, `rows`, `tocRows`, `recordsParsed`, `recordsWithDate`, `recordsInWindow`, `headerRowsSkipped`, `chapterNameFound` (true or false), `dateFormatSeen` (a pattern such as `dd/mm/yyyy`, never a real date), `unmatchedCount`.
3. Do not wipe on a doubtful parse. In `processSponsorHtml`, skip step 1 (the wipe) and step 2 and return `success: false` with error "Sponsor report parsed but no application dates were read" when `recordsParsed > 0` and `recordsWithDate === 0`. This is the "partly wrong parse" guard.
4. Branch A or B only: the parser fix, driven by the fixture from step 5 of the check. Keep exact-name matching.
5. Pin the month hand-over with a test, no code change: PALMS copies the last known `lifetimeSponsorships` into a new month's row (`submit/route.ts:446-449`, `readRetainedLifetimeSponsorships`). The sponsor file never creates activity rows.

**What not to do.** No fuzzy name matching. No new rows from the sponsor file. No change to the wipe window. No change to the R&T lock.

**Test first (write each, watch it fail, then fix).**
1. EDIT `src/app/api/internal/bni-fetch/submit/__tests__/route.test.ts`. Follow the PALMS recalculation test already in that file. Add: "a successful SPONSOR submit recalculates scores once" (`expect(recalculateAllScores).toHaveBeenCalledWith(chapterId)`) and "a failed SPONSOR submit does not". Today the first fails.
2. NEW `src/lib/import/__tests__/sponsor-parse-shapes.test.ts` (node). (a) A table of date formats: `27/02/2026`, `27/02/26`, `2026-02-27`, `2026-02-27T00:00:00.000`, `27-Feb-2026` each give a record with a date; `31/02/2026` gives no date. Needs the helper from F11-A. (b) When the fixture exists: `parseHtmlSponsorReport(fixture)` is `success` and has the expected sponsor count. (c) `diagnostics` contains no string longer than 40 characters that is not a known label (guards against names leaking into logs).
3. NEW `src/app/api/internal/bni-fetch/submit/__tests__/sponsor-doubtful-parse.test.ts`: parsed records but zero dates means `success: false` and `tx.rawActivityData.updateMany` is never called (no wipe).
4. EDIT `src/app/api/internal/bni-fetch/submit/__tests__/sponsor-integrity.postgres.test.ts` (runs locally only; CI skips it): after a good import `MonthlyScore.sponsorCount` is non-zero for a matched sponsor.

**Verification.**
- (a) Technical evidence: the four new or edited tests; the production reads before and after; `diagnostics` visible in `BniFetchHistory.metadata` on the next fetch. Staging cannot fetch (Phase 1 plan, fact 3), so the proof on staging is the tests plus a local Postgres test run. After the production release the DB-access person repeats checks 1 to 3 once the next SPONSOR job completes: `with_sponsors` is above 0 for the months in the window.
- (b) Real-role test: after the production release the Chapter Admin of Kronos opens Traffic Lights and sees sponsor points that are not all zero, and generates the deck. On staging the Chapter Admin generates the deck from the scrubbed copy: the Clubs & Recognition slides show whoever the copied `lifetimeSponsorships` values qualify. Say in the MR which members the owner expects in Silver (4 or more sponsors) and Gold (6 or more).
- (c) Developer's walkthrough: open the deck. Check the Silver, Gold, Vilfredo and Diamond slides, the Traffic Lights board and the line "N Green - M Sponsors" on "Membership Added This Week". The two lists must match the database rows.

**Size:** M. **Dependencies:** none for changes 1 to 3. Branch A and B need the production reads and a real report fixture. B also needs F11-A (shared date helper). Task F02-MIN is the cure for Branch D. **MR boundary:** MR 1 = changes 1 to 3 plus tests (ship first). MR 2 = parser fix once the branch is known.

**Files touched.**
- EDIT `src/app/api/internal/bni-fetch/submit/route.ts` (type at line 57, lines 187, 251-262, `processSponsorHtml` 600-781)
- EDIT `src/lib/import/html-parser.ts` (Branch A or B only: `parseSponsorTable` 658-800, `findDateCell` 812-820)
- NEW `src/lib/dates/strict-date.ts` (owned by F11-A; F07 only imports it)
- EDIT `src/app/api/internal/bni-fetch/submit/__tests__/route.test.ts`
- EDIT `src/app/api/internal/bni-fetch/submit/__tests__/sponsor-integrity.postgres.test.ts`
- NEW `src/app/api/internal/bni-fetch/submit/__tests__/sponsor-doubtful-parse.test.ts`
- NEW `src/lib/import/__tests__/sponsor-parse-shapes.test.ts`
- NEW `src/lib/import/__tests__/fixtures/sponsor-report-real-shape.html` (sanitised, Branch A only)

---

### Task F08. The Upload page misreads BNI PALMS Excel files

**Why it matters.** The Upload page is the only way an admin can load past months. The Feb to Apr history was loaded by hand on 6 Oct because the importer read the files wrongly. The data feeds Champions of the Month (previous month's referrals, 1-2-1s, visitors and TYFCB), the Traffic Lights, the Green Smiley slide and the Evolution page. A new chapter will use this page on day one.

**Evidence.** On 8 Oct I read the three real PALMS exports of 6 Oct (`Downloads\Reports\...\Chapter_Summary_PALMS_Report_...(Feb|March|april).xls`). They are SpreadsheetML XML. Structure, with no names: row 0 title "Chapter - Summary PALMS Report"; rows 1-2 running user, run time, country, region, chapter; row 3 "Parameters"; row 4 "Chapter:"; rows 5-6 "From:" and "To:" (dates); **row 7 is the header**; rows 8 onward are members; the last row is "Total". Header cells are not next to each other. They sit at columns 0 First Name, 1 Last Name, 3 P, 4 A, 5 L, 6 M, 8 S, 9 RGI, 11 RGO, 12 RRI, 14 RRO, 15 V, 16 1-2-1, 18 TYFCB, 19 CEU. Columns 2, 7, 10, 13 and 17 are empty. The files held 77, 79 and 81 member rows; the "M" column was above zero for 2, 4 and 6 members. These row positions come from reading the XML directly. The first failing test below proves them through the same SheetJS call the app uses.

**Root cause and current code (CONFIRMED by reading, unless marked).**
1. Wrong header row. `src/lib/import/report-types.ts:10-14` says PALMS `headerRow: 8, dataStartRow: 9`. The real header is row 7, data starts at row 8. `parsePalmsReport` (`src/lib/import/excel-parser.ts:177-243`) therefore drops the first member and treats the FIRST MEMBER'S ROW as the header.
2. Wrong columns. `buildColumnMap(headers)` (excel-parser.ts:507-544) finds nothing in a data row, so every `columnMap.x ?? <fixed index>` falls back to the fixed positions 0 to 14 (lines 212-226). The real columns are not at those positions. HYPOTHESIS on the exact symptom, to be proven by test 1: "present" is read from empty column 2 (0), "absent" from the real P column, "late" from A, "medical" from L, and so on. That matches the 6 Oct finding "reads values from the wrong columns".
3. Medical leave counted as absent. `src/lib/import/processor.ts:402-411` (and the PDF twin at 654-663) set `attendedMeetings = present + late + substitute`. The automatic fetch counts medical as attended (`src/app/api/internal/bni-fetch/submit/aggregate.ts:128-132`, and its comment "Medical (M) counts toward attendance").
4. The "Total" row becomes a member named "Total". The loop only skips rows with an empty first cell (excel-parser.ts:197). The last row's first cell is the text "Total". It shows up as an unmatched name in the preview. It is noise now and a risk if a chapter ever has a member called Total.
5. A PALMS-only upload overwrites data it should keep (`processor.ts:420-470`): the `update` branch sets `sponsorships: sponsorCount` (0 when no sponsor file is sent) and `rawRowData: palmsRow.rawRow`, replacing the whole JSON. That removes `lifetimeSponsorships`, `palmsBase` and `slipsDraft` from that month. Uploading the latest month would blank the Clubs slides. This is a data-loss bug found while reading; it is in the same function, so it belongs here.
6. The Sponsor Excel has the same class of fault. `SPONSOR_COLUMNS` (report-types.ts:62-69) puts the membered name at columns 2 and 3, the date at 4 and the count at 5. The real sponsor export has: 0 sponsor first, 1 sponsor last, 3 total sponsored, 4 sponsored first, 6 sponsored last, 8 region, 9 chapter, 11 application date (header at row 7, which matches the constant). Dates arrive as `2026-02-27T00:00:00.000`.

**Change.**
1. Find the header by its text, not by a row number. In `detectReportType`/`REPORT_SIGNATURES` handling (report-types.ts:77-135), add `findHeaderRow(sheetData, ["first name", "last name"])`, scanning the first 20 rows. If found, `headerRow = i` and `dataStartRow = i + 1` for PALMS. Keep the old constants only as a fallback. Do the same for the Sponsor report with `["sponsor first name", "application date"]`.
2. Map columns only by header text (`buildColumnMap` already does). Remove the silent `?? <fixed index>` fallbacks for PALMS. If First Name, Last Name, P and A are not all found, return `success: false` with "This does not look like a PALMS report: columns First Name, Last Name, P and A were not found." Never read by position.
3. Skip the Total row: skip when `firstName` is "Total" (case-insensitive) and `lastName` is empty.
4. Count medical as attended in both places in `processor.ts`.
5. Keep what is there. In the `update` branch: do not set `sponsorships` unless a sponsor file was given; set `rawRowData` to `{ ...existingRaw, ...pick(palmsRow.rawRow) }` where the existing keys `lifetimeSponsorships`, `palmsBase` and `slipsDraft` are kept. Read the existing row first (the PALMS route does this at submit/route.ts:431-446; copy that pattern).
6. Sponsor Excel: map by header text the same way; parse the application date through the strict helper from F11-A (it must accept the ISO form with `T00:00:00.000`).
7. Show what was read. The preview route already lists unmatched names. Add one line to the preview result: "Read N members. Header found on row R." so a wrong layout is visible before anyone presses Import. (`src/app/api/chapters/[chapterId]/import/preview/route.ts` returns `generateImportPreview`; add a field, no UI change.)

**What not to do.** Do not write real member names, real counts or the original Downloads files into the repo. Build the test file in memory: a small SpreadsheetML string with 3 made-up members and the real layout (header at row 7, gaps at columns 2, 7, 10, 13, 17, a Total row, and one member with M above zero). Do not upgrade `xlsx` (`package.json:94` has `^0.18.5`, unpinned; flag to the owner, section 7 finding 10). Do not change the HTML (automatic fetch) parser.

**Test first.**
1. NEW `src/lib/import/__tests__/excel-parser-palms-layout.test.ts` (node). Build the made-up workbook as XML text and call `parseExcelBuffer(new TextEncoder().encode(xml).buffer)`. Assert: `data.members.length === 3` (fails today: 2 and the first member is gone); the first member's `presentCount`, `absentCount`, `medicalCount`, `referralsGivenInside` and `tyfcbValue` equal the values placed in the made-up file (fails today: shifted); the Total row is not a member; `metadata.headerRow === 7`.
2. Same file: a file with the header on row 4 (as another export might have) still parses (proves the header search, not a new constant).
3. Same file: a sheet with no "First Name" header returns `success: false` and the message above.
4. NEW `src/lib/import/__tests__/processor-attendance.test.ts`: for the made-up row with P=2, A=1, L=0, M=1, S=0, `attendanceCount === 3` and `totalMeetings === 4`. Also assert parity with the automatic path: the same counts through `aggregatePalmsRow` (import from `src/app/api/internal/bni-fetch/submit/aggregate.ts`) give the same `attendanceCount` (this locks the two paths together).
5. NEW `src/lib/import/__tests__/processor-keeps-existing.test.ts` (mock `prisma`, pattern in `rules-based-member-payloads.test.ts`): an existing row with `rawRowData = { lifetimeSponsorships: 7, palmsBase: {...} }` and `sponsorships = 3`; a PALMS-only upload leaves `lifetimeSponsorships` at 7 and `sponsorships` at 3. Today both are lost.
6. NEW test in the same folder for the Sponsor Excel: the made-up sponsor sheet with header at row 7 gives the right sponsor count and an application date in the right month.

**Verification.**
- (a) Technical evidence: the six tests; plus a dry run against the three real PALMS files on the developer's PC (not committed): print only counts (`members`, `sum of P`, `sum of M`) and compare with the "Total" row of each file (272 in P for Feb). The counts must match the file's own total row.
- (b) Real-role test: the Chapter Admin of the second test chapter on staging uploads a made-up PALMS file built from the test helper (staging has no real data to protect). The preview says "Read N members. Header found on row 7", and the member list and numbers match the file. Then Import, and Traffic Lights shows them.
- (c) Developer's walkthrough: re-upload a month for a test member who has `lifetimeSponsorships` set, then generate the deck: the Clubs slide still lists them.

**Size:** M. **Dependencies:** F11-A for the date helper (Sponsor Excel part only). No dependency for items 1 to 5. **MR boundary:** one MR for PALMS (items 1 to 5, 7). A second MR for the Sponsor Excel (item 6).

**Files touched.**
- EDIT `src/lib/import/report-types.ts` (`REPORT_SIGNATURES` 8-27, `SPONSOR_COLUMNS` 62-69, `detectReportType` 77-135)
- EDIT `src/lib/import/excel-parser.ts` (`parsePalmsReport` 177-243, `parseSponsorReport` 341-420, `buildColumnMap` 507-544)
- EDIT `src/lib/import/processor.ts` (attendance at 402-411 and 654-663; `update` branch 456-470)
- EDIT `src/app/api/chapters/[chapterId]/import/preview/route.ts` (one extra field)
- NEW the five test files named above (all under `src/lib/import/__tests__/`)
- No change to `aggregate.ts` (read only, used by the parity test)

---

### Task F10. Green Smiley: "green in each of the last 3 months, using complete history"

**Why it matters.** The slide "Green Smiley Members" (`slide_21_green_smiley`) lists members who were green in each of the three months before the current period. The owner's rule (task list, F10): green in each of the last 3 months, using complete history. The Feb to Apr backfill went in on 6 Oct and the list grew from 8 to 18. It still needs checking, because the code never checks that the three months it uses are consecutive calendar months.

**Evolution (F09) is not in the deck.** I searched `src` and `ppt-service` for "evolution": only the web page `src/app/(dashboard)/[chapterSlug]/evolution/page.tsx`, the API `src/app/api/chapters/[chapterId]/scores/evolution/route.ts` and `EvolutionGrid`. No slide reads it. F09 is a web-page task (see 6.14). It stays out of this plan (6.14).

**Root cause and current code (CONFIRMED by reading).**
- `buildConsecutiveGreenSlide` (`src/lib/ppt/generators/rules-based.ts:641-702`) takes "the last 3 distinct months that have a score row before the current month" (lines 647-656: `month < currentMonth`, `distinct`, `take: 3`). It does not check that they are consecutive. If June has no rows at all, "last 3" quietly becomes Sep, Aug, Jul only when those exist, but if a gap sits inside (say Aug is missing) the window becomes Sep, Jul, Jun and a member green in those three is listed as "3 consecutive months".
- The same logic is copied in `countConsecutiveGreen` (`src/lib/ppt/rules-based-counts.ts:62-90`), which feeds the slide count and the health note. The two copies must always agree.
- Left or inactive members are not excluded. The green-rows query (rules-based.ts:661-674) has no `member.status` filter. Scores exist only for members who were active when each month was calculated (`calculateChapterScores`, `src/lib/scoring/calculator.ts:545-560` loops over `status: "ACTIVE"`), so someone who left after three green months still appears until their rows age out. HYPOTHESIS that this shows today; the staging query below settles it.
- A month with no data is stored as a GREY row (`storeNoDataScore`, calculator.ts:489-540), not as a missing row. So a gap in raw data shows as GREY, which is correct, but a month that was never calculated at all has no row, and that is the case the code does not see.
- `filterConsecutiveGreenMembers` (`src/lib/ppt/rules/consecutive-green-members.mjs`) counts rows per member and keeps those with exactly `requiredCount`. It is fine once the input months are right.
- The current period month is `getCurrentPeriodMonth(new Date(), meetingDay, timezone, slipCutoffTimeOfDay)` (rules-based.ts:390-405). On the meeting day before the cutoff it is this month; after it, the month of the next meeting.

**Check before building (staging, read only).**
1. Which months have scores? `SELECT month, count(*), count(*) FILTER (WHERE "colorStatus"='GREEN') FROM "MonthlyScore" WHERE "chapterId"='<Kronos id>' GROUP BY 1 ORDER BY 1;` Write the list of months next to today's date. For a deck made in Oct, the three months are Jul, Aug, Sep.
2. The expected names, by an independent query (this is the oracle for the later check):
   ```sql
   SELECT m."firstName", m."lastName", m.status
   FROM "MonthlyScore" s JOIN "Member" m ON m.id = s."memberId"
   WHERE s."chapterId"='<Kronos id>' AND s.month IN ('2026-07','2026-08','2026-09') AND s."colorStatus"='GREEN'
   GROUP BY m.id HAVING count(*) = 3 ORDER BY m."lastName", m."firstName";
   ```
   Note any row whose `status` is not ACTIVE.
3. Generate the deck on staging and read the Green Smiley slide(s). Compare with query 2.

**Change.**
1. NEW pure helper `previousCalendarMonths(currentMonth, count)` in `src/lib/ppt/rules/previous-calendar-months.mjs`: `("2026-10", 3)` gives `["2026-09","2026-08","2026-07"]`; handles the year boundary (`("2026-02", 3)` gives `["2026-01","2025-12","2025-11"]`). Reject a bad month string by throwing.
2. In `buildConsecutiveGreenSlide` and `countConsecutiveGreen`: compute `expected = previousCalendarMonths(currentMonth, requiredMonths)`. Keep the existing `distinct` query, but with `where: { chapterId, month: { in: expected } }`. If it returns fewer than `requiredMonths` months, there is no complete history: log one warning line `[ppt] green smiley skipped: no scores for <missing months>` and return (no slide). Do not use older months to fill the gap.
3. Add `member: { status: "ACTIVE" }` to the green-rows query in both functions.
4. Keep ordering as it is (highest score first, then name). The even split across slides is task L08 in Phase 3. Do not touch it here.
5. Keep the import of `filterConsecutiveGreenMembers` and the `prisma.monthlyScore.findMany` calls in place, because ten existing tests mock exactly those (`rules-based-member-payloads.test.ts`, `rt-lock-deck.test.ts`, `rules-based-counts-*.test.ts` and others; they detect the months query by `args.distinct` being an array). Do not move the queries into a new module.

**Test first.**
1. NEW `tests/unit/previous-calendar-months.test.mjs` (`npm run test:node`): the cases in change 1, plus `count = 0` gives `[]` and "2026-13" throws.
2. NEW `src/lib/ppt/__tests__/green-smiley-complete-history.test.ts` (node, mock `prisma` like `rules-based-member-payloads.test.ts`): (a) months query returns Sep and Jul only: no slide, `slides.slide_21_green_smiley` is undefined (fails today: today it would use Sep, Jul, Jun); (b) it returns all three: the slide is built and the green-rows query was called with `month: { in: ["2026-09","2026-08","2026-07"] }` and `member: { status: "ACTIVE" }`; (c) `countConsecutiveGreen` agrees with (a) and (b) (same inputs, same result), through `loadRulesBasedCounts`.
3. EDIT `tests/unit/consecutive-green-members.test.mjs`: no change expected. Run it to prove the filter is untouched.

**Verification.**
- (a) Technical evidence: the three tests; the staging query 2 output pasted; the slide's names pasted next to it. The two lists are equal, or each difference is explained (for example a left member).
- (b) Real-role test: the Chapter Admin of Kronos on staging generates the deck. The VP reads the Green Smiley slide(s) against their own knowledge of who was green for three months. Record the VP's yes or no.
- (c) Developer's walkthrough: open the deck in PowerPoint. Check the slide count for this slide matches Slide Manager after Generate. Then repeat on the second test chapter that has fewer than 3 months of scores: no Green Smiley slide, and the app log has the "skipped" line.

**Size:** S. **Dependencies:** none. Task L08 (Phase 3) changes the same function later; merge F10 first. **MR boundary:** one MR.

**Files touched.**
- NEW `src/lib/ppt/rules/previous-calendar-months.mjs`
- EDIT `src/lib/ppt/generators/rules-based.ts` (`buildConsecutiveGreenSlide` 641-702)
- EDIT `src/lib/ppt/rules-based-counts.ts` (`countConsecutiveGreen` 62-90)
- NEW `tests/unit/previous-calendar-months.test.mjs`
- NEW `src/lib/ppt/__tests__/green-smiley-complete-history.test.ts`

---

### Task F11-A. One strict date helper (small, merged first)

**Why it matters.** F07 (sponsor dates), F08 (Sponsor Excel dates) and F11 (reports) all parse dates. Today each place can turn 31 Feb into 3 March without telling anyone. One shared helper stops that. This task makes only the helper. F11-B (6.12) applies it.

**Current code (CONFIRMED).** `parseAppDate` in `submit/route.ts:681-689` builds `new Date(year, month, day)`, which rolls over silently. `parseDateToMonth` (`src/lib/import/report-types.ts:402-466`) returns a month for any `YYYY-MM-DD` without checking the day and ends with `new Date(dateStr)`.

**Change.** A strict YYYY-MM-DD helper already exists (`src/lib/dates/calendar-date.ts:2-19`, `parseCalendarDate`, with a test). Put the new helper beside it. NEW `src/lib/dates/strict-date.ts` with `parseStrictDate(value: unknown): { year: number; month: number; day: number } | null`. It accepts `dd/mm/yyyy`, `dd/mm/yy`, `dd-mm-yy`, `dd-Mon-yyyy`, `yyyy-mm-dd`, an ISO string with a `T` time, and a JavaScript `Date`. It returns `null` for a day that does not exist in that month (31 Feb, 29 Feb in a non-leap year). Two-digit years: 00 to 49 mean 2000 to 2049, 50 to 99 mean 1950 to 1999 (the rule `parseDateToMonth` already uses). Pure, no `new Date(string)` for strings. Also export `toYearMonth(parts)`.

**Test first.** NEW `src/lib/dates/__tests__/strict-date.test.ts`: the accepted forms; `31/02/2026`, `29/02/2026`, `00/01/2026`, `2026-02-31`, `""`, `null`, `"hello"` all give `null`; `29/02/2028` is valid; `27-Feb-2026` and `2026-02-27T00:00:00.000` equal `{2026,2,27}`.

**Verification.** (a) Test output. (b) None (no screen). (c) None.

**Size:** S. **Dependencies:** none. **MR boundary:** its own MR, merged before F07 branch B, F08 item 6 and F11-B.

**Files touched.** NEW `src/lib/dates/strict-date.ts`; NEW `src/lib/dates/__tests__/strict-date.test.ts`.

## 4. One-day MINIMUM tasks (standalone)

These four are cut-down versions of Phase 1 tasks. Each says what it leaves out and what the full task adds later, so nothing is built twice.

### Task F02-MIN. Re-enabling a schedule uses the meeting-day ramp (no Settings screen)

**What this leaves out.** Phase 1 Task 1 also adds `schedule.mode`, `schedule.upcoming`, the `planned-fetches.ts` helper and two Settings cards. None of that is built here. Phase 1 Task 1 keeps only 3.1.4 (d) after this ships.

**Why it matters.** The deck's R&T numbers are locked by the 21:30 fetch the evening before the meeting. The owner also wants the ramp (every 12 h, then 6, 4, 2 h before the meeting). The owner's screen on 8 Oct says "Next scheduled fetch: in 5 days". The code explains it: a schedule row with `useMeetingDayScheduling = false` runs the old day-of-month cron, which makes no regular fetch between 7 Oct and the 13 Oct cutoff.

**Check before building (someone with production read access, pasted in the MR).** Run the two SELECTs in Phase 1 plan section 3.1.1 steps 1 and 2. If `useMeetingDayScheduling` is already `true` for Kronos, stop and tell the coordinator: the cause is elsewhere and this task must not ship the migration.

**Root cause and current code (gitlab/next 8f6669b7, same as 1abb6598 for these files).**
- CONFIRMED: `src/lib/bni-automation/commands.ts:73-96` (`enableSchedule`). `useMeetingDayScheduling: true` is set only in `create` (line 83). The `update` branch (lines 89-92) sets `isEnabled: true, nextScheduledAt: null` and leaves the flag alone.
- CONFIRMED: `disableSchedule` (lines 99-111) creates a row without the flag, so the column default `false` applies (`prisma/schema.prisma:410`).
- CONFIRMED: `worker/src/queue/scheduler.ts:96-101` runs the ramp only when the flag is true; otherwise `evaluateCronSchedule`.
- CONFIRMED: the R&T lock does not depend on this flag. `ensureRtLockJobs` runs in both modes (`scheduler.ts:154-157` comment, `worker/src/queue/rt-lock.ts`). So F01 is unaffected.
- Not confirmed (needs the SELECT): that the production Kronos row is on the cron path.

**Change.** Three small edits.
1. `src/lib/bni-automation/commands.ts`, `enableSchedule` `update`: add `useMeetingDayScheduling: true`.
2. `commands.ts`, `disableSchedule` `create`: add `useMeetingDayScheduling: true`.
3. New migration folder `prisma/migrations/20261009120000_meeting_day_scheduling_for_all/migration.sql`, and `schema.prisma:410` to `@default(true)`:
   ```sql
   -- DOWN: ALTER TABLE "BniFetchSchedule" ALTER COLUMN "useMeetingDayScheduling" SET DEFAULT false;
   --       UPDATE "BniFetchSchedule" SET "useMeetingDayScheduling" = false WHERE "chapterId" IN (<ids recorded in the MR>);
   ALTER TABLE "BniFetchSchedule" ALTER COLUMN "useMeetingDayScheduling" SET DEFAULT true;
   UPDATE "BniFetchSchedule" SET "useMeetingDayScheduling" = true, "nextScheduledAt" = NULL;
   ```
   Clearing `nextScheduledAt` makes the worker recalculate on its next loop and queue one normal fetch. Do not release in the freeze (Tue 13 Oct 20:00 IST until the lock has finished). Add `// DEPRECATED: every row now uses the ramp; this path is a fallback` above `evaluateCronSchedule` (`scheduler.ts`, line about 278). Nothing else changes in the worker.

**Hazards.** The migration touches every chapter's schedule row, including disabled ones (they stay disabled; `isEnabled` is untouched). The deploy script writes `backups/pre-migrate-*.sql` first; check the file exists on the VM. The `timezone` column on the Kronos row may be `UTC` while the chapter is in India. The ramp reads the chapter's timezone for the phase (`getChapterLocalSchedulingPhase(..., schedule.chapter.timezone)`, scheduler.ts:116), so this does not matter for the phase. `calculateNextFetchTimeAligned` aligns to IST by itself.

**Test first.**
1. NEW `worker/src/__tests__/scheduler-meeting-day-week.test.ts`. Copy the setup of `scheduler-rt-lock-tick.test.ts`. Use the ten-row table in Phase 1 plan section 3.1.5 (1) unchanged. Its point: every instant has a next run less than 13.2 hours away. Recompute any row you doubt by hand (IST = UTC + 5:30); fix the test, not the code, if it disagrees with `calculateNextFetchTimeAligned`.
2. EDIT `src/lib/bni-automation/__tests__/commands.test.ts`: "re-enabling an existing schedule with the flag false sets it to true and clears `nextScheduledAt`" (assert the `update` argument), and "disable then enable ends on the ramp".
3. NEW `tests/unit/meeting-day-scheduling-migration.test.mjs` (pattern: `tests/unit/member-profile-marital-status-migration.test.mjs`): the SQL contains `SET DEFAULT true` and the UPDATE; `schema.prisma` says `@default(true)`.
4. EDIT `worker/src/__tests__/scheduler-rt-lock-tick.test.ts`: leave the cron-mode tests; add one comment line saying they describe the fallback.

**Verification.**
- (a) Technical evidence: the four tests; on staging after deploy, `SELECT "chapterId","isEnabled","useMeetingDayScheduling","nextScheduledAt" FROM "BniFetchSchedule";` shows `true` and NULL for every row. Do not enable a schedule on staging. On production after release (DB-access person): `nextScheduledAt` for Kronos is within about 13 hours of now; 12 hours later `lastScheduledAt` has moved and new `BniFetchJob` rows with `triggerType = 'SCHEDULED'` appear.
- (b) Real-role test: the Chapter Admin of Kronos on production opens Settings, BNI Automation. "Next scheduled fetch" reads "in about N hours", not days. (The new mode and plan lines are not part of this task.)
- (c) Developer's walkthrough: nothing to open in a deck. Read the production worker log on Tue 13 Oct at 21:30 IST with the owner: `RT lock job created`, then `RT lock job completed and is an effective lock` (this is F01's evidence; Phase 1 plan 3.1.6 (d)).

**Size:** S. **Dependencies:** none. Release before Tue 13 Oct 20:00 IST. **MR boundary:** one MR.

**Files touched.**
- EDIT `src/lib/bni-automation/commands.ts`
- EDIT `prisma/schema.prisma` (line 410)
- NEW `prisma/migrations/20261009120000_meeting_day_scheduling_for_all/migration.sql`
- EDIT `worker/src/queue/scheduler.ts` (one comment)
- NEW `worker/src/__tests__/scheduler-meeting-day-week.test.ts`
- EDIT `src/lib/bni-automation/__tests__/commands.test.ts`
- NEW `tests/unit/meeting-day-scheduling-migration.test.mjs`
- EDIT `worker/src/__tests__/scheduler-rt-lock-tick.test.ts` (one comment)

---

### Task N02-MIN. Exactly one download (no server-side result)

**What this leaves out.** No saved result on the server, no new file name format, no "Deck for ..." label, no readiness checks. Those are Phase 2 T4 and T5. Phase 1 Task 3 is the same change with a few more labels; this spec is the smallest version.

**Why it matters.** The deck downloads twice. The owner's rule: one explicit Download button, no automatic download, no second path.

**Check before building.** On staging as Chapter Admin, open the browser downloads list. On the Showrunner page press "Auto Generate PPT". Count the files when the progress ends. Expected today: one file arrives by itself, then "Download ZIP" opens a popup and the popup button "Download PPT (ZIP)" gives another. Record the count.

**Root cause and current code (CONFIRMED).**
- `src/hooks/usePptGenerationJob.ts:430-445` (`finishTerminal`) calls `startDownload` (defined at line 262) when `autoDownload` is true. `submit` passes `true` (line 502); `resume` passes `false` (line 527).
- `src/components/ppt/GenerateDeckPanel.tsx`: the inline link "Download ZIP" (lines 295-304) has `onClick={handleOpenDownloadModal}`, which calls `preventDefault` (line 119), so the click does not download; it opens a popup. The popup footer has the real "Download PPT (ZIP)" link (lines 431-441). The popup also opens by itself after Generate starts (line 154) and when it ends (line 174).
- `src/components/ppt/PptDownloadHeaderButton.tsx:128-134` (`handleDownload`) relies on the auto-download and then closes the dialog (`setOpen(false)`). **If the hook stops downloading, this button would produce no file at all.** It needs its own link.
- `src/components/showrunner/MeetingBuildPanel.tsx:210-215` has a "Review deck" link with `download`. It already works without the auto-download.
- `src/app/(dashboard)/[chapterSlug]/ppt-builder/page.tsx:584-587` and `1178-1181` have their own "Download ZIP" links. They keep working.

**Change.**
1. `usePptGenerationJob.ts`: delete the `autoDownload` parameter, `startDownload` and its call. `finishTerminal` never downloads.
2. `GenerateDeckPanel.tsx`: remove `onClick={handleOpenDownloadModal}` from the inline link and rename it "Download". Remove the "Download PPT (ZIP)" button from the popup footer. Stop opening the popup when Generate ends (line 174). Keep the popup for the Slips Audit status only (the "Check" action and the opening at line 154 while generating can stay).
3. `PptDownloadHeaderButton.tsx`: after `generate` resolves, keep the dialog open and show one link "Download .pptx ZIP" (`progress.downloadUrl`, `progress.filename`). Do not close the dialog on success.
4. Rule to check in review: in each place a finished deck is shown, exactly one element with a `download` attribute and the job's `href`.
5. Leave `isGenerating` guards as they are (they stop a second job).

**Test first.**
1. EDIT `src/hooks/usePptGenerationJob.test.ts`: the test at line 77 ("... directly downloads READY once") and the one near line 189 now assert `click` was not called; rename them "does not download by itself". Watch them fail first.
2. EDIT `src/components/ppt/GenerateDeckPanel.test.tsx` (the test at line 137): after READY there is exactly one element named "Download", it is an `<a>` with the job's `href` and `download`, clicking it does not open the dialog, and there is no "Download PPT (ZIP)" button.
3. EDIT `src/components/ppt/__tests__/PptDownloadHeaderButton.test.tsx`: add a test that mocks `usePptAutoGenerate`, presses the button, and expects one download link in the open dialog.
4. Resume test (already in the hook test at line 402, "resumes READY as a retained link but never auto-clicks it"): keep it green.

**Verification.**
- (a) Technical evidence: test output. On staging, DevTools Network: after READY there is no request to `/api/ppt/jobs/<id>/download` until Download is pressed, then exactly one.
- (b) Real-role test: Chapter Admin and Showrunner on staging press Generate on the Showrunner page. Nothing downloads. One press of Download gives one file. Reload: the result is still there (the job id is in the browser, key `ppt-generation:<chapterId>:<meetingDate>`). Repeat from the header "Download PPT" button as a President or VP login: one link, one file.
- (c) Developer's walkthrough: unzip the file, open the PPTX in PowerPoint, confirm it is the deck for the meeting date chosen.

**Size:** S. **Dependencies:** none. Same files as N09: do N09 first or in the same worktree. **MR boundary:** one MR, after N09's.

**Files touched.**
- EDIT `src/hooks/usePptGenerationJob.ts`
- EDIT `src/components/ppt/GenerateDeckPanel.tsx`
- EDIT `src/components/ppt/PptDownloadHeaderButton.tsx`
- EDIT `src/hooks/usePptGenerationJob.test.ts`
- EDIT `src/components/ppt/GenerateDeckPanel.test.tsx`
- EDIT `src/components/ppt/__tests__/PptDownloadHeaderButton.test.tsx`

---

### Task N01-MIN. A slide that fails to render is skipped and logged; the rest of the deck is built

**What this leaves out.** No warning in the app, no new field in the job record or the HTTP answer, no browser parser change. Phase 1 Task 2 B2 (app side) and B3 job part (job model, route, browser) add the visible warning later. This task builds the renderer half of B3 only, with the same names, so B3 reuses it.

**Why it matters.** Today any error in any slide builder fails the whole deck with "Presentation generation failed." (`ppt-service/ppt_jobs/manager.py:412-476`, message fixed). The owner decided: one bad slide must never stop the deck.

**Check before building.**
1. On staging, as Chapter Admin, generate the current deck. If it works, the failure is not live today and the proof is the test.
2. Find real failures: `GET /api/ppt/jobs/<jobId>?chapterId=<id>` for any FAILED job. The `diagnosticId` in `error` finds the line `job_execution_failed` in the ppt-service log. Write down the exception and the slide. Also grep the app log for `PPT job storage is unavailable` (task A07): if that is the cause of "Presentation generation failed", this task will not fix it.
3. Do not add a hook to production code to force a bad slide. Use the test.

**Job-status schema hazard, and how MIN avoids it (CONFIRMED in code).** The job record and its public answer are checked key by key, on both sides:
- Python: `ppt-service/ppt_jobs/models.py` `JobWarning` (line 189) accepts only the code `CHAMPION_PAGE_CAP_EXCEEDED`; `JobRecord` (line 255) and `JobRecord.from_dict` (line 327) check exact keys.
- Browser: `src/lib/ppt/jobs/types.ts` `parsePptJobStatus` and `normalizeStatusRecord` check exact keys (about lines 193-258).
If a new field is added on one side first, a job answer is rejected as "invalid" and every Generate fails. MIN avoids this by adding **no field at all** to `JobRecord`, `_public_job` (`ppt_jobs/routes.py:24`) or the browser types. The omission list lives only in memory (`prs._omitted_slides`, `GenerationResult.omitted`) and in the ppt-service log. The existing job answer already lists `slideKeys`, one per rendered slide; a skipped slide is simply absent. A job file written before the deploy loads as before, because nothing about the file format changes. The only dataclass change is `GenerationResult`, which gets a new field with a default, so the existing test that builds `GenerationResult(slides_count=3, slide_keys=[...])` still passes.

**Root cause and current code (CONFIRMED).**
- `ppt-service/slide_templates.py` `_build_full_presentation` (line 110) loops over `slides_config` from line 170. The loop body, lines 171-327, has no try/except. One exception leaves `build_full_presentation`, `generate_full_deck` (`full_generation.py:206`) and the job manager, which sets FAILED.
- Two lines raise on purpose: `slide_templates.py:236-237` ("selected linked layout document is missing") and `253-254` ("unsupported selected layout template").
- `origin_keys` (aligned with `prs.slides`) is appended only at the end of an entry (lines 326-327), so a skipped entry leaves it aligned.
- Other callers of `build_full_presentation` must keep raising: `ppt-service/app.py:117` and `app.py:1380` (the preview). Tests such as `test_linked_chrome.py` expect `ValueError`.

**Change.**
1. `slide_templates.py`: add a keyword `isolate_slides=False` to `build_full_presentation` and `_build_full_presentation`. Only `generate_full_deck` passes `True`. Default keeps today's behaviour for every other caller.
2. In the loop, when `isolate_slides` is true, wrap the whole body of one entry in `try: ... except Exception as exc:` (indent only; review with `git diff -w`). Take `before = len(prs.slides)` at the top of the entry. Do not catch `BaseException`. Keep the existing `continue` for the empty Power Slot.
3. In the handler: make `diagnostic_id = uuid4().hex[:12]`; `log.exception("slide_omitted origin_id=%s template=%s diagnostic_id=%s", ...)` (the module already has `logging`); call `_remove_slides_from(prs, before)`; append a dict `{slide_key, origin_id, template, reason, diagnostic_id}` to `prs._omitted_slides` (create the list before the loop); `continue`. Do not append to `origin_keys`.
4. `_remove_slides_from(prs, index)`: for each slide id element from `index` to the end of `prs.slides._sldIdLst`: `prs.part.drop_rel(sld_id.rId)` then `_sldIdLst.remove(sld_id)`. (python-pptx 1.0.2, pinned in `ppt-service/requirements.txt`.) Orphaned slide parts are not written on save.
5. `reason` is plain text, never a traceback or a path: a small map from known exceptions ("selected linked layout document is missing" gives "Its layout is missing."; "unsupported selected layout template" gives "Its layout does not fit this kind of slide."; `OSError` or `PIL.UnidentifiedImageError` gives "A photo or file could not be read."), default "The slide could not be built." `slide_key` is the origin id with a trailing `__<digits>` removed (use the `OVERFLOW_KEY_RE` in the same file, line 83; not `split('__')`, see K04-EARLY).
6. `full_generation.py`: `GenerationResult` gains `omitted: list[dict] = field(default_factory=list)` (keep `frozen=True`). `generate_full_deck` passes `isolate_slides=True`, reads `getattr(presentation, '_omitted_slides', [])` and returns it. If `len(presentation.slides) == 0` and omitted is not empty, raise a new `AllSlidesFailedError(ValueError)`, so a deck where everything failed still fails clearly, as today.
7. Nothing in `ppt_jobs/*`, `app.py` responses, `src/lib/ppt/jobs/*` or the components changes.

**What not to do.** No placeholder slide (owner decision, 8 Oct). No retry. No catch of errors in `apply_theme_palette` or `add_page_numbers` (they run after the loop; a failure there is a real failure).

**Test first (local pytest; the Python tests do not run in CI).**
New `ppt-service/tests/test_slide_isolation_min.py`:
1. `test_one_failing_builder_is_skipped`: `monkeypatch` one entry of `slide_templates.TEMPLATE_MAP` to a function that adds a slide and then raises. Call `build_full_presentation(configs, isolate_slides=True)` with three entries, the middle one using it. Assert 2 slides, `_origin_keys` has 2 entries and not the bad key, `_omitted_slides` has one dict with the key, a plain reason and a `diagnostic_id`, and the half-built slide is gone.
2. `test_default_still_raises`: the same call without `isolate_slides` raises (the contract of the other callers).
3. `test_all_failing_raises`: every builder raises; `generate_full_deck` raises `AllSlidesFailedError`.
4. `test_missing_linked_layout_is_skipped`: an entry in `linked_layout_keys` with no resolved layout (the line 236 path) is skipped, the others render.
5. `test_logging`: with `caplog`, the text `slide_omitted` and the diagnostic id appear once, and no file path appears.
6. `test_generation_result_equality`: `GenerationResult(slides_count=3, slide_keys=["a"])` equals the old shape (keeps `tests/test_full_generation.py` green).
7. Run `tests/test_ppt_job_manager.py` and `tests/test_ppt_job_store.py` unchanged: green.

**Verification.**
- (a) Technical evidence: pytest output (the new file plus the two job tests plus `test_full_generation.py`); a local run of `generate_full_deck` on a payload with one forced-bad entry: paste the log line, the slide count and the `slideKeys`. After deploy to staging, one normal deck still generates with the same `slidesCount` as before.
- (b) Real-role test: Showrunner on staging presses Generate: the deck builds as before (no regression). A real bad slide cannot be forced from the screen. If one ever appears in production, the Showrunner reads the Slide Manager numbering against the deck and the developer reads the `slide_omitted` line.
- (c) Developer's walkthrough: open a deck built locally with one forced failure. The neighbours are intact and numbered in order. Because there is no warning on screen, write down in the MR how to find a skipped slide: `grep slide_omitted` in the ppt-service log, or compare `slideKeys` with Slide Manager.

**Size:** M. **Dependencies:** none. Phase 1 Task 2 B3 builds on this. Phase 1 Task 2 B1 (!374) is independent. **MR boundary:** one MR.

**Files touched.**
- EDIT `ppt-service/slide_templates.py` (lines 89-110 signature, 170-327 loop, a new helper)
- EDIT `ppt-service/full_generation.py` (`GenerationResult` line 15, `generate_full_deck` 206-229, new `AllSlidesFailedError`)
- NEW `ppt-service/tests/test_slide_isolation_min.py`

---

### Task N09. Wednesday-morning date default

**Why it matters.** On Wed 14 Oct the Generate date defaults to Wed 21 Oct. The deck then uses next week's birthdays, and the R&T lock lookup uses the wrong meeting, so the deck can include data fetched after the lock.

**Check before building.** It cannot be seen on staging before 14 Oct. The code is certain, so the proof is the test. After release, on Wed 14 Oct before 09:00 IST, open the Generate panel: the date must read 14 Oct.

**Root cause and current code (CONFIRMED).**
- `src/components/ppt/GenerateDeckPanel.tsx:68`: `useMemo(() => toIsoDate(nextWednesday(new Date())), [])`. date-fns `nextWednesday` returns the next Wednesday after today, so +7 days on a Wednesday. It also ignores the chapter's meeting day and uses the browser clock.
- `src/components/ppt/PptDownloadHeaderButton.tsx:71`: the same line.
- `src/lib/showrunner/meeting-data.ts:142`: `nextDay(new Date(), MEETING_DAY_INDEX[...])` has the same "skip today" behaviour.
- The right rule exists: `src/lib/bni-automation/rt-lock-time.ts:184` `getRtLockCycle(now, chapter)` returns today if today is the meeting day in the chapter's timezone, otherwise the next one. Pure. `chapter` needs `meetingDay` and `timezone`; `useChapterContext().selectedChapter` has both (`src/hooks/useChapters.ts:25-26`).
- The server side is right when given the right date (`resolveDeckCutoff`, `src/app/api/ppt/auto-generate/cutoff.ts`).

**Change.**
1. NEW `src/lib/ppt/default-meeting-date.ts`: `defaultMeetingDate(now, chapter)` returns `getRtLockCycle(now, chapter).meetingDate`.
2. `GenerateDeckPanel.tsx` and `PptDownloadHeaderButton.tsx`: use `selectedChapter.meetingDay` and `selectedChapter.timezone` (fall back to `WEDNESDAY` and `Asia/Kolkata` only while the chapter is loading). Set the default when the chapter loads; never overwrite a date the user picked.
3. `meeting-data.ts:142`: use the same rule.
4. One owner decision, one constant: the default moves to next week at the end of the meeting day (00:00 chapter time). This equals the end of the R&T lock window. Say so in the MR; if the owner wants another time only `defaultMeetingDate` changes.
5. Show the meeting beside Generate: a line "Deck for Wed 14 Oct 2026" under the picker in `GenerateDeckPanel.tsx`. Title case.

**Test first.**
- NEW `src/lib/ppt/__tests__/default-meeting-date.test.ts` (node), Wednesday chapter in Asia/Kolkata: Tue 13 Oct 10:00 IST gives `2026-10-14`; Wed 14 Oct 07:00 IST gives `2026-10-14` (fails today); Wed 23:30 IST gives `2026-10-14`; Thu 15 Oct 00:30 IST gives `2026-10-21`; a UTC browser clock at Wed 20:00 UTC (Thu 01:30 IST) gives `2026-10-21`; a Thursday-meeting chapter on its meeting day gives that day.
- EDIT `src/components/ppt/GenerateDeckPanel.test.tsx` (test at line 128, "defaults the date picker to next Wednesday"): freeze time with `vi.setSystemTime` on a Wednesday morning and assert the picker shows today and the "Deck for" line exists.
- EDIT `src/lib/showrunner/__tests__/meeting-data.test.ts`: `nextMeetingDate` on a meeting day.

**Verification.**
- (a) Test output for the six cases. After release, on Wed 14 Oct morning, the panel reads 14 Oct. A deck for 14 Oct logs `source: "RT_LOCK"` (`auto-generate/route.ts` around line 413) once the 13 Oct lock has run.
- (b) Real-role test: Chapter Admin on staging, on Tue, Wed morning and Thu (use a device clock or ask the owner's team on the day): the date and the "Deck for" line are right; the Showrunner overview card agrees.
- (c) Developer's walkthrough: the generated Welcome slide shows 14 October 2026 (set from `body.meetingDate`, `route.ts:558-563`). The Birthday slide covers 15 to 21 Oct.

**Size:** S. **Dependencies:** none. Release before Wed 14 Oct morning. **MR boundary:** one MR, merged before N02-MIN (same files).

**Files touched.**
- NEW `src/lib/ppt/default-meeting-date.ts`
- EDIT `src/components/ppt/GenerateDeckPanel.tsx`
- EDIT `src/components/ppt/PptDownloadHeaderButton.tsx`
- EDIT `src/lib/showrunner/meeting-data.ts`
- NEW `src/lib/ppt/__tests__/default-meeting-date.test.ts`
- EDIT `src/components/ppt/GenerateDeckPanel.test.tsx`
- EDIT `src/lib/showrunner/__tests__/meeting-data.test.ts`

## 5. K04-EARLY. Slide copies that follow their original (without the live-layout rebuild)

**Why it matters.** The owner's rule (task list K04, W3 section 10): a copy is another place in the deck for the same slide. It follows the original live (content, layout, role, people) and keeps its own position and its own on/off switch. Edit is blocked on a copy ("Edit original"). Deleting an original that has copies is blocked, lists the copies, and a separate recoverable "Delete all" exists.

Phase 3 K04 plans exactly this but lists J01 (live layout links) as a dependency. Only one line needs J01: the layout of a copy. This task does everything else now and does the layout line in a way J01 does not break.

### 5.1 What is duplicated in the deck today (the catalog, not a guess)

I grouped `SLIDE_CATALOG` (`src/lib/ppt-slides.ts`) and `MEETING_SLIDES` (`ppt-service/meeting_config.py`) by label and template.

| Repeated slide | Keys | How the repeat works today | Is there a gap? | Action in this task |
|---|---|---|---|---|
| President Announcement (13 times) | `slide_04_president_announcement_1`, `slide_10_…_2`, `slide_16_…_3`, `slide_24_…_4`, `slide_27_…_5`, `slide_36_…_6`, `slide_38_…_7`, `slide_41_…_8`, `slide_48_…_9`, `slide_64_…_10`, `slide_68_…_11`, `slide_75_…_12`, `slide_91_…_13` | Each is its own DESIGNATION slide with its own `RoleSlideMapping` to the President role (people follow the role). The renderer also copies "set once, apply everywhere" data between slides in `recurring_group: "president"` (`ppt-service/full_generation.py:101-125`) | No gap for people. A per-slide `config` could differ | Do not convert by default. The conversion script prints each slide's differences. Convert a group only after the owner reads the dry run |
| Title Sponsor (2) | `slide_05_title_sponsor`, `slide_25_title_sponsor_2` | Same: role mapping plus `recurring_group: "title_sponsor"` | No gap for people | Same as above |
| Gold Sponsor (2) | `slide_06_gold_sponsor`, `slide_39_gold_sponsor_2` | DESIGNATION `multi_person`, no recurring group; each mapped to a role | Depends on the mapping. Check both point to the same role | Dry-run report only |
| Leadership Team (2) | `slide_11_leadership_team`, `slide_13_leadership_team_2` | Same as Gold Sponsor | Same | Dry-run report only |
| **Welcome Visitors (2)** | `slide_51_welcome_visitors`, `slide_69_welcome_visitors_2` | DATA_DRIVEN `visitor_welcome`. The visitor list is typed into each slide's own `config` (`meeting_config.py:1046-1056`, `1406-1416`). No generator fills it | **Yes.** Two separate lists | **Convert slide 69 into a copy of slide 51** |
| Vice President's Report title (2) | `slide_52_vp_report_title`, `slide_82_vp_report_2` | `title_only`, title text only | Trivial | Optional, same script |
| Secretary Treasurer's Report title (2) | `slide_60_st_report`, `slide_70_st_report_2` | Both `title_only` in Python; the catalog calls slide 70 a DESIGNATION slide | Type mismatch between the two files | Leave. Report the mismatch in the MR |
| Silver Sponsor 1, 2, 3 | `slide_07_silver_sponsors`, `slide_49_silver_sponsor_announce`, `slide_49b_silver_sponsor_video` | Different labels and roles | Not repeats | None |

And the second kind of repeat: copies made by the "Clone" button (`__clone_<time>` keys, label "(Copy)"). Count them on staging with `SELECT "chapterId", count(*) FROM "SlideDefinition" WHERE "isCustom" AND label LIKE '% (Copy)' GROUP BY 1;`. These are independent copies today (config, role mapping rows and asset files are copied at clone time, `clone/route.ts:85-202`), so they drift from the original.

### 5.2 Check before building (staging, read only)

1. The clone count above, and for each clone: is its `config` equal to the original's? `SELECT c."slideKey", c.config = o.config AS same_config FROM "SlideDefinition" c JOIN "SlideDefinition" o ON o."chapterId" = c."chapterId" AND c."slideKey" LIKE o."slideKey" || '__clone_%' WHERE c."isCustom";`
2. Role mapping per repeated group (President etc.): `SELECT "slideId", "roleDefinitionId", "templateKey", "displayMode" FROM "RoleSlideMapping" WHERE "chapterId" = '<Kronos id>' AND "slideId" LIKE 'slide_%president_announcement%' ORDER BY 1;` All rows should show one role and one template. Note any that differ.
3. The two Welcome Visitors configs: `SELECT "slideKey", config FROM "SlideDefinition" WHERE "chapterId" = '<Kronos id>' AND "slideKey" IN ('slide_51_welcome_visitors','slide_69_welcome_visitors_2');` Record whether the lists are equal.
4. Numbering bug (CONFIRMED in code, confirm on screen): generate a deck on staging with one clone present, then open Slide Manager. Expected defect: the clone shows "-" and the original shows a range that includes the clone's position. Cause below.

### 5.3 Root cause and current code (CONFIRMED by reading gitlab/next 8f6669b7)

- A clone is an independent row: `clone/route.ts:80` key `<key>__clone_<time>`, label "(Copy)", `isCustom: true`; it copies `config` and the layout snapshot (lines 85-124), the role mapping rows (127-145) and the asset files (147-202). The shift of later rows is not in a transaction (75-78). Nothing records the original.
- Edit is not blocked: `PUT [slideId]/route.ts:55-124` accepts any field. Delete: custom rows are hard-deleted with their mappings and asset files (`route.ts:134-205`), system rows are archived. There is no check for copies.
- UI: `slide-manager/page.tsx:492-498` Clone button; `510` browser `confirm()` for delete; `handleClone` and `handleDelete` swallow errors (1115-1128, 999-1008; Phase 2 T8 fixes the errors). A copy with an empty `config` would show the chip "Needs content" (page.tsx around 190-210).
- Generation: slide data is built for catalog keys by the generators; custom rows are sent to Python as `custom_slide_defs` (`auto-generate/route.ts:512-547`) with a generic field list. Content is merged by `applyGeneratedSlideDefinitionConfig` (`src/lib/ppt/build-chapter-generated-slides.ts:97-146`) at `auto-generate/route.ts:548`; the preview route does the same at `preview-slide/[slideKey]/route.ts:155`, `563`, `587`.
- **Numbering is wrong for clones.** `ppt-service/full_generation.py:225-228` makes `slide_keys` with `key.split('__', 1)[0]`. A clone key `slide_04…__clone_1700` becomes `slide_04…`. The cached numbering (`Chapter.lastDeckNumbering`, `src/lib/ppt/deck-numbering-from-cache.ts:34-55`) then gives the clone's position to the original. The Node-side function that Phase 3 K04 plans to change, `fetchSlideNumbering` (`src/lib/ppt/slide-numbering.ts:86`), has no caller outside tests; Slide Manager reads the cache (`slide-definitions/route.ts`, the `numbering` block). So the number fix is in Python, not in `fetchSlideNumbering`.
- Layout of a slide: `resolveChapterSlideLayouts` (`src/lib/ppt/chapter-layout-injection.ts:172-266`) reads `def.masterLayoutId` and `def.appliedLayoutSnapshot` per slide. Callers build `slideDefs` from `allSlideDefs` (`auto-generate/route.ts:718-728`, also `generate-bundle/route.ts` and the preview route).
- Link keys: `expandLinkedLayoutKeys` (`chapter-layout-injection.ts:130-142`) uses `originId.split("__", 1)[0]` as the base slide. A copy key must not contain `__` or it is mistaken for an overflow page of another slide.
- Python builds a custom slide from the generic field list, not the original's field list (`full_generation.py:35-46`). For an original with a `person_list` field (for example Gold Sponsor), a generic definition would draw one slide per card where the original draws one combined slide. A copy must reuse the original's definition.

### 5.4 Design (smallest safe change)

Rule 1: store the link, keep nothing else on the copy. A copy has empty `config`, no role mapping rows, no asset files and no layout of its own.
Rule 2: resolve the link when the deck is built, never when the copy is made. So a change to the original reaches every copy at the next Generate or Preview.
Rule 3: the column names, the pure function name and the routes are the ones Phase 3 K04 already names, so Phase 3 does not rebuild them.

**Schema (additive).** `SlideDefinition.copyOfSlideId String?` (self reference, `onDelete: Restrict`), `archiveBatchId String?`, `archivedAt DateTime?`, `@@index([copyOfSlideId])`. Migration folder `prisma/migrations/<timestamp>_slide_copy_links/` with a DOWN comment dropping the three columns and the index. Create with `npx prisma migrate dev --create-only`.

**Pure module** `src/lib/ppt/copy-follows-original.mjs`:
- `buildCopyIndex(defs)` returns `{ copies: [{ copyKey, copyId, rootKey, rootId, isEnabled }], rootFor(def) }`. A copy of a copy points to the root. A cycle or a missing original is dropped from the index with a warning entry (never throws).
- `applyCopiesFollowOriginal(slides, copies)`: for each copy, first delete any existing `slides[copyKey]` and `slides[copyKey__N]`, then set `slides[copyKey] = structuredClone(slides[rootKey])` and, for the root's overflow keys `rootKey__N`, `slides[copyKey__N] = structuredClone(slides[rootKey__N])`. If the root has no data, the copy gets none and the function reports `{ copyKey, reason: "ORIGINAL_HAS_NO_CONTENT" }`.
- `NON_COPYABLE_SLIDE_KEYS`: `slide_46_weekly_presentation`, `slide_46a_power_slots`, `slide_66_referrals_testimonials`, `slide_60a_fastest_finger_first`, `slide_66b_power_slot`, `slide_traffic_lights_board`. These are filled from the member roster or interleaved into other slides (`isInterleaveOnlySlide`, `auto-generate/route.ts:127-136`); a copy would be empty or double the roster. The server refuses to create a copy of them; the UI hides the action.

**Generation** (`auto-generate/route.ts`):
- Add `copyOfSlideId: true` to the `allSlideDefs` select (line 458).
- Right after `applySlideStyleOverrides(slides)` (line 551): `applyCopiesFollowOriginal(slides, index.copies)`. That is after the content merge and the style overrides, so the copy gets exactly what the original gets.
- `customSlideDefs` (line 512): for a copy, send `{ id, copy_of: <rootKey>, template: root.templateKey, label, section, fields: [] }`. Python builds the copy's definition from the original's (below).
- `slideDefs` for layout resolution (line 718): for a copy use the root's `masterLayoutId`, `appliedLayoutSnapshot` and `templateKey`. Do this with a helper `withOriginalLayouts(defs)` from the pure module, called once at the top of `resolveChapterSlideLayouts` (one line), so the three callers need no edit and J01 later rewrites the resolver around this one line.
- The preview route: when the requested slide is a copy, answer with the preview of its original (same code path, root's slide row) and add the header `x-preview-of: <rootKey>`.
- `generate-bundle/route.ts` (the manual export, which does not call the content merge or send custom definitions) is not changed. State this in the MR. Copies are not rendered by that route, as clones are not today.

**Python** (`ppt-service/full_generation.py`):
- In `build_slides_config`, for a `custom_slide_defs` entry with `copy_of`: find the original in `all_slides` by id; build the copy as `dict(original_def, id=copy_id, label=..., section=..., order=10_000)` and remove `recurring_group` from the copy. An older ppt-service ignores `copy_of`; both deploy together.
- `slide_keys` (lines 225-228): strip only a trailing `__<digits>` with the module's existing `OVERFLOW_KEY_RE` instead of `split('__', 1)[0]`. `slide_x__2` becomes `slide_x` as before; `slide_x__clone_17` stays whole; `slide_x__clone_17__2` becomes `slide_x__clone_17`. The existing test in `tests/test_full_generation.py` (`["slide_a", "slide_b__2", None]` gives `["slide_a","slide_b",None]`) must stay green.

**Server rules** (`slide-definitions`):
- `POST [slideId]/clone` becomes "Use again" (same URL, so the hook and the page keep working). It creates: key `slide_copy_<12 random hex>` (never `__`), `copyOfSlideId` = the root of the clicked slide, `label` = root label + " (Copy)", `slideType`, `section`, `templateKey` from the root, `isCustom: true`, `isEnabled` from the clicked row, `config: {}`, `masterLayoutId: null`, `appliedLayoutSnapshot: null`, placed right after the clicked row, the row shift and the create in one `$transaction`. No mapping rows, no asset copy. Refuse (409) for `NON_COPYABLE_SLIDE_KEYS` and for archived rows. Delete the old asset-copy code and the `deriveCloneTitle` fallback only if unused afterwards (the title fallback is still used for old clones in `auto-generate/route.ts:523-525`; leave it).
- `PUT [slideId]`: if the row has `copyOfSlideId` and the body changes `label`, `config`, `templateKey`, `slideType` or `masterLayoutId`, answer 409 `{ code: "COPY_FOLLOWS_ORIGINAL", error: "This slide follows '<original label>'. Edit the original.", originalId }`. `isEnabled` and `section` stay allowed. Order changes go through the existing `reorder` route.
- `DELETE [slideId]`: if the row has non-archived copies, answer 409 `{ code: "HAS_COPIES", copies: [{ id, label, section, displayOrder }] }` and delete nothing. This covers system rows too (their normal "archive" branch, lines 144-150). Deleting a copy works as today (a copy has no assets or mappings).
- NEW `POST [slideId]/delete-all`: in one transaction, find the root and its non-archived copies, make `batchId = randomUUID()`, set `isArchived: true`, `archivedAt: now`, `archiveBatchId: batchId` on all of them (leave `isEnabled` and `displayOrder` as they are, so restore is exact), return `{ batchId, count, slides }`. Nothing is deleted: no mapping row, no file.
- NEW `POST slide-definitions/restore` with `{ batchId }`: for rows of this chapter with that `archiveBatchId`, set `isArchived: false`, clear `archivedAt` and `archiveBatchId`. Idempotent. Return the restored rows. (Phase 3's plan records this batch in `LayoutMigrationBatch`; that table comes with J01 and is not needed for undo. Phase 3 should drop that line or add it as an optional audit later.)
- `GET` list: add `copyOfSlideId` to each row, `copyOf: { id, label, section, slideKey } | null`, and `copies: [{ id, label, section, displayOrder }]` for rows that have them (one extra query, not filtered by `enabledOnly`).
- `slide-definitions/target-layout/route.ts` (Apply): leave copies out of every `updateMany` (`where: { ..., copyOfSlideId: null }`), because their layout comes from the original.
- All routes keep `authorizeChapterAction(..., "ppt.edit")` as today. A Showrunner has `ppt.edit`, so the Showrunner can do all of this (owner decision, W4).

**Slide Manager UI** (`slide-manager/page.tsx`, `useSlideDefinitions.ts`; copy parts only, the rest of the page rewrite stays in Phase 3 K05/K06):
- Type: add `copyOfSlideId`, `copyOf`, `copies` to `SlideDefinition`.
- A copy row: no pencil; the chip reads "Follows <original label>" (replaces "Needs content", "No role linked" and any health pill); a link "Edit original" that opens the original's editor (the existing content panel for the original) and, when it closes, returns focus to that link; the layout button is disabled with the title "Its layout follows the original".
- An original with copies: chip "Reused N times".
- The Clone button: aria-label and title "Use this slide again". Hide it for non-copyable slides. Make it visible without hover (it has `opacity-0 group-hover:opacity-100` today, `page.tsx:497`).
- Delete: replace `confirm()` for rows that have copies or for any original. If the server answers `HAS_COPIES`, show a dialog that lists the copies (each a link that scrolls to and focuses the copy's row), a "Cancel" button and a separate "Delete all (N slides)" button. After Delete all, show a lasting line "Deleted N slides. Undo" (role="status", stays until the next change or dismissed) that calls `restore`. Build it as a small local component; if Phase 2 T8's `StatusList` has merged, use that instead.
- Do not touch the health route in this task. After K03 (!373) merges, make `slide-health/route.ts` skip copies (a copy has no mapping of its own); until then no custom rows are listed there.

**Data conversion script** `scripts/ppt/convert-clones-to-linked.ts --chapter <slug> [--dry-run|--apply|--rollback <file>] [--include-builtin welcome-visitors] [--include-builtin designation-groups]`:
- Clone rule: key matches `__clone_\d+$`, label ends " (Copy)", `isCustom`, the original (key before `__clone_`) exists and is not archived, and the clone's config equals the original's (ignoring a `title` that equals the clone-title fallback), and its mapping rows equal the original's (same role, template, display mode), and its layout equals the original's or is empty. If all hold: set `copyOfSlideId`, empty the config, clear the layout columns, delete its mapping rows. Keep position, switch and asset files (the files become unreferenced; the script prints the directories for later clean-up, it deletes nothing).
- Anything else is printed as "edited copy" and left alone. It stays a normal custom slide.
- `--include-builtin welcome-visitors`: if `slide_69_welcome_visitors_2` has an empty config or one equal to slide 51's, set its `copyOfSlideId` to slide 51's id and empty its config. Otherwise print both lists and stop. `designation-groups` applies the same test to the President, Title Sponsor, Gold Sponsor and Leadership Team groups; off by default (table above).
- Every `--apply` first writes `backups/clone-conversion-<chapter>-<timestamp>.json` with each touched row's old values and mapping rows. `--rollback <file>` restores them. Re-running `--apply` changes nothing.
- Run order: staging dry run, owner reads it, staging apply, check, production dry run, production apply with the same release.

### 5.5 Test first (each watched failing first)

1. NEW `tests/unit/copy-follows-original.test.mjs` (`npm run test:node`): copy of `slide_04…` with overflow `slide_04…__2` produces `copy` and `copy__2`; a disabled original still feeds an enabled copy; copy of a copy points to the root; changing the original's data object after the call does not change the copy (deep clone); a stale `slides[copyKey]` is replaced; a cycle or a missing original is skipped with a report; `withOriginalLayouts` returns the root's layout columns and template.
2. EDIT `tests/unit/slide-numbering-includes-clones.test.mjs`: unchanged expectations, run to prove the pure function still numbers copies separately.
3. NEW `ppt-service/tests/test_copy_slides.py`: (a) `slide_keys` keeps `slide_x__clone_17` whole and strips `__2` (fails today); (b) a `custom_slide_defs` entry with `copy_of` for a `person_list` original renders the same slide count and shapes as the original, in its own position; (c) the copy's `recurring_group` is dropped.
4. NEW `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/__tests__/linked-copy.test.ts`: the new row has `copyOfSlideId`, empty config, no mapping rows created, no file copied; a copy of a copy points to the root; a non-copyable key gives 409; the row shift and create run in one transaction.
5. NEW `.../[slideId]/__tests__/copy-edit-blocked.test.ts`: 409 `COPY_FOLLOWS_ORIGINAL` for `label` or `config`; 200 for `isEnabled`.
6. NEW `.../[slideId]/__tests__/delete-original-with-copies.test.ts`: 409 `HAS_COPIES` with the list; nothing deleted.
7. NEW `.../[slideId]/__tests__/delete-all-restore.pg.test.ts` (local Postgres): delete-all archives the original and every copy with one batch id; restore returns every row to its exact earlier state, including `isEnabled` and `displayOrder`; running restore twice is harmless.
8. NEW `src/app/api/ppt/auto-generate/__tests__/route-copies.test.ts` (follow `route-job-submission.test.ts`): with one original and two copies the payload `slides` has three equal entries, `custom_slide_defs` carries `copy_of`, and `enabled` follows each copy's own switch.
9. NEW `tests/unit/convert-clones.test.mjs`: a clean clone converts; an edited clone is reported and untouched; rollback restores the backup; second apply is a no-op.
10. NEW `src/app/(dashboard)/[chapterSlug]/slide-manager/__tests__/copy-rows.test.tsx`: a copy row has no pencil, shows "Follows ...", has an "Edit original" link; an original shows "Reused 2 times"; deleting an original that has copies opens the dialog with both buttons and calls `delete-all` only from the second; "Undo" calls `restore` and is still on screen after 30 seconds.

### 5.6 Verification

- (a) Technical evidence: the ten tests; the dry-run report of the conversion script; on staging generate a deck with one original and two copies of a Designation slide and one copy of Welcome Visitors: the copy slides' XML equals the original's apart from position (use the deck compare script from Phase 3 P3-00 if it exists, otherwise unzip and compare `ppt/slides/slideN.xml` after removing the slide-number text); edit the original's text and generate again: all copies change; `slideKeys` in the job status lists the copy keys in their own positions and Slide Manager shows a number for each copy.
- (b) Real-role test: Chapter Admin: use a slide again, edit the original, try to edit a copy (blocked, "Edit original" works), delete an original (blocked, list shown), Delete all, Undo. Showrunner: use again, move, switch a copy off, edit the original. VP: sees the page read-only (no actions).
- (c) Developer's walkthrough: with the keyboard only, use a slide again, reach "Edit original" and the Delete all dialog. Open the deck in PowerPoint and check each copy sits at its own position with the original's content, layout and people.

### 5.7 Size, dependencies, boundaries

**Size:** L. **Dependencies:** none for the API, generation and Python parts. UI part: merge after Phase 2 T8 if it is ready, otherwise tell the T8 author the three handlers it touches (`handleClone`, `handleDelete`, create) changed here. Conversion script waits for the staging check 5.2. K03 (!373) should merge before the health change. **MR boundary:** MR-1 schema, pure module, generation, Python, server routes and their tests. MR-2 conversion script. MR-3 Slide Manager UI.

**How this fits Phase 3 K04 (nothing built twice).**

| Phase 3 K04 line | Built here | Left for Phase 3 |
|---|---|---|
| Schema `copyOfSlideId`, `archiveBatchId`, `archivedAt` | Yes, same names | None |
| `copy-follows-original.mjs` / `applyCopiesFollowOriginal` | Yes, same name and file | None |
| Resolver reads the original's layout and adds the copy to `linkedLayoutKeys` | Done through `withOriginalLayouts` in one line at the top of the resolver | J01 rewrites the resolver to live links. Keep that one line; remove it only if the new resolver already follows `copyOfSlideId` |
| "`fetchSlideNumbering` and slide-health take a `copyOf` map" | Not needed: `fetchSlideNumbering` is unused. The real fix is the Python `slide_keys` | Delete the line from Phase 3; drop `fetchSlideNumbering` in the contract MR |
| Clone route becomes "Use again", edit block, delete block, delete-all, restore, conversion script | Yes | Replace the `LayoutMigrationBatch` write in delete-all with nothing (or an audit row) |
| Slide Manager copy rows, dialog | Yes (copy parts) | The always-reachable actions menu, Move to position and ordered saves stay in K05/K06 MR-2 |

**Files touched.**
- EDIT `prisma/schema.prisma` (`SlideDefinition`, lines 735-763)
- NEW `prisma/migrations/<timestamp>_slide_copy_links/migration.sql`
- NEW `src/lib/ppt/copy-follows-original.mjs`
- EDIT `src/lib/ppt/chapter-layout-injection.ts` (one call at the top of `resolveChapterSlideLayouts`, line 172)
- EDIT `src/app/api/ppt/auto-generate/route.ts` (select at 458, custom defs 512-547, copy step after 551, layout defs 718)
- EDIT `src/app/api/ppt/preview-slide/[slideKey]/route.ts` (copy answers with its original's preview)
- EDIT `ppt-service/full_generation.py` (`build_slides_config` 35-46 and 100-125 area, `slide_keys` 225-228)
- EDIT `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts`
- EDIT `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts` (PUT and DELETE)
- NEW `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/delete-all/route.ts`
- NEW `src/app/api/chapters/[chapterId]/slide-definitions/restore/route.ts`
- EDIT `src/app/api/chapters/[chapterId]/slide-definitions/route.ts` (GET fields)
- EDIT `src/app/api/chapters/[chapterId]/slide-definitions/target-layout/route.ts` (leave copies out)
- EDIT `src/hooks/useSlideDefinitions.ts` (types, `useCloneSlide` wording, new delete-all and restore hooks)
- EDIT `src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx` (copy rows, chips, dialog, banner)
- NEW `src/app/(dashboard)/[chapterSlug]/slide-manager/DeleteWithCopiesDialog.tsx`
- NEW `scripts/ppt/convert-clones-to-linked.ts`
- EDIT `src/app/api/ppt/slide-health/route.ts` (only after !373 merges)
- Tests: the ten files in 5.5 (new) and `tests/unit/slide-numbering-includes-clones.test.mjs` (run only)

## 6. Other PPT items that are in none of the three phase plans

I checked every task ID in the consolidated list (areas F to O and Q) against the three plans. IDs that appear in none are specified below, or listed in 6.14 with the reason they are not deck work. Specs 6.1 to 6.12 are short on purpose: each is a check first, then the fix the evidence needs. Four research agents read the code for these; I re-read the key lines. Anything not read directly is marked HYPOTHESIS.

### 6.1 Task M06. R&T order: 1-2-1s, then Referrals, then CEUs

**Why it matters.** The owner wants each R&T card to show 1-2-1s first, then Referrals, then CEUs.

**Status in code: probably done already.** Commit `9ee94300` (6 Oct 2026, "R&T slides show 1-2-1s before Referrals") is on `gitlab/next`. Phase 3 section 12 calls M06 "Phase 1 bug work", but the Phase 1 plan has no M06 task. This is the missing task.

**Check before building.** Generate a fresh deck on staging. On five R&T slides, list the stat text boxes sorted by position and read the labels. Expected left to right (video layout) or top to bottom (photo layout): 1-2-1s, Referrals, CEUs. Do it for the LT20 layout, the legacy layout and a card with product media. If all are right, close the task with the evidence and build only the test below.

**Current code (CONFIRMED).** Node builds the card values in `src/lib/ppt/generators/rules-based.ts:243-245` (`referrals`, `one_to_ones`, `ceus`); the key order does not set the slide order. Python draws the order: selected-master renderer `ppt-service/templates_weekly.py:769-777` (it swaps the two slots on purpose); legacy video mode `templates_weekly.py:1663-1678`; legacy photo mode `templates_weekly.py:1917-1931`. The slot names in layouts still say Referrals first: `src/lib/ppt/member-card-layouts.ts:473-475`, `src/lib/ppt/managed-layout-catalog.ts:203-205`, `src/lib/ppt/layout-defaults.ts:73`. HYPOTHESIS: a layout editor or a renderer that does not go through the swap still shows the old order.

**Change.** None if the check passes. If a path is wrong, fix that path in `templates_weekly.py` only. Do not rename slots in this task (Phase 3 M01 owns the layouts).

**Test first.** Extend `ppt-service/tests/test_selected_member_masters.py` (it already asserts the left-to-right order at lines 130-147) with a vertical-stack case: sort the stat boxes by `top` for the photo layout and expect 1-2-1s, Referrals, CEUs. Add the same assertion for the legacy video layout in `ppt-service/tests/test_rnt_card_unchanged.py`.

**Verification.** (a) pytest output and the staging listing. (b) Showrunner on staging generates and reads five cards. (c) Developer reads the same cards in PowerPoint.

**Size:** S (check). **Dependencies:** none. **MR boundary:** test only unless a path is wrong.
**Files touched.** EDIT `ppt-service/tests/test_selected_member_masters.py`, `ppt-service/tests/test_rnt_card_unchanged.py`; EDIT `ppt-service/templates_weekly.py` only if a path is wrong.

### 6.2 Task M09. Remove the red card at the start of the Weekly Presentation

**Why it matters.** The owner sees a red card at the start of the Weekly Presentation that should not be there. It was never identified.

**Check before building.** Open a fresh LT20 deck. On `slide_45_weekly_presentation_title`, the first `slide_46_weekly_presentation` card and `slide_47_did_we_skip`, list every filled autoshape with fill `C8102E` (python-pptx: `shape.fill.fore_color.rgb`), with its box, its position in the shape list, and whether a text frame sits on it. Record which slide has the unexplained one.

**Current code.**
- CONFIRMED: the seeded Weekly layout has a static element `bni-next-bar`, a rectangle at (0.5, 6.2, 12.333 x 0.6) in, fill `#C8102E` (`prisma/migrations/20260905140000_backfill_master_layouts_rich_bni/migration.sql:652` and `667`). The `next_presenter` slot sits on the same box. The 2 Oct report names a red empty shape at the same box on the first Weekly member slide (`docs/plans/2026-10-02-bni-permanent-fixes-rca-and-plan.md:195-213`, item B05).
- CONFIRMED: `slide_templates.py:321-324` calls `render_chrome` after the builder for slides that are not linked-rendered, so layout chrome is painted on top of the card. The direct path in `templates_weekly.py:699-700` paints chrome first.
- CONFIRMED: `slide_45` and `slide_47` use `build_title_only_slide` (`templates_misc.py:225-273`), which draws red text only, no filled card.
- Legacy Weekly video mode draws red shapes on purpose (`templates_weekly.py:1202-1209` pill, `1238-1245` bottom bar).
- HYPOTHESIS: the red card is `bni-next-bar` painted over the card, or showing with no next presenter.

**Change (after the check names the object).**
1. If it is `bni-next-bar` painted on top: in `slide_templates.py:321-324`, for chrome rendered after the builder, insert the chrome shapes at the start of the slide's shape tree (behind the content). One helper `send_chrome_to_back(slide, before_count)`.
2. If it shows with no next presenter: skip the element when the `next_presenter` value is empty (`master_layout.py` `render_chrome`, near line 902).
3. If the layout row itself is wrong (data): fix the live `MasterLayout` row by the normal layout editor, and say so in the MR. Do not edit the old migration.

**Test first.** NEW `ppt-service/tests/test_weekly_chrome_paint_order.py`: build a Weekly slide with a resolved layout that includes `bni-next-bar`; assert every shape with fill `C8102E` and that box comes before all text boxes in `slide.shapes`, or no red rectangle exists when `next_presenter` is empty. Fails today if the object is the bar.

**Verification.** (a) pytest and the shape listing before and after. (b) Showrunner on staging looks at the first three Weekly slides. (c) Developer in PowerPoint: no red card; the next-presenter text still reads clearly where it is shown.

**Size:** S-M. **Dependencies:** none. Edits `slide_templates.py`; sequence with N01-MIN (same file). **MR boundary:** one MR.
**Files touched.** EDIT `ppt-service/slide_templates.py` (321-324); possibly EDIT `ppt-service/master_layout.py`; NEW `ppt-service/tests/test_weekly_chrome_paint_order.py`.

### 6.3 Task L13. Success Story: all members on one slide, names only

**Why it matters.** Today each Success Story member gets a full photo slide. The owner wants all of them on one slide, names only, without breaking the deck.

**Current code (CONFIRMED).** `slide_03_success_story` is DESIGNATION with template `single_person` (`src/lib/ppt-slides.ts:36`, `266`). Role default: `allowMultiple: false`, `maxPerSlide: 1`, template `single_person` (`src/lib/role-defaults.ts:296-307`). The Assignments page blocks a second holder (`assignments/page.tsx:746`; the server side was not read, HYPOTHESIS). `designation-core.mjs:118-128` makes one slide per holder (`slide_03…`, `__2`, `__3`), all with photo. Numbering returns N (`designation-slide-count.mjs:87-90`). `multi_person` always draws photos and Python re-chunks at 10 (8 in rectangle mode) while Node chunks by `maxPerSlide` (`templates_person.py:908-923` against `designation-core.mjs:133-148`), so it is the wrong template.

**Check before building.** On staging give the Success Story role three holders (use a test role copy if the role forbids it) and generate: confirm three slides, each with a photo. Ask the owner one question with a default: "Names only" means no photos, a title plus the names in one block (default yes).

**Change.**
1. NEW Python template `names_list` in `ppt-service/templates_misc.py`, registered in `TEMPLATE_MAP` (`slide_templates.py:46`). Title plus all names, in the order given, title case, one column when up to 12 names and two or three columns above that. Font sizes by measuring, shrinking until it fits; never cut a name. Minimum gap 0.1 in between lines.
2. Node: `buildSlideData("names_list", members, ...)` in `src/lib/ppt/types.ts` gives `{ title, names: [..] }` with exact full names. Add `names_list` to the multi-member template set and make `computeDesignationSlideCount` return 1 for any N above 0 (`designation-slide-count.mjs`). The four places that count slides must agree (Phase 3 section 2, rule 3): `designation-core.mjs`, `designation-slide-count.mjs`, `slide-numbering.ts` and `slide-health`; add one parity test.
3. Default role data: `slide_03_success_story` maps to `names_list`; role `allowMultiple: true`. Existing chapters: a small script in `scripts/ppt/` with dry run that changes only the mapping `templateKey` and `allowMultiple` of this role where it is still the default; it prints the chapters it skips.
4. Phase 3 J05 says chapter-wide grouping applies to `single_person` and `multi_person` roles only. Add `names_list` to its exclusion list (with sponsor, presenter and champions cards) so J05 does not regroup it.

**Test first.**
- NEW `src/lib/ppt/__tests__/success-story-names-only.test.ts`: `buildDesignationSlidesCore` with 12 members mapped to `names_list` yields one key (`slide_03_success_story`, no `__2`) and 12 names, no photo keys.
- NEW `ppt-service/tests/test_names_list_template.py`: 40 names render as exactly 1 slide, no picture shapes, all 40 names present in the text, no text frame taller than the slide, gap rule held (use `r5_text_common._min_vertical_gap`).
- Parity test: for N = 1, 5, 12, 40 the count from `computeDesignationSlideCount` equals the number of slides built.

**Verification.** (a) The three tests; numbering shows one position. (b) Chapter Admin on staging assigns several holders and generates; the Showrunner reads the slide. (c) Developer in PowerPoint: names exact, no photo, nothing outside the safe area, readable size.

**Size:** M. **Dependencies:** owner answer on "no photos" (default yes). Coordinate with J05/J06 in Phase 3. **MR boundary:** MR-1 Python template and tests; MR-2 Node data, count, default role, script.
**Files touched.** EDIT `ppt-service/templates_misc.py`, `ppt-service/slide_templates.py`; EDIT `src/lib/ppt/types.ts`, `src/lib/ppt/designation-slide-count.mjs`, `src/lib/ppt/generators/designation-core.mjs`, `src/lib/role-defaults.ts` and `src/lib/role-defaults.mjs`; NEW `scripts/ppt/success-story-names-list.ts`; NEW tests named above.

### 6.4 Task L14. Slides 50 to 127 are mostly empty (Weekly, Referral, Testimonial)

**Why it matters.** In the 5-6 Oct decks the Weekly, Referral and Testimonial slides were nearly empty. Cause unknown. These are the slides the whole chapter watches.

**Check before building (first, 20 minutes).** Generate a fresh deck on staging. Run a new report script (below) over it. It lists, per slide: the slide key (from `slideKeys` in the job status), the number of pictures, media, tables and non-empty text boxes, and flags blank (nothing but chrome) and near-empty (one text box, no picture). Paste the table. If the flagged slides are few and explained, close with evidence.

**Paths that can make member-card slides empty (CONFIRMED in code, which one hit the 5-6 Oct deck is unknown).**
1. Empty roster still renders a slide: `rules-based.ts:78` sets the Weekly (line 181) and R&T (line 288) data only when the roster is not empty; with no data Python takes the non-card path and draws one title-only slide with a "No Photo" placeholder (`full_generation.py:192-201`, `theme.py:1313`). Nothing disables the slide (`slide-health/route.ts:79-87` only warns).
2. The roster is empty when any uploaded seating row does not match exactly one active member (`src/lib/ppt/seating-members.ts:148-193`, line 185), when the published order has no assignments, or when no seating exists. Active unseated members get no slide at all (lines 86-90; Phase 3 W5-A fixes that).
3. R&T numbers come only from rows imported before the cutoff, for the latest month, and only when `slipsDraft` is set; otherwise every stat is an em dash (`rules-based.ts:184-207`, `243-245`; cutoff in `auto-generate/cutoff.ts:67-94`). A wrong meeting date (N09) gives a wrong cutoff and empty stats.
4. Enabled flags: archived, missing required media, or not in a saved deck (K01 and Phase 2 T3).
5. Missing photo or video gives a "No Photo" placeholder, not an omission.

**Change.**
1. NEW `ppt-service/scripts/deck_blank_report.py <deck.pptx> [slideKeys.json]`: the counting rule above, prints a table, exit code 1 if any member-card slide has all stats as dashes or any slide is blank. A script and its test only; no production code.
2. Fix 1 above: in `auto-generate/route.ts` (the `enabled` dict, near lines 588-620) turn `slide_46_weekly_presentation` and `slide_66_referrals_testimonials` off when the built roster is empty, and log `[ppt] member-card slide skipped: empty roster (<reason>)`. (The on-screen warning comes from Phase 2 T6 "unseated members" and Phase 1 K01 `pre_omitted_slides`; do not add a second channel.)
3. Fix paths 2 to 4 only where the report shows them. Each is its own small commit with its own test.

**Test first.**
- NEW `src/app/api/ppt/auto-generate/__tests__/route-empty-roster.test.ts` (follow `route-job-submission.test.ts`): empty roster gives `payload.enabled.slide_46_weekly_presentation === false` and the same for slide 66. Fails today.
- NEW `ppt-service/tests/test_deck_blank_report.py`: a deck with one blank slide and one R&T slide with three dashes is flagged; a normal card slide is not.

**Verification.** (a) The report table for a fresh staging deck, before and after. (b) Showrunner on staging: Generate with the published seating; read the Weekly and R&T count against the roster count. (c) Developer in PowerPoint: scroll the Weekly and R&T sections; no blank or dash-only slide.

**Size:** M (S for the report, S-M for fixes). **Dependencies:** N09 (the date). Phase 2 T6 shows the warning. **MR boundary:** MR-1 report script and test; MR-2 empty-roster rule.
**Files touched.** NEW `ppt-service/scripts/deck_blank_report.py`, `ppt-service/tests/test_deck_blank_report.py`; EDIT `src/app/api/ppt/auto-generate/route.ts`; NEW `src/app/api/ppt/auto-generate/__tests__/route-empty-roster.test.ts`; EDIT `src/lib/ppt/seating-members.ts` only if the report shows path 2.

### 6.5 Task K02. PowerPoint Embed in a "Presentation" slide uploads, previews and launches

**Why it matters.** Six slides link to a separate PowerPoint (`slide_35b`, `slide_62b`, `slide_62d`, `slide_63b`, `slide_80b`, and the Power Slot pptx button). The deck is a ZIP: `main.pptx` plus `presentations/<slideKey>.pptx`; the "Start Presentation" button links to the file by a relative path.

**Current code (CONFIRMED).** Upload route `src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts` stores the file with the client's extension (`src/lib/uploads/slide-content-upload.mjs:31-40`, `105`) and accepts the openxml MIME for any file name. `collectExternalAttachments` drops any source whose extension is not `.pptx` (`src/lib/ppt/bundle.ts:104`) and, with `skipMissing`, only logs a warning for a missing file (`bundle.ts:133-136`). The Python asset check only needs the file to exist (`ppt-service/ppt_jobs/assets.py:68-79`). So a file stored as `.bin` gives a deck with a "Start Presentation" button and a link to a ZIP member that is not there, and nobody is told. Preview renders a static picture, so it cannot prove launch, and it does not call `prepareExternalPptxPayload`, so its link differs from export (`preview-slide/[slideKey]/route.ts`). `src/lib/ppt/strip-external-pptx.ts` is not imported anywhere. `slideHasMissingRequiredAsset` does not cover `external_pptx` (`slide-asset-check.mjs:41-77`). HYPOTHESIS: `/compress-pptx` re-encodes PNG media as JPEG bytes under a `.png` name (`ppt-service/app.py:633-770`), which PowerPoint may reject.

**Check before building.** On staging as Chapter Admin: upload a real small .pptx to `slide_62b`, Generate, unzip. Check `presentations/slide_62b_presentation_1.pptx` exists and opens, and in `main.pptx` the slide's `_rels` has an External hyperlink to `./presentations/slide_62b_presentation_1.pptx` and the shape has `hlinkClick action="ppaction://hlinkpres"`. Then repeat with a file named `deck` (no extension). In PowerPoint slideshow click the button: the child deck runs and returns.

**Change.**
1. Upload: for `fieldKey = pptx_path` force the stored extension to `.pptx` (`slide-content-upload.mjs`), and reject a file whose name ends in another office extension with "This is not a .pptx file".
2. `bundle.ts`: when a source is missing or not `.pptx`, do not bake `pptx_rel_target` for that slide (so the grey "No presentation uploaded" pill shows) and log `[ppt] external presentation missing for <slideKey>`. No silent button to nowhere.
3. Keep the compress step; add the PNG-as-JPEG check below and act only if it fails.

**Test first.**
- EDIT `src/lib/ppt/__tests__/bundle.test.ts`: a `.bin` source gives no `pptx_rel_target`; a missing file gives none.
- EDIT `tests/unit/slide-content-upload.test.mjs`: `validateUpload` for a `pptx_path` upload named `deck` returns extension `pptx`.
- NEW `ppt-service/tests/test_external_pptx_zip_contract.py`: build a deck with an `external_pptx` slide, publish the bundle (`ppt_jobs/bundle.py`) with a matching attachment, read the rels and assert one External hyperlink whose Target equals the ZIP member name and `action` is `ppaction://hlinkpres` (pattern: `tests/test_power_slot_pptx_link.py`, `tests/test_ppt_job_bundle.py`).
- If the PNG-as-JPEG hypothesis is true, a test in `tests/test_compress_pptx.py` that a recompressed deck's media content types match their bytes.

**Verification.** (a) Tests plus the unzip listing. (b) Chapter Admin and Showrunner upload and Generate on staging. (c) Developer extracts the ZIP and runs the slideshow in PowerPoint on their own PC (the dev host has no licence).

**Size:** M. **Dependencies:** none. **MR boundary:** one MR.
**Files touched.** EDIT `src/lib/uploads/slide-content-upload.mjs`, `src/lib/ppt/bundle.ts`; EDIT `src/lib/ppt/__tests__/bundle.test.ts`, `tests/unit/slide-content-upload.test.mjs`; NEW `ppt-service/tests/test_external_pptx_zip_contract.py`; EDIT `ppt-service/app.py` only if the PNG check fails.

### 6.6 Task N05. Text never truncates; title case; 0.1 in gaps (deck-wide guard)

**Why it matters.** The standing rules say never truncate, title case everywhere, and keep 0.1 in between text blocks. Today they are enforced slide by slide; there is one place that cuts text with "...".

**Current code (CONFIRMED).**
- `ppt-service/linked_layout.py:130-154` `_fitted_card_text` cuts text to `text[:n] + "…"` when it does not fit at the minimum size (title at 262, name at 310, details at 327). The test `tests/test_member_card_grid.py:208-227` locks the cut in. It runs for non-reference member-card grids.
- Items dropped, not cut: speaker rotation above 4 slots (`templates_misc.py:357-367`, `410`), stats above 4 (`templates_content.py:311`, `423`).
- `fit_font_size` (`theme.py:87-94`) is a character-count ladder; it never measures. The measured fit exists only in Weekly and R&T (`templates_weekly.py:346-550`).
- The 0.1 in rule is tested only for Weekly, R&T, LT20 member cards, stats and FFF (`tests/r5_text_common.py`, `test_r5_text_spacing.py`).
- `title_case` (`theme.py:47-84`) is applied only to `NAME_KEYS` (`slide_templates.py:162`). HYPOTHESIS to check: it turns "Pvt.Ltd" into "Pvt.ltd" and "LLP" into "Llp".

**Check before building.** Run the first two tests below as characterisation. Generate a deck with the longest real names and companies in the chapter and read it in PowerPoint.

**Change.**
1. `_fitted_card_text`: remove the cut. Shrink to a floor of 8 pt, then let it wrap to extra lines inside the box; the text stays whole. Update the test at `test_member_card_grid.py:226-227` to assert no "…" and the full text present.
2. Dropped items: do not change behaviour (a product decision), but log `[ppt] <n> items dropped from <slideKey>` and add it to the Phase 1 omitted-slide list when that exists. Put it in the MR as an open question for the owner.
3. `title_case`: fix only what the test shows (keep LLP, OPC, PVT as accepted abbreviations; capitalise after a full stop inside a token).

**Test first.**
- NEW `ppt-service/tests/test_n05_no_ellipsis.py`: for every template key in `TEMPLATE_MAP`, build a slide with 80-character names and companies; assert no text ends with "…" and every source character appears in the slide text.
- NEW `ppt-service/tests/test_n05_gap_all_templates.py`: the same slides; `_min_vertical_gap` from `tests/r5_text_common.py` is at least 0.10 in minus 1e-6 for each text-heavy template (start with the ones already passing and list the failing ones as `xfail` with the template name, so the list of debts is visible).
- NEW `ppt-service/tests/test_title_case_company.py` with the expected outputs agreed in the MR.

**Verification.** (a) pytest output; the `xfail` list pasted. (b) Showrunner on staging generates a deck with long names and reads the member-card, Weekly and R&T slides. (c) Developer in PowerPoint: no "…", no overlap.

**Size:** M. **Dependencies:** none. Phase 3 P3-00 builds general geometry tools; this task uses the existing helpers and does not wait. **MR boundary:** MR-1 cut removal and its test; MR-2 deck-wide tests; MR-3 title case.
**Files touched.** EDIT `ppt-service/linked_layout.py`, `ppt-service/tests/test_member_card_grid.py`, `ppt-service/theme.py` (title case only); NEW the three test files.

### 6.7 Task N06. Red LT19 frames baked into member photos are trimmed in LT20

**Status: implemented.** `ppt-service/photo_trim.py` detects a thin red frame; `theme.py:1182-1236` applies it as crop fractions only in rectangle-photo mode, which is on for BASE_LAYOUT themes with `photoShape: "rect"` (`theme.py:984-992`, `src/lib/ppt/chapter-theme-payload.ts:148`). Tests: `tests/test_r5_trim.py`. Stored files are never changed.

**Gap (CONFIRMED).** Only `_add_rounded_photo` trims. Raw `add_picture` calls for member photos are not trimmed: Weekly video-mode sidebars `templates_weekly.py:1132` and `1620`, the generic image slot `linked_layout.py:550`, image elements `master_layout.py:557`. HYPOTHESIS: the intro media reels (`member_intro_media.py`) also do not trim.

**Check before building.** On a fresh LT20 deck, open Weekly (a member with a video, so the sidebar path runs), R&T, a multi-member slide and Champions for members with framed photos. Look for a red line just inside the photo edge. If none shows, close with the screenshots.

**Change (only if the check shows red lines).** Call `baked_frame_inset` and apply the same crop fractions at the three raw `add_picture` sites, guarded by `photo_rect_mode()`.

**Test first.** Extend `tests/test_r5_trim.py` with one case per site: a framed test photo placed through that path has crop fractions above zero in rectangle mode and none in LEGACY mode.

**Verification.** (a) pytest. (b) Showrunner reads the listed slides. (c) Developer in PowerPoint.

**Size:** S (check) or M. **Dependencies:** none. **MR boundary:** one MR if needed.
**Files touched (conditional).** EDIT `ppt-service/templates_weekly.py`, `ppt-service/linked_layout.py`, `ppt-service/master_layout.py`, `ppt-service/tests/test_r5_trim.py`.

### 6.8 Task N07-N08. End-to-end media: videos play, linked decks launch

**Why it matters.** The owner wants proof that video slides, linked PowerPoints (Education, Networking Education, Launch Pad), Weekly profile media (photos, short and long videos on a 30 s timer), the Title Sponsor video and the National Anthem all work together in one deck, with at least one video playing.

**What exists.** Embedding: `theme._add_video_with_black_bg` (`theme.py:705-746`) with a real-frame poster and autoplay timing; Weekly media `templates_weekly._add_slot_movie` (`801-823`) and the countdown (`909-1040`); media prep `member_intro_media.py` (trims to the timer). Slide keys: `slide_05b_title_sponsor_video` (full bleed), `slide_02_national_anthem` (inset 9.333 x 5.0 in at 2.0, 1.35; kept in the deck even with no video, `slide-asset-check.mjs:59`). ffmpeg is installed in the ppt-service image (`Dockerfile` lines 3-5) with `imageio-ffmpeg==0.5.1` as a fallback. Tests exist per piece (`test_weekly_media_end_to_end.py`, `test_video_full_bleed.py`, `test_r5_content_video_fit.py`, `test_content_video_posters.py`, `test_champions_auto.py:515-526`), but none builds one deck with all of them, and there is no reusable deck inspector.

**Defects and risks.**
- CONFIRMED: Weekly media has no poster fallback. `prepare_intro_poster` can return None (`member_intro_media.py:395-420`), so `_add_slot_movie` passes `poster_frame_image=None` (`templates_weekly.py:820`) and python-pptx draws its default icon poster. Content videos fall back to a black frame.
- CONFIRMED: an unreadable video on the anthem or a sponsor slide gives a black slide and a log line only (`theme.py:731-733`).
- CONFIRMED: the deck embeds the original upload, not the transcoded copy; every embed is labelled `video/mp4` (`theme.py:741`). HYPOTHESIS: a `.webm` or HEVC `.mov` upload will not play in PowerPoint.

**Check before building.** Prepare on staging: an anthem video, a Title Sponsor video, a pptx on Education, Networking Education and Launch Pad, and a Weekly member with a 10 s video, a 45 s video, and three photos. Generate. Run the inspector below. Then play the ZIP in PowerPoint.

**Change.**
1. NEW `ppt-service/tests/deck_media_check.py`: `inspect_deck(path)` returns, per slide, each movie shape with: the media part and content type, duration read with `ffmpeg -i`, whether a poster image part is referenced, whether `p:timing` has `playFrom(0)` for that shape id, and the hyperlink targets. Also a command-line mode that prints a table. (It is a test helper; Phase 3 P3-00 will add the geometry tools separately.)
2. Weekly poster fallback: when `prepare_intro_poster` returns None, use `theme._generate_black_poster` (`theme.py:524`), as content videos do.
3. Unreadable video on a content slide: draw the text "Video unavailable" in the video box (the linked layout already does, `linked_layout.py:574-575`) instead of a bare black slide, and log the file name.
4. Upload guard (only if the hypothesis is true on test): reject or convert files that are not H.264 mp4. If true, report to the owner; do not build a converter today.

**Test first.** NEW `ppt-service/tests/test_media_deck_e2e.py`: build one deck with the anthem and the sponsor video (lavfi test clips; helper in `test_r5_content_video_fit.py:36-42`), a Weekly card with a 40 s video and another with three photos, and an `external_pptx` slide. Assert with `inspect_deck`: one movie per expected shape, `playFrom(0)` ids equal the movie ids, a poster on each, Weekly clip duration 30 s (plus or minus 0.1), the anthem box inside (2.0, 1.35, 9.333, 5.0), the sponsor box full slide. NEW case in `test_weekly_media_end_to_end.py`: with `prepare_intro_poster` patched to return None the poster is a black frame, not the default icon.

**Verification.** (a) The inspector table for the staging deck, pasted. (b) Showrunner or VP plays the deck in slideshow in PowerPoint and ticks: anthem plays, sponsor video plays, one Weekly video plays and stops at the timer, the pptx button launches and returns. (c) Developer repeats on their own PC and notes any slide that stalls. XML checks cannot prove playback; the human play-through is required.

**Size:** M. **Dependencies:** K02 for the linked decks part; Q01 (the anthem video) must be uploaded first. **MR boundary:** MR-1 inspector and e2e test; MR-2 the two fallbacks.
**Files touched.** NEW `ppt-service/tests/deck_media_check.py`, `ppt-service/tests/test_media_deck_e2e.py`; EDIT `ppt-service/tests/test_weekly_media_end_to_end.py`; EDIT `ppt-service/templates_weekly.py` (820), `ppt-service/theme.py` (731-733).

### 6.9 Task J11. LT20 follow-ups: video posters, unreadable-video fallback, undo the 2.5881 change

**Why it matters.** Three small items from the 6 Oct hotfixes.

**What I found.**
- Posters: content videos already take a real frame at min(1 s, half the length), cached, with a black fallback (`theme.py:661-702`); the open gap is the Weekly case in 6.8 (change 2).
- Unreadable video: content slides show a black slide with no message; linked layouts say "Video unavailable"; Weekly draws no window (`theme.py:731-733`, `linked_layout.py:574-575`, `member_intro_media.py`). Covered by 6.8 (change 3). Do those once, in 6.8.
- 2.5881 (CONFIRMED by search): the number is in no code, test or seed. It is data: the staging LT20 preset's first keep-out zone width was set to 2.5881 on 6 Oct to defeat a render cache (memory note `project_slide_master_direction`). The code and every test use 2.588 (`ppt-service/tests/test_p11_keepout.py:32,118,136,177,231`; `test_r5_style_keepout.py:35,156,163,177,207`). The cache trick is no longer needed because the job fingerprint includes the renderer version (`src/lib/ppt/jobs/fingerprint.ts:9`, `auto-generate/route.ts:782`).

**Check before building.** `GET /api/chapters/<id>/theme-presets/<LT20 preset id>` on staging and production; read `settings.keepOutZones[0].widthIn`. If it is already 2.588, close.

**Change.** No code. A data edit: set `keepOutZones[0].widthIn` to 2.588 through the Themes screen or the presets PATCH route, on staging, then production with the release. Add a guard test with a small LT20 fixture file so the value is pinned.

**Test first.** NEW `ppt-service/tests/fixtures/lt20_keepout.json` and a case in `ppt-service/tests/test_p11_keepout.py` that loads it and asserts `widthIn == 2.588`.

**Verification.** (a) The GET output before and after; the test. (b) Chapter Admin generates a deck; titles clear the header art. (c) Developer measures one title against the art edge in PowerPoint (at least 0.10 in clear).

**Size:** S. **Dependencies:** none for the data edit; 6.8 for the other two parts. **MR boundary:** one small MR (test and fixture) plus the data step.
**Files touched.** NEW `ppt-service/tests/fixtures/lt20_keepout.json`; EDIT `ppt-service/tests/test_p11_keepout.py`.

### 6.10 Task K07. Assignments: updating roles and linking slides fails

**Why it matters.** Role-to-slide links decide which slides show which people. If saving fails, the deck is wrong without anyone knowing. The W4 decision says to reproduce the failure first.

**Check before building (reproduce first).** On staging as Chapter Admin, then as Showrunner, try each and record the status and body.
1. Save role holders (POST `.../designations`): duplicate member and title gives 409 (`designations/route.ts:205,211`).
2. Edit a role (PUT `role-definitions/{id}`): 409 "Role changed since it was loaded. Refresh and retry." when `expectedMappingRevision` is stale (`src/lib/roles/role-definition-mutations.ts:72`); even a metadata-only edit raises the revision (line 96). HYPOTHESIS: this is the real failure when two tabs or a slow list are involved.
3. Link slides (PUT `.../slide-mappings`): 409 "Slide is already linked to X" (`role-slide-mapping-service.ts:86`); 400 for a custom designation slide without an explicit template (`role-definition-mutations.ts:65`).
4. Bulk preview and apply: 400 over 100 roles; 409 stale revision; 403 for a Showrunner (needs `roles.manage` and `ppt.edit`; the Showrunner has only `ppt.read`, `ppt.edit`, `ppt.generate`, `seating.edit`, `chapter-action.ts:94-99`).
5. A response that is not JSON (502, 413): `useRoleSlideLinks.ts:10` calls `response.json()` before checking `ok`, so the user sees a raw parse error.
6. A chapter with more than 100 active members: the holder picker loads 100 (`assignments/page.tsx:172`).

**Change (after the table shows what really fails; Phase 2 T13 owns the Showrunner 403).**
- `useRoleSlideLinks.ts`: read `ok` first; for a non-JSON body show "The server did not answer correctly (status N). Try again."
- Stale revision: on 409 with that message, refetch the role list once, keep the user's edit in the dialog and say "This role changed. Your edit is kept; review and save again."
- Members: request all active members (page through) or raise the limit with a count check.

**Test first.** NEW `src/hooks/__tests__/useRoleSlideLinks-nonjson.test.tsx`: a 502 HTML body gives a message with "502". NEW pg test in `src/lib/roles/__tests__/role-definition-mutations.pg.test.ts`: edit metadata, then save with the old revision, expect 409. NEW `assignments/page` test with 120 members: all are selectable.

**Verification.** (a) The status table from step 1-6 and the tests. (b) Chapter Admin repeats the saves; Showrunner result is recorded for T13. (c) Developer links a slide and regenerates: the slide shows the role's people.

**Size:** S-M. **Dependencies:** T13 (Phase 2) for the permission part. **MR boundary:** one MR.
**Files touched.** EDIT `src/hooks/useRoleSlideLinks.ts`, `src/components/roles/RoleDefinitionDialog.tsx`, `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx`; NEW tests above.

### 6.11 Task K08. Bulk slide linking: automatic for clear matches, text preview, one entry point

**Why it matters.** New or repaired chapters need many roles linked to many slides. Most is built already. The owner's decision (W4, 8 Oct) adds three things.

**Built (CONFIRMED).** `BulkSlideLinkDialog.tsx` has select all, bulk template, "Review changes", before and after lists, "Apply N links", "Undo" (24 h window) and an idempotency key; the API routes are `role-definitions/slide-link-suggestions/preview`, `apply`, `[receiptId]/undo`; the service is `src/lib/ppt/role-slide-mapping-service.ts`; limits are 100 roles and 500 rows. The button "Link roles to slides" is always shown (`assignments/page.tsx:652`).

**Not built.** (1) Applying an unambiguous suggestion automatically with a result line and Undo. (2) An inline text preview (the preview today is a rendered picture, `SlideLinkPreview.tsx`). (3) One stable repair entry point that appears when links are missing; the "onboarding" intent exists in the hook but no screen uses it.

**Check before building.** On staging with a copy of Kronos, press "Link roles to slides" and count how many suggestions are marked ambiguous and how many are clear. If none is clear, change (1) does nothing and can wait.

**Change.**
1. Define "unambiguous": the suggestion has exactly one candidate slide and the slide has no other owner. Put it in `src/lib/ppt/role-slide-link-suggestions.ts` as `isUnambiguous(suggestion)`.
2. After a role is created or a default set is provisioned, call preview and apply for the unambiguous ones only, then show "Linked N slides. Undo" (lasting, role="status") using the existing receipt Undo.
3. In the dialog, show for each row one line of text: "Success Story -> Success Story slide (names list)". Keep the picture behind a "Show picture" button.
4. Show a banner on Assignments when `seed-missing` style checks find roles without links: "N roles have no slide. Link them" which opens the dialog.

**Test first.** NEW `src/lib/ppt/__tests__/role-slide-link-unambiguous.test.ts` (clear, ambiguous, owned-by-another); EDIT `src/components/roles/__tests__/BulkSlideLinkDialog.test.tsx` (text line present, picture hidden until pressed); EDIT `src/lib/ppt/__tests__/role-slide-mapping-service.pg.test.ts` (auto-apply creates a receipt that Undo reverses).

**Verification.** (a) Tests; receipt rows. (b) Chapter Admin and Showrunner (after T13) on a fresh test chapter: roles appear linked with an Undo line. (c) Developer generates a deck for that chapter and finds the people on the slides.

**Size:** M. **Dependencies:** K07 (same files), Phase 2 T13 (permissions), Phase 4 C04 (default roles). The roadmap schedules K08 in Phase 4; it is included here because it decides deck content. **MR boundary:** one MR.
**Files touched.** EDIT `src/lib/ppt/role-slide-link-suggestions.ts`, `src/components/roles/BulkSlideLinkDialog.tsx`, `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx`, `src/hooks/useRoleSlideLinks.ts`; NEW and EDIT the tests above.

### 6.12 Task F11-B. Apply strict dates where bad dates reach scores and the deck

**Why it matters.** Dates such as 31 Feb roll into March in several places. That moves sponsor counts into the wrong month, moves a visitor to the wrong day, and can shift the deck's cutoff. Depends on F11-A (helper).

**Places (CONFIRMED by reading; the Node check on `new Date(2026, 1, 31)` gives 3 March).**
1. `submit/route.ts:681-689` `parseAppDate`: regex then `new Date(y, m, d)`; month 13 gives next January.
2. `submit/route.ts:1243-1255` visitor dates: `new Date(string)` first, so `05/04/2026` is read as 4 May (month first), then a rolling DD/MM fallback.
3. `src/lib/import/report-types.ts:402-466` `parseDateToMonth`: numeric branches do not check ranges (`01-13-26` gives `2026-13`); last fallback is `new Date(string)`. Callers: `excel-parser.ts:295,375`, `validator.ts:112-113,397,473`, `import/route.ts:41`, `import/preview/route.ts:41`.
4. `src/lib/import/validator.ts:165-186`: `31/02` in a PALMS header is accepted.
5. `src/lib/scoring/meeting-days.ts:98-103` `getMonthDateRange`: `"2026-13"` gives January 2027.
6. `src/app/api/ppt/auto-generate/cutoff.ts:14-22` `parseRequestedMeetingDate`: `new Date(raw)`; `2026-02-31` is accepted and becomes 3 March, which shifts the deck cutoff.
7. `src/lib/ppt/rules/photo-ring-color.mjs:35-60` `parseMeetingDate`: month range checked, day upper bound not.

**Change.** Use `parseStrictDate` (F11-A) at each place. A bad date skips that row and adds a plain error to the import result ("Row skipped: 31/02/2026 is not a date"); it never stores a rolled date. For the cutoff, an invalid `meetingDate` returns 400 "Invalid meeting date". Do the visitor change only to stop wrong dates; the Visitor import itself is not deck work (6.14).

**Test first.** In `submit/__tests__/route.test.ts` a sponsor row with `31/02/2026` is skipped and reported; in `resolve-deck-cutoff.test.ts` `meetingDate: "2026-02-31"` gives 400; `src/lib/import/__tests__/parse-date-to-month.test.ts` (new) for the ranges; `tests/unit/photo-ring-color.test.mjs` for day 32.

**Verification.** (a) Tests. (b) Chapter Admin on staging uploads a made-up PALMS file with one impossible date: the preview names the row. Generating with `meetingDate` 2026-02-31 is refused. (c) None for the deck beyond the unchanged normal deck.

**Size:** M. **Dependencies:** F11-A. Touches the same file as F07 (`submit/route.ts`); merge F07 MR-1 first. **MR boundary:** one MR.
**Files touched.** EDIT `src/app/api/internal/bni-fetch/submit/route.ts`, `src/lib/import/report-types.ts`, `src/lib/import/validator.ts`, `src/lib/scoring/meeting-days.ts`, `src/app/api/ppt/auto-generate/cutoff.ts`, `src/lib/ppt/rules/photo-ring-color.mjs`; NEW and EDIT the tests above.

### 6.13 Task M10. Public R&T page: upload, swap numbers, download

**Why it matters.** The owner wants a PIN-protected page that opens after the 21:30 lock. The uploader presses "Upload your PPT"; the app swaps the 1-2-1s, Referrals and CEUs numbers from the locked report into the uploaded deck, lists the members it could not match, and offers "Download PPT". Every upload is logged. Decided 8 Oct: any holder of the chapter PIN may use it; the server must check the PIN; exact member name only.

**Two blockers, stated plainly.**
1. B11 (security) must land first: today the PIN gate is only in the browser. `PublicPinGate` hides content on the client; `verify-pin` compares the PIN in plain text, has no rate limit and issues nothing the server can check later (`src/app/api/public/[token]/verify-pin/route.ts:22-35`; `src/app/public/[token]/layout.tsx:23`). The PIN is plain text in `Chapter.settings.publicPin` and the Traffic Lights page prints it for sharing, so hashing it today would break that feature.
2. We have not seen the file people will upload. This spec assumes it is a deck made by this app (R&T member cards with name, three stat values and their labels). The first step is to get one real sample from the owner. If the sample is a different layout, the swap rules below change.

**Change, in three MRs.**
- M10-0 (this is the minimum B11 for the new routes): `verify-pin` compares with `crypto.timingSafeEqual`, limits to 5 wrong tries per IP and token per 10 minutes (an in-process map is enough for one instance; note that), and on success sets an httpOnly, SameSite=Lax, signed cookie `public_pin_ok_<chapterId>` (HMAC with the app secret, 12 hours). A shared helper `requirePublicPin(request, chapter)` returns 401 without it. The old cookie delete line is removed. The new M10 routes call the helper. Existing public pages are not re-protected in this task (B11 owns that); say so in the MR.
- M10-1 swap engine, in Python: NEW `ppt-service/rnt_swap.py` and an endpoint `POST /rnt-swap` taking the uploaded deck and a JSON of `{ exactMemberName: { oneToOnes, referrals, ceus } }`. For each slide find a name text whose full string equals one report name exactly (case and spacing as in the member list, no fuzzy match) and, on the same slide, the three stat text boxes (they carry the labels "1-2-1s", "Referrals", "CEUs" with the value in the same or a neighbouring box; use the label text to pair them and keep the run formatting by replacing run text only). Return the new deck plus `{ swapped: [names], notFound: [names in the deck with no report row], unchanged: [report names not in the deck], slidesSkipped: [index and reason] }`. A name that appears twice is listed in `duplicates` and not changed. Never write fonts or sizes; a longer number may shrink the font by the same rule the renderer uses.
- M10-2 app: NEW `src/app/public/[token]/rnt/page.tsx` (after PIN, only when `findEffectiveRtLock` exists for the next meeting, `src/lib/bni-automation/rt-lock.ts:89`; before that it says when it opens and why); NEW `POST /api/public/[token]/rnt/upload` (PIN helper, size cap 100 MB, checks it is a .pptx, builds the numbers from the locked report, calls `/rnt-swap`, stores the result for 24 hours, writes a log row with time, IP, file name and counts) and `GET .../rnt/download/[id]`. Result screen: counts swapped, the list of misses in plain text, one Download button, and the meeting date and lock time shown. The numbers use the locked report only: the same lookup the deck uses (`auto-generate/cutoff.ts`).

**Test first.**
- `src/app/api/public/[token]/verify-pin/__tests__/route.test.ts` (new): wrong PIN 401; sixth wrong try 429; right PIN sets a cookie that the helper accepts; a tampered cookie is refused.
- `ppt-service/tests/test_rnt_swap.py` (new): build a deck with `build_full_presentation` (3 R&T cards), swap with numbers for two names: the two cards change, the third is listed unchanged, a name in the deck with no row is in `notFound`, a duplicate name is in `duplicates`, and fonts are untouched.
- `src/app/api/public/[token]/rnt/upload/__tests__/route.test.ts` (new): no cookie 401; before the lock 409 with the opening time; a PDF renamed .pptx is refused with a specific message; a good file returns the lists; a log row is written.

**Verification.** (a) Tests; the log rows. (b) Role: a member holding only the chapter PIN, on staging with the copied lock row, uploads a deck made from staging; downloads; the owner's team checks three members' numbers against the locked report. (c) Developer opens the downloaded deck in PowerPoint: numbers changed, layout unchanged, a deliberately misspelled name listed in the misses.

**Size:** L (M10-0 S, M10-1 M, M10-2 M). **Dependencies:** a sample deck from the owner; B11 for the existing pages (not needed for the new routes after M10-0). Roadmap puts M10 in Phase 4. **MR boundary:** three MRs as above.
**Files touched.** EDIT `src/app/api/public/[token]/verify-pin/route.ts`; NEW `src/lib/public-pin.ts`; NEW `ppt-service/rnt_swap.py`; EDIT `ppt-service/app.py` (one route); NEW `src/app/public/[token]/rnt/page.tsx`; NEW `src/app/api/public/[token]/rnt/upload/route.ts`; NEW `src/app/api/public/[token]/rnt/download/[id]/route.ts`; EDIT `prisma/schema.prisma` and NEW migration (one table `RntUploadLog`); NEW tests above.

### 6.14 Items checked and not specified here

| ID | What it is | Why it is not in this document |
|---|---|---|
| F09 | Evolution page fixes | Not deck output: only the web page and its API read it (`evolution/page.tsx`, `scores/evolution/route.ts`). Stay on the Phase 1 roadmap as a page task |
| G01, G02, G03, G04, G05 | Traffic Lights page period, CEU link, rank on page 1, card total | Web page. The deck's Traffic Lights board uses `MonthlyScore` (`data-driven.ts:96-114`), so G04 (cards 90, total 85) may be the sponsor-score fault (F07); re-check it after F07 ships. G05 looks done: the generator takes the month from the chapter's meeting day (`rules-based.ts:390-405`), not across chapters; confirm with one test if the owner asks |
| Visitor import (roadmap Phase 1, item 3) | The submit route accepts only PALMS, SPONSOR, SLIPS_AUDIT while the worker sends VISITOR | The deck never reads the `Visitor` table; its visitor numbers come from the PALMS visitors column and the Welcome Visitors lists are typed in. It affects the Visitors page and the worker's failure count, not the deck |
| F03, F04, F05 | Status polling, worker profile writes, credential status | Platform and security, no deck output |
| F06 | TYFCB with a zero membership fee | Affects only new chapters ("Total Business Done" slide); Kronos has the fee (Rs 45,795). Roadmap Phase 4 (W9) |
| F12 | Check Mit Patel's Feb-Apr TYFCB of about Rs 76 lakh | A data check, no code. Run the read-only query for his rows in `RawActivityData` for Feb to Apr and compare with the BNI report; it affects the "Most TYFCB" champion |
| H02, H03, H05 to H13 | Profile form and review | Not deck code. They matter to the deck only as data (H01 gate in Phase 1 Task 15). H11 (photos missing after the import) and H12 (7 members to message) are owner and admin work |
| I01, I03 | Seating | Phase 3 W5-A to W5-D |
| J12 | Use production and older decks as the reference | A method, not code: use the 2026-07-14 and 2026-04-21 decks as the comparison in every developer walkthrough (c) |
| K05, K06, K10, K11, J01 to J10, J13, L01 to L03, L07 to L10, M01 to M05, M07, M08, N03, N04 | | Already in Phase 1, 2 or 3 |
| L05 | Joining year | In Phase 1 Task 9, blocked on one owner answer |
| N05 | | Specified above (6.6) |
| A07 | "PPT job storage is unavailable": disk and 8 GB limit | Platform task for the agents. Relevant here because it can be the real reason for "Presentation generation failed": N01-MIN's check step looks for it |
| O01, O02, B-items, C-items, D-items, E-items | Admin pages, security, roles, billing, onboarding | No deck output |
| Q01 to Q04 | National Anthem video, presentations for slides 49, 151, 152, pictures for 142 and 237, renewals names, Dr. Ronak Patel shows "Tbd" | Content or data from the owner and admins. Q01 is an input to 6.8. Q04 is a member merge (two records), W10 |


## 7. Findings that differ from the three phase plans

1. **Phase 1 leaves out roadmap Phase 1 items, and Phase 3 relies on them.** The roadmap's Phase 1 table lists F07, F08, F09, F10, G03, G04 and the Visitor import. The Phase 1 plan says "not in this plan" for them. Phase 3 section 3 then lists F07 and F08 as Phase 1 prerequisites for L07 and L09. F07, F08 and F10 are specified above. F09, G03, G04 and the Visitor import are not deck work (6.14).
2. **Phase 3 K04 fixes numbering in the wrong place.** It says `fetchSlideNumbering` and slide-health take a `copyOf` map. `fetchSlideNumbering` (`src/lib/ppt/slide-numbering.ts:86`) has no caller outside tests; Slide Manager reads `Chapter.lastDeckNumbering`, which is made from Python's `slide_keys`. `ppt-service/full_generation.py:225-228` cuts every key at the first `__`, so a clone `slide_x__clone_17` is counted as `slide_x`. Phase 3 K04's own check ("`slide_keys_per_position` shows the copies in their own positions") cannot pass until that line is fixed. K04-EARLY fixes it.
3. **Phase 3 K04 treats the repeated President slide as needing copies. It already follows its role.** The 13 President Announcement slides are separate DESIGNATION slides mapped to the same role, and the renderer also shares data inside `recurring_group: "president"` (`full_generation.py:101-125`). The real repeated-content gap in the catalog is Welcome Visitors (two hand-typed lists). Also: Phase 3 K04 MR-2 writes a `LayoutMigrationBatch`, a table that J01 creates, so K04 would depend on J01 for delete-all. K04-EARLY uses `archiveBatchId` on the rows and needs no new table.
4. **M06 is called Phase 1 work in Phase 3 section 12, but Phase 1 has no M06 task.** The order is probably already built (commit `9ee94300`, 6 Oct). Task 6.1 verifies it and adds the missing test.
5. **Phase 1 Task 2 B3 isolates every slide error everywhere.** Other callers of `build_full_presentation` (`ppt-service/app.py:117`, `1380`, the preview) and existing tests expect the errors to be raised. N01-MIN uses a flag `isolate_slides` that only `generate_full_deck` sets. B3 should do the same.
6. **The consolidated list says the fetch "never stores sponsors".** At `8f6669b7` the submit route has a SPONSOR branch that writes counts. What is confirmed is that it never recalculates scores (`submit/route.ts:187`). Whether the import also fails in parsing needs the production reads in F07.
7. **F08 also loses data, not only reads wrongly.** A PALMS upload overwrites `rawRowData` and `sponsorships` on the month's row (`processor.ts:420-470`), which removes `lifetimeSponsorships` (the Clubs slides) for that month. Found while reading; fixed in F08.
8. **Evolution (F09) is not in the deck.** Searching `src` and `ppt-service` finds the page and its API only.
9. **The N02 change needs the header button.** `PptDownloadHeaderButton` relies on the automatic download (`PptDownloadHeaderButton.tsx:128-134`). If the hook stops downloading and the button gets no link of its own, that button produces no file. Phase 1 Task 3 covers it; N02-MIN repeats it as a must-do. Separately, that header button is hidden for a Showrunner-only login (`PptDownloadHeaderButton.tsx` and its test at line 48), which sits oddly with the 8 Oct decision that the Showrunner has the same presentation permissions. Phase 2 T13 should decide.
10. **A dependency is not pinned.** `package.json:94` has `"xlsx": "^0.18.5"`, against the pin rule in `CLAUDE.md`. F08 does not change it. Pinning is a separate one-line change; upgrading SheetJS is not an ordinary `npm` upgrade (the project publishes newer builds outside the npm registry), so ask the owner before touching it.
11. **Phase 3 J05 needs one more exclusion.** If L13 adds the `names_list` template, J05's chapter-wide grouping must leave it alone, like sponsor, presenter and champions cards.

## 8. Questions for the owner (each has a default; work continues)

| Task | Question | Default |
|---|---|---|
| F07 | Who runs the four read-only SELECTs on production, and who saves a Sponsor Report page (View on screen) for the fixture? | Ask on 9 Oct morning. MR 1 does not wait |
| K04-EARLY | After reading the conversion dry run, convert the President, Title Sponsor, Gold Sponsor and Leadership Team groups to copies, or leave them (they already follow the role)? | Leave them. Convert Welcome Visitors only |
| L13 | Success Story "names only" means no photos? | Yes |
| N05 | Speaker rotation above 4 slots and stats above 4 are dropped silently today. Keep, or show them? | Keep, and log it |
| M10 | Please give one real file that people upload to the R&T page | Task waits |
| F08 / F11 | Pin or upgrade `xlsx`? | Pin only, later |

## 9. What I did not verify

- No production data was read. Every production claim is a hypothesis until the SELECTs in F02-MIN and F07 are run.
- The F08 row and column positions come from reading the three real BNI files as XML (header on row 7, gaps at columns 2, 7, 10, 13, 17). I could not run SheetJS here (no `node_modules`). The first F08 test proves the positions through the same call the app uses.
- I did not run any test. Every test named in this file is a plan.
- The real HTML of the BNI Sponsor Report was not available. The sponsor parser was only read against hand-made test HTML.
