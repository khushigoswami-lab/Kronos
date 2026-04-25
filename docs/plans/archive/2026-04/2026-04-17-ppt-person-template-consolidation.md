# PPT Person Template Consolidation + Name/Company/Role Layout Fix

> **For Claude:** REQUIRED SUB-SKILL: Use `superpowers:writing-plans` style structure. Execute task-by-task via `superpowers:subagent-driven-development` when approved.

## Goal

Fix the two user-visible issues on PPT generation:

1. **"Name - Company" on one line** — company and role/category are concatenated via `" - "` in TS (`companySubtitle()`) and Python renders the joined string. Users want `Name` on line 1, `Company` on line 2, `Role/Category` on line 3 with distinct colors.
2. **Multi-member slide cramping / overlap** — photos and name labels visually collide when 4+ members per slide; header/footer/side padding is inconsistent across templates; several templates leave large unused space.

Plus an architectural simplification: **collapse all 7 person-rendering templates to just 2** (`single_person`, `multi_person`). `side_by_side`, `three_person`, `four_person`, `committee`, `grid` all fold into `multi_person` with different counts.

## Explicitly out of scope (per user 2026-04-17)

- Theme builder
- Layout options / user-selectable layouts
- Gold / 3-Diamond / 4-Diamond Python slide configs (separate plan)
- Any TS catalog renames beyond what's needed for template consolidation
- Welcome / video / stats / ethics / title_only templates (not person-rendering, not broken)

## Tech constraints

- Slide dimensions: **13.333" × 7.5"** (16:9 widescreen, from [theme.py:77](ppt-service/theme.py#L77))
- python-pptx rendering. Font choices limited by what's embedded in `kronos_theme.pptx`; don't introduce web-only fonts.
- Brand palette (from [theme.py:67-73](ppt-service/theme.py#L67)): `RED #C8102E`, `DARK_RED #B00E28`, `BLACK #222222`, `DARK_GRAY #333333`, `GRAY #666666`, `NEXT_GRAY #555555`, `WHITE`.
- Changes span both `src/lib/ppt/**` (TypeScript, next.js app) and `ppt-service/**` (Python, separate container). Must keep both in sync.
- Deploy: both app + ppt-service deploy together on main merge.

### Hard rule: NO OVERLAP regardless of text length (user, 2026-04-17)

Every text element — member name, company name, role/category, next presenter, everything — must render without colliding with adjacent elements OR with photos OR with slide chrome, **even when the input is unusually long**. Applies to all 27 templates, not just the ones flagged in the audit.

Implementation rules:
1. **Text boxes anchor top** (`MSO_ANCHOR.TOP`), never `MIDDLE` — wrap grows downward, not outward in both directions.
2. **Word wrap enabled** (`word_wrap = True`) on every text frame holding user-supplied text, so long strings break onto new lines instead of escaping the box.
3. **Vertical gaps sized for 2-line wrap** — spacing between stacked fields must be at least `(font_size × 1.15) × 2 + 0.10"` safety margin. No 0.15" gaps like the current weekly slide has.
4. **`fit_font_size()` floor raised to 12pt** (currently implicit 12pt on the smallest threshold). If text still overflows at 12pt, truncate with ellipsis at a visible length — don't shrink to unreadable sizes.
5. **Unit tests + manual spot-check must cover a "long-name payload"**: e.g., `name = "Dr. Dhrumil Mahendrabhai Shah"`, `company = "Shah & Associates Chartered Accountants LLP"`, `role = "Financial Advisory Services"`. Rendered output must show all three fields fully visible, no overflow, no bleed into next card or into photo zone.

## Design direction (applied from superpowers:frontend-design + ui-ux-pro-max principles)

Note on tooling: `/ui-ux-pro-max`'s CLI is web-framework-oriented — its outputs map to Tailwind CSS classes and React component patterns, which don't apply to python-pptx rendering. Its design **principles** (typography hierarchy, consistent spacing system, restraint, no-overlap enforcement) are applied qualitatively below. `/frontend-design` is a design-thinking framework — used to commit to a specific aesthetic rather than defaulting to generic choices.

### Aesthetic direction: refined editorial

BNI Kronos is a professional business meeting. The deck's audience is members and visitors in a formal setting. Commit to **refined editorial**:
- Restraint over maximalism
- Typographic clarity over decorative treatments
- Brand red as a controlled accent, not as flood color
- Photos anchored with generous breathing room, never cramped
- Intentional asymmetry on 1-person slides, balanced symmetry on grids

### Typographic hierarchy on person cards

| Line | Role | Weight | Color | Size (varies by card count) | Case |
|---|---|---|---|---|---|
| 1 | Name | **Bold** | RED `#C8102E` | 14-20pt per sizing table (floor 14pt) | Title Case |
| 2a | Company (when COMPANY_INFO) | Regular | BLACK `#222222` | 11-14pt (floor 11pt) | As-entered |
| 2b | Role (when ROLE_TITLE) | Semibold | DARK_GRAY `#333333` | 11-14pt (floor 11pt) | As-entered |
| 2c | Name (when MEMBER_NAME) | Regular | GRAY `#666666` | 11-14pt | Title Case |

Weekly/referrals slides (4-field block) extend this:

| Line | Field | Weight | Color | Size | Notes |
|---|---|---|---|---|---|
| 1 | Name | Bold | RED `#C8102E` | 36-44pt (fit-to-fit) | dominant |
| 2 | Category | Bold | BLACK `#222222` | 18-28pt | secondary weight |
| 3 | Company | Regular | RED `#C8102E` | 16-24pt | brand accent reminder |
| 4 | Next Presenter | Regular | NEXT_GRAY `#555555` | 14-20pt | quietest line |

Contrast principle: three visual registers — **red-bold for identity**, **black-bold for primary context**, **gray-regular for supporting info**. The eye moves top-to-bottom through decreasing visual weight.

### Spacing system

Pin every vertical gap to a multiple of `0.05"`. Base gap = `0.10"` safety. Rules:
- Photo-to-text block gap: `0.10"`
- Inter-field gap within a text block: `0.10"` minimum, `0.15"` on weekly/referrals where text is larger
- Card-to-card horizontal gap: `0.35"` (3-column grids) or `0.40"` (4-column grids)
- Card-to-card vertical gap: computed from remaining height after title (1.20" top chrome) and bottom margin (0.40"), equally divided
- Slide-edge padding: `0.50"` all sides

### Composition rules

1. **Single-person slides**: asymmetric — photo dominates the left 35% of the slide, text block occupies the right 55%, with the remaining 10% as the gap + accent margin. Draws the eye naturally from face to info.
2. **Multi-person grids**: symmetric — photos centered on each row, equal whitespace left and right, row-gap math balanced so no row is visually floating.
3. **Weekly/referrals**: hybrid — photo-left asymmetric (anchoring identity), right-column stacked text block, optional stat column (referrals slide only) pushed to slide's right edge at `x=9.5"` leaving `3.3"` between center text and stats.
4. **Never center text for the sake of centering** — if the text box is narrower than the slide, left-align to preserve the ragged right edge; centering wobbles as text length changes.

### No-overlap enforcement (engineering, not just design)

Even at the most extreme long-text payload (`"Dr. Dhrumil Mahendrabhai Shah"` / `"Shah & Associates Chartered Accountants LLP"` / `"Financial Advisory Services"`), rendering must remain collision-free. Mechanics:

1. **`MSO_ANCHOR.TOP`** on every text frame carrying user input — text grows downward.
2. **`text_frame.word_wrap = True`** on all user-input frames — long strings break onto new lines rather than overflowing.
3. **Text-frame height sized for 2-line wrap** at the card's font size: `height_in = (font_pt × 1.15 × 2) / 72 + 0.05"` safety.
4. **`fit_font_size()` with a 12pt floor** (11pt on the densest grids) — text shrinks to fit, but never below readable-on-projector.
5. **Ellipsis truncation as last resort** when text still overflows at the floor — visible `…` beats invisible cutoff.
6. **Pre-render assertion**: before drawing, compute `photo_bottom + text_block_total_height ≤ next_row_top - 0.10"`. If violated, recurse with smaller font or raise an exception — fail loud, never render overlap.

### Anti-patterns (avoid)

- Concatenated fields on one line (`"Name - Company - Category"`) — the bug we're fixing
- Centered text inside narrow right-columns that the eye can't track
- Equal-weight typography (all bold or all regular) — eye has no hierarchy to follow
- Photo sizes different across same-template slides — breaks rhythm
- `MSO_ANCHOR.MIDDLE` on wrappable text — collision risk when text wraps
- Hand-picked pixel positions that don't add up to a consistent grid

## Current state (from audit)

### 7 person templates in `TEMPLATE_MAP` today
- `single_person` — 24 slides
- `side_by_side` — 3 slides (leadership, visitor_host_lead)
- `multi_person` — 2 slides (slide_66b_power_slot, slide_1016)
- `three_person`, `four_person` — legacy, no active slides
- `committee` — 1 slide (slide_12_membership_committee)
- `grid` — 20+ slides (club tiers, sponsors, mentors, green smiley, 21b, etc.)

### Concrete issues flagged

| # | Location | Issue |
|---|---|---|
| A | `src/lib/ppt/generators/rules-based.ts:23` | `companySubtitle()` joins `company + " - " + category` into a single `role` string — causes line-2 concatenation everywhere that uses it (club tiers, green smiley, 21b, champions photo subtitle) |
| B | `ppt-service/templates_weekly.py` build_weekly_presentation_slide PHOTO MODE | name at y=1.6"+h=1.1" vs. category at y=2.85" → only 0.15" vertical gap, name-wrap risk; all 3 fields use `PP_ALIGN.CENTER` but are positioned left-of-center, creating asymmetric visual weight |
| C | `ppt-service/templates_weekly.py` build_referrals_testimonials_slide PHOTO MODE | Same 0.15" tight gaps between name/category/company; 3-stat column starts at 9.8" and squeezes center column to 4.5" wide |
| D | `ppt-service/templates_misc.py` build_member_stats_slide lines 509, 524-525 | **Bug**: name text box and company text box both positioned at top `Inches(0.80)` — full overlap |
| E | All person grids | At max capacity (10 per slide via multi_person, 8 via grid), fonts scale down to 12-14pt which becomes hard to read on projector; vertical centering leaves uneven whitespace |
| F | All templates | No consistent footer bar / brand chrome; legacy helpers (`_add_red_hashtag_bar`, `_add_lt_logo_bottom_left`) exist in code but are unused |

## User-confirmed rules (2026-04-17, answer to plan Qs)

### Two-tier content rule (user 2026-04-17, re-confirmed)

**Tier 1 — Regular person slides** (multi_person grids, single_person, side_by_side). Applies to club tiers 18/19/20, green smiley 21, 21b, champions 37, and all designation slides (president/VP/mentor/sponsor/etc.):

- **Photo** — mandatory
- **Name** — mandatory (Display Name from profile, fallback to BNI Connect name)
- **One of** Company Name OR Role — either/or, never both. Picked by the slide's `displayMode` (`COMPANY_INFO` → Company, `ROLE_TITLE` → Role, `MEMBER_NAME` → Name). Never concatenated.

**Tier 2 — Weekly Presentation (slide_46) + Referrals Testimonials (slide_66)** — special case, all five fields always shown:

- **Photo** — mandatory
- **Name** — mandatory
- **Display Category** (from profile.presentingCategory → bniCategory → member.category)
- **Company Name**
- **Next Presenter**

No other slide combines Category + Company. The two-tier rule is exhaustive — no third layout.

### Person-card text: 2 lines everywhere (except weekly/referrals which are 4)

| Slide category | Line 1 | Line 2 |
|---|---|---|
| Designation slides with `COMPANY_INFO` display mode (most president/VP/coordinator slides) | Name | Company (no category concatenation) |
| Designation slides with `ROLE_TITLE` display mode | Name | Role (as defined in the designation UI) |
| Designation slides with `MEMBER_NAME` display mode | Name | Name again (legacy; keep as-is) |
| Rules-based slides (club tiers 18/19/20, green smiley 21, 21b, champions 37) | Name | Company |

### Weekly Presentation (slide_46) + Referrals Testimonials (slide_66) — 4 fields + photo

Special layout, NOT a simple 2-line card. Must render:

1. **Name**
2. **Display Category** (from profile: presentingCategory → bniCategory → member.category fallback)
3. **Company Name**
4. **Next Presenter**

Photo stays as-is. All 4 fields must be fully visible, non-overlapping, even with long text.

### Photo sizing — frozen

Don't resize photos from current dimensions. Layout rework is around them, not replacing them.

### Template consolidation — confirmed

Collapse 7 person-rendering templates in `TEMPLATE_MAP` to 2:
- `single_person` — 1 person, keeps existing photo dimensions
- `multi_person` — 2+ people, grid-based, keeps existing per-count photo dimensions (sizing table lines 194-205 of templates_person.py is preserved)

Retire: `side_by_side`, `three_person`, `four_person`, `committee`, `grid`. Migrate their consumer slide ids in `meeting_config.py`.

`weekly_presentation` + `referrals_testimonials` stay as their own dedicated templates — they're structurally different from grid-style multi-person (single big photo + timer badge + next-presenter band).

## Task breakdown

### Task 0: Pre-flight
Branch `fix/ppt-template-consolidation` off `main`. Confirm baseline green: `npx tsc --noEmit` + `node --test` + `npx next build`. Generate prod PPT before changes (save as `/tmp/ppt-before.pptx`).

### Task 1: TS — stop joining company + category into one string
**Files**: `src/lib/ppt/types.ts`, `src/lib/ppt/generators/rules-based.ts`

- `resolveSubtitle()` in `types.ts` line 78-82, `COMPANY_INFO` case: drop the `[company, category].join(" - ")` and return just `member.profile?.companyName || member.company`. If company is blank, fall back to category (so cards still have *something* on line 2). Add a unit test.
- `companySubtitle()` in `rules-based.ts` line 12-24: change to return just the company, no category join. Rename to `resolveCompanyLine()` to reflect the new semantic. Keep the null-safety fallbacks.
- Person-card shape on the wire stays `{ name, role, photo }`. The `role` field now holds a single concept (company OR role OR name) chosen by `displayMode` — no concatenation.
- For weekly presentation + referrals slides, the TS generator (`buildWeeklyPresentationSlide`-equivalent code) already emits separate `name`, `business_type`, `company`, `next_presenter` fields — no shape change needed, just confirm in Task 5 that Python renders them as 4 distinct non-overlapping fields.

Commit: `fix(ppt): resolve company subtitle as company-only (no category join)`

### Task 2: Rework `build_multi_person_slide` spacing (2-line cards, no-overlap)
**Files**: `ppt-service/templates_person.py`, `ppt-service/slide_templates.py`

**Photo sizes stay** — per-count photo dimensions at templates_person.py:194-205 are preserved. Only text block beneath each photo and row-positioning math change.

#### Slide envelope (constant for all counts)

- Slide: 13.333" × 7.5"
- Title zone: top 0" to 1.30" (title at 0.80", 38pt RED centered, width 12.333")
- Body zone: top 1.50" to 7.10" → usable vertical `5.60"`
- Left/right margins: 0.50" each → usable horizontal `12.333"`
- Horizontal gap between cards: `0.40"`

#### Per-count layout table (explicit positions)

Text-block reserve below photo depends on count:
- **Counts 1-4**: `T = 0.85"` (supports 2-line wrap on name OR company with 12pt floor)
- **Counts 5-10**: `T = 0.55"` (single-line + ellipsis fallback; 2-line wrap unsafe — row-gap math overflows)

Card height = `photo_h + 0.10" (gap) + T`. Rows vertically centered in the body zone when gaps allow.

| # | Grid (cols × rows) | Photo (w × h) | Card h | Row width | x-start | y-start (centered) | y-start (row 2) |
|---|---|---|---|---|---|---|---|
| 1 | 1 × 1 | 3.62 × 4.87 | 5.82 | 3.62 | 4.86 | 1.50 (top-anchored) | — |
| 2 | 2 × 1 | 3.03 × 3.54 | 4.49 | 6.46 | 3.44 | 2.06 | — |
| 3 | 3 × 1 | 2.20 × 2.80 | 3.75 | 7.40 | 2.97 | 2.43 | — |
| 4 | 4 × 1 | 1.70 × 2.13 | 3.08 | 8.00 | 2.67 | 2.76 | — |
| 5 | 3 + 2 | 1.70 × 2.13 | 2.78 | R1 5.90 / R2 3.80 | R1 3.72 / R2 4.77 | 1.50 | 4.32 (gap 0.04" tight) |
| 6 | 3 + 3 | 1.43 × 1.78 | 2.43 | 5.09 | 4.12 | 1.52 | 4.30 (gap 0.35") |
| 7 | 4 + 3 | 1.40 × 1.78 | 2.43 | R1 6.80 / R2 5.00 | R1 3.27 / R2 4.17 | 1.52 | 4.30 |
| 8 | 4 + 4 | 1.22 × 1.53 | 2.18 | 6.08 | 3.63 | 1.82 | 4.24 (gap 0.24") |
| 9 | 5 + 4 | 1.20 × 1.50 | 2.15 | R1 7.40 / R2 5.80 | R1 2.97 / R2 3.77 | 1.85 | 4.24 |
| 10 | 5 + 5 | 1.20 × 1.50 | 2.15 | 7.40 | 2.97 | 1.85 | 4.24 |

Every total fits under the `7.10"` body bottom with visible row gap — no overlap, no bleed into bottom margin. Count 5 is the tightest (0.04" row gap); flagged as an acceptance gate in Task 8 visual review — if it reads too cramped, fall back to count-6 photo sizes (`1.43" × 1.78"`) for count 5.

#### Text block beneath each photo

Stack at `(card_x, photo_bottom + 0.10")`, width = photo_w, height = `T`, all text frames with:
- `text_frame.word_wrap = True`
- `text_frame.vertical_anchor = MSO_ANCHOR.TOP`
- `text_frame.margin_*` = 0 (clean edge alignment with photo)
- `PP_ALIGN.CENTER` (names and role/company read symmetric under the photo)

Two paragraphs inside the same frame (cheaper than two shapes + simpler alignment):

| Line | Font size per count | Weight | Color | Notes |
|---|---|---|---|---|
| Name | counts 1-4: 18pt · 5-6: 15pt · 7-8: 13pt · 9-10: 12pt | Bold | RED `#C8102E` | `fit_font_size` floor = 12pt |
| Role/Company | counts 1-4: 13pt · 5-6: 11pt · 7-10: 11pt | Regular | DARK_GRAY `#333333` | floor = 11pt; if still overflows, ellipsis |

If the `role` field is empty (Option A collapse), render only line 1 and leave the rest of `T` as whitespace — don't promote line 1 into vertical center.

#### No-overlap enforcement (per card)

Before drawing, compute `expected_total_card_height = photo_h + 0.10 + T`. Assert:
```
row_y + expected_total_card_height ≤ next_row_y - 0.10     (for multi-row)
row_y + expected_total_card_height ≤ 7.10                  (for last row)
```
If violated, raise an exception — caller either paginates to a new slide or fails loud. We don't silently render overlapping cards.

#### Title and footer

- Title: `(0.50", 0.80")` width `12.333"`, font 38pt RED bold centered, `MSO_ANCHOR.TOP`, `word_wrap=True`.
- No footer chrome added in this task (deferred theme builder).

Commit: `refactor(ppt): multi_person 2-line cards with explicit per-count layout`

### Task 3: `build_single_person_slide` and `build_side_by_side_slide` — **UNCHANGED**

Per user (2026-04-17): "for 1 the current setup looks great already — no need to change that."

- Do not modify `build_single_person_slide` (templates_person.py:15-80).
- Do not modify `build_side_by_side_slide` (templates_person.py:83-173).
- Both remain in `TEMPLATE_MAP`.
- `side_by_side` consumer slides (11/13/14 leadership) keep using `side_by_side`.
- Task 1's TS fix still takes effect on these templates textually — `role` / `subtitle` field content drops the " - Category" join — but layout/positioning is untouched.

No commit in this task.

### Task 4: Retire legacy templates
**Files**: `ppt-service/templates_person.py`, `ppt-service/slide_templates.py`, `ppt-service/meeting_config.py`, `src/lib/ppt-slides.ts`

- Remove from `TEMPLATE_MAP`: `side_by_side`, `three_person`, `four_person`, `committee`, `grid`.
- Delete their builder functions (`build_side_by_side_slide`, `build_three_person_slide`, `build_four_person_slide`, `build_committee_slide`, `build_grid_slide`).
- In `meeting_config.py`, change `"template":` values:
  - `grid` → `multi_person` (20+ slides)
  - `committee` → `multi_person` (slide_12_membership_committee)
  - `side_by_side` → `single_person` (slides 11/13/14)
  - `three_person`, `four_person` → `multi_person` (no active users)
- In TS `src/lib/ppt-slides.ts`, update any `templateKey: "grid"` / `"committee"` / etc. to match (catalog drift prevention — TS isn't authoritative at render time but slide-manager UI uses it).

Commit: `refactor(ppt): remove legacy person templates, migrate configs to multi_person/single_person`

### Task 5: Weekly + Referrals — 4-field stacked text block, no-overlap
**Files**: `ppt-service/templates_weekly.py`

**Photo size stays** — both templates keep their 3.8" × 4.5" rounded photo at (0.55", 1.5"). Only the right-column text block and stat boxes change.

Per user (2026-04-17): both slides show **4 fields** in this exact order and semantic:
1. **Name**
2. **Display Category** (from `presentingCategory` ?? `bniCategory` ?? `member.category`)
3. **Company Name**
4. **Next Presenter**

PHOTO MODE new positions (text block at `x=5.0"`, all boxes `word_wrap=True`, `MSO_ANCHOR.TOP`, `PP_ALIGN.LEFT`):

| Field | Top | Height | Font | Color | Weight | Size floor |
|---|---|---|---|---|---|---|
| Name | 1.55" | 0.95" | fit_font_size | RED | bold | 20pt |
| Category | 2.60" | 0.70" | fit_font_size | BLACK | bold | 14pt |
| Company | 3.40" | 0.80" | fit_font_size | RED | regular | 14pt |
| Next Presenter | 4.30" | 0.70" | fit_font_size | NEXT_GRAY (#555555) | regular | 12pt |

Gaps between fields: 0.10" safety (name-bottom = 2.50"; category top = 2.60"). 2-line wrap inside each box never overlaps the next because the box height is sized for 2 lines at font floor.

- Unify alignment: both slides use `PP_ALIGN.LEFT` (weekly currently CENTER at lines 363/383/402 — change to LEFT).
- slide_66 (referrals) 3-stat right column: shift from x=9.8" to x=9.5", box width 3.0", row heights 1.1", top y=1.5" / 2.75" / 4.0". Gains 0.3" margin for center column.

Commit: `fix(ppt): weekly + referrals 4-field text block with no-overlap`

### Task 6: Fix `build_member_stats_slide` name/company overlap bug
**Files**: `ppt-service/templates_misc.py`

- Change company subtitle top from `Inches(0.8)` to `Inches(1.55)` (below the 0.75"-tall name box).
- Adjust stat box top accordingly.

(Note: template isn't actively used in any current `meeting_config.py` slide; fix is future-proofing. Acceptable to defer to a follow-up if we scope-trim.)

Commit: `fix(ppt): member_stats name/company overlap (top collision)`

### Task 7: Update slide-catalog-integrity test
**Files**: `tests/unit/slide-catalog-integrity.test.mjs`

- Add assertion: no slide in SLIDE_CATALOG uses `templateKey: "grid" | "committee" | "side_by_side" | "three_person" | "four_person"`.
- Existing tests for slide_18/19/20 and 21b stay.

Commit: `test(ppt): catalog integrity rejects retired template keys`

### Task 8: Local PPT render spot-check + comparison
**Files**: none — verification step.

- Run dev server + generate PPT. Compare to `/tmp/ppt-before.pptx`:
  - Open slides 18/19/20/21/21b/22/37/46/66 — every person has 3 lines (name / company / role) or 2 lines where role is empty.
  - No visible overlap. Photos + text block fit within slide bounds.
  - Footer bar present on all person slides.
  - slide_46 weekly: text column padding consistent, no centering asymmetry.
- Screenshot a few representative slides, attach to MR description.

No commit — this is the gate for push + MR.

### Task 9: Push + MR + auto-merge + post-deploy verify
**Files**: none.

- `git push gitlab fix/ppt-template-consolidation`, open MR, approve, arm auto-merge on pipeline success.
- After deploy: verify prod PPT gen has the new layout (same as Task 8 checks).
- Don't require a re-fetch (all data unchanged).

## File change inventory

**TypeScript** (7 files):
- `src/lib/ppt/types.ts` — person card type gains `company?`, `role?`
- `src/lib/ppt/generators/rules-based.ts` — split `companySubtitle()` into two fields across all consumer blocks (green smiley, slide_21b helper, club tiers, champions, weekly presentation, referrals testimonials)
- `src/lib/ppt/generators/data-driven.ts` — any remaining uses
- `src/lib/ppt/resolve-category-subtitle.{mjs,ts}` — may gain a `resolveCompany()` helper sibling
- `src/lib/ppt-slides.ts` — templateKey migrations for retired templates
- `tests/unit/slide-catalog-integrity.test.mjs` — retired-template assertion

**Python** (4 files):
- `ppt-service/templates_person.py` — rewrite `build_multi_person_slide` + `build_single_person_slide`, delete the other 5 builders
- `ppt-service/slide_templates.py` — remove 5 entries from `TEMPLATE_MAP`
- `ppt-service/meeting_config.py` — 25+ template-key migrations
- `ppt-service/theme.py` — possibly add `_add_footer_bar()` helper if not reusing legacy `_add_red_hashtag_bar`

## Risks

1. **TS↔Python contract drift**: TS emits new `company` + `role` keys but an old ppt-service image still rendering via `role` only sees joined strings. Mitigation: deploy both together (they always do), and ensure Python gracefully handles missing `company` (fallback to showing `role` alone on line 2).

2. **PPTX template constraint**: `kronos_theme.pptx` may embed specific fonts / masters. Adding a footer bar or changing text-box positions won't conflict, but new font introductions would. Stick to fonts already embedded.

3. **Regressions on the 24 `single_person` slides**: redesigning single_person touches every president announcement, title sponsor, VP announcement, etc. Visual diff review is mandatory before push.

4. **Catalog test breakage**: retiring `grid`/`committee` from TS catalog breaks any out-of-tree reference. `src/lib/ppt-slides.ts` grep says TS only uses `templateKey` as metadata (not for runtime decisions) so the main risk is the slide-manager UI showing stale labels — acceptable.

5. **In-progress data regeneration not needed**: Tasks 1-7 don't touch data ingest, only rendering. User can regenerate the PPT immediately after deploy — no re-fetch required.

## Verification gate

Before push:
- `npx tsc --noEmit` exit 0
- `node --test tests/unit/*.test.mjs` all pass (expected +1 new assertion in slide-catalog-integrity)
- `npx next build` exit 0
- Local PPT generation: compare to pre-change baseline, confirm per-Task 8 checks
- Python config smoke: `python -c "import meeting_config; ..."` confirms no slide references retired templates

After MR merges + deploys:
- Regenerate prod PPT via `/api/ppt/auto-generate`
- Verify slides 18/19/20 (club tiers), 21/21b (green), 22/23 (mentors), 37 (champions), 46 (weekly), 66 (referrals) all show:
  - Name on its own line in brand red
  - Company on its own line in dark gray (if present)
  - Role/category on its own line in lighter gray italic (if present)
  - No photo/text overlap
  - Consistent footer bar across all
- No regression on 24 single-person slides (president announcements etc.)

## Post-merge — follow-ups (NOT this plan)

1. Theme builder UI (user deferred)
2. Layout option selector per slide (user deferred)
3. Gold / 3-Diamond / 4-Diamond Python slide configs (separate tier expansion)
4. `deploy-zero-downtime.sh` ppt-service rollout bug (separate CI MR)
5. PALMS scraper selector timeout (separate worker MR)
6. Disk capacity guardrails (memory: `project_disk_incident_2026_04_17.md`)
