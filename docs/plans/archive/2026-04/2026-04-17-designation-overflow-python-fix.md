# Designation Overflow — Python Side Fix

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** Python `/generate-full` endpoint renders all overflow chunks (`{slideId}__2`, `__3`, …) produced by Node's `distributeEvenly`, so Extended LT (29 members, max 8/slide) produces 4 slides of `[8, 7, 7, 7]` instead of just one 8-member slide.

**Architecture:** Single-file Python patch in `ppt-service/app.py`. No schema changes, no Node-side changes. Smoke-verify by POSTing to the live `/generate-full` on the dev server and counting Extended LT slides in the output.

**Tech Stack:** Python 3.12, Flask, python-pptx. No pytest is set up in `ppt-service/` — verification is manual (generate PPT, open, count slides).

**Branch:** `fix/ppt-designation-overflow-python` (off `main`). Standalone MR; independent of the rules-based refactor work.

**Scope hard limits:**
- Python-only change. Do NOT touch `src/lib/ppt/generators/designation.ts`, `distribute-evenly.*`, or the TS catalog.
- No new dependencies.
- Match the existing `__N` contract exactly: base key = `slide_17_extended_lt`, overflow keys = `slide_17_extended_lt__2`, `__3`, … as emitted by [designation.ts:89-101](src/lib/ppt/generators/designation.ts#L89-L101).

**Root cause (confirmed against prod DB + code):**
- Prod DB: role `Extended LT` has `maxPerSlide = 8`, 29 members assigned, mapped to `slide_17_extended_lt` (templateKey `grid`).
- Node correctly emits 4 keys via `distributeEvenly(29, 8) = [8, 7, 7, 7]`.
- [ppt-service/app.py:462-468](ppt-service/app.py#L462-L468) iterates `all_slides` from `meeting_config.py`. Only the base slide ID is in that list, so `slide_17_extended_lt__2/3/4` are silently ignored.

---

## Pre-flight

### Task 0: Branch + reproduce

**Step 1: Branch from main**

```bash
cd d:/Projects/GoGreen
git fetch origin && git checkout main && git pull
git checkout -b fix/ppt-designation-overflow-python
```

**Step 2: Confirm prod state (read-only)**

```bash
ssh bni@192.168.2.25 "cd /home/bni/bni-tlr && docker compose exec -T db psql -U bni_user -d bni_tlr -c \"SELECT rd.name, rd.\\\"maxPerSlide\\\", COUNT(cd.id) AS assigned FROM \\\"RoleDefinition\\\" rd LEFT JOIN \\\"ChapterDesignation\\\" cd ON cd.\\\"roleDefinitionId\\\"=rd.id WHERE rd.name='Extended LT' GROUP BY rd.id;\""
```
Expected: `Extended LT | 8 | 29` (or similar counts — just confirm `assigned > maxPerSlide`).

**Step 3: Capture "before" PPT**

Generate a PPT against local dev (which reads against prod-like state) and count Extended LT slides.

```bash
npm run dev &
sleep 10
curl -s -X POST http://localhost:3000/api/ppt/auto-generate -o /tmp/ppt-before-overflow-fix.pptx
ls -la /tmp/ppt-before-overflow-fix.pptx
```

Open in PowerPoint / LibreOffice; locate Extended LT slides; count them. Expected (current, buggy): **1 slide with 8 members**. Document for comparison.

Kill dev server.

---

## Task 1: Patch `app.py` to iterate `__N` overflow keys

**Files:**
- Modify: `ppt-service/app.py` (around line 462-547 — the `for slide_def in all_slides` loop inside `/generate-full`)

**Step 1: Add the overflow emission helper inline**

Currently (around [app.py:462-547](ppt-service/app.py#L462-L547)):

```python
slides_config = []
for slide_def in all_slides:
    slide_id = slide_def['id']

    # Skip disabled slides
    if isinstance(enabled, dict) and not enabled.get(slide_id, True):
        continue

    template = slide_def['template']
    data = slide_data.get(slide_id, {})
    # … processing …
    slides_config.append({'template': template, 'data': data})
```

Change to:

```python
import re

OVERFLOW_KEY_RE = re.compile(r'^(?P<base>.+)__(?P<idx>\d+)$')

def _collect_overflow_keys(slide_data, base_id):
    """Return sorted list of keys matching f'{base_id}__N' present in slide_data."""
    matches = []
    for key in slide_data.keys():
        m = OVERFLOW_KEY_RE.match(key)
        if m and m.group('base') == base_id:
            matches.append((int(m.group('idx')), key))
    matches.sort(key=lambda x: x[0])
    return [k for _, k in matches]

slides_config = []
for slide_def in all_slides:
    slide_id = slide_def['id']

    if isinstance(enabled, dict) and not enabled.get(slide_id, True):
        continue

    template = slide_def['template']

    # Render the base slide PLUS any overflow chunks emitted by Node
    # (designation.ts's distributeEvenly appends __2, __3, …).
    rendered_ids = [slide_id] + _collect_overflow_keys(slide_data, slide_id)
    for render_id in rendered_ids:
        data = slide_data.get(render_id, {})
        if not isinstance(data, dict):
            data = {}

        # … ALL existing processing (_cards handling, defaults, textarea conversions) …
        # Important: keep exactly the same downstream logic for each render_id.
```

Place the `import re` at the top of the file alongside other imports if not already present. Place `OVERFLOW_KEY_RE` and `_collect_overflow_keys` at module scope (near other helpers).

**IMPORTANT:** the existing `for slide_def in all_slides` body has two paths — the `_cards` branch and the default branch — both of which end with `slides_config.append(...)`. Both branches must be wrapped inside the new `for render_id in rendered_ids:` loop so overflow slides go through the same processing as the base slide.

**Step 2: Verify via `python -c` dry-run**

```bash
cd d:/Projects/GoGreen/ppt-service
python -c "
import re
from app import OVERFLOW_KEY_RE, _collect_overflow_keys
data = {
    'slide_17_extended_lt': {'people': []},
    'slide_17_extended_lt__2': {'people': []},
    'slide_17_extended_lt__3': {'people': []},
    'slide_17_extended_lt__4': {'people': []},
    'slide_11_leadership_team': {},  # unrelated; must not match
}
print(_collect_overflow_keys(data, 'slide_17_extended_lt'))
"
```
Expected output: `['slide_17_extended_lt__2', 'slide_17_extended_lt__3', 'slide_17_extended_lt__4']`.

**Step 3: Smoke-test via PPT generation**

```bash
cd d:/Projects/GoGreen
docker compose -f ppt-service/docker-compose.yml restart ppt-service || true
# (or however the dev ppt-service is restarted — check project Makefile/README)
npm run dev &
sleep 10
curl -s -X POST http://localhost:3000/api/ppt/auto-generate -o /tmp/ppt-after-overflow-fix.pptx
ls -la /tmp/ppt-after-overflow-fix.pptx
```

Open the output; locate Extended LT slides; count them.

**Expected (fixed):** 4 slides back-to-back, member counts `[8, 7, 7, 7]`, total 29 members, all with the same "Extended LT" title, photo grid layout per the existing grid template.

Kill dev server.

**Step 4: Commit**

```bash
git add ppt-service/app.py
git commit -m "fix(ppt-service): render __N overflow slide chunks produced by distributeEvenly"
```

---

## Task 2: Edge-case verification

Still on branch. Verify the fix doesn't break existing slides.

**Step 1: Visual scan of the fixed PPTX**

Open `/tmp/ppt-after-overflow-fix.pptx` and walk through the deck once end-to-end:
- ✅ No duplicate slides for single-slide roles (President / Title Sponsor / etc.).
- ✅ Leadership Team / Membership Committee / Visitor Host Team render as before (these may or may not overflow depending on member counts — they should behave consistently with the Extended LT fix).
- ✅ All other non-designation slides unchanged.

**Step 2: Verify no regression in `_cards` slides**

Slides using `_cards` pattern (e.g. `slide_18_club_recognition`, `slide_37_champions`) should render as before. If any of them now render duplicate outputs, the overflow-loop wrapping is wrong (likely the `_cards` branch was double-wrapped or the `render_id` is not threaded into the `slide_data.get(...)` call inside the `_cards` branch).

**Step 3: Edge case — no overflow data present**

When a slide_id has NO `__N` keys in slide_data, `_collect_overflow_keys` returns `[]`, and the loop runs exactly once with just the base slide. Confirm by inspecting a role with fewer members than `maxPerSlide` (e.g. Visitor Host Team if < 8 members).

**Step 4: If all good — no additional commit needed.**

---

## Task 3: Final verification + push workflow

**Step 1: Baseline checks**

- `npx tsc --noEmit` → exit 0 (unchanged — TS is untouched, but sanity-check).
- `node --test tests/unit/*.test.mjs` → all pass.
- Python: `python -c "from app import app; print('ok')"` from `ppt-service/` — confirms syntax.

**Step 2: Report to user**

Post the before/after slide counts for Extended LT (1 → 4 expected) and confirm no regression in other sections.

**DO NOT push, DO NOT create MR without explicit user approval.**

**Step 3: Upon approval — push + MR**

```bash
git push gitlab fix/ppt-designation-overflow-python
```

Create MR via the project's standard command. Title suggestion: `fix(ppt-service): render __N overflow slide chunks from distributeEvenly`.

Deploy verification on prod after merge:

```bash
curl -s https://kronos.letsdoitsmartly.com/api/health
# Generate a PPT for a chapter with an overflowing role, download, visually confirm N slides render.
```

---

## Files changed summary

**Modified (1):**
- `ppt-service/app.py` — add `OVERFLOW_KEY_RE` + `_collect_overflow_keys`; wrap the `for slide_def in all_slides` body in an inner `for render_id in rendered_ids:` loop

**No TS changes. No schema changes. No new dependencies.**

---

## Post-fix considerations (out of scope)

- **Python-side test coverage** — `ppt-service/` has no test framework. Adding one (`pytest` + basic `test_app.py`) would be worthwhile but is a separate initiative.
- **Overflow contract documentation** — neither `ppt-service/` nor `src/lib/ppt/generators/` documents the `__N` suffix contract. A short note in each codebase's README would prevent this regression from recurring.
- **Enabled-map handling** — overflow slides inherit their base slide's enabled state. If a user disables `slide_17_extended_lt`, its `__2/__3/__4` also don't render. This is correct behaviour per the current enabled-map semantics, but worth verifying with the user once the fix is live.
