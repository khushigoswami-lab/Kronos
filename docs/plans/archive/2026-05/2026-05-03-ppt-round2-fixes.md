# PPT Round-2 Fixes — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task.
>
> **Context bundle**: [.claude/plans/i-want-to-create-kind-fog.md](file:///C:/Users/Administrator/.claude/plans/i-want-to-create-kind-fog.md) — required reading list, intake template, cross-cutting trap files. The architecture / file-path reference is in [docs/plans/2026-04-27-ppt-pages-overhaul.md](docs/plans/2026-04-27-ppt-pages-overhaul.md) (the Reference sections — skip the C1–C13 task list which has shipped).

**Goal:** Six surgical fixes to the PPT pipeline (3 Python template tweaks, 1 role config change, 1 subtitle rule change, 1 video pipeline fix), shipped as 2 MRs with TDD + prod verification.

**Architecture:** Two worktrees, both branched off `gitlab/main` (NOT off the current `docs/monitoring-phase-a` branch). M1 ships 5 small/medium fixes together; M2 isolates the more involved video pipeline change. Each task TDD-first; each MR runs the full pre-commit gate before push.

**Tech Stack:** Next.js 16 + React 19 (UI for C2) · Prisma 5 + Postgres (DB migration for C1) · Python Flask + python-pptx 1.0.2 (templates for C3/C4/C6) · Vitest (Node tests) · pytest (Python tests) · ffmpeg (video transcode in C2).

---

## MR clusters

| MR | Branch | Worktree | Changes | Effort |
|---|---|---|---|---|
| M1 | `feat/ppt-round2-fixes` | `.worktrees/ppt-round2-fixes/` | C1 + C3 + C4 + C5 + C6 | ~4–6 h |
| M2 | `fix/video-upload-async-and-preview` | `.worktrees/video-upload-async/` | C2 | ~2–4 h |

Both off `gitlab/main`. Both follow [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md) pre-commit gate. Both deploy via GitLab CE pipeline auto-deploy.

---

# MR M1 — Five PPT/designation fixes

## Task 1 (C1): President role displayMode → MEMBER_NAME

**Files:**
- Modify: [src/lib/seedRoleDefaults.ts](src/lib/seedRoleDefaults.ts) line 20 (change `displayMode: "ROLE_TITLE"` → `"MEMBER_NAME"` for the President role)
- Create: `prisma/migrations/20260503_president_member_name_only/migration.sql` (idempotent UPDATE for all chapters)
- Test: `tests/unit/seed-role-defaults-president.test.mjs`

**Step 1: Write failing test**

```javascript
import { describe, it, expect } from "vitest";
import { seedDefaultRoleDefinitions } from "../../src/lib/seedRoleDefaults";

describe("President role defaults", () => {
  it("uses MEMBER_NAME displayMode (no role title, no business info)", () => {
    const seeds = seedDefaultRoleDefinitions();
    const president = seeds.find((r) => r.slug === "president");
    expect(president).toBeDefined();
    expect(president.displayMode).toBe("MEMBER_NAME");
    // Should still map to all 13 President Announcement slides
    expect(president.slideMappings.length).toBe(13);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm run test:unit -- seed-role-defaults-president`
Expected: FAIL — current displayMode is `"ROLE_TITLE"`

**Step 3: Update seed**

In [src/lib/seedRoleDefaults.ts](src/lib/seedRoleDefaults.ts) line 20, change:
```diff
-  { name: "President", slug: "president", allowMultiple: false, frequency: "TENURE", displayMode: "ROLE_TITLE",
+  { name: "President", slug: "president", allowMultiple: false, frequency: "TENURE", displayMode: "MEMBER_NAME",
```

**Step 4: Run test to verify it passes**

Run: `npm run test:unit -- seed-role-defaults-president`
Expected: PASS

**Step 5: Write the migration**

Create `prisma/migrations/20260503_president_member_name_only/migration.sql`:
```sql
-- C1 — President Announcement slides should render name + photo only.
-- Switch the President role's displayMode for ALL existing chapters.
-- Idempotent: re-running is a no-op.
UPDATE "RoleDefinition"
SET "displayMode" = 'MEMBER_NAME'::"SlideDisplayMode"
WHERE slug = 'president'
  AND "displayMode" <> 'MEMBER_NAME';
```

**Step 6: Verify migration locally**

```bash
docker compose up -d db
npx prisma migrate deploy
psql "$DATABASE_URL" -c "SELECT name, slug, \"displayMode\" FROM \"RoleDefinition\" WHERE slug='president';"
```
Expected: every President row shows `MEMBER_NAME`.

**Step 7: Commit**

```bash
git add src/lib/seedRoleDefaults.ts tests/unit/seed-role-defaults-president.test.mjs prisma/migrations/20260503_president_member_name_only/
git commit -m "feat(ppt): President Announcement slides — name + photo only (C1)"
```

---

## Task 2 (C3): Drop "(N Active Members)" subtitle on Referrals stat

**Files:**
- Modify: [src/lib/ppt/generators/rules-based.ts](src/lib/ppt/generators/rules-based.ts) line 192
- Test: `tests/unit/rules-based-referral-label.test.mjs`

**Step 1: Write failing test**

```javascript
import { describe, it, expect } from "vitest";
import { buildRulesBasedSlides } from "../../src/lib/ppt/generators/rules-based";

describe("slide_58_referral_last_month label", () => {
  it("does not include active member count subtitle", () => {
    const palmsRows = [
      { memberId: "m1", referralsGiven: 50 },
      { memberId: "m2", referralsGiven: 102 },
    ];
    const slides = buildRulesBasedSlides({ palmsRows });
    const referral = slides["slide_58_referral_last_month"];
    expect(referral.value).toBe("152");
    expect(referral.label ?? "").toBe("");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm run test:unit -- rules-based-referral-label`
Expected: FAIL — current label is `"2 Active Members"`

**Step 3: Edit the generator**

In [src/lib/ppt/generators/rules-based.ts:192](src/lib/ppt/generators/rules-based.ts#L192):
```diff
   slides["slide_58_referral_last_month"] = {
     title: "Referral Passed Last Month",
     value: String(totalReferrals),
-    label: `${palmsRows.length} Active Members`,
   };
```
(Drop the line entirely — `build_big_value_slide()` handles missing label gracefully.)

**Step 4: Run test to verify it passes**

Run: `npm run test:unit -- rules-based-referral-label`
Expected: PASS

**Step 5: Commit**

```bash
git add src/lib/ppt/generators/rules-based.ts tests/unit/rules-based-referral-label.test.mjs
git commit -m "fix(ppt): drop active-member-count subtitle from Referrals slide (C3)"
```

---

## Task 3 (C4): "Total Business Done" stays on a single line

**Files:**
- Modify: [ppt-service/templates_misc.py](ppt-service/templates_misc.py) `build_big_value_slide()` lines ~410–421
- Test: `ppt-service/tests/test_big_value_single_line.py`

**Note for user**: the value `Rs. 5,17,51,08,294/-` is user-entered via `/slide-manager` for `slide_54_tyfcb_stats`. After this fix lands, edit the value via slide-manager to remove the `Rs. ` prefix and `/-` suffix → final display: `5,17,51,08,294` on one line.

**Root cause**: `tf.word_wrap = True` at line 421 + 72pt floor for >14-char strings = wrap onto 2 lines.

**Step 1: Write failing test**

```python
# ppt-service/tests/test_big_value_single_line.py
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from pptx import Presentation
from templates_misc import build_big_value_slide

THEME = os.path.join(os.path.dirname(__file__), '..', 'static', 'assets', 'kronos_theme.pptx')

def test_long_value_stays_single_line():
    """Indian-style 14-digit numbers should render on one line."""
    prs = Presentation(THEME)
    slide = build_big_value_slide(prs, {
        'title': 'Total Business Done',
        'value': '5,17,51,08,294',
    })
    # Find the value textbox (the one with the big number, not the title)
    val_boxes = [s for s in slide.shapes if s.has_text_frame and '5,17' in s.text_frame.text]
    assert len(val_boxes) == 1
    tf = val_boxes[0].text_frame
    # Word wrap MUST be off so long values don't break onto 2 lines.
    assert tf.word_wrap is False, "word_wrap should be False to keep value on one line"
    # Should be exactly one paragraph with one run (no implicit linebreaks).
    assert len(tf.paragraphs) == 1
```

**Step 2: Run test to verify it fails**

```bash
cd ppt-service && python -m pytest tests/test_big_value_single_line.py -v
```
Expected: FAIL — `word_wrap is True`

**Step 3: Edit the template**

In [ppt-service/templates_misc.py](ppt-service/templates_misc.py) `build_big_value_slide()` (find `tf.word_wrap = True` near line 421):
```diff
         tf = val_box.text_frame
-        tf.word_wrap = True
+        tf.word_wrap = False  # C4: keep long Indian-style numbers on a single line
         tf.vertical_anchor = MSO_ANCHOR.MIDDLE
```

Also tighten the >14-char tier (still around line 410) so 18+ char values fit horizontally:
```diff
         if len(val_str) <= 6:
             val_size = Pt(200)
         elif len(val_str) <= 10:
             val_size = Pt(140)
         elif len(val_str) <= 14:
             val_size = Pt(100)
+        elif len(val_str) <= 18:
+            val_size = Pt(80)
         else:
-            val_size = Pt(72)
+            val_size = Pt(60)  # C4: shrink further so 20+ chars fit horizontally
```

**Step 4: Run test to verify it passes**

```bash
cd ppt-service && python -m pytest tests/test_big_value_single_line.py -v
```
Expected: PASS

**Step 5: Commit**

```bash
git add ppt-service/templates_misc.py ppt-service/tests/test_big_value_single_line.py
git commit -m "fix(ppt): big_value slide stays on a single line, shrinks for long values (C4)"
```

---

## Task 4 (C5): Blank designation title → blank subtitle (no fallback)

**Files:**
- Modify: [src/lib/ppt/resolve-role-subtitle.mjs](src/lib/ppt/resolve-role-subtitle.mjs) lines 16–19
- Modify: [tests/unit/resolve-role-subtitle.test.mjs](tests/unit/resolve-role-subtitle.test.mjs) — update existing case + add new

**Current code** (`src/lib/ppt/resolve-role-subtitle.mjs`):
```javascript
export function resolveRoleSubtitle(roleName, subRoleTitle) {
  const trimmed = (subRoleTitle ?? "").trim();
  return trimmed.length > 0 ? trimmed : roleName;
}
```

**Desired**: when `subRoleTitle` is blank/whitespace, return `""` (not `roleName`).

**Step 1: Update tests to reflect new behavior**

In [tests/unit/resolve-role-subtitle.test.mjs](tests/unit/resolve-role-subtitle.test.mjs), find the cases that assert blank → roleName fallback and flip them:
```javascript
it("blank subRoleTitle returns empty string (does NOT fall back to role name)", () => {
  expect(resolveRoleSubtitle("Mentor", "")).toBe("");
  expect(resolveRoleSubtitle("Mentor", "   ")).toBe("");
  expect(resolveRoleSubtitle("Mentor", null)).toBe("");
  expect(resolveRoleSubtitle("Mentor", undefined)).toBe("");
});

it("non-empty subRoleTitle is used verbatim (trimmed)", () => {
  expect(resolveRoleSubtitle("Mentor", "Senior Mentor")).toBe("Senior Mentor");
  expect(resolveRoleSubtitle("Mentor", "  Senior Mentor  ")).toBe("Senior Mentor");
});
```

**Step 2: Run test to verify it fails**

Run: `npm run test:unit -- resolve-role-subtitle`
Expected: FAIL — current code returns `roleName` when blank

**Step 3: Update the function**

In [src/lib/ppt/resolve-role-subtitle.mjs](src/lib/ppt/resolve-role-subtitle.mjs):
```javascript
/**
 * Resolve the per-member subtitle for a ROLE_TITLE-mode slide.
 *
 * C5 (2026-05-03): blank subRoleTitle now returns "" — no fallback to
 * role name. Roles like "Visitor Host Team" or "Mentor" want each member
 * card to show only the member's name + photo when no sub-role title
 * is set on the assignment.
 */
export function resolveRoleSubtitle(roleName, subRoleTitle) {
  const trimmed = (subRoleTitle ?? "").trim();
  return trimmed;
}
```

**Step 4: Run test to verify it passes**

Run: `npm run test:unit -- resolve-role-subtitle`
Expected: PASS

**Step 5: Verify no other test breaks**

Run: `npm run test:unit`
Expected: ALL PASS. If anything fails, it's because that test relied on the old fallback — investigate before changing.

**Step 6: Commit**

```bash
git add src/lib/ppt/resolve-role-subtitle.mjs tests/unit/resolve-role-subtitle.test.mjs
git commit -m "fix(ppt): blank designation title renders as blank subtitle, no role-name fallback (C5)"
```

---

## Task 5 (C6): Positive Quote auto-cascade line animation (1.5s per line)

**Files:**
- Modify: [ppt-service/templates_content.py](ppt-service/templates_content.py) `build_quote_slide()` lines 537–633 (add animation XML after the loop at lines 619–630)
- Create: `ppt-service/tests/test_quote_animation.py`

**Approach**: After all paragraphs are added to the textbox, inject a `<p:timing>` element into the slide's XML with a sequence containing one "appear" effect per paragraph, each delayed 1500ms after the previous.

**Step 1: Write failing test**

```python
# ppt-service/tests/test_quote_animation.py
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from pptx import Presentation
from templates_content import build_quote_slide
from lxml import etree

THEME = os.path.join(os.path.dirname(__file__), '..', 'static', 'assets', 'kronos_theme.pptx')
P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"

def test_quote_has_per_paragraph_animation():
    """Multi-line quote should have one timing entry per line, cascading 1.5s apart."""
    prs = Presentation(THEME)
    quote = "Line one\nLine two\nLine three"
    slide = build_quote_slide(prs, {'title': 'Positive Quote', 'content': quote})
    # Slide root XML should contain a <p:timing> element
    timing_elements = slide._element.findall(f".//{{{P_NS}}}timing")
    assert len(timing_elements) == 1, "expected exactly one <p:timing> element"
    # Each line should have its own appear effect — count <p:par> nodes inside the sequence
    seq_pars = timing_elements[0].findall(f".//{{{P_NS}}}par")
    # Outer wrappers + per-paragraph wrappers — at least 3 inner <p:par> for 3 lines
    inner = [p for p in seq_pars if p.find(f".//{{{P_NS}}}cTn[@nodeType='clickEffect']") is not None
             or p.find(f".//{{{P_NS}}}cTn[@nodeType='afterEffect']") is not None]
    assert len(inner) >= 3, f"expected ≥3 per-line effects, found {len(inner)}"

def test_single_line_quote_has_no_animation():
    """One-line quote needs no animation."""
    prs = Presentation(THEME)
    slide = build_quote_slide(prs, {'title': 'Positive Quote', 'content': 'Just one line'})
    timing_elements = slide._element.findall(f".//{{{P_NS}}}timing")
    # Either no timing OR a timing with no effects — both are acceptable
    if timing_elements:
        seq_pars = timing_elements[0].findall(f".//{{{P_NS}}}par")
        inner = [p for p in seq_pars if p.find(f".//{{{P_NS}}}cTn[@nodeType='afterEffect']") is not None]
        assert len(inner) == 0
```

**Step 2: Run test to verify it fails**

```bash
cd ppt-service && python -m pytest tests/test_quote_animation.py -v
```
Expected: FAIL — no `<p:timing>` element exists yet.

**Step 3: Add the animation helper**

At the top of `build_quote_slide()` (after the function-level docstring), add a helper either inline or as a module-level function. Append this block AFTER the `for idx, line in enumerate(lines):` loop (after line 630, before `return slide`):

```python
    # C6: cascade-by-paragraph "appear" animation, 1500ms between lines.
    # python-pptx has no animation API, so we inject the <p:timing> XML
    # directly. Skip if there's only one line (no cascade needed).
    if len(lines) > 1:
        _add_cascade_animation(slide, txBox, num_paragraphs=len(lines), delay_ms=1500)

    return slide


def _add_cascade_animation(slide, shape, num_paragraphs, delay_ms=1500):
    """
    Inject a per-paragraph cascade-appear animation into the slide.

    Each paragraph appears `delay_ms` milliseconds after the previous one,
    starting with the first paragraph appearing on slide entry (0ms delay).
    """
    from lxml import etree
    P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"
    nsmap = {'p': P_NS}
    shape_id = shape.shape_id

    # Build the per-paragraph effect nodes
    effects_xml = []
    for i in range(num_paragraphs):
        delay = 0 if i == 0 else delay_ms
        node_type = "withEffect" if i > 0 else "afterEffect"
        effects_xml.append(f"""
        <p:par xmlns:p="{P_NS}">
          <p:cTn id="{10 + i*10}" presetID="1" presetClass="entr" presetSubtype="0"
                 fill="hold" grpId="0" nodeType="{node_type}">
            <p:stCondLst><p:cond delay="{delay}"/></p:stCondLst>
            <p:childTnLst>
              <p:set>
                <p:cBhvr>
                  <p:cTn id="{11 + i*10}" dur="1" fill="hold"/>
                  <p:tgtEl><p:spTgt spid="{shape_id}"><p:txEl><p:pRg st="{i}" end="{i}"/></p:txEl></p:spTgt></p:tgtEl>
                  <p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst>
                </p:cBhvr>
                <p:to><p:strVal val="visible"/></p:to>
              </p:set>
            </p:childTnLst>
          </p:cTn>
        </p:par>""")

    timing_xml = f"""
    <p:timing xmlns:p="{P_NS}">
      <p:tnLst>
        <p:par>
          <p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">
            <p:childTnLst>
              <p:seq concurrent="1" nextAc="seek">
                <p:cTn id="2" dur="indefinite" nodeType="mainSeq">
                  <p:childTnLst>
                    {''.join(effects_xml)}
                  </p:childTnLst>
                </p:cTn>
                <p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>
                <p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst>
              </p:seq>
            </p:childTnLst>
          </p:cTn>
        </p:par>
      </p:tnLst>
    </p:timing>"""

    # Parse and append to slide root
    timing_el = etree.fromstring(timing_xml.strip())
    slide._element.append(timing_el)
```

(Make sure `from lxml import etree` is imported at the top of the file if not already — `python-pptx` uses lxml internally, so it's already a transitive dep.)

**Step 4: Run test to verify it passes**

```bash
cd ppt-service && python -m pytest tests/test_quote_animation.py -v
```
Expected: PASS

**Step 5: Manual verification — open in PowerPoint**

```bash
cd ppt-service && python -c "
from pptx import Presentation
from templates_content import build_quote_slide
prs = Presentation('static/assets/kronos_theme.pptx')
build_quote_slide(prs, {'title': 'Positive Quote', 'content': 'Be the change you wish to see in the world.\n— Mahatma Gandhi'})
prs.save('/tmp/quote_test.pptx')
print('saved /tmp/quote_test.pptx')
"
```

Open the file in PowerPoint → press F5 (slideshow) → confirm line 1 appears immediately, line 2 fades in 1.5s later. Screenshot the animation timeline tab as proof.

**Step 6: Commit**

```bash
git add ppt-service/templates_content.py ppt-service/tests/test_quote_animation.py
git commit -m "feat(ppt): Positive Quote auto-cascade line animation, 1.5s per line (C6)"
```

---

## M1 pre-push gate

```bash
cd .worktrees/ppt-round2-fixes
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
cd ppt-service && python -m pytest tests/ -v && cd ..
```

All four must pass. If any fail, fix before push.

## M1 push + MR

```bash
git push -u gitlab feat/ppt-round2-fixes
glab mr create --source-branch feat/ppt-round2-fixes --target-branch main \
  --title "feat(ppt): round-2 fixes — President name-only, blank subtitle, big_value single-line, quote animation, drop referral subtitle" \
  --description "Closes C1+C3+C4+C5+C6. See docs/plans/2026-05-03-ppt-round2-fixes.md."
```

Watch deploy: `glab ci view` → wait for green → `ssh bni@192.168.2.25 'docker compose ps'` → all healthy.

---

# MR M2 — C2: video upload async + preview fix

## Task 6 (C2): Make /transcode-video async + fix help text

**Files:**
- Modify: [src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts](src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts) lines ~94–113 (drop `await` on transcode call; fire-and-forget)
- Modify: [ppt-service/app.py](ppt-service/app.py) `POST /transcode-video` route — return immediately, run ffmpeg in a daemon thread
- Modify: [src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx](src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx) line 13 — fix `HELP_TEXT` "200 MB" → "600 MB"
- Test: `tests/unit/upload-route-fire-and-forget.test.ts` (Node) + manual prod verification

**Strategy**:
1. **Node side**: In the upload route, change `await fetch(.../transcode-video)` to a non-awaited fire-and-forget — return upload success immediately with the original file URL.
2. **Python side**: In `POST /transcode-video`, spawn `subprocess.Popen(...)` in a daemon thread, return `202 Accepted` immediately. The atomic `os.replace()` already guarantees the file URL stays valid throughout transcoding.
3. **UI side**: Update help text from "200 MB" to "600 MB".

**Why this fixes the broken player**: Today the upload route can time out at 300s on big videos, leaving the file in a partial-replaced state that browsers can't decode. Async transcode means the upload always returns quickly with a valid playable file; transcode happens later, and `os.replace()` swaps in the smaller version atomically without ever leaving a half-written file.

**Step 1: Write failing test (Node side)**

```typescript
// tests/unit/upload-route-fire-and-forget.test.ts
import { describe, it, expect, vi } from "vitest";

describe("video upload route — transcode is fire-and-forget", () => {
  it("returns success without waiting for transcode to finish", async () => {
    const transcodePromise = new Promise((r) => setTimeout(r, 5000)); // simulate 5s transcode
    const fetchSpy = vi.fn(() => transcodePromise);
    global.fetch = fetchSpy as any;

    const start = Date.now();
    // ... call the upload handler with a video file ...
    // assert response returned in <500ms (not 5000ms)
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(500);
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/transcode-video"),
      expect.anything()
    );
  });
});
```

(Adapt to the actual route handler signature — read [route.ts:94-113](src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts) and structure the test against the real export.)

**Step 2: Run test to verify it fails**

Run: `npm run test:unit -- upload-route-fire-and-forget`
Expected: FAIL — current code awaits

**Step 3: Modify upload route**

In [src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts](src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts) around lines 94–113:
```diff
   if (shouldTranscodeUpload(validation.category)) {
-    try {
-      const res = await fetch(`${PPT_SERVICE_URL}/transcode-video`, {
+    // C2: fire-and-forget. Transcode runs in the background on ppt-service;
+    // file URL stays valid throughout (atomic os.replace on the Python side).
+    fetch(`${PPT_SERVICE_URL}/transcode-video`, {
       method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify({ path: filePath }),
-      });
-      if (res.ok) {
-        const body = (await res.json()) as { transcoded?: boolean; new_size?: number };
-        if (body.transcoded && typeof body.new_size === "number") {
-          transcodedSize = body.new_size;
-        }
-      }
-    } catch (err) {
-      console.warn(`Transcode call failed for ${filePath}:`, err);
-    }
+    }).catch((err) => console.warn(`Transcode call failed for ${filePath}:`, err));
+    // transcodedSize stays null — UI doesn't need it for playback.
   }
```

**Step 4: Run test to verify it passes**

Run: `npm run test:unit -- upload-route-fire-and-forget`
Expected: PASS

**Step 5: Modify Python /transcode-video route**

In [ppt-service/app.py](ppt-service/app.py), find `@app.route('/transcode-video', methods=['POST'])` (around line 188). Wrap the existing ffmpeg subprocess.run call in a daemon thread and return 202 immediately:

```python
import threading

@app.route('/transcode-video', methods=['POST'])
def transcode_video():
    data = request.get_json() or {}
    abs_src = data.get('path', '')
    # ... keep existing path validation as-is ...

    def _do_transcode():
        # Move the existing subprocess.run + atomic replace logic here, unchanged.
        # Keep all existing logging.
        ...

    threading.Thread(target=_do_transcode, daemon=True).start()
    return jsonify({'status': 'transcoding', 'path': abs_src}), 202
```

(Keep the existing `tmp_out → os.replace(tmp_out, abs_src)` logic intact inside `_do_transcode` so the file URL stays valid.)

**Step 6: Test the Python route**

```bash
cd ppt-service && python -m pytest tests/ -v -k transcode
```
If no existing test, write a quick smoke test that POSTs to `/transcode-video` and asserts 202 + immediate return.

**Step 7: Fix UI help text**

In [src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx](src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx) line 13:
```diff
-const HELP_TEXT = "MP4, WebM, MOV. Up to 200 MB.";
+const HELP_TEXT = "MP4, WebM, MOV. Up to 600 MB. Compression runs in the background after upload.";
```

**Step 8: Manual verification (after deploy)**

1. Open `/slide-manager` → "National Anthem" slide → upload a 50MB MP4 → confirm upload returns in <30s (not blocked by transcode).
2. Confirm the video preview plays in the edit panel immediately after upload.
3. Wait 2–5 minutes → re-open the slide → confirm video still plays AND file size decreased (compression completed in background).
4. Generate the deck via /ppt-builder → confirm the National Anthem video plays full-bleed in the deck.

**Step 9: Commit**

```bash
git add src/app/api/chapters/\[chapterId\]/slide-content/\[slideId\]/upload/route.ts \
        ppt-service/app.py \
        src/app/\(dashboard\)/slide-manager/fields/VideoUploadField.tsx \
        tests/unit/upload-route-fire-and-forget.test.ts
git commit -m "fix(video): async transcode (fire-and-forget) + 600MB help text + reliable preview (C2)"
```

---

## M2 pre-push gate

```bash
cd .worktrees/video-upload-async
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
cd ppt-service && python -m pytest tests/ -v && cd ..
```

## M2 push + MR

```bash
git push -u gitlab fix/video-upload-async-and-preview
glab mr create --source-branch fix/video-upload-async-and-preview --target-branch main \
  --title "fix(video): async transcode + 600MB help text + reliable preview (C2)" \
  --description "Closes C2. See docs/plans/2026-05-03-ppt-round2-fixes.md."
```

---

# Prod verification (after both MRs deployed)

For each change, run the verification step + take a screenshot. Save screenshots to `docs/plans/screenshots/2026-05-03-ppt-round2/<change-id>.png` and reference them in the merge comments.

| # | Verification | Evidence |
|---|---|---|
| C1 | Open `/designations` → assign 1+ members to "President" → click "Auto Generate" on `/ppt-builder` → download deck → screenshot a President Announcement slide showing only name + photo (no business/role text under the name) | screenshot |
| C2 | Open `/slide-manager` → upload a 50MB MP4 to "National Anthem" → confirm upload returns in <30s, preview plays immediately. Wait 3 min, re-open, confirm still plays + file is smaller in `du -sh public/uploads/slide-content/...` | screenshot of slide-manager preview + ssh ls -la output |
| C3 | Open generated deck → find "Referral Passed Last Month" slide → screenshot showing just the number, no "(N Active Members)" subtitle | screenshot |
| C4 | Edit `slide_54_tyfcb_stats` value via `/slide-manager` → set to `5,17,51,08,294` (no Rs./- — user action) → generate deck → screenshot showing single-line render | screenshot |
| C5 | Open `/designations` → assign a member to e.g. "Visitor Host Team" or "Mentor" with title field BLANK → save → generate deck → screenshot the slide showing member with no role text under the name | screenshot |
| C6 | Open generated deck in PowerPoint → press F5 on slide 92 → confirm lines appear one-by-one (1.5s apart) instead of all at once | screen recording / 3-frame screenshot sequence |

---

# Post-merge cleanup

1. Move this plan to `docs/plans/archive/2026-05/2026-05-03-ppt-round2-fixes.md` once both MRs are live in prod and verified.
2. Update memory per [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md):
   - `project_pending_features.md` — note round-2 shipped 2026-05-03
   - Any role configuration nuances worth remembering (e.g. "President is now MEMBER_NAME by default")
3. Confirm the master-layout team is aware that `resolveRoleSubtitle` semantics changed (C5) — they may need to mirror in MasterLayout's render path when that lands.
