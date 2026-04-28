# Plan: Member Photo Drag-to-Position + PPT-Faithful Pill Frame

> **Status:** Approved 2026-04-27 (auto mode).
> **Branch:** `feat/photo-crop-positioning` off `gitlab/main`.

---

## Context

The MediaPreviewCard from the previous refresh (MR !63) made the member-photo preview *closer* to the actual PPT output — but two gaps remain:

1. **Frame-shape mismatch:** The form uses `rounded-2xl` (small corner radius rectangle). The PPT uses `roundRect adj=50000` ([ppt-service/theme.py:653-658](../../ppt-service/theme.py)) — that's a **pill shape on a 3.8/4.5 portrait** which renders nearly as a vertical oval. So the member sees a soft-cornered rectangle in the form but gets a pill/oval in the slide. Surprising.
2. **No positioning control:** The image uses `object-cover` which centers the crop. If the member's face is off-center in the source photo (very common), the printed pill chops off their forehead or chin. Today there's no way to adjust this short of re-uploading a re-cropped photo themselves.

This plan closes both gaps. The member can drag the photo inside a true pill frame and zoom in/out; the resulting crop is honored in the PPT.

---

## Scope

### In scope
- Frame shape: change member-photo preview to a true pill (`rounded-full` with `aspect-[3.8/4.5]`).
- Drag-to-pan inside the frame (mouse + touch).
- Explicit zoom slider (no scroll-wheel hijack — keyboard-friendly via `<input type="range">`).
- Reset button.
- Persist position+zoom on `MemberProfile` (3 columns, idempotent migration).
- PPT renderer honors crop coords via python-pptx `crop_left/top/right/bottom`.
- Backwards compatible: existing photos with no crop coords render exactly like today (centered, default zoom).

### Out of scope
- Cropper for logo/video/product photos (those don't need the same treatment — logo is `object-contain` on a wider frame; video and product don't share the shape).
- Modal cropper (we explicitly chose in-card).
- Image rotation, filters, or other editing features.
- Migrating existing prod photos retroactively (they'll just render default-centered until member visits and adjusts).

---

## Implementation

### 1. Schema + migration

In `prisma/schema.prisma`, add to `MemberProfile`:
```prisma
photoCropX        Float?  // 0..1, fraction of source image to crop from left
photoCropY        Float?  // 0..1, fraction of source image to crop from top
photoCropZoom     Float?  // 1.0 = fit-cover; >1 = zoomed in
```

Migration: `prisma/migrations/<date>_add_photo_crop_coords/migration.sql` in the project's idempotent style — three `DO $$ ... duplicate_column` blocks, matches [prisma/migrations/20260417b_sync_member_profile_schema/migration.sql] pattern.

Defaults are `NULL` for all three. NULL means "default crop" (centered, fit-cover) — no behavior change for existing rows.

### 2. Zod schema + payload mapper

In `src/lib/validations/profile.ts`, add three optional fields:
```ts
photoCropX: z.number().min(0).max(1).optional(),
photoCropY: z.number().min(0).max(1).optional(),
photoCropZoom: z.number().min(1).max(5).optional(),
```

In `src/app/profile/[token]/[memberId]/profilePayload.ts`:
- Add the three fields to `ProfileFormData` (default `null`).
- Wire through in `buildProfileSubmissionPayload` (only include if non-null).
- Wire through in `parseProfileResponseIntoFormData` (read from server response).
- Update tests in `profilePayload.test.ts` — round-trip the crop coords.

### 3. New component: `<PhotoPositioner/>`

New file: `src/app/profile/[token]/[memberId]/PhotoPositioner.tsx`.

Props:
```ts
interface PhotoPositionerProps {
  url: string;                  // source image URL ("" = no photo)
  cropX: number | null;         // 0..1
  cropY: number | null;
  cropZoom: number | null;
  onChange: (crop: { x: number; y: number; zoom: number }) => void;
  onUploadClick: () => void;    // when frame is empty/clicked
}
```

Layout:
- Container: `aspect-[3.8/4.5]`, `rounded-full`, `overflow-hidden`, neutral background.
- Image: positioned absolutely, transform `translate(...) scale(...)` based on crop coords.
- Cursor: `grab` on hover, `grabbing` while dragging.
- Below the frame: small zoom slider (`<input type="range" min=1 max=3 step=0.05>`) + Reset button.
- When `url` is empty: render a centered "+ Add photo" affordance that calls `onUploadClick`.

Drag math:
- The image is rendered at `cover` size (= max(frameW/imgW, frameH/imgH)) × zoom.
- `cropX`/`cropY` are 0..1 fractions of the source image. We translate the image so that the frame center aligns with the (cropX, cropY) point of the source.
- On drag: convert pointer delta (in px) to source-image fractions, clamp so image edges can't reveal background.
- On zoom change: clamp position so edges stay covered.

Touch events:
- `onPointerDown` / `onPointerMove` / `onPointerUp` (works for mouse, touch, and pen).
- Capture pointer to keep tracking even when finger leaves the frame.
- Respect `touch-action: none` on the frame so browser doesn't pan-scroll.
- Pinch zoom is left to the slider (touchscreen pinch is ambiguous on a fixed-shape frame, and we have a slider).

Accessibility:
- Slider is keyboard-native (tab, arrow keys).
- Frame gets `role="img"` + `aria-label` describing the photo.
- Reset button is a normal button with `aria-label="Reset photo position"`.
- Drag area gets `tabIndex={0}` + arrow-key handler for keyboard pan (4 directions, 5% per press).

Performance:
- Drag uses CSS `transform`, not `top/left` — GPU-accelerated.
- `requestAnimationFrame` to coalesce pointer moves.
- Respect `prefers-reduced-motion` (skip transition between zoom steps).

### 4. Wire into `<MediaPreviewCard/>`

In `src/app/profile/[token]/[memberId]/MediaPreviewCard.tsx`:
- For `category="photo"` ONLY, render `<PhotoPositioner/>` in the preview slot instead of the current `<img>`.
- Pass through the new crop coords from form state via new props on `SingleMediaProps` (or split out a `PhotoMediaProps` variant).
- Other categories (logo/video/product) unchanged.

In `ProfileForm.tsx`, the photo `<MediaPreviewCard/>` call site gets the three new crop props plumbed through, with an `onCropChange` that calls `update(...)` to set `form.photoCropX/Y/Zoom`. Trigger autosave debounce as today.

### 5. PPT renderer change

In `ppt-service/theme.py` `_add_rounded_photo`:
- Accept new optional args: `crop_x`, `crop_y`, `crop_zoom` (defaults None).
- When provided, compute `srcRect` (python-pptx's `<a:srcRect l="..." t="..." r="..." b="...">` element on the picture's blipFill) using fractions derived from the coords.
- Math: when `zoom = z`, the visible source rectangle is `(1/z) × (1/z)` of the source; centered on `(crop_x, crop_y)`. So:
  - `srcL = clamp(crop_x - 0.5/z, 0, 1 - 1/z)` (in OOXML units this is an integer 0..100000)
  - `srcT = clamp(crop_y - 0.5/z, 0, 1 - 1/z)`
  - `srcR = 1 - srcL - 1/z`
  - `srcB = 1 - srcT - 1/z`
- python-pptx scales the `srcRect` cropping into the placeholder shape; the `roundRect adj=50000` pill shape is unchanged.

In the Next.js side ([src/lib/ppt/generators/rules-based.ts] line ~94), include the crop coords in the card data:
```ts
photo: resolvePhotoPath(profile?.memberPhotoUrl),
photo_crop_x: profile?.photoCropX ?? null,
photo_crop_y: profile?.photoCropY ?? null,
photo_crop_zoom: profile?.photoCropZoom ?? null,
```

`templates_person.py` (`build_single_person_slide` and others that call `_add_rounded_photo`) needs to pull those three out of `data` and forward to `_add_rounded_photo`.

### 6. Backwards compatibility

- Existing rows with `NULL` crop coords: no payload changes from the form, no change in PPT output (renderer falls back to no `srcRect` = render the whole image, then the pill shape crops as today).
- New uploads default to `cropX=0.5, cropY=0.5, cropZoom=1.0` (centered, fit-cover) — visually identical to the current behavior.
- Member can drag/zoom; values persist; PPT honors them.

---

## Critical files

| File | Change |
|---|---|
| [prisma/schema.prisma] | +3 fields on MemberProfile |
| `prisma/migrations/<date>_add_photo_crop_coords/migration.sql` | new, idempotent |
| [src/lib/validations/profile.ts] | +3 zod fields |
| [src/app/profile/[token]/[memberId]/profilePayload.ts] | round-trip the 3 fields |
| `src/app/profile/[token]/[memberId]/PhotoPositioner.tsx` | **new** component |
| [src/app/profile/[token]/[memberId]/MediaPreviewCard.tsx] | photo branch uses PhotoPositioner |
| [src/app/profile/[token]/[memberId]/ProfileForm.tsx] | wire crop props through |
| [src/app/api/public/[token]/members/[memberId]/profile/route.ts] | GET response includes 3 fields; allowedFields-equivalent already covered by full Object.entries copy |
| [src/app/api/chapters/[chapterId]/profile-submissions/[id]/route.ts] | add 3 fields to allowedFields whitelist |
| [src/lib/ppt/generators/rules-based.ts] | include crop coords in card data (slide_46, slide_66) |
| [ppt-service/theme.py] | `_add_rounded_photo` honors crop coords |
| [ppt-service/templates_person.py] | forward crop coords to `_add_rounded_photo` |

---

## Verification

1. **Pre-commit gate:** `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build`
2. **Round-trip unit test:** profilePayload.test.ts — crop coords survive build → parse → build.
3. **PhotoPositioner component test:** drag fires onChange with new x/y; zoom slider fires onChange with new zoom; reset clears to defaults.
4. **PPT crop math test (Python):** unit test for the srcRect calculation in theme.py.
5. **Manual smoke (post-deploy in prod with OTP bypass still active):**
   - Visit profile, see pill-shaped frame (oval-ish, not rounded rectangle)
   - Upload photo with face off-center
   - Drag the photo — face moves into frame
   - Zoom in — face fills frame
   - Submit, approve, generate weekly PPT
   - Confirm slide_46 shows the photo cropped exactly as positioned in the form
6. **Backwards compat:** member with existing photo (no crop coords) — PPT renders identically to before.

## Skills used

- `superpowers:test-driven-development` — payload + component + PPT math tests
- `superpowers:verification-before-completion` — pre-commit gate before commit
- `frontend-design:frontend-design` + `ui-ux-pro-max` — drag-to-pan + slider UX
- `superpowers:subagent-driven-development` — implementer + spec + code quality reviews
