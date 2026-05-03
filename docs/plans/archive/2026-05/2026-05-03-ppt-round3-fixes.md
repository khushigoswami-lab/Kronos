# PPT Round-3 Fixes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task.
>
> **Context bundle**: [.claude/plans/i-want-to-create-kind-fog.md](file:///C:/Users/Administrator/.claude/plans/i-want-to-create-kind-fog.md). Round 2 plan (already shipped + archived) at [docs/plans/archive/2026-05/2026-05-03-ppt-round2-fixes.md](docs/plans/archive/2026-05/2026-05-03-ppt-round2-fixes.md). Architecture reference at [docs/plans/2026-04-27-ppt-pages-overhaul.md](docs/plans/2026-04-27-ppt-pages-overhaul.md).

**Goal:** Finish off C1+C5 from round 2 (which only partially landed), ship the 6 round-3 changes (C7–C12), and end with a full PPT generated from prod that confirms every C1–C12 change rendered correctly.

**Architecture:** Three worktrees off `gitlab/main`. M3 (Bug B) ships first because it unblocks every post-deploy attachment in slide-manager. M4 bundles Bug A + 4 small template/role fixes (C7, C8, C10, C11). M5 fixes the C9 numbering bugs after diagnosing the actual mismatches against a real generated deck.

**Tech Stack:** Next.js 16 + React 19 (rewrite + buildSlideData) · Prisma 5 (DB migrations for C10+C11) · Python python-pptx 1.0.2 (no template changes this round, but used for end-to-end PPT verification).

---

## Round-2 verification result — what's still broken

Verified against `BNI_Kronos_Meeting_9cd7a42e.pptx` (272 slides, generated 9:14 UTC today on prod, after the round-2 deploy at 8:50 UTC):

| # | Verdict | Evidence |
|---|---|---|
| C1 | ❌ NOT WORKING | Slide 3: `President Announcement / Gaurang Shah / Diamonds / Beyond Karat`. Migration set displayMode=MEMBER_NAME ✓ but [src/lib/ppt/types.ts](src/lib/ppt/types.ts) `buildSlideData` for `single_person` (lines 144–164) always passes `company` + `category` in the data dict ⇒ Python's `top_weighted` (in [ppt-service/templates_person.py](ppt-service/templates_person.py) `build_single_person_slide` line 138) fires ⇒ 4-row layout renders. **Bug A**. |
| C2 | ✅ async ❌ preview | `/transcode-video` returns 202 in 23ms ✓. Old videos play. NEW uploads after deploy return 404 from `/uploads/...` because Next.js standalone indexes `/public` at startup. **Bug B**. |
| C3 | ✅ WORKING | slide_58 = `Referral Passed Last Month / 609`. No subtitle. |
| C4 | ✅ WORKING | slide_54 single-line layout. (User edits the literal value via /slide-manager — content, not code.) |
| C5 | ✅ trim works ❌ category/company leak | `resolveRoleSubtitle` returns `""` for blank ✓ (slide 20 has no role text under Kinnari Soni's name) — but category + company still show. Same Bug A as C1. |
| C6 | ✅ WORKING | Slide 268 has `<p:timing>` with 5 per-paragraph effects, delays `[0, 1500]`. |

**Two architectural bugs to fix this round:**

- **Bug A** (Node side): `buildSlideData` for `single_person` + `side_by_side` always passes company/category. Need to suppress them when displayMode=MEMBER_NAME (so Python falls back to bottom-weighted "name + photo only" layout). Affects: C1, C5, C10, C11.
- **Bug B** (infra): Next.js standalone serves `/public` from a startup-time index. Files uploaded via slide-manager after the deploy return 404 forever. The existing `/api/uploads/[...path]` route serves them dynamically (verified 200 OK in prod). Just need a Next.js rewrite to fall through. Affects: C2 preview, C12, every future attachment.

---

## MR clusters

| MR | Branch | Worktree | Changes | Effort | Ships first |
|---|---|---|---|---|---|
| M3 | `fix/uploads-rewrite-fallthrough` | `.worktrees/uploads-rewrite/` | Bug B (C12, C2 preview) | ~1 h | ✅ |
| M4 | `fix/ppt-round3-template-and-role` | `.worktrees/ppt-round3-template-role/` | Bug A + C7 + C8 + C10 + C11 | ~3 h | after M3 |
| M5 | `fix/slide-numbering-accuracy` | `.worktrees/slide-numbering-accuracy/` | C9 | ~2 h | after M4 |

All three off `gitlab/main`. Pre-commit gate per [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md). Auto-deploy via GitLab CE pipeline.

---

# MR M3 — Bug B: Next.js rewrite so /uploads/* falls through to /api/uploads/*

**Why first**: largest blast radius. Until this lands, every image/video/pptx uploaded via slide-manager after the round-2 deploy is invisible — both in the slide-manager preview and in the generated PPT (Python opens the file via filesystem path, but the browser preview hits the URL which 404s).

## Task 1: Add a `rewrites()` block to next.config.ts

**Files:**
- Modify: [next.config.ts](next.config.ts) (after `images:` block, before `headers:`)
- Test: `tests/unit/next-config-uploads-rewrite.test.mjs` (NEW)

**Step 1: Write the failing test**

```javascript
// tests/unit/next-config-uploads-rewrite.test.mjs
//
// Bug B regression test: next.config.ts must rewrite /uploads/* requests to
// /api/uploads/* as an afterFiles fallthrough. Without this, files uploaded
// to /public/uploads/slide-content/ via the slide-manager UI after the latest
// deploy return 404 because Next.js standalone mode indexes /public at
// container startup and never re-scans.
//
// Pattern: source-grep regression test, same as next-config-body-cap.test.mjs.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const NEXT_CONFIG = join(__dirname, "..", "..", "next.config.ts");
const src = readFileSync(NEXT_CONFIG, "utf-8");

test("next.config.ts has rewrites() that maps /uploads/:path* to /api/uploads/:path* in afterFiles", () => {
  // 1. Has a rewrites function
  assert.ok(/rewrites\s*\(\s*\)\s*\{/.test(src), "rewrites() must be defined");
  // 2. Returns an afterFiles array
  assert.ok(/afterFiles\s*:\s*\[/.test(src), "rewrites() must return afterFiles");
  // 3. Has the /uploads source
  assert.ok(
    /source\s*:\s*['"`]\/uploads\/:path\*['"`]/.test(src),
    "afterFiles must include source: '/uploads/:path*'",
  );
  // 4. Has the /api/uploads destination
  assert.ok(
    /destination\s*:\s*['"`]\/api\/uploads\/:path\*['"`]/.test(src),
    "afterFiles must include destination: '/api/uploads/:path*'",
  );
});
```

**Step 2: Run test, confirm it fails**

```bash
cd .worktrees/uploads-rewrite && npm run test:node 2>&1 | grep -E "fail |pass " | tail -3
```
Expected: 1 fail, ≥329 pass.

**Step 3: Edit `next.config.ts`**

After the `images:` block, before `headers:`, insert:

```typescript
  // Bug B fix (2026-05-03): Next.js standalone mode indexes /public ONCE at
  // container startup, so files written to volume-mounted upload dirs
  // (/app/public/uploads/{members,profile,slide-content}/...) AFTER startup
  // return 404 from static serving. Wire /uploads/* to the existing
  // /api/uploads/[...path] route as an afterFiles fallthrough — fast path
  // (built-in /public file) still hits Next.js static; uploads written
  // post-startup hit the API route which reads from disk on-demand.
  async rewrites() {
    return {
      afterFiles: [
        { source: "/uploads/:path*", destination: "/api/uploads/:path*" },
      ],
    };
  },
```

**Step 4: Run test, confirm it passes**

```bash
cd .worktrees/uploads-rewrite && npm run test:node 2>&1 | grep -E "fail |pass " | tail -3
```
Expected: 0 fail, all pass.

**Step 5: Commit**

```bash
git add next.config.ts tests/unit/next-config-uploads-rewrite.test.mjs
git commit -m "fix(infra): rewrite /uploads/* to /api/uploads/* fallthrough (Bug B / C12)

Next.js standalone mode indexes /public ONCE at container startup, so files
uploaded via slide-manager AFTER the latest deploy return 404 from
/uploads/... static serving. Member photos baked into the Docker image at
build time still serve fine (they're in the index); user uploads written to
volume-mounted dirs post-startup never get re-indexed.

The /api/uploads/[...path] route already serves these files dynamically from
disk (verified 200 OK against the existing slide-content image in prod).
Adding an afterFiles rewrite so /uploads/* falls through to it preserves the
fast path for built-in files and unblocks every post-deploy attachment.

Verified the live failure mode in prod: slide-content image written 8:59 UTC
returns 404 from /uploads/..., but 200 OK from /api/uploads/... (same file).

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

## M3 pre-push gate

```bash
cd .worktrees/uploads-rewrite
npm run lint && npx tsc --noEmit && npm run test:unit && npm run test:node && npm run build
```

## M3 push + MR

```bash
git push -u gitlab fix/uploads-rewrite-fallthrough
# Then via GitLab API (glab unavailable on this host):
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"fix/uploads-rewrite-fallthrough","target_branch":"main",
       "title":"fix(infra): /uploads/* fallthrough rewrite (Bug B / C12)",
       "description":"See docs/plans/2026-05-03-ppt-round3-fixes.md.","remove_source_branch":true}'
```

Auto-merge after pipeline succeeds.

## M3 prod verification (after deploy)

```bash
# Test the slide-content image that 404'd before:
curl -k -sI "https://kronos.letsdoitsmartly.com/uploads/slide-content/612ceca3-d861-473f-981e-45e24f249c9b/ce942274-4b0e-4e8a-9feb-2d7733438010/image-cdc7363a-7228-4b40-9400-16f0ce835b09.jpg" | head -3
```
Expected: `HTTP/1.1 200 OK` + `Content-Type: image/jpeg`.

---

# MR M4 — Bug A (Node-side displayMode fix) + 4 round-3 changes

## Task 2: Bug A — buildSlideData suppresses company/category for MEMBER_NAME

**Files:**
- Modify: [src/lib/ppt/types.ts](src/lib/ppt/types.ts) `buildSlideData` for `single_person` (lines ~144–164) and `side_by_side` (lines ~183–202)
- Test: `tests/unit/build-slide-data-member-name.test.mjs` (NEW)

**Step 1: Write the failing test**

```javascript
// tests/unit/build-slide-data-member-name.test.mjs
//
// Bug A regression: buildSlideData for single_person + side_by_side must
// suppress company + category in the payload when displayMode === MEMBER_NAME.
// Without this, Python's top_weighted check (ppt-service/templates_person.py
// line 138) fires whenever either field is non-empty and renders the 4-row
// layout (Title / Name / Category / Company) instead of the bottom-weighted
// Name + Photo layout the user wants.
//
// Run with: npm run test:node

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSlideData } from "../../src/lib/ppt/types.ts";

const m = {
  id: "m1", firstName: "Gaurang", lastName: "Shah",
  company: "Beyond Karat", category: "Diamonds",
  profile: { companyName: null, presentingCategory: null, bniCategory: null,
             memberPhotoUrl: null, photoCropX: null, photoCropY: null, photoCropZoom: null },
};

test("single_person with MEMBER_NAME suppresses company + category", () => {
  const data = buildSlideData("single_person", [m], "President", "MEMBER_NAME");
  assert.equal(data.company, "", "company must be empty in MEMBER_NAME mode");
  assert.equal(data.category, "", "category must be empty in MEMBER_NAME mode");
  assert.equal(data.name, "Gaurang Shah");
  assert.equal(data.role, "");
});

test("single_person with COMPANY_INFO still passes company + category", () => {
  const data = buildSlideData("single_person", [m], "President", "COMPANY_INFO");
  assert.equal(data.company, "Beyond Karat");
  assert.equal(data.category, "Diamonds");
});

test("single_person with ROLE_TITLE still passes company + category for layout", () => {
  // ROLE_TITLE preserves the 4-row layout (Role / Name / Category / Company)
  // because the role row is the visual anchor — keep this case unchanged.
  const data = buildSlideData("single_person", [m], "President", "ROLE_TITLE");
  assert.equal(data.company, "Beyond Karat");
  assert.equal(data.category, "Diamonds");
  assert.equal(data.role, "");  // blank subRoleTitle → "" per C5
});

test("side_by_side with MEMBER_NAME suppresses company + category", () => {
  const data = buildSlideData("side_by_side", [m], "President", "MEMBER_NAME");
  assert.equal(data.company, "");
  assert.equal(data.category, "");
});
```

**Step 2: Run test, confirm 4 failures**

```bash
cd .worktrees/ppt-round3-template-role && npm run test:node 2>&1 | grep -E "fail |pass" | tail -3
```
Expected: 2 fail, rest pass (the 2 MEMBER_NAME tests fail; the COMPANY_INFO and ROLE_TITLE pass because they're unchanged).

**Step 3: Edit `src/lib/ppt/types.ts`**

For `case "single_person":` (around line 144), wrap the company/category assignments:

```diff
     case "single_person": {
       const m = members[0];
       if (!m) return {};
-      const companyName = (m.profile?.companyName || m.company || "").trim();
-      const category = (
-        m.profile?.presentingCategory || m.profile?.bniCategory || m.category || ""
-      ).trim();
+      // Bug A fix (2026-05-03): for MEMBER_NAME mode, leave company + category
+      // empty so Python falls back to the bottom-weighted Name+Photo layout.
+      // Other modes keep them populated so the 4-row top-weighted layout works.
+      const isNameOnly = displayMode === "MEMBER_NAME";
+      const companyName = isNameOnly
+        ? ""
+        : (m.profile?.companyName || m.company || "").trim();
+      const category = isNameOnly
+        ? ""
+        : (m.profile?.presentingCategory || m.profile?.bniCategory || m.category || "").trim();
```

Apply the identical pattern in `case "side_by_side":` (around line 183).

**Step 4: Run test, confirm all pass**

```bash
cd .worktrees/ppt-round3-template-role && npm run test:node 2>&1 | grep -E "fail |pass" | tail -3
```
Expected: 0 fail.

**Step 5: Commit**

```bash
git add src/lib/ppt/types.ts tests/unit/build-slide-data-member-name.test.mjs
git commit -m "fix(ppt): buildSlideData suppresses company+category for MEMBER_NAME (Bug A)

Round 2's C1 fix changed the President role's displayMode to MEMBER_NAME,
but the deck still rendered the 4-row top-weighted layout because
buildSlideData for single_person + side_by_side always passed company +
category to Python regardless of displayMode. Python's top_weighted check
(templates_person.py:138) fires whenever either field is non-empty.

Now: MEMBER_NAME mode passes company='' and category='' so Python falls
back to the bottom-weighted layout (Name centered, photo below) — matching
the user's intent for President Announcement, Vice President / Secretary
Treasurer slides, Networking Education, and any future MEMBER_NAME
designation.

ROLE_TITLE and COMPANY_INFO modes are unchanged.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

## Task 3 (C7): Title Sponsor — drop category from schema

**Background**: `slide_05_title_sponsor` uses `single_person` template. The user fills in title + name + photo + (optionally) company + category via /slide-manager. The `category` field is what the user wants gone from the schema entirely so it never renders.

**Files:**
- Modify: [ppt-service/meeting_config.py](ppt-service/meeting_config.py) — find `slide_05_title_sponsor` entry, remove the `category` field from `fields`
- Test: `ppt-service/tests/test_title_sponsor_no_category.py` (NEW)

**Step 1: Write the failing test**

```python
# ppt-service/tests/test_title_sponsor_no_category.py
"""C7 — Title Sponsor slide schema must not expose a category field.

The user wants Title Sponsor to be name + photo only (plus the slide title).
Removing the field from meeting_config.py prevents the slide-manager UI from
showing it AND prevents any saved category from leaking into the rendered
slide via the single_person template's top_weighted layout.
"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from meeting_config import MEETING_SLIDES

def test_title_sponsor_has_no_category_field():
    slide = next(s for s in MEETING_SLIDES if s["id"] == "slide_05_title_sponsor")
    field_keys = [f["key"] for f in slide["fields"]]
    assert "category" not in field_keys, (
        f"slide_05_title_sponsor must not expose 'category' field. Current fields: {field_keys}"
    )

def test_title_sponsor_still_has_essential_fields():
    slide = next(s for s in MEETING_SLIDES if s["id"] == "slide_05_title_sponsor")
    field_keys = [f["key"] for f in slide["fields"]]
    # Sanity: title + name + photo must remain
    for required in ["title", "name", "photo"]:
        assert required in field_keys, f"{required!r} must remain in slide_05_title_sponsor schema"
```

**Step 2: Run test, confirm fail**

```bash
cd .worktrees/ppt-round3-template-role/ppt-service && python -m pytest tests/test_title_sponsor_no_category.py -v
```

**Step 3: Edit `ppt-service/meeting_config.py`**

Find the `slide_05_title_sponsor` entry. Remove the `category` field line.

**Step 4: Run test, confirm pass.**

**Step 5: Commit**

```bash
git add ppt-service/meeting_config.py ppt-service/tests/test_title_sponsor_no_category.py
git commit -m "fix(ppt): drop category field from Title Sponsor schema (C7)

Title Sponsor renders via single_person; with category field exposed, any
saved value triggered Python's top_weighted layout (4-row Title/Name/Cat/Co)
instead of the cleaner Name+Photo bottom-weighted layout the user wants for
this slide. Schema removal prevents the field from showing in slide-manager
AND ensures no stale category value leaks into the payload.

Existing slide configs with a saved category are no-ops — Python ignores
keys not in the schema during render.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

## Task 4 (C8): Drop "Next Presenter" wrap-around on the last weekly slide

**Background**: [src/lib/ppt/generators/rules-based.ts](src/lib/ppt/generators/rules-based.ts) line ~82 uses `weeklyMemberNames[i + 1] || weeklyMemberNames[0]` — wraps to the first member as "next presenter" on the last slide. Python (`templates_weekly.py:319-332` for video, `441-451` for photo, `679-688` + `804-807` for R&T) already conditionally renders only when `next_presenter` is non-empty. Just drop the wrap.

**Files:**
- Modify: [src/lib/ppt/generators/rules-based.ts](src/lib/ppt/generators/rules-based.ts) — change wrap to plain index lookup for both `_cards` arrays (slide_46 + slide_66)
- Test: `tests/unit/weekly-no-next-presenter-on-last.test.mjs` (NEW)

**Step 1: Write failing test**

```javascript
// tests/unit/weekly-no-next-presenter-on-last.test.mjs
//
// C8 regression: the LAST card in slide_46 and slide_66 must NOT have a
// next_presenter set (so Python's `if next_pres:` check skips rendering).
// Source-grep test against rules-based.ts.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(
  join(__dirname, "..", "..", "src", "lib", "ppt", "generators", "rules-based.ts"),
  "utf-8",
);

test("rules-based.ts does not wrap next presenter to weeklyMemberNames[0]", () => {
  // The bug pattern is `weeklyMemberNames[i + 1] || weeklyMemberNames[0]`.
  // Fix: use bare `weeklyMemberNames[i + 1] ?? ""` (or omit when undefined).
  assert.ok(
    !/weeklyMemberNames\[i\s*\+\s*1\]\s*\|\|\s*weeklyMemberNames\[0\]/.test(src),
    "next presenter must not wrap to weeklyMemberNames[0] for the last slide",
  );
});
```

**Step 2: Run, confirm fail.**

**Step 3: Edit `src/lib/ppt/generators/rules-based.ts`**

Find both occurrences (slide_46 and slide_66 generation loops):

```diff
-      const nextMemberName = weeklyMemberNames[i + 1] || weeklyMemberNames[0];
+      // C8 (2026-05-03): no wrap-around — last slide gets no next_presenter.
+      // Python's `if next_pres:` check then skips rendering the line entirely.
+      const nextMemberName = weeklyMemberNames[i + 1] ?? "";
```

**Step 4: Run, confirm pass.**

**Step 5: Commit**

```bash
git add src/lib/ppt/generators/rules-based.ts tests/unit/weekly-no-next-presenter-on-last.test.mjs
git commit -m "fix(ppt): no Next Presenter on the last weekly + R&T slide (C8)

slide_46_weekly_presentation and slide_66_referrals_testimonials previously
wrapped the next-presenter pointer to weeklyMemberNames[0] when on the last
slide, so the deck always showed 'Next Presenter — <first member>' even at
the very end of the sequence. Sasha wants the line to disappear on the
last slide.

Drop the wrap; Python templates already conditionally render only when
next_presenter is non-empty (templates_weekly.py:319-332 / 441-451 /
679-688 / 804-807).

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

## Task 5 (C10): Networking Education role displayMode → MEMBER_NAME

**Background**: Per prod query — role `Networking Education` (slug `networking-education`) currently has displayMode `ROLE_TITLE`, with 1 member assigned (Dhaiwat Shukla). With ROLE_TITLE the per-member subtitle renders the parent role name as black text — that's what the user described as "duplicate title in black". Plus category + company show due to Bug A (fixed in Task 2). After both fixes, the slide will render Title (red italic, "Networking Education") + Name + Photo only.

**Files:**
- Modify: [src/lib/role-defaults.mjs](src/lib/role-defaults.mjs) — find `Networking Education` role entry (NOT in default seed if it doesn't exist there; if absent, only the migration matters)
- Create: `prisma/migrations/20260503b_networking_education_member_name/migration.sql`

**Step 1: Check whether `Networking Education` is in `role-defaults.mjs`**

```bash
grep -n "networking-education\|Networking Education" .worktrees/ppt-round3-template-role/src/lib/role-defaults.mjs
```

If found: change displayMode to `"MEMBER_NAME"` in role-defaults.mjs. If not found (it was added per-chapter via /designations), only the migration is needed for prod — but the seed should still be updated so future chapters get the same default.

**Step 2: Write the migration**

```sql
-- prisma/migrations/20260503b_networking_education_member_name/migration.sql
--
-- C10 (2026-05-03) — Networking Education slide should render member as
-- name + photo only (no role under name, no category, no company).
--
-- Switch every chapter's networking-education RoleDefinition.displayMode from
-- ROLE_TITLE → MEMBER_NAME so the per-member black "role" line stops printing
-- (which the user described as "duplicate title in black"). Bug A fix in
-- buildSlideData also suppresses category + company in MEMBER_NAME mode.
--
-- Idempotent: WHERE displayMode <> 'MEMBER_NAME' makes re-runs no-op.

UPDATE "RoleDefinition"
SET "displayMode" = 'MEMBER_NAME'::"SlideDisplayMode",
    "updatedAt" = NOW()
WHERE slug = 'networking-education'
  AND "displayMode" <> 'MEMBER_NAME';
```

**Step 3: Apply migration locally**

```bash
cd .worktrees/ppt-round3-template-role
docker compose up -d db
npx prisma migrate deploy
psql "$DATABASE_URL" -c "SELECT name, slug, \"displayMode\" FROM \"RoleDefinition\" WHERE slug='networking-education';"
```

(May produce no rows on a fresh local DB; that's fine — migration is idempotent.)

**Step 4: Commit**

```bash
git add prisma/migrations/20260503b_networking_education_member_name/
# Plus role-defaults.mjs if found and edited:
git add src/lib/role-defaults.mjs 2>/dev/null
git commit -m "fix(ppt): Networking Education slide → name + photo only (C10)

Per prod query, Networking Education role had displayMode=ROLE_TITLE with
1 member assigned. ROLE_TITLE rendered the parent role name as black text
under the photo — that's the 'duplicate title in black' Sasha reported,
plus category + company leaked through Bug A.

Switching to MEMBER_NAME (paired with the Bug A fix in buildSlideData)
gives the clean Title + Name + Photo layout.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

## Task 6 (C11): Vice President + Secretary/Treasurer → MEMBER_NAME

**Background**: Round-2 verification showed Leadership Team slides 16 + 17 still show role + name + category + company. Currently `Vice President` and `Secretary / Treasurer` are `ROLE_TITLE` in role-defaults.mjs (lines 54-71). With Bug A fixed AND displayMode flipped to MEMBER_NAME, these slides become Title + Name + Photo only. (multi_person template already uses `role` per-person which becomes `""` under MEMBER_NAME via [resolveSubtitle](src/lib/ppt/types.ts) lines 168-177.)

**Files:**
- Modify: [src/lib/role-defaults.mjs](src/lib/role-defaults.mjs) — VP at lines 54-60 and Sec/Treasurer at lines 62-71
- Create: `prisma/migrations/20260503c_leadership_team_member_name/migration.sql`
- Test: extend `tests/unit/seed-role-defaults-president.test.mjs` (or new `seed-role-defaults-leadership.test.mjs`)

**Step 1: Write the failing test**

```javascript
// tests/unit/seed-role-defaults-leadership.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROLES } from "../../src/lib/role-defaults.mjs";

test("Vice President role uses MEMBER_NAME displayMode (C11)", () => {
  const role = DEFAULT_ROLES.find((r) => r.slug === "vice-president");
  assert.ok(role, "vice-president role must exist");
  assert.equal(role.displayMode, "MEMBER_NAME");
});

test("Secretary/Treasurer role uses MEMBER_NAME displayMode (C11)", () => {
  const role = DEFAULT_ROLES.find((r) => r.slug === "secretary-treasurer");
  assert.ok(role, "secretary-treasurer role must exist");
  assert.equal(role.displayMode, "MEMBER_NAME");
});
```

**Step 2: Run, confirm fail.**

**Step 3: Edit `src/lib/role-defaults.mjs`**

Change `displayMode: "ROLE_TITLE"` → `displayMode: "MEMBER_NAME"` for both `vice-president` and `secretary-treasurer` entries.

**Step 4: Write the migration**

```sql
-- prisma/migrations/20260503c_leadership_team_member_name/migration.sql
--
-- C11 (2026-05-03) — Leadership Team slides (slide_11, slide_13) should
-- render member as name + photo only.
-- Idempotent: WHERE displayMode <> 'MEMBER_NAME' makes re-runs no-op.

UPDATE "RoleDefinition"
SET "displayMode" = 'MEMBER_NAME'::"SlideDisplayMode",
    "updatedAt" = NOW()
WHERE slug IN ('vice-president', 'secretary-treasurer')
  AND "displayMode" <> 'MEMBER_NAME';
```

**Step 5: Run tests, confirm pass.**

**Step 6: Commit**

```bash
git add src/lib/role-defaults.mjs tests/unit/seed-role-defaults-leadership.test.mjs prisma/migrations/20260503c_leadership_team_member_name/
git commit -m "fix(ppt): Leadership Team slides → name + photo only (C11)

Vice President and Secretary/Treasurer roles flipped from ROLE_TITLE to
MEMBER_NAME so the per-member subtitle stops printing the role under each
photo. Combined with the Bug A fix in buildSlideData (which suppresses
category + company in MEMBER_NAME mode), Leadership Team slides now show
Title + Name + Photo only.

Idempotent migration updates existing chapters; seed update applies to
future chapters.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

## M4 pre-push gate

```bash
cd .worktrees/ppt-round3-template-role
npm run lint && npx tsc --noEmit && npm run test:unit && npm run test:node && npm run build
cd ppt-service && python -m pytest tests/ -v && cd ..
```

## M4 push + MR

```bash
git push -u gitlab fix/ppt-round3-template-and-role
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"fix/ppt-round3-template-and-role","target_branch":"main",
       "title":"fix(ppt): Bug A + C7 + C8 + C10 + C11 (round-3 templates + roles)",
       "description":"See docs/plans/2026-05-03-ppt-round3-fixes.md.","remove_source_branch":true}'
```

---

# MR M5 — C9 slide-numbering accuracy

## Diagnosis (recorded here so the executor doesn't re-discover)

Two confirmed bugs in [src/lib/ppt/slide-numbering.ts](src/lib/ppt/slide-numbering.ts) `fetchSlideNumbering`:

1. **`PER_ACTIVE_MEMBER_SLIDES` overcounts** — `slide_46_weekly_presentation` and `slide_66_referrals_testimonials` are counted at `activeMemberCount` (85 on Kronos prod). The actual generator uses `weeklyMembers` (user-selected per meeting, typically 5-15) OR seating-order length (~50 on Kronos). The numbering should match the most-likely source: seating count if a published seating exists, else 1 (since weeklyMembers isn't known until generate-time).

2. **RULES_BASED `count > 0 ? 1 : 0` undercounts champions** — `slide_37_champions` produces N slides (one per champion). `slide-numbering.ts` lines 132-141 collapse to "1 if any, 0 if none" instead of using the actual N. Fix: use `count` directly.

**Files:**
- Modify: [src/lib/ppt/slide-numbering.ts](src/lib/ppt/slide-numbering.ts) — replace `activeMemberCount` lookup with seating-aware count; use `count` directly for RULES_BASED
- Test: extend [tests/unit/slide-numbering.test.mjs](tests/unit/slide-numbering.test.mjs) (or new `slide-numbering-accuracy.test.mjs`)

## Task 7 (C9 part 1): Use seating-order count for weekly slides

**Step 1: Failing test**

```javascript
// tests/unit/slide-numbering-weekly-uses-seating.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSlideNumberingPure } from "../../src/lib/ppt/slide-numbering.mjs";

test("slide_46 + slide_66 counts come from seating size, not active member count (C9)", () => {
  // Simulate: 85 active members but only 50 in seating
  const defs = [
    { slideKey: "slide_46_weekly_presentation", slideType: "DATA_DRIVEN", templateKey: "weekly_presentation", isEnabled: true },
    { slideKey: "slide_66_referrals_testimonials", slideType: "DATA_DRIVEN", templateKey: "referrals_testimonials", isEnabled: true },
  ];
  const counts = {
    slide_46_weekly_presentation: 50,
    slide_66_referrals_testimonials: 50,
  };
  const ranges = computeSlideNumberingPure(defs, counts);
  assert.equal(ranges.slide_46_weekly_presentation.end - ranges.slide_46_weekly_presentation.start + 1, 50);
});
```

**Step 2: Run, confirm pass** (the pure function already accepts a `counts` map — the bug is in `fetchSlideNumbering` which builds the counts).

**Step 3: Edit `fetchSlideNumbering`**

Replace the `activeMemberCount` lookup with a seating-first lookup. Add at the top of the function (before the per-def loop):

```typescript
  // C9 (2026-05-03): use seating-order length for per-member DATA_DRIVEN slides
  // when a PUBLISHED seating exists. activeMemberCount overcounts (e.g. 85 vs
  // the ~50 typically seated). Falls back to 1 when no seating — the user can
  // re-publish if they want accurate numbering.
  const seating = await prisma.seatingOrder.findFirst({
    where: { chapterId, status: "PUBLISHED" },
    select: { _count: { select: { assignments: true } } },
  });
  const weeklySlideCount = seating?._count?.assignments ?? 1;
```

Then replace the `activeMemberCount` use:

```diff
     if (def.slideType === "DATA_DRIVEN" && PER_ACTIVE_MEMBER_SLIDES.has(def.slideKey)) {
-      counts[def.slideKey] = activeMemberCount;
+      counts[def.slideKey] = weeklySlideCount;
       continue;
     }
```

**Step 4: Add a unit test for the `fetchSlideNumbering` integration** (DB-backed — use vitest with a seeded test DB if practical, OR settle for the source-grep regression that the const exists).

Source-grep regression (no DB needed):

```javascript
// tests/unit/slide-numbering-uses-seating.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(
  join(__dirname, "..", "..", "src", "lib", "ppt", "slide-numbering.ts"),
  "utf-8",
);

test("fetchSlideNumbering uses seating count for weekly slides, not activeMemberCount", () => {
  // The PER_ACTIVE_MEMBER_SLIDES branch must NOT use activeMemberCount.
  const branchMatch = src.match(/PER_ACTIVE_MEMBER_SLIDES\.has[\s\S]{0,200}counts\[def\.slideKey\]\s*=\s*(\w+);/);
  assert.ok(branchMatch, "PER_ACTIVE_MEMBER_SLIDES branch must exist");
  assert.notEqual(branchMatch[1], "activeMemberCount",
    `PER_ACTIVE_MEMBER_SLIDES branch must use seating-derived count, not activeMemberCount. Found: ${branchMatch[1]}`);
});
```

## Task 8 (C9 part 2): Use actual count for RULES_BASED slides

**Step 1: Failing test**

```javascript
// tests/unit/slide-numbering-rules-based-count.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(
  join(__dirname, "..", "..", "src", "lib", "ppt", "slide-numbering.ts"),
  "utf-8",
);

test("RULES_BASED count uses actual N, not '> 0 ? 1 : 0'", () => {
  // The bug pattern: rulesEntry(rulesBasedCounts).count > 0 ? 1 : 0
  // The fix: use the count directly.
  assert.ok(
    !/rulesEntry\([^)]+\)\.count\s*>\s*0\s*\?\s*1\s*:\s*0/.test(src),
    "RULES_BASED counting must use the actual count, not '> 0 ? 1 : 0'",
  );
});
```

**Step 2: Run, confirm fail.**

**Step 3: Edit `fetchSlideNumbering`**

```diff
       if (rulesEntry) {
-        counts[def.slideKey] = rulesEntry(rulesBasedCounts).count > 0 ? 1 : 0;
+        // C9 (2026-05-03): use the actual count. e.g. champions can produce
+        // N slides (one per champion); collapsing to 1 undercounted the deck.
+        counts[def.slideKey] = rulesEntry(rulesBasedCounts).count;
       }
```

**Step 4: Run, confirm pass.**

**Step 5: Commit (combined with Task 7)**

```bash
git add src/lib/ppt/slide-numbering.ts tests/unit/slide-numbering-uses-seating.test.mjs tests/unit/slide-numbering-rules-based-count.test.mjs
git commit -m "fix(ppt): slide-manager numbering matches generated deck (C9)

Two bugs in fetchSlideNumbering led to /slide-manager numbers diverging
from the actual generated deck:

1. PER_ACTIVE_MEMBER_SLIDES (slide_46_weekly_presentation,
   slide_66_referrals_testimonials) used activeMemberCount (85 on Kronos)
   but the actual generator uses body.weeklyMembers OR seating-order
   length (~50). Use seating size when a PUBLISHED seating exists, else 1.

2. RULES_BASED slides used 'count > 0 ? 1 : 0' which collapsed N-slide
   sections (champions can be N champions = N slides). Use count directly.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

## M5 pre-push gate + push + MR

Same shape as M3/M4. Branch `fix/slide-numbering-accuracy`.

---

# End-to-end PPT verification (after all 3 MRs merged + deployed)

This runs in the parent worktree (`d:\Projects\GoGreen`) — not a fix worktree. Generates a fresh deck on prod, downloads via the API, inspects with python-pptx, asserts each round-2 + round-3 change rendered correctly.

## Step 1: Trigger a generate on prod via the auto-generate flow

The simplest reliable path is to ask the user to click "Auto Generate" in /ppt-builder once all 3 MRs are deployed, then I read the latest .pptx from `bni-tlr-ppt-service-XX:/app/static/downloads/`.

OR run the same path programmatically by exec'ing into the ppt-service container with a synthetic meeting payload — but that requires reproducing the Node-side payload-builder logic in Python, which is brittle.

**Decision**: ask user to hit Auto Generate in /ppt-builder, then run the verification script below.

## Step 2: Verification script

Run inside the prod ppt-service container:

```python
# Verification script — paste into a `docker exec` shell
from pptx import Presentation
import glob, os
P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"

# Find the latest deck
latest = max(glob.glob("/app/static/downloads/BNI_Kronos_Meeting_*.pptx"), key=os.path.getmtime)
print(f"Inspecting: {latest}")
prs = Presentation(latest)
print(f"Total slides: {len(prs.slides)}")

# Helper to extract slide texts
def texts(slide):
    out = []
    for shape in slide.shapes:
        if shape.has_text_frame:
            for p in shape.text_frame.paragraphs:
                t = "".join(r.text for r in p.runs).strip()
                if t: out.append(t)
    return out

# C1 — President: name + photo only (no Diamonds, no Beyond Karat)
print("\n=== C1 verification ===")
president_slides = [(i, texts(s)) for i, s in enumerate(prs.slides, 1) if "President Announcement" in str(texts(s))]
for idx, ts in president_slides[:3]:
    leak = any(("Diamonds" in t or "Beyond Karat" in t) for t in ts)
    print(f"  Slide {idx}: {ts}  {'❌ LEAK' if leak else '✅'}")

# C5 — blank designation title → no role text
# C5 was about resolveRoleSubtitle; visible via Leadership Team Kinnari Soni who has NULL title in ST role
print("\n=== C5 + C11 verification (Leadership Team) ===")
for i, s in enumerate(prs.slides, 1):
    ts = texts(s)
    if any("Leadership Team" in t for t in ts):
        # Should now be: ['Leadership Team', '<Name>', '...']  (no category, no company)
        leak = any(("Cloud Computing" in t or "Lnk Asia" in t or "Beyond Karat" in t or "Diamonds" in t or "Retail Loan" in t or "Moneymine" in t) for t in ts)
        print(f"  Slide {i}: {ts}  {'❌ LEAK' if leak else '✅'}")

# C10 — Networking Education
print("\n=== C10 verification (Networking Education) ===")
for i, s in enumerate(prs.slides, 1):
    ts = texts(s)
    if any("Networking Education" in t for t in ts):
        leak = "Networking Education" in ts and ts.count("Networking Education") > 1  # duplicate title
        leak2 = any(("Doctor" in t or "Health & Wellness" in t or "Rheumatology" in t) for t in ts)
        print(f"  Slide {i}: {ts}  {'❌ LEAK' if leak or leak2 else '✅'}")

# C7 — Title Sponsor: no category in render
print("\n=== C7 verification (Title Sponsor) ===")
for i, s in enumerate(prs.slides, 1):
    ts = texts(s)
    if any("Title Sponsor" in t for t in ts) and len(ts) > 0:
        # If category is gone from schema, no category text should appear under name
        # (This is heuristic — depends on what the user had as category previously)
        print(f"  Slide {i}: {ts}")

# C8 — last weekly slide should NOT have "Next Presenter"
print("\n=== C8 verification (Weekly + R&T last slide) ===")
weekly_slides = [(i, texts(s)) for i, s in enumerate(prs.slides, 1) if any("Next Presenter" in t for t in texts(s))]
print(f"  Found {len(weekly_slides)} slides containing 'Next Presenter' — last weekly should NOT be one of them")
# Find the last weekly_presentation by template inspection
# (Manual check: open in PowerPoint and confirm)

# C6 — quote animation still works
print("\n=== C6 verification (Quote animation) ===")
for i, s in enumerate(prs.slides, 1):
    if any("Positive Quote" in t for t in texts(s)):
        timings = s.element.findall(f".//{{{P_NS}}}timing")
        prgs = timings[0].findall(f".//{{{P_NS}}}pRg") if timings else []
        print(f"  Slide {i}: {len(timings)} <p:timing> with {len(prgs)} per-paragraph effects {'✅' if len(prgs) >= 2 else '❌'}")

# C12 — slide_17c_phones_on_silent: image rendered
print("\n=== C12 verification (Phones on Silent image) ===")
for i, s in enumerate(prs.slides, 1):
    ts = texts(s)
    if any("Phones" in t for t in ts) or any("Silent" in t for t in ts):
        # Count images on the slide
        images = sum(1 for shape in s.shapes if shape.shape_type == 13)  # MSO_SHAPE_TYPE.PICTURE
        print(f"  Slide {i}: {ts}, images={images} {'✅' if images > 0 else '❌'}")

# C9 — total count vs slide-manager number
print(f"\n=== C9 verification ===")
print(f"  Generated deck has {len(prs.slides)} slides — compare to slide-manager UI")
```

Save the output. Each ✅ confirms the change landed; each ❌ is a regression to investigate.

## Step 3: Browser verification

| # | Manual check | URL |
|---|---|---|
| C2 | Upload a new image to slide-manager → confirm preview shows AND survives a reload | https://kronos.letsdoitsmartly.com/slide-manager |
| C9 | Compare total count from script vs the slide-manager top summary | https://kronos.letsdoitsmartly.com/slide-manager |
| C12 | Phones on Silent slide preview shows the uploaded image | https://kronos.letsdoitsmartly.com/slide-manager |

---

# Post-merge cleanup

1. Move this plan to `docs/plans/archive/2026-05/2026-05-03-ppt-round3-fixes.md` once all 3 MRs are live + verified
2. Update memory: `project_pending_features.md` — note round 3 shipped 2026-05-03, archive round-2 partial-status note
3. Any leftover bugs become a round-4 plan (likely empty; user has more changes coming)
