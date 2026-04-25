# Slide Content Editor Implementation Plan (revised after Task 0 findings)

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let chapter admins fill in per-slide content for **data-driven** PPT slides (text, video, image, stats, multi-line lists, ad-hoc person info) via a side panel inside `/slide-manager`.

**Architecture:**
- **Single source of truth = `ppt-service/meeting_config.py`.** It already declares `fields[]` per slide with `{ key, label, type, default, placeholder }`. No TypeScript schema duplication.
- **Python exposes** `GET /slide-schemas` returning the data-driven subset of `MEETING_SLIDES`. Frontend fetches once, caches in react-query.
- **Slide-manager** shows an "Edit Content" button only when `slideType === "DATA_DRIVEN"`. Clicking opens a **shadcn `Sheet`** from the right with a generic form rendered from the schema.
- **Storage**: `SlideDefinition.config` JSON column (already exists, no migration). PPT generation already passes `config` as `data` to Python templates.
- **Files**: uploaded to `/public/uploads/slide-content/{chapterId}/{slideId}/{fieldKey}-{uuid}.{ext}`. Orphan cleanup on PUT/DELETE (mind the 04-17 disk incident).
- **Out of scope**: DESIGNATION slides (handled by `/designations`), RULES_BASED slides (auto-calculated), STATIC slides (no data), Drive integration, per-meeting overrides.

**Field types to support** (sourced from meeting_config.py):

| Python `type` | Renderer | Notes |
|---|---|---|
| `text` | `<Input>` with optional `default`/`placeholder` | Single line |
| `textarea` | `<Textarea>` | Multi-line; some Python templates split on `\n` into bullets |
| `video` | File upload (mp4/webm/mov, 200 MB) | Stores path string |
| `photo` / `image` | File upload (jpg/png/webp/gif, 10 MB) | Ad-hoc image, NOT linked to member |
| `stat_list` | Repeatable `{ value, label, icon? }` rows with reorder | Stored as array |
| `person_list` | Repeatable `{ name, photo }` rows with reorder + photo upload | For ad-hoc people on data-driven slides; `count` field caps max items |
| `hidden` | Not rendered; submitted as-is from `default` | Pass through |

**Tech Stack:** Next.js (App Router), Prisma, NextAuth, shadcn/ui, react-query, Python Flask (existing ppt-service), `@dnd-kit/sortable` (for repeatable lists — same lib slide-manager already uses).

**Branch strategy:** New feature branch `feat/slide-content-editor` off main. Current `fix/ppt-text-clip-no-overflow` branch is unrelated and should NOT be the base.

---

## Task 1: Branch + Python `/slide-schemas` endpoint

**Files:**
- Modify: `ppt-service/app.py`
- Test (manual): `curl http://127.0.0.1:5051/slide-schemas`

**Step 1: Create the feature branch off main.**

```bash
git fetch
git checkout -b feat/slide-content-editor origin/main
```

**Step 2: Read `ppt-service/app.py`** to find where Flask routes are declared. Add a new route that returns a filtered list of slides from `meeting_config.MEETING_SLIDES`.

**Step 3: Implement the route** (in `app.py`):

```python
from meeting_config import MEETING_SLIDES

# Templates considered DATA_DRIVEN (entered by chapter admin, not designations/rules)
DATA_DRIVEN_TEMPLATES = {
    "welcome", "video", "image_slide", "stats", "person_stats",
    "big_value", "core_values", "ethics", "text_content", "title_only",
    "visitor_welcome", "single_person", "multi_person", "i_have",
    "speaker_rotation",
}

@app.get("/slide-schemas")
def slide_schemas():
    out = []
    for s in MEETING_SLIDES:
        if s.get("template") not in DATA_DRIVEN_TEMPLATES:
            continue
        out.append({
            "id": s["id"],
            "label": s["label"],
            "section": s.get("section", ""),
            "template": s["template"],
            "fields": s.get("fields", []),
            "multi": s.get("multi", False),
            "recurring_group": s.get("recurring_group"),
        })
    return {"data": out}, 200
```

**Step 4: Smoke test.**

```bash
cd ppt-service
python app.py &
sleep 2
curl -s http://127.0.0.1:5051/slide-schemas | python -m json.tool | head -40
```

Expected: JSON with at least 20 slides, each with `id`, `template`, `fields[]`.

**Step 5: Commit.**

```bash
git add ppt-service/app.py
git commit -m "feat(ppt-service): add /slide-schemas endpoint for data-driven slides"
```

---

## Task 2: Next.js proxy `GET /api/ppt/slide-schemas`

**Files:**
- Create: `src/app/api/ppt/slide-schemas/route.ts`
- Test: `src/app/api/ppt/slide-schemas/__tests__/route.test.ts`

**Why:** Frontend shouldn't talk directly to Python. Proxy enforces auth, adds caching, and keeps the same API origin.

**Step 1: Write failing test.** Mock `fetch` to return a sample schema, call the route, expect proxied response.

**Step 2: Implement the route.**

```typescript
import { auth } from "@/auth";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL ?? "http://127.0.0.1:5051";

let cache: { at: number; data: unknown } | null = null;
const CACHE_MS = 5 * 60 * 1000;

export async function GET() {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });

  if (cache && Date.now() - cache.at < CACHE_MS) {
    return Response.json(cache.data);
  }
  const r = await fetch(`${PPT_SERVICE_URL}/slide-schemas`, { cache: "no-store" });
  if (!r.ok) return new Response("Upstream error", { status: 502 });
  const data = await r.json();
  cache = { at: Date.now(), data };
  return Response.json(data);
}
```

**Step 3: Tests cover** unauthorized (401), upstream error (502), happy path (200 with cached on 2nd call).

**Step 4: Commit.**

```bash
git add src/app/api/ppt/slide-schemas/
git commit -m "feat(api): proxy /slide-schemas from python service with 5-min cache"
```

---

## Task 3: Slide-content file upload endpoint

**Files:**
- Create: `src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts`
- Test: `src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/__tests__/route.test.ts`

**Limits:**
- Image: jpg, jpeg, png, webp, gif — 10 MB max
- Video: mp4, webm, mov (quicktime) — 200 MB max

**Storage:** `/public/uploads/slide-content/{chapterId}/{slideId}/{fieldKey}-{uuid}.{ext}`

**Step 1: Write failing test** — POST a small PNG, expect 200 + `{ fileUrl: "/uploads/slide-content/..." }`.

**Step 2: Implement** (full code in original plan Task 4; reuse verbatim).

**Step 3: Tests** — happy path (image), oversize (413), wrong MIME (415), unauthorized (401), wrong chapter (403).

**Step 4: Commit.**

```bash
git add src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/
git commit -m "feat(api): add slide-content file upload endpoint with MIME + size limits"
```

---

## Task 4: Asset cleanup helper + hooks into PUT/DELETE

**Files:**
- Create: `src/lib/slide-content-assets.ts`
- Test: `src/lib/__tests__/slide-content-assets.test.ts`
- Modify: `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts`

**Why:** Replacing or deleting slide content must clean up old uploads. The 04-17 disk-full incident makes this non-optional.

**Functions:**
- `collectAssetPaths(value)` — walk any JSON value, return all `/uploads/slide-content/...` strings.
- `diffAssetPaths(oldConfig, newConfig)` — paths in old but not in new.
- `deleteAssetFiles(paths[])` — fs.unlink each, ignore ENOENT, refuse anything outside `uploads/slide-content/`.

**Step 1: Write failing tests** for `collectAssetPaths` (nested object, array of strings, mixed) and `diffAssetPaths`.

**Step 2: Implement** (full code in original plan Task 5; reuse verbatim).

**Step 3: Hook into PUT handler** — after Prisma update succeeds, fire-and-forget cleanup of orphans.

**Step 4: Hook into DELETE handler** — collect paths from `slide.config` and delete files BEFORE deleting the row.

**Step 5: Manual sanity** — upload a file, replace via PUT, confirm old file gone.

**Step 6: Commit.**

```bash
git add src/lib/slide-content-assets.ts src/lib/__tests__/slide-content-assets.test.ts src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts
git commit -m "feat(slide-content): orphan asset cleanup on PUT and DELETE"
```

---

## Task 5: Field components — TextField + TextareaField

**Files:**
- Create: `src/app/(dashboard)/slide-manager/fields/types.ts`
- Create: `src/app/(dashboard)/slide-manager/fields/TextField.tsx`
- Create: `src/app/(dashboard)/slide-manager/fields/TextareaField.tsx`
- Test: `src/app/(dashboard)/slide-manager/fields/__tests__/TextField.test.tsx`

**Common props** (in `types.ts`):

```typescript
export interface PythonFieldDef {
  key: string;
  label: string;
  type: "text" | "textarea" | "video" | "photo" | "image" | "stat_list" | "person_list" | "hidden";
  default?: string;
  placeholder?: string;
  count?: number; // for *_list types — max items
}

export interface FieldProps<T = unknown> {
  field: PythonFieldDef;
  value: T | undefined;
  onChange: (value: T) => void;
  error?: string;
  chapterId: string;
  slideId: string;
}
```

**Step 1: Write failing test** for TextField — render, type, expect onChange.

**Step 2: Implement TextField** — shadcn `<Input>` wrapped with `<Label>`, supports `placeholder` and shows `default` as initial when `value` is undefined. `cursor-text` on input. Visible focus ring.

**Step 3: Implement TextareaField** — shadcn `<Textarea>`, default 6 rows, helpText: "One item per line — will appear as bullets" when used inside `text_content`/`ethics`/`core_values` (pass via optional helpText prop or detect by parent context).

**Step 4: Run tests + commit.**

```bash
git add src/app/(dashboard)/slide-manager/fields/
git commit -m "feat(slide-content): TextField and TextareaField components"
```

---

## Task 6: Field components — ImageUploadField + VideoUploadField

**Files:**
- Create: `src/app/(dashboard)/slide-manager/fields/ImageUploadField.tsx`
- Create: `src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx`
- Test files for each.

**Behavior (both):**
- Empty → drop-zone button: "Click to upload or drag {image|video} here. {types} up to {limit}."
- Filled (value is a string URL) → preview thumbnail + filename + Replace + Remove buttons.
- On pick → POST to `/api/chapters/{chapterId}/slide-content/{slideId}/upload` with `fieldKey` + file → on success, `onChange(fileUrl)`.
- During upload: spinner + disable input.
- VideoUploadField: progress indicator (XHR with progress events) — videos take time.
- Both: `cursor-pointer`, `aria-label`, focus ring.

**Step 1: Failing test for ImageUploadField** — mock fetch, simulate file pick, expect `onChange` with returned URL.

**Step 2: Implement ImageUploadField** (full code in original plan Task 7).

**Step 3: Implement VideoUploadField** with XHR-based progress.

**Step 4: Tests + commit.**

```bash
git add src/app/(dashboard)/slide-manager/fields/ImageUploadField.tsx src/app/(dashboard)/slide-manager/fields/VideoUploadField.tsx src/app/(dashboard)/slide-manager/fields/__tests__/
git commit -m "feat(slide-content): Image and Video upload field components"
```

---

## Task 7: Field components — StatListField

**Files:**
- Create: `src/app/(dashboard)/slide-manager/fields/StatListField.tsx`
- Test: same `__tests__/` folder.

**Behavior:**
- Renders `value: Array<{ value: string, label: string, icon?: string }>`.
- Each row: drag handle (dnd-kit) + value input + label input + (optional icon picker, defer in v1) + remove (X).
- "Add stat" button at the bottom, disabled if `value.length >= 6`.
- **Both `value` and `label` stored as strings** — preserves Indian formatting (`53,882cr`, `3,56,436`). Document this with one inline comment.

**Step 1: Failing test** — render with `[{value:"x", label:"y"}]`, click add, expect onChange with new empty row.

**Step 2: Implement** — copy the dnd-kit pattern from `SortableSlide` in slide-manager page.

**Step 3: Commit.**

```bash
git add src/app/(dashboard)/slide-manager/fields/StatListField.tsx src/app/(dashboard)/slide-manager/fields/__tests__/StatListField.test.tsx
git commit -m "feat(slide-content): StatListField repeatable rows with reorder"
```

---

## Task 8: Field components — PersonListField

**Files:**
- Create: `src/app/(dashboard)/slide-manager/fields/PersonListField.tsx`
- Test: same `__tests__/` folder.

**Behavior:**
- Renders `value: Array<{ name: string, photo: string }>` (no member-table linking — these are ad-hoc per the user's confirmed scope).
- Each row: drag handle + name input + photo upload (reuses `ImageUploadField` internals or a smaller variant) + remove.
- "Add person" button capped at `field.count` (defaults to 8 if missing).
- Photos uploaded same way as `ImageUploadField`, but `fieldKey` includes the row index (e.g., `people-0-photo`) so cleanup can identify orphans.

**Step 1: Failing test** — render with one entry, simulate name change, expect onChange.

**Step 2: Implement** using the shared upload utility.

**Step 3: Commit.**

```bash
git add src/app/(dashboard)/slide-manager/fields/PersonListField.tsx src/app/(dashboard)/slide-manager/fields/__tests__/PersonListField.test.tsx
git commit -m "feat(slide-content): PersonListField with name + ad-hoc photo upload"
```

---

## Task 9: DynamicField dispatcher

**Files:**
- Create: `src/app/(dashboard)/slide-manager/fields/index.tsx`
- Test: `src/app/(dashboard)/slide-manager/fields/__tests__/dispatcher.test.tsx`

**Step 1: Failing test** — dispatch `type: "text"` → renders TextField, etc.

**Step 2: Implement.**

```typescript
export function DynamicField(props: FieldProps) {
  switch (props.field.type) {
    case "text": return <TextField {...props} />;
    case "textarea": return <TextareaField {...props} />;
    case "video": return <VideoUploadField {...props} />;
    case "photo":
    case "image": return <ImageUploadField {...props} />;
    case "stat_list": return <StatListField {...props} />;
    case "person_list": return <PersonListField {...props} />;
    case "hidden": return null; // value passes through; not user-editable
    default:
      return (
        <div className="text-xs text-amber-600">
          Unknown field type: {props.field.type}
        </div>
      );
  }
}
```

**Step 3: Commit.**

---

## Task 10: SlideContentPanel (shadcn Sheet)

**Files:**
- Create: `src/app/(dashboard)/slide-manager/SlideContentPanel.tsx`
- Test: `src/app/(dashboard)/slide-manager/__tests__/SlideContentPanel.test.tsx`
- Create: `src/hooks/useSlideSchemas.ts` — react-query wrapper around `/api/ppt/slide-schemas`.

**Behavior:**
- Sheet from right, `w-full sm:max-w-[480px]`.
- On open: fetch schemas (cached) + look up the schema for the open slide's `id` (NOT `templateKey` — schemas are per-slide because `recurring_group` and `multi` flags vary).
- Render `<DynamicField>` per field in the schema.
- Bottom: Cancel + Save. Save button disabled when no changes (`dirty === false`) or invalid.
- On Save: PUT `/api/chapters/{chapterId}/slide-definitions/{slideId}` with `{ config: draft }`. Server-side validation is best-effort (Python templates tolerate missing keys, so basic shape check is enough).
- Hidden fields auto-included in submitted config from their `default`.

**Step 1: Failing test** — render with a schema, fill a field, click save, expect PUT called with `{ config: { ... } }`.

**Step 2: Implement.** Note: `recurring_group` slides — if user edits one, optionally offer "apply to all in group" (defer to a follow-up; v1 just edits the single slide).

**Step 3: Commit.**

```bash
git add src/app/(dashboard)/slide-manager/SlideContentPanel.tsx src/hooks/useSlideSchemas.ts src/app/(dashboard)/slide-manager/__tests__/SlideContentPanel.test.tsx
git commit -m "feat(slide-content): SlideContentPanel side sheet with schema-driven form"
```

---

## Task 11: Wire into slide-manager + content-status badge

**Files:**
- Modify: `src/app/(dashboard)/slide-manager/page.tsx`

**Step 1: Add panel state** at page level: `const [contentSlide, setContentSlide] = useState<SlideDefinition | null>(null);`

**Step 2: In `SortableSlide`, add an "Edit Content" button** when `slide.slideType === "DATA_DRIVEN"`. Clicking calls a parent prop that sets `contentSlide`.

**Step 3: Render `<SlideContentPanel>`** at the bottom of the page, controlled by `contentSlide`. On save, invalidate the slide-definitions query.

**Step 4: Add a status badge** on each DATA_DRIVEN row:
- `Object.keys(slide.config ?? {}).length === 0` → orange "Needs content"
- otherwise → green "Content set"
- (Skip "Incomplete" detection in v1 — Python tolerates missing keys.)

**Step 5: Manual smoke** — `npm run dev` + `python ppt-service/app.py`. Open slide-manager, click Edit Content on the National Anthem slide. Verify panel opens with `title` (text) + `video_path` (video upload). Upload a small mp4 file, save, refresh, verify URL persisted.

**Step 6: Commit.**

```bash
git add src/app/(dashboard)/slide-manager/page.tsx
git commit -m "feat(slide-manager): open SlideContentPanel from row + content-status badge"
```

---

## Task 12: Verify config flows through to Python service

**Files:**
- Read: `src/app/api/ppt/route.ts`
- Read: `ppt-service/app.py` (`/generate` or equivalent handler)
- Possibly modify: `src/app/api/ppt/route.ts`

**Step 1:** Trace the slide-definition → ppt-service request payload. Confirm that for each slide, the proxy sends `{ template: slide.templateKey, data: slide.config }`. The earlier exploration noted lines 13–35 of `route.ts` already convert `/uploads/...` paths — confirm `/uploads/slide-content/` is matched by the regex; if not, extend.

**Step 2:** Smoke test end-to-end — fill in National Anthem video via the panel, click Generate PPT (existing button), open the resulting deck, confirm the video appears.

**Step 3:** If anything breaks, fix and commit.

```bash
git add src/app/api/ppt/route.ts
git commit -m "fix(ppt): resolve /uploads/slide-content paths for python service"
```

---

## Task 13: A11y + cursor pass + final smoke

**Files:**
- All of `src/app/(dashboard)/slide-manager/`

**Checklist:**
- All buttons: `cursor-pointer`, focus ring (`focus-visible:ring-2`).
- All inputs have associated `<label htmlFor>`.
- Upload buttons have `aria-label`.
- Sheet: focus trap (shadcn handles by default; verify with keyboard).
- Status badges include text, not just color.
- Touch targets ≥ 44×44 on mobile.
- Test light + dark themes if app supports both (it does — see [memory: Theme System](.)).

**End-to-end smoke (3 flows):**
1. **National Anthem (video)** — fill, save, generate PPT, verify.
2. **Global Stats (stats template)** — add 5 Indian-formatted stats, save, generate, verify rendering.
3. **New Induction Member (single_person, data-driven)** — type name, upload photo, save, generate, verify.

**Step 1: Audit and fix.**

**Step 2: Final commit.**

```bash
git add src/app/(dashboard)/slide-manager/
git commit -m "chore(slide-content): a11y pass + verified e2e for video, stats, person"
```

---

## Risks & Open Questions Logged

1. **`recurring_group` propagation** — editing one Title Sponsor slide should optionally update all slides in the group. Deferred to v2 (currently each slide saves independently; user can re-edit each).
2. **Member-linked person selection** — for slides like New Induction Member, you might later want "pick from members" instead of ad-hoc text. Not built per scope decision today.
3. **`multi: true` slide auto-split** — Python already handles this; confirm during Task 12 smoke that uploading e.g. 4 silver-sponsor people produces 4 slides.
4. **Disk quota** — periodic GC for orphaned slide-content folders (when slides are deleted out-of-band) deferred. The PUT/DELETE cleanup in Task 4 covers normal flows.
5. **Validation depth** — Python tolerates missing keys (logs but doesn't crash). v1 ships with optimistic save + status badge; richer validation later if user reports broken slides.

---

## Execution Handoff

Plan revised. 13 tasks instead of 21 (roughly 40% smaller). Same execution path (Subagent-Driven this session) — proceeding now.
