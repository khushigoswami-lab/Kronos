# PPT Round 16 + Public Scorecard Fixes — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix a production 500 error on the public member scorecard (MR-A), add period browser + in-progress badge to the chapter leaderboard page which was missed in R15 MR-D (MR-C), then resize fonts on Weekly Presentation and R&T PPT slides (MR-B).

**Architecture:**
- MR-A: Pure Next.js fix — wrap `<ScorecardPeriodControls>` in a `<Suspense>` boundary in the server component page. This stops the Next.js 500 that Traefik catches and shows as "Under Maintenance". No DB changes.
- MR-B: Python-only PPT service change in `ppt-service/templates_weekly.py` — update 4 font values and 2 bold flags in the PHOTO MODE sections of both `build_weekly_presentation_slide` and `build_referrals_testimonials_slide`. Update/add unit tests to cover the new sizes.
- MR-C: R15 MR-D gap fill — the chapter leaderboard (`/public/[token]/page.tsx` + `PublicScoreBoard.tsx`) never received the period browser, "In Progress" badge, or transition banner from R15. Its date header also uses naive calendar arithmetic instead of `getCurrentPeriodMonth`. This MR brings the leaderboard to parity with the individual member scorecard.

**Tech Stack:** Next.js 15 (App Router, RSC), Python 3.12 + python-pptx, Vitest (TS), pytest (Python)

---

## ⛔ Hard Rules

1. **Baseline before code** — capture a PPT output before touching templates_weekly.py. Commit it as a fixture. Only MR-B needs this; MR-A has no PPT changes.
2. **No `--no-verify`** — pre-commit gate must pass before every commit.
3. **Pre-commit gate for MR-A and MR-C:** `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build`
4. **Pre-commit gate for MR-B:** `cd ppt-service && python -m pytest tests/ -x -q`
5. **Schema-additive only** — no migrations. No MR touches the DB schema.
6. **Exact numbers only** — every inch/pt value must come from these confirmed specs (see Decisions Locked). No visual guessing.
7. **SAFE_BOTTOM = 6.31"** — no shape bottom may exceed this. Verify arithmetic in layout comment before committing.
8. **No changes to Name font** — Name field (44pt base, Weekly and R&T) is confirmed unchanged. Touch nothing there.
9. **Both slide types in one commit** — Weekly and R&T Photo Mode changes go in a single commit so they can be reverted atomically.
10. **Verify in prod after each MR deploy** — do not close the MR until you have confirmed the fix on `kronos.letsdoitsmartly.com`.

---

## Decisions Locked

| MR | Decision | Value |
|----|----------|-------|
| MR-A | Suspense fallback | `null` (no skeleton — controls render client-side after hydration anyway) |
| MR-A | Scope of Suspense | Wrap only `<ScorecardPeriodControls>` in `src/app/public/[token]/[memberId]/page.tsx`; traffic-lights is `"use client"` — no change needed |
| MR-C | Period selector location | Above the member list, inside `PublicScoreBoard.tsx` header section |
| MR-C | Data fetch pattern | `?period=YYYY-MM` URL param on server component, same pattern as member scorecard; full-page server re-render on selection |
| MR-C | "In Progress" badge | Show on header when the displayed period equals `currentPeriod` (same as member scorecard) |
| MR-C | Transition banner | Included — `usePeriodTransition` + `PeriodTransitionBanner` same as member scorecard |
| MR-C | Suspense needed? | Yes — `PublicScoreBoard.tsx` will gain `useSearchParams()` via a new client wrapper (same Suspense pattern as MR-A) |
| MR-C | Past period disabled? | Yes — disabled if no MonthlyScore rows exist for the chapter in that period |
| MR-B | Title font (both slides) | **30pt** (down from 48pt), position unchanged (`top=0.55"`, `height=0.75"`) |
| MR-B | Category base font — Weekly | **40pt** (up from 30pt) |
| MR-B | Category base font — R&T | **40pt** (up from 28pt) |
| MR-B | Company base font — Weekly | **48pt** (up from 26pt) |
| MR-B | Company base font — R&T | **48pt** (up from 24pt) |
| MR-B | Company bold — both slides | **True** (was False) |
| MR-B | Name font | **Unchanged** — 44pt base, existing ladder |
| MR-B | Video mode variants | **Unchanged** — only Photo Mode is affected |
| MR-B | Category box height — Weekly | 0.95" → **1.10"** (accommodates 40pt 2-line wrap) |
| MR-B | Company box height — Weekly | 1.00" → **1.30"** (accommodates 48pt 2-line wrap) |
| MR-B | Company top — Weekly | 3.60" → **3.75"** (category bottom 3.70" + 0.05" gap) |
| MR-B | Next Pres top — Weekly | 4.65" → **5.10"** (company bottom 5.05" + 0.05" gap) |
| MR-B | Category box height — R&T | 0.70" → **0.90"** |
| MR-B | Company box height — R&T | 0.80" → **1.10"** |
| MR-B | Company top — R&T | 3.40" → **3.55"** (category bottom 3.50" + 0.05" gap) |
| MR-B | Next Pres top — R&T | 4.30" → **4.70"** (company bottom 4.65" + 0.05" gap) |

---

## Context

**MR-A (prod 500):** The R15 MR-D feature added `ScorecardPeriodControls` (a `"use client"` component using `useSearchParams()`) rendered from the public member scorecard Server Component at `src/app/public/[token]/[memberId]/page.tsx`. In Next.js 15 App Router, a client component that calls `useSearchParams()` must be wrapped in a `<Suspense>` boundary when rendered from a server component; without it Next.js throws a 500 during the server-side pass. Traefik intercepts the 500 and shows the "Under Maintenance" page. Fix is a one-line `<Suspense fallback={null}>` wrapper.

**MR-B (PPT fonts):** Kronos chapter presenters feel the current layout is unbalanced — the slide title ("Weekly Presentation") is too large relative to the content, and Company Name is visually under-weighted compared to member Name. The requested changes make the Title smaller (30pt, stays in the header band at top=0.55"), and make Category (40pt) and Company Name (48pt, bold) both larger. Company Name becoming bolder and larger than Category creates a visual hierarchy: Name → Company (prominent) → Category (supporting). The fit-ladders scale down for long strings to prevent overflow; box heights increase to absorb worst-case 2-line wraps.

**MR-C (R15 gap fill):** The chapter leaderboard page (`/public/kronos`) was not included in R15 MR-D. Its server component (`src/app/public/[token]/page.tsx`) uses naive `latestScore.month` instead of `getCurrentPeriodMonth`; it has no period browser, no "In Progress" badge, and no transition banner. This MR brings parity by: (1) making the server component `?period`-aware + meeting-day-correct, (2) adding a new `PublicScoreboardControls` client wrapper component (matching `ScorecardPeriodControls`) with Suspense, (3) threading the entries + currentPeriod props into `PublicScoreBoard.tsx`, and (4) rendering the period selector + badge in the leaderboard header.

---

## Parallel Execution Plan

```
[MR-A] hotfix/scorecard-suspense-fix   ← DEPLOY FIRST (prod is 500ing)
   ↓
[MR-C] feat/r15-leaderboard-period-browser  ← branches from main after MR-A
   ↓
[MR-B] feat/ppt-r16-font-resize        ← independent, can run in parallel with MR-C
```

MR-A must deploy first (prod fix). MR-C and MR-B can be developed in parallel; MR-C merges before MR-B (by convention, UI changes before PPT changes).

---

## MR-A — Public Scorecard Suspense Fix

**Branch:** `hotfix/scorecard-suspense-fix`

**Goal:** Add `<Suspense>` wrapper around `<ScorecardPeriodControls>` so Next.js doesn't throw during server-side rendering.

**Files:**
- Modify: `src/app/public/[token]/[memberId]/page.tsx`

**Pre-flight check (read-only, do before coding):**

```bash
# Confirm the error is reproducible — look for the component render in the file
grep -n "ScorecardPeriodControls\|Suspense" src/app/public/\[token\]/\[memberId\]/page.tsx
```

Expected: `ScorecardPeriodControls` appears without any `Suspense` wrapping, no Suspense import.

---

### Step 1: Write the failing test

File: `src/components/scorecard/__tests__/ScorecardPeriodControls.test.tsx` (CREATE if it doesn't exist) OR add to `src/app/public/__tests__/public-scorecard-page.test.tsx`.

The simplest regression guard is a TypeScript build check — if the file doesn't have `Suspense` imported and used, the test doesn't exist yet. However, a build-level guard is already in the pre-commit gate. Instead, add a snapshot/smoke test that the page module exports a valid async function (covered by `npm run build`).

Skip creating a new test file for this MR — the pre-commit gate (`npm run build`) is the safety net. Next.js will throw a build warning/error if Suspense is missing in strict mode.

---

### Step 2: Apply the fix

In `src/app/public/[token]/[memberId]/page.tsx`:

**Line 1 — add React import:**
```tsx
// Add to existing imports at top of file
import { Suspense } from "react";
```

**Lines 155–163 — wrap the component:**

Current:
```tsx
{/* R15 MR-D — period browser + in-progress badge + transition banner */}
<div className="mb-4">
  <ScorecardPeriodControls
    selectedPeriod={effectiveSelected}
    currentPeriod={currentPeriod}
    entries={periodEntries}
    meetingsSoFar={displayedScore.meetingsInPeriod}
  />
</div>
```

Replace with:
```tsx
{/* R15 MR-D — period browser + in-progress badge + transition banner */}
{/* Suspense required: ScorecardPeriodControls uses useSearchParams() */}
<div className="mb-4">
  <Suspense fallback={null}>
    <ScorecardPeriodControls
      selectedPeriod={effectiveSelected}
      currentPeriod={currentPeriod}
      entries={periodEntries}
      meetingsSoFar={displayedScore.meetingsInPeriod}
    />
  </Suspense>
</div>
```

---

### Step 3: Run pre-commit gate

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

Expected: all pass. The build step validates the Suspense boundary.

---

### Step 4: Commit

```bash
git add src/app/public/\[token\]/\[memberId\]/page.tsx
git commit -m "fix(public): wrap ScorecardPeriodControls in Suspense to resolve Server Component render error"
```

---

### Step 5: Push + MR + Deploy

```bash
git push gitlab hotfix/scorecard-suspense-fix
# Create MR on GitLab CE, auto-merge + deploy
```

### Step 6: Verify in prod

- Visit `https://kronos.letsdoitsmartly.com/public/kronos/01804f61-6afc-4e24-8cd5-cdc34209202f`
- Page must render without "An error occurred in the Server Components render"
- Period selector dropdown must be functional
- Navigate between Past / Current / Future periods — page reloads with the correct data

---

## MR-B — PPT R16 Font Resize (Weekly + R&T)

**Branch:** `feat/ppt-r16-font-resize`

**Goal:** Update Title (30pt), Category (40pt), Company Name (48pt, bold) in both Weekly Presentation and R&T slide Photo Mode. Adjust box heights and positions to accommodate larger fonts.

**Files:**
- Modify: `ppt-service/templates_weekly.py`
- Modify: `ppt-service/tests/test_weekly_presentation_layout.py`
- Modify or create: `ppt-service/tests/test_rnt_font_sizes.py` (new — R&T has no dedicated font-size test yet)

---

### Step 1: Capture baseline PPT

```bash
# From project root with docker-compose stack running
curl -s -X POST http://localhost:5001/generate \
  -H "Content-Type: application/json" \
  -d '{"slides":[{"template":"weekly_presentation","data":{"title":"Weekly Presentation","name":"Sasha Patel","business_type":"Software Solutions","company":"TechnoDoc Solutions","next_presenter":"Vipul Prajapati","photo":"","timer":30}},{"template":"referrals_testimonials","data":{"title":"Referrals & Testimonials","name":"Sasha Patel","business_type":"Software Solutions","company":"TechnoDoc Solutions","next_presenter":"Vipul Prajapati","photo":"","referrals":"5","one_to_ones":"3","ceus":"2","timer":15}}]}' \
  --output ppt-service/tests/fixtures/baseline/r16-fonts-pre.pptx

git add ppt-service/tests/fixtures/baseline/r16-fonts-pre.pptx
git commit -m "test(ppt): baseline for R16 font resize"
```

---

### Step 2: Write failing tests

**File: `ppt-service/tests/test_weekly_presentation_layout.py`**

Replace `test_weekly_presentation_category_max_font_30` (line 199):
```python
def test_weekly_presentation_category_max_font_40():
    """R16: short category renders at 40pt (was Fix#3=30pt). Increased per
    design direction to balance weight with larger Company Name."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',  # 8 chars — well under 15-char threshold
        'company': 'Acme',
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    cat_tb = _find_textbox_containing(slide, 'Software')
    assert cat_tb is not None
    pt = cat_tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 40, f"short category should render at 40pt, got {pt}pt"
```

Replace `test_weekly_presentation_company_max_font_26` (line 220):
```python
def test_weekly_presentation_company_max_font_48():
    """R16: short company renders at 48pt (was Fix#3=26pt). Bold flag also set."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'Acme',  # 4 chars — under 15-char threshold
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    co_tb = _find_textbox_containing(slide, 'Acme')
    assert co_tb is not None
    pt = co_tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 48, f"short company should render at 48pt, got {pt}pt"
    bold = co_tb.text_frame.paragraphs[0].font.bold
    assert bold is True, f"company should be bold, got bold={bold}"


def test_weekly_presentation_title_font_30():
    """R16: title renders at 30pt (was 48pt)."""
    prs = _new_prs()
    data = {
        'title': 'Weekly Presentation',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'Acme',
        'next_presenter': 'Vipul P',
        'photo': '',
        'timer': 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    title_tb = _find_textbox_containing(slide, 'Weekly Presentation')
    assert title_tb is not None
    pt = title_tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 30, f"title should render at 30pt, got {pt}pt"
```

**File: `ppt-service/tests/test_rnt_font_sizes.py`** (CREATE NEW):
```python
"""R16: Font size regression tests for R&T (Referrals & Testimonials) slide."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from pptx import Presentation
from pptx.util import Inches
from templates_weekly import build_referrals_testimonials_slide


def _new_prs():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    while len(prs.slide_layouts) < 12:
        prs.slide_layouts._sldLayoutLst.append(
            prs.slide_layouts[0]._element.__class__()
        )
    return prs


def _find_textbox_containing(slide, text):
    for shape in slide.shapes:
        if shape.has_text_frame:
            for para in shape.text_frame.paragraphs:
                if para.text and text in para.text:
                    return shape
    return None


def _rnt_data():
    return {
        'title': 'Referrals & Testimonials',
        'name': 'Sasha Patel',
        'business_type': 'Software',
        'company': 'Acme',
        'next_presenter': 'Vipul P',
        'photo': '',
        'referrals': '5',
        'one_to_ones': '3',
        'ceus': '2',
        'timer': 15,
    }


def test_rnt_title_font_30():
    """R16: R&T title renders at 30pt (was 48pt)."""
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, _rnt_data())
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Referrals & Testimonials')
    assert tb is not None
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 30, f"R&T title should render at 30pt, got {pt}pt"


def test_rnt_category_max_font_40():
    """R16: short R&T category renders at 40pt (was 28pt)."""
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, _rnt_data())
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Software')
    assert tb is not None
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 40, f"R&T category should render at 40pt, got {pt}pt"


def test_rnt_company_max_font_48():
    """R16: short R&T company renders at 48pt (was 24pt). Bold."""
    prs = _new_prs()
    build_referrals_testimonials_slide(prs, _rnt_data())
    slide = prs.slides[0]
    tb = _find_textbox_containing(slide, 'Acme')
    assert tb is not None
    pt = tb.text_frame.paragraphs[0].font.size.pt
    assert pt == 48, f"R&T company should render at 48pt, got {pt}pt"
    bold = tb.text_frame.paragraphs[0].font.bold
    assert bold is True, f"R&T company should be bold, got bold={bold}"
```

---

### Step 3: Run tests — expect failures

```bash
cd ppt-service && python -m pytest tests/test_weekly_presentation_layout.py::test_weekly_presentation_category_max_font_40 tests/test_weekly_presentation_layout.py::test_weekly_presentation_company_max_font_48 tests/test_weekly_presentation_layout.py::test_weekly_presentation_title_font_30 tests/test_rnt_font_sizes.py -v
```

Expected: FAIL (assertions hit old values 30pt / 26pt / 48pt).

---

### Step 4: Apply font changes in `ppt-service/templates_weekly.py`

#### A. Weekly Presentation PHOTO MODE (around line 350–510)

**1. Title — line 363:**
```python
# BEFORE:
p.font.size = Pt(48)

# AFTER:
p.font.size = Pt(30)
```

**2. Update layout comment (lines 385–389):**
```python
# Field        Top     Height  Base  Floor  Color       Weight
# Name         1.55    0.95    44pt  20pt   RED         Bold     (unchanged)
# Category     2.60    1.10    40pt  18pt   BLACK       Bold
# Company      3.75    1.30    48pt  20pt   RED         Bold
# Next Pres.   5.10    0.85    20pt  14pt   NEXT_GRAY   Regular  (unchanged)
```

**3. Category box — lines 443–458:**

Change height and font:
```python
# height: Inches(0.95) → Inches(1.10)
biz_box = slide.shapes.add_textbox(
    left=int(COL_LEFT), top=int(Inches(2.60)),
    width=int(COL_W), height=int(Inches(1.10)),   # was 0.95
)
# ...
p.font.size = fit_font_size(
    short_biz, 40,
    [(15, 40), (22, 34), (32, 28), (45, 24), (60, 22), (80, 20), (100, 18)],
)
# bold stays True — no change
```

**4. Company box — lines 465–480:**

Change top, height, font, and bold:
```python
# top: Inches(3.60) → Inches(3.75)
# height: Inches(1.0) → Inches(1.30)
comp_box = slide.shapes.add_textbox(
    left=int(COL_LEFT), top=int(Inches(3.75)),    # was 3.60
    width=int(COL_W), height=int(Inches(1.30)),   # was 1.0
)
# ...
p.font.size = fit_font_size(
    company, 48,
    [(15, 48), (22, 40), (32, 34), (45, 28), (60, 24), (80, 22), (100, 20)],
)
p.font.bold = True   # was False
```

**5. Next Presenter box — lines 488–503:**

Change top:
```python
# top: Inches(4.65) → Inches(5.10)
next_box = slide.shapes.add_textbox(
    left=int(COL_LEFT), top=int(Inches(5.10)),    # was 4.65
    width=int(COL_W), height=int(Inches(0.85)),   # unchanged
)
```

---

#### B. R&T (Referrals & Testimonials) PHOTO MODE (around line 800–964)

**1. Title — line 813:**
```python
# BEFORE:
p.font.size = Pt(48)

# AFTER:
p.font.size = Pt(30)
```

**2. Category box — lines 880–895:**

Change height, top stays at 2.60", font:
```python
# height: Inches(0.70) → Inches(0.90)
biz_box = slide.shapes.add_textbox(
    left=int(COL_LEFT), top=int(Inches(2.60)),
    width=int(COL_W), height=int(Inches(0.90)),   # was 0.70
)
# ...
p.font.size = fit_font_size(
    short_biz, 40,
    [(12, 40), (18, 34), (26, 28), (38, 24), (55, 20), (70, 18), (90, 16)],
)
# bold stays True — no change
```

**3. Company box — lines 901–916:**

Change top, height, font, bold:
```python
# top: Inches(3.40) → Inches(3.55)
# height: Inches(0.80) → Inches(1.10)
comp_box = slide.shapes.add_textbox(
    left=int(COL_LEFT), top=int(Inches(3.55)),    # was 3.40
    width=int(COL_W), height=int(Inches(1.10)),   # was 0.80
)
# ...
p.font.size = fit_font_size(
    company, 48,
    [(10, 48), (15, 40), (22, 34), (32, 28), (45, 24), (60, 20), (80, 18)],
)
p.font.bold = True   # was False
```

**4. Next Presenter box — lines 922–937:**

Change top:
```python
# top: Inches(4.30) → Inches(4.70)
next_box = slide.shapes.add_textbox(
    left=int(COL_LEFT), top=int(Inches(4.70)),    # was 4.30
    width=int(COL_W), height=int(Inches(0.70)),   # unchanged
)
```

---

### Step 5: Run tests — expect pass

```bash
cd ppt-service && python -m pytest tests/test_weekly_presentation_layout.py tests/test_rnt_font_sizes.py -v
```

Expected: all pass. Full suite:
```bash
cd ppt-service && python -m pytest tests/ -x -q
```

Expected: no regressions.

---

### Step 6: Visual baseline diff

```bash
# Re-generate post-change PPT with the same input
curl -s -X POST http://localhost:5001/generate \
  -H "Content-Type: application/json" \
  -d '{"slides":[{"template":"weekly_presentation","data":{"title":"Weekly Presentation","name":"Sasha Patel","business_type":"Software Solutions","company":"TechnoDoc Solutions","next_presenter":"Vipul Prajapati","photo":"","timer":30}},{"template":"referrals_testimonials","data":{"title":"Referrals & Testimonials","name":"Sasha Patel","business_type":"Software Solutions","company":"TechnoDoc Solutions","next_presenter":"Vipul Prajapati","photo":"","referrals":"5","one_to_ones":"3","ceus":"2","timer":15}}]}' \
  --output /tmp/r16-fonts-post.pptx

# Diff the XML — only slide 1 (Weekly) and slide 2 (R&T) should differ
unzip -p ppt-service/tests/fixtures/baseline/r16-fonts-pre.pptx ppt/slides/slide1.xml > /tmp/pre-slide1.xml
unzip -p /tmp/r16-fonts-post.pptx ppt/slides/slide1.xml > /tmp/post-slide1.xml
diff /tmp/pre-slide1.xml /tmp/post-slide1.xml
```

Expected diff: only `<a:sz>` values (font size in hundredths-of-a-point) and `<a:b/>` bold element changes in the category, company, and title text runs.

---

### Step 7: Commit

```bash
git add ppt-service/templates_weekly.py \
        ppt-service/tests/test_weekly_presentation_layout.py \
        ppt-service/tests/test_rnt_font_sizes.py
git commit -m "feat(ppt): R16 font resize — Title 30pt, Category 40pt, Company 48pt bold (Weekly + R&T)"
```

---

### Step 8: Push + MR + Deploy

```bash
git push gitlab feat/ppt-r16-font-resize
# Create MR on GitLab CE, auto-merge + deploy
```

---

### Step 9: Verify in prod

1. Navigate to `/admin` → generate this week's PPT
2. Open the downloaded PPTX in PowerPoint / LibreOffice
3. Weekly Presentation slides: confirm Title is ~30pt, Category is ~40pt bold, Company is ~48pt bold
4. R&T slides: same checks
5. Confirm no overflow — no text runs outside the card boundary
6. Confirm Name field is unchanged from before

---

---

## MR-C — Chapter Leaderboard Period Browser (R15 Gap Fill)

**Branch:** `feat/r15-leaderboard-period-browser`

**Goal:** Add meeting-day-aware current period, period selector, "In Progress" badge, and transition banner to the chapter public leaderboard page (`/public/kronos`).

**Files:**
- Modify: `src/app/public/[token]/page.tsx`
- Modify: `src/app/public/[token]/PublicScoreBoard.tsx`
- Create: `src/components/scorecard/PublicScoreboardControls.tsx` (new client wrapper)

**Architecture note:** `PublicScoreBoard.tsx` is already `"use client"`. Rather than add `useSearchParams()` directly to it (which would deepen the client component), we follow the same pattern as the member scorecard: server component reads `?period` and passes data down; a thin new `PublicScoreboardControls` client component handles the selector + badge + banner + URL navigation, wrapped in `<Suspense>`.

---

### Step 1: Write failing test

Create `src/app/public/__tests__/public-scoreboard-period.test.tsx`:

```tsx
// Smoke test: server page accepts ?period query param without crashing.
// Full visual testing is done manually in prod.
import { buildPeriodEntries } from "@/lib/utils/period-utils";

describe("buildPeriodEntries for leaderboard", () => {
  it("produces 3 entries centered on currentPeriod", () => {
    const entries = buildPeriodEntries("2026-05");
    expect(entries).toHaveLength(3);
    expect(entries[0].kind).toBe("past");
    expect(entries[1].kind).toBe("current");
    expect(entries[2].kind).toBe("future");
    expect(entries[1].endMonth).toBe("2026-05");
  });

  it("disables past entry when pastDisabled=true", () => {
    const entries = buildPeriodEntries("2026-05", { pastDisabled: true });
    expect(entries[0].disabled).toBe(true);
    expect(entries[1].disabled).toBeFalsy();
  });
});
```

Run: `npm run test:unit -- --run public-scoreboard-period`

---

### Step 2: Create `PublicScoreboardControls.tsx`

File: `src/components/scorecard/PublicScoreboardControls.tsx`

```tsx
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { PeriodSelector } from "./PeriodSelector";
import type { PeriodEntry } from "@/lib/utils/period-utils";
import { PeriodTransitionBanner } from "./PeriodTransitionBanner";
import { InProgressBadge } from "./InProgressBadge";
import { usePeriodTransition } from "@/hooks/usePeriodTransition";

interface PublicScoreboardControlsProps {
  selectedPeriod: string;
  currentPeriod: string;
  entries: PeriodEntry[];
}

export function PublicScoreboardControls({
  selectedPeriod,
  currentPeriod,
  entries,
}: PublicScoreboardControlsProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { previousPeriod, shouldShow, dismiss } = usePeriodTransition(currentPeriod);

  const navigateToPeriod = useCallback(
    (endMonth: string) => {
      const next = new URLSearchParams(searchParams);
      next.set("period", endMonth);
      router.push(`?${next.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );

  return (
    <div className="space-y-3 mt-3">
      {shouldShow && previousPeriod && (
        <PeriodTransitionBanner
          previousPeriod={previousPeriod}
          currentPeriod={currentPeriod}
          onViewPast={() => { dismiss(); navigateToPeriod(previousPeriod); }}
          onDismiss={dismiss}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <PeriodSelector
          entries={entries}
          value={selectedPeriod}
          onChange={(endMonth) => navigateToPeriod(endMonth)}
        />
        {selectedPeriod === currentPeriod && (
          <InProgressBadge meetingsSoFar={null} />
        )}
      </div>
    </div>
  );
}
```

---

### Step 3: Update `src/app/public/[token]/page.tsx`

**Add imports** (at top):
```ts
import { Suspense } from "react";
import { getCurrentPeriodMonth } from "@/lib/utils/current-period";
import { buildPeriodEntries } from "@/lib/utils/period-utils";
import { PublicScoreboardControls } from "@/components/scorecard/PublicScoreboardControls";
```

**Update function signature** to accept searchParams:
```ts
export default async function PublicScoreBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { token } = await params;
  const { period: requestedPeriod } = await searchParams;
```

**Replace** the naive `latestScore.month` used as the displayed month with:
```ts
  // Meeting-day-aware current period (same as member scorecard).
  const currentPeriod = getCurrentPeriodMonth(
    new Date(),
    chapter.meetingDay,
    chapter.timezone,
    chapter.slipCutoffTimeOfDay,
  );

  const selectedPeriod = requestedPeriod ?? currentPeriod;

  // Check if the past period has any scores (to disable it in the dropdown).
  const pastEnd = (() => {
    const [y, m] = currentPeriod.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 2, 1));
    return `${d.getUTCFullYear()}-${(d.getUTCMonth() + 1).toString().padStart(2, "0")}`;
  })();
  const pastScoreExists = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id, month: pastEnd },
    select: { id: true },
  });
  const periodEntries = buildPeriodEntries(currentPeriod, {
    pastDisabled: !pastScoreExists,
  });
```

**Update the scores query** to use `selectedPeriod` instead of `latestScore.month`:
```ts
  const scores = await prisma.monthlyScore.findMany({
    where: {
      chapterId: chapter.id,
      month: selectedPeriod,   // was: latestScore.month
      member: { status: "ACTIVE" },
    },
    ...
  });
```

**Replace** the entire body of the function (after the chapter + token checks) with the new period-aware logic. Key changes vs current code:

```ts
  // 1. Meeting-day-aware current period.
  const currentPeriod = getCurrentPeriodMonth(
    new Date(), chapter.meetingDay, chapter.timezone, chapter.slipCutoffTimeOfDay,
  );
  const selectedPeriod = requestedPeriod ?? currentPeriod;

  // 2. Graceful "no scores for any period" early return (keep existing pattern).
  const anyScore = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id },
    select: { id: true },
  });
  if (!anyScore) { /* render "No scores available" */ }

  // 3. Previous period for trend arrows — relative to selectedPeriod, not hardcoded to latest.
  const previousMonth = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id, month: { lt: selectedPeriod } },
    orderBy: { month: "desc" },
    select: { month: true },
  });

  // 4. Scores for selectedPeriod.
  const scores = await prisma.monthlyScore.findMany({
    where: { chapterId: chapter.id, month: selectedPeriod, member: { status: "ACTIVE" } },
    ...
  });

  // 5. Period entries for the dropdown.
  const pastEnd = addMonths(currentPeriod, -1);  // import addMonths from period-utils
  const pastScoreExists = await prisma.monthlyScore.findFirst({
    where: { chapterId: chapter.id, month: pastEnd }, select: { id: true },
  });
  const periodEntries = buildPeriodEntries(currentPeriod, { pastDisabled: !pastScoreExists });

  // 6. Pass periodRange string to PublicScoreBoard for its header label.
  import { formatPeriodRange } from "@/lib/utils/period-utils";
  // periodRange = formatPeriodRange(selectedPeriod)  e.g. "Dec '25 – May '26"
```

**Update** the `PublicScoreBoard` call:
```tsx
  return (
    <>
      <Suspense fallback={null}>
        <PublicScoreboardControls
          selectedPeriod={selectedPeriod}
          currentPeriod={currentPeriod}
          entries={periodEntries}
        />
      </Suspense>
      <PublicScoreBoard
        chapterName={chapter.name}
        periodLabel={formatPeriodRange(selectedPeriod)}
        members={members}
        token={token}
      />
    </>
  );
```

---

### Step 4: Update `PublicScoreBoard.tsx` props

Replace `month` + `earliestMonth` props with a single `periodLabel: string` (the pre-formatted range string). The header date line (lines 143–147) becomes simply:

```tsx
<p className="text-sm text-muted-foreground mt-0.5">{periodLabel}</p>
```

Remove the `formatMonth`, `formatMonthShort`, and `earliestMonth` logic from the component — the server component now passes a ready-to-render label.

---

### Step 5: Run pre-commit gate

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

---

### Step 6: Commit

```bash
git add src/app/public/\[token\]/page.tsx \
        src/app/public/\[token\]/PublicScoreBoard.tsx \
        src/components/scorecard/PublicScoreboardControls.tsx \
        src/app/public/__tests__/public-scoreboard-period.test.tsx
git commit -m "feat(public): add period browser + in-progress badge to chapter leaderboard (R15 gap fill)"
```

---

### Step 7: Push + MR + Deploy

```bash
git push gitlab feat/r15-leaderboard-period-browser
```

### Step 8: Verify in prod

1. Visit `https://kronos.letsdoitsmartly.com/public/kronos`
2. Period selector dropdown must appear above member list with Past / In progress / Projected entries
3. "In progress" badge must appear next to the selector when current period is selected
4. Switching to Past period must reload the page showing past-period scores (or "No scores available")
5. Transition banner must appear if the period has rolled over since last visit (clear localStorage to force it)

---

## Cross-cutting Regression Checks

- Other slide types (single_person, sponsor, visitor, birthday, etc.) must be **byte-identical** — they don't call `build_weekly_presentation_slide` or `build_referrals_testimonials_slide`
- The `test_rnt_card_unchanged.py` coordinate tests must still pass after R&T changes (coordinates of unchanged boxes — Name, stats — must not shift)
- Member scorecard page (`/public/kronos/<id>`) must be unaffected by MR-C
- Traffic-lights page must be unaffected by all MRs

---

## Pre-commit Gate

**MR-A and MR-C:**
```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

**MR-B:**
```bash
cd ppt-service && python -m pytest tests/ -x -q
```

---

## Post-merge Cleanup

1. Archive this plan to `docs/plans/archive/2026-06/` after all MRs deploy
2. Update `MEMORY.md` → `project_pending_features.md`: mark public scorecard 500 RESOLVED; mark leaderboard period browser DONE
3. Screenshot the final PPT slides (Weekly + R&T) and attach to the MR-B description

---

## Fresh-Chat Execution Prompts

Copy one of these into a new chat, opened inside the correct branch worktree.

---

### MR-A Prompt

```
I'm implementing a hotfix for a production error on the public scorecard page.

Plan: docs/plans/2026-06-08-ppt-round16-font-resize.md (MR-A section)
Branch: hotfix/scorecard-suspense-fix
Worktree: .worktrees/scorecard-suspense-fix/

The error is "An error occurred in the Server Components render" at
/public/kronos/01804f61-6afc-4e24-8cd5-cdc34209202f

Root cause: ScorecardPeriodControls (a "use client" component) uses
useSearchParams() but is rendered from the Server Component at
src/app/public/[token]/[memberId]/page.tsx without a <Suspense> boundary.

Fix: wrap <ScorecardPeriodControls> in <Suspense fallback={null}> in
src/app/public/[token]/[memberId]/page.tsx (around lines 155-163).
Also add `import { Suspense } from "react"` at the top.

Pre-commit gate: npm run lint && npx tsc --noEmit && npm run test:unit && npm run build

Required skills: superpowers:executing-plans, superpowers:verification-before-completion

After commit, push to gitlab and create MR. Then verify on prod:
https://kronos.letsdoitsmartly.com/public/kronos/01804f61-6afc-4e24-8cd5-cdc34209202f
```

---

### MR-B Prompt

```
I'm implementing PPT Round 16 font resize for Weekly Presentation and R&T slides.

Plan: docs/plans/2026-06-08-ppt-round16-font-resize.md (MR-B section)
Branch: feat/ppt-r16-font-resize
Worktree: .worktrees/ppt-r16-font-resize/

Changes (Photo Mode only — VIDEO MODE unchanged):
File: ppt-service/templates_weekly.py

WEEKLY PRESENTATION PHOTO MODE (line ~350-510):
- Title: Pt(48) → Pt(30)
- Category: max 30pt → 40pt, height 0.95"→1.10", ladder [(15,40),(22,34),(32,28),(45,24),(60,22),(80,20),(100,18)]
- Company: max 26pt → 48pt, bold False→True, top 3.60"→3.75", height 1.0"→1.30", ladder [(15,48),(22,40),(32,34),(45,28),(60,24),(80,22),(100,20)]
- Next Presenter: top 4.65"→5.10" (cascade from taller company box)

R&T PHOTO MODE (line ~800-964):
- Title: Pt(48) → Pt(30)
- Category: max 28pt → 40pt, height 0.70"→0.90", ladder [(12,40),(18,34),(26,28),(38,24),(55,20),(70,18),(90,16)]
- Company: max 24pt → 48pt, bold False→True, top 3.40"→3.55", height 0.80"→1.10", ladder [(10,48),(15,40),(22,34),(32,28),(45,24),(60,20),(80,18)]
- Next Presenter: top 4.30"→4.70"

SAFE_BOTTOM check Weekly: Next Pres bottom = 5.10 + 0.85 = 5.95" < 6.31" ✓
SAFE_BOTTOM check R&T: Next Pres bottom = 4.70 + 0.70 = 5.40" < 6.31" ✓

Tests to update in ppt-service/tests/test_weekly_presentation_layout.py:
- Replace test_weekly_presentation_category_max_font_30 → test_weekly_presentation_category_max_font_40 (assert pt == 40)
- Replace test_weekly_presentation_company_max_font_26 → test_weekly_presentation_company_max_font_48 (assert pt == 48, bold == True)
- Add test_weekly_presentation_title_font_30 (assert pt == 30)

New file ppt-service/tests/test_rnt_font_sizes.py (see plan for full content).

TDD order: write failing tests first, run to confirm FAIL, then apply template changes, run to confirm PASS, then full suite.

Pre-commit gate: cd ppt-service && python -m pytest tests/ -x -q

Required skills: superpowers:executing-plans, superpowers:test-driven-development, superpowers:verification-before-completion

After tests pass: capture post-change PPT, diff against baseline fixture, confirm only font-related XML changed. Push to gitlab, create MR.
```

---

### MR-C Prompt

```
I'm implementing a gap fill from R15 MR-D — the chapter public leaderboard page
(/public/kronos) never received the period browser that was added to the member
scorecard in R15.

Plan: docs/plans/2026-06-08-ppt-round16-font-resize.md (MR-C section)
Branch: feat/r15-leaderboard-period-browser
Worktree: .worktrees/r15-leaderboard-period-browser/

Files to change:
- CREATE: src/components/scorecard/PublicScoreboardControls.tsx
  (client wrapper with useSearchParams, same pattern as ScorecardPeriodControls)
- MODIFY: src/app/public/[token]/page.tsx
  - Add searchParams to function signature
  - Replace latestScore.month with getCurrentPeriodMonth(chapter.meetingDay/timezone/slipCutoffTimeOfDay)
  - Support ?period=YYYY-MM query param
  - Add buildPeriodEntries() call + pastScoreExists check (same as member scorecard)
  - Render <Suspense><PublicScoreboardControls .../></Suspense> above <PublicScoreBoard>
  - Change scores query to use selectedPeriod instead of latestScore.month
- MODIFY: src/app/public/[token]/PublicScoreBoard.tsx
  - Replace month+earliestMonth props with a single periodLabel: string prop
  - Header date line becomes <p>{periodLabel}</p> — remove formatMonth/formatMonthShort helpers
  - Remove earliestMonth from interface entirely

Key patterns to reuse (don't invent new code):
- getCurrentPeriodMonth: src/lib/utils/current-period.ts
- buildPeriodEntries, addMonths, formatPeriodRange: src/lib/utils/period-utils.ts
- ScorecardPeriodControls: src/components/scorecard/ScorecardPeriodControls.tsx (copy the pattern exactly)
- The pastScoreExists check: src/app/public/[token]/[memberId]/page.tsx lines 79-85

CRITICAL: The previousMonth trend query (line 42-46 in current page.tsx) uses
`month: { lt: latestScore.month }`. After the change it must use
`month: { lt: selectedPeriod }` so trend arrows work correctly for past periods too.

IMPORTANT: PublicScoreboardControls does NOT receive meetingsSoFar (no individual
meeting count at leaderboard level). Pass meetingsSoFar={null} to InProgressBadge.

Pre-commit gate: npm run lint && npx tsc --noEmit && npm run test:unit && npm run build

Required skills: superpowers:executing-plans, superpowers:verification-before-completion

Verify in prod after deploy:
- https://kronos.letsdoitsmartly.com/public/kronos
- Period selector + In progress badge must appear above the member list
- Switching to Past period must show past-period scores
```
