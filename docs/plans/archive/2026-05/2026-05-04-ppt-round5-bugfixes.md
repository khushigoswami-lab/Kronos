# PPT Round 5 — Bugfixes Plan (RCA + Fix Strategy)

> **Status**: RCA complete. Fixes pending user approval before execution.
> **Origin**: User reported five regressions in prod (sha `6815986b`) after Round 5 deployment. RCA dispatched 7 parallel investigation subagents; findings consolidated below.
> **User directives** (locked):
> - Drag-and-drop in /slide-manager is **authoritative** for slide order. No code/migration may override `SlideDefinition.displayOrder`.
> - Upload size + retry fixes apply to **all attachment types** (image, .pptx, video) across **all slides** uniformly. Not video-specific.

---

## Reported issues

1. President Announcement slide title shows just "Announcement" (not "President Announcement")
2. Cloudflare 413 Payload Too Large on national anthem video upload; UI still shows 600 MB
3. /slide-manager "copy slide" feature produces blank slide (no picture, missing details)
4. Extended LT, Silver Club Member, Vilfredo Club Members, Double Diamond Members not in correct deck position
5. Silver Sponsor A–F video slides don't allow video attachment (unlike Title/Gold sponsors)
6. (User clarification) /designations doesn't expose a role-title input field for the M11-flipped roles

Plus from RCA ground-truth deck inspection (deck `BNI_Kronos_Meeting_e96d5849.pptx`, 283 slides):
- Stray "Announcement / No Photo" slides paired with each "President" sponsor_card slide
- Pre-existing anomalies (VP Report leak, Secretary Treasurer apostrophe duplicates, Diamonds body text leak) — out of scope for this round

---

## Issue 1 — President / sponsor_card title regression

### Three intertwined root causes

**1A. Slide TITLE is "President" instead of "President Announcement"**
[src/lib/ppt/types.ts](src/lib/ppt/types.ts) sponsor_card branch returns `title: roleName`. Because Node sends a truthy `title`, Python's default-fill in [ppt-service/app.py](ppt-service/app.py) (`if key not in data or not data[key]`) skips the meeting_config `title.default = "President Announcement"`. [ppt-service/templates_sponsor_card.py](ppt-service/templates_sponsor_card.py) `_add_title` then renders whatever Node sent (the role name).

Same defect applies to **all 5 M11-flipped role groups**: Title Sponsor, President (×13), Vice President, Leadership Team, Networking Education.

**1B. Admin can't set a custom subtitle for these roles in /designations**
[src/app/(dashboard)/designations/page.tsx:946](src/app/(dashboard)/designations/page.tsx#L946) only renders the "sub-role title" `<Input>` when `role.allowMultiple === true`. President / VP / LT / NE all have `allowMultiple: false` → input is hidden → admin has no way to populate `ChapterDesignation.title` (which is what `buildSlideData` reads as `subRoleTitle` for the sponsor_card subtitle).

API at [src/app/api/chapters/[chapterId]/designations/route.ts](src/app/api/chapters/[chapterId]/designations/route.ts) already accepts a `title` per assignment unconditionally — the gap is purely in the UI gate.

**1C. Stray "Announcement / No Photo" slides paired with each President**
[src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts](src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts) creates a SlideDefinition row with `isCustom=true`, but **does NOT duplicate the source slide's RoleSlideMapping**. The orchestrator at [src/app/api/ppt/auto-generate/route.ts:309-322](src/app/api/ppt/auto-generate/route.ts#L309) handles clones via `customSlideDefs` and sends them to Python as generic `single_person` slides with no data. [ppt-service/templates_person.py:120](ppt-service/templates_person.py#L120) defaults title to the literal string `"Announcement"` and renders the gray "No Photo" placeholder via [ppt-service/theme.py:687](ppt-service/theme.py#L687).

Prod has 23 SlideDefinition rows for `slide_*_president_announcement_*` — 13 base + 10 clones (5 enabled). Each enabled clone produces one "Announcement / No Photo" ghost slide.

### Fixes

**Fix 1A — code-only (low-risk):**
In [src/lib/ppt/types.ts](src/lib/ppt/types.ts) sponsor_card branch (~lines 226–256), **omit the `title` key** from the returned object (mirror what `single_person` does). Default-fill in Python then injects the meeting_config title default:
- President slides → "President Announcement #N" (from meeting_config)
- Title Sponsor → "Title Sponsor"
- VP / LT / NE → their respective meeting_config defaults

**Fix 1B — code-only (low-risk):**
In [src/app/(dashboard)/designations/page.tsx:946](src/app/(dashboard)/designations/page.tsx#L946), broaden the input-render gate from `role.allowMultiple` to `(role.allowMultiple || role.displayMode === "ROLE_TITLE")`. Update placeholder copy to "Custom subtitle (optional, defaults to role name)". No schema or API change needed.

**Fix 1C — code-only (medium-risk):**
In [src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts](src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts), after creating the cloned SlideDefinition row, query for any RoleSlideMapping rows where `slideKey = sourceSlide.slideKey` and **create matching RoleSlideMapping rows pointing at the new clone's slideKey**. Carry over `templateKey`, `displayMode`, `displayOrder` (with offset), and the parent role binding. This makes clones first-class designation slides with the same render path.

Independently: change the `templates_person.py:120` default from `"Announcement"` to empty string so any future orphan clones at least don't show a misleading literal title (defensive, not the primary fix).

### Tests required

- TDD: `tests/unit/sponsor-card-buildSlideData.test.mjs` — extend with assertion that `title` field is **not** in the return value (so Python default-fill kicks in).
- TDD: `tests/unit/designations-role-title-input.test.tsx` (or page-level test) — assert input renders when `displayMode === "ROLE_TITLE"` regardless of `allowMultiple`.
- TDD: `tests/unit/clone-slide-with-role-mapping.test.mjs` — assert cloning a DESIGNATION slide creates a sibling RoleSlideMapping row.

### Verification (prod)

Generate deck post-deploy. Inspect:
- Slides #3, #11, #31, #36, etc. (sponsor_card President slides) — title now reads "President Announcement #N" (or whatever meeting_config default specifies).
- Slides #4, #12, #22, #252, etc. (the orphan "Announcement / No Photo" pair) — should disappear once Fix 1C ships and old clones are either re-bound or admin disables them in /slide-manager.
- /designations page for President role — input field visible; admin types custom subtitle; subtitle reflects in next deck.

---

## Issue 2 — Upload 413 + 600MB display + scope expansion

### Root cause

**The 100MB cap is enforced by Cloudflare's edge, not Next.js.** Confirmed:
- Headers: `Server: cloudflare`, `CF-RAY: 9f680cda3e97fdb4-SIN`
- DNS resolves to Cloudflare anycast (`104.21.4.103`, `172.67.154.28`)
- Per-plan body cap: Free = 100 MB, Pro = 100 MB, Business = 200 MB, Enterprise = 500 MB+
- M10's `proxyClientMaxBodySize: 1GB` in [next.config.ts](next.config.ts) only configures the origin Next.js — Cloudflare rejects oversized requests at the edge BEFORE they reach the origin

**UI display strings still hardcode 600 MB in 5 places:**
1. [src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx:13](src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx#L13) — primary user-visible help text (this is what user sees)
2. [src/app/(dashboard)/slide-manager/fields/SponsorVideosField.tsx:146](src/app/(dashboard)/slide-manager/fields/SponsorVideosField.tsx#L146) — sponsor video help text
3. [src/lib/upload.ts:23](src/lib/upload.ts#L23) — **runtime cap** for the public-profile upload pipeline (still 600MB; needs alignment with slide-content-upload.mjs's 1GB)
4. [src/app/api/public/[token]/upload/route.ts:11](src/app/api/public/[token]/upload/route.ts#L11) — stale comment
5. [src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts:102](src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts#L102) — stale comment

### User-clarified scope: ALL attachment types in ALL slides

The fix must cover image, .pptx, AND video uploads uniformly:
- Cloudflare cap applies to ALL POST request bodies (mime-agnostic) — same ceiling for image/.pptx/video
- UI display strings must reflect the ACTUAL effective cap consistently for every upload field
- Runtime caps in `src/lib/upload.ts` (image/video/pptx) must align with `src/lib/uploads/slide-content-upload.mjs`
- Audit needed: every `*UploadField.tsx` and any image/.pptx/file picker must surface the correct cap

### Two fix axes

**Axis A — Cloudflare (BLOCKING; needs user decision):**
The 413 will recur at Cloudflare's 100MB cap regardless of any code change unless we sidestep the edge. Options (pick one):

- **A1: Bypass Cloudflare for upload routes** (recommended). Cloudflare Page/Configuration Rule scoped to:
  - `kronos.letsdoitsmartly.com/api/public/*/upload`
  - `kronos.letsdoitsmartly.com/api/chapters/*/slide-content/*/upload`
  - `kronos.letsdoitsmartly.com/api/chapters/*/slide-content/upload` (if exists)
  - `kronos.letsdoitsmartly.com/api/uploads/*`
  
  Set rule action: "DNS Only" (grey-cloud equivalent — proxy off for these paths) OR "Cache Level: Bypass" + WAF custom rule disabling body limits for these paths.
  
  Trade-off: exposes origin IP for these paths (no DDoS / WAF protection on uploads). Acceptable for an admin-only app where uploads are authenticated.

- **A2: Separate upload subdomain.** Add `uploads.kronos.letsdoitsmartly.com` DNS record, grey-cloud (DNS Only). Update upload routes' frontend to POST to that subdomain. Higher implementation cost (CORS, two-cert footprint).

- **A3: Accept 100MB cap.** Reduce video cap in code to 100MB (1024*1024*100). All UI strings show "100 MB". Simplest but contradicts M10 intent and blocks legitimate large uploads.

- **A4: Upgrade Cloudflare plan** to Business (200MB) or Enterprise (configurable). Cost-prohibitive; not recommended.

**Axis B — Code (UI strings + runtime caps):**

Once Axis A is decided, update:
- All UI display strings consistently. If A1/A2 chosen → "Up to 1 GB" for video. If A3 chosen → "Up to 100 MB" for video. Same logic for image (50MB) and pptx (500MB) caps.
- [src/lib/upload.ts:23](src/lib/upload.ts#L23) runtime cap → align with `slide-content-upload.mjs` exports (image=50MB, video=1GB or chosen value, pptx=500MB).
- Stale comments in 4/5 above.
- Any image upload field component (audit all `src/app/(dashboard)/slide-manager/fields/*.tsx` for hardcoded size strings).

### Tests required

- Unit: per-extension cap constants are sourced from `slide-content-upload.mjs` only (no hardcoded literals elsewhere). A test that scans the codebase for stale `600` / `629145600` strings.
- Integration: upload route accepts a 100MB+1KB file and returns 413 (or whatever the chosen cap is) with a clear error.

### Verification

After Cloudflare config + code deploy, manually test (browser) on prod:
- Upload 50MB image → succeeds
- Upload 200MB video → succeeds (if A1/A2/A4) or fails with clear "Max 100MB" error (if A3)
- Upload 400MB .pptx → succeeds (if A1/A2/A4)
- UI text matches the actual cap on every upload field

---

## Issue 3 — Clone slide produces blank (`/slide-manager`)

### Root cause

[src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts:50](src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts#L50) does `config: (src.config ?? {})` — a **shallow JSON copy**. It does NOT physically copy any uploaded files on disk and does NOT rewrite `fileUrl`s in `config` to point at the clone's slideId directory.

Uploads are stored at `public/uploads/slide-content/<chapterId>/<slideId>/<filename>` ([upload route line 79–80](src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts#L79)) — **slideId is baked into the path**.

Result: clone's `config` references files in source's directory. Source's edit/delete cleanup in [route.ts:138–140](src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts#L138) (`collectAssetPaths` → `deleteAssetFiles`) and [PUT line 87](src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts#L87) (`diffAssetPaths`) unlinks files the clone still references → clone's URLs 404 → renders blank.

This is the same `clone/route.ts` file as Issue 1C — both fixes ride together.

### Fix

In [clone/route.ts](src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts):
1. After creating the clone row, recursively walk `src.config`. For every string matching `/uploads/slide-content/<chapterId>/<srcSlideId>/<file>`:
   - Copy the file bytes to `/uploads/slide-content/<chapterId>/<newSlideId>/<newUuid>.<ext>`
   - Rewrite the `fileUrl` in the cloned config to point at the new path
2. Use the existing [src/lib/slide-content-assets.mjs](src/lib/slide-content-assets.mjs) `collectAssetPaths` helper to find paths; pair with a new `rewriteAssetPaths` walker.

**Defense-in-depth (recommended):**
Before unlinking in PUT/DELETE handlers, query other `SlideDefinition` rows in the same chapter for any config string referencing the same path. Skip unlink if reference count > 1. This protects against any future feature that shares paths.

### Tests required

- TDD: `tests/unit/clone-slide-asset-copy.test.mjs` — clone a slide with config referencing an upload; assert (a) new file exists at clone's slideId path, (b) cloned config references new path, (c) source's file untouched.
- TDD: `tests/unit/slide-asset-refcount.test.mjs` — delete source after clone; assert source files preserved when clone references them.

### Verification

On prod after deploy:
- Upload a video to slide A
- Clone slide A → slide B (verify B has its own video file at its slideId path)
- Edit slide A's video upload (replace with different video) → confirm slide B's original video still plays
- Delete slide A → confirm slide B's video still plays

---

## Issue 4 — Slide positioning (Extended LT, Silver Club, Vilfredo, Double Diamond)

### Root cause

Pure data: Kronos prod's `SlideDefinition.displayOrder` for these 4 slides is 21–24. Catalog/`meeting_config.py` orders them at 17–20 (after President Ann 3, before Green Smiley/Mentor Coordinator). Prod values reflect prior drag-reorder actions in /slide-manager — the orchestrator orders by `SlideDefinition.displayOrder ASC`, fully decoupled from catalog index. The render pipeline is correct.

M13 (MR !154) verified DB `displayOrder` is authoritative through to the deck.

### Fix per user directive: NONE (drag is authoritative)

The user explicitly directed:
> "I want actual orders as per the dragging inside slide manager Rather than anything fixed"

**Action:**
- **No code/migration change.** Any `UPDATE SlideDefinition.displayOrder` is rejected.
- Admin opens /slide-manager, drags Extended LT + Silver Club + Vilfredo + Double Diamond into the correct slot (between slide_16_president_announcement_3 and slide_21_green_smiley) and saves. The render pipeline picks up the new order on next deck generation.

This is purely a user action. No MR.

### Future safeguard

Confirm `seedDefaultSlides` does NOT overwrite existing `displayOrder` for previously-seeded chapters. Spot-check: open [src/lib/seedRoleDefaults.ts](src/lib/seedRoleDefaults.ts) — if seeding uses `INSERT … ON CONFLICT DO NOTHING` (idempotent, won't overwrite) we're safe; if it does `UPSERT` on displayOrder we have a latent bug. (Likely safe — Round 4 migrations followed the idempotent pattern. But verify as part of the bugfix MR's pre-flight.)

---

## Issue 5 — Silver Sponsor A–F video upload

### Root cause

Catalog [src/lib/ppt-slides.ts:55–60](src/lib/ppt-slides.ts#L55) declares `slide_07a..f_silver_sponsor_*_video` with `type: "STATIC"` (per MR !149's "VP-uploaded directly" comment).

UI [src/app/(dashboard)/slide-manager/page.tsx:130](src/app/(dashboard)/slide-manager/page.tsx#L130) defines `const isDataDriven = slide.slideType === "DATA_DRIVEN"`. The Pencil edit button (which opens `SlideContentPanel` → `VideoUploadField`) at [page.tsx:245-254](src/app/(dashboard)/slide-manager/page.tsx#L245) is gated on `isDataDriven`. STATIC slides get no Pencil → admin can't open the upload sheet.

Title Sponsor video (`slide_05b_title_sponsor_video`, line 43) and Gold Sponsor video (`slide_40_gold_sponsor_video`, line 129) work because they're `DATA_DRIVEN`.

The schema layer (Python `meeting_config.py` field schemas) is correct for all three groups. Bug is purely the UI gate.

### Fix — Option B (preferred, architecturally cleaner)

Broaden the Pencil-button gate to render whenever the slide has any editable schema:

```tsx
// Before:
const isDataDriven = slide.slideType === "DATA_DRIVEN";
{isDataDriven && <Button onClick={...}><Pencil /></Button>}

// After:
const hasEditableContent = slide.slideType === "DATA_DRIVEN" || slide.slideType === "STATIC";
// (A more precise predicate would be "schema has any non-hidden fields", but slideType-based is simpler)
{hasEditableContent && <Button onClick={...}><Pencil /></Button>}
```

Also extend the `hasContent` "Content set / Needs content" badge logic at [page.tsx:131](src/app/(dashboard)/slide-manager/page.tsx#L131) to surface for STATIC slides too.

No catalog change, no migration — all 6 prod Silver A–F video rows immediately become editable on next deploy.

### Alternative — Option A (minimum behavioral change)

Reclassify silver_sponsor_*_video as `DATA_DRIVEN` in [ppt-slides.ts:55-60](src/lib/ppt-slides.ts#L55) + ship a backfill migration `UPDATE SlideDefinition SET slideType = 'DATA_DRIVEN' WHERE slideKey LIKE 'slide_07_-silver_sponsor_*_video'` (Kronos chapter only, idempotent). More invasive than Option B.

**Recommendation: Option B.**

### Tests required

- TDD: `tests/unit/slide-manager-edit-button.test.tsx` — assert Pencil button renders for STATIC slides with editable schema.
- TDD: `tests/unit/silver-sponsor-video-upload.test.mjs` — given a Silver A video slide, the edit panel renders the VideoUploadField.

### Verification

On prod after deploy:
- /slide-manager → find slide_07a_silver_sponsor_a_video → Pencil button visible → click → upload sheet opens with VideoUploadField → upload a video → save
- Generate deck → silver-sponsor-A video slide present with the uploaded video
- Confirm M12's asset-missing skip still works (delete the upload → next deck omits the video slide)

---

## Issue 6 — Anomalies discovered during deck inspection (out of scope)

These are pre-existing bugs uncovered during RCA-6 — not Round 5 regressions. **Flagged for separate investigation in a follow-up round; do NOT bundle into this bugfix MR.**

- **Slide #145** ("Total Business Done Till March") — body text leaks "Vice-President's Report" string
- **Slides #258 + #259** (Secretary Treasurer's Report) — duplicate adjacent slides with two different apostrophe glyphs (straight `'` vs curly `'`); probably a meeting_config or seed-time apostrophe normalization bug
- **Slides #51 + #163** (first weekly + first R&T, both Gaurang Shah) — body text leaks "Diamonds / Beyond Karat" content
- **Slides #43 + #44** (Networking Education) — two adjacent slides with the same title; one has image, other text-only

Capture in a Round 6 plan once round-5-bugfixes ships.

---

## MR plan (proposed)

| MR | Branch | Worktree | Fixes | Migration? | Risk |
|---|---|---|---|---|---|
| **N1** | `fix/sponsor-card-title-and-designations-input` | `.worktrees/sponsor-card-title-fix/` | 1A + 1B | No | Low |
| **N2** | `fix/clone-slide-assets-and-role-mapping` | `.worktrees/clone-slide-fix/` | 1C + Issue 3 | No | Medium |
| **N3** | `fix/silver-sponsor-video-upload-gate` | `.worktrees/silver-video-gate/` | Issue 5 | No (Option B) | Low |
| **N4** | `fix/upload-ui-strings-and-runtime-caps` | `.worktrees/upload-ui-fix/` | Issue 2 (code side) | No | Low |
| **N5** | infra (Cloudflare config) | n/a | Issue 2 (Cloudflare side) | n/a | **DECISION REQUIRED** |
| n/a | n/a (admin action) | n/a | Issue 4 (manual drag) | n/a | None |

### Order

- **N5 decision first** (which Cloudflare option). Without this, N4 can land but the 413 will persist.
- N1 + N2 + N3 + N4 can ship in parallel (Wave A all-isolated), each with own worktree.
- Issue 4 admin drag happens whenever; doesn't block any MR.
- Issue 6 deferred to Round 6.

---

## Decisions required from user

1. **Issue 2 / Cloudflare cap**: pick one of A1 / A2 / A3 / A4. Recommended: **A1** (bypass via Page Rule for upload paths, accept origin-exposure trade-off).

2. **Issue 1B / role-title input scope**: confirm OK to render the input for any role with `displayMode === "ROLE_TITLE"` (regardless of `allowMultiple`). Alternative: introduce a chapter-level `RoleDefinition.subtitleOverride` schema column for cleaner separation. Recommended: simple gate change first; schema change deferred unless multi-member roles' UX gets confused.

3. **Issue 1C / clone of DESIGNATION slides**: do you want clones to BE designation slides (clone API replicates RoleSlideMapping)? Or do you want clones to be simple custom static slides that admins fill in fresh? Currently they're broken in the middle. Recommended: replicate RoleSlideMapping — preserves admin's "duplicate this slide" intent.

4. **Issue 5 fix flavor**: Option B (broaden UI gate) or Option A (reclassify catalog + migration)? Recommended: B.

5. **Issue 4**: confirmed no code action needed; admin drags. ✓ (already locked per your directive)

6. **Issue 6**: defer to Round 6? Recommended yes.

---

## Files referenced (canonical paths)

- [src/lib/ppt/types.ts](src/lib/ppt/types.ts) — sponsor_card branch (Fix 1A)
- [src/app/(dashboard)/designations/page.tsx](src/app/(dashboard)/designations/page.tsx) — title input gate (Fix 1B)
- [src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts](src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/clone/route.ts) — clone behavior (Fixes 1C + 3)
- [src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts](src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts) — asset cleanup (defense-in-depth)
- [src/lib/slide-content-assets.mjs](src/lib/slide-content-assets.mjs) — `collectAssetPaths` helper
- [src/app/(dashboard)/slide-manager/page.tsx](src/app/(dashboard)/slide-manager/page.tsx) — Pencil-button gate (Fix 5)
- [src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx](src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx) — 600MB display string (Fix 2)
- [src/app/(dashboard)/slide-manager/fields/SponsorVideosField.tsx](src/app/(dashboard)/slide-manager/fields/SponsorVideosField.tsx) — 600MB display string (Fix 2)
- [src/lib/upload.ts](src/lib/upload.ts) — runtime cap, public-token route (Fix 2)
- [ppt-service/templates_person.py](ppt-service/templates_person.py) — "Announcement" hardcoded default at line 120 (defensive part of Fix 1C)
- [ppt-service/templates_sponsor_card.py](ppt-service/templates_sponsor_card.py) — title rendering (verified, no change needed once Fix 1A lands)

---

## Required reading for execution chat

Same as Round 5 plan (see [docs/plans/archive/2026-05/2026-05-04-ppt-round5-fixes.md](docs/plans/archive/2026-05/2026-05-04-ppt-round5-fixes.md) "Required reading" section). Plus:
- This plan in full
- Original Round 5 RCAs (this session, agents a9d9..., a0c8..., a73e..., a4ba..., a3d3..., aaae..., a5df...) for evidence trail
