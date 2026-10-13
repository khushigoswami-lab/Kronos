# BNI parallel delivery and fresh-chat handoff Implementation Plan

> **For agentic workers:** Use `superpowers:subagent-driven-development` or `superpowers:executing-plans` task-by-task, with isolated worktrees, TDD, review and verification. The owner explicitly chose parallel work. Dispatch concurrent writers only for exclusive file sets; this overrides any generic sequential-task convention.
>
> **Mode:** Planning only2026-10-03. Application changes, merges, migrations and deployment happen in a separate new chat.
> **Scope:** All B01–B21, mandatory profile preservation, and the accepted broader-sweep defects. Original MR-A–N plus supplemental MR-O–S are delivery families; bounded subtasks may need separate concerns/MRs, and a data/evidence-only family does not require an empty code MR.

**Goal:** Execute the existing fixes concurrently, preserve every Kronos profile submission/file, and carry each ready change through review, merge, deployment and actual live acceptance.

**Architecture:** Retain the app/Python service and existing repaired components. Freeze shared authorization, profile, layout and commerce interfaces; use exclusive write manifests, a serial migration/release lane and continuously replenished worker slots. Deliver compatible changes as they become ready.

**Tech Stack:** Next.js/React Query, Prisma/Postgres, Python PPT/FFmpeg, Vitest/Node/pytest/Playwright, GitLab REST and native SSH.

**Spec:** [Original19-item RCA/TDD matrix and extension index](2026-10-03-bni-tdd-implementation-matrix.md), [B20/B21 detailed plan](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md), [profile preservation](2026-10-03-bni-profile-data-preservation-plan.md), [broader sweep](2026-10-03-bni-broader-sweep-plan.md), [accepted sweep RCA/tests](../audits/2026-10-03-bni-sweep-findings.md), and the owner's fixed Apr–Sep/Oct–Mar actual-day proration decision2026-10-03.

## Global constraints

1. No MCPs. Use local commands, Git, authenticated GitLab REST and SSH. Use existing `GITLAB_TOKEN` noninteractively; never echo/persist it.
2. Preserve the dirty root and every existing worktree. New work branches from freshly verified `gitlab/next`, not root `next@8f19e3a1` or an old parked branch.
3. One concern, one branch, one worktree, one active writer. No wholesale copying stale worktree files over the release source.
4. Existing authorization permits routine fixes through review, merge, deployment and live verification without another merge/deploy permission round. Current instruction limits this chat to planning.
5. Profile preservation is a release requirement for every packet. No resets, hard-deletes, file pruning, database rollback or volume replacement to solve a bug.
6. Additive, old/new-compatible schema only. One schema/migration lease at a time. Preserve established historical payments, entitlements, layouts and profile data.
7. All mutating tests use disposable DB/volumes and synthetic chapters. Mock mail/provider before imports and block unexpected outbound requests. Only verified sandbox configuration may contact the payment provider for integration.
8. One coordinator merges/deploys. Deploy the tested current merged target SHA, with compatible app/PPT images; never deploy a stale feature-branch image over other fixes.
9. Report meaningful progress at least every 60 seconds during active work. Keep a persistent sanitized task/release ledger; a chat summary alone is insufficient handoff state.
10. Existing business decisions remain binding: seats1/2 fixed; only explicit locks; visitors/vacant positions absent; complete active-member shuffle; setup optional/₹5000/one-time/no voucher; Showrunner existing-member login and approval disabled by default; Admin controls VP/Showrunner approval.
11. Traffic-light reporting retains its rolling six-month Past/In Progress/Projected windows. Fixed Apr–Sep/Oct–Mar periods apply to commercial pricing; do not replace the reporting windows with billing tenures.

## Review focus

| Failure mode | Owner/test gate |
|---|---|
| A public form submitted during deployment or rollback is overwritten/deleted | MR-D, P04/P12/P15 and preservation comparison on every release. |
| An old role/cache/URL reveals another chapter | MR-A/J/I, B02/B12/B17 and S01–S04. |
| Provider succeeded but retry/another callback charges or provisions twice | MR-K/L, B14/B16/B19 real Postgres races and provider binding. |
| Preview looks correct while downloaded video/layout differs | MR-F/N, B05/B08/B15 actual renderer/deck tests. |
| Day-boundary/leap rounding overcharges a later module or changes paid dates | MR-K/L, B19-T07/T08 and integer-paise calendar tests. |

## 1. What the older plans teach

These recommendations come from actual local plans, not a generic parallel-work template.

| Prior plan | Retain | Improve here |
|---|---|---|
| [R13](2026-05-08-ppt-round13-lifecycle-consolidation.md), sequencing175–195 | Separate worktrees; dependency on shared Slide Manager file; foundation before seating fan-out | Every file has one current writer. Subtasks sharing a page/hook are not concurrent implementation owners. |
| [R15](2026-05-27-ppt-round15-improvement-opps.md), sequencing178–194 | Schema/backfill foundation; explicit rebase order | Freeze interfaces first and transfer shared-file leases; avoid discovering combined behavior only in the final rebase. |
| [R16](2026-06-08-ppt-round16-font-resize.md), sequencing72–82 | Hotfix first; independent work begins alongside it | Merge order follows dependencies/overlap/readiness. A UI-before-PPT convention does not delay an independent ready fix. |
| [Wave1](2026-06-20-dev-features-wave1.md),13–25/33–63 | Complete file manifests, three owners, additive migrations and migration revalidation | Reserve review capacity and continue through deployment, matching the current owner instruction. Historical “do not merge” scope does not apply. |
| [Wave1 review](../audits/2026-06-20-wave1-review-verdict.md),12–24 | Verify reviewer findings against source/reproduction | Require executable proof for blockers; do not change code for an unsupported claim. |
| [House style](PLAN_STYLE_GUIDE.md) | Stable decisions, baseline, DAG, per-MR tests/rollback and fresh-chat prompt | Always revalidate live target/base, even within24hours. Do not claim all evidence is resolved. Keep real profile backups out of Git. Compare PPT semantics rather than nondeterministic ZIP bytes. No automatic memory writes. |

### Speed choices

- Share one sanitized baseline/test fixture pack and contract sheet. Workers read their packet plus affected spec sections, not the whole transcript.
- Start source research/tests for dependent packets while they await a contract; activate dependent code only after the contract is integrated.
- Use changed-area tests during the red/green cycle, full required gates once per final candidate SHA and affected checks again after a rebase changes behavior. Do not rerun unchanged full builds on every test edit.
- Reuse package download caches and Docker layers; keep separate node_modules/Prisma clients/`.next`, databases, output directories and ports per worktree. Never share mutable build output.
- Run Node and Python checks concurrently when their fixtures are independent. Serialize DB tests only if they share a database; preferably provision separate disposable DBs.
- Reserve a fresh reviewer slot. A ready MR must not wait behind five writers who all need review simultaneously.
- Group only coupled changes that cannot ship correctly alone, particularly commerce activation. Keep small checkbox/logo fixes independently releasable.
- Measure actual queue/build/test/deploy times in the ledger; optimize repeated dominant cost after evidence, without dropping checks.

## 2. Current baseline and execution drift check

Verified read-only, 2026-10-03:

- Root: dirty `next@8f19e3a1`; preserve it.
- Audited deployed ancestry: `.worktrees/seating-recovery@b5d5571e`; target/live health `4140c98a`, statusok.
- Live app/PPT containers `bni-tlr-app-313` and `bni-tlr-ppt-service-313`, both image4140c98a, on `sasha@192.168.10.61`.
- Reviewed logo/public resolver: `.worktrees/profile-lt20@3330a3e8`, previously DraftMR309, not demonstrated deployed.
- Parked media work: `.worktrees/weekly-member-media@c6e6066e` with uncommitted delta; tests/source are useful but not release evidence.
- Source inventory:158 API route files and 60 page files;109 chapter/PPT/master-layout routes have their separate [authorization appendix](2026-10-03-bni-api-isolation-test-inventory.md).
- Persistent profile/photo/upload mounts were verified; full bundle/restore and no-loss release tests remain required.

### Task0 — Coordinator pre-flight and contract registration

**Files to create during execution:** `docs/audits/2026-10-03-bni-execution-ledger.md`, `docs/audits/2026-10-03-bni-release-receipts.md`, `artifacts/bni-execution/<runId>/` sanitized receipts, plus isolated test config from the matrix. Raw backups use the separate protected root.

- [ ] Read this plan and its three specs; recover existing receipts/worktrees before any new implementation.
- [ ] Record `git status --short`, worktree heads, current GitLab target SHA/MR state, live health/app/PPT image digests and current migrations/mounts. Do not print connection secrets.
- [ ] Fetch safely with the existing token; create missing worktrees from current `gitlab/next`. Do not force-reset, stash or delete an old dirty checkout.
- [ ] Complete the preservation capture/restore gate in its document. Missing/unverified required assets/backups are explicit defects, not a reason to fake a protection receipt.
- [ ] Install isolated dependencies/configuration once per worktree and record actual baseline failures. Old notes about cron-parser, Prisma generation or Windows builds are hypotheses to recheck, not blanket exemptions.
- [ ] Freeze the interfaces below and table of leases before writers begin. Register all planned schema fragments and the migration lane.
- [ ] Initialize each B/P/S item as planned, reproduced, red, green, reviewed, merged, deployed, accepted or evidence-hold with exact artifact/commit references. No prefilled success.

Repeat the bounded base/target/migration/mount check immediately before every merge/deploy. Ordinary source drift is handled by rebase and checks. Ask only for an unresolved business/identity choice; routine rebase does not require owner permission.

The first capture uses native pg_dump/file archives and a temporary read-only exporter/verifier in protected artifact storage; Task0 does not depend on MR-D's not-yet-created production helper. Rehearse against scratch resources and retain exact commands/manifests. MR-D promotes that validated tooling into reviewed scripts/tests. Existing missing media is recorded with its before-state/recovery finding; a complete bundle must preserve everything that actually exists and retain every reference, without claiming missing bytes were recovered.

## 3. Shared interfaces and ownership

Signatures below are planned. The matrix names their exact source locations; these parameter/result decisions supersede its shorthand signatures without changing behavior.

### Authorization — MR-A owner

`authorizeChapterAction(session, chapterId: string | null, capability: ChapterAction): Promise<AuthorizationResult>` in new `src/lib/authorization/chapter-action.ts`.

`AuthorizationResult` is `{ok:true, actor:{userId,chapterId,memberId,capabilities,permissionRevision}}` or `{ok:false,response:NextResponse}`. Actions include `member.read`, `ppt.read`, `ppt.edit`, `ppt.generate`, `seating.edit`, `profile.review.approve`, `billing.manage`, `settings.manage`, `chapter.manage`, `roles.manage`; extend the typed registry only for reviewed operations. `roles.manage` is authorized Chapter Admin/explicit-context Super Admin only. Live active-user/grant/action policy is authoritative. Missing session401, wrong chapter403, absent explicit Super Admin context400; callers constrain nested lookups to authorized chapter and return404 for foreign/missing records.

Create a verb/action/role mapping beside the route inventory. Admin/Super Admin operate only in explicit authorized context; Showrunner gets defined PPT/seating dependencies, not member/role administration or billing. VP review follows chapter policy. Other LT permissions retain reviewed existing workflows within their chapter; no unspecified role receives a new capability by default.

### Profile — MR-D owner

Use the exact envelope, result, revision/state, idempotency and compatibility contracts in the [preservation plan](2026-10-03-bni-profile-data-preservation-plan.md). New `normalizeApprovedWeeklyMedia(profile): {mode:'NONE'|'PHOTOS'|'VIDEO',photos:string[],video:string|null}` in `src/lib/ppt/approved-weekly-media.ts` handles approved data only; no draft/pending substitution. MR-F consumes it. Absent old fields preserve existing values during profile update; explicit null/empty is a deliberate change with history retained.

### Chapter settings — profile owner, then MR-I lease

New `patchChapterSettings(tx, chapterId, patch:Record<string,unknown>): Promise<ChapterSettings>` in `src/lib/chapter-settings.ts` merges only validated owned keys under a row lock. OTP and role-policy operations use it in the same transaction as their audits. Arbitrary object replacement is forbidden. Existing layout/scoring settings survive concurrent updates.

### Layout/rendering — MR-F owner

Extend existing effective-layout resolver to `resolvePresentationSource({chapterId,slideId,previewMode:'current'|'draft',draftDocument?}): Promise<ResolvedPresentationSource>` at the existing resolver boundary. Result carries resolved document/source option, approved typed data and owned assets; draftDocument is permitted only for authenticated validated draft preview and never persisted. Preview and actual export both consume the same resolved result. Per-slide override wins; selected preset/CUSTOM applied snapshot next; blank fallback last.

Keep the existing public renderer payload shape and add typed `mediaFit:'contain'|'cover'` defaultcontain. Weekly video occupies only the Admin's `product_media` bounding box. Python derivative cache key includes source/duration/dimensions/fit; compatibility defaults keep old callers working.

### Commerce — MR-K/L owner

`quoteChapterPurchase(input: PurchaseRequest, actor: BillingActor, at: Date): Promise<CheckoutQuote>` in `src/lib/billing/checkout-quote.ts`. Actor is authenticated chapter billing context or verified pending-onboarding capability. Input supplies selections/context/voucher, never authoritative price, currency, chapter grant or periods. Quote is persisted/versioned and includes chapter/customer, context, catalog/rule versions, line periods/day counts, integer-paise allocations, total/currency, expiry and reservation state.

Add POST `src/app/api/chapters/[chapterId]/purchase-quote/route.ts` for authenticated Billing and POST `src/app/api/public/signup/quote/route.ts` for bound pending onboarding. Both call the same helper. New `CheckoutQuote` stores id/chapter/actor-or-onboarding/context, immutable payload/hash/catalog/rule versions/amount/currency, createdAt/expiresAt and optional unique acceptedCheckoutReferenceId. Quote preview performs no provider call, activation or voucher-capacity reservation. Reserve capacity only when create-order accepts the quote under transaction; do not hold a quota each time the UI checkbox changes.

`create-order` takes `{quoteId,idempotencyKey}`; it rechecks actor/onboarding binding, quote expiry/current catalog/rule/eligibility, then binds one PendingCheckout/provider session. Client module/price overrides reject400; foreign quote404; stale unaccepted quote409. An accepted checkout retains its original quote through reconciliation. PurchaseStub cancels obsolete preview requests and renders only the latest chapter/selection quote. Add real-handler tests for both quote endpoints and their no-provider/no-reservation behavior.

`settleCheckout({checkoutId,verifiedProviderFacts?,verifiedZeroQuote?}): Promise<SettlementResult>` in `settle-checkout.ts`. It loads persisted state and returns completed/replayed/pending/paid_review; only verified terminal success or server-owned zero order can complete. Browser, webhook and scheduled reconciliation share it. Exact immutable provider/chapter/customer binding and transaction constraints are in B16.

New `getCalendarTenure(at:Date): {startDate,endExclusiveDate,tenureDays,remainingDays}` and `prorateTenurePaise(fullTenurePaise:number,remainingDays:number,tenureDays:number): number` in `calendar-tenure.ts`. Use Asia/Kolkata, actual calendar days and rational HALF_UP arithmetic. Fixed windows `[Apr1,Oct1)`/`[Oct1,Apr1)`; purchase day included. Oct 3, 2026 is 180/182;₹15000→₹14835.16. Vouchers apply after proration; setup remains 500000 paise. Unaccepted quotes expire at min(now+30minutes,next IST midnight); paid historical quotes are never repriced. Store policy `FIXED_HALF_YEAR_ACTUAL_DAYS`. New initial/later/expired-renewal recurring quotes use this policy; early renewal preserves unused paid time as B19 specifies. Seat upgrades charge only additional seats for the quoted remaining period, without rebuying paid seats.

Configured voucher trial-day overrides retain their explicit quoted duration; show trial expiry separately from the normal calendar tenure and preserve historical trial grants. They do not change the normal monetary proration basis or give setup a term. Accepted orders keep their quoted amount/benefit dates until provider session expiry. A late processing callback uses verified provider success time; payment outside an already ended quoted benefit period goes to paid_review, with no silent repricing, new charge or fabricated future term.

Owner clarification, 2026-10-03: first/signup purchases are prorated exactly like later purchases. On Nov1,2026 a full-tenure PPT line₹15000 costs₹12445.05 (151/182 days); Nov15 costs₹11291.21 (137/182 days), both before vouchers, ending Apr1,2027. Setup remains₹5000. Keep Admin/catalog base prices labelled as full six-month prices; show full cost, remaining/total days and actual payable in chapter quotes. Do not modify catalog prices monthly or use a flat5/6 ratio. Add these first-signup and later-purchase fixtures to B19-T07 and quote/checkout UI/API tests.

## 4. Concurrency model and leases

Six slots are available. Initial allocation:

| Slot | Role | Initial task |
|---|---|---|
|0|Coordinator/release owner|Task0, leases, integration, GitLab/CI/merge/deploy and receipts|
|1|Security writer|MR-A, then MR-J|
|2|Profile/storage writer|MR-D, then MR-H/MR-I|
|3|Small fixes writer|MR-B, then MR-C; take next eligible traffic/PPT packet|
|4|Read-only sweep/test discovery|S01–S18 inventory/reproduction; no live mutations|
|5|Independent reviewer|Review ready candidates/current MR309 and named invariants|

After initial sweep discovery, slot4 becomes a fourth implementation slot, normally commerce MR-K/L. When a writer waits for review/dependency, it may research/write exclusive new tests for a next packet. It must not start another writer on the same files or open unbounded nested subagents. Reviewer is fresh for an independent concern; do not reuse its prior implementation context.

The coordinator owns a lease table `file/region → writer → baseSHA → packet → status`. Register Prisma schema/migrations, auth/session, settings handler, public profile pages, Slide Manager, rules-based generator, Python dispatch and PurchaseStub explicitly. Transfer a shared file only after the previous owner has integrated and the next branch rebases/tests against that receipt.

One schema writer holds a lease per packet. Other writers prepare a named fragment/test against the frozen contract, then wait to generate/finalize their migration on current merged schema. Use distinct migration directories and expand-only SQL. No global “all migrations ready” barrier; a reviewed compatible migration may release independently. Database/volume writes and deployments never run concurrently on the shared live target.

### Dependency graph

```mermaid
flowchart TD
  P[Task0: baseline / preservation bundle / contracts] --> A[MR-A: chapter boundary]
  P --> B[MR-B: public chapter / LT20]
  P --> C[MR-C: voucher checkbox]
  P --> D[MR-D: preservation / approved media]
  P --> E[MR-E: traffic periods]
  P --> K[MR-K: dormant commerce foundation]
  A --> J[MR-J: legacy PPT / private assets]
  A --> H[MR-H: OTP]
  D --> H
  H --> I[MR-I: Showrunner / delegation]
  A --> I
  D --> F[MR-F: layout / preview / video]
  A --> F
  F --> G[MR-G: champion pagination]
  F --> N[MR-N: matched red shape]
  K --> L[MR-L: atomic commerce activation]
  A --> L
  C --> L
  A --> M[MR-M: seating restoration]
  D --> PF[Live release preservation floor]
  P --> R[MR-R: deployment safety]
  A --> O[MR-O: default roles and local lifecycle]
  D --> O
  O --> PB[MR-P: batch linking backend]
  F --> PU[MR-P: preview and UI]
  PB --> PU
  A --> Q[MR-Q: explicit automation commands]
  P --> S[MR-S: bounded secondary fixes]
```

Edges describe integration/activation prerequisites, not a ban on earlier read-only research or independent test work. E requires the integrated scope guard before release. G/N wait for F only where their manifests overlap; a demonstrably disjoint renderer change may release independently. Every live release passes preservation checks; the storage-safety floor precedes profile/media changes, restores and payment recovery.

## 5. Delivery packets

Every packet uses this exact cycle: scoped baseline → named red assertion against unchanged base → minimal implementation → focused green/regression → commit/review → rebase/gates → merge/CI/deploy → issue-specific live acceptance/preservation receipt. Already deployed seating tests remain green; do not break working code to manufacture red.

### MR-A — Mandatory chapter boundary and actor cache

**Branch/worktree:** `fix/bni-chapter-boundary`, `.worktrees/bni-chapter-boundary`.
**IDs:** B12-T02–T09; B02 dashboard regression. **Dependency:** Task0.
**Files:** existing `src/lib/chapter-api-access.ts`, new `src/lib/authorization/chapter-action.ts`; `src/lib/auth.ts`, `src/app/providers.tsx`, `src/contexts/ChapterContext.tsx`, identity-sensitive hooks; private chapter/PPT/master-layout handlers named in the 109-route appendix. Legacy410/consumer migration belongs to J.

- [ ] Freeze helper/action registry; write helper and actual-handler denials including LT/Super Admin/revoked sessions and zero sensitive calls.
- [ ] Apply scoped nested lookups and live revocation; preserve intended own-chapter positive workflows.
- [ ] Implement actor/chapter query keys, logout reset and cancellation of slow previous-chapter results; test real identity transitions.
- [ ] Run B12 focused commands and actual route-local tests/HTTP role matrix. Resolve each appendix row's candidate capability to an explicit mapping.
- [ ] Review/deploy/verify unauthorized requests and two-chapter switches. B12 remains open until J/private assets also pass.
**Rollback:** revert the merged code through normal pipeline; keep data/schema/volumes. Never restore an old cache snapshot or grant foreign access to fix navigation.

### MR-B — Exact public chapter and permanent LT20

**Branch/worktree:** reuse reviewed `fix/profile-lt20` only if clean/current; otherwise `fix/bni-public-chapter-logo`, `.worktrees/bni-public-chapter-logo`.
**IDs:** B02/B03,8 scenarios. **Files:** `src/lib/public-token.ts`, chapter logo helpers, `src/app/profile/[token]/page.tsx`, `[memberId]/page.tsx`, `PublicBranding`, bundled LT20 asset and existing tests listed by B02/B03.

- [ ] Revalidate MR309/diff; introduce its test delta on current base and verify exact-slug versus real-kronos1 cases.
- [ ] Integrate reviewed source/asset without copying unrelated stale files. Preserve profile payload/token/URL and query period.
- [ ] Run both public-profile and branding test groups, review and deploy.
- [ ] Verify `/profile/kronos` and member form show LT20; real other chapters keep their own logo. Capture data-preservation comparison.
**Rollback:** compatible source revert/previous safe image with the known LT20 asset retained; no profile edits.

### MR-C — Voucher controlled-checkbox repair

**Branch/worktree:** `fix/bni-voucher-selection`, `.worktrees/bni-voucher-selection`.
**IDs:** B04,4 scenarios. **Files:** `src/app/admin/vouchers/page.tsx`, existing page test; new `tests/voucher-selection.spec.ts`.

- [ ] Reproduce actual Radix bubbling loop in real form; assert one state change for checkbox/label/Space for modules and chapters.
- [ ] Replace dual row/checkbox inversion with one boolean assignment and associated label.
- [ ] Verify select/deselect/save/reopen in isolated Chromium/Firefox, plus page Vitest.
- [ ] Review/deploy/live UI smoke with a dedicated nonproduction test voucher. Do not modify real voucher prices/scopes to demonstrate selection.
**Rollback:** UI-only code revert; saved voucher records retained. Transfer voucher-page lease to L after merge.

### MR-D — Append-only profile preservation and approved media data

**Branch/worktree:** `fix/bni-profile-preservation`, `.worktrees/bni-profile-preservation`.
**IDs:** P01–P18; B07 profile/storage cases. **Files:** exact new/modified paths in the preservation plan; profile submit/draft/Admin/review routes, ProfileForm/payload mapping, `src/lib/upload.ts`, `profile-snapshot.ts`, new `approved-weekly-media.ts`, additive draft/submission revisions/state.

- [ ] Prove current pruning, pending replacement and draft loss with synthetic fixtures; preserve before-state/hash manifest.
- [ ] Install/rehearse the additive snapshot bridge and protected-chapter deletion guards before replacing old app writers; test legacy SQL/server writes and snapshot reader compatibility.
- [ ] Implement exclusive append-only uploads first as a narrow compatible checkpoint; do not adopt the parked worktree wholesale.
- [ ] Implement ledger/revision/state/idempotency/legacy-client compatibility and transactionally retained draft/pending/Admin changes.
- [ ] Implement explicit photo/video mode changes while preserving omitted legacy fields and all archive/file references. Expose approved-media interface for F.
- [ ] Drain unsafe legacy profile/upload writers for the first floor cutover; any brief503 retry gate must already preserve open-form input. Run preservation integration/browser/restore/rolling-write tests. Review and establish the last compatible preservation image as rollback floor.
- [ ] Deploy/live read verification; real members need not submit test changes. Actual write continuity uses isolated synthetic chapter/instance.
**Rollback:** compatible image/fix-forward; expanded schema and all snapshots/files stay. Pre-ledger binaries cannot be routine rollback writers.

### MR-E — Shared In Progress traffic period

**Branch/worktree:** `fix/bni-traffic-period-default`, `.worktrees/bni-traffic-period-default`.
**IDs:** B11,7 scenarios. **Files:** period utilities/selectors and all public/dashboard/report/PPT consumers listed in B11; lease shared generator with F/G.

- [ ] Freeze Oct2026 and Jan2027 clocks; pin Past/Current/Projected values and missing-month behavior.
- [ ] Replace latest-import defaults with current calendar period; retain explicit query choices through links/redirects and scoped caches.
- [ ] Run listed consumer/API/component tests; use a disposable partial-data fixture.
- [ ] Review/deploy/read-only live period/chapter navigation. Scoring inputs/rules and profile data remain identical.
**Rollback:** code revert; no score import/recalculation to hide a period-selection defect.

### MR-F — Effective layout, editor preview and Admin video geometry

**Branch/worktree:** `fix/bni-layout-preview-video`, `.worktrees/bni-layout-preview-video`.
**IDs:** B06/B08/B15 and B07 renderer/actual export cases. **Files:** B06/B08/B15 exact paths; shared layout/media helpers, actual generator/preview, active-layout transaction, editor controls, Python media-fit/linked layout and compatibility tests.

- [ ] Write real resolver/renderer payload parity tests for preset/CUSTOM/override plus approved-media interface from D.
- [ ] Implement Editing/Current/Saved/Applied labels and atomic `activateCustom:true`; save alone does not apply.
- [ ] Add authenticated Zod-validated draft preview POST with no writes; retain current-preview GET and originating slide navigation.
- [ ] Implement exact named region and contain/cover FFmpeg rendering; inspect derivative pixels, movie geometry/autoplay and countdown in actual PPTX.
- [ ] Run Node/Vitest and pytest independently, then isolated edit→preview→apply→generate/download flow.
- [ ] Review/deploy compatible app/PPT images, preserve existing fallback, and verify representative downloaded slides plus video playback.
**Rollback:** compatible app/PPT images together; keep applied snapshots/approved profiles/media. Do not remove a saved layout to resolve render failure.

### MR-G — Complete champion photo/name pages

**Branch/worktree:** `fix/bni-champion-pages`, `.worktrees/bni-champion-pages`.
**IDs:** B09,5 scenarios. **Files:** B09 generator/counter/health/numbering, new champion-pages helper, Python template/dispatch/job warning model and named tests. Lease shared generator/Slide Manager/dispatch after F.

- [ ] Pin PALMS/category/fallback precedence and1/2/6/7/13 winners; include two seven-winner categories.
- [ ] Implement one category per page, full photos/names, capacity1–6, and no silent caps.
- [ ] Persist typed cap warnings through job reload and old-record compatibility; generator/counts/health share the same plan.
- [ ] Run B09 exact tests; inspect all output winner IDs/cards/offsets and unchanged nonchampion sections.
- [ ] Review/deploy/verify generated deck. Missing photos use placeholders, never omit names.
**Rollback:** code/PPT template revert with original metrics/profile files preserved.

### MR-H — Chapter OTP policy with recoverable forms

**Branch/worktree:** `feat/bni-profile-otp-policy`, `.worktrees/bni-profile-otp-policy`.
**IDs:** B10,8 scenarios; P11/P12. **Dependency:** A/D contracts and schema lease.
**Files:** exact B10 paths, new policy/card/grant; settings merge helper; existing ProfileForm and protected public profile routes under profile owner's lease.

- [ ] Write ON/OFF/bypass/grant/replay/default migration tests plus dirty-form recovery.
- [ ] Add30-minute bound grant and10-minute OTP validity, persistent replica signing key, targeted settings merge and final idempotency semantics.
- [ ] Implement existing-missing OFF/new ON migration without touching profile payloads/tokens; configure secrets before activation and fail closed if absent.
- [ ] Run route/component/Postgres checks, review/deploy, then verify policy persistence and read flow using isolated synthetic writes.
**Rollback:** compatible code; retain policy/grant/history. Do not mass-delete drafts or turn OFF all chapters to bypass a faulty grant handler.

### MR-I — Existing-member Showrunner and audited approval delegation

**Branch/worktree:** `feat/bni-showrunner-access`, `.worktrees/bni-showrunner-access`.
**IDs:** B17,6 scenarios. **Dependency:** A/H shared settings/auth contracts; permission-audit schema lease.
**Files:** B17 exact roles/LT-user/capability/auth/sidebar/master-layout/profile-review paths; UI/audit tests.

- [ ] Pin requested PPT pages/actions, denied billing/admin actions, default VP/Showrunner review policy and old-session revocation.
- [ ] Implement active member-linked login/preset; add Admin role-policy controls/audit, with page/action consistency.
- [ ] Test default VP even with omitted allowedPages, explicit VP disable, Showrunner enable/revoke and inactive login.
- [ ] Review/deploy and validate synthetic actor role matrix. Provision a real account only for an explicitly designated existing member; do not guess an operator or reset unrelated accounts.
**Rollback:** compatible source/preset revert; preserve member/profile identity and audit. Revoke only the introduced capability if necessary.

### MR-J — Chapter-scoped legacy PPT replacement and private assets

**Branch/worktree:** `fix/bni-private-ppt-boundary`, `.worktrees/bni-private-ppt-boundary`.
**IDs:** B12-T01/T10 plus all 109-route acceptance. **Dependency:** A; D for storage/migration preservation; schema lease.
**Files:** B12 exact legacy handlers, PPT Builder/VisitorList/weekly countdown/audio consumers, private uploads/lookup; new `ppt-draft`, `countdown-video`, `ppt-assets/[assetId]` chapter routes and `ChapterPptDraft` model.

- [ ] Prove legacy calls/global state; test scoped independent A/B drafts/assets and revision 409.
- [ ] Preserve PPT Builder UI while replacing global mutable backend; migrate all inventoried callers to authorized scoped routes/jobs.
- [ ] Copy/hash private assets to managed persistent namespace and verify every reference before removing direct public exposure; preserve expressly public profile media.
- [ ] Retire four legacy routes with 410 and no proxy; keep renderer internal. Verify scope/capability on remaining routes.
- [ ] Run route/browser/asset/traversal tests plus actual generated deck; review/deploy and complete B12 denials/cache/consumer receipt.
**Rollback:** compatible scoped implementation/fix-forward; do not re-expose private globals or erase original copied assets to recover preview.

### MR-K — Dormant commerce contracts, schema and calendar pricing

**Branch/worktree:** `feat/bni-commerce-foundation`, `.worktrees/bni-commerce-foundation`.
**IDs:** B13/B14/B16/B18/B19 helper/schema cases. **Files:** new quote/calendar/settlement/reservation/entitlement/onboarding/signature helpers and their tests; schema/models named in those B sections; legacy entitlement classification dry-run. Existing live entrypoints/UI retain behavior until L integrates atomically.

- [ ] Write pure quote/proration/scope/rounding tests and disposable Postgres reservation/order/one-time races first.
- [ ] Add immutable quote/rule/event/attempt/onboarding/service fields/models with legacy defaults; preserve historical effective entitlements using the reviewed manifest, no fabricated payments.
- [ ] Implement actual-day fixed-calendar helper, optional 500000 paise service, formulaINR_V1 and eligible-line allocations.
- [ ] Implement transaction services/provider verification adapters; no provider/mail calls in unit/integration tests.
- [ ] Validate migration against disposable legacy fixtures and preservation manifests; review/release expand-only dormant structures if independently compatible.
- [ ] Do not expose setup in public purchase, mutate voucher runtime rules or switch quote/order paths before L. `seedActiveModuleSubscriptions` must not grant a one-time service.
**Rollback:** leave additive dormant structures; revert unused helper code if needed. Do not run live DOWN SQL or reclassify legitimate subscriptions out of access.

### MR-L — Atomic commerce activation and payment recovery

**Branch/worktree:** `fix/bni-commerce-checkout-settlement`, `.worktrees/bni-commerce-checkout-settlement`.
**IDs:** All remaining B13/B14/B16/B18/B19 UI/route/provider cases. **Dependency:** A/D/K, C voucher-page lease, verified provider configuration.
**Files:** exact commerce UI/Admin/public/catalog/checkout/create-order/verify/activate/resume/renew/session files, the two purchase-quote routes above, webhook/reconcile route and scheduler/runbook named in the matrix.

- [ ] Wire server quote/order/settlement simultaneously; tests must cover old paid/pending and server zero orders before any feature activates.
- [ ] Offer optional setup/catalog states; normalize Admin voucher module keys/chapter IDs/rule versions; UI totals consume server quote only.
- [ ] Replace bypass/unpaid activation/renewal stubs, bind onboarding/session/order and keep every paid period/reference intact.
- [ ] Activate signed durable webhook/reconciliation and install/verify 5-minute internal worker. Test closed browser, failed then succeeded attempt, duplicate callbacks, late/out-of-order events and collected paid_review.
- [ ] Test initial/addon/seat upgrade/renewal contexts under fixed calendar policy, including midnight/leap days and no unexpected entitlement loss. No pending module/card UI can claim activation.
- [ ] Review/deploy as one coupled activation concern. Recover the two existing paid orders only after rereading persisted/provider bindings; never collect again to test recovery.
- [ ] Complete sandbox card outcomes. Operator enters any live card data directly in Zoho; preserve an explicit evidence-hold if actual card acceptance cannot yet be observed.
**Rollback:** compatible safe code/fix-forward; stop new checkout issuance if needed while retaining reconciliation/paid records. No reactivation of bypass routes, DB restore, fabricated payment or automatic new charge.

### MR-M — Seating data reconciliation/restoration

**Branch/worktree:** `fix/bni-seating-acceptance`, `.worktrees/bni-seating-acceptance`; reuse deployed code. **IDs:** B01,8 scenarios. **Dependency:** A/D release safety plus resolved member identities.

- [ ] Verify current workbook SHA and roster/draft version; use exact matches/approved aliases only. Current recorded SHA and eleven unresolved names are in the seating/master plan.
- [ ] Retain seats1/2; excluded visitor/vacant/blank positions create no assignments. Resolve remaining duplicates/identities through owner input, never guessed/new members.
- [ ] Run existing seating regressions and dry-run import preview. Record expected member IDs/locks/counts and immutable before-state.
- [ ] Apply reviewed draft changes with version guard; published seating remains immutable. Publish only the agreed arrangement, then verify UI/API/PPT ordered member IDs.
- [ ] If code is already correct, produce a guarded data/acceptance receipt instead of an empty MR. A newly reproduced source defect gets its own focused regression.
**Rollback:** restore only the guarded seating draft/order state if safe and no later owner edits; never roster/profile reset.

### MR-N — Exact red-shape correction

**Branch/worktree:** `fix/bni-weekly-red-shape`, `.worktrees/bni-weekly-red-shape`. **IDs:** B05,3 scenarios. **Dependency:** matched fresh-deck object; F lease only for shared renderer files.

- [ ] Generate/download fresh affected deck and identify slide/key/shape name/id/fill/bounds/z-order against the report.
- [ ] Freeze one assertion: remove the erroneous matched object, or correct the matched valid chrome's layer order. Do not use an either/or passing test.
- [ ] Implement the specific template/chrome correction and pin existing red branding/neighboring slides.
- [ ] Run B05 renderer/deck test, review/deploy and verify fresh download.
**Rollback:** renderer/code revert; no profile/layout data deletion. Object identification can proceed during other packets; it is not an owner approval gate unless the symptom cannot be matched.

## 6. TDD, review and release checks

The original matrix supplies118 named business scenarios. B20/B21 adds38, making156 business scenarios; preservation adds18 separate scenarios and the sweep defines18 parameterized families. Sweep SW01–SW23 has additional exact regression assertions. These are specifications, not a combined executed/pass count. The158/60/109 source counts are baseline counts; register new routes/pages and tests as packets add them.

Per candidate SHA:

```powershell
npm run lint
npx prisma validate
npx prisma generate
npx tsc --noEmit
npm run test:unit
npm run test:node
npm run build
```

Run affected pytest, shell deployment/backup harness, disposable Postgres and isolated Playwright groups specified by the packet. Required CI must pass for the final merged target. Any documented baseline failure needs reproduction on unchanged base plus proof the packet did not worsen it; no silent skip or `--no-verify`.

Reviewer checks spec, diff, actual handler/import coverage, tests and output artifacts; validates blockers by minimal reproduction. Fix material findings and rerun only affected checks before the required final gate. A logical helper mock cannot close real card/video/renderer/database concurrency acceptance.

For PPT compare deterministic fixture semantics: member IDs/names/order, slide keys/pages/numbering, shapes/bounds/z-order, media hashes/autoplay and package references. ZIP timestamps/generated IDs may differ; normalize only declared metadata. Name every intentionally changed section; unexplained changes are regressions. Real-profile dumps/decks remain protected outside tracked fixtures.

### Serial release lane

- [ ] Resolve and verify MR-R's confirmed SW04–SW06 script failures before trusting the campaign deploy/rollback lane. Use exact script-copy failure tests first, then controlled staging image/health evidence; no unchanged unsafe rollback retry.
- [ ] Rebase ready candidate on current target; verify manifest/contract/migration compatibility and run changed integration checks.
- [ ] Independent review approves; push/MR/required CI succeeds; coordinator merges to the verified deployment target `next`.
- [ ] Acquire one release lock. Inspect CI for existing `resource_group` or equivalent; current audited YAML has no demonstrated serialization. Plan a target-specific deploy `resource_group` and host-side `flock` around deploy/rollback/seed operations if absent, with `scripts/tests/test-deploy-helpers.sh` coverage.
- [ ] Build/deploy the exact current merged target SHA using the established pipeline. Inspect live routing/host rather than historical `.41`/main assumptions; no main cutover is part of this campaign.
- [ ] Keep fixed persistent volumes and compatible app/PPT images. Verify live health/version, issue flow, profile preservation and retained prior fixes before accepting another deployment.
- [ ] Record merged SHA, CI/build/deploy IDs, image digests, migrations, preservation hashes, actual acceptance and rollback floor. Release lock covers rollback and any catalog seed too.

If a release fails, diagnose and ship the smallest compatible correction while other isolated work continues. Preservation/security failure stops live activation queue; it does not erase worker progress. Do not retry an unchanged failed image without diagnosing its cause.

## 7. Broader sweep and scope control

The read-only source/targeted-probe sweep has now been performed by parallel agents and independently reviewed. Read the [23 accepted findings and tests](../audits/2026-10-03-bni-sweep-findings.md) and [218-file coverage ledger](../audits/2026-10-03-bni-sweep-coverage.csv). Do not repeat all discovery or treat source coverage as browser/DB acceptance. Revalidate changed source at Task0 and run the remaining isolated/final checks from the [sweep plan](2026-10-03-bni-broader-sweep-plan.md). It covers routes/pages beyond the109-route appendix.

Each finding receives a reproducible `SW-*` record, severity, exact path, input/expected/actual, chapter/actor/environment, evidence, proposed test and existing B/P linkage. The accepted registry contains12 additional product defects and11 known-requirement cases. B20/B21 are reserved for the owner's new role-default/bulk-linking requirements; keep SW IDs for audit defects and never renumber these business items.

The new-chat scope includes the accepted registry's necessary P0/P1 fixes through their listed owners and the finite additional P2 fixes through MR-B/D/K/L/S. Each gets its exact red/green tests and acceptance receipt. Policy observations and unproven cache impact remain evidence holds; do not invent fixes for rejected claims or expand into an endless cleanup. New unrelated findings beyond this registry need separate triage.

## 8. Remaining evidence and owner inputs

- **Resolved:** actual-day calendar proration. No additional term-policy question.
- **B20 source resolved:** copy all roles currently configured in exact canonical Kronos. Capture current sanitized definitions/mappings at execution; no new source-choice approval or stale55-role assumption. Publish affects future chapters only.
- **B01:** uncertain workbook identities/final arrangement still need exact reconciliation. The next chat asks a concise ID/seat question while other work continues.
- **B05:** exact reported red object still needs fresh-deck identification; this is a technical task, not an invitation to remove all red shapes.
- **B16:** exact callback cause, merchant sandbox/card evidence and operator-entered live-card acceptance. Mock success cannot close them.
- **B17:** feature can be completed with synthetic actors; real provisioning uses the explicitly designated existing member. Do not invent an operator if the chapter has none assigned.
- **Preservation:** backup/restore/live-write evidence must be produced at execution time; current mount inspection is only one layer.

These holds apply to the specific acceptance/data/account operation. Ready independent fixes continue. Do not label the entire campaign complete while required evidence remains.

## 9. Fresh-chat execution prompt

Copy this into a new chat opened at `G:\Projects\GoGreen`:

> Execute `docs/plans/2026-10-03-bni-parallel-execution-and-handoff.md` completely, together with its original19-item TDD matrix, B20/B21 detailed plan, profile-preservation plan, accepted23-record sweep RCA/tests and remaining sweep acceptance. This is the execution chat. Use native tools only, no MCPs. Preserve root/parked dirty work. Start Task0 from current verified `gitlab/next` and the actual serving target; do not assume stale hosts/branches/images.
>
> Work in parallel with the six-slot allocation and exclusive file/schema leases. Use isolated worktrees, TDD, independent review and one serial release owner. Complete ready items through merge, deployment and live verification without repeatedly asking me to approve routine steps. Keep Kronos profile/current/draft/pending/rejected/history/file data intact and prove restore/write/rollback continuity before claiming safety.
>
> Billing decision is final for first/signup and later purchases alike: actual remaining calendar days in Apr–Sep / Oct–Mar tenures, integer-paise rounding from configured full six-month costs; setup optional₹5000 once, never prorated or voucher-discounted. A November signup gets only the remaining Oct–Mar days. Follow all recorded seating and Showrunner/approval decisions. Ask only for genuinely missing identities/business choices or operator-only evidence, continue independent work while waiting, and never guess seating or card details.
>
> Initial broader discovery is already recorded; revalidate affected paths and execute its remaining DB/browser/provider/restore checks. Deliver the finite accepted SW01–SW23 registry through the named leases, including MR-R release-safety gate, MR-Q automation and bounded MR-S secondary fixes. Do not count rejected claims or stale test mocks as product defects. Implement B20 from all current Kronos role definitions with empty copied assignments and future-only versions; implement B21 bulk review/preview/atomic apply without silently replacing custom links. Maintain execution ledger and release receipts, update progress throughout, and close each item only after its stated layer of acceptance. Begin with Task0.

### Worker packet template

> Implement MR-<letter> from the handoff plan in its named worktree. Read only its linked B/P/S spec sections plus shared contract sheet. You own exactly the registered file manifest; no edits to another lease, root dirty tree or live DB. BaseSHA=<fresh coordinator SHA>, contract version=<ledger version>, dependencies=<accepted receipts>. Introduce the named tests first, record actual red/green, implement and run final candidate checks. Preserve profile data and old/new compatibility. Return commit/diff, test commands/results and limitations, schema/assets changes, rollback constraints and live acceptance instructions. The coordinator performs merge/deploy; do not independently replace the shared live containers.

## 10. Completion and cleanup

All21 business requirements and accepted SW records have individual implementation/acceptance receipts; profile preservation and remaining final sweep checks are verified; evidence holds are explicitly tracked; prior delivered fixes remain live. Record deferred findings and operator-only evidence honestly. Keep campaign backup bundles until accepted, preserve unrelated worktrees, and remove only clean merged campaign worktrees after verified release. Do not update the Codex memory folder without an explicit request. A document, passing local suite or green pipeline alone is not completion of the campaign.

## 11. Supplemental delivery families MR-O–S

These extend the original14 families. Every source file still has one writer; a family containing independent concerns is split into named sub-MRs, not one unrelated cleanup commit. All follow the same review/merge/deploy/preservation receipts.

### MR-O — Future-chapter defaults and safe local role lifecycle

**Branch/worktree:** `feat/bni-role-defaults`, `.worktrees/bni-role-defaults`. **IDs:** B20-T01–T18. **Dependencies:** Task0, MR-A live policy, MR-D preservation compatibility; one schema lease. **Spec/files:** exact contracts/manifests in the [B20/B21 plan](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md), sections2–4/9/10.

- [ ] Freeze current sanitized Kronos role/mapping V1 manifest; no assignees/member data.
- [ ] O1: additive schema, immutable versions, copy/publish/reconcile and bootstrap tests. Foundation can land dormant; activation waits for the consistent creation/lifecycle paths.
- [ ] O2/O3: provisioning/global editor and lifecycle/active-role consumers in parallel under disjoint leases. Assignments-page integration and auth/PPT edits have explicit sequential owners.
- [ ] Verify signup/Admin full-copy, future-only publication, no resurrection, history retention and real old-JWT revocation; existing profile/assignment hashes match.
- [ ] Review/integrate/deploy consistent capability; freeze rollback floor preventing old automatic repair or inactive-role authorization from returning.
**Rollback:** compatible image/source revert only; retain versions/events/provenance and live data. Never reseed/reset an old chapter or delete history.

### MR-P — Reviewed bulk slide linking

**Branch/worktree:** `feat/bni-bulk-slide-links`, `.worktrees/bni-bulk-slide-links`. **IDs:** B21-T01–T20. **Dependencies:** O1 version/schema contract, MR-A, B15/F rendering for preview. **Files:** exact section8 manifest in the [detailed plan](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md).

- [ ] P1 backend and P2 independent UI components proceed in parallel after typed contract freeze; no competing assignments-page writers.
- [ ] Implement six-template registry, pinned default recommendations, complete selection, atomic combined role save and batch preview/apply/undo with revisions/retained receipts.
- [ ] Prove real Postgres all-or-nothing ownership/races/replay/undo; keyboard/mobile/current preview and individual-edit compatibility.
- [ ] Rebase integrated UI on lifecycle changes; review/deploy controlled fixture and preserve current customized links/profile hashes.
**Rollback:** disable new entry or compatible code revert; restore only an unchanged batch via guarded Undo. No wholesale mapping/profile reset; retain receipts/revisions.

### MR-Q — Explicit BNI automation commands

**Branch/worktree:** `fix/bni-automation-commands`, `.worktrees/bni-automation-commands`. **IDs:** SW18/SW20; SW02/03 remain A/D-owned. **Dependencies:** MR-A credentials/worker action contract. **Files:** chapter `bni-fetch/status`, `bni-credentials/status`, `bni-schedule`, explicit job/reconnect command handlers; `src/components/bni-automation/*`; `worker/src/queue/scheduler.ts` and schedule reconciliation callers. Final manifest includes every `isEnabled:true` repair write found by native search.

- [ ] Write disabled-schedule repeated-GET and worker-reconcile assertions before changing logic.
- [ ] Distinguish NEVER_CONFIGURED from explicitly DISABLED; migrate existing false to preserved disabled state, not auto-enable. Missing credentials remains unconfigured/disabled.
- [ ] GET only reads; explicit authorized enable/validate/initial/backfill commands own mutations with retry-safe IDs. Credential-status foreign lookup rejects before query.
- [ ] Verify intended enable queues once; manual stop remains effective after polling/restart; UI reports state/errors without implicit repair.
**Rollback:** retain explicit disable state; compatible code revert must not restore auto-enable. No provider execution on rollback; never recreate deleted history.

### MR-R — Deployment and rollback safety gate

**Branch/worktree:** `fix/bni-release-safety`, `.worktrees/bni-release-safety`. **IDs:** SW04–SW06/S17. **Dependencies:** Task0 protected baseline and existing authorized native release target. **Files:** `.gitlab-ci.yml`, `scripts/deploy-zero-downtime.sh`, `scripts/rollback.sh`, shared lease/identity helpers and new `scripts/tests/test-release-failure-paths.sh`.

- [ ] Turn the three isolated reproductions into fix assertions; add failure propagation, preserved accepted-pointer and exact app/PPT image tests.
- [ ] Separate attempt from accepted receipt, scope optional cleanup exception, and make unhealthy rollback preserve serving replicas/fail nonzero.
- [ ] Add/verify target resource_group plus host lock across deploy/rollback/seed; assert target SHA/image pair. One release owner only.
- [ ] Verify scripts in shims, then controlled staging backup/readiness/rollback without production data reset. MR-R itself deploys from the reviewed patched script and explicit accepted current tag, not the unsafe stale pointer logic.
**Rollback:** keep healthy serving app/PPT pair; restore only reviewed script logic with correct accepted tag receipts. No DB/file restore over committed profile submissions.

### MR-S — Finite secondary fixes, split by concern

**Worktree families:** `.worktrees/bni-admin-analytics` / `bni-admin-navigation` / `bni-password-help` / `bni-calendar-date`. **IDs:** SW07/08/09/23 respectively. Branches `fix/bni-admin-analytics`, `fix/bni-admin-navigation`, `fix/bni-password-help`, `fix/bni-calendar-date`.

- S1 analytics: aggregate API + `admin/analytics/page.tsx`, hooks, count/error/SA tests. No list-first-page totals.
- S2 navigation: `admin/page.tsx` Global Settings target + browser navigation regression; coordinate global editor route with O2.
- S3 recovery help: `src/components/forms/LoginForm.tsx` and new `/forgot-password` help page using existing Admin-assisted reset instructions/action; public browser regression, no invented self-service reset API.
- S4 calendar integrity: shared strict parser plus attendance/meeting-report handlers and date/handler tests; coordinate chapter-action route owner. No repair of historical dates without exact record evidence.

Independent small source/test changes can proceed concurrently after their leases; merge/deploy ready concerns through the same release lane. SW10 retries join K/L; SW11 trusted OTP joins H/D; SW12 legacy upload joins D/J; SW13 copied profile URL joins B/D. Each has the exact assertions in the [accepted registry](../audits/2026-10-03-bni-sweep-findings.md).
**Rollback:** source revert per concern with data retained; no historical payment/profile/date rewrite or password mutation.
