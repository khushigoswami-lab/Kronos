# Per-Slide Video Element Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Frontend-involved plan — also invoke `frontend-design:frontend-design` and `ui-ux-pro-max` at the design stage per `docs/AGENT_EXECUTION_GUIDE.md` §2a.

**Goal:** Let admins upload a video (MP4) and place it on a specific slide layout, with quick "Full bleed / Half bleed / Center" size presets, and keep it freely draggable/resizable afterward like any other element.

**Architecture:** New `video` element type (parallel to `image`, not a variant of it — video needs a poster frame + duration that images don't). Reuses the existing `LayoutAsset` table (no migration — see Decisions Locked). Uploading a video shells out to **ffmpeg**, already used by `ppt-service` (see `ppt-service/Dockerfile:3-5`, `ppt-service/requirements.txt`'s `imageio-ffmpeg`), but **not currently present in the main app's container** — this plan adds it there too, since the Next.js upload route (not the Python service) is what needs to probe dimensions/duration and extract a poster frame at upload time. PPT generation embeds the actual video into the slide via `python-pptx`'s `add_movie`.

**Tech Stack:** Next.js 16 API route (`child_process.execFile`, no new npm dependency), `ffmpeg`/`ffprobe` CLI (system dependency, already proven in this stack), python-pptx `add_movie`.

## Global Constraints
- No new npm dependency for probing/thumbnailing — shell out to the `ffmpeg`/`ffprobe` binaries via Node's built-in `child_process`, exactly the tool this repo already relies on elsewhere.
- No Prisma migration — `LayoutAsset.width`/`height` already fit video frame dimensions; the poster frame is stored by filename convention, not a new column (see Decisions Locked).
- MP4 (H.264) only for v1 — this is the one format `python-pptx.add_movie` reliably embeds across PowerPoint versions. WebM/MOV are explicitly out of scope; if requested later, that's a new plan, not a scope-creep into this one.
- Max upload size for video: 100 MB (vs. 10 MB for images) — meeting-length highlight clips, not full recordings.
- Title case UI copy.

## Decisions Locked
1. **No new DB columns.** A video's poster frame is derived by filename convention: if the asset file is `<sha256>.mp4`, its poster lives alongside it as `<sha256>.poster.jpg` in the same directory. Any code that has the video's resolved path can derive the poster path with simple string manipulation — no extra lookup needed.
2. **`LayoutAsset.mimeType` is the video/image discriminator.** `mimeType.startsWith("video/")` is checked wherever image vs. video assets need different handling (Uploads panel thumbnail, canvas rendering). No new `kind` enum column.
3. **Fit presets are one-time size shortcuts, not stored state.** "Full bleed"/"Half bleed"/"Center" are buttons that set the element's `bbox` once; the element has no persisted `fit` field. This matches how every other element (rect/image/timer) works — position/size lives in `bbox` and nothing else.
4. **The canvas shows the poster frame, not a live `<video>`.** Konva can't reliably rasterize a playing `<video>` element across browsers, and the editor is an authoring tool, not a playback preview. A small "▶" badge overlays the poster thumbnail so it reads clearly as a video, not a static image.

---

## What already exists (reuse, don't rebuild)

- `LayoutAsset` Prisma model (`prisma/schema.prisma:917-934`) — generic enough for video already (`width`/`height`/`mimeType`/`sizeBytes`/`sha256` all apply).
- Upload route dedup/write pattern: `src/app/api/uploads/layout-asset/route.ts:66-200` (SHA256 dedup, dual-write to `public/uploads/...` + `UPLOAD_DIR`, race-safe create).
- `image` element's canvas rendering (`ImageElementShape`, `EditorCanvas.tsx:813+`) and direct-insert pattern (`onInsertImage`, `LayoutsEditor.tsx:491-503`) — the video element's canvas component and insert handler are siblings of these, not modifications to them.
- `_render_image` / `asset_lookup` plumbing in `ppt-service/master_layout.py:328-341` and `src/lib/ppt/layout-asset-lookup.ts` — the video renderer is a new sibling function, `asset_lookup` resolution is unchanged (still just `id -> path`).
- ffmpeg is already a proven system dependency in this stack (`ppt-service/Dockerfile:3-5`) — this plan follows the same install pattern for the main app's Dockerfile.

---

## File Structure

| File | Responsibility |
|---|---|
| `Dockerfile` (repo root) | Add `ffmpeg` system package |
| `src/lib/video-probe.ts` | `probeVideo(filePath)`: shells to `ffprobe` for width/height/duration; `extractPosterFrame(filePath, outputPath)`: shells to `ffmpeg` for a JPEG poster |
| `src/app/api/uploads/layout-asset/route.ts` | Accept `video/mp4`, branch to video probing/poster-extraction instead of `sniffImageDimensions` |
| `src/lib/ppt/master-layout.ts` | Add `videoElementSchema` |
| `src/app/layouts/lib/seed-assets.ts` / asset resolver | Add a `posterUrlOf(assetId)` helper for canvas thumbnails |
| `src/app/layouts/components/EditorCanvas.tsx` | `case "video"` in `ElementShape` — poster image + play badge |
| `src/app/layouts/hooks/useEditorTool.ts`, `EditorToolbar.tsx` | New `"video"` tool + toolbar button |
| `src/app/layouts/components/EditorRightRail.tsx` | `VideoUploadPanel` (upload/pick), `ElementInspector` video branch (Full bleed/Half bleed/Center buttons) |
| `src/app/layouts/LayoutsEditor.tsx` | `onInsertVideo(assetId)` |
| `ppt-service/master_layout.py` | `_render_video()` using `add_movie` |
| `tests/layouts-editor-video.spec.ts`, `src/lib/__tests__/video-probe.test.ts`, `ppt-service/tests/test_master_layout.py` | Test coverage per layer |

---

### Task 1: Add ffmpeg to the main app's Docker image

**Files:**
- Modify: `Dockerfile` (repo root)

- [ ] **Step 1:** Read the current `Dockerfile` to find its base-image `apt-get install` layer (or add one if the base image doesn't have one yet — e.g. if it's a `node:*-slim` or `node:*-alpine` base, note Alpine uses `apk add --no-cache ffmpeg` instead of `apt-get`; check the `FROM` line first and match the correct package manager for that base).

- [ ] **Step 2:** Add the install line, mirroring `ppt-service/Dockerfile:3-5`'s comment style:

```dockerfile
# Install FFmpeg for video upload processing (dimension probe + poster frame extraction).
RUN apt-get update && \
    apt-get install -y --no-install-recommends ffmpeg && \
    rm -rf /var/lib/apt/lists/*
```

(Use `apk add --no-cache ffmpeg` instead if the base image is Alpine — confirm via the `FROM` line before writing this.)

- [ ] **Step 3:** Rebuild locally and verify: `docker compose build app && docker compose run --rm app ffmpeg -version && docker compose run --rm app ffprobe -version`
Expected: both print version info, no "command not found".

- [ ] **Step 4:** Also confirm local dev (non-Docker `npm run dev`) has `ffmpeg`/`ffprobe` on `PATH` — run `ffmpeg -version` in the dev shell. If missing, note this as a one-time local machine setup step in this plan's final report (not something the plan can fix — it's the developer's host, not the container).

- [ ] **Step 5: Commit**

```bash
git add Dockerfile
git commit -m "chore(docker): add ffmpeg to the app image for video upload processing"
```

---

### Task 2: `video-probe.ts` — ffprobe dimensions/duration + ffmpeg poster extraction

**Files:**
- Create: `src/lib/video-probe.ts`
- Test: `src/lib/__tests__/video-probe.test.ts`

**Interfaces:**
- Produces:
  - `probeVideo(filePath: string): Promise<{ width: number; height: number; durationSeconds: number }>`
  - `extractPosterFrame(filePath: string, outputPath: string): Promise<void>`
  - Both consumed by Task 3 (upload route).

- [ ] **Step 1: Write the failing test**

```typescript
// src/lib/__tests__/video-probe.test.ts
import { describe, it, expect, beforeAll } from "vitest";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import fs from "fs/promises";
import os from "os";
import { probeVideo, extractPosterFrame } from "../video-probe";

const execFileAsync = promisify(execFile);

describe("video-probe", () => {
  let fixturePath: string;

  beforeAll(async () => {
    // Generate a tiny 1s, 320x240, red-frame test MP4 with ffmpeg itself —
    // no binary test fixture checked into the repo.
    fixturePath = path.join(os.tmpdir(), "video-probe-test-fixture.mp4");
    await execFileAsync("ffmpeg", [
      "-y", "-f", "lavfi", "-i", "color=c=red:s=320x240:d=1",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", fixturePath,
    ]);
  });

  it("probes width, height, and duration", async () => {
    const result = await probeVideo(fixturePath);
    expect(result.width).toBe(320);
    expect(result.height).toBe(240);
    expect(result.durationSeconds).toBeGreaterThan(0.5);
    expect(result.durationSeconds).toBeLessThan(1.5);
  });

  it("extracts a poster JPEG that exists and is non-empty", async () => {
    const posterPath = path.join(os.tmpdir(), "video-probe-test-poster.jpg");
    await extractPosterFrame(fixturePath, posterPath);
    const stat = await fs.stat(posterPath);
    expect(stat.size).toBeGreaterThan(0);
    await fs.unlink(posterPath);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/__tests__/video-probe.test.ts`
Expected: FAIL — `video-probe.ts` doesn't exist (module not found).

- [ ] **Step 3: Implement**

```typescript
// src/lib/video-probe.ts
//
// Thin wrappers around the system ffmpeg/ffprobe binaries (see Dockerfile —
// installed alongside the app, mirroring ppt-service's existing use of
// ffmpeg). No npm video-processing dependency: this repo prefers shelling
// out to a proven CLI over adding a JS wrapper library for a handful of
// one-shot calls.

import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export type VideoProbeResult = {
  width: number;
  height: number;
  durationSeconds: number;
};

export async function probeVideo(filePath: string): Promise<VideoProbeResult> {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v", "error",
    "-select_streams", "v:0",
    "-show_entries", "stream=width,height:format=duration",
    "-of", "json",
    filePath,
  ]);
  const parsed = JSON.parse(stdout) as {
    streams: Array<{ width: number; height: number }>;
    format: { duration: string };
  };
  const stream = parsed.streams[0];
  if (!stream) {
    throw new Error(`ffprobe found no video stream in ${filePath}`);
  }
  return {
    width: stream.width,
    height: stream.height,
    durationSeconds: parseFloat(parsed.format.duration),
  };
}

export async function extractPosterFrame(filePath: string, outputPath: string): Promise<void> {
  await execFileAsync("ffmpeg", [
    "-y", // overwrite if present
    "-i", filePath,
    "-vframes", "1",
    "-q:v", "2",
    outputPath,
  ]);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/__tests__/video-probe.test.ts`
Expected: PASS (requires `ffmpeg`/`ffprobe` on `PATH` — this is why Task 1 comes first; if running outside Docker, ensure your local dev shell has them too, per Task 1 Step 4).

- [ ] **Step 5: Commit**

```bash
git add src/lib/video-probe.ts src/lib/__tests__/video-probe.test.ts
git commit -m "feat(video): add ffprobe/ffmpeg wrappers for dimension probing and poster extraction"
```

---

### Task 3: Extend the upload route to accept MP4 video

**Files:**
- Modify: `src/app/api/uploads/layout-asset/route.ts`
- Test: `src/app/api/uploads/__tests__/route.test.ts` (this repo already has `src/app/api/uploads/layout-asset/__tests__/route.test.ts` — read it first and follow its exact request-mocking pattern)

**Interfaces:**
- Consumes: `probeVideo`, `extractPosterFrame` from Task 2.
- Produces: no new response shape — `POST /api/uploads/layout-asset` still returns `{ asset: LayoutAsset & { url }, deduped }`; the front-end derives the poster URL from `asset.url` by convention (swap the file extension for `.poster.jpg`), so no new field is needed on the response either.

- [ ] **Step 1: Write the failing test**

```typescript
// add to src/app/api/uploads/layout-asset/__tests__/route.test.ts, following
// its existing request-construction helper for POST — read the file first
// and match its exact FormData/File mocking approach rather than reinventing it.

it("accepts an MP4 upload and stores width/height/sizeBytes from ffprobe", async () => {
  const videoBuffer = await generateTestMp4Buffer(); // see Step 3 helper below
  const req = buildUploadRequest(videoBuffer, "clip.mp4", "video/mp4"); // match this file's existing helper name/signature
  const res = await POST(req);
  expect(res.status).toBe(201);
  const body = await res.json();
  expect(body.asset.mimeType).toBe("video/mp4");
  expect(body.asset.width).toBe(320);
  expect(body.asset.height).toBe(240);
});

it("rejects a video over the 100MB limit", async () => {
  // construct a File whose reported size exceeds 100 * 1024 * 1024 without
  // actually allocating that much memory in the test — mock `file.size`
  // directly since the route checks `file.size` before reading bytes.
  const req = buildUploadRequest(Buffer.from("x"), "big.mp4", "video/mp4", { sizeOverride: 101 * 1024 * 1024 });
  const res = await POST(req);
  expect(res.status).toBe(413);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/api/uploads/layout-asset/__tests__/route.test.ts`
Expected: FAIL — current `ALLOWED_EXT`/`ALLOWED_MIME` reject `.mp4`/`video/mp4` with a 415.

- [ ] **Step 3: Implement**

In `route.ts`, add a video-specific size limit and allowed set alongside the existing image ones (lines 15-16):

```typescript
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB
const ALLOWED_EXT = new Set(["png", "jpg", "jpeg", "mp4"]);
const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "video/mp4"]);
const VIDEO_EXT = new Set(["mp4"]);
```

Update the size check (currently a single `MAX_BYTES` compared unconditionally) to branch by type:

```typescript
    const isVideo = VIDEO_EXT.has(ext);
    const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (file.size > maxBytes) {
      return NextResponse.json(
        { error: `File exceeds ${maxBytes / (1024 * 1024)}MB limit` },
        { status: 413 },
      );
    }
```

Replace the dimension-sniffing step (currently `const dim = sniffImageDimensions(buf, ext);`) with a branch:

```typescript
    let dim: { w: number; h: number };
    let posterBuf: Buffer | null = null;
    if (isVideo) {
      // Video must land on disk before ffprobe/ffmpeg can read it — write to
      // a temp path first, probe it, then move into the real upload dir
      // once we know the write succeeded (mirrors the "write before DB
      // insert" ordering already used below for images).
      const tmpPath = path.join(os.tmpdir(), `upload-${sha256}.mp4`);
      await writeFile(tmpPath, buf);
      try {
        const probe = await probeVideo(tmpPath);
        dim = { w: probe.width, h: probe.height };
        const posterTmpPath = path.join(os.tmpdir(), `upload-${sha256}.poster.jpg`);
        await extractPosterFrame(tmpPath, posterTmpPath);
        posterBuf = await readFile(posterTmpPath);
        await unlink(posterTmpPath).catch(() => {});
      } finally {
        await unlink(tmpPath).catch(() => {});
      }
    } else {
      const imgDim = sniffImageDimensions(buf, ext);
      if (!imgDim) {
        return NextResponse.json({ error: "Could not parse image dimensions" }, { status: 422 });
      }
      dim = imgDim;
    }
```

Add `import os from "os";` and `import { readFile, unlink } from "fs/promises";` (alongside the existing `writeFile, mkdir` import) and `import { probeVideo, extractPosterFrame } from "@/lib/video-probe";` to the top of the file.

After the main file `writeFile(filePath, buf)` call (line 147), write the poster alongside it when present:

```typescript
    await writeFile(filePath, buf);
    if (posterBuf) {
      const posterFilename = `${sha256}.poster.jpg`;
      await writeFile(path.join(uploadDir, posterFilename), posterBuf);
    }
```

Do the same in the `UPLOAD_DIR` dual-write block (lines 149-157) — write `posterBuf` there too when present, using the same `altDir` and `posterFilename`.

The `prisma.layoutAsset.create` call needs no schema change — `width`/`height` now hold video frame dimensions when `mimeType` is `video/mp4`, exactly per Decisions Locked #1/#2.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/api/uploads/layout-asset/__tests__/route.test.ts`
Expected: PASS (both new tests + all pre-existing image-upload tests unchanged).

- [ ] **Step 5: Update the file-picker `accept` attribute**

In `EditorRightRail.tsx`'s `UploadsPanel` (the general asset library, `accept="image/png,image/jpeg"` at line ~257) — leave this one alone; the general Uploads panel stays image-only. Video gets its **own** dedicated upload panel in Task 5, with its own `accept="video/mp4"` input — don't conflate the two panels.

- [ ] **Step 6: Commit**

```bash
git add src/app/api/uploads/layout-asset/route.ts src/app/api/uploads/layout-asset/__tests__/route.test.ts
git commit -m "feat(uploads): accept MP4 video uploads with ffprobe dimensions + poster frame"
```

---

### Task 4: `video` element schema

**Files:**
- Modify: `src/lib/ppt/master-layout.ts`
- Test: `src/lib/ppt/__tests__/master-layout.test.ts` (same file Task 1 of the Timer plan may have already created — check first, append to it rather than re-creating)

**Interfaces:**
- Produces: `LayoutElement` gains a `{ type: "video", bbox, assetId }` member.

- [ ] **Step 1: Write the failing test**

```typescript
describe("video element", () => {
  it("accepts a valid video element", () => {
    const result = masterLayoutDocumentSchema.safeParse({
      version: 1, size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#FFFFFF" }, slots: [],
      elements: [{ id: "v1", type: "video", bbox: { x: 0, y: 0, w: 13.333, h: 7.5 }, assetId: "abc-123" }],
    });
    expect(result.success).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/ppt/__tests__/master-layout.test.ts`
Expected: FAIL — `type: "video"` isn't a union member yet.

- [ ] **Step 3: Implement**

Add to `master-layout.ts`, after `imageElementSchema` (line 120):

```typescript
const videoElementSchema = z.object({
  ...elementBase,
  type: z.literal("video"),
  bbox: bboxSchema,
  assetId: z.string().min(1),
});
```

Add `videoElementSchema` to the `elementSchema` union (alongside `timerElementSchema` if the Timer plan already landed, or on its own otherwise):

```typescript
const elementSchema = z.discriminatedUnion("type", [
  rectElementSchema,
  textElementSchema,
  imageElementSchema,
  lineElementSchema,
  ellipseElementSchema,
  videoElementSchema,
  // timerElementSchema — present if docs/plans/2026-07-29-layout-timer-per-slide-element.md already landed
]);
```

- [ ] **Step 4: Run test, verify pass, then commit**

Run: `npx vitest run src/lib/ppt/__tests__/master-layout.test.ts` → PASS.

```bash
git add src/lib/ppt/master-layout.ts src/lib/ppt/__tests__/master-layout.test.ts
git commit -m "feat(layouts): add video as a per-slide element type"
```

---

### Task 5: Video tool, upload panel, canvas rendering, fit presets

**Files:**
- Modify: `src/app/layouts/hooks/useEditorTool.ts`, `EditorToolbar.tsx` (new `"video"` tool)
- Modify: `src/app/layouts/components/EditorRightRail.tsx` (`VideoUploadPanel`, `ElementInspector` video branch)
- Modify: `src/app/layouts/components/EditorCanvas.tsx` (`case "video"` — poster thumbnail + play badge)
- Modify: `src/app/layouts/LayoutsEditor.tsx` (`onInsertVideo`)
- Test: `tests/layouts-editor-video.spec.ts`

**Interfaces:**
- Consumes: `docState.addElement`/`setSelection` (as in every prior insert handler), the uploaded asset's `id`/`url` from `POST /api/uploads/layout-asset` (Task 3).
- Produces: `onInsertVideo(assetId: string): void`.

- [ ] **Step 1: Add the `"video"` tool value** in `useEditorTool.ts`, mirroring how `"icon"` was added (see `docs/plans/2026-07-29-layout-icon-element.md` Task 3 Step 1 if that plan landed first) — same mechanism, different tool name and keyboard shortcut (`V` is likely already Rect's shortcut per the header comment `useEditorTool` shortcuts "V/R/T/L/O" — confirm the actual mapping in the file, since V might mean "select" (Move) rather than Rect; pick an unused letter, e.g. `M` for "Movie", and confirm it doesn't collide before wiring it).

- [ ] **Step 2: Add the toolbar button** in `EditorToolbar.tsx`, using lucide's `Video` icon, tooltip "Insert video".

- [ ] **Step 3: `onInsertVideo` in `LayoutsEditor.tsx`**, below `onInsertImage`:

```typescript
const onInsertVideo = (assetId: string) => {
  // Default to a centered, contained size (roughly the "Center" preset) —
  // admins pick a bleed preset or drag/resize immediately after.
  const w = 6;
  const h = 3.375; // 16:9
  const id = `el-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  docState.addElement({
    id,
    type: "video",
    bbox: { x: (SLIDE_W_INCHES - w) / 2, y: (SLIDE_H_INCHES - h) / 2, w, h },
    assetId,
  });
  docState.setSelection(id);
  onSelectTool("select");
};
```

- [ ] **Step 4: `VideoUploadPanel` in `EditorRightRail.tsx`** — mirrors `UploadsPanel` (lines 197-318) but:
  - `accept="video/mp4"` on the file input
  - lists only assets where `asset.mimeType === "video/mp4"` (filter the `useChapterAssets()` list)
  - thumbnails point at the poster JPEG, not the raw video: `asset.url.replace(/\.mp4$/, ".poster.jpg")`
  - Add the render short-circuit for `activeTool === "video"` in the main `EditorRightRail` return, mirroring the existing `activeTool === "image"` block (lines 65-100), rendering `<VideoUploadPanel chapterId={chapterId} onPick={onInsertVideo} />`.

- [ ] **Step 5: Canvas rendering** — add `case "video"` to `ElementShape`'s switch in `EditorCanvas.tsx`, after `case "image"`:

```typescript
case "video": {
  const { x, y } = xy(element.bbox.x, element.bbox.y);
  const w = dim(element.bbox.w);
  const h = dim(element.bbox.h);
  const posterUrl = useResolvedAssetUrl(element.assetId)?.replace(/\.mp4$/, ".poster.jpg") ?? null;
  const posterImg = useUrlImage(posterUrl);
  return (
    <Group
      ref={(n) => registerRef(n)}
      x={x} y={y}
      listening={interactive}
      draggable={interactive}
      dragBoundFunc={createDragBoundFunc(w, h)}
      onMouseDown={(e) => { e.cancelBubble = true; onSelect(); }}
      onDragMove={dragHandler}
      onDragEnd={onDragEnd}
      onTransformEnd={(e) => transformHandler(e.target)}
    >
      {posterImg ? (
        <KonvaImage image={posterImg} width={w} height={h} listening={false} />
      ) : (
        <Rect width={w} height={h} fill="#1F2937" listening={false} />
      )}
      <Circle x={w / 2} y={h / 2} radius={Math.min(w, h) * 0.15} fill="rgba(0,0,0,0.55)" listening={false} />
      <RegularPolygon sides={3} radius={Math.min(w, h) * 0.09} rotation={90} x={w / 2 + Math.min(w, h) * 0.02} y={h / 2} fill="#FFFFFF" listening={false} />
    </Group>
  );
}
```

Note: React hooks (`useResolvedAssetUrl`, `useUrlImage`) can't be called conditionally inside a `switch` case in a way that changes hook-call order between renders. Since `ElementShape` is a single component handling one element per instance (one element type per mounted instance, not switching type at runtime), this is safe — but confirm by checking whether `ElementShape` is ever re-used across different `element.type` values for the *same* mounted instance (it isn't — React keys each element by `element.id` in the parent's `.map()`, so a change in `type` for the same `id` would be unusual/unsupported already, matching how `image`'s existing case doesn't have this problem either). Import `Circle`, `RegularPolygon`, and rename the `react-konva` `Image` import to `KonvaImage` if it isn't already aliased (check existing imports at the top of `EditorCanvas.tsx` first — `Image` may already be imported from `react-konva` and used elsewhere, e.g. by `ImageElementShape`; reuse that same import rather than aliasing if it's already there).

- [ ] **Step 6: Fit presets in `ElementInspector`** — add a branch for `element.type === "video"`:

```typescript
{element.type === "video" && (
  <Section title="Fit">
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <button type="button" onClick={() => onUpdate({ bbox: { x: 0, y: 0, w: 13.333, h: 7.5 } } as Partial<LayoutElement>)} style={fitPresetButtonStyle}>
        Full bleed
      </button>
      <button type="button" onClick={() => onUpdate({ bbox: { x: 0, y: 0, w: 6.6665, h: 7.5 } } as Partial<LayoutElement>)} style={fitPresetButtonStyle}>
        Half bleed
      </button>
      <button type="button" onClick={() => onUpdate({ bbox: { x: (13.333 - 6) / 2, y: (7.5 - 3.375) / 2, w: 6, h: 3.375 } } as Partial<LayoutElement>)} style={fitPresetButtonStyle}>
        Center
      </button>
    </div>
    <Hint>Pick a starting size, then drag/resize freely on the slide.</Hint>
  </Section>
)}
```

Define `fitPresetButtonStyle` near the other shared style constants (`inputStyle`, etc.):

```typescript
const fitPresetButtonStyle: React.CSSProperties = {
  padding: "6px 8px", fontSize: 12, textAlign: "left",
  background: "var(--raised)", border: "1px solid var(--border)",
  borderRadius: 4, color: "var(--text-primary)", cursor: "pointer", fontFamily: "inherit",
};
```

- [ ] **Step 7: Manual verification**

`npm run dev`, insert a video tool, upload a short MP4, confirm the poster + play-badge render on canvas, click "Full bleed" and confirm the box snaps to cover the whole slide, then drag a corner handle and confirm it still resizes freely afterward.

- [ ] **Step 8: Playwright test**

```typescript
// tests/layouts-editor-video.spec.ts
import { test, expect } from "@playwright/test";
import path from "path";

test("uploading a video places it on canvas and fit presets resize it", async ({ page }) => {
  await page.goto("/layouts");
  await page.getByRole("button", { name: /insert video/i }).click();
  await page.setInputFiles('input[type="file"][accept="video/mp4"]', path.join(__dirname, "fixtures", "sample.mp4"));
  await expect(page.getByText("Fit")).toBeVisible({ timeout: 15000 }); // upload + probe can take a few seconds
  await page.getByRole("button", { name: "Full bleed" }).click();
  // No direct way to read Konva bbox from the DOM; assert via the app's
  // exposed document state if there's a test hook, otherwise confirm
  // visually via a screenshot diff — check tests/layouts-editor-flow.spec.ts
  // for whatever assertion strategy it already uses for bbox changes and
  // match it here instead of inventing a new one.
});
```

Create `tests/fixtures/sample.mp4` — a tiny (<1s) H.264 MP4, generated the same way as the Task 2 test fixture:
```bash
ffmpeg -y -f lavfi -i color=c=blue:s=640x360:d=1 -c:v libx264 -pix_fmt yuv420p tests/fixtures/sample.mp4
```

- [ ] **Step 9: Commit**

```bash
git add src/app/layouts/hooks/useEditorTool.ts src/app/layouts/components/EditorToolbar.tsx \
  src/app/layouts/components/EditorRightRail.tsx src/app/layouts/components/EditorCanvas.tsx \
  src/app/layouts/LayoutsEditor.tsx tests/layouts-editor-video.spec.ts tests/fixtures/sample.mp4
git commit -m "feat(layouts): add video upload, canvas rendering, and bleed/center fit presets"
```

---

### Task 6: PPT generation — embed the video

**Files:**
- Modify: `ppt-service/master_layout.py`
- Test: `ppt-service/tests/test_master_layout.py`

**Interfaces:**
- Consumes: `el["assetId"]` resolved via `asset_lookup` to the video's filesystem path (Task 3's convention: poster lives at the same path with `.mp4` replaced by `.poster.jpg`).

- [ ] **Step 1: Write the failing test**

```python
def test_render_video_embeds_movie(slide, tmp_path):
    # Build a real tiny MP4 + poster on disk since python-pptx's add_movie
    # reads the file at call time.
    import subprocess
    video_path = tmp_path / "clip.mp4"
    poster_path = tmp_path / "clip.poster.jpg"
    subprocess.run(["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=green:s=640x360:d=1",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(video_path)], check=True)
    subprocess.run(["ffmpeg", "-y", "-i", str(video_path), "-vframes", "1", str(poster_path)], check=True)

    doc = {
        "background": {"type": "color", "value": "#FFFFFF"},
        "elements": [{"id": "v1", "type": "video", "bbox": {"x": 1.0, "y": 1.0, "w": 6.0, "h": 3.375}, "assetId": "asset-1"}],
        "slots": [],
    }
    render_chrome(slide, doc, asset_lookup={"asset-1": str(video_path)})
    movies = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.MEDIA]
    assert len(movies) == 1
```

(Verify `MSO_SHAPE_TYPE.MEDIA` is the correct enum member interactively — `python -c "from pptx.enum.shapes import MSO_SHAPE_TYPE; print(list(MSO_SHAPE_TYPE))"` — adjust the assertion if the actual name differs.)

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ppt-service && python -m pytest tests/test_master_layout.py::test_render_video_embeds_movie -v`
Expected: FAIL — `render_chrome` ignores the unknown `"video"` type, so `movies` is empty.

- [ ] **Step 3: Implement**

Add `_render_video` after `_render_image` (`master_layout.py:328-341`):

```python
def _render_video(slide, el: dict, asset_lookup: Dict[str, str]) -> None:
    """Embed a video via python-pptx's add_movie. The poster frame lives
    alongside the video file by naming convention: <name>.mp4 -> <name>.poster.jpg
    (written at upload time — see src/app/api/uploads/layout-asset/route.ts)."""
    asset_id = el["assetId"]
    video_path = asset_lookup.get(asset_id)
    if not video_path or not os.path.exists(video_path):
        return  # missing asset — skip silently, same policy as _render_image
    poster_path = video_path.rsplit(".mp4", 1)[0] + ".poster.jpg"
    if not os.path.exists(poster_path):
        poster_path = None  # add_movie tolerates no poster (uses a default gray box)

    bbox = el["bbox"]
    slide.shapes.add_movie(
        video_path,
        Inches(bbox["x"]), Inches(bbox["y"]),
        Inches(bbox["w"]), Inches(bbox["h"]),
        poster_frame_image=poster_path,
        mime_type="video/mp4",
    )
```

Check the top of `master_layout.py` for `import os` — add it if missing (it's very likely already there given `_render_image`'s path handling, but confirm).

Add the dispatch branch in `render_chrome`:

```python
        elif t == "video":
            _render_video(slide, el, asset_lookup)
```

- [ ] **Step 4: Run test, verify pass**

Run: `cd ppt-service && python -m pytest tests/test_master_layout.py::test_render_video_embeds_movie -v` → PASS.

- [ ] **Step 5: Full Python suite**

Run: `cd ppt-service && python -m pytest -v` → all PASS, no regressions.

- [ ] **Step 6: End-to-end smoke test**

Generate a real PPT through the app UI for a layout containing a video element, open the resulting file in actual PowerPoint (or LibreOffice Impress, already installed per `ppt-service/Dockerfile:5`) and confirm the video plays.

- [ ] **Step 7: Commit**

```bash
git add ppt-service/master_layout.py ppt-service/tests/test_master_layout.py
git commit -m "feat(ppt-service): embed video elements via python-pptx add_movie"
```

---

## Self-Review Checklist

- [ ] Spec coverage: ffmpeg infra (Task 1), probe/poster utility (Task 2), upload route (Task 3), schema (Task 4), tool/panel/canvas/presets (Task 5), PPT embed (Task 6).
- [ ] No Prisma migration anywhere in this plan — confirm `prisma/schema.prisma` doesn't appear in any commit's diff.
- [ ] "Adjustable afterward" requirement: confirmed by Task 5 Step 7's manual check (drag a resized preset further) and covered structurally — `bbox` is always just data, same as every other element type, so nothing locks it after a preset is applied.
- [ ] Type consistency: `assetId` (video element) vs `asset_lookup` keys (Python) vs `LayoutAsset.id` (Prisma) are the same string throughout — no renaming across layers.
