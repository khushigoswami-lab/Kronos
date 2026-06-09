# PPT Round 10 — Clone Exact Replica + Add Slide 5-Option Redesign + Play Tile Refresh

> **Mode**: Planning only. Execution + verification happen in a SEPARATE fresh chat.
>
> **Predecessor**: Round 9 (section block enforcement + Move-to-section menu) shipped + verified. Section blocks contiguous; UI section ordering canonical; drag + Move-menu both update displayOrder via flat-section-block invariant.

---

## Context

User reported three distinct issues:

1. **Cloned slides are not exact replicas.** Audit confirmed: clone API copies most fields verbatim BUT does NOT replicate `RoleSlideMapping` (designation linkage). User also reports asset (image/video/pptx) doesn't show on clones AND title comes back wrong/blank in some cases. Net: clone fidelity is partial.

2. **Add Slide dialog needs 5 distinct options** (not the current 4-template flat picker):
   - **a)** Blank + theme chrome + optional title (top) + optional center body text
   - **b)** Same as (a) plus a single image upload
   - **c)** Same as (a) plus designation (single-member or multi-member) — Member/VP edits via /designations
   - **d)** Same as (a) plus video upload — full-bleed OR themed (chosen at create, editable later)
   - **e)** Same as (a) plus PPT upload — clickable hyperlink to launch the embedded .pptx

3. **The current `external_pptx` "Start Presentation" tile is too bulky** — fills ~half the slide body in a giant red rectangle. Need a refined design that's smaller but still unmistakable to the Showrunner during slideshow.

User-locked decisions (2026-05-07):
- Clone scope: replicate everything; no drift. RoleSlideMapping + assets + title + every field.
- Option-a layout: two separate optional fields (title at top + body text in center). Both editable via pencil. Either may be blank.
- Option-d full-bleed/themed: chosen at create time, togglable later via pencil edit.
- Option-e ppt linking: hyperlink-only (Start Presentation button opens uploaded .pptx). No inline-embed, no slide-N targeting.
- Play tile redesign: compact pill ~5.5" × 1.1", brand red fill, white play icon + "Start Presentation" text. Subcaption "Click to play in slideshow mode" stays beneath.
- All 5 Add Slide options support an OPTIONAL universal title field that renders at top.

The intended outcome:
- Cloning any slide produces a deck-render-identical copy. /designations linkage carries over. Image/video/pptx assets render. Title matches source.
- Add Slide dialog presents 5 visually distinct option cards; each option exposes its config fields inline; title field universal.
- The Networking Education / external-PPT slides feel proportionate, not 90s-billboard.

---

## Pre-flight — DONE during planning (2026-05-07). Locked baseline below.

### A. gitlab/main HEAD

Current main: post-Round-9 (section block enforcement + Move menu shipped). Round 9's `SLIDE_SECTIONS` canonical 22-entry array + `flattenIntoSectionBlocks` helper + Move-to-section DropdownMenu + AddSlide section-end placement + section-block migration are all live.

### B. Clone API current state (verified 2026-05-07)

[src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts](../../src/app/api/chapters/\[chapterId\]/slide-definitions/\[slideId\]/clone/route.ts) (~60 lines):

| Field | Cloned? | Notes |
|---|---|---|
| `id` | new UUID | OK |
| `slideKey` | `<source>__clone_<ts>` | OK (suffix needed for uniqueness) |
| `label` | `<source.label> (Copy)` | OK |
| `slideType` | copied | OK |
| `section` | copied | OK |
| `templateKey` | copied | OK |
| `isEnabled` | copied | OK |
| `isCustom` | force `true` | OK |
| `config` | full JSON copied verbatim | **Risk** — asset paths reused; per-slideKey assets may not resolve |
| `displayOrder` | `source.displayOrder + 1` (Round 9-aware) | OK |
| `chapterId` | copied | OK |
| **`RoleSlideMapping`** | **NOT replicated** | **Bug** — designation slides lose role binding |
| **Asset files** | **NOT physically copied** | **Risk** — clone references source's asset path |

### C. Add Slide dialog current state

[src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) lines 358-521 (post-Round 6 M22 simplification):
- Slide Name (text)
- Section (Select from canonical SLIDE_SECTIONS)
- Insert After (Select)
- Template (4 options: image_slide / title_only / text_content / big_value)
- Hardcoded `slideType: STATIC`
- Round 6 added the `blank` template at [ppt-service/templates_blank.py](../../ppt-service/templates_blank.py) — pure-chrome, no fields.

The current dialog does NOT cover: video upload, pptx upload, designation slide creation, image upload at create time, or body-text input. Users currently have to (1) create a blank slide, (2) edit it via pencil to add config. Round 10 changes this.

### D. Existing Python templates relevant to M31

[ppt-service/slide_templates.py](../../ppt-service/slide_templates.py) TEMPLATE_MAP (lines 34-61):
- `blank` (Round 6 M22) — pure theme chrome only, no fields. **Needs extension** to support optional title (top) + optional body text (center).
- `image_slide` ([templates_misc.py](../../ppt-service/templates_misc.py) ~line 542) — title + image + `full_slide` flag. Already covers Option b.
- `single_person` / `multi_person` / `grid` — render members from RoleSlideMapping. Already cover Option c (DESIGNATION slideType + role link via /designations).
- `video` ([templates_content.py](../../ppt-service/templates_content.py) lines 73-101) — title + video_path. **Needs extension** to honor a `full_bleed` config flag (when true: video covers entire slide, no chrome / title).
- `external_pptx` ([templates_content.py](../../ppt-service/templates_content.py) lines 104-173) — title + pptx_path + clickable button. Already covers Option e. **M32 redesigns the visual treatment of the button** (it's currently the bulky red rectangle).

### E. Postgres + PPT trigger (unchanged)

```
SSH:        ssh bni@192.168.2.25
DB exec:    docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "<sql>"
PPT host:   kronos-ppt-service-1
Latest deck: /app/static/downloads/BNI_Kronos_Meeting_*.pptx
Trigger:    curl -k -X POST -H "Content-Type: application/json" \
              -d '{"chapterId":"612ceca3-d861-473f-981e-45e24f249c9b"}' \
              https://kronos.letsdoitsmartly.com/api/ppt/auto-generate
```

### Drift gate at execution start

If execution runs > 24h after 2026-05-07: confirm gitlab/main HEAD + Round 9 section blocks + clone-API line numbers + templates_content.py line numbers. Surface a one-line delta only on real drift.

---

# Round 10 Implementation Plan

## Strategy

THREE MRs, all parallelizable in a single Wave A. Independent files, independent verification surfaces.

| MR | Branch | Worktree | Scope |
|---|---|---|---|
| **M30** | `fix/clone-exact-replica` | `.worktrees/r10-clone-fix/` | Issue 1 — Clone replicates RoleSlideMapping; assets + title verified rendering identically |
| **M31** | `feat/add-slide-five-options` | `.worktrees/r10-add-slide-5opt/` | Issue 2 — Add Slide dialog UX rework; template extensions for blank-with-text + video full_bleed; universal title |
| **M32** | `feat/external-pptx-play-tile-refresh` | `.worktrees/r10-play-tile/` | Issue 3 — `external_pptx` template visual redesign (bulky red rectangle → compact pill) |

**Sequencing**: NONE. M31 Option e references templates_content.py::external_pptx which M32 redesigns. If M31 merges first, Option-e slides briefly render with old visual until M32 lands. Acceptable — both ship within the same Wave A window.

### Files (locked 2026-05-07)

#### M30 — Clone Exact Replica

| File | Change | Type |
|---|---|---|
| [src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts](../../src/app/api/chapters/\[chapterId\]/slide-definitions/\[slideId\]/clone/route.ts) | After SlideDefinition.create, query source's RoleSlideMapping rows + create matching rows pointing at clone's slideKey (preserve roleDefinitionId, templateKey, displayMode, displayOrder). Return clone + count of mappings replicated. | MODIFY |
| `tests/unit/r10-clone-rolemapping.test.ts` | NEW — clone of designation slide replicates all RoleSlideMapping rows. | CREATE |
| `tests/unit/r10-clone-asset-paths.test.ts` | NEW — clone's config.image / .video_path / .pptx_path references the same path as source AND the path is resolvable post-clone. | CREATE |
| `tests/unit/r10-clone-title-renders.test.ts` | NEW — for every templateKey (single_person, sponsor_card, image_slide, video, external_pptx, blank), clone's rendered title in the deck matches source's. | CREATE |

**Stage 1 — Investigation subagent (read-only, ~30 min)**:

Reproduce the user's reported failures locally:

1. Spin up local dev stack. Pick a Kronos chapter snapshot (or seed minimal).
2. **Designation clone**: Clone the President slide. Confirm post-clone:
   - SlideDefinition row exists, isCustom=true, config matches source.
   - RoleSlideMapping rows exist for the new clone (currently DON'T per audit). Identify the gap.
   - Open /designations — does the cloned slide show the President role link? (likely no.)
3. **Image clone**: Clone an image_slide. Confirm post-clone:
   - config.image (or config.photo) path matches source.
   - In the rendered deck, the clone's image renders. If NOT, investigate: where does the asset path resolution happen? Is the path absolute (/uploads/...) or relative (/uploads/<slideKey>/...)? Where is the asset physically stored?
4. **Video clone**: Same as image but for video_path.
5. **PPTX clone**: Same for pptx_path.
6. **Title regression**: Clone a Birthday Announcement (currently disabled in Kronos; enable temporarily). Confirm post-clone:
   - config.title is populated correctly. If blank/null, identify why (Round 6 M19 should have handled this). Is it a different code path for non-DATA_DRIVEN clones?
   - In the rendered deck, the clone's title renders identically.
7. Summarize: what specifically is the asset-path failure mode? What specifically is the title regression cause? Report back with concrete fix targets.

**Stage 2 — Fix subagent (write, ~1 hr)**:

Based on Stage 1 findings:
- **RoleSlideMapping replication** (always): in clone route after SlideDefinition.create, batch-create matching mappings.
- **Asset path strategy** (per Stage 1):
  - If assets are stored at chapter-scoped paths (no slideKey in path), clone is FREE — it inherits source's path. Verify only.
  - If assets are stored at slide-scoped paths (slideKey in path), clone needs to either (a) physically copy the asset files to the clone's slideKey-scoped path, OR (b) re-write config paths to point at source's storage. Pick whichever is simpler + correct.
  - Document the choice in the migration / clone API comment.
- **Title fix** (per Stage 1): if a code path bypasses Round 6 M19's customSlideDefs default, broaden the fallback OR populate config.title at clone time from source.config.title || source.label.replace(/ \(Copy\)$/, '').
- All other fields: spot-check that the cloned SlideDefinition is byte-for-byte identical to the source minus (id, slideKey, label-with-Copy-suffix, displayOrder, isCustom).

#### M31 — Add Slide 5-Option Redesign

| File | Change | Type |
|---|---|---|
| [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) `AddSlideDialog` (lines 358-521) | Full UX rework. Replace flat form with 2-step picker: (1) 5-card option grid → (2) per-option config fields. Universal title field on step 2. | MODIFY |
| `src/components/slide-manager/AddSlideOptionCard.tsx` | NEW — visual card for each option: icon + label + description + click-to-select. | CREATE |
| `src/components/slide-manager/AddSlideStep2Form.tsx` | NEW — per-option config fields (text body, image upload, video upload + full_bleed toggle, pptx upload, designation kind selector). Plus universal optional title field. | CREATE |
| [src/app/api/chapters/[chapterId]/slide-definitions/route.ts](../../src/app/api/chapters/\[chapterId\]/slide-definitions/route.ts) (POST) | Accept new payload shape with option + config fields; place new slide at end of chosen section (Round 9 invariant). | MODIFY |
| [ppt-service/templates_blank.py](../../ppt-service/templates_blank.py) | Extend `build_blank_slide` to accept optional `title` + `body_text` data fields. Render title at top (40pt RED) when present. Render body_text centered (24pt dark gray) when present. Both optional. | MODIFY |
| [ppt-service/templates_content.py](../../ppt-service/templates_content.py) (`video` template) | Honor `data["full_bleed"]` boolean. When true: skip title + theme chrome; place video edge-to-edge (0,0 → 13.33×7.5). When false: keep current themed render. | MODIFY |
| `tests/unit/r10-add-slide-step1-cards.test.tsx` | NEW — render dialog, assert 5 cards, click each → step 2 with right context. | CREATE |
| `tests/unit/r10-add-slide-step2-config.test.tsx` | NEW — for each option, assert correct config fields render + submit payload shape. | CREATE |
| `tests/unit/r10-add-slide-universal-title.test.tsx` | NEW — title field is editable + optional in all 5 options. | CREATE |
| `ppt-service/tests/test_blank_with_text.py` | NEW — `build_blank_slide` with title only / body only / both / neither. | CREATE |
| `ppt-service/tests/test_video_full_bleed.py` | NEW — `build_video_slide` with `full_bleed=true` produces edge-to-edge video; `false` keeps chrome. | CREATE |

**Option-to-template mapping** (locked):

| Option | templateKey | slideType | Extra config | Notes |
|---|---|---|---|---|
| a — Blank + center text | `blank` (extended) | STATIC | `title?`, `body_text?` | Both fields optional. Title renders at top (40pt RED). Body_text renders centered (24pt dark gray). |
| b — Blank + image | `image_slide` (existing) | STATIC | `title?`, `image` (file upload), `full_slide` | If full_slide=false, image renders inside body region. Title at top. |
| c — Designation | `single_person` OR `multi_person` (existing) | DESIGNATION | `title?`, `kind: "single"|"multi"` | At create, user picks single/multi → templateKey = single_person or multi_person. After save, user assigns role via /designations. |
| d — Video | `video` (extended) | STATIC | `title?`, `video` (file upload), `full_bleed` (boolean) | full_bleed toggle determines layout. Editable later via pencil. |
| e — PPT embed | `external_pptx` (existing, redesigned in M32) | STATIC | `title?`, `pptx` (file upload) | Click in slideshow → launches uploaded .pptx. M32 redesigns the visual. |

**Step-2 universal title field**: a single `<Input placeholder="Optional — slide title shown at top">` rendered above each option's specific config block. Empty submits as null/empty config.title; non-empty stores as config.title. Editable later via pencil.

**File upload handling**: image (b), video (d), pptx (e). Reuse the existing chapter-scoped upload endpoint (per Round 6 audit). Confirm endpoint accepts the file types; add MIME validation if missing. Files stored under `/uploads/<chapter>/<slideKey>/<filename>` (or whatever scope the existing endpoint uses).

#### M32 — Play Tile Visual Refresh

| File | Change | Type |
|---|---|---|
| [ppt-service/templates_content.py](../../ppt-service/templates_content.py) `external_pptx` template (lines 104-173) | Replace the bulky red rounded-rectangle button with a compact red pill: ~5.5" × 1.1", centered horizontally at vertical position ~3.5"-4.6", brand red fill (#C8102E or whatever theme.RED is), 4pt radius, white play icon (~0.5") on left, "Start Presentation" 28pt bold white on right. Existing subcaption "Click to play in slideshow mode" stays at ~5.0" Y. Click hyperlink target unchanged. | MODIFY |
| `ppt-service/tests/test_external_pptx_play_tile.py` | NEW — assert button shape dimensions (~5.5" wide, ~1.1" tall, NOT 9.5" × 4.5"). Assert hyperlink target preserved. Assert subcaption present. | CREATE |

**Visual treatment** (per ui-ux-pro-max + frontend-design loaded earlier):
- Brand red fill (consistent with existing theme.RED).
- White play icon (lucide-style triangle inside thin square, ~0.5"). Reuse the existing white play-icon shape if already drawn in templates_content.py; otherwise draw via add_shape.
- "Start Presentation" — 28pt, Bold, white, vertically centered in pill, padding-left after icon.
- Pill placed centered horizontally; vertical center of pill at ~4.0" Y (within the body region).
- Subtle drop-shadow effect (Powerpoint's built-in `slide.shadow_format` if available; otherwise skip — minor).
- No emoji icons. SVG-equivalent shape via python-pptx's add_shape primitives.

**Why these dimensions**: 5.5" × 1.1" = ~21% of slide area (vs current 9.5" × 4.5" = ~57%). Big enough for the Showrunner to spot at a glance during slideshow; small enough to leave room for the title + brand chrome to breathe.

---

## Verification (per MR)

### M30 — Clone Exact Replica

1. **Designation clone**: clone Mentor Coordinator (or any DESIGNATION slide). DB query:
   ```bash
   ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "
     SELECT s.\"slideKey\", s.section, s.\"isEnabled\", s.\"templateKey\",
            (SELECT COUNT(*) FROM \"RoleSlideMapping\" m WHERE m.\"slideId\" = s.\"slideKey\") AS mapping_count
     FROM \"SlideDefinition\" s
     WHERE s.\"chapterId\" = (SELECT id FROM \"Chapter\" WHERE slug='\''kronos'\'')
       AND s.label LIKE '\''%Mentor Coordinator%'\'';"'
   ```
   Source has N mappings → clone has same N mappings.

2. **Image clone**: clone an image_slide → trigger fresh deck → python-pptx-inspect → confirm clone's image shape exists with the SAME image bytes/source as the original. NO blank image slot.

3. **Video clone**: same shape. Confirm video plays from the cloned slide's slot.

4. **PPTX clone**: same. Confirm Start Presentation hyperlink works on the clone.

5. **Title clone**: for each templateKey, clone source → render → confirm cloned slide's title in the deck matches source's title (no blank, no "(Copy)" suffix in the rendered text).

6. **Other-field exact-replica**: SQL diff the source vs clone rows; confirm only id/slideKey/label/displayOrder/createdAt/updatedAt/isCustom differ.

### M31 — Add Slide 5-Option Redesign

1. **Step 1 cards visible**: Open Add Slide. Five cards render with icons/labels/descriptions. Each clickable.

2. **Per-option config**:
   - a: title input + body_text textarea, both optional. Submit with both blank → blank slide created. Submit with both filled → blank slide with title at top + centered body text in deck.
   - b: title + image upload + full_slide toggle. Submit → image_slide template, image renders.
   - c: title + single/multi radio. Submit → single_person OR multi_person, slideType=DESIGNATION. Then go to /designations, link a role. Confirm role assignment renders members.
   - d: title + video upload + full_bleed toggle. Submit (full_bleed=true) → video edge-to-edge, no chrome. Submit (full_bleed=false) → video inside body. Toggle via pencil dialog later, regen → re-renders correctly.
   - e: title + pptx upload. Submit → external_pptx template; in slideshow mode, click pill button → launches .pptx.

3. **Universal title**: every option's step 2 has the optional title field. Leave blank → no title rendered. Fill → title at top.

4. **Section placement (Round 9 invariant)**: new slide lands at end of chosen section block.

5. **Edit later via pencil**: every option's slide is editable via pencil (existing SlideContentPanel). Updating fields persists + regen.

### M32 — Play Tile Visual Refresh

1. python-pptx-inspect any external_pptx slide. Assert button shape dimensions ≤ 6" × 1.5" (no longer the bulky 9.5" × 4.5"). Assert button vertical position > 3" Y (not filling the body).

2. Visual screenshot of the rendered slide vs the user's submitted screenshot. Confirm: title has more breathing room; pill is centered; subcaption visible below pill.

3. Hyperlink target preserved — clicking the pill in slideshow mode opens the embedded .pptx.

4. **Regression check**: rendered title (40pt RED at top) unchanged. Footer (GROW BEYOND) unchanged. #growbeyond + BNI KRONOS logos unchanged.

### Cross-cutting regression gate (post all 3 MRs)

- Round 4 M8 Power Slot interleave + media embed.
- Round 4 M9 FFF interleave + standalone suppress.
- Round 6 M19 cloned President title (now reinforced by M30).
- Round 6 M22 Add Slide blank dialog (M31 redesigns this surface — old shape goes away).
- Round 8 sticky save bar (no change).
- Round 9 section block enforcement + Move-to-section menu (no change).
- /designations editor (M30 strengthens linkage; existing flow unchanged).
- Edit dialog (`SlideContentPanel`) — M31 adds new config fields; verify existing edit flows unchanged.

---

## Cross-cutting "trap files"

- [src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts](../../src/app/api/chapters/\[chapterId\]/slide-definitions/\[slideId\]/clone/route.ts) (M30) — narrow scope; do NOT touch unrelated logic.
- [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) (M31) — extract the new dialog into separate components to keep page.tsx readable. Do NOT touch the slide list, edit dialog, drag, Move-menu, AddSlide-section-end placement (Round 9 invariants).
- [ppt-service/templates_content.py](../../ppt-service/templates_content.py) (M31 video full_bleed + M32 external_pptx) — two changes in same file. Coordinate so M31 + M32 don't collide on merge. Tests catch any regression.
- [ppt-service/templates_blank.py](../../ppt-service/templates_blank.py) (M31 option a extension) — keep backward compat: when called with no data fields, render exactly as Round 6 M22 (pure chrome).
- File upload endpoint (M31 b/d/e) — verify MIME accept-list before submit. Reject unsupported file types early.
- No DB migration in this round. Schema unchanged.

---

## Required reading for the execution chat

- This plan in full.
- [src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts](../../src/app/api/chapters/\[chapterId\]/slide-definitions/\[slideId\]/clone/route.ts) — M30 surface.
- [prisma/schema.prisma](../../prisma/schema.prisma) — SlideDefinition + RoleSlideMapping models.
- [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) — M31 surface (existing dialog).
- [ppt-service/templates_blank.py](../../ppt-service/templates_blank.py) — Round 6 M22 baseline; M31 option a extends it.
- [ppt-service/templates_content.py](../../ppt-service/templates_content.py) lines 73-173 — `video` + `external_pptx` templates; M31 option d + M32 modify these.
- [ppt-service/templates_misc.py](../../ppt-service/templates_misc.py) `image_slide` (~line 542) — M31 option b reuses as-is.
- [ppt-service/templates_person.py](../../ppt-service/templates_person.py) `single_person` + `multi_person` — M31 option c reuses as-is.
- `docs/AGENT_EXECUTION_GUIDE.md` — worktree + MR + deploy patterns.
- Prior rounds for invariants: Round 6 (M19, M22), Round 8 (sticky bar), Round 9 (section blocks + Move menu).

---

## Skill stack (mandatory)

- `superpowers:using-superpowers`
- `superpowers:executing-plans` — read this plan as spec; do NOT re-plan.
- `superpowers:using-git-worktrees`
- `superpowers:subagent-driven-development` — orchestrator mode. M30 has TWO sequential subagents (Stage 1 read-only, Stage 2 fix). M31 + M32 each have one write subagent.
- `superpowers:dispatching-parallel-agents` — Wave A dispatches M30 + M31 + M32 in parallel.
- `superpowers:test-driven-development` — red-green for all 11 test files (3 M30 + 5 M31 unit + 2 M31 Python + 1 M32 Python).
- `superpowers:verification-before-completion` — manual prod round-trip mandatory per MR.
- `superpowers:debugging` — M30 Stage 1 systematic asset-path narrowing.
- `frontend-design:frontend-design` — applied to:
  - M31 step-1 5-card option grid (visual hierarchy, icons, hover, accessibility).
  - M31 step-2 per-option forms (label clarity, file-upload affordance, optional-title placement).
  - M32 pill button geometry + brand-red usage (avoid scale-transform hover, ensure contrast).
- `ui-ux-pro-max` — applied to:
  - M31 dialog (consistency with /designations + sticky bar pattern from Round 8).
  - M31 option-card touch targets (44pt minimum).
  - M32 button dimensions (Showrunner-spotting + size proportionality).
  - Light/dark theme review (existing /slide-manager dark; option cards must work in both).

### Skill cheat sheet

| MR | Subagents | TDD | Verify | UI design |
|---|---|---|---|---|
| M30 | 2 (Stage 1 investigation + Stage 2 fix) | 3 unit tests | manual prod clone round-trip | n/a |
| M31 | 1 write subagent | 5 UI + 2 Python tests | manual 5-option round-trip + edit-later | **YES — frontend-design + ui-ux-pro-max** |
| M32 | 1 write subagent | 1 Python test | screenshot vs current | **YES — frontend-design + ui-ux-pro-max** |

---

## Execution discipline

- ALL coding, testing, verification done by subagents. Main agent stays orchestrator.
- No raw deck inspection in main context. Subagents return concise summaries.
- **AUTONOMY MANDATE**: do NOT wait for user verification. Self-verify via `curl -k`, SSH DB, GitLab pipeline polls, python-pptx, Playwright headless.
- Pre-flight is DONE. Drift gate at execution start only if > 24h elapsed.
- Surface ONE final report per MR when merged + deployed + verified.
- After all 3 MRs merge + verify: update memory + archive plan to `docs/plans/archive/2026-05/`. Mark Round 10 RESOLVED.
- **Carve-out**: still pause for confirmation before genuinely destructive actions per CLAUDE.md.

---

## Open items — ALL RESOLVED 2026-05-07

| Item | Resolution |
|---|---|
| Clone "exact replica" scope | Replicate RoleSlideMapping; preserve assets (Stage 1 investigates path strategy); fix any remaining title regression; spot-check every other field. |
| Option a body text vs title | Two separate optional fields — title at top, body_text in center. Both editable independently. |
| Option d full-bleed/themed timing | Chosen at create (toggle in step-2 form); editable later via pencil. |
| Option e ppt linking | Hyperlink-only (Start Presentation button → opens uploaded .pptx). No inline-embed; no slide-N targeting. |
| Universal title field | Optional in every option's step 2; renders at top when present. |
| Play tile redesign | Compact pill ~5.5" × 1.1", brand red fill, white play icon + 28pt bold "Start Presentation". |
| Sequencing M30 vs M31 vs M32 | None. All parallel in Wave A. |
| DB migration | None this round. |

---

## Post-merge cleanup

1. Move this plan to `docs/plans/archive/2026-05/` once all 3 MRs verify in prod.
2. Update `MEMORY.md` + `project_pending_features.md` with Round 10 shipped state. Note: "clone now exact replica (RoleSlideMapping + assets + title); Add Slide redesigned to 5-option picker; external_pptx visual modernized".
3. If user has more changes coming, start Round 11.

---

## Fresh-chat execution prompt (paste into a new Claude Code chat in d:\Projects\GoGreen)

> Execute Round 10 of PPT fixes per the plan at `docs/plans/2026-05-07-ppt-round10-clone-add-slide-play-tile.md`. Round 9 (section block enforcement + Move-to-section menu) is fully shipped + verified. THREE MRs to ship in parallel: M30 (clone exact replica), M31 (Add Slide 5-option redesign + universal title + template extensions), M32 (external_pptx play-tile visual refresh).
>
> **Step 0 — Skill stack** (mandatory):
> - `superpowers:using-superpowers`
> - `superpowers:executing-plans` (read the plan as spec; do NOT re-plan)
> - `superpowers:using-git-worktrees`
> - `superpowers:subagent-driven-development` (M30 = TWO sequential subagents Stage 1 + Stage 2; M31 + M32 each = 1 write subagent)
> - `superpowers:dispatching-parallel-agents` (Wave A dispatches M30 Stage 1 + M31 + M32 simultaneously)
> - `superpowers:test-driven-development` (red-green; 11 test files total)
> - `superpowers:verification-before-completion`
> - `superpowers:debugging` (M30 Stage 1 systematic narrowing of asset-path + title regression)
> - `frontend-design:frontend-design` + `ui-ux-pro-max` (M31 option cards + step-2 forms; M32 pill button geometry)
>
> Read `docs/AGENT_EXECUTION_GUIDE.md` once at start.
>
> **Step 1 — Pre-flight**: ALREADY DONE (see plan's Pre-flight section). If > 24h elapsed since 2026-05-07, dispatch a quick re-verify (gitlab/main HEAD + clone-API line numbers + templates_content.py line numbers) and diff vs locked baseline; halt and report only if drift detected.
>
> **Step 2 — Wave A** (3 parallel worktree subagents):
> - **M30** at `.worktrees/r10-clone-fix/` on branch `fix/clone-exact-replica`. Stage 1 reproduces all 3 reported issues (designation linkage missing, asset paths failing, title blank) per plan. Reports findings. Stage 2 ships the fix with TDD (3 unit tests).
> - **M31** at `.worktrees/r10-add-slide-5opt/` on branch `feat/add-slide-five-options`. TDD all 7 test files (5 UI + 2 Python). Six pieces: extract AddSlideDialog into 2-step picker, create 5 option cards, create per-option step-2 form, extend templates_blank.py for title+body, extend templates_content.py video for full_bleed, wire POST API to accept new payload + Round 9 section-end placement.
> - **M32** at `.worktrees/r10-play-tile/` on branch `feat/external-pptx-play-tile-refresh`. TDD 1 Python test. Replace bulky red rectangle in templates_content.py::external_pptx (lines 104-173) with compact 5.5"×1.1" red pill, white play icon + 28pt bold "Start Presentation". Subcaption + hyperlink unchanged.
>
> Each MR: TDD → pre-push gate `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build` (+ `cd ppt-service && python -m pytest tests/<file>.py -v` for Python) → push → MR via `https://192.168.2.30/api/v4/projects/1/merge_requests` (curl `-k` + `PRIVATE-TOKEN`) → poll pipeline → merge after green. Branch + MR titles in plan.
>
> **Step 3 — End-to-end verification on prod**: after all 3 MRs merge AND prod deploys (`ssh bni@192.168.2.25 docker compose ps`), execute the per-MR verification checklists from plan + cross-cutting regression gate. Use Playwright for headless dialog + slide-manager interactions. Trigger fresh deck regen via `curl -k -X POST -H "Content-Type: application/json" -d '{"chapterId":"612ceca3-d861-473f-981e-45e24f249c9b"}' https://kronos.letsdoitsmartly.com/api/ppt/auto-generate`. SSH + python-pptx-inspect for deck regression.
>
> Postgres: `ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "<sql>"'`.
>
> **AUTONOMY MANDATE — DO NOT WAIT FOR ME**:
> - Do NOT pause on any verification step. Self-verify via `curl -k`, SSH DB, GitLab pipeline polls, python-pptx, Playwright.
> - If a verification step fails: dispatch a fix subagent, ship a hotfix MR, re-verify. No user pause.
> - Update memory + archive the plan to `docs/plans/archive/2026-05/` once all checks pass.
> - Send the user exactly ONE final report at the end (which 3 MRs merged + deploy SHA + clone verification (designation + image + video + pptx + title) + 5-option Add Slide round-trip + Play tile screenshot vs old + caveats).
> - **Carve-out**: still pause for confirmation before genuinely destructive actions per CLAUDE.md.
>
> The plan has all file paths, line ranges, props, test names, template extensions, and verification queries pre-locked. Read it once at start, then execute. Begin with Step 0.
