# BNI master implementation and release plan

> **For agentic workers:** Execute this master with isolated worktrees, TDD, systematic debugging, independent review and verification. Parallel work is explicitly authorized. Use native tools only; no MCPs.
>
> **Plan date:** 3 October 2026, Asia/Calcutta.
> **Scope:** B01–B21, all accepted SW01–SW23 records, P01–P18 preservation and remaining S01–S18 acceptance. All implementation contracts and MR families are included below.
> **Current state:** consolidated plan; this chat has not started implementation. Entering the fresh-chat execution prompt below authorizes execution through review, merge, deployment and actual acceptance.

**Goal:** Make the BNI setup work as specified by implementing, integrating, merging, deploying and verifying all 21 business requirements and all accepted sweep defects, preserving every existing Kronos member/profile/draft/submission/history/file and legitimate payment/entitlement, with no known introduced regression or unresolved in-scope defect at completion.

**Architecture:** Keep the current Next.js/React Query, Prisma/Postgres and Python PPT/FFmpeg services. Centralize live chapter/action authorization, immutable server pricing/settlement, profile preservation, effective layout resolution and chapter-owned role/mapping changes. Independent source work proceeds in parallel; shared-file edits, migrations and releases have one owner at a time.

**Counts:** 21 business requirements with 156 named business TDD scenarios (118 original  + 38 new); 23 accepted audit records (12 additional defects  + 11 concrete existing-requirement cases); 18 preservation scenarios; 18 broader-sweep families. These are distinct kinds of coverage and must not be added into a claimed unique bug or passing-test count. The baseline inventory has 158 API files and 60 page files. The single-file appendix contains all 218 inventory records.

## How to use this single file

This file is the canonical execution entry and includes the complete normative contents of the six planning/specification documents. Follow the master controls below, then the relevant embedded part. Source links, old plans and domain probes are supporting evidence; the requirements, MR breakdown and test contracts do not require opening a second plan file.

The coordinator reads the controls, MR index and embedded delivery section. Each bounded worker reads only its packet, shared interfaces, relevant B/SW sections and preservation rules; it does not reload the entire master or conversation on every turn. Part 2 contains the original 19 exact RCA/file/test scopes; Part 3 adds B20/B21; Part 4 applies to every packet; Part 5 covers every accepted sweep defect; Part 6 lists outstanding acceptance layers. Appendix A gives the complete route/page baseline.

Embedded statements such as “planning only”, “not executed”, dated live versions and pending inputs describe the planning snapshot. They do not instruct an executor receiving the authorized execution prompt to stop after planning. Preserve evidence boundaries: a former passing mock does not close deployment, live playback, real transaction concurrency or payment acceptance.

If a historical embedded shorthand differs from a later amendment, use this order: latest explicit owner decision → these master controls → full B20/B21 and preservation/shared-interface contracts → exact B/SW requirement → packet summary. Resolve a technical inconsistency in the execution ledger before coding; never silently change a business decision or skip acceptance. Source changes since the snapshot require fresh RCA and current-base verification.

## Execution controls and autonomous recovery

1. **Establish the goal in the execution chat.** Use `create_goal` with the goal above, without a token budget unless explicitly supplied. Continue an existing same-objective goal rather than create a duplicate. This planning chat creates no active execution goal.
2. **Recover state first.** Inspect dirty root/worktrees, existing MRs, prior receipts, current authenticated GitLab target, serving app/PPT images, migrations and mounts. Use the existing global `GITLAB_TOKEN` noninteractively without printing/persisting it. Reuse valid work and resume incomplete tasks; do not repeat accepted work or reset an unrelated checkout.
3. **Preserve the data before risky delivery.** Capture a paired DB/media bundle and canonical protected-profile manifest outside Git, verify hashes and restore into scratch resources. Keep current live volumes and committed writes through image rollback. Existing missing files are separately recorded; retaining a reference is not proof of recovered bytes.
4. **Freeze leases and contracts.** Maintain one active writer per shared file/region and one schema owner. Use independent synthetic DB/volume/build/port contexts. Existing root/parked dirty work remains intact. No destructive live reset/seed, roster recreation, file pruning, volume replacement or stale DB restore.
5. **Use all available parallel slots sensibly.** With six slots keep one coordinator/release owner, three bounded writers, one focused research/test worker and one independent reviewer. Workers cannot independently deploy to the shared target. Replenish ready work when a slot frees; do not spawn uncontrolled nested workers or put two writers on the same page/schema.
6. **Solve technical blockers without routine approval.** Reproduce the blocker, inspect source/logs/receipts and verify its layer. Repair isolated fixtures, Prisma generation, dependencies, available DB/Docker/browser setup, ports, safe config, Git/rebase conflicts, environment compatibility or current deploy scripts within authorized scope. Diagnose each failed attempt; use bounded retries and then a safe alternative. A missing test fixture is a setup problem, not an application defect or reason to remove a guard.
7. **Resolve identity using evidence.** Use exact existing chapter/member IDs, authoritative workbook fields and authorized current roster/role/history records. Do not create members or guess a fuzzy match to unblock import. Preserve confirmed seats1/2. An irreducibly ambiguous row remains explicitly unresolved and cannot overwrite a known draft assignment; complete the independent code and other mappings while researching it.
8. **Use only real available authority.** Routine source fixes, reviews, merges, migrations, deployment and controlled acceptance are authorized by the execution prompt. Never defeat an approval rejection, authorization guard, profile OTP policy, required CI or payment-provider binding to get a green result. Missing credentials, explicit unknown member identity, externally restricted merchant/cardholder verification or an unresolved business choice cannot be invented. Exhaust safe available sources and alternatives before raising a concise blocker; continue all independent work.
9. **Fix release safety early.** MR-R's SW04–SW06 failures must be corrected and verified before relying on the campaign release lane. Isolated implementation continues while it is reviewed. Use one host/CI release lock and exact current merged SHA/app+PPT image identity; never stop healthy serving replicas merely because replacements started.
10. **Prove each change at the right layer.** Named real-handler red/green assertions, focused regression, required lint/typecheck/build/CI, independent review, real disposable-Postgres races where needed, preview/export and browser checks, then merge/deploy/live acceptance/preservation. Run affected checks after a relevant rebase; avoid repeating unchanged full tests without a new concern. Do not mark “fixed” from a helper mock or “deployed” from a local commit.
11. **Recover a failed release without losing newer data.** Retain healthy accepted containers, correct the identified fault, or perform a compatible exact-image rollback. Keep the newest DB and uploads. Never roll back DB contents over submissions made during release. A revoked/inactive permission may not return through an old incompatible image.
12. **Persist progress across turns and compaction.** Maintain sanitized execution ledger, lease/contract revision table, defect/acceptance records and release receipts with exact SHA/commands/results/limitations. Record useful checkpoints and next steps before interruption. New neutral messages steer the same goal unless explicitly cancelled; do not stop at offering to continue.
13. **Status is evidence.** Track planned → reproduced → red → green → reviewed → merged → deployed → accepted, plus a precisely scoped evidence-hold where required. Do not prefill success or equate a tested code capability with an unperformed real owner-data activation.
14. **Completion is strict.** Mark the goal complete only when all required B/P/SW checks and required acceptance layers pass, live flows work, data preservation comparisons are clean and no known introduced regression remains. A genuine external evidence hold keeps the relevant acceptance open. Apply the platform goal-status rules if a hard blocker recurs; never manufacture a complete result to satisfy autonomy.

## Locked owner decisions

- Native local/GitLab/SSH tools only, no MCPs. Parallel implementation, with the coordinator carrying every ready fix through merge/deploy/acceptance without repeated routine permission requests.
- Seating is members only. VISITOR/Vacant Category/blanks create no seat assignment or reservation. Only explicit person/role/seat locks; import creates no locks. Occupied unlocked seats swap; empty destinations move. Shuffle includes the complete active eligible chapter roster, and displayed member names are alphabetical. Preserve approved seats 1 and 2 identities; do not guess uncertain workbook matches.
- Exact public slug/token resolves its own chapter; no first-active/reference/clone fallback. Private actions/cache/nested IDs are chapter and live-actor scoped. Inactive/revoked sessions cannot continue privileged actions.
- Kronos/test-kronos left profile branding uses the supplied LT20 image permanently in the source build. Other chapters retain their own logo policy. Never delete profile data to fix identity/logo/media.
- Approved weekly media drives PPT. Preview/current theme is identifiable; layout editing, linked Slide Manager changes and export share the effective source. Video occupies the Admin-defined box/fit. Identify the exact reported red object before changing it. Champion photo/name output must be complete and readable across pages.
- Profile OTP toggle: ON requires trusted member-bound verification; OFF intentionally bypasses that chapter's profile verifier. Admin chooses whole-profile approval delegation; Showrunner has an existing-member login, PPT scope and no approval by default.
- Traffic lights default to In Progress. For the recorded October 2026 example: Past Apr–Sep, In Progress May–Oct, Projected Jun–Nov. Reporting windows remain separate from pricing tenures.
- Both first/signup and later recurring module purchases use actual remaining days in fixed Apr–Sep / Oct–Mar IST tenures, integer paise/HALF_UP from the configured full six-month price. No rolling six-month purchase period or flat 5/6 shortcut. Example: Nov 1, 2026 PPT ₹15,000 → 151/182 days → ₹12,445.05 before voucher. Setup stays ₹5,000.
- Full-cart fixture amounts such as TL ₹7,200 + PPT ₹15,000 apply at the first day of the fixed tenure (freeze Apr 1 / Oct 1 for those examples) or to an immutable historical accepted quote. Mid-term new quotes use the actual-day fixture. Never change the collected amount or dates of a historical order to match today's pricing policy.
- PPT setup is optional, one-time per chapter, purchasable later, never prorated or voucher-discounted. Other available modules remain independently purchasable later. Voucher scope/quotas/validity/type are configured, not inferred from coupon name. TEST1RS's saved₹1 rule is legitimate evidence; binding/allocation/settlement still needs repair.
- Initial global role defaults copy **all roles currently configured in exact canonical Kronos**, without holders/accounts/member/profile/asset data. Freeze the current sanitized metadata manifest at execution. Future published versions affect only new chapters; local old chapters manage/deactivate/delete safely with history retained. Do not reseed intentionally removed roles.
- Bulk slide suggestions are reviewed before atomic Apply. Preserve existing mappings by default, support all valid templates, preview with the real effective source, reject ownership/stale conflicts and keep retry/undo receipts.

## Master MR index

MR-A–S are 19 delivery families, not a promise of exactly19 merge requests. Split independent concerns into bounded named MRs; never bundle unrelated repairs or split an inseparable activation into a broken live intermediate state. Data/evidence-only work may need a guarded receipt rather than an empty source MR.

| Family | Planned concern / requirement | Accepted sweep additions | Gate before release |
|---|---|---|---|
| MR-A | Live chapter/actor/action boundary, nested ownership and cache; B12/B02 | SW01/02/16/18/19/22; coordinate J/Q/M/D | Task0; exact actor/verb denials and own success |
| MR-B | Canonical public resolution and permanent LT20; B02/B03 | SW13 copied member form link | Current reviewed delta, canonical chapter, preservation |
| MR-C | Controlled voucher checkbox flow; B04 | Existing known selection crash | Actual Radix/form regression |
| MR-D | Append-only profile/media preservation and approved payload; B07/P01–P18 | SW02/03/12/21; coordinate A/J/I | Backup/restore, compatibility bridge and zero data loss |
| MR-E | Shared In Progress/reporting windows; B11 | SW17 wrong chapter's latest month | MR-A scope and current period fixture |
| MR-F | Effective layout, selected theme, preview/edit/video geometry; B06/B08/B15 | SW15 with J | MR-A/D, real preview/export/media parity |
| MR-G | Complete champion photo/name pagination; B09 | Retain existing champion cases | F shared-renderer lease/contract |
| MR-H | Chapter OTP and retained form input; B10 | SW11 trusted recipient override | MR-A/D, trusted recipient/grant and policy tests |
| MR-I | Showrunner/member login and Admin approval policy; B17 | SW21 settings merge with D; O live role effects | MR-A/H/D, current grants not stale JWT |
| MR-J | Authorized PPT legacy migration/private assets; B12 | SW01/12/14/15/16, coordinated leases | MR-A; no anonymous/foreign data or mutation |
| MR-K | Dormant quotes/vouchers/calendar/service contract; B13/B14/B18/B19 | SW10 safe payment retry path | Frozen schema and immutable server pricing |
| MR-L | Bound atomic purchase/payment activation/recovery; B13/B14/B16/B18/B19 | SW10 with K | MR-A/K/C, real DB/provider evidence |
| MR-M | Seating data reconciliation/restoration; B01 | SW22 auxiliary member ownership with A | Exact verified member mappings, guarded before-state |
| MR-N | Exact weekly red-object repair; B05 | No blanket color removal | Matched fresh-deck shape; F lease as needed |
| MR-O | Role version/schema/provisioning/global editor/local lifecycle; B20 | Known lifecycle/JWT gaps from role RCA | O1 foundation; A/D/K identity contracts; no reseed/profile loss |
| MR-P | Registry/recommender/batch preview/apply/undo/UI; B21 | Existing null-template/two-option/split-save RCA | O1 schema/version, A, B15/F preview; one assignments owner |
| MR-Q | Read-only status and explicit automation commands | SW18/SW20 | A service/capability guard and persistent manual-disable state |
| MR-R | Release/rollback/accepted-pointer safety | SW04/SW05/SW06 | Early shim red/green then exact-image staging; gates other releases |
| MR-S1 | Admin analytics aggregate totals/errors | SW07 | SA-only real aggregate and201-row fixture |
| MR-S2 | Correct Global Settings navigation | SW08 | Correct route and SA/non-SA browser checks |
| MR-S3 | Working password-recovery help flow | SW09 | Existing authorized Admin-assisted reset workflow |
| MR-S4 | Strict calendar dates for attendance/reports | SW23 | Shared strict parser and both handler assertions |

O1/O2/O3 and P1/P2 in the embedded spec are bounded work packets with exclusive manifests. The coordinator decides whether to merge a dormant compatible foundation independently or release the inseparable capability as one MR. Activation never precedes its mandatory consistency/security/preservation dependencies.

```mermaid
flowchart TD
  T[Task0 baseline preservation and leases] --> A[MR-A live chapter boundary]
  T --> D[MR-D profile preservation]
  T --> R[MR-R release safety]
  T --> K[MR-K dormant commerce]
  T --> Small[MR-B C E and S independent source work]
  A --> J[MR-J legacy PPT/assets]
  A --> Q[MR-Q explicit automation]
  A --> H[MR-H OTP]
  D --> H
  H --> I[MR-I permissions]
  A --> F[MR-F layout preview video]
  D --> F
  F --> GN[MR-G N exact PPT output fixes]
  A --> O[MR-O role defaults and lifecycle]
  D --> O
  K --> L[MR-L settlement and purchase]
  A --> L
  O --> P[MR-P bulk linking]
  F --> P
  R --> Release[One serial release and acceptance lane]
  D --> Release
```

Graph edges express integration/activation dependencies, not a ban on parallel tests/research or independent components. This is a finite campaign: rejected RSVP/negative-take/own-layout-bootstrap claims are not bugs to “fix”. Triage newly reproduced critical failures in these workflows with a scoped test; log unrelated new feature ideas separately.

## Fresh chat execution prompt

Copy the following into a new chat opened at `G:\Projects\GoGreen`:

```text
Execute docs/plans/2026-10-03-bni-master-execution-plan.md completely. This is the execution chat, and I authorize implementation, review, merge, migration, deployment and controlled verification within that plan.

Establish an active goal with this objective (omit token budget unless I supply one): Implement, integrate, merge, deploy and verify B01–B21 and every accepted SW01–SW23 defect so the BNI setup and its known workflows work as specified, preserving all existing Kronos profile/member/draft/submission/review/history/media and legitimate paid state, with no known introduced regression. Complete P01–P18 and the remaining applicable S01–S18 acceptance checks. Do not mark the goal complete until required evidence and live acceptance actually pass.

Use native tools only, no MCPs. Start Task0 by recovering prior work/receipts, verifying the current GitLab deployment target and serving app/PPT images, and protecting the dirty root and parked worktrees. Use existing GITLAB_TOKEN/authorized native access without exposing secrets. Create and verify the protected DB/media backup and scratch restore before risky delivery. Read the master controls/MR index; workers read only their embedded packet, shared contracts and mandatory preservation rules.

Work in parallel with isolated worktrees and up to six available slots: one coordinator/release owner, bounded writers, focused test/research work and an independent reviewer. Keep exclusive file/schema leases and serialize live migrations/deployments. Fix MR-R release/rollback failures early. Carry each ready concern through real TDD, review, required CI, merge to the actual current target, deploy the tested merged SHA and verify the actual user flow. Do not stop at a plan, local patch, draft MR, green mock or request for routine merge/deploy permission.

Unblock technical failures autonomously: inspect evidence, reproduce, repair isolated test/environment/dependency/config issues, resolve/rebase Git conflicts, use safe available alternatives and update the ledger. Do not retry an unchanged failure indefinitely. Never disable guards/OTP/CI, invent provider success, guess member identities, reset a roster/database, prune profile files, replace live volumes or restore stale data to force progress. Preserve healthy serving containers during a failed release and retain all newer submissions during compatible image rollback.

All recorded business decisions are fixed: actual-day Apr–Sep/Oct–Mar proration applies to first and later purchases; optional once-per-chapter PPT setup is ₹5000 and never prorated/voucher-discounted; reporting defaults to In Progress with its separate rolling windows; seating is member-only with explicit locks and complete active-member shuffle; new-chapter role defaults copy all current canonical Kronos roles with empty assignees and future-only revisions; bulk links preserve customized mappings unless explicitly reviewed for replacement; Showrunner is an existing-member login with Admin-controlled approval delegation.

Use authoritative existing records to resolve data questions. Do not require my help for routine implementation, sequencing, tests, rebases or releases. Only raise a precise irreducible blocker after exhausting safe available evidence/access, such as an unprovable identity or cardholder-only verification, and continue every independent task. Do not fabricate acceptance or silently skip that requirement.

Maintain sanitized execution/lease/release/acceptance ledgers and checkpoints across turns and compaction. Give concise progress updates during active work. At completion provide each accepted requirement/finding, exact merged/deployed SHA, tests and live-flow evidence, preservation comparison, rollback floor and any genuine remaining evidence hold. Begin now with Task0 and continue until the objective is achieved or a genuine hard blocker meets the platform's goal-status rules.
```

## Consolidated sections and evidence manifest

The source hashes below identify the planning snapshots embedded in this file. Runtime/base/source drift is checked again during Task0 and before every release. Update the master or record a named accepted contract amendment if implementation reveals a necessary technical correction; a mere stale statement is not authority to skip work.

| Embedded part | Source snapshot | SHA256 |
|---|---|---|
| Part 1 | `docs/plans/2026-10-03-bni-parallel-execution-and-handoff.md` | `049dee79cfeea19366b7d7c27397246fede2b24a4d6f980e070c48669db2e6bd` |
| Part 2 | `docs/plans/2026-10-03-bni-tdd-implementation-matrix.md` | `c05ae3435cd4e78645228334b111856bd37ed16abe1f6815333533995c2663cf` |
| Part 3 | `docs/plans/2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md` | `fbf842395155945dee22290242db855c6adfeb03698bde01a368f9008c756142` |
| Part 4 | `docs/plans/2026-10-03-bni-profile-data-preservation-plan.md` | `eb1f456ffe798c837ec03f3eebf4edae805ac13b1334cd36aa398ed938273e16` |
| Part 5 | `docs/audits/2026-10-03-bni-sweep-findings.md` | `6b1d6c0dbacd57f64324d1b69447b7af4ca8562a46dabc8fe7e5ce78fd7dd733` |
| Part 6 | `docs/plans/2026-10-03-bni-broader-sweep-plan.md` | `31ec45e7fbca03216cb251e91b0f6f5d556f2d10196bc56f586098889b9300f4` |
| Appendix A | `docs/plans/2026-10-03-bni-sweep-route-page-inventory.csv` | `9a9e4265c98086621461095b64fe069a4f4cec33a1b2c7b74b0b90da8c6875cb` |


## Part 1 Delivery packets dependencies and release ownership

> **For agentic workers:** Use `superpowers:subagent-driven-development` or `superpowers:executing-plans` task-by-task, with isolated worktrees, TDD, review and verification. The owner explicitly chose parallel work. Dispatch concurrent writers only for exclusive file sets; this overrides any generic sequential-task convention.

>

> **Mode:** Planning only2026-10-03. Application changes, merges, migrations and deployment happen in a separate new chat.

> **Scope:** All B01–B21, mandatory profile preservation, and the accepted broader-sweep defects. Original MR-A–N plus supplemental MR-O–S are delivery families; bounded subtasks may need separate concerns/MRs, and a data/evidence-only family does not require an empty code MR.


**Goal:** Execute the existing fixes concurrently, preserve every Kronos profile submission/file, and carry each ready change through review, merge, deployment and actual live acceptance.



**Architecture:** Retain the app/Python service and existing repaired components. Freeze shared authorization, profile, layout and commerce interfaces; use exclusive write manifests, a serial migration/release lane and continuously replenished worker slots. Deliver compatible changes as they become ready.



**Tech Stack:** Next.js/React Query, Prisma/Postgres, Python PPT/FFmpeg, Vitest/Node/pytest/Playwright, GitLab REST and native SSH.



**Spec:** [Original19-item RCA/TDD matrix and extension index](2026-10-03-bni-tdd-implementation-matrix.md), [B20/B21 detailed plan](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md), [profile preservation](2026-10-03-bni-profile-data-preservation-plan.md), [broader sweep](2026-10-03-bni-broader-sweep-plan.md), [accepted sweep RCA/tests](../audits/2026-10-03-bni-sweep-findings.md), and the owner's fixed Apr–Sep/Oct–Mar actual-day proration decision2026-10-03.


### Global constraints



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



### Review focus



| Failure mode | Owner/test gate |

|---|---|

| A public form submitted during deployment or rollback is overwritten/deleted | MR-D, P04/P12/P15 and preservation comparison on every release. |

| An old role/cache/URL reveals another chapter | MR-A/J/I, B02/B12/B17 and S01–S04. |

| Provider succeeded but retry/another callback charges or provisions twice | MR-K/L, B14/B16/B19 real Postgres races and provider binding. |

| Preview looks correct while downloaded video/layout differs | MR-F/N, B05/B08/B15 actual renderer/deck tests. |

| Day-boundary/leap rounding overcharges a later module or changes paid dates | MR-K/L, B19-T07/T08 and integer-paise calendar tests. |



### 1. What the older plans teach



These recommendations come from actual local plans, not a generic parallel-work template.



| Prior plan | Retain | Improve here |

|---|---|---|

| [R13](2026-05-08-ppt-round13-lifecycle-consolidation.md), sequencing175–195 | Separate worktrees; dependency on shared Slide Manager file; foundation before seating fan-out | Every file has one current writer. Subtasks sharing a page/hook are not concurrent implementation owners. |

| [R15](2026-05-27-ppt-round15-improvement-opps.md), sequencing178–194 | Schema/backfill foundation; explicit rebase order | Freeze interfaces first and transfer shared-file leases; avoid discovering combined behavior only in the final rebase. |

| [R16](2026-06-08-ppt-round16-font-resize.md), sequencing72–82 | Hotfix first; independent work begins alongside it | Merge order follows dependencies/overlap/readiness. A UI-before-PPT convention does not delay an independent ready fix. |

| [Wave1](2026-06-20-dev-features-wave1.md),13–25/33–63 | Complete file manifests, three owners, additive migrations and migration revalidation | Reserve review capacity and continue through deployment, matching the current owner instruction. Historical “do not merge” scope does not apply. |

| [Wave1 review](../audits/2026-06-20-wave1-review-verdict.md),12–24 | Verify reviewer findings against source/reproduction | Require executable proof for blockers; do not change code for an unsupported claim. |

| [House style](PLAN_STYLE_GUIDE.md) | Stable decisions, baseline, DAG, per-MR tests/rollback and fresh-chat prompt | Always revalidate live target/base, even within24hours. Do not claim all evidence is resolved. Keep real profile backups out of Git. Compare PPT semantics rather than nondeterministic ZIP bytes. No automatic memory writes. |



#### Speed choices



- Share one sanitized baseline/test fixture pack and contract sheet. Workers read their packet plus affected spec sections, not the whole transcript.

- Start source research/tests for dependent packets while they await a contract; activate dependent code only after the contract is integrated.

- Use changed-area tests during the red/green cycle, full required gates once per final candidate SHA and affected checks again after a rebase changes behavior. Do not rerun unchanged full builds on every test edit.

- Reuse package download caches and Docker layers; keep separate node_modules/Prisma clients/`.next`, databases, output directories and ports per worktree. Never share mutable build output.

- Run Node and Python checks concurrently when their fixtures are independent. Serialize DB tests only if they share a database; preferably provision separate disposable DBs.

- Reserve a fresh reviewer slot. A ready MR must not wait behind five writers who all need review simultaneously.

- Group only coupled changes that cannot ship correctly alone, particularly commerce activation. Keep small checkbox/logo fixes independently releasable.

- Measure actual queue/build/test/deploy times in the ledger; optimize repeated dominant cost after evidence, without dropping checks.



### 2. Current baseline and execution drift check



Verified read-only, 2026-10-03:



- Root: dirty `next@8f19e3a1`; preserve it.

- Audited deployed ancestry: `.worktrees/seating-recovery@b5d5571e`; target/live health `4140c98a`, statusok.

- Live app/PPT containers `bni-tlr-app-313` and `bni-tlr-ppt-service-313`, both image4140c98a, on `sasha@192.168.10.61`.

- Reviewed logo/public resolver: `.worktrees/profile-lt20@3330a3e8`, previously DraftMR309, not demonstrated deployed.

- Parked media work: `.worktrees/weekly-member-media@c6e6066e` with uncommitted delta; tests/source are useful but not release evidence.

- Source inventory:158 API route files and 60 page files;109 chapter/PPT/master-layout routes have their separate [authorization appendix](2026-10-03-bni-api-isolation-test-inventory.md).

- Persistent profile/photo/upload mounts were verified; full bundle/restore and no-loss release tests remain required.



#### Task0 — Coordinator pre-flight and contract registration



**Files to create during execution:** `docs/audits/2026-10-03-bni-execution-ledger.md`, `docs/audits/2026-10-03-bni-release-receipts.md`, `artifacts/bni-execution/<runId>/` sanitized receipts, plus isolated test config from the matrix. Raw backups use the separate protected root.



- [ ] Read the master controls and relevant embedded specification sections; recover existing receipts/worktrees before any new implementation.

- [ ] Record `git status --short`, worktree heads, current GitLab target SHA/MR state, live health/app/PPT image digests and current migrations/mounts. Do not print connection secrets.

- [ ] Fetch safely with the existing token; create missing worktrees from current `gitlab/next`. Do not force-reset, stash or delete an old dirty checkout.

- [ ] Complete the preservation capture/restore gate in its document. Missing/unverified required assets/backups are explicit defects, not a reason to fake a protection receipt.
- [ ] Install isolated dependencies/configuration once per worktree and record actual baseline failures. Old notes about cron-parser, Prisma generation or Windows builds are hypotheses to recheck, not blanket exemptions.

- [ ] Freeze the interfaces below and table of leases before writers begin. Register all planned schema fragments and the migration lane.

- [ ] Initialize each B/P/S item as planned, reproduced, red, green, reviewed, merged, deployed, accepted or evidence-hold with exact artifact/commit references. No prefilled success.



Repeat the bounded base/target/migration/mount check immediately before every merge/deploy. Ordinary source drift is handled by rebase and checks. Ask only for an unresolved business/identity choice; routine rebase does not require owner permission.

The first capture uses native pg_dump/file archives and a temporary read-only exporter/verifier in protected artifact storage; Task0 does not depend on MR-D's not-yet-created production helper. Rehearse against scratch resources and retain exact commands/manifests. MR-D promotes that validated tooling into reviewed scripts/tests. Existing missing media is recorded with its before-state/recovery finding; a complete bundle must preserve everything that actually exists and retain every reference, without claiming missing bytes were recovered.


### 3. Shared interfaces and ownership



Signatures below are planned. The matrix names their exact source locations; these parameter/result decisions supersede its shorthand signatures without changing behavior.



#### Authorization — MR-A owner



`authorizeChapterAction(session, chapterId: string | null, capability: ChapterAction): Promise<AuthorizationResult>` in new `src/lib/authorization/chapter-action.ts`.



`AuthorizationResult` is `{ok:true, actor:{userId,chapterId,memberId,capabilities,permissionRevision}}` or `{ok:false,response:NextResponse}`. Actions include `member.read`, `ppt.read`, `ppt.edit`, `ppt.generate`, `seating.edit`, `profile.review.approve`, `billing.manage`, `settings.manage`, `chapter.manage`, `roles.manage`; extend the typed registry only for reviewed operations. `roles.manage` is authorized Chapter Admin/explicit-context Super Admin only. Live active-user/grant/action policy is authoritative. Missing session401, wrong chapter403, absent explicit Super Admin context400; callers constrain nested lookups to authorized chapter and return404 for foreign/missing records.


Create a verb/action/role mapping beside the route inventory. Admin/Super Admin operate only in explicit authorized context; Showrunner gets defined PPT/seating dependencies, not member/role administration or billing. VP review follows chapter policy. Other LT permissions retain reviewed existing workflows within their chapter; no unspecified role receives a new capability by default.



#### Profile — MR-D owner



Use the exact envelope, result, revision/state, idempotency and compatibility contracts in the [preservation plan](2026-10-03-bni-profile-data-preservation-plan.md). New `normalizeApprovedWeeklyMedia(profile): {mode:'NONE'|'PHOTOS'|'VIDEO',photos:string[],video:string|null}` in `src/lib/ppt/approved-weekly-media.ts` handles approved data only; no draft/pending substitution. MR-F consumes it. Absent old fields preserve existing values during profile update; explicit null/empty is a deliberate change with history retained.



#### Chapter settings — profile owner, then MR-I lease



New `patchChapterSettings(tx, chapterId, patch:Record<string,unknown>): Promise<ChapterSettings>` in `src/lib/chapter-settings.ts` merges only validated owned keys under a row lock. OTP and role-policy operations use it in the same transaction as their audits. Arbitrary object replacement is forbidden. Existing layout/scoring settings survive concurrent updates.



#### Layout/rendering — MR-F owner



Extend existing effective-layout resolver to `resolvePresentationSource({chapterId,slideId,previewMode:'current'|'draft',draftDocument?}): Promise<ResolvedPresentationSource>` at the existing resolver boundary. Result carries resolved document/source option, approved typed data and owned assets; draftDocument is permitted only for authenticated validated draft preview and never persisted. Preview and actual export both consume the same resolved result. Per-slide override wins; selected preset/CUSTOM applied snapshot next; blank fallback last.



Keep the existing public renderer payload shape and add typed `mediaFit:'contain'|'cover'` defaultcontain. Weekly video occupies only the Admin's `product_media` bounding box. Python derivative cache key includes source/duration/dimensions/fit; compatibility defaults keep old callers working.



#### Commerce — MR-K/L owner



`quoteChapterPurchase(input: PurchaseRequest, actor: BillingActor, at: Date): Promise<CheckoutQuote>` in `src/lib/billing/checkout-quote.ts`. Actor is authenticated chapter billing context or verified pending-onboarding capability. Input supplies selections/context/voucher, never authoritative price, currency, chapter grant or periods. Quote is persisted/versioned and includes chapter/customer, context, catalog/rule versions, line periods/day counts, integer-paise allocations, total/currency, expiry and reservation state.



Add POST `src/app/api/chapters/[chapterId]/purchase-quote/route.ts` for authenticated Billing and POST `src/app/api/public/signup/quote/route.ts` for bound pending onboarding. Both call the same helper. New `CheckoutQuote` stores id/chapter/actor-or-onboarding/context, immutable payload/hash/catalog/rule versions/amount/currency, createdAt/expiresAt and optional unique acceptedCheckoutReferenceId. Quote preview performs no provider call, activation or voucher-capacity reservation. Reserve capacity only when create-order accepts the quote under transaction; do not hold a quota each time the UI checkbox changes.



`create-order` takes `{quoteId,idempotencyKey}`; it rechecks actor/onboarding binding, quote expiry/current catalog/rule/eligibility, then binds one PendingCheckout/provider session. Client module/price overrides reject400; foreign quote404; stale unaccepted quote409. An accepted checkout retains its original quote through reconciliation. PurchaseStub cancels obsolete preview requests and renders only the latest chapter/selection quote. Add real-handler tests for both quote endpoints and their no-provider/no-reservation behavior.



`settleCheckout({checkoutId,verifiedProviderFacts?,verifiedZeroQuote?}): Promise<SettlementResult>` in `settle-checkout.ts`. It loads persisted state and returns completed/replayed/pending/paid_review; only verified terminal success or server-owned zero order can complete. Browser, webhook and scheduled reconciliation share it. Exact immutable provider/chapter/customer binding and transaction constraints are in B16.



New `getCalendarTenure(at:Date): {startDate,endExclusiveDate,tenureDays,remainingDays}` and `prorateTenurePaise(fullTenurePaise:number,remainingDays:number,tenureDays:number): number` in `calendar-tenure.ts`. Use Asia/Kolkata, actual calendar days and rational HALF_UP arithmetic. Fixed windows `[Apr1,Oct1)`/`[Oct1,Apr1)`; purchase day included. Oct 3, 2026 is 180/182;₹15000→₹14835.16. Vouchers apply after proration; setup remains 500000 paise. Unaccepted quotes expire at min(now+30minutes,next IST midnight); paid historical quotes are never repriced. Store policy `FIXED_HALF_YEAR_ACTUAL_DAYS`. New initial/later/expired-renewal recurring quotes use this policy; early renewal preserves unused paid time as B19 specifies. Seat upgrades charge only additional seats for the quoted remaining period, without rebuying paid seats.



Configured voucher trial-day overrides retain their explicit quoted duration; show trial expiry separately from the normal calendar tenure and preserve historical trial grants. They do not change the normal monetary proration basis or give setup a term. Accepted orders keep their quoted amount/benefit dates until provider session expiry. A late processing callback uses verified provider success time; payment outside an already ended quoted benefit period goes to paid_review, with no silent repricing, new charge or fabricated future term.

Owner clarification, 2026-10-03: first/signup purchases are prorated exactly like later purchases. On Nov1,2026 a full-tenure PPT line₹15000 costs₹12445.05 (151/182 days); Nov15 costs₹11291.21 (137/182 days), both before vouchers, ending Apr1,2027. Setup remains₹5000. Keep Admin/catalog base prices labelled as full six-month prices; show full cost, remaining/total days and actual payable in chapter quotes. Do not modify catalog prices monthly or use a flat5/6 ratio. Add these first-signup and later-purchase fixtures to B19-T07 and quote/checkout UI/API tests.


### 4. Concurrency model and leases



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



#### Dependency graph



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



### 5. Delivery packets



Every packet uses this exact cycle: scoped baseline → named red assertion against unchanged base → minimal implementation → focused green/regression → commit/review → rebase/gates → merge/CI/deploy → issue-specific live acceptance/preservation receipt. Already deployed seating tests remain green; do not break working code to manufacture red.



#### MR-A — Mandatory chapter boundary and actor cache



**Branch/worktree:** `fix/bni-chapter-boundary`, `.worktrees/bni-chapter-boundary`.

**IDs:** B12-T02–T09; B02 dashboard regression. **Dependency:** Task0.

**Files:** existing `src/lib/chapter-api-access.ts`, new `src/lib/authorization/chapter-action.ts`; `src/lib/auth.ts`, `src/app/providers.tsx`, `src/contexts/ChapterContext.tsx`, identity-sensitive hooks; private chapter/PPT/master-layout handlers named in the 109-route appendix. Legacy410/consumer migration belongs to J.



- [ ] Freeze helper/action registry; write helper and actual-handler denials including LT/Super Admin/revoked sessions and zero sensitive calls.

- [ ] Apply scoped nested lookups and live revocation; preserve intended own-chapter positive workflows.

- [ ] Implement actor/chapter query keys, logout reset and cancellation of slow previous-chapter results; test real identity transitions.

- [ ] Run B12 focused commands and actual route-local tests/HTTP role matrix. Resolve each appendix row's candidate capability to an explicit mapping.

- [ ] Review/deploy/verify unauthorized requests and two-chapter switches. B12 remains open until J/private assets also pass.

**Rollback:** revert the merged code through normal pipeline; keep data/schema/volumes. Never restore an old cache snapshot or grant foreign access to fix navigation.



#### MR-B — Exact public chapter and permanent LT20



**Branch/worktree:** reuse reviewed `fix/profile-lt20` only if clean/current; otherwise `fix/bni-public-chapter-logo`, `.worktrees/bni-public-chapter-logo`.

**IDs:** B02/B03,8 scenarios. **Files:** `src/lib/public-token.ts`, chapter logo helpers, `src/app/profile/[token]/page.tsx`, `[memberId]/page.tsx`, `PublicBranding`, bundled LT20 asset and existing tests listed by B02/B03.



- [ ] Revalidate MR309/diff; introduce its test delta on current base and verify exact-slug versus real-kronos1 cases.

- [ ] Integrate reviewed source/asset without copying unrelated stale files. Preserve profile payload/token/URL and query period.

- [ ] Run both public-profile and branding test groups, review and deploy.

- [ ] Verify `/profile/kronos` and member form show LT20; real other chapters keep their own logo. Capture data-preservation comparison.

**Rollback:** compatible source revert/previous safe image with the known LT20 asset retained; no profile edits.



#### MR-C — Voucher controlled-checkbox repair



**Branch/worktree:** `fix/bni-voucher-selection`, `.worktrees/bni-voucher-selection`.

**IDs:** B04,4 scenarios. **Files:** `src/app/admin/vouchers/page.tsx`, existing page test; new `tests/voucher-selection.spec.ts`.



- [ ] Reproduce actual Radix bubbling loop in real form; assert one state change for checkbox/label/Space for modules and chapters.

- [ ] Replace dual row/checkbox inversion with one boolean assignment and associated label.

- [ ] Verify select/deselect/save/reopen in isolated Chromium/Firefox, plus page Vitest.

- [ ] Review/deploy/live UI smoke with a dedicated nonproduction test voucher. Do not modify real voucher prices/scopes to demonstrate selection.

**Rollback:** UI-only code revert; saved voucher records retained. Transfer voucher-page lease to L after merge.



#### MR-D — Append-only profile preservation and approved media data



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



#### MR-E — Shared In Progress traffic period



**Branch/worktree:** `fix/bni-traffic-period-default`, `.worktrees/bni-traffic-period-default`.

**IDs:** B11,7 scenarios. **Files:** period utilities/selectors and all public/dashboard/report/PPT consumers listed in B11; lease shared generator with F/G.



- [ ] Freeze Oct2026 and Jan2027 clocks; pin Past/Current/Projected values and missing-month behavior.

- [ ] Replace latest-import defaults with current calendar period; retain explicit query choices through links/redirects and scoped caches.

- [ ] Run listed consumer/API/component tests; use a disposable partial-data fixture.

- [ ] Review/deploy/read-only live period/chapter navigation. Scoring inputs/rules and profile data remain identical.

**Rollback:** code revert; no score import/recalculation to hide a period-selection defect.



#### MR-F — Effective layout, editor preview and Admin video geometry



**Branch/worktree:** `fix/bni-layout-preview-video`, `.worktrees/bni-layout-preview-video`.

**IDs:** B06/B08/B15 and B07 renderer/actual export cases. **Files:** B06/B08/B15 exact paths; shared layout/media helpers, actual generator/preview, active-layout transaction, editor controls, Python media-fit/linked layout and compatibility tests.



- [ ] Write real resolver/renderer payload parity tests for preset/CUSTOM/override plus approved-media interface from D.

- [ ] Implement Editing/Current/Saved/Applied labels and atomic `activateCustom:true`; save alone does not apply.

- [ ] Add authenticated Zod-validated draft preview POST with no writes; retain current-preview GET and originating slide navigation.

- [ ] Implement exact named region and contain/cover FFmpeg rendering; inspect derivative pixels, movie geometry/autoplay and countdown in actual PPTX.

- [ ] Run Node/Vitest and pytest independently, then isolated edit→preview→apply→generate/download flow.

- [ ] Review/deploy compatible app/PPT images, preserve existing fallback, and verify representative downloaded slides plus video playback.

**Rollback:** compatible app/PPT images together; keep applied snapshots/approved profiles/media. Do not remove a saved layout to resolve render failure.



#### MR-G — Complete champion photo/name pages



**Branch/worktree:** `fix/bni-champion-pages`, `.worktrees/bni-champion-pages`.

**IDs:** B09,5 scenarios. **Files:** B09 generator/counter/health/numbering, new champion-pages helper, Python template/dispatch/job warning model and named tests. Lease shared generator/Slide Manager/dispatch after F.



- [ ] Pin PALMS/category/fallback precedence and1/2/6/7/13 winners; include two seven-winner categories.

- [ ] Implement one category per page, full photos/names, capacity1–6, and no silent caps.

- [ ] Persist typed cap warnings through job reload and old-record compatibility; generator/counts/health share the same plan.

- [ ] Run B09 exact tests; inspect all output winner IDs/cards/offsets and unchanged nonchampion sections.

- [ ] Review/deploy/verify generated deck. Missing photos use placeholders, never omit names.

**Rollback:** code/PPT template revert with original metrics/profile files preserved.



#### MR-H — Chapter OTP policy with recoverable forms



**Branch/worktree:** `feat/bni-profile-otp-policy`, `.worktrees/bni-profile-otp-policy`.

**IDs:** B10,8 scenarios; P11/P12. **Dependency:** A/D contracts and schema lease.

**Files:** exact B10 paths, new policy/card/grant; settings merge helper; existing ProfileForm and protected public profile routes under profile owner's lease.



- [ ] Write ON/OFF/bypass/grant/replay/default migration tests plus dirty-form recovery.

- [ ] Add30-minute bound grant and10-minute OTP validity, persistent replica signing key, targeted settings merge and final idempotency semantics.

- [ ] Implement existing-missing OFF/new ON migration without touching profile payloads/tokens; configure secrets before activation and fail closed if absent.

- [ ] Run route/component/Postgres checks, review/deploy, then verify policy persistence and read flow using isolated synthetic writes.

**Rollback:** compatible code; retain policy/grant/history. Do not mass-delete drafts or turn OFF all chapters to bypass a faulty grant handler.



#### MR-I — Existing-member Showrunner and audited approval delegation



**Branch/worktree:** `feat/bni-showrunner-access`, `.worktrees/bni-showrunner-access`.

**IDs:** B17,6 scenarios. **Dependency:** A/H shared settings/auth contracts; permission-audit schema lease.

**Files:** B17 exact roles/LT-user/capability/auth/sidebar/master-layout/profile-review paths; UI/audit tests.



- [ ] Pin requested PPT pages/actions, denied billing/admin actions, default VP/Showrunner review policy and old-session revocation.

- [ ] Implement active member-linked login/preset; add Admin role-policy controls/audit, with page/action consistency.

- [ ] Test default VP even with omitted allowedPages, explicit VP disable, Showrunner enable/revoke and inactive login.

- [ ] Review/deploy and validate synthetic actor role matrix. Provision a real account only for an explicitly designated existing member; do not guess an operator or reset unrelated accounts.

**Rollback:** compatible source/preset revert; preserve member/profile identity and audit. Revoke only the introduced capability if necessary.



#### MR-J — Chapter-scoped legacy PPT replacement and private assets



**Branch/worktree:** `fix/bni-private-ppt-boundary`, `.worktrees/bni-private-ppt-boundary`.

**IDs:** B12-T01/T10 plus all 109-route acceptance. **Dependency:** A; D for storage/migration preservation; schema lease.

**Files:** B12 exact legacy handlers, PPT Builder/VisitorList/weekly countdown/audio consumers, private uploads/lookup; new `ppt-draft`, `countdown-video`, `ppt-assets/[assetId]` chapter routes and `ChapterPptDraft` model.



- [ ] Prove legacy calls/global state; test scoped independent A/B drafts/assets and revision 409.

- [ ] Preserve PPT Builder UI while replacing global mutable backend; migrate all inventoried callers to authorized scoped routes/jobs.

- [ ] Copy/hash private assets to managed persistent namespace and verify every reference before removing direct public exposure; preserve expressly public profile media.

- [ ] Retire four legacy routes with 410 and no proxy; keep renderer internal. Verify scope/capability on remaining routes.

- [ ] Run route/browser/asset/traversal tests plus actual generated deck; review/deploy and complete B12 denials/cache/consumer receipt.

**Rollback:** compatible scoped implementation/fix-forward; do not re-expose private globals or erase original copied assets to recover preview.



#### MR-K — Dormant commerce contracts, schema and calendar pricing



**Branch/worktree:** `feat/bni-commerce-foundation`, `.worktrees/bni-commerce-foundation`.

**IDs:** B13/B14/B16/B18/B19 helper/schema cases. **Files:** new quote/calendar/settlement/reservation/entitlement/onboarding/signature helpers and their tests; schema/models named in those B sections; legacy entitlement classification dry-run. Existing live entrypoints/UI retain behavior until L integrates atomically.



- [ ] Write pure quote/proration/scope/rounding tests and disposable Postgres reservation/order/one-time races first.

- [ ] Add immutable quote/rule/event/attempt/onboarding/service fields/models with legacy defaults; preserve historical effective entitlements using the reviewed manifest, no fabricated payments.

- [ ] Implement actual-day fixed-calendar helper, optional 500000 paise service, formulaINR_V1 and eligible-line allocations.

- [ ] Implement transaction services/provider verification adapters; no provider/mail calls in unit/integration tests.

- [ ] Validate migration against disposable legacy fixtures and preservation manifests; review/release expand-only dormant structures if independently compatible.

- [ ] Do not expose setup in public purchase, mutate voucher runtime rules or switch quote/order paths before L. `seedActiveModuleSubscriptions` must not grant a one-time service.

**Rollback:** leave additive dormant structures; revert unused helper code if needed. Do not run live DOWN SQL or reclassify legitimate subscriptions out of access.



#### MR-L — Atomic commerce activation and payment recovery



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



#### MR-M — Seating data reconciliation/restoration



**Branch/worktree:** `fix/bni-seating-acceptance`, `.worktrees/bni-seating-acceptance`; reuse deployed code. **IDs:** B01,8 scenarios. **Dependency:** A/D release safety plus resolved member identities.



- [ ] Verify current workbook SHA and roster/draft version; use exact matches/approved aliases only. Current recorded SHA and eleven unresolved names are in the seating/master plan.

- [ ] Retain seats1/2; excluded visitor/vacant/blank positions create no assignments. Resolve remaining duplicates/identities through owner input, never guessed/new members.

- [ ] Run existing seating regressions and dry-run import preview. Record expected member IDs/locks/counts and immutable before-state.

- [ ] Apply reviewed draft changes with version guard; published seating remains immutable. Publish only the agreed arrangement, then verify UI/API/PPT ordered member IDs.

- [ ] If code is already correct, produce a guarded data/acceptance receipt instead of an empty MR. A newly reproduced source defect gets its own focused regression.

**Rollback:** restore only the guarded seating draft/order state if safe and no later owner edits; never roster/profile reset.



#### MR-N — Exact red-shape correction



**Branch/worktree:** `fix/bni-weekly-red-shape`, `.worktrees/bni-weekly-red-shape`. **IDs:** B05,3 scenarios. **Dependency:** matched fresh-deck object; F lease only for shared renderer files.



- [ ] Generate/download fresh affected deck and identify slide/key/shape name/id/fill/bounds/z-order against the report.

- [ ] Freeze one assertion: remove the erroneous matched object, or correct the matched valid chrome's layer order. Do not use an either/or passing test.

- [ ] Implement the specific template/chrome correction and pin existing red branding/neighboring slides.

- [ ] Run B05 renderer/deck test, review/deploy and verify fresh download.

**Rollback:** renderer/code revert; no profile/layout data deletion. Object identification can proceed during other packets; it is not an owner approval gate unless the symptom cannot be matched.



### 6. TDD, review and release checks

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



#### Serial release lane

- [ ] Resolve and verify MR-R's confirmed SW04–SW06 script failures before trusting the campaign deploy/rollback lane. Use exact script-copy failure tests first, then controlled staging image/health evidence; no unchanged unsafe rollback retry.
- [ ] Rebase ready candidate on current target; verify manifest/contract/migration compatibility and run changed integration checks.
- [ ] Independent review approves; push/MR/required CI succeeds; coordinator merges to the verified deployment target `next`.

- [ ] Acquire one release lock. Inspect CI for existing `resource_group` or equivalent; current audited YAML has no demonstrated serialization. Plan a target-specific deploy `resource_group` and host-side `flock` around deploy/rollback/seed operations if absent, with `scripts/tests/test-deploy-helpers.sh` coverage.

- [ ] Build/deploy the exact current merged target SHA using the established pipeline. Inspect live routing/host rather than historical `.41`/main assumptions; no main cutover is part of this campaign.

- [ ] Keep fixed persistent volumes and compatible app/PPT images. Verify live health/version, issue flow, profile preservation and retained prior fixes before accepting another deployment.

- [ ] Record merged SHA, CI/build/deploy IDs, image digests, migrations, preservation hashes, actual acceptance and rollback floor. Release lock covers rollback and any catalog seed too.



If a release fails, diagnose and ship the smallest compatible correction while other isolated work continues. Preservation/security failure stops live activation queue; it does not erase worker progress. Do not retry an unchanged failed image without diagnosing its cause.



### 7. Broader sweep and scope control



The read-only source/targeted-probe sweep has now been performed by parallel agents and independently reviewed. Read the [23 accepted findings and tests](../audits/2026-10-03-bni-sweep-findings.md) and [218-file coverage ledger](../audits/2026-10-03-bni-sweep-coverage.csv). Do not repeat all discovery or treat source coverage as browser/DB acceptance. Revalidate changed source at Task0 and run the remaining isolated/final checks from the [sweep plan](2026-10-03-bni-broader-sweep-plan.md). It covers routes/pages beyond the109-route appendix.


Each finding receives a reproducible `SW-*` record, severity, exact path, input/expected/actual, chapter/actor/environment, evidence, proposed test and existing B/P linkage. The accepted registry contains12 additional product defects and11 known-requirement cases. B20/B21 are reserved for the owner's new role-default/bulk-linking requirements; keep SW IDs for audit defects and never renumber these business items.


The new-chat scope includes the accepted registry's necessary P0/P1 fixes through their listed owners and the finite additional P2 fixes through MR-B/D/K/L/S. Each gets its exact red/green tests and acceptance receipt. Policy observations and unproven cache impact remain evidence holds; do not invent fixes for rejected claims or expand into an endless cleanup. New unrelated findings beyond this registry need separate triage.


### 8. Remaining evidence and owner inputs



- **Resolved:** actual-day calendar proration. No additional term-policy question.
- **B20 source resolved:** copy all roles currently configured in exact canonical Kronos. Capture current sanitized definitions/mappings at execution; no new source-choice approval or stale55-role assumption. Publish affects future chapters only.
- **B01:** uncertain workbook identities/final arrangement still need exact reconciliation. The next chat asks a concise ID/seat question while other work continues.

- **B05:** exact reported red object still needs fresh-deck identification; this is a technical task, not an invitation to remove all red shapes.

- **B16:** exact callback cause, merchant sandbox/card evidence and operator-entered live-card acceptance. Mock success cannot close them.

- **B17:** feature can be completed with synthetic actors; real provisioning uses the explicitly designated existing member. Do not invent an operator if the chapter has none assigned.

- **Preservation:** backup/restore/live-write evidence must be produced at execution time; current mount inspection is only one layer.



These holds apply to the specific acceptance/data/account operation. Ready independent fixes continue. Do not label the entire campaign complete while required evidence remains.



### 9. Fresh-chat execution prompt

Use the master execution prompt near the start of this file. It includes all21 requirements and every accepted sweep record.

#### Worker packet template



> Implement MR-<letter> from the handoff plan in its named worktree. Read only its linked B/P/S spec sections plus shared contract sheet. You own exactly the registered file manifest; no edits to another lease, root dirty tree or live DB. BaseSHA=<fresh coordinator SHA>, contract version=<ledger version>, dependencies=<accepted receipts>. Introduce the named tests first, record actual red/green, implement and run final candidate checks. Preserve profile data and old/new compatibility. Return commit/diff, test commands/results and limitations, schema/assets changes, rollback constraints and live acceptance instructions. The coordinator performs merge/deploy; do not independently replace the shared live containers.



### 10. Completion and cleanup



All21 business requirements and accepted SW records have individual implementation/acceptance receipts; profile preservation and remaining final sweep checks are verified; evidence holds are explicitly tracked; prior delivered fixes remain live. Record deferred findings and operator-only evidence honestly. Keep campaign backup bundles until accepted, preserve unrelated worktrees, and remove only clean merged campaign worktrees after verified release. Do not update the Codex memory folder without an explicit request. A document, passing local suite or green pipeline alone is not completion of the campaign.

### 11. Supplemental delivery families MR-O–S

These extend the original14 families. Every source file still has one writer; a family containing independent concerns is split into named sub-MRs, not one unrelated cleanup commit. All follow the same review/merge/deploy/preservation receipts.

#### MR-O — Future-chapter defaults and safe local role lifecycle

**Branch/worktree:** `feat/bni-role-defaults`, `.worktrees/bni-role-defaults`. **IDs:** B20-T01–T18. **Dependencies:** Task0, MR-A live policy, MR-D preservation compatibility; one schema lease. **Spec/files:** exact contracts/manifests in the [B20/B21 plan](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md), sections2–4/9/10.

- [ ] Freeze current sanitized Kronos role/mapping V1 manifest; no assignees/member data.
- [ ] O1: additive schema, immutable versions, copy/publish/reconcile and bootstrap tests. Foundation can land dormant; activation waits for the consistent creation/lifecycle paths.
- [ ] O2/O3: provisioning/global editor and lifecycle/active-role consumers in parallel under disjoint leases. Assignments-page integration and auth/PPT edits have explicit sequential owners.
- [ ] Verify signup/Admin full-copy, future-only publication, no resurrection, history retention and real old-JWT revocation; existing profile/assignment hashes match.
- [ ] Review/integrate/deploy consistent capability; freeze rollback floor preventing old automatic repair or inactive-role authorization from returning.
**Rollback:** compatible image/source revert only; retain versions/events/provenance and live data. Never reseed/reset an old chapter or delete history.

#### MR-P — Reviewed bulk slide linking

**Branch/worktree:** `feat/bni-bulk-slide-links`, `.worktrees/bni-bulk-slide-links`. **IDs:** B21-T01–T20. **Dependencies:** O1 version/schema contract, MR-A, B15/F rendering for preview. **Files:** exact section8 manifest in the [detailed plan](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md).

- [ ] P1 backend and P2 independent UI components proceed in parallel after typed contract freeze; no competing assignments-page writers.
- [ ] Implement six-template registry, pinned default recommendations, complete selection, atomic combined role save and batch preview/apply/undo with revisions/retained receipts.
- [ ] Prove real Postgres all-or-nothing ownership/races/replay/undo; keyboard/mobile/current preview and individual-edit compatibility.
- [ ] Rebase integrated UI on lifecycle changes; review/deploy controlled fixture and preserve current customized links/profile hashes.
**Rollback:** disable new entry or compatible code revert; restore only an unchanged batch via guarded Undo. No wholesale mapping/profile reset; retain receipts/revisions.

#### MR-Q — Explicit BNI automation commands

**Branch/worktree:** `fix/bni-automation-commands`, `.worktrees/bni-automation-commands`. **IDs:** SW18/SW20; SW02/03 remain A/D-owned. **Dependencies:** MR-A credentials/worker action contract. **Files:** chapter `bni-fetch/status`, `bni-credentials/status`, `bni-schedule`, explicit job/reconnect command handlers; `src/components/bni-automation/*`; `worker/src/queue/scheduler.ts` and schedule reconciliation callers. Final manifest includes every `isEnabled:true` repair write found by native search.

- [ ] Write disabled-schedule repeated-GET and worker-reconcile assertions before changing logic.
- [ ] Distinguish NEVER_CONFIGURED from explicitly DISABLED; migrate existing false to preserved disabled state, not auto-enable. Missing credentials remains unconfigured/disabled.
- [ ] GET only reads; explicit authorized enable/validate/initial/backfill commands own mutations with retry-safe IDs. Credential-status foreign lookup rejects before query.
- [ ] Verify intended enable queues once; manual stop remains effective after polling/restart; UI reports state/errors without implicit repair.
**Rollback:** retain explicit disable state; compatible code revert must not restore auto-enable. No provider execution on rollback; never recreate deleted history.

#### MR-R — Deployment and rollback safety gate

**Branch/worktree:** `fix/bni-release-safety`, `.worktrees/bni-release-safety`. **IDs:** SW04–SW06/S17. **Dependencies:** Task0 protected baseline and existing authorized native release target. **Files:** `.gitlab-ci.yml`, `scripts/deploy-zero-downtime.sh`, `scripts/rollback.sh`, shared lease/identity helpers and new `scripts/tests/test-release-failure-paths.sh`.

- [ ] Turn the three isolated reproductions into fix assertions; add failure propagation, preserved accepted-pointer and exact app/PPT image tests.
- [ ] Separate attempt from accepted receipt, scope optional cleanup exception, and make unhealthy rollback preserve serving replicas/fail nonzero.
- [ ] Add/verify target resource_group plus host lock across deploy/rollback/seed; assert target SHA/image pair. One release owner only.
- [ ] Verify scripts in shims, then controlled staging backup/readiness/rollback without production data reset. MR-R itself deploys from the reviewed patched script and explicit accepted current tag, not the unsafe stale pointer logic.
**Rollback:** keep healthy serving app/PPT pair; restore only reviewed script logic with correct accepted tag receipts. No DB/file restore over committed profile submissions.

#### MR-S — Finite secondary fixes, split by concern

**Worktree families:** `.worktrees/bni-admin-analytics` / `bni-admin-navigation` / `bni-password-help` / `bni-calendar-date`. **IDs:** SW07/08/09/23 respectively. Branches `fix/bni-admin-analytics`, `fix/bni-admin-navigation`, `fix/bni-password-help`, `fix/bni-calendar-date`.

- S1 analytics: aggregate API + `admin/analytics/page.tsx`, hooks, count/error/SA tests. No list-first-page totals.
- S2 navigation: `admin/page.tsx` Global Settings target + browser navigation regression; coordinate global editor route with O2.
- S3 recovery help: `src/components/forms/LoginForm.tsx` and new `/forgot-password` help page using existing Admin-assisted reset instructions/action; public browser regression, no invented self-service reset API.
- S4 calendar integrity: shared strict parser plus attendance/meeting-report handlers and date/handler tests; coordinate chapter-action route owner. No repair of historical dates without exact record evidence.

Independent small source/test changes can proceed concurrently after their leases; merge/deploy ready concerns through the same release lane. SW10 retries join K/L; SW11 trusted OTP joins H/D; SW12 legacy upload joins D/J; SW13 copied profile URL joins B/D. Each has the exact assertions in the [accepted registry](../audits/2026-10-03-bni-sweep-findings.md).
**Rollback:** source revert per concern with data retained; no historical payment/profile/date rewrite or password mutation.

## Part 2 Original requirements RCA exact files and 118 TDD scenarios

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

### 1. Counts and what is already delivered

The original ledger below contains **19 tracked requirements**, including overlapping repairs in the same feature. Two new owner requests are B20/B21, bringing the business requirement total to **21**; their detailed tests are in the linked extension plan. These counts are not independent deployments or confirmed sweep-bug counts.

| Delivery category | Count | IDs | What the count means |
|---|---:|---|---|
| Permanent source components already deployed | 2 | B01, part of B02 | Seating code and dashboard chapter resolution are in MR308. Seating data restoration and public URL resolution remain open. |
| Live operational hotfix/recovery | 2 | B03, B07 | Runtime LT20 image swap and stored-layout PPT/video recovery work; their remaining source changes still need integration/release. |
| Requested capability already exists, with repairs needed | 1 | B19 | Later module purchase is available in Billing. Paid activation, eligibility and renewal handling are not fully verified. |
| Other tracked requirements still open | 14 | B04–B06, B08–B18 | RCA and implementation/test scope are recorded below. Some underlying components already exist; these requests are not closed. |
| Fully closed against all remaining acceptance criteria | 0 | — | Each broad requirement still has an outstanding implementation, data, release or acceptance step. This does not undo delivered components. |

Two RCA documents were already written and updated. This matrix supplies exact source/test paths and **118 named test scenarios across the original19 entries**. The B20/B21 extension adds38, making156 business scenarios across21 requirements. Some scenarios expand into several parameterized cases. The owner resolved B19 on 2026-10-03: actual-day proration within fixed Apr–Sep / Oct–Mar tenures. These are specifications, **not passing test results**; the later sweep's actual checks and limitations are recorded separately.

#### Evidence and source baseline

- A fresh read-only health check during this revision returned `status: ok`, version `4140c98a` at `https://bni.letsdoitsmartly.com/api/health`.
- Source mapping uses `.worktrees/seating-recovery`, commit `b5d5571e`, the source ancestry of deployed MR308/`4140c98a`. The dirty root checkout is not assumed to represent live source.
- B02/B03 reviewed source is in `.worktrees/profile-lt20`, commit `3330a3e8`, Draft MR309. It has not been merged/deployed.
- B07/B08 contain useful uncommitted tests/changes in `.worktrees/weekly-member-media`. These are parked work, not live fixes.
- Read-only commercial/browser receipts are under `.worktrees/seating-recovery/.superpowers/seating-recovery/bni-commercial-audit/`. They distinguish page availability, saved configuration and provider payment evidence.
- No new application change, account, order, charge, migration, import, shuffle, publish, merge or deployment occurred in this documentation pass.

### 2. TDD method and fixtures

For a new defect or behavior: add one focused assertion, run it against the unchanged release base, confirm it fails for the stated defect, implement the smallest correction, rerun, then refactor and run the affected regression group. A missing database, SessionProvider, fixture, import or dependency is a test setup failure and does not establish the defect.

For already delivered seating behavior, retain existing regression coverage. For reviewed/parked work, introduce its test delta on the release base before reusing the source patch. Preserve existing worktrees and dirty work. Do not manufacture a failing test by breaking working production behavior.

#### Shared synthetic fixtures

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

#### Environments and commands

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

### 3. Shared implementation contracts and ownership

These are planned interfaces; files marked new do not already exist.

| Shared contract | Exact owner/files | Required behavior |
|---|---|---|
| Chapter/action authorization | Isolation owner; existing `src/lib/chapter-api-access.ts`, new `src/lib/authorization/chapter-action.ts` | `authorizeChapterAction(session, chapterId, capability)` returns an active authorized context. Missing session 401; wrong top-level chapter 403; foreign nested resource 404; missing explicit chapter for chapter-specific Super Admin action 400. Validate live user/grants, not just an old JWT. |
| Checkout quote | Commerce owner; new `src/lib/billing/checkout-quote.ts` | `quoteChapterPurchase(input)` loads actor/chapter, catalog, selected lines, voucher, service eligibility and periods; returns immutable versioned line allocations in paise. Client amounts/code-name rules cannot determine the charge. |
| Settlement | Commerce owner; new `src/lib/billing/settle-checkout.ts` | `settleCheckout(input)` uses persisted quote/provider facts, exact payment binding and a transaction. Redirect, signed webhook and reconciliation call the same idempotent service. No client module override or bypass. |
| Effective presentation source | Presentation owner; existing `src/lib/ppt/chapter-layout-injection.ts`, `resolve-effective-layout.ts` | One shared resolver handles chapter selection/preset/applied snapshot/per-slide override, approved data and assets for both preview and export. Draft preview is explicit and does not apply the draft. |
| Profile OTP policy | Profile owner; new `src/lib/profile-otp-policy.ts`, existing `src/lib/otp.ts` | Persist chapter policy and enforce a signed, expiring chapter/member-bound grant on protected reads/mutations. Explicit ON takes precedence over every old global bypass. |

One writer owns each shared file at integration. Workstreams may develop against these contracts concurrently; one release coordinator sequences live replacements and verifies compatible app/PPT-service versions. A ready independent fix can release without waiting for an unrelated decision.

### B01 — Seating: preserve deployed repairs and restore the draft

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

### B02 — Exact public chapter URL resolution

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

### B03 — Permanent LT20 profile logo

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

### B04 — Voucher module/chapter selection crash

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

### B05 — Red object at the weekly presentation start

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

### B06 — Show editing versus current PPT layout/theme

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

### B07 — Approved weekly photos/video and upload retention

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

### B08 — Admin-defined video placement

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

### B09 — Champion photos/names and complete pagination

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

### B10 — Chapter-level Profile OTP toggle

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

### B11 — Traffic lights: default In progress and rolling windows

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

### B12 — Chapter isolation, private PPT boundary and cache reset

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

### B13 — Optional ₹5,000 PPT setup service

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

### B14 — Flexible vouchers, one quote and atomic usage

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

### B15 — Real PPT preview and Slide Manager/Layout linkage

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

### B16 — Secure payment completion, recovery and cards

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

### B17 — Existing-member Showrunner login and explicit approval delegation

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

### B18 — Explain and preserve the exact discounted amount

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

### B19 — Later purchase of any available module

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

### 4. Existing coverage and what still needs real proof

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

### 5. Parallel workstreams and integration sequence

| Workstream | IDs | Work that can proceed immediately | Dependency before activation/live acceptance |
|---|---|---|---|
| Isolation and identity | B12, B02, B03 | Exact chapter resolver, route inventory/guard/cache repair, durable LT20 asset | None for a narrow boundary/branding release; include/preserve LT20 in every replacement. |
| Profile and roles | B10, B17 | Persist policy/grants, role preset/capability/delegation tests | B12 guard integration before account/permission activation. |
| Commerce | B04, B13, B14, B16, B18, B19 | Checkbox repair, typed service, calendar-day proration, quote/reservation/settlement, webhook and addon invariants | Shared schema/interfaces; B12 before recovery; sandbox/operator for actual card acceptance. |
| PPT/editor | B05–B09, B15 | Shared layout/data resolver, media retention/geometry, UI state and champions pagination | Identify B05 object for its exact regression; deploy app and renderer compatibly. |
| Seating/traffic | B01, B11 | Existing seating regressions/current workbook preview; rolling default/consumer tests | Resolve workbook identities before restore; integrate B12 and scope/query preservation. |

Work proceeds concurrently within isolated branches/worktrees. Shared-file owners reconcile/test the combined change before merge. Deployment operations are coordinated so a later image cannot remove another already verified fix. Release readiness is per issue; unrelated owner/evidence gaps do not hold a ready correction.

#### Remaining inputs and technical evidence

1. **B01 data:** resolve current workbook uncertain rows/remaining duplicates to real existing members and establish the intended final seating. The earlier answer fixes seats1/2; it does not identify every uncertain row.
2. **B05 object:** identify the exact reported red shape in a fresh deck; test/remove only the matched defect.
3. **B19 policy resolved:** actual remaining calendar days in fixed Apr–Sep / Oct–Mar tenures. Execute B19-T07/T08 and preserve historical paid periods; no further term-policy answer is needed.
4. **B16 verification:** merchant sandbox availability, actual card run and exact return-path failure reproduction. These are evidence tasks, not proof from payment helper mocks.

Labels, contain/cover defaults, six-per-page with complete pagination, and OTP migration treatment are now concrete implementation choices in this matrix. Verify them in the affected UI/fixture checks; they are not additional merge/deployment permission gates.

### 6. Completion receipt per issue

For each ID, append a release receipt containing:

1. Before-state reproduction and test IDs; expected failing assertion observed on the release base, or preserved coverage for an already delivered behavior.
2. Exact modified source/schema/settings/assets, including data migration/default behavior and immutable before-state for owner data.
3. Focused test commands/results, relevant integration/browser/renderer checks, and named baseline/setup limitations.
4. Review, merged commit, deployment version for app and renderer where affected, and any native scheduler/configuration installed.
5. Actual live URL/user flow and downloaded PPT/provider evidence where required, with chapter/identity boundaries checked.
6. Rollback steps for code, configuration and guarded data; outstanding limitations if any.

An issue remains open until its own remaining acceptance criteria pass. Passing proposed unit tests does not count as a merge, deployment, restored draft, processed payment or actual video/card playback.

### 7. B20/B21 extension index

| ID | Requested behavior and current RCA | Exact spec / scenarios | Delivery family |
|---|---|---|---|
| B20 | All new chapters get configurable default roles with empty holders. Admin creation currently seeds27; public signup seeds zero/prefix. Static repair can resurrect deletions; inactive roles remain used by some PPT/JWT consumers. | [Detailed role-default plan](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md), sections1–4/9; B20-T01–T18. Immutable future-only versions, owner-selected current Kronos manifest, shared provisioning, retained assignment history/live deactivation. | MR-O1–O3 work packets, one coordinated capability activation; schema/auth/PPT/assignments leases. |
| B21 | Select suggestions together, infer supported templates, preview and apply links atomically. Current suggestions cap display at10 and insert null templates; picker exposes two of six valid templates; role metadata and mappings save separately. | [Detailed bulk-link plan](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md), sections5–9; B21-T01–T20. Existing mappings skip by default, reviewed per-role replacement, revisions/idempotent receipts/guarded undo and atomic create/edit. UI/UX Pro Max used for accessible batch flow. | MR-P backend/UI; consume O1/B15 contracts; one assignments-page integration writer. |

The original delivery category counts above describe the original19 only. Neither B20 nor B21 is implemented or deployed. Sweep records SW01–SW23 keep separate finding IDs;11 extend existing B/P cases and12 are additional defects with exact correction/test owners. The broader source/targeted-probe sweep is complete; remaining real DB/browser/card/renderer/restore checks are still required before campaign closure.

## Part 3 Default roles and bulk slide linking with 38 TDD scenarios

**Date:** 3 October 2026, Asia/Kolkata. **Mode:** planning only. **Business IDs:** B20 default roles; B21 bulk slide linking. No application, database or live changes have been made for these features.

**Goal:** Give every newly created chapter a complete, centrally configured role set; make suggested PPT slide linking a reviewed batch operation with sensible template defaults.

**Architecture:** Immutable platform default versions copied into chapter-owned records at creation. Existing chapters remain independent. A shared chapter-authorized mapping service powers individual edits, batch suggestions, preview and atomic apply. Keep the current Next.js/React Query/Prisma/Postgres/Python rendering stack.

**Sources:** [Role research](../audits/2026-10-03-bni-role-defaults-research.md), [linking research](../audits/2026-10-03-bni-bulk-slide-links-research.md), [current sweep](../audits/2026-10-03-bni-sweep-findings.md), [delivery handoff](2026-10-03-bni-parallel-execution-and-handoff.md), [profile preservation](2026-10-03-bni-profile-data-preservation-plan.md). Audited `b5d5571e` has the same source tree as live `4140c98a`; revalidate before implementation.

### 1. Fixed requirements and launch input

1. All new chapters, including normal signup, receive the full active default set. They start with empty member assignments.
2. Super Admin can add, rename, reorder, enable/disable or remove defaults and configure holder policy, frequency, display mode, limits and portable slide mappings.
3. Publishing creates a new default version. Only chapters created afterward consume it. Existing role IDs, assignments, layouts, slides and profile data remain untouched.
4. Existing chapters manage their own roles: deactivate/reactivate locally, or remove assignments and then delete an unused inactive role. Preserve assignment history. Background repair never resurrects intentionally removed roles.
5. Role definitions do not provision users, attach members, grant chapter access or automatically delegate profile approval. B17 retains explicit Admin-controlled approval delegation.
6. Slide suggestions remain suggestions until Apply. Show all eligible suggestions, permit bulk selection and compatible template assignment, preview the reviewed result, and commit selected links together.
7. Existing mappings are skipped by default. Replacement is explicit per role and shows exactly what will be removed/added. A slide owned by another role is a blocker, never silently transferred.
8. Every chapter-bound request uses the shared live chapter/action guard and same-chapter nested ownership. No client cache or query parameter can grant access.
9. No deletion/rotation of Kronos members, approved profiles, draft/pending submissions, tokens, media or history. P01–P18 applies to schema, services, consumers and every release.

**Initial default source, resolved by the owner:** **copy all roles currently configured in the exact canonical Kronos chapter**. The built-in27-role catalog is evidence of today's code behavior, not the chosen V1 source. Capture the current role count at execution; do not infer a current55-role count from an older transfer receipt. No further source-choice approval is needed.

The execution coordinator freezes a sanitized V1 manifest of role definitions and portable mapping metadata, with source chapter ID resolved by exact slug, capture time, count and digest. No assignees, member IDs, profile/media payloads, accounts or credentials go in it. Include every role in the selected source and enable the initial copies, as requested; defaults can be reduced before later chapters are created. Existing chapter active/inactive states are unchanged. Resolve invalid/duplicate/nonportable mappings in the reviewed draft before publishing V1; never silently drop them. No role import occurs during this planning pass.

### 2. B20 RCA: what already works and where it fails

| Current path | Actual behavior | Cause / required change |
|---|---|---|
| Admin chapter creation | Transaction seeds all 27 static roles, 37 mappings. | `api/chapters/route.ts:101–130` calls `seedDefaultRoles`; replace with active-version copy. |
| Normal public signup | Wizard sends `skipLtSetup:true`; creates zero roles. Other inputs create only the first `ltRoleCount` catalog entries. | `SignupWizard.tsx:65–78`, `public/signup/checkout/route.ts:45–72`, `role-defaults.mjs:356–367`; role provisioning must not depend on assigning LT members. |
| Supporting chapter/access healing | Zero-role chapter is automatically reseeded. | `chapter-access.ts:218–231`, `me/chapter-access/route.ts:181–187`; remove automatic role restoration. Zero can be intentional. |
| Assignments “Add missing default roles” | Re-adds any missing static slug, including locally deleted roles. | `seedRoleDefaults.ts:65–83`; retire static reseed action and helper. |
| Local deactivation | Role record/UI changes; some PPT, sponsor, slide-health/counting and authorization consumers still use holders. | Queries omit active-role filters; JWT designation shortcut bypasses live DB state. Update every consumer and shared live authorization. |
| Assignment/role deletion | Bulk save and LT-user edits delete/recreate designations. Deleting an inactive role cascades to its designations/mappings. | No independent history ledger/reconciler; preserve history before removal and retain unchanged assignment identities. |

The source catalog has 12 tenure, 13 weekly and 2 monthly roles. Education Coordinator, Attendance Coordinator and Showrunner intentionally have no PPT mapping. Creating these definitions does not imply a slide or account should be created for each.

### 3. B20 data and service contracts

#### Additive schema

| Planned model/field | Fields / invariant |
|---|---|
| `RoleDefaultVersion` | UUID id, unique increasing versionNumber, immutable createdAt/createdBy, source kind/reference and sanitized manifest hash. Published records never update/delete. |
| `RoleDefaultTemplate` | versionId + stable slug unique; name, displayOrder, isEnabled, allowMultiple, frequency, displayMode, maxPerSlide, nullable maxSlidePages. Exact existing enums and limits; no member/account field. |
| `RoleDefaultTemplateSlideMapping` | versionId, templateId, **logical slideKey**, displayOrder, displayMode, supported templateKey. Unique `(versionId, slideKey)` preserves one role per slide. |
| `RoleDefaultSlideBlueprint` | Only for a non-catalog designation slide selected for V1: versionId + slideKey unique, portable name/type/order/config. Reject chapter/member/profile IDs and chapter-owned asset/layout references; use neutral/default rendering. |
| `PlatformSettings.activeRoleDefaultVersionId` | FK to immutable version, nullable during expand/bootstrap only. Singleton pointer is the publication compare-and-swap boundary. |
| `Chapter.roleDefaultVersionId` | FK nullable for existing chapters; populated in the creation transaction for new chapters. Never revised by global publish. |
| `RoleDefinition.defaultTemplateSlug` | Optional stable provenance for copied role. Local editing does not edit template. |
| `RoleDefinition.mappingRevision` | Integer default0; advance once per successful mapping-set mutation, including old PUT, new batch and undo. |
| `RoleAssignmentEvent` | UUID, chapterId, original role/member/assignment IDs as retained scalar references, event type, role name/slug snapshot, title/order/isPrimary before/after, actor, timestamp, request ID. Append-only, no cascade deletion with RoleDefinition/ChapterDesignation. |
| `ChapterProvisioningReceipt` | UUID, scopeKind `ADMIN_USER` or `ONBOARDING_ATTEMPT`, server-validated scopeId, requestId, canonical request hash, chapterId/defaultVersionId, sanitized result, createdAt. Unique `(scopeKind, scopeId, requestId)`; no passwords or profile payloads. |
| `ChapterProvisioningNotification` | Receipt-linked outbox item with template, recipient-user reference, stable delivery key, status/attempts. Unique `(receiptId, template)`; never regenerate credentials or enqueue a new invite because a create response was retried. |

Use an explicit schema-owner migration. Existing rows/IDs/foreign keys/payloads survive. Bootstrap V1 in a reviewed native migration/seed command before switching creation paths; fail the new creation operation if no active version exists, with a recoverable configuration error. Do not silently revert to source defaults. Old images need an explicit compatibility floor: no rollback to an image which resumes automatic reseeding or ignores active-role policy after this behavior is enabled.

The chapter's own factory slides are seeded first; mappings reference its logical slide keys, never another chapter's row UUID. Catalog keys resolve to the new chapter's seeded designation definitions. Approved custom blueprints create independent owned definitions within the same creation transaction. Global publication validates slide type, supported template and portability before any new chapter can consume them. A custom blueprint cannot copy Kronos's theme, image/video, member data or credentials by accident.

#### Shared services

- `publishRoleDefaults(tx, {baseVersionId, templates, blueprints, sourceManifestHash}, actor)` validates a complete snapshot, creates version N+1 and atomically moves the singleton pointer only if baseVersionId remains active. Stale editor returns 409 and writes nothing.
- `copyActiveRoleDefaults(tx, chapterId)` reads one active version, creates local slides/roles/mappings, records the version on the chapter, and returns counts. Chapter creation, defaults and provenance commit or roll back together. Existing chapter is never a target for this service.
- `provisionChapterOnce({scope, requestId, input}, actor)` is the common wrapper for Admin chapter creation and bound public onboarding. Both updated clients send a stable UUID `creationRequestId` reused after timeout/retry. Scope is the live Admin user or the verified persisted onboarding attempt from the commerce contract; anonymous body email cannot choose scope. Inside the transaction acquire a Postgres transaction-scoped advisory lock derived from the canonical `(scopeKind, scopeId, requestId)` before the first receipt lookup or slug reservation; this serializes first attempts even when no receipt row exists. Same key/hash returns the accepted sanitized provisioning receipt and never reserves a new slug; same key/different hash409. Create chapter, role copies, provenance, receipt and one notification-outbox item in one transaction. On a receipt-key **or chapter-slug** unique conflict, roll back and reread by validated scope/key: matching accepted hash replays, changed hash409; with no matching receipt, retry slug reservation under the advisory lock at most3 times, then return a recoverable409, never an unexplained500 or orphan chapter. Creation/schema validation failure commits none of them. Legacy requests without a key remain accepted during old/new overlap, but only the updated keyed flow has replay guarantees; test that distinction and retire old clients after compatibility acceptance. Public commerce owner freezes onboarding-attempt identity before this integration.
- Send chapter setup notifications only from the post-commit outbox worker. Route replay does not send mail. The sender reuses the same invitation/reference and stable provider delivery key; if the mail adapter cannot guarantee deduplicated delivery, document at-least-once delivery of the same safe instructions, never a fresh password/account/chapter. One-time credential handoff remains the existing separately authorized workflow and is not stored in provisioning receipts. No duplicate-mail claim is made without provider evidence.
- `reconcileChapterDesignations(tx, {chapterId, scope, desiredAssignments, requestId}, actor)` validates all roles/members against the same chapter and active policy, diffs by existing identity, keeps unchanged rows, updates retitles/order/primary in place, archives events and creates/removes only the delta. `scope` is `chapter` for the assignments screen or one validated member for LT-user editing. Omission affects only that scope.
- `setChapterRoleActive(tx, chapterId, roleId, isActive, actor)` archives the transition, keeps holders/mappings, increments policy revision and removes deactivated roles from live output/permissions. If an explicit seating role lock/default references the role, return409 until the administrator deliberately removes/replaces that reference; deactivation must not silently unlock seats. Reactivation restores the retained local definition/holders without creating accounts.
- `deleteUnusedInactiveRole(tx, chapterId, roleId, actor)` requires inactive role and zero current designations. It archives the role/mapping before-image, removes current local mappings/definition, retains history and all member/profile data. If seating locks/defaults reference it, return 409 with the references and require explicit removal/replacement first; do not silently alter seating.

Designation-derived permissions use authoritative active user, active chapter role and current assignment in the database. Cached JWT designation strings can support display but cannot grant an action. Reuse MR-A live guard/permission revision rather than create a second authorization subsystem.

#### HTTP and UI

- `GET /api/admin/role-defaults`: Super Admin only, active snapshot/version and sanitized origin summary. No chapter/member payloads.
- `POST /api/admin/role-defaults/versions`: Super Admin only, full validated draft plus `baseVersionId`; response201 new version. Invalid400, stale409, unauthorized401/403. Published versions have no mutation/delete endpoints.
- Existing chapter role PUT/DELETE retain URLs and methods but delegate lifecycle/history services. Existing designation and LT-user routes share the reconciler.
- Retire `POST .../role-definitions/seed-missing` with410 and remove its button. Do not repurpose it as a global sync or relinker.
- Add **Role defaults for future chapters** to existing `/admin/global-settings`. Display version, role/mapping counts, origin, editable draft table and **Review changes → Publish defaults**. Show “Applies to chapters created after publication. Existing chapters keep their current roles.” Show added/removed/disabled entries before publishing; API errors retain draft.
- New chapter Assignments shows empty roles ready for member selection. An inactive local role has explicit Inactive text, retained-holder count, Reactivate and guarded Delete. Confirmation describes both mapping changes and retained history.

### 4. B20 exact file ownership

| Area | Files |
|---|---|
| Schema/bootstrap | `prisma/schema.prisma`; new expand migration; new `scripts/seed-role-default-version.ts` with guarded manifest validation and dry-run. |
| Version services | New `src/lib/roles/role-default-versions.ts`, `role-default-validation.ts`; replace callers of `src/lib/seedRoleDefaults.ts` and static signup selector. Keep static catalog only as explicit optional V1 bootstrap input. |
| Creation/healing | `src/app/api/chapters/route.ts`; `src/app/api/public/signup/checkout/route.ts`; `src/components/signup/SignupWizard.tsx`; `src/lib/chapter-access.ts`; `src/app/api/me/chapter-access/route.ts`. Retain old onboarding DB fields as historical metadata. |
| Global editor | New `src/components/admin/RoleDefaultsEditor.tsx`; `src/app/admin/global-settings/page.tsx`; new `src/hooks/useRoleDefaults.ts`; new Admin role-default route files. |
| Local lifecycle | New `src/lib/roles/designation-reconciler.ts`, `role-lifecycle.ts`; chapter `designations/route.ts`; `role-definitions/[roleId]/route.ts`; `lt-users/route.ts`; `lt-users/[userId]/route.ts`; assignments page integration. |
| Consumers | `src/lib/authorization.ts`, `src/lib/auth.ts` with MR-A/I leases; `src/lib/ppt/generators/designation.ts`, `generators/rules-based.ts`, `slide-numbering.ts`; chapter `slide-definitions/route.ts`, `[slideId]/sponsors/route.ts`, slide-health service; `src/lib/seating/draft-store.ts` and role-lock/default resolution. |

The execution worker searches all `chapterDesignation`, `roleDefinition`, `hasDesignation` and seed-helper callsites before coding and records its final file manifest. Newly discovered consumers join the relevant exclusive lease; do not duplicate edits in another worktree.

### 5. B21 RCA: suggestions are incomplete and saves split

`src/app/(dashboard)/[chapterSlug]/assignments/page.tsx` owns RoleCreateDialog, RoleEditDialog and SlideAdder.

1. Name-based matching already finds designation slides, but the create dialog displays only ten and requires clicking each candidate.
2. Normal DESIGNATION catalog rows omit `templateKey`. Clicking the suggestion appends a null template, then Create is blocked until a second selection. The user must repeat both actions for each link.
3. The UI offers only `single_person`/`multi_person`; existing valid mappings also use `sponsor_card`, `presenter_card`, `sponsor_video_sequence`, `champions_auto`. A two-option editor cannot safely preserve all configured templates.
4. Create saves a role, then separately PUTs mappings. Failed linking leaves a new unlinked role. Role edits similarly save metadata before a mapping conflict can fail.
5. Current mapping PUT replaces one role's mappings transactionally, but has no multi-role transaction, preview version, replay receipt or guarded undo. Slide-health's 30-second client state is not a write-time ownership authority.

Backend already enforces unique `(chapterId, slideId)` and checks persisted designation type before catalog fallback. Retain these constraints and move their validation into a shared writer.

### 6. B21 UI/UX flow

The explicitly requested [UI/UX Pro Max skill](C:/Users/Administrator/.codex/skills/ui-ux-pro-max/SKILL.md) was read and its native CLI run for admin tables, batch selection, keyboard/error recovery and shadcn controls. Adopt its relevant accessible dashboard guidance within the existing BNI theme, typography, Radix/shadcn and Lucide components. No palette/font replacement or MCP component lookup is required.

#### Chapter-wide Manage flow

```text
Assignments → Manage → Review suggested slide links
  Select: search/filter roles and slides; Select all eligible; selected count
  Review: role | slide | template | Existing / Suggested / Conflict / Needs choice
  Preview: current chapter theme/layout; inspect additions and removals
  Apply N links → success counts and Undo this apply
```

- Show every candidate, with paginated/virtualized display if needed. “Select all eligible” refers to the full filtered server candidate set and explicitly states the count; hidden existing/conflicting/manual-unresolved rows are not selected. Filters retain checked IDs and show off-filter selected count.
- Exact default matches for currently unmapped active roles may start selected, but require final Apply. Fuzzy name matches start unchecked. Custom unknown rendering starts unresolved until a compatible explicit choice.
- Show a friendly template label and behavior, e.g. “Single member card”, “Group grid”, “Sponsor sequence”, with member/page counts when known. API template keys remain implementation details.
- Bulk **Use template** applies only to compatible selected rows and shows skipped incompatible rows. It cannot overwrite an existing mapped role without its explicit replacement choice.
- Existing mapped roles show **Keep current links** by default. Per-role **Replace this role's links** requires reviewed before/after and removal count. No chapter-wide blind Replace all.
- Ownership conflict names the owning role; action is to resolve it through role editing. Never steal/transfer a slide as a side effect.
- Preview uses the current applied theme and effective layout from B15. B06 labels identify applied versus editing theme. Draft mapping preview performs no persistent write and shows actual compatible render results; no fabricated thumbnail presented as a generated preview.
- Apply is disabled for unresolved selected rows, stale preview, conflicts or pending request. Validation/network failure retains selections and template choices; offer Refresh suggestions without discarding safe user input.

#### Per-role create/edit flow

Reuse the same candidate table inside Add/Edit Role: one **Select suggested slides** action, all compatible templates prefilled, optional bulk override and preview. Save role metadata plus reviewed mappings in **one transaction**. A conflict saves neither. Do not require the user to create an unlinked role first; empty mapping selection remains valid for a non-PPT role.

#### Accessibility and performance

Use controlled Dialog/Sheet, semantic table on desktop and labelled row cards on mobile. Checkbox/select buttons have visible labels; touch targets at least44px, visible focus, text contrast4.5:1, text/icons plus color for statuses. Tab/Space/Enter/Escape work consistently; pending apply prevents accidental close/double-submit. Errors use `role=alert`, result count/status `aria-live=polite`; returning from preview restores focus to the selected row. Use current type sizes, at least16px input text on mobile. Honor reduced motion.

Do not load/render a preview for every unselected row. Fetch candidates once per chapter/version, debounce search, render thumbnails lazily for inspected/visible selected rows, cancel stale chapter requests and keep query keys scoped by actor/chapter. Selection state clears on actual chapter/actor change, never migrates to the next chapter.

### 7. B21 recommendation and mutation contracts

#### Shared pure recommendation

New `src/lib/ppt/role-slide-link-suggestions.ts` returns candidates, template inference source, current links, compatibility and blockers. It does not write.

Template precedence:

1. Preserve current mappings and their templates by default.
2. For unmapped roles copied from a known default version, use that exact chapter-consumed version's per-role/per-slide mapping, including intentional exceptions such as President `sponsor_card`.
3. Existing unprovenanced role with exact active-default slug can receive that active snapshot's suggestions, explicitly labelled and pinned to its version during preview. This is a manual reviewed action on an old chapter, not automatic sync.
4. For name-only matches, use a compatible canonical designation template when defined; mark as Suggested and unchecked.
5. Unknown/custom designation requires explicit choice from the supported designation renderer registry. Do not infer from frequency/member count or expose every master-layout slot schema as a template.

Create a shared supported-template registry with friendly label, runtime key, compatible slide types/modes and preview behavior. Initially include all six currently valid designation keys: `single_person`, `multi_person`, `sponsor_card`, `presenter_card`, `sponsor_video_sequence`, `champions_auto`. Reject invalid pairings. Registry, runtime dispatch and existing seeded mappings must agree; an unknown live mapping remains preserved/readable and must be reconciled before explicit replacement, not silently converted.

#### Read-only suggestions and draft preview

`POST /api/chapters/:chapterId/role-definitions/slide-link-suggestions/preview`

Request: `{roleIds?: string[], intent:'onboarding'|'manual', draftOperations?: MappingOperation[]}`. Missing roleIds means all active roles in the authorized chapter. Response: role metadata/current mapping revisions, all candidates, supported choices/compatibility, blockers, before/after summaries, count and a signed preview token bound to actor/chapter/defaultVersionId/policy revision/input hash and each role's metadata `updatedAt`, expires after30minutes. No bootstrap, mapping, assignment, audit-write or provider call. Actual draft image preview reuses B15's owned effective-layout renderer and does not save a document.

Bounds: **100 distinct roles and 500 mapping rows per atomic operation**, covering the entire built-in27-role set and the older55-role reference size. Query/display pagination does not silently reduce selected scope. Above the bound, show the limit and require an explicit smaller selection; never commit an implicit first page. The research agent's earlier25-role/100-row suggestion is superseded because it would reject selecting all27 roles.

#### Apply

`POST /api/chapters/:chapterId/role-definitions/slide-link-suggestions/apply`

```json
{
  "idempotencyKey": "uuid",
  "previewToken": "server-signed-token",
  "operations": [{
    "roleId": "uuid",
    "expectedMappingRevision": 4,
    "mode": "add-if-unmapped",
    "mappings": [{"slideId":"logical-slide-key","templateKey":"sponsor_card","displayOrder":1,"displayMode":"ROLE_TITLE"}]
  }]
}
```

`mode` is `add-if-unmapped` or `replace-confirmed`. For replacement the preview contains the complete reviewed old/new set and the request includes explicit confirmed role IDs. The UI does not send internal IDs as labels.

Server requirements, in order:

1. Live active actor/chapter `ppt.edit` plus typed `roles.manage` capability, granted to authorized Chapter Admin and explicit-context Super Admin; ordinary Showrunner cannot manage role definitions. Business-role default copy never grants this capability.
2. Parse the bounded request/key and compute its canonical hash. Look up `(chapterId, 'APPLY', idempotencyKey)` immediately after live authorization. A matching accepted receipt must belong to the same actor and hash: return its stored result/current undone state **before** token-expiry/staleness checks. Changed hash409; another actor's request key404. This lookup writes nothing.
3. Only for a fresh request, verify token binding/expiry and current permission; validate full bounds/duplicates/registered templates, type/owned role and chapter slide keys. Invalid400; forbidden401/403; foreign nested404.
4. Open one serializable transaction. Lock selected roles in deterministic ID order; recheck receipt after lock, then use role mappingRevision and token-bound metadata updatedAt for optimistic preconditions. A metadata edit since preview also returns409. Old PUT, batch, role lifecycle/create and undo share this lock/revision writer so there is no unversioned path.
5. Re-read ownership directly from mappings/persisted SlideDefinition and validate the **entire** operation before changes. `add-if-unmapped` requires empty set. Any stale role or unique ownership conflict returns structured409 and commits nothing. If suggestions used the current active defaults for an unprovenanced chapter, a changed active pointer invalidates that preview. A chapter-consumed immutable snapshot remains valid when a newer global version is published.
6. Replace only explicitly confirmed sets; create the selected unmapped sets, stamp actor and advance each affected revision once. Commit all roles plus one receipt atomically.
7. Receipt key unique by `(chapterId, operation, idempotencyKey)` where operation is `APPLY` or `UNDO`, plus canonical request hash. For APPLY hash the reviewed operations and pinned preview identity. Store before/after mapping snapshots, revisions, actor, result, operation, nullable parentApplyReceiptId and createdAt in new `RoleSlideLinkBatch`; no secrets/profile fields. Repeat the same actor/hash check in the transaction and collision reread.

Serializable retry is bounded to3 attempts for retryable DB serialization errors; after that return409 retryable conflict, not partial success. On a receipt-key unique collision, roll back the failed transaction, reload that validated chapter/operation/key receipt, compare canonical hash and return its result or changed-request409. Only a slide-ownership unique collision returns an owner conflict. Full transaction rollback keeps preimages exact. Receipts/history remain retained; idempotency records are not automatically deleted. Undo is available for24hours; expiry limits a new undo, not replay of an accepted request.

#### Undo

`POST /api/chapters/:chapterId/role-definitions/slide-link-suggestions/:receiptId/undo`

Request `{idempotencyKey}`; same live authorization. Resolve owned parent Apply receipt and canonical hash of `{receiptId}`; first lookup `(chapterId, 'UNDO', idempotencyKey)`. Same key/hash returns its accepted undo receipt before current-state/expiry checks; reused key/different receipt409. For a new undo lock all affected roles; require still matching post-apply revisions and available slide ownership. Any later edit/deactivation/deletion/claim gives409 with no partial restore. Otherwise restore the complete preimage in one transaction, advance revisions, mark the parent undone and retain a new undo receipt linked by parentApplyReceiptId. Concurrent duplicate undo receipt collisions follow the same rollback/reread/hash rule. A second undo under a new key returns the existing undo result for an already-undone parent, without restoring again. Retrying original Apply after Undo returns its historical receipt with current `undone` state; it does not reapply mappings.

#### Individual create/edit compatibility

Extend existing role POST/PUT request schemas with optional reviewed `mappings` plus expected revision where editing, delegated to the same transactional writer. Old clients without mappings retain their existing metadata-only behavior. Existing mappings PUT retains URL/body compatibility but acquires the same lock, performs registered-template/ownership validation, advances revision and returns it. No metadata save precedes a mapping validation failure in the new UI.

### 8. B21 exact file ownership

- New `src/lib/ppt/role-slide-link-suggestions.ts`, `designation-template-registry.ts`, `role-slide-mapping-service.ts`, with pure/helper and real-handler tests.
- New preview/apply/receipt-undo route files under `src/app/api/chapters/[chapterId]/role-definitions/slide-link-suggestions/`.
- Existing role create/PUT and `[roleId]/slide-mappings/route.ts` delegate shared writer; `src/hooks/useRoleDefinitions.ts` handles typed versions/conflicts/receipts and chapter-scoped invalidation.
- New `src/components/assignments/BulkSlideLinkDialog.tsx`, `SlideLinkCandidateTable.tsx`, `SlideLinkPreview.tsx`; assignments page becomes a small integration change. Existing per-role template selector consumes shared registry.
- `prisma/schema.prisma` plus one coordinated additive migration for mappingRevision, default provenance and batch receipt. B20 foundation owns the initial schema lease; B21 waits for it to integrate before generating its migration.
- B15 owns effective-layout/draft rendering and preview guard changes. B21 consumes its contract; it does not independently rewrite Python renderer or current/draft source resolution.

### 9. Named TDD scenarios

The following **38 scenarios** extend the original118 to **156 across B01–B21**. These are planned scenarios, not executed tests; parameterized cases may exceed the scenario count. Preservation P01–P18, sweep S01–S18 and SW regression rows remain separate acceptance requirements.

| ID | Fixture/action | Required assertion / layer |
|---|---|---|
| B20-T01 | Bootstrap selected approved manifest | V1 role/mapping counts, fields, order and hash exact; no member/user/profile data. Seed + relational. |
| B20-T02 | Anonymous/Admin/LT versus SA read/publish | 401/403 and zero writes; SA succeeds; no cross-chapter payload. Real routes. |
| B20-T03 | Duplicate slugs/slide ownership, bad limits/type/template/blueprint | 400 with specific draft errors, no version/pointer created. Validation/API. |
| B20-T04 | Publish V2 | V1 byte-identical and queryable; active pointer advances once. Postgres. |
| B20-T05 | Two editors publish from same V1 | One succeeds, other409; no stale active pointer. Postgres concurrency/UI. |
| B20-T06 | Admin creates new chapter | Full active version copied with independent row IDs, owned slide keys, no assignees and exact provenance. Route/Postgres. |
| B20-T07 | Signup with old skip/count fields | Receives full active role set, member selection remains optional; no zero/prefix provisioning. Signup route/UI. |
| B20-T08 | Copy failure / concurrent keyed Admin and onboarding create retry | Rollback leaves no orphan rows; same scope/key/hash returns one chapter/receipt/outbox, changed hash409; route replay sends no mail; legacy no-key limitation explicit. Postgres/outbox. |
| B20-T09 | Existing V1 chapter, publish reduced V2, create next chapter | Existing rows/assignments/layout/profile hashes exact; new chapter receives reduced V2. Relational/preservation. |
| B20-T10 | Edit local role and create another chapter | Local change cannot mutate immutable version or another chapter's copies. API/Postgres. |
| B20-T11 | Locally remove role then load assignments/access/link supporting chapter | Deleted role stays absent; zero-role chapter not reseeded; old seed route410. Real callers/worker. |
| B20-T12 | Deactivate role with holders | Hidden from active controls, PPT generation/counting/health/sponsors and role-bound seating resolution; retained holders/history; reactivate restores intended local state. Generator/API. |
| B20-T13 | Deactivate designated permission with old JWT | Next privileged request denied by live policy; role strings in token grant nothing. Auth/session integration. |
| B20-T14 | Remove assignment / retitle | Transactional before/after event exact; member/profile/draft/media unchanged; unchanged assignment ID retained. Postgres/P01. |
| B20-T15 | Delete active or assigned role, then unused inactive role; seating reference | Delete conflicts while active/assigned/referenced; referenced deactivation also409 until explicit reference cleanup; safe deletion retains audit snapshots and profile data. Postgres. |
| B20-T16 | Bulk desired list and LT-user create/edit | Shared scoped reconciler changes only intended assignments; no chapter-wide delete/recreate, no unrelated member loss. Three real routes. |
| B20-T17 | Reference import containing foreign asset/member/layout IDs or custom blueprint | Reject unsafe metadata; portable custom definition copied into destination with its own IDs; no reference chapter content/grants. Validation/Postgres. |
| B20-T18 | Expand migration/bootstrap/new release and compatible rollback | Existing protected data hashes exact; default source version pinned; incompatible old image rejected by rollback floor. P13–P15/release. |
| B21-T01 | Exact default President / known chapter-consumed version | All expected mappings and sponsor_card exception retained; newer global default cannot silently change old suggestion. Pure helper. |
| B21-T02 | Fuzzy name candidate | Unchecked inference, labelled suggestion, zero write before Apply. Helper/UI. |
| B21-T03 | Unknown custom designation/non-designation | Designation requires explicit compatible choice; non-designation rejected. Helper/API. |
| B21-T04 | Existing customized mapping | Default skip preserves row IDs/template/order/revision byte-for-byte. API/Postgres. |
| B21-T05 | Explicit replacement | Before/after lists complete removals/additions; missing confirmation rejects; only confirmed role changes. UI/API. |
| B21-T06 | Slide owned by another role | Specific blocker names owner; cannot transfer/steal by apply or undo. Postgres. |
| B21-T07 | Persisted custom designation omitted by static health catalog | Eligibility/ownership derived from actual definition/mappings. Real routes. |
| B21-T08 | 101 roles/501 rows/duplicate ID/bad template/type/order | Structured400 before writes; valid27-role built-in set accepted in one selection. Helper/API. |
| B21-T09 | Multi-role Apply valid | All mapping rows, revisions, actor and one receipt commit together. Postgres. |
| B21-T10 | One invalid row in otherwise valid batch | Entire batch leaves mappings/revisions/receipts unchanged. Postgres. |
| B21-T11 | Second tab mapping/metadata edit or default publish after preview | Mapping/metadata change409; active-default fallback pointer change409; immutable chapter-consumed version stays valid; zero writes on conflict and choices retained. Postgres/browser. |
| B21-T12 | Concurrent claims on same unowned slide | Unique owner preserved; loser structured409, no partial roles; bounded serialization retry. Postgres concurrency. |
| B21-T13 | Concurrent duplicate Apply/network replay, changed reused key | One result/receipt; key collisions reread original result; changed hash409; accepted expired-preview retry returns receipt; retry after undo does not reapply. Postgres/API. |
| B21-T14 | Undo unchanged set, concurrent duplicate Undo, later edit/deactivate/claim/expiry | Exact atomic preimage restore; same undo key/hash returns original result, changed target409; new expired/conflicting undo409; no repeated/partial restore. Postgres. |
| B21-T15 | Keyboard and mobile review/apply/error | Logical focus/Space/Enter/Escape, labelled controls/status, no horizontal overflow or double-submit, input retained on failure. Playwright. |
| B21-T16 | Current/draft template preview then generated synthetic deck | Preview performs zero DB write; actual current layout/theme/template and output data agree; no foreign assets. B15 renderer/deck. |
| B21-T17 | More than10 suggestions, filter/search/select all, chapter switch | Full filtered candidate selection/count; off-filter selections explicit; chapter/actor switch clears scoped draft and cancels stale responses. Browser. |
| B21-T18 | Each of six valid seeded template types in individual/bulk editor | Correct labelled options/compatibility, preserve existing valid key, no silent single/multi conversion. Helper/UI/generator. |
| B21-T19 | New/Edit role metadata + mapping conflict | Neither metadata nor mappings commit; valid combined request commits once; old metadata-only client remains compatible. Real routes/Postgres. |
| B21-T20 | Foreign/inactive/revoked actor or nested role/slide; permission changes | Correct401/403/404 before lookup/write; stale authorized preview cannot authorize Apply after revoke. Route/session integration. |

Planned tests: new `src/lib/roles/__tests__/role-default-versions.test.ts`, `designation-reconciler.test.ts`, `role-lifecycle.test.ts`; Admin route-local tests; extend chapter/signup/designation/LT-user tests; new `src/lib/ppt/__tests__/role-slide-link-suggestions.test.ts`, `designation-template-registry.test.ts`, batch route tests and `tests/bni-role-defaults.spec.ts`, `tests/bni-slide-links.spec.ts`. Use disposable DB and blocked email/provider transports, never live Kronos for writes.

Run named red/green tests and affected generators/auth/seating tests, then required lint/typecheck/build on the current integrated candidate. Browser checks use `playwright.bni-fixes.config.ts` and isolated synthetic chapter/member/layout assets. After deployment, SA publishes an intentionally reviewed version and verifies a controlled new chapter; existing Kronos counts/IDs/preservation hashes remain unchanged. Bulk live acceptance uses an authorized reviewed fixture chapter, with before/after and guarded Undo; no unapproved production relinking.

### 10. Parallel packets and release order

| Packet | Owner / dependencies | Exclusive writes and completion |
|---|---|---|
| MR-O1 foundation | Schema/role service writer after Task0, MR-A contract and preservation gate | Version/provenance/history models, V1 bootstrap validator, publish/copy/reconcile services and tests. Coordinate schema lease with commerce/profile owners. |
| MR-O2 provisioning/global editor | Role defaults writer after O1; UI can begin against frozen typed fixtures | Both create paths, healing removal, global editor/API. Can proceed alongside local lifecycle consumer work with separate manifest. |
| MR-O3 local lifecycle | Auth/PPT/designation owners after O1 under handed-off leases | Live deactivation, history/reconciliation, removal UI and consumer filters. Source file leases for auth, rules-based and seating transferred from prior owners. |
| MR-P1 bulk backend | Mapping writer after O1 schema contract and MR-A; no assignments-page edits | Registry/recommender/shared writer, preview/apply/undo routes, receipts/revisions and DB tests. Consume published defaults, not new parallel static catalog. |
| MR-P2 bulk UI | UI writer can prepare independent components after contracts; integrate after P1/B15 | Candidate/preview dialog/components/hooks and atomic role save. One integration owner owns assignments/page.tsx for O3/P2; no simultaneous page writers. |

Foundation/preservation/security tasks gate affected activation, not all isolated implementation. With six slots use coordinator, two/three writers, one focused test/research worker and one independent reviewer, replenishing work as leases free. O2/O3/P1 and independent UI components can run concurrently after contracts; schema and release operations are serialized.

Release receipts remain per feature. B20 is accepted only when both creation paths, future-only publication and local lifecycle effects work; B21 only after review/preview/atomic apply/retry/undo/template compatibility work. Merge/deploy the tested current target, carry every ready packet through the existing authorized release process, verify actual version/user flow and preservation, and retain the compatibility rollback floor. This chat produces the plan only; execution belongs to the new chat.

## Part 4 Mandatory profile data preservation and recovery

> **For agentic workers:** Use `superpowers:subagent-driven-development` or `superpowers:executing-plans` for implementation, with TDD and an isolated worktree. This document is planning only; execute it in the new chat through the parallel delivery plan.



**Goal:** Preserve every existing Kronos profile, draft, submission, review record and uploaded file throughout B01–B19, including data submitted while releases and rollback occur.



**Architecture:** Reuse `ProfileSnapshot` as an append-only preservation ledger. Keep current profiles and the one-PENDING review workflow; retain draft heads with revision/state rather than deleting them. Deploy additive changes and roll back code while keeping the current database and upload volumes.



**Tech Stack:** Next.js, Prisma/Postgres, Docker persistent volumes, native SSH/backup scripts, Vitest and isolated Playwright.



**Spec:** Owner instruction, 2026-10-03: the Kronos profile form data people fill must not be deleted. This extends the [19-item specification](2026-10-03-bni-tdd-implementation-matrix.md) and is mandatory for the [parallel execution plan](2026-10-03-bni-parallel-execution-and-handoff.md).



### Global constraints



- Never delete/recreate the real Kronos chapter or its members to solve routing, imports, login, layout or billing defects.

- Preserve `Member.id`, `MemberProfile.id/profileToken`, all form fields, draft/submission payloads, review metadata, `ProfileSnapshot` records and URL-to-file bindings.

- Import/shuffle changes seating only. Billing changes entitlements only. Logo/theme changes branding only. OTP changes access only. None may reset profile data.

- No live `prisma migrate reset`, `prisma db push`, full demo seed, `--reset-roster`, `docker compose down -v`, volume pruning, or profile-file garbage collection during this campaign.

- Raw profile data and database dumps stay in access-controlled backup storage outside Git and ordinary test artifacts. Commit synthetic fixtures and sanitized verification receipts only.

- Normal rollback changes images/configuration; it must retain the newest database, snapshots and volumes. Never restore a pre-deploy database over new submissions.



### 1. Evidence and exact risk locations



Source baseline is `.worktrees/seating-recovery@b5d5571e`. Runtime read-only inspection, 2026-10-03 confirmed app and PPT images `4140c98a` on `sasha@192.168.10.61`.



| Existing location | Evidence | Required treatment |

|---|---|---|

| `prisma/schema.prisma:395` MemberProfile | Complete current form fields, including private family/address fields, photos/video and crops | Hash and preserve every column, not only fields used in PPT. |

| `schema.prisma:452` ProfileDraft | One mutable JSON row/member | Add revision/state; preserve every accepted payload before advancing the current head. |

| `schema.prisma:461` ProfileSubmission | Full payload/status; one-PENDING constraint | Retain current behavior with immutable revisions before replacement. |

| `schema.prisma:483` ProfileSnapshot | Scalar chapter/member IDs, JSON, source, trigger metadata; no cascading relation | Reuse for durable historical envelopes; never bulk-delete. |

| `src/app/api/public/[token]/members/[memberId]/profile/route.ts:187` | Re-submit replaces pending payload; lines244–251 delete draft after submit | Archive changes transactionally; seal the draft head instead of deleting it. |

| `src/app/api/profile/[token]/route.ts:84` | Legacy public submit also replaces pending payload | Route through the same preservation service or retire only after every caller migrates. |

| `src/app/api/public/[token]/members/[memberId]/profile/draft/route.ts:88` | Autosave upserts one JSON payload | Revision-aware transactional save, retry and conflict handling. |

| `src/app/profile/[token]/[memberId]/ProfileForm.tsx:384` | Debounced autosave; discard can be followed by another save | Keep dirty data during errors/OTP changes; cancel obsolete saves and use revision/request IDs. |

| `src/lib/upload.ts:107` | Nonexclusive file write; versions above three are unlinked at117–136 | Adopt narrow parked retention/exclusive-create patch; no pruning. |

| `src/lib/profile-snapshot.ts:5` and chapter review route:165 | Approval snapshots the previous approved profile | Preserve existing raw `pre_approval` format; add immutable decision/pending history. |

| `src/app/api/chapters/[chapterId]/members/[id]/profile/route.ts:58` | Direct Admin upsert lacks a before-image | Snapshot current profile and apply the update in one transaction. |

| Member/profile/draft/submission cascade relations in schema | Deleting a member destroys linked current records | No roster reset/hard-delete in campaign tasks. Test migrations and imports for zero such deletion. |

| `scripts/queue-bni-chapter-fetch.ts:154`, chapter DELETE handler:304 | Explicit roster/chapter deletion paths | Exclude from implementation/sweep commands; prove no task invokes them. |

| `scripts/deploy-zero-downtime.sh:242` | Pre-migration backup covers DB; does not by itself verify upload archives | Add complete paired preservation bundle and restore-manifest gate. |

| Deployment migration:304; `scripts/rollback.sh` | Old app may write during migration; rollback swaps images | Test additive compatibility and live write continuity; no automatic database DOWN/restore. |



#### Verified live volume bindings



| Docker volume | App destination | PPT access |

|---|---|---|

| `bni-tlr_profile_uploads` | `/app/public/uploads/profile` | Same volume |

| `bni-tlr_member_photos` | `/app/public/uploads/members` | Same volume |

| `bni-tlr_uploads_data` | `/app/uploads` | Same volume, read-only |

| `bni-tlr_slide_content` | `/app/public/uploads/slide-content` | Same volume |

| `bni-tlr_layout_assets` | `/app/public/uploads/layouts` | Same volume |



Persistence is verified; overwrite/deletion safety and restore correctness are still implementation/verification tasks. Inspect bindings again before each release. Include PPT uploads or additional roots if any protected record references their files. Do not assume the current three-volume backup list covers every reference.



### 2. Interfaces and additive data changes



**Writer:** profile/storage owner. Other workers may consume these interfaces; they do not edit this service or profile submit/autosave routes concurrently.



Create `src/lib/profile-preservation.ts`:



```ts

type PreservedEntity = 'PROFILE' | 'DRAFT' | 'SUBMISSION' | 'MEDIA';

type PreservationEnvelope = {

  schemaVersion: 1; entityKind: PreservedEntity; entityId: string;

  revision: number; requestId: string; payload: unknown;

  canonicalJsonSha256: string;

  mediaRefs: Array<{url: string; bytes: number | null; sha256: string | null}>;

};

appendProfileRevision(tx, context, envelope): Promise<{snapshotId: string}>;

saveProfileDraft(input): Promise<ProfileWriteResult>;

submitProfileForReview(input): Promise<ProfileWriteResult>;

```



`context` contains validated chapter/member/actor IDs and a source event. `ProfileWriteResult` is `{ok:true, revision, entityId, replayed}` or `{ok:false, status:409, currentRevision, recoverable:true}`; access failures follow the existing B10/B12 contract. Scope/validation happens before any revision or file mutation.



Add `ProfileDraft.revision Int @default(0)` and `state ProfileDraftState @default(EDITING)`; enum values `EDITING`, `SUBMITTED`, `DISCARDED`. Add `ProfileSubmission.revision Int @default(0)` and `Chapter.profilePreservationRequired Boolean @default(false)`. Enable protection on the exact verified real Kronos ID from the capture manifest; synthetic fixtures enable it on their own chapter. Existing payloads/IDs/timestamps remain; no backfill replaces their JSON. Initialize ledger baseline rows idempotently from a reviewed current-state manifest.



Use existing ProfileSnapshot fields with new `source` values prefixed `preservation_v1:`. Envelopes identify draft-save, submitted-draft, pending-create, pending-supersede, decision, Admin-edit and media-upload events. Existing raw `pre_approval` records remain byte-compatible; existing history/diff readers must explicitly distinguish the new envelope sources. Canonical hash recursively sorts object keys, preserves array order and normalizes DateTime values to ISO; it never trims, title-cases or discards stored content.



Serialize each member's profile writes with the same transaction-scoped Postgres advisory lock. An idempotency lookup uses chapter/member/source/requestId inside that lock; retries return the prior result. Conflicting payload under a reused requestId returns 409. Do not dedupe across members or chapters.



#### Bridge old writers before replacing the application



Old app instances and scraper/Admin paths do not call the new service. Therefore service snapshots alone cannot prove P15. In the additive migration, install a tested database bridge for Member/MemberProfile/ProfileDraft/ProfileSubmission INSERT/UPDATE/DELETE, capturing exact OLD/NEW row JSON into ProfileSnapshot with `source=preservation_bridge_v1:<table>:<operation>:old|new`. These bridge records use raw row JSON; the manifest computes their canonical digest. They are distinct from service envelopes and must not break existing snapshot readers. Acquire the same member advisory lock in the trigger so legacy and new writers serialize. The new service may mark its transaction to avoid duplicate bridge records only after its own complete archive is guaranteed; correctness is more important than deduplication.


For a protected chapter, block Chapter/Member/MemberProfile/ProfileSubmission hard deletion and ProfileSnapshot UPDATE/DELETE, including cascading deletes. The Chapter BEFORE DELETE guard must inspect OLD.profilePreservationRequired before the parent disappears; child lookups alone cannot protect a cascading chapter delete. API/settings updates cannot turn off this protection flag. Intercept a legacy ProfileDraft DELETE by sealing its retained head/increasing revision instead; it must not delete data. New code uses explicit sealing. Test raw SQL/legacy writers as well as new routes; generic SQL migration/delete paths must not bypass protection. Nonprotected chapter administration retains its reviewed behavior.



Ship the bridge and storage-safe floor as two reviewed checkpoints inside MR-D. No old/new unsafe upload writers may overlap: drain old profile writes/uploads, route new writes only to the exclusive-create/no-prune version, then resume normal rolling releases. Keep previously accepted data in the verified bundle. If draining requires a brief write-retry gate, keep the form readable/input intact and return 503 Retry-After; prove old/open-form behavior before use. Do not impose an untested write outage or claim old upload code was already concurrency-safe. Subsequent compatible releases exercise ordinary continuous writes.



### 3. Write and browser contracts



#### Draft save and submit



1. New clients send `expectedRevision`, a persistent-in-form `requestId` for that request, and the full `draftData`; server returns the new revision only after transaction commit.

2. GET returns current revision/state plus an editable draft only for EDITING. A submitted/discarded head retains its monotonic revision. Starting a fresh edit requires `startNewDraft:true` against that returned revision; a late old save cannot recreate a submitted draft.

3. Save appends an immutable payload and advances the current draft in one transaction. A stale expected revision returns 409 with no materialized-state mutation; retain the incoming data in the browser for explicit reconciliation.

4. Submit archives the current draft and prior pending payload, writes the new pending revision, then marks the draft SUBMITTED and advances its revision in the same transaction. No draft `deleteMany`. Keep one current PENDING row, its ID and all superseded versions.

5. Approval retains pre-approval snapshot, applies only validated fields, appends the decision and updates submission state atomically. Reject retains payload/media unchanged. Direct Admin updates snapshot the previous full profile first.

6. Discard seals the current head and preserves its archived payload; it cancels stale queued saves. It does not erase accepted history.



#### Existing open forms during rollout



The first server release accepts old clients missing revision/requestId using a compatibility adapter. Every received validated legacy payload is archived under a server-generated requestId. If the draft is still EDITING, serialize and advance it; if already SUBMITTED/DISCARDED, archive the received payload as a conflict and return 409 without reopening/overwriting it. Legacy saves cannot prove ordering, so the immutable archive is the recovery record. Record sanitized legacy-client counts and retire this adapter only after the campaign; do not reject and lose old form bodies silently.



The new client keeps dirty input in memory through409/401/503/network errors; “Saved” appears only after the server commit receipt. For409, offer reload-current or retain-and-reconcile; never silently overwrite another tab. For B10 re-verification, restore the same in-memory values/revision and retry with the same requestId. Do not store private family/address fields in shared localStorage. On navigation/reload with an unacknowledged save, use the existing unsaved-work prompt plus explicit save; do not claim unsent keystrokes were stored on the server.



#### File retention



Adopt the narrow parked `src/lib/upload.ts` change: exclusive file create with retry on name collision, per-product slot indexing, and no MAX_VERSIONS pruning. Keep old URLs resolving. Validate/transcode into a new file path; never overwrite source bytes. Append media-upload envelope only after final bytes are readable and hashed. If recording fails, return a retryable failure while retaining the file; no rollback deletion of a file another record may reference.



No automatic profile/media/history cleanup is part of B01–B19. Disabling a photo/video in the current display does not delete its archived value or file. B12 private-layout migration must preserve publicly approved profile media and prove URL/hash continuity.



### 4. TDD scenarios and exact test locations



Create `src/lib/__tests__/profile-preservation.test.ts`, `src/lib/__tests__/profile-preservation.integration.test.ts`, `tests/profile-preservation.spec.ts`; extend public draft/submit route tests, legacy submit tests, chapter review/Admin profile tests, `ProfileForm` component tests and parked `src/lib/__tests__/upload-retention.test.ts`.



| ID | Fixture/action | Required assertion |

|---|---|---|

| P01 | Existing approved profile with every optional field/crop/URL | Unrelated B01–B19 operations preserve full canonical hash, IDs and profileToken. |

| P02 | Draft revisions 1/2/3 | All three exact payloads remain in ledger; current head is revision 3. |

| P03 | Re-submit existing PENDING | One PENDING ID remains; previous and new payloads are independently recoverable. |

| P04 | Submit draft, then delayed old autosave | Draft is sealed, archived once; delayed request cannot recreate/overwrite it. |

| P05 | Same requestId retry and conflicting reuse | Same payload returns same committed result; conflicting payload409; no duplicate mutation. |

| P06 | Two tabs save expected revision 4 | One advances; other409; both tabs retain input; no silent overwrite. |

| P07 | Approve/reject/Admin edit with business/family/address/crop fields | Before-images, exact decision/reviewer metadata and unrelated fields survive. |

| P08 | Replace every media category repeatedly; eight concurrent product writes | Unique URLs; all current/historical files retain recorded size/SHA256; no unlink. |

| P09 | Change video→photos→video or explicit clear | Current display follows B07; every previous payload and file remains archived. |

| P10 | B12 asset migration/authorization/OTP toggle | Valid public profile media still resolves; private foreign access denied; no file loss. |

| P11 | OTP turns ON while form is dirty; verify and retry | Same input/hash and draft revision survive; no reset on auth error. |

| P12 | Old client and actual old server/SQL writer during rollout | Valid body/OLD/NEW archived by compatibility adapter or DB bridge; sealed head cannot be reopened; no silent request-body loss. |

| P13 | Apply every campaign migration; raw/cascade DELETE and snapshot UPDATE in protected chapter | Existing IDs/relationships/states/hashes exact; destructive operation denied or draft sealed with archive; failed transaction has no partial deletion. Nonprotected chapter policy tested separately. |

| P14 | Fixture bundle restored into scratch DB/volumes | DB JSON, status, reference graph and all file hashes match capture manifest. |

| P15 | Save during deploy, after deploy, then after image rollback | Every committed revision/submission/file survives; no stale DB restore. |

| P16 | Missing required volume, corrupt archive, missing referenced file | Backup verifier fails with exact missing/corrupt item; no false successful protection receipt. |

| P17 | Draft discard and new edit; late requests and snapshot history reader | Old payload retained, new edit revision increases; legacy raw snapshots render correctly. |

| P18 | Foreign chapter/member, invalid media path, failed transaction | No protected-state mutation; failed DB transaction publishes no false “Saved” receipt. |



Use synthetic IDs/fields/media in isolated Postgres. Never point these mutating tests at real Kronos.



Focused commands after test files exist:



```powershell

npx vitest run src/lib/__tests__/profile-preservation.test.ts src/lib/__tests__/upload-retention.test.ts

npx vitest run src/lib/__tests__/profile-preservation.integration.test.ts

npx playwright test --config playwright.bni-fixes.config.ts tests/profile-preservation.spec.ts --project=chromium

```



Run API/component paths named by B07/B10/B17 too. A fixture/import/Postgres failure is setup failure, not the expected TDD defect. No proposed test was executed during planning.



### 5. Backup, restore and release gate



**Create:** `scripts/verification/profile-preservation.ts` with commands `capture`, `compare`, `verify-bundle`; `scripts/backup/bni-profile-preservation.sh`; `scripts/tests/test-profile-preservation-backup.sh`. Enhance existing backup scripts/runbooks without modifying their unrelated retention policy. Use `BNI_PRESERVATION_ROOT` outside the repo; current runbook's dev-host base is `G:\BackupStaging\bni-staging`, but verify the active wrapper/target before using it.



- [ ] Resolve the actual serving host, database/compose project and mount identities. Fail on wrong chapter/host or absent required volume.

- [ ] Create a timestamped bundle: full logical DB dump, every referenced managed-file root (the five app volumes above by default), complete archive/file SHA256 manifest, and per-record canonical digests/reference graph. Raw values remain restricted; summary receipt includes counts/hash only.

- [ ] Account for continuous writes: the DB dump is MVCC-consistent; reconcile its referenced files against the copied archives and copy/retry any newly referenced file. Verify unchanged source bytes. No archive is “complete” solely because tar/pg_dump exited0. Preexisting missing media is reported explicitly and handled as a recovery finding, never fabricated.

- [ ] Copy bundle off the application VM and verify archive hashes. Existing hourly backup has up to an hour of exposure; it is not zero-loss or a proven restore.

- [ ] Restore into a new scratch DB and new scratch volumes. Run `capture/compare` there; require exact recoverability for every captured existing record/file. Corrupt archives and silently skipped volumes must fail.

- [ ] Before each live release, capture an incremental current manifest and a verified preservation bundle. Keep original campaign bundle and release bundles outside ordinary backup rotation until all issues are accepted.

- [ ] Deploy only additive, old/new-compatible schema. Check all container mounts retain the same volume identities, the LT20 asset survives, and actual public profile/read/review URLs still work.

- [ ] Compare baseline protected IDs/files plus changes committed during the interval. Unchanged rows match exactly; intentional member edits have immutable before/after history. New submissions increase the set and must survive. Never assert whole-database equality while people are legitimately submitting.

- [ ] If a protected record/file disappears or an unexplained hash change occurs, stop the release queue and preserve current state. Recover missing data from scratch with targeted inserts/files that cannot overwrite later valid data; reverify before resuming.



Code rollback retains expanded schema/ledger, database bridge/guards and volumes. A pre-preservation binary cannot safely write new revision-aware drafts/uploads; retain the last compatible preservation release as the rollback floor, or fix forward. Do not execute commented DOWN SQL on live data as routine rollback. Physical full database/volume disaster recovery is a separate incident procedure; it requires accounting for submissions after the backup and cannot be treated as an ordinary hotfix rollback.



### 6. Definition of done



All P01–P18 pass at their stated layer, a real bundle is restored and verified, all release receipts carry preservation comparisons, and public Kronos submissions continue through container replacement. A named volume, a count-only backup, or a successful UI load alone does not close this requirement.

## Part 5 All accepted sweep findings RCA corrections and regression cases

**Date:** 3 October 2026, Asia/Kolkata. **State:** discovery complete; fixes are planned. No application code, production data, accounts, payments, services or deployments were changed by this sweep.

### Result and evidence boundary

Five parallel domain audits, operations probes and an independent review produced **23 accepted defect records: 12 additional product defects and 11 concrete cases covered by existing B/P requirements**. The two newly requested features are separately planned as B20/B21; they are not counted as sweep defects.

The [merged coverage ledger](../audits/2026-10-03-bni-sweep-coverage.csv) contains all **158 API files and 60 page files**, with no inventory gaps. Coverage means source review, including guard-marker screening where stated, plus selected synthetic probes. It does not mean every verb, actor, browser or database flow passed. The [independent review](../audits/2026-10-03-bni-sweep-review.md) rejected unsupported claims and corrected priorities before consolidation.

- Audited clean source: `.worktrees/seating-recovery@b5d5571e8e43e48f11b38b84b7b309202e076c09`.
- Its Git tree is identical to serving merge `4140c98a0fdf61a04ea1d1809816d81022e5cb2d`. Fresh native public health returned that version, `ok`, DB connected.
- **L:** limited live observation. **M:** actual source executed with synthetic mocks. **S:** source/data-flow evidence only. These labels do not imply a committed DB write or historical impact.
- A probe which passes by asserting the current fault reproduces a defect; it is not a passing fix regression.
- No real Kronos profile contents were exported for fixtures. Live diagnostic evidence stores keys/counts, not chapter/profile payloads or credentials. Further potentially destructive or disclosing probes were confined to mocks.

### Accepted registry

Paths below are relative to the audited source. Detailed commands, source lines and fixture limitations are in the linked domain reports.

| ID | Priority / scope | Defect and RCA | Correction / delivery owner | Evidence |
|---|---|---|---|---|
| SW01 | P1; existing B12 | `api/health/route.ts:8–56`: anonymous `detail=true` selects global chapter, job/history and credential-validation metadata. Query parameter acts as authorization. | MR-A/J: retain minimal public health; require live Super Admin/service authorization for diagnostics and redact errors. | L + M; [OPS-01](../audits/2026-10-03-bni-sweep-operations.md) |
| SW02 | P1; existing B12/P18 | `api/internal/bni-fetch/submit-profile/route.ts:168–336`: worker key + UUID syntax are checked, but the job is never loaded. Body chapter controls profile/member writes independently of job ID. | MR-A with MR-D: load job, derive chapter and validate worker claim/type/state before any write. Reject missing/mixed job/chapter. | M; [OPS-02](../audits/2026-10-03-bni-sweep-operations.md), also ISO-01; one record |
| SW03 | P2; existing P05/P12 | Same worker route repeats member/profile write calls and history on identical submissions. It has no accepted payload hash/report claim. | MR-D worker adapter: transactionally claim `(jobId, reportType)` and canonical hash; same replay returns receipt, changed replay conflicts. | M sequential calls; [OPS-03](../audits/2026-10-03-bni-sweep-operations.md); DB/races held |
| SW04 | P1; **additional** | `scripts/deploy-zero-downtime.sh:234–248`: accepted/previous tag files are rotated before the mandatory backup succeeds. Failed deployment can nominate an unaccepted rollback image. | MR-R release owner: write attempt state separately; update accepted pointers only after exact-image readiness and acceptance. | M full script copy; [OPS-04](../audits/2026-10-03-bni-sweep-operations.md) |
| SW05 | P1; **additional** | `.gitlab-ci.yml:299–310`: `git … && cleanup || true && deploy` masks Git failure because the exception covers the preceding chain. | MR-R: strict remote script; only the intended optional cleanup gets a bounded exception. Pin checkout/image to expected SHA. | M exact shell chain; [OPS-05](../audits/2026-10-03-bni-sweep-operations.md) |
| SW06 | P1; **additional** | `scripts/rollback.sh:147–198`: unhealthy replacement containers only warn, then healthy older replicas are stopped; external HTTP 200 does not prove restored image. | MR-R: keep accepted healthy replicas until app/PPT replacement readiness and image identity pass; failed rollback exits nonzero and preserves serving state. | M full script copy; [OPS-06](../audits/2026-10-03-bni-sweep-operations.md) |
| SW07 | P2; **additional** | `admin/analytics/page.tsx:18–35`: first 100 chapter/user rows are used as totals despite pagination metadata. Query errors can appear as zero. | MR-S admin/report owner: server aggregate endpoint with explicit filters and errors; do not fetch every row merely to count. | M component: fixture total 201 displays 100; [OPS-07](../audits/2026-10-03-bni-sweep-operations.md) |
| SW08 | P2; **additional** | `admin/page.tsx:32` links `/admin/settings`; only `/admin/global-settings` exists. | MR-S: correct target and verify authorized direct/reload navigation. | M source render; [OPS-08](../audits/2026-10-03-bni-sweep-operations.md) |
| SW09 | P2; **additional** | `components/forms/LoginForm.tsx:152–157` advertises `/forgot-password`; there is no recovery page or API. | MR-S: provide a working recovery/help page using the existing Admin-assisted reset process; do not advertise an unimplemented email reset. | L 404 + S; [OPS-09](../audits/2026-10-03-bni-sweep-operations.md) |
| SW10 | P2; **additional** | `lib/billing/payment-return-path.ts:13–20`: retry-path check rejects `//`, accepts `/\\host`. Browser URL normalization turns it into an external origin. | MR-K/L: canonical same-origin URL parser and allowlisted internal purchase routes; fallback to bound Billing/onboarding route. | M helper + URL parser; [C-COM-01](../audits/2026-10-03-bni-sweep-commerce.md) |
| SW11 | P1; **additional** | `api/public/[token]/otp/send/route.ts:16–58`: body email overrides the member's trusted recipient. Verified code is bound to member ID but not a trusted destination, allowing pending-submission impersonation. | MR-H/D: derive trusted recipient on server; remove arbitrary override; bind grant to chapter/member/purpose and preserve dirty draft on denial. | M; [NEW-PROF-01](../audits/2026-10-03-bni-sweep-profiles.md); no approval/account takeover proved |
| SW12 | P1; **additional** | `api/profile/upload/route.ts:14–62`: unguarded legacy uploader embeds unvalidated token in a filename; `path.join` escapes its managed folder. Extension-only checks also accept raw SVG. | MR-D/J: retire unused legacy writer with 410 after caller check; route supported uploads through owned grant-bound service, canonical root and content validation. Retain existing files. | M calculated target; [NEW-PROF-03](../audits/2026-10-03-bni-sweep-profiles.md); real FS/XSS held |
| SW13 | P2; **additional** | Dashboard `[chapterSlug]/profiles/page.tsx:28–31,107–113` copies a MemberProfile token into `/profile/:token`, whose resolver accepts only chapter slug/public token. Normal copied links 404. | MR-B/D: emit `/profile/{canonicalChapterSegment}/{memberId}` matching the existing member form; preserve chapter ownership and OTP. No token rotation/data replacement. | S + M resolver; [NEW-PROF-04](../audits/2026-10-03-bni-sweep-profiles.md) |
| SW14 | P0 aggregate; existing B12 | Legacy `api/ppt/members`, `stats`, root proxy and `seating-arrangement` lack handler authentication and middleware excludes the family. Global reads and proxy actions trust callers. | MR-J: retire obsolete routes with 410; migrate retained dashboard callers to authorized chapter APIs. Legacy seating deletion concerns `SeatingArrangement`, not current `SeatingOrder` (individual action P2). | S + M seven cases; [PPT-SW-01](../audits/2026-10-03-bni-sweep-ppt.md); deployed edge held |
| SW15 | P1; existing B12 | `api/ppt/preview-slide/[slideKey]/route.ts:39–86` accepts foreign chapter query after session-only check and queries foreign slide. | MR-J/F: chapter action guard before data lookup; same-chapter layout/asset ownership and private output policy. | M foreign lookup with null slide, not rendered bytes; [PPT-SW-02](../audits/2026-10-03-bni-sweep-ppt.md) |
| SW16 | P1; existing B12 | `api/presentations/[id]/route.ts:184–206`: DELETE resolves actor context then updates presentation by ID alone. | MR-A/J: owned lookup/update predicate; foreign/missing resource 404 and zero archive mutation. | M returns 200/unscoped update call; [PPT-SW-03](../audits/2026-10-03-bni-sweep-ppt.md) |
| SW17 | P2; existing B12/S12 | `lib/ppt/generators/rules-based.ts:160–181,364–369`: global latest activity month can select B's month for A. Globally unique member IDs prevent B's values populating A; A output can be empty/stale. | MR-E/F: chapter-scoped month selection and rows, reuse correct selected period contract. | S; [PPT-SW-04](../audits/2026-10-03-bni-sweep-ppt.md); relational/render fixture held |
| SW18 | P1; existing B12 | `api/chapters/[chapterId]/bni-credentials/status/route.ts:17–41,110`: session-only guard permits foreign credential-status lookup, schedule upsert and validation-job enqueue. | MR-A/Q: live chapter + credentials capability before queries; GET read-only, explicit authorized validation/enable command. | M; [ISO-02](../audits/2026-10-03-bni-sweep-isolation.md) |
| SW19 | P1; existing B12-T07 | `api/me/chapter-access/route.ts:130–177`: Chapter Admin self-creates SUPPORTING grant if target has no other active Chapter Admin, then copies credentials/modules. | MR-A: only Super Admin-controlled grant workflow; source and target authorization, auditable grant, no implicit credential copy. | M 201; [ISO-03](../audits/2026-10-03-bni-sweep-isolation.md) |
| SW20 | P1; **additional** | `api/chapters/[chapterId]/bni-fetch/status/route.ts:166–245`: status polling re-enables a manually disabled schedule and queues initial/backfill jobs. Worker repair repeats the conflicting auto-enable behavior. | MR-Q automation owner: preserve explicit operator disable; observer GET has zero mutations; explicit idempotent enable/reconnect/backfill commands. | M schedule enable + six job-create calls; [S15-F01](../audits/2026-10-03-bni-sweep-members-reports.md) |
| SW21 | P1; existing B10/S06 | `api/chapters/[chapterId]/settings/route.ts:84–100`: two PATCHes merge their own changes into the same old JSON, then replace the blob; one loses the other's keys. | MR-D/I shared settings owner: locked targeted JSON merge and revision/audit in transaction; stale same-key edits 409. | M two whole-blob writes; [B10/S06-F01](../audits/2026-10-03-bni-sweep-members-reports.md); real race held |
| SW22 | P1; existing B12 | Seating power-team, avoidance-pairs and layout-defaults validate member ID shape, not same-chapter eligibility. Separate foreign keys do not enforce chapter/member pairing. | MR-A/M: owned active-member resolver inside transaction for every nested ID; reject mixed/inactive/missing IDs with zero writes. | M power-team 201 + S related paths; [S08-F01](../audits/2026-10-03-bni-sweep-members-reports.md) |
| SW23 | P2; **additional** | `attendance/route.ts:10–14,75–120`, `meetings/reports/route.ts:18–21,107–120`: regex accepts impossible date; JS normalizes 2026-02-31 to March 3, misaligning stored/query date and report label. | MR-S: shared strict date-only calendar parser before queries/writes; report label from validated date. | M attendance + S report; [S07-F01](../audits/2026-10-03-bni-sweep-members-reports.md) |

**Counts:** one P0 aggregate, fourteen P1 and eight P2 records. The 12 additional records are SW04–SW13, SW20 and SW23. SW03 extends the already specified preservation idempotency/legacy-writer contract. SW01/02/14–19/21/22 add concrete evidence to existing requirements. Do not issue another business B-number for these duplicates.

### Required regression scenarios

These are future fix assertions. Run each against the unchanged candidate to prove the fault where possible, then against the fix. Source-only cases first need a valid synthetic fixture; a missing fixture is not the expected red result.

| Finding | Exact scenarios / assertions | Test layer |
|---|---|---|
| SW01 | Anonymous detail 401 and **zero diagnostic queries**; authorized SA detail redacted; public minimal health still works for containers. | Route; isolated HTTP |
| SW02 | Existing job A/body B rejects before any member/profile/history write; missing/cancelled/wrong-type/wrong-worker job rejects; legitimate A job succeeds. | Route + disposable Postgres |
| SW03 | Same job/type/hash retry returns same receipt with one history/result; changed hash 409; simultaneous claims commit once; failed transaction can retry without partial profile changes. | Real Postgres; P05/P12 |
| SW04 | Backup/pull/migration/readiness failure leaves accepted/previous pointers byte-identical; accepted exact-image deployment advances pointers once; retry never makes failed tag the rollback default. | Shell sandbox + release receipt |
| SW05 | Git fetch/reset failure prevents deploy; allowed cleanup failure alone does not prevent deploy; different checkout/expected SHA rejects; remote nonzero propagates to CI. | Shell sandbox |
| SW06 | App or PPT replacement unhealthy: keep healthy old replicas and fail; unrelated external 200 cannot pass wrong-image state; healthy exact-image pair can replace old containers. | Docker shims then controlled staging |
| SW07 | 0/1/100/201 rows yield exact totals and per-state aggregates; query failure displays recoverable error, not zero; SA-only endpoint and filters match labels. | Aggregate API + UI |
| SW08 | Dashboard link, direct URL and reload render Global Settings for SA; non-SA denied; no stale target in nav. | UI/browser |
| SW09 | Forgot-password link opens recovery instructions and a working contact/help action; instructions agree with existing one-time reset handoff; no account-existence disclosure or unintended password mutation. | Public UI/browser |
| SW10 | Reject backslash, scheme, protocol-relative, mixed/encoded separator and foreign-origin variants; safe allowed Billing/signup path retained with valid query; invalid input falls back internally. | Pure helper + actual browser anchor |
| SW11 | Body attacker email rejected/ignored according to strict schema, sender gets only persisted member recipient; missing trusted recipient requires Admin correction; A token/B member denied; OTP ON verified submission, OFF intentional bypass and mid-form toggle preserve draft. | Route; grant integration; P11/P18 |
| SW12 | Legacy endpoint 410 with no filesystem writes; supported uploads reject traversal, symlink/root escape, false extension/type and unsafe SVG; valid image/video retained; prior media remains reachable. | Handler + isolated temporary root |
| SW13 | Copy Link for own A member resolves exact A/member form; same browser B switch does not retain A URL; unknown/foreign member 404; OTP policy and logo match canonical chapter. | Resolver + UI/browser |
| SW14 | Every retired legacy verb/action returns 410 without Prisma/provider call; migrated own-chapter caller succeeds; anonymous/foreign actors denied. Verify legacy cleanup cannot touch current SeatingOrder or profile files. | Route matrix + isolated HTTP/browser |
| SW15 | A actor/B chapter rejected before lookup; foreign slide/layout/asset IDs rejected; valid owned slide renders fixture bytes; SA needs explicit chapter; output cache cannot serve B bytes to A. | Route + isolated renderer/cache |
| SW16 | Known foreign presentation ID 404 with no update; own presentation archives once, GET/PATCH/DELETE remain consistently scoped; inactive actor denied. | Handler + real DB |
| SW17 | A older import/B newer import: A cards use correct A period/data; absent A month gives explicit empty/partial state; A champions and weekly referrals follow selected window; never load unrelated chapter rows. | Generator + relational/deck fixture |
| SW18 | Own authorized credentials read is read-only; foreign LT/Admin and revoked grant denied before query; explicit validation command scoped/idempotent; no raw credentials/errors in response. | Actor/verb route matrix |
| SW19 | Chapter Admin cannot self-grant even target has no Admin; explicit SA grant succeeds and revoke applies to old session; copying credentials requires separately authorized reviewed action. | Route + session/browser |
| SW20 | Manual disable remains false after repeated status polls and worker reconciliation; never-configured and credential-missing states stay unconfigured; explicit enable/initial/backfill works once under retries; GET has zero mutation calls. | Route + worker + real DB |
| SW21 | Concurrent distinct-key patches both survive; same-key stale revision 409; settings not owned by request remain exact; retry updates current revision; no profile mutation. | Postgres concurrency + UI |
| SW22 | All three auxiliary routes reject foreign/inactive/missing member IDs before writes; valid own active member accepted; mixed batch entirely rejected; no foreign names in read response. | Real-handler tests + relational fixture |
| SW23 | Reject Feb31/Apr31/month13/day0; accept leap2028-Feb29 and reject2026-Feb29; attendance storage/query and report label agree; invalid input creates no rows. | Pure parser + both handlers |

### What was executed

See domain reports for exact commands/configs. Tests used audited dependencies and scratch probes under `.worktrees/bni-sweep-evidence`; the source worktree stayed clean.

| Check | Actual result | Interpretation |
|---|---|---|
| Operations actual-source mock probes | 6 passed | Reproduced health, worker mismatch/replay, analytics and links. |
| Actual deployment-script copies with shims | 3 reproductions | Backup-pointer, masked Git failure and unhealthy rollback order. No real Docker/deploy. |
| Isolation | 5 probes passed | Includes two authorized temporary-password workflow controls; not five new defects. |
| Commerce | 3 probes + 16 focused existing tests passed | Quote/proration/allocation evidence plus new retry-path defect. |
| Profiles | 4 probes + 43 focused existing tests passed | One probe is intentional public RSVP, not a defect. Eight review-suite cases failed stale auth mocks. |
| PPT | 7 probes; 93 Python tests passed; focused Vitest 54 passed, 8 setup failures, 18 skipped | Python/unit checks do not prove actual exported deck or playback. Missing isolated DATABASE_URL caused the eight setup failures. |
| Members/reports | 4 corrected probes + 106 selected safe tests passed | Core seating ownership controls remain covered; mock-only settings race is not DB-race proof. |
| Other Node unit baseline | One club-tier assertion failed | Expected aggregate omits Gold while same file classifies 6/7 Gold. Test/source inconsistency, not a proven champion product bug. |
| Native public HEAD/health | Public pages reachable; recovery 404; protected sample URLs redirect to login | No authenticated browser/actor acceptance inferred from HTTP 200 after redirect. |

Do not sum overlapping existing tests into an invented unique application-wide pass count. Stale attendance/member auth mocks and skipped security suites remain fixture/coverage tasks; do not remove authorization to make them green.

### Sweep families: current coverage and remaining acceptance

| Family | Evidence produced now | Still required |
|---|---|---|
| S01 | All 158 route files screened; focused private/legacy/worker actor probes | Every applicable verb/action with real isolated actor/session fixture |
| S02 | Concrete mixed chapter/job/presentation/member/slide lookup paths | Valid foreign relational/assets fixtures and no-byte-disclosure assertions |
| S03 | Providers/context/storage/query-key source review | Same-browser logout/login, A→B, slow responses, tabs and cache policy |
| S04 | Current session/designation guard source review | Inactive/revoked actor and role-policy change with old real JWT |
| S05 | All 60 page files reviewed with caller/redirect notes | Authenticated direct/reload/back/link page matrix |
| S06 | Whole-settings stale-write reproduction | Actual Postgres races and UI conflict recovery |
| S07 | Profile writer/cascade/media trace; worker replay/OTP probes | P01–P18 service/bridge/history and restore/write continuity |
| S08 | Core safe seating tests and foreign auxiliary-member probe | Actual workbook reconciliation and isolated import/locks/full roster flow |
| S09 | Python/job and selected API tests | Real isolated generation → READY → download → media decode/playback |
| S10 | Preview/layout resolver/source tests and caller review | Current/draft/override render/export parity with Admin boxes |
| S11 | Champion renderer/source tests; stale Node assertion identified | Large/tied/long-name photo fixtures and actual deck pagination |
| S12 | Report/window consumers and global latest-month query traced | Calendar/month/chapter relational fixtures and linked-page/browser output |
| S13 | Actual quote helper probes and existing pricing tests | Complete calendar-tenure/quote/service/voucher real-handler suite |
| S14 | Payment/settlement/provider source review | Disposable DB races; verified sandbox card/UPI; operator-only live-card evidence |
| S15 | Worker job binding/replay and auto-enable probes | Existing jobs, manual-disable worker reconciliation, service-secret matrix |
| S16 | Legacy traversal calculated in mocks and upload/root source review | Temporary real writable-root, MIME/symlink/serving tests; cache policy |
| S17 | Three shell-control-flow faults reproduced | Tested fixes, additive migration/backup/restore and exact-image staging rollback |
| S18 | Large-list analytics fixture and page/query source review | Mobile keyboard, slow/error network, five-repeat timings and bounded requests |

### Excluded claims and evidence holds

- Public meeting RSVP is an intentional current public form; no new defect ID. Strengthening its verifier is a separate policy choice.
- Negative Prisma `take` is valid reverse pagination. The withdrawn mock's invented nonnegative restriction is not a product failure.
- Own-chapter factory layout bootstrap is explicitly intended. A GET write alone does not prove an authorization defect.
- `preview-pptx-file` public immutable cache header is a source fact; shared-cache confidentiality needs a deployed isolated-cache test. Do not claim disclosed private bytes from that header alone.
- Authorized Super Admin temporary-password handoff is intended; no unauthorized read was demonstrated.
- TEST1RS's ₹1 total matches its saved all-module final-price rule. Scope/allocation/explanation/settlement improvements remain B14/B16/B18/B19.
- No account takeover, approved-profile bypass, arbitrary existing-file overwrite, live cross-chapter committed write or historical outage was established by the mocks.

### Delivery and release gate

The [handoff](2026-10-03-bni-parallel-execution-and-handoff.md) assigns leases and serial release ownership. MR-R fixes SW04–SW06 before it can be trusted to release campaign changes; independent implementation can continue while it is reviewed. MR-Q addresses automation observer/command separation; MR-S groups the bounded secondary admin/date/link repairs with separate tests. SW11–SW13 join the existing profile/security owners rather than creating competing writers.

New role defaults and bulk linking use the [B20/B21 plan](2026-10-03-bni-default-roles-and-bulk-slide-linking-plan.md). Any existing contract change must be frozen before workers consume it. Every final issue receipt includes tested SHA, isolated checks, live version/flow, profile preservation comparison and rollback limits. **No fix or full acceptance campaign has been executed in this audit.**

## Part 6 Remaining full sweep acceptance and evidence boundaries

> **For agentic workers:** Use isolated workers, systematic debugging, TDD and verification. Read-only discovery and targeted synthetic probes were executed on2026-10-03; fixes and remaining full acceptance execute in the separate [parallel execution chat](2026-10-03-bni-parallel-execution-and-handoff.md).


**Goal:** Find reproducible defects beyond B01–B19 without damaging real chapter/profile/payment data or delaying independent ready fixes.



**Architecture:** Inventory first, read-only source/live inspection second, isolated actor/route/page/data-flow tests third. Deduplicate findings and assign bounded fixes; repeat affected checks after each release and the full coverage pass at campaign end.



**Tech Stack:** Existing Vitest/Node/pytest and isolated Playwright/Postgres, native HTTP/SSH, no MCPs.



**Spec:** Owner asks whether a proper sweep is warranted. Recommendation: yes, because known gaps span authorization, cache, payments and data retention; another visible-page-only check would miss shared API paths.

### Execution status, 3 October 2026

Parallel source review plus bounded actual-handler/script mocks is complete and independently reviewed. [Findings/RCA/tests](../audits/2026-10-03-bni-sweep-findings.md) records23 accepted defects:12 additional and11 instances of existing B/P requirements. [Merged coverage](../audits/2026-10-03-bni-sweep-coverage.csv) covers158 API and60 page files with zero inventory gaps; some rows are source-marker screening, not full behavioral review. The initial sweep did not modify app/source/live data. No MCPs were used.

Stage2 is **partial**: selected mocks/unit tests passed and faults reproduced. The complete actor/verb/browser matrix, real Postgres races/constraints, backup+media restore, real generated deck/playback, provider sandbox/card and shared-cache tests remain explicitly held. Stage3 fixes are **not executed**. Do not reread all unchanged source in the new chat; refresh the serving SHA and prioritize the recorded regressions/remaining evidence.


### Global constraints



- The initial sweep reads source/configuration and sanitized responses. No production roster resets, member/profile writes, destructive probes, charges, mail, imports, shuffle or publishing.

- Mutation/security/concurrency tests use disposable DB, volumes, provider/mail fakes and synthetic chapters. Do not load real private profile dumps into normal test fixtures.

- Publicly accessible profile data follows publishing/OTP policy; public source folder location alone does not authorize full profile access.

- Capture actual failure and expected contract before naming a new bug. Missing fixture, expired test account, disabled unfinished module or stale generated Prisma client is not automatically an application defect.

- Preserve profile data according to [P01–P18](2026-10-03-bni-profile-data-preservation-plan.md); do not run cleanup to make a smoke check pass.



### 1. Coverage baseline and inventory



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



### 2. Stages, stop conditions and deliverables



#### Stage1 — Bounded source/read-only discovery



- [x] Generate inventory from audited source; record exported verbs, dynamic identifiers and caller families. Revalidate new routes at execution.
- [x] Screen every private route's source/guard markers, including the49 omitted API files; perform domain-specific lookup/caller review and concrete probes as ledger states. Full actor/verb behavioral proof remains Stage2.
- [x] Inspect page redirects/query state, public/legacy profile writers, cleanup/cascade paths, provider activation/renewal and background tasks. Browser behavior is an explicit hold.
- [x] Check fresh live health/version and safe public/protected HEAD behavior. No authenticated chapter navigation or private data download was performed; sanitized status/count observations suffice.
- [x] Create accepted finding records with source/reproduction, actor/chapter, expected/actual and baseline; deduplicate into existing B/P cases and additional SW records.


Stop live probing after a data disclosure/payment/state mutation risk is established; reproduce further only in isolation. An inability to authenticate a test account is an evidence hold, not authorization to use arbitrary member credentials.



#### Stage2 — Isolated fixtures and tests



Create `tests/bni-sweep-api.spec.ts`, `tests/bni-sweep-pages.spec.ts`, `tests/bni-sweep-flows.spec.ts`; route-local handler tests use existing verified locations or the CSV's proposed `__tests__/sweep-contract.test.ts`. Extend affected Node/pytest tests rather than mirror implementations.



Use A/B synthetic chapters with Admin, VP, Showrunner, LT, inactive/revoked session and Super Admin. Include active/expired/none/reference entitlements, OTP ON/OFF, approved/pending/rejected/draft profiles and photo/video/layout fixtures. Large rosters0/1/89/200/201 test pagination and empty states. No fake live billing/profile actors.



Enable the dedicated `playwright.bni-fixes.config.ts` from the matrix. `BNI_FIXES_BASE_URL` must be an isolated instance; provider/email calls are blocked except an explicitly verified sandbox suite. Every worktree gets independent DB/volume/output/port context.



#### Stage3 — Fix and regression



Deduplicate before implementation. Fix confirmed P0/P1 defects within the covered existing workflows through the main plan's same RCA/TDD/review/release gates; record unrelated P2/P3 or new feature choices for a later wave. A finding involving a shared file joins its registered owner/lease; it does not create another simultaneous writer.



Repeat the affected S families and profile manifest after each candidate. At campaign end, run all applicable routes/verbs, page/role mappings, critical flows and storage/provider/renderer boundaries. Record legitimate denials, redirects and disabled pages; do not mark every non200 as a bug.



### 3. Eighteen sweep families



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



### 4. Finding format and priorities



Create execution-time `docs/audits/2026-10-03-bni-sweep-findings.md` with one row per reproducible issue:



`SW-ID | linked B/P or new B-ID | severity | route/file:line | actor/chapter/fixture | expected | actual | reproduction command/test | evidence path | proposed correction | owner/lease | status | release receipt`.



- **P0:** real cross-chapter/private data exposure, unverified payment/access activation, deletion/overwrite of protected data, secrets or destructive deployment behavior. Block affected live activation; isolated unrelated work continues.

- **P1:** core profile/seating/PPT/purchase operation unavailable or incorrect, lost saves, wrong amounts/periods, wrong chapter state or incomplete roster. Fix within the campaign's existing workflow scope.

- **P2:** secondary functional/UI defect with a usable workaround. Record for a follow-up wave unless necessary to accept a listed requirement.

- **P3:** polish/performance hypothesis without reproduced correctness impact. Measure/document; do not expand architecture on speculation.



Existing known gaps remain B01–B19/P01–P18. B20/B21 now identify the owner's new default-role and bulk-linking requirements; audit defects retain SW01–SW23. Review suspicion alone is not a confirmed finding. The additional12 accepted defects have finite planned owners; rejected RSVP/negative-take/bootstrap claims and unproven shared-cache impact are not counted.


### 5. Commands and evidence



After test files/fixtures exist:



```powershell

npx playwright test --config playwright.bni-fixes.config.ts tests/bni-sweep-api.spec.ts --project=chromium

npx playwright test --config playwright.bni-fixes.config.ts tests/bni-sweep-pages.spec.ts tests/bni-sweep-flows.spec.ts --project=chromium

```



Run each handler's listed Vitest test and affected pytest/Node groups. Chrome/Firefox selection/form coverage applies where browser behavior matters; avoid repeating all DB/provider flows solely for a second browser.



Expand the current [coverage ledger](../audits/2026-10-03-bni-sweep-coverage.csv) into `file→verb→actor/action cases→test ID→actual result` during isolated acceptance; page execution records concrete fixture URLs and expected redirects/entitlements. Attach sanitized errors/trace IDs, not profile bodies or provider secrets. Record untested/external evidence separately. Actual2026-10-03 checks are in the findings report; proposed remaining/fix tests have not been executed.


### 6. Completion



Every inventoried route/verb/page has a reviewed policy and applicable result or explicit evidence hold. Known fixes pass affected and whole-campaign flows; no unexplained profile loss, cross-chapter access, payment amount/activation divergence or unusable core flow remains. The deferred backlog is finite and prioritized. “No new bugs” may be stated only as the result of the covered checks, never as a guarantee that the application has no undiscovered defects.

## Appendix A Complete baseline route and page inventory

These are source/policy/test-location candidates, not passing actor or browser assertions. Verify all exported verbs and refresh the inventory from the execution SHA, including new routes from the planned features. Every218 source file has a review entry in the supporting sweep coverage ledger.

```csv
kind,source_file,route_template,http_methods,policy_family,scenario_families,test_kind,test_location
api,src/app/api/admin/billing-settings/route.ts,/api/admin/billing-settings,"GET,PATCH",Super Admin/global administration,"S01,S02",Existing candidate; verify imports/verbs,src/app/api/admin/billing-settings/__tests__/route.test.ts
api,src/app/api/admin/page-plan-map/route.ts,/api/admin/page-plan-map,"GET,PUT",Super Admin/global administration,"S01,S02",New planned,src/app/api/admin/page-plan-map/__tests__/sweep-contract.test.ts
api,src/app/api/admin/vouchers/[id]/route.ts,/api/admin/vouchers/[id],"GET,PATCH,DELETE",Super Admin/global administration,"S01,S02",New planned,src/app/api/admin/vouchers/[id]/__tests__/sweep-contract.test.ts
api,src/app/api/admin/vouchers/route.ts,/api/admin/vouchers,"GET,POST",Super Admin/global administration,"S01,S02",New planned,src/app/api/admin/vouchers/__tests__/sweep-contract.test.ts
api,src/app/api/auth/[...nextauth]/route.ts,/api/auth/[...nextauth],"GET,POST",Authentication/session contract,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/auth/[...nextauth]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/active-layout/route.ts,/api/chapters/[chapterId]/active-layout,PATCH,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/active-layout/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/activity-data/batch/route.ts,/api/chapters/[chapterId]/activity-data/batch,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/activity-data/batch/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/activity-data/route.ts,/api/chapters/[chapterId]/activity-data,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/activity-data/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/attendance/route.ts,/api/chapters/[chapterId]/attendance,"GET,PUT",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/attendance/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/audio-tracks/[trackId]/route.ts,/api/chapters/[chapterId]/audio-tracks/[trackId],DELETE,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/audio-tracks/[trackId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/audio-tracks/[trackId]/stream/route.ts,/api/chapters/[chapterId]/audio-tracks/[trackId]/stream,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/audio-tracks/[trackId]/stream/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/audio-tracks/route.ts,/api/chapters/[chapterId]/audio-tracks,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/audio-tracks/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/avoidance-pairs/[pairId]/route.ts,/api/chapters/[chapterId]/avoidance-pairs/[pairId],DELETE,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/avoidance-pairs/[pairId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/avoidance-pairs/route.ts,/api/chapters/[chapterId]/avoidance-pairs,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/avoidance-pairs/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/bni-credentials/route.ts,/api/chapters/[chapterId]/bni-credentials,"GET,POST,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/bni-credentials/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/bni-credentials/status/route.ts,/api/chapters/[chapterId]/bni-credentials/status,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/bni-credentials/status/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/bni-fetch/history/route.ts,/api/chapters/[chapterId]/bni-fetch/history,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/bni-fetch/history/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/bni-fetch/route.ts,/api/chapters/[chapterId]/bni-fetch,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/bni-fetch/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/bni-fetch/status/route.ts,/api/chapters/[chapterId]/bni-fetch/status,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/bni-fetch/status/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/bni-schedule/route.ts,/api/chapters/[chapterId]/bni-schedule,"GET,PUT",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/bni-schedule/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/data-range/route.ts,/api/chapters/[chapterId]/data-range,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/data-range/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/designations/route.ts,/api/chapters/[chapterId]/designations,"GET,POST,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/designations/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/drop-off/route.ts,/api/chapters/[chapterId]/drop-off,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/drop-off/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/form-monitoring/route.ts,/api/chapters/[chapterId]/form-monitoring,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/form-monitoring/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/import/detect/route.ts,/api/chapters/[chapterId]/import/detect,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/import/detect/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/import/history/route.ts,/api/chapters/[chapterId]/import/history,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/import/history/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/import/preview/route.ts,/api/chapters/[chapterId]/import/preview,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/import/preview/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/import/route.ts,/api/chapters/[chapterId]/import,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/import/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/lt-users/[userId]/reset-password/route.ts,/api/chapters/[chapterId]/lt-users/[userId]/reset-password,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/lt-users/[userId]/reset-password/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/lt-users/[userId]/route.ts,/api/chapters/[chapterId]/lt-users/[userId],"GET,PATCH,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/lt-users/[userId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/lt-users/route.ts,/api/chapters/[chapterId]/lt-users,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/lt-users/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/master-layout/from-starter-theme/route.ts,/api/chapters/[chapterId]/master-layout/from-starter-theme,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/master-layout/from-starter-theme/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/meeting-builds/[buildId]/route.ts,/api/chapters/[chapterId]/meeting-builds/[buildId],PATCH,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/meeting-builds/[buildId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/meeting-builds/route.ts,/api/chapters/[chapterId]/meeting-builds,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/meeting-builds/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/meeting-registrations/route.ts,/api/chapters/[chapterId]/meeting-registrations,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/meeting-registrations/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/meeting-scripts/[scriptId]/route.ts,/api/chapters/[chapterId]/meeting-scripts/[scriptId],"PATCH,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/meeting-scripts/[scriptId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/meeting-scripts/route.ts,/api/chapters/[chapterId]/meeting-scripts,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/meeting-scripts/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/meetings/complete/route.ts,/api/chapters/[chapterId]/meetings/complete,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/meetings/complete/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/meetings/reports/distribute/route.ts,/api/chapters/[chapterId]/meetings/reports/distribute,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/meetings/reports/distribute/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/meetings/reports/route.ts,/api/chapters/[chapterId]/meetings/reports,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/meetings/reports/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/members/[id]/connections/route.ts,/api/chapters/[chapterId]/members/[id]/connections,"GET,PUT",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/members/[id]/connections/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/members/[id]/profile/route.ts,/api/chapters/[chapterId]/members/[id]/profile,PUT,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/members/[id]/profile/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/members/[id]/route.ts,/api/chapters/[chapterId]/members/[id],"GET,PUT,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/members/[id]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/members/route.ts,/api/chapters/[chapterId]/members,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/members/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/notifications/[id]/route.ts,/api/chapters/[chapterId]/notifications/[id],PATCH,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/notifications/[id]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/notifications/route.ts,/api/chapters/[chapterId]/notifications,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/notifications/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/performance-reports/route.ts,/api/chapters/[chapterId]/performance-reports,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/performance-reports/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/plan-keys/route.ts,/api/chapters/[chapterId]/plan-keys,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/plan-keys/route.test.ts
api,src/app/api/chapters/[chapterId]/ppt-layout-option/route.ts,/api/chapters/[chapterId]/ppt-layout-option,"GET,PATCH",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/ppt-layout-option/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/ppt-sequences/[sequenceId]/route.ts,/api/chapters/[chapterId]/ppt-sequences/[sequenceId],"PATCH,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/ppt-sequences/[sequenceId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/ppt-sequences/route.ts,/api/chapters/[chapterId]/ppt-sequences,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/ppt-sequences/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/ppt-setup/route.ts,/api/chapters/[chapterId]/ppt-setup,"GET,PATCH",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/ppt-setup/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/president-todos/[todoId]/route.ts,/api/chapters/[chapterId]/president-todos/[todoId],"PATCH,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/president-todos/[todoId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/president-todos/route.ts,/api/chapters/[chapterId]/president-todos,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/president-todos/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/president-updates/[proposalId]/route.ts,/api/chapters/[chapterId]/president-updates/[proposalId],PATCH,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/president-updates/[proposalId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/president-updates/route.ts,/api/chapters/[chapterId]/president-updates,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/president-updates/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/profile-submissions/[id]/route.ts,/api/chapters/[chapterId]/profile-submissions/[id],"GET,PUT",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/profile-submissions/[id]/route.test.ts
api,src/app/api/chapters/[chapterId]/profile-submissions/route.ts,/api/chapters/[chapterId]/profile-submissions,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/profile-submissions/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/profiles/route.ts,/api/chapters/[chapterId]/profiles,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/profiles/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/public-token/route.ts,/api/chapters/[chapterId]/public-token,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/public-token/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/renew/route.ts,/api/chapters/[chapterId]/renew,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/renew/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/report-status/route.ts,/api/chapters/[chapterId]/report-status,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/report-status/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/role-definitions/[roleId]/route.ts,/api/chapters/[chapterId]/role-definitions/[roleId],"GET,PUT,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/role-definitions/[roleId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/role-definitions/[roleId]/slide-mappings/route.ts,/api/chapters/[chapterId]/role-definitions/[roleId]/slide-mappings,"GET,PUT",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/role-definitions/[roleId]/slide-mappings/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/role-definitions/reorder/route.ts,/api/chapters/[chapterId]/role-definitions/reorder,PUT,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/role-definitions/reorder/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/role-definitions/route.ts,/api/chapters/[chapterId]/role-definitions,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/role-definitions/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/role-definitions/seed-missing/route.ts,/api/chapters/[chapterId]/role-definitions/seed-missing,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/role-definitions/seed-missing/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/route.ts,/api/chapters/[chapterId],"GET,PUT,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/scheduling/route.ts,/api/chapters/[chapterId]/scheduling,"GET,PATCH",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/scheduling/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/scores/evolution/route.ts,/api/chapters/[chapterId]/scores/evolution,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/scores/evolution/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/scores/recalculate/route.ts,/api/chapters/[chapterId]/scores/recalculate,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/scores/recalculate/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/scores/summary/route.ts,/api/chapters/[chapterId]/scores/summary,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/scores/summary/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/scores/traffic-lights/route.ts,/api/chapters/[chapterId]/scores/traffic-lights,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/scores/traffic-lights/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/scoring-rules/route.ts,/api/chapters/[chapterId]/scoring-rules,"GET,PUT",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/scoring-rules/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/seating/[orderId]/publish/route.ts,/api/chapters/[chapterId]/seating/[orderId]/publish,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/seating/[orderId]/publish/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/seating/[orderId]/randomize/route.ts,/api/chapters/[chapterId]/seating/[orderId]/randomize,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/seating/[orderId]/randomize/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/seating/[orderId]/route.ts,/api/chapters/[chapterId]/seating/[orderId],"GET,PUT,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/seating/[orderId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/seating/import-csv/route.ts,/api/chapters/[chapterId]/seating/import-csv,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/seating/import-csv/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/seating/layout-defaults/route.ts,/api/chapters/[chapterId]/seating/layout-defaults,"GET,PUT",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/seating/layout-defaults/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/seating/orders/route.ts,/api/chapters/[chapterId]/seating/orders,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/seating/orders/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/seating/power-team/[memberId]/route.ts,/api/chapters/[chapterId]/seating/power-team/[memberId],DELETE,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/seating/power-team/[memberId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/seating/power-team/route.ts,/api/chapters/[chapterId]/seating/power-team,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/seating/power-team/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/seating/route.ts,/api/chapters/[chapterId]/seating,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/seating/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/settings/route.ts,/api/chapters/[chapterId]/settings,"GET,PATCH",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/settings/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/showrunner/summary/route.ts,/api/chapters/[chapterId]/showrunner/summary,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/showrunner/summary/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts,/api/chapters/[chapterId]/slide-content/[slideId]/upload,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts,/api/chapters/[chapterId]/slide-definitions/[slideId]/clone,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts,/api/chapters/[chapterId]/slide-definitions/[slideId],"GET,PUT,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/sponsors/route.ts,/api/chapters/[chapterId]/slide-definitions/[slideId]/sponsors,GET,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/sponsors/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/slide-definitions/reorder/route.ts,/api/chapters/[chapterId]/slide-definitions/reorder,PUT,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/slide-definitions/reorder/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/slide-definitions/route.ts,/api/chapters/[chapterId]/slide-definitions,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/slide-definitions/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/slide-definitions/target-layout/route.ts,/api/chapters/[chapterId]/slide-definitions/target-layout,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/slide-definitions/target-layout/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/slide-sections/route.ts,/api/chapters/[chapterId]/slide-sections,"GET,POST,PATCH,DELETE",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/slide-sections/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/theme/route.ts,/api/chapters/[chapterId]/theme,"GET,PUT",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/theme/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/whatsapp/attendance-notice/route.ts,/api/chapters/[chapterId]/whatsapp/attendance-notice,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/[chapterId]/whatsapp/attendance-notice/__tests__/sweep-contract.test.ts
api,src/app/api/chapters/[chapterId]/whatsapp/rsvp-invite/route.ts,/api/chapters/[chapterId]/whatsapp/rsvp-invite,POST,Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/whatsapp/rsvp-invite/__tests__/route.test.ts
api,src/app/api/chapters/[chapterId]/whatsapp-settings/route.ts,/api/chapters/[chapterId]/whatsapp-settings,"GET,PATCH",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",Existing candidate; verify imports/verbs,src/app/api/chapters/[chapterId]/whatsapp-settings/__tests__/route.test.ts
api,src/app/api/chapters/route.ts,/api/chapters,"GET,POST",Chapter/action scoped; chapter-list/create reviewed separately,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/chapters/__tests__/sweep-contract.test.ts
api,src/app/api/fonts/route.ts,/api/fonts,GET,Intended public font metadata only,"S01,S02",New planned,src/app/api/fonts/__tests__/sweep-contract.test.ts
api,src/app/api/health/route.ts,/api/health,GET,Sanitized public health metadata only,"S01,S02",New planned,src/app/api/health/__tests__/sweep-contract.test.ts
api,src/app/api/internal/bni-fetch/submit/route.ts,/api/internal/bni-fetch/submit,POST,Service secret and scoped idempotent task,"S01,S02,S15",Existing candidate; verify imports/verbs,src/app/api/internal/bni-fetch/submit/__tests__/route.test.ts
api,src/app/api/internal/bni-fetch/submit-profile/route.ts,/api/internal/bni-fetch/submit-profile,POST,Service secret and scoped idempotent task,"S01,S02,S15",Existing candidate; verify imports/verbs,src/app/api/internal/bni-fetch/submit-profile/__tests__/route.test.ts
api,src/app/api/internal/recalculate-scores/route.ts,/api/internal/recalculate-scores,POST,Service secret and scoped idempotent task,"S01,S02,S15",New planned,src/app/api/internal/recalculate-scores/__tests__/sweep-contract.test.ts
api,src/app/api/internal/subscription-renewals/route.ts,/api/internal/subscription-renewals,POST,Service secret and scoped idempotent task,"S01,S02,S15",Existing candidate; verify imports/verbs,src/app/api/internal/subscription-renewals/__tests__/route.test.ts
api,src/app/api/master-layout/[id]/route.ts,/api/master-layout/[id],"GET,PATCH,DELETE",Private chapter layout capability,"S01,S02,S09,S10,S11",New planned,src/app/api/master-layout/[id]/__tests__/sweep-contract.test.ts
api,src/app/api/master-layout/bootstrap/route.ts,/api/master-layout/bootstrap,POST,Private chapter layout capability,"S01,S02,S09,S10,S11",New planned,src/app/api/master-layout/bootstrap/__tests__/sweep-contract.test.ts
api,src/app/api/master-layout/route.ts,/api/master-layout,"GET,POST",Private chapter layout capability,"S01,S02,S09,S10,S11",Existing candidate; verify imports/verbs,src/app/api/master-layout/__tests__/route.test.ts
api,src/app/api/me/chapter-access/[chapterId]/route.ts,/api/me/chapter-access/[chapterId],DELETE,Active actor and explicit chapter grant,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/me/chapter-access/[chapterId]/__tests__/sweep-contract.test.ts
api,src/app/api/me/chapter-access/route.ts,/api/me/chapter-access,"GET,POST",Active actor and explicit chapter grant,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/me/chapter-access/__tests__/sweep-contract.test.ts
api,src/app/api/me/chapter-access/switch/route.ts,/api/me/chapter-access/switch,POST,Active actor and explicit chapter grant,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/me/chapter-access/switch/__tests__/sweep-contract.test.ts
api,src/app/api/modules/[id]/route.ts,/api/modules/[id],"GET,PUT,DELETE",Catalog read versus authorized catalog write,"S01,S02",Existing candidate; verify imports/verbs,src/app/api/modules/[id]/__tests__/route.test.ts
api,src/app/api/modules/[id]/sub-features/[subFeatureId]/route.ts,/api/modules/[id]/sub-features/[subFeatureId],"PUT,DELETE",Catalog read versus authorized catalog write,"S01,S02",Existing candidate; verify imports/verbs,src/app/api/modules/[id]/sub-features/[subFeatureId]/__tests__/route.test.ts
api,src/app/api/modules/[id]/sub-features/route.ts,/api/modules/[id]/sub-features,POST,Catalog read versus authorized catalog write,"S01,S02",Existing candidate; verify imports/verbs,src/app/api/modules/[id]/sub-features/__tests__/route.test.ts
api,src/app/api/modules/route.ts,/api/modules,"GET,POST",Catalog read versus authorized catalog write,"S01,S02",Existing candidate; verify imports/verbs,src/app/api/modules/__tests__/route.test.ts
api,src/app/api/ppt/auto-generate/probe/route.ts,/api/ppt/auto-generate/probe,GET,Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",New planned,src/app/api/ppt/auto-generate/probe/__tests__/sweep-contract.test.ts
api,src/app/api/ppt/auto-generate/route.ts,/api/ppt/auto-generate,"GET,POST",Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",New planned,src/app/api/ppt/auto-generate/__tests__/sweep-contract.test.ts
api,src/app/api/ppt/generate-bundle/route.ts,/api/ppt/generate-bundle,POST,Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",New planned,src/app/api/ppt/generate-bundle/__tests__/sweep-contract.test.ts
api,src/app/api/ppt/jobs/[jobId]/download/route.ts,/api/ppt/jobs/[jobId]/download,GET,Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",Existing candidate; verify imports/verbs,src/app/api/ppt/jobs/[jobId]/download/__tests__/route.test.ts
api,src/app/api/ppt/jobs/[jobId]/route.ts,/api/ppt/jobs/[jobId],GET,Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",Existing candidate; verify imports/verbs,src/app/api/ppt/jobs/[jobId]/__tests__/route.test.ts
api,src/app/api/ppt/members/route.ts,/api/ppt/members,GET,Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",New planned,src/app/api/ppt/members/__tests__/sweep-contract.test.ts
api,src/app/api/ppt/preview-pptx-file/route.ts,/api/ppt/preview-pptx-file,GET,Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",New planned,src/app/api/ppt/preview-pptx-file/__tests__/sweep-contract.test.ts
api,src/app/api/ppt/preview-slide/[slideKey]/route.ts,/api/ppt/preview-slide/[slideKey],GET,Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",Existing candidate; verify imports/verbs,src/app/api/ppt/preview-slide/[slideKey]/__tests__/route.test.ts
api,src/app/api/ppt/route.ts,/api/ppt,"GET,POST",Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",New planned,src/app/api/ppt/__tests__/sweep-contract.test.ts
api,src/app/api/ppt/seating-arrangement/route.ts,/api/ppt/seating-arrangement,"GET,POST,DELETE",Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",New planned,src/app/api/ppt/seating-arrangement/__tests__/sweep-contract.test.ts
api,src/app/api/ppt/slide-health/route.ts,/api/ppt/slide-health,GET,Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",New planned,src/app/api/ppt/slide-health/__tests__/sweep-contract.test.ts
api,src/app/api/ppt/slide-schemas/route.ts,/api/ppt/slide-schemas,GET,Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",New planned,src/app/api/ppt/slide-schemas/__tests__/sweep-contract.test.ts
api,src/app/api/ppt/stats/route.ts,/api/ppt/stats,GET,Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",New planned,src/app/api/ppt/stats/__tests__/sweep-contract.test.ts
api,src/app/api/ppt/upload-photo/route.ts,/api/ppt/upload-photo,POST,Private PPT ownership; four legacy routes retire410,"S01,S02,S09,S10,S11",Existing candidate; verify imports/verbs,src/app/api/ppt/upload-photo/__tests__/route.test.ts
api,src/app/api/presentations/[id]/export/route.ts,/api/presentations/[id]/export,POST,Owning chapter/presentation/slide capability,"S01,S02,S09,S10,S11",New planned,src/app/api/presentations/[id]/export/__tests__/sweep-contract.test.ts
api,src/app/api/presentations/[id]/route.ts,/api/presentations/[id],"GET,PATCH,DELETE",Owning chapter/presentation/slide capability,"S01,S02,S09,S10,S11",New planned,src/app/api/presentations/[id]/__tests__/sweep-contract.test.ts
api,src/app/api/presentations/route.ts,/api/presentations,"GET,POST",Owning chapter/presentation/slide capability,"S01,S02,S09,S10,S11",New planned,src/app/api/presentations/__tests__/sweep-contract.test.ts
api,src/app/api/profile/[token]/route.ts,/api/profile/[token],"GET,POST",Member/token/legacy profile policy,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/profile/[token]/__tests__/sweep-contract.test.ts
api,src/app/api/profile/route.ts,/api/profile,"GET,PUT",Member/token/legacy profile policy,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/profile/__tests__/sweep-contract.test.ts
api,src/app/api/profile/upload/route.ts,/api/profile/upload,POST,Member/token/legacy profile policy,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/profile/upload/__tests__/sweep-contract.test.ts
api,src/app/api/public/[token]/members/[memberId]/meeting-registration/route.ts,/api/public/[token]/members/[memberId]/meeting-registration,"GET,POST",Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/[token]/members/[memberId]/meeting-registration/__tests__/sweep-contract.test.ts
api,src/app/api/public/[token]/members/[memberId]/profile/draft/route.ts,/api/public/[token]/members/[memberId]/profile/draft,"GET,PUT",Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",Existing candidate; verify imports/verbs,src/app/api/public/[token]/members/[memberId]/profile/draft/route.test.ts
api,src/app/api/public/[token]/members/[memberId]/profile/review-decision/[submissionId]/ack/route.ts,/api/public/[token]/members/[memberId]/profile/review-decision/[submissionId]/ack,PATCH,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",Existing candidate; verify imports/verbs,src/app/api/public/[token]/members/[memberId]/profile/review-decision/[submissionId]/ack/route.test.ts
api,src/app/api/public/[token]/members/[memberId]/profile/route.ts,/api/public/[token]/members/[memberId]/profile,"GET,POST",Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",Existing candidate; verify imports/verbs,src/app/api/public/[token]/members/[memberId]/profile/route.test.ts
api,src/app/api/public/[token]/members/[memberId]/profile/status/route.ts,/api/public/[token]/members/[memberId]/profile/status,GET,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",Existing candidate; verify imports/verbs,src/app/api/public/[token]/members/[memberId]/profile/status/route.test.ts
api,src/app/api/public/[token]/members/[memberId]/route.ts,/api/public/[token]/members/[memberId],GET,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/[token]/members/[memberId]/__tests__/sweep-contract.test.ts
api,src/app/api/public/[token]/members/route.ts,/api/public/[token]/members,GET,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/[token]/members/__tests__/sweep-contract.test.ts
api,src/app/api/public/[token]/otp/send/route.ts,/api/public/[token]/otp/send,POST,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",Existing candidate; verify imports/verbs,src/app/api/public/[token]/otp/send/route.test.ts
api,src/app/api/public/[token]/otp/verify/route.ts,/api/public/[token]/otp/verify,POST,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/[token]/otp/verify/__tests__/sweep-contract.test.ts
api,src/app/api/public/[token]/scores/route.ts,/api/public/[token]/scores,GET,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/[token]/scores/__tests__/sweep-contract.test.ts
api,src/app/api/public/[token]/upload/route.ts,/api/public/[token]/upload,POST,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/[token]/upload/__tests__/sweep-contract.test.ts
api,src/app/api/public/[token]/verify-pin/route.ts,/api/public/[token]/verify-pin,POST,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/[token]/verify-pin/__tests__/sweep-contract.test.ts
api,src/app/api/public/modules/route.ts,/api/public/modules,GET,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",Existing candidate; verify imports/verbs,src/app/api/public/modules/route.test.ts
api,src/app/api/public/signup/activate/route.ts,/api/public/signup/activate,POST,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",Existing candidate; verify imports/verbs,src/app/api/public/signup/activate/__tests__/route.test.ts
api,src/app/api/public/signup/check-email/route.ts,/api/public/signup/check-email,GET,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/signup/check-email/__tests__/sweep-contract.test.ts
api,src/app/api/public/signup/checkout/route.ts,/api/public/signup/checkout,POST,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/signup/checkout/__tests__/sweep-contract.test.ts
api,src/app/api/public/signup/create-order/route.ts,/api/public/signup/create-order,POST,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/signup/create-order/__tests__/sweep-contract.test.ts
api,src/app/api/public/signup/verify/route.ts,/api/public/signup/verify,POST,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/signup/verify/__tests__/sweep-contract.test.ts
api,src/app/api/public/vouchers/validate/route.ts,/api/public/vouchers/validate,GET,Publishing/OTP/onboarding/payment binding per verb,"S01,S02,S07,S13,S14,S16",New planned,src/app/api/public/vouchers/validate/__tests__/sweep-contract.test.ts
api,src/app/api/scoring-rules/route.ts,/api/scoring-rules,"GET,PUT",Reviewed global/chapter scoring capability,"S01,S02",New planned,src/app/api/scoring-rules/__tests__/sweep-contract.test.ts
api,src/app/api/uploads/[...path]/route.ts,/api/uploads/[...path],GET,Owned private asset or explicit publishing policy,"S01,S02,S16,S17",Existing candidate; verify imports/verbs,src/app/api/uploads/[...path]/route.test.ts
api,src/app/api/uploads/layout-asset/route.ts,/api/uploads/layout-asset,"GET,POST,DELETE",Owned private asset or explicit publishing policy,"S01,S02,S16,S17",Existing candidate; verify imports/verbs,src/app/api/uploads/layout-asset/__tests__/route.test.ts
api,src/app/api/users/[id]/route.ts,/api/users/[id],"GET,PUT,DELETE",Authorized user administration,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/users/[id]/__tests__/sweep-contract.test.ts
api,src/app/api/users/route.ts,/api/users,"GET,POST",Authorized user administration,"S01,S02,S03,S04,S06,S08",New planned,src/app/api/users/__tests__/sweep-contract.test.ts
page,src/app/(auth)/login/page.tsx,/login,BROWSER,Authentication/onboarding,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/assignments/page.tsx,/[chapterSlug]/assignments,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/attendance/page.tsx,/[chapterSlug]/attendance,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/billing/page.tsx,/[chapterSlug]/billing,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/evolution/page.tsx,/[chapterSlug]/evolution,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/layouts/page.tsx,/[chapterSlug]/layouts,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/members/[id]/page.tsx,/[chapterSlug]/members/[id],BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/members/page.tsx,/[chapterSlug]/members,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/post-meeting/page.tsx,/[chapterSlug]/post-meeting,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",Existing candidate plus planned browser inventory,src/app/(dashboard)/[chapterSlug]/post-meeting/page.test.tsx; tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/ppt-builder/page.tsx,/[chapterSlug]/ppt-builder,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/president-dashboard/page.tsx,/[chapterSlug]/president-dashboard,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/profile-reviews/[id]/page.tsx,/[chapterSlug]/profile-reviews/[id],BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/profile-reviews/page.tsx,/[chapterSlug]/profile-reviews,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",Existing candidate plus planned browser inventory,src/app/(dashboard)/[chapterSlug]/profile-reviews/page.test.tsx; tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/profiles/page.tsx,/[chapterSlug]/profiles,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/roles/page.tsx,/[chapterSlug]/roles,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/scoring-system/page.tsx,/[chapterSlug]/scoring-system,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/seating/page.tsx,/[chapterSlug]/seating,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/settings/page.tsx,/[chapterSlug]/settings,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",Existing candidate plus planned browser inventory,src/app/(dashboard)/[chapterSlug]/settings/page.test.tsx; tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/showrunner/page.tsx,/[chapterSlug]/showrunner,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",Existing candidate plus planned browser inventory,src/app/(dashboard)/[chapterSlug]/showrunner/page.test.tsx; tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx,/[chapterSlug]/slide-manager,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/slide-rules/page.tsx,/[chapterSlug]/slide-rules,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/spike-canvas/page.tsx,/[chapterSlug]/spike-canvas,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/summary/page.tsx,/[chapterSlug]/summary,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/traffic-lights/page.tsx,/[chapterSlug]/traffic-lights,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/(dashboard)/[chapterSlug]/upload/page.tsx,/[chapterSlug]/upload,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/account/renew/page.tsx,/account/renew,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/account/seat-limit/page.tsx,/account/seat-limit,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/admin/analytics/page.tsx,/admin/analytics,BROWSER,Admin role,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/admin/billing-settings/page.tsx,/admin/billing-settings,BROWSER,Admin role,"S03,S04,S05,S18",Existing candidate plus planned browser inventory,src/app/admin/billing-settings/page.test.tsx; tests/bni-sweep-pages.spec.ts
page,src/app/admin/chapters/[id]/page.tsx,/admin/chapters/[id],BROWSER,Admin role,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/admin/chapters/page.tsx,/admin/chapters,BROWSER,Admin role,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/admin/global-settings/page.tsx,/admin/global-settings,BROWSER,Admin role,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/admin/page.tsx,/admin,BROWSER,Admin role,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/admin/plan-management/page.tsx,/admin/plan-management,BROWSER,Admin role,"S03,S04,S05,S18",Existing candidate plus planned browser inventory,src/app/admin/plan-management/page.test.tsx; tests/bni-sweep-pages.spec.ts
page,src/app/admin/users/page.tsx,/admin/users,BROWSER,Admin role,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/admin/vouchers/page.tsx,/admin/vouchers,BROWSER,Admin role,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/dashboard/page.tsx,/dashboard,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/demo/page.tsx,/demo,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/layouts/page.tsx,/layouts,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/meeting/[token]/[memberId]/confirmed/page.tsx,/meeting/[token]/[memberId]/confirmed,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/meeting/[token]/[memberId]/page.tsx,/meeting/[token]/[memberId],BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/meeting/[token]/page.tsx,/meeting/[token],BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/members/page.tsx,/members,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/onboarding/payment/return/page.tsx,/onboarding/payment/return,BROWSER,Authentication/onboarding,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/onboarding/ppt-setup/page.tsx,/onboarding/ppt-setup,BROWSER,Authentication/onboarding,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/onboarding/purchase/page.tsx,/onboarding/purchase,BROWSER,Authentication/onboarding,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/page.tsx,/,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",Existing candidate plus planned browser inventory,src/app/page.test.tsx; tests/bni-sweep-pages.spec.ts
page,src/app/pricing/page.tsx,/pricing,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/profile/[token]/[memberId]/page.tsx,/profile/[token]/[memberId],BROWSER,Public profile/publishing,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/profile/[token]/page.tsx,/profile/[token],BROWSER,Public profile/publishing,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/profile/[token]/status/page.tsx,/profile/[token]/status,BROWSER,Public profile/publishing,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/profile/page.tsx,/profile,BROWSER,Public profile/publishing,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/profile-reviews/[id]/page.tsx,/profile-reviews/[id],BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/profile-reviews/page.tsx,/profile-reviews,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/public/[token]/[memberId]/page.tsx,/public/[token]/[memberId],BROWSER,Public profile/publishing,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/public/[token]/page.tsx,/public/[token],BROWSER,Public profile/publishing,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/signup/page.tsx,/signup,BROWSER,Authentication/onboarding,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/slide-manager/page.tsx,/slide-manager,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/traffic-lights/page.tsx,/traffic-lights,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",New planned browser inventory,tests/bni-sweep-pages.spec.ts
page,src/app/welcome/page.tsx,/welcome,BROWSER,Reviewed page/chapter/module policy,"S03,S04,S05,S18",Existing candidate plus planned browser inventory,src/app/welcome/page.test.tsx; tests/bni-sweep-pages.spec.ts
```


### 20261003 Traffic Lights owner escalation

Accepted EXTRA-TL-RANK: /kronos/traffic-lights first-page25 must agree with searched100 same-window ranking; Viral Shah reported searchedrank24 but absentfirstpage. Diagnose live exact data and add deterministic complete ordering without guessing member identity. Accepted EXTRA-TL-SCORE extends B11: actual member player card must use the same owned chapter/member/effective traffic window as table Total; preserve explicit Past/InProgress/Projected selection and show honest no-data. Never change the scoring formula or imported facts to mask the mismatch. Both require TDD, independent review, requiredCI, merge/deploy and actual first-page/search/card verification.


revision22 2026-10-03T18:30:03.372519+00:00: MR323/de0e2a1a required2051 ALLPASS, mergedfde79e81, normal deploy/actual flow pending. Exact failed-request233slide replayPASS; 665+5 PPT testsPASS/2native-only remain. Traffic first25/search discrepancy and85/90 period mismatch confirmed; reviewed merged fixes pending deployed acceptance. Fresh76tables5729rows/212refs0missing paired15hashes8archives/source-scratch strict UTF8PASS; restored7 originalZIPs127623781B noDB/jobmetadata changes. Actual lifetimeSponsorHTML200592805B/150groups recovered, not imported; identity and6club acceptance pending. Consolidation no live mapping/rebind/archive. GoalACTIVE/formal8of44 plus2extras.


Recorded revision23. Goal ACTIVE. Formal original closure8/44,36original rows lack complete acceptance; EXTRA-TL-RANK and EXTRA-TL-SCORE now deployed verified and preservation PASS. Four-hour window missed. Owner requests functional total status and realistic ETA; Root working assumption highest3workflows6-10morehours/fullremaining18-30hours, overlap not sum/not guarantee, exactidentity/cardholder-only holds unbounded. Priorities remain populatedClubs/Recognition, preservedprofileconsolidation, currentmastersactualedit/preview/export; billing/access/OTP/roles/bulk/seating next, remaining audit/regression closure.

MR323 fde79e81c92e9b6b8ff79a132a759f92a990f5bd normal2052 unit8374/build8375/semgrep8376/secret8377/deploy8379 actualSUCCESS; optionalcleanup8378/manualseed8380 untouched. Native18:51:46Z serving app e73db50f imagee0aef893, PPT76a701c6 imaged596808c, worker8ff762d1 image9d01fad5 taggedfde79e81,healthy/running,obsoleteOTPenvkeysabsent. Physical release lock inode270106/0600/floorc2b retained,profilegate stopped/flags2TRUE/baseline416 retained.

Actual deployed Traffic first25 equals ordered complete89prefix and search rank/score consistent; requestedViral34/65,legitimately outsidefirst25. All stored scores/colors/sevenmetrics unchanged. Three actual cards65/65,85/85,85/85 same May-Octwindow,0unrelatedlatestfetches/0mutations/0pageerrors. Receipt owned-deployed-traffic-lights-fde-02/receipt-private.json. Original B11 Past/InProgress/Projected broader cases still open.

Actual /layouts27newmasters -> canonicalSlideManagerPOST202 -> job385fa848-ff59-4878-a85d-996673b7485c READY -> download200 passed.233slides,current-generated-masters.zip17982965B/SHA1d641ef74f1af827e7b589bdb578809e81e325981fcc45bb434030c2ae28fe66,0unexpectedmutations/pageerrors/profilewrites. Editing/preview/exportfidelity/actualChampionspaginationspecificchecks pending. NationalAnthem actualreference emptyblackframe/noassetconfigured; nofakeasset. Full665tests+5subtests localPASS plus two formerlyLinux-only tests actualservingPPTimage nativePASS/0skips,networknone/read-only/tmpfs/offlinepytest445files/6061833B,source/tests/assertionsunchanged. First fixture missingpy.pyheldbeforetest; safe installedofflinecompatshim successor passed,failedreceiptsretained.

Post-major-followup-01 fresh19:00:14Z pairedbackup/offhost/scratch PASS76tables5729rows212refs0missing667files8archives15originalbundlehashes. Allsource-records/records/scratch-recheck identical. Againstprepublication ALL653originalfiles retained,0historicalprofilemediamissing/changed,exact14ownedadditions. DB noadd/remove,allprotectedrows/paidfacts exact; onlyordinaryUserlogin audit and exactcanonicalChapterdecknumbering/updatedAt matchownedjob385fa/233count. Existing7managedREADY->EXPIREDmetadata and3warningnull->[]normalizedpreserved,protectedoriginalmetadatabytesretained;0oldDBrestore. AGY independent1d8a8ac0 actualreceipt POST_DEPLOY_PAIRED_CAPTURE_AND_PRESERVATION_PASS. Successfulnative two-media fixture removedexactowned; originalfailedfixturestoppedretained. DisposablechapteraliasPGfixture running noports/network/mounts,tmpfs256MiB,soleRootowner.

MR324 branchfix/bni-profile-consolidation-release-20261004 headb17003241d595496be22312d97a61225156d31eb basedfde opened,33files.104tests13filesPASS/tscPASS/PrismaPASS. Immutable exactmember/profilelinks and publicread/write/review aliases integrated. New explicit chapteralias schema/link helper page26TDD PASS/schemaindependentPASS/securityreviewACCEPT,23actualPostgresguards/twoconcurrent reverse&chain testsPASS. Source98/89dual-exactcontactmatches/9unmatched provenance retained.2pendingrows proposedbothmemberId+memberProfileIdrebind,submittedData/stableID/statusunchanged;10conflict-safedraftcopies/4dualdrafts retained; nooverwrite/automaticapproval. Currentrequired2053 build8383/lint8382PASS/unit8381running. NOlivealiaslinks/mappings/migration/rebind/archiveyet. Rootmustfreshrevalidatecontacts/paidstate/pendingconflicts,drainpublicwritesunderreviewedboundedgate,activateguardedmaps/rebinds/floor,actualredirect/form/reviews/history/media,thensoftarchiveonly; noharddelete/rename. Rootexclusivealllive/schema/release.

Actualprovider lifetimeSponsor16 primaryHTTP200592805B/SHA9447a4d1128b70d06d7a277617e5081513df8b19dcc6c6e9e4d8be9d57819ce8 verifiedKronos01/01/2010-Oct3. Existingparser149aggregates/sum538/536details/emptydates versus150TOCgroups/sum539/oneduplicatename. Notimported; nofuzzy/name-onlyidentitymatching. TwoAGYread-onlyscouts exclusivelybounded reportstructure/parser and primaryrostercontract, nocredentials/providercalls/live authority. Fullscoringclubs/6enabledrulepreviews/PPTstillopen. Canonicalrostercontactbridgemustbeauthoritative.

Unresolvedexactseating11/Showrunneridentity,cardholder-onlypayment,historicalexternalassignmentintent and unclassifiedinterveningjobownership remain explicit. No fabricated identities/payment/providerdata orCI/auth/OTPbypass. AGYTier1/2boundedroutinework;Rootcoordination/business/complex/auth/schema/data/GitLab/live. Frozenoriginalworktrees/failedreceipts/dirtyroot preserved.

Latest owner steering: immediate release scope Priority1 ONLY profiles/Clubs/currentmasters, release independently as eachactualflowready. Remainingwholeplanactivequeued; billing/roleexpansion/broaderauditnoRootreleasecontention. MR324 required2053 build/lintPASS/unit8381failed ONE existingvouchererror-save fixture at5095ms,4008tests3571passed436pending,0newprofile failures. AGYd56be432 exact2fixturelines replacing per-character syntheticcode typing/delay, all409/alert/selections/click/keyboard assertions intact, focused4baseline/4greenPASS. Rootindependentexactdiffreview/push newhead9da94bcbdd209f15aaf25500c7588ce92f5012f8; requirednewCIpending, no bypass. FirstRootdiffguard CRLFheldbeforewrites; normalizedtextcomparison passed.

AuthoritativeProvidercurrentRoster19HTTP200113394B/SHAd3cca2f784367ac5d0c4863a6d400e51319947882be0bca3e299e4c135cf31a4,primaryMVcomponent exact8querykeys/currentSHORTcriteria/orgmenus18all200. Freshnormal17authenticated ordinarycredentials/noOTPbutdefaultaccountcookie didnotselectKronos/UIsearchtimedout; sessionretainedProtected, no guessedcookie/state edit. Root18 explicitfreshprimaryorg uniqueKronostarget matchesverified11,HTTPorgrevalidatedexact; noproviderprefs/DB/importwrite. SourceSponsorDOMreconciliation02actual150groups539declared/536detailrows,THREE SOURCEgroups56/66/99declared11/7/4actual10/6/3. Thosemissingdetailsareoriginalreport,notparserloss. OriginalactualmainTable has0nestedtable; AGYscoutnestedtoolbar/entityloss speculation REJECTED by fullDOMproof. Duplicategroup mapoverwrite/datecellmarkup defects remainconfirmed. RootoneDOMprobe01descendantonlyselectorobserved0, correctedactualrowid02passed;noimport frombadprobe. Newauthoritativerostercontactbridge pending, monthlyscores preserved.
RecordedAt 2026-10-03T20:07:38.163917+00:00


Recorded revision24. Goal ACTIVE. Final Opus review reconciled with newer Root receipts. Owner delivery order P1 profiles/reviews, Clubs/Recognition, current masters edit/preview/export; independent release on acceptance. P2 functional billing/access/OTP/roles/bulk/seating and original Traffic Lights period acceptance; P3 secondary sweeps/cosmetics. A reproduced critical safety defect takes precedence for its affected workflow. Formal original acceptance remains8/44 plus2Traffic extras; this is closure bookkeeping, not implementation percentage.

Profiles SOURCE/REVIEW/MERGE/DEPLOY complete for MR324 source9da94bcb, mergef59872ad, required2054 unit/lint/buildPASS and normal2055 unit8387/build8388/deploy8392/SAST8389/secrets8390PASS. Runtime f598 allthree images verified; current0fe descendant allthree images now verified. ACTIVATION still0memberlinks/0chapteraliases/0pending rebinds/0draftclones; duplicate stillACTIVE. Actual all89 source/canonical Member/Profile hashes equal the frozen exact-dual manifest against the current post-Clubs checkpoint. Pending activation89memberlinks+explicitchapteralias,2sourcePENDING rebinds only when targetPENDING0,10no-conflict draftclones with provenance and4retain-both dispositions. No Member/Profile/token/media/financial copying or movement. Nine unmatched records retained. New owner confirms test-kronos retirement, canonical Kronos sole active chapter; retire source only after real flows and source-order ownership check, keep original history and financial references. No account-access expansion authorized by that answer. Actual old/canonical forms, reviews, draft choice/history/media acceptance remains open.

Clubs SOURCE/REVIEW/ACTIVATION: Root guarded SQL806b89a8 independently reviewed03/bb11e6fb ACCEPT; real PG scratch78tables/5731rows restored exactly, lateconflict/missingactor/duplicateendpoint rollback allunchanged, positive42Raw rows+oneactual BniFetchHistoryaudit, replay rejected unchanged. Live21:15:43Z changed only42Raw lifetime JSON facts andoneaudit; unrelated76tables plus allold history/monthly scores/members/profiles/drafts/submissions/paidstate preserved. ACTUAL UI5Silver/2Gold/5Vilfredo/2Double/0Triple/1Four, zeroTriple legitimate,0pageerrors. Job e392d3ee READY; retained234-slide ZIP HTTP20018,004,046B/SHA1722938ffdf2a078d394f5586098e6828f2241699bb43db4a80666d043bb37c6. Independent retained-artifact verifier confirms exact15members once only in correct highesttiers, no cross-tier duplicates, correct clubpages21-25zero-based. Photos/fullpages/postflow preservation/importdurability stillopen; do not repeat successful download for historical507.108providerholds mostly102former/nonunique current-roster labels; specific genuineholds4duplicated sponsorlabels+TOC116contactinvalid+TOC128exactcanonicalname mismatch. Authoritative roster has89memberlinks butnoemailcolumn/mailto; don'tguess. Parser/worker broad historical findings unverified, no new confirmed defect.

Masters SOURCE/REVIEW/MERGE/DEPLOY: MR325 sourcea873823f, correctionlinked_layout_keys, focused31PASS+6inheritedskips and independent d760e0b5 securityreviewACCEPT; merge0fe051f9670a0c9b4ad77cf4d784deb6eb869b48, required2056 all3PASS, normal2057 unit8397/build8398/deploy8402/SAST8399/secrets8400PASS. Manual seed8403/cleanup8401 unrun. Root21:28:27Z currentallthree serving immutableIDs verified: app02f2e2d2ce23/bfcd04f2, PPT e1822f5e8579/44c8801c, worker92f712a0b503/acd7c754; app/PPT healthy, allrunning, floorretained,2flags/416baseline, writegateoff, obsoleteOTPflagsabsent. This supersedes Opus missingthreeimageproof. Migration checksum/current paired preservation stillrequired. Actual full edit?unsavedpreview?savewithoutapply?apply?reload?generate?download and geometry/media/Champions page/winner acceptance OPEN. Configured pagecap2/required5 warning is input for B09, not an automatic defect. Existing approvedvideo required for playback; Anthem has no configuredmedia/datahold.

Staging safety: diagnosed2OOMs exclusively owned256MiB PostgreSQL fixture d267 during largejsonb comparisons; no liveapp/worker/PPT OOM. Stopped24completed owned persistent scratchPG containers only after verifiedbackup+restore receipts and noactive transactions; containers/volumes/backups retained, availableRAM0.31?1.02GiB. Heavy live verification serialized oneat atime. Clubs historical507 caused actualfree14.81GiB below15GiB safetyfloor. Root exactallowlisted5secondary backup archive duplicates offloaded only after Protectedbyte/memberhash/scratch verification:2,484,752,094B recovered, free17.12GiB; no originalprofile/media/DB/container/volume pruning, no safetythreshold bypass. Successful234download afterwards proves recovery for this attempt.

Leases: Root exclusive schema/liveDB/config/providercredentials/GitLab/deploy and physical release lockinode270106. AGY routine isolated work only. Master selectors scout02 completed oktrue; claimed absence of numeric bbox inputs consistent canvasdragUI, no new defect asserted. Clubs deck verifier02 completed oktrue and Root real234artifact PASS. Current pairedpostClubs/preprofile capture nativeRoot running, then stop only its verifiedownedScratch. P2/P3live releases queued behind P1; independent local prep allowed. Original dirtyRoot/worktrees/failedreceipts protected. Final Opus supersedes historical findings; no grant/replay/ID-first reopen without new evidence.

RecordedAt 2026-10-03T21:52:55.627941+00:00

Fresh paired0fe checkpoint21:53:08Z postClubs/preprofile:78tables5732rows,212references0missing, scratchrestorePASS. Owned completed scratch stopped and volume retained; availableRAM995MiB. Independent offhost archive/media/historical comparison stillpending; no blanketpreservationclaim yet.


Recorded revision25. Goal ACTIVE. P1 priority unchanged: consolidated profiles/reviews, Clubs/Recognition, current master editor workflow. Source review, merge, deployment, activation and actual acceptance remain separate. Original formal acceptance8/44 plus2Traffic extras unchanged; no blanket closure.

PROFILES: MR326 draft-choice/autosave correction sourceb4e98657, independent executed security review53PASS (18API+21UI+14core), ACCEPT/no findings. Required pipeline2059 unit8405/lint8406/build8407ALLSUCCESS. Merged51ae08889140b106e07ce56362d06f79e530e520. Normal2060 unit8408/build8409/secrets8411SUCCESS; SAST8410running and deploy8413notyetstarted at this checkpoint. Last actual serving proof remains0fe; no claim that51a is deployed. Manual seed8414/cleanup8412unrun. SourceAlias access remains canonical OTP/current policy, no grant bridge/bypass.

Activation qualification:89 exact frozen dual identities still retained,88 canonical ACTIVE eligible links. Dr. Ronak Patel is already INACTIVE in both chapters with no original draft/submission/history; keep both inactive, no normal-use alias or reactivation. Chapteralias scope98/88/10retained (9unmatched plus1known inactive pair). All205Members/182Profiles/tokens and financial refs unchanged. Guarded prepared activation88links/1alias/2pending rebinds/10draftclones/4retainboth. Original SQL03/56ae3c3c accepted independent review1aa3eebe; realPG rehearsal04 all5negative/positive/replayPASS,39newSnapshots,only5tableschange and other73unchanged. Root added exact paired media URL/actualbytes/SHA to only2envelope.mediaRefs paths; all payloads/locks/counts/identities/SQLtemplate unchanged. FinalSQL04/f2cb02ecff2f5a53e0d94d0da650195cf7f681111bd7734691a8881cf7f50e8c realPG rehearsal06PASS all5negative including latefailure after complete88links/2rebinds/10clones; positive2media envelopes exact; replay identical/no writes. Narrow media amendment independent review pending. No LIVElinks/rebinds/clones yet. Mandatory finalserving/minimumfloor/freshbeforeimages/gate+actualHTTPdrain/workerdrain/backup/live5tablecomparison/actualform-review-history-media stillopen; source chapter archiveLAST afterflows and ORD-8ECCD00E5137712D exactownershipread. Owner asks canonical sole active; softarchive duplicate and retain historical/financial rows, no inferred admin grant.

CLUBS: Existing retained actual234deck remains authoritative READY/download; do not repeat successful download for historical507. Exact15members highesttiers once on pages22-26onebased;14configured photos byte-identical to paired protected source files and caption-linked to correctmember, all15caption names exact. OneGoldmember has no configured photo (existingdata absence), Triple0legitimate. actual-photo-and-caption-verification-private.json PASS. Combined postflow/current0fe pairedpreservation independently PASS post-clubs-pre-profiles-local-verification-02:15bundlehashes/8archives/669pairedfiles,78tables5732rows source=scratch,212refs/0missing,allpreFlowrows preserved and only ownedChapter numbering changed. An owned prior233ZIP autoexpired during capture; restored exact17,982,965B/SHA1d641ef7 with O_EXCL, EXPIREDmetadata untouched/noDBwrites; all oldfiles retained plus owned234jobfiles.13migrationchecksums exactcurrent0feGit source. Sponsor import durability stillopen; AGY scout168de6c9 source hypotheses not acceptance. Same-month rawRowData merge preserves lifetime; new-month carryforward and duplicate-label/matcher behavior require actual proof. Do NOT sum duplicate labels or infer identities;6specific provider holds unchanged.

MASTERS: MR325 preview correction reviewed/merged/deployed and allthree0feimages/preservation nowproved. Native ordinary-SA editor readonly inspection23:15Z GETmasterlist200, previewcontrol visible,54existing library entries (27recovered plus27defaults),0writes/0pageerrors. Source selector scout facts confirmed; canvas editing normal design, no new defect inferred. Full edit/unsavedpreview/savewithoutapply/apply/reload/generate/download and geometry/media/Champions actual acceptance stillOPEN. Anthem no approvedasset remains specific datahold. Cap2/required5warning alone notdefect; ensureemitall/winners/order/photos/page numbering.

Leases/safety: Root exclusive live/schema/floor/providercredentials/GitLab/deploy/release lockinode270106. AGY bounded readonly clubs import scout completed; media amendment reviewer running. Failed UI AGY02/01 outputs quarantined; only clean RootUI source merged. Owned PG fixture512MiB cap adjustment only, no livecontainerlimit changes; currentnative available833MiB/disk15.53GiB at23:18Z, no blanket liveOOMclaim. Heavy scratch/media operations serial. No existing archive/volume/profile/media prune. Preserve dirtyRoot/worktrees. P2/P3releases wait behind P1; independent preparation allowed.

RecordedAt 2026-10-03T23:18:35.428509+00:00


Recorded revision26. Goal ACTIVE; P1 first and independent workflow releases. Formal8/44 plus2Traffic extras unchanged. Root sole live/schema/release coordinator; all dirty work and protected receipts retained.

PROFILES: MR326/51ae08889140b106e07ce56362d06f79e530e520 required2059PASS, normal2060 all automaticSUCCESS including deploy8413. Actual51a app/PPT/worker image IDs verified healthy; floor advanced51a and older0fe rejection proved. SQL04/f2cb02ec media amendment independently ACCEPT; actualPG rehearsal06 all5negative/positive/replayPASS. Owned write gate actual503+HTTPdrain0+workerdrain0; fresh coherent78-table5732-row backup/scratch source identical and670media retained. Guarded LIVE activation23:32Z88links/1chapteralias/2pending FK-only rebinds/10draftcopies/4retained both/+39immutable history. Other73tables and all original drafts/snapshots/members/profiles/tokens/financial rows exact; actual replay0writes. Gate stopped/retained and same worker reopened, floor51a remains.

Actual profile acceptance:88 old member redirects and88 legacy token redirects exact;88 canonical reads200.10copies payloads/revisions verified. Four dual pairs all retained:3different choices and1identical pair; actualform shows both choices and0implicit writes.2rebound pending review details/list/history region pass;5canonical history reads pass. Both source pending media actualHTTP200 exact bytes/SHA. Source stale submissions and draft writes409+canonical hint/archive; exact replay inert. Controlled canonical existing-PENDING resubmit200 per pending-replaces-pending contract, same ID revision0->1, archived original, no duplicate/new profile/no email/no review approval. Preserve this newer controlled write; never restore old submission over it.

Source test-kronos soft-archived00:00:52Z: only Chapter.statusACTIVE->INACTIVE/updatedAt changed, other77tables/allfinancial/user/grants retained. Existing canonical module subscriptions cover later periods; exactSource ORD-8ECCD00E5137712D retained pending and unchanged; no fabricated settlement/admin transfer. Postarchive old chapter/member links and canonical history pass. Remaining reproduced retirement defect: one unmatched ACTIVE member with0profile/draft still opens old form/read200. Nine unmatched identities and one knowninactive exactpair remain preserved, no guesses. Guard alias-first then deny inactive unlinked writers/read forms, existing validated chapteralias may redirect to canonical picker. AGY retired test attempt01 failed unauthorized alternate filenames; all output quarantined. Clean02 retry running. Actual review approval/rejection of real pending records not performed for verification; no eligible no-op candidate, no fabricated member.

CLUBS: current retained234deck READY/download and exact15members/tiers/pages22-26,14configured photos/captions, Triple0 and paired postflow preservation remainPASS. Do not repeat recovered507/download. Current job TTL EXPIRED normal; exact retainedZIP restored O_EXCL, expired metadata unaltered/noDBwrite. Import rollover real local ownedPG tests after fixture repairs2PASS3RED confirm PALMS/SLIPS new months lose lifetime sponsor totals while same month preserves. AGY bounded helper implementation running; no live import or source fix yet. Six provider identity holds remain specific; no duplicate label summation or fuzzy repairs.

MASTERS: MR325 preview correction merged/deployed, current51a serving descendants verified. Actual editor loads54layouts/0writes. New exact live reproduction: GET Welcome published preview404 Layout asset not found. Its recovered document still carries protected-bg-sha256-d0645b81... rather than actual uploaded canonical LayoutAsset d42c5fce-50d9-43c0-943e-a5edccfda06a; uploadedfilename exact sameSHA. Persisted before/after publication records confirm unchanged original mismatch. Root preparing exact asset-reference repair with guards/preservation, no relaxed authorization. Full edit/unsavedpreview/savewithoutapply/apply/reload/generate/download stillOPEN; dynamic per-slide document resolution/save-versus-apply is source hypothesis pending actual proof. No broad global Welcome apply performed. Anthem approved media hold remains specific; Champions5pages versuscap2warning alone notdefect.

P2/P3 release lane waits for P1; independent preparation continues. No live/profile/media pruning, DB reset, OTP/auth/CI bypass, invented identity/payment, or oldDB restore. Manualseed/cleanup jobs remainunrun. Missingidentity/provider/cardholder holds do not block unaffected work.

RecordedAt 2026-10-04T00:26:55.256906+00:00


Recorded revision27. Goal ACTIVE. P1 independent releases first. Current serving/floor 51ae0888 unchanged; no completion claimed. Formal acceptance 8/44 plus 2 Traffic extras unchanged.

PROFILES: consolidation activation and test-kronos soft archive remain LIVE with previously verified 88 exact member/token redirects, 88 canonical reads, 2 review rebinds, 10 retained draft copies, four dual draft pairs, immutable history and exact pending media. No canonical admin grant inferred from owner archive instruction; unmatched records and financial references preserved. Initial retirement patch independent review found two sibling public routes; Root remedied status GET and decision-ack PATCH chapter guards after alias branches. Exact legacy uploader caller verified file/type/MemberProfile.profileToken only. Root binds uploads to stored chapter/member/profile IDs, exact alias first, trusted source OTP before mapped 409, inactive unlinked 404 before FS, existing active OTP policy before FS, UUID filenames excluding token. New actual clean51a handler RED25:16PASS/9FAIL; GREEN25PASS. Expanded original+new affected regression126PASS; tsc02 and lint02 PASS. Independent expanded security review RUNNING; merge/deployment/actual retired unmatched-route acceptance remain PENDING. No profile approval/rejection on genuine pending customer records performed merely for verification.

CLUBS: retained234deck exact members/tiers/pages/photos and postflow preservation remain PASS; recovered historical507/download not repeated. New-month sponsor retention fix actualPG5PASS after intended2PASS3RED; helper units PASS; independent AGY review afed3c7a ACCEPT; TypeScript02 and lint PASS. Source f7a25f43195707aa7efba682708479e907046898 MR327 opened, required2061 running: build8417/lint8416 PASS, unit8415 running. Merge/deploy/deployed import-durability verification PENDING; no live import or schema/data writes. Six provider identity holds remain affected rows only.

MASTERS: exact original unresolved protected asset markers reproduced via actual404; independent Tier3 repair review ACCEPT and actualPG five refusal/rollback cases, positive26, inert refused replay PASS. Fresh coherent78-table5878-row backup SHA60c196ad... restored native isolated scratch with all78 exact. Guarded repair LIVE00:48:32Z only26 MasterLayout background.assetId replacements to existing SHA-identical canonical assets plus owned metadata; other77live tables exact, no assets/media/member/profile/financial/schema writes. Actual published preview200. Editor actual canvas drag and Save with0Apply requests visibly moves Welcome title in published preview; source mutable document bypass confirmed. Original repaired document restored using expectedUpdatedAt; only owned master/theme metadata timestamps retained. Draft POST headers200/mode draft but intercepted PNG body0bytes; actual unsaved-render acceptance PENDING, never claim image geometry from empty payload. Full Save/Apply/reload/generate/download remains OPEN.

Root accepts compatible explicit nullable appliedLayoutSnapshot fields for SlideDefinition and PresentationSlide; editable MasterLayout.document draft only. Freeze existing exact effective direct/name/default/presentation layout documents with additive guarded backfill, preserving config/media/all old fields. Target dropdown stages locally; Apply publishes only selected scope and exact saved revision; ALL refreshes chapter snapshot. Tier3 backend implementation isolated, Root sole schema/migration/UI/release coordinator; final independent review and actual full workflow required. No global Welcome apply, no guesses or media fabrication. Anthem approved media hold remains specific. P2/P3 independent preparation may continue but cannot occupy P1 release lane.

RecordedAt 2026-10-04T01:08:47.298926+00:00


Recorded revision28. Goal ACTIVE without budget. P1 independently released first; formal original acceptance8/44 plus2Traffic extras unchanged. Current actual serving87458a4f61831030c6cf25b860181e06c05ec574, all3immutableimages healthy/running verified02:01:49Z. Physical preservation floor51ae retained,2flags/416baselines, writeflooroff, obsoleteOTPflagsabsent. Native only; Root sole schema/live/release coordinator; dirtyRoot retained.

PROFILES: source8172cb389c8f951f6fd5ed63b587f2361c66b5bd independent security review ACCEPT59adversarial+51existing; Root126PASS/types/lintPASS. MR328 required2062 unit8418/lint8419/build8420PASS, merged87458a4f. Normal2064 unit8428/build8429/security8430/8431/deploy8433 allSUCCESS; manualseed8434/cleanup8432 intentionallyunrun. Actual02:03:33Z twochapteraliases307canonical, two pending memberaliases307exactcanon, canonicalprofiles200/consolidatedhistory200, unmatched retiredGETprofile/draft/status404, stalePOST/PUT/ackPATCH404, old unmatchedSSR307toCanonicalpicker, canonicalpicker200, sourceexcludedfromactivechapterlist. Zero successful data mutations, no new admin grant inferred. Existing activation88links/2reviewrebinds/10clones/4retaineddraftpairs/history/media proof retained. Owner reiterated sourcechapter removal; inactive archive preserves original unmatched rows and source financialreference rather than deleting protectedhistory. No business approval/rejection on genuine pending profiles merelyforverification. Final controlled review acceptance remains explicit if required by originalP17/B07; don't label deployedguardplanned.

CLUBS: sourcef7a25f43195707aa7efba682708479e907046898, realPG5PASS/independentAGYafed3c7aACCEPT. MR327 required2061 all3PASS; merged05413da583efd5477432a0a5ed13a174f30964c4; normal2063 allautomaticjobs/deploy8426SUCCESS. All3serving054verified01:38:14Z, now874descendant verified. CurrentactualUI02:03counts5Silver/2Gold/5Vilfredo/2Double/0Triple/1Four,5populatedrowsOK,noNoData/pageerrors/mutations. Earlieractual234READY/download/exact15members14photos/captions/tierpages remainsPASS and intentionallynotrepeated. Subsequent-import sourcefixture already realPG5PASS; additional baked-serving-artifact isolated import acceptance preparing, no live synthetic Kronos import. Six provider identity holds apply only affectedrows.

PRESERVATION: freshpaired874capture02:07:49Z protectedp1-post-retirement-01,78tables5878rows222references0missing,scratchrestoreverified/offhostcopied. Root02:10:54verification15bundlehashes/8archives670files/allsource-scratch78exact/allpriorprotectedbytesretained; compared p1-pre-release01 all78tablesEXACT, no rowdifference, allmembers/profiles/drafts/submissions/reviews/history/financialstate preserved. Onlyownedverifiedpersistentscratchstopped/volumeretained, availableRAM875336KiB. No known app/PPT/workerOOM or media pruning.

MASTERS: correctedassetrefs and baseline54library/27recoveredmasters/70links stilllive. NonemptyactualdraftserverPNG546191B/SHA1969fc proves unsaveddragDocrender with zeroSave/Apply and master unchanged; actualpopup+fullworkflow remainsopen. Isolated explicitnullable snapshots/UI publication worktree bni-master-apply-snapshots Rootexclusive schema/UI, nativearchitecturereleasedbackendfiles. RootTDD selectedhelperRED1PASS6FAIL thenhelper/saveaffected13PASS; clonearchivedsnapshotRED9=8PASS1FAIL thenGREEN9PASS; affected169PASS0FAIL6guardedskips, separatelyactualPG6PASSnoskips after genuinefixturePPTsubscriptions. FullTSC0 andlint0errors17warningsPASS. AGYfixture-repair01 failedprotocolSUCCESSempty, all3outputsquarantinedandNOTused; Root repairedoriginalfixtures natively afterunsatisfactoryworker.

Snapshotmigration originalreview legitimateChapter-write/scopefindings fixed; noChapterUPDATE, conditionalcampaign exact71direct+125sourceimplicit+0presentationlink+46masterhash attestations; actual6negativecases all78+columnsrollbackexact, positive196snapshotdocs/only2nullablecols/other76exact/configgeometrytimestampsretained/replayrefused. FinalSQL52fad62068f8cd3afcd4a0c4656a6eac6e12c8b16bd655904b1899520f247c66 independentnative review ACCEPT. Earlier reviewer includes-name finding explicitlyretracted against gitobject51ae (actual exactcase-insensitive resolver). Actual old/new realresolversequalall260defs2chapters/documents/assets/linkedkeys. Newemptyowneddatabase nativePrismaoldschema+actualmigrationPASS, no seeds/livewrites. No live snapshot migration yet. UI selects locally and Apply publishes exactsavedrevision/selectedscope; Appliedbadge readsactualpublishedsnapshot. Independent finalUI review found dropdown MEMBER/STATIC classification mismatch forDESIGNATION/RULES_BASED versusbackend; boundedAGYrepairrunning, no releaseuntilGREEN/review. MasterPATCH2secondstalesave tolerance being tested withboundedAGYactualPG cases before decision. Finalsourceintegration/review/requiredCI/merge/migration/deploy and real edit/unsavedpopup/savewithoutapply/selectedapply/reload/generate/download geometry/Champions remainOPEN. Anthemapprovedmediahold specific.

P2functionalbilling/access/OTP/roles/bulk/seating/originalTrafficperiod andP3broadsecondaryaudits remain queuedbehindP1, independentpreparationallowed. Identity/cardholderholds notguessed. All historicalsuccessfulwork preserved; no planrestart, no falsefullcompletion.

RecordedAt 2026-10-04T02:15:09.704604+00:00


Recorded revision29. Goal ACTIVE unlimited; formal business/audit8/44 plus2Traffic extras unchanged. Existing plan/Opus decisions preserved, P1 independent release first. Current actual deployment87458a4f remains healthy with all3 immutable-image proof. PROFILES consolidated/redirected/rebound/drafts/history/media/archived-source actual routes already PASS; original members/profiles/submissions/paid state retained. Owner reiteration source chapter deletion means no active duplicate chapter; source remains inactive archive to preserve protected history/unmatched rows/financial refs. No canonical-admin grant inferred or old data hard-delete.

CLUBS currentcounts5/2/5/2/0/1 and retained234-slide actualdeck15members14photos/pages verified; zeroTriple legitimate. MR327 realPG rollover5cases/helper/import source review/deployed immutable images already PASS. Do not repeat successful download due to recovered507. Genuine6provideridentity holds affect only those rows.

MASTERS final backend/UI/source review ACCEPT by native review_retirement_guard:82 actual focused checks, legacy noexpected PATCH clockskew finding retracted after Root actualRED5=4PASS1FAIL thenGREEN5PASS; two-second tolerance eliminated, exactrevision CAS/monotonic clocks/concurrent saves protected. Archived applied snapshots clone without lookup; dropdown STATIC versus allnonSTATIC aligns backend. Successful AGY dropdown1b7720d6 outputs copied only after actualRED3FAIL andGREEN33PASS. Root latestaffected126PASS0FAIL11guardedskips, separately11actualPG casesPASS; fullTypeScript0, ESLint0errors17warnings, Prisma schema valid and localproductionbuildPASS. Snapshotmigration52fad review ACCEPT, 196existing effective docs frozen with alloldfields/config/assets/timestamps exact and six adversarialrollbacks/all78exact/replayrefusal; real resolver equality260defs and actualemptyDB migrationPASS. No live migration yet.

Root preserved all36 ownedsource files/diff/review receipt offrepo, committed59fcca1e then rebased onto exact87458a4f without target-owned-path drift or any reviewedblob difference. Final source66e76762b9dc0e321fa4b0ca008597a14ed78b92, MR329 opened02:37:37Z, targetnext; required2065 build8437/lint8436SUCCESS, fullunit8435RUNNING. No merge/deploy claim. Root sole schema/migration/release coordinator; branch/worktree clean, dirtyRoot preserved. Fullcontrolled browser script prepared (not executed until servingreadback): selectionstaging/edit/actualunsavedpopup/savewithoutApply/selectedApply/reload/GenerateREADYdownload/geometry/Champions; conflict-safe owned document/publication restore only. Anthemapprovedmedia/Cardholder/memberIdentity holds specific.

Fresh preMaster paired874 backup/scratchrestore/offhost capture02:41:02Z:78tables5878rows222references0missing; verification02:42:26Z15hashes8archives670files/all78exact/allpriorbytesretained. No change since post-retirement capture. Only verifiedownedpersistent scratchstopped withvolume retained; available871964KiB, no live app/PPT/worker OOM demonstrated. Serial heavyPPT/capture/deploy only.

AGY Master-deck-inspector01 failed protocol SUCCESSempty; only scripts/bni/inspect-master-deck.py quarantined and NOTused. No successful-output claim/no partialsalvage. Existing verified exactClubs inspector retained; Root handles actual geometry acceptance. Other failed fixture/PG-contract/dropdown01 outputs remain quarantined and neverused. No change to requiredCI/OTP/auth controls.

P2 functionalbilling/access/OTP/roles/bulk/seating/originalTrafficperiod follows P1; P3 broadsecondaryaudits/cosmetic later. Independent preparation allowed, no lower-priority release in lane. Goal notcomplete; genuine pending profile approvals/rejections notfabricated for acceptance.

RecordedAt 2026-10-04T02:49:07.308557+00:00


Recorded revision30. Goal ACTIVE unlimited; formal business/audit8/44 plus2Traffic extras unchanged. Continue accepted Opus scope, P1 independent release first. Root sole schema/live/migration/release coordinator; dirtyRoot and isolated work preserved. User reiterated retirement of test-kronos and sole canonical live Kronos. Sourcechapter remains inactive archive preserving original protected history/unmatched rows/financial references; no canonical admin grant inferred.

PROFILES working-current evidence retained: MR328 source8172cb389 reviewed, required2062 all3PASS, merged87458a4f, normal2064/deploy8433PASS. Actual02:03:33Z canonical profiles/history200, twochapteraliases and two pending memberalias redirects307exactcanonical; retired unmatched API/stalewrites404, unmatched SSR307canonical picker200; no inferredgrant. Activation88links/2pendingrebinds/10draftclones/4dualretainedpairs/history/media preserved. All205Members182Profiles/tokens/submissions/reviews/financialstate preserved by paired78-table proof. Actual business approval/rejection not fabricated merelyforacceptance; original controlled P17/B07 review acceptance stillexplicit.

CLUBS working-current evidence retained: MR327 sourcef7a25f43 reviewed/realPG rollover5PASS, merged05413da5 required2061 andnormal2063/deploy8426PASS, serving descendant5d9 now proved. Current5Silver/2Gold/5Vilfredo/2Double/0Triple/1Four with populated UI/noerrors; zeroTriple legitimate. Retained234-slide READY/download exact15member14photo caption/tierpage22-26 proofPASS remainsvalid, no repeat after recovered507. Six authoritativeprovideridentity holds confined to affected rows; no live synthetic Kronos import.

MASTERS SOURCE/REVIEW/MERGE: all36reviewed source66e76762 frozen/correct rebase parent874; native independent final review ACCEPT82focused checks, Root126affectedunits+11realPG/types/lint/productionbuildPASS; snapshotSQL52fad ACCEPT,196preserved documents, sixnegativeall78rollback,260realresolver equality, freshDBPASS. MR329 required2065 unit8435/lint8436/build8437 allSUCCESS, merged5d9a370affa36f20f40dc7f228d7be4b27897aaa. Normal2066 fullunit8438/build8439/SAST8440/secrets8441SUCCESS. Deployment8443 failed before migration at81%disk, boundedretry8445 correctlyrefused80%; not ignored. Root verified allarchiveSHA/per-file size+SHA and all-container no-reference proof underpinnedrelease lock, reclaimed ONLY24 redundant scratchMEDIAvolumes from threeolder owned capturebundles, never livevolumes. Their offhost archives/dumps and scratchDBcontainers/current preMaster+postRetirement restores retained. Receipts master-deploy-owned-scratch-reclamation01/02/03 PASS0livewrites, disk81->78%. Unused labelednetworknone chapteralias fixture safelystopped/containerretained, reducingRAM; no DBreset/prune/CIbypass. New evidence boundedretry8446SUCCESS63.13s03:23:27Z; manualseed8444/manualcleanup8442 intentionallyunrun.

MASTERS DEPLOY/ACTIVATION: Root03:23:53Z all3actualimmutableimages5d9 verified: appdfc8c527/d27b83ff healthy, PPTb69eaacb/58eaf809healthy, worker1788b732/46f0b7d8 running; checkout/tag/previous874, pinnedlock270106,2flags416baselines/writeflooroff/obsoleteOTPflagsabsent. Guarded migration realDB2nullablecols196SlideDefinition snapshots0Presentation snapshots. Rootreviewed flooractivation03:23:59Z advancedexact51ae->5d9 usingfsynced atomic600file; prior874refused/current5d9accepted, app DATABASE_URL resolvespinnedliveDB volume bni-tlr_postgres_data;0DB/media/servicewrites. Do notrollback below5d9 after reusable drafts mutate.

MASTERS ACTUAL ACCEPTANCE: complete unmocked editorflow verifier executing03 after two startupfixture holds with0mutations:01 ordinarysaved sessionexpired, refreshednormalexistingcredentials (no authbypass);02 expecteddropdownaccessiblelabel lackedTargetprefix, liveREADONLYDOMcaptured1SlideSelected/nofailedAPI/noWrites and precise selectorcorrected. No master/exportPASSclaim from startupchecks. Await actualedit-unsavedpopup-savewithoutApply-selectedApply-reload-GenerateREADY-download, exactPNG/OOXMLgeometry/media/Championwinners/pages, ownedconflictsafe restoration and freshpostreleasepreservation. Saved/application/published state separatelytracked. NationalAnthem approvedmedia remains specificdatahold; do not fabricateasset.

PRESERVATION preMaster874 protectedpairedcapture02:41 andverify02:42 PASS78tables5878rows222references0missing/15bundlehashes8archives670files/alloldmedia bytes/source-scratch78EXACT/postRetirement78EXACT. Newpostmigration/postflow comparison stillrequired; oldDBneverrestoredovernewsubmissions.

P2 READINESS correction: nativeindependent review proves SW14 packetalreadyINTEGRATED in serving874 and5d9 via ab4025af/ae13e988; stale mr-j-report middleware/staticpending labels superseded. Allfourlegacybodyless410sixverbs/exactauthpublicexceptions/publicassetexactscope+SHA rewrite present; current-source69tests+2actualisolatedbrowser receipts retained. Do notcherrypick old116da018 packet into reviewedgenerate-bundle. Currentdeployededge acceptance pending: firstPythonurllib transport returneduniform403/17B onall30requests includingnormallyworkingpublicpaths; this is transport-layer evidence, not reproduced appauthregression. Repeat withexistingnativePlaywrighttransport to discriminate. B12 broader109routes/actualactors stillpartial beforecommerce. B10OTP/B20roles/B21bulk/seating/originalTrafficperiods next afterP1; P3secondary/cosmetic later. Row-specific memberidentity/ShowrunneractualUserID/provider/cardholder holds only. No lowerpriorityreleaseinlane.

AGY failed Mastergenericextractor/fixture/PGtest/dropdown01 outputs remainquarantined/unused. Reuse verified deterministic AGYledgergenerator and successfuldeclaredworkers only. Root handles unsatisfactoryfixture/tool repairs and Tier3actualacceptance decisions. Goal notcomplete.

RecordedAt 2026-10-04T03:31:51.604169+00:00


Recorded revision31. Goal ACTIVE without budget. Preserve final Opus decisions and completed work; P1 independent workflows first, P2 functional next, P3 secondary/cosmetic later. Root remains sole live/schema/migration/release coordinator. Original formal business/audit acceptance remains 8/44 plus two Traffic extras; this counts complete contract rows, not implementation percentage.

CURRENT DEPLOYMENT: reviewed MR329 source66e76762 merged5d9a370affa36f20f40dc7f228d7be4b27897aaa; required2065 unit/lint/build PASS; normal2066 unit/build/SAST/secrets PASS; deploy8446 PASS. Existing exact immutable app/PPT/worker serving5d9 readback and guarded snapshot floor5d9 remain valid. Two nullable snapshot columns/196 frozen documents/125 exact named links active. No obsolete OTP override, write floor off, two flags/416 baselines retained. Never roll back below5d9 while mutable master edits depend on snapshots.

PROFILES WORKING NOW: canonical Kronos profile/review/history reads and exact old chapter/member redirects pass; 88 protected links, two pending-review rebinds, ten draft clones/four conflicting pairs, immutable history retained. Source test-kronos remains inactive archive, excluded from active chapter list, with unmatched original rows and financial references retained. Retired unmatched private reads/stale writes404; public old unmatched SSR redirects to canonical picker. No inferred canonical admin grant, hard delete, guessed identity or fabricated review action. Genuine pending business approve/reject and approved-media playback acceptance still specific to B07/P17; they are not a blanket consolidation blocker.

CLUBS WORKING NOW: restored 5 Silver/2 Gold/5 Vilfredo/2 Double Diamond/0 Triple Diamond/1 Four Diamonds; legitimate zero Triple. Retained owned-clubs-live-flow02 READY/download234, exact fifteen member/tier cards, fourteen configured approved photos, captions and pages22-26 PASS; post-flow preservation PASS. Real PostgreSQL subsequent-import retention five cases PASS and serving code unchanged. No repeated successful download because of historical507. Six provider identity holds remain confined to affected records.

MASTERS ACTUAL DAILY FLOW PASS: owned-master-complete-editor-live09 performed real selection staging with zero writes, actual Konva edit, unsaved server preview in popup, Save without applying, selected exact-revision Apply, reload, Slide Manager Auto Generate202, READY234 and download200. Retained24,931,792-byte ZIP SHA25635aea1ed60127b627f15dd09ea3035cfad05ecfd0c5b49b70b555e90d6edb2d2. Save left published PNG/snapshot unchanged; Apply PNG exactly equals draft preview. Initial09 HOLD was strict restoration classification of legitimate generation deck-cache changes, not editor/export failure. Immutable original receipt retained; separate final owned-restoration proof03:49:56Z PASS confirms original master document, selected snapshot, unrelated definitions and theme business data exact, Chapter differs only owned234-key deck-job/time cache and audit; zero additional writes.

MASTERS DECK REVIEW: actual immutable request/job captured from pinned serving PPT container for same own job. Independent native geometry PASS: relationship-order234, exact saved-document-to-request identity, unique Welcome chapter-name EMU box2563083/920440/7619695/731520,155 linked physical backgrounds exact hashes/bounds. Preview-to-export chain PASS. Zero configured runtime/static audio/video, including Anthem: approved-media absence is a specific data/playback hold, never claimed as successful media acceptance. Independent Champions successor ACCEPT resolves its historical parser r:id versus correct image r:embed fixture bug, not product defect: exact September active oracle/maxima/ties; five pages1/1/6/3/1 atpositions40-44; all12 award cards, nine configured photos exact source/OOXML bytes/caption pairing, three valid no-photo placeholders, warning cap2/required5. Narrow displayed numbering/following-offset acceptance is being recorded separately; existing source coverage is not rerun unnecessarily.

MASTER POST-FLOW PRESERVATION PASS04:07:19Z: protected paired5d9 dump/media captured and actually scratch-restored,78 tables5894 rows237 references/zero missing; all15 bundle hashes and eight media archive catalogs PASS; source/scratch equal all78.69 byte-identical tables, nine explicitly classified compatible changes. All original205 Members182 Profiles31 Drafts8 Submissions466 Snapshots88 ConsolidationLinks and every financial/review/history row retained exact; zero original protected deletions, zero lost/changed business media files,673 files. Additions are two canonical drafts/thirteen append-only snapshots from guarded draft.autosave preservation bridge plus one exact migration record; independent review COMPATIBLE retain all15. Caller identity/causality not inferred from timestamps. Sole changed preexisting uploads_data operational progress marker .auto-generate-last-step.json is submitted with own generated job/time; original bytes retained in protected prearchive, never reset older cache over new job.

CAPACITY/OOM: deployment disk81/80 guard correctly refused before migration; later PPT guard15GiB also correctly refused. Bounded reviewed recovery removed ONLY72 older redundant owned scratch-media duplicate volumes from nine fully verified protected capture bundles, under pinned release lock/all-container no-reference checks and exact archive/manifest SHA. All offhost dumps/archives, scratch DBs and current pre/post restores retained; zero live-volume/media pruning. Final pre-post-capture disk71%, free18,018,271,232 bytes; recheck before next heavy operation. Owned unused network-none alias fixture stopped/retained, newest capture scratch stopped/volumes retained, latest MemAvailable1,192,004KiB; no live app/PPT/worker OOM observed. Heavy live operations remain serial.

TOOLBAR FOLLOWUP: actual production1600 context/status clipped to zero width remains a real B06 visible-status gap. AGY task01 output bound refused, task02 SUCCESS empty response failed; both outputs unused and leases closed failed. Root intervened after unsatisfactory workers in new clean worktree bni-master-toolbar-visibility at5d9, owns ONLY EditorToolbar.tsx. Actual component browser RED allnine width/state cases; minimal header wrapping/full context row candidate GREEN at1366/1600/1920 for Unsaved/Saved-not-applied/Applied, no clipped controls. Handlers/props/labels unchanged, focused four unit checks PASS; AGY independent review and types/lint/release/actual serving UI verification pending. This candidate is not represented as deployed.

SW14 CURRENT EDGE PASS: retained native Playwright sw14-current-serving-anonymous02 executes24 bodyless410 legacy requests across four routes/six verbs, six modern/private denial paths, all30 PASS at5d9. Earlier urllib uniform403 receipt remains historical transport fixture failure, not current app regression. Source ab4025af/ae13e988 integrated/serving plus69 unit/two isolated browser receipts retained. No preexisting PUBLIC_BRANDING asset in oracle; do not fabricate publication to create a positive test. Broader B12 authorized VP/LT/Showrunner/revoked/foreign nested/cache/context acceptance still pending before commerce activation.

P2 INDEPENDENT PREPARATION: commerce current serving runtime settlement blobs exactly equal final reviewed cd1c49a74 sticky behavior; eighteen real PG passes retained. Do not claim missing integration merely from commit ancestry. Current historical recovery/auth/provision scheduler paths need bounded current-source isolated receipts and operational timer/provider/cardholder acceptance; exact ReportType missing historical fixture baseline is repaired through declared current-schema disposable fixture, never invented enum/migration or production reset. owned-commerce-recovery-preparation20261004-01 records exact next actions. No lower-priority release occupied P1 lane. OTP/roles/bulk/seating/original Traffic period checks follow; identity, real Showrunner UserID, provider and cardholder holds remain only their affected rows. Dirty root/worktrees protected. Goal not complete.

RecordedAt 2026-10-04T04:22:26.524099+00:00


Recorded revision32. Goal ACTIVE with no token budget. Existing final Opus review reconciled; preserve completed work, P1 independent releases before functional P2 and P3. Root sole live/schema/release/credentials coordinator; dirty worktrees protected. Formal complete business/audit rows are now9/44 plus two accepted Traffic extras, after independent B09 exact deck/pagination/numbering acceptance; this is closure bookkeeping, not implementation percentage.

CURRENT SERVING: MR330 toolbar source78fe4ec5 independent AGY ACCEPT, nine isolated browser width/state GREEN plus sixteen affected tests/types/lint; required2067 all three jobs PASS, mergedfebc85f07e8e4161c611a556668a7bf6515de263. Normal2068 unit8450/build8451/SAST8452/secrets8453/deploy8455 PASS; deployment63 seconds. Three exact immutable serving images and health verified05:01Z, previous tag5d9a370a, preserved floor5d9, pinned release lock270106, two profile flags/416 baselines retained, write floor off, obsolete OTP env absent. No manual seed/cleanup job invoked.

PROFILES: Canonical Kronos profile/review/history and old chapter/member redirects remain working with activation88 links/two pending rebinds/ten clones/four conflict pairs/immutable history. Source test-kronos inactive and excluded; all unmatched/financial originals retained. Latest user retirement reply means no active duplicate chapter, not inferred canonical admin grant or destructive hard delete. Fresh protected pre-toolbar capture actually restored78 tables6017 rows357 references/zero missing; fifteen offhost hashes PASS. Wrapper final display typo after completed receipt was fixed without repeating capture, only verified own scratch stopped05:00Z retaining volume, available memory1,307,860KiB. Compared with prior post-master-flow only nine new Drafts and114 new Snapshots; every preexisting table/row exact. Independent review confirms all123 additions linked to nine existing active canonical members/exact dual links and complete9 insert/32 update-old/32 update-new bridge heads/41 autosave envelopes. Eight of41 canonical envelope self-hashes need exact canonicalization/serialization reconciliation;33 pass. This is a scoped integrity finding under diagnosis, not proof of lost data or caller; retain all123 additions. Original submissions, approvals, profiles, financial state and media unchanged. No caller inferred from null actor/ timestamps.

CLUBS: restored current counts5/2/5/2/0/1, exact15 member-tier cards14 approved photos/pages22-26 in retained successful234-slide deck, post-flow preservation and five real PG subsequent-import sponsor-retention cases PASS. Zero Triple Diamond and one unconfigured Gold photo legitimate. Do not repeat successful download because older507 failed. Six provider identity holds remain only their affected rows.

MASTERS: existing actual09 full edit-unsaved-preview-Save-no-Apply-selected-exact-revision-Apply-reload-generate-READY234-download PASS, saved/applied PNG equality and published invariance before Apply, owned state restored, independent geometry155 physical linked backgrounds and exact Welcome EMU, paired post-flow all78/source-scratch/media PASS retained. New actual production toolbar02 performs real edit, Save without applying, selected Apply and reload; all nine actual1366/1600/1920 by Unsaved/Saved-not-applied/Applied cases visible with no clipped controls. Original document/snapshot/unrelated definitions/chapter/theme business data restored. Historical toolbar01 coordinate-dismissal fixture accidentally selected drawing tool after header wrapped; bounded mutation guard denied it before persistence, zero live writes and original state exact; immutable failure retained, fixture uses real named context/Select controls in02. No extra generation/download repeated because exporter/runtime unchanged.

B09 CLOSED: independent Champions successor and numbered successor ACCEPT for same retained234 deck:12 exact category awardcards, nine configured source/archive/OOXML photo bytes/caption pairings, three valid placeholders, nine Visitors ties paginated6+3, five category pages1/1/6/3/1, cap2 advisory warning required5 persisted in API/renderer. Physical Champions40-44 and following45 agree job234-key order and Chapter numbering cache; visible page markers and native inherited slidenum footer field verified. Existing source-focused tie1/2/6/7/13, categories/fallback/capacity/long-name/no-photo/warning tests retained. Source template-order130 position60 differs legitimately from expanded physical234 order; no reopened defect.

B15 ORIGIN/RETURN: actual per-slide Edit Layout opens right authorized master/chapter/one target with no writes; source Back still dashboard and origin not carried was newly verified actual gap. New isolated native five-file packet sourcec2c313aa independent Root ACCEPT, nine affected tests/types/lint PASS, clean rebase ontofebc with all reviewed blobs unchanged. MR331 opened05:09Z; required CI running. Exact URL context chapter/slide ID/key/layout ID, canonical Back derived from loaded authorized chapter slug and key, originating slide chosen for preview/initial selection without Save/Apply. Foreign/stale/invalid context ignored; chapter session resets, other layouts clear initial origin selection, standalone library fallback preserved. Merge/deploy/actual roundtrip and chapter-switch acceptance remain open. Approved Anthem/audio/video absent is a specific data/playback hold, never fabricated.

B12 NEW QUERY SCOPE: new isolated two-file GET detail filter materializes only requested chapter's profileSubmission nested member relation. Root independent ACCEPT; meaningful unit RED before fix,14 affected GREEN, three actual local PostgreSQL route/Prisma/authority cases with foreign query actual Promise-null before404, types/lint PASS. PUT already scoped, auth remains first, no response leak observed. No merge/deploy yet; P1 release lane preserved. Owned loopback fixture labels/memory/image/volume verified and retained; previous failed fixture setup receipts retained.

STAGE CORRECTIONS: native readback proves coreMR313825863b2 and MR319c2b387db merged ancestors of exact serving febc. Independent AGY Tier2 readonly mapping SUCCESS and Root reconciliation update stale planned/not_deployed/review_changes_required/merge-pending labels only where exact final Opus integration evidence applies. Source review, merged integration, deployed images, activation and actual acceptance remain separate. These row updates do not close functional billing/access/OTP/roles/bulk/seating/calendar/Traffic periods. Superseded historical callback/grant/presentation findings are not reopened without new evidence.

P2 PREPARATION: Current historical recovery logic ran seventeen actual isolated PG/unit cases PASS without provider/live/apply actions. Reconciliation finds canonical historical order already has active periods and matching successful payment allocations; retired-source historical order must not gain settlement/activation or financial transfer. Both retained provider timestamps stale and precede checkout creation; exact two-reference atomic contract remains unchanged, no batch split/exemption. New active-target guard is locally tested and awaits final independent review/release; real provider/cardholder evidence still scoped. Traffic remaining-period AGY generator timed out with no usable response/receipt; no partial output used, actual broader B11 acceptance not claimed. Original rank/card extras retained accepted.

CAPACITY: current app/PPT/worker healthy and no OOMKilled observed, memory about1.2GiB available. Fresh deploy reduced space below existing15GiB PPT reserve, correctly reported HOLD; bounded reviewed recovery removed only24 older redundant scratch-media volume copies under pinned lock, exact protected archive/manifest SHA and all-container no-reference guards. Cumulative104 duplicate scratch-media volumes from thirteen bundles removed; all offhost archives/dumps/scratch DBs/latest pre-post master and pre-toolbar restores retained. Latest free17,353,072,640 bytes after recovery. No live media or profile files pruned, no old database restored, no reserve lowered. One heavy live operation at a time; new post-toolbar paired capture underway, acceptance only after comparisons pass.

RecordedAt 2026-10-04T05:18:26.474813+00:00
Ledger generator first refused before writes because Root supplied csvUpdates instead of declared csvChanges; corrected only the new contract key. Original refused contract/log retained, no acceptance count bypass or target writes.


Recorded revision33. Goal ACTIVE unlimited. Continue the existing campaign and completed Opus reconciliation. Root remains sole live/schema/credential/release coordinator. P1 first; P2 functional work next; P3 cosmetic/broad audits later. Formal complete business/audit count stays9/44 plus two Traffic extras, not an implementation percentage. Dirty root and parked worktrees remain preserved.

OWNER PRODUCT CLARIFICATION: The required master experience is reusable category -> visual variant -> content, with ready defaults for ALL chapters and chapter branding set once. A chapter should use a prepared deck, choose a compatible variant, add content, preview/apply/export, with detailed canvas editing optional. Recovered27 masters/70 slide links are already published foundations but DO NOT complete this new clarified experience. Four initial video variants: centred/title, full-slide, branded large video, split video/text. Owner explicitly chose full-slide hides header/footer with a separate branded variant. Ordinary templates reserve branding/content areas and must prevent accidental overlap. Chapter customizations stay chapter-owned; existing saved layouts/links and blank behavior remain preserved. Product contract docs/plans/2026-10-04-bni-category-slide-master-ux.md records accepted scope and staged acceptance. No new category setup is represented as shipped.

CURRENT SERVING ORIGIN FIX: MR331 reviewed five files sourcec2c313aa, required2069 unit8457/lint8458/build8459 PASS, merged93d2defb294f388df47d5dbe2c93b3c417b2bfb5. Normal2071 unit8463/build8464/SAST8465/secrets8466/deploy8468 PASS. Exact immutable app/PPT/worker serving93d2/healthy readback05:47Z, previousfebc, floor5d9, lock270106, two flags/416 baselines/write-floor-off/obsoleteOTP-absent retained. Actual ordinary session per-slide Change Layout -> real Edit Layout opens authorized Welcome master with exact chapter/slide/key context, one selected target, enabled Preview; real Back returns canonical /kronos/slide-manager#slide-slide_01_welcome. Actual03 PASS with0writes/0blockedwrites/0pageerrors and original master/definitions/chapter/theme exact. This proves that actual roundtrip; no shared-origin or chapter-switch browser claim is inferred.

PAIRED PRESERVATION PASS: post-master-origin-context-flow01 captured/restored78 tables6068 rows402 references0missing, fifteen offhost hashes/source-scratch all78 PASS; own scratch stopped retaining DB volume, memory1,143,136KiB available. Compared with post-toolbar production01,75 tables exact and0original deletions. MonthlyScore89 existing November projected rows changed ONLY calculatedAt after the real Projected view's stale refresh; all component/total scores exact. One legitimate draft advanced7 revisions,21 append-only snapshots form7 complete old/new/autosave chains; original619 snapshots exact, all seven new direct canonical self-hashes and member/chapter/payload bindings PASS. All eight media manifests exact,0added/changed/missing files. Original members/profiles/submissions/reviews/financial state unchanged. Independent bounded delta ACCEPT. Eight earlier historical invalid envelopes remain byte-exact with intact payload bridges and unproven digest origin; no rewrite or caller inference. Prior toolbar managed own-PPT cache expiry remains classified and its original verified ZIP retained offhost; no successful deck download repeated.

PROFILES WORKING: Canonical profiles/review/history and old chapter/member redirects remain live,88 links/two pending rebinds/ten clones/four conflicting pairs protected. Duplicate test-kronos inactive/excluded, all unmatched records/history/financial references retained; no inferred admin grant or destructive hard delete. Current genuine-review packet identifies five active canonical pending submissions, three stored approved decisions, no stored rejection. Two pending media references have verified bytes/hashes but no business approval decision. Actual approval/rejection-to-approved-media acceptance needs a real authorized reviewer decision for affected pending rows, not a fabricated review. This is not a blanket consolidation hold.

PROFILE REPLAY SAFEGUARD: Current writer and JSONB-persisted hashes are consistent, but retry lookup accepted an invalid stored versioned envelope. Isolated three-file fix adds canonical payload verification before replay and generic thrown error before any writes; valid retries remain zero-write, legacy readers/fresh writes compatible, enclosing transaction rolls back. Meaningful RED then12 focused source checks plus3 actual PostgreSQL acceptance checks/types/lint PASS. AGY valid fixture SUCCESS35d87a0a exact one path; Root independent three-file ACCEPT. Source3c27fedd rebased onto93d2 with reviewed blobs unchanged; MR333 required2072 unit8470/lint8471/build8472 allPASS, merged564a75e5801f358080f5b52f52c75e0d4cb11fd1. Normal post-merge CI/deployment/actual serving guard are pending. Existing eight historical rows are retained unchanged; no schema/data migration.

CLUBS AND EXISTING MASTER FLOW: Retained exact15 highest-tier cards/14 configured photos/pages22-26/234-slide deck and paired preservation PASS; five real PG subsequent-import sponsor-retention checks PASS. Counts5/2/5/2/0/1; zero Triple Diamond and one unconfigured photo legitimate; six provider identity holds remain scoped. Existing actual09 edit -> unsaved preview -> Save without Apply -> selected exact Apply -> reload -> generate READY234 -> download PASS,155-background geometry/photo relationships and Champions ACCEPT retained. Toolbar330 actual nine width/state cases PASS. B09 accepted12 awardcards/nine real photos/three placeholders/five pages and physical40-44/following45 correct. Approved Anthem/video content remains absent; no interactive approved-video playback claim invented.

P2 PREPARATION: MR332 reviewed GET detail-query chapter scope,14 affected units/three actual localPG/types/lint PASS; required2070 unit8460/lint8461/build8462 PASS. Not merged or deployed; P1 lane retained. Current historical recovery ACTIVE-target guard independent Root ACCEPT with5 unit/10 realPG/fulltypes/lint; no live/provider/apply. Canonical historical order already paid/active; retired-source order cannot settle/reactivate/transfer and exact two-reference atomic contract remains. Fresh provider/cardholder evidence holds are row-specific. Traffic actual seven dashboard cases PASS: Current/Past/Projected correct six-month windows,selected player-card totals match, reload retains selection, stale/malformed URLs reset visibly. Broader public/member/year-boundary acceptance still pending, not inferred from dashboard checks.

PACE/CAPACITY: Owner requests delivery focus rather than repeated small reviews. Keep successful source/deck receipts closed; use meaningful affected checks, one independent review and mandatory preservation. AGY category inventory01 returned SUCCESS empty and was unusable; bounded02 returned nonempty SUCCESS but reported reading beyond its three declared inputs, so Root does not accept it as scoped evidence or salvage partial findings. Current NewLayoutDialog static-template gap independently confirmed from Root's authorized direct source read. Source/UX preparation remains isolated with no live changes. Reviewed scratch-only reclamation batches14-19 complete: cumulative152 older unused duplicate SCRATCHMEDIA volumes removed across19 verified bundles; all protected offhost archives/dumps/scratch DBs/latest restores retained, no live media pruning or DB reset. Last capacity07 free19,660,849,152B/about1.2GiB available and noOOMKilled; new capture own scratch stopped. No CI/auth/OTP or reserve reduction. Goal not complete.

RecordedAt 2026-10-04T06:19:34.902387+00:00


Recorded revision34. Goal ACTIVE unlimited. Continue the existing plan and completed Opus reconciliation; P1 daily use first. Root is sole live/schema/credential/release coordinator. Preserve dirty root and all parked worktrees. Formal completed business/audit count remains9/44 plus two Traffic extras; this is not an implementation percentage.

CURRENT RELEASE AND PROFILE GUARD: MR333 required2072 unit8470/lint8471/build8472 PASS, merged564a75e5801f358080f5b52f52c75e0d4cb11fd1. Normal2073 required unit8473/build8474/SAST8475/secrets8476 and deploy8478 PASS. Optional manual jobs do not make the required checks pending. Exact current app/PPT/worker immutable images and containers verified06:36Z; preservation floor5d9, lock inode270106, two flags/416 baselines retained, profile write floor OFF, obsolete OTP environment absent. Actual existing canonical ordinary-session valid retry200 returns the same saved revision with zero new writes; existing invalid stored envelope retry truthfully refused500. First verifier01 incorrectly read a wrapped response at top level; preserved historical failure is superseded by corrected response.data verifier02 PASS, not a product fix. Selected drafts/all history byte-exact and no auth/OTP configuration changed. Existing eight self-hash-invalid envelopes remain unmodified and their origin unproven; invalid replay is refused without fabricating success.

FRESH PRESERVATION: post-profile-envelope-integrity-flow01 captured and restored78 tables6442 rows, zero missing references, fifteen offhost hashes/source-to-scratch comparisons PASS; own scratch stopped with its database volume retained. Relative to post-origin,68 tables exact and zero original row deletions. Two complete new autosave triples/one draft advance have valid canonical hashes; all original640 snapshots including the eight historical exceptions remain exact.89 Member final business/profile/photo/sponsor facts unchanged apart from updatedAt;178 bridge snapshots account for temporary scheduled import transitions.178 mutable raw rows and623 score rows were refreshed by a concurrent SYSTEM/SCHEDULED import; all20 changed score fields independently reproduce from captured monthly facts/source calculator. The original mutable facts remain in the protected pre-capture. Authoritative current worker source/runtime hashes resolve the expected PALMS -> SPONSOR -> SLIPS ordering, later Slips batch overwrites of MONTHLY/audit rows, and SYSTEM actor resolution to BNI_WORKER. Core import mapping PASS; older03/04 findings are explicitly superseded by05 and must not be reopened without new evidence. All existing media bytes retained, zero removal/change; two new unlinked PNG bytes retained with no guessed author, authorization or purpose. Do not call all78 tables byte-exact.

P2 NEW PRECISE FUNCTIONAL DEFECT: Current scheduler/worker/schema support VISITOR, but the internal submit route input rejects that report type. Captured two Visitor histories represent download success/submission failure, with no Visitor batch or business raw writes. This is a specific automation/provider submission gap for P2 after P1, not a core PALMS/Slips preservation failure or a blanket identity hold. No provider call or data mutation was made to infer success.

P1 PROFILES AND CLUBS: Existing canonical/alias/profile/review/history/media flows remain verified, source test-kronos softarchived inactive, unmatched originals/financial references retained and no inferred admin grant. Five genuine pending reviews still require actual business decisions for those rows. Retained234-slide Clubs deck remains accepted:15 exact cards,14 configured photos/pages22-26, exclusive tiers5/2/5/2/0/1. Zero Triple Diamond/one unconfigured Gold photo are legitimate. Current concurrent imports retained all final lifetime sponsor facts. Do not repeat successful download because of historical507.

P1 CURRENT MASTERS VERSUS NEW CATEGORY EXPERIENCE: Existing actual09 edit -> unsaved preview -> Save without Apply -> exact Apply -> reload -> READY234 -> download,155-background geometry, Champions five pages and toolbar/origin roundtrips remain accepted. New all-chapter category/variant/default journey remains SOURCE INTEGRATION, NOT MERGED/DEPLOYED/ACTIVATED/ACCEPTED. Source commits616d22bf/72b8a5fe/44d43826 and starter RED contract7df8e833 retained.32 typed choices/six categories/four video variants implemented; full-slide hides header/footer/logos and separate branded choices retain chrome. Root actual4 picker tests,83 draft/theme/resolver tests,12 new compatible-selection/context tests,23 canvas/publication checks and17 starter checks PASS; integrated full TypeScript and13-file lint PASS with only existing warnings. Real isolated current-schema PostgreSQL publication4 and new-chapter starter2 cases PASS, zero residual chapters. Actual raw snapshots, compatible scopes, role overrides, chapter-owned assets, foreign/stale refusals, independent default masters, curated enabled deck, customized collision retention and repeated no-op proved. No feature schema migration added. Fresh fixture historical migration replay fails because repository migrations lack initial ReportType bootstrap; a separate empty namespace was created using current checked-in Prisma schema without reset, and the failed namespace remains retained. This is not a live migration claim.

AGY/OWNERSHIP: AGY picker and starter labour returned nonempty SUCCESS and changed only owned files. Reported extra public-source reads mean worker scope/evidence claims are not accepted; Root independently inspected owned diffs. Root corrected concrete picker typing/unsupported-family guard and starter JSON-null/test-fixture failures; no failed/quarantined partial output used. Canvas/publication packets received one Root review and material corrections (legacy clamps, explicit renderer family, hidden-theme references). Native Tier3 integration review is in progress. A newly confirmed movable header/footer text-position gap is being reproduced/corrected in the shared geometry helper before release; no cosmetic detour. Root owns remaining integration, CI/merge/deployment and actual category/content editing acceptance. New-chapter defaults are additive and existing chapters are not reseeded.

P2 PREPARATION RETAINED: MR332 required2070 all three PASS, not merged/deployed while P1 release lane active. Historical ACTIVE-target recovery guard source/5unit/10realPG/types/lint independently accepted, no live provider or paid-state mutation. Traffic dashboard seven period/card/reload/malformed/stale cases PASS; broader public/member/PIN/token/year boundary remains pending. Specific member identity and cardholder/provider holds stay on affected rows. Last release capacity08 free18,035,265,536B/MemAvailable1,225,360KiB/noOOM/15GiB reserve PASS; refresh before release. No CI/auth/OTP disabling, media pruning or data reset. Goal not complete.

RecordedAt 2026-10-04T07:49:17.057788+00:00


Recorded revision35. Goal remains ACTIVE unlimited; continue the existing execution and completed Opus reconciliation. P1 daily-use workflows retain the release lane. Root is sole live/schema/credential/release owner. Preserve root dirty work and all linked worktrees. Formal business/audit accepted count remains9/44 plus two Traffic extras; do not use this as an implementation percentage.

P1 EXISTING WORK RETAINED: Canonical Kronos profile consolidation, alias307, submissions/reviews/history/media and retired test chapter404 flows remain verified. Duplicate chapter remains soft archived INACTIVE, unmatched originals and financial references retained, with no inferred admin transfer. Five genuine pending profile decisions remain specific to those rows. Clubs retained234-slide deck,15 exact cards/14 configured photos/exclusive tier counts5/2/5/2/0/1/pages22-26 and subsequent import sponsor retention remain accepted. Zero Triple Diamond/one unconfigured Gold photo are legitimate. Current actual09 master edit -> unsaved preview -> Save without Apply -> Apply -> reload -> READY/download geometry and Champions pagination, toolbar states and origin return remain accepted. Do not reopen final Opus-resolved findings or repeat the retained successful Clubs download.

NEW CATEGORY MASTERS: Source integrated43 files at9e6581f8, followed by b57a8eada4ff53c7cb4628d96cfed025f037cc93.32 choices/six categories/four video variants and independent new-chapter starter masters with curated default links are implemented; full-slide video suppresses chrome, branded variants reserve header/footer/logos/timer. Existing chapters are not forced to reseed. Shared affine geometry/raw immutable publication, role-family compatibility, asset ownership, movable header/footer positions, explicit timer ownership and legacy geometry are reviewed ACCEPT. Final87 geometry/composer/canvas/draft,4 picker,17 starter and12 selection/context cases; full TypeScript/lint;58 affected Python; actual localPostgres5 publication+2 starter cases PASS. Required pipeline2074 failed exactly one preserved legacy confirmation-copy assertion (3755 passed/453 pending retained); the truthful dual category/general-custom explanation corrected the issue without weakening a test or CI. Ten focused confirmation/publisher cases PASS and bounded independent AGY review ACCEPT. Corrected required2075 unit8483/lint8484/build8485 all PASS. MR334 MERGED baa775f8eecfff1525b7e571faa91aca2476b8b1 at08:35Z. Normal2076 unit8486/build8487/security/deploy8491 are running/queued; this is NOT a deployed or actual-accepted category workflow. GitLab asynchronous MR/pipeline metadata races were recorded and safely resumed without duplicate commits, pushes or merges.

PRESERVATION/CAPACITY: New pre-managed-category-master-flow01 capture and scratch restore78 tables6457 rows420 references, zero missing references, fifteen offhost hashes/source-to-scratch comparisons PASS. Scratch stopped and DB retained. Verified redundant unmounted owned scratch media copies20-22 were reclaimed only after exact offhost archive/file proofs; immutable bundles and scratch DBs remain retained and zero live-data writes. Merge gate refreshed free17,098,559,488B/all five services running/noOOM. Current serving release remains564a until normal deploy acceptance; floor5d9, two flags/416 baselines and immutable prior serving proof retained. Refresh/verify exact new images after normal deployment.

ACTUAL ACCEPTANCE NEXT: Protected helpers prepared, not executed, for six categories/four visual video options, compatible creation, content entry, actual unsaved preview, save without changing published deck, exact selected apply, reload and generate/download; new-chapter defaults and repeated no-op; subsequent protected capture/comparison. Use an explicitly owned temporary chapter-admin fixture created by the normal authorized user API, normal password sign-in and final deactivation; never impersonate an existing user or alter real paid entitlement/auth/OTP. Approved business Anthem/video content remains a specific missing content hold, not a fabricated playback pass. No new migration or irreversible historical rewrite.

P2 PREPARATION: MR332 required2070 all checks PASS remains parked behind P1. Specific VISITOR submission type/transaction gap remains under source diagnosis. AGY bounded worker-report recovery RED tests in an isolated worktree reproduce three per-report/history failures (HTTP500/network/HTTP200 refused import), with four successful/retry controls PASS; GREEN implementation is preparing in parallel with no provider, live data, CI, merge or deployment access. Existing worker already makes the overall refused import truthful; the in-scope repair concerns per-report result and latest history which can poison retry. Do not infer that a successful download proves application import. Genuine identity/provider/cardholder/review holds remain affected-row-specific. Traffic broader period/public/member/PIN/year-boundary acceptance and other P2 functions remain pending; P3 broad audits/cosmetics follow. Goal not complete.

RecordedAt 2026-10-04T08:48:35.306159+00:00
