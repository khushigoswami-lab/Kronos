# Plan: Member-photo positioner UX fix

> **Symptom verification (2026-04-30):** ran a Playwright + Chromium test against the local dev server (`tests/photo-positioner-symptoms.spec.ts` and `tests/photo-positioner-visual.spec.ts`). Findings:
>
> 1. **Replace / Remove buttons sit outside the visible pill — CONFIRMED VISUALLY.** Programmatic check: button centers are inside the bounding rect (`insideFrame: true`) but **outside** the elliptical visible area (`insideEllipse: false`). Visual proof at `test-results/visual-03-hover-with-overlay.png` — red-dashed ellipse marks the visible pill; both buttons sit in the masked-off corner above it.
> 2. **Scroll-wheel zoom does NOT work — CONFIRMED.** Slider value before wheel = 3, after wheel = 3. Wheel events have no effect on the zoom state.
> 3. **Drag pan + cursor — partially correct.** `cursor: grab` IS applied on the frame. Mouse-drag DOES move the photo. The user's complaint about "moving doesn't fit the oval pill" is most likely a downstream effect of #1 (buttons in confusing place make the whole interaction feel wrong) plus a missing affordance/hint that the photo is draggable. The drag math itself is correct.
>
> The diagnoses below are unchanged; the verification just promotes them from "likely" to "confirmed".

## Context

The public profile form already has a photo positioner — `PhotoPositioner.tsx` + `PhotoPillView.tsx` + `PhotoCurrentVsProposed.tsx` — that landed in the [2026-04-27 photo-crop-positioning plan](2026-04-27-photo-crop-positioning.md). The pill aspect ratio (3.8/4.5) and the underlying cover-translate math both correctly mirror the PPT slide's `roundRect adj=50000` rendering.

The user reports three real symptoms after using it:

1. **Replacement / editing UI doesn't look good.** The Replace and Remove circular buttons live at `absolute top-2 right-2` on a `rounded-full` container — at the corner of the bounding rect, which is the masked-off region of a pill. They visually float in empty space outside the visible photo, not on it. See [PhotoCurrentVsProposed.tsx:182-189](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoCurrentVsProposed.tsx#L182-L189) and [PhotoCurrentVsProposed.tsx:236-244](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoCurrentVsProposed.tsx#L236-L244).
2. **Zoom doesn't work as intended.** The `<input type="range">` is the only zoom control ([PhotoPositioner.tsx:355-364](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoPositioner.tsx#L355-L364)). No scroll-wheel zoom, no pinch-to-zoom. Standard cropper UX (Figma, Instagram, react-easy-crop) all support wheel/pinch — the slider alone feels broken.
3. **Pan doesn't fit the oval pill.** Mechanically the drag clamp is correct (the rect always stays covered), but the cursor stays default and there's no visible affordance that the photo is draggable. Members try to drag once, see nothing visibly happen against the masked corners, and conclude it doesn't work.

This plan does NOT redesign the positioner — it patches the three concrete symptoms.

## Scope

### In
- Move Replace / Remove controls into the visible pill area (top-center of pill, where the pill's mask doesn't hide them).
- Add scroll-wheel zoom (with `Ctrl+wheel` or plain wheel, gated by hover) and pinch-to-zoom on touch devices.
- Add visible drag affordance: cursor states (`grab` / `grabbing` already exist — verify they actually fire), a faint "drag to position" hint that fades after first interaction, and a discrete drag-handle indicator that disappears once the user pans.
- Verify in browser. Screenshot before / after for each symptom.

### Out
- Pill aspect-ratio changes (matches PPT — don't touch).
- Adding `react-easy-crop` (the existing component is fine; replacing it is scope creep).
- Server-side crop application (Python already reads `photoCropX/Y/Zoom` per the prior plan).
- Face detection / auto-center.
- Multi-photo (logo / product) controls — those use a separate flow ([MediaPreviewCard.tsx:282-323](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/MediaPreviewCard.tsx#L282-L323)) and aren't reported broken.

## Pre-implementation: confirm symptoms in browser

Before changing code, run the dev server and take "before" screenshots for each of the three symptoms with at least three sample images (portrait, landscape, square). This pins the failure mode so the fix is targeted, not speculative.

```bash
cd .worktrees/profile-photo-positioner-fix
docker compose up -d db   # if local DB isn't running
npm run dev
# Open http://localhost:3000/profile/<slug>/<memberId>
# Capture: replace-button-position, zoom-slider-only, drag-no-affordance
```

Save under `docs/plans/screenshots/2026-04-30-photo-positioner/before-*.png` (gitignored — not committed).

## Implementation

### 1. Move Replace / Remove inside the pill

**File:** [src/app/profile/[token]/[memberId]/PhotoCurrentVsProposed.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoCurrentVsProposed.tsx)

Two render branches both place the buttons at `top-2 right-2`. The pill is `aspect-[3.8/4.5] rounded-full`, so at the bounding rect's corners the pill curve is far away and the buttons appear outside the photo.

Move to **top-center, just below the top edge of the visible pill ellipse**:
- For aspect 3.8/4.5 the pill curve at the top hits the bounding rect at roughly `y ≈ rect_height × (1 − sqrt(1 − (frame_w/frame_h)²)) / 2` — but that's overkill. Practical fix: position the button row at `top-3 left-1/2 -translate-x-1/2` with a translucent background pill behind both buttons. They sit on the photo's top center, where the pill mask doesn't crop them.
- Keep the existing buttons (RefreshCw + X icons), keep the keyboard handlers, change only positioning + add a wrapper.

```tsx
<div className="absolute top-3 left-1/2 -translate-x-1/2 flex gap-1.5
                bg-black/40 backdrop-blur-sm rounded-full px-1.5 py-1">
  <OverlayButton onClick={onUploadClick} title="Replace">
    <RefreshCw className="w-4 h-4" />
  </OverlayButton>
  <OverlayButton onClick={onRemove} title="Remove">
    <X className="w-4 h-4" />
  </OverlayButton>
</div>
```

Both branches (single-pane and Current-vs-Proposed two-pane) get the same treatment.

The "Pending review" badge ([PhotoCurrentVsProposed.tsx:229-234](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoCurrentVsProposed.tsx#L229-L234)) currently sits at `top-2 left-2` — same problem. Move it to `bottom-3 left-1/2 -translate-x-1/2` so it sits at the pill's bottom-center, visible against the photo, and doesn't fight the controls at top-center.

### 2. Wheel + pinch zoom

**File:** [src/app/profile/[token]/[memberId]/PhotoPositioner.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoPositioner.tsx)

Add an `onWheel` handler on the frame. Gating: only when the frame is hovered/focused, to avoid hijacking page scroll when the user just scrolls past the form.

```tsx
const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
  if (!url || !imgDims) return;
  e.preventDefault();
  // Negative deltaY = scroll up = zoom in. Tune speed: 0.0015 feels natural.
  const dz = -e.deltaY * 0.0015;
  const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z + dz));
  const { visibleW, visibleH } = computeVisibleFractions(srcAspect, newZoom);
  const clamped = clampCrop(x, y, visibleW, visibleH);
  onChange({ x: clamped.x, y: clamped.y, zoom: newZoom });
}, [url, imgDims, srcAspect, x, y, z, onChange]);
```

For pinch on touch: use the existing `onPointerDown`/`Move`/`Up` plumbing — track a second pointer and treat the distance change as zoom delta. Reuse `dragRef` + a parallel `pinchRef`. Implementation in ~30 lines; tested on touch via Playwright if available, otherwise manual on a real device.

`touch-action: none` is already set ([PhotoPositioner.tsx:317](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoPositioner.tsx#L317)) — that disables browser's own pinch-zoom on the frame, which is exactly what we want.

Slider stays as a fallback / accessible control. Both update via the same `onChange`.

### 3. Pan affordance

**File:** [src/app/profile/[token]/[memberId]/PhotoPositioner.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoPositioner.tsx)

`cursor-grab` / `cursor-grabbing` classes are already applied conditionally ([PhotoPositioner.tsx:322](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoPositioner.tsx#L322)). Verify in the dev server they actually fire on hover (the conditional ternary looks correct; no change expected).

Add a one-time hint badge:
- Component-local state: `const [hasInteracted, setHasInteracted] = useState(false);`
- Set `true` on first `onPointerDown` or `onWheel`.
- When `!hasInteracted && url`, render `<span className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/50 text-white text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full pointer-events-none animate-pulse">Drag · scroll to zoom</span>` (when there's no Pending review badge in the same spot — i.e. the single-pane branch only).
- After interaction, fades out via opacity transition.

Persist `hasInteracted=true` in `sessionStorage` keyed on memberId so the hint doesn't reappear on every form re-render but does reappear for first-time users.

### 4. Tests

Existing tests at [PhotoPositioner.test.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoPositioner.test.tsx) and [PhotoCurrentVsProposed.test.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoCurrentVsProposed.test.tsx) cover the math. New tests:

- `wheel zoom raises zoom and re-clamps crop coords` (mock `WheelEvent` with `deltaY`).
- `wheel zoom respects MAX_ZOOM and MIN_ZOOM bounds`.
- `Replace and Remove buttons are positioned at top-center` (snapshot or class assertion against the new wrapper).
- `Pending review badge moved to bottom-center` (class assertion).

The pinch handler is hard to unit-test — verify manually + Playwright if a touch project exists.

## Critical files

| File | Change |
|---|---|
| [PhotoCurrentVsProposed.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoCurrentVsProposed.tsx) | Move Replace/Remove + Pending badge inside the visible pill. Both render branches. |
| [PhotoPositioner.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoPositioner.tsx) | Add `onWheel` zoom; add pinch via second-pointer tracking; add one-time drag hint. |
| [PhotoPositioner.test.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoPositioner.test.tsx) | New tests for wheel zoom + clamping. |
| [PhotoCurrentVsProposed.test.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/PhotoCurrentVsProposed.test.tsx) | Class-position assertions for the moved controls. |

## Verification

Per [CLAUDE.md](../../CLAUDE.md) and [docs/AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md):

1. **Pre-commit gate:** `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build`.
2. **Browser smoke (must not skip — UI work):**
   - Upload a portrait image. Drag → photo pans, cursor changes to `grabbing`. Scroll-wheel up → zooms in. Slider drag → still works. Replace button is on the photo, not floating outside.
   - Upload a landscape image. Same checks.
   - Replace flow: click Replace → file picker opens. Pick new image → preview updates with default crop.
   - Remove flow: click Remove → goes back to "+ Add photo" affordance. Click that → file picker opens.
   - Two-pane mode (with original photo): Current pane is read-only, Proposed pane has all controls. Pending badge visible at bottom-center on Proposed.
   - Mobile (375px DevTools): layout stacks; controls accessible at top-center; pinch zoom works on a real touch device (or simulator).
3. **Screenshots before / after** for the three symptoms; attach to MR.
4. **Prod verification (per CLAUDE.md "Verify in prod"):** after deploy, log in as a test member, run through replace + zoom + drag in production. Generate a single-person PPT for that member; confirm crop matches what the form showed.

## Sequencing

This work is **independent** of and follows MR !88 (slug URL + ProfileSnapshot). No code overlap; no merge ordering required. Branch off main (or off MR !88's branch if it's still in-flight when work starts).

Branch name: `feat/profile-photo-positioner-fix`.

## Out of scope (explicit)

- Replacing PhotoPositioner with `react-easy-crop` or any other library.
- Face-detection / auto-center.
- Server-side image processing (the crop coords already drive the Python renderer per the prior plan).
- Changing the pill aspect ratio.
- Adjusting any other media category (logo, video, products).
- Any animation polish beyond the one-time "Drag · scroll to zoom" hint.
