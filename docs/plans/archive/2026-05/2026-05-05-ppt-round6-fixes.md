# PPT Round 6 — Plan-Accumulator Session

> **Mode**: Planning only. Execution + verification happen in a SEPARATE fresh chat (same pattern as Round 5).
>
> **Predecessor**: Round 5 plan is archived at [docs/plans/archive/2026-05/2026-05-04-ppt-round5-fixes.md](../../docs/plans/archive/2026-05/2026-05-04-ppt-round5-fixes.md). All 5 Round 5 MRs (M10-M14) shipped + 7 follow-up hotfixes (N1-N7) shipped. Latest gitlab/main commit: `1edcbe2`. Sponsor_card template + 20260505_sponsor_card_template migration are LIVE.

---

## Context

User reported 4 small follow-up regressions during /ppt-builder usage:

1. **Visitor Host Team Lead (LVH)** renders as a multi-person grid — wants the same dash + bottom-weighted `sponsor_card` layout that Title Sponsor / President / VP / LT / NE got in Round 5.
2. **Mentor Coordinator** same complaint — currently `multi_person`, wants `sponsor_card` dash treatment.
3. **President Announcement "(Copy)" slides** in /slide-manager render with EMPTY title in the deck on at least some of the 11 cloned rows that exist in prod. Round 5 N2 fixed the role-mapping inheritance for FUTURE clones; N7 backfilled 6 historical orphans. But the title-default path through `customSlideDefs` still hard-codes `default: ""`, so when Python's default-fill from meeting_config doesn't kick in (e.g. for clones whose SlideDefinition.templateKey is the legacy `single_person` and whose RoleSlideMapping path isn't fully resolved), the title renders blank.
4. **Education Slot slide** appears in /slide-manager numbering but never renders in the deck. RCA: `slide_34_education_slot` was deleted from `meeting_config.py` + `ppt-slides.ts` during the 2026-04-20 consolidation (merged into `slide_35_networking_education`), but the DB row was never purged. slide-numbering reads `SlideDefinition` table → shows it; Python iterates `MEETING_SLIDES` → skips it.
5. **Stray "Power Slot" blank slide** appears in the rendered deck between "Did We Skip Anyone?" and "Visitor Introductions" (deck position 140, just before slide 141 = Visitor Introductions). RCA verified 2026-05-05: `slide_46a_power_slots` (templateKey `power_slot`, isEnabled=true, displayOrder=65) is the **data-holder slide** for the 5 Power Slot media items the user manages via /slide-manager → "Power Slot Media" editor. The interleave logic correctly injects those 5 media items into the Weekly Presentation block (working as designed per Round 4 M8). BUT the data-holder row ALSO renders standalone via `templates_power_slot.build_power_slot_slide`, producing a near-empty slide with just the title "Power Slot" and no media (because the items have already been consumed by interleave). The data-holder slide should be excluded from standalone deck rendering while remaining visible/editable in /slide-manager. (Side note: `slide_66b_power_slot` row also exists, isEnabled=false, templateKey=`grid` — fully orphan but harmless; can be optionally cleaned up here or left alone.)
6. **/slide-manager Add Slide flow is too complex for non-technical users**. Today's dialog ([src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) lines 358-521) exposes Slide Name + Type (4-option enum: STATIC/DATA_DRIVEN/DESIGNATION/RULES_BASED) + Section + conditional Template (4 options for STATIC). User wants the flow stripped down to ONLY "Add a blank slide" with: Slide Name, Section, Insert After (position picker — currently NOT wired in the Add dialog), and Template (defaults to a new `blank` template that renders just the master-layout chrome — bg image + header band + footer band — and nothing else). slideType is hardcoded to STATIC behind the scenes (no DB enum change). Backend POST API already supports everything needed (including displayOrder shifting); no API changes required.
7. **FFF (Fastest Finger First) standalone slide bug — same class as C34 Power Slot**. Round 4 M9 added FFF as a DESIGNATION slide whose entries get interleaved into the R&T (Referrals & Testimonials) `_cards` array via `computeInterleavedPositions`. The interleave works (5 FFF cards appear correctly between R&T members per user). BUT the data-holder slide (likely `slide_60a_fastest_finger_first` per the merge commit, templateKey `fff` or `fastest_finger_first`) ALSO renders standalone at the END of the R&T section because the deck builder iterates every enabled SlideDefinition. Identical architecture to C34. Fix: extend M21's `isInterleaveOnlyTemplate` Set with the FFF template key.
8. **FFF "Next Presenter" overlaps with member name** (Type A, Y-collision). In `templates_weekly.py::_build_fff_slide`, the member name text frame from `build_single_person_slide` legacy bottom-weighted layout sits at top=4.62" h=0.60" (y-range 4.62-5.22). The Next-Presenter overlay placed by `_build_fff_slide` sits at top=4.30" h=0.70" (y-range 4.30-5.00). 0.38" of vertical overlap. Fix: move the name text frame UP (e.g. top=4.05" with comparable height) when rendering in FFF context.
9. **R&T per-presenter card name overflow + Weekly Presentation borderline overflow**. In `templates_weekly.py::build_referrals_testimonials_slide` PHOTO MODE, the name text frame width was narrowed from 7.5" to 4.0" to leave a 0.3" gap before the stats column at left=9.3", but the corresponding fit-ladder thresholds were NOT re-tuned. "Abhishek Mandhania" (18 chars) renders at 38pt and overflows the 4.0" width. Confirmed risk names ≥14 chars in the chapter member list: Abhishek Mandhania (18), Vipul Prajapati (15), Mehul Dhameliya (15) — and likely Nandesh Sampat (13, borderline) per user report. Per CLAUDE.md "Never truncate data — auto-size fonts instead", fix is to tighten the fit-ladder for the narrowed 4.0" width: e.g. `[(12, 44), (14, 38), (18, 32), (24, 28), (30, 24), (50, 20), (80, 18)]`. Same for Weekly Presentation PHOTO MODE name fit-ladder (currently lets 18-char names use 44pt at 7.5" width which can wrap to 2 lines).
10. **Weekly Presentation slide order in DB is wrong** for the Kronos chapter. Specifically: `slide_51_welcome_visitors__clone_1777957717428` (the enabled "Welcome Visitors (Copy)") sits at displayOrder 71, sandwiched inside the VP Report block (67-75). And the four Silver Sponsor A/B slides (`slide_07a_silver_sponsor_a`, `..._a_video`, `slide_07b_silver_sponsor_b`, `..._b_video`) sit at displayOrder 138-142 — way past the end of the meeting flow. User wants the section order: Visitor Introductions (66) → Welcome Visitors (Copy) → Silver A → Silver A Video → Silver B → Silver B Video → (then VP Report). Fix is a DB-only data migration that shifts all displayOrders ≥ 67 by +5 to make room, then sets the 5 affected rows to 67-71. Section value is already "Weekly Presentation" on all 5 — no section change needed. NOTE: a second enabled "Welcome Visitors (Copy)" at displayOrder 98 in section "Reports & Closing" is left alone (user didn't flag it).

The intended outcome: ship all 10 fixes such that LVH + Mentor Coordinator render with the dash, ALL President copies show the right title, Education Slot is removed from /slide-manager, both stray standalone slides (Power Slot + FFF) disappear from the deck without breaking the working interleaves, the /slide-manager Add Slide dialog becomes a simple 4-field "add a blank slide" form, FFF + R&T + Weekly text frames stop overlapping for any member name, and the Kronos Weekly Presentation slide order is corrected.

---

## Pre-flight — DONE during planning (2026-05-05). Locked baseline below.

The 4 parallel pre-flight subagents already ran during planning. Findings locked into this plan. Execution chat should NOT re-run them unless > 24h has elapsed since 2026-05-05 — in which case dispatch a fast 4-agent re-verify per the same shape, diff vs the locked baseline below, and halt only if drift is detected.

### Locked baseline (verified 2026-05-05)

**A. gitlab/main source state** (HEAD `1edcbe2`, no drift since planning):

| Item | Value |
|---|---|
| Latest gitlab/main SHA | `1edcbe2` |
| `ppt-service/templates_sponsor_card.py` | present (blob `3307759138e3784ddc7c7b1ab904e11aa55ecca0`) |
| `prisma/migrations/20260505_sponsor_card_template/migration.sql` | present (blob `9d7edb46dff2f47ccf224530f992a8cf86e66e64`) |
| `src/lib/ppt/types.ts` sponsor_card branch | lines 225-255, **deliberately OMITS** `title` (per N1 commit 29dc09c) |
| `src/app/api/ppt/auto-generate/route.ts` customSlideDefs | lines 315-325; **title field at line 317 has `default: ""`** ← M19 target |
| Clone route (N2) RoleSlideMapping replication | confirmed at lines 88-101 |
| `src/lib/role-defaults.mjs` lvh entry (lines 80-85) | `displayMode: "ROLE_TITLE"`, no explicit templateKey |
| `src/lib/role-defaults.mjs` mentor-coordinator entry (lines 112-117) | `displayMode: "COMPANY_INFO"`, no explicit templateKey |
| `src/lib/seedRoleDefaults.ts` | imports DEFAULT_ROLES from .mjs; no separate slug entries |
| Existing 20260507* migration dirs | one: `20260507_backfill_orphan_clone_rolemappings` (N7). M18 + M20 use distinct names: `20260507a_*` and `20260507b_*` |

**B. C30/C31 prod DB state** (Kronos chapter, confirmed via Postgres):

```
slug                | role_displaymode | mapping_slideId             | mapping_templatekey | mapping_displaymode
--------------------+------------------+-----------------------------+---------------------+--------------------
lvh                 | COMPANY_INFO     | <NULL — no mapping row>     | <NULL>              | <NULL>
mentor-coordinator  | ROLE_TITLE       | slide_22_mentor_coordinator | multi_person        | COMPANY_INFO
visitor-host        | <role does NOT exist in Kronos — confirmed out of scope per user>
```

Slide existence + properties:

| slideKey | label | slideType | isEnabled | SlideDefinition.templateKey |
|---|---|---|---|---|
| slide_14_visitor_host_lead | Visitor Host Team — Lead | DESIGNATION | true | `side_by_side` |
| slide_22_mentor_coordinator | Mentor Coordinator | DESIGNATION | true | `grid` |

**Important nuance**: `SlideDefinition.templateKey` ≠ active render template for DESIGNATION slides. The active template is resolved from `RoleSlideMapping.templateKey` at render time (`designation-core.mjs` rule: `mapping.templateKey || slide.templateKey`). Flipping RoleSlideMapping.templateKey to `sponsor_card` is sufficient — no SlideDefinition.templateKey edit needed.

**Discrepancy (informational, not blocking)**: `role-defaults.mjs` has `lvh.displayMode="ROLE_TITLE"` and `mentor-coordinator.displayMode="COMPANY_INFO"`, but prod DB has them swapped (`lvh=COMPANY_INFO`, `mentor-coordinator=ROLE_TITLE`). Prod DB is authoritative (admin or earlier migration changed them). M18 should preserve the current DB role displayMode — do NOT touch RoleDefinition.displayMode in the migration. Optionally also align role-defaults.mjs to match prod (prevents fresh-DB bootstrap from re-introducing the swap), but this is OUT OF SCOPE for M18 unless flagged trivial by execution.

**Member assignments** (use these to find the relevant deck slide for verification):
- lvh = Anuj Anjaria
- mentor-coordinator = Vishakha Kataria

**C. C32 prod state + deck reproduction** (re-verified post fresh regenerate trigger):

| Metric | Value |
|---|---|
| Cloned President SlideDefinition rows | **11 total** (5 enabled, 6 disabled) |
| All clones' SlideDefinition.templateKey | `single_person` (legacy from before R5 M11) |
| All clones' config.title | NULL |
| RoleSlideMapping rows for clones | **11 / 11** backfilled (post-N7) — `templateKey = sponsor_card`, role = `president` |
| Latest deck (post fresh trigger 2026-05-05 05:29 UTC) | 289 slides at `/app/static/downloads/BNI_Kronos_Meeting_2043eca3.pptx` |
| **Bug repro** | **CONFIRMED LIVE**: at least one clone (slide #14 in deck) extracts as `["President", "Gaurang Shah"]` only — MISSING the "President Announcement" title that base president slides 3, 10, 22, 23, 43 etc. show as `["President Announcement", "President", "Gaurang Shah"]`. M19 is needed. |

The N1+N2+N7 path resolves the title for clones whose render goes through the role-mapping → sponsor_card → Python-default-fill chain. But for clones rendered via the customSlideDefs branch (where `default: ""` is hard-coded), the title falls through empty. M19 fixes this at source.

**D. C33 prod state**:

| Metric | Value |
|---|---|
| `slide_34_education_slot` SlideDefinition row | EXISTS — slideType `image_slide`, isEnabled=true, displayOrder=47, config.title=`NETWORKING EDUCATION` |
| RoleSlideMapping rows for slide_34 | None expected (STATIC slide); execution should query and clean up if any exist |
| "Education Slot" text in latest deck | NEVER appears (Python skips because slide_34 not in MEETING_SLIDES post-2026-04-20 cleanup) |
| **Bug repro** | **CONFIRMED LIVE**: ghost row in /slide-manager UI, no deck render. M20 cleanup needed. |

**E. Postgres connection details** (use these — the planning agents discovered the real container/db/user names):

```
Host:           bni@192.168.2.25 (SSH, key auth)
Container:      bni-tlr-db-1     ← NOT "kronos-db-1"
Database:       bni_tlr          ← NOT "kronos"
User:           bni_user         ← NOT "kronos"
Connection:     ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "<SQL>"'
```

PPT service container (for python-pptx deck inspection):
```
Container:      kronos-ppt-service-1
Latest deck:    /app/static/downloads/BNI_Kronos_Meeting_*.pptx  (find via `glob.glob` + `os.path.getmtime` max)
Trigger fresh:  curl -k -X POST -H "Content-Type: application/json" \
                  -d '{"chapterId":"612ceca3-d861-473f-981e-45e24f249c9b"}' \
                  https://kronos.letsdoitsmartly.com/api/ppt/auto-generate
```

### Drift gate at execution start

If execution runs > 24h after 2026-05-05: dispatch the same 4-agent re-verify in parallel. Diff vs locked baseline above. If all match, proceed silently to Wave A. If any drift, surface a brief delta to user before starting Wave A. If ≤ 24h, skip the re-verify entirely — pre-flight is considered complete.

---

# Round 6 Implementation Plan

## Strategy

Bundle into THREE small MRs, ALL parallelizable:

| MR | Branch | Worktree | Changes | Notes |
|---|---|---|---|---|
| **M18** | `feat/visitor-host-mentor-coordinator-sponsor-card` | `.worktrees/r6-vh-mc-sponsor-card/` | C30 + C31 | New migration + role-defaults flip. Independent. |
| **M19** | `fix/cloned-slide-title-default` | `.worktrees/r6-cloned-title/` | C32 | One-file `customSlideDefs` change in `auto-generate/route.ts`. Independent. |
| **M20** | `chore/remove-education-slot-stale-row` | `.worktrees/r6-education-slot-cleanup/` | C33 | One-line DELETE migration. Independent. |
| **M21** | `fix/interleave-only-templates-skip` | `.worktrees/r6-interleave-skip/` | C34 + C36 | Skip standalone render of templateKey=`power_slot` AND `fff` (or whatever the FFF templateKey is in main). One Set, two entries. |
| **M22** | `feat/add-slide-simplified-blank-only` | `.worktrees/r6-add-slide-blank/` | C35 | Strip Add Slide dialog to 4 fields + add blank Python template. UI + Python only; no API change. |
| **M23** | `fix/fff-rnt-weekly-text-overlap` | `.worktrees/r6-text-overlap/` | C37 + C38 | Python template fixes in [ppt-service/templates_weekly.py](../../ppt-service/templates_weekly.py): move FFF name up + tighten R&T/Weekly fit-ladders. |
| **M24** | `chore/kronos-weekly-displayorder-fix` | `.worktrees/r6-weekly-order/` | C39 | Idempotent data migration: shift displayOrders ≥67 by +5; place Welcome Visitors (Copy) + Silver A/B at 67-71. Kronos-chapter scoped. |

**Parallelization**: All SEVEN MRs touch DIFFERENT files with NO shared state. Dispatch all 7 worktree-isolated execution subagents simultaneously per `superpowers:dispatching-parallel-agents`. They merge in any order.

**Sequencing constraint**: NONE between the seven. The execution chat fans them all out as Wave A. After all merge + deploy, run the End-to-end verification.

### Exact files touched per MR (post-audit, locked 2026-05-05)

| MR | Files to MODIFY | Files to CREATE | Tests (CREATE) | DB migration |
|---|---|---|---|---|
| **M18** | [src/lib/role-defaults.mjs](../../src/lib/role-defaults.mjs) — verified structure: `slideMappings: [{ slideId, displayOrder }]`. Edit lvh entry (line ~80-85): change to `slideMappings: [{ slideId: "slide_14_visitor_host_lead", displayOrder: 1, templateKey: "sponsor_card" }]`. Edit mentor-coordinator entry (line ~109-117): same shape, slide_22 + templateKey="sponsor_card". | none | `tests/unit/r6-vh-mc-defaults.test.mjs` (3 cases) | `prisma/migrations/20260507a_visitor_host_mentor_coordinator_sponsor_card/migration.sql` (INSERT lvh mapping if missing + UPDATE mentor-coordinator mapping to sponsor_card + align mapping displayMode) |
| **M19** | [src/app/api/ppt/auto-generate/route.ts](../../src/app/api/ppt/auto-generate/route.ts) lines 309-322 (customSlideDefs `.map`: change `default: ""` at line 317 to `default: (d.label \|\| "").replace(/\s*\(Copy\)\s*$/, "")`) | none | `tests/unit/r6-cloned-title-default.test.mjs` (4 cases) | none |
| **M20** | none | `prisma/migrations/20260507b_remove_education_slot_stale/migration.sql` (DELETE RoleSlideMapping + SlideDefinition for slide_34) | none (data migration) | (created above) |
| **M21** | [src/lib/ppt/slide-asset-check.mjs](../../src/lib/ppt/slide-asset-check.mjs) line ~41 area (add `INTERLEAVE_ONLY_TEMPLATE_KEYS = Set(['power_slot'])` + `INTERLEAVE_ONLY_SLIDE_KEYS = Set(['slide_60a_fastest_finger_first'])` + `isInterleaveOnlySlide(slideKey, templateKey)` export); [src/lib/ppt/slide-asset-check.ts](../../src/lib/ppt/slide-asset-check.ts) (re-export the new fn alongside existing); [src/app/api/ppt/auto-generate/route.ts](../../src/app/api/ppt/auto-generate/route.ts) line 18 (extend import) + line 397 (OR-combine check); [src/app/api/ppt/generate-bundle/route.ts](../../src/app/api/ppt/generate-bundle/route.ts) line 22 + 70 (same); [src/app/api/ppt/route.ts](../../src/app/api/ppt/route.ts) line 5 + 46 (same). **Do NOT touch** [src/lib/ppt/slide-numbering.ts](../../src/lib/ppt/slide-numbering.ts) line 174 — preserve UI numbering. | none | `tests/unit/r6-interleave-only-skip.test.mjs` (7 cases) | none |
| **M22** | [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) AddSlideDialog (lines 358-521): drop Type select; add Insert-After select; default templateKey to `'blank'`; hardcode submit `slideType: "STATIC"`; [ppt-service/slide_templates.py](../../ppt-service/slide_templates.py) (register `'blank'` in TEMPLATE_MAP) | `ppt-service/templates_blank.py` (new file with `build_blank_slide(prs, data)` that calls `_add_bg(slide)` on Layout-11 and returns) | `tests/unit/r6-add-slide-simplified.test.tsx` (6 cases); `ppt-service/tests/test_blank_template.py` (2 cases) | none |
| **M23** | [ppt-service/templates_weekly.py](../../ppt-service/templates_weekly.py) — verified function locations on main: `def build_weekly_presentation_slide` at line **149** (PHOTO MODE name fit-ladder around line 394-397); `def _build_fff_slide` at line **504** (Next-Presenter overlay block at lines 524-528, calls into `build_single_person_slide` for name); `def build_referrals_testimonials_slide` at line **549** (PHOTO MODE name fit-ladder around line 754-757). [ppt-service/templates_person.py](../../ppt-service/templates_person.py) `build_single_person_slide` — add new `name_top` kwarg (default 4.62") so `_build_fff_slide` can pass `name_top=4.05`. | none | `ppt-service/tests/test_fff_no_overlap.py` (1 case); `ppt-service/tests/test_rnt_long_name_fit.py` (3 cases); `ppt-service/tests/test_weekly_long_name_fit.py` (1 case) | none |
| **M24** | none | `prisma/migrations/20260507c_kronos_weekly_displayorder_fix/migration.sql` (DO $$ block: idempotency guard via clone displayOrder check; UPDATE shift +5 for displayOrder >= 67; UPDATE 5 target slides to 67-71) | none (idempotent data migration) | (created above) |

---

## MR M18 — C30 + C31 Visitor Host Lead + Mentor Coordinator dash

### Findings (verified 2026-05-05)

- LVH (slug `lvh`) maps to `slide_14_visitor_host_lead`. **No RoleSlideMapping row exists in prod** — must INSERT (not just UPDATE).
- Mentor Coordinator (slug `mentor-coordinator`) maps to `slide_22_mentor_coordinator` with current `templateKey='multi_person'`. UPDATE the row.
- Slide 14 catalog entry uses `single_person`-friendly schema today; per Round 5 architecture, switching the RoleSlideMapping templateKey to `sponsor_card` re-routes rendering through `templates_sponsor_card.build_sponsor_card_slide`. No catalog field change needed (DESIGNATION slides resolve templateKey from RoleSlideMapping at render time per `designation-core.mjs`).
- displayMode policy:
  - `lvh`: keep current `COMPANY_INFO` (subtitle = member's company name) — matches Title Sponsor's behavior.
  - `mentor-coordinator`: keep `RoleDefinition.displayMode='ROLE_TITLE'` (subtitle = role text "Mentor Coordinator") — matches President/VP/LT/NE behavior. The mapping currently has `COMPANY_INFO` which is overridden by RoleDefinition per `designation-core.mjs` resolution rule (`role.displayMode || mapping.displayMode`). Optionally normalize the mapping displayMode to ROLE_TITLE for consistency.
- Visitor Host Members (slug `visitor-host`) is OUT OF SCOPE per user "Lead only" — leave as `multi_person` grid.

### Files

- **Create** `prisma/migrations/20260507a_visitor_host_mentor_coordinator_sponsor_card/migration.sql`:
  ```sql
  -- Round 6 C30+C31 — flip Visitor Host Lead (LVH) + Mentor Coordinator
  -- to sponsor_card template (dash + bottom-weighted layout).
  --
  -- LVH has no RoleSlideMapping row in Kronos prod — INSERT it.
  -- Mentor Coordinator has a row with multi_person — UPDATE it.
  -- Idempotent: NOT EXISTS guard on insert, IS DISTINCT FROM on update.

  -- Step 1: Ensure LVH has a RoleSlideMapping row pointing at slide_14
  INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideId", "templateKey", "displayMode", "displayOrder", "createdAt", "updatedAt")
  SELECT
    gen_random_uuid(),
    rd.id,
    'slide_14_visitor_host_lead',
    'sponsor_card',
    'COMPANY_INFO'::"SlideDisplayMode",
    0,
    NOW(),
    NOW()
  FROM "RoleDefinition" rd
  WHERE rd.slug = 'lvh'
    AND NOT EXISTS (
      SELECT 1 FROM "RoleSlideMapping" rsm
      WHERE rsm."roleDefinitionId" = rd.id
        AND rsm."slideId" = 'slide_14_visitor_host_lead'
    );

  -- Step 2: Update mentor-coordinator mapping → sponsor_card
  UPDATE "RoleSlideMapping" rsm
  SET "templateKey" = 'sponsor_card'
  FROM "RoleDefinition" rd
  WHERE rsm."roleDefinitionId" = rd.id
    AND rd.slug = 'mentor-coordinator'
    AND rsm."slideId" = 'slide_22_mentor_coordinator'
    AND rsm."templateKey" IS DISTINCT FROM 'sponsor_card';

  -- Step 3 (optional consistency): align mapping displayMode with role displayMode
  UPDATE "RoleSlideMapping" rsm
  SET "displayMode" = 'ROLE_TITLE'::"SlideDisplayMode"
  FROM "RoleDefinition" rd
  WHERE rsm."roleDefinitionId" = rd.id
    AND rd.slug = 'mentor-coordinator'
    AND rsm."slideId" = 'slide_22_mentor_coordinator'
    AND rsm."displayMode"::text IS DISTINCT FROM 'ROLE_TITLE';

  -- Step 4: Existing LVH update path (in case row already exists from a prior partial run)
  UPDATE "RoleSlideMapping" rsm
  SET "templateKey" = 'sponsor_card', "displayMode" = 'COMPANY_INFO'::"SlideDisplayMode"
  FROM "RoleDefinition" rd
  WHERE rsm."roleDefinitionId" = rd.id
    AND rd.slug = 'lvh'
    AND rsm."slideId" = 'slide_14_visitor_host_lead'
    AND (rsm."templateKey" IS DISTINCT FROM 'sponsor_card'
         OR rsm."displayMode"::text IS DISTINCT FROM 'COMPANY_INFO');
  ```
- **Modify** [src/lib/role-defaults.mjs](../../src/lib/role-defaults.mjs) — find the `lvh` + `mentor-coordinator` entries; set their default `templateKey` to `'sponsor_card'`. Keep existing `displayMode` unchanged unless the file lists it explicitly.
- **Modify** [src/lib/seedRoleDefaults.ts](../../src/lib/seedRoleDefaults.ts) — same edits, mirror the .mjs.
- **Verify do NOT touch** [ppt-service/meeting_config.py](../../ppt-service/meeting_config.py) — DESIGNATION-type slides resolve template at render time from RoleSlideMapping, so no catalog change is required. Round 5 M11 set the precedent.

### Tests (TDD)

- **Create** `tests/unit/r6-vh-mc-defaults.test.mjs`:
  1. Failing test: `DEFAULT_ROLES.find(r => r.slug === 'lvh').templateKey === 'sponsor_card'`
  2. Failing test: `DEFAULT_ROLES.find(r => r.slug === 'mentor-coordinator').templateKey === 'sponsor_card'`
  3. Failing test: same for seedRoleDefaults.ts seed shape
- **Migration smoke**: spin up local docker postgres, run `npx prisma migrate dev`, then re-query the same SQL the verification used; expect 1 row inserted (lvh) + 1 updated (mentor-coordinator) + 1 normalized (mentor-coordinator displayMode).

### Verification (after merge + prod deploy)

1. SQL re-check (use connection from Pre-flight section E):
   ```bash
   ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "
     SELECT rd.slug, rsm.\"templateKey\", rsm.\"displayMode\"
     FROM \"RoleDefinition\" rd
     JOIN \"RoleSlideMapping\" rsm ON rsm.\"roleDefinitionId\" = rd.id
     WHERE rd.slug IN ('lvh', 'mentor-coordinator')
     ORDER BY rd.slug;"'
   ```
   Expected output:
   - `lvh        | sponsor_card | COMPANY_INFO`
   - `mentor-coordinator | sponsor_card | ROLE_TITLE`

2. Trigger fresh deck regeneration (use the curl from Pre-flight section E), then python-pptx scan in `kronos-ppt-service-1`. Find the slide for LVH (assigned member: **Anuj Anjaria**) and the slide for Mentor Coordinator (**Vishakha Kataria**). Both must render with: photo LEFT, subtitle text in BLACK mid-right (company for LVH; "Mentor Coordinator" for the role), RED dash rectangle, member name in RED bottom-right — visually identical to Title Sponsor / President sponsor_card layout.

3. /designations UI visual sanity (already correct per N1 fix): confirm LVH + Mentor Coordinator role-title input field is visible if displayMode is ROLE_TITLE.

### M18 pre-push gate + push + MR (standard)

```bash
cd .worktrees/r6-vh-mc-sponsor-card
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git push -u gitlab feat/visitor-host-mentor-coordinator-sponsor-card
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"feat/visitor-host-mentor-coordinator-sponsor-card","target_branch":"main",
       "title":"feat(ppt): C30+C31 LVH + Mentor Coordinator on sponsor_card",
       "description":"See plan section M18.","remove_source_branch":true}'
```

---

## MR M19 — C32 Cloned slide title default

### Findings (verified 2026-05-05)

- 11 cloned President SlideDefinition rows exist in Kronos prod, all `isCustom=true`, `templateKey='single_person'` (legacy from before Round 5 M11), `config.title` empty, label suffixed with " (Copy)".
- Latest 286-slide prod deck shows "President Announcement" title on 12 distinct slides — incomplete coverage suggesting some clones miss the Python default-fill path. User-reported regression.
- Round 5 N2 (commit `1429c2a`) fixed FUTURE clones by replicating RoleSlideMapping. N7 (commit `137c54e`) backfilled 6 historical orphans. But the customSlideDefs builder in [src/app/api/ppt/auto-generate/route.ts](../../src/app/api/ppt/auto-generate/route.ts) lines 309-322 still hard-codes:
  ```typescript
  fields: [
    { key: "title", type: "text", default: "" },   // ← empty default
    ...
  ]
  ```
  Python's app.py default-fill at lines 730-742 uses `if default:` — empty string is falsy → no title injected. When the role-mapping/sponsor_card path doesn't pre-populate `data["title"]` (as designed for sponsor_card per N1), the clone falls through to the template's hardcoded `'Announcement'` literal or blank.

### Locked design

Universal fix at the customSlideDefs source. Use the slide's `label` field (which is "President Announcement (Copy)" for President clones, "Birthday Announcement (Copy)" for Birthday clones, etc.), strip the trailing " (Copy)" suffix, and set as the title field default. This:

- **Fixes**: every cloned slide gets a meaningful title default, regardless of templateKey or role binding state.
- **Doesn't regress**: no other code path is touched. customSlideDefs only applies to `isCustom=true` slides.
- **Affects all clone types**: President, Birthday, Quote, Total Business Done, etc. — all clones improve from blank-or-literal to proper title. Per user directive "no other copies get affected" interpreted as "don't introduce regressions to other clone types": this is purely additive; no clone currently renders a title field that this fix would override.

### Files

- **Modify** [src/app/api/ppt/auto-generate/route.ts](../../src/app/api/ppt/auto-generate/route.ts) lines 309-322 — change customSlideDefs map to compute the title default per slide:
  ```typescript
  const customSlideDefs = allSlideDefs
    .filter((d) => d.isCustom)
    .map((d) => {
      // Strip trailing " (Copy)" the clone API appends so the rendered
      // title matches the original slide's title rather than the in-UI label.
      const titleDefault = (d.label || "").replace(/\s*\(Copy\)\s*$/, "");
      return {
        id: d.slideKey,
        template: d.templateKey || "title_only",
        label: d.label,
        section: d.section,
        fields: [
          { key: "title", type: "text", default: titleDefault },
          { key: "image", type: "photo" },
          { key: "video_path", type: "video" },
          { key: "full_slide", type: "hidden", default: "" },
          { key: "value", type: "text", default: "" },
          { key: "label", type: "text", default: "" },
        ],
      };
    });
  ```

### Tests (TDD)

- **Create** `tests/unit/r6-cloned-title-default.test.mjs`:
  1. Failing test: build customSlideDefs from `[{slideKey:"slide_04_president_announcement_1__clone_X", label:"President Announcement (Copy)", isCustom:true, templateKey:"single_person", section:"X"}]` → returned `fields[0]` has `default: "President Announcement"` (NO suffix).
  2. Failing test: clone with double suffix `"X (Copy) (Copy)"` → strip ONLY trailing one → `"X (Copy)"`. (Multiple clones of the same source progressively accumulate (Copy) suffixes — only the most recent gets stripped, preserving lineage.)
  3. Failing test: non-clone-named custom slide (label `"Just A Name"`) → default = `"Just A Name"` unchanged.
  4. Failing test: empty/null label → default = `""` (preserves current empty-string fallback).

### Verification (after merge + prod deploy)

1. Trigger /ppt-builder Auto Generate on prod. Download deck.
2. python-pptx scan: every slide whose underlying SlideDefinition has `isCustom=true AND label LIKE '%(Copy)'` renders with a non-empty title that matches the parent's title.
3. Specifically: all 11 cloned President rows (5 currently enabled per Round 5 bugfixes plan) render with title "President Announcement".
4. Sanity: enable a quote clone in /slide-manager → regenerate → confirm it renders with title "Positive Quote" (not "(Copy)" suffix, not blank).
5. No regression: existing non-clone slides (President 13 base, sponsor_card slides, weekly cards, etc.) render unchanged.

### M19 pre-push gate + push + MR (standard)

```bash
cd .worktrees/r6-cloned-title
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git push -u gitlab fix/cloned-slide-title-default
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"fix/cloned-slide-title-default","target_branch":"main",
       "title":"fix(ppt): C32 cloned slide title default uses parent label",
       "description":"See plan section M19.","remove_source_branch":true}'
```

---

## MR M20 — C33 Education Slot stale DB row cleanup

### Findings (verified 2026-05-05)

- `slide_34_education_slot` was deleted from [ppt-service/meeting_config.py](../../ppt-service/meeting_config.py) and [src/lib/ppt-slides.ts](../../src/lib/ppt-slides.ts) per the 2026-04-20 consolidation plan ([docs/plans/archive/2026-04/2026-04-20-slide-titles-reorder-consolidation-manager.md](../../docs/plans/archive/2026-04/2026-04-20-slide-titles-reorder-consolidation-manager.md), task A4) — merged into `slide_35_networking_education`.
- Row STILL exists in Kronos prod: slideKey=`slide_34_education_slot`, templateKey=`image_slide`, isEnabled=true, displayOrder=47, config.title=`NETWORKING EDUCATION`.
- slide-numbering.mjs queries `SlideDefinition` table → assigns position 47 to it → /slide-manager displays.
- Python iterates `MEETING_SLIDES` config → no slide_34 entry → silently skips → never renders.
- Net effect: ghost slide in /slide-manager UI, no impact on rendered deck.

### Locked design

Single-statement migration to DELETE the stale row. Idempotent (DELETE matching no rows on subsequent runs is a no-op).

Out of scope: no need to touch source code (slide_34 was already removed from `meeting_config.py` + `ppt-slides.ts` two weeks ago — that part of the consolidation completed). This migration purges the orphaned DB row that escaped the original cleanup.

### Files

- **Create** `prisma/migrations/20260507b_remove_education_slot_stale/migration.sql`:
  ```sql
  -- Round 6 C33 — purge slide_34_education_slot stale SlideDefinition row.
  --
  -- Background: 2026-04-20 consolidation merged slide_34 into
  -- slide_35_networking_education and deleted slide_34's catalog entry from
  -- meeting_config.py + ppt-slides.ts. The DB row was never removed, so
  -- slide-numbering UI (which queries SlideDefinition directly) shows a
  -- ghost entry that Python skips during render.
  --
  -- Idempotent: DELETE matching no rows on re-run.

  DELETE FROM "RoleSlideMapping"
  WHERE "slideId" = 'slide_34_education_slot';

  DELETE FROM "SlideDefinition"
  WHERE "slideKey" = 'slide_34_education_slot';
  ```

### Tests

- No unit-test path applies (pure data migration). Verification is direct DB query post-deploy.

### Verification (after merge + prod deploy)

1. SQL re-check (use connection from Pre-flight section E):
   ```bash
   ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "
     SELECT COUNT(*) FROM \"SlideDefinition\" WHERE \"slideKey\"='\''slide_34_education_slot'\'';"'
   ```
   Expected: `0`.
2. Open /slide-manager in browser → confirm "Education Slot" entry no longer appears.
3. Re-render deck → confirm total slide count unchanged (Python was already skipping; this just removes the ghost UI entry).
4. /slide-manager UI sanity: no broken layout, neighboring slides 33 and 35 still render correctly.

### M20 pre-push gate + push + MR (standard)

```bash
cd .worktrees/r6-education-slot-cleanup
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git push -u gitlab chore/remove-education-slot-stale-row
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"chore/remove-education-slot-stale-row","target_branch":"main",
       "title":"chore(db): C33 purge slide_34_education_slot stale row",
       "description":"See plan section M20.","remove_source_branch":true}'
```

---

## MR M21 — C34 + C36 Interleave-only template standalone render skip

### Findings (verified 2026-05-05)

User-reported symptom: a near-empty slide titled "Power Slot" appears at deck position 140, between "Did We Skip Anyone?" (139) and "Visitor Introductions" (141), distinct from the 5 correctly-interleaved Power Slot media items inside the Weekly Presentation block.

DB inspection (Kronos chapter, displayOrder window 60-67):
```
slideKey                       | label                          | templateKey         | isEnabled | displayOrder
slide_45_weekly_presentation_title | Weekly Presentation        | title_only          | t         | 61
slide_46_weekly_presentation   | Weekly Presentation Member Slides | weekly_presentation | t      | 62
slide_66b_power_slot           | Power Slot                     | grid                | f         | 63
slide_47_did_we_skip           | Did We Skip Anyone?            | title_only          | t         | 64
slide_46a_power_slots          | Power Slot Media               | power_slot          | t         | 65   ← THIS RENDERS BLANK STANDALONE
slide_50_visitor_introductions | Visitor Introductions          | image_slide         | t         | 66
```

User confirmed: `slide_46a_power_slots` is the data-holder editable in /slide-manager → "Power Slot Media" form, where they upload the 5 power-slot media items. Round 4 M8's `computeInterleavedPositions` utility reads slide_46a's config and injects the 5 items into the Weekly Presentation render path (working correctly — user sees the 5 interleaved between weekly cards).

The bug: in addition to the interleave, the deck-build pipeline ALSO renders `slide_46a_power_slots` standalone via `templates_power_slot.build_power_slot_slide`. After the interleave consumed the data, no media remains for the standalone call → blank slide with just the "Power Slot" title.

### Locked design (verified 2026-05-05)

Skip standalone rendering by EITHER templateKey OR slideKey match. Asymmetric per-slide because:

- **Power Slot (C34)**: `slide_46a_power_slots` has its own `templateKey="power_slot"` (DATA_DRIVEN). Skip by **templateKey**.
- **FFF (C36)**: `slide_60a_fastest_finger_first` is DESIGNATION with NO catalog templateKey (resolves at render time from RoleSlideMapping → likely `single_person`). Skipping by templateKey would also skip every other single_person slide — wrong. Skip by **slideKey** instead.

Both slides stay visible/editable in /slide-manager (user manages items there); deck-build pipeline excludes them from standalone render. Interleaved items continue rendering inside parent blocks (Power Slot → Weekly Presentation; FFF → Referrals & Testimonials) via Round 4 M8/M9 logic.

**Verified source-side state (gitlab/main commit 1edcbe2)**:

```
src/lib/ppt-slides.ts:184-185   // FFF catalog entry — NO templateKey field
   { id: "slide_60a_fastest_finger_first", label: "Fastest Finger First",
     type: "DESIGNATION", section: "Referrals & Testimonials" }

src/lib/ppt-slides.ts:186       // Power Slot in R&T (different from slide_46a — disabled)
   { id: "slide_66b_power_slot", label: "Power Slot",
     type: "DATA_DRIVEN", section: "Referrals & Testimonials", templateKey: "multi_person" }

(slide_46a_power_slots in Weekly Presentation has templateKey="power_slot" — verified in Kronos prod DB)
```

Implementation choice (execution chat picks the smaller patch):

- **Option A (preferred — Node-side, mirrors Round 5 N4 pattern)**: Add `isInterleaveOnlyTemplate(templateKey: string): boolean` helper to [src/lib/ppt/slide-asset-check.mjs](../../src/lib/ppt/slide-asset-check.mjs) (alongside the existing `slideHasMissingRequiredAsset`). Returns `true` for `'power_slot'`. Wire into the same call sites that already use `slideHasMissingRequiredAsset` (auto-generate route + generate-bundle + /api/ppt). Effect: payload's `enabled` map sets the slide to `false` at deck-build time only — DB and /slide-manager untouched.

- **Option B (alternative — Python-side)**: In [ppt-service/templates_power_slot.py](../../ppt-service/templates_power_slot.py) `build_power_slot_slide`, detect empty/already-consumed data and `return None` (skip slide). Then `app.py` skips emission. Smaller code surface but couples render logic with consumption state.

Either option achieves the same user-visible outcome. Option A is consistent with the existing N4 helper and easier to test in isolation — that's the default. Note `slide_66b_power_slot` (templateKey=`grid`, isEnabled=false) is unaffected by either option — it's already disabled and harmless. Optionally include a one-line `DELETE FROM "SlideDefinition" WHERE "slideKey" = 'slide_66b_power_slot' AND "isEnabled" = false;` in the M21 migration to clean it up; OR leave it alone since the user didn't flag it.

### Files

- **Modify** [src/lib/ppt/slide-asset-check.mjs](../../src/lib/ppt/slide-asset-check.mjs) (and the .ts twin if one exists per Round 5 N4) — export `isInterleaveOnlyTemplate(templateKey)`:
  ```javascript
  // Slides whose data is fully consumed by an interleave step into a parent
  // slide — standalone render produces a blank/duplicate slide.
  //   - templateKey "power_slot" (Round 4 M8): slide_46a_power_slots's items
  //     are inserted into slide_46_weekly_presentation _cards.
  //   - slideKey "slide_60a_fastest_finger_first" (Round 4 M9): a DESIGNATION
  //     slide with no own templateKey; assignments are interleaved into
  //     slide_66_referrals_testimonials _cards. Must skip by slideKey because
  //     the resolved templateKey is "single_person" (shared with many other
  //     slides — can't skip by template).
  const INTERLEAVE_ONLY_TEMPLATE_KEYS = new Set(['power_slot']);
  const INTERLEAVE_ONLY_SLIDE_KEYS = new Set(['slide_60a_fastest_finger_first']);

  export function isInterleaveOnlySlide(slideKey, templateKey) {
    return INTERLEAVE_ONLY_SLIDE_KEYS.has(slideKey)
        || INTERLEAVE_ONLY_TEMPLATE_KEYS.has(templateKey);
  }
  ```
- **Modify** the 3 deck-build call sites (verified at planning):
  - [src/app/api/ppt/auto-generate/route.ts](../../src/app/api/ppt/auto-generate/route.ts) — line 18 (import) + line 397 (call site). Add new import + OR-combine.
  - [src/app/api/ppt/generate-bundle/route.ts](../../src/app/api/ppt/generate-bundle/route.ts) — line 22 (import) + line 70 (call site).
  - [src/app/api/ppt/route.ts](../../src/app/api/ppt/route.ts) — line 5 (import) + line 46 (call site).
  At each, OR-combine the new check (NEW import line: `import { slideHasMissingRequiredAsset, isInterleaveOnlySlide } from "@/lib/ppt/slide-asset-check";`):
  ```javascript
  const skipFromDeck =
    slideHasMissingRequiredAsset(def.slideKey, def.templateKey, cfg)
    || isInterleaveOnlySlide(def.slideKey, def.templateKey);
  if (skipFromDeck) enabledMap[def.slideKey] = false;
  ```
- **Do NOT touch** [src/lib/ppt/slide-numbering.ts](../../src/lib/ppt/slide-numbering.ts) line 174 — the slide must stay visible in /slide-manager numbering; only deck render is suppressed. (Round 5 N4 added `slideHasMissingRequiredAsset` here for image_slide-with-missing-asset case; we deliberately do NOT extend that for interleave-only slides because the user edits Power Slot Media + FFF here.)
- **Update** [src/lib/ppt/slide-asset-check.ts](../../src/lib/ppt/slide-asset-check.ts) shim — re-export `isInterleaveOnlySlide` alongside the existing `slideHasMissingRequiredAsset` re-export.
- **Optionally include** in the M21 migration (`prisma/migrations/20260507c_cleanup_orphan_power_slot_grid/migration.sql`):
  ```sql
  DELETE FROM "SlideDefinition"
  WHERE "slideKey" = 'slide_66b_power_slot' AND "isEnabled" = false;
  ```
  Decision deferred to execution: ship if clean, skip if it adds review friction.

### Tests (TDD)

- **Create** `tests/unit/r6-interleave-only-skip.test.mjs`:
  1. Failing test: `isInterleaveOnlySlide('slide_46a_power_slots', 'power_slot')` returns `true` (templateKey path).
  2. Failing test: `isInterleaveOnlySlide('slide_60a_fastest_finger_first', 'single_person')` returns `true` (slideKey path).
  3. Failing test: `isInterleaveOnlySlide('slide_46_weekly_presentation', 'weekly_presentation')` returns `false` (interleave CONSUMER, not producer).
  4. Failing test: `isInterleaveOnlySlide('slide_99_anything', 'image_slide')` returns `false`.
  5. Failing test: `isInterleaveOnlySlide('slide_60a_fastest_finger_first', 'sponsor_card')` STILL returns `true` (slideKey wins over any templateKey — defense against future RoleSlideMapping edits).
  6. Failing integration test: build the deck-build payload from a fixture with both target slides + isEnabled=true → expect both `enabled` flags to be `false` post-helper.
  7. Failing test: slide-numbering output for the same fixture STILL counts both slides (invariant: numbering UI unchanged).

### Verification (after merge + prod deploy)

1. Trigger fresh deck regeneration (use the curl from Pre-flight section E).
2. python-pptx-inspect deck slides 135-150. Expected:
   - Slide 139: "Did We Skip Anyone?"
   - Slide 140: "Visitor Introductions" (was 141 before the fix; total slide count drops by 1)
   - "Power Slot" standalone blank slide GONE from this range.
3. Confirm 5 Power Slot interleaved items still render inside the Weekly Presentation block (between weekly member cards) — interleave invariant preserved.
4. /slide-manager UI: open "Power Slot Media" entry → confirm the 5 uploaded items still show, still editable.
5. Total deck count drops by exactly 1 (the standalone) compared to pre-fix.

### M21 pre-push gate + push + MR (standard)

```bash
cd .worktrees/r6-interleave-skip
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git push -u gitlab fix/interleave-only-templates-skip
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"fix/interleave-only-templates-skip","target_branch":"main",
       "title":"fix(ppt): C34+C36 skip standalone render of power_slot + fff",
       "description":"See plan section M21.","remove_source_branch":true}'
```

---

## MR M22 — C35 Simplified Add Slide dialog + blank template

### Findings (verified 2026-05-05)

Current Add Slide UI ([src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) lines 358-521, `AddSlideDialog` component):

| Field today | Type | Behavior |
|---|---|---|
| Slide Name | text | required, 1-200 chars |
| Type | select (4 options: STATIC / DATA_DRIVEN / DESIGNATION / RULES_BASED) | required, defaults STATIC |
| Section | select (existing sections) | required |
| Template | select (4 options: image_slide / title_only / text_content / big_value) | shown only when Type=STATIC; for non-STATIC, an empty/default templateKey is sent |

**No "Insert After" picker exists in the dialog today.** New slides append to the end of `displayOrder`. The user must drag-reorder afterwards.

API at [src/app/api/chapters/[chapterId]/slide-definitions/route.ts](../../src/app/api/chapters/[chapterId]/slide-definitions/route.ts) lines 84-144 already supports the locked design — POST accepts arbitrary `slideType`, `templateKey`, `displayOrder`, and `config`; auto-generates `slideKey`; sets `isCustom=true`; auto-shifts later rows when `displayOrder` is provided. No backend change required.

Master layout chrome (bg + header band + footer band) is already added to every slide via `_add_bg(slide)` (theme.py:424-453) plus PowerPoint Layout 11 (which carries the baked-in header/footer chrome). The cleanest "blank" render is just `_add_bg(slide)` on a Layout-11 slide and nothing else inside the safe zone.

No `blank` key exists in `ppt-service/slide_templates.py` `TEMPLATE_MAP` — needs to be added.

### Locked design

**UI (page.tsx AddSlideDialog)**:
- Hide / remove the `Type` select. Hardcode `slideType="STATIC"` in submit payload.
- Add an "Insert After" select listing every existing enabled slide grouped by section, plus an "End of deck" sentinel option (default). Selected slide → submit `displayOrder = selectedSlide.displayOrder + 1`. "End of deck" → omit `displayOrder` (API appends).
- Keep `Section` select (already exists, no changes).
- Keep `Template` select but: default to `"blank"`, list `[blank, title_only, image_slide, text_content, big_value]` (or just `[blank]` if user wants pure simplification — execution decides based on user's "Template you can choose as per need" wording, defaulting to all 5 as freedom-without-complexity).
- Submit payload: `{ label, slideType: "STATIC", section, templateKey, displayOrder?, config: {} }`.
- The dialog title/description copy updates to "Add a blank slide" (or similar) to communicate the simplified scope.

**Python (templates_blank.py — NEW)**:
```python
"""Blank slide: master layout only (bg + header/footer chrome). No content."""
from theme import _add_bg

def build_blank_slide(prs, data=None):
    """Create a slide with the standard background + Layout 11 chrome and
    nothing inside the safe zone. The user can edit the slide's config later
    to add specific content via /slide-manager (e.g. switching templateKey
    to title_only/image_slide/etc. once the slide is in place)."""
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    _add_bg(slide)
    return slide
```

**Register** in [ppt-service/slide_templates.py](../../ppt-service/slide_templates.py) TEMPLATE_MAP:
```python
from templates_blank import build_blank_slide
# ...
TEMPLATE_MAP = {
    # ... existing entries ...
    'blank': build_blank_slide,
}
```

### Files

- **Modify** [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) `AddSlideDialog` (lines 358-521):
  - Drop the Type select element + state.
  - Add Insert-After select (build options from the existing `slides` prop already passed for the section list — no new data fetch needed).
  - Default `templateKey` to `"blank"`.
  - Submit handler hardcodes `slideType: "STATIC"`.
- **Create** `ppt-service/templates_blank.py` with `build_blank_slide` per the snippet above.
- **Modify** [ppt-service/slide_templates.py](../../ppt-service/slide_templates.py) — register `'blank'` in TEMPLATE_MAP.
- **Verify** [src/app/api/chapters/[chapterId]/slide-definitions/route.ts](../../src/app/api/chapters/[chapterId]/slide-definitions/route.ts) — no changes (Zod already accepts `templateKey: "blank"` since it's just a string).
- **Optional** small UI copy improvement: the section-list group dropdown for "Insert After" could be a `<Combobox>` (shadcn/ui) with section group headers if the existing select pattern doesn't visually scale to ~50+ slides. Execution decides per UX.

### Tests (TDD)

- **Create** `tests/unit/r6-add-slide-simplified.test.tsx` (or `.test.ts` if testing the submit payload shape, not React tree):
  1. Failing test: render `AddSlideDialog`; assert Type select is NOT in the document (regression of the simplification).
  2. Failing test: assert Insert-After select IS in the document.
  3. Failing test: with no Insert-After selected (default = end), submit payload omits `displayOrder` (or sends a sentinel value).
  4. Failing test: with Insert-After = "Slide 7 (Welcome Visitors)" → submit payload has `displayOrder = 7+1 = 8` (or whatever the source's displayOrder was + 1).
  5. Failing test: submit payload always has `slideType: "STATIC"` (no other types possible).
  6. Failing test: default `templateKey === "blank"`.
- **Create** `ppt-service/tests/test_blank_template.py`:
  1. Failing test: `build_blank_slide(prs)` returns a slide with `_add_bg` applied (background xml present).
  2. Failing test: the returned slide has zero text frames in the safe zone (only Layout 11 chrome).

### Verification (after merge + prod deploy)

1. Open https://kronos.letsdoitsmartly.com/slide-manager → click "Add Slide" → confirm dialog shows ONLY: Slide Name, Section, Insert After, Template (no "Type" picker).
2. Fill in: Name="QA Blank Test", Section=any, Insert After="Did We Skip Anyone?", Template=blank → submit. Confirm row appears in /slide-manager just below Did We Skip with isCustom=true, isEnabled=true.
3. SQL check:
   ```bash
   ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "
     SELECT \"slideKey\", \"label\", \"slideType\", \"templateKey\", \"isCustom\", \"isEnabled\", \"displayOrder\"
     FROM \"SlideDefinition\"
     WHERE \"label\" = '\''QA Blank Test'\'';"'
   ```
   Expected row with slideType=STATIC, templateKey=blank, isCustom=t, isEnabled=t.
4. Trigger fresh deck regenerate. python-pptx-inspect: the QA Blank Test slide renders (count goes up by 1) with only background + chrome, zero content text frames in the safe zone.
5. Edit the QA Blank Test slide in /slide-manager → switch templateKey to `title_only` → save. Regenerate. Confirm slide now renders with just a title (or the saved title text) instead of pure-blank — i.e., the user's editing flow works on top of the blank-default state.
6. Delete the QA Blank Test row from DB (cleanup).

### M22 pre-push gate + push + MR (standard)

```bash
cd .worktrees/r6-add-slide-blank
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
cd ppt-service && python -m pytest tests/test_blank_template.py -v && cd ..
git push -u gitlab feat/add-slide-simplified-blank-only
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"feat/add-slide-simplified-blank-only","target_branch":"main",
       "title":"feat(slide-manager): C35 simplify Add Slide to blank-only + Insert After",
       "description":"See plan section M22.","remove_source_branch":true}'
```

---

## MR M23 — C37 + C38 FFF + R&T + Weekly text overlap

### Findings (verified 2026-05-05 by template audit)

**C37 (FFF Y-collision)** — `ppt-service/templates_weekly.py::_build_fff_slide`:
- Member name text frame (from `build_single_person_slide` legacy bottom-weighted): `top=4.62" h=0.60"` → y-range 4.62-5.22
- Next-Presenter overlay added by FFF: `top=4.30" h=0.70"` → y-range 4.30-5.00
- Vertical overlap: 0.38" (4.62-5.00)

**C38 (R&T name overflow)** — `ppt-service/templates_weekly.py::build_referrals_testimonials_slide` PHOTO MODE:
- Name text frame: `left=5.0", top=1.55", w=4.0", h=0.95"` (width narrowed from 7.5" to leave 0.3" gap before stats column at left=9.3")
- Current fit-ladder: `[(14, 44), (18, 38), (24, 32), (30, 28), (40, 24), (60, 22), (80, 20)]`
- "Abhishek Mandhania" (18 chars) → 38pt → overflows the narrowed 4.0" width
- Member names ≥ 14 chars at risk: Abhishek Mandhania (18), Vipul Prajapati (15), Mehul Dhameliya (15), and likely Nandesh Sampat (13 — borderline; user-reported)

**C38 (Weekly Presentation borderline)** — `build_weekly_presentation_slide` PHOTO MODE:
- Name text frame: `left=5.0", top=1.55", w=7.5", h=0.95"`
- Current fit-ladder: `[(18, 44), (24, 38), (30, 32), (40, 26), (60, 22), (80, 20)]`
- 18-char name at 44pt with word_wrap=True can wrap to 2 lines, exceeding the 0.95" height and visually colliding with the category field at top=2.60"

### Locked design

Per CLAUDE.md "Never truncate data — auto-size fonts instead", fix is positional + fit-ladder tuning, NOT truncation.

**C37 fix** — move the member name text frame UP in FFF context. Two implementation choices:
- **A (preferred — minimal scope)**: Inside `_build_fff_slide` (templates_weekly.py), AFTER calling `build_single_person_slide`, find the existing name text frame and adjust its top position. Or pass a kwarg into `build_single_person_slide` so it accepts an override `name_top` parameter (default 4.62", FFF passes 4.05").
- **B**: Hard-shift the legacy bottom-weighted name position globally to top=4.05". Risk: affects all consumers of legacy `build_single_person_slide` (Title Sponsor pre-R5, possibly others). Higher regression risk.

Choose **A**.

**C38 fix** — re-tune fit-ladders to the actual frame widths:

For `build_referrals_testimonials_slide` PHOTO MODE name (4.0" width):
```python
fit_font_size(name, 44,
  [(12, 44), (14, 38), (18, 32), (24, 28), (30, 24), (50, 20), (80, 18)]
)
```

For `build_weekly_presentation_slide` PHOTO MODE name (7.5" width):
```python
fit_font_size(name, 44,
  [(16, 44), (20, 38), (26, 32), (35, 28), (50, 24), (70, 22), (90, 20)]
)
```

Optionally also raise the R&T name frame `height` from 0.95" → 1.10" and shift category top from 2.60" → 2.70" for extra safety with multi-line wrap.

### Files

- **Modify** [ppt-service/templates_weekly.py](../../ppt-service/templates_weekly.py):
  - `_build_fff_slide`: implement Option A (name top override) for C37
  - `build_referrals_testimonials_slide` PHOTO MODE: tighten name fit-ladder for C38
  - `build_weekly_presentation_slide` PHOTO MODE: tighten name fit-ladder for C38
- Optionally `ppt-service/templates_person.py::build_single_person_slide` — accept new `name_top` kwarg if Option A picks the kwarg path.

### Tests (TDD)

- **Create** `ppt-service/tests/test_fff_no_overlap.py`:
  1. Failing test: `_build_fff_slide(prs, member, next_presenter)` → inspect name text frame top + height vs Next-Presenter top + height; assert NO Y-overlap (name's bottom < Next-Presenter's top).
- **Create** `ppt-service/tests/test_rnt_long_name_fit.py`:
  1. Failing test: render `build_referrals_testimonials_slide` PHOTO MODE with name="Abhishek Mandhania" → assert name text frame's effective rendered width fits within 4.0" at the chosen font size (compute char × point estimate or use python-pptx text-bounds helper).
  2. Failing test: same for "Vipul Prajapati" and "Mehul Dhameliya".
- **Create** `ppt-service/tests/test_weekly_long_name_fit.py`:
  1. Failing test: render `build_weekly_presentation_slide` PHOTO MODE with name="Abhishek Mandhania" → assert name does NOT wrap to 2 lines (stays within 0.95" height).
- **Regression**: extend `ppt-service/tests/test_templates_person.py` if exists, or add a new sanity test that name-only members (no extra fields) still render unchanged with these fit-ladder edits.

### Verification (after merge + prod deploy)

1. Trigger fresh deck regenerate.
2. python-pptx-inspect FFF slides: assert name shape's `top + height` ≤ Next-Presenter shape's `top` (no overlap). Run for every FFF slide rendered.
3. python-pptx-inspect every R&T per-presenter card: for each member with name length ≥ 14, sample-check name shape's text width; confirm it fits within the 4.0" frame at the chosen font size (no overflow into stats column at 9.3").
4. python-pptx-inspect every Weekly Presentation per-presenter card: confirm name doesn't wrap to multi-line for any current member.
5. **Regression check**: rendered slides for short-name members (e.g. 8-12 char names) look identical to pre-fix at 44pt. No font-size regression for the bulk of names.

### M23 pre-push gate + push + MR (standard)

```bash
cd .worktrees/r6-text-overlap
cd ppt-service && python -m pytest tests/test_fff_no_overlap.py tests/test_rnt_long_name_fit.py tests/test_weekly_long_name_fit.py -v && cd ..
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git push -u gitlab fix/fff-rnt-weekly-text-overlap
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"fix/fff-rnt-weekly-text-overlap","target_branch":"main",
       "title":"fix(ppt): C37+C38 FFF + R&T + Weekly text overlap (move name up + tighten fit-ladders)",
       "description":"See plan section M23.","remove_source_branch":true}'
```

---

## MR M24 — C39 Kronos Weekly Presentation displayOrder fix

### Findings (verified 2026-05-05 in prod DB)

User-locked target Weekly Presentation order (post-fix):

```
displayOrder | slideKey                                                  | label
-------------|-----------------------------------------------------------|------------------------------
66           | slide_50_visitor_introductions                            | Visitor Introductions  (UNCHANGED)
67           | slide_51_welcome_visitors__clone_1777957717428            | Welcome Visitors (Copy) (was 71)
68           | slide_07a_silver_sponsor_a                                | Silver Sponsor A        (was 138)
69           | slide_07a_silver_sponsor_a_video                          | Silver Sponsor A Video  (was 139)
70           | slide_07b_silver_sponsor_b                                | Silver Sponsor B        (was 141)
71           | slide_07b_silver_sponsor_b_video                          | Silver Sponsor B Video  (was 142)
72           | slide_52_vp_report_title                                  | Vice President's Report (was 67, shifts +5)
73-80        | VP Report stats slides (8 slides)                         | (was 68-75 + adjustments, shifts +5)
... continued shift +5 for all rows beyond
```

Out of scope (NOT touched):
- `slide_51_welcome_visitors__clone_1777957719184` at displayOrder 98, section "Reports & Closing", isEnabled=true — different clone, user did not flag, leave alone.
- Silver Sponsors C, D (currently 85-88, Speaker Rotation) and E, F (100-104, Reports & Closing) — user did not flag, leave alone.

### Locked design

Two-step idempotent SQL migration:
1. Shift all rows with `displayOrder >= 67` by +5 (creates a 5-position gap at 67-71).
2. Update the 5 specific affected rows to displayOrders 67-71.

Idempotency guard: pre-check whether the welcome-visitors clone's displayOrder is already 67. If yes, skip the migration entirely (the migration has already run).

### Files

- **Create** `prisma/migrations/20260507c_kronos_weekly_displayorder_fix/migration.sql`:
  ```sql
  -- Round 6 C39 — fix Kronos Weekly Presentation slide order.
  -- Move Welcome Visitors (Copy) + Silver A/B (and videos) to sit between
  -- Visitor Introductions (66) and VP Report Title (currently 67).
  --
  -- Idempotency: if the clone's displayOrder is already 67, skip.
  -- Kronos-chapter-scoped: changes do not affect other chapters.

  DO $$
  DECLARE
    kronos_id UUID := (SELECT id FROM "Chapter" WHERE slug = 'kronos');
    already_applied BOOLEAN;
  BEGIN
    SELECT EXISTS (
      SELECT 1 FROM "SlideDefinition"
      WHERE "chapterId" = kronos_id
        AND "slideKey" = 'slide_51_welcome_visitors__clone_1777957717428'
        AND "displayOrder" = 67
    ) INTO already_applied;

    IF already_applied THEN
      RAISE NOTICE 'Round 6 C39 already applied — skipping';
      RETURN;
    END IF;

    -- Step 1: shift everything >= 67 by +5 to make room
    UPDATE "SlideDefinition"
    SET "displayOrder" = "displayOrder" + 5, "updatedAt" = NOW()
    WHERE "chapterId" = kronos_id
      AND "displayOrder" >= 67;

    -- Step 2: place the 5 target slides at 67-71
    UPDATE "SlideDefinition" SET "displayOrder" = 67, "updatedAt" = NOW()
    WHERE "chapterId" = kronos_id AND "slideKey" = 'slide_51_welcome_visitors__clone_1777957717428';

    UPDATE "SlideDefinition" SET "displayOrder" = 68, "updatedAt" = NOW()
    WHERE "chapterId" = kronos_id AND "slideKey" = 'slide_07a_silver_sponsor_a';

    UPDATE "SlideDefinition" SET "displayOrder" = 69, "updatedAt" = NOW()
    WHERE "chapterId" = kronos_id AND "slideKey" = 'slide_07a_silver_sponsor_a_video';

    UPDATE "SlideDefinition" SET "displayOrder" = 70, "updatedAt" = NOW()
    WHERE "chapterId" = kronos_id AND "slideKey" = 'slide_07b_silver_sponsor_b';

    UPDATE "SlideDefinition" SET "displayOrder" = 71, "updatedAt" = NOW()
    WHERE "chapterId" = kronos_id AND "slideKey" = 'slide_07b_silver_sponsor_b_video';

    RAISE NOTICE 'Round 6 C39 applied: 5 slides moved to displayOrder 67-71, %s rows shifted by +5',
      (SELECT COUNT(*) FROM "SlideDefinition" WHERE "chapterId" = kronos_id AND "displayOrder" >= 72);
  END $$;
  ```

### Tests

- No unit-test path applies (data-only migration). Verification = direct DB query post-deploy + deck inspection.
- Pre-deploy local validation: spin up local docker postgres, seed it with a snapshot of the current Kronos rows (or hand-craft the 5 rows + a few VP Report rows at displayOrders 67-75), run the migration via `npx prisma migrate dev`, query and confirm the 5 target rows ended at 67-71 and the VP Report block shifted to 72-80.

### Verification (after merge + prod deploy)

1. SQL re-check (use connection from Pre-flight section E):
   ```sql
   SELECT "displayOrder", "slideKey", "label"
   FROM "SlideDefinition"
   WHERE "chapterId" = (SELECT id FROM "Chapter" WHERE slug='kronos')
     AND "displayOrder" BETWEEN 66 AND 80
   ORDER BY "displayOrder";
   ```
   Expected: 66=Visitor Intros, 67=Welcome Visitors (Copy), 68=Silver A, 69=Silver A Video, 70=Silver B, 71=Silver B Video, 72=VP Report Title, 73-80=VP stats.
2. /slide-manager UI: open Weekly Presentation section group → confirm visible order matches the SQL above.
3. Trigger fresh deck regenerate. python-pptx-inspect: between the Visitor Introductions slide and VP Report Title slide in the rendered deck, confirm the 5 target slides render in the new order.
4. **Regression check**: spot-check a handful of Reports & Closing + ST Report rows (originally at displayOrder 76-100ish, now 81-105ish) — they shifted but still render in the SAME relative order as before.

### M24 pre-push gate + push + MR (standard)

```bash
cd .worktrees/r6-weekly-order
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git push -u gitlab chore/kronos-weekly-displayorder-fix
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"chore/kronos-weekly-displayorder-fix","target_branch":"main",
       "title":"chore(db): C39 fix Kronos Weekly Presentation slide order",
       "description":"See plan section M24.","remove_source_branch":true}'
```

---

## End-to-end verification (after M18 + M19 + M20 + M21 + M22 + M23 + M24 deployed)

Run autonomously by the execution chat (no user pause).

**Setup**: Trigger a fresh deck regeneration:
```bash
curl -k -X POST -H "Content-Type: application/json" \
  -d '{"chapterId":"612ceca3-d861-473f-981e-45e24f249c9b"}' \
  https://kronos.letsdoitsmartly.com/api/ppt/auto-generate
```
Then SSH to bni@192.168.2.25 and python-pptx-inspect the latest deck inside `kronos-ppt-service-1` at `/app/static/downloads/BNI_Kronos_Meeting_*.pptx`.

1. **C30 (LVH)**: locate the slide for member **Anuj Anjaria** (assigned to lvh). Must extract as text containing both the **member's company name** (subtitle) and **"Anuj Anjaria"** (member name), with no missing-title symptom. Confirm visually: photo LEFT, BLACK subtitle mid-right, RED dash, name in RED bottom-right.
2. **C31 (Mentor Coordinator)**: locate the slide for member **Vishakha Kataria** (assigned to mentor-coordinator). Must contain the role text **"Mentor Coordinator"** (subtitle, since role displayMode=ROLE_TITLE) and **"Vishakha Kataria"**. Same dash visual as LVH.
3. **C32 (cloned President title)**: query DB for cloned president rows; for each enabled one, confirm its rendered slide in the deck has text `"President Announcement"` somewhere in its title region. Bug repro from baseline: at least slide 14 in current deck shows `["President", "Gaurang Shah"]` only — after M19, that anomaly must be gone. Specifically: count distinct rendered slides whose extracted texts match `["President Announcement", "President", <member name>]` — should equal `13 base + 5 enabled clones = 18`.
4. **C32 (other clones regression check)**: enable a Birthday clone + a Quote clone via /slide-manager (or use any existing enabled non-president clones) → regenerate → confirm each renders with its parent's title (e.g. `"Birthday Announcement"`, `"Positive Quote"`) — no `(Copy)` suffix, no blank title, no `"Announcement"` literal.
5. **C33 (Education Slot purged)**:
   ```bash
   ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -tc "
     SELECT COUNT(*) FROM \"SlideDefinition\" WHERE \"slideKey\"='\''slide_34_education_slot'\'';"'
   ```
   Expected `0`. /slide-manager UI for the chapter no longer shows the Education Slot row.
6. **C34 (Power Slot standalone gone)**: python-pptx scan for the words "Power Slot" as the ONLY text on a near-empty slide between deck position 135 and 145 — expected zero hits. Confirm the 5 interleaved Power Slot media items still render inside the Weekly Presentation block (between weekly member cards). Confirm /slide-manager still shows the "Power Slot Media" entry as editable with 5 items.
7. **C36 (FFF standalone gone)**: python-pptx scan the deck for any standalone slide whose text is just "Fastest Finger First" or contains "FFF" without a member context — expected zero hits at the END of the R&T section. Confirm the FFF-interleaved cards still appear correctly between R&T member cards (working interleave preserved).
8. **C37 (FFF Y-overlap gone)**: for every FFF slide in the deck, extract the name shape's `top + height` and the Next-Presenter shape's `top`. Assert `name.bottom <= next_presenter.top` (no overlap, ideally a 0.20"+ gap).
9. **C38 (R&T + Weekly long-name overflow gone)**: for every R&T per-presenter card and Weekly Presentation per-presenter card in the deck, find the ones for members whose name is ≥14 chars (Abhishek Mandhania, Vipul Prajapati, Mehul Dhameliya, Nandesh Sampat, etc.). Assert the name shape's effective rendered width does NOT extend past its frame's right edge. python-pptx text-bounds estimation is acceptable; alternatively eyeball-check via screenshot capture.
10. **C39 (Kronos Weekly order fixed)**: SQL query the SlideDefinition table for displayOrder 66-72 — expected exact sequence: Visitor Introductions (66) → Welcome Visitors (Copy) (67) → Silver Sponsor A (68) → Silver Sponsor A Video (69) → Silver Sponsor B (70) → Silver Sponsor B Video (71) → VP Report Title (72). Confirm the rendered deck shows these in the same order.
11. **C35 (Simplified Add Slide)**: open /slide-manager → click Add Slide → confirm dialog shows Slide Name + Section + Insert After + Template, NO Type field. Submit a test "QA Blank Test" → confirm DB row with slideType=STATIC, templateKey=blank, isCustom=t. Regenerate deck → confirm the test slide renders with only chrome (no content). Delete the test row.
12. **Slide count sanity**: total deck slides AFTER all fixes = (pre-fix total) − 2 (eliminated stray Power Slot + eliminated stray FFF standalone). /slide-manager numbered entries: drops by 1 from the Education Slot removal; stays the same for Power Slot Media + FFF (their UI editor entries remain). Add Slide creates new rows correctly (test row from step 11).
13. **REGRESSION GATE — what is working must keep working**. Before declaring success, verify NONE of the following regressed:
    - Power Slot interleave: 5 power-slot media items still render inside Weekly Presentation between member cards (Round 4 M8 invariant).
    - FFF interleave: FFF cards still render between R&T member cards (Round 4 M9 invariant).
    - Cloned President slides EXCEPT M19's target ones: existing clones whose render path was working before stay working (no NEW empty titles introduced).
    - Sponsor_card layout for Title Sponsor + President + VP + LT + NE (Round 5 M11 invariant): visually unchanged.
    - All other DESIGNATION slides not touched by M18: render unchanged.
    - /slide-manager drag-to-reorder (Round 5 M13 invariant): drag a slide → confirm the deck reflects the new order.
    - /designations role-title input visibility for ROLE_TITLE roles (Round 5 N1 invariant): still visible.
    - Silver Sponsor C-F slides (Round 4 M7 invariant): displayOrder 85-104 region renders as expected after M24's +5 shift.
    Per CLAUDE.md: "Verify in prod before claiming done — code compiling isn't the same as the feature working."

If any step fails: execution chat dispatches a fix subagent per `superpowers:dispatching-parallel-agents`, ships a hotfix MR, re-runs verification. Does NOT pause for user input until ALL steps pass.

---

## Cross-cutting "trap files"

Same as Round 5 plan plus these new touches:

- [src/lib/role-defaults.mjs](../../src/lib/role-defaults.mjs) + [src/lib/seedRoleDefaults.ts](../../src/lib/seedRoleDefaults.ts) (M18) — always grep both, keep in sync.
- [src/app/api/ppt/auto-generate/route.ts](../../src/app/api/ppt/auto-generate/route.ts) `customSlideDefs` builder (M19) — narrow change, but verify no other ppt route duplicates this fields array (grep for `key: "title", type: "text"` in src/app/api).
- [src/lib/ppt/slide-asset-check.mjs](../../src/lib/ppt/slide-asset-check.mjs) + the call sites that wire `slideHasMissingRequiredAsset` (M21) — grep `slideHasMissingRequiredAsset` to find them; same call sites must also wire `isInterleaveOnlyTemplate`.
- [src/app/(dashboard)/slide-manager/page.tsx](../../src/app/\(dashboard\)/slide-manager/page.tsx) `AddSlideDialog` (M22) — narrow scope; do NOT touch the slide list / drag-reorder handlers in the same component.
- [ppt-service/slide_templates.py](../../ppt-service/slide_templates.py) (M22) — register new template. Same trap as M11: one bad TEMPLATE_MAP entry breaks template dispatch for ALL slides.
- Migration ordering: M18 + M20 + (optionally M21) all add `20260507_*` migrations. Use distinct names (`20260507a_*`, `20260507b_*`, `20260507c_*`) to avoid Prisma migration-table conflicts when branches merge. M22 has NO migration.

---

## Required reading for the execution chat

Same baseline as Round 5 + new items:

- [docs/plans/archive/2026-05/2026-05-04-ppt-round5-fixes.md](../../docs/plans/archive/2026-05/2026-05-04-ppt-round5-fixes.md) — Round 5 baseline, especially M11 (sponsor_card) section.
- [docs/plans/2026-05-04-ppt-round5-bugfixes.md](../../docs/plans/2026-05-04-ppt-round5-bugfixes.md) — N1-N7 hotfixes RCA, especially Issue 1 (sponsor_card title regression + clone fix).
- [src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts](../../src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts) — N2 clone API. Understand how RoleSlideMapping is replicated.
- [ppt-service/templates_sponsor_card.py](../../ppt-service/templates_sponsor_card.py) — sponsor_card render path. Confirm M18's flip will route LVH + Mentor Coordinator through this.
- [docs/AGENT_EXECUTION_GUIDE.md](../../docs/AGENT_EXECUTION_GUIDE.md) — worktree + MR + deploy patterns.

---

## Skill stack (mandatory — invoke aggressively)

The user's directive: maximize use of subagent-driven development + TDD + verification + parallel dispatch + UI/UX skills wherever applicable. Specifically:

**Always invoked at session start (no exceptions)**:
- `superpowers:using-superpowers` — entry point.
- `superpowers:executing-plans` — read this plan as the spec; do not re-plan.
- `superpowers:using-git-worktrees` — every MR runs in its own `.worktrees/r6-*/` to isolate state and prevent cross-contamination.
- `superpowers:subagent-driven-development` — main agent stays as orchestrator; ALL coding/testing/verification runs in subagents. No raw deck inspection, raw test runs, or raw DB queries in the main context. Subagents return concise summaries.
- `superpowers:dispatching-parallel-agents` — Wave A dispatches all 7 MR subagents IN PARALLEL (single message, multiple Agent tool calls). Pre-flight drift gate (if needed) also runs in parallel: 4 agents.
- `superpowers:test-driven-development` — every MR follows red-green: write failing tests first, implement until green, never the reverse. Pre-push gate fails the push if tests aren't green. Specific TDD targets are listed per-MR in the Tests section.
- `superpowers:verification-before-completion` — before claiming success on ANY MR: lint + tsc + tests + build pass locally; pipeline green; deploy succeeded; prod self-verification (deck regenerate + python-pptx scan, DB re-query, /slide-manager UI smoke) passes. Skip none of these.

**UI/UX skills (mandatory for M22 — Add Slide dialog redesign — and any UI verification of M23 deck output)**:
- `frontend-design:frontend-design` — applied during M22 AddSlideDialog refactor. Component hierarchy, form spacing, label clarity, empty-state copy. Also during /slide-manager regression checks (verify no visual regressions in the existing slide list, drag-handles, section groups, edit dialogs).
- `ui-ux-pro-max` — applied to M22's "Insert After" picker decision (scrollable select vs combobox vs grouped dropdown) and the dialog title/copy ("Add a Blank Slide" vs "Add Slide").

**Skills NOT needed this round** (ignore unless explicitly invoked):
- Brainstorming (planning is done — execution mode).
- Code-reviewer (deferred until after Wave A merges; ultrareview is user-triggered only).

### Skill use per MR (cheat sheet)

| MR | Subagent-driven | TDD | Verify-before-complete | Parallel-dispatch | UI design |
|---|---|---|---|---|---|
| M18 | yes (1 worktree subagent) | yes (3 unit tests + migration smoke) | yes (SQL re-check + python-pptx) | within Wave A | n/a |
| M19 | yes | yes (4 unit tests for `default: d.label.replace`) | yes (deck scan) | within Wave A | n/a |
| M20 | yes | n/a (data migration) | yes (SQL re-check + UI confirm) | within Wave A | n/a |
| M21 | yes | yes (5 unit tests including FFF helper) | yes (deck scan for both Power Slot + FFF standalones) | within Wave A | n/a |
| M22 | yes | yes (UI assertions + Python blank-template tests) | yes (manual /slide-manager click-through + deck render) | within Wave A | **YES — frontend-design + ui-ux-pro-max** |
| M23 | yes | yes (FFF no-overlap + R&T/Weekly long-name fit tests) | yes (deck scan with python-pptx text-bounds estimation) | within Wave A | partial (visual review of resulting slides) |
| M24 | yes | n/a (data migration; idempotency-guarded SQL) | yes (SQL re-check + deck re-render comparison vs pre-migration) | within Wave A | n/a |

---

## Execution discipline (carried forward + reinforced)

- ALL coding, testing, verification done by subagents only. Main agent is orchestrator.
- No raw deck inspection in main context. No raw test runs in main context. Subagents run them and report concise summaries.
- **AUTONOMY MANDATE**: do NOT wait for user verification. Self-verify every step using:
  - HTTP API calls to `https://kronos.letsdoitsmartly.com` (via `curl -k`).
  - python-pptx inspection inside the ppt-service container `kronos-ppt-service-1` (SSH bni@192.168.2.25 → `docker exec -i kronos-ppt-service-1 python3 -c "..."`).
  - DB queries via `ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "<sql>"'` (real container/db/user names — NOT "kronos-db-1"/"kronos"/"kronos").
  - GitLab pipeline polling at `https://192.168.2.30/api/v4/projects/1/pipelines/<id>` (with `-k` + `PRIVATE-TOKEN`).
- Pre-flight is DONE during planning. Drift gate at execution start only if > 24h elapsed. Otherwise skip directly to Wave A.
- After MRs merge + verify: update memory per [docs/AGENT_EXECUTION_GUIDE.md](../../docs/AGENT_EXECUTION_GUIDE.md). Mark Round 6 RESOLVED in `project_pending_features.md`.
- **Carve-out** for genuinely destructive actions: `rm -rf`, `git push --force` to main, `DROP TABLE`, etc. — still require user confirmation per CLAUDE.md.

---

## Open items — ALL RESOLVED 2026-05-05

All 4 mechanical lookups completed during planning. Plan is 100% locked; execution chat needs ZERO additional discovery before starting Wave A. Resolved findings:

| Item | Resolution | Locked into plan |
|---|---|---|
| `role-defaults.mjs` structure | Verified: nested `slideMappings: [{ slideId, displayOrder }]` shape. lvh entry at lines 79-85 (displayMode="ROLE_TITLE"); mentor-coordinator at lines 109-117 (displayMode="COMPANY_INFO"). M18 adds `templateKey: "sponsor_card"` to the slideMappings entry. | M18 file table |
| FFF templateKey | Verified: `slide_60a_fastest_finger_first` is DESIGNATION with NO catalog templateKey. Skip by **slideKey** not templateKey. M21 helper renamed to `isInterleaveOnlySlide(slideKey, templateKey)` with two Sets. | M21 design + tests |
| `slide-asset-check` file + call sites | Verified: file at `src/lib/ppt/slide-asset-check.mjs` (with `.ts` shim at line 6-12). Three deck-build call sites: auto-generate/route.ts:18+397, generate-bundle/route.ts:22+70, /api/ppt/route.ts:5+46. Plus slide-numbering.ts:9+174 — DELIBERATELY NOT TOUCHED (preserves UI numbering). | M21 file table |
| `templates_weekly.py` line numbers | Verified on gitlab/main: `build_weekly_presentation_slide` at line 149, `_build_fff_slide` at line 504 (FFF Next-Presenter overlay at lines 524-528), `build_referrals_testimonials_slide` at line 549. | M23 file table |

---

## Post-merge cleanup

1. Move this plan to `docs/plans/archive/2026-05/` once all 7 MRs verify in prod.
2. Update `MEMORY.md` + `project_pending_features.md` with Round 6 shipped state.
3. If user has more changes coming, start Round 7 plan.

---

## Fresh-chat execution prompt (paste into a new Claude Code chat in d:\Projects\GoGreen)

> Execute Round 6 of PPT fixes per the plan at `docs/plans/2026-05-05-ppt-round6-fixes.md`. Round 5 + N1-N7 hotfixes are all live on gitlab/main (commit `1edcbe2` baseline, may be newer at execution time). SEVEN MRs to ship: M18 (LVH + Mentor Coordinator → sponsor_card), M19 (cloned slide title default), M20 (Education Slot stale row purge), M21 (Power Slot + FFF standalone render skip), M22 (Add Slide dialog simplification + blank Python template), M23 (FFF + R&T + Weekly text overlap fixes), M24 (Kronos Weekly Presentation displayOrder fix). All seven are file-disjoint and PARALLELIZABLE.
>
> **Step 0 — Skill stack**: invoke `superpowers:using-superpowers`, `superpowers:executing-plans`, `superpowers:using-git-worktrees`, `superpowers:subagent-driven-development`, `superpowers:dispatching-parallel-agents`, `superpowers:test-driven-development`, `superpowers:verification-before-completion`. Read [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md) for worktree + MR + deploy patterns.
>
> **Step 1 — Pre-flight**: ALREADY DONE during planning (see the plan's "Locked baseline" section). If you're starting execution within 24h of 2026-05-05, SKIP pre-flight entirely and go to Step 2. If > 24h has elapsed, dispatch the 4-agent re-verify in parallel (gitlab/main source state, C30/C31 DB state, C32 deck repro, C33 DB state) and diff vs the locked baseline; halt and report only if drift is detected.
>
> **Step 2 — Wave A, parallel execution**: dispatch SEVEN worktree-isolated execution subagents simultaneously: M18 (.worktrees/r6-vh-mc-sponsor-card/), M19 (.worktrees/r6-cloned-title/), M20 (.worktrees/r6-education-slot-cleanup/), M21 (.worktrees/r6-interleave-skip/), M22 (.worktrees/r6-add-slide-blank/), M23 (.worktrees/r6-text-overlap/), M24 (.worktrees/r6-weekly-order/). Each follows TDD (failing tests first → impl → green → pre-push gate `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build` → push → MR via `https://192.168.2.30/api/v4/projects/1/merge_requests` → poll pipeline → merge after green). Branch names + MR titles + bodies are in the plan. M22 + M23 also run Python tests: `cd ppt-service && python -m pytest tests/<file>.py -v`. M22 invokes `frontend-design:frontend-design` + `ui-ux-pro-max` for the AddSlideDialog redesign.
>
> **Step 3 — End-to-end verification**: after all 7 MRs merge AND prod deploys (`ssh bni@192.168.2.25 docker compose ps` shows ppt-service rolling forward; sha matches main), run the 13-step end-to-end checklist from the plan's "End-to-end verification" section. python-pptx scan (incl. text-bounds estimation for C38 long-name fit + FFF Y-non-overlap for C37), DB re-queries, slide-count sanity, /slide-manager Add Slide dialog smoke test, **AND the Regression Gate (step 13) — every Round 4/5 working invariant must still pass**. All checks must pass.
>
> **AUTONOMY MANDATE — DO NOT WAIT FOR ME**:
> - Do NOT ask the user to verify any step. Self-verify using `curl -k https://kronos.letsdoitsmartly.com/...`, SSH-based DB queries, GitLab pipeline polling, python-pptx deck inspection inside the ppt-service container.
> - Pre-flight surfaces ONE delta-or-nothing message; otherwise it is silent.
> - If a verification step fails: dispatch a fix subagent, ship a hotfix MR, re-verify. No user pause.
> - Update memory (`project_pending_features.md` + `MEMORY.md`) and archive the plan to `docs/plans/archive/2026-05/` once all checks pass.
> - Only message the user with the FINAL report (one message at the end): which MRs merged, which deploys succeeded, end-to-end pass status, any caveats.
> - **Carve-out**: still pause for user confirmation before ANY genuinely destructive action (`git push --force` to main, `DROP TABLE`, `rm -rf` outside worktrees, etc.) per CLAUDE.md.
>
> The plan file at `docs/plans/2026-05-05-ppt-round6-fixes.md` has the full SQL, file paths, line ranges, test names, and verification queries — read it once at the start, then execute.
