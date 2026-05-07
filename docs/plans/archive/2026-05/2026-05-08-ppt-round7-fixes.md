# PPT Round 7 — Education Slot + Power Slot Bundle Fix

> **Mode**: Planning only. Execution + verification happen in a SEPARATE fresh chat (same pattern as Round 6).
>
> **Predecessor**: Round 6 ([docs/plans/2026-05-05-ppt-round6-fixes.md](2026-05-05-ppt-round6-fixes.md)) shipped per user 2026-05-08. All 7 MRs (M18–M24) merged + verified in prod. Round 7 covers ONE new feature + ONE Round-6 over-correction hotfix.

---

## Context

User reported 2 items after Round 6 went live:

1. **C40 — Need a new "Education Slot" slide** between "Our Core Values" (slide_33_core_values, order=33) and "Networking Education" (slide_35_networking_education, order=35) inside the "Stats & Education" section. The slide must accept ANY of three attachment types and dispatch to the matching render path:
   - **Video** uploaded → render exactly like National Anthem (slide_02 `video` template, full-bleed)
   - **Image** uploaded → render like Phones on Silent (slide_17c `image_slide` template) BUT with `full_slide=false` so the image stays inside the safe zone with header/footer chrome visible (per user spec: "should not go into header and footer and no full bleed setup")
   - **PowerPoint (.pptx)** uploaded → render like Networking Education Slides (slide_35b `external_pptx` template — slide-deck merge)
   - Nothing uploaded → slide is skipped from the deck (no blank-slide pollution)

   Same approach class as the just-shipped Round 6 M22 (blank template) but with conditional dispatch instead of fixed render.

2. **C41 — Power Slot media files don't appear in downloaded deck** (Round 6 M21 over-correction). The `isInterleaveOnlySlide()` helper from M21 was wired into THREE deck-build routes (`/api/ppt/auto-generate`, `/api/ppt/generate-bundle`, `/api/ppt`). This correctly suppresses standalone rendering of the blank "Power Slot" slide AND the standalone "Fastest Finger First" slide — but in the bundle and auto-generate paths it ALSO flips `isEnabled=false` for `slide_46a_power_slots`, which means Python never receives the slide's `config.power_slots[]` array. Side effects observed in prod:
   - `resolveAssetPathsDeep` doesn't walk the slide's config → the 5 `media_path` strings stay as relative `/uploads/...` paths instead of absolute paths Python can open.
   - The 5 power-slot media files (videos/images) never get embedded into the interleaved cards rendered inside `slide_46_weekly_presentation`.
   - Downloaded `.pptx` shows the Power Slot positions in the Weekly Presentation block but the media won't play / display because the asset bytes were never written into the file.

   The interleave still appears to work positionally because the Node generator (`rules-based.ts`) bypasses the enabled dict — it queries `slide_46a_power_slots` directly from the DB to get the items. But asset embedding follows the enabled-dict path, so files are missing.

The intended outcome: ship both fixes such that admin can add Education Slot via /slide-manager with any one of (video / image / pptx) and have it render correctly + Power Slot media plays in every downloaded deck without re-introducing the blank-standalone bug Round 6 M21 fixed.

---

## Pre-flight — DONE during planning (2026-05-05). Locked baseline below.

All discovery completed during this planning session. Execution chat needs ZERO additional lookups before starting Wave A. If > 24h has elapsed since 2026-05-05, dispatch a quick 2-agent re-verify (gitlab/main HEAD + Power Slot config schema in prod DB) and diff vs baseline.

### Locked baseline (verified 2026-05-05 against gitlab/main post-Round 6)

**A. Existing Python builders (all confirmed registered in [ppt-service/slide_templates.py](../../ppt-service/slide_templates.py))**:

| Template key | Builder fn | File | Used by |
|---|---|---|---|
| `video` | `build_video_slide` | `templates_misc.py` (imported into slide_templates.py:17) | National Anthem, sponsor videos |
| `image_slide` | `build_image_slide` | `templates_misc.py` (imported at line 30) | Phones on Silent, full-bleed images, etc. |
| `external_pptx` | `build_external_pptx_slide` | `templates_misc.py` (imported at line 20) | Networking Education Slides |
| `power_slot` | (in templates_power_slot.py) | `ppt-service/templates_power_slot.py` (blob `fe1fc1e9fbd9591111f8da4f5f5af7523e6cd459`) | slide_46a_power_slots (interleaved into weekly) |

All three target builders for C40 dispatch already exist. No new template-builder code needed beyond the dispatcher itself.

**B. Catalog placement** (from [ppt-service/meeting_config.py](../../ppt-service/meeting_config.py) gitlab/main):

| Slide | Order | Section |
|---|---|---|
| slide_33_core_values | 33 | Stats & Education |
| **slide_34_education_slot (NEW)** | **34** | **Stats & Education** |
| slide_35_networking_education | 35 | Stats & Education |
| slide_35b_networking_education_slides | 35.05 | Stats & Education |

Order=34 lands cleanly between core_values (33) and networking_education (35). Note: slide_34_education_slot was the same key purged by Round 6 M20 (the legacy ghost row); reusing it now is intentional and clean — the previous deletion was structural cleanup, this is a new well-formed slide with the same semantic meaning.

[src/lib/ppt-slides.ts](../../src/lib/ppt-slides.ts) section ordering for "Stats & Education" (lines 113-116):

```typescript
{ id: "slide_32_purpose_overview", ..., section: "Stats & Education", templateKey: "image_slide" },
{ id: "slide_33_core_values", ..., section: "Stats & Education", templateKey: "core_values" },
// ← C40 inserts here: slide_34_education_slot
{ id: "slide_35_networking_education", ..., section: "Stats & Education" },
{ id: "slide_35b_networking_education_slides", ..., section: "Stats & Education", templateKey: "external_pptx" },
```

**C. Reference patterns** (from gitlab/main `meeting_config.py`):

```python
# slide_02_national_anthem (line ~26) — full-bleed video
{
    "id": "slide_02_national_anthem", "order": 2, "label": "National Anthem",
    "section": "Opening", "template": "video",
    "fields": [
        {"key": "title", "label": "Title", "type": "text", "default": "National Anthem"},
        {"key": "video_path", "label": "Video File", "type": "video"},
    ],
},

# slide_17c_phones_on_silent (line ~460) — full-bleed image
{
    "id": "slide_17c_phones_on_silent", "order": 17.6, "label": "Please Keep Phones on Silent",
    "section": "Extended LT", "template": "image_slide",
    "fields": [
        {"key": "title", "label": "Title", "type": "hidden", "default": ""},
        {"key": "full_slide", "label": "", "type": "hidden", "default": "true"},   # ← full-bleed
        {"key": "image", "label": "Image", "type": "photo"},
    ],
},

# slide_35b_networking_education_slides (line ~738) — external pptx merge
{
    "id": "slide_35b_networking_education_slides", "order": 35.05, "label": "Networking Education Slides",
    "section": "Stats & Education", "template": "external_pptx",
    "fields": [
        {"key": "title", "label": "Title", "type": "text", "default": "Networking Education Slides"},
        {"key": "pptx_path", "label": "PowerPoint File", "type": "pptx"},
    ],
},
```

For C40, render path matches each of these per upload type — but with `full_slide=false` for the image branch (per user spec).

**D. Power Slot config schema** (from prod DB + meeting_config.py):

```python
# slide_46a_power_slots (meeting_config.py line ~915)
{
    "id": "slide_46a_power_slots", "order": 46.5, "label": "Power Slot Media",
    "section": "Weekly Presentation", "template": "power_slot",
    "multi": True,
    "fields": [
        {"key": "power_slots", "label": "Power Slots", "type": "power_slots"},
    ],
},
```

Config JSON shape stored in `SlideDefinition.config`:
```json
{
  "power_slots": [
    { "order": 1, "title": "Slot 1", "media_path": "/uploads/.../x.mp4", "media_type": "video" },
    { "order": 2, "title": "Slot 2", "media_path": "/uploads/.../y.mp4", "media_type": "video" },
    ...
  ]
}
```

Generator at `src/lib/ppt/generators/rules-based.ts` queries this row directly via `prisma.slideDefinition.findUnique` and splices items into `slide_46_weekly_presentation._cards` regardless of the `enabled` dict. So the interleave POSITIONS are correct — but asset RESOLUTION follows the enabled-dict path.

**E. Round 6 M21 wiring** (the over-correction):

`isInterleaveOnlySlide(slideKey, templateKey)` from [src/lib/ppt/slide-asset-check.mjs](../../src/lib/ppt/slide-asset-check.mjs) is currently wired into:

| Route | Line | Purpose | Correct? |
|---|---|---|---|
| `src/app/api/ppt/route.ts` | 5 (import) + 46 (call) | Standalone deck render endpoint | **YES — keep** |
| `src/app/api/ppt/generate-bundle/route.ts` | 22 (import) + 70 (call) | Bundle (.pptx + external pptx files) | **NO — remove** |
| `src/app/api/ppt/auto-generate/route.ts` | 18 (import) + 397 (call) | Auto-generate from /ppt-builder UI | **NO — remove** |

The skip is correct ONLY for the standalone-render route. For bundle + auto-generate, the slide must stay enabled so Python's asset-resolution pass walks the config and embeds the 5 media files.

**F. Postgres connection** (unchanged from Round 6):

```
ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "<sql>"'
```

PPT service container: `kronos-ppt-service-1`. Latest deck: `/app/static/downloads/BNI_Kronos_Meeting_*.pptx`. Trigger fresh: `curl -k -X POST -H "Content-Type: application/json" -d '{"chapterId":"612ceca3-d861-473f-981e-45e24f249c9b"}' https://kronos.letsdoitsmartly.com/api/ppt/auto-generate`

---

# Round 7 Implementation Plan

## Strategy

Two file-disjoint MRs in parallel:

| MR | Branch | Worktree | Changes | Notes |
|---|---|---|---|---|
| **M25** | `feat/education-slot-multi-asset` | `.worktrees/r7-education-slot/` | C40 | New Python dispatcher template + catalog entry + DB seed + asset-check extension. Self-contained. |
| **M26** | `fix/power-slot-bundle-asset-embed` | `.worktrees/r7-power-slot-bundle/` | C41 | Narrow `isInterleaveOnlySlide` scope (remove from 2 of 3 routes) + Python-side empty-data guard in `templates_power_slot.py`. |

**Parallelization**: M25 + M26 touch different files. Dispatch both worktree subagents simultaneously per `superpowers:dispatching-parallel-agents`. Merge in any order.

### Exact files touched per MR (post-audit, locked 2026-05-05)

| MR | Files to MODIFY | Files to CREATE | Tests (CREATE) | DB migration |
|---|---|---|---|---|
| **M25** | [ppt-service/slide_templates.py](../../ppt-service/slide_templates.py) (register `'education_slot': build_education_slot_slide` in TEMPLATE_MAP); [ppt-service/meeting_config.py](../../ppt-service/meeting_config.py) (insert new entry at order=34 between slide_33 and slide_35 — see snippet below); [src/lib/ppt-slides.ts](../../src/lib/ppt-slides.ts) lines 113-116 (insert mirror entry between slide_33_core_values and slide_35_networking_education); [src/lib/ppt/slide-asset-check.mjs](../../src/lib/ppt/slide-asset-check.mjs) `slideHasMissingRequiredAsset` (extend with `education_slot` case: missing if NONE of `video_path`/`image`/`pptx_path` is set) | `ppt-service/templates_education_slot.py` (NEW — single dispatch function) | `ppt-service/tests/test_education_slot_template.py` (4 cases — video/image/pptx/empty); `tests/unit/r7-education-slot-asset-check.test.mjs` (4 cases) | `prisma/migrations/20260508a_add_education_slot/migration.sql` (idempotent INSERT per chapter, computed displayOrder = slide_33's order + 1, auto-shift later rows by +1) |
| **M26** | [src/app/api/ppt/generate-bundle/route.ts](../../src/app/api/ppt/generate-bundle/route.ts) line 22 (drop `isInterleaveOnlySlide` from the import; keep `slideHasMissingRequiredAsset`) + line 70 (remove the `\|\| isInterleaveOnlySlide(...)` from `skipFromDeck`); [src/app/api/ppt/auto-generate/route.ts](../../src/app/api/ppt/auto-generate/route.ts) line 18 + 397 (same removal); **KEEP unchanged** [src/app/api/ppt/route.ts](../../src/app/api/ppt/route.ts) line 5 + 46 (standalone render path — needs the skip); [ppt-service/templates_power_slot.py](../../ppt-service/templates_power_slot.py) `build_power_slot_slide` (add empty-data guard at function top: `if not data or not data.get('power_slots'): return None`) | none | `tests/unit/r7-power-slot-bundle-fix.test.mjs` (3 cases — bundle path keeps enabled; auto-generate keeps enabled; render-only path still skips); `ppt-service/tests/test_power_slot_empty_data_skip.py` (2 cases — empty data returns None; populated data returns slide) | none |

---

## MR M25 — C40 Education Slot multi-asset slide

### Findings (verified 2026-05-05)

User wants ONE slide with conditional render based on uploaded asset:

| Upload type | Renders like | Template invoked | full_slide |
|---|---|---|---|
| Video (`video_path`) | National Anthem | `video` (templates_misc.build_video_slide) | n/a (always full-bleed) |
| Image (`image`) | Phones on Silent | `image_slide` (templates_misc.build_image_slide) | **`false`** ← non-bleed per spec |
| PowerPoint (`pptx_path`) | Networking Education Slides | `external_pptx` (templates_misc.build_external_pptx_slide) | n/a |
| Nothing | — skip emission — | (returns None) | — |

All 3 target builders exist + are registered in `slide_templates.py` TEMPLATE_MAP (verified). No new render code beyond the dispatcher.

### Locked design

**Python dispatcher** ([ppt-service/templates_education_slot.py](../../ppt-service/templates_education_slot.py) — NEW):

```python
"""Education Slot — dispatches to video/image/external_pptx based on the
asset the admin uploaded via /slide-manager. Rendering rules per user spec
2026-05-08:
  - video uploaded   → full-bleed video (matches National Anthem)
  - image uploaded   → constrained image with header/footer chrome visible
                       (NOT full-bleed; explicit full_slide=false override)
  - pptx uploaded    → external pptx merge (matches Networking Education Slides)
  - nothing uploaded → skip the slide entirely (return None)
"""
from templates_misc import (
    build_video_slide,
    build_image_slide,
    build_external_pptx_slide,
)


def build_education_slot_slide(prs, data=None):
    data = data or {}
    if data.get('video_path'):
        return build_video_slide(prs, data)
    if data.get('image'):
        # Override full_slide to false so image stays inside the safe zone.
        # Do not mutate caller's dict.
        return build_image_slide(prs, {**data, 'full_slide': 'false'})
    if data.get('pptx_path'):
        return build_external_pptx_slide(prs, data)
    return None
```

**Register** in [ppt-service/slide_templates.py](../../ppt-service/slide_templates.py) TEMPLATE_MAP:
```python
from templates_education_slot import build_education_slot_slide
# ...
TEMPLATE_MAP = {
    # ... existing entries ...
    'education_slot': build_education_slot_slide,
}
```

**Catalog entry** in [ppt-service/meeting_config.py](../../ppt-service/meeting_config.py) — insert between slide_33_core_values (line ~711) and slide_35_networking_education (line ~723):

```python
# 34. Education Slot — multi-asset slide; dispatches to video/image/pptx renderers.
# Render rules: video → full-bleed (National Anthem); image → constrained
# (NOT full-bleed); pptx → external pptx merge. Skips if no asset uploaded.
{
    "id": "slide_34_education_slot",
    "order": 34,
    "label": "Education Slot",
    "section": "Stats & Education",
    "template": "education_slot",
    "fields": [
        {"key": "title", "label": "Title", "type": "text", "default": "Education Slot"},
        {"key": "video_path", "label": "Video File (optional)", "type": "video"},
        {"key": "image", "label": "Image (optional)", "type": "photo"},
        {"key": "pptx_path", "label": "PowerPoint File (optional)", "type": "pptx"},
    ],
},
```

**Catalog mirror** in [src/lib/ppt-slides.ts](../../src/lib/ppt-slides.ts) — insert between line 114 (slide_33_core_values) and line 115 (slide_35_networking_education):

```typescript
{ id: "slide_34_education_slot", label: "Education Slot", type: "DATA_DRIVEN", section: "Stats & Education", templateKey: "education_slot" },
```

**Asset-check extension** in [src/lib/ppt/slide-asset-check.mjs](../../src/lib/ppt/slide-asset-check.mjs) — extend `slideHasMissingRequiredAsset` so an `education_slot` slide with NONE of `video_path` / `image` / `pptx_path` set is treated as "missing required asset" → deck-build skips emission:

```javascript
// Inside slideHasMissingRequiredAsset(slideKey, templateKey, config):
if (templateKey === 'education_slot') {
  const hasAny = !!(config?.video_path || config?.image || config?.pptx_path);
  return !hasAny;  // missing iff none of the 3 supplied
}
```

**Migration** in `prisma/migrations/20260508a_add_education_slot/migration.sql`:

```sql
-- Round 7 C40 — Add Education Slot slide between Core Values and Networking Education.
-- Multi-asset slide: dispatches to video / image (non-full-bleed) / external_pptx.
-- Idempotent: NOT EXISTS guard. Per chapter, computes displayOrder relative to slide_33.

DO $$
DECLARE
  chap RECORD;
  base_order INTEGER;
BEGIN
  FOR chap IN SELECT id FROM "Chapter" LOOP
    SELECT "displayOrder" INTO base_order
    FROM "SlideDefinition"
    WHERE "chapterId" = chap.id AND "slideKey" = 'slide_33_core_values';

    IF base_order IS NULL THEN
      RAISE NOTICE 'Chapter % has no slide_33_core_values — skipping', chap.id;
      CONTINUE;
    END IF;

    -- Skip if Education Slot already exists for this chapter
    IF EXISTS (
      SELECT 1 FROM "SlideDefinition"
      WHERE "chapterId" = chap.id AND "slideKey" = 'slide_34_education_slot'
    ) THEN
      RAISE NOTICE 'Chapter % already has slide_34_education_slot — skipping', chap.id;
      CONTINUE;
    END IF;

    -- Shift all rows with displayOrder > slide_33's by +1 to make room
    UPDATE "SlideDefinition"
    SET "displayOrder" = "displayOrder" + 1, "updatedAt" = NOW()
    WHERE "chapterId" = chap.id
      AND "displayOrder" > base_order;

    -- Insert Education Slot at base_order + 1
    INSERT INTO "SlideDefinition" (
      "id", "chapterId", "slideKey", "label", "slideType", "section",
      "templateKey", "isEnabled", "isCustom", "displayOrder", "config",
      "createdAt", "updatedAt"
    ) VALUES (
      gen_random_uuid(),
      chap.id,
      'slide_34_education_slot',
      'Education Slot',
      'DATA_DRIVEN',
      'Stats & Education',
      'education_slot',
      true,
      false,
      base_order + 1,
      '{}'::jsonb,
      NOW(),
      NOW()
    );

    RAISE NOTICE 'Chapter %: inserted slide_34_education_slot at displayOrder %', chap.id, base_order + 1;
  END LOOP;
END $$;
```

### Tests (TDD)

- **Create** `ppt-service/tests/test_education_slot_template.py`:
  1. Failing test: `build_education_slot_slide(prs, {'video_path': '/x.mp4'})` invokes `build_video_slide` (mock or assert on returned slide structure matching video-template signature).
  2. Failing test: `build_education_slot_slide(prs, {'image': '/x.jpg'})` invokes `build_image_slide` AND data sent has `full_slide == 'false'`.
  3. Failing test: `build_education_slot_slide(prs, {'pptx_path': '/x.pptx'})` invokes `build_external_pptx_slide`.
  4. Failing test: `build_education_slot_slide(prs, {})` returns `None` (no slide added to prs).
- **Create** `tests/unit/r7-education-slot-asset-check.test.mjs`:
  1. Failing test: `slideHasMissingRequiredAsset('slide_34_education_slot', 'education_slot', {})` → true (skip).
  2. Failing test: `slideHasMissingRequiredAsset(..., 'education_slot', { video_path: '/x.mp4' })` → false (don't skip).
  3. Same for `image` and `pptx_path` keys.
  4. Failing test: `slideHasMissingRequiredAsset(..., 'education_slot', { title: 'foo' })` → true (title alone doesn't satisfy — at least one asset required).
- **Migration smoke**: spin up local docker postgres, run `npx prisma migrate dev`, query `SlideDefinition` for `slide_34_education_slot` per chapter — expect exactly one row per chapter that had `slide_33_core_values`.

### Verification (after merge + prod deploy)

1. SQL re-check (use bni-tlr-db-1):
   ```bash
   ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "
     SELECT \"slideKey\", \"label\", \"slideType\", \"templateKey\", \"section\", \"displayOrder\", \"isEnabled\"
     FROM \"SlideDefinition\"
     WHERE \"chapterId\" = (SELECT id FROM \"Chapter\" WHERE slug='\''kronos'\'')
       AND \"slideKey\" IN ('\''slide_33_core_values'\'', '\''slide_34_education_slot'\'', '\''slide_35_networking_education'\'')
     ORDER BY \"displayOrder\";"'
   ```
   Expected: 3 rows in displayOrder sequence X, X+1, X+2 (where X is whatever slide_33 currently has).
2. Open https://kronos.letsdoitsmartly.com/slide-manager → "Stats & Education" section. Confirm "Education Slot" entry appears between "Our Core Values" and "Networking Education".
3. Click into Education Slot → confirm 4 form fields visible: Title, Video File, Image, PowerPoint File. All optional.
4. **Test all 4 scenarios** (one slide, sequentially):
   - Upload a video file → save → regenerate deck → confirm a full-bleed video slide appears between Core Values and Networking Education in the deck.
   - Remove video, upload an image → save → regenerate → confirm a constrained image slide appears (image inside the safe zone, header/footer chrome visible, NOT full-bleed).
   - Remove image, upload a .pptx → save → regenerate → confirm the external pptx merges into the deck at that position.
   - Remove pptx (so all 3 fields empty) → save → regenerate → confirm NO Education Slot slide appears in the deck (skipped). Other slides unaffected.

### M25 pre-push gate + push + MR

```bash
cd .worktrees/r7-education-slot
cd ppt-service && python -m pytest tests/test_education_slot_template.py -v && cd ..
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git push -u gitlab feat/education-slot-multi-asset
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"feat/education-slot-multi-asset","target_branch":"main",
       "title":"feat(ppt): C40 Education Slot multi-asset slide (video/image/pptx dispatch)",
       "description":"See plan section M25.","remove_source_branch":true}'
```

---

## MR M26 — C41 Power Slot bundle asset embed fix

### Findings (verified 2026-05-05)

User-reported symptom: downloaded deck does NOT play / show the 5 Power Slot media files. Other attachments (National Anthem video, sponsor videos, image_slides, external pptx) all work in the same downloaded deck.

**Root cause**: Round 6 M21 wired `isInterleaveOnlySlide()` into 3 routes. Two of those routes (bundle + auto-generate) flip `isEnabled=false` for `slide_46a_power_slots`. Side effects:

1. Python's app.py never receives the slide's `config` payload because `enabled[slide_46a_power_slots] = false`.
2. The Node-side `resolveAssetPathsDeep` walker (in `src/lib/ppt/bundle.ts`) skips slides flagged disabled — never rewrites the 5 `media_path` strings inside `config.power_slots[]` from `/uploads/...` to absolute paths.
3. The Node generator (`rules-based.ts`) DOES read the config directly (bypassing the enabled dict) and splices items into `slide_46_weekly_presentation._cards` — so positions are correct in the deck.
4. But when Python renders `slide_46_weekly_presentation` and encounters power_slot units in its `_cards`, the `media_path` values point to relative `/uploads/...` paths that the python-pptx process can't open → no media gets embedded.

**Why interleave still appears positionally correct**: the Node generator's direct DB query bypasses the enabled dict entirely (`prisma.slideDefinition.findUnique({ slideKey: 'slide_46a_power_slots' })`). The `isEnabled=false` flip only affects the asset-resolution + Python-side render iteration, not the in-Node generator's data fetching.

**Why M21's intent was right but placement was wrong**:
- Render-only suppression (`/api/ppt/route.ts` standalone deck endpoint) → CORRECT. The standalone deck shouldn't render a blank "Power Slot" slide.
- Bundle / auto-generate suppression → WRONG. These paths need the slide enabled so the asset walker reaches its config and Python's render path can embed the files into the interleaved cards.

The structurally-correct fix is to:
1. Remove `isInterleaveOnlySlide` from bundle + auto-generate route enabled-dict computations.
2. Move the "don't render blank" responsibility to Python — `templates_power_slot.build_power_slot_slide` returns `None` when called with empty/missing data. Python's app.py already skips slides whose builder returns None.

This way:
- Bundle / auto-generate: slide is enabled → Python sees config → asset walker resolves paths → media embeds into interleaved cards ✓
- Standalone render: slide is disabled at the enabled-dict level (M21 keeps this) → Python doesn't try to render it ✓
- Defense-in-depth: even if some future caller bypasses the enabled-dict skip, Python's empty-data guard prevents the blank standalone slide from coming back ✓

### Locked design

**Code change 1 — `src/app/api/ppt/generate-bundle/route.ts`**:
- Line 22 (import): change
  ```typescript
  import { slideHasMissingRequiredAsset, isInterleaveOnlySlide } from "@/lib/ppt/slide-asset-check";
  ```
  to
  ```typescript
  import { slideHasMissingRequiredAsset } from "@/lib/ppt/slide-asset-check";
  ```
- Line 70: change
  ```typescript
  const skipFromDeck =
    slideHasMissingRequiredAsset(def.slideKey, def.templateKey, cfg)
    || isInterleaveOnlySlide(def.slideKey, def.templateKey);
  ```
  to
  ```typescript
  const skipFromDeck = slideHasMissingRequiredAsset(def.slideKey, def.templateKey, cfg);
  ```

**Code change 2 — `src/app/api/ppt/auto-generate/route.ts`**:
- Line 18 (import): same removal as above.
- Line 397: same removal pattern.

**Code change 3 — `src/app/api/ppt/route.ts`**:
- **NO CHANGE**. This is the standalone-render route; M21's wiring stays intact.

**Code change 4 — `ppt-service/templates_power_slot.py`** `build_power_slot_slide`:
- Add guard at the very top of the function:
  ```python
  def build_power_slot_slide(prs, data=None):
      """Build a standalone Power Slot Media slide. Returns None when called
      with empty/missing data — the slide's items are normally consumed by the
      weekly_presentation interleave (Round 4 M8); standalone calls would
      otherwise emit a blank slide. This guard is the structural fix for the
      Round 6 C34 'blank slide between Did We Skip and Visitor Introductions'
      bug, replacing M21's enabled-dict skip in bundle + auto-generate paths
      (which had the side effect of breaking media embedding — Round 7 C41).
      """
      data = data or {}
      if not data.get('power_slots'):
          return None
      # ... existing standalone-render logic ...
  ```
- Do NOT remove the existing standalone-render logic — keep it for any path that legitimately wants the standalone overview (e.g. preview tooling). The guard just makes it self-protect against being called with no data.

### Tests (TDD)

- **Create** `tests/unit/r7-power-slot-bundle-fix.test.mjs`:
  1. Failing test: in `generate-bundle` route's enabled-dict computation, given `slide_46a_power_slots` with templateKey=`power_slot`, isEnabled=true, valid config → resulting `enabledMap[slide_46a_power_slots]` is `true` (NOT flipped to false).
  2. Failing test: in `auto-generate` route's enabled-dict computation, same slide → `true`.
  3. Failing test: in `/api/ppt` standalone-render route, same slide → `false` (M21 invariant: standalone still skipped).
  4. Failing test: a slide with `slideHasMissingRequiredAsset(...)===true` is STILL skipped in all 3 routes (regression check on the unchanged half of the helper).
- **Create** `ppt-service/tests/test_power_slot_empty_data_skip.py`:
  1. Failing test: `build_power_slot_slide(prs, None)` returns None.
  2. Failing test: `build_power_slot_slide(prs, {})` returns None.
  3. Failing test: `build_power_slot_slide(prs, {'power_slots': []})` returns None (empty array still counts as no data).
  4. Failing test: `build_power_slot_slide(prs, {'power_slots': [{'order': 1, 'media_path': '/x.mp4', 'media_type': 'video'}]})` returns a non-None slide object.

### Verification (after merge + prod deploy)

1. SQL spot-check: confirm the slide_46a_power_slots row is unchanged (this MR is code-only, no data migration):
   ```bash
   ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "
     SELECT \"slideKey\", \"isEnabled\", \"templateKey\",
            jsonb_array_length(\"config\"->'\''power_slots'\'') AS slot_count
     FROM \"SlideDefinition\"
     WHERE \"chapterId\" = (SELECT id FROM \"Chapter\" WHERE slug='\''kronos'\'')
       AND \"slideKey\" = '\''slide_46a_power_slots'\'';"'
   ```
   Expected: isEnabled=t, templateKey=power_slot, slot_count=5 (or however many user has uploaded).
2. Trigger fresh deck regenerate via the standard curl (Pre-flight section F).
3. Download the resulting `.pptx` to a local machine. Open in PowerPoint (or LibreOffice Impress).
4. **C41 specific**: navigate to the Weekly Presentation block. Confirm the 5 Power Slot media items are EMBEDDED:
   - Videos: each video shape has actual playback (right-click → Play; or check file size — embedded videos add MB to the .pptx).
   - Images (if any): visible inline.
   - Verify the 5 media files are NOT broken/missing-content placeholders.
5. **C34 regression check** (the bug M21 originally fixed): confirm that NO blank "Power Slot" standalone slide appears between "Did We Skip Anyone?" and "Visitor Introductions". The python-side guard in `templates_power_slot.py` handles this now.
6. **C36 regression check** (FFF interleave-only): confirm no blank "Fastest Finger First" standalone slide at the end of R&T. (FFF skip remains via slideKey in M21's helper, which is still wired in the standalone-render route.)
7. python-pptx audit script — for each slide that embeds power_slot media, walk shape collection and assert each video/picture shape has a non-zero blob size:
   ```python
   for i, s in enumerate(prs.slides, 1):
       for sh in s.shapes:
           if sh.shape_type == 13:  # picture
               assert sh.image.blob, f"Slide {i}: empty image blob"
           # For media/video shapes, similar check via shape XML
   ```

### M26 pre-push gate + push + MR

```bash
cd .worktrees/r7-power-slot-bundle
cd ppt-service && python -m pytest tests/test_power_slot_empty_data_skip.py -v && cd ..
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git push -u gitlab fix/power-slot-bundle-asset-embed
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"fix/power-slot-bundle-asset-embed","target_branch":"main",
       "title":"fix(ppt): C41 Power Slot media embed (narrow M21 scope + Python null guard)",
       "description":"See plan section M26.","remove_source_branch":true}'
```

---

## End-to-end verification (after M25 + M26 deployed)

Run autonomously by the execution chat (no user pause).

**Setup**: Trigger a fresh deck regenerate via the standard curl, then SSH + python-pptx-inspect inside `kronos-ppt-service-1`.

1. **C40-video** (Education Slot video path): admin uploads a small test video to the Education Slot in /slide-manager. Regenerate. python-pptx-inspect: a slide labeled with title "Education Slot" (or the file's title) appears between Core Values and Networking Education in the deck, rendered as a full-bleed video. Slide count goes up by 1 vs pre-upload.
2. **C40-image** (Education Slot image path): swap video for image (clear video field, upload image). Regenerate. python-pptx-inspect: same position now renders an image slide with header + footer chrome visible (NOT full-bleed). Count stays same.
3. **C40-pptx** (Education Slot pptx path): swap image for .pptx. Regenerate. python-pptx-inspect: position now contains the merged external pptx slides.
4. **C40-empty** (Education Slot empty): clear all 3 fields. Regenerate. python-pptx-inspect: NO Education Slot slide appears in the deck. Slide count drops by 1 (or by however many the previous case rendered for the pptx merge).
5. **C41 Power Slot media embed**: confirm latest deck's Weekly Presentation block contains the 5 Power Slot media items rendered with embedded media (videos play, images visible). Verify by opening the .pptx in PowerPoint locally, AND by python-pptx blob-size audit (each picture/video shape has non-zero blob).
6. **C34 regression check**: confirm NO blank "Power Slot" standalone slide at deck position ~140 (between Did We Skip and Visitor Introductions). Python-side guard from M26 keeps this clean.
7. **C36 regression check**: confirm NO blank "Fastest Finger First" standalone slide at end of R&T section. M21's slideKey-based skip in `/api/ppt/route.ts` remains active.
8. **Slide count sanity**: total deck = (pre-Round-7 total) + (1 if Education Slot has an asset uploaded, else 0). /slide-manager numbered entries: +1 for the new Education Slot row.
9. **REGRESSION GATE — what is working must keep working**. Verify every Round 4/5/6 invariant still passes:
   - Power Slot interleave: 5 power-slot media items still render inside Weekly Presentation (Round 4 M8 invariant) — AND now they have embedded media (Round 7 C41 fix).
   - FFF interleave: FFF cards still render between R&T member cards (Round 4 M9 invariant).
   - Cloned President slides title (Round 6 M19): still renders correctly.
   - LVH + Mentor Coordinator dash (Round 6 M18): unchanged.
   - Education Slot from Round 6 M20 purge: this M25 RE-INSERTS the slide_34_education_slot row; confirm M20's purge-then-M25-reinsert flow leaves no migration table inconsistency.
   - Add Slide blank (Round 6 M22): unchanged.
   - Text overlap fixes (Round 6 M23): unchanged.
   - Kronos Weekly displayOrder (Round 6 M24): unchanged. NOTE — M25's per-chapter shift in the Education Slot migration adds +1 to all displayOrders > slide_33's order, INCLUDING the M24-set values for Welcome Visitors (Copy) + Silver A/B + VP Report. The relative order is preserved; absolute values shift.

If any step fails: dispatch a fix subagent per `superpowers:dispatching-parallel-agents`, ship a hotfix MR, re-run verification. Does NOT pause for user input until ALL steps pass.

---

## Cross-cutting "trap files"

- [ppt-service/slide_templates.py](../../ppt-service/slide_templates.py) (M25) — register new `education_slot` template. Same trap as Round 6 M22: one bad TEMPLATE_MAP entry breaks template dispatch for ALL slides.
- [src/lib/ppt/slide-asset-check.mjs](../../src/lib/ppt/slide-asset-check.mjs) + the `.ts` shim (M25 + M26) — both MRs touch this file's exports. Coordinate: M25 extends `slideHasMissingRequiredAsset` for `education_slot` (additive); M26 doesn't change the helper file but removes its imports from 2 routes. No conflict.
- [src/app/api/ppt/generate-bundle/route.ts](../../src/app/api/ppt/generate-bundle/route.ts) + [src/app/api/ppt/auto-generate/route.ts](../../src/app/api/ppt/auto-generate/route.ts) (M26) — narrow scope changes; do NOT touch the asset-resolution walker logic in the same files.
- [ppt-service/meeting_config.py](../../ppt-service/meeting_config.py) (M25) — insert preserves order field values for downstream slides; do NOT renumber existing slides' `order` field.
- Migration ordering: M25 uses `20260508a_*`. No other Round 7 migration. Distinct from any Round 6 migrations.

---

## Required reading for the execution chat

- [docs/plans/2026-05-05-ppt-round6-fixes.md](2026-05-05-ppt-round6-fixes.md) — Round 6 baseline, especially M21 (the over-correction we're fixing in M26) and M20 (the Education Slot purge that M25 builds on top of).
- [ppt-service/templates_misc.py](../../ppt-service/templates_misc.py) — the 3 builders M25's dispatcher delegates to (`build_video_slide`, `build_image_slide`, `build_external_pptx_slide`). Read each to confirm signature compatibility.
- [ppt-service/templates_power_slot.py](../../ppt-service/templates_power_slot.py) — current `build_power_slot_slide` implementation; M26 adds null-guard at the top.
- [src/lib/ppt/bundle.ts](../../src/lib/ppt/bundle.ts) — understand `resolveAssetPathsDeep` walker. M26 doesn't modify it but verifies it's the path the asset bytes flow through.
- [src/lib/ppt/generators/rules-based.ts](../../src/lib/ppt/generators/rules-based.ts) — Power Slot interleave logic (the bypass that makes positions appear correct even when the slide is disabled).
- [docs/AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md) — worktree + MR + deploy patterns.

---

## Skill stack (mandatory — invoke aggressively)

Same baseline as Round 6 — execution chat invokes these at session start without exception:

- `superpowers:using-superpowers` — entry point.
- `superpowers:executing-plans` — read this plan as the spec; do not re-plan.
- `superpowers:using-git-worktrees` — every MR runs in its own `.worktrees/r7-*/` to isolate state.
- `superpowers:subagent-driven-development` — main agent stays as orchestrator; ALL coding/testing/verification runs in subagents. Concise summaries only.
- `superpowers:dispatching-parallel-agents` — Wave A dispatches BOTH MR subagents in parallel (single message, two Agent tool calls).
- `superpowers:test-driven-development` — every MR follows red-green; failing tests first.
- `superpowers:verification-before-completion` — pre-push gate + pipeline + deploy + prod self-verify, every MR. Skip none.

UI/UX skills NOT needed this round — both MRs are pure backend (Python templates + Node API + DB migration). No /slide-manager dialog changes (the existing UI already renders video/photo/pptx field types generically — M25 reuses that).

### Skill use per MR (cheat sheet)

| MR | Subagent-driven | TDD | Verify-before-complete | Parallel-dispatch | UI design |
|---|---|---|---|---|---|
| M25 | yes (1 worktree subagent) | yes (4 Python tests + 4 Node tests + migration smoke) | yes (4-scenario upload test + python-pptx scan + DB query) | within Wave A | n/a |
| M26 | yes | yes (3 Node enabled-dict tests + 4 Python null-guard tests) | yes (download deck + open in PowerPoint + python-pptx blob-size audit + C34/C36 regression) | within Wave A | n/a |

---

## Execution discipline (carried forward + reinforced)

- ALL coding, testing, verification done by subagents only. Main agent is orchestrator.
- No raw deck inspection in main context. No raw test runs in main context.
- **AUTONOMY MANDATE**: do NOT wait for user verification. Self-verify every step using:
  - HTTP API calls to `https://kronos.letsdoitsmartly.com` (via `curl -k`).
  - python-pptx inspection inside `kronos-ppt-service-1` (SSH bni@192.168.2.25 → docker exec).
  - DB queries via `ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "<sql>"'`.
  - GitLab pipeline polling at `https://192.168.2.30/api/v4/projects/1/pipelines/<id>` (with `-k` + `PRIVATE-TOKEN`).
- Pre-flight is DONE during planning. Drift gate at execution start only if > 24h elapsed.
- Surface ONE final report to user only when BOTH MRs are merged, deployed, and end-to-end verification passes.
- After MRs merge + verify: update memory per [docs/AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md). Mark Round 7 RESOLVED in `project_pending_features.md`.
- **Carve-out** for genuinely destructive actions: `rm -rf`, `git push --force` to main, `DROP TABLE`, etc. — still require user confirmation per CLAUDE.md.

---

## Open items — ALL RESOLVED 2026-05-05

All discovery completed during planning. Plan is 100% locked; execution chat needs ZERO additional discovery before starting Wave A.

| Item | Resolution | Locked into plan |
|---|---|---|
| 3 reference template configs (video / image_slide / external_pptx) | All confirmed in `meeting_config.py` at lines 26 / 460 / 738. | M25 design + catalog snippet |
| 3 builder fns registered in slide_templates.py | All confirmed: `build_video_slide`, `build_image_slide`, `build_external_pptx_slide`. | M25 dispatcher |
| Power Slot config schema | Verified: `{ "power_slots": [{order, title, media_path, media_type}] }`. | M26 design + null-guard |
| `templates_power_slot.py` exists | Confirmed: `ppt-service/templates_power_slot.py` (blob `fe1fc1e9fbd9591111f8da4f5f5af7523e6cd459`). | M26 file table |
| isInterleaveOnlySlide call sites | Confirmed: 3 routes wired in Round 6 M21 (`/api/ppt/route.ts:5+46`, `/api/ppt/auto-generate/route.ts:18+397`, `/api/ppt/generate-bundle/route.ts:22+70`). M26 removes from 2 of 3, keeps 1. | M26 file table |
| meeting_config.py order placement | slide_33=33, slide_35=35, slide_35b=35.05. order=34 lands cleanly between. | M25 catalog snippet |
| ppt-slides.ts placement | Verified lines 113-116. M25 inserts mirror entry between line 114 and line 115. | M25 file table |

---

## Post-merge cleanup

1. Move this plan to `docs/plans/archive/2026-05/` once both MRs verify in prod.
2. Update `MEMORY.md` + `project_pending_features.md` with Round 7 shipped state.
3. If user has more changes coming, start Round 8 plan.

---

## Fresh-chat execution prompt (paste into a new Claude Code chat in d:\Projects\GoGreen)

> Execute Round 7 of PPT fixes per the plan at `docs/plans/2026-05-08-ppt-round7-fixes.md`. Round 6 (commit baseline post-M24) is fully shipped and verified. TWO file-disjoint MRs to ship: M25 (Education Slot multi-asset slide), M26 (Power Slot bundle asset-embed fix — narrows the Round 6 M21 over-correction). Both PARALLELIZABLE.
>
> **Step 0 — Skill stack** (mandatory, invoke before any work):
> - `superpowers:using-superpowers`
> - `superpowers:executing-plans` (read the plan as the spec; do NOT re-plan)
> - `superpowers:using-git-worktrees`
> - `superpowers:subagent-driven-development` (orchestrator mode — ALL coding/testing/verification in subagents)
> - `superpowers:dispatching-parallel-agents` (single-message multi-call dispatch for Wave A)
> - `superpowers:test-driven-development` (red-green: failing tests first; never the reverse)
> - `superpowers:verification-before-completion`
>
> Read `docs/AGENT_EXECUTION_GUIDE.md` once at start for worktree + MR + deploy patterns. UI/UX skills NOT needed this round.
>
> **Step 1 — Pre-flight**: ALREADY DONE during planning (see plan's "Locked baseline" section). If starting within 24h of 2026-05-05, **skip pre-flight entirely**, go to Step 2. If > 24h elapsed, dispatch a quick 2-agent re-verify in parallel (gitlab/main HEAD + Power Slot config schema in prod DB) and diff vs the locked baseline; halt and report only if drift detected.
>
> **Step 2 — Wave A, parallel execution**: dispatch TWO worktree-isolated execution subagents simultaneously in a single message:
> - M25 → `.worktrees/r7-education-slot/` → branch `feat/education-slot-multi-asset`
> - M26 → `.worktrees/r7-power-slot-bundle/` → branch `fix/power-slot-bundle-asset-embed`
>
> Each follows TDD (failing tests first → impl → green) → pre-push gate `cd ppt-service && python -m pytest tests/<file>.py -v && cd .. && npm run lint && npx tsc --noEmit && npm run test:unit && npm run build` → push → MR via `https://192.168.2.30/api/v4/projects/1/merge_requests` (curl with `-k` and `PRIVATE-TOKEN`) → poll pipeline at `https://192.168.2.30/api/v4/projects/1/pipelines/<id>` → merge after green.
>
> Branch names, MR titles + descriptions, exact files, line numbers, SQL, code snippets, and test specs are all in the plan. Do not improvise — match the plan exactly.
>
> **Step 3 — End-to-end verification on prod**: after both MRs merge AND prod deploys (`ssh bni@192.168.2.25 docker compose ps` shows ppt-service rolling forward; sha matches main), execute the 9-step end-to-end checklist from the plan's "End-to-end verification" section. Setup: trigger a fresh deck regenerate via `curl -k -X POST -H "Content-Type: application/json" -d '{"chapterId":"612ceca3-d861-473f-981e-45e24f249c9b"}' https://kronos.letsdoitsmartly.com/api/ppt/auto-generate`. Then SSH to bni@192.168.2.25 and python-pptx-inspect the latest deck inside `kronos-ppt-service-1` at `/app/static/downloads/BNI_Kronos_Meeting_*.pptx`. Run all 9 checks:
>
> 1. C40-video: upload a video → Education Slot renders full-bleed video
> 2. C40-image: swap to image → renders constrained image (header/footer visible, NOT full-bleed)
> 3. C40-pptx: swap to pptx → external pptx merges in
> 4. C40-empty: clear all 3 fields → Education Slot skipped from deck
> 5. C41 Power Slot media embed: download .pptx + open in PowerPoint + python-pptx blob-size audit. All 5 media items have actual embedded data (videos play, images visible).
> 6. C34 regression: NO blank "Power Slot" standalone slide between Did We Skip and Visitor Introductions.
> 7. C36 regression: NO blank "Fastest Finger First" standalone slide at end of R&T.
> 8. Slide count sanity.
> 9. **REGRESSION GATE**: every Round 4/5/6 invariant still passes — Power Slot interleave POSITIONS still correct (now WITH embedded media), FFF interleave, cloned President titles, LVH + Mentor Coordinator dash, Add Slide blank, text overlap fixes, Kronos Weekly displayOrder (relative order preserved after M25's per-chapter +1 shift).
>
> Postgres: `ssh bni@192.168.2.25 'docker exec -i bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "<sql>"'` (real names — NOT kronos-db-1/kronos/kronos).
>
> **AUTONOMY MANDATE — DO NOT WAIT FOR ME**:
> - Do NOT pause on any verification step. Self-verify via `curl -k`, SSH DB queries, GitLab pipeline polls, python-pptx deck inspection, downloading the .pptx + opening in PowerPoint or LibreOffice headless.
> - If a verification step fails: dispatch a fix subagent, ship a hotfix MR, re-verify. No user pause.
> - Update memory (`project_pending_features.md` + `MEMORY.md`) and archive the plan to `docs/plans/archive/2026-05/` once all checks pass.
> - Send the user exactly ONE final report at the end: which MRs merged, which deploys succeeded, end-to-end pass/fail per step, any caveats.
> - **Carve-out**: still pause for confirmation before genuinely destructive actions (`git push --force` to main, `DROP TABLE`, `rm -rf` outside worktrees) per CLAUDE.md.
>
> The plan has all the SQL, file paths, line ranges, code snippets, test names, and verification queries pre-locked. Read it once at start, then execute. Begin with Step 0.
