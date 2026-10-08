# Phase 2 "One way to do each thing": developer change plan (9 Oct 2026)

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task.

**Goal:** Every "two homes" item in the PPT area gets one home, and the weekly deck has one Generate, one Download and one order.

**Architecture:** Server rules become the single authority (deck order, approval, Showrunner rights, central stats). The browser only shows what the server says. Every data change is additive, backed up first, and proven by comparing decks before and after.

**Tech stack:** Next.js 16, React 19, Prisma 5 (Postgres), Vitest (jsdom and node), `node --test` for `tests/unit/*.test.mjs`, Python Flask `ppt-service` with pytest.

**For:** the developer who starts on 10 Oct 2026. **Written from:** `gitlab/next` at `1abb6598` (9 Oct). Line numbers are from that commit. Where I only suspect something, it says **(hypothesis)**. Re-check line numbers before you edit (`git fetch gitlab`, then `git show gitlab/next:<path>`).

**Inputs:** [delivery roadmap, Phase 2](2026-10-08-delivery-roadmap.md); [consolidated task list](2026-10-07-consolidated-task-list.md); workflows W2, W3, W4, W6, W7 in `docs/ux/workflows/` (W2 sections 7, 10, 11 are the approved design); `CLAUDE.md`; [AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md).

---

## 1. Ordered checklist

Size: S = about 1 day, M = 2 to 3 days, L = 4 to 6 days. "Needs first" lists the tasks or Phase 1 items that must be merged before this one can be finished (you can often start earlier).

| # | Task | IDs | Size | Needs first | MR |
|---|---|---|---|---|---|
| T1 | Deck comparison tool and baseline routine | (support) | S | Staging live | MR-A |
| T2 | Saved decks: staging check, backup and migration script | K09 | M | T1 | MR-B |
| T3 | Saved decks: generation reads the live Slide Manager order; remove the saved-deck screens and API | K09, K01 | M | T2 run on staging and production | MR-C, then MR-C2 |
| T4 | Server-side deck result: status, meeting date, ZIP name, kept earlier result, longer retention | N02, W6 | M | T3 (same route file), N09 | MR-D |
| T5 | Showrunner: one Generate, one persistent Download; remove Start build, Ready, Reviewed | N02, W6 | L | T4, N02, N09 | MR-E |
| T6 | Warnings: omitted-slides list that stays, skipped media, unseated members | N01, W6 | L | T4, T5, N01 | MR-F (server), MR-G (screen) |
| T7 | Readiness checks with fix links | W6, F01, F02 | L | T4, T5, K03 | MR-H (server), MR-I (screen) |
| T8 | Errors are never silent in Slide Manager (create, copy, delete) | W3 | M | none | MR-J |
| T9 | One home: members per slide (chapter-wide, no per-role value) | J05 | M | T1 | MR-K |
| T10 | One home: what shows under member names (retire the per-role subtitle control) | J06 | M | T1, T9 (shared files) | MR-L |
| T11 | One home: a slide's layout | J01, J04, K09 | M | T1 | MR-M |
| T12 | One approval gate | C02, H01 | M | H01 | MR-N |
| T13 | Showrunner permission model | C01, C02 | M | none (release gate, see section 3) | MR-O |
| T14 | Central Global and India stats with a chapter override | N03, N04 | L | T8 (status component) | MR-P (data), MR-Q (use) |

Phase 2 exit: every row above has one home, the old paths are gone or redirect, and all three verification parts pass for each task.

---

## 2. What can run in parallel

Different people can work at the same time only if they touch different files. The traps are in section 8.

```
Wave A (start 10 Oct, all independent):
  T1  T2  T8  T9  T11  T13  T14(MR-P)  T12 (once H01 is merged)

Wave B (after T2 has been run on staging and production):
  T3 -> T4 -> T5 -> T6
                 \-> T7        (T6 and T7 both extend the T5 screen: do T6 first, T7 second,
                                or give them to two people and agree the layout of the result card)

Wave C (after T9):
  T10                          (same files as T9: Assignments page, role dialog, Slide Rules page)

Wave D:
  T14(MR-Q) after T8.
```

Strict serial chain, because all four edit `src/app/api/ppt/auto-generate/route.ts` and `GenerateDeckPanel.tsx`: **T3 then T4 then T5 then T6**. Do not run these in parallel.

Phase 1 overlaps: N01, N02, N09, H01, K03 and F02 are Phase 1 tasks. This plan names where it depends on them. If one slips, the dependent task can still be coded, but it cannot be merged until the Phase 1 task is merged (or the shared part is agreed).

---

## 3. Open questions that block a task

Nothing blocks starting on 10 Oct. These are the only things that can stop a merge. Each has a default so work continues.

| Blocks | Question | Default if no answer | Who |
|---|---|---|---|
| Merge of T13 to `main` (not the build) | Confirm the owner's reading of "same permissions as the Chapter Admin" for presentation work. Specifically: (a) a Showrunner may create, edit, deactivate and reorder role definitions, not only pick holders; (b) a Showrunner may give any role to anyone, including President, VP and Showrunner itself, and so can indirectly gain profile approval when the admin has ticked VP; (c) "Give login" and Roles & Logins stay admin-only. | Yes to (a). Yes to (b), with every change stamped with who made it. Yes to (c). | Owner |
| T3, only if the T2 check finds a chapter where the default saved deck does not match its last generated deck | Which deck does that chapter really use: the saved one or the current order? | The saved one (it is what Generate picks by default). | Owner, per chapter |
| T11, only if the T11 check finds a chapter whose Settings "Presentation Layout Theme" is not Custom | How should that chapter's preset map onto a normal layout? | Do not retire the Settings card yet. Leave it for Phase 3 (J02). | Owner |
| T9, only if the T9 report finds roles whose own members-per-slide value differs from the chapter value | Accept that those slides will regroup to the chapter value? | Yes, after the dev attaches the before and after slide counts to the MR. | Owner, one look at the report |

**Gates that are not owner questions:**
- Staging must be live (swap Phase 3 done). Every "check before building" below needs it.
- T6 needs the warning shape that N01 defines. Read the N01 MR first. If N01 chose another shape, use N01's and only add the new codes in T6.
- T5 needs N02 (one download, no automatic download) and N09 (the Wednesday date). T4 and T5 must not re-implement them.
- T12 touches the approve route that H01 is fixing. Merge H01 first.
- T7 is only as accurate as the slide-health route. K03 (custom and copied slides wrongly shown as "no role linked") must be merged first, or T7 will show false alarms.

### Decisions taken in this plan (change them if you disagree)

1. **ZIP name:** `<Prefix>_Meeting_<meeting date>_Built_<build date>_<HH-MM>.zip`, build time in IST. Example: `BNI_Kronos_Meeting_2026-10-14_Built_2026-10-13_21-45.zip`.
2. **How long a finished deck is kept:** until the day after the meeting, and at least 72 hours. Set `PPT_JOB_RETENTION_SECONDS=259200` and `PPT_JOB_MAX_READY=30` (today 86400 and 10). Measure real ZIP sizes first (T4 check) because `PPT_JOB_MAX_BYTES` is 5 GB.
3. **Layouts "Apply" stays until Phase 3.** Without live layout links (J01), Apply is the only way an edit reaches slides. T11 gives a slide's layout one home and one code path, but does not remove Apply.
4. **The per-role subtitle control is removed now; the stored value keeps feeding the deck, read-only, until Phase 3 J06** moves fields into layouts and drops the column. Output does not change. Until then, an admin who wants a different line under names picks a different member-card layout design (T10 verifies that this works).
5. **Meeting Build rows stay in the database** (table `MeetingBuild`) but nothing writes or shows them. A later clean-up removes the table.
6. **Stats:** existing chapter stats become the chapter's override on day one, so no deck changes. Platform values apply only where a chapter has no override.

---

## 4. What the code reading found (facts that shape the work)

Tag `[code]` means I read it at `1abb6598`. Tag `[hyp]` means it still needs a staging check.

1. `[code]` **Two Generate buttons give different decks when a default saved deck exists.** `GenerateDeckPanel.tsx:166-168` sends `sequenceId` (the default deck, or `null` for "Current slide order"). `MeetingBuildPanel.tsx:49-52` sends none, so the server falls back to the default saved deck (`auto-generate/route.ts:484-493`).
2. `[code]` **A saved deck changes which slides appear, not only their order.** An enabled slide that is not in the deck is dropped (`route.ts:608-610`). Only enabled slides created after the deck was last saved are added back (`src/lib/ppt/apply-ppt-sequence.ts:39-46`).
3. `[code]` **The default flag is new.** Migration `20261005191000_ppt_sequence_default` is from 5 Oct. A chapter with a default deck is unlikely. Check anyway.
4. `[code]` **The last generated deck is recorded per chapter** in `Chapter.lastDeckNumbering` (jobId, slideKeys, generatedAt), written by `cacheDeckNumberingIfNewer` (`src/lib/ppt/jobs/numbering.ts:101-137`). T2 uses it as evidence of what a chapter "actually generates".
5. `[code]` **Finished decks expire after 24 hours and only 10 are kept in total** (`docker-compose.prod.yml:174-175`; `ppt-service/ppt_jobs/retention.py:14-15`). A "persistent" Download needs longer retention.
6. `[code]` **Coming back to a build depends on the browser.** The job id is kept in `localStorage` (`usePptGenerationJob.ts:493-496`, resume at `508-533`). The job service has no "latest job for this chapter and meeting" lookup (`ppt-service/ppt_jobs/routes.py`). Keeping progress "on the server" needs a record in the app database (T4).
7. `[code]` **The deck downloads by itself** because `submit()` passes `autoDownload = true` (`usePptGenerationJob.ts:502`). N02 removes that.
8. `[code]` **The ZIP name uses the clock, not the meeting date** (`src/app/api/ppt/auto-generate/cutoff.ts:114-156`).
9. `[code]` **Job warnings accept one code.** `ppt-service/ppt_jobs/models.py:198` rejects any code except `CHAMPION_PAGE_CAP_EXCEEDED`; `src/lib/ppt/jobs/types.ts:77-79` and `parseWarnings` (193-226) do the same. Python reads warnings from the request payload (`ppt_jobs/store.py:35-39`). A warning found while rendering (an omitted slide) has no path to the job record yet. That path is N01's.
10. `[code]` **A Showrunner has four capabilities:** `ppt.read`, `ppt.edit`, `ppt.generate`, `seating.edit` (`src/lib/authorization/chapter-action.ts:94-99`). Saving role holders and linking slides need `roles.manage` (list in T13). `roles.manage` also guards login creation (`lt-users` routes), so the Showrunner cannot simply be given it.
11. `[code]` **The Showrunner preset page list is** `/showrunner`, `/slide-manager`, `/seating`, `/layouts`, `/slide-rules` (`src/components/roles/role-page-options.ts:41`). `/assignments` and `/profile-reviews` are missing.
12. `[code]` **The Approve button is decided in the browser** from session designations (`SubmissionReview.tsx:176-179`). The server decides from the chapter policy (`chapter-action.ts:641-665`). The detail GET only needs `member.read` (`profile-submissions/[id]/route.ts:20-25`). Approve reads a PENDING row, then updates by id only (`route.ts:90-103`, `180-187`), so two approvers can both succeed.
13. `[code]` **Chapter `settings.maxPerSlide` is not used when decks are built.** It is only the starting value for newly created roles (`src/lib/roles/role-definition-mutations.ts:78-79`). The role's own `maxPerSlide` drives grouping (`src/lib/ppt/generators/designation-core.mjs:135-138`) and slide numbering (`src/lib/ppt/slide-numbering.ts:287`).
14. `[code]` **A slide's layout comes from up to four inputs** (`src/lib/ppt/chapter-layout-injection.ts:179-219`): theme layout overrides, the slide's own snapshot or `masterLayoutId`, the chapter's active layout, and the Settings preset. Layouts "Apply" (`slide-definitions/target-layout/route.ts:261-290`) and the Slide Manager picker (`slide-definitions/[slideId]/route.ts:66-87`) write the same two slide columns.
15. `[code]` **Silent failures in Slide Manager.** The Add dialog closes before the server answers (`src/components/slide-manager/AddSlideDialog.tsx:93-103`). The create, delete and clone hooks have no error handler (`src/hooks/useSlideDefinitions.ts:78-175`). `handleDelete` and `handleClone` swallow errors (`slide-manager/page.tsx:999-1008`, `1115-1128`). `handleAddSlide` has no catch (`1051-1113`).
16. `[code]` **Unseated active members are dropped from Weekly and R&T without a word** when a seating order exists (`src/lib/ppt/seating-members.ts:86-90`).
17. `[code]` **Global and India stats have no source:** `defaults: []` (`ppt-service/meeting_config.py:683,696`), and the editor has no icon field. 15 icons exist in `ppt-service/static/assets/icons/`.
18. `[code]` **Postgres tests (`*.postgres.test.ts`) are skipped unless `PPT_LIVE_GUARD_TEST_DATABASE_URL` is set, and no CI file sets it.** Run them locally against `docker compose up -d db`. Do not rely on CI for them.

---

## 5. Ground rules for every MR

1. **One MR is one concern.** Branch `feat/p2-<topic>` or `fix/p2-<topic>`, worktree `.worktrees/p2-<topic>/`. Target branch `next` (merging deploys to staging). Merging `next` to `main` is a separate, later step.
2. **Baseline before code** for any task that must leave decks unchanged (T2, T3, T9, T10, T11): follow the routine in T1.
3. **Test first.** Write the failing test, run it, see the named failure, then fix.
4. **Pre-commit gate** (all of it, every MR): `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build`. Add `npm run test:node` when you touch `tests/unit/*.test.mjs`. Add `cd ppt-service && python -m pytest tests/ -x -q` when you touch Python. Add `npx prisma validate && npx prisma format` when you touch the schema. Never `--no-verify`.
5. **Schema changes are additive.** New tables and columns only, with a `-- DOWN` comment block in the migration, as in `prisma/migrations/20260819_ppt_metadata_archive_sequences/migration.sql`. The one planned DROP (`PptSequence`) is its own MR a release later (MR-C2).
6. **Three-part verification.** A task passes only when all three are recorded in the MR: (a) technical evidence, (b) a real-role test on staging, (c) your own visual walkthrough. Real-role accounts you will need on staging: Super Admin, Chapter Admin (Kronos), Showrunner (a Leadership Team login with the Showrunner designation), VP (a Leadership Team login), a Leadership Team login with no designation, and the Chapter Admin of a second test chapter. If one is missing, ask the owner's team to create it.
7. **Verify on staging before saying done.** Compiling is not the feature working (`CLAUDE.md`).
8. **Naming.** Exact-match member names, title case on slides, never truncate text.

---

## 6. Tasks

### T1. Deck comparison tool and baseline routine (S, MR-A)

**Why.** T2, T3, T9, T10 and T11 must not change what a chapter's deck looks like. You need a quick, honest way to prove it.

**Needs first.** Staging live.

**Check before building (staging).** As Chapter Admin of Kronos, generate a deck twice in a row with no data change in between. Unzip both. If the slide XML differs, find out why (dates, ids, document properties) and exclude only that. Staging has BNI automation off, so data holds still.

**Current code.** No shared tool. `ppt-service/scripts/diff_visitor_baseline.py:1-40` already unzips a PPTX and compares `ppt/slides/slideN.xml` (function `list_slides`), but only for visitor fixtures.

**Change.**
- New `ppt-service/scripts/diff_deck_zips.py <before.zip> <after.zip>`. It opens the top-level `.pptx` in each ZIP, ignores `docProps/`, compares each `ppt/slides/slideN.xml`, and prints: slide count before and after, the first differing slide numbers, and the list of slide titles that were added or removed. Exit code 1 if anything differs. Option `--expect-slide-count-change` for tasks that may add or remove slides on purpose.
- The routine (copy it into each MR description): (1) on staging, generate and save `before.zip`; (2) deploy the MR to staging; (3) generate `after.zip` with the same data; (4) run the tool; (5) attach the output. Store ZIPs in `artifacts/phase2-baseline/<task>/` (not committed).
- Rollback: delete the script. Nothing else uses it.

**Failing test first.** `ppt-service/tests/test_diff_deck_zips.py`:
- Two ZIPs built from the same slide XML give exit code 0.
- Change one character in slide 3 of the second ZIP: exit code 1 and the output names slide 3.
- Remove slide 5: exit code 1 and the output says "5 slides removed"; with `--expect-slide-count-change` and no other difference, exit code 0.
Run `cd ppt-service && python -m pytest tests/test_diff_deck_zips.py -q`. Expect FAIL: "No such file diff_deck_zips.py".

**Verification.**
- (a) pytest output; the tool run on two real staging decks (equal) and on one with a hand-edited slide (different).
- (b) Role: Chapter Admin of Kronos on staging generates both decks through the normal Generate button.
- (c) Open both decks in PowerPoint and confirm the tool's verdict matches what you see.

**MR boundary.** MR-A: the script and its test only.

---

### T2. Saved decks: staging check, backup and migration script (K09, M, MR-B)

**Why.** Saved decks (`PptSequence`) are a second deck order that drifts from Slide Manager. The owner decided to remove them (Q2). Before removing, we must know whether any chapter depends on one, and keep what that chapter really generates.

**Needs first.** T1.

**Check before building (staging, and again on production before its deploy).** Read-only. Appendix A has the SQL. Report, per chapter:
1. Does it have any saved deck? Is one the default? (Finding 3 says probably not.)
2. For a chapter with a default deck: compute (a) the deck it would build from the saved deck and (b) the deck it would build from the current order. Compare both with `Chapter.lastDeckNumbering.slideKeys` (the last deck it really built). Three results: matches the saved deck, matches the current order, or matches neither.
3. Is the saved order "section clean"? Slide Manager groups slides by section and re-flattens into section blocks on every drag or save (`src/lib/slide-manager/section-block-handlers.ts:42-73`). If the saved order jumps between sections, the next Save in Slide Manager would reshuffle the deck.
Record the result in the MR. If every chapter has no default deck, the migration is a no-op and the rest of this task is only the safety net.

**Current code.**
- Model `PptSequence` (`prisma/schema.prisma:765-782`), default flag with a partial unique index (migration `20261005191000`).
- Order logic `resolveDeckSlideOrder` (`src/lib/ppt/apply-ppt-sequence.ts:26-72`).
- Use in generation `auto-generate/route.ts:477-504` and `608-610`.
- Slide order is read by Python from `slide_order` (`ppt-service/full_generation.py:90-99`); slides not listed sort after the listed ones, and only `enabled` slides render (`full_generation.py:126-129`). So today a default-deck chapter renders: saved slides that are enabled, in saved order.

**Change.**
- New table `SlideOrderMigrationBackup` (additive, with DOWN comment): `id`, `chapterId`, `kind` (`SAVED_DECK_RETIREMENT`), `payload Json` (the chapter's `PptSequence` rows plus each `SlideDefinition` id, `displayOrder`, `isEnabled`, `section` before the change), `createdAt`. Migration folder `prisma/migrations/20261010xxxxxx_slide_order_migration_backup/`.
- New pure module `src/lib/ppt/saved-deck-migration.ts`: `planSavedDeckRetirement({ defs, sequences, lastDeckSlideKeys })` returns, per chapter, an action: `NONE` (no default deck), `APPLY_SAVED` (rewrite order and enabled flags), `KEEP_CURRENT_ORDER` (the last deck matches the current order, so only record the decks), or `NEEDS_DECISION` (matches neither, or section order not clean). **Copy the old resolver into this file** (a frozen "legacy" copy) so MR-C can delete `apply-ppt-sequence.ts`.
- `APPLY_SAVED` rule: the resolved list R from the legacy resolver. Set `displayOrder` so slides in R come in R order; set `isEnabled = false` for enabled slides that are not in R (they are not rendered today); leave disabled slides disabled; put slides that are not in R after R, keeping their relative order. Result: enabled slides sorted by `displayOrder` equal what the chapter renders today.
- New script `scripts/ppt/retire-saved-decks.ts` (run with `npx tsx`): `--dry-run` (default), `--apply`, `--restore <backupId>`. `--apply` writes the backup row first, then the changes, in one transaction per chapter. `NEEDS_DECISION` chapters are listed and skipped.
- Non-default saved decks are copied into the backup only. They are not applied (the server never used them unless someone picked them in the old drop-down).
- Order of operations is safe in both directions: the old code still reads the saved deck and gets the same result from the rewritten rows, and the new code (T3) reads the rewritten rows. So you can run `--apply` before or after T3 is deployed.
- **Rollback:** `--restore <backupId>` puts back `displayOrder`, `isEnabled` and `section`. The `PptSequence` table is not touched by this task.

**Failing test first.** `src/lib/ppt/__tests__/saved-deck-migration.test.ts` (first line `// @vitest-environment node`). Build defs A to F. Saved default deck `[C, A, B, F]` saved at time T0. D is enabled and created after T0. E is enabled and created before T0 but not in the deck. F is in the deck but disabled.
- "the old rule and the new rule render the same slides": `renderedBefore` (legacy resolver, enabled only) equals `renderedAfter` (migrated defs, enabled sorted by `displayOrder`). Expected `["C","A","B","D"]`. E ends up disabled. F stays disabled.
- "no default deck gives NONE and changes nothing".
- "non-default decks are only backed up".
- "last deck matching the current order gives KEEP_CURRENT_ORDER".
- "last deck matching neither gives NEEDS_DECISION".
- "a saved order that jumps between sections reports sectionClean false".
Run `npx vitest run src/lib/ppt/__tests__/saved-deck-migration.test.ts`. Expect FAIL: "Cannot find module '../saved-deck-migration'".
Second, a local-Postgres test `src/lib/ppt/__tests__/saved-deck-migration.postgres.test.ts` (skipped without `PPT_LIVE_GUARD_TEST_DATABASE_URL`): apply, then restore, and assert every row is back to its first values.

**Verification.**
- (a) Both test files; the dry-run report for staging attached; after `--apply` on staging, `diff_deck_zips.py` on before and after decks shows no difference; SQL shows the backup row.
- (b) Role: Chapter Admin of Kronos on staging (and of any chapter that had a default deck) generates a deck before and after.
- (c) Open Slide Manager as that chapter: the order you see is the order of the deck; nothing re-shuffles after you drag one slide and press Save.

**MR boundary.** MR-B: migration, planner, script, tests. No behaviour change in the app.

---

### T3. Saved decks: generation reads the live order; remove saved-deck screens and API (K09, K01, M, MR-C then MR-C2)

**Why.** One deck order: the live Slide Manager order and each slide's on or off switch. This also ends the K01 class of bug (a saved list leaving newer slides out).

**Needs first.** T2 run with `--apply` on staging and then on production, with results recorded. Any `NEEDS_DECISION` chapter settled (section 3).

**Check before building (staging).** Run T2's dry-run again: every chapter shows `NONE`, or has been applied. Confirm in the browser that no chapter shows a "Saved deck" drop-down that you have not accounted for.

**Current code.**
- `auto-generate/route.ts`: import line 35; request schema `sequenceId` lines 55-62 (59); the sequence block 477-504; `deckAllowed` 608-610.
- Screens: `GenerateDeckPanel.tsx:37,74-83,166-168,203-227`; `slide-manager/SequencesPanel.tsx`; mounted at `slide-manager/page.tsx:1200-1203`.
- Hooks and API: `src/hooks/usePptSequences.ts`; `src/hooks/usePptAutoGenerate.ts:19-24,74`; `src/app/api/chapters/[chapterId]/ppt-sequences/route.ts` and `[sequenceId]/route.ts`.
- Tests that pin the old behaviour: `src/app/api/ppt/auto-generate/__tests__/route-sequence.test.ts:202-262`; `ppt-sequences/__tests__/route.test.ts`; `[sequenceId]/__tests__/route.test.ts`; `slide-manager/__tests__/sequences-panel.test.tsx`; `src/hooks/usePptSequences.test.tsx`; `GenerateDeckPanel.test.tsx:24-25`.

**Change.**
- `route.ts`: drop `sequenceId` from the schema (the schema uses `.passthrough()`, so an old client sending it is ignored). Delete lines 477-504 and use `slideOrder = allSlideDefs.map(d => d.slideKey)` (already ordered by `displayOrder`). Change `deckAllowed` to `deckSlideIds?.has(def.slideKey) ?? true` (the other deck types keep working). Remove the `resolveDeckSlideOrder` import.
- Delete `SequencesPanel.tsx`, its mount, `usePptSequences.ts`, the two API route files, `apply-ppt-sequence.ts`, and the tests listed above. **These tests encode the removed behaviour. Deleting them is the intended exception to "old tests must pass unmodified".** Remove the now-unused `pptSequence` mocks from the other `auto-generate` tests.
- `GenerateDeckPanel.tsx`: remove the Saved deck drop-down and the `sequenceId` argument. (The panel itself is replaced in T5.)
- Keep the `PptSequence` model and table. They are read by nothing.
- **MR-C2, one release later:** migration `DROP TABLE "PptSequence"` (DOWN comment recreates it from `20260819_ppt_metadata_archive_sequences` and `20261005191000`). Only after you confirm `SlideOrderMigrationBackup` holds a row for every chapter that had a deck.
- **Rollback of MR-C:** `git revert <merge sha>`. Data is already in the new shape and the backup row can restore it (`--restore`).

**Failing test first.** New `src/app/api/ppt/auto-generate/__tests__/route-live-order.test.ts`, modelled on the mocks in `route-sequence.test.ts:1-60` but with **no** `pptSequence` property on the Prisma mock (so any call throws):
- "builds slide_order from displayOrder": defs returned out of order, expect `payload.slide_order` sorted by `displayOrder`.
- "enabled follows isEnabled and archive": `payload.enabled` true only for enabled, non-archived.
- "ignores a sequenceId in the body": POST with `sequenceId` still 202 and the same order.
New `src/components/ppt/GenerateDeckPanel.test.tsx` case: `queryByLabelText("Saved deck")` is null even when the old hook would have returned decks (the hook no longer exists).
Run `npx vitest run src/app/api/ppt/auto-generate/__tests__/route-live-order.test.ts`. Expect FAIL: "pptSequence is not defined" or wrong order.

**Verification.**
- (a) New tests green; deleted tests listed in the MR; `git grep -n -i pptSequence` shows only the schema, the T2 module and migrations; before and after decks compared with `diff_deck_zips.py` on staging for Kronos and the second test chapter: no difference.
- (b) Role: Showrunner (LT login) and Chapter Admin. Reorder two slides in Slide Manager, Save, generate: the deck follows the new order. Switch one slide off: it is gone. Add a slide: it appears with the right number.
- (c) Look at Slide Manager and Showrunner: no "Saved decks" card, no "Saved deck" drop-down, no mention in text.

**MR boundary.** MR-C: code removal and tests. MR-C2: the table drop, a release later.

---

### T4. Server-side deck result (N02, W6, M, MR-D)

**Why.** To show one Generate and one persistent Download, the server must remember the result: which meeting, which build, what status, what warnings. Today only the browser remembers (Finding 6), results vanish after 24 hours (Finding 5), and the ZIP is named after the clock (Finding 8).

**Needs first.** T3 (same route file). N09 for the default meeting date (this task takes the date from the request and does not guess it).

**Check before building (staging).**
1. Measure a real ZIP: size of the deck for Kronos with video. Multiply by 30 and compare with `PPT_JOB_MAX_BYTES` (5 GB). If it does not fit, lower `PPT_JOB_MAX_READY` or raise the byte limit.
2. Read `/health` of the PPT service for `readyArtifacts`, and check which of `PPT_JOB_RETENTION_SECONDS` and `ready_ttl_seconds` (`manager.py:129,152,466`) actually sets `expiresAt`.
3. Confirm identical requests are de-duplicated by fingerprint (`fingerprint.ts` ignores the file name, so a repeat press returns the older job with its older name).

**Current code.**
- `auto-generate/route.ts`: cutoff `402-411`, file name `788`, submit `785-794`.
- `cutoff.ts:114-156` file name builders.
- Job status route `src/app/api/ppt/jobs/[jobId]/route.ts`; client `src/lib/ppt/jobs/client.ts`.
- Retention env in `docker-compose.prod.yml:174-175`, `docker-compose.yml`, `.env.example:87-88`.

**Change.**
- Migration (additive, DOWN comment): table `PptDeckResult` — `id`, `chapterId`, `meetingDate` (chapter-local `YYYY-MM-DD`, from `chapterLocalYmd`), `jobId` (unique), `status` (`QUEUED|RUNNING|READY|FAILED|EXPIRED`), `filename`, `slidesCount`, `cutoffAt`, `cutoffSource` (`RT_LOCK|COMPUTED|NONE`), `warnings Json`, `inputs Json` (theme preset id, who pressed), `generatedBy`, `submittedAt`, `completedAt`, `artifactExpiresAt`, `isLatestGood Boolean`. Partial unique index: one `isLatestGood` row per `(chapterId, meetingDate)`.
- `route.ts`: after the job is admitted, insert a row. Before submitting, if a `QUEUED|RUNNING` row exists for the same chapter and meeting with a different fingerprint, answer 409 `{ error: "A build for this meeting is already running", jobId }`. Same fingerprint returns the existing job (already how dedupe works).
- File name: new `buildMeetingZipFilename(chapterName, meetingYmd, now)` in `cutoff.ts`, per decision 1.
- New `GET /api/chapters/[chapterId]/ppt/deck-result?meetingDate=YYYY-MM-DD` (needs `ppt.read`). It reconciles active and READY rows with `getPptJob`, updates the row (status, counts, warnings, expiry), sets `isLatestGood` in a transaction, and returns `{ meetingDate, current, latestGood, buildStatus, canGenerate }`. `buildStatus` is derived: `NOT_BUILT`, `BUILDING`, `READY`, `FAILED_EARLIER_KEPT`, `FAILED`, `EXPIRED`. An earlier READY row is never cleared by a later FAILED row.
- Config: `PPT_JOB_RETENTION_SECONDS=259200`, `PPT_JOB_MAX_READY=30` in the compose files and `.env.example` (config only; change Python only if the check shows the env does not take effect).
- Rollback: `git revert`; the table can stay (unused). Config: put back the two numbers.

**Failing test first.**
- `src/app/api/ppt/auto-generate/__tests__/filename.test.ts`: `buildMeetingZipFilename("Kronos","2026-10-14", new Date("2026-10-13T16:15:00Z"))` equals `BNI_Kronos_Meeting_2026-10-14_Built_2026-10-13_21-45.zip`. Expect FAIL: "buildMeetingZipFilename is not a function".
- `src/lib/ppt/__tests__/deck-result-status.test.ts`: `deriveBuildStatus` cases: no rows gives `NOT_BUILT`; one RUNNING gives `BUILDING`; READY then newer FAILED gives `FAILED_EARLIER_KEPT` and `latestGood` is the READY row; READY with `artifactExpiresAt` in the past gives `EXPIRED`.
- `src/app/api/chapters/[chapterId]/ppt/deck-result/__tests__/route.test.ts`: a Leadership Team login without `ppt.read` gets 403; a second POST while one is RUNNING with a different fingerprint gets 409 with the existing `jobId`.
- `src/lib/ppt/__tests__/deck-result.postgres.test.ts` (local only): two rows both marked `isLatestGood` for the same chapter and meeting is rejected by the database.

**Verification.**
- (a) Tests; staging SQL shows the row per generation with the right `meetingDate`; `docker compose exec` into the PPT container (or its `/health`) shows retention values; a deck generated Tuesday is still downloadable Thursday.
- (b) Role: Showrunner (LT login) generates; Chapter Admin reads the same result from another browser.
- (c) Download the ZIP: the name shows the meeting date and build time. Press Generate twice quickly: one job.

**MR boundary.** MR-D: migration, route changes, new GET, filename, config. No screen changes.

---

### T5. Showrunner: one Generate, one persistent Download (N02, W6, L, MR-E)

**Why.** Today there are two Generate buttons that behave differently (Finding 1), a popup, a "Download ZIP" link, a second download button, and a manual Start build, Ready, Reviewed ritual. The approved path is: open Showrunner, press Generate once, press Download once.

**Needs first.** T4. N02 (single download, no automatic download). N09 (the meeting date).

**Check before building (staging).** As Showrunner and as President (no grant): which buttons show? Does the President see a Generate button that fails with 403? (W6 says a President without the grant cannot generate, not yet verified.) Note how many times a file downloads today (N02 owns the fix).

**Current code.**
- `src/app/(dashboard)/[chapterSlug]/showrunner/page.tsx:20-41` (picks `selectedBuild`, advances builds), `68-75` (mounts both panels).
- `src/components/ppt/GenerateDeckPanel.tsx` whole file: date `68`, Generate `256-268`, Download link `295-304`, popup `311-445`.
- `src/components/showrunner/MeetingBuildPanel.tsx`: Start build `140-147`, per-row buttons `207-256`.
- Also mounted in Slide Manager `slide-manager/page.tsx:1200`.
- `src/hooks/usePptGenerationJob.ts` and `usePptAutoGenerate.ts`.
- Meeting date for the summary `src/lib/showrunner/meeting-data.ts:142-146` (N09 fixes the Wednesday case).

**Change.**
- New `src/components/showrunner/GenerateDeckCard.tsx`, driven by a new hook `useDeckResult(chapterId, meetingDate)` (react-query on T4's GET; poll every 2 to 5 seconds while `BUILDING`). It shows:
  - the meeting it will build ("Meeting: Wed 14 Oct 2026") **beside** the Generate button, with a small "Change date" link;
  - one status line from `buildStatus` ("Not built yet", "Building: rendering", "Ready, built Tue 13 Oct 21:45", "Last build failed. The build from Mon 12 Oct is still available.");
  - one **Generate deck** button, disabled while `BUILDING` or when `canGenerate` is false (with the reason in text);
  - one **Download** button on the persistent result, labelled with meeting date and build time, with the text "ZIP containing the PPTX". No automatic download, no popup, no second link;
  - "Options" (collapsed): Theme preview picker (kept from `GenerateDeckPanel.tsx:229-254`).
- Slide Manager: remove `<GenerateDeckPanel />` and put a one-line link "Generate the deck on the Showrunner page".
- Delete `GenerateDeckPanel.tsx`, `MeetingBuildPanel.tsx` and their tests. Remove `useStartMeetingBuild`, `useAdvanceMeetingBuild`, `useMeetingBuilds` use and the `meeting-builds` POST and PATCH routes (leave GET for one release). The `MeetingBuild` table stays (decision 5).
- The Slips Audit status moves out of the popup into T7's checks.
- Pending-save guard: Generate is disabled while any stats edit is still saving (uses the pending-save store from T8; if T8 is not merged, leave a clearly marked TODO and wire it in T14).
- Rollback: `git revert`.

**Failing test first.** `src/components/showrunner/GenerateDeckCard.test.tsx` (jsdom):
- READY result: exactly one element with the accessible name matching /download/i; mounting never calls `HTMLAnchorElement.prototype.click`.
- RUNNING: Generate disabled; status says Building.
- Earlier READY, newer FAILED: Download still present and the status mentions the earlier build time.
- The text "Start build", "Mark reviewed", "Saved deck" and the Slips Audit dialog title are absent.
- The meeting date text is in the same container as the Generate button.
Update `showrunner/page.test.tsx` to the new page.
Run `npx vitest run src/components/showrunner/GenerateDeckCard.test.tsx`. Expect FAIL: "Cannot find module '../GenerateDeckCard'".

**Verification.**
- (a) Tests; browser network log shows exactly one request for the ZIP per Download click and none on completion; PPT service log shows one job per Generate press.
- (b) Roles: Showrunner (LT login): open, Generate, Download. Chapter Admin: same. President without the grant: sees the status and the reason Generate is off. Leave the page during a build and return from another browser: the same job.
- (c) Count your own actions for an unchanged week: open, Generate, Download (target 3 actions, 2 clicks after arrival). Regenerate after a fix: the older Download stays until the new one is ready.

**MR boundary.** MR-E: new card, hook, removals. No server change except removing unused build routes.

---

### T6. Warnings: omitted-slides list, skipped media, unseated members (N01, W6, L, MR-F then MR-G)

**Why.** Errors must never be silent. After a build, the Showrunner must see which slides were left out and why, which media was skipped, and which active members were not on the seating chart, right before pressing Download. This is the persistent manifest that follows N01.

**Needs first.** T4 (stores warnings), T5 (the card), N01 (the Python side that isolates a bad slide and reports it).

**Check before building (staging).**
1. Read the merged N01: what is the warning shape and where is it added in `ppt_jobs/manager.py` (`_run_job`, `412-466`)?
2. Make a test chapter with a seating chart missing two active members; generate; confirm today's deck silently omits them from Weekly and R&T (Finding 16).
3. Put a broken video path on a test slide; generate; note what the user sees today (expected: nothing; `collectExternalAttachments(..., { skipMissing: true })` at `route.ts:770-772` and `ppt_jobs/assets.py` skip quietly (hypothesis for assets.py)).

**Current code.**
- Warning type and parser `src/lib/ppt/jobs/types.ts:30-35,77-79,193-226`; Python `ppt_jobs/models.py:188-250`, `store.py:35-39`.
- Warnings come from `buildChapterGeneratedSlides` (`src/lib/ppt/build-chapter-generated-slides.ts:36-72`) and are placed in the payload at `route.ts:625-631`.
- Unseated logic `seating-members.ts:86-90`; seating loaded at `build-chapter-generated-slides.ts:61`.
- The builder loop has no isolation today (`ppt-service/slide_templates.py:255-327`); N01 adds it.

**Change.**
- **Contract (MR-F, server and Python).** Keep `CHAMPION_PAGE_CAP_EXCEEDED` as is. Add codes `SLIDE_OMITTED` (from N01; use N01's fields), `MEDIA_SKIPPED` (`slideKey`, `label`, `assetKind`, `reason`) and `MEMBERS_NOT_SEATED` (`members: [{ name }]`, `seatingSource`). Make the TypeScript parser and the Python `JobWarning` accept all codes and reject unknown ones. Each warning also carries plain text for the screen.
- **Producers (MR-F).**
  - Unseated members: in `buildChapterGeneratedSlides`, when `seatingMembers` is not null, list active members not in it (compare by member id, never by fuzzy name). Add one `MEMBERS_NOT_SEATED` warning. When the legacy seating source returns `[]` (all rows unmatched, `seating-members.ts:185`), add a stronger warning that says seating could not be matched at all.
  - Skipped media: in `route.ts` after `collectExternalAttachments`, compare requested and found; add `MEDIA_SKIPPED` for each external PPTX that is missing. For media that Python cannot read while rendering, add the warning where `assets.py` skips it (reported through the same path as N01).
  - Store all warnings on `PptDeckResult.warnings` (T4 reconcile step).
- **Screen (MR-G).** New `src/components/showrunner/OmittedSlidesManifest.tsx` inside the result card, placed **above** the Download button. Plain text, one item per warning: what was left out, why, what it changes ("212 of 213 slides"), and the report cutoff used. Each item has a fix link (to the slide, or to Assignments, or to Seating). It stays until a newer build replaces it. No acknowledgement, no placeholder slide. Announced politely to screen readers (`role="status"`).
- Rollback: `git revert` each MR. Old jobs without warnings still parse.

**Failing test first.**
- `src/lib/ppt/jobs/__tests__/types-warnings.test.ts`: `parsePptJobStatus` accepts `SLIDE_OMITTED`, `MEDIA_SKIPPED`, `MEMBERS_NOT_SEATED` and still rejects an unknown code. Expect FAIL: "warnings[0].code is not recognized".
- `ppt-service/tests/test_job_warnings.py`: a `JobRecord` with a `MEDIA_SKIPPED` warning round-trips through `to_dict` and `from_dict`. Expect FAIL: "warning code must be CHAMPION_PAGE_CAP_EXCEEDED".
- `src/lib/ppt/__tests__/unseated-warning.test.ts` (node): 3 active members, seating of 2 gives one `MEMBERS_NOT_SEATED` naming the third exactly; seating null gives none.
- `src/app/api/ppt/auto-generate/__tests__/route-media-warning.test.ts`: `collectExternalAttachments` returns one fewer than requested, so the submitted payload carries a `MEDIA_SKIPPED` warning naming the slide label.
- `src/components/showrunner/OmittedSlidesManifest.test.tsx` (jsdom): shows each item, the count line and the cutoff; in the DOM it comes before the Download button (`compareDocumentPosition`); still present after a re-render.

**Verification.**
- (a) Tests; the job JSON from staging shows the new warnings; the same deck from before the MR has none.
- (b) Role: Showrunner (LT login). Seed one omitted slide (use N01's test slide), one missing PPTX, one unseated member. Generate. Read the list. Download works anyway.
- (c) Read the list as a non-technical person: can you say what to fix without opening anything else? Check keyboard Tab order and that a screen reader announces the list.

**MR boundary.** MR-F: contract, producers, tests, no UI. MR-G: manifest component only.

---

### T7. Readiness checks with fix links (W6, F01, F02, L, MR-H then MR-I)

**Why.** Today the Showrunner must scan slide rows by eye (the summary banner is Super Admin only, W6 section 3). The page should check by itself and show only the exceptions, each with a link that fixes it.

**Needs first.** T4, T5. K03 (so slide-health stops flagging custom and copied slides wrongly). If F02 adds a lock-status helper, reuse it; otherwise add `src/lib/bni-automation/rt-lock-status.ts` here.

**Check before building (staging).** For each check below, find a real case on staging: a chapter with no locked report yet (before 21:30 on the evening before), one with stats slides empty, one with a missing image on an enabled slide, one with Slips Audit not fetched. If you cannot find one, make it in the second test chapter.

**Current code.**
- Slide health `src/app/api/ppt/slide-health/route.ts:16-105` (catalog slides only: K03).
- Seating published: `showrunner/summary` route and `meeting-data.ts:92-96`.
- Lock and cutoff: `src/lib/bni-automation/rt-lock.ts` (`findEffectiveRtLock`, line 89) and `cutoff.ts:67-94`.
- Missing assets: `src/lib/ppt/slide-asset-check.ts` (`slideHasMissingRequiredAsset`).
- Slips Audit time: `bni-fetch/status` route (`lastFetchByType.SLIPS_AUDIT`), read today inside `GenerateDeckPanel.tsx:93-116`.
- Roster preflight `seating-members.ts` (`loadMemberCardRosterPreflight`).

**Change.**
- MR-H: new pure `src/lib/ppt/readiness.ts` with `evaluateReadiness(input)` returning checks `{ id, status: "ok"|"warn"|"fail", title, detail, fix: { label, href } }`. New route `GET /api/chapters/[chapterId]/ppt/readiness?meetingDate=` (needs `ppt.read`) that gathers the inputs. Checks:
  1. **Seating** published (else says draft, old upload or alphabetical is in use) and the unseated active members (same list as T6). Fix: Seating page.
  2. **R&T report**: a locked report exists for the meeting, with its cutoff time; if not, the deck will use the computed slip cutoff and says when. Fix: link to the BNI Automation settings (lock status line from F02).
  3. **Slips Audit** fetched, and when.
  4. **Stats**: enabled Global and India stat slides have values (after T14's resolve), no blank label or value, at most 5 rows. Unchanged values are **not** a warning (W6 council). Fix: the slide in Slide Manager.
  5. **Media**: enabled image, video or PowerPoint slides with a missing file; seated members with no photo. Fix: the slide, or the member's profile.
  6. **Slides with problems**: slide-health rows that are not OK and are enabled. Fix: Assignments with the role highlighted.
  7. **Approvals since the last build**: pending profile reviews, and approvals after the last build's `completedAt` ("N approvals since the last build; generate again to include them"). Fix: Profile Reviews.
- MR-I: `src/components/showrunner/ReadinessChecks.tsx` in the Showrunner page. Passing checks collapse into one line ("6 checks passed"); exceptions are shown with their fix link. A failing check never blocks Generate (no approval gates).
- Rollback: `git revert`.

**Failing test first.**
- `src/lib/ppt/__tests__/readiness.test.ts` (node), one case per check: no locked report gives a warn that names the computed cutoff; an enabled stats slide with zero rows gives a fail; unchanged stats give ok; one unseated member gives a warn naming them; disabled slide with a problem gives no row.
- `src/app/api/chapters/[chapterId]/ppt/readiness/__tests__/route.test.ts`: 403 without `ppt.read`; response lists every check id.
- `src/components/showrunner/ReadinessChecks.test.tsx`: all ok shows only the collapsed line; one fail shows its title and an `a` with the fix `href`.
Expect FAIL on missing module.

**Verification.**
- (a) Tests; compare the route's output with the database for the seeded cases.
- (b) Role: Showrunner (LT login) on staging sees the exceptions and follows each fix link; VP (LT) without `ppt.read` gets no card and a clear message.
- (c) Fix each exception from its link; return to Showrunner; the check turns ok without a manual refresh.

**MR boundary.** MR-H: pure function and route. MR-I: the screen.

---

### T8. Errors are never silent in Slide Manager (W3, M, MR-J)

**Why.** Create, copy and delete failures show nothing today (Finding 15). The Add dialog closes before it knows. A toast that disappears is not enough for a failure.

**Needs first.** Nothing.

**Check before building (staging).** As Chapter Admin: (1) turn off the network in browser devtools and press Copy, Delete and Add Slide: confirm nothing visible happens (hypothesis from code); (2) press Add Slide's submit twice quickly: count the slides created (hypothesis: two); (3) check whether the create route turns a duplicate `slideKey` into a clear 409 (`slide-definitions/route.ts`, unique `chapterId, slideKey`, hypothesis).

**Current code.** Finding 15 lists the lines. Also `src/hooks/useSlideDefinitions.ts:99,117,137,155,171` (only `onSuccess`); toasts at `slide-manager/page.tsx:958-983,1040-1042,1536-1539`.

**Change.**
- New `src/components/ui/status-list.tsx`: `StatusList` and `useStatusList()`. An entry has `kind` (`pending|success|error`), text, optional Retry action, and stays until the user dismisses it or a newer entry for the same action replaces it. Errors use `role="alert"`, others `role="status"`. No timer.
- New `src/lib/ui/pending-saves.ts`: a tiny store that counts saves in flight (used by T5 and T14).
- Slide Manager: create, copy, delete, reorder save and on/off failures write error entries ("Could not copy 'Success Story': server said X. Retry"). Success entries are short and persistent ("Copied 'Success Story'. It is now after the original.").
- `AddSlideDialog.tsx`: stay open while the create is pending; show the error inside the dialog and keep what was typed; disable submit while pending. The client supplies a `slideKey` (`custom_<uuid>`) so a double press hits the unique key and the second answer is treated as "already created". Wrap `handleAddSlide`, `handleDelete`, `handleClone` in try and catch that write to the list instead of swallowing.
- Rollback: `git revert`.

**Failing test first.**
- `src/components/ui/__tests__/status-list.test.tsx`: an error entry is still in the document after advancing fake timers by 60 seconds; it has `role="alert"`; the Retry button calls its handler; a newer entry for the same action replaces the old one.
- `src/app/(dashboard)/[chapterSlug]/slide-manager/__tests__/create-failure-persistent.test.tsx`: mock `createSlide` to reject; the dialog is still open, the typed name is still in the input, an alert with the error text is visible.
- Same folder: `clone-failure-persistent.test.tsx` and `delete-failure-persistent.test.tsx` (alert visible after 10 seconds; no unhandled rejection).
- Double-submit case: two clicks produce one `createSlide` call.
Expect FAIL: dialog closed / no alert.

**Verification.**
- (a) Tests; devtools "offline" run shows the entries; server log shows one create for a double press.
- (b) Role: Chapter Admin and Showrunner (LT login) in Slide Manager.
- (c) Break the network and try each of the three actions; fix the network; press Retry; the action completes once.

**MR boundary.** MR-J: the component, the store, Slide Manager wiring and tests.

---

### T9. One home: members per slide, chapter-wide (J05, M, MR-K)

**Why.** Owner decision Q3: single versus multi is a chapter-wide choice with no per-role override. Today the same number is set per role in Assignments (gear popover), in the role dialog, on the Slide Rules page, and as a "default" in Settings that does not affect decks (Finding 13).

**Needs first.** T1 (baseline routine).

**Check before building (staging).**
1. Run a read-only report (new `scripts/ppt/report-capacity-conflicts.ts`): per chapter, the chapter's `settings.maxPerSlide`, each role's `maxPerSlide` and `maxSlidePages`, and the number of holders. Flag every role whose value differs from the chapter value **and** has more holders than the smaller of the two. Attach it to the MR. This is the "conflicting legacy settings" list that W2 section 11 requires.
2. Prove Finding 13: change the Settings value on a test chapter, generate, and see that the deck does not change.

**Current code.**
- Controls: `assignments/page.tsx:757-764,876-892` (popover), `1178` (`MaxPerSlideInline`), `1228` (`MaxSlidePagesInline`); `src/components/roles/RoleDefinitionDialog.tsx:29-35,49-50`; `slide-rules/page.tsx:489-505`; `src/components/settings/ChapterPPTDefaultsTab.tsx:35-84,130`; settings route schema `settings/route.ts:12`.
- Use in decks: `designation-core.mjs:130-162`; slide count `src/lib/ppt/designation-slide-count.mjs:66-82`; numbering `slide-numbering.ts:132,287`; champions clamp `champion-pages.mjs:74-76`.

**Change.**
- New `src/lib/ppt/member-grouping.ts`: `resolveChapterMemberCap(settings)` returns an integer 1 to 8, default 8 (invalid or missing gives 8). Tighten the settings schema to `max(8)`.
- `designation-core.mjs`: take the cap from `deps` instead of `role.maxPerSlide` for `multi_person`. For `champions_auto` use `clampChampionPageCapacity(chapterCap)` (still at most 6). **Cap of 1 means one member per slide:** treat a `multi_person` mapping like a single-member mapping (the existing single path at `118-128`). Pass the same cap to `designation-slide-count.mjs` and `slide-numbering.ts`, otherwise slide numbers drift from the deck.
- Role `maxSlidePages` for non-champions roles is ignored from now on (it could drop members, which breaks "never truncate"). The chapter-wide champions page cap stays in Settings for now.
- Layouts page: one control "Members per slide: one per slide, or group 2 to 8 (default 8)" with the text "Changing this adds or removes N slides" computed from current holders. Reads and writes `Chapter.settings.maxPerSlide` through the settings route, guarded by `ppt.edit` (so the Showrunner can use it). Remove the input from `ChapterPPTDefaultsTab.tsx` (keep the champions cap).
- Remove "Max members per slide" and "Max slides" from the Assignments popover, the role dialog and the Slide Rules edit dialog. The role columns stay in the database but are ignored (dropped in Phase 3 clean-up).
- New roles no longer take a value at creation (`role-definition-mutations.ts:78-79` stops copying it).
- **Rollback:** `git revert`. No data was changed, so nothing to restore.

**Failing test first.**
- `src/lib/ppt/__tests__/member-grouping.test.ts`: `undefined` gives 8, `0` gives 8, `9` gives 8, `4` gives 4, `1` gives 1.
- `tests/unit/designation-core.test.mjs` (add): with chapter cap 4 and a multi role of 9 holders whose own `maxPerSlide` is 8, the deck has 3 slides of 3, 3, 3 (`distributeEvenly`); with cap 1, 9 single-member slides; champions with cap 8 still chunks at 6.
- `tests/unit/designation-slide-count.test.mjs` (add): the count for the same inputs equals the number of slides the core emits.
- `src/app/(dashboard)/[chapterSlug]/assignments/__tests__/role-settings-popover.test.tsx`: no text "Max members per slide" or "Max slides".
Run `npm run test:node` and `npx vitest run ...`. Expect FAIL: wrong chunk sizes.

**Verification.**
- (a) Tests; the capacity report attached; `diff_deck_zips.py` on a chapter with no conflicts shows no difference; on a chapter with conflicts, the slide-count change matches the report.
- (b) Role: Chapter Admin sets 4 in Layouts, generates, and sees the regrouped slides. Showrunner (LT login) can do the same.
- (c) Check Assignments, the role dialog and Slide Rules: no per-role capacity control anywhere; the Settings tab has no members-per-slide box.

**MR boundary.** MR-K: helper, generator and numbering change, Layouts control, removals, report script.

---

### T10. One home: what shows under member names (J06, M, MR-L)

**Why.** "Subtitle shown under member names" is set in three places (Assignments popover, role dialog, Slide Rules). The owner decided the fields under a photo belong to the layout and the per-role setting goes.

**Needs first.** T1. T9 for file conflicts only (same three files).

**Check before building (staging).**
1. **Which input decides on a slide that has a linked member-card layout: the role's `displayMode`, or the layout's own fields?** Take one role with a linked layout, change its `displayMode` on a test chapter, generate, compare. This decides how honest decision 4 is. Note the answer in the MR.
2. Run the T9 report again for `displayMode`: how many roles use each of the five modes (`ROLE_TITLE`, `COMPANY_INFO`, `MEMBER_NAME`, `COMPANY_ONLY`, `BLANK`)?

**Current code.** `assignments/page.tsx:863-874` (the control) with `DisplayModeSelect`; `RoleDefinitionDialog.tsx:30,48`; `slide-rules/page.tsx:489-490,505`; used when decks are built at `designation-core.mjs:97-100` (role value first, mapping value as fallback). Layout field sets are fixed per design (`src/lib/ppt/member-card-layouts.ts:33-35`: `assignment`, `company`, `category`, `name_only`).

**Change.**
- Remove the control from the three places. Delete `src/components/roles/DisplayModeSelect.tsx` if nothing else uses it.
- `PUT /api/chapters/[chapterId]/role-definitions/[roleId]` accepts `displayMode` but ignores it and logs a warning (so an old open tab does not break).
- The stored `RoleDefinition.displayMode` and `RoleSlideMapping.displayMode` keep feeding the generator **unchanged** (decision 4). Output is identical.
- Show the value as read-only text in the Assignments row popover: "Under names: Company (set by the slide's layout; to change it, pick a different layout)" **only if** check 1 shows the layout decides; if the role value still decides, show "Under names: Company (fixed for now; changes with the layout work in Phase 3)". Be honest in the words.
- Phase 3 J06 deletes the columns. Leave a `TODO(J06)` comment at the three read sites.
- **Rollback:** `git revert`.

**Failing test first.**
- `role-settings-popover.test.tsx` (from T9): no "Subtitle shown under member names".
- `src/components/roles/__tests__/RoleDefinitionDialog.test.tsx`: no select with the label "Role display mode".
- `src/app/(dashboard)/[chapterSlug]/slide-rules/__tests__/role-edit-no-display-mode.test.tsx`: the edit dialog has no display-mode field.
- `src/app/api/chapters/[chapterId]/role-definitions/[roleId]/__tests__/display-mode-ignored.test.ts`: PUT `{ displayMode: "BLANK" }` returns 200 and the stored `displayMode` is unchanged.
Expect FAIL: control still present.

**Verification.**
- (a) Tests; `diff_deck_zips.py` before and after on Kronos and the second test chapter shows no difference.
- (b) Role: Chapter Admin and Showrunner (LT login) open Assignments, the role dialog and Slide Rules: no subtitle control.
- (c) Confirm the read-only sentence is true for a role you test.

**MR boundary.** MR-L: removals, route ignore, read-only text.

---

### T11. One home: a slide's layout (J01, J04, K09, M, MR-M)

**Why.** A slide's layout can be set from Layouts "Apply Layout", from the Slide Manager picker, and from Settings "Presentation Layout Theme", and the Settings preset can outrank a custom layout (Finding 14, W2 section 6).

**Needs first.** T1.

**Check before building (staging).**
1. SQL: `SELECT "pptLayoutOption", count(*) FROM "Chapter" GROUP BY 1;` and the count of chapters with `activeMasterLayoutId` set, and of slides with `masterLayoutId` set. If every chapter is `CUSTOM`, the Settings card can go now. Otherwise it stays (section 3).
2. Verify the reported rule "a Settings preset outranks a custom layout" (`LayoutsEditor.tsx`, hypothesis): on a test chapter set a preset, apply a custom layout to one slide, generate, see which wins.
3. Try assigning a member-card layout to a plain title slide in the picker. Does the deck still build? (K09: the picker has no compatibility filter, hypothesis.)

**Current code.**
- Resolution order `chapter-layout-injection.ts:172-219`.
- Writers: `target-layout/route.ts:22-27,249-290` (scopes ALL, MEMBER_SLIDES, STATIC_SLIDES, CUSTOM) and `slide-definitions/[slideId]/route.ts:66-87`.
- Picker UI `slide-manager/page.tsx:1500-1580`.
- Settings card `src/components/settings/PptLayoutOptionCard.tsx:112`; route `ppt-layout-option/route.ts`; hook `usePptLayoutOption.ts`; used in `LayoutsEditor.tsx:183,291-298`.
- `isLayoutCompatible` is used only in `managed-layout-publication.ts` (W3 section 6).

**Change.**
- **Per-slide home = the Slide Manager picker** ("Change look"). **Chapter default home = Layouts "Use as chapter default"** (scope ALL). One shared server function `assignLayoutToSlides()` used by both the picker's PUT and Apply, so there is a single code path. Layouts "Apply" stays until Phase 3 J01 (decision 3).
- The picker lists only layouts that pass `isLayoutCompatible` for the slide's template. The PUT rejects an incompatible one with 422 and a plain message, so a mismatched layout can never reach generation.
- Settings card: if check 1 shows all chapters `CUSTOM`, remove `PptLayoutOptionCard` from the Settings page and make the Layouts page the only place that shows the active theme and layout (heading names the chapter, the layout in use and the save state, J08). Keep the column and the `ppt-layout-option` route (read by `chapter-layout-injection.ts`) until Phase 3.
- If a chapter is not `CUSTOM`: do not remove the card; list those chapters in the MR for Phase 3.
- **Rollback:** `git revert`. No data changes.

**Failing test first.**
- `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/__tests__/layout-compat.test.ts` (node): PUT `masterLayoutId` of a member-card layout onto a static title slide returns 422 and writes nothing; a compatible layout returns 200 and sets both `masterLayoutId` and `appliedLayoutSnapshot`.
- `src/app/(dashboard)/[chapterSlug]/slide-manager/__tests__/layout-picker-filter.test.tsx`: the picker lists only compatible layouts.
- `src/lib/ppt/__tests__/assign-layout-to-slides.test.ts`: Apply with scope MEMBER_SLIDES and the picker's single-slide call produce the same stored columns for the same slide (one code path).
Expect FAIL: 200 instead of 422.

**Verification.**
- (a) Tests; check 1 result; `diff_deck_zips.py` shows no change for a chapter whose layouts were already valid.
- (b) Role: Showrunner (LT login) changes one slide's layout in Slide Manager and sets the chapter default in Layouts; Chapter Admin does the same.
- (c) Try to give a title slide a member-card layout: it is not offered. Settings no longer shows a layout card (if all chapters are Custom).

**MR boundary.** MR-M: shared function, picker filter, route guard, optional Settings card removal.

---

### T12. One approval gate (C02, H01, M, MR-N)

**Why.** Three things must agree: who can see the page, who sees the Approve button, and who the server lets approve (Finding 12). The owner decided that several roles may approve, that approving your own profile is allowed but logged and labelled, and that two people must not act on the same profile.

**Needs first.** H01 merged (same route file).

**Check before building (staging).**
1. As the admin, tick Showrunner in "Profile review authority" (`/roles` page). Log in as the Showrunner (LT login): can you reach Profile Reviews? Is there an Approve button? Does the server accept an approve (it should, by policy)? (Expected: no page access, no button, server accepts.)
2. Open the same pending profile in two browsers and press Approve in both: confirm both succeed or one gives "not found or already reviewed" (hypothesis: both can pass the first check).
3. Approve a test profile of a member who is also the logged-in approver: confirm nothing is recorded about it.

**Current code.**
- Button: `SubmissionReview.tsx:176-179` and the message at `374`.
- Policy: `src/lib/authorization/profile-review-policy.ts`; grant at `chapter-action.ts:641-665`.
- Routes: list `profile-submissions/route.ts` (`member.read`), detail GET `[id]/route.ts:20-25`, PUT `79-116` and the approve transaction `151-200` (the update at `180-187` is by id only).
- Settings card `src/components/roles/ProfileReviewPermissionCard.tsx:54-58`.
- Preset pages `role-page-options.ts:41`.

**Change.**
- New `src/lib/authorization/profile-review-access.ts`: `getProfileReviewAccess(session, chapterId)` returns `{ canReview, reason, approverRoles }` using `authorizeChapterAction(..., "profile.review.approve")` and the policy. `reason` is plain text that names the real policy ("Approving needs the Vice President or Chapter Admin role. Your chapter has not enabled Showrunner.").
- Both GET responses (list and detail) include `access`.
- `SubmissionReview.tsx` and the list page use `access.canReview` and `access.reason` instead of session designations.
- PUT: replace the read-then-update with a guarded update inside the transaction: `updateMany({ where: { id, status: "PENDING" }, data })`; if count is 0, return 409 `{ error, status, decidedBy: { name }, decidedAt }`. The screen shows "Already approved by Priya at 10:42" and moves to the next pending item.
- Self-approval: when `submission.memberProfile.memberId === actor.memberId`, store `reviewedOwnProfile = true` (new additive column on `ProfileSubmission`, DOWN comment) and write a structured log line. The detail and the list label it "Approved by the member's own login". (The wider audit log is B08, Phase 4.)
- Showrunner preset gains `/profile-reviews` (and T13 adds `/assignments`). A Showrunner who is not an approver can open the page and sees the list as view-only with the real reason.
- Rename the card to "Who can approve member profiles" and add a one-line summary of the current choice ("Chapter Admin always. Vice President: yes. Showrunner: no.").
- Data: add `/profile-reviews` to existing Showrunner logins' `allowedPages` when that list is not empty (script shared with T13).
- **Rollback:** `git revert`; the extra column can stay.

**Failing test first.**
- `src/app/api/chapters/[chapterId]/profile-submissions/[id]/__tests__/access-and-race.test.ts`: (1) policy `["showrunner"]`: Showrunner PUT gets 200 and GET returns `canReview: true`; (2) policy `["vp"]`: Showrunner PUT gets 403 and GET returns `canReview: false` with a reason containing "Vice President"; (3) two concurrent approves: one 200, one 409 with `decidedBy`; (4) approving your own profile sets `reviewedOwnProfile` true.
- `profile-submissions/[id]/__tests__/route.postgres.test.ts` (local): the race against a real database.
- `SubmissionReview.test.tsx`: Approve shows when `access.canReview` is true even if the session has no VP designation, and is hidden with the reason text otherwise.
Expect FAIL: `canReview` undefined / both 200.

**Verification.**
- (a) Tests; staging log lines for a self-approval; SQL shows `reviewedOwnProfile`.
- (b) Roles: Showrunner with the box ticked (can approve, sees the button), Showrunner with it unticked (sees the reason, no button, server 403), VP (can), Chapter Admin (can), Chapter Admin approving a profile of their own member row (allowed, labelled). Two approvers at once: second sees the named result.
- (c) Read the on-screen words for each case. They must name the real rule.

**MR boundary.** MR-N: access helper, route changes, column, screens, card rename.

---

### T13. Showrunner permission model (C01, C02, M, MR-O)

**Why.** The owner's words (W4): for presentation work the Showrunner has the same permissions as the Chapter Admin. Today a Showrunner has four capabilities and gets "Forbidden" on role holders and slide linking.

**Needs first.** Nothing to build. Owner confirmation (section 3) before merging to `main`.

**Check before building (staging).** As the Showrunner (LT login), try each row of the table below and record the result. Expect "Forbidden" on the rows marked "changes".

**Current code.** Finding 10 and 11. The `roles.manage` call sites:
- `src/app/api/chapters/[chapterId]/designations/route.ts:91,229`
- `.../role-definitions/route.ts:20`, `[roleId]/route.ts:20,30`, `[roleId]/slide-mappings/route.ts:20`, `reorder/route.ts:8`, `seed-missing/route.ts:6`
- `src/lib/ppt/role-slide-links-route.ts:10`; `src/lib/ppt/role-slide-mapping-service.ts:18`; `src/lib/roles/role-definition-mutations.ts:29`
- `src/app/api/ppt/preview-slide/[slideKey]/route.ts:355-375`
- **Not changed:** `.../lt-users/route.ts:16,110`, `lt-users/[userId]/route.ts:16,76,226`, `.../reset-password/route.ts:16` (Give login, Roles & Logins).
Module gate `chapter-module-action.ts:9`.

**What changes, exactly**

| Action | Capability used | Showrunner before | Showrunner after |
|---|---|---|---|
| Slide Manager: add, edit, reorder, copy, delete, switch on or off | `ppt.edit` | allowed | allowed (no change) |
| Generate and download decks | `ppt.generate`, `ppt.read` | allowed | allowed (no change) |
| Layouts and Themes (create, edit, switch) | `ppt.edit` | allowed | allowed (no change) |
| Seating (edit, publish, import) | `seating.edit` | allowed | allowed (no change) |
| Save role holders, including weekly, monthly and tenure roles ("term changes") | `roles.manage` | forbidden | allowed (changes) |
| Create, edit, deactivate and reorder role definitions; add missing default roles | `roles.manage` | forbidden | allowed (changes, to confirm) |
| Link a role to slides, pick roles on slides, bulk link, undo | `roles.manage` + `ppt.edit` | forbidden | allowed (changes) |
| Slide Rules page role edits | `roles.manage` | forbidden | allowed (changes) |
| Give login, Roles & Logins, reset passwords | `roles.manage` | forbidden | forbidden (no change; open in W4) |
| Approve profiles | `profile.review.approve` | only if the admin ticks Showrunner | same (no change; T12) |
| Add, remove or merge members | `chapter.manage` | forbidden | forbidden (no change) |
| Billing | `billing.manage` | forbidden | forbidden (no change) |
| Settings page | `settings.manage` | forbidden | forbidden (no change; the settings that matter move to Layouts in T9) |

**Change.**
- Add the capability `assignments.manage` to `CHAPTER_ACTIONS` (`chapter-action.ts:6-32`). Admins get it automatically (`ADMIN_CAPABILITIES`, line 138). Add it to `SHOWRUNNER_CAPABILITIES` (94-99). Add it to the module-gated set in `chapter-module-action.ts:9` so the Presentation module is required.
- Switch the call sites above from `roles.manage` to `assignments.manage` (including the `actor.capabilities.includes(...)` checks in the three `src/lib` files). In `preview-slide`, keep the "authorization changed" revision comparison.
- Page access: add `/assignments` and `/profile-reviews` to `ROLE_PAGE_PRESETS.showrunner` (`role-page-options.ts:41`). New script `scripts/ppt/add-showrunner-pages.ts` (dry-run default, `--apply`) adds both to existing Leadership Team logins that have a non-empty `allowedPages` and either `/showrunner` in the list or the Showrunner designation. An empty list already means "all pages" and is left alone. Run on staging, then production.
- Every holder change keeps its `updatedBy` stamp (already written). Add one structured log line per designation change by a non-admin, so a Showrunner giving someone the VP role leaves a trace until B08.
- **Rollback:** `git revert` (code). The script prints the logins it changed, and `--revert <file>` removes exactly those two pages again. Capability names are only strings, so nothing else is stored.

**Failing test first.**
- `src/lib/authorization/__tests__/showrunner-assignments.test.ts` (mocked Prisma, like the existing authorization tests): an LT member with the Showrunner designation has `assignments.manage`; an LT member with only the VP designation does not; a Chapter Admin does; none of them gains `roles.manage`, `chapter.manage` or `billing.manage`.
- `src/app/api/chapters/[chapterId]/designations/__tests__/showrunner.postgres.test.ts` (local, modelled on `slide-definitions/__tests__/authorization.postgres.test.ts`): Showrunner POST and DELETE succeed; `lt-users` POST returns 403; `members/[id]` DELETE returns 403.
- `src/components/roles/__tests__/role-page-options.test.ts`: the showrunner preset contains `/assignments` and `/profile-reviews`.
- `tests/unit/` or `src/lib/ppt/__tests__/role-slide-link-auth.test.ts`: `assertActor` accepts an actor with `assignments.manage` and `ppt.edit` and rejects one with only `ppt.edit`.
Expect FAIL: "Forbidden" for the Showrunner.

**Verification.**
- (a) Tests; the staging run of the matrix above with HTTP status per row; script dry-run output.
- (b) Role: Showrunner (LT login) on staging does every "allowed" row end to end (assign a holder, change a tenure holder, link a slide, pick a role on a slide, edit a layout, switch a theme, edit seating, generate) and gets a plain refusal on Give login, member merge and billing. Repeat as Chapter Admin to confirm nothing regressed. VP (LT login): still refused on all "changes" rows.
- (c) Walk the Showrunner's sidebar: Assignments and Profile Reviews appear; Roles & Logins and Billing do not.

**MR boundary.** MR-O: capability, call-site switch, presets, script, tests. **Do not merge `next` to `main` with this until the owner confirms (section 3).**

---

### T14. Central Global and India stats with a chapter override (N03, N04, L, MR-P then MR-Q)

**Why.** Every chapter retypes the same Global and India figures weekly. The owner decided they are entered once centrally, and a chapter can override them. The stat slides have empty defaults and the editor cannot set icons (Finding 17).

**Needs first.** T8 (Saved or Failed status component). MR-P can start at once.

**Check before building (staging).**
1. SQL: for `slide_28_global_stats` and `slide_29_india_stats` in every chapter, show `config->'stats'`. Do the stored rows have `icon` keys? (W6 says UI-entered rows have none; hypothesis.)
2. Generate Kronos and look at slides 28 and 29: icons present or not, to know today's look.
3. Ask the owner's team for the current official Global and India numbers (non-blocking: Kronos's saved values are the default seed, decision 6).

**Current code.**
- Slides `ppt-service/meeting_config.py:673-698`; renderer `ppt-service/templates_content.py:285-338` (icon drawn only when `icon` is set); catalog `src/lib/ppt-slides.ts:115-116`.
- Editor `slide-manager/fields/StatListField.tsx` (default max 6 at line 28; spec says 5); opened from `SlideContentPanel.tsx`.
- Config merge `src/lib/ppt/build-chapter-generated-slides.ts:97-146`.
- Platform settings model `PlatformSettings` (`prisma/schema.prisma`, singleton); admin page `src/app/admin/global-settings/page.tsx`; platform actions in `chapter-action.ts:59-92`.

**Change.**
- **MR-P (data and admin screen).** Migration: add `PlatformSettings.deckStats Json?` (additive, DOWN comment). New platform action `deck-stats.manage` for Super Admin (`SUPER_ADMIN_PLATFORM_ACTIONS`). New API `GET/PUT /api/admin/deck-stats`. New card on the admin Global Settings page: two lists (Global, India) with title, up to 5 rows of value, label and an icon picked from a fixed list `src/lib/ppt/stat-icons.ts` (the 15 names in `ppt-service/static/assets/icons/`), Saved or Failed status and Undo.
- **MR-Q (use and chapter override).**
  - `applyGeneratedSlideDefinitionConfig` (`build-chapter-generated-slides.ts:97`) and `buildChapterGeneratedSlides`: load `PlatformSettings.deckStats`; for the two slide keys, start from the platform title and stats; apply the chapter's `config.stats` and `config.title` **only when `config.statsOverride === true`**. A chapter without the flag ignores any old `stats` in its config.
  - Data migration script `scripts/ppt/mark-stats-overrides.ts` (dry-run default, `--apply`, backup into `SlideOrderMigrationBackup`-style payload): for every chapter slide with non-empty `config.stats`, set `statsOverride: true`. On day one, platform values are empty, so every deck stays identical.
  - Editor: `StatListField` gets an icon select (same list), a source hint ("Using platform values, updated 3 Oct" or "This chapter's own values"), a "Use platform values" button (clears the override, with Undo), field checks (no blank value or label, at most 5 rows), and Saved or Failed status from `StatusList` (T8). Saves register in the pending-saves store so Generate waits for them.
  - Readiness check 4 (T7) reads the same resolve function.
- **Rollback:** `git revert`; clear `deckStats`; `--restore` the script's backup. Chapters keep their own stats throughout.

**Failing test first.**
- `src/lib/ppt/__tests__/central-stats.test.ts` (node): no override uses platform values; `statsOverride: true` uses the chapter's rows; a stale `config.stats` with no flag is ignored; icons survive; empty platform values and no override produce an empty list (and the readiness check flags it).
- `tests/unit/stat-icons.test.mjs`: the list in `stat-icons.ts` equals the `*_icon.png` files in `ppt-service/static/assets/icons/`.
- `src/app/api/admin/deck-stats/__tests__/route.test.ts`: Chapter Admin gets 403; Super Admin PUT with 6 rows gets 400.
- `slide-manager/fields/__tests__/StatListField.test.tsx` (add): shows the icon select; "Use platform values" removes the override flag.
Expect FAIL on missing module.

**Verification.**
- (a) Tests; the dry-run list of chapters that become overrides; deck comparison shows no change before platform values are entered; after entering values, a chapter without override shows them with icons.
- (b) Roles: Super Admin enters the figures. Chapter Admin of the second test chapter sees them on its deck and cannot edit the central values. Showrunner (LT login) of Kronos edits one figure as an override and sees "Saved"; "Use platform values" brings back the central figure.
- (c) Open slides 28 and 29 in the generated deck: right numbers, icons drawn, text fits (no truncation).

**MR boundary.** MR-P: migration, admin API and card. MR-Q: resolve logic, script, editor.

---

## 7. Prior behaviour that must still hold after each MR

Run these checks on staging before merging `next` to `main`:
- One corrupt slide still gives a full deck with a warning (Phase 1 N01).
- Slide numbers on Slide Manager still match the deck (`Chapter.lastDeckNumbering`, K01).
- The R&T lock cutoff is still used when a lock exists (`cutoff.ts:67-94`; F01).
- The Champions page-cap warning still shows (T6 keeps its code).
- Weekly and R&T keep their timers in every order (M08).
- Decks for Kronos and the second test chapter are unchanged by T2, T3, T9 (no-conflict chapters), T10 and T11 (`diff_deck_zips.py`).

## 8. Trap files (shared by several tasks)

| File | Tasks | Why it is a trap | What to do |
|---|---|---|---|
| `src/app/api/ppt/auto-generate/route.ts` | T3, T4, T6 | One long POST; edits in different places still conflict | Strict serial order T3, T4, T6 |
| `src/components/ppt/GenerateDeckPanel.tsx` | T3, T5 | T3 trims it, T5 deletes it | T3 first; T5 rebases |
| `src/app/(dashboard)/[chapterSlug]/showrunner/page.tsx` | T5, T7 | Both place cards on it | Agree the slot for readiness in T5 |
| `src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx` | T3, T5, T8, T11 | 1,600 lines, many handlers | Small MRs, merge quickly |
| `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx`, `RoleDefinitionDialog.tsx`, `slide-rules/page.tsx` | T9, T10, T13 | Same three screens | T9 then T10; T13 does not edit them |
| `src/lib/authorization/chapter-action.ts` | T12, T13 | Central guard | T13 adds one capability; T12 only reads |
| `prisma/schema.prisma` and migrations | T2, T4, T12, T14 | Each adds a table or column; folder timestamps must be unique and ordered | Rebase before generating a migration |
| `ppt-service/ppt_jobs/models.py`, `store.py`, `src/lib/ppt/jobs/types.ts` | T6 and N01 | Same warning contract | Read the N01 MR first |
| `docker-compose.prod.yml`, `docker-compose.yml`, `.env.example` | T4 | Deploy config | Change only the two retention numbers |

## 9. Release order and rollback summary

1. Merge to `next` (staging) in the order of section 2. Verify each task on staging with all three parts.
2. Data scripts are run by hand and are idempotent: T2 `retire-saved-decks`, T13 `add-showrunner-pages`, T14 `mark-stats-overrides`. Run on staging, check, then on production at the same time as the matching `main` release. Each writes a backup first.
3. Code rollback is `git revert <merge sha>` per MR. Data rollback is each script's `--restore`. The only destructive step is MR-C2, and it waits a full release.
4. Merge `next` to `main` only when the Phase 2 exit rule holds. Hold T13 until the owner confirms the Showrunner reading.

## Appendix A. Staging check for saved decks (T2), read-only

Run with the access you are given for staging. Do not write. Repeat on production before its deploy.

```sql
-- 1. Which chapters have saved decks, and is one the default?
SELECT c.slug, s.name, s."deckType", s."isDefault",
       jsonb_array_length(s."orderedSlideDefinitionIds") AS saved_slides,
       s."createdAt"::date AS created, s."updatedAt"::date AS updated
FROM "PptSequence" s JOIN "Chapter" c ON c.id = s."chapterId"
ORDER BY c.slug, s."isDefault" DESC, s."updatedAt" DESC;

-- 2. For each default deck: how many enabled slides would it drop, and how many would it add?
SELECT c.slug,
       count(*) FILTER (WHERE d."isEnabled" AND NOT d."isArchived"
                        AND NOT (s."orderedSlideDefinitionIds" ? d.id)
                        AND d."createdAt" <= s."updatedAt")            AS enabled_but_dropped,
       count(*) FILTER (WHERE d."isEnabled" AND NOT d."isArchived"
                        AND NOT (s."orderedSlideDefinitionIds" ? d.id)
                        AND d."createdAt" >  s."updatedAt")            AS enabled_and_added_later
FROM "PptSequence" s
JOIN "Chapter" c ON c.id = s."chapterId"
JOIN "SlideDefinition" d ON d."chapterId" = s."chapterId"
WHERE s."isDefault"
GROUP BY c.slug;

-- 3. What did each chapter really build last? (compare with the two candidate lists from the dry-run)
SELECT c.slug, c."lastDeckNumbering"->>'generatedAt' AS last_built,
       jsonb_array_length(c."lastDeckNumbering"->'slideKeys') AS slides
FROM "Chapter" c WHERE c."lastDeckNumbering" IS NOT NULL;
```

The `?` operator in query 2 is Postgres jsonb "contains this string". If your SQL client treats `?` as a placeholder, use `jsonb_exists(s."orderedSlideDefinitionIds", d.id)` instead. Slide Manager rows hold the slide id as a string in the array, so this matches ids, not slide keys.

## Appendix B. Test commands

| Kind | Command |
|---|---|
| Vitest, one file | `npx vitest run <path>` (jsdom is the default; put `// @vitest-environment node` on the first line of server or pure tests) |
| All Vitest | `npm run test:unit` |
| `tests/unit/*.test.mjs` | `npm run test:node` |
| Python | `cd ppt-service && python -m pytest tests/<file> -x -q` |
| Postgres tests | `docker compose up -d db`, then `PPT_LIVE_GUARD_TEST_DATABASE_URL=<url> npx vitest run <file>.postgres.test.ts` (skipped otherwise; not run in CI) |
| Whole gate | `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build` |
