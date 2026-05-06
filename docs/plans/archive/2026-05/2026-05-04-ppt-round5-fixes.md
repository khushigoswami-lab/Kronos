# PPT Round 5 — Plan-Accumulator Session

> **Mode**: This session ONLY accumulates new tasks into the round-5 plan. Execution + verification happen in a SEPARATE chat session, same as Round 4.
>
> **Predecessor**: [docs/plans/2026-05-03-ppt-round4-fixes.md](../../d--Projects-GoGreen/docs/plans/2026-05-03-ppt-round4-fixes.md). Per Sasha as of 2026-05-04, Round 4 is "almost done"; the round-4 execution chat is partway through merging M6a/M6b/M7/M8/M9.

---

## Pre-flight (FIRST step for the execution chat — do this BEFORE any Round 5 work)

### Round 4 baseline audit

Confirm what actually landed from Round 4 so Round 5 doesn't plan against a false baseline. Dispatch a subagent to run:

1. `git fetch gitlab && git log --oneline -50 gitlab/main` — find merge commits for Round 4 branches:
   - `fix/ppt-round4-title-sponsor-and-numbering` (M6a)
   - `fix/ppt-round4-typo-audio-bg-photo` (M6b)
   - `feat/silver-sponsor-restructure` (M7)
   - `feat/power-slot-slides` (M8)
   - `feat/fff-and-birthday-slides` (M9)
2. Query MR list via GitLab API at `https://192.168.2.30/api/v4/projects/1/merge_requests?state=merged` (curl with `-k` + `PRIVATE-TOKEN`).
3. For each shipped MR, prod-verify the headline assertion from the Round 4 plan's "End-to-end PPT verification" section (slide 4 = Title Sponsor name only; slide_03a = Birthday Announcement; slide_07a-f = silver sponsor cards; etc.).
4. Report:
   - **SHIPPED + VERIFIED**: which Round 4 MRs are live and pass their checks.
   - **SHIPPED + REGRESSION**: any that merged but failed verification — these block Round 5 dependent work.
   - **NOT SHIPPED**: any still in-flight — these block Round 5 dependent work.
5. Specifically gate Round 5 on:
   - **C26 (Silver Sponsor A–F render check)** requires **M7 shipped**. Investigation (2026-05-04) showed the 6 catalog entries (`slide_07a_silver_sponsor_a` … `slide_07f_silver_sponsor_f`) are NOT in main's `ppt-service/meeting_config.py` — strongly suggesting M7 hasn't merged. If M7 is still in-flight, halt C26 and ship M11 + the C25 portion of M12 first; loop back to C26 after M7 lands.

If any block exists, the execution chat halts and reports back to the user with options.

---

## Verification baseline (filled by execution chat after audit)

| Round 4 MR | Tasks | Status (TBD) | Verification result (TBD) |
|---|---|---|---|
| M6a | C7-followup, C9-investigation | TBD | TBD |
| M6b | C13, C14, C15, C16 | TBD | TBD |
| M7 | C17 (Silver Sponsor A–F restructure) | TBD | TBD |
| M8 | C18 (Power Slot) | TBD | TBD |
| M9 | C19 (FFF), C20 (Birthday Announcement) | TBD | TBD |

---

# Round 5 Implementation Plan

## Context

Round 5 covers 9 changes across uploads, sponsor-card visual treatment, rendering bugs, slide-numbering accuracy, and Silver Sponsor A-F polish:

- **C21** Slide-content uploads fail on 450–500MB videos with "network error". Investigation (2026-05-04) shows: video cap = 600MB in [src/lib/uploads/slide-content-upload.mjs](../../d--Projects-GoGreen/src/lib/uploads/slide-content-upload.mjs):11 (already covers 500MB ✓); route timeout = 300s in [src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts](../../d--Projects-GoGreen/src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts):30 (already generous ✓); BUT (a) `proxyClientMaxBodySize: 629145600` exists in worktree `fix-persist-hotfixes/next.config.ts:39` and is **MISSING from main `next.config.ts`** — likely smoking gun; (b) [src/app/(dashboard)/slide-manager/fields/upload.ts](../../d--Projects-GoGreen/src/app/(dashboard)/slide-manager/fields/upload.ts) `uploadFileWithProgress()` lines 54-108 has **ZERO retry logic** — a single network blip = permanent failure surfacing as "Network error". Apply uniformly to ALL slide attachments (image / video / pptx) per user spec.

- **C22 + C23 + C24** Replace MEMBER_NAME-style render of Title Sponsor + ALL 13 President slides + Leadership Team + Networking Education + Vice President with a NEW shared "sponsor-card" visual treatment that **mirrors the gold sponsor card structure**. Per user spec (2026-05-04 follow-up), the card has exactly **4 text boxes + 1 image**:
  1. **Slide title** at the top — FIXED PER SLIDE (e.g. "Title Sponsor", "President", "Leadership Team", "Networking Education", "Vice President")
  2. **Image** (member photo) — fixed position, mirrors gold sponsor placement
  3. **Member name** with the decorative dash directly above it — RED bold, near bottom
  4. **Configurable text slot** — per role-mapping displayMode:
     - `COMPANY_INFO` → shows member's company
     - `ROLE_TITLE` → shows the role's text label (blank if role text is blank)
     - `MEMBER_NAME` → blank
  This satisfies all 3 use cases (Role / Company / Blank) without adding a new field — leverages the existing displayMode + role text fields. Execution chat reuses the EXACT positions/sizes from the existing gold sponsor card (or `sponsor_video_sequence` per-sponsor card) so the visual is identical.

- **C25** "Please Keep Phones on Silent" slide (`slide_17c_phones_on_silent`) appears in the slide-numbering UI but is missing from the rendered deck. Investigation (2026-05-04) shows: type = `DATA_DRIVEN`, template = `image_slide` ([ppt-service/templates_misc.py](../../d--Projects-GoGreen/ppt-service/templates_misc.py) lines 542-579). If `os.path.exists(image_path)` returns false (e.g. admin never uploaded), `build_image_slide` still emits a slide but it's blank/title-only — not visually present. Likely root cause: admin enabled the slide but didn't upload an image. Need to investigate prod state + decide fix path.

- **C26** Same investigation for the new Silver Sponsor A–F slides (`slide_07a_silver_sponsor_a` … `slide_07f_silver_sponsor_f`) shipped in Round 4 M7. **Per user 2026-05-04: M7 has been deployed** — C26 is unblocked. Execution chat: verify slide-numbering UI shows the 6 slides AND they render in the deck when admin assigns members. If render fails, trace `designation-core.mjs::emitSponsorSequence` → Python `sponsor_video_sequence` template.

- **C27** Slide-numbering accuracy + drag-to-reorder bugs across /slide-manager. User reports: (a) drag-to-reorder doesn't sync correctly with actual slide numbers in the rendered deck — need full audit per slide; (b) **multi-page slide copies (e.g. `slide_03a_birthdays__2`, `slide_07a_silver_sponsor_a__2`) are missing numbers in /slide-manager UI**. Spec: every actively-rendered slide (including __2/__3 splits) must show a number. Two-part fix: (1) audit + repair drag-order → DB → render-order pipeline; (2) extend slide-numbering computation to enumerate multi-page splits with explicit per-page positions.

- **C28** Silver Sponsor A-F slide titles in the rendered deck currently show "Silver Sponsor A", "Silver Sponsor B", etc. Should show just **"Silver Sponsor"** for all 6 — the A-F suffix is an internal role label, not user-facing. Role names in /designations stay as-is (admin needs the differentiation when assigning). Only the rendered slide title changes.

- **C29** Silver Sponsor A-F video slides currently get their video from `MemberProfile.productServiceVideo` (set on the member's profile). Per user spec (2026-05-04), switch to **per-slide admin upload via /slide-manager** — admin uploads ONE video per silver-sponsor-X slide; the deck uses that. If no video uploaded, the video slide is omitted (only the card slide renders). Profile-based video source is no longer used for Silver A-F. Scope: Silver A-F only (Gold/Title don't have video slides today).

## Strategy

Bundle into FIVE MRs:

| MR | Branch | Worktree | Changes | Notes |
|---|---|---|---|---|
| **M10** | `fix/upload-resilience` | `.worktrees/upload-resilience/` | C21 | Independent; ships anytime. Touches `next.config.ts` + `slide-content-upload.mjs` + `upload.ts`. Quick win. |
| **M11** | `feat/sponsor-card-layout` | `.worktrees/sponsor-card-layout/` | C22, C23, C24 | New Python template + buildSlideData branch + 5-role displayMode/templateKey migration. Largest visual change of the round. |
| **M12** | `fix/missing-slide-investigations` | `.worktrees/missing-slides/` | C25, C26 | Same-MR per user spec: investigation subagent runs first, then fix subagent. **C26 unblocked 2026-05-04** (M7 deployed per user). |
| **M13** | `fix/slide-numbering-accuracy` | `.worktrees/slide-numbering/` | C27 | Audit drag-to-reorder + multi-page numbering across ALL slides. Investigation-then-fix in same MR. |
| **M14** | `feat/silver-sponsor-polish` | `.worktrees/silver-sponsor-polish/` | C28, C29 | Slide title rename + per-slide video upload for Silver A-F. Touches catalog + slide-manager UI + sponsor_video_sequence template. |

**Order**: M10 first (smallest, lowest-coupling, ships in hours). M11 in parallel after M10 starts. M12 → M13 sequentially (both touch slide-render pipeline). M14 after M12 (shares Silver A-F files; easier to review M12's investigation findings before extending). All five are safe to fan out as parallel worktrees but deploy sequentially.

---

## MR M10 — C21 Upload Resilience

### Findings to act on (from investigation 2026-05-04)

| # | Finding | Source |
|---|---|---|
| 1 | `proxyClientMaxBodySize: 629145600` (600MB) is in worktree `fix-persist-hotfixes/next.config.ts:39` but MISSING from main `next.config.ts`. Likely smoking gun. | Explorer report 2026-05-04 |
| 2 | `uploadFileWithProgress()` has NO retry on `xhr.onerror` — single attempt only | [src/app/(dashboard)/slide-manager/fields/upload.ts](../../d--Projects-GoGreen/src/app/(dashboard)/slide-manager/fields/upload.ts):54-108 |
| 3 | Per-extension caps: image=10MB, video=600MB, pptx=250MB | [src/lib/uploads/slide-content-upload.mjs](../../d--Projects-GoGreen/src/lib/uploads/slide-content-upload.mjs):10-12 |
| 4 | Route timeout = 300s (5 min) — adequate ✓ | [route.ts](../../d--Projects-GoGreen/src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts):30 |
| 5 | No Traefik timeout overrides — inherits defaults ✓ | docker-compose.yml |
| 6 | No tus / chunked / resumable code in repo | grep results |

### Locked design (per AskUserQuestion 2026-05-04)

- **No tus.io / chunked uploads** (user explicitly rejected long-disconnect resilience). Use simple XHR with auto-retry on transient network errors only.
- **Restore + bump proxy cap**: add `proxyClientMaxBodySize: 1073741824` (1GB) to main `next.config.ts`.
- **Bump per-extension caps**: image=50MB, video=1GB (1073741824 bytes), pptx=500MB. One universal upper bound = 1GB.
- **Add retry logic**: 3 retries with exponential backoff (1s, 2s, 4s) on `xhr.onerror` and HTTP 502/503/504. Reset progress to 0% on retry. Show "Retrying upload (attempt N of 3)…" toast + visual progress reset. After 3 retries, surface the original error.
- **Apply to ALL slide attachments**: image, video, .pptx — use the same retry-wrapped helper everywhere.

### Files

- **Modify** [next.config.ts](../../d--Projects-GoGreen/next.config.ts) — add (or restore) `proxyClientMaxBodySize: 1073741824`. Verify the server config object exists; add the field next to `experimental` or wherever appropriate per Next.js 16 schema.
- **Modify** [src/lib/uploads/slide-content-upload.mjs](../../d--Projects-GoGreen/src/lib/uploads/slide-content-upload.mjs) lines 10-12 — bump caps:
  ```javascript
  export const IMAGE_MAX_BYTES = 50 * 1024 * 1024;       // 50 MB
  export const VIDEO_MAX_BYTES = 1024 * 1024 * 1024;     // 1 GB
  export const PPTX_MAX_BYTES = 500 * 1024 * 1024;       // 500 MB
  ```
- **Modify** [src/app/(dashboard)/slide-manager/fields/upload.ts](../../d--Projects-GoGreen/src/app/(dashboard)/slide-manager/fields/upload.ts) — wrap `uploadFileWithProgress` in a retry helper:
  ```typescript
  export async function uploadFileWithProgress(opts) {
    const MAX_RETRIES = 3;
    const BACKOFF_MS = [1000, 2000, 4000];
    let lastError;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      if (attempt > 0) {
        opts.onRetry?.({ attempt, max: MAX_RETRIES });
        await sleep(BACKOFF_MS[attempt - 1]);
        opts.onProgress?.(0);  // visual reset
      }
      try {
        return await uploadFileWithProgressInner(opts);  // existing XHR body
      } catch (err) {
        lastError = err;
        if (!isRetryableError(err)) throw err;
      }
    }
    throw lastError;
  }
  function isRetryableError(err) {
    if (err.name === "NetworkError") return true;
    if (err.status && [502, 503, 504].includes(err.status)) return true;
    return false;
  }
  ```
- **Modify** the field components that call `uploadFileWithProgress` (PptxUploadField, etc.) — pass an `onRetry` callback that surfaces a toast.
- **Verify** that [src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts](../../d--Projects-GoGreen/src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts) honors the new caps from `slide-content-upload.mjs` — should already (single source of truth) but confirm.

### Tests (TDD)

- **Create** `tests/unit/upload-retry.test.mjs`:
  1. Failing test: `uploadFileWithProgress` throws NetworkError once, then succeeds → expect upload to succeed after 1 retry.
  2. Failing test: throws NetworkError 4 times → expect failure surfaced after 3 retries.
  3. Failing test: HTTP 502 → retry; HTTP 400 → fail immediately.
  4. Failing test: `onRetry` callback fires with correct `{attempt, max}` payload.
  5. Failing test: `onProgress(0)` is called between retries.
- **Manual verification on local stack**:
  1. `docker compose up -d`
  2. /slide-manager → upload National Anthem 450MB video into the slide → confirm success
  3. Disconnect Wi-Fi for 2s mid-upload → reconnect → confirm retry succeeds
  4. Test 1GB video upload (mock with `dd if=/dev/zero of=test.mp4 bs=1M count=1024`)

### M10 pre-push gate

```bash
cd .worktrees/upload-resilience
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

### M10 push + MR

```bash
git push -u gitlab fix/upload-resilience
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"fix/upload-resilience","target_branch":"main",
       "title":"fix(upload): C21 resilience — proxy 1GB cap + per-ext bumps + retry wrapper",
       "description":"See plan section M10.","remove_source_branch":true}'
```

---

## MR M11 — C22+C23+C24 Sponsor-Card Layout

### Findings to act on (from gold-sponsor exploration 2026-05-04)

| # | Finding | Source |
|---|---|---|
| 1 | The "company-in-black + dash + name-at-bottom + photo" look user described = the legacy bottom-weighted layout in single_person template | [ppt-service/templates_person.py](../../d--Projects-GoGreen/ppt-service/templates_person.py):199-268 |
| 2 | The decorative dash is a hardcoded MSO_SHAPE.RECTANGLE drawn at (4.90", 4.50"), 0.84" × 0.05", filled RED, no border | [templates_person.py](../../d--Projects-GoGreen/ppt-service/templates_person.py):242-250 |
| 3 | Actual "gold_sponsor" template = multi_person grid (NOT what user described) | [meeting_config.py](../../d--Projects-GoGreen/ppt-service/meeting_config.py):85-95 |
| 4 | `sponsor_video_sequence` template renders a per-sponsor card matching user's description (used by Silver Sponsor A–F per Round 4 M7, Silver Sponsor 2/3 pre-Round-4) — the card portion is a strong reuse candidate | Round 4 plan + designation-core.mjs |
| 5 | The 5 affected roles' current state: | role-defaults.mjs / seedRoleDefaults.ts |
|   | — Title Sponsor: single_person, displayMode=MEMBER_NAME (post R4 M6a C7-followup) | |
|   | — President: single_person, displayMode=MEMBER_NAME (post R2 C1) | |
|   | — Leadership Team: MEMBER_NAME (post R3 C5+C11) | |
|   | — Networking Education: MEMBER_NAME (post R3 C10) | |
|   | — Vice President: ROLE_TITLE per current seedRoleDefaults | |
| 6 | All 13 President slide IDs (note: 13, not 12 — slide_91_president_announcement_13 exists): slide_04, slide_10, slide_16, slide_24, slide_27, slide_36, slide_38, slide_41, slide_48, slide_64, slide_68, slide_75, slide_91 | [meeting_config.py](../../d--Projects-GoGreen/ppt-service/meeting_config.py) |

### Locked design — REUSE existing legacy bottom-weighted layout (templates_person.py:199-268)

Per gold-sponsor deep-dive (2026-05-04 v2): the visual Sasha is describing already exists as the **legacy bottom-weighted layout** inside `build_single_person_slide()` ([ppt-service/templates_person.py](../../d--Projects-GoGreen/ppt-service/templates_person.py) lines 199-268). It activates today when `single_person` is called with only `subtitle` (no `company` + no `category`). It draws: photo on left, configurable text in mid-right area, the red dash rectangle, and the member name at the bottom — exactly the 4-element shape Sasha wants. The slide title comes from the standard slide-title helper at the top (already present on every slide).

**Implementation strategy** — TWO options; execution chat picks the cleaner one after reading the code:

- **Option A (preferred — minimal new code)**: Extract the legacy bottom-weighted block (templates_person.py:199-268) into a reusable function `_build_bottom_weighted_layout(slide, data)` and create a thin new template `sponsor_card` that:
  1. Calls the standard slide-title helper with `data["title"]`.
  2. Calls `_build_bottom_weighted_layout` with the photo, configurable text, and name.
  This avoids drift between single_person and sponsor_card.

- **Option B**: Make `sponsor_card` a NEW module `ppt-service/templates_sponsor_card.py` that copies the bottom-weighted block verbatim with whatever cleanup makes sense. Riskier — code duplication.

**Exact dimensions to reuse from templates_person.py:199-268** (verbatim, no re-design):

| Element | X | Y | Width | Height | Font | Color | Bold | Source line |
|---|---|---|---|---|---|---|---|---|
| Photo | 0.55" | 1.50" | 3.8" | 4.5" | — | — | — | :141-145 |
| Configurable text (subtitle slot) | 5.0" | ~4.10" | 7.5" | 0.40" | 24pt | BLACK | YES | :220-228 (verify exact Y) |
| **Red dash** | 4.90" | 4.50" | 0.84" | 0.05" | — | RED | — | :243-250 (MSO_SHAPE.RECTANGLE) |
| Member name | 5.0" | 4.62" | 7.5" | 0.95" | 28pt RED | RED | YES | :253-265 |
| Slide title (separate helper) | header zone | top | full width | header height | header style | per theme | — | existing slide-title path |

**Data contract** for the new template (passed by Node generator):
```python
data = {
    "title": "Title Sponsor",          # fixed per slide; from meeting_config slide label
    "name": "Dhruv Shah",              # member name
    "photo": "/uploads/.../photo.jpg", # absolute path
    "subtitle": "Satva Gold Limited",  # configurable; see displayMode resolution below
}
```

**`subtitle` computed by Node generator** based on RoleSlideMapping displayMode:
- `COMPANY_INFO` → subtitle = member's company name (from MemberProfile.companyName fallback Member.company)
- `ROLE_TITLE` → subtitle = the role's text field (blank if role text is empty)
- `MEMBER_NAME` → subtitle = "" (renders blank slot)

**Add to template registry**:
- [ppt-service/slide_templates.py](../../d--Projects-GoGreen/ppt-service/slide_templates.py) `TEMPLATE_MAP` — register `'sponsor_card': build_sponsor_card_slide`.
- [ppt-service/meeting_config.py](../../d--Projects-GoGreen/ppt-service/meeting_config.py) — no schema change needed; the 5 affected slides are DESIGNATION type and pick templateKey from RoleSlideMapping (existing pattern).

**Migration: flip the 5 roles' RoleSlideMapping rows** to `templateKey = "sponsor_card"`. Per chapter, idempotent. Default displayMode per role:
- Title Sponsor → COMPANY_INFO (subtitle = "Satva Gold Limited")
- President → ROLE_TITLE (role text = "President")
- Vice President → ROLE_TITLE (role text = "Vice President")
- Leadership Team → ROLE_TITLE (admin sets the position label per chapter)
- Networking Education → ROLE_TITLE (admin sets the role text per chapter)
- Admin can flip displayMode per chapter via /designations after migration.

### Files

- **Create** `ppt-service/templates_sponsor_card.py` — `build_sponsor_card_slide(prs, data)` reading `data["top_text"]`, `data["name"]`, `data["photo"]`.
- **Modify** [ppt-service/slide_templates.py](../../d--Projects-GoGreen/ppt-service/slide_templates.py) — register `'sponsor_card': build_sponsor_card_slide`.
- **Modify** [ppt-service/meeting_config.py](../../d--Projects-GoGreen/ppt-service/meeting_config.py) — add template entry if needed for catalog completeness.
- **Modify** [src/lib/ppt-slides.ts](../../d--Projects-GoGreen/src/lib/ppt-slides.ts) `SLIDE_CATALOG` — verify the affected slide entries support `sponsor_card` templateKey via RoleSlideMapping (DESIGNATION type already supports per-mapping templateKey override).
- **Modify** [src/lib/ppt/types.ts](../../d--Projects-GoGreen/src/lib/ppt/types.ts) `buildSlideData` — add `sponsor_card` branch:
  ```typescript
  if (templateKey === "sponsor_card") {
    let topText = "";
    if (displayMode === "COMPANY_INFO") topText = profile?.companyName ?? member.company ?? "";
    else if (displayMode === "ROLE_TITLE") topText = roleTitleText ?? "";
    // MEMBER_NAME → topText stays ""
    return { top_text: topText, name: fullName(m), photo: photo(m) };
  }
  ```
- **Modify** [src/lib/role-defaults.mjs](../../d--Projects-GoGreen/src/lib/role-defaults.mjs) + [src/lib/seedRoleDefaults.ts](../../d--Projects-GoGreen/src/lib/seedRoleDefaults.ts) — flip the 5 roles' default `templateKey` to `"sponsor_card"` and set displayMode per the locked spec.
- **Create** `prisma/migrations/20260505_sponsor_card_template/migration.sql`:
  ```sql
  -- C22+C23+C24 (2026-05-05) — flip 5 roles to sponsor_card template.
  -- Idempotent. Re-running is a no-op for chapters already updated.
  UPDATE "RoleSlideMapping" rsm
  SET "templateKey" = 'sponsor_card', "displayMode" = subq.target_mode::"SlideDisplayMode"
  FROM "RoleDefinition" rd,
       (VALUES
         ('title-sponsor',         'COMPANY_INFO'),
         ('president',             'ROLE_TITLE'),
         ('vice-president',        'ROLE_TITLE'),
         ('leadership-team',       'ROLE_TITLE'),
         ('leadership-team-st',    'ROLE_TITLE'),
         ('networking-education',  'ROLE_TITLE')
       ) AS subq(slug, target_mode)
  WHERE rsm."roleDefinitionId" = rd.id
    AND rd.slug = subq.slug
    AND (rsm."templateKey" IS DISTINCT FROM 'sponsor_card' OR rsm."displayMode"::text IS DISTINCT FROM subq.target_mode);
  ```
  (Verify slug list against actual seedRoleDefaults — leadership-team / leadership-team-st are both per Round 3 C11 hotfix; confirm via grep.)

### Tests (TDD)

- **Create** `ppt-service/tests/test_sponsor_card.py`:
  1. Failing test: `build_sponsor_card_slide({top_text: "Satva Gold Limited", name: "Dhruv Shah", photo: "/path"})` produces a slide with photo on left, top text in BLACK at top of right column, red rectangle dash, name in RED at bottom of right column.
  2. Failing test: empty `top_text` → top slot is blank; dash + name still render.
  3. Failing test: long top_text triggers fit-ladder font shrink.
- **Create** `tests/unit/sponsor-card-buildSlideData.test.mjs`:
  1. Failing test: buildSlideData with `templateKey="sponsor_card"`, `displayMode=COMPANY_INFO` → top_text = company.
  2. Failing test: with `displayMode=ROLE_TITLE` + role text "President" → top_text = "President".
  3. Failing test: with `displayMode=ROLE_TITLE` + role text "" → top_text = "".
  4. Failing test: with `displayMode=MEMBER_NAME` → top_text = "".
- **Create** `tests/unit/seed-role-defaults-sponsor-card.test.mjs`:
  1. Failing test: each of the 5 roles in DEFAULT_ROLES has templateKey="sponsor_card" + correct default displayMode.

### TDD steps
1. Add the 3 unit-test files above with failing assertions.
2. Run tests; confirm all fail.
3. Implement `build_sponsor_card_slide` in Python.
4. Implement `buildSlideData` sponsor_card branch in Node.
5. Update role-defaults.mjs + seedRoleDefaults.ts.
6. Write migration; run locally; confirm 5-role rows updated.
7. Tests pass.
8. Manual: docker compose up; /ppt-builder → Auto Generate; open deck, scan slide 5 (Title Sponsor), slides 4/10/16/24/27/36/38/41/48/64/68/75/91 (President), slide 11 (Leadership Team), slide 35 (Networking Ed), VP slide. Confirm sponsor-card layout on each.

### M11 pre-push gate

```bash
cd .worktrees/sponsor-card-layout
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
cd ppt-service && python -m pytest tests/test_sponsor_card.py -v && cd ..
```

### M11 push + MR

```bash
git push -u gitlab feat/sponsor-card-layout
curl -k -s -X POST "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  -d '{"source_branch":"feat/sponsor-card-layout","target_branch":"main",
       "title":"feat(ppt): C22+C23+C24 sponsor-card template for Title Sponsor + President + LT + NE + VP",
       "description":"See plan section M11.","remove_source_branch":true}'
```

---

## MR M12 — C25 Phones on Silent + C26 Silver Sponsor A–F Investigations

### Locked: investigate first, fix in same MR (per user spec 2026-05-04)

The execution chat dispatches investigation subagents in WAVE 1, then a fix subagent in WAVE 2 once root causes are known. Both ride in the same MR.

### Wave 1 — Investigation subagents (parallel)

#### C25 investigation

Goal: confirm why `slide_17c_phones_on_silent` shows in slide-numbering UI but doesn't appear in the rendered prod deck.

Subagent prompt sketch:
1. SSH into prod and dump the `SlideDefinition.config` for `slide_17c_phones_on_silent` for the Kronos chapter:
   ```sql
   SELECT "config" FROM "SlideDefinition"
   WHERE "chapterId" = '612ceca3-d861-473f-981e-45e24f249c9b' AND "slideId" = 'slide_17c_phones_on_silent';
   ```
2. If `config.image` (or `config.photo`, verify field name) is empty/null → root cause is missing upload. Confirm `should_render_slide()` ([app.py](../../d--Projects-GoGreen/ppt-service/app.py):640) returns True.
3. Generate a small test deck with the slide enabled but no image; verify the slide IS in the deck but blank.
4. Check whether `ppt-service/static/assets/` has a default `phones-silent.png` or similar that could serve as a fallback.
5. Report: actual config state on prod + whether default image exists + recommended fix.

#### C26 investigation

**Hard-blocked on M7 shipped**. If baseline audit shows M7 not yet merged, halt C26 and ship M11 + the C25 portion of M12 first; loop back to C26 after M7 lands.

If M7 is shipped:
1. Confirm slide IDs `slide_07a_silver_sponsor_a` … `slide_07f_silver_sponsor_f` exist in main `meeting_config.py` and `ppt-slides.ts`.
2. Confirm RoleSlideMapping rows exist for the 6 silver-sponsor-a..f roles via DB query.
3. Check slide-numbering UI on prod for the Kronos chapter — do the 6 sponsor slides show with the expected counts?
4. Generate a test deck with at least 1 sponsor assigned to silver-sponsor-a — does the deck contain the rendered card + video pair?
5. If not, trace the render path: [src/lib/ppt/generators/designation-core.mjs](../../d--Projects-GoGreen/src/lib/ppt/generators/designation-core.mjs) `emitSponsorSequence` → Python `sponsor_video_sequence` template.
6. Report: shipped state + render result + identified bug if any.

### Wave 2 — Fix subagent

Per the root causes identified, implement fixes:

**C25 fix candidates** (pick one based on investigation):
- (a) **Default static image**: ship `ppt-service/static/assets/phones-silent.png` (provide an asset or generate one); modify `build_image_slide` to fall back to it when admin's image is missing.
- (b) **Skip slide when no image**: change `should_render_slide()` (or the upstream Node generator) to omit `slide_17c_phones_on_silent` from the payload when its config has no image. Slide-numbering already handles count=0 → hidden in UI per existing logic.
- (c) **UI warning in slide-manager**: when admin enables the slide without uploading an image, show an inline warning. Doesn't fix the deck render bug but prevents future occurrences.
- **Decision rule**: if user wants the slide to be "always there" → (a). If user wants slide-numbering to reflect reality → (b). Recommended: ship (a) + (c) for best UX.

**C26 fix candidates**:
- TBD per investigation findings. Likely a missing migration row, a typo in a slug, or a render-path bug.

### Files (placeholder; finalized after Wave 1)

- Possibly: `ppt-service/templates_misc.py` `build_image_slide` — add default-image fallback
- Possibly: `ppt-service/static/assets/phones-silent.png` (new asset)
- Possibly: `src/lib/ppt/generators/rules-based.ts` or [src/lib/ppt/build-enabled-dict.mjs](../../d--Projects-GoGreen/src/lib/ppt/build-enabled-dict.mjs) — skip-slide-when-no-image logic
- Possibly: `src/app/(dashboard)/slide-manager/*` — warning UI
- C26 files TBD per Wave 1 results

### M12 pre-push gate + push + MR (standard pattern)

---

## MR M13 — C27 Slide-Numbering Accuracy + Drag-to-Reorder Audit

### Locked: investigate every slide, fix in same MR

User reports two related bugs in /slide-manager:
1. **Drag-to-reorder doesn't sync correctly** with actual slide numbers in the rendered deck. Need to audit each and every slide.
2. **Multi-page slide copies are missing numbers** in the slide-manager UI. Examples: `slide_03a_birthdays__2`, `slide_07a_silver_sponsor_a__2`, any RULES_BASED slide that paginates. User spec: every actively-rendered slide should have a position number.

### Wave 1 — Investigation subagents (parallel)

#### C27.1 — Drag-to-reorder pipeline audit

Goal: confirm that dragging a slide in /slide-manager updates the actual deck render order.

Subagent prompt sketch:
1. Trace the drag handler from [src/app/(dashboard)/slide-manager/page.tsx](../../d--Projects-GoGreen/src/app/(dashboard)/slide-manager/page.tsx) (uses dnd-kit per Round 4 exploration) → mutation → API call.
2. Find the reorder API: [src/app/api/chapters/[chapterId]/slide-definitions/reorder/route.ts](../../d--Projects-GoGreen/src/app/api/chapters/[chapterId]/slide-definitions/reorder/route.ts) — confirm it updates `SlideDefinition.displayOrder`.
3. Trace the deck-render path: [src/app/api/chapters/[chapterId]/slide-definitions/route.ts](../../d--Projects-GoGreen/src/app/api/chapters/[chapterId]/slide-definitions/route.ts) returns rows ordered by `displayOrder ASC`.
4. Confirm that the deck generator iterates SlideDefinition in displayOrder sequence and respects this.
5. **CRITICAL**: check whether `meeting_config.py`'s `order` field overrides the DB's displayOrder. If yes, drag changes in /slide-manager are silently overridden by the static order — that's the bug.
6. Pick a small test chapter; drag 3 slides into a new order; regenerate the deck; confirm the deck slides appear in the dragged order.
7. Report:
   - Is drag accurately reflected in the deck? Yes / No.
   - If No: where does the order get overridden? File:line.
   - Are there special-case slides (e.g. weekly_presentation always at fixed position regardless of displayOrder)? List them.

#### C27.2 — Multi-page numbering audit

Goal: confirm that slide-numbering UI shows numbers for every actively-rendered slide, including paginated copies (`__2`, `__3`).

Subagent prompt sketch:
1. Read [src/lib/ppt/slide-numbering.ts](../../d--Projects-GoGreen/src/lib/ppt/slide-numbering.ts) `fetchSlideNumbering` and [src/lib/ppt/slide-numbering.mjs](../../d--Projects-GoGreen/src/lib/ppt/slide-numbering.mjs) — understand current numbering output shape (probably returns `Record<slideId, {start, end}>`).
2. For each slide type that paginates:
   - **DESIGNATION slides** with maxPerSlide < total assigned (e.g. silver-sponsors with 8+ assignees): numbering should show range like `{start: 5, end: 6}` for slide_07_silver_sponsors. But does it surface the second page (slide_07_silver_sponsors__2) as a discrete entry in the UI?
   - **RULES_BASED slides** that paginate (e.g. champions, palms, birthdays): same question.
   - **Sponsor video sequence** (silver-sponsor A-F): each role auto-expands to (card + video) = 2 slides. Are both surfaced in UI?
3. Compare: list of slide IDs that the deck generator emits (including __2, __3 suffixes) vs list of slide IDs surfaced in /slide-manager numbering UI. Report any discrepancies.
4. Spot-check on prod: call the slide-numbering API for the Kronos chapter and dump the response. Compare against the actual deck slide count + IDs.
5. Report:
   - Per slide type: does numbering UI show all rendered pages? Yes / No.
   - List of slide IDs that render but aren't numbered.
   - Root cause: which function omits the multi-page enumeration.

### Wave 2 — Fix subagent (per investigation)

**C27.1 fix** (per root cause):
- If `meeting_config.py` order overrides DB displayOrder → change render path to prefer DB displayOrder (with config order as fallback for unseeded slides).
- If reorder API has a bug → fix the patch logic.
- If specific slide types are pinned (e.g. weekly_presentation) → either honor the pinning explicitly OR allow drag to override.

**C27.2 fix**:
- Extend `fetchSlideNumbering` to enumerate per-page entries for paginated slides. Return shape becomes:
  ```typescript
  Record<slideId | `${slideId}__${pageNum}`, { start: number; end: number }>
  ```
- Update /slide-manager UI to display per-page entries (e.g. `slide_03a_birthdays` shows position 4; `slide_03a_birthdays__2` shows position 5).
- Confirm the UI's slide list iterator includes the synthetic page rows (they're not in SlideDefinition table — they're computed at render time).

### Files (placeholder; finalized after Wave 1)

- Likely: [src/lib/ppt/slide-numbering.ts](../../d--Projects-GoGreen/src/lib/ppt/slide-numbering.ts) + [.mjs](../../d--Projects-GoGreen/src/lib/ppt/slide-numbering.mjs) — extend pagination enumeration
- Likely: [src/app/(dashboard)/slide-manager/page.tsx](../../d--Projects-GoGreen/src/app/(dashboard)/slide-manager/page.tsx) — render synthetic page rows
- Possibly: [src/app/api/chapters/[chapterId]/slide-definitions/reorder/route.ts](../../d--Projects-GoGreen/src/app/api/chapters/[chapterId]/slide-definitions/reorder/route.ts) — drag-order bug fix
- Possibly: deck generator (find via grep) — switch from config.order to DB displayOrder
- Tests: `tests/unit/slide-numbering-pagination.test.mjs` (new); extend [tests/unit/build-enabled-dict.test.mjs](../../d--Projects-GoGreen/tests/unit/build-enabled-dict.test.mjs)

### Verification

1. /slide-manager: drag slide_46_weekly_presentation to position 2; regenerate deck; confirm weekly cards appear at deck positions 2, 3, 4… (after the 2 slides preceding).
2. /slide-manager: enable slide_03a_birthdays with 9 birthdays in window; regenerate; confirm UI shows BOTH `slide_03a_birthdays` AND `slide_03a_birthdays__2` as separate entries with sequential numbers.
3. Same for silver-sponsor-a (card + video pair): UI shows 2 entries with sequential numbers.
4. End-to-end: count deck slides + count slide-numbering UI entries — must be EQUAL.

### M13 pre-push gate + push + MR (standard pattern)

---

## MR M14 — C28 Silver Sponsor Title Rename + C29 Per-Slide Video Upload

### Locked design (per AskUserQuestion 2026-05-04)

**C28** — Slide title for all 6 silver-sponsor-X card slides should render as "Silver Sponsor" (not "Silver Sponsor A/B/C/D/E/F"). Role names in /designations stay as-is — only the rendered slide title changes.

**C29** — Per-slide video upload for Silver A-F:
- Each of the 6 silver-sponsor-X slide entries gets a `video` field admin can upload via /slide-manager.
- Video stored at `SlideDefinition.config.video_path` (per-slide, per-chapter).
- Render path consumes from slide config — NOT from `MemberProfile.productServiceVideo` for these slides.
- If no video uploaded, the video slide is OMITTED from the deck (only the card slide renders for that role).
- Scope: Silver A-F only. Gold/Title sponsors do not get video slides in this round.

### Files

#### C28 — Title rename

- **Modify** [ppt-service/meeting_config.py](../../d--Projects-GoGreen/ppt-service/meeting_config.py) — change the `label` field for slide_07a..07f from "Silver Sponsor A/B/.../F" to "Silver Sponsor". (Verify whether the rendered slide title comes from this label or from the role name; the explorer report should clarify.)
- **Modify** [src/lib/ppt-slides.ts](../../d--Projects-GoGreen/src/lib/ppt-slides.ts) `SLIDE_CATALOG` — same label change for the 6 entries.
- **If rendered title comes from role name** (not slide label): modify [src/lib/role-defaults.mjs](../../d--Projects-GoGreen/src/lib/role-defaults.mjs) + [src/lib/seedRoleDefaults.ts](../../d--Projects-GoGreen/src/lib/seedRoleDefaults.ts) to introduce a separate `displayName` field per role (e.g. `name: "Silver Sponsor A"` for /designations + `displayName: "Silver Sponsor"` for the deck). Add migration to backfill displayName=NULL → fallback to existing behavior for un-affected roles.
- **Alternative simpler fix** (preferred if it works): in the Node generator that builds the slide title, hard-map silver-sponsor-{a..f} role slugs to "Silver Sponsor". Single-line change, no schema migration.

#### C29 — Per-slide video upload

- **Modify** [ppt-service/meeting_config.py](../../d--Projects-GoGreen/ppt-service/meeting_config.py) — for slide_07a..07f catalog entries, add a `video` field:
  ```python
  "fields": [
    {"key": "video_path", "label": "Sponsor Video", "type": "video"}
  ]
  ```
- **Modify** [src/lib/ppt-slides.ts](../../d--Projects-GoGreen/src/lib/ppt-slides.ts) — verify the 6 SLIDE_CATALOG entries surface the field correctly (DESIGNATION type with config schema).
- **Modify** [src/lib/ppt/generators/designation-core.mjs](../../d--Projects-GoGreen/src/lib/ppt/generators/designation-core.mjs) `emitSponsorSequence()` — change video source: instead of `member.profile.productServiceVideo`, read from the slide's `SlideDefinition.config.video_path`. If null/missing → don't emit the video unit (only the card unit renders).
- **Modify** the slide-manager UI — verify the video upload field renders for slide_07a..07f. Reuse the existing video upload field type used by other slides (e.g. weekly_presentation video). If a new field type is needed, create one mirroring [src/app/(dashboard)/slide-manager/fields/PptxUploadField.tsx](../../d--Projects-GoGreen/src/app/(dashboard)/slide-manager/fields/PptxUploadField.tsx) but accepting video MIME types.
- **Migration** `prisma/migrations/20260506_silver_sponsor_video_field/migration.sql` — no schema change (config is JSON), but if any existing rows need a default `{video_path: null}`, seed that. Optional.
- **Backward-compat**: existing chapters with members who have profile.productServiceVideo will now lose their auto-rendered video slides until admin uploads per-slide. Consider a one-shot migration to copy `MemberProfile.productServiceVideo` → `SlideDefinition.config.video_path` for chapters that currently render videos. Decision: yes — include this migration to avoid surprise regressions for active chapters.

### Tests (TDD)

- **Create** `tests/unit/silver-sponsor-title-rename.test.mjs`:
  1. Failing test: slide_07a_silver_sponsor_a render data has `title = "Silver Sponsor"` (not "Silver Sponsor A").
  2. Repeat for b..f.
- **Create** `tests/unit/silver-sponsor-per-slide-video.test.mjs`:
  1. Failing test: emitSponsorSequence with slide config `{video_path: "/uploads/x.mp4"}` emits BOTH card unit AND video unit pointing at the slide config path.
  2. Failing test: emitSponsorSequence with slide config `{video_path: null}` emits ONLY the card unit (no video).
  3. Failing test: emitSponsorSequence ignores `member.profile.productServiceVideo` for silver-sponsor-X roles (regression — old behavior must NOT trigger).

### Verification

1. /slide-manager: enable slide_07a (silver sponsor A) + assign a sponsor + upload a video file. Save.
2. /ppt-builder: Auto Generate → download deck.
3. Open in PowerPoint: confirm the card slide title reads "Silver Sponsor" (not "Silver Sponsor A"). Confirm the video slide follows with the uploaded video.
4. /slide-manager: remove the video upload from slide_07b → regenerate. Confirm slide_07b's video slide is OMITTED (only the card slide for sponsor B is in the deck).
5. Confirm member's MemberProfile.productServiceVideo is NOT used for these slides (set a video on a profile, don't upload to slide-manager → no video slide in deck).
6. Backward-compat check (if migration ships): run the one-shot copy on a test chapter; confirm existing chapters' videos appear after deploy.

### M14 pre-push gate + push + MR (standard pattern)

---

## End-to-end PPT verification (after M10 + M11 + M12 + M13 + M14 deployed)

- **C21**: upload a 450MB video on prod → succeeds. Upload a 1GB video → succeeds. Disconnect network for 2 seconds mid-upload → upload retries automatically and completes. Disconnect for 5 minutes → upload fails after 3 retries with a clear error (no false "success"). Same checks for image (test 40MB image) and .pptx (test 400MB pptx).
- **C22**: prod deck slide 5 (Title Sponsor) renders with sponsor-card layout: photo on left + "Satva Gold Limited" in BLACK at top of right column + red dash + "Dhruv Shah" in RED at bottom.
- **C23**: prod deck slides 4, 10, 16, 24, 27, 36, 38, 41, 48, 64, 68, 75, 91 (all 13 President Announcement) all render with sponsor-card layout: photo + "President" at top + dash + member name at bottom.
- **C24**: prod deck slide 11 (Leadership Team), slide 35 (Networking Education), and the VP slide all render with sponsor-card layout.
- **C25**: after fix, slide_17c_phones_on_silent appears in the deck (with default image OR is correctly omitted with slide-numbering reflecting it). Verify by counting deck slides + checking /slide-manager UI matches.
- **C26**: with at least 1 member assigned to silver-sponsor-a role, deck contains the silver-sponsor-a card + video pair. Repeat for at least 2 of silver-sponsor-b..f to confirm pattern works.
- **C27**: drag slide_46_weekly_presentation to position 2 in /slide-manager → regenerate prod deck → confirm weekly cards land at deck positions 2-N. Enable slide_03a_birthdays with 9 birthdays seeded → regenerate → confirm /slide-manager UI shows both `slide_03a_birthdays` AND `slide_03a_birthdays__2` with sequential numbers (e.g. 4 and 5). Total count check: number of slide entries in /slide-manager UI for the Kronos chapter MUST equal `len(prs.slides)` of the generated deck (±0).
- **C28**: regenerate prod deck → all 6 silver-sponsor card slides (slide_07a..07f) render with title "Silver Sponsor" (not "Silver Sponsor A/B/C/D/E/F"). /designations page still shows "Silver Sponsor A" through "F" as role names for assignment.
- **C29**: assign a sponsor to silver-sponsor-A + upload a video to slide_07a in /slide-manager → regenerate → deck contains card slide for A + video slide playing the uploaded video. Remove the upload → regenerate → only the card slide remains for A (no video slide). Member with profile.productServiceVideo set + no slide-manager video upload → no video slide in deck (profile video is ignored for Silver A-F).

---

## Cross-cutting "trap files" — same list as Round 4 + new entries

Trap files from [Round 4 plan](../../d--Projects-GoGreen/docs/plans/2026-05-03-ppt-round4-fixes.md) "Cross-cutting trap files" section still apply. Round 5 specifically touches:

- [src/lib/role-defaults.mjs](../../d--Projects-GoGreen/src/lib/role-defaults.mjs) + [src/lib/seedRoleDefaults.ts](../../d--Projects-GoGreen/src/lib/seedRoleDefaults.ts) (M11) — flip 5 roles. Always grep both.
- [ppt-service/slide_templates.py](../../d--Projects-GoGreen/ppt-service/slide_templates.py) (M11) — register new template; one bad entry breaks template dispatch for ALL slides.
- [src/lib/ppt/types.ts](../../d--Projects-GoGreen/src/lib/ppt/types.ts) `buildSlideData` (M11) — new branch must not regress existing branches.
- [next.config.ts](../../d--Projects-GoGreen/next.config.ts) (M10) — proxyClientMaxBodySize change must be tested with a real upload.
- [src/lib/ppt/slide-numbering.ts](../../d--Projects-GoGreen/src/lib/ppt/slide-numbering.ts) + [.mjs](../../d--Projects-GoGreen/src/lib/ppt/slide-numbering.mjs) (M13) — extending pagination enumeration risks regressing existing single-page numbering. Always run [tests/unit/build-enabled-dict.test.mjs](../../d--Projects-GoGreen/tests/unit/build-enabled-dict.test.mjs) + new pagination tests, plus a full-deck render to confirm total count matches UI count.

---

## Required reading for the execution chat

Same as Round 4 plan — read [docs/plans/2026-05-03-ppt-round4-fixes.md](../../d--Projects-GoGreen/docs/plans/2026-05-03-ppt-round4-fixes.md) "Required reading" section verbatim. New for Round 5:

- [docs/plans/2026-05-03-ppt-round4-fixes.md](../../d--Projects-GoGreen/docs/plans/2026-05-03-ppt-round4-fixes.md) IN FULL — needed for context on Power Slot, FFF, Birthday, Silver Sponsor A-F (M12 C26 builds on M7).

---

## Skill stack (invoke at the start of each MR)

Same as Round 4:
- `superpowers:using-superpowers` (always)
- `superpowers:executing-plans`
- `superpowers:using-git-worktrees`
- `superpowers:subagent-driven-development`
- `superpowers:dispatching-parallel-agents`
- `superpowers:test-driven-development`
- `superpowers:verification-before-completion`
- `frontend-design:frontend-design` (M10 retry UI; M12 C25 warning UI if (c) chosen)
- `ui-ux-pro-max` (M11 sponsor card visual)

---

## Execution discipline (carried forward from Round 4)

- ALL coding, testing, verification done by subagents only.
- Main agent is orchestrator: read plan → plan wave → dispatch subagents → read summarized results → next step.
- No raw deck inspection in main context. No raw test runs in main context.
- After each MR merges + prod-verifies: update memory per [docs/AGENT_EXECUTION_GUIDE.md](../../d--Projects-GoGreen/docs/AGENT_EXECUTION_GUIDE.md).

---

## Post-merge cleanup

1. Move this plan to `docs/plans/archive/2026-05/` once all 5 MRs verify in prod.
2. Update `MEMORY.md` + `project_pending_features.md` with Round 5 shipped state.
3. If Sasha has more changes coming, start Round 6 plan.
