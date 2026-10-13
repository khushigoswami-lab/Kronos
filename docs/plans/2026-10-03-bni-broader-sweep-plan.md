# BNI broader defect sweep Implementation Plan

> **For agentic workers:** Use isolated workers, systematic debugging, TDD and verification. Read-only discovery and targeted synthetic probes were executed on2026-10-03; fixes and remaining full acceptance execute in the separate [parallel execution chat](2026-10-03-bni-parallel-execution-and-handoff.md).

**Goal:** Find reproducible defects beyond B01–B19 without damaging real chapter/profile/payment data or delaying independent ready fixes.

**Architecture:** Inventory first, read-only source/live inspection second, isolated actor/route/page/data-flow tests third. Deduplicate findings and assign bounded fixes; repeat affected checks after each release and the full coverage pass at campaign end.

**Tech Stack:** Existing Vitest/Node/pytest and isolated Playwright/Postgres, native HTTP/SSH, no MCPs.

**Spec:** Owner asks whether a proper sweep is warranted. Recommendation: yes, because known gaps span authorization, cache, payments and data retention; another visible-page-only check would miss shared API paths.

## Execution status, 3 October 2026

Parallel source review plus bounded actual-handler/script mocks is complete and independently reviewed. [Findings/RCA/tests](../audits/2026-10-03-bni-sweep-findings.md) records23 accepted defects:12 additional and11 instances of existing B/P requirements. [Merged coverage](../audits/2026-10-03-bni-sweep-coverage.csv) covers158 API and60 page files with zero inventory gaps; some rows are source-marker screening, not full behavioral review. The initial sweep did not modify app/source/live data. No MCPs were used.

Stage2 is **partial**: selected mocks/unit tests passed and faults reproduced. The complete actor/verb/browser matrix, real Postgres races/constraints, backup+media restore, real generated deck/playback, provider sandbox/card and shared-cache tests remain explicitly held. Stage3 fixes are **not executed**. Do not reread all unchanged source in the new chat; refresh the serving SHA and prioritize the recorded regressions/remaining evidence.

## Global constraints

- The initial sweep reads source/configuration and sanitized responses. No production roster resets, member/profile writes, destructive probes, charges, mail, imports, shuffle or publishing.
- Mutation/security/concurrency tests use disposable DB, volumes, provider/mail fakes and synthetic chapters. Do not load real private profile dumps into normal test fixtures.
- Publicly accessible profile data follows publishing/OTP policy; public source folder location alone does not authorize full profile access.
- Capture actual failure and expected contract before naming a new bug. Missing fixture, expired test account, disabled unfinished module or stale generated Prisma client is not automatically an application defect.
- Preserve profile data according to [P01–P18](2026-10-03-bni-profile-data-preservation-plan.md); do not run cleanup to make a smoke check pass.

## 1. Coverage baseline and inventory

Audited source `.worktrees/seating-recovery@b5d5571e` contains **158 API route files and 60 page files**. The existing109-route appendix covers92 chapter-specific +14PPT +3master-layout handlers; **49 API files remain outside that appendix** and need review too. Counts are source files, not unique URLs, verbs or existing passing tests.

The companion [route/page inventory](2026-10-03-bni-sweep-route-page-inventory.csv) lists all218 source files, route templates, exported methods, policy family, scenario family and existing-or-planned test locations. Existing tests are candidates until their actual handler imports/verb coverage are checked. Regenerate at execution start and add every newly created route/page.

| API family | Baseline files | Additional review focus |
|---|---:|---|
| chapters |93|Chapter list/create plus chapter-specific APIs; own/granted context and no default selection.|
| ppt / master-layout |14 /3|Legacy410 migration, preview/job/download ownership, internal renderer boundary.|
| public / profile |19 /3|Tokens, minimal published output, OTP/grant, uploads, legacy submit and payment onboarding.|
| me / auth / users |3 /1 /2|Live active actor, grants, switch/self-grant, sessions and scoped user administration.|
| admin / modules / scoring-rules |4 /4 /1|Super Admin/global policy, safe catalog reads and authorized writes.|
| presentations / uploads |3 /2|Presentation/slide/asset ownership, public/private file policy and path resolution.|
| internal |4|Service credentials, scheduled jobs, replay/rate controls and no anonymous/browser privilege shortcut.|
| fonts / health |1 /1|Intended public metadata only; no secret/configuration/database disclosure.|

## 2. Stages, stop conditions and deliverables

### Stage1 — Bounded source/read-only discovery

- [x] Generate inventory from audited source; record exported verbs, dynamic identifiers and caller families. Revalidate new routes at execution.
- [x] Screen every private route's source/guard markers, including the49 omitted API files; perform domain-specific lookup/caller review and concrete probes as ledger states. Full actor/verb behavioral proof remains Stage2.
- [x] Inspect page redirects/query state, public/legacy profile writers, cleanup/cascade paths, provider activation/renewal and background tasks. Browser behavior is an explicit hold.
- [x] Check fresh live health/version and safe public/protected HEAD behavior. No authenticated chapter navigation or private data download was performed; sanitized status/count observations suffice.
- [x] Create accepted finding records with source/reproduction, actor/chapter, expected/actual and baseline; deduplicate into existing B/P cases and additional SW records.

Stop live probing after a data disclosure/payment/state mutation risk is established; reproduce further only in isolation. An inability to authenticate a test account is an evidence hold, not authorization to use arbitrary member credentials.

### Stage2 — Isolated fixtures and tests

Create `tests/bni-sweep-api.spec.ts`, `tests/bni-sweep-pages.spec.ts`, `tests/bni-sweep-flows.spec.ts`; route-local handler tests use existing verified locations or the CSV's proposed `__tests__/sweep-contract.test.ts`. Extend affected Node/pytest tests rather than mirror implementations.

Use A/B synthetic chapters with Admin, VP, Showrunner, LT, inactive/revoked session and Super Admin. Include active/expired/none/reference entitlements, OTP ON/OFF, approved/pending/rejected/draft profiles and photo/video/layout fixtures. Large rosters0/1/89/200/201 test pagination and empty states. No fake live billing/profile actors.

Enable the dedicated `playwright.bni-fixes.config.ts` from the matrix. `BNI_FIXES_BASE_URL` must be an isolated instance; provider/email calls are blocked except an explicitly verified sandbox suite. Every worktree gets independent DB/volume/output/port context.

### Stage3 — Fix and regression

Deduplicate before implementation. Fix confirmed P0/P1 defects within the covered existing workflows through the main plan's same RCA/TDD/review/release gates; record unrelated P2/P3 or new feature choices for a later wave. A finding involving a shared file joins its registered owner/lease; it does not create another simultaneous writer.

Repeat the affected S families and profile manifest after each candidate. At campaign end, run all applicable routes/verbs, page/role mappings, critical flows and storage/provider/renderer boundaries. Record legitimate denials, redirects and disabled pages; do not mark every non200 as a bug.

## 3. Eighteen sweep families

These are parameterized scenario families, not18 confirmed new bugs or18 existing green tests.

| ID | Scope / inputs | Required assertions and test layer |
|---|---|---|
| S01 | All private API verbs; anonymous, own/foreign Admin/LT/Showrunner, explicit/no-context Super Admin | Correct401/403/404/400/own success; zero forbidden Prisma/service mutation. Route-local tests and isolated HTTP. Legacy retired endpoints410. |
| S02 | Every nested member/profile/layout/slide/job/order/presentation/upload ID, including mixed A outer/B inner | Ownership constrained at query; foreign/nonexistent404; response never contains B data/bytes. |
| S03 | Same-browser logout/login, Super Admin A→B, slow A response, multiple tabs | Actor/chapter cache/storage cannot leak stale data; pending requests cannot populate wrong chapter. Browser test. |
| S04 | Inactive/revoked account, old JWT, designation/allowedPages/policy change | Live policy enforced; correct password cannot reactivate revoked account; page visibility agrees with action guard. |
| S05 | All 60 page-file route templates under applicable actor/entitlement combinations; direct navigation/reload/back/links | Documented page or intentional denial/redirect; no unexplained404/500, wrong chapter, hydration loop or blank indefinite loading. Parameterized browser inventory. |
| S06 | Chapter settings/theme/layout/roles changes from two requests | Owned key updates survive; version/transaction protects conflicting changes; Save/Apply distinction persists. Disposable API/DB tests. |
| S07 | Every public/Admin/legacy profile writer, repeated save/submit/approve/reject | Reuse P01–P18; all accepted data/history/files survive. Verify handler use of shared preservation service. |
| S08 | Member list pagination, seating import/locks/shuffle, empty/large rosters, duplicate/foreign rows | Full eligible roster; no guessed/created identity, implicit locks, roster/profile deletion or skipped silent errors; version conflicts explicit. |
| S09 | Actual PPT job with optional missing/corrupt assets, video/photos, failed renderer and repeat download | Clear terminal job states/errors; legitimate optional fallback; READY/download same chapter; embedded media decodes/autoplay; profile bytes unchanged. Python/job/browser layers. |
| S10 | Preset/CUSTOM/override/current/draft preview and linked editing | Actual renderer/export source parity; validated unsaved preview writes nothing; only Admin's box/fit applied. |
| S11 | Tied champions, zero categories, long names, missing photos, configured page caps/display modes | Full readable achievements/pages; no truncation or numbering drift; warnings persist. Node/generator/Python/deck assertions. |
| S12 | Past/current/projected in all dashboard/public/PPT/report consumers; Jan/year rollover/missing imports | Calendar window/label/default/query and chapter data agree; missing month is partial/empty rather than mislabeled previous period. |
| S13 | First/signup and addon purchases in Oct/Nov; renewal/seat upgrades; per-member versus service; vouchers; last day/leap/midnight | First/later quotes prorate configured full six-month costs by actual remaining days; Nov1 is151/182, never flat5/6 or a new six-month period. Server controls integer amount/date/policy; setup500000 paise unchanged; no arbitrary free activation. Unit/API/Postgres. |
| S14 | Card/UPI provider methods, failed→succeeded, browser closed, tampering, duplicate/late webhook, quota races | Bound/idempotent settlement; no double grant/charge or lost paid audit. Isolated fakes, real Postgres, verified sandbox then operator-only live acceptance. |
| S15 | Internal cron/import/payment reconciliation routes and worker retry; wrong/missing service secret | No browser/anonymous task execution; retries scoped/idempotent; stopped/revoked chapter not inadvertently enabled; no credential/password logging. |
| S16 | Upload roots, MIME/magic bytes, traversal/symlink, SVG/text content, source URL, size limits | Files stored/served under intended ownership/publishing; no arbitrary filesystem/provider fetch or executable user content; validation errors preserve form/file history. Isolated tests only. |
| S17 | Additive migrations, old/new overlap, release lock, catalog seed ordering, image rollback/backup failure | Same mounts/data; stale deploy cannot overwrite accepted release; DB+file restore verified; unsafe reset/destructive command unreachable. Deployment shell/integration harness + preservation. |
| S18 | Large/multiple chapter pages, mobile editor/form, slow/error network and rapid selection | Complete lists/readable controls, recoverable errors, bounded requests/no loops, correct selected chapter. Record query counts and five-repeat timings; identify N+1/duplicate calls. No invented universal latency SLA. |

## 4. Finding format and priorities

Create execution-time `docs/audits/2026-10-03-bni-sweep-findings.md` with one row per reproducible issue:

`SW-ID | linked B/P or new B-ID | severity | route/file:line | actor/chapter/fixture | expected | actual | reproduction command/test | evidence path | proposed correction | owner/lease | status | release receipt`.

- **P0:** real cross-chapter/private data exposure, unverified payment/access activation, deletion/overwrite of protected data, secrets or destructive deployment behavior. Block affected live activation; isolated unrelated work continues.
- **P1:** core profile/seating/PPT/purchase operation unavailable or incorrect, lost saves, wrong amounts/periods, wrong chapter state or incomplete roster. Fix within the campaign's existing workflow scope.
- **P2:** secondary functional/UI defect with a usable workaround. Record for a follow-up wave unless necessary to accept a listed requirement.
- **P3:** polish/performance hypothesis without reproduced correctness impact. Measure/document; do not expand architecture on speculation.

Existing known gaps remain B01–B19/P01–P18. B20/B21 now identify the owner's new default-role and bulk-linking requirements; audit defects retain SW01–SW23. Review suspicion alone is not a confirmed finding. The additional12 accepted defects have finite planned owners; rejected RSVP/negative-take/bootstrap claims and unproven shared-cache impact are not counted.

## 5. Commands and evidence

After test files/fixtures exist:

```powershell
npx playwright test --config playwright.bni-fixes.config.ts tests/bni-sweep-api.spec.ts --project=chromium
npx playwright test --config playwright.bni-fixes.config.ts tests/bni-sweep-pages.spec.ts tests/bni-sweep-flows.spec.ts --project=chromium
```

Run each handler's listed Vitest test and affected pytest/Node groups. Chrome/Firefox selection/form coverage applies where browser behavior matters; avoid repeating all DB/provider flows solely for a second browser.

Expand the current [coverage ledger](../audits/2026-10-03-bni-sweep-coverage.csv) into `file→verb→actor/action cases→test ID→actual result` during isolated acceptance; page execution records concrete fixture URLs and expected redirects/entitlements. Attach sanitized errors/trace IDs, not profile bodies or provider secrets. Record untested/external evidence separately. Actual2026-10-03 checks are in the findings report; proposed remaining/fix tests have not been executed.

## 6. Completion

Every inventoried route/verb/page has a reviewed policy and applicable result or explicit evidence hold. Known fixes pass affected and whole-campaign flows; no unexplained profile loss, cross-chapter access, payment amount/activation divergence or unusable core flow remains. The deferred backlog is finite and prioritized. “No new bugs” may be stated only as the result of the covered checks, never as a guarantee that the application has no undiscovered defects.
