# PPT-Builder & Slide-Manager Changes — Plan (DRAFT)

## Decision Summary (locked before change list received)

| # | Decision | Choice |
|---|----------|--------|
| 1 | Plan structure | Hybrid: by page → atomic tasks (with deps) → execution waves |
| 2 | TDD | Per `superpowers:test-driven-development` for non-trivial logic |
| 3 | Verification gate | `npm run lint` + `npx tsc --noEmit` + `npm run test:unit` + manual screenshot/curl per `superpowers:verification-before-completion` |
| 4 | Branch | Single `feat/ppt-pages-overhaul` in `.worktrees/ppt-pages-overhaul/` |
| 5 | MR | Single MR to GitLab CE |
| 6 | Plan location | Harness path (this file) + final copy at `docs/plans/2026-04-27-ppt-pages-overhaul.md` so the new chat sees it in the worktree |
| 7 | Working-tree WIP | All untracked items unrelated; ignore (do NOT touch the seating, profile-refresh plan, or untracked migrations) |
| 8 | Rollback | Rely on pipeline auto-rollback per CLAUDE.md; no per-task rollback notes |

## Implementation Plan

> 12 changes received so far (more coming). Each task lists files in scope, dependencies, TDD steps, and a verification gate. Tasks with no dependencies group into parallel **execution waves** — see section after the task list.

### Global skill directives (apply to every task)

Subagents executing tasks that touch visual output **must invoke** these skills before making changes:

- **`ui-ux-pro-max`** — for any task that affects how something looks (PPT slide layout, slide-manager UI, color/typography choices). Required for C1, C2, C3, C6, C7, C9, C11, C12 (and any future UI/visual change).
- **`frontend-design:frontend-design`** — for any task that creates or modifies React components in `src/app/`, `src/components/`, or fields under `src/app/(dashboard)/slide-manager/fields/`. Required for C2 (slide-manager video field surfaces), C7 (SlotListField date picker), and any future UI change.
- **`superpowers:test-driven-development`** — required for every task with non-trivial logic (C7, C8, C9, C10, C11, C12). Write failing test first, then implement.
- **`superpowers:verification-before-completion`** — required for every task before marking done. Evidence-based verification (screenshot, command output, DB query result) — not just "looks good".

Subagents are free to skip a skill only when it's clearly inapplicable (e.g. `frontend-design` is irrelevant to a Python-only template tweak).

### C1 — Replace welcome-slide BNI logo with transparent PNG
- **User-supplied asset**: user will drop `bni_logo.png` (transparent background) at repo root `d:\Projects\GoGreen\bni_logo.png`. **WAIT for user confirmation before starting this task.**
- **Files in scope**:
  - replace `ppt-service/static/assets/bni_logo.png` (current 304×166 PNG, 2.2 KB)
- **Reusable utilities**: none — pure asset swap; [build_welcome_slide()](ppt-service/templates_content.py#L19) at lines 41–50 adds the picture from `BNI_LOGO` constant; no code change needed.
- **Dependencies**: none
- **Steps**:
  1. Verify the dropped file: `file d:\Projects\GoGreen\bni_logo.png` should report PNG with `RGBA` channels (alpha present)
  2. Backup existing: `git mv ppt-service/static/assets/bni_logo.png ppt-service/static/assets/bni_logo.old.png` (in case rollback needed before commit)
  3. Move new asset: `mv d:\Projects\GoGreen\bni_logo.png ppt-service/static/assets/bni_logo.png`
  4. Confirm dimensions are reasonable (close to 304×166 keeps existing layout math; if very different aspect, adjust `center_logo_w/h` in [templates_content.py:41-50](ppt-service/templates_content.py#L41))
  5. Delete `bni_logo.old.png`
- **TDD**: not applicable (binary asset)
- **Verification**: generate a welcome slide via `/ppt-builder` auto-generate → screenshot the slide → confirm BNI logo blends with theme background, no white box visible
- **Wave**: 1 (independent)

### C2 — Add video upload field to Title/Gold/Silver Sponsor Video slides
- **Background**: `slide_05b_title_sponsor_video`, `slide_40_gold_sponsor_video`, `slide_49b_silver_sponsor_video` exist in [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) catalog but have NO entries in [ppt-service/meeting_config.py](ppt-service/meeting_config.py), so the slide-manager UI cannot expose a video upload field. Adding entries will surface the editor.
- **Files in scope**:
  - [ppt-service/meeting_config.py](ppt-service/meeting_config.py) — add 3 new entries with `template: "video"` and a `video_path` field
- **Reusable utilities**: existing `video` template at [templates_content.py build_video_slide()](ppt-service/templates_content.py); existing field type `video` already supported by [src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx](src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx)
- **Dependencies**: none
- **Steps**:
  1. Add Python entries (one per slide) with the schema:
     ```python
     {"id": "slide_05b_title_sponsor_video", "order": 5.5, "label": "Title Sponsor Video",
      "section": "Announcements & Sponsors", "template": "video",
      "fields": [{"key": "video_path", "label": "Video", "type": "video"}]}
     ```
     Repeat for gold (order **35.6**, label "Gold Sponsor Video") and silver (order **49.1**, label "Silver Sponsor Video").
     **Note:** orders 35.6 and 49.1 keep the video slides adjacent to their parent sponsor announcements per the prior 2026-04-20 reorder decision; do NOT use 40.0 / 49.5.
  2. Confirm orders match the catalog entries' relative position (slide_05b → 5.5, slide_40 → 35.6, slide_49b → 49.1).
  3. Restart ppt-service container so `/slide-schemas` returns the new field schemas.
- **TDD**: add a test in `tests/unit/` that loads `meeting_config.py` (via subprocess + JSON dump) and asserts the 3 new IDs exist with `video_path` field
- **Verification**: open `/slide-manager` → find each new slide → confirm the content panel shows a Video upload field; upload a small test video; click through to `/ppt-builder` → auto-generate → confirm video appears
- **Wave**: 1 (independent)

### C3 — Sponsor Video slides should be full-bleed (verification + fallback fix)
- **Background**: the `video` template at [templates_sponsors.py:41-70](ppt-service/templates_sponsors.py#L41) is **already coded as full-bleed** (0,0,13.33"×7.5", black bg, no chrome). User reports they appear "middle" in prod — this is likely because the slides currently have NO video uploaded (no UI to upload, see C2), so the no-video fallback renders something centered.
- **Files in scope**:
  - [ppt-service/templates_sponsors.py](ppt-service/templates_sponsors.py) — investigate + harden the no-video fallback
  - [ppt-service/templates_content.py](ppt-service/templates_content.py) `build_video_slide()` — same investigation
- **Dependencies**: **C2** (must be able to upload video first to confirm full-bleed works)
- **Steps**:
  1. After C2 lands, upload a test video to slide_05b → generate PPT → confirm full-bleed (cover entire 13.33"×7.5")
  2. If still not full-bleed, trace the actual code path being invoked and fix
  3. Test with NO video uploaded → confirm fallback either (a) renders full-bleed black or (b) hides the slide entirely (per `isEnabled` flag)
- **TDD**: visual regression — render a slide with and without video, confirm both fill the frame
- **Verification**: upload video → screenshot → confirm full coverage; remove video → screenshot → confirm graceful fallback
- **Wave**: 2 (depends on C2)

### C4 — New "Networking Education Slides" external_pptx slide
- **Position**: order **35.05**, between [slide_35_networking_education](ppt-service/meeting_config.py) (order 35) and the existing `slide_39_gold_sponsor_2` at order 35.5. (35.05 — not 35.5 — to avoid colliding with slide_39's pre-existing slot.)
- **Files in scope**:
  - [ppt-service/meeting_config.py](ppt-service/meeting_config.py) — new entry
  - [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) `SLIDE_CATALOG` — new entry
  - Prisma migration to seed `SlideDefinition` row for prod chapter
- **Reusable utilities**: `external_pptx` template at [build_external_pptx_slide() in templates_content.py:104-173](ppt-service/templates_content.py#L104) (existing — used by Feature Presentation slides)
- **Dependencies**: none
- **Steps**:
  1. Python entry:
     ```python
     {"id": "slide_35b_networking_education_slides", "order": 35.05,
      "label": "Networking Education Slides", "section": "Stats & Education",
      "template": "external_pptx",
      "fields": [{"key": "title", "label": "Title", "type": "text", "default": "Networking Education"},
                 {"key": "pptx_path", "label": "PowerPoint File", "type": "pptx"}]}
     ```
  2. TypeScript entry: `{ id: "slide_35b_networking_education_slides", label: "Networking Education Slides", type: "DATA_DRIVEN", section: "Stats & Education", templateKey: "external_pptx" }`
  3. Migration: insert SlideDefinition row for Kronos chapter with displayOrder=35.5, isEnabled=true, isCustom=false
- **TDD**: add unit test that asserts SLIDE_CATALOG includes the new id with correct templateKey
- **Verification**: `/slide-manager` shows the new slide between Networking Education and President Announcement → upload a sample .pptx → generate full deck → click the slide button in slideshow mode → external deck launches
- **Wave**: 1 (independent)

### C5 — New "Symposium Announcement Slides" external_pptx slide
- **Position**: order 80.5, between `slide_80_symposium_announcement` (order 80) and `slide_81_st_announcement` (order 81)
- **Files in scope**: same pattern as C4
- **Reusable utilities**: same as C4
- **Dependencies**: none
- **Steps**:
  1. Python entry: id `slide_80b_symposium_announcement_slides`, order 80.5, label "Symposium Announcement Slides", section "Announcements", template `external_pptx`, same fields as C4
  2. TypeScript entry: matching SlideSpec
  3. Migration: same pattern as C4
- **TDD + Verification**: same pattern as C4
- **Wave**: 1 (independent)

### C6 — Weekly Presentation: bigger fonts + more space utilization
- **Background**: current layout in [build_weekly_presentation_slide() at templates_weekly.py:149-472](ppt-service/templates_weekly.py#L149) has photo at (0.55", 1.5") 3.8"×4.5", right column at x=5.0" w=7.5". Right column is constrained vs. available space (slide width 13.33"). Fonts: name 44→20pt, category 28→14pt, company 24→14pt, next presenter 20→12pt.
- **Files in scope**:
  - [ppt-service/templates_weekly.py:149-472](ppt-service/templates_weekly.py#L149)
- **Dependencies**: none
- **Proposed changes** (verify with user via screenshot before locking):
  - Right column: shift left and widen — `COL_LEFT = Inches(4.7)`, `COL_W = Inches(8.3)` (right edge ~13.0", leaving 0.33" margin)
  - Name max font: 44pt → **56pt** (still shrinks dynamically for long names)
  - Category max font: 28pt → **36pt**
  - Company max font: 24pt → **30pt**
  - Next-presenter max font: 20pt → **24pt**
  - Photo x: keep at 0.55" (matches single_person; user said "spacing from left could be more" — I read this as more breathing room between photo and text → widen the gap by moving column LEFT slightly = NOT what they want; instead, widen the right column so text uses more horizontal space)
- **TDD**: render with longest known Kronos member name (e.g., a member with a long full name or "Dr. <Name>") and confirm no overflow
- **Verification**: generate a weekly slide for a member with a long name AND a member with a short name; screenshot both; confirm no overlap, larger text, fuller use of right column
- **Wave**: 1 (independent)

### C7 — Speaker Rotation: date pickers + bigger fonts + drop team_label
- **Background**: 4 hardcoded slots at [templates_misc.py:195-345](ppt-service/templates_misc.py#L195); current schema in [meeting_config.py:916-927](ppt-service/meeting_config.py#L916) has `slot_fields: ["date", "names", "team_label"]` × 4 = 12 fields. User wants 8 fields (4 date pickers + 4 names text). Drop team_label entirely.
- **Files in scope**:
  - [ppt-service/meeting_config.py:916-927](ppt-service/meeting_config.py#L916) — change `slot_fields` to `["date", "names"]`; change date field type to `"date"` instead of generic `"text"`
  - [ppt-service/templates_misc.py:195-345](ppt-service/templates_misc.py#L195) — increase fonts (date 14→24pt, names 20→28pt), increase column widths (5.0→6.0"), remove team_label rendering block
  - [src/app/(dashboard)/slide-manager/fields/SlotListField.tsx](src/app/(dashboard)/slide-manager/fields/SlotListField.tsx) — render date input as `<input type="date">` when slot field type is `"date"`, text input otherwise
- **Reusable utilities**: native `<input type="date">` (browser-native picker; no extra library needed)
- **Dependencies**: none
- **Steps**:
  1. Update Python schema (drop team_label, change date type)
  2. Update Python template (bigger fonts, no team_label rendering)
  3. Update TypeScript SlotListField to honor field types
  4. Migrate existing SlideDefinition.config rows to drop `team_label` keys (Prisma migration with JSON cleanup)
- **TDD**: unit test for SlotListField that renders date picker for `type: "date"` fields; Python test for slot rendering with longest plausible name (no overlap)
- **Verification**: open `/slide-manager` → speaker rotation slide → confirm date picker for each slot, no team label field; generate PPT → confirm bigger fonts, dates legible, names full and non-overlapping
- **Wave**: 1 (independent)

### C8 — Event Announcement: DATA_DRIVEN → DESIGNATION (auto-migrate)
- **Background**: [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) currently has `{ id: "slide_78_event_announcement", type: "DATA_DRIVEN", templateKey: "multi_person" }`. No RoleDefinition seed exists.
- **Files in scope**:
  - [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) — change type to `DESIGNATION`, **remove** `templateKey` field
  - [src/lib/seedRoleDefaults.ts](src/lib/seedRoleDefaults.ts) — add new entry: name "Event Announcement", slug `event-announcement`, allowMultiple: true, frequency: **WEEKLY**, displayMode: **MEMBER_NAME**, maxPerSlide: **8**, slideMappings: [{ slideId: "slide_78_event_announcement", displayOrder: 1, templateKey: "multi_person" }]
  - new Prisma migration `20260427_event_announcement_to_designation/migration.sql` — for **every existing chapter**:
    1. UPDATE SlideDefinition SET slideType = 'DESIGNATION' WHERE slideKey = 'slide_78_event_announcement'
    2. INSERT INTO RoleDefinition (name='Event Announcement', slug='event-announcement', allowMultiple=true, frequency='MONTHLY', displayMode='COMPANY_INFO', maxPerSlide=8, isActive=true, displayOrder=...) — handle slug collision idempotently
    3. INSERT INTO RoleSlideMapping linking the new role to slide_78
    4. (Optional) Reset SlideDefinition.config = '{}' since DESIGNATION slides ignore config
- **Reusable utilities**: existing migration pattern from [prisma/migrations/20260416_add_slide_definitions_and_display_mode/](prisma/migrations/20260416_add_slide_definitions_and_display_mode/)
- **Dependencies**: none (migration runs independently per chapter)
- **TDD**: unit test on `seedRoleDefaults.ts` confirming the new role exists with correct slug + slideMapping; SQL migration test that runs on a copy of prod schema
- **Verification**: after deploy, run `psql ... -c "SELECT * FROM \"RoleDefinition\" WHERE slug='event-announcement'"` → row exists per chapter; open `/designations` → "Event Announcement" role visible; assign members → generate PPT → slide_78 renders with members
- **Wave**: 1 (independent — but migration must run during deploy)

### C9 — New DESIGNATION slides: "Announcement" + "Go Green Announcement"
- **Position**: between feature presentations (last is order 63.1) and President Announcement (order 64). Orders: **63.5** (Announcement) and **63.6** (Go Green Announcement).
- **Section**: "Announcements" (matches slide-type semantics; UI groups them with Event/Symposium announcements even though they render at 63.5/63.6 in deck).
- **Files in scope**:
  - [ppt-service/meeting_config.py](ppt-service/meeting_config.py) — 2 new entries (template `multi_person`)
  - [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) — 2 new entries (type DESIGNATION, no templateKey)
  - [src/lib/seedRoleDefaults.ts](src/lib/seedRoleDefaults.ts) — 2 new RoleDefinitions
  - new Prisma migration for prod chapter seeding
- **Reusable utilities**: same DESIGNATION pattern as Membership Committee at [seedRoleDefaults.ts:57-59](src/lib/seedRoleDefaults.ts#L57)
- **Dependencies**: C8 sets the DESIGNATION pattern; conceptually independent but should land together for consistency
- **Steps**:
  1. Python entries:
     ```python
     {"id": "slide_63c_announcement", "order": 63.5, "label": "Announcement",
      "section": "Announcements", "template": "multi_person",
      "fields": [{"key": "title", "type": "text", "default": "Announcement"},
                 {"key": "people", "type": "person_list", "count": 8, "person_fields": ["name", "photo"]}]}
     ```
     and same for `slide_63d_go_green_announcement` at order 63.6
  2. TypeScript: `{ id: ..., type: "DESIGNATION", section: "Announcements" }` — no templateKey
  3. seedRoleDefaults entries with slug `announcement` and `go-green-announcement`, both with `frequency: "WEEKLY"`, `displayMode: "MEMBER_NAME"`, `maxPerSlide: 8`, `allowMultiple: true`; slideMappings linking to the new slide ids with templateKey `multi_person`
  4. Migration: SlideDefinition + RoleDefinition + RoleSlideMapping rows for prod chapter
- **TDD**: same test pattern as C8
- **Verification**: same as C8 — open `/designations`, assign members, generate PPT, confirm slides appear in correct deck position
- **Wave**: 1 (independent)

### C10 — Slide deactivation bug: enable filter is leaky (default-true)
- **Root cause** (verified): [ppt-service/app.py:639-641](ppt-service/app.py#L639) does:
  ```python
  if isinstance(enabled, dict) and not enabled.get(slide_id, True):
      continue
  ```
  The `True` default means **any slide_id missing from the `enabled` dict renders by default**. Combined with [ppt-service/app.py:569-596](ppt-service/app.py#L569) appending custom slides to `all_slides` without an enabled check, plus [src/lib/ppt/generators/designation.ts](src/lib/ppt/generators/designation.ts), [generators/rules-based.ts](src/lib/ppt/generators/rules-based.ts), [generators/data-driven.ts](src/lib/ppt/generators/data-driven.ts) which all populate the `slides` payload **without filtering by SlideDefinition.isEnabled** — disabled slides leak through whenever the `enabled` dict doesn't list them.
- **Files in scope**:
  - [src/app/api/ppt/auto-generate/route.ts](src/app/api/ppt/auto-generate/route.ts) — populate the `enabled` dict for **every** SlideDefinition row (not just enabled ones), so missing keys are never an issue
  - [src/app/api/ppt/route.ts](src/app/api/ppt/route.ts) (manual builder pass-through) — same fix
  - [src/lib/ppt/generators/designation.ts](src/lib/ppt/generators/designation.ts), [rules-based.ts](src/lib/ppt/generators/rules-based.ts), [data-driven.ts](src/lib/ppt/generators/data-driven.ts) — accept a `disabledSlideKeys: Set<string>` arg and skip; OR have the caller pre-filter SlideDefinition rows
  - [ppt-service/app.py:639-641](ppt-service/app.py#L639) — flip default to `False` (defensive: unknown slide ids are skipped, not rendered)
- **Dependencies**: none
- **TDD steps** (TDD skill mandatory):
  1. Write a failing test in `tests/unit/`: `disabled-slide-excluded.test.mjs` — mock SlideDefinition rows where one is `isEnabled=false`, run the auto-generate payload builder, assert that slide_id appears in `enabled` dict with value `false`
  2. Write a failing Python test: `ppt-service/tests/test_disabled_default.py` — POST a generate-full request with `enabled={}` (empty), assert NO slides render (current behavior: all render)
  3. Implement Node fix → first test passes
  4. Implement Python default flip → second test passes
- **Verification**: open `/slide-manager` → toggle a few specific slides off → save → `/ppt-builder` auto-generate → confirm those slides absent from the deck
- **Wave**: 1 (independent)

### C11 — "Total Annual Investment" slide: prevent header truncation + use full slide
- **Background** (verified): [build_investment_card_slide() at templates_misc.py:854-941](ppt-service/templates_misc.py#L854). Current layout — card_w=5.5", card_gap=0.6", card_top=1.6"; **headers at content-width 4.9" × 0.6" with 20pt fixed font**. With user-customized longer header strings (e.g. "For Existing Renewing Senior Members"), 4.9" at 20pt overflows / truncates. Slide width is 13.33" so total card row spans 5.5+0.6+5.5 = 11.6", leaving 1.73" of unused horizontal space.
- **Files in scope**:
  - [ppt-service/templates_misc.py:854-941](ppt-service/templates_misc.py#L854) `build_investment_card_slide()`
- **Dependencies**: none
- **Proposed changes** (verify with user via screenshot before locking):
  - card_w: 5.5" → **6.0"** (use more horizontal space; row spans 12.6", leaving 0.73" margins)
  - Header font: fixed 20pt → **dynamic 28pt → 16pt** via `fit_font_size()` ladder so longer headers shrink gracefully instead of truncating
  - Header content height: 0.6" → **0.8"** to allow font growth
  - Title font: 38pt → **44pt** (uses more of the existing top safe-zone)
  - Item rows: bump max font from current to ~24pt (preserves dynamic shrink)
- **TDD**: Python test that renders the slide with header text "For Existing Renewing Senior Members" and asserts the rendered text-frame's width is fully populated (no overflow); fall-back to screenshot diff against a fixed reference
- **Verification**: generate slide_72 with both default and long custom headers → screenshot → confirm full text visible, larger fonts, fuller use of slide width
- **Wave**: 1 (independent)

### C12 — "Positive Quote" slide: bullets → free-flowing prose
- **Root cause** (verified): [slide_92_positive_quote](ppt-service/meeting_config.py#L1416) uses template `text_content`, which at [templates_content.py:453-503](ppt-service/templates_content.py#L453) `build_text_content_slide()` splits content on `\n` and renders **each line as a red-oval bullet + text**. Architecturally a list-renderer, not a quote renderer.
- **Files in scope**:
  - [ppt-service/meeting_config.py:1416-1425](ppt-service/meeting_config.py#L1416) — change slide_92's `template` from `text_content` to a new `quote` template
  - [ppt-service/templates_content.py](ppt-service/templates_content.py) — add `build_quote_slide()` (new function) that renders content as a single centered paragraph in a large dynamic font (32pt → 18pt). NO decorative quotation marks; author includes them in the text if desired.
  - [ppt-service/slide_templates.py:34-61](ppt-service/slide_templates.py#L34) — register `"quote": build_quote_slide` in `TEMPLATE_MAP`
  - [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) — update slide_92's `templateKey` from `text_content` to `quote`
- **Reusable utilities**: `fit_font_size()`, `_add_title()` from theme.py
- **Dependencies**: none
- **TDD steps**:
  1. Write a failing test in `ppt-service/tests/test_quote_slide.py` — render a multi-line quote, parse the resulting XML, assert NO `<a:buChar>` or `<a:buNone>` bullet elements are present, and assert the text appears in a single paragraph block
  2. Implement `build_quote_slide()` → test passes
  3. Add a snapshot test that the quote text appears centered (verify alignment attribute)
- **Verification**: `/ppt-builder` → set Positive Quote content with multiple lines (e.g. `"The way to get started is to quit talking and begin doing.\n— Walt Disney"`) → generate PPT → screenshot slide_92 → confirm it renders as a single quoted block, no bullets
- **Wave**: 1 (independent)

---

## Execution Waves

**Wave 1** (parallel — fan out to subagents):
- C1 (logo asset; gated on user dropping file)
- C2 (sponsor video meeting_config entries)
- C4 (Networking Education Slides)
- C5 (Symposium Announcement Slides)
- C6 (Weekly presentation layout)
- C7 (Speaker rotation date pickers + fonts)
- C8 (Event Announcement → DESIGNATION migration)
- C9 (Announcement + Go Green Announcement)
- C10 (deactivation bug)
- C11 (Total Annual Investment layout)
- C12 (Positive Quote bullets)

**Wave 2** (sequential after Wave 1):
- C3 (sponsor video full-bleed verification — depends on C2)

**Final integration**:
- Run full `npm run build` + `npm run test:unit` + `npx tsc --noEmit` + `npm run lint`
- Generate full deck via auto-generate; visually scan for regressions
- Deploy to prod via GitLab CE pipeline; verify each change in prod per CLAUDE.md "verify in prod before claiming done"

---

## Context

The user wants to make changes to the two PPT-related pages on production:
- https://kronos.letsdoitsmartly.com/slide-manager
- https://kronos.letsdoitsmartly.com/ppt-builder

This document captures the **current state** of both pages, the supporting Node API, the Prisma schema, the Python Flask `ppt-service`, and the file-storage layout — so when the user shares the change list, the plan can be written precisely without guessing.

The user has explicitly said they will share **all the changes at once** in a follow-up message; this file currently only holds the reference context.

---

## Reference: Slide-Manager (`/slide-manager`)

**Page**: [src/app/(dashboard)/slide-manager/page.tsx](src/app/(dashboard)/slide-manager/page.tsx) — 897-line client component.

**Purpose**: Per-chapter catalog editor for the deck. CRUD on `SlideDefinition` rows: add custom slides, reorder (drag/drop, including cross-section), enable/disable, clone, edit per-slide content via a schema-driven side panel.

### Components (all under `src/app/(dashboard)/slide-manager/`)
- `SlideContentPanel.tsx` — right-side sheet for editing `config` JSON via dynamic fields
- `SlideHealthBanner.tsx` / `SlideHealthPill.tsx` — validation status (6 states: OK, UNMAPPED, EMPTY_ROLE, NO_DATA, CONFLICT, INVALID_MAPPING)
- `fields/` — 12 dynamic field components (TextField, TextareaField, NumberField, ImageUploadField, VideoUploadField, PptxUploadField, StatListField, PersonListField, VisitorListField, SlotListField, plus dispatcher `index.tsx`)

### API routes
- `GET/POST /api/chapters/:chapterId/slide-definitions` — list + create (auto-seeds defaults via `seedDefaultSlides()` if empty)
- `PUT/DELETE /api/chapters/:chapterId/slide-definitions/:slideId` — update / delete (asset cleanup awaited on DELETE, fire-and-forget on PUT)
- `PUT /api/chapters/:chapterId/slide-definitions/reorder` — batched reorder transaction
- `POST /api/chapters/:chapterId/slide-definitions/:slideId/clone` — clone with `isCustom=true` and "(Copy)" label
- `GET /api/ppt/slide-health` — health check (30s SWR)
- `GET /api/ppt/slide-schemas` — schema definitions (5m cache)

### Hooks
- [src/hooks/useSlideDefinitions.ts](src/hooks/useSlideDefinitions.ts) — TanStack Query: list + create/update/delete/reorder/clone mutations
- [src/hooks/useSlideHealth.ts](src/hooks/useSlideHealth.ts)
- [src/hooks/useSlideSchemas.ts](src/hooks/useSlideSchemas.ts)

### Catalog source-of-truth
- [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) — `SLIDE_CATALOG` (default 40+ slide specs, used to seed a new chapter)
- [src/lib/ppt/slide-health.ts](src/lib/ppt/slide-health.ts) — `computeSlideStatus()`
- [src/lib/ppt/slide-numbering.ts](src/lib/ppt/slide-numbering.ts) — final rendered slide-position calculation
- [src/lib/slide-content-assets.ts](src/lib/slide-content-assets.ts) — asset cleanup on update/delete

---

## Reference: PPT-Builder (`/ppt-builder`)

**Page**: [src/app/(dashboard)/ppt-builder/page.tsx](src/app/(dashboard)/ppt-builder/page.tsx) — 2700+-line client component with two modes:
1. **Auto Generate** — one-click deck from DB (designations + members + monthly scores)
2. **Manual Builder** — slide-by-slide editor with recurring-group "set once, apply everywhere" support

### Components (under `src/components/ppt/`)
- `PersonListEditor.tsx` — member dropdown that auto-fills photos from `memberPhotoMap`
- `VisitorListEditor.tsx` — visitor name + host pairs
- `StatListEditor.tsx` — referrals/TYFCB/visitors stat rows
- `MultiPersonEditor.tsx` — grid layout for multi-person slides
- `WeeklyPresentationCard.tsx` — weekly presentation timer + intro video picker

### API routes
- `GET/POST /api/ppt` (action-dispatched: `templates`, `meeting-config`, `meeting-data`, `save`, `generate`, `generate-full`, `upload`, `countdown-video`)
- `POST /api/ppt/auto-generate` — DB → slide payload → Flask → .pptx
- `POST /api/ppt/generate-bundle` — manual builder; wraps main.pptx + external decks into a zip
- `GET /api/ppt/members` — active members with photos (seating-order-aware)
- `GET /api/ppt/download` — proxy for `ppt-service/static/downloads/`
- `GET /api/ppt/slide-schemas`, `/slide-health`, `/stats`, `/seating-arrangement`
- `POST /api/ppt/upload-photo`

### Pipeline (auto-generate path)
1. Front-end → `POST /api/ppt/auto-generate` with `{meetingDate, weeklyMembers}`
2. Node queries Prisma → `buildDesignationSlides()` → builds JSON payload
3. Node POSTs to Python Flask at `PPT_SERVICE_URL=http://ppt-service:5051/generate-full`
4. Python renders via `python-pptx` → writes to `ppt-service/static/downloads/BNI_Kronos_<uuid>.pptx`
5. Node fetches blob, optionally zips with `presentations/<slideId>.pptx`, streams response
6. Front-end streams binary, writes to disk via download link

### Path resolution
Any `/uploads/...` or `/member-photos/...` URL in the payload is converted to absolute filesystem path (`path.join(process.cwd(), "public", ...)`) before being sent to Flask, so Python opens files from the shared Docker volume.

---

## Reference: Python Flask `ppt-service/`

**Entry**: [ppt-service/app.py](ppt-service/app.py) — Flask on port 5051, Docker container in [docker-compose.yml](docker-compose.yml#L99) lines 99–118.

### Routes
- `GET /` — info + template list
- `GET /health` — liveness probe
- `GET /templates` — `TEMPLATE_MAP` (27 templates)
- `GET /meeting-config` — `MEETING_SLIDES` master catalog (93 slides) with field definitions
- `GET/POST /meeting-data` — read/write `data/meeting_data.json`
- `POST /generate` — simple build
- `POST /generate-full` — full payload build with overflow handling
- `POST /upload` — asset upload (videos auto-trimmed to 30s)
- `POST /transcode-video`, `POST /countdown-video`
- `GET /quick-add`, `/quick-add/names`, `/slide-schemas`

### Modules
- [slide_templates.py](ppt-service/slide_templates.py) — `TEMPLATE_MAP` + `build_full_presentation()`
- [theme.py](ppt-service/theme.py) (~580 LOC) — colors, SAFE_ZONE bounds, `_add_rounded_photo()`, `_add_title()`, `_add_bg()`, `title_case()`
- [templates_person.py](ppt-service/templates_person.py) (~420 LOC) — single + multi-person; `_MULTI_PERSON_LAYOUT` table for 2–10 members
- [templates_content.py](ppt-service/templates_content.py) (~560 LOC) — welcome, video, stats, ethics, sponsor, champion, external_pptx
- [templates_weekly.py](ppt-service/templates_weekly.py) (~690 LOC) — weekly presentation, referrals/testimonials, countdown video
- [templates_misc.py](ppt-service/templates_misc.py) (~780 LOC) — visitor welcome, title-only, i_have, speaker rotation, core values, image_slide, investment cards
- [templates_sponsors.py](ppt-service/templates_sponsors.py) — sponsor grid
- [meeting_config.py](ppt-service/meeting_config.py) (~63 KB) — `MEETING_SLIDES` master catalog
- [member_intro_media.py](ppt-service/member_intro_media.py) — stitch product photos + video into countdown intros

### Theme assets
- Base: `ppt-service/static/assets/kronos_theme.pptx` (Layout 11)
- Background: `theme_background.jpeg`
- SAFE_TOP=1.21", SAFE_BOTTOM=6.41"
- `_add_rounded_photo()` → pill shape, white fill (85%), light gray border

### Multi-person layout table (`templates_person.py:482–492`)
| Count | Width × Height | Rows | Gap |
|-------|----------------|------|-----|
| 2 | 3.03" × 3.54" | 1 | 3.273" |
| 3 | 2.20" × 2.80" | 1 | 1.367" |
| 4 | 1.70" × 2.13" | 1 | 0.911" |
| 5–10 | 1.20"–1.43" × 1.50"–1.78" | 4+4, 5+5 | 1.0"–2.6" |

11+ auto-paginate; configurable via `RoleDefinition.maxPerSlide` (default 8).

---

## Reference: Prisma Models (PPT-relevant)

### Enums
```prisma
enum SlideType { STATIC | DATA_DRIVEN | DESIGNATION | RULES_BASED }
enum SlideDisplayMode { ROLE_TITLE | COMPANY_INFO | MEMBER_NAME }
enum RoleFrequency { WEEKLY | MONTHLY | TENURE }
enum SeatingOrderStatus { DRAFT | PUBLISHED }
enum SeatAssignmentType { PERSON_LOCKED | ROLE_LOCKED | FREE | EMPTY }
enum ColorStatus { GREEN | AMBER | RED | GREY }
```

### Models (all FK'd by `chapterId`)
- **SlideDefinition** — per-chapter slide catalog (`slideKey`, `label`, `slideType`, `section`, `templateKey`, `displayOrder`, `isEnabled`, `isCustom`, `config` JSON)
- **RoleDefinition** — DB-driven roles (`name`, `slug`, `frequency`, `displayOrder`, `maxPerSlide`, `displayMode`, `isActive`)
- **RoleSlideMapping** — 1:1 role→slide ties (`slideId @unique`, `displayMode`, optional `templateKey` override)
- **ChapterDesignation** — role assignments to members (`title`, `isPrimary`, `order`)
- **Member** — `firstName`, `lastName`, `company`, `category`, `status`, etc.
- **MemberProfile** — PPT-display fields: `memberPhotoUrl`, `displayFirstName`, `displayLastName`, `companyName`, `companyLogoUrl`, `productServiceVideo`, `productPhotos[]`
- **RawActivityData** — `reportType: MONTHLY | CURRENT_MONTH | SLIPS_AUDIT` (PPT scoring reads must filter `MONTHLY`)
- **MonthlyScore** — totalScore + colorStatus (drives Green Smiley, clubs)
- **ScoringRule** — thresholds for rules-based slides
- **SeatingOrder** + **SeatingAssignment** — published seating used for slide ordering

### Recent migrations (last 6 months)
| Date | Summary |
|------|---------|
| 2026-04-11 | Slips audit + ProfileOtp |
| 2026-04-14 | RoleDefinition (drop ChapterRole enum) |
| 2026-04-16 | SlideDefinition + SlideDisplayMode enum |
| 2026-04-17 | Designation improvements (title, isPrimary, order) |
| 2026-04-17b | MemberProfile schema sync |
| 2026-04-17c | RoleSlideMapping.slideId unique |
| 2026-04-20 | RoleSlideMapping.templateKey override |
| 2026-04-24 | Drop ChapterRole enum (final cleanup) |
| 2026-04-25 | SeatingOrder + SeatingAssignment |
| 2026-04-25b | SeatingLayoutDefaults.createdAt |

---

## Reference: Storage & Config

### Docker volumes / file locations
| Path | Purpose |
|------|---------|
| `ppt-service/static/downloads/` | Generated `.pptx` (auto-cleaned >24h) |
| `public/uploads/members/` | Member photos (`memberPhotoUrl`) |
| `public/uploads/slide-content/` | DATA_DRIVEN slide assets (images, videos) |
| `public/uploads/profile/` | Company logos, product photos/videos |

### Env vars
- `PPT_SERVICE_URL=http://ppt-service:5051`
- `DATABASE_URL`, `NEXTAUTH_*`, `BNI_ENCRYPTION_KEY`, `WORKER_API_KEY`

### Docker services
- `app` (Next.js, port 3000)
- `db` (Postgres 15)
- `bni-worker` (Playwright scraper)
- `ppt-service` (Flask, port 5051)

---

---

## Reference: Designations Page & Role-to-Slide Mapping (`/designations`)

**Page**: [src/app/(dashboard)/designations/page.tsx](src/app/(dashboard)/designations/page.tsx) — client component grouping roles by `frequency` (WEEKLY/MONTHLY/TENURE) into collapsible cards. Drag-drop via `@dnd-kit`. Sticky `UnsavedChangesBar` with Ctrl+S binding.

### API routes
- `GET/POST /api/chapters/:chapterId/role-definitions` — list/create roles
- `GET/PUT/DELETE /api/chapters/:chapterId/role-definitions/:roleId` — single role; DELETE only allowed when `isActive=false`
- `PUT /api/chapters/:chapterId/role-definitions/reorder` — bulk `displayOrder`
- `GET/PUT /api/chapters/:chapterId/role-definitions/:roleId/slide-mappings` — fetch/save mappings; PUT validates DESIGNATION-only and enforces `slideId` uniqueness across roles
- `GET/POST/DELETE /api/chapters/:chapterId/designations` — bulk upsert via transaction; replaces entire chapter's designations

### Three-way relationship
- `RoleDefinition` owns `maxPerSlide`, `displayMode`, `displayOrder`
- `RoleSlideMapping` connects role→slide (1:1 — `slideId @unique`); `templateKey` overrides the catalog template; `displayMode` here is a legacy fallback
- `ChapterDesignation` stores `(role, member)` pairs with `title` (sub-role like "Go Green Coordinator"), `order`, `isPrimary` (currently unused)

### Generators (Node-side, build payload for Flask)
- [src/lib/ppt/generators/designation.ts](src/lib/ppt/generators/designation.ts) — entry; uses `maxPerSlide` to chunk multi-person slides at lines 113–134
- [src/lib/ppt/generators/designation-core.mjs](src/lib/ppt/generators/designation-core.mjs) — pure split/template logic; resolves `displayMode` (role wins; mapping is fallback) at lines 80–83; resolves `templateKey` (mapping wins; falls back to catalog) at lines 65–78
- [src/lib/ppt/generators/distribute-evenly.mjs](src/lib/ppt/generators/distribute-evenly.mjs) — balanced chunk sizes (29 members, max 8 → [8,7,7,7])
- [src/lib/ppt/designation-slide-count.mjs](src/lib/ppt/designation-slide-count.mjs) — `Math.ceil(memberCount / maxPerSlide)`

### Hooks
- [src/hooks/useDesignations.ts](src/hooks/useDesignations.ts) — `useDesignations`, `useSaveDesignations`
- [src/hooks/useRoleDefinitions.ts](src/hooks/useRoleDefinitions.ts) — full CRUD + reorder + `useUpdateSlideMappings`; ships an `ApiError` class for 409 conflict detection

### Validation & helpers
- [src/lib/ppt/designation-slide-validation.mjs](src/lib/ppt/designation-slide-validation.mjs) — `canRoleLinkToSlide()` (DESIGNATION-only)
- [src/lib/designations/find-duplicate-assignments.mjs](src/lib/designations/find-duplicate-assignments.mjs) — flags `(role, member, normalizedTitle)` duplicates with red border + save block
- `count-assignment-changes.mjs`, `sort-roles-for-manage.mjs`, `summarize-assignments.ts`, `resolve-role-subtitle.mjs`

### Tests (`tests/unit/`)
- `designation-slide-validation.test.mjs` — 5 cases
- `designation-slide-count.test.mjs` — 15 cases (multi/single/sponsor pagination)
- `designation-core.test.mjs`, `sort-roles-for-manage.test.mjs`, `count-assignment-changes.test.mjs`, `resolve-role-subtitle.test.mjs`

### Subtitle rendering rule (in PPT)
- If `ChapterDesignation.title` is set → custom sub-role title
- Else if `displayMode === ROLE_TITLE` → parent role name
- Else if `displayMode === COMPANY_INFO` → company + category (with category fallback chain)
- Else if `displayMode === MEMBER_NAME` → name only

---

## Reference: Python Theme & Layout Internals

### theme.py constants
- **Colors** ([ppt-service/theme.py:77-84](ppt-service/theme.py#L77)):
  - `RED = #C8102E` (primary brand)
  - `DARK_RED = #B00E28`
  - `WHITE = #FFFFFF`, `BLACK = #222222`, `DARK_GRAY = #333333`, `GRAY = #666666`, `NEXT_GRAY = #555555`
- **Safe zones** ([theme.py:99-104](ppt-service/theme.py#L99)):
  - `SAFE_TOP = 1.35"`, `SAFE_BOTTOM = 6.31"`, `SAFE_LEFT = 0.5"`, `SAFE_RIGHT = SLIDE_W - 0.5"`
  - Layout 11 has baked-in chrome: top header 0.27"-1.21", bottom footer 6.41"-7.50"
- **Font sizing**: dynamic via `fit_font_size(text, max_pt, thresholds)` — no fixed sizes; threshold ladders per template (e.g., names 44pt → 9pt floor)

### Key helpers in theme.py
- `_add_rounded_photo()` (lines 593–691) — pill `roundRect adj=50000`, default 2pt `#BFBFBF` border, optional `ring_color_hex` + `ring_pt` for colored rings, white fill shade 85%, placeholder "No Photo" if path missing
- `_add_title()` (lines 572–590) — centered, default 38pt RED bold at top=0.35"
- `_add_label()` (lines 693–707) — generic text label
- `_add_bg()` (lines 424–456) — sets `theme_background.jpeg` as slide background fill
- `title_case()` (lines 25–54) — preserves Dr., CA, CS, LVH, LT, VP, ST, BNI, IT, HR; single letters → uppercase (initials)
- `_add_video_with_black_bg()` (lines 509–541) — embed MP4 with black poster
- `_add_pptx_hyperlink()` (lines 544–569) — relative `./presentations/<file>.pptx` hyperlink with `ppaction://hlinkpres`

### templates_person.py layout numbers
- **single_person top-weighted** (with company OR category): photo `(0.55", 1.50")` 3.8"×4.5"; right column x=5.0", w=7.5"
- **single_person legacy** (both empty): photo `(0.63", 1.32")` 3.62"×4.87"
- **`_MULTI_PERSON_LAYOUT` table** (lines 482–492):
  | n | pw × ph | rows | gap_x |
  |---|---------|------|-------|
  | 2 | 3.03×3.54 | [2] | 3.273 |
  | 3 | 2.20×2.80 | [3] | 1.367 |
  | 4 | 1.70×2.13 | [4] | 0.911 |
  | 5 | 1.43×1.78 | [3,2] | 2.622 |
  | 6 | 1.43×1.78 | [3,3] | 2.622 |
  | 7 | 1.40×1.78 | [4,3] | 1.444 |
  | 8 | 1.22×1.53 | [4,4] | 1.684 |
  | 9 | 1.20×1.50 | [5,4] | 1.033 |
  | 10 | 1.20×1.50 | [5,5] | 1.033 |
- **Overflow pagination** (lines 766–789): balanced split (e.g., 11→6+5, 15→8+7); max 10 per slide

### TEMPLATE_MAP (slide_templates.py:34-61) — 26 entries
welcome, video, external_pptx, single_person, side_by_side, multi_person, presenter_card, stats, person_stats, ethics, weekly_presentation, referrals_testimonials, sponsor, text_content, champion, visitor_welcome, title_only, i_have, speaker_rotation, big_value, core_values, image_slide, member_stats, renewal_columns, investment_card, sponsor_video_sequence

### meeting_config.py
- **103 slides** in `MEETING_SLIDES`
- Field types: `text | photo | video | person_list | number`
- Schema endpoint `/slide-schemas` exposes these to Node UI

### Assets
- `ppt-service/static/assets/kronos_theme.pptx` (176 KB, layout 11)
- `ppt-service/static/assets/theme_background.jpeg` (406 KB)
- **No custom fonts directory** (`/static/fonts/` does not exist)

### Stats/table helper (templates_content.py:176-305)
- `build_stats_slide()` — up to 6 stats: 1 hero + grid; icons from `static/assets/icons/{name}_icon.png`; values 52→36pt, labels 22→18pt

### Video timer
- Default 30s configurable via slide `timer` field; trimmed via ffmpeg `-t` flag in `member_intro_media.py:124`

---

## Reference: Member Profile + Photo Pipeline

### MemberProfile (PPT-driving fields only)
- `memberPhotoUrl` — primary PPT photo (overrides BNI-Connect avatar)
- `displayFirstName` / `displayLastName` — author-controlled names
- `companyName` — overrides `Member.company`
- `presentingCategory` / `bniCategory` — category fallbacks
- `companyLogoUrl` — sponsor slides
- `productServiceVideo` — weekly intro media
- `productPhotos` (JSON array, up to 8) — weekly intro slideshow

### Public profile editing
- URL: `/profile/[token]/[memberId]` ([src/app/profile/[token]/[memberId]/page.tsx](src/app/profile/[token]/[memberId]/page.tsx))
- Form: [ProfileForm.tsx](src/app/profile/[token]/[memberId]/ProfileForm.tsx) (1127 lines)
- Token resolution: [src/lib/public-token.ts](src/lib/public-token.ts) — `resolveChapterByToken()`
- Submit: `POST /api/public/[token]/members/[memberId]/profile` with OTP via `verifyOtp()`
- Stored as `ProfileSubmission` with status `PENDING`; admin approves at [src/app/(dashboard)/profile-reviews/[id]](src/app/(dashboard)/profile-reviews/[id]/SubmissionReview.tsx)
- Approval: `PUT /api/chapters/[chapterId]/profile-submissions/[id]` with `{action: "approve"|"reject", rejectReason?}`

### Upload pipeline
- Component: [FileUpload.tsx](src/app/profile/[token]/[memberId]/FileUpload.tsx)
- Endpoint: `POST /api/public/[token]/upload` → [src/lib/upload.ts](src/lib/upload.ts) `validateFile()` + `saveFile()`
- Storage: `./uploads/[chapterId]/[memberId]/` with versioned filenames `photo-v1.jpg` (max 3 versions retained)
- Returns relative path stored in DB: `/uploads/chapterId/memberId/photo-v1.jpg`

### Docker volumes (shared between `app` and `ppt-service`)
```yaml
member_photos      → /app/public/uploads/members
profile_uploads    → /app/public/uploads/profile
slide_content      → /app/public/uploads/slide-content
```

### Path resolution into PPT
[src/app/api/ppt/route.ts:13-31](src/app/api/ppt/route.ts#L13) — `resolveAssetPaths()` recursively swaps any `/uploads/...` or `/member-photos/...` URL for `path.join(process.cwd(), "public", value)` before posting to Flask.

### Display name + company resolution
[src/lib/ppt/types.ts](src/lib/ppt/types.ts):
- `fullName(m)` (lines 68-73): `profile.displayFirstName/LastName?.trim() || m.firstName/lastName`
- `COMPANY_INFO` (lines 88-96): `profile.companyName || m.company`; if empty → category fallback chain (`presentingCategory → bniCategory → m.category`)

### Product photo + video (weekly intro)
[ppt-service/member_intro_media.py](ppt-service/member_intro_media.py) `prepare_intro_media()`:
- Video wins over photos when present
- Video trimmed to `timer` seconds via ffmpeg, H.264, 1280×720
- 1–8 photos stitched into crossfaded slideshow (each shows `timer/count` seconds, 0.3s crossfade)
- Cached as `intro_[member_id]_[timer]s_[hash16].mp4` (content-addressed)

### Photo fallback in PPT
- `templates_person.py` filters out empty photo paths
- Empty `photo` → blank space (NO initials, NO placeholder image)
- Members rely on `name` and `role`/`subtitle` for visual ID when photo missing

### Members API (`/api/ppt/members`)
[src/app/api/ppt/members/route.ts](src/app/api/ppt/members/route.ts):
1. Query `SeatingArrangement` for chapter
2. If rows exist → match normalized seating names → canonical members → unmatched appended alphabetically; flag `usedSeatingOrder: true`
3. Else → alphabetical by firstName, lastName

### Hooks
- [src/hooks/useMembers.ts](src/hooks/useMembers.ts), [src/hooks/useMemberProfiles.ts](src/hooks/useMemberProfiles.ts)
- [src/hooks/useProfileSubmissions.ts](src/hooks/useProfileSubmissions.ts) — `useProfileSubmissions`, `useProfileSubmission`, `useReviewSubmission`

---

## Plan Structure Decision (confirmed)

Hybrid: primary grouping by page (`/slide-manager` then `/ppt-builder`), but each change written as an atomic task with:
- **Files in scope** — exact paths + line numbers
- **Reusable utilities** — pull from this reference doc
- **Dependencies** — explicit list of which other change-IDs must finish first
- **TDD steps** — write failing test → implement → confirm pass (per `superpowers:test-driven-development`)
- **Implementation order within a task** — DB → Python → Node API → UI
- **Verification gate** — `npm run lint`, `npx tsc --noEmit`, `npm run test:unit`, plus task-specific checks (curl, MCP, screenshot); evidence-based per `superpowers:verification-before-completion`

Tasks with no dependencies → grouped into parallel **execution waves** so subagents can fan out (`superpowers:dispatching-parallel-agents`).
Final section: **end-to-end verification** (full `npm run build`, full deck generation in prod-like environment, prod smoke test per CLAUDE.md "verify in prod before claiming done").

### Branch & MR strategy (confirmed)
- Single feature branch (e.g., `feat/ppt-pages-overhaul`) in a single worktree under `.worktrees/ppt-pages-overhaul/`
- Single MR to GitLab CE
- Per CLAUDE.md: GitLab CE has approval quirks (see [tds/tds-infra → gitlab/runbook.md](https://192.168.2.30/tds/tds-infra/-/blob/main/gitlab/runbook.md)); fully automated merge+deploy after approval
- Worktree creation: `git worktree add .worktrees/ppt-pages-overhaul -b feat/ppt-pages-overhaul`
- Pre-commit gate per [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md): lint + tsc + tests + build before each commit

## Pre-flight setup (run ONCE in the execution chat before any tasks)

1. **Copy this plan into the repo** so the worktree carries it forward:
   ```bash
   cp "C:\Users\Administrator\.claude\plans\i-want-to-create-smooth-sparkle.md" "d:\Projects\GoGreen\docs\plans\2026-04-27-ppt-pages-overhaul.md"
   ```

2. **Create the feature worktree** (per `superpowers:using-git-worktrees`):
   ```bash
   git worktree add .worktrees/ppt-pages-overhaul -b feat/ppt-pages-overhaul
   cd .worktrees/ppt-pages-overhaul
   ```

3. **Wait for user-supplied asset (C1)** — confirm `d:\Projects\GoGreen\bni_logo.png` exists with alpha channel before starting C1. Other changes can begin immediately.

4. **Install + verify baseline**:
   ```bash
   npm ci
   npm run lint && npx tsc --noEmit && npm run test:unit
   docker compose up -d db
   npx prisma migrate deploy   # OR prisma db push for fresh DB (per memory)
   ```

5. **Branch off main** — confirm the worktree is on `main`, not `docs/monitoring-phase-a` (current branch in the parent worktree).

---

## End-to-end verification (after Wave 1 + Wave 2 complete)

Run all gates **before** opening the MR, in this order:

1. **Static gate** (per [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md)):
   - `npm run lint` → 0 errors
   - `npx tsc --noEmit` → 0 errors
   - `npm run test:unit` → all green (including new tests from C7, C8, C9, C10, C11, C12)
   - `npm run build` → succeeds
   - `bash scripts/tests/test-deploy-helpers.sh` (git-bash/WSL) → green if any deploy script touched

2. **Local stack smoke test**:
   - `docker compose up -d` → all services up
   - Open `http://localhost:3000/slide-manager` → for each visual/structural change (C2, C4, C5, C7, C8, C9, C12), confirm the slide appears with expected fields
   - Toggle a few slides off → save → C10 verification
   - Open `http://localhost:3000/ppt-builder` → click "Auto Generate" → download `.pptx` → open in PowerPoint

3. **Full deck visual review**:
   - Welcome slide → C1 logo blends with theme background, no white box
   - slide_05b/40/49.5 sponsor video slides → C2 video field present, C3 full-bleed when video uploaded
   - slide_35.5 → C4 Networking Education Slides launches external deck
   - slide_46 → C6 Weekly Presentation: bigger fonts, wider right column, no overlap with longest member name
   - slide_61 → C7 Speaker Rotation: 4 slots with date pickers + names, no team_label, larger fonts
   - slide_63.5 + 63.6 → C9 Announcement + Go Green Announcement appear with assigned members
   - slide_72 → C11 Total Annual Investment: full headers visible, larger fonts
   - slide_78 → C8 Event Announcement: now DESIGNATION-driven, members from `/designations` page
   - slide_80.5 → C5 Symposium Announcement Slides launches external deck
   - slide_92 → C12 Positive Quote: free-flowing text, no bullets

4. **DB sanity (post-migration)**:
   ```sql
   -- C8 + C9: verify new RoleDefinitions + RoleSlideMappings
   SELECT name, slug, frequency, "displayMode", "maxPerSlide" FROM "RoleDefinition"
   WHERE slug IN ('event-announcement', 'announcement', 'go-green-announcement');
   SELECT * FROM "RoleSlideMapping" WHERE "slideId" IN
     ('slide_78_event_announcement', 'slide_63c_announcement', 'slide_63d_go_green_announcement');
   -- Should return 3 roles + 3 mappings per chapter
   ```

5. **Production verification (per CLAUDE.md "verify in prod before claiming done")**:
   - Push to `feat/ppt-pages-overhaul` → MR to GitLab CE
   - After merge + auto-deploy: `ssh bni@192.168.2.25` → `docker compose ps` → all healthy
   - Open `https://kronos.letsdoitsmartly.com/slide-manager` → spot-check C2, C7
   - Open `https://kronos.letsdoitsmartly.com/ppt-builder` → auto-generate → download → open in PowerPoint
   - Repeat the visual checklist from step 3 in prod

---

## Plan handoff to execution chat

When this plan is approved (via ExitPlanMode), the next action in a **fresh chat** is:

1. Copy the harness plan into the repo (Pre-flight setup step 1)
2. Invoke skills: `superpowers:executing-plans` + `superpowers:subagent-driven-development` + `superpowers:using-git-worktrees`
3. Create worktree (Pre-flight step 2), open in new VSCode window
4. **Dispatch Wave 1 subagents in parallel** via `superpowers:dispatching-parallel-agents`:
   - 11 independent tasks (C1, C2, C4, C5, C6, C7, C8, C9, C10, C11, C12) → up to ~5–7 subagents in parallel waves (subagent-per-related-cluster, e.g. one agent owns C8+C9 since both touch role seeds)
5. Wait for Wave 1 → run static gate → if green, dispatch Wave 2 (C3 only)
6. Run end-to-end verification (above)
7. Open MR → wait for GitLab CE approval → auto-deploy → verify in prod
8. Update memory per [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md)

Each subagent must internally use:
- `superpowers:test-driven-development` (write failing test first)
- `ui-ux-pro-max` and/or `frontend-design:frontend-design` for visual/UI tasks
- `superpowers:verification-before-completion` (evidence before claiming done)

The user (Sasha) will likely send 5–10 more changes in a future planning round — they will become a separate plan file or be appended here as Cn+ entries.
