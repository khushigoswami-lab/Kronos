# Plan — External `.pptx` Link for Presentation 1 / 2 slides

## Context

Today, the "Presentation 1" (`slide_62b_presentation_1`) and "Presentation 2" (`slide_62d_presentation_2`) slide types in the BNI meeting deck are wired as `DATA_DRIVEN` video slides — they embed an `.mp4` via the `video` template (see [ppt-service/meeting_config.py:901-931](../../ppt-service/meeting_config.py#L901-L931) and [ppt-service/templates_content.py:73-95](../../ppt-service/templates_content.py#L73-L95)). That isn't what they're meant to be: in real BNI meetings, members bring their own PowerPoint decks, and these slides are supposed to hand the floor to those decks.

We want members to upload their own `.pptx`, and for the generated meeting deck to play those decks inline during slideshow. The MC runs one show on a Windows laptop with Microsoft Office desktop, hits a button on the Presentation slide, the member's deck plays in slideshow mode, and on exit PowerPoint returns to the main deck. Native PowerPoint "Hyperlink to → Other PowerPoint Presentation" feature is designed for exactly this — we're using the platform the way it was built.

The final deliverable changes shape: instead of a single `main.pptx`, the user downloads a `.zip` bundle containing `main.pptx` + a `presentations/` folder with each member's deck. The hyperlinks inside `main.pptx` are **relative** (`./presentations/<slug>.pptx`), so the bundle works on any machine as long as the MC preserves the folder structure after unzipping.

**Target platform:** Microsoft 365 / Office desktop on Windows (confirmed with user). Other platforms are out of scope.

**Status:** design only. Not scheduled for implementation yet.

---

## Implementation ordering — coexistence with ongoing 18 Apr plans

Two other plans are mid-flight on 2026-04-18 and touch adjacent files:
- [2026-04-18-slide-content-editor.md](2026-04-18-slide-content-editor.md) — upload endpoint + slide-content-editor field components (`src/app/(dashboard)/slide-manager/fields/*`, upload MIME validators, dispatcher `index.tsx`). Upload infrastructure has landed on `feat/slide-content-editor`; field UI + dispatcher still in progress.
- [2026-04-18-weekly-presentation-member-intro-media.md](2026-04-18-weekly-presentation-member-intro-media.md) — edits `ppt-service/templates_weekly.py`, `src/lib/ppt/generators/rules-based.ts`, `src/lib/ppt/types.ts`, `src/app/(dashboard)/ppt-builder/page.tsx`, docker-compose files.

Split this plan's execution into two phases to avoid collisions:

### Phase A — safe to implement now (zero conflict)

| Step | Files | Why safe |
|---|---|---|
| **0** POC | *(no code)* | Manual PowerPoint test |
| **1** Schema | [ppt-service/meeting_config.py](../../ppt-service/meeting_config.py) L901-931, [src/lib/ppt-slides.ts](../../src/lib/ppt-slides.ts) L143-145 | Neither ongoing plan touches these |
| **2** Python builder + hyperlink helper | [ppt-service/templates_content.py](../../ppt-service/templates_content.py), [ppt-service/theme.py](../../ppt-service/theme.py), [ppt-service/slide_templates.py](../../ppt-service/slide_templates.py) | intro-media only edits `templates_weekly.py`; `theme.py` additions are new helpers, no overlap |
| **6** Legacy data audit | read-only | No writes |

Phase A delivers a **Python-side external-pptx slide that works end-to-end if you hand-edit the chapter's slide-content JSON** and manually place the member deck at the expected path. Enough to validate the whole rendering path without waiting on the UI.

### Phase B — wait for the other two plans to land first

| Step | Files | Conflict |
|---|---|---|
| **3** Upload MIME | [src/lib/uploads/slide-content-upload.mjs](../../src/lib/uploads/slide-content-upload.mjs), [upload route](../../src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts) | Created by slide-content-editor; additive but cleaner to extend after that file stabilises |
| **4** `PptxUploadField` + dispatcher wiring | [src/app/(dashboard)/slide-manager/fields/](../../src/app/(dashboard)/slide-manager/fields/) | Dispatcher `index.tsx` is actively being built; adding a `case "pptx":` mid-flight would collide |
| **5** ZIP bundle + endpoint swap | new [src/app/api/ppt/generate-bundle/route.ts](../../src/app/api/ppt/generate-bundle/route.ts) *(safe)*; but one-line swap in [ppt-builder/page.tsx](../../src/app/(dashboard)/ppt-builder/page.tsx) collides with intro-media's card-field edits | Build the new route any time; defer the `page.tsx` swap |

Phase B is ~half a day once unblocked.

---

## Step 0 — POC feasibility gate (no code)

This is a hard gate. If the hyperlink-in-slideshow behavior doesn't work cleanly on a real Windows + Office desktop machine, the rest of the plan is moot.

Hand-build in PowerPoint:
1. `demo.pptx` — 3 plain slides, one with an embedded image and one with an embedded `.mp4` (verify media survives the hop).
2. `main.pptx` — one slide with a large rounded rectangle labeled "Start Presentation". Insert → Action → Hyperlink to → **Other PowerPoint Presentation** → `./presentations/demo.pptx`. Save.
3. Zip layout:
   ```
   bundle.zip
   ├── main.pptx
   └── presentations/
       └── demo.pptx
   ```

Open on a clean Windows 10/11 + Office desktop machine with default Protected View, press F5, and verify all of:

- [ ] Click the button → `demo.pptx` opens in **slideshow mode** (not edit mode)
- [ ] Arrow through `demo.pptx` → image renders, embedded video plays
- [ ] End of `demo.pptx` → auto-returns to `main.pptx` slideshow at the next slide
- [ ] Keyboard-only path works (Tab → Enter to fire the link)
- [ ] Security prompt on first click is either absent or one-click-dismissable
- [ ] Move the unzipped folder to a different path (incl. one with spaces, Dropbox-synced folder) → link still resolves
- [ ] Open `main.pptx` in PowerPoint, save, unzip and inspect `ppt/slides/_rels/slide1.xml.rels` → `Target="./presentations/demo.pptx"` and `TargetMode="External"` survive the round-trip (Office did NOT silently rewrite to absolute)

**If any of the first five fail → stop and re-scope** (fallbacks: OLE-embed the member decks into `main.pptx`, or render member decks to images; both are significantly more work).

**If the round-trip rewrite check (#7) fails → we can still ship,** but we must never open `main.pptx` in PowerPoint before shipping (generate → zip → deliver; no hand edits).

---

## Step 1 — Schema: new field type `pptx` and template `external_pptx`

Introduce a first-class template rather than overloading `video`. Reason: [ppt-service/theme.py:453-483](../../ppt-service/theme.py#L453-L483) (`_add_video_with_black_bg`) embeds mp4 with autoplay + black poster frame — semantically unrelated to "button that hyperlinks to another deck." Overloading would pollute that helper with runtime branches.

Changes:
- [ppt-service/meeting_config.py:901-931](../../ppt-service/meeting_config.py#L901-L931) — for both slide_62b and slide_62d, switch `"template": "video"` → `"template": "external_pptx"`, and field `{"key": "video_path", "type": "video"}` → `{"key": "pptx_path", "type": "pptx", "label": "Presentation File (.pptx)"}`.
- [src/lib/ppt-slides.ts:143-145](../../src/lib/ppt-slides.ts#L143-L145) — update frontend catalog entries to match (`templateKey` → `"external_pptx"`).
- The `/api/ppt/slide-schemas` proxy at [src/app/api/ppt/slide-schemas/route.ts](../../src/app/api/ppt/slide-schemas/route.ts) has a 5-min cache; either wait out the TTL after deploy or bounce the server.

**Verify:** `GET /api/ppt/slide-schemas` returns the two slides with `template=external_pptx`, field type `pptx`.

---

## Step 2 — Python: `build_external_pptx_slide` + hyperlink helper

New builder in [ppt-service/templates_content.py](../../ppt-service/templates_content.py), sibling to `build_video_slide`:
- `build_external_pptx_slide(prs, data)` — receives `title`, `pptx_path` (original Node upload path, for logging/existence check), and `pptx_rel_target` (the relative hyperlink string baked by the Node side in Step 5).
- Visual: reuse `_add_bg` and `_add_title` from [ppt-service/theme.py:488](../../ppt-service/theme.py#L488). Center a large rounded rectangle (`MSO_SHAPE.ROUNDED_RECTANGLE`; pattern already used at [ppt-service/theme.py:544](../../ppt-service/theme.py#L544)) — red fill, white "▶ Start Presentation" label, ~8" × 3.5".

New helper `_add_pptx_hyperlink(shape, relative_target)` in [ppt-service/theme.py](../../ppt-service/theme.py) near the video helpers:
- **First attempt:** `shape.click_action.hyperlink.address = "./presentations/<slug>.pptx"`.
- **Implementation risk:** python-pptx's `Hyperlink.address` setter is known to URL-normalize. **During implementation,** write the builder output to disk, unzip as ZIP, and grep `ppt/slides/_rels/slide*.xml.rels` to confirm the `Target` came out as `./presentations/<slug>.pptx` and `TargetMode="External"`.
- **Fallback if the high-level API mangles the path:** drop to raw OPC — add a rel of type `http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink` with `TargetMode="External"` via `slide.part.rels`, then inject `<a:hlinkClick r:id="..."/>` into the shape XML via `lxml`. Well-trodden path; OOXML spec is stable.

Register the builder in [ppt-service/slide_templates.py](../../ppt-service/slide_templates.py) TEMPLATE_MAP (near line 32) — `'external_pptx': build_external_pptx_slide`.

**Verify:** run the builder standalone with a dummy payload, place output next to a real `presentations/demo.pptx`, open in PowerPoint, press F5, click the button → POC behavior.

---

## Step 3 — Upload validation for `.pptx`

Changes in [src/lib/uploads/slide-content-upload.mjs](../../src/lib/uploads/slide-content-upload.mjs):
- Add MIME set: `application/vnd.openxmlformats-officedocument.presentationml.presentation`. Also accept `application/octet-stream` **only when** filename ends in `.pptx` (browsers inconsistent on .pptx MIME).
- Add `PPTX_MAX_BYTES = 250 * 1024 * 1024` — member decks with embedded video realistically hit 100–200 MB, leave headroom.
- Extend `validateUpload` with category `"pptx"`. Keep pure-function style.
- Check the upload route at [src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts](../../src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts) — confirm `export const runtime = "nodejs"` and add `export const maxDuration = 300` so 250 MB multipart streams don't time out.

Extend the existing `node:test` suite for `slide-content-upload.mjs` with: valid pptx MIME, octet-stream + `.pptx` name (accept), octet-stream + non-`.pptx` name (reject), oversized pptx (reject), extension-guard bypass attempt.

**Verify:** `curl -F file=@member-deck.pptx` to the upload endpoint → file lands at `public/uploads/slide-content/<chapterId>/<slideId>/pptx_path-<uuid>.pptx`.

---

## Step 4 — UI: `PptxUploadField`

New component [src/app/(dashboard)/slide-manager/fields/PptxUploadField.tsx](../../src/app/(dashboard)/slide-manager/fields/PptxUploadField.tsx) — clone [VideoUploadField.tsx](../../src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx) which already uses `uploadFileWithProgress` from [upload.ts](../../src/app/(dashboard)/slide-manager/fields/upload.ts) for large files with progress bars.

- `accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"`
- Help text: `"PowerPoint .pptx only. Up to 250 MB."`
- Icon swap (e.g. `Presentation` from lucide-react)
- Preview: no thumbnail (can't render pptx client-side); show filename + size + remove button

Wire into the field switch at [src/app/(dashboard)/slide-manager/fields/index.tsx](../../src/app/(dashboard)/slide-manager/fields/index.tsx) — `case "pptx": return <PptxUploadField ... />`.

**Verify:** open slide-content editor for a Presentation 1 slide, upload a real `.pptx`, confirm it persists in the chapter's slide-content state and survives a reload.

---

## Step 5 — ZIP bundling on the Node side

**Decision: bundle in Node, not Python.** Member `.pptx` files already live on the Node filesystem at `public/uploads/slide-content/...`. Shipping them over HTTP to Flask just to zip them is wasteful and makes the ppt-service stateful about chapter uploads. Node has `archiver` for streaming zips.

Flow (in a new route `POST /api/ppt/generate-bundle` at [src/app/api/ppt/generate-bundle/route.ts](../../src/app/api/ppt/generate-bundle/route.ts) or folded into the existing [src/app/api/ppt/route.ts](../../src/app/api/ppt/route.ts)):

1. Before calling Flask's `generate-full`, scan the payload for slides of type `external_pptx`. For each, derive a stable slug (e.g. `presentation-1`, `presentation-2` from the slide id) and record `{ slug → absoluteSourcePath }` **scoped to the request** (never module-level — would be unsafe under concurrent generation).
2. Rewrite the payload: replace the absolute `pptx_path` with `pptx_rel_target: "./presentations/<slug>.pptx"`. Keep `pptx_path` for Python-side existence check / logging.
3. Forward to Flask → receive `{ filename, url }` for `main.pptx`.
4. Fetch `main.pptx` bytes from `${PPT_SERVICE_URL}/static/downloads/<filename>` (same pattern as [src/app/api/ppt/download/route.ts](../../src/app/api/ppt/download/route.ts)).
5. Stream a zip with `archiver`:
   - `main.pptx` at root
   - Each `slug → path` streamed in as `presentations/<slug>.pptx`
6. Return as `ReadableStream` with `Content-Type: application/zip`, `Content-Disposition: attachment; filename="BNI_Meeting_<id>.zip"`. Omit `Content-Length` (chunked).

Frontend: [src/app/(dashboard)/ppt-builder/page.tsx:406](../../src/app/(dashboard)/ppt-builder/page.tsx#L406) — swap `generate-full` → `generate-bundle`; `downloadUrl` points at the zip URL.

Dependency: add `archiver` to `package.json` (prefer over `yazl` for streaming API ergonomics).

**Implementation risk flags:**
- Stream don't buffer — 200 MB × 2 + main would blow RAM under concurrent requests.
- Request-scoped mapping only; no module-level mutable state.
- Next.js multipart / response size limits — confirm no reverse proxy is capping at sub-500 MB.

**Verify:** generate a meeting with both Presentation slides populated; download zip; unzip on Windows; run POC click-and-return for each.

---

## Step 6 — Legacy data handling

Existing chapter slide-content JSON may have `{"video_path": "/uploads/...mp4"}` stored for slide_62b/d from before. New field key is `pptx_path`, so old `video_path` data becomes orphaned. Before shipping, grep prod chapter slide-content (see [src/lib/slide-content-assets.ts](../../src/lib/slide-content-assets.ts)) — if near-zero rows, **ignore and document**. If non-trivial usage, write a one-shot cleanup to unset `video_path` for these slides (don't try to auto-migrate mp4 → pptx; they're different media).

---

## Critical files

**Python (ppt-service):**
- [ppt-service/meeting_config.py](../../ppt-service/meeting_config.py) — schema change (Step 1)
- [ppt-service/templates_content.py](../../ppt-service/templates_content.py) — new builder (Step 2)
- [ppt-service/theme.py](../../ppt-service/theme.py) — new hyperlink helper (Step 2)
- [ppt-service/slide_templates.py](../../ppt-service/slide_templates.py) — register template (Step 2)

**Node (Next.js):**
- [src/lib/ppt-slides.ts](../../src/lib/ppt-slides.ts) — frontend catalog (Step 1)
- [src/lib/uploads/slide-content-upload.mjs](../../src/lib/uploads/slide-content-upload.mjs) — accept pptx (Step 3)
- [src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts](../../src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts) — body size / timeout (Step 3)
- [src/app/(dashboard)/slide-manager/fields/PptxUploadField.tsx](../../src/app/(dashboard)/slide-manager/fields/PptxUploadField.tsx) — new component (Step 4)
- [src/app/(dashboard)/slide-manager/fields/index.tsx](../../src/app/(dashboard)/slide-manager/fields/index.tsx) — wire field type (Step 4)
- [src/app/api/ppt/generate-bundle/route.ts](../../src/app/api/ppt/generate-bundle/route.ts) — new route, ZIP bundling (Step 5)
- [src/app/(dashboard)/ppt-builder/page.tsx](../../src/app/(dashboard)/ppt-builder/page.tsx) — swap endpoint (Step 5)
- [package.json](../../package.json) — `archiver` dependency (Step 5)

**Reused utilities (don't rewrite):**
- `_add_bg`, `_add_title`, rounded-rect pattern from [ppt-service/theme.py](../../ppt-service/theme.py)
- `uploadFileWithProgress` from [src/app/(dashboard)/slide-manager/fields/upload.ts](../../src/app/(dashboard)/slide-manager/fields/upload.ts)
- `validateUpload` pattern in [src/lib/uploads/slide-content-upload.mjs](../../src/lib/uploads/slide-content-upload.mjs)
- Flask download proxy pattern at [src/app/api/ppt/download/route.ts](../../src/app/api/ppt/download/route.ts)

---

## End-to-end verification

After all steps, on a real chapter:

1. Chapter admin opens the slide-content editor for a meeting → uploads `deck-a.pptx` to Presentation 1 → uploads `deck-b.pptx` to Presentation 2 → saves
2. Clicks "Generate Full PPT" → downloads `BNI_Meeting_<id>.zip`
3. Unzips on a Windows + Office desktop machine
4. Opens `main.pptx` → F5 → arrows through to Presentation 1 slide → clicks button → `deck-a.pptx` opens in slideshow → plays through → returns to main
5. Continues to Presentation 2 slide → clicks → `deck-b.pptx` plays → returns
6. Moves the unzipped folder to another location → reopens → hyperlinks still resolve
7. Confirms `main.pptx` alone (folder deleted) fails gracefully with Office's "cannot find file" dialog (not a crash)

---

## Risk summary

1. **Relative-path rewrite by Office on save** — caught by POC Step 0.
2. **python-pptx mangling relative external hyperlink** — caught in Step 2; fallback is raw OPC.
3. **Protected View re-prompt on each click** — acceptable if one-click, blocker if per-click admin prompt.
4. **Large-upload body size caps** at any layer (Next.js, reverse proxy) — discoverable only by trying a real 200 MB file against staging.
5. **Slideshow return behavior** assumed default; exotic Office settings may vary.
