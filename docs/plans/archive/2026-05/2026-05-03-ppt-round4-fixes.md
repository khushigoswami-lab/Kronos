# PPT Round 4 — Plan-Accumulator Session

> **Mode**: This session ONLY accumulates new tasks into the round-4 plan. Execution + verification happen in a SEPARATE chat session.
>
> **Verification baseline (from earlier in this session)**:
> - Rounds 2 + 3 already shipped via gitlab/main (commits 122591c → 30e4db3 range).
> - Verified against prod deck `BNI_Kronos_Meeting_3c41ffa5.pptx` (274 slides, generated 2026-05-03 16:16 UTC):
>   - **PASS**: C1, C2, C3, C4, C5, C6, C8, C10, C11, C12 (10/12)
>   - **FAIL**: C7 (Title Sponsor still shows category/company — root cause: role displayMode=COMPANY_INFO in DB)
>   - **NEEDS USER CHECK**: C9 (deck has 274 slides; compare to /slide-manager UI)
>   - **EXTRA**: C13 typo confirmed in real prod data ("Dr. Eam Motors" on slide 239)
> - **C7 + C9 are out of scope for this plan** — handled separately by the user.
>
> **Round 4 scope**: starts from C13. Only the changes the user explicitly adds in this session belong in this plan.

---

# Round 4 Implementation Plan

## Context

Round-2 + round-3 verification (against prod deck `BNI_Kronos_Meeting_3c41ffa5.pptx`, 274 slides) revealed 2 follow-ups still needed (C7-followup + C9-investigation), plus 5 new asks from Sasha (C13–C17). All 7 belong to round 4:

- **C7-followup** Title Sponsor slide STILL shows category + company under sponsor name (verified slide 4: `['Title Sponsor', 'Dhruv Shah', 'Gold Jeweller', 'Satva Gold Limited']`). Round-3's C7 only removed the schema field; root cause is the **Title Sponsor role's displayMode=COMPANY_INFO in DB**. Same one-line fix pattern as C1/C10/C11 — flip displayMode to MEMBER_NAME via migration + role-defaults.mjs update.
- **C9-investigation** Slide-numbering accuracy: deck has 274 actual slides; need to verify /slide-manager's per-slide labels and total match. Round-3's C9 fix shipped (seating-count for weekly + N-count for champions), but real prod accuracy hasn't been audited end-to-end. Step 1: compute the expected total from `fetchSlideNumbering` for the Kronos chapter, compare to the actual 274. Step 2: if mismatch, find the divergent slide(s) and patch.
- **C13** "Dream" renders as "Dr.eam" — confirmed in prod data (slide 239: `'Dr. Eam Motors'` for Tejas Shah's company "Dream Motors"). The title_case prefix regex is missing a word boundary on the END side, so any word starting with "Dr"/"CA"/"CS"/etc. gets mid-word-split. Bug exists in BOTH `ppt-service/theme.py` AND `src/lib/utils/title-case-name.mjs`.
- **C14** Add an alert sound when the countdown timer hits 0 in weekly_presentation (30s) and referrals_testimonials (15s) slides. Today the countdown is a silent ffmpeg-generated MP4. Locked: **single 880Hz ding for 0.5s at exactly t=0** (no pre-warning — the speaker is talking during the timer).
- **C15** Background "rays" image is added per-slide as a Picture shape (`_add_bg()` in theme.py) — copying a single slide loses it. Header/footer ARE in the slide master and travel correctly. Locked: **script via python-pptx** to bake the rays into kronos_theme.pptx layout 11's slide master, then make `_add_bg()` a no-op.
- **C16** Add Vivek Kachadiya's member photo. The file exists at `D:/Projects/GoGreen/Vivek.jpeg` (150KB). Need to look up his memberId in prod, upload the file via the existing `/api/public/[token]/upload` flow, and update `MemberProfile.memberPhotoUrl`.
- **C17** Restructure Silver Sponsor slides. **Locked design**:
  - KEEP "Silver Sponsor 1" overview role (slide_07_silver_sponsors, all 6 sponsors visible) — no change.
  - REPLACE Silver Sponsor 2 + 3 (current slot-based with 2 sponsors each via sponsor_video_sequence) with **6 new individual roles** "Silver Sponsor A" through "Silver Sponsor F", each `maxPerSlide=1`, each maps to ONE catalog slide that auto-expands to 2 slides (card + full-bleed video) via the existing sponsor_video_sequence template. Each of the 6 rows is independently draggable in /slide-manager.
- **C18** New "Power Slot" slide type that interleaves between weekly_presentation slides. Per-chapter config (NOT a role): admin uploads N media items via slide-manager. Each item is video/image/.pptx. Position formula: `spacing = ceil(weeklyCount / (powerSlotCount + 1))`; slots placed at positions `spacing+1, 2*spacing+2, …`. "Next Presenter" line on the weekly slide BEFORE a power slot shows the power slot's title (e.g. "Power Slot 1"); on the power slot itself it shows the next weekly member. **Confirmed via AskUserQuestion 2026-05-03**: per-chapter config (variable-count cards in slide-manager), title-as-next-presenter pattern. **User clarification 2026-05-03**: video and image power slots are NOT full-bleed — they render as centered media in the standard content area with the theme background, header, and footer visible (same framing as Networking Education content slides). .pptx power slots remain a button (existing external_pptx pattern).
- **C19** New "Fastest Finger First" (FFF) role-based slide that interleaves between referrals_testimonials slides using the SAME formula as C18. FFF is a designation/role; admin assigns members via /designations; one slide per assigned member; each renders via single_person template. **Confirmed via AskUserQuestion 2026-05-03**: designation/role with auto-interleave (reuses C18's interleave utility). **User clarification 2026-05-03**: NO role text under the member's name (`displayMode = MEMBER_NAME`, NOT ROLE_TITLE). The slide TITLE at the top renders the string "Fastest Finger First"; the body shows photo + name only (same shape as Title Sponsor post-C7-followup).
- **C20** New "Birthday Announcement" slide between president_announcement and training_announcement. Shows birthdays from the day AFTER deck generation through the chapter's NEXT meeting day (inclusive). Per person: photo + name + dd-MMM (no year, abbreviated month). ONE slide for ≤8 birthdays; paginated (multi_person grid pattern) for >8. SKIP entirely if no birthdays in window. Source: `MemberProfile.dateOfBirth` (already exists in schema; already editable on /profile). Slide title: "Birthday Announcement". **Confirmed via AskUserQuestion 2026-05-03**: omit-if-empty + multi-slide pagination at >8. **User clarification 2026-05-03**: window is `(generationDate + 1 day)` through the next meeting day inclusive (e.g. for a Wed-meeting Kronos chapter generating on Wed → window is Thu through next Wed = 7 days; generating on Mon → window is Tue through Wed = 2 days).

## Strategy

Bundle into FIVE MRs. Order by risk + dependency:

| MR | Branch | Worktree | Changes | Notes |
|---|---|---|---|---|
| **M6a** | `fix/ppt-round4-title-sponsor-and-numbering` | `.worktrees/ppt-round4-followups/` | C7-followup, C9-investigation | Role displayMode migration + numbering audit + targeted fix if found |
| **M6b** | `fix/ppt-round4-typo-audio-bg-photo` | `.worktrees/ppt-round4-misc/` | C13, C14, C15, C16 | Independent template/asset fixes |
| **M7** | `feat/silver-sponsor-restructure` | `.worktrees/silver-sponsor-restructure/` | C17 | Migration + 6-role roll-out |
| **M8** | `feat/power-slot-slides` | `.worktrees/power-slot-slides/` | C18 | New slide type + slide-manager UI for variable-count uploads + interleave logic for weekly section |
| **M9** | `feat/fff-and-birthday-slides` | `.worktrees/fff-birthday/` | C19, C20 | C19 reuses M8's interleave utility (R&T section); C20 is a new RULES_BASED slide between president & training |

**Order**: M6a first (smallest, highest-confidence). M6b + M7 in parallel after M6a merges. M8 ships next (introduces shared interleave utility). M9 last (depends on M8's utility for C19; C20 is independent and could ride either way, bundled here for review economy).

---

## MR M6a — C7-followup + C9-investigation

### Task 0a (C7-followup): Title Sponsor role → MEMBER_NAME

**Files:**
- Modify: [src/lib/role-defaults.mjs](src/lib/role-defaults.mjs) — find Title Sponsor role entry; change `displayMode: "COMPANY_INFO"` → `"MEMBER_NAME"` (if entry exists in defaults; verify first via grep)
- Create: `prisma/migrations/20260504_title_sponsor_member_name/migration.sql`:
  ```sql
  -- C7-followup (2026-05-04) — Title Sponsor slide should render name + photo only.
  -- Round 3 dropped the category field from the schema, but the role's
  -- displayMode (COMPANY_INFO) still passes company + category to the
  -- single_person template via buildSlideData. Bug A fix in production
  -- already suppresses these for MEMBER_NAME mode — flip the role.
  --
  -- Idempotent: re-running is a no-op for chapters already updated.
  UPDATE "RoleDefinition"
  SET "displayMode" = 'MEMBER_NAME'::"SlideDisplayMode",
      "updatedAt" = NOW()
  WHERE slug = 'title-sponsor'
    AND "displayMode" <> 'MEMBER_NAME';
  ```
- Test: extend `tests/unit/seed-role-defaults-leadership.test.mjs` (or NEW `seed-role-defaults-title-sponsor.test.mjs`) — assert Title Sponsor displayMode is MEMBER_NAME.

**TDD steps**: failing test → fix role-defaults.mjs → run migration locally → assert prod query (after deploy) returns MEMBER_NAME.

**Verification**: regenerate deck on prod, slide 4 should be `['Title Sponsor', 'Dhruv Shah']` only.

### Task 0b (C9-investigation): Audit slide-numbering accuracy

**Goal**: confirm /slide-manager's totals + per-slide ranges match the actual rendered deck. If any divergence found, patch the source.

**Steps:**
1. **Read** the prod slide-manager response: `GET /api/chapters/612ceca3-d861-473f-981e-45e24f249c9b/slide-definitions` (needs auth, so use a cookie or admin token, OR query DB + run `fetchSlideNumbering` locally with the same inputs).
2. **Sum** the `numbering[].end - numbering[].start + 1` over enabled slides → that's the expected deck total.
3. **Compare** to the actual deck `BNI_Kronos_Meeting_3c41ffa5.pptx` total = 274 slides.
4. If totals match → C9 is fine; close the task with a note.
5. If totals diverge → walk the rendered deck slide-by-slide, find the first slide whose actual position doesn't match the predicted range. Investigate that slide's count source (PER_ACTIVE_MEMBER_SLIDES / RULES_BASED rule entry / DESIGNATION mapping) for the off-by-N error.
6. Patch in [src/lib/ppt/slide-numbering.ts](src/lib/ppt/slide-numbering.ts) `fetchSlideNumbering` with TDD: failing test reproducing the mismatch → fix → confirm.

**Files (likely candidates if a fix is needed):**
- [src/lib/ppt/slide-numbering.ts](src/lib/ppt/slide-numbering.ts) — count derivation
- [src/lib/ppt/slide-numbering.mjs](src/lib/ppt/slide-numbering.mjs) — pure cumulative function
- [src/lib/ppt/designation-slide-count.mjs](src/lib/ppt/designation-slide-count.mjs) — per-template count formula

**Verification**: total matches actual deck within ±0; spot-check 5 slide IDs in /slide-manager UI vs actual position in deck (e.g. President Announcement #1 should land at slide 3 per current deck).

---

## MR M6b — C13 + C14 + C15 + C16

### Task 1 (C13): Fix title_case word-boundary bug

**Bug** (verified by exploration): the regex `\b(Dr\.?|CA\.?|...)([A-Za-z])` matches a prefix at word-start but greedily eats the next letter regardless of word boundary on the END. So "Dream" → captures "Dr" + "e" → splits to "Dr eam" → final "Dr. Eam".

Same bug in:
- `ppt-service/theme.py` lines 25-27 — `_TITLE_GLUE_RE`
- `src/lib/utils/title-case-name.mjs` line 6 — `TITLE_GLUE_RE`

**Fix**: change pattern from `(prefix)([A-Za-z])` to `(prefix)\.?\s*([A-Z][a-z])` — require the next character to be a CAPITAL letter (since the prefix is followed by a name like "Dr.Binny" → "Dr. Binny"). "Dream" starts with capital D then lowercase r — no match. "Dr.Binny" matches because B is capital. Alternative: use lookahead `(?=[A-Z])` after the prefix.

**Files:**
- Modify: [ppt-service/theme.py](ppt-service/theme.py) lines 25-27 — fix `_TITLE_GLUE_RE`
- Modify: [src/lib/utils/title-case-name.mjs](src/lib/utils/title-case-name.mjs) line 6 — fix `TITLE_GLUE_RE`
- Test: extend [tests/unit/title-case-name.test.mjs](tests/unit/title-case-name.test.mjs) with regression cases ("Dream" → "Dream", "Drama" → "Drama", "Dr.Binny" → "Dr. Binny")
- Test: extend `ppt-service/tests/test_theme.py` (or NEW `test_title_case_dream.py`) with the same regression

**TDD steps**:
1. Add failing test: `assertEqual(titleCaseName("Dream"), "Dream")` — should NOT split
2. Confirm fail
3. Fix Python regex (use `(?=[A-Z])` lookahead)
4. Fix Node regex identically
5. Confirm pass + all existing tests still pass

### Task 2 (C14): Add single end-of-timer alert ding

**Background**: timer is a silent MP4 generated by `generate_countdown_video()` in `ppt-service/theme.py:141-184`. The member is actively SPEAKING during their slot — so the alert should be one short ding right at t=0, not a graduated warning that would interrupt their final sentence.

**Design (refined 2026-05-03 after Sasha's clarification)**:
- **Single bell-like ding** at exactly t=0 (timer expiry)
- **0.5 second duration**, 880 Hz sine tone — clear but not jarring
- **Same for both 15s and 30s timers** — one consistent cue

**Files:**
- Modify: [ppt-service/theme.py](ppt-service/theme.py) `generate_countdown_video()` — add ffmpeg `-filter_complex` chain to layer one sine-tone ding at the end of the video's audio track
- Test: NEW `ppt-service/tests/test_countdown_audio.py` — generate 15s and 30s countdowns, ffprobe to assert audio stream exists + has non-silent samples in the last 0.5 seconds AND silent samples for the rest

**TDD steps**:
1. Failing test: `subprocess.run(["ffprobe", "-show_streams", ..., output_path])` — assert `streams[]` contains an audio stream
2. Confirm current implementation has no audio (test fails)
3. Modify `generate_countdown_video()` to construct ffmpeg command with audio:
   ```python
   cmd = [
     FFMPEG, '-y',
     '-f', 'lavfi', '-i', f'color=c=0x000000:s={size}x{size}:d={duration}:r=30',
     # Single 880Hz ding, 0.5s duration, played right at t=0 (timer expiry).
     # adelay pushes the audio to start at (duration - 0.5) seconds.
     '-f', 'lavfi', '-i', 'sine=frequency=880:duration=0.5:sample_rate=44100',
     '-filter_complex', (
       f'[0:v]drawtext=text=...[v];'
       f'[1:a]adelay={int((duration-0.5)*1000)}|{int((duration-0.5)*1000)}[a]'
     ),
     '-map', '[v]', '-map', '[a]',
     '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
     '-c:a', 'aac', '-b:a', '128k',
     '-t', str(duration),
     output_path,
   ]
   ```
4. Add a stricter test: assert audio is SILENT in the first `duration - 0.5` seconds (no premature alerts) and NON-SILENT in the last 0.5 seconds (the ding plays). Use ffprobe `-show_frames` with audio levels.
5. Confirm test passes for both 15s and 30s durations
6. Manual sanity: play the generated MP4, confirm a single ding at the end without earlier audio

### Task 3 (C15): Bake background image into slide master via python-pptx

**Strategy**: write a one-shot script `scripts/bake-theme-background.py` that:
1. Opens `ppt-service/static/assets/kronos_theme.pptx`
2. For layout 11 (the blank layout used by all rendered slides), inserts the rays image as a slide layout background fill
3. Saves the file in place
4. Commit the modified .pptx + the script

Then make `_add_bg(slide)` a no-op in `ppt-service/theme.py` (keeps the function signature so all template call sites still work without edits).

**Files:**
- Create: `scripts/bake-theme-background.py` — the one-shot bake script
- Modify: `ppt-service/static/assets/kronos_theme.pptx` (binary; result of running the bake script)
- Modify: [ppt-service/theme.py](ppt-service/theme.py) `_add_bg()` — make it a no-op with comment explaining why
- Test: `ppt-service/tests/test_theme_master_bg.py` — load `kronos_theme.pptx`, assert layout 11 has `<p:bg>` defined with a `<a:blipFill>` referencing the embedded rays image

**TDD steps**:
1. Failing test: assert layout 11's XML contains `<p:bg>...blipFill...</p:bg>`
2. Confirm fails (current theme has no bg on layout 11)
3. Run the bake script
4. Confirm test passes
5. Modify `_add_bg(slide)` body to `return` (early no-op) with a comment pointing to commit + script
6. Generate a sample slide via python-pptx, assert it visually has the rays bg (sanity check)

**Verification (manual):** generate a deck on prod after deploy, copy a single slide to a new PPT — confirm the rays bg comes along.

### Task 4 (C16): Upload Vivek Kachadiya's photo

**Steps:**
1. Query prod DB for Vivek's member ID:
   ```sql
   SELECT m.id, m."firstName", m."lastName", mp."memberPhotoUrl"
   FROM "Member" m LEFT JOIN "MemberProfile" mp ON mp."memberId" = m.id
   WHERE m."firstName" ILIKE 'Vivek' AND m."lastName" ILIKE 'Kachadiya';
   ```
2. Fetch the chapter's public-token from prod DB to authenticate the public upload route, OR (simpler) `scp Vivek.jpeg bni@192.168.2.25:/tmp/`, then `docker cp` into the app container's uploads volume at the right path, then directly UPDATE `MemberProfile.memberPhotoUrl`. The latter avoids touching the public-profile workflow.
3. Naming convention (per upload.ts): `/uploads/{chapterId}/{memberId}/photo-v1.jpeg`
4. Verify by hitting `https://kronos.letsdoitsmartly.com/uploads/{chapterId}/{memberId}/photo-v1.jpeg` — should serve once Bug B (M3) is fixed.

**No code change needed** — pure data operation. But the photo URL won't render in slide-manager preview until Bug B (M3) is also live; PPT generation works either way (Python opens the file via filesystem path).

### M6 pre-push gate

```bash
cd .worktrees/ppt-round4-misc
npm run lint && npx tsc --noEmit && npm run test:unit && npm run test:node && npm run build
cd ppt-service && python -m pytest tests/ -v && cd ..
```

### M6 push + MR via GitLab API (glab unavailable)

```bash
git push -u gitlab fix/ppt-round4-typo-audio-bg-photo
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"fix/ppt-round4-typo-audio-bg-photo","target_branch":"main",
       "title":"fix(ppt): C13 title_case + C14 timer beep + C15 bg in master + C16 Vivek photo",
       "description":"See plan section M6.","remove_source_branch":true}'
```

Auto-merge after pipeline succeeds.

---

## MR M7 — C17 Silver Sponsor restructure

### Design (locked)

- **Keep** Silver Sponsor 1 overview role + slide_07_silver_sponsors → unchanged.
- **Add 6 new roles**: `silver-sponsor-a` through `silver-sponsor-f`, each `maxPerSlide=1`, `displayMode=ROLE_TITLE` (sponsor cards use presenter_card layout which doesn't render the role line, so this doesn't matter visually), `templateKey=sponsor_video_sequence`.
- **Add 6 new catalog entries**: e.g. `slide_07a_silver_sponsor_a` … `slide_07f_silver_sponsor_f`, each with the same shape as slide_49 (sponsor_videos field type, multi_person template declared in meeting_config but overridden by RoleSlideMapping.templateKey).
- **Each role mapped to ONE slide** with templateKey="sponsor_video_sequence". Admin assigns ONE sponsor per role via /designations. The existing `emitSponsorSequence()` emits card+video units, so each role auto-expands to 2 rendered slides (slide_07a + slide_07a__2).
- **Migration**: prod has Silver Sponsor 2 + 3 currently with 4 sponsors. Migration moves those 4 plus the other 2 from Silver Sponsor 1 (overview) to the new 6 roles. Source order matters — preserve it. Soft-deprecate old roles (keep rows; mark `isActive=false`) so the user can revert without data loss.

### Files

- Modify: [src/lib/role-defaults.mjs](src/lib/role-defaults.mjs) — add 6 new role defs (silver-sponsor-a … silver-sponsor-f)
- Modify: [ppt-service/meeting_config.py](ppt-service/meeting_config.py) — add 6 new catalog entries
- Modify: [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) — add 6 corresponding `SLIDE_CATALOG` entries (DESIGNATION type, no templateKey since RoleSlideMapping has it)
- Create: `prisma/migrations/20260504_silver_sponsor_six_roles/migration.sql`:
  - INSERT 6 new RoleDefinitions per chapter
  - INSERT 6 new RoleSlideMappings linking each new role to its new slide
  - INSERT 6 new SlideDefinitions per chapter (isEnabled=true)
  - Optionally: COPY existing ChapterDesignations from silver-sponsor-1/2/3 into the new roles based on order — this is the trickiest part; safest to do MANUALLY via a one-shot script after migration applies, with the user verifying in /designations
  - Mark `silver-sponsor-2` and `silver-sponsor-3` as `isActive=false` (keeps history; admin can re-activate if needed)
- Test: extend `tests/unit/seed-role-defaults-event-announcement.test.mjs` pattern with 6 new tests for silver-sponsor-a..f role definitions

### TDD steps (per task in M7)

1. Add 6 failing tests: assert each new role exists in `DEFAULT_ROLES` with the right defaults
2. Add 6 entries to role-defaults.mjs → tests pass
3. Add 6 catalog entries to meeting_config.py + ppt-slides.ts (parallel test that loads meeting_config and asserts each new id exists)
4. Write the migration SQL, run locally against `docker compose up -d db && npx prisma migrate deploy`, query DB to confirm 6 new roles + 6 new slides + 6 new mappings exist for the test chapter
5. Generate a deck locally (or in prod test mode) — confirm 12 new slides appear (6 cards + 6 videos)

### M7 pre-push gate + push + MR

Same shape as M6.

---

## MR M8 — C18 Power Slot

### Locked design (per AskUserQuestion 2026-05-03)

- **Content source**: per-chapter config in /slide-manager (NOT a role). Admin manages a variable-length list of "Power Slot" cards. Each card holds: order, optional title, ONE media file (mp4/webm/mov/jpg/png/pptx).
- **Number of power slots = N** (admin choice via "+ Add Power Slot" button; no hard cap, but UX warns over 5).
- **Position formula** (locked): given `weeklyCount` weekly_presentation members and `N` power slots, `spacing = ceil(weeklyCount / (N + 1))`. Power slots inserted at member-iteration positions `spacing, 2*spacing, …, N*spacing` (1-based, after each block of `spacing` weekly members). Example: 85 members + 2 power slots → spacing = 29; insertions after weekly slide 29 and after weekly slide 58 → final order = `[weekly_1..29, power_1, weekly_30..58, power_2, weekly_59..85]` = 87 rendered positions.
- **Counting rule**: 1 power slot = 1 logical position regardless of underlying media type. A `.pptx` power slot may render as multiple actual slides downstream (via the existing external_pptx hyperlink button → child deck), but it counts as ONE position for the spacing math and slide-numbering total. Admin sees one entry in /slide-manager per power slot.
- **Next Presenter rewiring** (locked):
  - Weekly slide IMMEDIATELY BEFORE a power slot → `next_presenter = power slot title` (e.g. "Power Slot 1" if no title given, else admin's title)
  - Power slot itself → `next_presenter = name of the next weekly member after this power slot`
  - All other weekly slides → unchanged from today
- **No designation/role involvement**. Power slots do not appear on /designations.

### File-by-file plan

#### New slide catalog entry (separate from slide_46_weekly_presentation)

- **Modify** [ppt-service/meeting_config.py](ppt-service/meeting_config.py) — add NEW entry after `slide_46_weekly_presentation` (around line 720), before `slide_49_silver_sponsor_videos`:
  ```python
  {
    "id": "slide_46a_power_slots",
    "order": 46.5,                # sorts between 46 and 47 (Python sort handles floats)
    "label": "Power Slot Media",
    "section": "Weekly Presentation",
    "template": "power_slot",     # NEW Python template; see below
    "multi": True,                # variable-length list of slot cards
    "fields": [
      {"key": "order",      "label": "Order",                  "type": "number"},
      {"key": "title",      "label": "Title (shown as Next Presenter)", "type": "text"},
      {"key": "media_path", "label": "Media (video/image/pptx)", "type": "media"},  # NEW field type — see below
      {"key": "media_type", "label": "Media Type",             "type": "select", "options": ["video", "image", "pptx"]}
    ]
  }
  ```
  Note: `order: 46.5` works because meeting_config sorts by this float key in `_load_slides()` (verify in [ppt-service/meeting_config.py](ppt-service/meeting_config.py) the sort step). If sort uses int cast, change to `order: 46` and rely on insertion order in the list.

- **Modify** [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) `SLIDE_CATALOG` — add NEW entry after the slide_46 entry (line 120 area):
  ```typescript
  { id: "slide_46a_power_slots", label: "Power Slot Media", type: "DATA_DRIVEN", section: "Weekly Presentation", templateKey: "power_slot" }
  ```

#### Schema for power_slots config

`SlideDefinition.config` is `Json @default("{}")` per [prisma/schema.prisma](prisma/schema.prisma). For `slide_46a_power_slots`, the config shape will be:
```json
{
  "power_slots": [
    { "order": 1, "title": "Vendor Spotlight", "media_path": "/uploads/slide-content/<chapterId>/slide_46a_power_slots/<uuid>.mp4", "media_type": "video" },
    { "order": 2, "title": "Sponsor PPT",     "media_path": "/uploads/slide-content/<chapterId>/slide_46a_power_slots/<uuid>.pptx", "media_type": "pptx" }
  ]
}
```

No Prisma migration needed for the column itself — only seed the SlideDefinition row per chapter (idempotent INSERT … WHERE NOT EXISTS). See migration step below.

#### Slide-manager UI — new field type "PowerSlotsField"

Pattern: mirror [src/app/(dashboard)/slide-manager/fields/SlotListField.tsx](src/app/(dashboard)/slide-manager/fields/SlotListField.tsx) (variable-length array of structured cards) + reuse [src/app/(dashboard)/slide-manager/fields/PptxUploadField.tsx](src/app/(dashboard)/slide-manager/fields/PptxUploadField.tsx) and [src/app/(dashboard)/slide-manager/fields/upload.ts](src/app/(dashboard)/slide-manager/fields/upload.ts) `uploadFileWithProgress()` for the per-card media upload.

- **Create** `src/app/(dashboard)/slide-manager/fields/PowerSlotsField.tsx` — controlled component for `Array<{order, title?, media_path, media_type}>`:
  - "+ Add Power Slot" button at the bottom (no hard cap; warn at >5 with non-blocking text)
  - Each row is a card with: drag handle (dnd-kit, same pattern used by main slide-manager page per [src/app/(dashboard)/slide-manager/page.tsx](src/app/(dashboard)/slide-manager/page.tsx)), title text input, file picker, X delete button
  - File picker auto-detects type from extension and sets `media_type` accordingly: `.mp4|.webm|.mov` → `video`, `.jpg|.jpeg|.png` → `image`, `.pptx` → `pptx`. Reject other extensions client-side with toast.
  - On upload: call `uploadFileWithProgress()` (handles videos + .pptx >100MB with XHR progress); on success patch `media_path` into the row; on failure show inline error.
  - Drag-reorder updates the `order` field on each row to its new index+1.
- **Modify** the field-type registry (find via grep `case "media"` or `case "person_list"` in slide-manager fields directory; the registry maps `field.type` strings → React components). Add `case "media": return <PowerSlotsField …>` if a single shared component handles all power-slot cards. Alternative: register as `case "power_slots"` if more semantic.

- **Modify** the upload route [src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts](src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts) — already accepts video/pptx/images per existing code (~lines 1-131). No change needed if accept-list already covers `mp4|webm|mov|jpg|jpeg|png|pptx`. Verify by reading the MIME/extension whitelist; extend if missing.

#### Migration: seed `slide_46a_power_slots` SlideDefinition per chapter

- **Create** `prisma/migrations/20260505_power_slots_slide_def/migration.sql`:
  ```sql
  -- C18 (2026-05-05) — seed slide_46a_power_slots per chapter, isEnabled=false by default.
  -- Power slots only render for chapters whose admin has uploaded media.
  -- Idempotent via WHERE NOT EXISTS.
  INSERT INTO "SlideDefinition" ("id", "chapterId", "slideId", "isEnabled", "displayOrder", "config", "createdAt", "updatedAt")
  SELECT gen_random_uuid(), c.id, 'slide_46a_power_slots', false,
         (SELECT COALESCE("displayOrder", 47) FROM "SlideDefinition" WHERE "chapterId" = c.id AND "slideId" = 'slide_46_weekly_presentation') + 1,
         '{"power_slots":[]}'::jsonb, NOW(), NOW()
  FROM "Chapter" c
  WHERE NOT EXISTS (
    SELECT 1 FROM "SlideDefinition"
    WHERE "chapterId" = c.id AND "slideId" = 'slide_46a_power_slots'
  );
  ```
  Note: `displayOrder + 1` may collide with existing slides; either renumber subsequent slides (UPDATE WHERE displayOrder >= computed, set displayOrder = displayOrder + 1) OR accept that ordering is "soft" since the generator places power slots based on the spacing formula, not displayOrder. **Decision**: use displayOrder = `(weekly_disp_order) + 0.5` rounded to int via existing displayOrder semantics if Int — otherwise just use weekly + 1 with a follow-up UPDATE. Execution chat: choose the path that doesn't break existing /slide-manager order.

#### Generator: interleave power slots into weekly_presentation card array

- **Create** `src/lib/ppt/interleave-positions.mjs` — pure utility shared with C19 (M9):
  ```javascript
  /**
   * Compute interleaved insertion positions.
   * @param {number} primaryCount - count of primary items (e.g. weekly members)
   * @param {number} insertCount  - count of items to interleave (e.g. power slots)
   * @returns {number[]} array of 1-based positions in the FINAL combined sequence where each interleave item lands.
   *   Example: primaryCount=85, insertCount=2 → spacing=ceil(85/3)=29 →
   *            insertions at primary-positions [29, 58]; final positions [30, 60].
   *   primaryCount=5, insertCount=0 → []
   *   primaryCount=0, insertCount=2 → [1, 2] (degenerate; both at the start)
   */
  export function computeInterleavedPositions(primaryCount, insertCount) {
    if (insertCount <= 0) return [];
    const spacing = Math.max(1, Math.ceil(primaryCount / (insertCount + 1)));
    const positions = [];
    for (let i = 1; i <= insertCount; i++) {
      // After the i-th block of `spacing` primary items, insert the i-th item.
      // Final-sequence position = i * spacing + i.
      positions.push(Math.min(i * spacing + i, primaryCount + i));
    }
    return positions;
  }
  ```

- **Create** `tests/unit/interleave-positions.test.mjs` — TDD-driven cases covering:
  - `(85, 2)` → `[30, 60]`
  - `(85, 0)` → `[]`
  - `(0, 2)` → `[1, 2]` (no primary items)
  - `(5, 5)` → `[2, 4, 6, 8, 10]` (degenerate; spacing=1)
  - `(10, 1)` → `[6]` (spacing=5 → after 5 primary, insert at position 6)
  - `(3, 3)` → expected `[1, 2, 3]` or similar; document chosen tie-break

- **Modify** [src/lib/ppt/generators/rules-based.ts](src/lib/ppt/generators/rules-based.ts) lines 46-106 (weekly_presentation generation):
  - After the `for (let i = 0; i < weeklyMemberNames.length; i++)` loop builds `weeklyCards`, fetch the chapter's `slide_46a_power_slots` config:
    ```typescript
    const powerSlotsConfig = await prisma.slideDefinition.findUnique({
      where: { chapterId_slideId: { chapterId, slideId: "slide_46a_power_slots" } },
      select: { isEnabled: true, config: true },
    });
    const powerSlots = (powerSlotsConfig?.isEnabled && Array.isArray(powerSlotsConfig.config?.power_slots))
      ? [...powerSlotsConfig.config.power_slots].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      : [];
    ```
  - If `powerSlots.length > 0`, compute insertion positions:
    ```typescript
    const positions = computeInterleavedPositions(weeklyCards.length, powerSlots.length);
    // Insert from the END so earlier indices don't shift.
    for (let k = positions.length - 1; k >= 0; k--) {
      const ps = powerSlots[k];
      const cardBefore = weeklyCards[positions[k] - 1 - 1];      // the weekly card immediately before the insertion
      const cardAfterIdx = positions[k] - 1;                      // index where power slot will land
      const nextWeeklyName = weeklyCards[cardAfterIdx]?.name ?? ""; // the weekly member that comes AFTER this power slot
      const psTitle = ps.title?.trim() || `Power Slot ${k + 1}`;
      // 1) Rewire the BEFORE card's next_presenter to point at the power slot
      if (cardBefore) cardBefore.next_presenter = psTitle;
      // 2) Build the power slot card itself
      weeklyCards.splice(cardAfterIdx, 0, {
        __unit: "power_slot",
        title: psTitle,
        media_path: ps.media_path,
        media_type: ps.media_type,
        next_presenter: nextWeeklyName,  // points at the next REAL weekly member
      });
    }
    ```
  - Final `slides["slide_46_weekly_presentation"] = { _cards: weeklyCards }` — the combined array. Python iterates `_cards` and dispatches per-card based on presence of `__unit === "power_slot"` (see Python template change below).

- **Modify** [src/lib/ppt/slide-numbering.ts](src/lib/ppt/slide-numbering.ts) lines 45-50 + the count-derivation block:
  - Extend `PER_ACTIVE_MEMBER_SLIDES` accounting: weekly count for `slide_46_weekly_presentation` should be `activeWeeklyCount + powerSlotsEnabledCount`. Either (a) add a special-case branch in `fetchSlideNumbering` that loads the chapter's `slide_46a_power_slots` config and adds its enabled count to the weekly total, or (b) move slide_46_weekly_presentation out of `PER_ACTIVE_MEMBER_SLIDES` and into a custom RULES_BASED entry that computes count from both sources. Path (a) is less invasive.
  - Add a unit test in [tests/unit/](tests/unit/) — slide-numbering with 0 power slots returns same total as today; with 2 power slots returns total + 2.

#### Python: new template + dispatch

- **Modify** [ppt-service/templates_weekly.py](ppt-service/templates_weekly.py) `build_weekly_presentation_slide(prs, data)` (lines 149-448):
  - At the top of the function (before the per-card iteration), branch on `data.get("__unit")`:
    ```python
    if data.get("__unit") == "power_slot":
        return _build_power_slot_slide(prs, data)
    # … existing weekly-card logic unchanged …
    ```

- **Add** `_build_power_slot_slide(prs, data)` to the same file (or a new module `ppt-service/templates_power_slot.py`). Behavior by `data["media_type"]` (per user clarification 2026-05-03 — NOT full-bleed for video/image):
  - **Layout**: theme background + header + footer must remain visible. Use the standard content area between header and footer (e.g. left=0.5", top=1.5", width=12.33", height=4.5" — execution chat tunes against existing content slide framing). Title text ("data["title"]") rendered as a small caption ABOVE the media (in the header zone or just below it). Next Presenter line rendered in the SAME position as a weekly card's next_presenter line (so the visual rhythm matches).
  - **`video`**: insert centered video frame at the content-area dims above (NOT full-bleed). Reuse python-pptx `add_movie()` or `add_picture()` pointed at the video file with `link=False`. Auto-play handled by adding `<p:nvPicPr>` autoplay timing (existing pattern — find via grep "auto" in `ppt-service/templates_*.py`).
  - **`image`**: insert centered `Picture` shape at the content-area dims above (NOT full-bleed). Letterbox if aspect ratio doesn't match.
  - **`pptx`**: use the existing `build_external_pptx_slide()` pattern from [ppt-service/templates_content.py](ppt-service/templates_content.py) lines 104-173 — adds a "Start Presentation" button hyperlinked to `data["media_path"]`. Title as caption + next_presenter as overlay. (This branch is already not full-bleed by design.)
  - All three branches MUST also draw the "Next Presenter" line so the speaker flow stays intact.

- **Verify**: NO change to TEMPLATE_MAP (slide_46 still routes to `weekly_presentation` template; the dispatch happens INSIDE the template based on `__unit`). This keeps the catalog clean.

#### Tests (TDD — failing test first, per CLAUDE.md skill stack)

1. `tests/unit/interleave-positions.test.mjs` (new) — 6+ cases above.
2. `tests/unit/build-enabled-dict.test.mjs` (extend) — assert slide_46a_power_slots appears in enabled dict when its SlideDefinition.isEnabled = true.
3. `tests/unit/slide-numbering-power-slots.test.mjs` (new) — assert weekly total = active_members + power_slots_count.
4. `tests/unit/weekly-generator-power-slots.test.mjs` (new) — given (3 weekly members, 1 power slot at title="X"), assert _cards = `[w1, ps(__unit:power_slot, title:X, next:w2), w2, w3]` AND `w1.next_presenter == "X"`.
5. `ppt-service/tests/test_power_slot.py` (new) — for each media_type: assert `_build_power_slot_slide` adds the right shape (Picture for image, video frame for video, hyperlink for pptx) and the next_presenter text appears.

#### Pre-push gate (M8)

```bash
cd .worktrees/power-slot-slides
npm run lint && npx tsc --noEmit && npm run test:unit && npm run test:node && npm run build
cd ppt-service && python -m pytest tests/ -v && cd ..
docker compose up -d && curl -k https://localhost:3000/slide-manager  # screenshot
```

#### Push + MR

```bash
git push -u gitlab feat/power-slot-slides
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"feat/power-slot-slides","target_branch":"main",
       "title":"feat(ppt): C18 Power Slot — variable-count interleaved media in weekly section",
       "description":"See plan section M8.","remove_source_branch":true}'
```

#### Verification (after deploy)

1. /slide-manager → enable slide_46a_power_slots row → "+ Add Power Slot" twice → upload a video into slot 1 + a .pptx into slot 2 → save.
2. /ppt-builder → Auto Generate → download deck.
3. Open in PowerPoint:
   - Confirm 2 power slot positions appear in the weekly section.
   - For 85 active members: position 30 = power slot 1 (video full-bleed), position 60 = power slot 2 (.pptx button).
   - Slide 29 ("before" weekly) Next Presenter says the power slot title.
   - Power slot 1's Next Presenter says weekly member 30's name.
4. /slide-manager → disable slide_46a_power_slots → regenerate → confirm 0 power slot positions; weekly count = 85 again.

---

## MR M9 — C19 Fastest Finger First + C20 Birthday Slide

### Task A (C19): Fastest Finger First — designation/role + auto-interleave into R&T

#### Locked design (per AskUserQuestion 2026-05-03 + user clarification 2026-05-03)

- **Mechanism**: new role `fastest-finger-first` with admin assigning members via /designations (auto-loads via [src/app/(dashboard)/designations/page.tsx](src/app/(dashboard)/designations/page.tsx) `useRoleDefinitions` hook — no UI changes).
- **# of FFF slides = # of members assigned to FFF role**.
- **Interleaving**: SAME formula as C18, applied to R&T section (referrals_testimonials cards). Reuses `computeInterleavedPositions()` from M8.
- **Each FFF slide renders via `single_person` template** with **`displayMode = MEMBER_NAME` (NOT ROLE_TITLE)** — body shows photo + name ONLY (no role/category/company text under the name). The slide TITLE at the top of the slide renders the string "Fastest Finger First". Same visual shape as Title Sponsor post-C7-followup.
- **"Next Presenter" rewiring** (analogous to C18):
  - R&T card immediately BEFORE an FFF slide → `next_presenter = "Fastest Finger First"`
  - FFF slide → `next_presenter = name of the next R&T member after this FFF`

#### File-by-file plan

##### Role + slide catalog + role-slide mapping

- **Modify** [src/lib/role-defaults.mjs](src/lib/role-defaults.mjs) — add NEW role entry. `displayMode = MEMBER_NAME` per user clarification (NOT ROLE_TITLE — no role text under the name):
  ```javascript
  {
    name: "Fastest Finger First",
    slug: "fastest-finger-first",
    allowMultiple: true,
    frequency: "WEEKLY",
    displayMode: "MEMBER_NAME",
    maxPerSlide: 1,
    templateKey: "single_person",
    slideMappings: [{ slideId: "slide_60a_fastest_finger_first", displayOrder: 1 }],
  }
  ```
- **Modify** [src/lib/seedRoleDefaults.ts](src/lib/seedRoleDefaults.ts) — add the same entry to `DEFAULT_ROLES` (lines 18-72). Both files MUST stay in sync per the trap-files note.

- **Modify** [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) `SLIDE_CATALOG` — add NEW DESIGNATION entry near the R&T section (find slide_60 or slide_66 area):
  ```typescript
  { id: "slide_60a_fastest_finger_first", label: "Fastest Finger First", type: "DESIGNATION", section: "Referrals & Testimonials", templateKey: "single_person" }
  ```

- **Modify** [ppt-service/meeting_config.py](ppt-service/meeting_config.py) — add NEW DESIGNATION entry (template field optional per the 2026-04-28 hotfix pattern):
  ```python
  {
    "id": "slide_60a_fastest_finger_first",
    "order": 60.5,
    "label": "Fastest Finger First",
    "section": "Referrals & Testimonials",
    "template": "single_person",
    "multi": False,
  }
  ```

##### Migration: seed FFF role + slide def + role-slide mapping per chapter

- **Create** `prisma/migrations/20260505_fff_role/migration.sql` — pattern matches [prisma/migrations/20260414_add_role_definitions/migration.sql](prisma/migrations/20260414_add_role_definitions/migration.sql) lines 141-213:
  ```sql
  -- C19 (2026-05-05) — seed FFF role + slide + role-slide mapping per chapter.
  -- Idempotent via WHERE NOT EXISTS.

  -- 1. RoleDefinition (displayMode=MEMBER_NAME per user clarification — body shows name+photo only;
  --    slide title at top says "Fastest Finger First" via the single_person template's `title` field)
  INSERT INTO "RoleDefinition" ("id", "chapterId", "name", "slug", "allowMultiple", "frequency", "displayMode", "isActive", "createdAt", "updatedAt")
  SELECT gen_random_uuid(), c.id, 'Fastest Finger First', 'fastest-finger-first', true, 'WEEKLY', 'MEMBER_NAME', true, NOW(), NOW()
  FROM "Chapter" c
  WHERE NOT EXISTS (
    SELECT 1 FROM "RoleDefinition" WHERE "chapterId" = c.id AND slug = 'fastest-finger-first'
  );

  -- 2. SlideDefinition (isEnabled=true so chapters opt out by disabling, not opt in)
  INSERT INTO "SlideDefinition" ("id", "chapterId", "slideId", "isEnabled", "displayOrder", "config", "createdAt", "updatedAt")
  SELECT gen_random_uuid(), c.id, 'slide_60a_fastest_finger_first', true,
         (SELECT COALESCE("displayOrder", 60) FROM "SlideDefinition" WHERE "chapterId" = c.id AND "slideId" = 'slide_60_speaker_rotation') + 1,
         '{}'::jsonb, NOW(), NOW()
  FROM "Chapter" c
  WHERE NOT EXISTS (
    SELECT 1 FROM "SlideDefinition" WHERE "chapterId" = c.id AND "slideId" = 'slide_60a_fastest_finger_first'
  );

  -- 3. RoleSlideMapping (displayMode=MEMBER_NAME matches the role-level setting)
  INSERT INTO "RoleSlideMapping" ("id", "roleDefinitionId", "slideId", "displayOrder", "displayMode", "templateKey", "createdAt")
  SELECT gen_random_uuid(), r.id, 'slide_60a_fastest_finger_first', 1, 'MEMBER_NAME', 'single_person', NOW()
  FROM "RoleDefinition" r
  WHERE r.slug = 'fastest-finger-first'
    AND NOT EXISTS (
      SELECT 1 FROM "RoleSlideMapping"
      WHERE "roleDefinitionId" = r.id AND "slideId" = 'slide_60a_fastest_finger_first'
    );
  ```
  Note: replace `slide_60_speaker_rotation` with the actual immediately-preceding slide_id; verify via DB query before writing migration.

##### Generator: interleave FFF slides into R&T card array

- **Modify** [src/lib/ppt/generators/rules-based.ts](src/lib/ppt/generators/rules-based.ts) lines 139-171 (R&T generation):
  - After the for-loop builds `rtCards`, fetch FFF assignments:
    ```typescript
    const fffAssignments = await prisma.chapterDesignation.findMany({
      where: {
        chapterId,
        roleDefinition: { slug: "fastest-finger-first" },
        member: { status: "ACTIVE" },
      },
      include: { member: { include: { profile: true } } },
      orderBy: { displayOrder: "asc" },
    });
    ```
  - If `fffAssignments.length > 0`, compute positions via `computeInterleavedPositions(rtCards.length, fffAssignments.length)` (imported from M8's utility).
  - Walk positions from end to start; insert FFF cards (`__unit: "fff"`, name + photo + role: "Fastest Finger First", next_presenter: rtCards[insertIdx]?.name); rewire the BEFORE rtCard's `next_presenter = "Fastest Finger First"`.
  - Final `slides["slide_66_referrals_testimonials"] = { _cards: rtCards }` — combined array.

- **Modify** [src/lib/ppt/slide-numbering.ts](src/lib/ppt/slide-numbering.ts) — same shape as M8's slide-46 update, but for slide_66: add the FFF count from active assignments to the R&T section total. Also emit `slide_60a_fastest_finger_first` numbering = FFF count (independent surfaceable count for /slide-manager UI).

##### Python: dispatch within referrals_testimonials template

- **Modify** the R&T template function (find by grep `referrals_testimonials` in `ppt-service/templates_*.py`) — add the same `__unit` branch:
  ```python
  if data.get("__unit") == "fff":
      return _build_fff_slide(prs, data)
  ```
- **Add** `_build_fff_slide(prs, data)` — calls into the existing `build_single_person_slide()` from [ppt-service/templates_person.py](ppt-service/templates_person.py) lines 85-115 with `{title: "Fastest Finger First", name: data["name"], photo: data["photo"]}` — **NO `role`/`subtitle`/`company`/`category` keys** so the template renders the MEMBER_NAME layout (name + photo only, with the slide title at the top). Then overlay the next_presenter line via the same helper the R&T template uses today.

#### Tests (TDD)

1. `tests/unit/seed-role-defaults-fff.test.mjs` (new) — assert FFF role exists in `DEFAULT_ROLES` with the right defaults (slug, displayMode, frequency, slideMappings).
2. `tests/unit/rt-generator-fff-interleave.test.mjs` (new) — given (10 R&T members, 2 FFF assignments), assert _cards has 12 entries with FFF at positions 4 and 8 (or whatever the formula produces); BEFORE-card next_presenter = "Fastest Finger First"; FFF card next_presenter = next R&T member's name.
3. `tests/unit/slide-numbering-fff.test.mjs` (new) — assert R&T section total = active_rt_count + fff_count; slide_60a numbering = fff_count.
4. `ppt-service/tests/test_fff.py` (new) — assert `_build_fff_slide` produces single_person layout with title="Fastest Finger First".

---

### Task B (C20): Birthday slide between President and Training

#### Locked design (per AskUserQuestion 2026-05-03 + user clarification 2026-05-03)

- **Slide ID**: `slide_03a_birthdays` (positioned between president_announcement and training_announcement; verify exact slide IDs surrounding it via meeting_config inspection — President Announcement appears at multiple slide IDs depending on chapter; for Kronos use the FIRST president slide that precedes training).
- **Slide title**: **"Birthday Announcement"** (locked).
- **Trigger window** (LOCKED): from `(generationDate + 1 day)` through the chapter's next meeting day (inclusive). Compare birthday MONTH-DAY only (ignore year). Examples:
  - Kronos meets Wednesdays. Generate on Wed 2026-05-06 → window = Thu 2026-05-07 through next Wed 2026-05-13 (7 days).
  - Generate on Mon 2026-05-04 → window = Tue 2026-05-05 through Wed 2026-05-06 (2 days).
  - Generate on the meeting day itself → window starts tomorrow and runs to next week's meeting day = exactly 7 days.
- **Source of meeting day**: read from the `Chapter` model. (Verify exact field name during execution — likely `meetingDay` of an enum like `MEETING_DAY {SUNDAY,MONDAY,...,SATURDAY}` or a string. Grep for "meetingDay" or "WEDNESDAY" in [prisma/schema.prisma](prisma/schema.prisma).)
- **Layout**: existing `multi_person` template grid (capacity 2-10 per slide via `_MULTI_PERSON_LAYOUT` in [ppt-service/templates_person.py](ppt-service/templates_person.py) lines 482-506).
- **Pagination**: if >8 birthdays, split across multiple slides (8 per slide) — generator-side, mirrors how Champions / Green Smiley handle batched cards. The user explicitly accepted multi-slide split at >8.
- **Per-person card**: photo + name + dd-MMM (e.g. "12-May") — no year, abbreviated month.

#### File-by-file plan

##### Verify schema + extend ppt members API to include dateOfBirth

- **Verify** [prisma/schema.prisma](prisma/schema.prisma) line 492: `dateOfBirth DateTime?` already exists on MemberProfile. **No migration needed for the column.**
- **Modify** [src/app/api/ppt/members/route.ts](src/app/api/ppt/members/route.ts) lines 12-35 — add `dateOfBirth` to the `profile.select` block (currently NOT selected per exploration). This also benefits any other downstream needs.

##### Slide catalog entries

- **Modify** [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) `SLIDE_CATALOG` — add NEW entry between slide_03 (president) and slide_04 (training):
  ```typescript
  { id: "slide_03a_birthdays", label: "Birthday Announcement", type: "RULES_BASED", section: "Opening", templateKey: "multi_person" }
  ```

- **Modify** [ppt-service/meeting_config.py](ppt-service/meeting_config.py) — add NEW entry with `order: 3.5` (between 3 and 4):
  ```python
  {
    "id": "slide_03a_birthdays",
    "order": 3.5,
    "label": "Birthday Announcement",
    "section": "Opening",
    "template": "multi_person",
    "multi": True,
  }
  ```
  If meeting_config sort is int-strict, fall back to `order: 4` and shift all current `order >= 4` by `+1`. Execution chat decides based on inspection of `_load_slides()`.

- **Modify** [src/lib/ppt/build-enabled-dict.mjs](src/lib/ppt/build-enabled-dict.mjs) test ([tests/unit/build-enabled-dict.test.mjs](tests/unit/build-enabled-dict.test.mjs)) — assert slide_03a_birthdays appears in enabled dict.

##### Migration: seed slide def per chapter (default isEnabled=true)

- **Create** `prisma/migrations/20260505_birthday_slide_def/migration.sql`:
  ```sql
  -- C20 (2026-05-05) — seed slide_03a_birthdays per chapter, isEnabled=true by default.
  -- Generator omits the slide if no birthdays in window, so default-on is safe.
  -- Idempotent via WHERE NOT EXISTS.
  INSERT INTO "SlideDefinition" ("id", "chapterId", "slideId", "isEnabled", "displayOrder", "config", "createdAt", "updatedAt")
  SELECT gen_random_uuid(), c.id, 'slide_03a_birthdays', true,
         (SELECT COALESCE("displayOrder", 3) FROM "SlideDefinition" WHERE "chapterId" = c.id AND "slideId" = 'slide_03_president_announcement_1') + 1,
         '{}'::jsonb, NOW(), NOW()
  FROM "Chapter" c
  WHERE NOT EXISTS (
    SELECT 1 FROM "SlideDefinition" WHERE "chapterId" = c.id AND "slideId" = 'slide_03a_birthdays'
  );

  -- If the +1 collides with the next slide, renumber subsequent slides:
  -- (Execution chat: confirm via SELECT before deciding to UPDATE.)
  ```
  **Concrete next-slide-id**: replace `slide_03_president_announcement_1` with the actual president slide that immediately precedes training; verify via `SELECT "slideId", "displayOrder" FROM "SlideDefinition" WHERE "chapterId" = '<kronosId>' ORDER BY "displayOrder" LIMIT 10` before writing the migration.

##### Generator: emit birthday slide(s) when applicable

- **Create** `src/lib/ppt/generators/birthdays.mjs` (new file; mirrors Champions pattern at [src/lib/ppt/generators/rules-based.ts](src/lib/ppt/generators/rules-based.ts) lines 273-336):
  ```javascript
  import { format, addDays, nextDay } from "date-fns";

  // Maps Prisma enum / string to date-fns nextDay() day index (Sun=0 … Sat=6).
  const DAY_INDEX = {
    SUNDAY: 0, MONDAY: 1, TUESDAY: 2, WEDNESDAY: 3,
    THURSDAY: 4, FRIDAY: 5, SATURDAY: 6,
  };

  export async function generateBirthdaySlides({ chapterId, anchorDate, prisma }) {
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { meetingDay: true },   // verify field name; fallback to "WEDNESDAY" if Kronos-only
    });
    const dayIdx = DAY_INDEX[chapter?.meetingDay ?? "WEDNESDAY"];

    const start = addDays(anchorDate, 1);          // day after deck-generation date
    const end   = nextDay(anchorDate, dayIdx);     // chapter's NEXT meeting day after anchorDate
    // nextDay() returns the NEXT occurrence STRICTLY after anchorDate, so generating ON
    // the meeting day yields next week's meeting day (= 7-day window). Generating
    // mid-week yields a shorter window ending at this week's upcoming meeting.

    const members = await prisma.member.findMany({
      where: { chapterId, status: "ACTIVE", profile: { dateOfBirth: { not: null } } },
      include: { profile: true },
    });

    const matches = members.filter((m) => {
      const dob = m.profile.dateOfBirth;
      if (!dob) return false;
      // Compare month-day only, walking the window day-by-day.
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        if (d.getMonth() === dob.getMonth() && d.getDate() === dob.getDate()) return true;
      }
      return false;
    });

    if (matches.length === 0) return null;  // signals: omit slide

    const cards = matches.map((m) => ({
      name: `${m.firstName} ${m.lastName}`.trim(),
      photo: m.profile?.memberPhotoUrl ?? null,
      role: format(m.profile.dateOfBirth, "dd-MMM"),  // e.g. "12-May"
    }));

    // Paginate at 8 per slide.
    const PAGE_SIZE = 8;
    const pages = [];
    for (let i = 0; i < cards.length; i += PAGE_SIZE) {
      pages.push(cards.slice(i, i + PAGE_SIZE));
    }
    return pages.map((pageCards) => ({
      _people: pageCards,
      title: "Birthday Announcement",     // locked title per user clarification 2026-05-03
    }));
  }
  ```

- **Modify** the main slide-emission orchestrator (find via grep for the function that calls `championsCards`, `palmsCards`, etc. — likely in `src/lib/ppt/generators/rules-based.ts` or a top-level `src/lib/ppt/generate.ts`):
  - Call `generateBirthdaySlides()` with `chapterId` + `anchorDate` (from current generation context).
  - If null → don't add `slide_03a_birthdays` to the slides payload.
  - If array → emit one slide per page, keyed `slide_03a_birthdays`, `slide_03a_birthdays__2`, etc. (mirrors how multi-page slides are keyed elsewhere).

- **Modify** [src/lib/ppt/slide-numbering.ts](src/lib/ppt/slide-numbering.ts):
  - Add `slide_03a_birthdays` to the count-derivation logic. Count = ceil(qualifying_birthdays / 8); 0 → `{ start: 0, end: 0 }` (hidden).
  - Reuse the rules-based-counts path: load `RULES_BASED_ENTRIES` (or its equivalent) and add a new entry `birthdays_count` that the generator updates.

##### Python: render multi_person grid + dd-MMM date subline

- The existing `multi_person` template at [ppt-service/templates_person.py](ppt-service/templates_person.py) lines 482-506 already renders photo grid with name (RED bold) + role/company line (DARK_GRAY). Use the `role` field for the dd-MMM date string — no new template needed.
- **Verify** that `_add_multi_person_text_block` (lines 519-579) renders `data["role"]` correctly when present. If it expects a specific field name (e.g. `subtitle` not `role`), adapt the generator output to match.
- **Optional**: add a slide title "Upcoming Birthdays" via the title-slot helper in `theme.py`. The generator passes `title` field; template needs to honor it.

#### Tests (TDD)

1. `tests/unit/birthday-generator.test.mjs` (new):
   - 0 qualifying members → returns null
   - 5 qualifying → returns 1 page with 5 cards (title = "Birthday Announcement")
   - 12 qualifying → returns 2 pages (8 + 4)
   - **Window edge cases (Kronos = WEDNESDAY meeting day)**:
     - Generate Wed 2026-05-06 → window Thu 05-07 through Wed 05-13 (anchor itself EXCLUDED, next-meeting-day INCLUDED, 7 days)
     - Generate Mon 2026-05-04 → window Tue 05-05 through Wed 05-06 (2 days)
     - Generate Tue 2026-05-05 → window Wed 05-06 only (1 day)
     - DOB on anchor date itself → EXCLUDED (window starts anchor+1)
     - DOB on next meeting day → INCLUDED
     - DOB one day after meeting day → EXCLUDED
   - **Different meeting days**: generate Mon for a SUNDAY-meeting chapter → window Tue through next Sun (6 days)
   - dd-MMM formatting: dateOfBirth = 1990-05-12 → role = "12-May"
2. `tests/unit/slide-numbering-birthdays.test.mjs` (new):
   - 0 birthdays → numbering[slide_03a_birthdays] = {start:0, end:0}
   - 5 birthdays → {start: <X>, end: <X>}, total deck count +1
   - 12 birthdays → {start: <X>, end: <X+1>}, total deck count +2
3. `ppt-service/tests/test_birthday_render.py` (new):
   - Build a slide with 3 cards via multi_person template; assert each card has the date string in the role line.

#### M9 pre-push gate + push + MR

```bash
cd .worktrees/fff-birthday
npm run lint && npx tsc --noEmit && npm run test:unit && npm run test:node && npm run build
cd ppt-service && python -m pytest tests/ -v && cd ..
docker compose up -d && curl -k https://localhost:3000/designations  # screenshot FFF role
```

```bash
git push -u gitlab feat/fff-and-birthday-slides
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"feat/fff-and-birthday-slides","target_branch":"main",
       "title":"feat(ppt): C19 Fastest Finger First + C20 Upcoming Birthdays",
       "description":"See plan section M9.","remove_source_branch":true}'
```

#### Verification (after deploy)

**C19**:
1. /designations → assign 2 members to "Fastest Finger First" role.
2. /ppt-builder → Auto Generate → download deck.
3. Open in PowerPoint: scan R&T section for 2 FFF slides interleaved at expected positions.
4. R&T card before each FFF: Next Presenter = "Fastest Finger First".
5. FFF card itself: Next Presenter = real next R&T member.

**C20**:
1. Manually UPDATE one ACTIVE member's `MemberProfile.dateOfBirth` to a date 3 days from today.
2. Regenerate deck → confirm slide_03a_birthdays appears between president and training, with that member's photo + name + dd-MMM.
3. Repeat with 9 members → confirm 2 birthday slides (8 + 1).
4. Set all dateOfBirth far away → regenerate → confirm slide_03a_birthdays absent from deck.

---

## End-to-end PPT verification (after M6a + M6b + M7 + M8 + M9 deployed; assumes Round 3 is also live)

Re-use the verification script from round-3 plan. Add new assertions:

- **C13**: search every slide for "Dr.eam" / "Dr.ama" / "CA Hxxx" / etc. — must find ZERO occurrences
- **C14**: extract audio from the countdown video, confirm SILENT for first `(duration - 0.5)` seconds and a single 880 Hz peak in the last 0.5 seconds via `ffprobe -show_frames -select_streams a` (per refined design: single end-of-timer ding, no pre-warning)
- **C15**: open the generated `.pptx`, copy slide 1 to a new pptx programmatically, assert the new pptx's slide has the rays bg (via XML inspection of `p:bg` in slide_layouts[11])
- **C16**: confirm `MemberProfile.memberPhotoUrl` for Vivek is set + the URL serves 200 OK + the rendered weekly_presentation slide for Vivek shows his photo (not the "No Photo" placeholder)
- **C17**: confirm 12 new silver-sponsor slides appear in the generated deck (6 cards + 6 videos), each with a single sponsor's data, in the order admin set in /designations
- **C18 (Power Slot)**: with 2 power slots configured + 85 active members, deck weekly section has 87 positions; power slots at positions 30 + 60 (or per the formula); slide BEFORE each power slot has Next Presenter = power slot title; power slot itself has Next Presenter = next weekly member's name; with 0 power slots, deck weekly count = 85 (no regression). Render checks: video power slot shows centered video with theme bg/header/footer visible (NOT full-bleed); image shows centered picture (NOT full-bleed); .pptx shows the "Start Presentation" button.
- **C19 (FFF)**: with 2 FFF members assigned, deck R&T section has rt_count + 2 positions; FFF slides appear at the formula's positions; R&T card before each FFF has Next Presenter = "Fastest Finger First"; FFF card has Next Presenter = next R&T member's name. Each FFF slide renders via single_person template in MEMBER_NAME mode — slide title at top reads "Fastest Finger First", body shows photo + name only (NO role/category/company text under the name).
- **C20 (Birthday Announcement)**: seed 1 member with dateOfBirth 3 days from today → generate deck on Wed for Kronos (WEDNESDAY meeting) → deck contains slide_03a_birthdays between president & training, title "Birthday Announcement", with photo + name + "dd-MMM" date. Window correctness: generate same deck on Mon (with DOB on Wed) → still appears (Wed is within Tue-Wed window); generate on Mon with DOB on Thu → does NOT appear (Thu > meeting day Wed). Seed 9 members in window → 2 slides (8 + 1). Seed 0 in window → slide absent from deck. Verify slide-numbering UI in /slide-manager hides slide_03a_birthdays when count = 0.

## Post-merge cleanup

1. Move both round-3 + round-4 plan files to `docs/plans/archive/2026-05/` once verified
2. Update `MEMORY.md` + `project_pending_features.md` with the new shipped state
3. If user has more changes coming, start round 5 plan
>
> **Goal**: avoid the failure mode where a single shared file (e.g. `meeting_config.py`,
> `ppt-slides.ts`, `seedRoleDefaults.ts`) is edited for one fix and silently regresses
> three unrelated slides. Lock structure first, then write code.

## Context

User wants a follow-up round of fixes across the PPT-related pages on production
(`kronos.letsdoitsmartly.com`). Three pages explicitly named:

- [/slide-manager](https://kronos.letsdoitsmartly.com/slide-manager) — per-chapter slide catalog editor
- [/designations](https://kronos.letsdoitsmartly.com/designations) — role↔member assignment + role↔slide mapping
- [/ppt-builder](https://kronos.letsdoitsmartly.com/ppt-builder) — Auto Generate + Manual Builder

User has 20–25 changes (mix of small/big) to share. The 2026-04-27 round (12 changes,
C1–C12 plus C13) shipped via MRs !70/!72/!74/!75/!76/!77/!79 and is now live in prod.
The post-shipped state of all three pages is the baseline for this round.

## Locked decisions (confirmed via AskUserQuestion 2026-05-03)

| # | Decision | Choice |
|---|---|---|
| 1 | Intake format | **Structured per-change template** (forces clarity, enables triage) |
| 2 | `/layouts` Master Slide Editor scope | **Out of scope** — stay on the classic stack (slide-manager + meeting_config + Python templates) |
| 3 | Plan structure | **Hybrid by-page → atomic C-IDs → execution waves** (carried forward unchanged from [2026-04-27 plan](docs/plans/2026-04-27-ppt-pages-overhaul.md)) |
| 4 | TDD | **Per `superpowers:test-driven-development`** for non-trivial logic |
| 5 | Verification gate | **`npm run lint` + `npx tsc --noEmit` + `npm run test:unit` + `npm run build` + manual screenshot/curl** per `superpowers:verification-before-completion` |
| 6 | MR strategy | **5–8 MRs** (one per cluster of 2–4 related changes); migrations + shared-file refactors ride alone |
| 7 | Branch + worktree | **One worktree per MR** at `.worktrees/<topic>/`; **never on `docs/monitoring-phase-a`** (current parent branch) |
| 8 | Rollback | **Pipeline auto-rollback** per CLAUDE.md; no per-task rollback notes |

**Important**: `/layouts` is in active build on `gitlab/main` (multiple master-layout
MRs landed since 2026-04-30). Keep round-2 fixes off shared files that the
master-layout work touches — see "Cross-cutting trap files" below.

---

## Intake template — copy-paste once per change

Use this template (or a stripped-down version for one-line fixes). The fields exist
to make triage immediate and surface dependencies before code is touched.

```markdown
### Change <short-name>
- **Page(s) affected**: [/slide-manager | /designations | /ppt-builder | PPT output | shared]
- **Current behavior**: <what happens today, ideally with a slide ID or screenshot ref>
- **Desired behavior**: <what should happen>
- **Scope hint**: [UI only | PPT render only | DB migration | cross-cutting]
- **Priority**: [must-ship | nice-to-have]
- **Slide IDs touched (if known)**: e.g. `slide_46_weekly_presentation`
```

**Tiny changes** (rename a label, swap a color, change a font size): collapse to
one line — `Change <name>: <one-line description>`. I'll fan it out into the template
during triage.

**Visual changes**: drop a prod screenshot URL or annotated image — saves a round of
"what does this look like today?"

---

## Triage tags I'll apply (after intake)

| Tag | Values | Drives |
|---|---|---|
| **Area** | slide-manager / designations / ppt-builder / ppt-service-python / shared | Primary touch point; clusters tasks |
| **Risk class** | safe-additive / mod-shared / data-migration / cross-cutting | MR ordering + isolation |
| **Dependency** | blocked-by C<id> | Wave graph |
| **Effort** | XS (<30min) / S (<2h) / M (<1d) / L (multi-day) | Parallelism + MR sizing |
| **MR cluster** | M1, M2, ... | Which sibling MR rides together |

---

## Cross-cutting "trap files" — flag every change touching these

Edits to these files are the #1 source of "fixed slide A, broke slide B" regressions.
The execution chat must run extra verification (full deck render + visual diff against
**at least one slide of each template type**) when any task in a wave touches them.

| File | Why it's a trap | Mitigation |
|---|---|---|
| [ppt-service/meeting_config.py](ppt-service/meeting_config.py) | 103 slides, schema for the entire UI surface; one bad entry breaks `/slide-schemas` and `/slide-manager` for the whole chapter | Add unit test that loads `meeting_config.py` via subprocess + JSON-dumps it, asserts every slide has `id` + `label` + `template` (or DESIGNATION exception per [hotfix item 1, 2026-04-28](docs/plans/2026-04-28-pending-prod-hotfixes.md)) |
| [src/lib/ppt-slides.ts](src/lib/ppt-slides.ts) | `SLIDE_CATALOG`, the JS-side mirror; drift from Python causes "slide doesn't render" silent bugs | After every edit, run `npm run test:unit` — there's existing coverage on catalog completeness |
| [src/lib/seedRoleDefaults.ts](src/lib/seedRoleDefaults.ts) **and** [src/lib/role-defaults.mjs](src/lib/role-defaults.mjs) | Two seed paths, both must stay in sync; touching one without the other ships broken role definitions to new chapters | Always grep both files for any role slug being added/changed |
| [ppt-service/theme.py](ppt-service/theme.py) | Colors, safe zones, photo helper — visual changes regress everywhere | Generate a full deck before committing, screenshot 5+ slides covering different templates |
| [src/lib/ppt/generators/designation-core.mjs](src/lib/ppt/generators/designation-core.mjs) + [designation.ts](src/lib/ppt/generators/designation.ts) | Payload split logic, sponsor sequence, `displayMode` resolution — affects every DESIGNATION slide | Run [tests/unit/designation-core.test.mjs](tests/unit/designation-core.test.mjs) + add cases for any new slide type |
| [ppt-service/app.py](ppt-service/app.py) `should_render_slide()` strict-mode (post-C10) | Any new slide that's not seeded into `SlideDefinition` will silently disappear from the deck | Every new slide MUST ship with a Prisma migration that seeds rows for ALL existing chapters with `ON CONFLICT DO NOTHING` |
| [src/lib/ppt/build-enabled-dict.mjs](src/lib/ppt/build-enabled-dict.mjs) | Builds the strict-mode `enabled` dict for Python; "catalog-wins" semantics from MR !70 | Don't change without also updating [tests/unit/build-enabled-dict.test.mjs](tests/unit/build-enabled-dict.test.mjs) |

---

## Required reading for the execution chat

The execution chat should NOT need to discover any of this on its own. All required
context links below — the chat reads only what's relevant to its assigned cluster.

### Project standards (read for every task)
- [CLAUDE.md](CLAUDE.md) — standing conventions, scripts, env, no-truncation rule, exact-match names, prevent-not-alert, verify-in-prod, fully-automated-deploy
- [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md) — worktree + branch setup, per-task pre-commit gate, MR flow, GitLab CE approval quirks, deploy watching, memory updates

### Architecture reference (read for the cluster's area)
- [docs/architecture/ppt-service.md](docs/architecture/ppt-service.md) — Python service: pipeline, module layout, photo sizing, theme system
- [docs/architecture/theme-system.md](docs/architecture/theme-system.md) — App dark/light theme tokens (relevant for UI work on slide-manager / designations / ppt-builder)
- [docs/architecture/theme-builder.md](docs/architecture/theme-builder.md) — Future PPT theme builder (read for awareness of where things are heading; **don't implement against it** — out of scope this round)

### PPT page reference doc — **the SoT for slide-manager + ppt-builder + designations + Python ppt-service architecture**
- [docs/plans/2026-04-27-ppt-pages-overhaul.md](docs/plans/2026-04-27-ppt-pages-overhaul.md) — read these specific sections (skip the C1–C13 task list — already shipped):
  - **"Reference: Slide-Manager"** (lines ~282–311) — page, components, API routes, hooks, catalog SoT
  - **"Reference: PPT-Builder"** (lines ~314–346) — page, components, API routes, pipeline, path resolution
  - **"Reference: Python Flask ppt-service/"** (lines ~349–391) — routes, modules, theme assets, multi-person layout table
  - **"Reference: Prisma Models (PPT-relevant)"** (lines ~394–431) — enums, models, recent migrations
  - **"Reference: Storage & Config"** (lines ~434–453) — Docker volumes, env vars, services
  - **"Reference: Designations Page & Role-to-Slide Mapping"** (lines ~458–499) — page, API, three-way relationship, generators, hooks, validation, subtitle rendering
  - **"Reference: Python Theme & Layout Internals"** (lines ~503–558) — theme.py constants, multi-person table, TEMPLATE_MAP, video timer
  - **"Reference: Member Profile + Photo Pipeline"** (lines ~561–622) — MemberProfile fields, public profile editing, upload pipeline, Docker volumes, path resolution, display name resolution, product photo + video, photo fallback, members API

### Recent shipped work (read so you don't re-implement / conflict)
- [docs/plans/2026-04-28-pending-prod-hotfixes.md](docs/plans/2026-04-28-pending-prod-hotfixes.md) — **all 7 items shipped 2026-04-29**; documents:
  - DESIGNATION slides may omit `template` in meeting_config (use `.get('template')`)
  - Next.js 16 `proxyClientMaxBodySize: 629145600` for big PPTX uploads
  - Per-slot Silver Sponsor video uploads (`SlideDefinition.config.sponsor_videos[memberId]`)
  - Strict-mode enabled-dict for slide rendering (Python defaults to `False` for unknown slide_ids; node `buildEnabledDict()` populates entries for every SlideDefinition row)
  - Idempotent migration pattern for seeding RULES_BASED slides (`ON CONFLICT DO NOTHING`)
  - Recalculate Scores button on `/admin/chapters` (SUPER_ADMIN only)

### Out-of-scope but referenced (read for awareness only)
- [docs/plans/2026-04-29-ppt-master-slide-editor.md](docs/plans/2026-04-29-ppt-master-slide-editor.md) — `/layouts` editor (active build, **don't touch its files**: `src/app/(dashboard)/layouts/**`, anything `MasterLayout*`, `AssetLibrary*`)
- [docs/plans/2026-04-30-ppt-master-slide-editor.md](docs/plans/2026-04-30-ppt-master-slide-editor.md) — same feature, later iteration
- [docs/plans/2026-04-30-profile-photo-positioner-fix.md](docs/plans/2026-04-30-profile-photo-positioner-fix.md) — profile page work (separate scope)
- [docs/plans/2026-04-27-profile-page-refresh.md](docs/plans/2026-04-27-profile-page-refresh.md) — profile page UI (separate scope)

### Operational / deploy reference (read when shipping)
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — deployment + troubleshooting + safe migrations (absorbed the old ZERO-DOWNTIME-DEPLOY-RUNBOOK on 2026-04-24)
- [docs/runbooks/gitlab-ce.md](docs/runbooks/gitlab-ce.md) — GitLab CE setup, tokens, CE approval quirks
- [docs/runbooks/monitoring.md](docs/runbooks/monitoring.md) — Prometheus / Grafana / Alertmanager (read if a fix touches monitoring or alert-relevant code paths — unlikely this round)

### Prior round context (the C-IDs + waves pattern, for reference)
- [docs/plans/2026-04-27-ppt-pages-overhaul.md](docs/plans/2026-04-27-ppt-pages-overhaul.md) sections **"Implementation Plan"** + **"Execution Waves"** + **"End-to-end verification"** + **"Plan handoff to execution chat"** (lines 16–270 + 246–268 + 672–717 + 720–739) — the proven shape

### Skill stack (invoke at the start of each task)
- `superpowers:using-git-worktrees` — worktree setup
- `superpowers:subagent-driven-development` — fanning out to agents
- `superpowers:test-driven-development` — failing test first
- `superpowers:verification-before-completion` — evidence before claims
- `superpowers:dispatching-parallel-agents` — wave parallelism
- `frontend-design:frontend-design` — for any React component touched
- `ui-ux-pro-max` — for any visual change (PPT or app)
- `superpowers:executing-plans` — once the implementation plan is written

---

## Execution flow (after the change list arrives)

1. **You send the change list** in the intake template format above
2. **I triage** (~30 min): apply the 5 tags per change, identify trap-file touches, build dependency graph, group into MR clusters
3. **I write the implementation plan** to [docs/plans/2026-05-03-ppt-round2-fixes.md](docs/plans/2026-05-03-ppt-round2-fixes.md):
   - Triage table (one row per change with all tags)
   - Per-task entries (C-IDs with files in scope, reusable utilities, dependencies, TDD steps, verification, wave, MR cluster)
   - Execution waves
   - End-to-end verification per cluster
   - Plan handoff section (links back to this file as the context bundle)
4. **You approve via ExitPlanMode** on the implementation plan
5. **Fresh execution chat** reads `docs/plans/2026-05-03-ppt-round2-fixes.md` (which links back to this file + all required reading above) — needs no other discovery
6. Execution chat creates worktrees + dispatches subagents per `superpowers:subagent-driven-development`
7. Each MR cluster lands independently with full pre-commit gate + prod verification
8. Memory updates per [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md) on each merge

---

## Critical files to be modified (placeholder — populated after change list)

To be filled by the implementation plan once changes are triaged. Will reference back
to the 2026-04-27 plan's reference section instead of re-documenting unchanged
architecture. Trap-file touches will be called out per task.

## Verification (placeholder — populated after change list)

Will mirror the 2026-04-27 plan's "End-to-end verification" section (lines 672–717),
customized to the specific slides/pages each MR cluster touches. Per-cluster:

1. Static gate: `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build`
2. Local stack smoke: `docker compose up -d`, hit the affected pages, generate a deck
3. Visual diff: open generated `.pptx` in PowerPoint, scan for regressions on slides NOT touched (especially when any trap file was edited)
4. DB sanity (post-migration): SQL checks per the migration's `ON CONFLICT` contract
5. Prod verification after deploy (per CLAUDE.md "verify in prod before claiming done"): hit live URL, generate deck, screenshot
