# Plan: Member Photo — Pill Frame + Drag/Zoom + Show Current/Pending + Legacy Path Fix

> **Status:** Approved 2026-04-27 (auto mode). Updated with 3 additional sections after prod DB inspection found legacy paths broken.
> **Branch:** `feat/photo-crop-positioning` off `gitlab/main`.
> **Worktree:** `d:\Projects\GoGreen\.worktrees\photo-crop-positioning`

---

## Context

Two prior MRs (!63, !64) refreshed the public profile form and wired media → PPT. Live testing found three things still wrong with the member photo:

1. **Frame shape doesn't match the print.** Form shows `rounded-2xl` (rounded rectangle); PPT prints a pill (`roundRect adj=50000` ≈ vertical oval on the 3.8/4.5 portrait). Member is surprised by the printed shape.
2. **No positioning control.** `object-cover` centers the crop; if the member's face is off-center in the source, they get a bad print with no way to fix it short of re-uploading a re-cropped photo.
3. **Legacy photos are broken in the form preview AND in PPT generation.** Confirmed in prod DB: all 102 members have `memberPhotoUrl = /uploads/members/<slug>.jpg`, but those files actually live at `/app/public/uploads/members/<file>` (legacy `member_photos` volume). The serve route `/api/uploads/[...path]` and the PPT resolver `resolvePhotoPath` both look in `/app/uploads/<path>` — finds nothing → broken image / missing slide photo.

Plus a UX gap raised on the same review:

4. **Replace flow doesn't show current vs pending.** Today clicking Replace immediately overwrites the form's photo URL state. Member can't see what's live vs what they're proposing. Data flow is technically correct (live photo isn't overwritten in `MemberProfile` until admin approval), but the UI hides this.

This MR closes all four.

---

## Scope

### In scope
- True pill frame (`rounded-full`) for member photo preview, matching PPT shape.
- In-card drag-to-pan + zoom slider + reset button.
- Persist crop coords on `MemberProfile` (`photoCropX/Y/Zoom`).
- PPT renderer (Python + Next.js side) honors crop coords via `python-pptx` `crop_left/top/right/bottom`.
- **Legacy path fallback:** `/api/uploads/[...path]` and the PPT resolvers transparently find files in either `/app/uploads/<path>` (new) OR `/app/public/uploads/<path>` (legacy). Backwards-compatible — no DB migration of URLs needed.
- **Add `member_photos` volume mount to ppt-service** at `/app/uploads/members:ro` so the cross-container path resolution works the same way it does for the `uploads_data` volume.
- **Two-pane Current vs Proposed photo card:** member sees the live photo and the proposed change side-by-side; revert button on proposed pane.

### Out of scope
- Same treatment for logo, video, product photos (different shapes; those don't have the legacy-URL problem).
- Modal cropper UI (decided against in earlier brainstorm — in-card is simpler and more honest).
- Migrating prod URLs from `/uploads/members/...` to `/uploads/<chapterId>/<memberId>/photo-v1.jpg` format (the legacy fallback handles them; no breaking change required).
- Image rotation, filters, or other editing tools.

---

## Implementation

### Section 1 — Schema + migration (DONE in commit `378fbbd`)
Already landed. Three `Float?` columns on `MemberProfile`. Idempotent migration.

### Section 2 — Zod + payload mapper (DONE in commit `378fbbd`)
Already landed. Round-trip in `profilePayload.ts` + GET response.

### Section 3 — `<PhotoPositioner/>` component (DONE in commit `c8e582e`)
Already landed. Pill frame, pointer-event drag, zoom slider, reset, keyboard a11y.

### Section 4 — MediaPreviewCard + ProfileForm wiring (DONE in commit `a35217d`)
Already landed.

### Section 5 — PPT renderer (DONE in commit `33c9d4a`)
Already landed. Python `_add_rounded_photo` + `templates_*.py` + Next.js `rules-based.ts` all updated.

### Section 6 — Admin approval whitelist (DONE in commit `b3c7654`)
Already landed. `photoCropX/Y/Zoom` added to `allowedFields`.

---

### Section 7 — Legacy path fallback in serve route (NEW)

Edit `src/app/api/uploads/[...path]/route.ts`:

Currently: resolves `<UPLOAD_DIR>/<path>`, returns 404 if missing.

Change: resolve in two roots in order:
1. `<UPLOAD_DIR>/<path>` (new uploads — `/app/uploads/`)
2. `<UPLOAD_DIR>/../public/uploads/<path>` (legacy — `/app/public/uploads/`)

Both roots are validated to be inside their parent (existing path-traversal check). Cache headers unchanged.

Tests in `src/app/api/uploads/[...path]/route.test.ts` (create if missing): verify both roots are searched, traversal rejected for both.

### Section 8 — Legacy path fallback in PPT resolvers (NEW)

Edit `src/lib/ppt/types.ts` `resolvePhotoPath` and `resolveUploadPath`:
- For `/uploads/...` URLs, return `path.join(process.cwd(), photoUrl)` (current).
- Add a probe: if that path doesn't exist (`fs.existsSync`), fall back to `path.join(process.cwd(), "public", photoUrl)`.
- This is server-side rendering only — no perf concern with a sync exists check.

Same change to `resolveAssetPaths` in `src/app/api/ppt/route.ts` and `resolveAssetPathsDeep` in `src/lib/ppt/bundle.ts`.

Add `member_photos:/app/uploads/members:ro` mount to the `ppt-service:` block in `docker-compose.prod.yml` so the python service's filesystem matches the Next.js side. The volume is already mounted at `/app/public/uploads/members:rw` for the legacy reading; mounting the same volume read-only at the new location is safe.

Tests in `src/lib/ppt/types.test.ts`: add cases for the fallback (mock `fs.existsSync`).

### Section 9 — Two-pane Current vs Proposed photo card (NEW)

Per `ui-ux-pro-max` (Touch & Interaction CRITICAL: clear interaction targets, error feedback near problem) and `frontend-design` (intentional layout, honest UI):

Restructure the photo branch of `MediaPreviewCard.tsx`:

**Layout (sm+):**
```
+---------- Member's Photo ----------+
| Shown on your single-person slide. |
|                                    |
| Current (live):    Proposed:       |
|   [pill]             [pill]        |
|   live photo         editable      |
|                      (drag/zoom)   |
|                                    |
|                      [Replace]     |
|                      [Revert]      |
+------------------------------------+
```

**Layout (mobile):** stacks. Current on top with "Live" label, Proposed below with controls.

**Behavior:**
- On load, capture `originalPhoto = { url, cropX, cropY, cropZoom }` from the GET response (snapshot — not mutated by form changes).
- Pass `originalPhoto` and the form's editable values to a new `<PhotoCurrentVsProposed/>` wrapper.
- The Proposed pane is the existing `<PhotoPositioner/>` with full drag/zoom/replace.
- The Current pane is a read-only render of `originalPhoto` in the same pill frame at the same crop (a slim version of `PhotoPositioner` with drag/zoom disabled).
- "Revert" button on Proposed: calls `onChange(originalPhoto)` to reset form state to live.
- If Proposed equals Current (no diff), render only ONE pane labelled "Current" (avoid visual noise of "they're the same").
- A small "Pending review" amber pill badge on the Proposed pane when Proposed ≠ Current — gives the member confidence they have unsaved changes.

**Empty-state for first-time member:**
- No Current photo → render only the Proposed pane with the "+ Add photo" affordance.
- No "Revert" (nothing to revert to).

**Tests in MediaPreviewCard.test.tsx + new PhotoCurrentVsProposed.test.tsx:**
- Renders ONE pane when current == proposed.
- Renders TWO panes when they differ.
- Revert restores form state to original snapshot.
- Pending badge shows only when there's a diff.
- Empty original → only Proposed pane.

---

## Critical files (added by sections 7-9 on top of existing 5 commits)

| File | Change |
|---|---|
| `src/app/api/uploads/[...path]/route.ts` | Legacy fallback root |
| `src/app/api/uploads/[...path]/route.test.ts` | new — fallback test |
| `src/lib/ppt/types.ts` | `resolvePhotoPath` / `resolveUploadPath` legacy fallback |
| `src/app/api/ppt/route.ts` | `resolveAssetPaths` legacy fallback |
| `src/lib/ppt/bundle.ts` | `resolveAssetPathsDeep` legacy fallback |
| `src/lib/ppt/types.test.ts` | fallback tests |
| `src/lib/ppt/__tests__/bundle.test.ts` | fallback tests |
| `docker-compose.prod.yml` | add `member_photos:/app/uploads/members:ro` to ppt-service |
| `src/app/profile/[token]/[memberId]/PhotoCurrentVsProposed.tsx` | new component |
| `src/app/profile/[token]/[memberId]/MediaPreviewCard.tsx` | photo branch wraps the new component |
| `src/app/profile/[token]/[memberId]/ProfileForm.tsx` | snapshot `originalPhoto` from GET; pass to MediaPreviewCard |

---

## Verification

1. Pre-commit gate: `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build` (Node) + `pytest ppt-service/tests/` (Python).
2. **Manual smoke (with OTP bypass active):**
   - Visit profile of a member who has an existing legacy photo (e.g. Kinnari Soni).
   - Confirm the live photo appears in the "Current" pane at pill shape.
   - Confirm the Proposed pane shows the same photo by default (no pending changes badge).
   - Drag the photo in the Proposed pane → "Pending review" badge appears.
   - Click Revert → Proposed snaps back to Current → badge disappears.
   - Click Replace → upload a new file → Proposed updates → badge appears.
   - Submit → admin approves → reload → new photo is now Current.
3. **PPT smoke:** generate weekly slide; confirm the photo crops at the proposed coords (after approval).
4. **Backwards-compat:** member with no crop coords renders identically to before this MR.
5. **Legacy path fix:** all 102 prod legacy photos now load in the form preview AND in PPT generation.

## Skills used

- `superpowers:test-driven-development`
- `superpowers:verification-before-completion`
- `frontend-design:frontend-design` — two-pane layout aesthetic
- `ui-ux-pro-max` — drag/touch/keyboard a11y + Current/Proposed pattern
- `superpowers:subagent-driven-development` — implementer + spec + code quality reviews
