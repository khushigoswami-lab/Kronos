# BNI fixes: exact changes and TDD implementation matrix

**Date:** 2026-10-03, Asia/Calcutta. **State:** implementation specification; proposed tests below have not been executed by this documentation pass.

**Goal:** Complete the original19 requirements and new B20/B21 extensions with durable fixes, focused regression tests, and separate evidence of deployment and the actual user flow.

**Architecture:** Keep the existing Next.js/React, React Query, Prisma/Postgres and Python PPT service. Centralize chapter authorization, checkout quoting/settlement and effective-layout resolution where the current flows disagree. Retain the existing seating implementation and reviewed profile/media work.

**Authority:** The owner authorized parallel work and delivery through review, merge, deployment and live verification. Use native commands, GitLab REST and SSH; no MCPs. This matrix updates the plan and does not implement application changes.

Related RCA documents:

- [Master RCA and delivery plan](2026-10-02-bni-permanent-fixes-rca-and-plan.md).
- [Isolation, billing, layouts and Showrunner RCA](2026-10-02-bni-isolation-billing-and-showrunner-rca.md).
- [Seating recovery and workbook reconciliation](2026-10-02-seating-recovery.md).
- [Private API route/test inventory](2026-10-03-bni-api-isolation-test-inventory.md):109 existing route files with verbs and existing/new test locations; source markers are candidates for review, not passing authorization proof.
- [Parallel execution and fresh-chat handoff](2026-10-03-bni-parallel-execution-and-handoff.md): exact delivery packets, interface/quote endpoint amendments, leases and release ownership.
- [Mandatory profile preservation](2026-10-03-bni-profile-data-preservation-plan.md): append-only history, retained draft heads, legacy-writer bridge and verified DB/file recovery; these requirements apply to every item below.
- [Broader sweep](2026-10-03-bni-broader-sweep-plan.md):158 baseline API route files and60 page files, with isolated tests and finite finding triage.
- [Default roles and bulk slide linking](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md): B20/B21,38 additional named scenarios and exact schema/API/UI/lease contracts. V1 copies all current Kronos roles; only future chapters consume later published defaults.
- [Executed broader-sweep findings](../audits/2026-10-03-bni-sweep-findings.md):23 accepted records,12 additional defects and11 known-requirement instances, with source/mock/live evidence and remaining acceptance holds.

## 1. Counts and what is already delivered

The original ledger below contains **19 tracked requirements**, including overlapping repairs in the same feature. Two new owner requests are B20/B21, bringing the business requirement total to **21**; their detailed tests are in the linked extension plan. These counts are not independent deployments or confirmed sweep-bug counts.

| Delivery category | Count | IDs | What the count means |
|---|---:|---|---|
| Permanent source components already deployed | 2 | B01, part of B02 | Seating code and dashboard chapter resolution are in MR308. Seating data restoration and public URL resolution remain open. |
| Live operational hotfix/recovery | 2 | B03, B07 | Runtime LT20 image swap and stored-layout PPT/video recovery work; their remaining source changes still need integration/release. |
| Requested capability already exists, with repairs needed | 1 | B19 | Later module purchase is available in Billing. Paid activation, eligibility and renewal handling are not fully verified. |
| Other tracked requirements still open | 14 | B04–B06, B08–B18 | RCA and implementation/test scope are recorded below. Some underlying components already exist; these requests are not closed. |
| Fully closed against all remaining acceptance criteria | 0 | — | Each broad requirement still has an outstanding implementation, data, release or acceptance step. This does not undo delivered components. |

Two RCA documents were already written and updated. This matrix supplies exact source/test paths and **118 named test scenarios across the original19 entries**. The B20/B21 extension adds38, making156 business scenarios across21 requirements. Some scenarios expand into several parameterized cases. The owner resolved B19 on 2026-10-03: actual-day proration within fixed Apr–Sep / Oct–Mar tenures. These are specifications, **not passing test results**; the later sweep's actual checks and limitations are recorded separately.

### Evidence and source baseline

- A fresh read-only health check during this revision returned `status: ok`, version `4140c98a` at `https://bni.letsdoitsmartly.com/api/health`.
- Source mapping uses `.worktrees/seating-recovery`, commit `b5d5571e`, the source ancestry of deployed MR308/`4140c98a`. The dirty root checkout is not assumed to represent live source.
- B02/B03 reviewed source is in `.worktrees/profile-lt20`, commit `3330a3e8`, Draft MR309. It has not been merged/deployed.
- B07/B08 contain useful uncommitted tests/changes in `.worktrees/weekly-member-media`. These are parked work, not live fixes.
- Read-only commercial/browser receipts are under `.worktrees/seating-recovery/.superpowers/seating-recovery/bni-commercial-audit/`. They distinguish page availability, saved configuration and provider payment evidence.
- No new application change, account, order, charge, migration, import, shuffle, publish, merge or deployment occurred in this documentation pass.

## 2. TDD method and fixtures

For a new defect or behavior: add one focused assertion, run it against the unchanged release base, confirm it fails for the stated defect, implement the smallest correction, rerun, then refactor and run the affected regression group. A missing database, SessionProvider, fixture, import or dependency is a test setup failure and does not establish the defect.

For already delivered seating behavior, retain existing regression coverage. For reviewed/parked work, introduce its test delta on the release base before reusing the source patch. Preserve existing worktrees and dirty work. Do not manufacture a failing test by breaking working production behavior.

### Shared synthetic fixtures

| Fixture | Exact purpose |
|---|---|
| Chapters A/B | Distinct IDs, slugs, public tokens, members, layouts, drafts, uploads and score histories. Never substitute real member records for isolation tests. |
| Actors | Anonymous; active A Admin; active A VP/LT; active A Showrunner; inactive A user with an old session; Super Admin with an explicit A/B selection. |
| Public identity | Case-sensitive opaque token owned by A; A/B member IDs; separate genuine `kronos1` and `test-kronos` rows to expose alias collisions. |
| Pricing | TL ₹72 × 100 = ₹7,200; PPT ₹150 × 100 = ₹15,000; optional setup ₹5,000 once. Use integer paise throughout. Monetary examples are before any separately configured tax; fixtures set no added tax. |
| Vouchers | ALL_ELIGIBLE final-price ₹1; SELECTED TL final-price ₹1; percent/flat/formula; no expiry; future/expired; global and per-chapter quotas. Setup is never eligible. |
| Time | Freeze October 2026 in the chapter's existing meeting/timezone policy; separately exercise January/year boundaries. Do not infer the current month from the latest imported score. |
| Weekly media | Synthetic approved JPEGs and a decodable H.264 MP4; distinct pending media; missing/corrupt asset. No real upload deletion in automated checks. |
| Layouts | Applied L-A, saved but unapplied L-B, built-in preset, per-slide override and Admin media region `{x:6,y:4,w:6,h:1.8}` in inches. |
| Payment | Persisted server quote/order, signed provider success/failure payloads and mismatched bindings. Real disposable Postgres for races; sandbox credentials for gateway integration only. |

### Environments and commands

Paths in the issue sections are repository-relative. **Existing** means on the audited deployed ancestry; **adopt** means from the named reviewed/parked worktree; **new** means create during implementation.

- Vitest: `npx vitest run <listed-test-paths>` from an isolated implementation worktree.
- Node fixture tests: `npm run test:node`, or `node --test <listed-.test.mjs-path>` for a focused case.
- Renderer: `python -m pytest <listed-ppt-service/tests-paths> -q` in the existing compatible Python/Linux renderer environment.
- UI/API browser checks: `npx playwright test <listed-tests-path> --config=playwright.bni-fixes.config.ts --project=chromium`, then the same affected cases with `--project=firefox`.
- **New planned config:** `playwright.bni-fixes.config.ts`, with `BNI_FIXES_BASE_URL` required and limited to an isolated test instance. Seed disposable fixtures and refuse the live host for mutating tests. The current default Playwright `PROD_TEST` switch is unsuitable for these write scenarios.
- PostgreSQL integration: supply `DATABASE_URL` for a dedicated disposable database, create the current schema and fixture rows, then run the named integration file. Refuse the known production connection/host. Pure unit/API-mock tests do not prove transaction safety.
- Vitest/API/Postgres fixtures replace the Zoho adapter and OTP mail sender before loading routes. Block unexpected outbound provider/email HTTP calls so a missing mock fails the test instead of contacting live services. Sandbox browser tests require `ZOHO_PAYMENTS_ENV=sandbox`, documented provider origins and a verified sandbox merchant account/namespace/credentials; hostname alone is insufficient if the provider shares a host between environments.
- Required app checks after relevant focused checks: `npm run lint`, `npx tsc --noEmit`, `npm run build`, and existing release checks. Compare any known baseline failures by name; do not describe a focused green run as an entirely green suite.

Automated tests must not charge a live card, email a real OTP, mutate the live chapter or publish a real seating arrangement. Live acceptance follows deployment under the existing authorization, with precise issue receipts and controlled fixtures/owner data.

## 3. Shared implementation contracts and ownership

These are planned interfaces; files marked new do not already exist.

| Shared contract | Exact owner/files | Required behavior |
|---|---|---|
| Chapter/action authorization | Isolation owner; existing `src/lib/chapter-api-access.ts`, new `src/lib/authorization/chapter-action.ts` | `authorizeChapterAction(session, chapterId, capability)` returns an active authorized context. Missing session 401; wrong top-level chapter 403; foreign nested resource 404; missing explicit chapter for chapter-specific Super Admin action 400. Validate live user/grants, not just an old JWT. |
| Checkout quote | Commerce owner; new `src/lib/billing/checkout-quote.ts` | `quoteChapterPurchase(input)` loads actor/chapter, catalog, selected lines, voucher, service eligibility and periods; returns immutable versioned line allocations in paise. Client amounts/code-name rules cannot determine the charge. |
| Settlement | Commerce owner; new `src/lib/billing/settle-checkout.ts` | `settleCheckout(input)` uses persisted quote/provider facts, exact payment binding and a transaction. Redirect, signed webhook and reconciliation call the same idempotent service. No client module override or bypass. |
| Effective presentation source | Presentation owner; existing `src/lib/ppt/chapter-layout-injection.ts`, `resolve-effective-layout.ts` | One shared resolver handles chapter selection/preset/applied snapshot/per-slide override, approved data and assets for both preview and export. Draft preview is explicit and does not apply the draft. |
| Profile OTP policy | Profile owner; new `src/lib/profile-otp-policy.ts`, existing `src/lib/otp.ts` | Persist chapter policy and enforce a signed, expiring chapter/member-bound grant on protected reads/mutations. Explicit ON takes precedence over every old global bypass. |

One writer owns each shared file at integration. Workstreams may develop against these contracts concurrently; one release coordinator sequences live replacements and verifies compatible app/PPT-service versions. A ready independent fix can release without waiting for an unrelated decision.

## B01 — Seating: preserve deployed repairs and restore the draft

**RCA/status:** Selection/save DTO mismatch, partial roster loading, unreliable swaps/locks and unsafe import were repaired in MR308. The live draft still has 65 empty rows; code delivery did not restore its members. The current workbook has unresolved names and duplicates. Do not invent identities or seat assignments.

**Source locations:** `src/lib/seating/api-contract.ts`, `seat-editor-logic.ts`, `import-reconciliation.ts`, `randomize.ts`, `seat-layout.ts`, `member-eligibility.ts`; `src/hooks/useSeating.ts`; `src/components/seating/SeatEditor.tsx`, `ImportCsvDialog.tsx`; `src/app/api/chapters/[chapterId]/seating/import-csv/route.ts`, `[orderId]/randomize/route.ts`, `[orderId]/publish/route.ts`.

**Required change:** Reuse deployed code. Resolve each uncertain workbook name to an existing eligible chapter member, preview with the current draft version, and restore only the reviewed mappings. Preserve Dhaiwat at 1 and Jigar at 2. `VISITOR`, `Vacant Category`, placeholder identities and blanks produce no assignments/reservations; do not renumber real source seats. Import creates no new members and no implicit locks. Shuffle includes the complete active eligible roster.

**Tests — existing:** `src/lib/seating/__tests__/save-contract-regression.test.ts`, `seat-editor-logic.test.ts`, `import-reconciliation.test.ts`, `randomize.test.ts`, `parse-sitting-arrangement.test.ts`; `src/components/seating/__tests__/SeatEditor.test.tsx`, `ImportCsvDialog.test.tsx`, `seating-members-only.test.tsx`; `src/app/api/chapters/[chapterId]/seating/import-csv/__tests__/route.test.ts`, `[orderId]/randomize/__tests__/route.test.ts`, `[orderId]/publish/__tests__/route.test.ts`, `__tests__/seating-save-safety.test.ts`, `seating-published-readonly.test.ts`.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B01-T01 | Select an unassigned A member into an empty draft seat | Flat memberId persists on that seat; reload retains it; no placeholder member is created. |
| B01-T02 | Choose a member in another unlocked occupied seat / empty seat | Occupied seats swap once; empty destination moves the member and clears the old seat; no duplicate assignment remains. |
| B01-T03 | Either affected seat/person/role is explicitly locked | Reject the move without changing either assignment; a reload retains the lock. |
| B01-T04 | Import fixture with blanks, VISITOR, Vacant Category and non-contiguous source numbers | No assignments or reservations for excluded positions; real numbers are retained; no renumbering or automatic person locks. |
| B01-T05 | Duplicate names, unmatched names, uncertain matches and foreign member IDs | Preview lists every unresolved row; confirmation cannot silently pick/create a member; foreign IDs fail; chapter roster remains unchanged. |
| B01-T06 | Two users preview/save against the same draft version | First valid save succeeds; stale second save gets 409 and cannot overwrite it; published orders remain read-only. |
| B01-T07 | Shuffle with active roster larger than assigned draft, explicit locks and placeholders | Eligible unassigned members participate; locked identities stay; no duplicate/foreign/placeholder members; import alone adds no locks. |
| B01-T08 | Paginated roster beyond the first page, mixed-case displayed names | Complete picker is sorted by full display name; clicking every tested seat works; save response remains DTO-compatible. |

**Focused command:** `npx vitest run src/lib/seating/__tests__ src/components/seating/__tests__ src/app/api/chapters/[chapterId]/seating` plus the existing workbook fixture Node checks.

**Data gate/live completion:** Current input is `C:\Users\Administrator\Downloads\Sitting_Arragement LT19 Sept -26 updated 88 count (2).xlsx`, SHA256 `d16bc712231da1d13f3a2f75cf2cdca0c95cedd185a83a89ec1000edde321750`. Its unresolved identity labels/seat numbers are Myra9, ABHISEK MANDHANIA11, KINNARI28, ARPI MAHESWARI36, DOLLY52, HEMANGI63, DIYA64, KRUNAL MACHCHAR74, MEHUL DHAMELYA79, BINNY80 and YASHPAL CHOVATIYA82. These labels require existing-member matches, not new member creation. Resolve remaining duplicate assignments, retaining the approved seats1/2, and record before-state/import preview/counts. The earlier Vivek/Abhisek duplicate report refers to an older workbook and is not authority to discard current rows. Restore the reviewed draft and verify save/reload, locks, full-roster shuffle and the intended published/PPT arrangement. Do not mark data restored from code-test results alone.

## B02 — Exact public chapter URL resolution

**RCA/status:** Dashboard resolution is fixed. `public-token.ts` still uses an unordered OR with aliases; `/profile/kronos` can resolve to Kronos1. Reviewed correction exists in MR309.

**Modify:** `src/lib/public-token.ts`; `src/app/profile/[token]/page.tsx`, `[memberId]/page.tsx`; public profile, scores and member route callers. Adopt the narrow MR309 delta onto current release ancestry.

**Contract:** Exact normalized slug first; exact case-sensitive opaque token second; narrow historical alias only if no real chapter owns that slug. Return canonical chapter identity/slug to all callers. Unknown input has no reference/first-active fallback.

**Tests:** extend existing `src/lib/public-token.test.ts`; new `src/app/profile/[token]/page.test.tsx`, `src/app/profile/[token]/[memberId]/page.test.tsx`.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B02-T01 | `kronos` while a broad lookup fixture would return clone first | Resolve actual Kronos by slug, independent of row insertion/query order. |
| B02-T02 | `test-kronos`; genuine real `kronos1` row | Each exact slug resolves its own chapter; real kronos1 is never replaced by a historical alias. |
| B02-T03 | Exact opaque token with period query, then altered token case | Exact token resolves its owner/canonical URL and preserves valid period query; altered case fails unless independently registered. |
| B02-T04 | Historic alias with no real owner, then unrelated/unknown slug | Only the explicitly supported alias redirects; unknown returns 404/null, never clone/default chapter. |
| B02-T05 | Public A token plus B member ID; repeat same browser with A/B URL | Nested mismatch returns 404; chapter heading/member data/logo all use canonical A/B independently and do not carry over. |

**Focused command:** `npx vitest run src/lib/public-token.test.ts src/app/profile/[token]/page.test.tsx src/app/profile/[token]/[memberId]/page.test.tsx`.

**Live completion:** Open canonical slug and token URLs for both chapters after deployment; verify canonical identity and no clone fallback on every public caller. MR309 CI success alone does not close this issue.

## B03 — Permanent LT20 profile logo

**RCA/status:** The live image was swapped inside the container. Container replacement can lose it; profile routing can also choose the wrong chapter. Reviewed durable asset/scoped branding exists in MR309.

**Modify/adopt:** `public/images/kronos-lt20.jpeg`, `src/lib/chapter-public-logo.ts`, `src/app/profile/[token]/page.tsx`, `src/app/profile/[token]/[memberId]/page.tsx`. Use the resolver's canonical returned slug.

**Contract:** Kronos/test-kronos profile forms use the supplied LT20 JPEG. Other chapters, including a genuine kronos1, retain their configured chapter logo. Profile branding does not change every public page's logo rule.

**Tests:** extend existing `src/lib/__tests__/chapter-public-logo.test.ts`, `src/components/public/__tests__/PublicBranding.test.tsx`; adopt `src/lib/__tests__/chapter-profile-logo.test.ts` from profile-lt20. Reuse B02 page-level tests.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B03-T01 | Canonical Kronos/test-kronos form, via slug and opaque token | Left logo URL is `/images/kronos-lt20.jpeg`; right branding remains as configured; canonical identity controls the choice. |
| B03-T02 | Unrelated chapter and real kronos1 | Their configured asset is used; LT20 override does not leak to them. |
| B03-T03 | New build/container and fresh browser reload | Bundled JPEG bytes match the supplied file; asset returns 200 with image content; both form entry points visibly show LT20 after replacement. |

**Focused command:** `npx vitest run src/lib/__tests__/chapter-public-logo.test.ts src/lib/__tests__/chapter-profile-logo.test.ts src/components/public/__tests__/PublicBranding.test.tsx`.

**Live completion:** Preserve the current verified runtime logo through transitional releases. Deploy the source asset and inspect both profile pages with a fresh cache, then verify the image from the replacement container. No artificial pixel unit test is needed for a file swap.

## B04 — Voucher module/chapter selection crash

**RCA/status:** The reproduced failure is React error185/update loop, not a captured HTTP404. Parent row onClick and Checkbox onCheckedChange both invert state; Radix's hidden form input bubbles a click and retriggers the row toggle. Chapter selection has the same pattern.

**Modify:** `src/app/admin/vouchers/page.tsx` module rows around1453–1465 and chapter rows around1512–1523. Retain `src/components/ui/checkbox.tsx`; fix the consuming row's event ownership.

**Contract:** One controlled `onCheckedChange(nextBoolean)` assigns state. Use an associated label for the clickable text. Remove the outer row's independent toggle. Selection remains mounted and submits the actual selected scope.

**Tests — new:** `src/app/admin/vouchers/page.test.tsx`, `tests/voucher-selection.spec.ts`. Use the real Radix Checkbox inside a form; mocking Checkbox would hide the reproduced cause.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B04-T01 | Click module checkbox, then click again | Each interaction changes state once; selects then clears; no React185, error boundary or repeated update. |
| B04-T02 | Click module label; keyboard Space on focused checkbox | Same single transition and accessible checked state; no parent/hidden-input feedback cycle. |
| B04-T03 | Repeat checkbox, label and keyboard cases for chapter rows | Scope state updates once for each action; no chapter-row crash. |
| B04-T04 | Select multiple scopes, save, reopen; validation error | Selections persist accurately; API error appears inline; editor remains usable. Capture any actual404 separately if it recurs. |

**Focused commands:** `npx vitest run src/app/admin/vouchers/page.test.tsx`; isolated Chromium/Firefox runs of `tests/voucher-selection.spec.ts` using the config above.

**Live completion:** Create/edit an authorized voucher and toggle module/chapter controls without the crash; verify the intended saved rule. Coordinate shared UI ownership with B14.

## B05 — Red object at the weekly presentation start

**RCA/status:** Earlier deck `artifacts/weekly-media-rca/Kronos1-working.pptx` has an empty red `C8102E` rectangle on first member slide57 at `{x:0.5,y:6.2,w:12.333,h:0.6}`. The deployed generic path renders chrome after dynamic content; the parked linked-weekly path already puts chrome first. Weekly title slide56 has no such rectangle. The reported card's exact identity still needs matching; the MP4-as-image generation failure is a separate defect.

**Modify after identification:** `ppt-service/slide_templates.py` builder/render_chrome order around184–203; `ppt-service/templates_weekly.py` linked weekly builder; the identified layout object/snapshot only if it is erroneous content. Correct layering rather than deleting all red branding.

**Tests:** extend existing `ppt-service/tests/test_master_layout.py`, `test_weekly_presentation_layout.py`, `test_weekly_presentation_overflow.py`; new `ppt-service/tests/test_weekly_red_card_regression.py` after storing a minimal synthetic layout reproducing the identified object.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B05-T01 | Identified layout shape with captured name/id, fill, bbox and z-order | After evidence match, choose one exact fixture expectation: erroneous shape absent, or valid chrome present at a specified lower z-order. The test must not accept either outcome interchangeably. Expected identity/text remains visible. |
| B05-T02 | Same layout with valid red title/footer/chrome | Valid branding and static content remain; no blanket color-based removal. |
| B05-T03 | Weekly title, first member, photo member and video member | Rendered shape order preserves dynamic content; no identified obstruction at the transition or media pages. |

**Focused command:** `python -m pytest ppt-service/tests/test_weekly_red_card_regression.py ppt-service/tests/test_master_layout.py ppt-service/tests/test_weekly_presentation_layout.py -q`.

**Evidence gate/live completion:** Capture a fresh downloaded deck SHA, transition slide number and OOXML shape name/id/fill/bbox/order. Compare it with the observed rectangle before choosing the assertion. Verify before/after rendering of the same object and a downloaded deck. Current evidence supports a layering defect, not certainty that every red shape is the reported card.

## B06 — Show editing versus current PPT layout/theme

**RCA/status:** The editor's active/editing layout differs from the chapter's published snapshot; the current badge does not make this distinction clear.

**Modify:** `src/app/layouts/LayoutsEditor.tsx`, `src/app/layouts/components/EditorLeftRail.tsx`, `EditorToolbar.tsx`; `src/app/layouts/hooks/useApplyActiveLayout.ts`; `src/app/api/chapters/[chapterId]/active-layout/route.ts`; consume existing `src/hooks/usePptLayoutOption.ts` and `src/app/api/chapters/[chapterId]/ppt-layout-option/route.ts` state. Existing selection control is `src/components/settings/PptLayoutOptionCard.tsx`. Reuse stored option/published layout state rather than adding a second theme setting.

**Contract:** Persistent labels show chapter, `Editing: <name>`, `Current PPT layout: <name/preset>`, and `Unsaved`/`Saved, not applied`/`Applied`. A concrete built-in pptLayoutOption takes precedence over the applied CUSTOM snapshot, matching export. Save edits; Apply updates the chapter snapshot. Selecting a different editor layout does not change current PPT by itself. Apply confirmation states that applying a custom layout switches the option to CUSTOM. Extend the existing active-layout PATCH with `activateCustom:true`, then update snapshot/id/appliedAt/pptLayoutOption together; failure leaves every field unchanged. Invalidate chapter and ppt-layout-option queries together. Do not run two partially successful UI PATCHes.

**Tests:** replace the existing skipped placeholder in `src/app/layouts/__tests__/apply-layout-flow.test.tsx`; extend relevant editor fixtures there and existing `src/app/api/chapters/[chapterId]/active-layout/__tests__/route.test.ts` for atomic CUSTOM activation and failure rollback.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B06-T01 | Applied L-A; open L-B for editing | Both names and `Saved, not applied` status are visible; selecting L-B does not imply the PPT uses it. |
| B06-T02 | Change L-B, save, then Apply successfully | Unsaved→saved states change; save leaves L-A current; Apply changes current ID/snapshot to L-B. |
| B06-T03 | Apply fails; reopen/reload; PATCH a built-in preset through the real option control/API | Failure retains prior applied state/error; persisted state reloads; option hook identifies the actual current preset. Applying a custom layout deliberately switches option to CUSTOM. |
| B06-T04 | Switch authorized chapter A→B while editor is open | Header/current/editing state resolves B; no A snapshot, name or unsaved draft is silently applied to B. |

**Focused command:** `npx vitest run src/app/layouts/__tests__/apply-layout-flow.test.tsx src/app/api/chapters/[chapterId]/active-layout/__tests__/route.test.ts`.

**Live completion:** Verify the actual Admin entry points from Layouts and Slide Manager, save/apply/reload and the layout used in a downloaded PPT. B15 supplies the common preview/export resolver.

## B07 — Approved weekly photos/video and upload retention

**RCA/status:** Stored layout repair recovered generation/video. Broader source defects remain: omitted clears retain old media; mixed photo/video payloads; retention overwrites same-batch photos; preview can use historic/wrong-chapter data; MP4 can be passed to add_picture. Parked source/tests exist.

**Modify/adopt:** `src/app/profile/[token]/[memberId]/profilePayload.ts`, `MediaPreviewCard.tsx`; `src/app/api/chapters/[chapterId]/profile-submissions/[id]/route.ts`; `src/lib/upload.ts`; `src/app/api/ppt/preview-slide/[slideKey]/route.ts`; `src/lib/ppt/generators/rules-based.ts`; `ppt-service/master_layout.py`, `templates_weekly.py`, `slide_templates.py` where media type/layer handling lives. Refresh the narrow parked delta against the current release.

**Contract:** Explicit empty values clear media atomically; omitted legacy fields preserve it. Photo mode and video mode are mutually exclusive. Upload-time writes retain all prior files and every current submission slot at unique indexed URLs; uploading a pending replacement cannot prune an approved/submitted/snapshotted asset. Any future garbage collection is a separate reference-aware task. Export/preview use approved current chapter/member data; pending submissions never replace approved media. Detect video by the typed asset/compatible legacy extension, then use the video renderer. Broken/missing media reports a warning and renders an honest fallback without failing unrelated slides.

**Tests — adopt from parked worktree where missing on release base:** `src/app/profile/[token]/[memberId]/profilePayload.test.ts`, `MediaPreviewCard.test.tsx`; approval `src/app/api/chapters/[chapterId]/profile-submissions/[id]/route.test.ts`; `src/lib/__tests__/upload-retention.test.ts`; preview `src/app/api/ppt/preview-slide/[slideKey]/__tests__/weekly.test.ts`; `ppt-service/tests/test_master_layout_media_compatibility.py`. Extend existing `src/lib/ppt/__tests__/rules-based-generator-cutoff.test.ts` with an export-payload fixture and existing renderer weekly tests.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B07-T01 | Photo→video, video→photos, then explicit clear | Form emits explicit clears; approval stores only the chosen mode; clear removes prior media atomically. |
| B07-T02 | Legacy submission omits both fields; conflicting both populated | Omitted values preserve approved data; conflict fails validation before any partial profile update. |
| B07-T03 | Eight same-batch photos; five replacements of each media class; eight concurrent writes | Every current batch asset remains addressable, paths unique; approved/retained required assets are not overwritten by another slot or pending version. |
| B07-T04 | Current approved video/photos plus different pending/historic assets | Separate preview-route and actual rules-based export-payload assertions select the same approved current media, including photo page2; preview response is no-store; pending media stays absent. |
| B07-T05 | A approval route with B submission/member IDs | 404 with no profile update; authorization rules match B12/B17. |
| B07-T06 | Legacy static MP4 tagged image, plus valid JPEG | MP4 becomes video at its saved geometry; JPEG remains picture; neither triggers add_picture on video. |
| B07-T07 | Missing or corrupt member asset mixed with healthy members | Renderer unit fixture saves/reopens a deck buffer with precise warning/placeholder and healthy media/name slides; source layout unchanged. READY/download requires the separate actual job/live acceptance below. |

**Focused commands:** `npx vitest run src/app/profile/[token]/[memberId]/profilePayload.test.ts src/app/api/chapters/[chapterId]/profile-submissions/[id]/route.test.ts src/lib/__tests__/upload-retention.test.ts src/app/api/ppt/preview-slide/[slideKey]/__tests__/weekly.test.ts src/lib/ppt/__tests__/rules-based-generator-cutoff.test.ts`; relevant renderer compatibility/weekly tests via pytest.

**Live completion:** Submit→approve→generate→READY→download. Inspect the ZIP media relationships, decode the clip, verify photos/video switching and warnings, and play the video in PowerPoint. Prior H.264 decoding/autoplay XML verifies media packaging; it does not by itself prove interactive PowerPoint playback.

## B08 — Admin-defined video placement

**RCA/status:** Fixed split-screen geometry can consume the entire right media area and ignores Admin placement.

**Modify/adopt:** `src/lib/ppt/master-layout.ts` canonical slot schema, `src/lib/ppt/layout-defaults.ts`, `template-fields.ts`, `template-slots.ts`, `chapter-layout-injection.ts`; `src/app/layouts/components/EditorRightRail.tsx`; `ppt-service/templates_weekly.py` media bbox/linked weekly builder; existing `ppt-service/member_intro_media.py` FFmpeg preparation/cache.

**Contract:** A single photo_grid slot named `product_media` owns video/photo bbox in inches and optional `mediaFit: contain|cover`, default contain, exposed in EditorRightRail. Reject nonpositive media width/height. Video/poster uses that exact slot, independent of member identity/countdown. Extend `prepare_intro_media` to accept target aspect ratio and fit: FFmpeg contain uses scale/decrease+pad; cover uses scale/increase+crop. Generate an even-sized cached H.264 derivative at the region's aspect ratio (maximum long edge1280), with poster from that derivative. The PowerPoint movie container still equals the saved bbox. Cache identity includes source, duration, target dimensions and fit, so changing fit invalidates it. Older layouts use the existing bounded compatibility fallback without rewriting stored documents; old callers without target dimensions retain1280×720 preparation. No competing global video position setting.

**Tests — adopt/extend:** `src/lib/ppt/__tests__/weekly-layout-media.test.ts`, existing `src/lib/ppt/__tests__/master-layout.test.ts`, `ppt-service/tests/test_weekly_linked_layout.py`, `test_master_layout_media_compatibility.py`; new `ppt-service/tests/test_member_intro_media_fit.py`; preview weekly test from B07.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B08-T01 | Slot `{x:6,y:4,w:6,h:1.8}` plus 30-second MP4 | OOXML MEDIA container is exactly the saved bbox within EMU conversion tolerance; no full split-screen expansion. |
| B08-T02 | Same slot and nonmatching aspect ratio; synthetic clip with four distinctive colored edges; contain then cover | Decode derivative frames: contain retains all four edges with padding; cover removes the expected overflowing edges; poster matches derivative. OOXML bbox remains identical. Fit/dimension change gives a different cache key; preview/export fit agree. |
| B08-T03 | Small media slot, countdown, name and static chrome | Video/placeholder occupies only its slot; dynamic media is above background chrome; identity/countdown remain visible and autoplay playFrom(0) remains. |
| B08-T04 | Old document without slot; missing media; save/reload edited slot | Bounded legacy fallback works; missing media is honest; stored old doc unchanged; edited geometry persists and reaches preview/export unchanged. |

**Focused commands:** `npx vitest run src/lib/ppt/__tests__/weekly-layout-media.test.ts src/lib/ppt/__tests__/master-layout.test.ts src/app/api/ppt/preview-slide/[slideKey]/__tests__/weekly.test.ts`; `python -m pytest ppt-service/tests/test_weekly_linked_layout.py ppt-service/tests/test_master_layout_media_compatibility.py ppt-service/tests/test_member_intro_media_fit.py -q`.

**Live completion:** Admin positions a small video region, applies, generates and downloads; inspect coordinates and visually play the resulting slide with countdown and name present.

## B09 — Champion photos/names and complete pagination

**RCA/status:** `rules-based.ts` concatenates tied names and takes one winner's photo. `templates_champions.py` truncates to the first six. Slide numbering assumes one champion page.

**Modify:** `src/lib/ppt/generators/rules-based.ts`, `designation.ts`, `designation-core.mjs`; `src/lib/ppt/rules-based-counts.ts`, `slide-health.ts`, `slide-health.mjs`, `slide-numbering.ts`, `designation-slide-count.mjs`, `resolve-max-slide-pages.mjs`; `src/lib/role-defaults.ts`; `src/app/api/ppt/auto-generate/route.ts`, `slide-health/route.ts`; `src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx`; `ppt-service/templates_champions.py`, `slide_templates.py` dispatch; `ppt-service/ppt_jobs/models.py`, `routes.py` for warning metadata. Preserve metric/category groups; a person can win different categories, and each category shows each tied winner separately.

New `src/lib/ppt/champion-pages.mjs` owns the pure final source/group/page plan shared by generator, numbering and health. Its inputs are PALMS groups, designation fallback, maxPerSlide and advisory cap; output is source/pages/warnings. Previous-month PALMS champion loading must not depend on a global/latest MonthlyScore existing; the two data sources are independent.

**Contract:** Structured records retain winner ID, name, photo, company/category, metric and value. Render readable photo/name cards with six per page by default; paginate all winners. Clamp the existing maxPerSlide to1–6, retaining smaller configured capacities. Existing slide/page caps must not silently truncate winners: emit all required pages and a cap-overflow warning. Preserve previous-month ACTIVE-member metric calculation and omission of zero-valued categories. An explicitly empty designation-based champions section retains its existing no-members state; neither path fabricates a winner.

For `slide_37_champions`, PALMS rules-based output is canonical when valid metrics exist. Remove/replace all designation-generated clones for that same key before emitting the final rules pages; do not retain an obsolete page2 or override the metrics with designation names. If no PALMS category has a positive winner, retain the current designation fallback if configured, paginated without silent caps. Category order is Most Referrals, Most1-2-1s, Most Visitors, Most TYFCB; within each category order by approved display full name then memberId. Each page contains only one category, which may span pages; repeat category/month heading plus page index. Flatten into `slide_37_champions`, `slide_37_champions__2`, etc with `members` arrays at most6; counters compute the sum of ceil(categoryWinners/capacity), not ceil(total/capacity). Designation fallback instead counts ceil(designatedMembers/capacity).

Page cap is advisory for both champion paths. A new typed warning `{code:'CHAMPION_PAGE_CAP_EXCEEDED',slideKey,configuredCap,requiredPages}` is emitted by the generator/counter, shown by Slide Manager/slide-health and carried in generation response/job warning metadata. No winner is omitted. Persist warning metadata through job status so it remains visible after reload; add compatible optional warnings with empty default to the Python job model/serialization, including old persisted records lacking the field. Health/numbering use the same final source and page plan as generation.

**Tests:** extend `tests/unit/top-by-metric.test.mjs`, `tests/unit/slide-numbering-champions-auto.test.mjs`, `tests/unit/designation-slide-count.test.mjs`, `tests/unit/slide-health.test.mjs`, `src/lib/ppt/__tests__/rules-based-counts-cutoff.test.ts`, `ppt-service/tests/test_champions_auto.py`; new `tests/unit/champion-pages.test.mjs`, `src/lib/ppt/__tests__/rules-based-champions.test.ts` for the shared plan/actual generator/source precedence. Extend existing `src/app/api/ppt/auto-generate/__tests__/route-cutoff.test.ts`, `ppt-service/tests/test_ppt_job_store.py`, `test_ppt_job_routes.py` and `test_ppt_job_manager.py` for warning persistence/status and backward records.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B09-T01 | Equal top A/B with distinct names/photos and lower C | Two winner records/cards with correct pairings; no `A & B` surrogate and no lower-scoring C. |
| B09-T02 | 1,2,6,7,13 tied winners in one metric at default capacity6; then7 referrals +7 visitors | One metric gives pages1,1,1,2,3 with6+1/6+6+1; two seven-winner metrics give four pages, never a mixed-category page. Every card appears once per category; numbering/health/following offsets agree. |
| B09-T03 | Missing photo, long name and company | Placeholder card retains that winner; readable wrapping/bounds; no overlap or discarded name. |
| B09-T04 | Same person wins two categories; zero metrics; configured designation fallback; obsolete designation page2 | Preserve category achievements/month/order; zero categories omitted; fallback is used only with no valid PALMS group; valid PALMS pages replace same-key designation pages/clones exactly. |
| B09-T05 | Configured capacity below6 or above6 and cap below required pages | Capacity clamps1–6; all winners still appear; typed overflow warning reaches health/UI/generation/job status after reload; neither designation nor PALMS path silently slices. |

**Focused commands:** `node --test tests/unit/champion-pages.test.mjs tests/unit/top-by-metric.test.mjs tests/unit/slide-numbering-champions-auto.test.mjs tests/unit/designation-slide-count.test.mjs tests/unit/slide-health.test.mjs`; `npx vitest run src/lib/ppt/__tests__/rules-based-champions.test.ts src/lib/ppt/__tests__/rules-based-counts-cutoff.test.ts src/app/api/ppt/auto-generate/__tests__/route-cutoff.test.ts`; `python -m pytest ppt-service/tests/test_champions_auto.py ppt-service/tests/test_ppt_job_store.py ppt-service/tests/test_ppt_job_routes.py ppt-service/tests/test_ppt_job_manager.py -q`.

**Live completion:** Generate a deck with controlled ties/more than six winners; compare input IDs/names with all emitted cards, photos and slide numbers, including page-cap warnings.

## B10 — Chapter-level Profile OTP toggle

**RCA/status:** Environment bypass and literal `BYPASSED` are accepted in `otp.ts`; the client reads global bypass variables. Verification returns only `{verified:true}`. No chapter/member-bound access grant protects the subsequent form workflow.

**Modify:** `src/lib/otp.ts`; new `src/lib/profile-otp-policy.ts`; `prisma/schema.prisma` for grant state; `src/app/api/chapters/[chapterId]/settings/route.ts`; `src/app/(dashboard)/[chapterSlug]/settings/page.tsx`; new `src/components/settings/ProfileOtpCard.tsx`; `src/app/profile/[token]/[memberId]/page.tsx`; public routes under `src/app/api/public/[token]/`: `otp/send/route.ts`, `otp/verify/route.ts`, `upload/route.ts`, `members/[memberId]/profile/route.ts`, `profile/draft/route.ts`, `profile/status/route.ts` and review acknowledgement/read endpoints. Inventory any further profile/media mutation caller before enabling ON.

**Contract:** Save `Chapter.settings.requireProfileOtp`. Admin/Super Admin can edit the authorized chapter; Showrunner cannot alter it. ON requires verified access for private profile reads/drafts/status/upload/submission. OFF enables the same chapter-scoped workflow directly, without fake OTP codes. Minimal public member selection remains limited to the fields needed to choose a member; it does not return full private profiles.

Implementation defaults: new chapters get ON; existing chapters with no key are explicitly migrated to OFF to preserve their currently enabled bypass, and Admin can change them. Existing explicit values win. These are stated implementation defaults, not a claim that the owner previously selected them. Remove environment/sentinel overrides from chapter policy.

Verification keeps the existing 10-minute OTP-code validity/rate limit. Valid verification atomically consumes that OTP and creates a 30-minute server grant. New `ProfileAccessGrant` stores id, chapterId, memberId, purpose, unique nonceHash, expiresAt, consumedAt, finalSubmissionId, idempotencyKey and createdAt. Set a signed Secure HttpOnly SameSite=Lax cookie using a persistent private `PROFILE_ACCESS_SIGNING_KEY` configured for all app instances; fail closed if absent and never expose it in form JSON. Draft/read requests can reuse a valid grant. Final submission consumes its edit right transactionally; the same idempotency key returns the same submission, while a new edit/submission requires verification again. Status reads may continue until grant expiry. Recheck current chapter policy on every request, including OFF→ON while a form is open. Chapter settings updates merge only the targeted keys under a serialized/versioned write so simultaneous traffic/layout/OTP changes cannot overwrite each other.

**Tests:** extend existing `src/lib/otp.test.ts`, public `otp/send/route.test.ts`, `members/[memberId]/profile/route.test.ts`, `profile/draft/route.test.ts`, `profile/status/route.test.ts`; new `src/lib/__tests__/profile-otp-policy.test.ts`, `src/app/api/public/[token]/otp/verify/route.test.ts`, `src/app/api/public/[token]/upload/route.test.ts`, `src/app/api/chapters/[chapterId]/settings/route.test.ts`, `src/components/settings/__tests__/ProfileOtpCard.test.tsx`. Existing bypass-preserving tests must change to prove ON rejects bypasses. Mail is a controlled test dependency.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B10-T01 | Anonymous settings PATCH; A Admin PATCHes B; valid A Admin PATCHes A | 401/403/200 respectively; only the target setting changes; scoring/layout settings survive; unauthorized request performs no write. |
| B10-T02 | OTP ON, no grant, direct profile/draft/status/upload/submit requests | 401 before private data or mutation, including requests bypassing the UI. |
| B10-T03 | ON with BYPASSED, old environment true, forged/expired grant | Reject each bypass; explicit chapter ON cannot be overridden by client or environment. |
| B10-T04 | Correct unexpired OTP; wrong/expired/rate-limited OTP | Correct code issues the bound HttpOnly grant once; wrong/expired rejects; existing send limit remains; replay cannot mint another grant. |
| B10-T05 | Valid A/member1 grant used for A/member2 or B | 403; valid own-member workflow succeeds; A public token with a foreign member remains a 404 nested-resource miss. |
| B10-T06 | Draft saves, final submission, same idempotent retry, new submission replay | Draft does not consume edit access; first final submits once; same key returns same result; new edit/submission with consumed grant fails; status read stays bound. |
| B10-T07 | OTP OFF; Admin toggles ON while the form is open | OFF has no OTP mail/code/grant dependency; subsequent protected ON request requires verification immediately; other chapter policy is unchanged. |
| B10-T08 | Migrate existing missing key, existing explicit ON/OFF, newly created chapter | Existing missing→OFF, explicit values unchanged, new→ON; reload/container replacement preserves policy; UI label reflects persisted server policy. |

**Focused commands:** `npx vitest run src/lib/otp.test.ts src/lib/__tests__/profile-otp-policy.test.ts src/app/api/public/[token]/otp src/app/api/public/[token]/members/[memberId]/profile src/app/api/public/[token]/upload/route.test.ts src/app/api/chapters/[chapterId]/settings/route.test.ts src/components/settings/__tests__/ProfileOtpCard.test.tsx`.

**Live completion:** Configure two chapter policies independently, exercise direct/member URLs ON and OFF, reload and repeat protected requests. Verify expiry, hot toggling and no global override. Record migration defaults and rollback without altering unrelated chapter settings.

## B11 — Traffic lights: default In progress and rolling windows

**RCA/status:** Dashboard/API defaults use latest imported data; tenure labels are not rolling windows. Public member page can substitute the latest score when the chosen month is missing. Some PPT latest-score queries are not chapter-scoped.

**Modify:** `src/lib/utils/period-utils.ts`, `current-period.ts`; `src/components/scorecard/PeriodSelector.tsx`, `PeriodTransitionBanner.tsx`; `src/app/traffic-lights/page.tsx` and its `src/app/(dashboard)/[chapterSlug]/traffic-lights/page.tsx` wrapper; `src/app/public/[token]/page.tsx`, `[memberId]/page.tsx`; `src/hooks/useTrafficLights.ts`; `src/app/api/chapters/[chapterId]/scores/traffic-lights/route.ts`, `src/app/api/public/[token]/scores/route.ts`; `src/lib/ppt/generators/data-driven.ts`, `rules-based.ts`, `src/lib/ppt/rules-based-counts.ts`. Inspect consumers of the shared selector/data hook to cover member dialogs/reports; do not change the scoring formula as part of period selection.

**Contract:** Add `buildRollingTrafficPeriodEntries(currentEndMonth)`. For October2026: Past Apr–Sep, In progress May–Oct, Projected Jun–Nov. Default is In progress even if latest imported data is September. Preserve explicit selection/query across links and redirects. Invalid/stale query normalizes to the current default with a visible reset indication. Missing current data stays an honest partial/no-data state; it is never relabeled September. Query keys and score reads include chapter and effective window. Continue existing projection calculation for the projected month.

**Tests:** extend existing `src/lib/utils/__tests__/current-period.test.ts`, `src/components/scorecard/__tests__/PeriodSelector.test.tsx`, `src/app/public/__tests__/public-scoreboard-period.test.tsx`, enable `src/lib/ppt/__tests__/rules-based-counts-cutoff.test.ts`; new `src/lib/utils/__tests__/traffic-periods.test.ts`, `src/app/traffic-lights/page.test.tsx`, `src/app/public/[token]/[memberId]/page.test.tsx`, `src/app/api/public/[token]/scores/route.test.ts`, `src/app/api/chapters/[chapterId]/scores/traffic-lights/route.test.ts`.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B11-T01 | Freeze current end month2026-10; build entries | Past2026-04→09; default In progress2026-05→10; Projected2026-06→11, each six months with correct labels. |
| B11-T02 | First dashboard/public/member load with latest imported month2026-09 | Requests May–Oct and selects In progress; latest import does not determine the default. |
| B11-T03 | Choose Past, Projected; follow member/report links and token redirect | Exact chosen window/query survives all links; projection uses Jun–Nov, past Apr–Sep. |
| B11-T04 | October unavailable / partially available | Show empty/partial current window honestly; do not retrieve September and label it May–Oct; projection states missing source data honestly. |
| B11-T05 | Current month January2027 and a year boundary | Past Jul–Dec2026; In progress Aug2026–Jan2027; Projected Sep2026–Feb2027; chapter cutoff policy is respected. |
| B11-T06 | Malformed/stale period query, then chapter switch A→B | Reset indication and default current window; B cache/data uses B plus window and cannot show A's data. |
| B11-T07 | Chapter B has newer global score than A; generate A PPT | Every latest/current score query is filtered by A; no B record determines A's traffic/stat slide. |

**Focused commands:** `npx vitest run src/lib/utils/__tests__/current-period.test.ts src/lib/utils/__tests__/traffic-periods.test.ts src/components/scorecard/__tests__/PeriodSelector.test.tsx src/app/traffic-lights/page.test.tsx src/app/public/__tests__/public-scoreboard-period.test.tsx src/app/public/[token]/[memberId]/page.test.tsx src/app/api/public/[token]/scores/route.test.ts src/app/api/chapters/[chapterId]/scores/traffic-lights/route.test.ts src/lib/ppt/__tests__/rules-based-counts-cutoff.test.ts`.

**Live completion:** Verify the default and two alternatives on dashboard, public scoreboard/member page, linked dialogs/reports and a generated PPT, for both data-complete and current-data-missing chapters.

## B12 — Chapter isolation, private PPT boundary and cache reset

**RCA/status:** Anonymous `/api/ppt/members` returned188 profiles across two chapters. Legacy proxy has no auth and global Python state. Some APIs guard only exact CHAPTER_ADMIN roles, allowing LT to bypass the chapter check. QueryClient/storage are not reset/scoped by identity. INACTIVE users reactivate on password login; existing sessions lack reliable live revocation.

**Modify:** `src/lib/chapter-api-access.ts`; new `src/lib/authorization/chapter-action.ts`; `src/lib/auth.ts`; `src/app/providers.tsx`; `src/contexts/ChapterContext.tsx`; `src/hooks/useProfile.ts`, `useChapters.ts`, `useUsers.ts`, `useBillingSettings.ts`, `useModules.ts` and chapter-specific data hooks. Apply the guard to all private chapter handlers in `src/app/api/chapters/[chapterId]/`, including activity-data, bni-credentials, public-token, theme, slide-sections, audio, imports, scores/data-range, WhatsApp, slide-definition/mapping, members/roles/seating/profile approval. Explicit grants to additional chapters are Super Admin-managed; callers cannot grant themselves access.

PPT boundary files: `src/app/api/ppt/route.ts`, `members/route.ts`, `stats/route.ts`, `seating-arrangement/route.ts`; modern `auto-generate/route.ts`, `generate-bundle/route.ts`, `jobs/[jobId]/route.ts`, preview routes; the Python service's global legacy handlers and deployment networking. Keep the renderer internal. Private layout/PPT uploads must be served by an authorized path, not a guessable path in `public/`; retain expressly public profile/publishing assets under their own policy.

Asset locations: `src/app/api/uploads/layout-asset/route.ts`, `src/app/api/uploads/[...path]/route.ts`, `src/lib/ppt/layout-asset-lookup.ts`; new `src/app/api/chapters/[chapterId]/ppt-assets/[assetId]/route.ts` serves owning-chapter private assets from persistent `UPLOAD_DIR/private-layouts/<chapterId>/`, with scoped metadata and root-safe path resolution. Migrate existing private layout assets with hashes/backup and update returned URLs/resolver; remove direct old public serving only after references resolve. Generic uploads handler cannot expose the private namespace/legacy private layout copies. Use normalized path.relative/root checks, not startsWith alone; adjacent directory names sharing the root prefix are outside it. Explicitly public approved media/common template assets retain their publishing rule.

Preserve the existing PPT Builder UI while removing its global backend dependency. Modify `src/app/(dashboard)/[chapterSlug]/ppt-builder/page.tsx`; new `src/app/api/chapters/[chapterId]/ppt-draft/route.ts` GET/PUT uses `ChapterPptDraft {chapterId unique,payload,revision,updatedByUserId,updatedAt}`. GET constructs chapter-specific defaults when no saved row exists; PUT validates the meeting-data/slide fields and owned asset references, and requires current revision (stale409). Manual draft access stays Admin/Super Admin; Showrunner's requested pages remain the defined preset. Shared stock schemas/assets remain immutable; private names/state are chapter-scoped. Existing global JSON is not copied into arbitrary chapters without identity reconciliation. Modern job submission gets explicit chapter ID and validated own assets; no Python global meeting_data.json read/write.

Other consumers: `src/app/(dashboard)/[chapterSlug]/slide-manager/fields/VisitorListField.tsx` loads the selected chapter's member query; PPT Builder uses existing scoped member/seating/import/upload APIs. `src/components/ppt/WeeklyPresentationCard.tsx` calls new `src/app/api/chapters/[chapterId]/countdown-video/route.ts` with validated own slide/member/asset or managed uploaded file, integer duration5–120seconds (existing UI range), and whitelisted timer options; output is a chapter-owned derivative. `src/components/audio/MeetingAudioCard.tsx` keeps Test in PPT through the current authorized weekly preview/job. UI operations make no call to retired generic endpoints. Add the new routes to the authorization inventory during implementation;109 counts existing routes only.

**Contract:** Retired global legacy routes return **410** without proxying for every actor, including anonymous callers. Modern private routes return 401 without a session; wrong top-level chapter403; foreign/missing nested resource404; explicit authorized Super Admin chapter succeeds; contextless Super Admin chapter-specific request400. Authorization runs before sensitive fetch/write/renderer calls. Every privileged request checks active user/current chapter capability, so revocation affects old sessions.

Cache contract: recreate/clear actor-sensitive cache on logout/login or identity/permission revision; keys include actor and target chapter where appropriate. Scope persisted chapter selection to `selectedChapterId:<userId>`. Switching chapter clears incompatible editor selections and prevents prior query results/placeholder data from being rendered. A denied stale selection yields an error/empty state; never fall back to first-active chapter.

**Tests:** extend existing `src/lib/__tests__/chapter-api-access.test.ts`, `src/contexts/__tests__/ChapterContext.test.tsx`, `src/app/api/uploads/[...path]/route.test.ts`; enable/rewrite `src/app/api/ppt/__tests__/p0-security.test.ts`, `src/app/api/ppt/jobs/[jobId]/__tests__/route.test.ts`; extend `src/app/api/ppt/__tests__/preview-routes.test.ts`, `tests/ppt-builder.spec.ts`; new `src/lib/authorization/__tests__/chapter-action.test.ts`, `src/app/providers.test.tsx`, `src/app/api/chapters/[chapterId]/__tests__/chapter-isolation.test.ts`, `ppt-assets/[assetId]/__tests__/route.test.ts`, `ppt-draft/__tests__/route.test.ts`, `countdown-video/__tests__/route.test.ts`, `tests/chapter-isolation.spec.ts`. The [109-route appendix](2026-10-03-bni-api-isolation-test-inventory.md) names every existing chapter/PPT/master-layout route/verb and candidate existing or exact new test location; its consumer table names UI regression locations. Add/extend actual handler tests; helper/nearest-test existence alone proves no coverage.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B12-T01 | Each retired legacy PPT route plus migrated PPT Builder/member/seating/countdown/audio controls | Legacy410 with zero proxy/global state; current UI stays usable through explicit chapter APIs/jobs and makes no legacy call. Scoped manual drafts/media remain independent for A/B; stale draft409; foreign nested assets404; stock resources immutable. |
| B12-T02 | Anonymous calls modern chapter/PPT/job/download/preview endpoints | 401 before sensitive data/provider/renderer queries. |
| B12-T03 | A Admin/VP/LT/Showrunner calls B top-level route | 403 for each role, not just Admin; no B fetch/mutation/service call. |
| B12-T04 | Authorized A path with B member/layout/submission/order/job/upload ID | 404; foreign nested record/asset never returned; nonexistent own nested record also404. |
| B12-T05 | Super Admin explicitly chooses B, then omits chapter | B operation returns only B data; omission400; no first-active/global fallback. |
| B12-T06 | Missing action capability or inactive/revoked user with an old session | 403 for authenticated revoked/no-capability actor; no write. Password login fails for INACTIVE and does not reactivate it. |
| B12-T07 | A user attempts to self-grant/support-link B or inherit its credentials | Denied without explicit Super Admin grant; scoped credentials are fetched only after authorized chapter selection. |
| B12-T08 | Super Admin views A, logs out, B user logs in in same browser | No A data/selected chapter renders before B fetch; actor-sensitive cache and storage are cleared/rekeyed. |
| B12-T09 | Same Super Admin switches A→B with slow A request still in flight | B query keys/results/editor selections use B; late A response cannot populate B or flash private A data. |
| B12-T10 | Guessed private upload/legacy layout path, adjacent-root traversal, public approved asset | Private/old copies cannot bypass owning-chapter guard; traversal outside normalized root403; public approved asset follows publishing/OTP rule. No blanket layout preview exposure; migration preserves asset bytes/rendering. |

**Focused commands:** `npx vitest run src/lib/__tests__/chapter-api-access.test.ts src/lib/authorization/__tests__/chapter-action.test.ts src/contexts/__tests__/ChapterContext.test.tsx src/app/providers.test.tsx src/app/api/chapters/[chapterId]/__tests__/chapter-isolation.test.ts src/app/api/chapters/[chapterId]/ppt-assets/[assetId]/__tests__/route.test.ts src/app/api/chapters/[chapterId]/ppt-draft/__tests__/route.test.ts src/app/api/chapters/[chapterId]/countdown-video/__tests__/route.test.ts src/app/api/uploads/[...path]/route.test.ts src/app/api/ppt/__tests__ src/app/api/ppt/jobs/[jobId]/__tests__/route.test.ts`; then every route-local test listed in the appendix; isolated browser `tests/chapter-isolation.spec.ts` and `tests/ppt-builder.spec.ts`.

**Inventory gate/live completion:** Record every private route/verb, guard, nested lookup and test ID in the release receipt. Shared-helper mocks must assert sensitive Prisma/service calls are absent on denied requests; also exercise real HTTP and authenticated browser identity changes. Disable direct external legacy renderer access. Verify denials without exporting private records or performing foreign-chapter mutations. Deliver this before enabling new Showrunner accounts/permissions or applying payment recovery.

## B13 — Optional ₹5,000 PPT setup service

**RCA/status:** No setup service exists. The module catalog assumes per-member/per-tenure pricing; entering5000 there would charge per member and create a recurring entitlement. The wizard's setup-completed flag is not a paid service receipt.

**Modify:** `prisma/schema.prisma` Module/checkout/service audit; `prisma/seed-modules-data.json`, `prisma/seed-modules.ts`, `prisma/seed-modules.cjs`; `src/lib/validations/module.ts`, `src/hooks/useModules.ts`; `src/app/admin/plan-management/page.tsx`; `src/app/api/modules/route.ts`, `[id]/route.ts`; `src/app/api/public/modules/route.ts`; `src/components/onboarding/PurchaseStub.tsx`; new shared quote/settlement files; `src/app/api/public/signup/create-order/route.ts`, `verify/route.ts`; `src/lib/seed-active-modules.ts` and auth/session plan-key construction.

**Contract/data:** Add Module billing model `PER_MEMBER_PER_TENURE` (existing default) or `ONE_TIME_PER_CHAPTER`, `oneTimePricePaise Int`, `voucherEligible`, and `requiresModuleKey`. Seed key `ppt-setup-service`, name `PPT Setup & Chapter Branding`, oneTimePricePaise=500000, one-time model, requiresModuleKey=`ppt`, voucherEligible=false. Admin shows/accepts₹5000 and converts to paise exactly once; legacy pricePerMemberPerTenure remains decimal INR and is converted once at the quote boundary. Describe branding/layout/Slide Manager setup, preview/export check and handover. It is optional, unchecked by default, and available initially or later with active PPT or PPT in the same cart.

Add `ChapterServicePurchase`, unique `(chapterId,moduleId)`, with paid checkout/payment reference, paid amountPaise/currency/date and separate fulfillment status/timestamps/audit. Payment means purchased/requested support; it does not falsely mark work fulfilled. `seedActiveModuleSubscriptions` must select only PER_MEMBER_PER_TENURE modules, including its purchasableAtSignup branch. No recurring subscription/planKey, term, renewal charge or seat-upgrade charge is created for the service. Existing chapters are neither charged nor marked paid automatically. A normal build/seed must not duplicate/delete paid history.

**Tests:** extend existing `src/lib/validations/module.test.ts`, `src/app/api/modules/__tests__/route.test.ts`, `[id]/__tests__/route.test.ts`, `src/lib/__tests__/seed-active-modules.test.ts`, `src/app/admin/plan-management/page.test.tsx`; new shared `src/lib/billing/__tests__/checkout-quote.test.ts`, `settle-checkout.test.ts`, and `src/app/api/public/signup/__tests__/commerce-settlement.integration.test.ts`. First repair the Plan Management test's missing SessionProvider fixture; that failure does not prove this service defect.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B13-T01 | Seed/edit setup at1,60,100 seats | One optional₹5000 line for any seat count; UI says once per chapter; ordinary modules keep per-member/tenure pricing. |
| B13-T02 | Initial PPT cart without selecting setup; choose setup explicitly | Omitted default adds₹0 service charge; selected adds₹5000 exactly once; no automatic fee. |
| B13-T03 | Existing active PPT customer buys service alone; customer with no PPT tries it | Existing customer may buy later without rebuying PPT; no-entitlement/no-cart-PPT request is rejected400. |
| B13-T04 | All-module FIXED_TOTAL₹1 voucher with TL/PPT/setup | Final₹5001 before separately configured tax; setup allocation remains₹5000 even with empty/all voucher scope. |
| B13-T05 | Setup-only purchase, renewal, member band upgrade, auth/module seeding | No setup subscription/planKey/term/renewal/seat fee; setup alone cannot unlock PPT; paid history persists through reseed. |
| B13-T06 | Two parallel setup orders/callbacks for same chapter | At most one paid service entitlement; exact replay is idempotent; second collected payment enters explicit paid-review handling rather than silently duplicating service. |
| B13-T07 | Paid setup awaiting delivery; Admin records fulfillment | Purchased/requested and fulfilled are separate durable audited states; failed payment does not mark purchased/fulfilled. |

**Focused commands:** existing module/seed/Admin Vitest files plus `npx vitest run src/lib/billing/__tests__/checkout-quote.test.ts src/lib/billing/__tests__/settle-checkout.test.ts`; isolated Postgres integration file above for uniqueness/races.

**Live completion:** Plan Management shows the service details/model/₹5000; initial/later carts offer it optionally; voucher exclusion and one-time state survive verified settlement and reload. Support fulfillment remains separately recorded.

## B14 — Flexible vouchers, one quote and atomic usage

**RCA/status:** Module scope exists in the DB, but UI toggle crashes, client code-name rules/copy diverge from DB rules, formula/seat-upgrade allocation differs and quota checks race before usedCount increments.

**Modify:** `prisma/schema.prisma` Voucher/reservation audit; `src/app/admin/vouchers/page.tsx`; `src/app/api/admin/vouchers/route.ts`, `[id]/route.ts`; `src/app/api/public/vouchers/validate/route.ts`; `src/lib/voucher-pricing.ts`, `voucher-formula.ts`, `src/lib/billing/voucher-chapter-uses.ts`, `src/lib/billing/one-rupee-vouchers.ts`; PurchaseStub/create-order/verify and shared quote/settlement.

**Contract/data:** Explicit scope `ALL_ELIGIBLE` or `SELECTED`; new API/storage uses `applicableModuleKeys` (Module.key strings) and `applicableChapterIds` (chapter UUIDs). SELECTED requires nonempty valid keys; a UUID supplied as a module key rejects400. Migrate legacy applicableModules/applicableChapters JSON: empty module scope→all; recognized keys retain scope; any recognized old module IDs resolve to keys; unknown legacy entries require correction and never widen to all. Keep snapshots of historical settled rules. Support one/many/all scopes, percentage/flat/final-total/custom formula, optional minimum/cap/start/end, global and per-chapter one/N/unlimited usage, and configured trial periods on affected lines. Validate IDs/dates/formula and disallow negative totals. All eligible excludes `voucherEligible=false` setup. Remove hidden code-name behavior.

Formula compatibility is `INR_V1`: cartTotal/result/fixed literals and fixed discounts stay decimal INR; moduleCount stays an integer. Existing rules retain these units. Convert eligible quote subtotal paise to decimal INR once for evaluation, then round its monetary result HALF_UP to integer paise once. New rules use the same documented units; no implicit100× change. Snapshot formula/version/target/eligible inputs/evaluated result/final allocations in the checkout. Persist `VoucherRuleVersion` with immutable configuration, creator/time and unique voucher/version; usage quotas remain across the voucher identity, not reset by editing its version.

Persist immutable voucher rule version/quote allocations when ordering. Editing affects future quotes only; used vouchers are retired instead of deleting history. Validation previews call the authoritative quote helper. New `VoucherReservation` binds unique `pendingCheckoutReferenceId` (PendingCheckout.referenceId), voucher/rule version, chapter, expiry and RESERVED/REDEEMED/RELEASED state. In one Postgres transaction, lock the Voucher row FOR UPDATE, count its settled usage and unexpired reservations globally and for the chapter, validate both quotas, then insert the unique reservation. The same row lock is used for release/redemption/reacquisition; duplicate checkout cannot reserve twice. Reservation expiry follows provider session expiry, or30 minutes if absent. Release only terminally cancelled/failed or expired unpaid sessions after checking provider status; one active failed attempt is not terminal. Successful settlement consumes once. A late paid callback reacquires capacity atomically or enters paid-review with collected money recorded; never discard it or charge again automatically.

**Tests:** extend existing `src/lib/__tests__/voucher-pricing.test.ts`, `src/lib/voucher-formula.test.ts`, `src/lib/billing/__tests__/voucher-chapter-uses.test.ts`, `src/components/onboarding/PurchaseStub.test.tsx`; new `src/lib/billing/__tests__/voucher-redemption.test.ts`, shared quote tests, `src/app/api/public/vouchers/validate/__tests__/route.test.ts`, `src/app/api/admin/vouchers/__tests__/route.test.ts`, `[id]/__tests__/route.test.ts`; B04 UI tests and disposable Postgres commerce integration.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B14-T01 | One selected key, multiple selected, all; selected empty or UUID as key | Discounts only selected eligible lines; all covers eligible lines; selected-empty/wrong key type rejects400 rather than becoming all; legacy valid scope migrates accurately. |
| B14-T02 | Restricted/any chapter; unknown module/chapter ID; inactive rule | Authorized eligible chapter accepted; other/invalid/inactive rules rejected without changing state. |
| B14-T03 | No validity; future/expired; start>end; min/cap/percent/flat; INR_V1 final-price formula literal1 | Exact boundaries/math apply; malformed range/formula rejects; safe evaluation; literal1 means₹1/100paise, never₹0.01/₹100; fixed values retain legacy units; no negative total. |
| B14-T04 | Arbitrary code spelling, including TEST1RS with modified DB scope | Saved rule determines effect; code name grants no hidden trial/module/payment bypass. |
| B14-T05 | Whole-cart final₹1 plus setup, partial module formula/seat upgrade | Setup unchanged; formula receives only eligible selected inputs; line allocations sum exactly to quote/provider amount. |
| B14-T06 | Concurrent checkouts at one-use, global N and per-chapter N | Only capacity-permitted reservations succeed; excess receives409 quota conflict; no TOCTOU oversubscription. |
| B14-T07 | Terminal session cancellation/failure/expiry; active failed attempt; duplicate/late paid callback | Release only terminal unpaid reservation; active failed attempt retains it; consume paid once; late payment settles with capacity or becomes paid_review; no lost money or duplicate redemption. |
| B14-T08 | Save/reopen/edit/retire redeemed rule; validation preview→order | Scope persists; old rule snapshot remains immutable; retiring preserves audit; preview and stored quote agree at the same version, otherwise stale quote409 requests refresh. |

**Focused commands:** `npx vitest run src/lib/__tests__/voucher-pricing.test.ts src/lib/voucher-formula.test.ts src/lib/billing/__tests__/voucher-chapter-uses.test.ts src/lib/billing/__tests__/voucher-redemption.test.ts src/lib/billing/__tests__/checkout-quote.test.ts src/app/api/public/vouchers/validate/__tests__/route.test.ts src/app/api/admin/vouchers src/components/onboarding/PurchaseStub.test.tsx`; isolated Postgres integration for quota races.

**Live completion:** Admin can configure and use representative module/chapter/usage/validity combinations on initial and later purchases. Displayed eligible scope/final price matches stored order, provider amount and settled allocation. Do not invalidate deliberately configured low-value vouchers merely because of their names.

## B15 — Real PPT preview and Slide Manager/Layout linkage

**RCA/status:** Slide Manager's per-slide edit link exists. Layouts Preview is disabled. Export resolves pptLayoutOption/preset/per-slide override, while preview independently resolves the active snapshot; they can show different decks.

**Modify:** `src/lib/ppt/chapter-layout-injection.ts`, `resolve-effective-layout.ts`; `src/app/api/ppt/preview-slide/[slideKey]/route.ts`; `src/app/layouts/LayoutsEditor.tsx`, `src/app/layouts/components/EditorToolbar.tsx`; `src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx`. Retain current masterLayoutId linkage; pass originating slide ID/key, chapter and return location explicitly.

**Contract:** Preview and export call the shared source/data resolver. Per-slide override wins; otherwise the selected built-in preset or CUSTOM applied chapter snapshot wins; the existing blank fallback remains last. Normal preview shows saved/applied current PPT. An explicit draft-preview action renders the editor draft without saving/applying it. Unsaved edits never silently replace exported chapter layout. Preview fetch and private assets use B12's scope/action guard.

Normal GET loads chapter.pptLayoutOption and the same chapter-scoped inputs as export. Add POST to the existing preview-slide route for draft preview, body `{chapterId,slideId,document:MasterLayoutDocument,previewMode:'draft'}`. Validate the document with `masterLayoutDocumentSchema`, chapter action capability, owning slide and every referenced asset ID/path; reject invalid document400 and foreign nested assets404. Render in memory and return the usual preview with `previewMode:'draft'`/Draft marker. No MasterLayout/Chapter/SlideDefinition write occurs. Toolbar passes unsaved state to this POST; return URL stays a validated same-origin client navigation context, not a renderer fetch target.

**Tests:** extend existing `src/lib/ppt/__tests__/chapter-layout-injection.test.ts`, `src/app/api/ppt/preview-slide/[slideKey]/__tests__/route.test.ts`; adopt/extend parked `__tests__/weekly.test.ts`; extend the B06 `apply-layout-flow.test.tsx`; new `tests/ppt-layout-preview.spec.ts` for actual edit→preview navigation.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B15-T01 | Chapter applied L-A, pptLayoutOption=EXECUTIVE_VIEW, no per-slide override | Preview/export serialize identical resolved preset doc/assets/data; neither independently picks L-A. |
| B15-T02 | Same chapter with explicit per-slide L-B | Both render L-B for that slide and preset for unoverridden slides; foreign layout is404. |
| B15-T03 | CUSTOM applied snapshot; edit/save its source without Apply, then Apply | Save does not change applied preview/export; Apply updates both; missing-source fallback behaves identically. |
| B15-T04 | POST valid unsaved draft, invalid doc, foreign asset ID/path | Valid draft renders with Draft label and zero persistence calls; invalid400/foreign404 before rendering; current exported PPT remains unchanged. |
| B15-T05 | Slide Manager Edit layout→Layouts→Preview→return | Correct chapter, layout and originating slide are retained; Preview button enabled; returning opens the same slide context. |
| B15-T06 | Approved media, built-in/custom layouts, chapter switch | Preview/export use same approved current data/media geometry and B's layout after switch; no A assets/snapshot carry over. |

**Focused commands:** `npx vitest run src/lib/ppt/__tests__/chapter-layout-injection.test.ts src/app/api/ppt/preview-slide/[slideKey]/__tests__/route.test.ts src/app/api/ppt/preview-slide/[slideKey]/__tests__/weekly.test.ts src/app/layouts/__tests__/apply-layout-flow.test.tsx`; isolated browser `tests/ppt-layout-preview.spec.ts`.

**Live completion:** Follow the real Slide Manager link, preview current/draft variants, apply deliberately, generate/download and compare representative rendered geometry/assets. Canvas-only preview or equal helper output is insufficient proof of rendered deck parity.

## B16 — Secure payment completion, recovery and cards

**RCA/status:** Card is listed in provider sessions but no actual card checkout is verified; the audited successes are UPI. Two provider-succeeded₹1 sessions remain app-pending. Create/verify trust client bypass/module selection too far, omit complete payment/order binding, and can provision without verified terminal success. Fallback omits actual `succeeded`. The additional source check found public signup/activate provisions an inactive Admin/modules without payment or authentication. The renew stub extends every ACTIVE module without payment; B19 closes it. These source paths were inspected, not invoked on live. Browser return is not reliable recovery.

**Modify:** `src/app/api/public/signup/checkout/route.ts`, `create-order/route.ts`, `verify/route.ts`, `activate/route.ts`; new `src/app/api/public/signup/resume/route.ts`, `quote/route.ts`, `src/app/api/chapters/[chapterId]/purchase-quote/route.ts`; `src/app/onboarding/payment/return/page.tsx`; `src/components/onboarding/PurchaseStub.tsx`; `src/lib/zoho/client.ts`, `hosted-checkout.ts`, `types.ts`; `prisma/schema.prisma` immutable CheckoutQuote/checkout/event/attempt/activation audit; new `src/lib/billing/onboarding-capability.ts`, `checkout-quote.ts`, `settle-checkout.ts`, `reconcile-checkouts.ts`; new `src/lib/zoho/webhook-signature.ts`, `src/app/api/webhooks/zoho/route.ts`, `src/app/api/internal/payments/reconcile/route.ts`, `scripts/billing/reconcile-checkouts.sh`, `docs/runbooks/bni-payment-reconciliation.md`.

**Order/settlement contract:** Persist every order, including a server-computed zero-total order, with immutable quote version, chapter, customer, selected catalog lines, voucher allocations, service/period state and expected currency/amount. Add-on/renewal ordering requires live billing authority; pre-login signup uses a chapter-bound expiring onboarding capability. Retire public signup/activate with410 and zero mutations for every caller; all real zero/paid activation goes through the shared persisted-order settlement. Client prices/bypass/moduleKeys cannot override the order. Bind provider merchant/environment, reference, payment session, successful payment ID, amount, currency and customer to server-created order/session metadata; do not require a provider field that its contract does not return. Fetch authoritative payment/session status; signature alone does not establish success. Only documented terminal `succeeded` or a server-owned zero quote can provision. Pending/failed/unknown states never activate.

The handoff defines two authoritative quote POST endpoints and immutable CheckoutQuote storage. Preview quote has no provider call or voucher reservation. Create-order accepts quoteId/idempotencyKey, revalidates actor/expiry/catalog/rule/eligibility, reserves capacity atomically and binds the accepted quote to PendingCheckout. A foreign quote404, stale unaccepted quote409, or client price/module override400 performs no activation/provider call. UI displays the same quote ID/allocations accepted for checkout; late preview responses cannot replace a newer chapter/selection.

Onboarding issuance is the existing public signup/checkout POST: its transaction creates chapter/roles/slides and an INACTIVE Admin with `User.activationPending=true`, zero subscriptions, and new `PendingOnboarding {id,chapterId,adminUserId,customerEmail,capabilityHash,expiresAt,status,pendingCheckoutReferenceId,createdAt}`. Generate a32-byte opaque secret, store SHA256 only, and set a24-hour Secure HttpOnly SameSite=Lax root-path cookie containing its record ID/secret. No session/paid access is granted. Initial quote/order uses the verified row's chapter/customer, not arbitrary client chapterId. Bind the first active checkout reference; same request/cart is idempotent, changed cart requires cancelling/closing that unpaid session first. Completed/revoked onboarding cannot mint another initial order. Final settlement consumes activationPending and onboarding state atomically.

Expired/lost-cookie resume is new signup/resume POST: verify the existing account's password against its hash, require pending initial onboarding plus activationPending=true, rotate the hashed cookie capability and expiry without activating the user. Wrong credentials401; explicitly revoked/nonpending account403; active users use authenticated Billing. Existing unpaid records need a guarded classification/backfill from their initial signup/order evidence; no arbitrary chapter/email-only reissuance. Admin inactivation sets activationPending=false. Checkout email failure must never log its generated password; test captured logs with a synthetic secret. Webhook/reconciliation needs no browser capability, and uses the persisted order. Browser verification/auto-login response additionally requires the matching onboarding cookie or authenticated billing actor, so possession of a return URL alone cannot mint an Admin login.

Settlement transaction claims the order, checks current eligibility/reservations, writes only quoted subscription/service lines/allocations, consumes voucher usage once, then completes it. Existing subscription payments may retain composite `<providerPaymentId>_<moduleKey>` audit references; checkout owns the unique successful provider payment ID. New `PaymentAttempt` records provider/environment/payment ID uniquely, checkout/session binding, status, amount/currency, verification time and sanitized provider facts. Multiple failed attempts remain attached to the same checkout/session before its successful attempt. Redirect/webhook/reconcile duplicates return the same completed outcome. State advances monotonically; late failure cannot undo success. A second collected payment that cannot apply is recorded paid_review, not silently lost or recharged. Add-on/renewal settlement never changes a user's inactive/revoked status. Initial signup can activate only its persisted pending-onboarding account; record pending-activation separately from explicit Admin revocation and check it before provisioning. Admin inactivation clears pending activation; password or payment replay cannot reverse that action.

**Webhook/reconciliation contract:** Verify `X-Zoho-Webhook-Signature` on the raw body: parse timestamp t and signature v, HMAC-SHA256 over `<t>.<raw-body>` with configured webhook key, constant-time compare, reject malformed/stale timestamps outside five minutes. Header lookup is case-insensitive. Store `PaymentWebhookEvent` with unique `(provider,environment,rawBodySha256)` before202; retain event_id when the verified payload provides it, but do not require an unconfirmed JSON path. Body-digest dedupe handles identical deliveries; unique provider payment binding/transaction handles different duplicate events. Return within Zoho's15-second window. Durable inbox processing and pending-order reconciliation run every5 minutes through the secret-protected internal route; native script/runbook owns installation/monitoring. No browser/session is needed. Retry transient provider/DB errors. Failed attempt on an active session does not finalize/release reservation; final session status decides. Re-fetch provider facts before settlement instead of trusting event/redirect amounts.

Current provider contracts were checked directly over native HTTPS: [hosted checkout](https://www.zoho.com/in/payments/developerdocs/web-integration/hosted-checkout/), [webhook verification](https://www.zoho.com/in/payments/developerdocs/webhooks/verification/), [webhook retries/duplicates](https://www.zoho.com/in/payments/developerdocs/webhooks/best-practices/), [sandbox testing](https://www.zoho.com/in/payments/developerdocs/sandbox/testing/). Keep signing keys for redirect/webhook and sandbox/live configuration separate as the provider specifies; do not guess a new gateway status vocabulary.

**Tests:** extend existing `src/lib/zoho/__tests__/zoho.test.ts`, `hosted-checkout.test.ts`, `india-phone.test.ts`, `src/lib/billing/__tests__/payment-return-path.test.ts`, `src/app/api/public/signup/__tests__/checkout.test.ts`, `activate/__tests__/route.test.ts`; new `src/lib/billing/__tests__/onboarding-capability.test.ts`, `settle-checkout.test.ts`, `reconcile-checkouts.test.ts`, `src/lib/zoho/__tests__/webhook-signature.test.ts`; new `src/app/api/public/signup/resume/__tests__/route.test.ts`, `quote/__tests__/route.test.ts`, `src/app/api/chapters/[chapterId]/purchase-quote/__tests__/route.test.ts`, `create-order/__tests__/route.test.ts`, `verify/__tests__/route.test.ts`, `src/app/onboarding/payment/return/page.test.tsx`, `src/app/api/webhooks/zoho/__tests__/route.test.ts`, `src/app/api/internal/payments/reconcile/__tests__/route.test.ts`, `src/app/api/public/signup/__tests__/commerce-settlement.integration.test.ts`, `tests/commerce-purchase-flow.spec.ts`, `tests/zoho-sandbox-card.spec.ts`.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B16-T01 | Initial checkout, tampered total/bypass/moduleKeys, missing/expired/foreign onboarding cookie, resume, retired activate | Initial state has inactive pending Admin/zero subscriptions/hashed bound cookie; capability invalid401/foreign403; resume proves password/pending state without activation; revoked403; invalid400/missing404/stale409; retired activate410/zero writes; no password in email-failure logs. |
| B16-T02 | Each wrong chapter/reference/session/payment/account/environment/amount/currency/customer binding | Reject settlement409 without activating user/module/service or consuming voucher; valid exact binding succeeds. |
| B16-T03 | Validly signed failed/in_progress/unknown payload; provider `succeeded`; API timeout | Non-success never activates; documented succeeded normalizes and settles; timeout remains pending/retryable rather than assumed success. |
| B16-T04 | Server-persisted zero quote versus browser-only zero/bypass | Real zero order completes with durable allocations/audit and no gateway charge; forged zero/bypass cannot provision. |
| B16-T05 | Parallel redirect+webhook+reconciliation for same payment | Real Postgres produces one completed checkout, subscription/service grant, per-line audit and voucher redemption; repeated result is identical. |
| B16-T06 | Correct raw-body webhook, changed whitespace/body, invalid header/time/signature, repeated body and differently serialized duplicate | Valid delivery persisted then202 within15s; bad signature401/malformed-stale timestamp400; tampered raw bytes fail; both duplicate forms remain idempotent even without event_id. |
| B16-T07 | Multiple failed attempt IDs on active session, later successful ID, then late failure/account revocation | Persist all attempts, settle only bound success once; active failed attempts retain pending/reservation; late failure/replay cannot undo success or reactivate a revoked account. |
| B16-T08 | Browser closes before return; webhook retry; missed webhook and scheduled reconciliation | Durable inbox or5-minute reconciliation completes verified paid order without browser; transient failure retries; missing/invalid internal secret401. |
| B16-T09 | Card/UPI/net_banking configuration and sandbox success/decline/authentication-failure/cancel/retry | Request enables supported methods; all components use the same sandbox environment; success activates, non-success does not; retries do not duplicate charge/order/entitlement. Method availability tests alone do not prove card acceptance. |
| B16-T10 | Provider-succeeded/app-pending order recovery; unrelated order present | Reconcile exact persisted chapter/order/payment once, preserve actual₹1 amount and unrelated data; no second payment/order is created. |

**Focused commands:** `npx vitest run src/lib/zoho/__tests__ src/lib/billing/__tests__/onboarding-capability.test.ts src/lib/billing/__tests__/settle-checkout.test.ts src/lib/billing/__tests__/reconcile-checkouts.test.ts src/app/api/public/signup/__tests__/checkout.test.ts src/app/api/public/signup/resume/__tests__/route.test.ts src/app/api/public/signup/activate/__tests__/route.test.ts src/app/api/public/signup/create-order/__tests__/route.test.ts src/app/api/public/signup/verify/__tests__/route.test.ts src/app/onboarding/payment/return/page.test.tsx src/app/api/webhooks/zoho/__tests__/route.test.ts src/app/api/internal/payments/reconcile/__tests__/route.test.ts`; dedicated Postgres integration; isolated commerce/sandbox card flows with no-live-network guards above.

**Recovery/provider completion:** First close B12's access boundary. Revalidate and recover Kronos `ORD-6F3D5CCD3EFB7D2B` (Oct2,14:28:42IST) and test chapter `ORD-8ECCD00E5137712D` (Oct1,15:34:32IST) only from persisted/provider facts. Actual callback cause still needs instrumentation/reproduction; current missing log markers are not proof of one specific callback fault. Obtain merchant sandbox access for actual card tests; verify API/hosted URL/widget environment consistency. An operator enters their own live card details in Zoho after sandbox passes. Record method/status/reference/amount only; never PAN/CVV. No live card charge was made by this audit.

Quote endpoint gate: also run `npx vitest run src/app/api/public/signup/quote/__tests__/route.test.ts src/app/api/chapters/[chapterId]/purchase-quote/__tests__/route.test.ts`; include first November signup, equivalent later purchase, no provider/quota call during preview and stale/foreign quote rejection at create-order.

## B17 — Existing-member Showrunner login and explicit approval delegation

**RCA/status:** Roles & Logins can provision an existing member, but default pages omit slide rules; master-layout writes require Admin; sidebar permissions do not enforce every API action. Showrunner approval is disabled by default. INACTIVE accounts incorrectly reactivate on password login.

**Modify:** `src/app/(dashboard)/[chapterSlug]/roles/page.tsx`; new `src/components/roles/ProfileReviewPermissionCard.tsx`; `src/app/api/chapters/[chapterId]/settings/route.ts`, `lt-users/route.ts`, `lt-users/[userId]/route.ts`, `lt-users/[userId]/reset-password/route.ts`; `src/lib/validations/lt-user.ts`, `src/lib/authorization.ts`, `src/lib/showrunner/authorization.ts`, `src/lib/auth.ts`, `src/lib/auth.config.ts`, `src/constants/routes.ts`, `src/components/layout/Sidebar.tsx`; new `src/lib/ppt/chapter-ppt-capability.ts`; existing `src/app/api/master-layout/_chapter.ts`, `route.ts`, `[id]/route.ts`, `bootstrap/route.ts`; chapter Slide Manager/rules/layout/seating APIs; `src/app/api/chapters/[chapterId]/profile-submissions/[id]/route.ts`; `prisma/schema.prisma` permission audit. Reuse B12's guard.

**Contract:** Existing active member gets their own account linked to that member/chapter and Showrunner designation, with PPT capabilities for `/showrunner`, `/slide-manager`, `/layouts`, `/seating`, `/slide-rules`. Grant the associated required read dependencies and preview/generation/edit/save/apply actions, rather than an Admin role. Billing, credentials, global Admin, role assignment and unrelated module access remain unavailable unless independently authorized.

Profile approval policy is `Chapter.settings.profileReviewApprovalRoles`, default `['vp']`, accepting normalized vp/showrunner values; vice-president is a VP alias. Admin retains authority always. Admin may enable/disable either role's `profile.review.approve` through Roles. This delegates the **existing whole-profile review**, matching the clarified request; show that effect. Showrunner has no Profile Reviews page/action by default; policy enabling adds it. A nonempty allowedPages list omitting reviews must not accidentally remove default VP approval; explicitly removing VP from the chapter policy intentionally denies it. Adding the page alone never bypasses action policy. Persist targeted settings plus `ChapterPermissionAudit {id,chapterId,actorUserId,permissionKey,before,after,createdAt}` atomically; policy revocation affects old sessions immediately. Resolve active designations/live settings in the shared page/API guard, not old session role arrays. Correct password never reactivates INACTIVE; re-enable is an explicit authorized action. No new media-only workflow or wholesale VP/Admin grant is required.

Sidebar/page-link precedence matches server action permission: expose `/profile-reviews` when the current active role/policy grants review even if allowedPages omits it; hide/deny it when policy disables that role even if allowedPages includes it. Refresh permission/session/navigation state after an Admin policy change and on role revocation. Direct page guard remains authoritative while a cached link refreshes.

**Tests:** extend existing `src/app/api/chapters/[chapterId]/lt-users/__tests__/routes.test.ts`, `src/lib/__tests__/e2e-lt-manual-flow.test.ts`, `src/lib/showrunner/__tests__/authorization.test.ts`, `src/lib/__tests__/lt-user-permissions.test.ts`, `src/app/api/master-layout/__tests__/route.test.ts`, `src/app/api/chapters/[chapterId]/profile-submissions/__tests__/vp-authorization.test.ts`, seating tests; new `src/lib/ppt/__tests__/chapter-ppt-capability.test.ts`, `src/app/(dashboard)/[chapterSlug]/roles/page.test.tsx`, `src/components/roles/__tests__/ProfileReviewPermissionCard.test.tsx`, `src/components/layout/__tests__/Sidebar-profile-review.test.tsx`, `tests/showrunner-permissions.spec.ts`; B10 settings tests cover policy/audit writes. Existing manual-flow is Vitest despite its name, not live browser proof.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B17-T01 | Admin creates login for active existing A member; duplicate email/member or foreign/inactive member | Valid account links only that member/chapter; duplicate409; foreign nested member404; inactive selection400; no new member/history replacement. |
| B17-T02 | Showrunner own login opens required pages and performs PPT edits/save/apply/generate/seating | Required pages and own-chapter actions succeed; real server capability is checked, not only allowedPages/sidebar. |
| B17-T03 | Showrunner calls billing/roles/credentials/global Admin or B direct APIs | 403; foreign nested resources404; no full Admin/VP permissions granted by the preset. |
| B17-T04 | Default Showrunner direct page/review PUT; Admin enables then disables role policy | Default absent/403; enabled permits whole-profile review and page; disable removes immediately; before/after/actor/time audit remains. |
| B17-T05 | VP with allowedPages excluding reviews; explicit disable; Admin; self-delegation | Default VP sidebar/page/API allowed despite omitted page; disabled VP hidden/403 despite included page; delegated Showrunner link shown immediately; Admin retains authority; self-delegation/cross-chapter denied. |
| B17-T06 | Revoke/inactivate account with old session; correct password; explicit re-enable | Privileged old-session requests403; INACTIVE login rejected without mutation; only authorized re-enable restores access. |

**Focused commands:** existing LT/Showrunner/master-layout/profile/seating Vitest files plus `npx vitest run src/lib/ppt/__tests__/chapter-ppt-capability.test.ts 'src/app/(dashboard)/[chapterSlug]/roles/page.test.tsx' src/components/roles/__tests__/ProfileReviewPermissionCard.test.tsx src/components/layout/__tests__/Sidebar-profile-review.test.tsx src/app/api/chapters/[chapterId]/settings/route.test.ts`; isolated browser `tests/showrunner-permissions.spec.ts`.

**Live completion:** B12 must be deployed first. Assign the intended existing member, verify their own chapter-scoped login and all PPT actions, default approval denial, explicit delegation/revocation and old-session denial. No account was created during this audit.

## B18 — Explain and preserve the exact discounted amount

**RCA/status:** The audited Kronos cart was₹22,200: TL7200 + PPT15000. TEST1RS is saved as unrestricted FIXED_TOTAL1; provider/order₹1 matches that rule. The defect is misleading/duplicated quote logic and locally pending settlement, not evidence that Zoho altered the cart amount.

**Modify:** shared quote/settlement and voucher files from B14/B16; `src/components/onboarding/PurchaseStub.tsx`; public validate/create-order/verify; persisted quote allocations. Do not mutate the historical collected amount or narrow the historical voucher scope.

**Contract:** Show original eligible subtotal, exact rule effect, eligible module names, untouched charges, tax if configured and final total. A final-price₹1 voucher is labeled as eligible total becomes₹1, not amount-off₹1. Largest-remainder allocation in integer paise, with stable module-key tie-break, makes every line sum exactly to the final charge. Store/render the same quote version through payment and audit. Custom formulas persist their evaluated inputs/result/allocation, not a guessed FIXED_TOTAL fallback.

**Tests:** extend `src/lib/__tests__/voucher-pricing.test.ts`, `src/components/onboarding/PurchaseStub.test.tsx`; shared new `src/lib/billing/__tests__/checkout-quote.test.ts`, `settle-checkout.test.ts`; create-order/verify tests and Postgres integration. Remove the UI test's hardcoded TEST1RS behavior expectation and replace it with an authoritative quote fixture.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B18-T01 | TL7200 + PPT15000, ALL_ELIGIBLE final-price1 | Before₹22200, final₹1; UI lists both eligible modules and final-price rule; stored/provider/settled totals all100paise. |
| B18-T02 | Same cart, TL-only final-price1 | TL₹1 + untouched PPT₹15000 =₹15001; no accidental full-cart discount. |
| B18-T03 | All-subscription final-price1 plus setup5000; no voucher plus setup | Totals₹5001 and₹27200 respectively; setup remains500000paise in both allocations. |
| B18-T04 | Multiple lines creating fractional discount allocations; custom formula | Deterministic integer allocations are nonnegative and sum exactly to charge; formula snapshot/result preserved through settlement. |
| B18-T05 | Rule edited after quote; historical paid₹1 order reconciled | Stale unaccepted quote requires refresh409; accepted/persisted order uses its immutable rule snapshot; recovery preserves actual collected₹1. |

**Focused command:** `npx vitest run src/lib/__tests__/voucher-pricing.test.ts src/lib/billing/__tests__/checkout-quote.test.ts src/components/onboarding/PurchaseStub.test.tsx src/app/api/public/signup/create-order/__tests__/route.test.ts src/lib/billing/__tests__/settle-checkout.test.ts`.

**Live completion:** Quote details, stored checkout, provider and audit agree for representative scope examples; complete B16 recovery. A configured₹1 all-module voucher remains valid when deliberately selected by Admin.

## B19 — Later purchase of any available module

**RCA/status:** Billing renders PurchaseStub in addon mode and hides owned modules client-side. Live checks found TL/PPT offered for Kronos and PPT for test-kronos with enabled buttons; no payment made. Server eligibility is incomplete; expired ACTIVE rows hide options; settlement overwrites chapter renewal when only one module was purchased. Additional source check confirmed `/renew` extends every ACTIVE module without payment, while internal renewal/auth still derive global lockout from chapter dates. These alternate paths must be corrected with per-module periods.

**Modify:** `src/app/(dashboard)/[chapterSlug]/billing/page.tsx`; `src/components/onboarding/PurchaseStub.tsx`; `src/constants/routes.ts`; `src/app/api/public/modules/route.ts`, `src/app/api/chapters/[chapterId]/plan-keys/route.ts`, `renew/route.ts`, `src/app/api/internal/subscription-renewals/route.ts`; `src/app/account/renew/page.tsx`, `RenewButton.tsx`, `src/components/dashboard/OverdueBanner.tsx`; quote/create-order/settlement/verify from B16; `src/lib/billing/proration.ts`, new `src/lib/billing/calendar-tenure.ts`, `module-entitlements.ts`, `src/lib/seed-active-modules.ts`, `src/lib/auth.ts`, `src/lib/auth.config.ts`, `src/lib/page-plan-map.ts`. Preserve existing subscription/payment records.

**Contract:** Billing/Purchase Modules remains available to authorized billing operators even without an active plan. Offer active released available modules, including newly added catalog entries, with Active/Available/Expired-renewal/Purchased one-time service states. Inactive unfinished Reports is not offered. Allow chosen one/many lines, with newly available subscriptions selected initially and optional setup unchecked. Enforce eligibility/ownership/version/authority on the server at quote and settlement. Apply the same configured voucher rules to initial and later carts. Successful verified payment refreshes catalog, entitlements, session/nav; failures never activate or automatically charge another order. Setup can be bought later without rebuying PPT.

Per-module entitlement derives from valid granted subscription status/start/end and configured grace days, with audited provenance PAYMENT, VERIFIED_ZERO, ADMIN_GRANT, REFERENCE, LEGACY_APPROVED or NONE. Do not equate missing payment rows with an invalid historical grant. Before migration, `scripts/billing/classify-legacy-entitlements.ts` (new, dry-run by default) records current effective module access using existing rules without mutating it: verified payments/zero orders retain provenance; explicit grants retain it; legitimate effective legacy ACTIVE subscriptions get LEGACY_APPROVED plus migration evidence; existing EXPIRED/unpaid-addon placeholders stay NONE; reference chapters retain their explicitly configured effective keys and existing expiry exemption as REFERENCE. Unknown/conflicting records are reported for reconciliation rather than granted or stripped silently. Apply only the reviewed manifest hash; compare before/after effective keys, with no unexplained loss/extra grant. Record source/classification in the subscription migration audit.

States include Active, Grace/renewal due and Expired. Core/login/Billing access is independent of an unrelated overdue module. API/page guards/session planKeys use the same live module helper; stale JWT keys alone cannot grant access. Chapter.subscriptionRenewalDate becomes a display/compatibility aggregate of earliest currentPeriodEnd among entitled non-reference recurring subscriptions, or null if none. Global overdue fields cannot override individual access; banner identifies due modules. Internal renewal processing marks individual expiry/grace, never extends terms/charges automatically. Reference expiry exemption does not exempt chapter/action authorization.

Replace renew stub with an authorized selected-module renewal quote/order (purchaseContext=renewal) through B16, with no date mutation before verified settlement. RenewButton/account page opens this flow and returns its order/checkout state rather than claiming renewal from a POST. Only selected renewed subscriptions change. For an active canonical tenure, early renewal purchases the next fixed half-year at full tenure cost, starting at its current end; expired renewal purchases the remaining current fixed tenure at its prorated price. A valid historical noncanonical paid end is preserved: renewal starts at that end if future, ends at the next fixed Apr1/Oct1 boundary, and charges only those covered calendar days. Never rewrite an existing paid period to align it. Optional setup has no renewal.

**Tests:** new `src/app/(dashboard)/[chapterSlug]/billing/page.test.tsx`, `src/lib/billing/__tests__/calendar-tenure.test.ts`, `module-entitlements.test.ts`, `legacy-entitlements.test.ts`; extend existing `src/app/api/public/modules/route.test.ts`, `src/app/api/chapters/[chapterId]/plan-keys/route.test.ts`, `renew/__tests__/route.test.ts`, `src/app/api/internal/subscription-renewals/__tests__/route.test.ts`, `src/app/account/renew/RenewButton.test.tsx`, `src/lib/__tests__/auth-plan-keys.test.ts`, `auth-renewal-lockout.test.ts`, `auth-config-lockout.test.ts` (enable relevant skipped cases); `src/components/onboarding/PurchaseStub.test.tsx`, `src/lib/billing/__tests__/proration.test.ts`, `src/lib/__tests__/seed-active-modules.test.ts`; shared quote/order/settlement/Postgres/browser tests.

| Scenario | Input/action | Required assertion |
|---|---|---|
| B19-T01 | TL-only chapter, no-module chapter, newly activated catalog module | TL-only offers PPT; no-module offers released plans; new released module appears without chapter-specific code; inactive Reports hidden. |
| B19-T02 | Paid, verified-zero, Admin grant, legacy, reference, unpaid placeholder; dates before/within/after grace | Audited migration preserves legitimate effective access without inventing payments; placeholders stay unavailable; reference exemption remains scoped. Accurate states; one expired module cannot lock another/core Billing; active owned not rebought; setup once. |
| B19-T03 | Tampered foreign/unknown/inactive/owned keys, stale cart, unauthorized Showrunner | Foreign/no-authority403; invalid/ineligible selection400; stale version409; no silent drop or unexpected charge. |
| B19-T04 | Select one or several available lines, voucher and optional later setup | Charge only selected lines; configured scope works; optional setup unchanged by voucher; service-only active PPT customer need not rebuy PPT. |
| B19-T05 | Addon/renewal success, failure/cancel/retry; renew POST before payment; switch chapter | Only verified chosen module activates/extends; unpaid renew POST changes no dates; early canonical renewal buys the next fixed tenure, expired renewal buys the current remaining days, and historical paid time is retained; session/nav/catalog refresh; unrelated terms/history/chapter preserved; failures do not unlock pages. |
| B19-T06 | Two simultaneous same-module purchases/callbacks | Revalidate/serialize entitlement state; no duplicate extension/entitlement; already collected conflicting payment gets paid_review with audit, not silent overwrite. |
| B19-T07 | Frozen 2026-10-03, 2026-11-01 and 2026-11-15 Asia/Kolkata; first signup and later purchase; full six-month PPT line ₹15000 | Oct–Mar tenure 182 days. Oct3:180 days/₹14835.16; Nov1:151 days/₹12445.05; Nov15:137 days/₹11291.21 before voucher. First/later contexts use identical days/price; end2027-04-01T00:00+05:30. Catalog base price and unrelated paid dates remain; setup always500000paise. |
| B19-T08 | Apr1/Oct1, Mar31/Sep30, leap February, IST midnight and early/expired renewal | First day costs the full tenure; final day costs1/actual tenure days; leap October–March tenure183days; quote expiry never crosses its business-date boundary; early renewal preserves paid time; no rolling six-month period or setup proration. |

**Focused commands:** `npx vitest run 'src/app/(dashboard)/[chapterSlug]/billing/page.test.tsx' src/app/api/public/modules/route.test.ts src/lib/billing/__tests__/calendar-tenure.test.ts src/lib/billing/__tests__/module-entitlements.test.ts src/lib/billing/__tests__/legacy-entitlements.test.ts src/app/api/chapters/[chapterId]/plan-keys/route.test.ts src/app/api/chapters/[chapterId]/renew/__tests__/route.test.ts src/app/api/internal/subscription-renewals/__tests__/route.test.ts src/app/account/renew/RenewButton.test.tsx src/lib/__tests__/auth-plan-keys.test.ts src/lib/__tests__/auth-renewal-lockout.test.ts src/lib/__tests__/auth-config-lockout.test.ts src/components/onboarding/PurchaseStub.test.tsx src/lib/billing/__tests__/checkout-quote.test.ts src/lib/billing/__tests__/settle-checkout.test.ts`; shared create/verify tests, dedicated Postgres integration and isolated `tests/commerce-purchase-flow.spec.ts`.

**Owner decision, 2026-10-03:** "Pro rate per remaining days only the actual cost as per current is of 6 months tenure either apr-sep or oct-mar". Use fixed tenures `[Apr1,Oct1)` and `[Oct1,Apr1)` in Asia/Kolkata. Count actual calendar days; include the purchase/effective-start day and exclude the end boundary. For a new current-tenure purchase, compute `HALF_UP(fullTenureLinePaise × remainingDays / tenureDays)` in integer/rational arithmetic; apply vouchers to that prorated eligible subtotal. No monthly/180-day approximation, whole-rupee rounding or independent rolling six-month term. Existing settled payments/periods remain historical facts. Store dates/day counts/full cost/prorated cost/policy in the immutable quote. Unaccepted quote expires at min(now+30minutes,next IST midnight); expired quotes require refresh and must not reprice an already collected payment. Accepted orders/provider-success time and explicit voucher trial overrides follow the handoff contract. Early-renewal handling above is a concrete compatibility rule; one-time setup remains₹5000 without days/term.

**Owner clarification, same date:** this covers every recurring-module purchase, including first signup in November. Module configuration remains the full six-month base cost. Admin/catalog copy must label that basis; the actual chapter quote uses remaining days. Nov1 is151/182 of Oct–Mar2026/27, not a flat5/6. Signup, authenticated purchase and expired current-term renewal call the same calendar quote service; setup stays₹5000 in all contexts. A new independent six-month term must never start simply because the customer purchased in November.

**Live completion:** Buy/activate one omitted module later and verify only its pages unlock, its displayed term matches the selected policy, existing terms are preserved, and optional later setup remains available as applicable. Current button availability alone does not close the purchase flow.

## 4. Existing coverage and what still needs real proof

| Layer | Existing evidence | Missing proof addressed by this matrix |
|---|---|---|
| Seating | Focused regressions and MR308 release/live receipt | Actual workbook identity reconciliation and restored/published intended arrangement. |
| Public/profile logo | Reviewed focused source tests and CI for MR309; runtime logo receipt | Merge/release and fresh canonical public URL/profile branding after container replacement. |
| Weekly media | Prior authenticated READY/download, embedded H.264 decode/autoplay XML; parked source tests | Durable integrated source, retention/mode changes, Admin geometry, fresh download and actual PowerPoint playback. |
| Vouchers | Existing scope/pricing helper and sequential chapter-use tests | Real Radix form regression, authoritative quote, concurrent quota, edit/version audit and initial/addon settlement. |
| Provider | HMAC/hosted URL helpers; read-only succeeded UPI payment facts | Order-binding/zero-bypass/immutable-cart security, durable webhook/reconciliation and actual sandbox/live card behavior. |
| Isolation | Shared guard tests; skipped P0/job tests exist | Every private handler actually guarded, legacy410, asset protection and no cross-identity/chapter cache leak. |
| Add-ons | Live page/catalog/button availability | Chosen policy quote/periods, verified payment activation and coherent expiry/session refresh. |

This pass inspected test definitions and receipts; it did not run the proposed test suite. Some existing security/apply/cutoff tests are skipped; enable real assertions as listed. Some DB tests need local Postgres, and the Plan Management UI test currently needs its SessionProvider fixture fixed. Report setup/baseline failures separately from intended regression failures.

## 5. Parallel workstreams and integration sequence

| Workstream | IDs | Work that can proceed immediately | Dependency before activation/live acceptance |
|---|---|---|---|
| Isolation and identity | B12, B02, B03 | Exact chapter resolver, route inventory/guard/cache repair, durable LT20 asset | None for a narrow boundary/branding release; include/preserve LT20 in every replacement. |
| Profile and roles | B10, B17 | Persist policy/grants, role preset/capability/delegation tests | B12 guard integration before account/permission activation. |
| Commerce | B04, B13, B14, B16, B18, B19 | Checkbox repair, typed service, calendar-day proration, quote/reservation/settlement, webhook and addon invariants | Shared schema/interfaces; B12 before recovery; sandbox/operator for actual card acceptance. |
| PPT/editor | B05–B09, B15 | Shared layout/data resolver, media retention/geometry, UI state and champions pagination | Identify B05 object for its exact regression; deploy app and renderer compatibly. |
| Seating/traffic | B01, B11 | Existing seating regressions/current workbook preview; rolling default/consumer tests | Resolve workbook identities before restore; integrate B12 and scope/query preservation. |

Work proceeds concurrently within isolated branches/worktrees. Shared-file owners reconcile/test the combined change before merge. Deployment operations are coordinated so a later image cannot remove another already verified fix. Release readiness is per issue; unrelated owner/evidence gaps do not hold a ready correction.

### Remaining inputs and technical evidence

1. **B01 data:** resolve current workbook uncertain rows/remaining duplicates to real existing members and establish the intended final seating. The earlier answer fixes seats1/2; it does not identify every uncertain row.
2. **B05 object:** identify the exact reported red shape in a fresh deck; test/remove only the matched defect.
3. **B19 policy resolved:** actual remaining calendar days in fixed Apr–Sep / Oct–Mar tenures. Execute B19-T07/T08 and preserve historical paid periods; no further term-policy answer is needed.
4. **B16 verification:** merchant sandbox availability, actual card run and exact return-path failure reproduction. These are evidence tasks, not proof from payment helper mocks.

Labels, contain/cover defaults, six-per-page with complete pagination, and OTP migration treatment are now concrete implementation choices in this matrix. Verify them in the affected UI/fixture checks; they are not additional merge/deployment permission gates.

## 6. Completion receipt per issue

For each ID, append a release receipt containing:

1. Before-state reproduction and test IDs; expected failing assertion observed on the release base, or preserved coverage for an already delivered behavior.
2. Exact modified source/schema/settings/assets, including data migration/default behavior and immutable before-state for owner data.
3. Focused test commands/results, relevant integration/browser/renderer checks, and named baseline/setup limitations.
4. Review, merged commit, deployment version for app and renderer where affected, and any native scheduler/configuration installed.
5. Actual live URL/user flow and downloaded PPT/provider evidence where required, with chapter/identity boundaries checked.
6. Rollback steps for code, configuration and guarded data; outstanding limitations if any.

An issue remains open until its own remaining acceptance criteria pass. Passing proposed unit tests does not count as a merge, deployment, restored draft, processed payment or actual video/card playback.

## 7. B20/B21 extension index

| ID | Requested behavior and current RCA | Exact spec / scenarios | Delivery family |
|---|---|---|---|
| B20 | All new chapters get configurable default roles with empty holders. Admin creation currently seeds27; public signup seeds zero/prefix. Static repair can resurrect deletions; inactive roles remain used by some PPT/JWT consumers. | [Detailed role-default plan](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md), sections1–4/9; B20-T01–T18. Immutable future-only versions, owner-selected current Kronos manifest, shared provisioning, retained assignment history/live deactivation. | MR-O1–O3 work packets, one coordinated capability activation; schema/auth/PPT/assignments leases. |
| B21 | Select suggestions together, infer supported templates, preview and apply links atomically. Current suggestions cap display at10 and insert null templates; picker exposes two of six valid templates; role metadata and mappings save separately. | [Detailed bulk-link plan](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md), sections5–9; B21-T01–T20. Existing mappings skip by default, reviewed per-role replacement, revisions/idempotent receipts/guarded undo and atomic create/edit. UI/UX Pro Max used for accessible batch flow. | MR-P backend/UI; consume O1/B15 contracts; one assignments-page integration writer. |

The original delivery category counts above describe the original19 only. Neither B20 nor B21 is implemented or deployed. Sweep records SW01–SW23 keep separate finding IDs;11 extend existing B/P cases and12 are additional defects with exact correction/test owners. The broader source/targeted-probe sweep is complete; remaining real DB/browser/card/renderer/restore checks are still required before campaign closure.
