# Seating and chapter loading: implementation and verification

Implemented on `fix/seating-recovery`, based on staging/`next` commit `c6e6066ee248e45ddab04c51c61b52d448b774c4`. The owner subsequently added incorrect chapter loading to this repair. The other seven requested BNI changes remain outside this branch. No database migration is required.

## Root causes and fixes

| Failure | Root cause | Implemented fix |
|---|---|---|
| Selected members disappear after saving | Client sent nested member objects; server expected IDs and stored null identities | Explicit flat assignment DTOs, strict validation and resolved responses |
| Empty positions cannot be assigned | Editor only updated existing assignment rows | Create assignments for empty positions; move or swap unlocked occupants |
| Locking removes occupants or prevents recovery | Role actions cleared identities; legacy person locks had no member | Retain occupants, validate current role holders, allow explicit lock recovery |
| Workbook rows disappear | Parser overwrote seat collisions; importer skipped repeated identities | Preserve source cells; preview every conflict; require explicit resolutions |
| Import adds false members and locks everyone | Importer created ACTIVE placeholders and locked all rows | Use existing genuine identities; exclude visitor/vacancy labels; retain explicit locks only |
| Shuffle omits active members | Available seats came from sparse saved assignments | Use the complete configured layout and genuine ACTIVE chapter roster; reject insufficient capacity |
| Member list is incomplete or out of order | Picker used one roster page and surname ordering | Fetch all pages and sort displayed full names |
| Concurrent actions lose work | Replacement/reset/publication lacked consistent version guards | Monotonic version checks and transactional validation; shared chapter lock for geometry and draft writes |
| `/kronos/seating` displays Kronos1 with no chapter selected | Unordered alias query matched both `kronos` and `test-kronos`; returned slug disagreed with URL | Exact slug/UUID resolution, matching URL/context/selector, explicit lookup errors |
| Chapter switches or session refreshes reload the wrong page state | Old requests could overwrite the new scope; next-auth recreates its update callback during polling | Cancel/ignore stale responses, gate page content, reset local state on chapter change, use session identity fields and the latest update callback through a ref |

Writer permission is enforced server side for save, create, reset, import, shuffle, publish and layout updates. Failed refreshes keep writes disabled until recovery succeeds. Reducing capacity cannot hide occupied current draft or published seats.

## Verification completed

- Seating suite: **330 passed, 0 failed, 0 skipped** across editor, hooks, parser, reconciliation, engine and API routes.
- `npm run lint -- --ignore-pattern '.superpowers/**'`: exit 0; repository has 418 warnings and no errors. The exclusion covers ignored local verification scripts. Focused changed-source lint also passes.
- `npx tsc --noEmit`: exit 0.
- `npm run build`: exit 0. Windows emitted an `EINVAL` warning copying a traced standalone route; the built application served the complete browser check. Linux build verification remains a CI check.
- Actual supplied XLSX: 109 numbered positions, 82 member occurrences, 7 nonmember labels and 20 blank positions. Preview exposes conflicts instead of omitting rows. After explicit fixture resolutions, import persisted 78 distinct members without automatic locks or new roster records.
- Authenticated Chromium against an isolated local copy of Kronos: import, reload, empty-position assignment, occupied swap, explicit head locks, shuffle, reload, publish and published read-only editor all passed. The picker showed all 89 genuine active members alphabetically. A locked-source move was blocked without changing data; unlocking and relocking persisted.
- Real PostgreSQL 16: two simultaneous creates returned 201/409 and produced one draft; two writes with the same version returned 200/409. Invalid identity rolled back the version and assignments. Stale reset returned 409. Published writes returned 403. Layout shrink returned 400 without changing geometry; simultaneous geometry/save returned 200/409. The roster stayed at 106 records.
- Actual Node/Python PPT job flow: admission 202 -> READY -> download 200. Downloaded PPT contained 89 member slides; XML checks confirmed every slide follows the published seat order.
- Chapter suite: **29 passed, 0 failed** across provider, selector, dashboard layout, resolver and GET route. Regression tests reproduce alias collision, stale/reversed responses, session switching, error recovery and next-auth's changing callback during unchanged session polling.
- Live read-only RCA on staging `c6e6066e`: `kronos` is Kronos and `test-kronos` is Kronos1. The existing OR query for `kronos` returned Kronos1, confirming the observed selector/seating mismatch independently of client caching.
- Authenticated Chromium against two isolated local chapters: exact lookups, stored-choice override, selector navigation, reload, browser back/forward, separate rosters, members and traffic-lights pages, a delayed previous-chapter response, failed lookup/retry and unknown slug all passed. A 35-second wait preserved the open seat editor through session polling without another chapter lookup. No browser page errors.

The full repository run reported 2,106 passed, 129 failed and 103 skipped. Failure names match the retained baseline, with no new failures. The full repository suite is not green. The final focused runs pass all 330 seating tests and 29 chapter tests, including the strengthened session-poll regression.

Local evidence is under ignored `.superpowers/seating-recovery/`: seating/browser/picker/database/PPT reports, `chapter-browser-report.json`, `chapter-baseline-comparison.json`, verification logs, screenshots and the downloaded deck. Fixtures and workbook identity mappings are excluded from the commit.

## Release and data restoration

1. Review and merge the seating branch into `next` using the existing staging pipeline. The earlier urgent PPT pipeline bypass does not authorize another bypass. `docs/AGENT_EXECUTION_GUIDE.md` says: “Do NOT merge your own MR directly. Wait for the user or CI to merge.”
2. Preserve the existing staging draft/layout/roster snapshot before restoration. The live audit found 65 draft rows without member identities; deploying code alone cannot reconstruct them.
3. In the import preview, select canonical existing members for aliases and spelling differences. Legacy `@seating.placeholder` identities are excluded from seating; their roster records and score/history remain unchanged.
4. Retain and explicitly lock Dhaiwat Shukla at seat 1 and Jigar Shah at seat 2, as confirmed by the owner. Confirm the remaining choices for Vivek Kachhadiya (8/20) and Abhishek Mandhania (11/23) in the preview. The local test used 8/11 only to verify the flow; those choices are not approved live placements.
5. Apply, reload, check explicit locks, shuffle and publish after reviewing the draft. Verify the deployed authenticated flow and download a staging PPT before claiming live recovery complete.
6. Verify `/kronos/seating` selects Kronos and `/test-kronos/seating` selects Kronos1. Switch between both through the appropriate chapter picker, reload and use browser history; verify each page's member roster and seat editor belong to the chapter in its URL.

No live code, seating, member records or publication was changed during this implementation.
