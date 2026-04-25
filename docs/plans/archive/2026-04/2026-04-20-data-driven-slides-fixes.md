# Data-Driven Slides Layout Fixes — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix layout issues in 17+ auto-generated slides (consecutive months, videos, global/India/Ahmedabad stats, VP Report numbers, speaker rotation, feature presentations, launch pad, training event, weekly totals, multi-person spacing) to match the manually-crafted reference deck `15april2026.pptx`. Also: one-off DB merge of duplicate Dr. Ronak Patel member rows.

**Architecture:** Fixes split between (a) Python `ppt-service` slide builders/meeting config, (b) Node.js rules-based/data-driven generators that feed data, and (c) one-off SQL on the prod DB.

**Tech Stack:** Python 3 + `python-pptx` (ppt-service), TypeScript + Prisma (Node.js generators), Postgres (prod DB), Flask (`/generate-full` HTTP).

**Verification baseline:**
- April reference: `15april2026.pptx` — 290 slides, XML extracted to `$TEMP/april_pptx_slides/`, media to `$TEMP/april_media/ppt/media/`
- Fresh prod bundle: `/api/ppt/auto-generate` for Kronos chapter on 2026-04-20, extracted to `$TEMP/prod_slides/`

---

## Decisions (confirmed with user 2026-04-20)

| # | Area | Decision |
|---|------|----------|
| D1 | Consecutive months | **Static default "100"**, data-driven (meeting_config default field, UI-editable). No Node rules-based emission. |
| D2 | Icons | **Mirror April exactly** — two icon sets: grayscale for Global Stats, colour for India Stats. Extract + copy April's actual PNGs/JPEGs. |
| D3 | Ahmedabad photo | **Ship April's image87.jpeg as static asset** (`ppt-service/static/assets/ahmedabad_ed.jpg`), set as meeting_config default. User can override in UI. |
| D4 | Multi-person spacing | Keep photo sizes as-is (don't grow — can look bad). Reduce left/right margins; push outer cards toward slide edges with wider gaps. |
| D5 | Dr. Ronak | **One-off SQL merge on prod**: copy profile + photo + company + category from INACTIVE row to ACTIVE row, then delete INACTIVE row. No importer change this round. |
| D6 | Old icons | Only keep April's icons. Old `handshake_icon.png`, `money_icon.png`, etc. are irrelevant — remove from the repo. |

---

## Verified Current-vs-Target Gap Catalog

All positions in inches. Slides use layout 11 (Kronos theme). Safe content zone **y = 1.35" to 6.31"**; title zone 0.15"–1.05". Slide size 13.333" × 7.5".

### 1. `slide_21b_5_consecutive_months` — digits missing
- **April (slide11):** title + huge "100" number (~239pt, red).
- **Prod (slide27):** title only, empty body.
- **Fix:** Switch template `multi_person` → `big_value`; meeting_config default `value="100"`.

### 2. Video slides — currently cover whole slide
- **April:** full-bleed videos (user does NOT want to match April here).
- **Prod no-title path:** 12.33"×6.0" at (0.5, 0.3) — nearly full-bleed; theme bars barely visible.
- **Fix:** Inset to 11"×5" at (1.17", 1.30") always, title or no-title.

### 3. `slide_28_global_stats` — letter-circle fallbacks instead of April's icons
- **April (slide35):** 5 real icons as `<p:pic>` — `image79.png` (list/chapters), `image80.png` (people/members), `image81.png` (globe/countries), `image82.png` (money bag grayscale/business), `image83.png` (network grayscale/referrals).
- **Prod:** only `chapters_icon.png` hits the file match; Countries/Members/Referrals/Business fall back to ugly Ovals with single letters `C`, `M`, `R`, `B`.
- **Fix:** Ship April's grayscale icon set as new asset files, rename meeting_config stat icons to match, lookup uses explicit `icon` field (no fuzzy fallback circles for named icons).

### 4. `slide_29_india_stats` — same icon issue, different icon set
- **April (slide36):** `image79.png` (chapters, same), `image80.png` (members, same grayscale), `image86.png` (India-map/cities), `image84.jpeg` (colour network/referrals), `image85.jpeg` (colour money bag/business).
- **Prod:** same Oval fallbacks.
- **Fix:** Ship April's colour icons + India map as distinct assets; set in meeting_config.

### 5. `slide_31_ahmedabad_stats` — no photo, user wants ED portrait
- **April (slide38):** 4.94"×4.94" ED portrait photo (`image87.jpeg`) at (1.31", 1.50"), roundRect + red border.
- **Prod (slide38):** "No Photo" placeholder (2.5"×3.0").
- **Fix:** Copy `image87.jpeg` → `ppt-service/static/assets/ahmedabad_ed.jpg`; set as default `photo` in meeting_config; enlarge `build_person_stats_slide` photo box to 4.0"×4.0".

### 6. VP Report number slides (`slide_53/54/55/56/57/58`)
- **April (slide156-157):** single huge red number (~88–200pt), no icons.
- **Prod (slide150-155):** `stats` template renders single letter-circle "V" + multi-stat grid.
- **Fix:** Template → `big_value`; data-driven.ts emits `{title, value, label}`; `big_value` font auto-scales 200→140→100pt based on value length.

### 7. `slide_61_speaker_rotation` — unstructured input
- **April (slide163):** 4 slots in 2×2, red date badge (18pt #CF2030) + names (20pt).
- **Prod (slide158):** same layout, parsed from free-text textarea (fragile).
- **Fix:** Replace `slots: textarea` with structured `slot_list` ([{date, names, team_label}] × 4).

### 8. Feature Presentation (`slide_62_feature_presentor_1`, `slide_62c_feature_presentor_2`)
- **April (slide164-165):** centered photo + red name badge below (not matching user's desired layout anyway).
- **Prod (slide159, 161):** `image_slide` template — only title + "No Image".
- **User's target:** photo LEFT like `single_person` + name/company/category on RIGHT.
- **Fix:** New `presenter_card` template; extend `single_person` with optional `company` + `category` lines under the name.

### 9. `slide_63_launchpad` — same as Feature Presentation
- **Fix:** Use `presenter_card` template; keep `title_color: black` override.

### 10. `slide_77_training_event_detail` — image too small
- **April (slide271):** single 6.95"×6.95" photo at (2.92", 0.0") — near-full-bleed, no title.
- **Prod (slide263):** title + "No Image" placeholder (9.0"×5.0" max area).
- **Fix:** Add `full_slide=True` mode to `image_slide`; render 7"×7" centered at (3.17", 0.25").

### 11. Weekly totals (`slide_83/84/85/86/87`) — ugly letter-circle icons
- **April (slide280-284):** red title stripe + GIANT centred number (200pt short, 139pt long), no icons.
- **Prod (slide269-273):** single letter circle `T`/`A` fallback.
- **Fix:** Switch templates to `big_value`; Node emits `{title, value, label}`.

### 12. Multi-person slides — 3-8" wasted horizontal space
- **Measured margins** (slide is 13.33" wide):
  - count 2: 3.44" + 3.43" = **6.87" unused**
  - count 3: 2.97" + 2.96" = 5.93" unused
  - count 6: 4.12" + 4.12" = **8.24" unused** vs 5.09" content
  - count 8: 3.63" + 3.62" = **7.25" unused** vs 6.08" content
- **Fix:** Keep photo/text sizes; reduce side margins to ~0.5" each; widen `gap_x` so cards distribute across full width.

### 13. Dr. Ronak Patel — duplicate member rows
- INACTIVE id `fc44fd81-842d-4af9-8c40-78c5f34a252f`: photo + company + category populated.
- ACTIVE id `63b76177-a39c-4b16-83d8-f61d39ccd7ea`: all TBD/empty.
- PPT reads the ACTIVE row → empty output.
- **Fix:** One-off SQL: copy profile fields from INACTIVE → ACTIVE, then delete INACTIVE row.

---

## Tasks

Ordered to minimise rework: icon/asset copying first (pure file adds), then Python templates, then meeting_config, then Node data flow, then DB fix, then verification.

### Task 0: Copy April's icons + Ahmedabad photo into repo assets

**Files:**
- Create: `ppt-service/static/assets/icons/chapters_icon.png` (overwrite existing)
- Create: `ppt-service/static/assets/icons/members_icon.png`
- Create: `ppt-service/static/assets/icons/countries_icon.png`
- Create: `ppt-service/static/assets/icons/cities_icon.png`
- Create: `ppt-service/static/assets/icons/business_gray_icon.png`
- Create: `ppt-service/static/assets/icons/referrals_gray_icon.png`
- Create: `ppt-service/static/assets/icons/business_icon.png` (color)
- Create: `ppt-service/static/assets/icons/referrals_icon.png` (color)
- Create: `ppt-service/static/assets/ahmedabad_ed.jpg`
- Delete: `ppt-service/static/assets/icons/gears_icon.png`, `handshake_icon.png`, `money_icon.png`, `network_icon.png`, `people_icon.png`, `positive_icon.png`, `relationships_icon.png`, `trophy_icon.png`, `lightbulb_icon.png`, `globe_icon.png`, `checkbox_icon.png` (old set no longer referenced)

**Step 1: Re-extract April's media** (already at `$TEMP/april_media/ppt/media/` but commit-safe path needed)

```bash
cd "$(cygpath -u "$TEMP")" && ls april_media/ppt/media/
# Expect: image79.png image80.png image81.png image82.png image83.png image84.jpeg image85.jpeg image86.png image87.jpeg
```

**Step 2: Copy + rename into repo** (grayscale JPEGs converted to PNG via PIL for consistency)

```bash
SRC="$(cygpath -u "$TEMP")/april_media/ppt/media"
DST="/d/Projects/GoGreen/ppt-service/static/assets/icons"
cp "$SRC/image79.png" "$DST/chapters_icon.png"
cp "$SRC/image80.png" "$DST/members_icon.png"
cp "$SRC/image81.png" "$DST/countries_icon.png"
cp "$SRC/image82.png" "$DST/business_gray_icon.png"
cp "$SRC/image83.png" "$DST/referrals_gray_icon.png"
cp "$SRC/image86.png" "$DST/cities_icon.png"
# JPEGs: convert to PNG via PIL to match naming convention
python -c "from PIL import Image; Image.open(r'$SRC/image84.jpeg').save(r'$DST/referrals_icon.png', 'PNG')"
python -c "from PIL import Image; Image.open(r'$SRC/image85.jpeg').save(r'$DST/business_icon.png', 'PNG')"
# Ahmedabad ED portrait
cp "$SRC/image87.jpeg" "/d/Projects/GoGreen/ppt-service/static/assets/ahmedabad_ed.jpg"
```

**Step 3: Delete old irrelevant icons**

```bash
cd /d/Projects/GoGreen/ppt-service/static/assets/icons
rm -f gears_icon.png handshake_icon.png money_icon.png network_icon.png people_icon.png positive_icon.png relationships_icon.png trophy_icon.png lightbulb_icon.png globe_icon.png checkbox_icon.png
```

**Step 4: Verify**

```bash
ls -la /d/Projects/GoGreen/ppt-service/static/assets/icons/
# Expected files: business_gray_icon.png business_icon.png chapters_icon.png cities_icon.png countries_icon.png members_icon.png referrals_gray_icon.png referrals_icon.png
ls -la /d/Projects/GoGreen/ppt-service/static/assets/ahmedabad_ed.jpg
```

**Step 5: Commit**

```bash
git add ppt-service/static/assets/icons/ ppt-service/static/assets/ahmedabad_ed.jpg
git commit -m "assets(ppt): mirror April PPTX icon set + Ahmedabad ED portrait"
```

---

### Task 1: Simplify `build_stats_slide` icon lookup — explicit-only, no letter-circle fallback

**Files:**
- Modify: `ppt-service/templates_content.py` (lines 263-303 in `build_stats_slide`)

**Rationale:** With April's explicit icons shipped, every meeting_config stat row will supply an `icon` key. If a stat doesn't supply one, skip the icon rather than rendering an ugly letter circle.

**Step 1: Replace the icon block (lines 263-303) with**

```python
icon_name = stat.get('icon', '') or ''
icon_path = os.path.join(ICONS_DIR, f'{icon_name}_icon.png') if icon_name else ''
if icon_path and os.path.exists(icon_path):
    try:
        slide.shapes.add_picture(
            icon_path,
            left=int(pos['icon_left']), top=int(pos['icon_top']),
            width=int(pos['icon_size']), height=int(pos['icon_size']),
        )
    except Exception:
        pass
# If icon missing or not supplied: leave the space empty (no circle fallback).
```

**Step 2: Commit**

```bash
git add ppt-service/templates_content.py
git commit -m "refactor(ppt-stats): drop letter-circle fallback; explicit icon only"
```

---

### Task 2: Inset video slides

**Files:** `ppt-service/templates_content.py` (lines 89-98 in `build_video_slide`)

**Step 1: Replace**

```python
vid_left = Inches(0.5) if not title else Inches(2.0)
vid_top = Inches(0.3) if not title else Inches(1.35)
vid_w = Inches(12.333) if not title else Inches(9.333)
vid_h = Inches(6.0) if not title else Inches(5.0)
```

with

```python
if title:
    vid_left, vid_top, vid_w, vid_h = Inches(2.0), Inches(1.35), Inches(9.333), Inches(5.0)
else:
    vid_left, vid_top, vid_w, vid_h = Inches(1.17), Inches(1.30), Inches(11.0), Inches(5.0)
```

**Step 2: Commit**

```bash
git commit -m "fix(ppt-video): inset no-title videos (11x5 @ 1.17,1.30)"
```

---

### Task 3: Extend `build_big_value_slide` — auto-shrink font, accept both data shapes

**Files:** `ppt-service/templates_misc.py` (lines 296-339)

**Step 1: Replace value/label block (lines 308-337) with**

```python
# Accept either top-level {value, label} or {stats: [{value, label}, …]} shape
value = data.get('value', '')
label = data.get('label', '')
if not value and isinstance(data.get('stats'), list) and data['stats']:
    value = str(data['stats'][0].get('value', ''))
    label = str(data['stats'][0].get('label', ''))

if value:
    val_str = str(value)
    if len(val_str) <= 6:
        val_size = Pt(200)
    elif len(val_str) <= 10:
        val_size = Pt(140)
    else:
        val_size = Pt(100)
    val_box = slide.shapes.add_textbox(
        left=Inches(0.5), top=Inches(1.8),
        width=SLIDE_W - Inches(1.0), height=Inches(3.3),
    )
    tf = val_box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.text = val_str
    p.font.size = val_size
    p.font.color.rgb = BLACK
    p.font.bold = True
    p.alignment = PP_ALIGN.CENTER

if label:
    lbl_box = slide.shapes.add_textbox(
        left=Inches(1.0), top=Inches(5.2),
        width=SLIDE_W - Inches(2.0), height=Inches(0.9),
    )
    tf = lbl_box.text_frame
    p = tf.paragraphs[0]
    p.text = label
    p.font.size = Pt(36)
    p.font.color.rgb = RED
    p.font.bold = True
    p.alignment = PP_ALIGN.CENTER
```

Make sure `MSO_ANCHOR` is imported at the top of `templates_misc.py`.

**Step 2: Commit**

```bash
git commit -m "feat(ppt-big-value): auto-shrink 100-200pt font, accept stats[0] fallback"
```

---

### Task 4: Extend `build_single_person_slide` with optional company + category

**Files:** `ppt-service/templates_person.py` (lines 15-80 in `build_single_person_slide`)

**Step 1: After the existing `name_box` block (around line 79), append**

```python
# Optional company line (22pt, dark gray) at y=5.30"
company = data.get('company', '')
if company:
    co_box = slide.shapes.add_textbox(
        left=int(Inches(4.79)), top=int(Inches(5.30)),
        width=int(Inches(7.5)), height=Inches(0.6),
    )
    tf = co_box.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = company
    p.font.size = Pt(22)
    p.font.color.rgb = DARK_GRAY
    p.alignment = PP_ALIGN.LEFT

# Optional category line (18pt, gray italic) at y=5.95"
category = data.get('category', '')
if category:
    cat_box = slide.shapes.add_textbox(
        left=int(Inches(4.79)), top=int(Inches(5.95)),
        width=int(Inches(7.5)), height=Inches(0.5),
    )
    tf = cat_box.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = category
    p.font.size = Pt(18)
    p.font.color.rgb = GRAY
    p.font.italic = True
    p.alignment = PP_ALIGN.LEFT
```

**Step 2: Add `build_presenter_card_slide` wrapper**

```python
def build_presenter_card_slide(prs, data=None):
    """Feature Presentation / Launch Pad: photo LEFT, name/company/category RIGHT."""
    data = data or {}
    return build_single_person_slide(prs, {
        'title': data.get('title', 'Feature Presentation'),
        'title_color': data.get('title_color', ''),
        'italic_title': data.get('italic_title', ''),
        'name': data.get('name', ''),
        'subtitle': '',  # no role line — company/category take that space
        'company': data.get('company', ''),
        'category': data.get('category', ''),
        'photo': data.get('photo', ''),
    })
```

**Step 3: Register in TEMPLATE_MAP**

Modify `ppt-service/slide_templates.py` — add import and `'presenter_card': build_presenter_card_slide,` entry.

**Step 4: Commit**

```bash
git commit -m "feat(ppt-single-person): optional company+category; new presenter_card template"
```

---

### Task 5: Add `full_slide` mode to `build_image_slide`

**Files:** `ppt-service/templates_misc.py` (lines 473-533)

**Step 1: After line 480 `_add_bg(slide)`, add**

```python
full_slide = str(data.get('full_slide', '')).lower() in ('true', '1', 'yes')
if full_slide:
    image_path = data.get('image', '') or data.get('photo', '')
    if image_path and os.path.exists(image_path):
        max_w = Inches(7.0)
        max_h = Inches(7.0)
        src_aspect = _image_aspect(image_path) or 1.0
        if src_aspect >= 1:
            img_w = max_w
            img_h = int(max_w / src_aspect)
        else:
            img_h = max_h
            img_w = int(max_h * src_aspect)
        img_left = (SLIDE_W - img_w) / 2
        img_top = Inches(0.25) + (max_h - img_h) / 2
        slide.shapes.add_picture(
            image_path,
            left=int(img_left), top=int(img_top),
            width=int(img_w), height=int(img_h),
        )
    return slide
```

**Step 2: Commit**

```bash
git commit -m "feat(ppt-image): full_slide mode (7x7 centered, no title)"
```

---

### Task 6: Structured slot_list in `build_speaker_rotation_slide`

**Files:** `ppt-service/templates_misc.py` (lines 193-293)

**Step 1: Replace slot parsing (lines 219-229) with**

```python
slots_raw = data.get('slot_list') or data.get('slots') or ''
slots = []
if isinstance(slots_raw, list):
    for s in slots_raw[:4]:
        slots.append({
            'date': str(s.get('date', '')).strip(),
            'names': str(s.get('names', '')).strip(),
            'team_label': str(s.get('team_label', '')).strip(),
        })
else:
    for line in str(slots_raw).strip().split('\n'):
        line = line.strip()
        if ':' in line:
            d, n = line.split(':', 1)
            slots.append({'date': d.strip(), 'names': n.strip(), 'team_label': ''})
        elif line:
            slots.append({'date': '', 'names': line, 'team_label': ''})
```

**Step 2: After names block in render loop (after line 275), add**

```python
if slot.get('team_label'):
    team_box = slide.shapes.add_textbox(
        left=int(left), top=int(top + Inches(1.9)),
        width=int(box_w), height=int(Inches(0.4)),
    )
    tf = team_box.text_frame
    p = tf.paragraphs[0]
    p.text = slot['team_label']
    p.font.size = Pt(16)
    p.font.color.rgb = RED
    p.font.italic = True
    p.font.bold = True
    p.alignment = PP_ALIGN.CENTER
```

**Step 3: Commit**

```bash
git commit -m "feat(ppt-speaker-rotation): structured slot_list with team_label"
```

---

### Task 7: Enlarge Ahmedabad photo + wire default

**Files:** `ppt-service/templates_content.py` (lines 355-359 in `build_person_stats_slide`)

**Step 1: Replace photo sizing**

```python
photo_w = Inches(4.0)
photo_h = Inches(4.0)
photo_left = Inches(0.75)
photo_top = Inches(1.35)
```

**Step 2: Commit**

```bash
git commit -m "fix(ppt-region-stats): enlarge Ahmedabad photo to 4.0x4.0 pill"
```

---

### Task 8: Redistribute multi-person cards to use full width

**Files:** `ppt-service/templates_person.py` (lines 274-290 `_MULTI_PERSON_LAYOUT`)

**Principle:** Keep `pw`/`ph` (photo sizes) untouched. Change `row_xs` (start x) and `row_widths` to span ~0.5"–12.83" of the slide (12.33" usable). Increase `gap_x` so the widened row is filled by larger inter-card gaps (not larger photos).

**Step 1: Replace the `_MULTI_PERSON_LAYOUT` table with**

```python
# Redistributed Apr 2026: pull outer cards toward slide edges, widen gap_x
# so we use the full slide width (~12.33" after 0.5" side margin). Photo
# sizes (pw, ph) are unchanged — user prefers big gaps to big photos.
_MULTI_PERSON_LAYOUT = {
    # count  pw    ph    rows    row_widths          row_xs             row_ys          gap_x
    2:  dict(pw=3.03, ph=3.54, rows=[2],    row_widths=[12.33],       row_xs=[0.50],          row_ys=[1.66], gap_x=6.27),
    3:  dict(pw=2.20, ph=2.80, rows=[3],    row_widths=[12.33],       row_xs=[0.50],          row_ys=[2.03], gap_x=3.87),
    4:  dict(pw=1.70, ph=2.13, rows=[4],    row_widths=[12.33],       row_xs=[0.50],          row_ys=[2.36], gap_x=1.90),
    5:  dict(pw=1.43, ph=1.78, rows=[3, 2], row_widths=[12.33, 7.60], row_xs=[0.50, 2.86],    row_ys=[1.42, 3.90], gap_x=4.02),
    6:  dict(pw=1.43, ph=1.78, rows=[3, 3], row_widths=[12.33, 12.33], row_xs=[0.50, 0.50],  row_ys=[1.42, 3.90], gap_x=4.02),
    7:  dict(pw=1.40, ph=1.78, rows=[4, 3], row_widths=[12.33, 12.33], row_xs=[0.50, 0.50],  row_ys=[1.42, 3.90], gap_x=2.44),
    8:  dict(pw=1.22, ph=1.53, rows=[4, 4], row_widths=[12.33, 12.33], row_xs=[0.50, 0.50],  row_ys=[1.67, 3.90], gap_x=2.71),
    9:  dict(pw=1.20, ph=1.50, rows=[5, 4], row_widths=[12.33, 12.33], row_xs=[0.50, 0.50],  row_ys=[1.70, 3.90], gap_x=1.73),
    10: dict(pw=1.20, ph=1.50, rows=[5, 5], row_widths=[12.33, 12.33], row_xs=[0.50, 0.50],  row_ys=[1.70, 3.90], gap_x=1.73),
}
```

**Math check for count 6:** 3 cards × 1.43" = 4.29" photo; remaining 12.33 − 4.29 = 8.04" distributed across 2 gaps = 4.02" each gap. With `row_x=0.50`, cards land at x = 0.50, 0.50+1.43+4.02=5.95, 5.95+1.43+4.02=11.40. Right edge of last card = 11.40+1.43 = 12.83 ✓ (matches 0.50" right margin).

**Step 2: Update render loop to consume `gap_x` per-count**

In `_build_multi_person_rows` (around line 421), change:

```python
gap_x = 0.40  # inches, horizontal card gap
```

to

```python
gap_x = layout.get('gap_x', 0.40)
```

**Step 3: Update text widening guard** (lines 467-476). The current `text_extra=0.15` expansion was calibrated for `gap_x=0.40`. With `gap_x≥1.73`, text can grow as wide as `min(pw + 2*text_extra, gap_x - 0.2)` safely; optionally bump `text_extra` to `min(0.40, (gap_x - pw) / 2 - 0.10)`. For now leave `text_extra = 0.15`.

**Step 4: Generate test decks for counts 2-8, visually check**

```bash
# Deploy to staging (or local ppt-service container), then:
ssh bni@192.168.2.25 "docker exec bni-tlr-ppt-service-9 python3 -c '
import slide_templates as st
from pptx import Presentation
for n in range(2, 9):
    prs = Presentation(\"/app/static/assets/kronos_theme.pptx\")
    data = {\"title\": f\"Test {n} Members\", \"people\": [{\"name\": f\"Person {i+1}\", \"role\": \"Category\", \"photo\": \"\"} for i in range(n)]}
    st.TEMPLATE_MAP[\"multi_person\"](prs, data)
    prs.save(f\"/tmp/test_multi_{n}.pptx\")
'"
# scp the test files back, open locally, decide if gaps look good.
```

**Step 5: Commit**

```bash
git commit -m "fix(ppt-multi-person): redistribute cards to full width with wider gaps (photo sizes unchanged)"
```

---

### Task 9: Meeting config — template swaps + defaults

**Files:** `ppt-service/meeting_config.py`

Changes below are listed per-slide with line ranges for reference.

**Step 1: slide_21b (lines 319-329) → big_value**

```python
{
    "id": "slide_21b_5_consecutive_months",
    "order": 21.5,
    "label": "5 Consecutive Green Months",
    "section": "Clubs & Recognition",
    "template": "big_value",
    "fields": [
        {"key": "title", "label": "Title", "type": "text", "default": "5 Consecutive Months"},
        {"key": "value", "label": "Count", "type": "text", "default": "100"},
        {"key": "label", "label": "Label", "type": "text", "default": ""},
    ],
},
```

**Step 2: slide_28_global_stats (lines 418-428) — supply explicit `icon` per stat**

```python
{
    "id": "slide_28_global_stats",
    "order": 28,
    "label": "Global Stats - Last 12 Months",
    "section": "Stats & Education",
    "template": "stats",
    "fields": [
        {"key": "title", "label": "Title", "type": "text", "default": "Global Stats — Last 12 Months"},
        {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 5,
         "stat_fields": ["value", "label", "icon"],
         "defaults": [
             {"value": "11,718", "label": "Chapters", "icon": "chapters"},
             {"value": "76",     "label": "Countries", "icon": "countries"},
             {"value": "3,56,436", "label": "Members", "icon": "members"},
             {"value": "17.7 Million", "label": "Referrals", "icon": "referrals_gray"},
             {"value": "27 Billion",   "label": "Business",  "icon": "business_gray"},
         ]},
    ],
},
```

**Step 3: slide_29_india_stats (lines 430-440) — different icon variants**

```python
{
    "id": "slide_29_india_stats",
    "order": 29,
    "label": "India Stats - Last 12 Months",
    "section": "Stats & Education",
    "template": "stats",
    "fields": [
        {"key": "title", "label": "Title", "type": "text", "default": "India Stats — Last 12 Months"},
        {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 5,
         "stat_fields": ["value", "label", "icon"],
         "defaults": [
             {"value": "1,487",    "label": "Chapters", "icon": "chapters"},
             {"value": "142",      "label": "Cities",   "icon": "cities"},
             {"value": "72,364",   "label": "Indian Members", "icon": "members"},
             {"value": "3,83,305", "label": "Referrals",   "icon": "referrals"},
             {"value": "₹5,371 cr.", "label": "Business", "icon": "business"},
         ]},
    ],
},
```

**Step 4: slide_31_ahmedabad_stats (lines 454-465) — default photo**

Add to `fields`:

```python
{"key": "photo", "label": "Photo", "type": "photo", "default": "static/assets/ahmedabad_ed.jpg"},
```

Replacing the no-default entry on line 461. Ensure `default` is resolved against `ppt-service/` root by the upload-handler (verify the path resolver in `app.py` — it should accept relative paths under `static/`).

**Step 5: slide_53/54/55/56/57/58 (lines 778-848) → big_value**

For each slide, change:
- `"template": "stats"` → `"template": "big_value"`
- `fields` → `[{title, value, label}]` shape, keeping existing title default, blank value/label defaults (populated by data-driven.ts).

**Step 6: slide_61_speaker_rotation (lines 875-886) — structured slot_list**

Replace `slots` textarea field with:

```python
{"key": "slot_list", "label": "Rotation Slots (4 weeks)", "type": "slot_list", "count": 4,
 "slot_fields": ["date", "names", "team_label"]},
```

Keep `launchpad` text field.

**Step 7: slide_62, slide_62c (Feature Presentation 1/2) → presenter_card**

Replace each (lines 888-899, 912-921) with:

```python
{
    "id": "slide_62_feature_presentor_1",  # or 62c_…_2
    "order": 62,  # or 62.2
    "label": "Feature Presentation 1",  # or 2
    "section": "Speaker Rotation",
    "template": "presenter_card",
    "fields": [
        {"key": "title", "label": "Title", "type": "text", "default": "Feature Presentation"},
        {"key": "name", "label": "Presenter Name", "type": "text"},
        {"key": "company", "label": "Company", "type": "text"},
        {"key": "category", "label": "Category", "type": "text"},
        {"key": "photo", "label": "Photo", "type": "photo"},
    ],
},
```

**Step 8: slide_63_launchpad → presenter_card + black title**

```python
{
    "id": "slide_63_launchpad",
    "order": 63,
    "label": "Launch Pad",
    "section": "Speaker Rotation",
    "template": "presenter_card",
    "fields": [
        {"key": "title", "label": "Title", "type": "text", "default": "Launch Pad"},
        {"key": "title_color", "label": "", "type": "hidden", "default": "black"},
        {"key": "name", "label": "Presenter Name", "type": "text"},
        {"key": "company", "label": "Company", "type": "text"},
        {"key": "category", "label": "Category", "type": "text"},
        {"key": "photo", "label": "Photo", "type": "photo"},
    ],
},
```

**Step 9: slide_77_training_event_detail — add `full_slide=True`**

Add:

```python
{"key": "full_slide", "label": "", "type": "hidden", "default": "true"},
```

**Step 10: slide_83-87 → big_value** (lines 1254-1312)

Same shape change as Step 5 for each of slides 83, 84, 85, 86, 87.

**Step 11: Commit**

```bash
git add ppt-service/meeting_config.py
git commit -m "chore(ppt-config): big_value/presenter_card/full_slide/slot_list retargets + icon defaults"
```

---

### Task 10: Node.js rules-based data flow — big_value shape

**Files:** `src/lib/ppt/generators/rules-based.ts`

**Step 1: `buildConsecutiveGreenSlide` — do NOT emit slide_21b anymore**

Static 100 lives in meeting_config now. Drop the `slide_21b_5_consecutive_months` call at lines 314-318 from the file, OR keep the function but gate it to only emit `slide_21_green_smiley` (multi_person).

Simplest: replace lines 314-318 with nothing (delete the block). Keep lines 308-312 (green smiley).

**Step 2: Weekly totals + slide_58 emitters (lines 163-231, 213-231)**

Replace the `stats: [{ value, label }]` shape with `{title, value, label}`:

```typescript
// slide_58 (replace lines 164-172)
if (palmsRows.length > 0) {
    const totalReferrals = palmsRows.reduce((sum, r) => sum + r.referralsGiven, 0);
    slides["slide_58_referral_last_month"] = {
        title: "Referral Passed Last Month",
        value: String(totalReferrals),
        label: `${palmsRows.length} Active Members`,
    };
}

// slides 83-86 (replace lines 213-231)
if (latest.length > 0) {
    const total121 = latest.reduce((s, r) => s + r.oneToOnes, 0);
    const totalRef = latest.reduce((s, r) => s + r.referralsGiven, 0);
    const totalTyfcb = latest.reduce((s, r) => s + Number(r.tyfcbValue), 0);
    const totalVis = latest.reduce((s, r) => s + r.visitorsInvited, 0);

    if (total121 > 0) {
        slides["slide_83_121_this_week"] = {
            title: "Total Number of 1-2-1 This Week",
            value: String(total121),
            label: "",
        };
    }
    if (totalRef > 0) {
        slides["slide_84_referrals_this_week"] = {
            title: "Total Number of Referrals This Week",
            value: String(totalRef),
            label: "",
        };
    }
    if (totalTyfcb > 0) {
        slides["slide_85_tyfcb_this_week"] = {
            title: "Total Number of TYFCB This Week",
            value: inr(totalTyfcb),
            label: "",
        };
    }
    slides["slide_86_visitors_this_week"] = {
        title: "Total Number of Visitors This Week",
        value: String(totalVis),
        label: "",
    };
}
```

**Step 3: Commit**

```bash
git commit -m "refactor(ppt-rules): big_value shape for 58/83-86; drop 21b (static 100 in config)"
```

---

### Task 11: Node.js data-driven flow — big_value shape for VP report slides

**Files:** `src/lib/ppt/generators/data-driven.ts` (lines 60-89)

**Step 1: Replace emitters**

```typescript
slides["slide_53_referral_stats"] = {
    title: "Total Referral Passed Till Date",
    value: totalRef.toFixed(0),
    label: "Referrals/Week",
};
slides["slide_54_tyfcb_stats"] = {
    title: "Total Business Done",
    value: totalTyfcb.toFixed(1),
    label: "TYFCB Ratio",
};
slides["slide_57_total_visitors"] = {
    title: "Total Visitors Till Date",
    value: String(totalVis),
    label: "Visitors",
};
slides["slide_87_membership_this_week"] = {
    title: "Membership Added This Week",
    value: String(total),
    label: `${greenCt} Green • ${totalSp} Sponsors`,
};
```

**Step 2: Commit**

```bash
git commit -m "refactor(ppt-data): big_value shape for slides 53/54/57/87"
```

---

### Task 12: Dr. Ronak one-off DB merge

**Files:** none (SQL only on prod)

**Step 1: Verify current state**

```bash
ssh bni@192.168.2.25 'docker exec bni-tlr-db-1 psql -U bni_user -d bni_tlr -c "SELECT m.id, m.\"firstName\", m.\"lastName\", m.status, p.\"memberPhotoUrl\", p.\"companyName\", p.\"bniCategory\" FROM \"Member\" m LEFT JOIN \"MemberProfile\" p ON p.\"memberId\" = m.id WHERE m.\"firstName\" ILIKE '\''%ronak%'\'' ORDER BY m.status;"'
```

Expected: 1 ACTIVE row (empty profile) + 1 INACTIVE row (full profile).

**Step 2: Merge SQL (wrapped in transaction)**

Save to `scripts/one-off/2026-04-20-merge-ronak.sql`:

```sql
BEGIN;
-- Source (INACTIVE, has data)
\set src_id 'fc44fd81-842d-4af9-8c40-78c5f34a252f'
-- Target (ACTIVE, empty)
\set tgt_id '63b76177-a39c-4b16-83d8-f61d39ccd7ea'

-- 1. Copy Member-level fields if target is empty/TBD
UPDATE "Member"
SET company = (SELECT company FROM "Member" WHERE id = :'src_id'),
    category = (SELECT category FROM "Member" WHERE id = :'src_id')
WHERE id = :'tgt_id' AND (company = 'TBD' OR company IS NULL);

-- 2. Move or upsert MemberProfile row
-- Delete any empty profile on the target first (so the re-point can take effect)
DELETE FROM "MemberProfile" WHERE "memberId" = :'tgt_id';
-- Re-point the source profile to the target
UPDATE "MemberProfile" SET "memberId" = :'tgt_id' WHERE "memberId" = :'src_id';

-- 3. Re-point monthly scores / activity rows / any other FK owned by Member
-- Inspect schema for any *MemberId column; at minimum:
UPDATE "MonthlyScore"     SET "memberId" = :'tgt_id' WHERE "memberId" = :'src_id';
UPDATE "RawActivityData"  SET "memberId" = :'tgt_id' WHERE "memberId" = :'src_id';

-- 4. Delete the source row
DELETE FROM "Member" WHERE id = :'src_id';

-- Verify
SELECT m.id, m.status, m.company, p."memberPhotoUrl", p."companyName"
FROM "Member" m
LEFT JOIN "MemberProfile" p ON p."memberId" = m.id
WHERE m."firstName" = 'Dr. Ronak';

-- Uncomment when verified:
-- COMMIT;
ROLLBACK;  -- ← default: ROLLBACK until user approves
```

**Step 3: Dry-run first**

```bash
ssh bni@192.168.2.25 'docker cp - bni-tlr-db-1:/tmp/merge.sql < scripts/one-off/2026-04-20-merge-ronak.sql && docker exec bni-tlr-db-1 psql -U bni_user -d bni_tlr -f /tmp/merge.sql'
```

Review output. If the SELECT at the end shows the merged ACTIVE row with photo + company + category, flip `ROLLBACK` → `COMMIT` and re-run.

**Step 4: Regenerate PPT, verify Dr. Ronak appears in multi_person grids with photo + company**

**Step 5: Commit the SQL file for audit (no DB change from commit)**

```bash
git add scripts/one-off/2026-04-20-merge-ronak.sql
git commit -m "chore(db): one-off SQL to merge duplicate Dr. Ronak Patel (committed after prod apply)"
```

---

### Task 13: End-to-end verification on prod

**Step 1: Deploy**

```bash
ssh bni@192.168.2.25 "cd ~/bni-tlr && git pull && docker compose -f docker-compose.yml -f docker-compose.traefik.yml up -d --build app ppt-service"
```

**Step 2: Regenerate + extract + diff**

```bash
ssh bni@192.168.2.25 'docker compose -f /home/bni/bni-tlr/docker-compose.yml -f /home/bni/bni-tlr/docker-compose.traefik.yml exec -T app node -e "const fs=require(\"fs\");fetch(\"http://app:3000/api/ppt/auto-generate\",{method:\"POST\",headers:{\"Content-Type\":\"application/json\"},body:JSON.stringify({chapterId:\"612ceca3-d861-473f-981e-45e24f249c9b\"})}).then(r=>r.arrayBuffer()).then(b=>fs.writeFileSync(\"/tmp/out.zip\",Buffer.from(b)))"'
ssh bni@192.168.2.25 'cd /tmp && rm -rf prod-ppt-new && mkdir prod-ppt-new && cd prod-ppt-new && unzip -o -q /tmp/out.zip main.pptx && unzip -o -q main.pptx "ppt/slides/*.xml" -d extracted && tar czf /tmp/prod-slides-new.tar.gz -C extracted ppt/slides/'
scp bni@192.168.2.25:/tmp/prod-slides-new.tar.gz /tmp/ && rm -rf /tmp/prod_slides_new && mkdir -p /tmp/prod_slides_new && tar xzf /tmp/prod-slides-new.tar.gz -C /tmp/prod_slides_new
```

**Step 3: Automated regression checks**

```bash
# No ellipse letter-circles left (the symptom we fixed)
grep -rlE '<a:prstGeom prst="ellipse"/>.{0,200}<a:t>[A-Z]</a:t>' /tmp/prod_slides_new/ppt/slides/ | head

# Consecutive months shows "100"
grep -H "<a:t>100</a:t>" /tmp/prod_slides_new/ppt/slides/*.xml | head

# Video slides inset at expected geometry
python /d/Projects/GoGreen/scripts/pptx-hyperlink-poc/_analyze_shapes.py slide33.xml  # no-title video placeholder
# Expect off=(1.17, 1.30) ext=(11.00, 5.00)

# Global stats no longer has gray ovals with letters
python /d/Projects/GoGreen/scripts/pptx-hyperlink-poc/_analyze_shapes.py slide35.xml | grep -i 'ellipse\|oval'
# Expect: NO matches

# Dr. Ronak renders with company
grep -l "Dr. Ronak" /tmp/prod_slides_new/ppt/slides/*.xml | head
# Then check one of those for the company line
```

**Step 4: Visual smoke-test in PowerPoint**

Open the regenerated deck. Flip through these 20+ slides:
- 5 Consecutive Months (shows "100")
- Global Stats (5 real icons, no ovals)
- India Stats (5 real icons including India map)
- Ahmedabad Region Stats (ED portrait visible, pill-shaped)
- VP Report slides 53-58 (one huge number each)
- Speaker Rotation (date badges + names)
- Feature Presentation 1 + 2 (photo left, name/company/category right)
- Launch Pad (same layout, black title)
- Training Event Detail (big photo, no title)
- Weekly totals 83-87 (one huge number each)
- Video slides (11×5 inset, bars visible top and bottom)
- Multi-person slides for 2/3/6/8 members (cards spread across full width)

**Step 5: If all green, done. If regressions found, file follow-up tasks in this plan.**

---

## Summary of Touched Files

| File | Tasks |
|------|-------|
| `ppt-service/static/assets/icons/*.png` | 0 |
| `ppt-service/static/assets/ahmedabad_ed.jpg` | 0 |
| `ppt-service/templates_content.py` | 1, 2, 7 |
| `ppt-service/templates_misc.py` | 3, 5, 6 |
| `ppt-service/templates_person.py` | 4, 8 |
| `ppt-service/slide_templates.py` | 4 |
| `ppt-service/meeting_config.py` | 9 |
| `src/lib/ppt/generators/rules-based.ts` | 10 |
| `src/lib/ppt/generators/data-driven.ts` | 11 |
| `scripts/one-off/2026-04-20-merge-ronak.sql` | 12 |

13 tasks, each independently committable. Task 0 + Task 9 are the largest; all others ≤ 50 LOC.

---

## Execution Handoff

Two options:

**1. Subagent-Driven (this session)** — I dispatch a fresh subagent per task, review between tasks, fast iteration.

**2. Parallel Session (separate)** — open a new session with `superpowers:executing-plans` and batch execution with checkpoints.

Which approach?
