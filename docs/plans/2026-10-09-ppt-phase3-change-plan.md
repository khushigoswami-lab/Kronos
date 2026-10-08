# Phase 3: The Slide Master — Developer Change Plan

> **For the developer:** build this task by task, after Phases 1 and 2. Use `superpowers:executing-plans` (or `superpowers:subagent-driven-development`) with `superpowers:test-driven-development`, `superpowers:using-git-worktrees` and `superpowers:verification-before-completion`. UI tasks also use `frontend-design:frontend-design` and `ui-ux-pro-max`.
>
> **Plan date:** 9 Oct 2026. **Code read at:** `gitlab/next` `1abb6598` (fetched 8 Oct). Line numbers below are from that commit. The UX files (W1–W5) were written against `5d8a794a`, so a few of their claims are corrected here. Anything I could not confirm in code is marked **(hypothesis)**.
>
> **Built from:** [2026-10-08-delivery-roadmap.md](2026-10-08-delivery-roadmap.md) (Phase 3), [2026-10-07-consolidated-task-list.md](2026-10-07-consolidated-task-list.md), UX workflows [W1](../ux/workflows/W1-theme-setup.md), [W2](../ux/workflows/W2-layouts.md), [W3](../ux/workflows/W3-slide-manager.md), [W5](../ux/workflows/W5-seating-and-slot-order.md) (sections 7, 10, 11), the owner's slide-master decisions (memory `project_slide_master_direction`), `docs/architecture/*`, `docs/decisions/multi-person-layout-tuning.md`, `docs/DEPLOYMENT.md`, `docs/AGENT_EXECUTION_GUIDE.md`.

**Goal:** layouts work like PowerPoint slide masters. Editing a layout reaches every slide that uses it. An admin sets up a new theme with no code.

**Architecture:** every slide holds a live link to a layout (no frozen copy). Grouping (single or multi), the fields under photos, and the photo sizes live in data: chapter settings, layout documents and theme settings. The Node side builds slide data and resolves layouts. The Python ppt-service draws. Themes become drafts that go live only through "Use this theme".

**Tech stack:** Next.js 16, React 19, Prisma 5 (Postgres), Zod, Vitest, node:test, Flask + python-pptx, pytest.

**Exit test:** an admin sets up a new theme (the **LT21 rehearsal**) and generates a correct deck with no code change. This is task X1 at the end.

---

## 1. Ordered checklist

Milestones are written M1 to M5 (no leading zero). Task IDs such as M01 to M05 are the Weekly and R&T tasks from the task list. They are different things.

Sizes: **S** = under 1 day, **M** = 1–3 days, **L** = 4–8 days. One developer, one task at a time, top to bottom, is a valid order. Section 2 shows what can run in parallel.

### M0. Before anything

- [ ] **P3-00** Baselines, staging checks, deck-diff and geometry tools (M)

### M1. Migration done (existing slides and member settings are on live layout links)

- [ ] **J01** Live layout links, migration, retire Apply / targets / fixed field sets / per-role subtitle (L, 4 MRs)

### M2. Layouts live

- [ ] **J04** Layout library and naming (M)
- [ ] **J01-S** Explicit Save with affected-slide count, persistent Undo, history (L)
- [ ] **J05** Single vs multi, chapter-wide (L)
- [ ] **J06** Fields under photos (M)
- [ ] **L01–L03** Fixed positions and sizes for 1–8 members, from theme data (L)
- [ ] **W2-PREVIEW** Real-data preview in the Layouts page (M)
- [ ] **J07** Video layouts clear of header and footer (S/M)
- [ ] **L07** Champions of the Month (S)
- [ ] **L08** Even distribution across slides (S)
- [ ] **L09** Clubs and Recognition (M)
- [ ] **L10** Sorting: A–Z, Z–A, custom (M)
- [ ] **M01** Weekly and R&T layouts and timers (M)
- [ ] **M02–M04** Weekly/R&T media (M)

### M3. Themes

- [ ] **J02/J03/J08** Theme drafts, "Use this theme", Themes screen (L, 4 MRs)
- [ ] **J09** LT20 look rules in theme data, admin "More options" (L)
- [ ] **J13** One public logo per theme (M)
- [ ] **M05** Status border thickness and optional colours (M)
- [ ] **J10** Default slides and layouts for every chapter (M) — **needs owner approval of the inventory**

### M4. Slide Manager

- [ ] **K04** Slide copies follow the original (L)
- [ ] **K05/K06** One editor for every non-copy slide (L)
- [ ] **K10** Welcome photo (S)
- [ ] **K11** Sections migration (M) — **needs the owner to name the reference deck**

### M5. Seating and extras

- [ ] **W5-A** Effective seating: auto-append unseated, drop departed (M)
- [ ] **W5-B** Publish separate from Generate: status, Undo, history (M)
- [ ] **W5-C** Extras on Seating, calculated spacing (M07) (L)
- [ ] **W5-D** Weekly and R&T order list (M)
- [ ] **I03** Remove the unused Power team marker (S)

### Exit

- [ ] **X1** LT21 rehearsal (M)

**Task count: 30.**

### Milestone gates

| Milestone | Done when |
|---|---|
| **M1** | Staging and production chapters run with `liveLayouts` on. A deck built before and after the migration has zero differing slides. The unresolved screen lists every leftover. Rollback was rehearsed on staging. |
| **M2** | An admin changes a layout field, presses Save, sees "live on N slides", generates, and only those slides change. Undo restores. Member slides 1–8 use fixed sizes from theme data. |
| **M3** | A theme edit is a draft. Only "Use this theme" changes the live deck and the public logo. Theme A is byte-identical. |
| **M4** | Copies follow originals. Every non-copy slide has one editor. Welcome has a photo. Sections are merged and recoverable. |
| **M5** | Unseated active members appear in Weekly and R&T. Publish has status and Undo. Extras sit on Seating with calculated spacing. |

---

## 2. What can run in parallel

The hot files (section 11) cause most merge conflicts. Plan lanes around them.

| Lane | Work | Can start | Shares a hot file with |
|---|---|---|---|
| **A. Layout core** | P3-00 → J01 → J04 → J01-S → J05 → J06 → W2-PREVIEW | now | `chapter-layout-injection.ts`, `LayoutsEditor.tsx`, `master-layout.ts` |
| **B. Renderer (Python)** | L01–L03, J07, M01, M02–M04 | after P3-00 tools | `templates_weekly.py`, `reference_member_cards.py` |
| **C. Themes** | J02/J03/J08 → J13 → J09 → M05 | after P3-00 | `ThemeTab.tsx` (and `LayoutsEditor.tsx`, which lane A also edits) |
| **D. Slide Manager** | K04, K10, K11, then K05/K06 | K04/K10/K11 after J01 MR-A; K05/K06 after J04 | `slide-manager/page.tsx`, `slide-definitions/*` routes |
| **E. Seating** | W5-A, W5-B, I03, then W5-C → W5-D | now | `rules-based.ts` (shared with L08–L10) |
| **F. Rule slides (Node)** | L07, L08, L09, L10 backend | now | `rules-based.ts`, `champion-pages.mjs` |

Rules for parallel work:

1. Lanes A and C both edit `src/app/layouts/`. Put Themes work in new files (`ThemesScreen.tsx`, `ThemeCard.tsx`) and keep edits to `LayoutsEditor.tsx` to a few lines. Merge lane A's J01 MR-D first.
2. `src/lib/ppt/generators/rules-based.ts` is edited by L08, L09, L10, M05, W5-A, W5-C and W5-D. Merge in this order: L08, L09, L10, M05, W5-A, W5-C, W5-D. Rebase the rest after each merge.
3. Any change to how many slides a role makes must change four places together: `generators/designation-core.mjs`, `designation-slide-count.mjs`, `slide-numbering.ts` and `slide-health` (plus a parity test). Never change one alone.
4. Do not start J10 until J04, J05 and J06 are merged **and** the owner approved the inventory.
5. K05/K06 and L10's editor control are one UI. Build L10's backend in M2, its control inside K05/K06.

---

## 3. Real blockers (owner questions)

A blocker stops a task from finishing. Work on the rest continues.

| # | Question | Blocks | What the developer does meanwhile |
|---|---|---|---|
| **B1** | **Starter inventory (J10):** which slides, layouts and field mix does every new chapter get? Proposal in J10. | J10 only | Build the inventory module and the report. Do not freeze the list. |
| **B2** | **K11:** which deck is "the most recent good deck"? | K11 apply (dry run can use `Chapter.lastDeckNumbering`) | Build the planner and dry-run. |
| **B3** | **W1 logo fallback:** what do public pages show when a theme has no usable public logo? Proposal: the chapter name as plain text, plus a warning in the Themes status line. | J13 final behaviour | Build with the proposal behind one constant. |
| **B4** | **W1 border range** (M05): checked against rendering by the developer, then confirmed. Proposal: 1–20 pt with a warning above 10% of the photo's short side. | M05 limits | Run the measurement in M05, bring the numbers. |
| **B5** | **W1 title rules (J09):** is a minimum title size and a title-contrast check required, or warnings only? Proposal: warnings only. | J09 validation | Ship warnings. |
| **B6** | **W5 first-run seating order:** the rule for the prepared order when nothing is published. Proposal: fixed seats first, then active members by joining date, then A–Z by exact name. | W5-A | Ship the proposal behind one function. |
| **B7** | **W5 Showrunner seats:** does the chart's "Showrunner seat" setting have its own purpose? | Nothing in this phase. Keep the column. | Show the designation from Assignments. |
| **B8** | **Showrunner permissions (W4 reading):** "same permissions as the Chapter Admin for presentation work" (owner's words, interpretation to confirm). K06 lets the Showrunner pick a role on a slide. | K06 sign-off | Gate on `ppt.edit`, which the Showrunner already holds. |
| **B9** | **Combined detail row (J06):** with Name plus three optional fields (Role, Category, Company), the fixed LT20 card has only three caption rows. Proposal: Role and Category share the middle row as "Role · Category"; Company keeps the last row. | J06 sign-off | Build the proposal. |
| **B10** | **J05 scope:** chapter-wide grouping applies to roles linked to `single_person` or `multi_person`. Sponsor cards, presenter cards, sponsor video sequences and rule-based champions stay as they are. Confirm. | J05 sign-off | Build as proposed. |

Prerequisites from earlier phases (not owner questions):

| Needs | From | Why |
|---|---|---|
| **N01** one bad slide never stops the deck | Phase 1 | A broken layout link must warn, not fail. J01 depends on it. |
| **K09** saved decks removed; generation reads Slide Manager order | Phase 2 | Baseline decks and the migration check use that order. |
| **F07 / F08** sponsor import, PALMS upload | Phase 1 | L09 and L07 can only be verified with correct data. |
| **I02 (basic)** hand-added members survive the BNI fetch | Phase 1 | W5-A. |
| **Staging check:** any chapter with a saved deck set as default | Phase 2 | Recorded in P3-00. |

---

## 4. Shared conventions (every task)

### 4.1 Check-before-building on staging

Many items were touched between 1 and 6 Oct. For each task, run its "Check on staging" first. If the item already works, record the evidence in the MR and close the task. Do not rebuild it.

- Staging is the `next` environment (staging.letsdoitsmartly.com after the swap; the swap is in progress on 8 Oct, so confirm the hostname). It holds a scrubbed copy of production.
- Checks are **read-only**: the app UI as a role user, `GET` API calls, or read-only SQL through the staging DB console in `docs/DEPLOYMENT.md` (`dc exec db psql …`). Never leave containers, volumes or backups on staging. Do scratch work on your own PC with `docker run --rm`.
- Write SQL with quoted camelCase names, for example `"SlideDefinition"."masterLayoutId"`.

### 4.2 Gates before every commit

From `docs/AGENT_EXECUTION_GUIDE.md` §3, plus this phase's extras:

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run test:node && npm run build
cd ppt-service && python -m pytest tests/ -x -q     # any MR that touches ppt-service/ or payloads sent to it
npx prisma validate && npx prisma format             # any MR that touches prisma/schema.prisma
```

Where tests live:

| Kind | Path | Run |
|---|---|---|
| Vitest (jsdom) | `src/**/__tests__/*.test.ts(x)` | `npm run test:unit` |
| Postgres tests | `*.pg.test.ts` / `*.postgres.test.ts` next to the code (pattern: `role-slide-mapping-service.pg.test.ts`) | `npm run test:unit` with the local DB up (`docker compose up -d db`) |
| Pure `.mjs` logic | `tests/unit/*.test.mjs` | `npm run test:node` |
| Python | `ppt-service/tests/test_*.py` | `cd ppt-service && python -m pytest tests/<file> -x -q` |
| Browser | `tests/*.spec.ts` (Playwright) | `npx playwright test <file> --project=chromium` |

### 4.3 Theme A gate (byte-identical)

Theme A is the LEGACY (LT19) look. Every MR that touches `ppt-service/` or the payload sent to it must keep this green:

`ppt-service/tests/test_theme_runtime.py::test_legacy_mode_is_byte_identical_to_no_chapter_theme` (lines 336–340; the golden build is `_build` around line 303).

On staging, also run the deck diff (P3-00) between a Theme A deck from before the MR and after. The expected result is **zero differing slides** unless the task says otherwise.

**Intentional output changes in Phase 3** (tell the owner in the release note):

1. M07 spacing of Power Slots and Fastest Finger First (new formula).
2. L08 even page sizes for champions when a category has more than 8 winners.
3. J05 grouping for roles whose old setting differs from the chapter-wide one (the migration report lists them).

### 4.4 Safe migrations (from `docs/DEPLOYMENT.md`, "Safe Database Migrations")

- Expand, then contract. Every Prisma change in this phase is **additive**: new tables, new nullable columns, new JSON keys. Nothing is dropped or renamed.
- No `NOT NULL` without a default. Backfill with a script after deploy, not inside the SQL.
- The deploy script writes `backups/pre-migrate-*.sql` first. Check it exists on the VM before you call the deploy good.
- Put the DOWN SQL in a comment block at the top of every migration (repo style). Create files with `npx prisma migrate dev --create-only`.
- Column drops (`appliedLayoutSnapshot`, old per-role columns, `SeatingPowerTeamMember`) are a separate **contract** MR, at least one release and two weeks after M2 is stable. They are listed in section 12 and are **not** part of this plan.
- Data migrations are scripts under `scripts/ppt/` with `--dry-run`, `--apply`, `--rollback <batchId>`. They write a `LayoutMigrationBatch` (J01) so every change is recoverable.

### 4.5 One MR per concern

Branch `feat/p3-<topic>`, worktree `.worktrees/p3-<topic>/`, MR to `next`. Conventional commits. A merge to `next` deploys to staging. Never push to `main` from this plan; the release to production is a separate step by the owner's process. Do not use `--no-verify`.

### 4.6 Three-part verification (a task passes only when all three are done)

- **(a) Technical evidence:** test output, logs, database state, and a **rendered deck**. For deck changes, run the geometry checks from `ppt-service/tests/deck_geometry.py` (built in P3-00) on the generated `.pptx`: photo and text boxes inside the slide, outside the theme's keep-out areas, at least 0.10 in between text blocks, and photo sizes equal to the fixed table for the member count.
- **(b) Real-role test on staging.** Name the role in the MR: **Chapter Admin** (Kronos staging login), **Showrunner** (an LT member with the Showrunner designation), **VP** or another leadership member (read-only checks), **Super Admin**, or a plain **member** (public and profile pages). The owner's team does this as fresh eyes. The developer does not self-certify.
- **(c) Developer's own walkthrough on staging**, with the generated deck opened in PowerPoint on your own PC (the dev host has no licence, so live slideshow checks are done on your PC).

Each task below says which roles to use and what to look for. Attach the three parts to the MR description under the headings (a), (b), (c).

### 4.7 Rhythm inside every task (TDD)

1. Check on staging first (4.1). Record the evidence.
2. Write the failing test named in the task. Run it. Confirm it fails for the stated reason (quote the message in the commit body).
3. Write the smallest change that passes. Run the test.
4. Run the full gates (4.2) and the Theme A gate (4.3).
5. Commit (conventional message, ends with the `Co-Authored-By` trailer from the repo guide). Push, open the MR to `next`, wait for the pipeline.
6. After the staging deploy, do the three-part verification (4.6). Only then close the task.

Tests that already pass today are **characterisation tests**. Commit them first, as proof that the item was already done.

---

## 5. M0 and M1 tasks

### P3-00. Baselines, staging checks, deck-diff and geometry tools

**Why.** This phase changes how every slide finds its layout. Without a before-picture we cannot prove "Theme A byte-identical" or "the migration changed no slide". We also need two small tools that every later task uses.

**Check on staging (read-only). Record the answers in the MR description as a table.**

1. Frozen copies versus live links, per chapter:
   ```sql
   SELECT sd."chapterId",
          count(*) FILTER (WHERE sd."masterLayoutId" IS NOT NULL)                         AS linked,
          count(*) FILTER (WHERE sd."appliedLayoutSnapshot" IS NOT NULL)                  AS frozen,
          count(*) FILTER (WHERE sd."appliedLayoutSnapshot" IS NOT NULL
                             AND ml.document = sd."appliedLayoutSnapshot")                AS frozen_same_as_layout,
          count(*) FILTER (WHERE sd."appliedLayoutSnapshot" IS NOT NULL
                             AND ml.document IS DISTINCT FROM sd."appliedLayoutSnapshot") AS frozen_diverged
   FROM "SlideDefinition" sd LEFT JOIN "MasterLayout" ml ON ml.id = sd."masterLayoutId"
   WHERE NOT sd."isArchived" GROUP BY 1;
   ```
2. Chapters not on the `CUSTOM` layout option: `SELECT slug, "pptLayoutOption" FROM "Chapter" WHERE "pptLayoutOption" <> 'CUSTOM';` They still use a built-in preset chrome. J02 retires the Settings card, so they need a plan.
3. Saved decks (the Phase 2 check): `SELECT "chapterId", name, "isDefault", jsonb_array_length("orderedSlideDefinitionIds") FROM "PptSequence";`
4. Odd layout names: `SELECT "chapterId", name FROM "MasterLayout" WHERE name ~ '^(Recovered|Default)';` Also list names that start `Starter:` and `BNI —`. Current code makes `Starter: …` (`src/lib/ppt/layout-defaults.ts:257`) and `BNI — …` (`src/lib/ppt/managed-starter-layouts.ts:58`). W2's claim that only `Starter:` exists is **(hypothesis)**.
5. Role settings in use: `SELECT "displayMode","maxPerSlide",count(*) FROM "RoleDefinition" WHERE "isActive" GROUP BY 1,2;` and `SELECT "templateKey",count(*) FROM "RoleSlideMapping" GROUP BY 1;`
6. Chapter settings: `SELECT slug, settings->'maxPerSlide' AS max_per_slide, settings->'slideSections' IS NOT NULL AS custom_sections FROM "Chapter";`
7. Copies: `SELECT count(*) FROM "SlideDefinition" WHERE "isCustom" AND label LIKE '% (Copy)';`
8. Theme presets and the active theme: `SELECT "chapterId", name, "isActive" FROM "ChapterThemePreset";` (6 Oct ids: LT19 `e17f5616-f234-4370-b65c-26482432e323`, LT20 `0db6b91f-f763-4743-889a-54c772f9c7dc`. Re-check after the swap.)

**Baseline decks.** As Chapter Admin on staging, generate and keep three decks for Kronos for the same meeting date: Theme A (LT19 preset), Theme B (LT20 preset), and the current active theme. Save them under `tests/fixtures/baseline/p3/` if each is under 5 MB. Otherwise attach them to the MR and record their SHA-256 in `tests/fixtures/baseline/p3/README.txt`. Also save `Chapter.lastDeckNumbering` (slide keys per position) for the same run.

**Current code (for the tools).**
- Package-compare precedent: `ppt-service/tests/test_theme_runtime.py:263–340` (`_package_parts` drops volatile `docProps`).
- Shape-box helpers: `ppt-service/tests/test_r6_standard_people.py:51–95` (`_boxes_in_inches`, `_assert_boxes_close`). The 0.10 in gap rule is in `ppt-service/tests/r5_text_common.py` (`MIN_GAP_IN`).
- Baseline-diff precedent: `ppt-service/scripts/diff_visitor_baseline.py`.

**Change (no app code).**
- NEW `ppt-service/scripts/deck_diff.py`. `python deck_diff.py before.pptx after.pptx` unzips both, normalises volatile parts (`docProps/*`, media file names that carry hashes), compares slide XML by position, and prints `slide N: identical | differs (shape names)`. Exit code 1 if any slide differs.
- NEW `ppt-service/geometry_checks.py` (a **production** module, so the app can also use it for warnings). Pure functions: `slide_boxes(slide)`, `boxes_outside(boxes, w=13.333, h=7.5)`, `boxes_in_zones(boxes, zones)`, `gaps_below(text_boxes, 0.10)`, `photo_size_mismatches(slide, count, table)`. Each returns a list of findings (slide, shape, reason) and never raises.
- NEW `ppt-service/tests/deck_geometry.py`: thin assert wrappers over the module above (`assert_inside`, `assert_clear_of`, `assert_min_gap`, `assert_photo_sizes`). All later tests import from here. Reuse the box helpers named above.

**Failing test first.** `ppt-service/tests/test_deck_tools.py`:
- `deck_diff` on two identical builds exits 0 and prints no "differs".
- Move one text box by 0.2 in: exits 1 and names that slide.
- `assert_min_gap` on two boxes 0.05 in apart raises. On 0.10 in apart it passes.
- `assert_clear_of` with a box inside a keep-out zone raises.
- `geometry_checks.gaps_below` returns a finding (not an exception) for the same 0.05 in case.
Run before writing the tools: fails with `ModuleNotFoundError`.

**Verification.**
- (a) `pytest ppt-service/tests/test_deck_tools.py` output. The staging table. The baseline decks and their hashes.
- (b) No role test (tools only). The Chapter Admin generates the three baseline decks and confirms they download and open.
- (c) Open each baseline deck in PowerPoint. Note any slide that is already wrong, so later diffs are not blamed on this phase.

**Size.** M. **Depends on.** Phase 1 N01. **MR boundary.** One MR `chore/p3-baselines-tools` (tools, tests, fixtures). No app code. **Rollback.** Revert the MR.

---

### J01. Live layout links, migration, and retiring Apply

**Why.** Today "Apply" copies a layout into each slide (`appliedLayoutSnapshot`). A later edit never reaches those slides. The short path in W2 (open, adjust fields, Save) cannot work while slides hold frozen copies. The owner decided (8 Oct): Save is explicit and live on every slide using the layout, with lasting Undo and no Apply step. Existing slides and member settings must be migrated first, recoverably, with leftovers shown.

**Check on staging (before building).**
1. Use the P3-00 table. Note `frozen_diverged` per chapter. Those are slides whose layout was edited after Apply. They are the risk.
2. Claim to verify (W2 said "not verified"): a Settings preset outranks a custom layout. In code the per-slide layout wins (`resolveEffectiveLayout`, `src/lib/ppt/resolve-effective-layout.ts:17–27`). Preview a slide that has its own layout while the chapter is on a non-`CUSTOM` option. Expected: the slide's own layout shows. Record it.
3. Claim to verify: switching layouts or closing the tab loses unsaved edits with no warning. Try it in the editor.

**Current code.**
- Resolver: `src/lib/ppt/chapter-layout-injection.ts`. `resolveChapterSlideLayouts` is lines 172–266. Lines 196–199 set the order: theme override, then `def.appliedLayoutSnapshot`, then the live `MasterLayout` document **only as a fallback**. `layoutOverrideDocument` (147–170) is already a live read of another layout.
- Three callers pass the snapshot: `src/app/api/ppt/auto-generate/route.ts` (select at 473, call at 711–740, snapshot passed at 727), `src/app/api/ppt/generate-bundle/route.ts` (select 148, pass 280), `src/app/api/ppt/preview-slide/[slideKey]/route.ts` (select 117, 231, 255, and about 455–475, where a comment says reading the live document "would make a later Save change this preview").
- Writers of the snapshot: `slide-definitions/target-layout/route.ts` (managed write 218–228; chapter default 252–259; legacy scopes 261–311), `slide-definitions/[slideId]/route.ts` PUT (66–76), `…/clone/route.ts` (58–67), `src/lib/seedRoleDefaults.ts` (`seedDefaultSlides` at 94, writer at 212), `api/presentations/*` (the separate Presentation Deck mode; leave as is).
- Chapter default: `PATCH /api/chapters/[chapterId]/active-layout` copies the document into `Chapter.activeLayoutSnapshot` (`active-layout/route.ts`; its header comment says it is the only write path).
- UI: `src/app/layouts/LayoutsEditor.tsx` (hooks 793–794; "Applied / Saved, not applied" status 1079–1099; Apply handler 1120–1170); `components/ApplyLayoutDialog.tsx`, `components/SlideTargetDropdown.tsx`, `hooks/useTargetLayout.ts`, `hooks/useApplyActiveLayout.ts`, `lib/publish-layout-selection.ts`.
- Schema: `SlideDefinition` has `masterLayoutId` and `appliedLayoutSnapshot` (`prisma/schema.prisma` 735–763). `MasterLayout` is 784–805. `Chapter.activeMasterLayoutId` and `activeLayoutSnapshot` are at lines 88–90.
- Per-role member settings that must move (see J05, J06): `RoleDefinition.displayMode`, `maxPerSlide`, `maxSlidePages`; `RoleSlideMapping.templateKey`.

**Change. Four MRs.**

**MR-A. Schema, live resolver, per-chapter switch.**
- `prisma/schema.prisma`: add three tables. All are new; nothing existing is touched.
  - `MasterLayoutRevision { id, masterLayoutId, chapterId, revisionNo Int, name String, document Json, source String ("SAVE"|"UNDO"|"RESTORE"|"MIGRATION"|"BEFORE_FIRST_SAVE"), affectedSlides Int, savedBy String?, savedAt DateTime @default(now()) }` with `@@unique([masterLayoutId, revisionNo])`.
  - `LayoutMigrationBatch { id, chapterId, kind String ("LIVE_LAYOUTS"|"MEMBER_SETTINGS"|"LAYOUT_NAMES"|"SECTIONS"|"CLONES"|"SLIDE_DELETE"), status String ("DRY_RUN"|"APPLIED"|"ROLLED_BACK"), summary Json, createdBy String?, createdAt, appliedAt DateTime?, rolledBackAt DateTime? }`.
  - `LayoutMigrationItem { id, batchId, slideDefinitionId String?, masterLayoutId String?, outcome String, before Json, after Json?, note String? }`.
  - Migration `prisma/migrations/<timestamp>_slide_master_live_links/migration.sql`. DOWN SQL in a comment at the top: `DROP TABLE "LayoutMigrationItem"; DROP TABLE "LayoutMigrationBatch"; DROP TABLE "MasterLayoutRevision";`
- The per-chapter switch is a JSON key, not a column: `Chapter.settings.liveLayouts: true`. Only the migration script and new-chapter creation set it. Do not expose it in `PATCH /settings`.
- `chapter-layout-injection.ts`: add `liveLayouts: boolean` to the context and `warnings` to the result. When live: `explicit = layoutOverrideDocument(...) ?? layoutById.get(def.masterLayoutId) ?? null`. If `masterLayoutId` is set but the layout is missing or archived, resolve to `null` and push `{ code: "LAYOUT_LINK_BROKEN", slideKey }` (the same shape as the N01 warning). The chapter default reads `layoutById.get(activeMasterLayoutId)` and ignores `activeLayoutSnapshot`. When not live, keep today's order exactly.
- The three callers pass `liveLayouts` from `chapter.settings` and merge `warnings` into the generation warnings.
- Writers stop writing the snapshot **for live chapters**. PUT (66–76) sets `masterLayoutId` only. Clone (58–67) copies `masterLayoutId` only. `seedDefaultSlides` sets `masterLayoutId` only and, for a brand-new chapter, sets `liveLayouts` true.
- `DELETE /api/master-layout/[id]` (`src/app/api/master-layout/[id]/route.ts` 137–162): if non-archived slides use the layout, return 409 with the slide list instead of archiving.
- **Safe migration (`docs/DEPLOYMENT.md`):** three new tables only; no existing column is renamed, dropped or made `NOT NULL`. The deploy script writes `backups/pre-migrate-*.sql` first; confirm the file exists on the VM. Data changes are done by the scripts in MR-B and MR-C after deploy, not inside the SQL.
- **Rollback:** set `liveLayouts` false. The snapshots are never cleared, so the old behaviour returns exactly. Revert the MR. The DOWN SQL drops only the three new tables.

**MR-B. Migration engine for links, and the "needs your decision" screen.**
- NEW `src/lib/ppt/live-layout-migration.ts`, a pure planner `planLiveLayoutMigration({ slides, layouts, chapter })`. Outcomes per slide:
  - `CLEAN`: the snapshot equals the linked layout's document (deep JSON compare; extract `isJsonEqual` from `seedRoleDefaults.ts:267` into `src/lib/json-equal.ts`). Nothing to change except the switch.
  - `KEEP_OUTPUT`: the snapshot differs (the layout was edited after Apply). To keep the deck's current look, create **one** new layout from that snapshot, shared by every slide with the same snapshot, named `"<Layout name> (kept from deck)"` (add " 2", " 3" on a name clash, because of `@@unique([chapterId,name])`), and link the slides to it. The screen offers one click: "Use the newer version of '<Layout>'" (changes N slides).
  - `ORPHAN_SNAPSHOT`: a snapshot but no usable layout. Same as `KEEP_OUTPUT`, flagged **unresolved**.
  - `NO_LAYOUT`: nothing stored. Untouched.
  - Chapter default: the same rules for `activeMasterLayoutId` and `activeLayoutSnapshot`.
- Apply runs in one SERIALIZABLE transaction per chapter. It writes the batch and every item's `before` (old `masterLayoutId` and snapshot), creates kept layouts, updates slides, and sets `settings.liveLayouts = true`. Re-running an applied batch does nothing.
- NEW `scripts/ppt/migrate-live-layouts.ts --chapter <slug> [--dry-run|--apply|--rollback <batchId>]`. The dry run writes nothing and prints counts by outcome plus the slide list.
- Rollback restores each slide's `before`, deletes kept layouts the batch created (only if no other slide uses them) and sets `liveLayouts` false.
- API: `GET /api/chapters/[chapterId]/layout-migration` (`ppt.read`) returns the latest batch and unresolved items. `POST …/resolve` (`ppt.edit`) takes `{ itemId, choice: "USE_NEWER"|"KEEP_OUTPUT"|"PICK", masterLayoutId? }`.
- UI: a "Needs your decision (N slides)" panel at the top of the Layouts page, shown only while unresolved items exist. A table: slide, section, what we did, a choice control. Plain wording.
- Rollout order: staging, then each production chapter, smallest first, Kronos last.

**MR-C. Member settings into data (model and migration only; behaviour comes in J05 and J06).**
- Chapter settings key `memberSlides: { grouping: "SINGLE"|"MULTI", multiCap: number (2–8) }`, with Zod in `src/lib/ppt/member-slides-settings.ts`. When the key is absent, the legacy behaviour is used.
- Layout slot property `memberFields: { role: boolean, category: boolean, company: boolean }` on the `member_card_grid` slot (`src/lib/ppt/master-layout.ts`, schema around 322–445). Optional, so every stored document stays valid.
- NEW `planMemberSettingsMigration` in the same module. For each member-kind mapping, derive the legacy field set from `RoleDefinition.displayMode`: `ROLE_TITLE → {role}`, `COMPANY_INFO → {company}` for group slides and `{company, category}` for single slides (the dialog says "Company (+ category on single cards)"), `COMPANY_ONLY → {company}`, `MEMBER_NAME → {}`, `BLANK → {}`. Group slides by (layout, field set). If one layout is shared by roles with **different** field sets, create one copy of the layout per field set (`"<Layout> — name + company"`) and link each slide to the right copy. Chapter `multiCap` is the most common legacy `maxPerSlide`, clamped to 2–8, default 8. Chapter `grouping` defaults to `MULTI`.
- The **conflicts report** (shown in the same screen and printed by the dry run): roles linked to `single_person` that have more than one holder (they will now group), roles whose cap differs from the chapter cap, layouts that were split. Batch kind `MEMBER_SETTINGS`.
- The generator reads `memberSlides` only when the key exists. Deleting the key is the rollback.

**MR-D. Retire Apply, target selection, fixed field sets, per-role subtitle.**
- `LayoutsEditor.tsx`: remove the target dropdown, the Apply button and the "Saved, not applied" pill (1079–1170). Delete `ApplyLayoutDialog.tsx`, `SlideTargetDropdown.tsx`, `useTargetLayout.ts`, `useApplyActiveLayout.ts`, `publish-layout-selection.ts` and their tests (`apply-layout-flow.test.tsx`, `SlideTargetDropdown.scope.test.tsx`, `publish-layout-selection.test.ts`).
- `target-layout/route.ts` and `active-layout/route.ts` return **410** `{ error: "Apply is retired. Layouts are live. Use Save." }` for live chapters. Keep them for non-live chapters until the contract MR.
- Per-role subtitle and per-role "members per slide" controls: `src/components/roles/RoleDefinitionDialog.tsx:48–49`, `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx:865–890` and 1131, 1179–1190, `slide-rules/page.tsx:489–504, 1662`, `src/components/settings/ChapterPPTDefaultsTab.tsx` (chapter default). Replace each with one line, "Set in Layouts", and a link. If Phase 2 already removed them, skip. **Do not drop the database columns.**
- The Super Admin default-roles editor (`src/components/admin/RoleDefaultsEditor.tsx:62, 74`) still sets a per-role display mode and members per slide for new chapters. Those seeded values are ignored once `memberSlides` exists (J10 sets it on new chapters). Hide or retire the fields in Phase 4 (C04), and note it in the MR.
- The read-only "Card purpose / Fields / Capacity" block (`EditorRightRail.tsx:1713–1722`) is replaced in J06.

**Failing tests first.**
- `src/lib/ppt/__tests__/chapter-layout-injection-live.test.ts`: a slide def with `masterLayoutId=L1`, a snapshot `S` (old), and a layouts map `L1 → N` (new). With `liveLayouts=true` the resolved document deep-equals `N`. With `false` it equals `S`. Today both give `S`, so the first assertion fails.
- Same file: a link to a missing layout resolves to `null` and `warnings` contains `LAYOUT_LINK_BROKEN` with the slide key.
- `src/lib/ppt/__tests__/live-layout-migration.test.ts`: table of outcomes (`CLEAN`; `KEEP_OUTPUT` with two slides sharing one snapshot gives exactly one kept layout; `ORPHAN_SNAPSHOT`; chapter default). A second plan after applying gives zero changes.
- `src/lib/ppt/__tests__/live-layout-migration.pg.test.ts`: apply, then rollback, restores every `SlideDefinition` row to equal JSON and removes kept layouts.
- `src/app/api/master-layout/[id]/__tests__/archive-in-use.test.ts`: archiving a used layout returns 409 listing slide keys.
- `src/app/api/chapters/[chapterId]/slide-definitions/target-layout/__tests__/retired.test.ts`: 410 for a live chapter.
- `src/lib/ppt/__tests__/member-settings-migration.test.ts`: a layout shared by roles with `ROLE_TITLE` and `COMPANY_INFO` becomes two layouts. The conflicts report names the single-kind role with two holders.
- Python: none new. The Theme A golden test must stay green.

**Verification.**
- (a) The dry-run report is attached to the MR. Apply on staging, then diff a Theme A deck and a Theme B deck against the P3-00 baselines with `deck_diff.py`. Expected: **zero differing slides** (the migration changes no slide). Then edit one layout (move the title 0.2 in), Save, generate. Exactly the slides using that layout differ, and `deck_geometry` shows the title box moved by 0.2 in on each. Rehearse rollback on staging and diff again: zero.
- (b) **Chapter Admin** edits a layout and generates. **Showrunner** does the same (holds `ppt.edit`). **VP** (leadership, no edit right) opens Layouts and sees the read-only editor. The tester confirms the "Needs your decision" panel lists only real leftovers and that each choice works.
- (c) Walk it yourself. The status pill and Apply are gone. The panel is clear. Open the deck in PowerPoint and check the changed title.

**Size.** L (four MRs). **Depends on.** P3-00; Phase 1 N01; Phase 2 K09. **MR boundary.** MR-A, MR-B, MR-C, MR-D, each its own branch. The switch stays off until MR-B is proven on staging. **Rollback.** See each MR. The one-line answer is "set `liveLayouts` false".

---

## 6. M2 tasks (layouts live)

### J04. Layout library and naming

**Why.** The library shows 13 fixed groups, about 42 ready designs (seven different member-card designs), and names like "Recovered…" and "Default · key". The Layouts page also has a "Presentation Deck" mode and a "Store the deck here" action that confuse admins. Decided 8 Oct: hide that mode, rename old layouts once keeping their ids, and show "Used on N slides" on every layout.

**Check on staging.**
1. Run query 4 from P3-00. Write down the **exact** legacy name strings that exist. The rule for renaming comes from this list, not from guesses (W2 says the rules are not settled).
2. Open `/layouts` as Chapter Admin. Note which groups show, whether "Presentation Deck" is reachable, and what the first screen opens on.
3. Check how many layouts have zero slides using them.

**Current code.**
- Names: `src/lib/ppt/layout-defaults.ts:250–267` (`defaultLayoutName` returns `Starter: …`; `legacyDefaultLayoutNames` lists `Default — key` and `Default - key`). `src/lib/ppt/managed-starter-layouts.ts:58` names starters `BNI — …`. The list route auto-creates defaults on an empty library: `src/app/api/master-layout/route.ts:79–95`.
- Catalog: `src/lib/ppt/managed-layout-catalog.ts:35–78` (42 entries, seven member-card designs in categories "members" and "recognition").
- Library UI: `src/app/layouts/components/EditorLeftRail.tsx` (13 groups, "Clear library" at ~599), `NewLayoutDialog.tsx`, `lib/bni-deck-sequence.ts`.
- Presentation Deck mode: `LayoutsEditor.tsx:140` (`workspaceMode`), 417–437, 624; `components/Presentation*.tsx`, `hooks/usePresentation.ts`, `api/presentations/*`.

**Change.**
- NEW `scripts/ppt/rename-legacy-layouts.ts --dry-run|--apply|--rollback <batchId>`. Maps each legacy name to `defaultLayoutName(templateKey)` (derive `templateKey` with the existing `template-key-parse.ts`), keeps ids, adds " 2" on a name clash, writes a `LayoutMigrationBatch` of kind `LAYOUT_NAMES`. Dry run prints old → new for the owner to glance at. Nothing is applied before that.
- Unify the starter name scheme to `Starter: <name>` (change `managed-starter-layouts.ts:58`; keep reading `BNI — …` names as known starters so nothing is duplicated).
- `GET /api/master-layout`: add `usedOnSlides` (count of non-archived `SlideDefinition` rows per `masterLayoutId`) and `kind` (`member-single`, `member-group`, `other`). Never return the heavy `document`.
- Library UI: member layouts first, other groups collapsed, "New" and "Blank" behind one secondary action. Show "Used on N slides". Hide (do not delete) the Presentation Deck mode and "Store the deck here". The seven member-card catalog entries stay renderable but are hidden from "New" (mark `legacy: true` in `managed-layout-catalog.ts`); "New → Member layout" offers only "One member" and "Group of members" (J05).
- Archive guard from J01 shows in the UI as "Used on 7 slides. Move them first."
- Move "Clear library" out of routine browsing into a "More" menu with a typed confirmation. Its full recovery flow is deferred (W2 §10).

**Failing tests first.**
- `src/lib/ppt/__tests__/layout-names.test.ts`: `normaliseLegacyLayoutName("Default — multi_person")` → `"Starter: Sponsors & teams grid"`; unknown names unchanged; clash → suffix " 2".
- `src/app/api/master-layout/__tests__/route.test.ts` (extend): list returns `usedOnSlides` and no `document`.
- `src/app/layouts/components/__tests__/EditorLeftRail.groups.test.tsx`: member groups render first; other groups are collapsed; no "Presentation Deck" control in the DOM.
- `src/lib/ppt/__tests__/managed-layout-catalog.test.ts` (extend): legacy member entries are excluded from the `New` list but `createManagedLayoutDocument(id)` still works for them.

**Verification.**
- (a) Dry-run table old → new. After apply: `SELECT name FROM "MasterLayout" WHERE name ~ '^(Recovered|Default)'` returns zero rows. A deck built before and after the rename: `deck_diff` zero (names are not in the deck).
- (b) **Chapter Admin** and **Showrunner** open Layouts: member layouts first, "Used on N slides" correct, no Presentation Deck mode. **VP** sees the same list read-only.
- (c) Walk the page at 1280 px and at 400% zoom. Nothing clips.

**Size.** M. **Depends on.** J01 MR-A. **MR boundary.** MR-1 rename script, API fields, starter name unify. MR-2 library UI. **Rollback.** `--rollback <batchId>` restores names; revert the UI MR.

---

### J01-S. Explicit Save with affected-slide count, persistent Undo, history

**Why.** W2 §7 step 4: one deliberate Save, the number of affected slides beside it, a lasting status with Undo, and revision history that survives leaving the page. Unsaved work must be kept and the page must warn before discarding it.

**Check on staging.** Today `PATCH /api/master-layout/[id]` saves and the editor shows "Saved, not applied". Confirm what Undo exists: only in-memory editor Undo (`hooks/useUndoRedo.ts`), lost on reload. Confirm no prompt when switching layouts (J01 check 3).

**Current code.**
- Save route: `src/app/api/master-layout/[id]/route.ts:40–131`. It already has optimistic locking (`expectedUpdatedAt`, 409 with `current`).
- Editor: `src/app/layouts/LayoutsEditor.tsx` toolbar (1090–1170); `hooks/useLayoutLibrary.ts` (`saveStatus`); test `__tests__/LayoutSession.save.test.tsx`.
- Dependent validation exists but only at publish: `validateManagedLayoutGeometry`, `isLayoutCompatible` in `src/lib/ppt/managed-layout-publication.ts`.

**Change.**
- Use `MasterLayoutRevision` (J01 MR-A). In the same transaction as the save, write the new revision. On the **first** save of a layout, also write the previous document as revision 0 (`BEFORE_FIRST_SAVE`) so Undo works the first time.
- `PATCH` returns `{ layout, revisionNo, affectedSlides, affectedSlideKeys (first 20) }`. `affectedSlides` counts non-archived slides with `masterLayoutId = id`.
- NEW routes (all `ppt.edit`, chapter-scoped):
  - `POST /api/master-layout/[id]/impact` with `{ document }`: returns `{ affectedSlides, blockers: [{ slideKey, reason }] }`. A blocker is a dependent slide for which `isLayoutCompatible` is false or geometry is invalid. The editor disables Save and names the blocker **before** anything goes live.
  - `POST /api/master-layout/[id]/undo` with `{ fromRevisionNo }`: restores the previous revision as a **new** revision (`source: "UNDO"`). If someone saved after `fromRevisionNo`, return 409 with `current` and do not overwrite.
  - `GET /api/master-layout/[id]/revisions`: list for the History panel. `POST …/restore` with `{ revisionNo }`.
- UI: the Save button reads "Save (live on 7 slides)". After saving, a persistent status line (`role="status"`, `aria-live="polite"`, not auto-dismissed): "Saved 14:02. Live on 7 slides. [Undo] [History]". When no slide uses the layout: "Saved. No slide uses this layout yet."
- Drafts: keep unsaved edits in `localStorage` under `layout-draft:<chapterId>:<layoutId>`, wrapped in try/catch (storage can be blocked). Add a `beforeunload` guard and a prompt when switching layouts. Restore the draft on return with a visible "Restored your unsaved changes" note.
- Timing note for the UI hint: a Save reaches the **next** generation. It is not tied to the 21:30 lock, which covers R&T numbers only.
- Keep the prune simple: keep the last 50 revisions per layout (a later housekeeping job; do not delete in this task).

**Failing tests first.**
- `src/app/api/master-layout/[id]/__tests__/revisions.postgres.test.ts`: save → one revision row, `affectedSlides` equals the count of linked slides. Undo → document equals the previous one byte for byte and a new revision is appended. Stale undo → 409. Two concurrent saves → one 409 (existing behaviour).
- `…/__tests__/impact.test.ts`: a dependent slide with an incompatible template appears in `blockers`.
- `src/app/layouts/__tests__/LayoutSession.save.test.tsx` (extend): status text contains the count; Undo button calls the route; the status region is `role="status"`; focus stays on the Save control after saving.
- `src/app/layouts/__tests__/layout-draft.test.ts`: draft saved on edit, restored on reload, cleared after Save; a throwing `localStorage` does not break the page.

**Verification.**
- (a) DB: `SELECT "revisionNo", source, "affectedSlides" FROM "MasterLayoutRevision" WHERE "masterLayoutId" = …` shows save, undo. Generate before Save, after Save, after Undo: `deck_diff` after Undo equals before Save.
- (b) **Chapter Admin**: edit, Save, Undo, History, reload mid-edit and see the restored draft. **Showrunner**: same. A second admin saves in between: the first admin's Undo returns the 409 message, not an overwrite.
- (c) Keyboard only: Tab to Save, press Enter, hear/see the status, Tab to Undo.

**Safe migration.** None new. It uses `MasterLayoutRevision` from J01 MR-A.

**Size.** L. **Depends on.** J01 MR-A, MR-D. **MR boundary.** MR-1 model use, routes and tests. MR-2 editor UI and drafts. **Rollback.** Revert; revisions are append-only and harmless.

---

### J05. Single vs multi, chapter-wide

**Why.** Decided 8 Oct: only two member categories. The chapter chooses. Four people as single gives 4 slides; as multi gives 1 slide. Multi covers 2 to 8, default 8. **No per-role override** (the owner overruled the council tie-break).

**Check on staging.**
1. Run P3-00 query 5. List roles whose mapping is `single_person` but which have more than one holder. Those change.
2. **(hypothesis)** The chapter-level "Default max members per slide" in Settings (`ChapterPPTDefaultsTab.tsx`, saved as `settings.maxPerSlide`) is stored but **not read by generation**. Evidence: `grep -rn "settings.maxPerSlide\|chapterSettings.maxPerSlide" src` finds only the championsMaxSlidePages reads (`generators/designation.ts:94–100`, `slide-numbering.ts:100–106`). Confirm on staging by changing it and regenerating. If true, say so in the release note: that setting never did anything.
3. Check the sponsor and presenter roles (Title Sponsor, Silver Sponsor A–F, sponsor video sequences). They must stay one person per slide (B10).

**Current code.**
- Kind is decided per mapping by `RoleSlideMapping.templateKey` in `src/lib/ppt/generators/designation-core.mjs:118–162`: `SINGLE_MEMBER_TEMPLATES` give one slide per designation (`slideId`, `slideId__2`, …); `MULTI_MEMBER_TEMPLATES` chunk by `role.maxPerSlide` with `distributeEvenly`.
- Counting is duplicated and must stay in step: `designation-slide-count.mjs:67–90` (`computeDesignationSlideCount`), `slide-numbering.ts` (mappings read at ~126–140, `role.maxPerSlide` at 287), `slide-health`, `draft-role-mapping-preview.ts:323–343`, `new-role-template-preview.ts`.
- Python caps: `ppt-service/templates_person.py:908` (`max_per_slide = 8 if photo_rect_mode() else 10`) and balanced pagination at 915–924.
- UI homes of the old setting: see J01 MR-D.

**Change.**
- NEW `src/lib/ppt/member-grouping.mjs` (pure, plus a `.ts` re-export): `resolveMemberGrouping(settings)` → `{ grouping, multiCap }` (defaults `MULTI`, 8; clamps cap to 2–8); `memberSlideChunks(total, grouping)` → array of sizes (`SINGLE` → `[1,1,…]`; `MULTI` → `distributeEvenly(total, multiCap)`); `effectiveMemberTemplate(templateKey, grouping)` → `single_person` or `multi_person` for the two member kinds only; every other template key is returned unchanged.
- `designation-core.mjs` and `designation-slide-count.mjs` both call these helpers (inject through `deps`, as `getSlideConfig` is injected). `slide-numbering.ts`, `slide-health` and the two preview files call the same helper. One helper, one source of truth.
- Settings route: `src/app/api/chapters/[chapterId]/settings/route.ts` `patchSettingsSchema` (line 11) gets `memberSlides` (`grouping` enum, `multiCap` int 2–8). Merge with `mergeChapterSettingsWithRetry`. Capability `settings.manage` for the API; the UI is on the Layouts page, so also allow `ppt.edit` through a thin route `PATCH /api/chapters/[chapterId]/member-slides` that writes the same key. (Showrunner holds `ppt.edit`, not `settings.manage`.)
- NEW `POST /api/chapters/[chapterId]/member-slides/impact` with `{ grouping, multiCap }`: returns `{ added, removed, perRole: [{ role, before, after }] }` using real designation counts and the same helper.
- UI on the Layouts page (above the layout list, shown with member layouts): "Members on a slide: [One member per slide | Group of 2 to [8]]" with the sentence "This adds 6 slides" from the impact route, and an explicit Save. No per-role setting anywhere.
- Rule-based champions keep their own pages but use the chapter cap (B10, L08).

**Failing tests first.**
- `tests/unit/member-grouping.test.mjs`: `memberSlideChunks(9,{MULTI,8})` → `[5,4]`; `(4,{SINGLE})` → `[1,1,1,1]`; `(4,{MULTI,8})` → `[4]`; `(0,…)` → `[]`; cap 1 or 9 is clamped to 2 or 8; `effectiveMemberTemplate("sponsor_card","SINGLE")` → `sponsor_card`.
- `tests/unit/designation-core.test.mjs` (extend): a role with 4 holders mapped to `single_person`, chapter `MULTI` → one slide with 4 people; chapter `SINGLE` and mapping `multi_person` → keys `slide`, `slide__2`, `slide__3`, `slide__4`.
- `tests/unit/slide-numbering-grouping.test.mjs`: for N = 0…20 and caps 2…8, `computeDesignationSlideCount` equals the length of what `buildDesignationSlidesCore` emits. This is the parity test.
- `src/app/api/chapters/[chapterId]/member-slides/__tests__/route.test.ts`: cap 1 and 9 rejected; a plain member gets 403; impact numbers equal the parity helper.
- `src/app/layouts/components/__tests__/GroupingControl.test.tsx`: default shows Group, 8; switching to One shows the impact sentence from a stubbed route.

**Verification.**
- (a) Before/after slide counts per role in a table. Generate: `slide_keys_per_position` matches the predicted counts. `deck_geometry` on the member slides for 1…8 members.
- (b) **Chapter Admin** flips to One per slide, regenerates, flips back. **Showrunner** does the same. **VP** cannot change it (read-only). Check Title Sponsor and Silver Sponsor slides did not change.
- (c) Walk it. Open the deck and count slides for one 4-person role in both modes.

**Size.** L. **Depends on.** J01 MR-C. **MR boundary.** MR-1 helper, generator and counts, settings route. MR-2 impact route and UI. **Rollback.** Delete `memberSlides` from the chapter settings (generator returns to legacy). Revert.

---

### J06. Fields under photos (Name required; Role, Category, Company optional)

**Why.** Decided 8 Oct: the layout decides which member facts show. Name is always on. Role (the assignment title), Category and Company are optional, in any mix, for single and multi. The per-role "Subtitle shown under member names" setting is retired.

**Check on staging.** Render one multi slide and one single slide. List what the layout shows today for each role display mode. Confirm the 2^3 = 8 field combinations are all wanted (B9 combines Role and Category in one row).

**Current code.**
- Fixed sets: catalog `memberCardPreset` / `cardSlot` in `managed-layout-catalog.ts:97–153`; `MemberCardDetailMode = "assignment"|"company"|"category"|"name_only"` in `member-card-layouts.ts:33`; framePolicy zod in `master-layout.ts` ~322–445.
- Editor shows read-only "Card purpose / Fields / Capacity": `EditorRightRail.tsx:1713–1722`.
- Display mode flows to the renderer as `roleDisplayMode`: payload `src/lib/ppt/types.ts:188–216` (multi_person puts `assignment`, `company`, `category`, `role` on every person, so all facts are already there) and `ppt-service/linked_layout.py:346–372` (`_reference_member_details` picks fields from `roleDisplayMode`).
- Single-person payload **suppresses** facts by display mode (`types.ts:154–187`: `isNameOnly`, `isBlank`, `isRoleTitle`, `isCompanyOnly`). That must change for layouts that use `memberFields`.
- Fixed LT20 rows: `ppt-service/standard_people.py` reserves two detail rows (`detail`, `company`); `reference_member_cards.py:79–153` reserves three caption rows for every card.

**Change.**
- Schema: `memberFields` on the slot (added in J01 MR-C). Zod rule: object of three booleans; unknown keys rejected; name is not a key (it is always on).
- Renderer rule (B9): rows are Name, then **detail** = the ticked of Role and Category joined as `"Role · Category"` (Role first), then **Company**. An empty row keeps its place, so positions never move when a field is switched off (L02).
- `ppt-service/linked_layout.py`: `_reference_member_details` reads `slot.memberFields` first. Only when it is missing does it fall back to `roleDisplayMode` (so un-migrated slides keep their look). In non-rect (Theme A) mode `reference_card_geometry` allows at most two details, so detail and company map to the two.
- `src/lib/ppt/types.ts` single-person branch (line 154): add `facts: { assignment, company, category }` (all facts, never suppressed) in addition to the existing keys. Old renderers ignore it **(hypothesis; the golden test proves it)**. Layouts with `memberFields` read `facts`.
- Editor right rail: replace the "Card purpose" block with "Shown under each photo": `Name, always shown` (checked, disabled), then Role (`e.g. President`), Category (`e.g. Hair & Beauty`), Company (`e.g. Moneymine Pvt Ltd`). Real examples come from the chapter's data. Changes update the preview (W2-PREVIEW).
- Retire the per-role subtitle control (J01 MR-D). The migration (J01 MR-C) already copied each role's old mode into layout fields.
- Names are never shortened. Text shrinks to fit; if it cannot fit above the minimum size, the preview says so in words.

**Failing tests first.**
- `ppt-service/tests/test_member_fields.py`: render a member-card slide with `memberFields {role:false, category:true, company:true}` for 3 people → captions are name, category, company; the role text is absent. A 45-character name is present unchanged. With `{}` → name only.
- Same file, parametrised over every combination of the three booleans and counts 1…8 in rect mode: the photo boxes are **identical across combinations** (use `deck_geometry.assert_photo_sizes`). This proves positions do not move.
- `src/lib/ppt/__tests__/master-layout.test.ts` (extend): schema accepts `memberFields`, rejects a `name` key or a non-boolean.
- `src/lib/ppt/__tests__/build-slide-data-facts.test.ts`: single-person payload for `MEMBER_NAME` mode still has `company` empty (legacy key) **and** `facts.company` filled.
- `src/app/layouts/components/__tests__/EditorRightRail.member-fields.test.tsx`: Name toggle is disabled and checked; ticking Company updates the document.
- Theme A golden test stays green.

**Verification.**
- (a) Test output. Generate decks for three field mixes on staging; `deck_geometry` shows photo boxes unchanged across them.
- (b) **Chapter Admin** ticks fields on the multi layout, Saves, generates, and checks the President (single) and a 5-person role. **Showrunner** repeats. A plain **member** is not involved.
- (c) Open the deck and read the captions on slides with long names and long company names.

**Size.** M. **Depends on.** J01 MR-C, J04, J01-S. **MR boundary.** MR-1 schema, Python and payload. MR-2 editor UI. **Rollback.** Remove `memberFields` from the documents (they fall back to display mode). Revert.

---

### L01–L03. Fixed positions and sizes for 1–8 members, from theme data

**Why.** Owner (6 Oct): every member slide, 1 to 8 people, any family, uses the same places and sizes for photo, name, role, category and company for a given count. Sizes: 2 = 3.82×4.24, 3 = 3.08×3.42, 4 = 2.59×2.88, 5–7 = 1.47×1.63, 8 = 1.10×1.22 in. Styling must come from data, not code, so an LT21 theme works without a developer. L03 lists slide-specific leftovers: One Plus, Four Diamonds (text sizes), Chapter Partners (small photos, wrong names), Gold Sponsor (hard-coded), President Announcement, VP.

**Check on staging (do this first; much of this is built).** Generate the LT20 deck. Run a geometry audit over every slide that has photos: for each, count the photos and compare each photo box to the table (±0.002 in). List every slide family that does not match. R6 (6 Oct) already moved single, side-by-side, multi, presenter, sponsor card and sponsor slides to the shared grid. Open L03 items one by one on the real deck and mark each pass or fail.

**Current code.**
- Fixed table in code: `ppt-service/reference_member_cards.py:206–216` (`LT20_FIXED_PHOTO_SIZES`), gaps and aspect at 184–198 (`LT20_PHOTO_ASPECT 0.90`, `LT20_COLUMN_GAP 0.18`, `LT20_ROW_GAP 0.10`, `LT20_GRID_TOP 1.77`, `LT20_GRID_BOTTOM 6.90`), footer clearance at 222–227 (`LT20_FOOTER_LIMITED_COUNTS {3,8}`, clear bottom 6.08). The hero (1 person) is at 230–277 and the card geometry at 278–352.
- **Key finding:** the table is not arbitrary. It is the result of one rule. Photo height = the smaller of (card width ÷ 0.90) and (body height − rows × caption height − row gaps) ÷ rows, where caption height is 0.887 in (name 16 pt + two 12 pt rows + gaps) and counts 3 and 8 use a body bottom of 6.08 in. Working it by hand reproduces every table value to the third decimal. So it can be derived, and a new theme only needs to supply the body edges.
- Shared renderer: `ppt-service/standard_people.py:117–200`. Builders that call it: `templates_person.py:130–143, 376–390, 721–733`, `templates_sponsor_card.py:55`, `templates_content.py:779`. Allow-list: `slide_templates.py:84–86`. Champions have their own path: `templates_champions.py:388`. Weekly and R&T are separate (M01).
- Theme A (non-rect) uses the older table `_MULTI_PERSON_LAYOUT` at `templates_person.py:599`. Per `docs/decisions/multi-person-layout-tuning.md`, do not retune it.
- Rect mode switch: `photo_rect_mode()` in `theme.py`, driven by `settings.photoShape = "rect"`.

**Change.**
- NEW pure function in `reference_member_cards.py`: `derive_fixed_photo_sizes(top, bottom, bottom_by_count, aspect, col_gap, row_gap, body_x, body_w)` returning `{count: (w,h)}` by the rule above.
- NEW theme setting `settings.memberGrid { top, bottom, bottomByCount: {"3": 6.08, "8": 6.08}, aspect, columnGap, rowGap }` (Zod in `chapter-theme-settings.ts`, optional). **Absent means the LT20 constants**, so LT20 output does not change. The payload carries it (`chapter-theme-payload.ts`, BASE_LAYOUT only). `theme_runtime.current_chapter_theme()` exposes it. `_lt20_card_geometry` uses it instead of the constants.
- Warn when a derived card box or caption box intersects a keep-out area (the J09 text checklist shows the warning). The admin fixes it by lowering `bottomByCount` for that count.
- Route any family still outside the shared grid (found by the audit) through `render_standard_people_slide` and add it to `_RECT_STANDARD_PERSON_TEMPLATES`.
- L03 fixes, each only if the staging check failed: One Plus and Four Diamonds text sizes (they use per-slide `name_pt`/`role_pt` overrides; see `meeting_config.py` and `slide-style-overrides.ts`), Chapter Partners (photo sizes and name mapping), Gold Sponsor (rebuild on a layout; fixture `ppt-service/tests/fixtures/gold_sponsor_portrait_master.json`), President Announcement and VP.
- Also: Theme A is untouched. Weekly and R&T are M01.

**Failing tests first.**
- `ppt-service/tests/test_member_grid_derivation.py`: with the LT20 defaults, `derive_fixed_photo_sizes` equals `LT20_FIXED_PHOTO_SIZES` within 0.002 in for counts 2…8. A different body (bottom 6.4) gives larger sizes that still fit; none is under 1.0 in tall.
- `ppt-service/tests/test_member_grid_all_families.py`: build one slide for each of `single_person`, `side_by_side`, `multi_person`, `presenter_card`, `sponsor_card`, `sponsor` for counts 1…8 under (1) the LT20 theme and (2) a theme with a custom `memberGrid`. Assert with `deck_geometry`: every photo box equals the derived size; text blocks are at least 0.10 in apart; everything is inside the slide and clear of the keep-out zones.
- `src/lib/ppt/__tests__/chapter-theme-settings.test.ts` (extend): `memberGrid` accepts valid numbers, rejects `aspect` ≤ 0.
- Theme A golden test stays green.

**Verification.**
- (a) The two pytest files. On staging, the audit of the generated LT20 deck lists zero mismatches. A deck under a custom `memberGrid` (edit a copy of LT20 on staging via the Themes screen once J09 ships, or via PATCH before) shows the new sizes.
- (b) **Chapter Admin** generates the deck and reads: President (1), a 5-person role, Champions, Gold Sponsor, Chapter Partners, One Plus, Four Diamonds, VP. **Showrunner** repeats. The tester ticks each against the table.
- (c) Open the deck. Look for overlaps, clipped names and anything under the footer art.

**Size.** L. **Depends on.** P3-00 tools only (a Python lane; can start now). **MR boundary.** MR-1 derive function and `memberGrid` setting. MR-2 route remaining families. MR-3 slide-specific fixes (one MR per family if each needs a baseline diff). **Rollback.** Remove `memberGrid` from a theme (defaults return). Revert.

---

### W2-PREVIEW. Real-data preview in the Layouts page

**Why.** W2 §7 step 2: the preview updates by itself and shows real chapter examples at the relevant member counts, including the worst-fitting real example, with a text summary of the fields, the pagination and the resulting slide count. Names are never truncated.

**Check on staging.** Today "Preview draft" opens one rendered slide in a pop-up and is greyed out when no compatible slide exists (`open-draft-preview-window.ts`, `LayoutsEditor.tsx` ~1050–1066). Confirm.

**Current code.** `src/app/api/ppt/preview-slide/[slideKey]/route.ts` renders one slide through ppt-service `POST /preview-slide` (`ppt-service/app.py:1260`) and accepts a draft document. Slide data builders: `build-chapter-generated-slides.ts`.

**Change.**
- NEW `POST /api/master-layout/[id]/preview-set` (`ppt.read`) with `{ document?: draft }`. For a member layout it picks counts `[1, 2, 3, 4, 6, 8]` up to the chapter cap and fills each with **real active members**: first the member with the longest name and the longest company plus category (the worst fit), then seating order. If the chapter has no members, use clearly labelled "Sample" names. It renders each through ppt-service and returns images plus a summary: fields shown, pages per count, and the slide count the chapter's real role holders would produce.
- Pure selector `src/lib/ppt/layout-preview-set.ts` (`pickPreviewMembers`) so it is testable without rendering.
- UI: preview strip in the right rail, refreshed 600 ms after the last edit. Each image has alt text and the summary is real text. Warn in words when text had to shrink below the minimum size.
- Never writes data. Photos are read only.

**Failing tests first.**
- `src/lib/ppt/__tests__/layout-preview-set.test.ts`: the worst-fitting member is first; selection is deterministic; with no members it returns labelled samples; counts above the cap are dropped.
- `src/app/api/master-layout/[id]/__tests__/preview-set.test.ts`: the route needs `ppt.read`; another chapter's id is 404.
- `ppt-service/tests/test_preview_member_set.py`: an 8-person payload returns image bytes (skip when LibreOffice is missing, as the existing preview tests do).

**Verification.**
- (a) Route output for Kronos: the worst-fitting names appear. The summary slide count equals the real generated count.
- (b) **Chapter Admin** edits a field and watches the preview update by itself. **Showrunner** same. **VP** can view.
- (c) Check a very long name and a very long company render fully.

**Size.** M. **Depends on.** J06, J01-S. **MR boundary.** One MR (route, selector, UI). **Rollback.** Revert; the old pop-up preview stays.

---

### J07. Video layouts clear of the header and footer

**Why.** Decided 8 Oct: keep the four existing video designs (centred, full-slide, large branded, video and text), add none, and check each for overlap with the header and footer.

**Check on staging.** Generate a slide for each of the four variants with a landscape and a portrait test video, once under Theme A and once under LT20. Measure the video box against the chrome.

**Current code.** `managed-layout-catalog.ts:45–48` and `mediaPositions` (170–180). The boxes: centred (1.667, 1.15, 10 × 5.625, bottom 6.775 in), branded-large (0.55, 1.15, 12.233 × 5.55, bottom 6.70), split (0.55, 1.2, 7.5 × 5.65, bottom 6.85), full-slide (whole slide, `chromeMode: "none"`). Theme A's footer chrome starts at y = 6.41 in (from `docs/architecture/ppt-service.md`, which is marked possibly stale; measure it on the real master); LT20's footer band starts at y ≈ 6.18 at x = 11.567 (`reference_member_cards.py:222–227`). **(hypothesis)** The three non-full-slide variants overlap the footer in both themes. The legacy `build_video_slide` inset (`templates_content.py:154–160`) ends at 6.35 and is fine. `resolveManagedLayoutGeometry` (`managed-layout-geometry.ts:375`) fits boxes to theme header/footer bands, but a BASE_LAYOUT theme bakes its chrome into the background, so keep-out areas are the only guard, and they are applied to text only **(hypothesis)**.

**Change (only if the check fails).**
- Fit the three framed variants so the video box is at most 6.35 in tall-edge in Theme A and clear of the keep-out zones and the footer band in BASE_LAYOUT themes. Keep the aspect ratio: shrink, never stretch ("portrait videos are never stretched").
- Apply keep-out areas to media slots in `ppt-service/theme_keepout.py` or in `linked_layout._video` (whichever already clamps text), with the theme's footer art supplied as keep-out zones.
- Full-slide stays full-slide with no chrome. Test that no chrome shapes are drawn.

**Failing test first.** `ppt-service/tests/test_video_layouts_clear_of_chrome.py`: for each of the four variants and for (Theme A, LT20 with keep-out zones), build the slide with a 16:9 and a 9:16 stub video. Assert the movie shape box does not intersect the chrome rectangles (Theme A: y outside 1.21…6.41; LT20: the keep-out zones and the footer band rectangle) for the three framed variants. For full-slide assert `chromeMode == "none"` and no chrome shapes. Aspect ratio of the box equals the video's within 1%. Expected to fail for the framed variants if the hypothesis holds.

**Verification.**
- (a) The pytest file. A staging deck with all four variants; `deck_geometry.assert_clear_of`.
- (b) **Chapter Admin** adds each variant to the deck through the Slide Manager and checks them in PowerPoint playback on their own PC. **Showrunner** same.
- (c) Look at the footer and logo corners in the deck.

**Size.** S if the check passes, M if a fix is needed. **Depends on.** P3-00. **MR boundary.** One MR. **Rollback.** Revert.

---

### L07. Champions of the Month

**Why.** Owner (7 Oct): cards with photo and name, complete pagination, category leaf name, company in Title Case, a month label such as "September 2026", no "Page" labels, rule-based with no role cap, no CEU or Testimonials categories.

**Check on staging (most of this is built).** Generate with the last full PALMS month. Check each item on the real deck. Closing items are done only with evidence.

**Current code.** `src/lib/ppt/champion-pages.mjs` (`formatChampionMonth` 23; PALMS capacity fixed at 8 on line 68; `buildChampionPagePlan` 108–180); `src/lib/ppt/generators/rules-based.ts` (champions block, 414–520; categories Most Referrals, Most 1-2-1s, Most Visitors, Most TYFCB); `ppt-service/templates_champions.py` (no "Page" text found in the file); test `ppt-service/tests/test_r6_champion_company_case.py`, `tests/unit/champion-pages.test.mjs`.

**Change.** Only what the check finds. Likely nothing for L07 itself; the real change is L08. Lock the contract with characterisation tests (they pass today; commit them first as proof the item is done).

**Tests (characterisation).**
- `tests/unit/champion-pages.test.mjs` (extend): titles contain the month label ("September 2026"); no title contains "Page"; categories are exactly the four above; a category with a zero top value is skipped.
- `ppt-service/tests/test_r6_champion_company_case.py` already covers Title Case; add an assertion that the category label is the leaf name.

**Verification.** (a) Test output and the staging deck. (b) **Chapter Admin** checks the Champions slides against the PALMS report. (c) Read all champion slides in PowerPoint.

**Size.** S. **Depends on.** Phase 1 F08 (correct PALMS numbers). **MR boundary.** One small MR (tests plus any fix). **Rollback.** Revert.

---

### L08. Even distribution across slides

**Why.** Members are spread evenly by each category's count and the per-slide maximum (default 8). 18 gives 6 + 6 + 6, not 8 + 8 + 2. Ties sort A–Z. Covers Champions (including Most Visitors) and Green Smiley.

**Check on staging.** Champions: find a month where a category has more than 8 winners (or test with a fixture). Green Smiley and the club slides go through `build_multi_person_slide`, which already balances (`templates_person.py:915–924`: 11 becomes 6 + 5). Confirm.

**Current code.** Champions slice sequentially: `champion-pages.mjs:155` (`group.members.slice(offset, offset + capacity)`), so 9 winners give 8 + 1. `countChampionPages` (the page count) is already correct. `distributeEvenly` is `src/lib/ppt/generators/distribute-evenly.mjs`.

**Change.**
- In `buildChampionPagePlan`, replace the sequential slice with chunk sizes from `distributeEvenly(group.members.length, capacity)`. Keep tie order A–Z (`compareChampions`), so earlier names fill page 1.
- `capacity` stays 8 until J05 ships, then `min(8, chapter multiCap)` (B10).
- The page **count** does not change, so numbering needs no change. Add the parity test anyway.
- Add a characterisation test for the Python balanced split.

**Failing tests first.**
- `tests/unit/champion-pages.test.mjs`: 18 winners, cap 8 → sizes `[6,6,6]`; 9 → `[5,4]`; 8 → `[8]`; first-page names are the alphabetically first. Fails today (gives 8, 8, 2).
- `tests/unit/slide-numbering-champions-auto.test.mjs` (extend): `countChampionPages` equals `buildChampionPagePlan(...).pages.length` for 0…30 winners.
- `ppt-service/tests/test_multi_person_balanced.py`: 11 people → 6 + 5; 18 → 6 + 6 + 6; 17 → 6 + 6 + 5 (cap 8, rect mode).

**Verification.** (a) Test output; a staging deck with a forced 9-winner category. (b) **Chapter Admin** checks Champions and Green Smiley. (c) Look at page 2 of a long category.

**Size.** S. **Depends on.** none (J05 later changes the cap source). **MR boundary.** One MR. **Theme A:** this is an intentional change for chapters with more than 8 winners in a category. **Rollback.** Revert.

---

### L09. Clubs and Recognition slides

**Why.** Silver, Gold, Vilfredo and other club slides showed "no data". They must show members from the Slide Rules.

**Check on staging.** For the latest month: `SELECT count(*) FROM "RawActivityData" WHERE "reportType"='MONTHLY' AND "rawRowData" ? 'lifetimeSponsorships' AND "reportMonth" = '<month>';`. If zero, the cause is the data (Phase 1 F07: the sponsor import has failed daily since 4 Oct) and not the code. Record which.

**Current code.** `src/lib/ppt/generators/rules-based.ts` club block (551–650): reads `rawRowData.lifetimeSponsorships` from `RawActivityData` for `latestMonth.month` only (the current traffic-lights month), assigns the highest tier, sorts by count. `CLUB_TIERS` in `src/lib/ppt/rules/club-tiers.ts` has all six tiers with slide keys (Gold is `slide_18b_gold_club`, present in `ppt-service/meeting_config.py:490`; the old code comment saying Gold has no slide is stale). The file's own TODO says to reuse `loadRulesBasedCounts` so health and generation agree.

**Change.**
- If the data was the cause, no code change; close with evidence after F07 is fixed.
- If the current month's rows lack lifetime data, fall back to the **latest month that has it**, and say so in a generation warning ("Clubs use data from August").
- Use `loadRulesBasedCounts` for the counts shown in slide health so health and generation cannot disagree.

**Failing test first.** `src/lib/ppt/__tests__/rules-based-clubs.test.ts` (fake prisma): current-month rows without `lifetimeSponsorships` and last month's rows with it → clubs are built from last month and a warning is returned; a member with 7 sponsorships appears only on Gold; an empty tier emits no slide.

**Verification.** (a) Test output; staging deck shows the six club slides that have members. (b) **Chapter Admin** checks the member lists against the BNI report. (c) Read the slides.

**Size.** M. **Depends on.** Phase 1 F07. **MR boundary.** One MR. **Rollback.** Revert.

---

### L10. Sorting on assignment and rule-driven slides

**Why.** New (7 Oct): A–Z, Z–A, or a custom number order set by the admin, for assignment slides and rule slides.

**Check on staging.** Today designation order is `ChapterDesignation.order` (`generators/designation.ts:56–59`); club slides sort by count descending (`rules-based.ts:627`); Green Smiley by score then name (`rules-based.ts:689`). There is no sort setting. Confirm none exists.

**Change.**
- NEW `src/lib/ppt/member-sort.mjs`: `sortMembers(members, config)` with modes `DEFAULT`, `AZ`, `ZA`, `CUSTOM`. `CUSTOM` uses a `{ memberId: number }` map; members without a number follow, A–Z. Names compared as exact display names with `localeCompare(undefined, { sensitivity: "base" })` (same as `champion-pages.mjs` `compareChampions`). **No fuzzy matching.**
- Config location: `SlideDefinition.config.memberSort = { mode, order? }`. A copy (K04) follows its original.
- Apply in `designation-core.mjs` (config already reachable through `deps.getSlideConfig`) before chunking, and in `rules-based.ts` for the club slides, Green Smiley and the member order inside a champion category.
- The control lives in the K05/K06 editor ("Order: Default / A–Z / Z–A / Custom"), with a numbered list for Custom. Sorting never changes slide counts.

**Failing tests first.**
- `tests/unit/member-sort.test.mjs`: AZ, ZA, CUSTOM (numbers, ties, missing numbers), stable order, accents and case.
- `tests/unit/designation-core.test.mjs` (extend): with `memberSort: AZ` in the slide config, the people on the slide are A–Z, and chunk sizes are unchanged.
- `src/lib/ppt/__tests__/rules-based-sort.test.ts`: club slide with `ZA` returns names Z–A.

**Verification.** (a) Tests; a staging deck for each mode. (b) **Chapter Admin** and **Showrunner** set each mode on one assignment slide and one club slide. (c) Read the order in the deck.

**Size.** M. **Depends on.** none for the backend; K05/K06 for the control. **MR boundary.** MR-1 helper and generator. The control ships inside K05/K06. **Rollback.** Remove `memberSort` from the config.

---

### M01. Weekly and R&T layouts and timers

**Why.** Weekly and R&T have their own layout system: a branded background, the same timer size on every slide, LT20 typography.

**Check on staging (also verifies M06 and M08 from Phase 1).** Generate Weekly and R&T under Theme A and LT20 with Power Slots and Fastest Finger First on. Measure the timer box on every Weekly, R&T, FFF and Power Slot slide. Confirm the R&T order is 1-2-1s, Referrals, CEUs, and that timers exist in "Current slide order" too.

**Current code.**
- Geometry: `member-card-layouts.ts:454–476, 497–550` (`weeklyTimer`, `referralTimer` are both 1.3 × 1.3 at 10.2, 6.2). The real LT20 master uses 0.963 × 1.323 at (1.099, 6.177) (`ppt-service/tests/r5_text_common.py`).
- Catalog: `managed-layout-catalog.ts:57–61, 182–220` (`dailyMemberPositions`).
- Python: `templates_weekly.py` `render_selected_member_master` 676–800, `_render_linked_weekly_slide` 826, `build_weekly_presentation_slide` 1061, `_build_fff_slide` 1451, `build_referrals_testimonials_slide` 1502; `templates_power_slot.py`.
- Timer data is a column family on `ChapterTheme` (`timerEnabled`, `timerXIn`, `timerYIn`, `timerSizeIn`, `timerShape`, …); the payload only carries colours, shape and font (`chapter-theme-payload.ts:186–192`), not geometry.

**Change.**
- Put the four families in their own library group "Weekly and R&T" (J04).
- Add an optional theme setting `settings.timerBox { widthIn, heightIn }` to the payload. When present it fixes the timer size on every Weekly, R&T, FFF and Power Slot slide; position still comes from each layout. When absent, behaviour is unchanged.
- Make sure the Weekly/R&T text uses the theme font and palette (check `_measure_family` and `apply_theme_palette`). Fix only what the check shows.
- Dispatch rule for M07 (needed by W5-C): `build_weekly_presentation_slide` must also draw a Fastest Finger First unit, and `build_referrals_testimonials_slide` must draw a Power Slot unit.

**Failing tests first.**
- `ppt-service/tests/test_timer_size_consistent.py`: under a theme with `timerBox`, every timer movie shape on a Weekly, R&T, FFF and Power Slot slide has the same width and height (±0.002). Fails today for Power Slot vs Weekly **(hypothesis)**.
- `ppt-service/tests/test_unit_dispatch_both.py`: a Weekly card list containing an FFF unit and an R&T list containing a Power Slot unit both render a slide (no exception, no blank).
- `src/lib/ppt/__tests__/chapter-theme-payload.test.ts` (extend): `timerBox` is in the payload only for BASE_LAYOUT.
- Theme A golden test stays green.

**Verification.** (a) Tests; `deck_geometry` timer sizes on a staging deck. (b) **Chapter Admin** and **Showrunner** generate and check the Weekly/R&T section, including a member with a status border. (c) Read the section in PowerPoint.

**Size.** M. **Depends on.** J04 for the library group. **MR boundary.** MR-1 `timerBox` and dispatch. MR-2 any typography fixes. **Rollback.** Remove `timerBox`. Revert.

---

### M02–M04. Weekly and R&T media

**Why.** Approved profile-review media reaches the deck. A video plays in its box, cut to the timer (30 s Weekly, 15 s R&T). Several photos play as a slideshow within the timer. Video wins when both exist. Portrait videos are never stretched. The box sits where the admin defines it in the layout. The photo video uses the theme's look.

**Check on staging (this is mostly built; verify before touching).** Use members with: (1) a 45 s video, (2) three photos, (3) both, (4) a portrait video, (5) a 10 s video. Inspect the `.pptx` with python-pptx: the movie is present, its duration is at most the timer, a poster exists, the box aspect matches the media. Note that live slideshow playback cannot be checked on the dev host (no licence); do that on your own PC. Record the result for each case.

**Current code.** `ppt-service/member_intro_media.py`: `prepare_intro_media` (122–192; video wins), `_fit_filter` (102–119; pads with `color=black`), `_trim_video` (295), `_stitch_photos` (313; crossfade), `_fingerprint` (246). Slot lookup: `templates_weekly.py` `_weekly_media_bbox` (127–165) wants a slot named `product_media`, while the catalog and `_DIRECT_MEMBER_SLOT_KINDS` (167–180) use `member_intro_media` and `video_path` **(hypothesis: two names for one thing)**. Static poster: `ppt-service/static/assets/black_poster_640x360.png`.

**Change (only for failures found).**
- M03: one media slot name across catalog and renderer; the movie box equals the slot box.
- M04: pad colour for `contain` comes from the theme background (`palette.background`) or the slot's `mediaBackground`, not fixed black. Include the pad colour in `_fingerprint`, otherwise the cache serves a stale clip. The poster uses the same colour.
- M02: a video shorter than the timer plays once (no loop). There is no per-member choice.

**Failing tests first.**
- `ppt-service/tests/test_member_intro_media_theme_pad.py`: with pad `#FFFFFF`, the ffmpeg filter contains the colour; changing the pad changes the cache fingerprint.
- `ppt-service/tests/test_weekly_media_slot_box.py`: for each slot name variant, the movie shape box equals the slot bbox (±0.002 in).
- `ppt-service/tests/test_weekly_media_short_video_once.py`: a 10 s video with a 30 s timer produces no repeat/loop in the slide timing XML.

**Verification.** (a) Tests; the five-case inspection table. (b) **Chapter Admin** approves a member's profile media and checks the Weekly slide; **Showrunner** also. A **member** with media is the data source. (c) Play the slideshow on your own PC.

**Size.** M. **Depends on.** P3-00, M01. **MR boundary.** MR-1 slot name and box. MR-2 themed pad and fingerprint. **Rollback.** Revert; caches are keyed by content.

---

## 7. M3 tasks (themes)

### J02 / J03 / J08. Theme drafts, "Use this theme", and the Themes screen

**Why.** Decided 8 Oct (W1): edits are drafts, including edits to the active theme. The live theme changes only through "Use this theme", with durable recovery of the previous version and no browser confirm. An admin can build an LT20-style theme alone. The heading and a status line name the chapter, the theme being edited, the theme in use and the draft save status (J08). The Settings "Presentation Layout Theme" card is retired. Chapter Admin, Super Admin and Showrunner may switch (all hold `ppt.edit`).

**Check on staging.**
1. In the current Theme tab, edit the active theme's accent colour and watch: does the next Generate use it within a second? (Expected yes: the active theme autosaves into the live row after 700 ms. That is the defect.)
2. Does the Theme tab hide Save and Activate for a read-only leadership user? (W1: not verified.) Log in as a **VP** and look.
3. Does the small preview draw "Theme picture" mode? (W1: not verified.)
4. Run P3-00 query 2: which chapters use a non-`CUSTOM` layout option. The retired Settings card was their only switch.

**Current code.**
- Data: `ChapterTheme` (the live row, `schema.prisma` 947–1048) and `ChapterThemePreset` (named snapshot in `brand` JSON, 1050–1068). `src/lib/ppt/theme-presets.ts`: `writeActiveTheme` (289–305), `syncActivePresetBrand` (308–320, the write-through), `assertThemeAssetsOwned` (188–203), `assertLayoutOverrideTargets` (206–218).
- Routes: `theme-presets/[presetId]/route.ts` PATCH (58–102: line 89–91 writes the live row at once when the preset is active), `…/activate/route.ts`, `…/theme-presets/route.ts`, `theme/route.ts` (PUT, writes the live row and syncs the active preset).
- A trial already exists: `resolveEffectiveChapterTheme(db, chapterId, themePresetId)` (`chapter-theme-payload.ts:61–98`) renders a named preset in memory. Generate uses it: `GenerateDeckPanel.tsx:84–88, 169, 229–246` (the dropdown lists only non-active themes).
- UI: `src/app/layouts/components/ThemeTab.tsx` (2088 lines; the browser confirm is at 1900; "Save Theme" label at 906); `hooks/useThemePresetEditor.ts` (`AUTOSAVE_MS = 700` at 18, timer at 222); `hooks/useChapterTheme.ts`; `components/MobileFallback.tsx`.
- Settings card: `src/components/settings/PptLayoutOptionCard.tsx`, mounted at `src/app/(dashboard)/[chapterSlug]/settings/page.tsx:300`; API `chapters/[chapterId]/ppt-layout-option/route.ts`.
- Nav: `src/constants/routes.ts:117–120` ("Layouts" → `/layouts`).

**Change. Four MRs.**

**MR-1. Schema and API for drafts, publish and switch-back.**
- Schema (additive, nullable): `ChapterThemePreset` gets `draftBrand Json?`, `draftBaseUpdatedAt DateTime?`, `draftUpdatedAt DateTime?`, `draftUpdatedBy String?`, `activatedAt DateTime?`, `deactivatedAt DateTime?`. New table `ChapterThemeVersion { id, chapterId, presetId, brand Json, reason String ("REPLACED_BY_PUBLISH"), createdAt, createdBy }`. DOWN SQL drops the table and columns.
- `PUT /api/chapters/[chapterId]/theme-presets/[presetId]/draft` with `{ brand, baseUpdatedAt }`. Validates exactly like PATCH (`chapterThemeBodySchema`, `assertThemeAssetsOwned`, `assertLayoutOverrideTargets`) and writes **only** `draftBrand`. It never touches `ChapterTheme`. `DELETE …/draft` discards it. `409` if `baseUpdatedAt` no longer matches the preset (another editor published).
- `POST …/publish` ("Use this theme"), one transaction: if the preset is already active and has a draft, copy the current published `brand` into `ChapterThemeVersion` (reason `REPLACED_BY_PUBLISH`); set `brand = draftBrand`; clear the draft. If another preset is active, set it inactive (`deactivatedAt = now`). Set this one active (`activatedAt = now`). Call `writeActiveTheme`. Return `{ activated, previousPresetId, versionId? }`. Check `expectedUpdatedAt` first (409 on conflict).
- `POST …/switch-back` with `{ versionId? }`: with a `versionId`, publish that older brand to the same preset (restores the earlier version of an edited theme); without, activate the previous preset again.
- `PATCH` of a preset: only `name` may change. A `brand` in the body returns 400 "Edit the draft instead." `PUT /theme` (live row) stays for support use but the UI no longer calls it.
- `resolveEffectiveChapterTheme(db, chapterId, presetId, { useDraft })` returns the preset's draft when asked and one exists.

**MR-2. Generation and preview read the draft.**
- `auto-generate`, `generate-bundle` and `preview-slide` accept `themePresetId` plus `useDraft=1` (already plumbed for `themePresetId`). `GenerateDeckPanel` lists the **active** theme too when it has a draft ("Active theme — draft changes"), and preselects the theme being edited when you arrive from Themes (no second selection).
- NEW `POST /api/chapters/[chapterId]/theme-presets/[presetId]/preview-set` renders the five samples from the draft: welcome, one single member, one group, Weekly, R&T (slide keys `slide_01_welcome`, `slide_04_president_announcement_1`, `slide_18_silver_club`, `slide_46_weekly_presentation`, `slide_66_referrals_testimonials`; use clearly labelled sample data when a slide has none). Returns images with alt text and a text checklist from `ppt-service/geometry_checks.py` plus colour contrast: contrast pass/fail, keep-out overlaps, missing art, titles shrunk below 24 pt. Cache by the draft's hash. Never blocks a deck.

**MR-3. The Themes screen.**
- Nav: add "Themes" to the sidebar (`routes.ts`), linking to `/layouts?view=themes`. `LayoutsEditor.tsx` opens the Themes view (controls expanded, focus on the page heading, no collapsed right panel). Build it in new files: `ThemesScreen.tsx`, `ThemeCard.tsx`, `ThemeStatusLine.tsx`; keep edits to `LayoutsEditor.tsx` to a few lines.
- Heading and status line (J08): "Themes — <Chapter>. Editing: Theme B (draft, saved 14:02). In use: Theme A." as a polite live region.
- Cards: one focusable control named "Theme B, active" with a text badge; the copy action is a separate button "Copy Theme B as a new theme"; the copy source defaults to the active theme and the new name is prefilled, unique and editable.
- Autosave commits on blur or Enter (not on a timer), shows "Saving…", "Saved 14:02", or "Not saved: <reason>", and keeps the last valid asset when an upload fails. Errors sit beside the field in text.
- "Use this theme" is a normal button. After success: a persistent, non-expiring notice "Theme B is now in use", and on the previous theme's card a persistent "Switch back to Theme A" (target at least 24 px) plus "Active since …" text.
- Read-only users: controls visible and disabled, with one sentence saying why.
- `MobileFallback` becomes a dismissible notice that never blocks the screen. The screen stacks to one column at 400% zoom.
- Document title: "Themes – <Chapter>".

**MR-4. Retire the old paths.**
- Remove "Save Theme", the `window.confirm` (ThemeTab ~1900) and the active-theme direct-edit path (`useChapterTheme` writes) from the UI.
- Replace the Settings `PptLayoutOptionCard` with one link "Presentation themes", which opens `/layouts?view=themes` with a "Back to Settings" link. For chapters found by the P3-00 check on a non-`CUSTOM` option, keep their current setting (the resolver still honours it) and list the chapters in the release note.
- Keep `ppt-layout-option` API for one release.

**Failing tests first.**
- `src/app/api/chapters/[chapterId]/theme-presets/__tests__/draft-publish.pg.test.ts`:
  - Editing the draft of the **active** preset leaves the `ChapterTheme` row and its `updatedAt` unchanged. `resolveEffectiveChapterTheme` without `useDraft` still returns the row.
  - `publish` makes the row equal the draft, writes one `ChapterThemeVersion` holding the old brand, clears the draft.
  - `switch-back` with that `versionId` restores the earlier brand (JSON equal).
  - Switching to another preset and back leaves both presets' brands unchanged.
  - A stale `baseUpdatedAt` returns 409 and the draft is kept.
  - A draft that references an asset from another chapter returns 404 and nothing is stored.
- `…/__tests__/preset-patch.test.ts`: `PATCH` with `brand` returns 400; with `name` only succeeds.
- `src/app/layouts/components/__tests__/ThemesScreen.test.tsx`: `window.confirm` is never called; the status line has `role="status"`; "Switch back" appears on the previous card after publish; read-only role sees disabled controls and the explanation; text field commits on blur, not on a timer.
- `src/lib/ppt/__tests__/chapter-theme-payload.test.ts` (extend): `useDraft` returns the draft brand.
- Python: Theme A golden test stays green (published `brand` for LEGACY presets is untouched).

**Verification.**
- (a) DB state shown before and after each step (row hash, preset `draftBrand`, version rows). A trial deck from the draft equals the deck after "Use this theme" (`deck_diff` zero). Switching back to the Theme A preset gives a deck equal to the P3-00 Theme A baseline (zero).
- (b) **Chapter Admin** builds a copy of LT20, edits, previews, uses it, switches back. **Showrunner** switches. **VP** sees disabled controls. **Super Admin** opens the same chapter. Two admins edit the same theme: the second gets a clear conflict message.
- (c) Keyboard only through the whole flow; screen at 1280 px and 400% zoom; forced-colours mode shows the active marker and the draft badge.

**Size.** L (four MRs). **Depends on.** P3-00. Independent of M1, so it can run in a second lane. **MR boundary.** As above. Safe migration: new nullable columns and one new table; nothing to backfill. **Rollback.** Revert the UI MRs first; leave the columns. DOWN SQL for MR-1 drops what it added.

---

### J09. LT20 look rules in theme data, and admin self-service ("More options")

**Why.** Decided 8 Oct: an admin builds an LT20-style theme alone. The look rules (no page numbers, plain rectangle photos, blue upright titles at one size that shrinks only to fit, titles clear of the header art and raised on grid slides) live in theme data. Theme A output stays byte-identical. Developer-only controls sit under "More options".

**Check on staging.** Open the LT20 preset JSON (`GET …/theme-presets/<id>`). List which rules are already data (`photoShape`, `keepOutZones`, `pageNumber`, `fontFamily`, `replaceBackgroundAssetIds`, `layoutOverrides`) and which are code constants.

**Current code.**
- Data today: `chapter-theme-settings.ts` (`settingsShape` 167–189).
- Code constants: `ppt-service/theme_titles.py` — `_LT20_TITLE_PT = 35` (line 34), `_TITLE_ONE_LINE_FLOOR_PT`, and `_LT20_GRID_TITLE_SPECIAL_SIZES` (line 38) which sets sizes **by title text** ("visitor host team - members": 33, "double diamond club members": 29). That breaks the house rule of never keying a visual setting on a title. `apply_title_style` forces every BASE_LAYOUT title upright and primary-coloured. `theme.py:873` `place_lt20_grid_title` raises titles on grid slides.
- No editing UI today for `replaceBackgroundAssetIds` and `layoutOverrides` (ThemeTab ~965 only shows a hint). A developer has to PATCH them.
- `parseThemeSettings` (198–222) silently replaces invalid stored values with defaults and logs once.

**Change.**
- New optional settings (Zod in `chapter-theme-settings.ts`, carried in the payload for BASE_LAYOUT only): `titleStyle { sizePt, minSizePt, color: "PRIMARY"|"#RRGGBB", italic: false, gridRaise: boolean, sizeOverrides: { "<exact title>": pt } }`. **Absent means today's behaviour** (35 pt, primary colour, the two special sizes), so LT20 output is unchanged. Python reads `titleStyle` first, then falls back to the constants. A data script copies the two special sizes into the LT20 preset's `sizeOverrides` so the code fallback can be removed later.
- `validateThemeSettings(raw)` returns field-level messages (path, text). The UI shows them beside the field. Keep `parseThemeSettings` tolerant for generation, but when it resets a stored value, add a warning the Themes status line says in words.
- "More options" group in the Themes screen (collapsed by default), with labelled controls: page numbers on/off and position; photo shape (rectangle or as each layout says); font family; per-layout overrides (pick "from" and "to" layouts by their friendly names); replacement backgrounds (pick from this chapter's uploads); safe areas (J03).
- Safe areas: for strip artwork (a header or footer image with a height), derive a full-width keep-out zone automatically. For a single baked background, show the preview with draggable rectangles that write `keepOutZones` in inches; the numbers are shown beside them. No typing of inches is required.
- Uploads say which types and artwork sizes are accepted, preview at once, and explain a wrong type, size or shape beside the control. Missing art never stops a deck; the affected slides are named in the warnings (N01).
- Title minimum size and contrast: warnings in the checklist only (B5).

**Failing tests first.**
- `ppt-service/tests/test_theme_title_style_data.py`: with `titleStyle {sizePt: 30, color: "#112233"}` titles render at 30 pt in that colour; without `titleStyle` they render at 35 pt as today (compare to the golden or to a stored LT20 sample); `sizeOverrides` changes only the exact-text title.
- `src/lib/ppt/__tests__/chapter-theme-settings.test.ts` (extend): `titleStyle` bounds; `validateThemeSettings` returns a path-specific message for `keepOutZones[0].widthIn = 0`.
- `src/app/layouts/components/__tests__/MoreOptions.test.tsx`: collapsed by default; every control has a visible label; an invalid value shows its message beside the field.
- Theme A golden test stays green.

**Verification.**
- (a) Tests. A deck under LT20 before and after the MR: `deck_diff` zero. A deck under a copy with `titleStyle {sizePt: 30}`: titles measure 30 pt.
- (b) **Chapter Admin** (not a developer) makes a copy of LT20, changes the title size and adds a safe area using only the screen. **Showrunner** repeats. The tester says if any label needed explaining.
- (c) Open the result in PowerPoint; check titles sit clear of the header art.

**Size.** L. **Depends on.** J02/J03 MR-3 (the screen). **MR boundary.** MR-1 settings, payload and Python. MR-2 "More options" UI and safe-area tool. **Rollback.** Remove `titleStyle` (defaults return). Revert.

---

### J13. One public logo per theme

**Why.** Decided 8 Oct: every theme has one public-logo field, prefilled, used on the public scoreboard, the PIN page and the profile form. Warn (do not block) if absent. Today the logo is a hard-coded file tied to the chapter name, so switching LT20 to LT21 needs a code change.

**Check on staging.** Open the scoreboard, the PIN page and a member profile link for Kronos, then for another chapter. Note the logo on each. Confirm Kronos shows `/images/kronos-lt20.jpeg` even if you switch the theme.

**Current code.** `src/lib/chapter-public-logo.ts`: `KRONOS_PUBLIC_LOGO_PATH = "/images/kronos-lt20.jpeg"` (line 7); `isKronosPublicLogoChapter` hard-codes the slugs `kronos`, `kronos1`, `test-kronos` (10–13); `resolveChapterPublicLogoUrl` (41–51) returns the file for those slugs and for any reference chapter; `resolveChapterProfileLogoUrl` (28–38); `resolveConfiguredChapterLogoUrl` (53–74) reads `logoAssetId` or `logos[0]`. Consumers: `src/app/meeting/[token]/page.tsx:54`, `profile/[token]/page.tsx:49`, `profile/[token]/[memberId]/page.tsx:59`, `public/[token]/layout.tsx:26`, `public/[token]/page.tsx:73`. Asset publishing scope: `LayoutAssetPublishingScope.PUBLIC_CHAPTER_BRANDING`; `theme-presets.ts` `publicLogoAssetId` (162–182) and `promotePublicLogo` (220–226); public route `api/public/layout-assets/[chapterId]/[filename]`.

**Change.**
- Schema: `ChapterTheme.publicLogoAssetId String?` (nullable, additive). Add `publicLogoAssetId` to `chapterThemeBodySchema` so the brand copy carries it (`BRAND_KEYS` in `theme-presets.ts:26` then copies it automatically). Extend `assertThemeAssetsOwned` to check it and `promotePublicLogo` to mark it `PUBLIC_CHAPTER_BRANDING`.
- Prefill: a new or copied theme inherits the source's value. If empty, suggest the first standalone logo (`logos[0]`). If there is none, leave it empty.
- Resolver: `resolveChapterPublicLogoUrl` and `resolveChapterProfileLogoUrl` read the **active** `ChapterTheme.publicLogoAssetId`. If it is missing, show the chapter name as plain text (B3). No slug is special-cased once the data script has run.
- Data script `scripts/ppt/seed-public-logo.ts` (idempotent, dry-run first): creates a `LayoutAsset` for `public/images/kronos-lt20.jpeg` in the Kronos chapters, sets it on the LT20 preset and live row, and does the same for the LT19 logo on the LT19 preset. Only after verification, delete the hard-coded constant and the slug list in a follow-up.
- Themes screen: a "Public logo" field in the brand section with a preview beside the deck art. When empty, a warning in the status line: "Public pages will show the chapter name only." It does not block "Use this theme".
- Pages are read at request time. Check that none of the five pages is cached across a theme switch **(hypothesis: they are dynamic)**.

**Failing tests first.**
- `src/lib/__tests__/chapter-public-logo.test.ts` (fake prisma): theme with `publicLogoAssetId` → URL `/uploads/layouts/<chapterId>/<filename>`; no asset → `null` without throwing; a chapter with slug `kronos` and an empty field is **not** forced to the old file once the flag is on.
- `src/lib/ppt/__tests__/public-layout-classifier.test.ts` (extend): the new field is classified public.
- `src/lib/ppt/__tests__/theme-presets.pg.test.ts`: publishing theme B changes the URL returned for the five consumers in the same transaction; switch back returns the old URL.
- Page tests for the five consumers: with `chapterLogoUrl = null` they render the chapter name text, not a broken image.

**Verification.**
- (a) The three pages' HTML shows the expected logo URL before and after a switch on staging; the URL returns 200 anonymously.
- (b) **Chapter Admin** switches theme and checks all three pages. A plain **member** opens their personal profile link. An anonymous visitor opens the scoreboard PIN page (no login).
- (c) Look at all three pages on a phone-width window.

**Safe migration.** One nullable column on `ChapterTheme`; no backfill in SQL (the seed script does it after deploy). Check `backups/pre-migrate-*.sql` exists after the deploy.

**Size.** M. **Depends on.** J02/J03 MR-1 (publish). **MR boundary.** MR-1 schema, resolver, tests. MR-2 field in the Themes screen and the data script. **Rollback.** The old constant still exists until the follow-up, so reverting is safe.

---

### M05. Status border: thickness first, optional colours

**Why.** The ring around Weekly and R&T photos shows last month's traffic light. Owner (7 Oct): make it thick enough to see and customisable. Decided 8 Oct: thickness first; optional per-status colours under "More options"; traffic-light defaults; 12 pt for Theme B-style starting defaults; a second non-colour cue by default for new themes; Theme A byte-identical.

**Check on staging.** Measure the ring in the current deck: LT20 is 12 pt inside the photo; older themes 6 pt. Find the practical range by rendering rings of 1, 3, 6, 12, 20 and 24 pt on the Weekly photo (3.25 × 3.98 in) and note when the ring starts to eat the face. Bring the numbers for B4.

**Current code.**
- Thickness: `ppt-service/templates_weekly.py:33–35` (`_status_ring_pt`: 12 in rect mode, 6 otherwise), used at 711, 844, 1312, 1795. Drawing: `ppt-service/theme.py` `_add_rounded_photo` (1093–1300; ring branch near 1248 and 1292).
- Colour: Node picks `photo_ring_color` from the previous month's score: `src/lib/ppt/generators/rules-based.ts:83–92` and `src/lib/ppt/rules/photo-ring-color.mjs` (`colorStatusToHex`, traffic-light map).
- A zero-width LT20 master border is neutral only, never an override (`_has_lt20_status_ring`, line 38).
- Generation order: the theme is resolved before slide data is built (`auto-generate/route.ts` ~380 then 427), and `buildChapterGeneratedSlides(chapterId, body, cutoff)` (`build-chapter-generated-slides.ts:50`) does not receive it yet.

**Change.**
- Setting `settings.statusBorder { thicknessPt, colors: { GREEN?, AMBER?, RED?, GREY? } | null, secondCue: "NONE"|"LINE_STYLE"|"TAG" }` (Zod, optional). **Absent means today's behaviour**, so LT19 and the existing LT20 preset do not change. New themes created from the UI get explicit defaults: 12 pt, traffic-light colours, `secondCue: "LINE_STYLE"`. Copied themes keep their own values.
- Payload: `statusBorder` for BASE_LAYOUT only. LEGACY ignores it, even if the key is present in the JSON.
- Python: `_status_ring_pt()` reads the theme value. `LINE_STYLE` draws GREEN solid, AMBER dashed, RED round-dot via `a:prstDash` in the ring branch of `_add_rounded_photo`. `TAG` adds a small text tag. Both are theme-controlled.
- Node: pass the effective theme's `statusBorder` into `buildChapterGeneratedSlides` (new optional argument) and map the status to the theme colour before sending `photo_ring_color`.
- UI in the Themes screen: a thickness number field with the label "pt", a live ring preview on a sample photo, and (under More options) four colour fields with a hex input. Checklist warnings: two status colours too close in luminance, or a border under 3:1 contrast against the slide background. Limits: 1–20 pt, plus a warning above 10% of the photo's short side (B4, to be confirmed by your measurements).

**Failing tests first.**
- `ppt-service/tests/test_status_border_theme.py`: thickness 9 gives a ring line width of 9 pt (114300 EMU) on Weekly and R&T; absent gives 12 (rect) or 6 (legacy); a colour override replaces the traffic-light colour; `LINE_STYLE` sets `prstDash` on AMBER only; a LEGACY theme that carries `statusBorder` renders identically to the golden.
- `src/lib/ppt/__tests__/chapter-theme-payload.test.ts` (extend): `statusBorder` present only for BASE_LAYOUT.
- `src/lib/ppt/__tests__/status-border-contrast.test.ts`: close colours and low contrast produce warnings; identical colours are flagged.
- `src/lib/ppt/__tests__/chapter-theme-settings.test.ts` (extend): thickness 0 and 21 rejected.
- Theme A golden test stays green.

**Verification.**
- (a) Tests. A staging deck with thickness 12 and then 3: `deck_geometry` reads the ring width from the XML. Both match.
- (b) **Chapter Admin** changes the thickness on a copy of LT20, previews, uses it, generates. **Showrunner** repeats. Someone who has colour-blindness (or a colour-blindness simulator on the tester's screen) confirms the second cue separates statuses.
- (c) Look at the Weekly slides of a green, an amber and a red member.

**Size.** M. **Depends on.** J02/J03 MR-3. **MR boundary.** MR-1 settings, payload, Python, Node. MR-2 UI. **Rollback.** Remove `statusBorder`. Revert.

---

### J10. Default slides and layouts for every chapter

**Why.** The owner wants a starter set of slides and layouts for every chapter. Decided 8 Oct: today's confirmed weekly starters, plus the two member kinds and the four video designs. **The exact inventory and field mix still need the owner's approval. Do not freeze the list before that.**

**Check on staging.** Create a test chapter and see what it gets. Today `seedDefaultSlides` (`src/lib/seedRoleDefaults.ts:94`) creates all catalog slides (about 130), enables the "starter" subset (`DEFAULT_STARTER_SLIDE_KEYS`, `src/lib/ppt-slides.ts:352–361`: everything except Traffic Lights, the blank template, and videos other than the National Anthem), then creates one managed layout per renderer family with `planManagedStarterLayouts` (`managed-starter-layouts.ts`, which takes the **first** catalog entry per family) and links them. Count the enabled slides and layouts.

**Change.**
- NEW `scripts/ppt/starter-inventory.ts`: prints a markdown sheet for the owner: every starter slide (key, label, section, family, layout name, fields shown), the layouts, and the video designs. Mark each row "today / proposed". Proposal: today's enabled starters; two member layouts (One member; Group of members, up to the chapter cap); the four video layouts; Weekly and R&T layouts. Proposed field mix: Name, Role and Company ticked for both kinds. W2 rejected the claim that Category and Company are universally preferred, so this is a proposal to approve, not a default to assume.
- When approved, freeze it as `src/lib/ppt/starter-inventory.ts` (data). `seedDefaultSlides` and `planManagedStarterLayouts` read from it. New chapters start with `liveLayouts` true, `memberSlides` `MULTI` / 8, and links by `masterLayoutId` only.
- Older chapters are not touched here. A non-destructive "add missing starters" repair is Phase 4 (C04).

**Failing tests first.**
- `src/lib/ppt/__tests__/starter-inventory.test.ts`: every inventory key exists in `SLIDE_CATALOG`; layout names are unique; every member slide has a layout; no inventory row is both enabled and missing a layout.
- `src/lib/__tests__/seed-default-slides.postgres.test.ts`: on an empty chapter, creates exactly the inventory's slides and layouts; running twice creates no duplicates; no `appliedLayoutSnapshot` is written.

**Verification.**
- (a) The inventory sheet attached; the test chapter's counts equal the sheet. A generated deck has no blank starter slide.
- (b) **Chapter Admin** of a brand-new test chapter generates a first deck and checks each section. **Showrunner** of that chapter checks the layouts list.
- (c) Read the first deck end to end.

**Size.** M. **Depends on.** J04, J05, J06 merged, and the owner's approval (B1). **MR boundary.** MR-1 inventory sheet script (no behaviour change). MR-2 freeze and seed change after approval. **Rollback.** Revert MR-2; existing chapters are unaffected.

---

## 8. M4 tasks (Slide Manager)

### K04. Slide copies follow the original

**Why.** Decided 7 and 8 Oct (W3): a copy is another place in the deck for the same slide (one President slide, one Visitors slide reused 2–3 times). It follows the original live (content, layout, role, people) and keeps its own position and on/off switch. Edit is blocked on a copy; the original is edited. Deleting an original that has copies is blocked, lists the copies with links, and a separate, recoverable "Delete all" exists.

**Check on staging.**
1. P3-00 query 7: how many "(Copy)" slides exist per chapter.
2. For each, compare the copy's `config` to the original's (`SELECT a.label, a.config = b.config FROM … JOIN …`). Copies that differ were edited by hand; the migration must not discard their edits.
3. Look at existing copies' `RoleSlideMapping` rows (the old clone replicates them).
4. Look at tests `tests/unit/slide-numbering-includes-clones.test.mjs` and `tests/unit/orphan-clone-backfill.test.mjs`: earlier clone bugs and their fixes.

**Current code.**
- Clone: `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts`. It makes key `<key>__clone_<time>` (line 80), label "(Copy)" (106), `isCustom: true`, copies `config` and the layout snapshot, replicates `RoleSlideMapping` (127–145) and physically copies asset files (147–202). It shifts every later slide down with `updateMany` outside a transaction (75–78). Nothing records the original.
- Delete: `…/[slideId]/route.ts` DELETE (134–205): custom slides are hard-deleted with their asset files and mappings; system slides are archived.
- UI: `src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx`: Copy button ~498, delete `confirm()` at 510, `useCloneSlide` (786).
- Deck build: custom slide definitions are synthesised for Python at `auto-generate/route.ts:512–547` (and a "(Copy)" title strip at 523–525, `clone-title-helper.ts`). Content merge: `applyGeneratedSlideDefinitionConfig` in `build-chapter-generated-slides.ts` (shared by export and preview).
- Counting: `slide-numbering.ts` and `slide-health` read `RoleSlideMapping` by slide key; `api/ppt/slide-health/route.ts` builds rows from the catalog only, which is why custom and copied designation slides show "No role linked" (K03, Phase 1).

**Change. Three MRs.**

**MR-1. Schema and generation.**
- Schema (additive): `SlideDefinition.copyOfSlideId String?` (self reference, `onDelete: Restrict`), `archiveBatchId String?`, `archivedAt DateTime?`, plus an index on `copyOfSlideId`. DOWN SQL drops them. Check the migration with `npx prisma migrate dev --create-only`.
- NEW pure `applyCopiesFollowOriginal(slides, copies)` in `src/lib/ppt/copy-follows-original.mjs`. For each enabled copy, for the original's key and every overflow key (`<orig>`, `<orig>__2`, …), set `slides[<copy><suffix>] = structuredClone(slides[<orig><suffix>])`. Call it right after `applyGeneratedSlideDefinitionConfig` in `auto-generate/route.ts` (about line 548) and in `preview-slide/[slideKey]/route.ts`.
- Layout: in `resolveChapterSlideLayouts`, a copy resolves the layout of its original (`slideDefs` get `copyOf`), and its key joins `linkedLayoutKeys`. `customSlideDefs` takes the original's template.
- Counting: `fetchSlideNumbering` and slide-health take a `copyOf` map so a copy's count equals its original's. A copy shows "Follows <original>" instead of "No role linked".
- Clone route becomes "Use again": create the copy with `copyOfSlideId` set to the **root** original (a copy of a copy points to the root), empty `config`, **no** mapping rows, **no** asset copy, placed right after the original, inside a transaction. The old asset-copy code is removed (copies share the original's files, and the refcount in `slide-content-assets.ts` keeps deletes safe).
- Server-side edit block: `PUT` on a copy that changes `label`, `config`, `templateKey` or `masterLayoutId` returns 409 "This slide follows '<original>'. Edit the original." Changing `isEnabled`, `section` and order is allowed.

**MR-2. Delete rules and the migration of existing copies.**
- `DELETE` on an original with copies returns 409 with `{ copies: [{ id, label, section, position }] }`.
- NEW `POST …/[slideId]/delete-all`: archives the original and all its copies in one transaction with a shared `archiveBatchId`, writing a `LayoutMigrationBatch` of kind `SLIDE_DELETE` (before-state: `isEnabled`, `isArchived`, order). No asset or mapping is deleted. NEW `POST …/slide-definitions/restore` with `{ batchId }` restores them exactly.
- NEW `scripts/ppt/convert-clones-to-linked.ts --chapter <slug> [--dry-run|--apply|--rollback]`. A clone is a slide whose key matches `__clone_\d+$` and whose label ends "(Copy)". If its original exists and its `config` equals the original's (ignoring the "(Copy)" title fallback), convert it: set `copyOfSlideId`, delete its mapping rows (kept in the batch), keep its position and switch. If the config differs, **do not convert**: list it as "edited copy" for the admin to decide. Batch kind `CLONES`.

**MR-3. Slide Manager UI.**
- A copy row shows the original's name and section, an "Edit original" link (returns the user to the same scroll position and focus), and no edit pencil. The original shows "Reused 2×".
- Row actions without hover: slide-name link, a named on/off switch, an always-visible actions menu with "Use again", Move up, Move down, Move to position (also across sections), Delete. (The full always-reachable menu and ordered, confirmed reorder saves belong to the same page rewrite in K05/K06 MR-2; do only the copy parts here.)
- Replace the browser `confirm()` with a dialog. For an original with copies the dialog lists the copies with links and offers "Delete all" separately, with "Undo" afterwards.

**Failing tests first.**
- `tests/unit/copy-follows-original.test.mjs`: a copy of `slide_04…` with overflow `slide_04…__2` produces `copy` and `copy__2`; a copy of a disabled original still emits when the copy is enabled; copies of copies resolve to the root; mutating the original's data after the call does not change the copy (deep clone).
- `tests/unit/slide-numbering-includes-clones.test.mjs` (extend): a copy's count equals its original's, including paginated originals.
- `…/clone/__tests__/linked-copy.test.ts`: the new copy has `copyOfSlideId`, empty config, no mapping rows, no files copied.
- `…/[slideId]/__tests__/copy-edit-blocked.test.ts`: 409 on label/config change; 200 on `isEnabled`.
- `…/[slideId]/__tests__/delete-original-with-copies.test.ts`: 409 with the list.
- `…/[slideId]/__tests__/delete-all-restore.pg.test.ts`: delete-all archives all, restore returns the exact before-state.
- `tests/unit/convert-clones.test.mjs`: clean clone converts; edited clone is reported and untouched.

**Verification.**
- (a) Generate a deck with one original and two copies of a designation slide and one of a static slide. The copy slides' XML equals the original's apart from position and number (`deck_diff` shows only those). Edit the original's text: all three change. `slide_keys_per_position` shows the copies in their own positions.
- (b) **Chapter Admin**: reuse, edit original, try to delete (blocked, list shown), Delete all, restore. **Showrunner**: reuse, move, switch off a copy, edit original. **VP** sees the page read-only.
- (c) Use only a keyboard for reuse, move and delete.

**Size.** L. **Depends on.** J01 MR-A (layout resolution); Phase 2 K09. **MR boundary.** Three MRs. **Safe migration:** nullable columns only; the conversion script is separate and reversible. **Rollback.** Revert the UI and API MRs; run `--rollback <batchId>` for converted clones.

---

### K05 / K06. One editor for every non-copy slide

**Why.** Every non-copy slide gets a manual Edit (7 Oct). Member facts stay sourced from the profile and Assignments, shown and reached from the slide's Edit screen: a "who is on this slide" list, read-only member fields with "Edit profile" shortcuts, and no per-slide overrides of member facts (K06). Decided 8 Oct: the Showrunner can pick a role on a slide.

**Check on staging.**
1. Open Slide Manager as Chapter Admin and note which rows have a pencil (`isEditableContent`: static, data-driven, custom designation only). System designation and rule-based rows have none.
2. Find the three icons (pencil, layout grid, eye) and the second tab that "Use this Layout" opens.
3. P3-00 and K03: custom and copied designation slides wrongly show "No role linked" (Phase 1). Confirm that fix shipped.
4. Try to pick an incompatible layout for a slide. W3 says nothing stops it (K09 layout guard). Confirm.

**Current code.**
- `src/app/(dashboard)/[chapterSlug]/slide-manager/SlideContentPanel.tsx` (373 lines, content fields), `SlidePreviewPanel.tsx` (180), `isEditableContent.ts`, the layout dialog behind the grid icon, `fields/*` field components.
- `PUT /api/chapters/[chapterId]/slide-definitions/[slideId]` writes `label`, `config`, `masterLayoutId` and `updatedBy`. There is no revision store, so no lasting Undo.
- `isLayoutCompatible` (`src/lib/ppt/template-slots.ts`) is used only at publish (`managed-layout-publication.ts`).
- Role link route: `src/lib/ppt/role-slide-links-route.ts:10–11` requires **both** `roles.manage` and `ppt.edit`. The Showrunner holds `ppt.edit` but not `roles.manage` (`SHOWRUNNER_CAPABILITIES`, `src/lib/authorization/chapter-action.ts:94–99`).

**Change. Three MRs.**

**MR-1. Revisions, compatibility guard, role-reference route.**
- Schema (additive): `SlideDefinitionRevision { id, slideDefinitionId, chapterId, before Json, after Json, savedBy String?, savedAt }` (`before` and `after` hold label, config, masterLayoutId, section).
- `PUT` writes a revision in the same transaction. NEW `POST …/[slideId]/undo` restores the last revision as a new one; 409 if the slide changed since.
- Compatibility: `GET /api/master-layout?forSlide=<slideKey>` returns only layouts for which `isLayoutCompatible(doc, templateKey)` is true. `PUT` with an incompatible `masterLayoutId` returns 400 with a plain reason. This is the K09 layout guard.
- NEW `PUT …/[slideId]/role` (`ppt.edit` only) with `{ roleDefinitionId }`. It uses `role-slide-mapping-service.ts` and records `updatedBy`. It changes **which role feeds the slide**, not role assignments or role settings. The Showrunner can call it (B8). It is a presentation action, so it is not `roles.manage`.

**MR-2. The editor.**
- NEW `slide-manager/SlideEditor.tsx` (a side sheet that can grow to a page), replacing the three icons with one **Edit** button on every non-copy row. Sections: Content (the existing `fields/*` for the slide type), Photo or media, Look (a compatible layout applied by default; "Change look" is secondary and only lists compatible layouts), Order (L10), and an inline Preview with a text summary of title, fields filled and pages.
- Designation slides: "Who is on this slide" is a read-only list from Assignments, each with an "Edit profile" link, and a link to Assignments. No per-slide override inputs. The role picker (MR-1 route) sits here.
- Rule-based slides: the rule in words, the order control, the look. No content fields.
- Autosave on blur with a lasting status ("Saving…", "Saved 14:02", "Failed — Retry") in a polite live region, and a lasting Undo button (not a timed toast).
- Row actions: slide-name link, named switch, always-visible actions menu, Move up / Move down / Move to position (also across sections), with serialised reorder saves, Saved/Failed state and Undo. Add Slide shows the new slide only after the server confirms, a double press makes one slide, and a failure keeps what was typed with Retry. Clone, delete and create failures show a visible message (the current hooks have no error toast).
- Copy rows show "Edit original" instead of Edit (K04).

**MR-3. Retire the old controls.**
- Remove `SlideContentPanel` as a separate entry, the layout dialog and its new-tab link to `/layouts`, and `SlidePreviewPanel` as a separate icon. `isEditableContent` stays only to decide which content fields appear.
- Keep keyboard order and focus: when the edited row leaves a filtered list, focus returns to a sensible row.

**Failing tests first.**
- `src/app/(dashboard)/[chapterSlug]/slide-manager/__tests__/SlideEditor.test.tsx`: a system designation slide has an Edit button and shows read-only people with no override inputs; a rule-based slide has no content fields; a copy row shows "Edit original"; a failed save shows "Failed" and Retry; Undo calls the endpoint and stays visible after 30 seconds.
- `…/slide-definitions/[slideId]/__tests__/revisions.pg.test.ts`: an edit creates a revision; undo restores it; undo after a newer edit returns 409.
- `…/slide-definitions/[slideId]/__tests__/layout-guard.test.ts`: an incompatible layout returns 400.
- `…/slide-definitions/[slideId]/role/__tests__/authorization.test.ts`: Chapter Admin and Showrunner succeed; a President/VP without `ppt.edit` is 403; another chapter's role id is 404.
- `src/app/api/master-layout/__tests__/for-slide.test.ts`: `forSlide` filters to compatible layouts.

**Verification.**
- (a) Test output; revision rows; a generated deck where an edited slide shows the change.
- (b) **Chapter Admin**: edit a static slide, a system designation slide (change look, see people read-only), a rule-based slide (order). **Showrunner**: pick a role on a slide (B8), change a look, Undo. **VP**: read-only.
- (c) Keyboard-only and screen-reader pass of the editor; 400% zoom.

**Safe migration.** One new table (`SlideDefinitionRevision`); existing columns are untouched. Deploy the table with the code that writes to it. The deploy script writes `backups/pre-migrate-*.sql`; confirm it.

**Size.** L. **Depends on.** J04 (compatible looks), K04 (copy rows), J06 (fields). **MR boundary.** Three MRs. **Rollback.** Revert the UI MRs; revisions are append-only.

---

### K10. Welcome slide photo

**Why.** Decided 8 Oct: one fixed Welcome photo and a remembered title; the date and day are derived when available. No weekly photo choice.

**Check on staging.** Generate a deck and look at the Welcome slide: logo, chapter name, date, tagline, meeting number, no photo. Check the editor: only the date field is editable.

**Current code.** `ppt-service/templates_content.py:28–104` `build_welcome_slide`; payload `src/lib/ppt/generators/data-driven.ts:44–49`; date format `src/lib/ppt/welcome-date.ts`; the picker date wins at `auto-generate/route.ts:558–563`; catalog layout `managed-layout-catalog.ts:226` (slots `meeting_details`, `tagline`); `ppt-service/meeting_config.py` welcome fields; title centring `theme_titles.py` (`centre_welcome_slides`); Python tests `test_welcome_slide_layout.py`, `test_welcome_metadata.py`.

**Change.**
- Stored in `SlideDefinition.config` of `slide_01_welcome`: `{ title, photo }` (the existing config merge carries them). Add `photo` (type photo) and `title` (type text) to the welcome `fields` in `meeting_config.py`.
- Derive the day: "Wednesday" from the meeting date, using the date-only string (no time-zone shift): extend `formatWelcomeSlideDate` to return `{ date, day }`, and pass `day` in the payload. Show "Wednesday · 14 - October - 2026" (or the format the owner prefers; keep the current date format and add the day).
- Python: `build_welcome_slide` draws the photo when `data.photo` is a readable file, at the welcome layout's `photo` slot (add an optional `photo` slot to the welcome managed layout and linked renderer). With no photo the output is unchanged. A missing or unreadable file is skipped with a warning naming the slide (never fails the deck).
- The upload field is `fields/ImageUploadField.tsx`, shown in the K05/K06 editor.

**Failing tests first.**
- `ppt-service/tests/test_welcome_photo.py`: with a photo, a picture shape exists at the slot box; without, the shape list equals the baseline; the title text comes from data; a missing file produces no picture and no exception.
- `src/lib/ppt/__tests__/welcome-date.test.ts` (extend): `Wednesday` for 2026-10-14; a Tuesday and a Thursday date; no shift near midnight.
- `src/lib/ppt/__tests__/data-driven-welcome-meta.test.ts` (extend): `config.title` wins over the chapter name line when set.
- Theme A golden test stays green (no photo set).

**Verification.** (a) Tests; deck with and without photo. (b) **Chapter Admin** and **Showrunner** upload a photo, set the title, generate. (c) Open the Welcome slide in PowerPoint, check nothing overlaps the logo or title.

**Size.** S. **Depends on.** K05/K06 (editor field); Phase 1 N09 (date default). **MR boundary.** One MR. **Rollback.** Remove `photo` from config. Revert.

---

### K11. Sections follow the meeting flow (migration)

**Why.** The sections overlap: Announcements and Announcements & Sponsors; Closing, Final Closing and Reports & Closing; ST Report and ST Report Details; Templates. Decided 8 Oct: merge overlapping sections using the most recent good deck, with a recoverable migration. There is no written meeting script.

**Check on staging.** List sections with slide counts: `SELECT section, count(*) FROM "SlideDefinition" WHERE NOT "isArchived" GROUP BY 1 ORDER BY min("displayOrder");` Read `Chapter.lastDeckNumbering` for the reference order. **Ask the owner which deck is "the most recent good deck" (B2).**

**Current code.** Sections are plain strings on `SlideDefinition.section`. The canonical list is `SLIDE_SECTIONS` (`src/lib/ppt-slides.ts:378–401`, 22 entries). A chapter can override it in `Chapter.settings.slideSections` (`api/chapters/[chapterId]/slide-sections/route.ts`). Order lives in `displayOrder`. `Chapter.lastDeckNumbering` stores the slide keys of the last generated deck (`src/lib/ppt/deck-numbering-from-cache.ts`). Insert-after-predecessor logic to reuse: `apply-ppt-sequence.ts` `resolveDeckSlideOrder`.

**Change.**
- NEW `src/lib/slide-manager/section-merge-map.ts`: the table of old section → merged section. **Proposal to confirm with the owner**, not final: "Announcements" → "Announcements & Sponsors"; "Reports & Closing" and "Final Closing" → "Closing"; "ST Report Details" → "ST Report"; "Templates" stays as a section that is not in the deck.
- NEW pure `planSectionMigration({ slides, referenceOrder, mergeMap })`: each slide gets its merged section; slides present in the reference deck take its relative order; other slides keep their old relative order, inserted after their predecessor. Output: before/after for every slide, and a diff summary.
- NEW `scripts/ppt/migrate-sections.ts --chapter <slug> [--reference <slideKeys.json>] [--dry-run|--apply|--rollback <batchId>]`, batch kind `SECTIONS`. Also sets `settings.slideSections` to the merged list.
- After all chapters migrate, update `SLIDE_SECTIONS` in a follow-up (both lists are accepted meanwhile).

**Failing tests first.**
- `tests/unit/section-migration.test.mjs`: every slide ends in exactly one section; relative order from the reference deck is kept; a slide not in the reference deck lands after its predecessor; running twice changes nothing; rollback restores `section` and `displayOrder`.
- `src/lib/slide-manager/__tests__/section-merge-map.test.ts`: every canonical section is mapped or kept.
- `src/lib/ppt/__tests__/section-migration.pg.test.ts`: apply and rollback on a seeded chapter.

**Verification.**
- (a) Dry-run report attached. After apply, generate a deck: `slide_keys_per_position` equals the pre-migration deck's (the migration changes sections, not the deck order). Rollback gives the original sections.
- (b) **Chapter Admin** and **Showrunner** open Slide Manager and confirm the groups read in meeting order.
- (c) Scan the page at 1280 px.

**Size.** M. **Depends on.** B2 for apply; Phase 2 K09. **MR boundary.** One MR (planner, script, map). **Rollback.** `--rollback <batchId>`.

---

## 9. M5 tasks (seating and extras)

Order inside M5: W5-A, W5-B and I03 first (any order), then W5-C, then W5-D. W5-C and W5-D touch `rules-based.ts`; merge them after L08–L10.

### W5-A. Effective seating: unseated active members are appended, departed members drop out

**Why.** Decided 8 Oct (W5): active members who have no seat are appended automatically, with a visible seat number and a coverage count. A member who left drops out of the order and the slides at once. The published order stays until replaced. Today an active member who is not seated is **silently left out** of Weekly and R&T whenever any seating exists, and a member who left after publishing **stays in**.

**Check on staging.**
1. Compare counts: `SELECT count(*) FROM "Member" WHERE "chapterId"=… AND status='ACTIVE';` against the number of members in the latest PUBLISHED `SeatingAssignment`s. Note who is missing and who is no longer active but still seated.
2. Generate. Count Weekly slides. Expect: seated count today, not active count.
3. Note what `/performance-reports` does with the seating list (`api/chapters/[chapterId]/performance-reports/route.ts:77`), because it uses the same loader.

**Current code.** `src/lib/ppt/seating-members.ts`: `loadSeatingOrderMembers` (113–140, **no member status filter**), `loadPublishedSeatingMembers` (206–223; published, then draft, then legacy upload, then `null`), `resolveMemberCardRoster` (52–107; the seating branch comment says unseated members are excluded), `loadMemberCardRosterPreflight` (230–247), `mergeSeatingWithActive` (262–269, appends actives but **has no caller**). Callers of the loader: `generators/rules-based.ts:71`, `build-chapter-generated-slides.ts:61`, `auto-generate/route.ts:319`, `auto-generate/probe/route.ts:182`, `slide-health/route.ts:73` (through the preflight), `performance-reports/route.ts:77`. Seating data: `SeatingOrder` and `SeatingAssignment` (`schema.prisma` 659–688). Seat layout and fixed seats: `src/lib/seating/seat-layout.ts`. Seat page: `src/app/(dashboard)/[chapterSlug]/seating/page.tsx`.

**Change.**
- NEW `buildEffectiveOrder({ assignments, activeMembers })` (pure, `src/lib/seating/effective-order.ts`): keep assignments whose member is `ACTIVE`, in seat order; then append active members with no seat, in a fixed rule (**B6 proposal**: fixed seats first, then by joining date, then A–Z by exact name), each with the next free seat number above the highest used. Returns `{ members, appended: [{ memberId, seatNumber }], dropped: [{ memberId, reason }], coverage: { active, seated, total } }`.
- NEW `loadEffectiveSeating(chapterId)` uses it. Make `loadPublishedSeatingMembers` call it so all six callers get the same order. Update the comment in `resolveMemberCardRoster` and remove the "unseated excluded" behaviour. Delete `mergeSeatingWithActive` if still unused.
- Hand-added members (Phase 1 I02) have `status ACTIVE` and must appear. Confirm with the I02 fix.
- Seating page: show a coverage line ("31 of 33 active members seated; 2 added at the end") and list the appended members with their seat numbers in a polite live region. Opening the page creates no Publish task. If neither a published order nor a draft exists, prepare a clearly labelled **unpublished** starting order with the B6 rule (reuse `POST /seating/orders`). An unchanged copy is told apart from pending changes by comparing the assignments hash.
- Showrunner seats on the chart (B7): show the designation derived from Assignments next to the setting; leave `SeatingLayoutDefaults.showrunner*MemberId` untouched.
- Tests that assumed "unseated are excluded" must change: `tests/unit/slide-numbering-uses-seating.test.mjs` and `src/lib/ppt/__tests__/rules-based-weekly-chapter-scope.test.ts`. Update them in this MR and say so.

**Failing tests first.**
- `src/lib/seating/__tests__/effective-order.test.ts`: a departed member is removed; two unseated actives are appended in the B6 order with seat numbers 1 above the max; no duplicates; coverage numbers are right; empty seating → all actives by the rule.
- `src/lib/ppt/__tests__/seating-members.pg.test.ts`: with 3 seated, 1 departed, 2 unseated actives, the loader returns 4 members (2 seated + 2 appended) in order.
- `tests/unit/slide-numbering-uses-seating.test.mjs` (updated): Weekly count equals the **active** count.
- `src/app/(dashboard)/[chapterSlug]/seating/__tests__/seating-page.test.tsx` (extend): the coverage line and the appended list render; the list region has `aria-live="polite"`.

**Verification.**
- (a) A staging deck: Weekly slide count equals the active count and appended names are at the end. Deactivate a member on a test chapter: the next deck and the page drop them.
- (b) **Showrunner** and **Chapter Admin** open Seating, read the coverage line, generate. **VP** (view only) sees the list.
- (c) Check the page with a screen reader or keyboard only: the appended list is announced.

**Size.** M. **Depends on.** Phase 1 I02 (basic). **MR boundary.** One MR. **Rollback.** Revert (no schema change).

---

### W5-B. Publish is separate from Generate, with status, Undo and history

**Why.** Decided 8 Oct: Publish sets the slide order and is idempotent, with no confirm dialog, a persistent timestamped status, an accessible Undo, and history as a second route back. Generate is a separate action with a direct link. The published order stays until replaced.

**Check on staging.** Today Publish shows a confirm dialog (`seating/page.tsx:1254`, "Publish seating?") and the route flips a DRAFT row to PUBLISHED. Press Publish twice quickly: is a second order made? Check the History panel.

**Current code.** `src/app/api/chapters/[chapterId]/seating/[orderId]/publish/route.ts` (13–60; validates, claims the draft version, flips the status); `src/lib/seating/draft-store.ts` (`claimDraftVersion`, `validateDraftAssignments`); `src/components/seating/HistoryPanel.tsx`; test `…/publish/__tests__/route.test.ts`.

**Change.**
- Schema (additive): `SeatingOrder.sourceOrderId String?` (the order a published copy came from). DOWN SQL drops it.
- Idempotent publish: if the draft's assignments equal the latest published order's, return `200 { unchanged: true }` and create nothing. Duplicate submissions are blocked by the existing `expectedUpdatedAt` claim plus a client-side busy state.
- NEW `POST /api/chapters/[chapterId]/seating/undo-publish` with `{ publishedOrderId }`: creates a new PUBLISHED order that copies the **previous** published order (`sourceOrderId` set), so the earlier order is live again and nothing is deleted. 409 if a newer publish happened.
- UI: remove the confirm dialog. A persistent `PublishStatus` component (polite live region): "Published 14:02 by Name. Weekly and R&T follow this order. [Undo] [History] [Go to Generate →]". "Go to Generate" links to `/{chapterSlug}/showrunner` (W6). Undo has a target of at least 24 px and stays until the next publish. History stays the permanent second route.
- Undo duration and exact history behaviour were left open in W5 §10; this plan fixes them as "until the next publish" and "all orders, newest first". Mention in the MR.

**Failing tests first.**
- `…/publish/__tests__/idempotent.test.ts`: a second publish of unchanged content returns `unchanged: true` and the order count does not grow.
- `…/seating/__tests__/undo-publish.pg.test.ts`: undo makes the latest published order equal the previous one's assignments, adds one row, keeps the undone one in history; a stale `publishedOrderId` → 409.
- `src/components/seating/__tests__/PublishStatus.test.tsx`: `role="status"`, shows time and name, Undo and History present, no `window.confirm`.

**Verification.**
- (a) DB: order rows before/after publish, publish again (no new row), undo (one new row). A generated deck follows the restored order.
- (b) **Showrunner** and **Chapter Admin** publish, undo, restore from History. **VP** sees status read-only.
- (c) Keyboard-only publish and undo; read the status text aloud with a screen reader.

**Safe migration.** One nullable column (`SeatingOrder.sourceOrderId`); no backfill. Check `backups/pre-migrate-*.sql` after the deploy.

**Size.** M. **Depends on.** none. **MR boundary.** One MR (or two: API, then UI). **Rollback.** Revert; the column is nullable.

---

### I03. Remove the unused Power team marker

**Why.** Decided 8 Oct: the Power team marker on the seating chart has no purpose. "Power Team" (seating) and "Power Slot" (slides) are different things with similar names.

**Check on staging.** Confirm nothing reads `SeatingPowerTeamMember`: `grep -rn "powerTeam\|power-team" src --include=*.ts --include=*.tsx` shows only the chart marker, the routes and their tests. Confirm the chart marker is not used by generation.

**Current code.** Routes `src/app/api/chapters/[chapterId]/seating/power-team/route.ts` and `[memberId]/route.ts` (+ `__tests__/authorization.test.ts`, `route.test.ts`); the marker in `src/components/seating/SeatingChart.tsx` / `SeatCell.tsx`; model `SeatingPowerTeamMember` (`schema.prisma` 723–733). The other seating write routes (avoidance pairs, layout defaults) already limit input to the chapter's active members (W5 §6, code review; the layout-defaults tests exist).

**Change.** Remove the marker from the chart and the two routes (return 410 for one release, then delete). **Keep the table** (contract MR later). Add regression tests that avoidance-pairs and layout-defaults still reject members from another chapter.

**Failing tests first.** `…/seating/__tests__/power-team-removed.test.ts`: both routes return 410. `seating-page.test.tsx` (extend): no power-team control renders. `…/seating/avoidance-pairs/__tests__/chapter-members-only.test.ts` (new if missing): a member id from another chapter is rejected.

**Verification.** (a) Tests; chart renders without the marker. (b) **Showrunner** opens the chart. (c) Look at the chart at 400% zoom.

**Size.** S. **Depends on.** none. **MR boundary.** One MR. **Rollback.** Revert.

---

### W5-C. Extras on Seating, calculated spacing (M07)

**Why.** Decided 8 Oct: extras (Power Slots, Fastest Finger First, any enabled slide) stay on the Seating page with remembered settings. Spacing is calculated automatically by nearest rounding and never puts an extra after the last member. Each extra stores Weekly, R&T or both (new extras default to both). The owner's formula: members ÷ (slots + 1).

**Check on staging.**
1. Add 2 Power Slots and 2 FFF members on a test chapter with 10 seated members. Generate. Note where the extras land.
2. Compare with the owner's formula. Today's code uses `spacing = max(1, ceil(members / (extras + 1)))` and `position = min(i × spacing + i, members + i)` (`src/lib/ppt/interleave-positions.mjs`).
3. Check which extras obey the slide's on/off switch. Power Slots do (`slide_46a_power_slots` `isEnabled`); FFF does **not** (the query ignores the slide, `rules-based.ts:253–262`).

**Current code.**
- Spacing: `src/lib/ppt/interleave-positions.mjs` (called at `rules-based.ts:157` and `264`).
- Power Slots: `rules-based.ts:145–182` (config `slide_46a_power_slots.config.power_slots`), FFF: `253–300` (`ChapterDesignation` of role slug `fastest-finger-first`). Both splice cards into `_cards` with `__unit` markers.
- Python handles the units one way only: the Weekly builder draws `power_slot` (`templates_weekly.py:1084`), the R&T builder draws `fff` (`1526`, `_build_fff_slide` 1451).
- Suppression of standalone extras: `isInterleaveOnlySlide`, `applyInterleaveSuppression` (`auto-generate/route.ts:127–135, 678`).
- Editing today is elsewhere: Power Slot media in Slide Manager (`fields/PowerSlotsField.tsx`), FFF in Assignments. Counting: `slide-numbering.ts` 111–125.
- Overflow keys and ordering in Python: `full_generation.py` `build_slides_config` (iterates `_cards`, and overflow keys follow their base key).

**Change. Three MRs.**

**MR-1. Spacing function and per-extra target (Power Slots and FFF).**
- NEW `computeExtraPositions(primaryCount, extraCount)` in `interleave-positions.mjs` (keep the old function exported until nothing calls it). Rule: gap = `primaryCount / (extraCount + 1)`; extra *i* goes after `round(i × gap)` members (nearest, .5 rounds up), clamped to `1 … primaryCount − 1`; with one member or none, extras go before it; several extras can land after the same member and keep their order. Returns 1-based positions in the final list (`membersBefore + i`). Examples (write them as the test): `(10,2) → [4,9]`; `(10,3) → [4,7,11]`; `(5,1) → [4]`; `(3,3)` → all after member 1 or 2, never after 3; `(1,2)` → both extras before the only member; `(0,2)` → the extras alone.
- Settings key `Chapter.settings.deckExtras: [{ slideKey, target: "WEEKLY"|"RT"|"BOTH" }]` (Zod in the settings route; helper `resolveDeckExtras`). When absent: Power Slots → `WEEKLY` and FFF → `RT`, which is today's behaviour. New extras default to `BOTH`.
- The extra's on/off switch is the slide's `isEnabled` for **both** kinds (fix FFF to obey it).
- Python: the Weekly builder also draws an `fff` unit; the R&T builder also draws a `power_slot` unit (M01 adds the dispatch). Update `slide-numbering.ts` so Power Slots and FFF count in each section they join.
- **This changes Theme A decks that use extras** (the spacing formula). Say so in the release note.

**MR-2. Extras on the Seating page.**
- NEW panel under the order list: one row per extra with a summary (for Power Slots: slots, title and media status; for FFF: names), an on/off switch, a Weekly / R&T / Both choice, and the computed positions shown as results ("after Priya (member 4)"). No per-extra position inputs.
- Inline editing: reuse `PowerSlotsField` for media and titles; FFF members are chosen from a picker that writes the existing role designation (no new data). Detail controls open only when needed. An incomplete extra (no title or media, or FFF with nobody) is flagged, omitted from the deck with a plain warning (N01 style), and offers a direct fix.
- "Add another slide as an extra" (advanced chooser) is MR-3.

**MR-3. Any enabled slide as an extra.**
- A new unit `{ "__unit": "slide_ref", "slideKey": "<key>" }` in the card list. In `full_generation.build_slides_config`, when a card has `__unit == "slide_ref"`, emit the referenced slide's own configs (its base key and overflow keys) at that point, and skip that slide in the normal order (the same way interleave-only slides are skipped). Add `deckExtras` entries for any enabled slide key.
- A referenced slide that is disabled or invalid is omitted with a warning.
- Risk: this touches the Python ordering code. Ship behind a chapter flag (`settings.deckExtrasAnySlide`) until staging is proven.

**Failing tests first.**
- `tests/unit/interleave-positions.test.mjs` (extend): the examples above, plus: never a position after the last member; strictly increasing positions; extras stay in their given order.
- `tests/unit/rt-generator-fff-interleave.test.mjs` (update to the new spacing) and a new case: an FFF extra with `target: "BOTH"` is present in both Weekly and R&T lists; a disabled FFF slide produces none.
- `tests/unit/slide-numbering-power-slots.test.mjs` (extend): counts agree with the generator for `WEEKLY`, `RT`, `BOTH`.
- `ppt-service/tests/test_full_generation.py` (extend, MR-3): a `slide_ref` card puts the referenced slide between two member slides, and that slide is not repeated at its own position.
- `ppt-service/tests/test_unit_dispatch_both.py` (from M01): both builders draw both unit kinds.
- `src/app/(dashboard)/[chapterSlug]/seating/__tests__/ExtrasPanel.test.tsx`: shows positions as text; target change saves and is remembered; an incomplete extra shows a warning and a fix link.

**Verification.**
- (a) For a 10-member chapter with 2 Power Slots: `slide_keys_per_position` shows slots at positions 4 and 9. A second deck is identical (settings are remembered). `deck_geometry` on the extra slides.
- (b) **Showrunner** sets up Power Slots and FFF on Seating, picks "Both" for one, generates. **Chapter Admin** repeats. The tester checks nothing is left after the last member.
- (c) Page the Weekly and R&T sections in PowerPoint and read the "next presenter" lines around each extra.

**Size.** L (three MRs). **Depends on.** W5-A; M01 (dispatch); L08–L10 merged first (`rules-based.ts`). **Rollback.** Remove `deckExtras` (defaults return). Revert. The old spacing function stays exported until the contract MR.

---

### W5-D. The numbered "Weekly and R&T order" list

**Why.** Decided 8 Oct: there is no on-screen preview of the real order today. A numbered list beside the chart must use the same effective order as generation: members, extras and their destinations, timers, and the R&T field sequence (1-2-1s, Referrals, CEUs). It refreshes when membership, seating, extras or live layouts change, and lists omitted bad slides with persistent, specific warnings.

**Check on staging.** Compare what an admin can see today (`/ppt-builder`, Super Admin only; it also has a "Limit slides" box that overrides seating) with the real deck.

**Current code.** The cards are built inline in `rules-based.ts` (Weekly cards from about line 98, R&T cards from about line 185, to about 300). There is no shared function the page could call.

**Change.**
- Extract the card assembly into a pure `assembleMemberRuns({ members, powerSlots, fffAssignments, deckExtras, slipsByMember, ringColors })` (new file `src/lib/ppt/member-runs.mjs`). The generator and the page both call it, so they cannot drift.
- NEW `GET /api/chapters/[chapterId]/seating/order-preview` (`ppt.read`): returns `[{ position, kind: "WEEKLY"|"RT"|"POWER_SLOT"|"FFF"|"SLIDE", label, timerSeconds, warnings }]` for Weekly and R&T, from `loadEffectiveSeating` plus the extras config. Also returns omitted-slide warnings in the N01 shape.
- UI: `OrderList.tsx` next to the chart. "Referrals" and "Testimonials" are spelled out once. Refresh through React Query invalidation when seating, extras or layouts change.

**Failing tests first.**
- `tests/unit/member-runs.test.mjs`: 10 members and 2 Power Slots give the expected sequence; a disabled extra is absent; the last Weekly card has no next presenter (C8, 3 May).
- `src/app/api/chapters/[chapterId]/seating/order-preview/__tests__/parity.test.ts`: for a fixture chapter, the preview's names and order equal the `_cards` the generator builds (same function, asserted anyway).
- `src/app/(dashboard)/[chapterSlug]/seating/__tests__/OrderList.test.tsx`: renders a numbered list; warnings render as text.

**Verification.**
- (a) For Kronos, the list's order equals the generated deck's Weekly and R&T order (compare names to `slide_keys_per_position` plus the slide text).
- (b) **Showrunner** checks the list before generating. **VP** can read it.
- (c) Read the list with a screen reader.

**Size.** M. **Depends on.** W5-A, W5-C. **MR boundary.** One MR. **Rollback.** Revert; the generator keeps working (it now calls the extracted function; keep that part in the same MR and covered by the existing generator tests).

---

## 10. Exit

### X1. The LT21 rehearsal (exit test)

**Why.** This is the phase's exit criterion: an admin sets up a new theme and generates a correct deck with no code change.

**Preconditions.** M1, M2 and M3 are on staging. J09 and L01–L03 data paths are in place.

**Automated gate (before the human rehearsal).**
- `ppt-service/tests/test_lt21_synthetic_theme.py`: build a full deck from a made-up BASE_LAYOUT theme that differs from LT19 and LT20 in every data field — different keep-out zones, `memberGrid`, `titleStyle`, `statusBorder`, no page numbers, a different accent colour and font. Run the geometry checks (`geometry_checks`) over **every** slide family. Assert: no text or photo box inside a keep-out zone; photo sizes equal the derived sizes for each count 1…8; at least 0.10 in between text blocks; titles at the theme's size or shrunk to fit; rings at the theme's thickness; no code constant of LT20 appears (the test fails if a size from the LT20 table shows up when the theme asks for another).
- `tests/theme-lt21-rehearsal.spec.ts` (Playwright, staging): scripted version of the steps below, skipped unless `STAGING_ADMIN_*` variables are set.

**The human rehearsal on staging. No code change and no deploy during it.**
1. **Chapter Admin** opens Themes, copies LT20 as "LT21 rehearsal" (name prefilled).
2. Uploads a new background (a variant of the LT20 art with the header art in a different place), and sets the public logo.
3. Changes the title size and accent colour, turns page numbers off, sets the status border thickness, and adds safe areas by dragging rectangles (More options).
4. Reads the five automatic samples and the text checklist; fixes any warning.
5. Runs the normal Generate and Download with the draft selected (no second theme choice). Opens the deck.
6. Presses "Use this theme". Checks the scoreboard, the PIN page and a profile link: the new public logo shows.
7. Switches back to LT20. Generates. `deck_diff` against the P3-00 LT20 baseline: zero differing slides. The same for LT19 (Theme A).
8. **Showrunner** repeats steps 5–7 (switch and switch back).

**Pass rule.** Every step works from the screen. The deck passes `geometry_checks` on all slides. The two switch-back diffs are zero. Record screenshots and the diff output.

**Size.** M. **Depends on.** M1–M3 (and K10 for the Welcome photo if used). **MR boundary.** One MR with the synthetic-theme test and the Playwright spec. **Rollback.** None needed (tests only).

---

## 11. Hot files (merge-conflict traps)

| File | Edited by | Why it is a trap | Mitigation |
|---|---|---|---|
| `src/lib/ppt/chapter-layout-injection.ts` | J01, K04 | One resolver feeds generate, bundle and preview | J01 first; K04 rebases |
| `src/lib/ppt/generators/rules-based.ts` | L08, L09, L10, W5-A, W5-C, W5-D, M05 | Weekly, R&T, champions, clubs in one 700-line function | Merge in the order in section 2; extract in W5-D last |
| `src/lib/ppt/generators/designation-core.mjs`, `designation-slide-count.mjs`, `slide-numbering.ts`, `slide-health` | J05, K04, L10, W5-C | Counts must agree | One parity test per change |
| `src/app/layouts/LayoutsEditor.tsx` (1275 lines) | J01 MR-D, J04, J01-S, J02 | Toolbar, status, library in one file | Small edits, new files for new UI |
| `src/app/layouts/components/ThemeTab.tsx` (2088 lines) | J02 MR-4, J09, J13, M05 | Old theme UI | Build the new screen; delete ThemeTab sections only in J02 MR-4 |
| `src/lib/ppt/theme-presets.ts` | J02, J13 | Shared write path for the live theme | J02 MR-1 first |
| `src/lib/ppt/master-layout.ts` (zod) | J01 MR-C, J06 | Layout document schema | Optional keys only |
| `ppt-service/templates_weekly.py` (1945 lines) | M01, M02–M04, M05, W5-C | Weekly, R&T, FFF in one file | Order: M01, M02–M04, M05, W5-C |
| `ppt-service/reference_member_cards.py`, `standard_people.py` | L01–L03, J06 | Shared card geometry | L01–L03 MR-1 first |
| `src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx` (1585 lines) | K04, K05/K06 | Rows, menus, dialogs | K04 MR-3 does only copy parts |
| `prisma/schema.prisma` | J01, J02, J13, K04, K05/K06, W5-B | One file, many migrations | One migration per MR; rebase before generating the folder |

---

## 12. Not in this plan (and the later contract step)

- **J11** LT20 follow-ups (video posters, unreadable-video fallback, undo the 2.5881 keep-out change) and **J12** (reference decks) are not asked for here. J08 is inside J02.
- **M06 / M08** (R&T order, timers in every order) are Phase 1 bug work. M01 re-checks them.
- **C01–C04** (Showrunner permission mapping, default roles) are Phase 4. K06 uses `ppt.edit` meanwhile (B8).
- **Contract MRs** (after M2 is stable for at least one release and two weeks, and only with the owner's go-ahead): drop `SlideDefinition.appliedLayoutSnapshot` and `Chapter.activeLayoutSnapshot` (and the `PresentationSlide` copy if the Presentation Deck mode is removed); drop the per-role `RoleDefinition.displayMode` / `maxPerSlide` use sites; remove the 410 stubs; drop `SeatingPowerTeamMember`; remove the hard-coded Kronos logo constant; remove the old interleave function; remove title-size constants in `theme_titles.py` once the LT20 preset carries `sizeOverrides`.

---

## 13. Drift gate

This plan reads `gitlab/next` at `1abb6598`. Before starting each task, if more than a day has passed or `next` moved, re-run `cd G:/Projects/GoGreen && git fetch gitlab && MSYS_NO_PATHCONV=1 git grep -n "<symbol>" gitlab/next -- <path>` for the symbols the task names. If a symbol or file moved, fix the reference in the MR and carry on. If a task's premise changed (for example Phase 2 already removed a control, or a "hypothesis" turned out false), say so in the MR and adjust. Do not rebuild something the check shows already works.
