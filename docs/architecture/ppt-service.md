# PPT Service Architecture

> **⚠️ Potentially stale — verify before acting on specifics.** Base content dates to 2026-04-14; moved from Claude memory to docs on 2026-04-24. Module names, line counts, and the photo-size / inter-card-gap table in particular drift often. Cross-check against current `ppt-service/templates_*.py` before making decisions. **Last verified against current code: 2026-04-24.**

## PPT Generation Pipeline

1. **Node.js** (`src/app/api/ppt/auto-generate/route.ts`) builds slide data JSON from DB (designations, members, scores)
2. Sends JSON to **Python Flask** (`ppt-service/`) at `POST /generate-full`
3. Python renders PPTX using `python-pptx` library

## Python PPT Service Structure (refactored 2026-04-14)

6 modules in `ppt-service/`:

| Module | Contents | ~Lines |
|--------|----------|--------|
| `theme.py` | Constants, colors, paths, `_add_bg()`, `_add_rounded_photo()`, `_add_title()`, `_add_label()`, video helpers, `title_case()`, `SAFE_*` constants | ~580 |
| `templates_person.py` | `build_single_person_slide`, `build_multi_person_slide`, `_build_person_grid_slide`, `build_side_by_side_slide`, `_MULTI_PERSON_LAYOUT` table | ~420 |
| `templates_content.py` | `build_welcome_slide`, `build_video_slide`, `build_stats_slide`, `build_ethics_slide`, `build_sponsor_slide`, `build_champion_slide`, etc. | ~560 |
| `templates_weekly.py` | `build_weekly_presentation_slide`, `build_referrals_testimonials_slide` | ~690 |
| `templates_misc.py` | `build_visitor_welcome_slide`, `build_title_only_slide`, `build_speaker_rotation_slide`, `build_core_values_slide`, `build_investment_card_slide`, etc. | ~780 |
| `slide_templates.py` | Entry point: `TEMPLATE_MAP` (27 templates) + `build_full_presentation()` | ~120 |

## Theme System

- **Base template**: `ppt-service/static/assets/kronos_theme.pptx` — Layout 11 has top bar (#growbeyond + BNI KRONOS) and bottom bar (red curve + LT19 + GROW BEYOND)
- **Background**: `ppt-service/static/assets/theme_background.jpeg` — radiating lines, set as slide background image fill via `_add_bg(slide)` on every slide
- **Layout**: All slides use `slide_layouts[11]` (1_Title Only) to inherit the bars
- **Rendering order**: background fill → layout bars → slide content shapes
- **Safe-zone constants** (in `theme.py`): `SAFE_TOP`, `SAFE_BOTTOM`, `SAFE_LEFT`, `SAFE_RIGHT`, `SAFE_W`, `SAFE_H` — body zone bounds. Layout 11 header chrome ends at y=1.21", footer chrome begins at y=6.41". Templates drawing content should clamp against these, not hardcoded numbers.

## Photo Styling

`_add_rounded_photo()` in `theme.py` — applies to ALL member photos:
- `roundRect` preset geometry with `adj=50000` (pill/oval shape)
- White solid fill with 85% shade (depth effect behind photo)
- 2pt light gray border (`#BFBFBF`)
- Matches the manual BNI PPT 13april.pptx reference exactly

## Photo Sizes per Member Count

Per-count layout lives in `_MULTI_PERSON_LAYOUT` table in `templates_person.py:482-492` (verify against current code before acting — the table is tuned per visual review and has changed several times):

| Count | Photo W x H | Row Split | Inter-card gap |
|-------|-------------|-----------|----------------|
| 2 | 3.03" × 3.54" | 1 row | 3.273" |
| 3 | 2.20" × 2.80" | 1 row | 1.367" |
| 4 | 1.70" × 2.13" | 1 row | 0.911" |
| 5 | 1.43" × 1.78" | 3+2 | 2.622" |
| 6 | 1.43" × 1.78" | 3+3 | 2.622" |
| 7 | 1.40" × 1.78" | 4+3 | 1.444" |
| 8 | 1.22" × 1.53" | 4+4 | 1.684" |
| 9 | 1.20" × 1.50" | 5+4 | 1.033" |
| 10 | 1.20" × 1.50" | 5+5 | 1.033" |

Max 10 per slide. Auto-pagination for 11+ members (balanced split — e.g. 11 → 6+5). Max per role is configurable via the Designations page (`role.maxPerSlide`); practical default is 8.

## Template Types

Only 2 active types used by designations system:
- `single_person` — photo left, role+name right (no top title)
- `multi_person` — auto-layout grid, auto-paginate at max count

Rules-based and special templates exist for specific slides (weekly_presentation, welcome, champion, sponsor, etc.). Legacy types (`side_by_side`, `grid`, `committee`) are in code but not used by new designations.

## Slide Config

`ppt-service/meeting_config.py` — defines all ~93 slides with IDs, order, labels, templates, fields. The frontend PPT builder reads this config.

## Reference File

`BNI PPT 13april.pptx` — the manually-created reference PPT that all auto-generated slides should match in terms of styling, sizing, and layout.

## Name Casing

`title_case()` in `theme.py` normalizes ALL names displayed in PPT:
- First letter capital, rest lowercase: "ANKUSH" → "Ankush"
- Preserves: Dr., CA, CS, BNI, LVH, VP, ST, IT, HR
- Single letters stay uppercase (middle initials)

`titleCaseName()` in `src/lib/utils.ts` — same logic for Node.js side, applied at BNI import ingestion.

## Key Paths

- Slide templates: `ppt-service/templates_*.py`
- Theme helpers: `ppt-service/theme.py`
- Meeting config: `ppt-service/meeting_config.py`
- Theme assets: `ppt-service/static/assets/`
- Member photos: `public/uploads/members/` (shared Docker volume `member_photos`)
- PPT slide catalog for UI: `src/lib/ppt-slides.ts`
- Auto-generate route: `src/app/api/ppt/auto-generate/route.ts`
- Multi-member layout table: `ppt-service/templates_person.py:482-492`
