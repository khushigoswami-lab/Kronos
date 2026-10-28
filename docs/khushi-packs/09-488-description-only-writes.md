# Task pack 09: !488 follow-up: Slide Manager notes write only the description, on a fresh locked row

For: Khushi. Written by the Kronos review session (Opus). Risk: Medium (an authenticated write path to slide content,
with a new database transaction). Merge: the next window after review.

Target: see 00-INDEX.md

**When to take it:** this pack is a filler. Take it whenever a SEC-1 phase MR of yours is up and waiting for our review.
If we post CHANGES NEEDED on a SEC-1 MR, fix that first, then come back here. Nothing else depends on this pack.

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see in the
code, follow **"If you get stuck"** at the end; don't guess.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup and base check | §2 |
| 2 | Write all the tests (unit, page, hook, PostgreSQL); run them on the unchanged code (red receipts) | §5, §6a |
| 3 | Make the code change (constant, route, hook, page) | §4 |
| 4 | Rerun: everything green, regression set green, PostgreSQL suite green | §6b, §6c |
| 5 | lint, tsc, build; commit, push, MR with the card | §6d, §7, §8 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json`.
  If you ever need to install, it is `npm ci`, never `npm install`.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` the way you do for
  your other worktrees. Don't run a separate install in the worktree. Remove the worktree after the MR merges.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- No SQL, no seed script and no data change against staging or production. No production logins. The only database
  this pack touches is a throwaway PostgreSQL container on your own machine (§6c), removed when you're done.
- Don't run the whole unit suite locally (host capacity rule). The MR pipeline's `unit-tests` job runs it.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts.

## 1. Why
!488 (merge `576daa4e`, content commit `48b9a650`) added the Slide Manager note pencil. Saving a note today sends the
**whole** slide config:

- `page.tsx:1261-1297` (`handleUpdateDescription`) copies the row's `config` from the browser's copy (which may be
  stale), sets or deletes `description`, and calls `updateSlide.mutateAsync({ slideId, config: newConfig })`.
- The PUT route replaces the stored config with whatever it was sent (`[slideId]/route.ts:141-153`,
  `...validated` puts `config` into `updateData`), with no lock and no transaction on the non-stats path (`:153`).

So if another editor saved new content or a new image after this page loaded, adding a note **overwrites their work**
with the old config. The asset cleanup at `:163-184` can then even delete the other editor's new image file, because
it looks "removed".

Three smaller defects from the same MR:
1. `page.tsx:168` calls `.trim()` on `config.description` cast as a string. A non-string value (number, object, array)
   throws and crashes the page. (!487 rendered it safely with `String(...)`; !488 removed that.)
2. `handleUpdateDescription` never throws (it catches and toasts, `:1293-1296`), so `SortableSlide` closes the popover
   after a **failed** save (`:180-181`) and the typed note is lost.
3. On failure it restores a whole-array snapshot (`setLocalSlides(before)`, `:1294`), and on every save it seeds
   `localSlides` (`:1274`). After that the list stops following server data until a layout save or discard.

The fix: a separate **description-only** operation. The browser sends `{ "description": ... }` and nothing else; the
server locks the Chapter row, then the slide row, rechecks the user, re-reads the slide, and changes only
`config.description` on that fresh row.

## 2. Branch
From the main checkout:
```bash
git fetch gitlab
git worktree add -b fix/slide-note-description-only .worktrees/slide-note-description-only gitlab/next
cd .worktrees/slide-note-description-only
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
git diff --stat b50071e3a2ba1cea72fbfc8c880f26912d05c0a1 HEAD -- \
  "src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts" \
  src/hooks/useSlideDefinitions.ts \
  "src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx" \
  src/lib/stats-change-history.ts
```
- We wrote and checked this pack against `gitlab/next` = `b50071e3`. The last command must print **nothing**. If it
  prints anything, follow "If you get stuck" (base moved).
- Run every later command inside that worktree.
- Share the main checkout's `node_modules` as you do for your other worktrees; don't run `npm install`.
- This pack is independent of SEC-1: it branches from `gitlab/next` and targets `next`, and none of its files are in
  any SEC-1 pack.

## 3. Files you may change (only these 8)
| # | File | New/edit | What |
|---|---|---|---|
| 1 | `src/lib/slide-manager/slide-note.ts` | new | One constant: the note length limit (§4a). |
| 2 | `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts` | edit | Description operation (§4b). |
| 3 | `src/hooks/useSlideDefinitions.ts` | edit | `useUpdateSlide` accepts `description` and sends it alone (§4c). |
| 4 | `src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx` | edit | Safe render, input limit, failure handling, draft sync guard, new handler (§4d). |
| 5 | `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/__tests__/slide-description.test.ts` | new | Route unit tests (§5a). |
| 6 | `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/__tests__/slide-description.pg.test.ts` | new | Real PostgreSQL tests (§5b). |
| 7 | `src/app/(dashboard)/[chapterSlug]/slide-manager/__tests__/slide-description.page.test.tsx` | new | Page tests (§5c). |
| 8 | `src/hooks/__tests__/useSlideDefinitions-copies.test.tsx` | edit | Add one `describe` (§5d). |

Don't touch anything else. In particular: no new **export** in `src/hooks/useSlideDefinitions.ts` (several page tests
mock that module with a fixed export list, e.g. `k443-link-badge.test.tsx:10-14`, and a new export would break them),
no edit to `vitest.config.ts`, `vitest.setup*.ts`, `package.json`, Prisma schema or migrations, `stats-change-history.ts`,
`slide-rules/page.tsx` or `SlideContentPanel.tsx`.

## 4. The exact code

### 4a. New file `src/lib/slide-manager/slide-note.ts`
```ts
/** Slide Manager note (`config.description`): one limit for the API and both note inputs. Browser-safe. */
export const SLIDE_NOTE_MAX_LENGTH = 2000;
```

### 4b. `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts`

**(1) Import** (add after the `copy-follows-original.mjs` import on line 19):
```ts
import { SLIDE_NOTE_MAX_LENGTH } from "@/lib/slide-manager/slide-note";
```
`Prisma` (line 2), `auth` (4), `authorizeChapterAction` (5), `prisma` (6), `z` (12), `updateChapterStats` (14),
`isStatsSlideKey` (15) and `buildCopyIndex` (19) are already imported.

**(2) Schema and the new function** (insert after `updateSlideSchema`, i.e. after line 37 `});`, before
`function copyIntegrityResponse()`):
```ts
// A note write carries ONLY `description`. Anything else in the same body is a 400, never a partial save.
const descriptionOperationSchema = z.object({
  description: z.union([z.string().trim().max(SLIDE_NOTE_MAX_LENGTH), z.null()]),
}).strict();

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Description-only write. Never merges against the caller's unlocked first read: it locks Chapter, then the slide
 * row (the same order as every other slide writer), rechecks the live actor, re-reads the row, and changes only
 * `config.description`. No asset field changes, so there is no asset cleanup.
 */
async function updateSlideDescription(args: { chapterId: string; slideId: string; actorId: string; body: unknown }) {
  const parsed = descriptionOperationSchema.safeParse(args.body);
  if (!parsed.success) return NextResponse.json({ error: "Validation error", details: parsed.error.flatten() }, { status: 400 });
  const description = parsed.data.description ? parsed.data.description : null; // blank after trim means "remove"
  const { chapterId, slideId, actorId } = args;
  const sameActor = async () => {
    const live = await authorizeChapterAction(await auth(), chapterId, "ppt.edit");
    return live.ok && live.actor.userId === actorId;
  };
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "SlideDefinition" WHERE "id" = ${slideId} AND "chapterId" = ${chapterId} FOR UPDATE`;
    if (!(await sameActor())) {
      return NextResponse.json({ code: "FORBIDDEN", error: "You no longer have permission to edit this slide." }, { status: 403 });
    }
    const fresh = await tx.slideDefinition.findFirst({ where: { id: slideId, chapterId } });
    if (!fresh) return NextResponse.json({ error: "Slide definition not found" }, { status: 404 });
    if (fresh.isArchived) {
      return NextResponse.json({ code: "SLIDE_ARCHIVED", error: "Restore this slide from Deleted slides before editing." }, { status: 409 });
    }
    if (fresh.copyOfSlideId) {
      const root = buildCopyIndex(await tx.slideDefinition.findMany({ where: { chapterId } })).rootFor(fresh);
      return NextResponse.json({ code: "COPY_FOLLOWS_ORIGINAL", error: `This slide follows '${root?.label ?? "its original"}'. Edit the original.`, originalId: root?.id ?? null }, { status: 409 });
    }
    const stats = isStatsSlideKey(fresh.slideKey);
    // Stored JSON null counts as {} (non-stats only: on a stats slide it would change the stats projection).
    const stored = fresh.config === null && !stats ? {} : fresh.config;
    if (!isPlainObject(stored)) {
      return NextResponse.json({ code: "SLIDE_CONFIG_UNEDITABLE", error: "This slide's saved content cannot take a note. Contact an administrator." }, { status: 409 });
    }
    const next: Record<string, unknown> = { ...stored };
    delete next.description;
    if (description !== null) next.description = description;
    const data = { config: next as Prisma.InputJsonObject, updatedBy: actorId };
    const where = { id: slideId, chapterId, isArchived: false, copyOfSlideId: null };
    const saved = stats
      // Stats keys are untouched, so updateChapterStats takes its "projection unchanged" plain-update path:
      // no revision bump, no history row. It re-takes the same locks (already held) and rechecks the actor again.
      ? await updateChapterStats(tx, { id: slideId, chapterId, expectedRevision: undefined, actorRef: actorId, data, where, reauthorize: sameActor })
      : await tx.slideDefinition.update({ where, data });
    return NextResponse.json({ data: saved });
  });
}
```
- Don't pass an `isolationLevel` to this `$transaction`. The default (read committed) is what makes the re-read after
  the locks see the other editor's committed change; Serializable would turn that into a serialization error.
- Use the tagged-template form `tx.$queryRaw\`...\`` exactly as written (the unit test reads the SQL text).

**(3) The branch in `PUT`** (insert directly after line 102, `const body = statsWrite ? ... : await request.json();`,
and **before** the copy guard on line 103):
```ts
    if (isPlainObject(body) && Object.hasOwn(body, "description")) {
      return await updateSlideDescription({ chapterId, slideId, actorId: authorization.actor.userId, body });
    }
```
Why exactly here (the review checks this):
- After the existing authorization (`:90`), not-found (`:93-96`) and archived (`:98-100`) checks, which stay as they are.
- Before the copy guard (`:103`): its key list doesn't include `description`, so a copy would slip through it. The new
  function refuses copies itself, on the locked row.
- Before the strict stats parse (`:108`): `updateSlideSchema.strict()` would reject `description` on a stats slide as
  `422 STATS_CONFIG_INVALID`.
- `return await` keeps the call inside the PUT `try`, so a `StatsConfigError` from `updateChapterStats` still maps
  through the existing catch (`:188`).

**Leave unchanged:** `updateSlideSchema`, the copy guard, everything from line 103 to the end of `PUT`, `GET` and
`DELETE`. A body without a `description` key behaves exactly as today.

### 4c. `src/hooks/useSlideDefinitions.ts` (`useUpdateSlide`, lines 147-172)
1. On line 150, add `description?: string | null` to the end of the inline variables type (after
   `masterLayoutId?: string | null`). Don't create an exported type.
2. Replace `body: JSON.stringify(data),` (line 156) by building the payload first. The `mutationFn` body becomes:
```ts
      // This is a client batching option, never part of the API payload.
      void _deferInvalidation;
      let payload: Record<string, unknown> = data;
      if (data.description !== undefined) {
        // A note request carries the note and nothing else: never a cached config or layout field.
        const { description, ...rest } = data;
        if (Object.values(rest).some((value) => value !== undefined)) {
          throw new Error("A note update cannot carry other slide fields");
        }
        payload = { description };
      }
      const res = await fetch(`/api/chapters/${chapterId}/slide-definitions/${slideId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
```
Everything after `fetch` (error handling on line 158, `return res.json()`, `onSuccess`) stays as it is. For every call
without `description`, `payload` is `data`, so the request body is byte-for-byte what it is today.

### 4d. `src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx`
1. **Import** (after line 35, the `group-slides-by-section` import):
   `import { SLIDE_NOTE_MAX_LENGTH } from "@/lib/slide-manager/slide-note";`
2. **Line 168**, replace with:
   ```ts
   const rawDescription = (slide.config as Record<string, unknown> | null)?.description;
   const description = typeof rawDescription === "string" ? rawDescription.trim() : undefined;
   ```
3. **`handleSaveDesc` (lines 176-185)** and **`handleDeleteDesc` (187-197)**: add a `catch` between `try` and
   `finally`, so the popover only closes (and the draft only clears) after a successful save:
   ```ts
   const handleSaveDesc = async () => {
     if (!onUpdateDescription) return;
     setIsSavingDesc(true);
     try {
       await onUpdateDescription(slide.id, descDraft.trim() || null);
       setDescOpen(false);
     } catch {
       // The page already showed the error. Keep the popover open with the typed draft so the user can retry.
     } finally {
       setIsSavingDesc(false);
     }
   };

   const handleDeleteDesc = async () => {
     if (!onUpdateDescription) return;
     setIsSavingDesc(true);
     try {
       await onUpdateDescription(slide.id, null);
       setDescDraft("");
       setDescOpen(false);
     } catch {
       // Same as save: keep the popover and the draft.
     } finally {
       setIsSavingDesc(false);
     }
   };
   ```
   The catch has to be inside these handlers because Enter (`:387`, `:484`) calls `handleSaveDesc()` without `await`.
4. **Both note inputs**: add `maxLength={SLIDE_NOTE_MAX_LENGTH}` to the `<Input>` at line 380 (add popover) and the
   `<Input>` at line 477 (edit popover). Change nothing else in the popovers.
5. **Replace the whole `handleUpdateDescription` (lines 1261-1297)** with:
   ```ts
   const handleUpdateDescription = async (slideId: string, description: string | null) => {
     // Send only the note. The server merges it into the fresh, locked row and returns what it committed.
     const savingChapter = selectedChapterId;
     // Capture the chapter VISIT: sectionDialogScope is a new object per visit, so A -> B -> A is also detected.
     const savingScope = sectionDialogScope;
     const isCurrentVisit = () => currentSectionDialogScope.current === savingScope;
     try {
       const result = await updateSlide.mutateAsync({ slideId, description, deferInvalidation: true });
       const saved = (result as { data?: { config?: unknown; updatedAt?: string | null } } | undefined)?.data;
       const config = saved?.config;
       if (config !== null && typeof config === "object" && !Array.isArray(config)) {
         if (!isCurrentVisit()) return; // superseded visit: no cache update, no draft update, no toast
         // Merge ONLY config, updatedAt and a null updatedBy: the PUT row's updatedBy is a user id; the list shows a display name.
         const patch: Partial<SlideDefinition> = { config: config as Record<string, unknown> };
         if (saved?.updatedAt !== undefined) { patch.updatedAt = saved.updatedAt; patch.updatedBy = null; }
         queryClient.setQueriesData<{ data: SlideDefinition[] }>(
           { queryKey: ["slide-definitions", savingChapter] },
           (cached) => cached ? { ...cached, data: cached.data.map((s) => (s.id === slideId ? { ...s, ...patch } : s)) } : cached,
         );
         // Touch only an existing local draft, only this row. A note never seeds a layout draft.
         setLocalSlides((prev) => (isCurrentVisit() ? applySlideUpdate(prev, { id: slideId, ...patch }) : prev));
       }
       if (!isCurrentVisit()) return;
       toast.success(description ? "Note updated" : "Note removed");
     } catch (error) {
       if (isCurrentVisit()) toast.error(error instanceof Error ? error.message : "Failed to update note");
       throw error; // SortableSlide keeps the popover open with the typed draft
     }
   };
   ```
   Rules the review checks: no optimistic `setLocalSlides` before the request; no `before` snapshot and no
   `setLocalSlides(before)` in this handler; `applySlideUpdate(prev, ...)` with `prev`, **not** `prev ?? serverSlides`;
   the cache key uses `savingChapter`, not `selectedChapterId` read after the `await`. `sectionDialogScope` and
   `currentSectionDialogScope` (`:1036-1038`), `applySlideUpdate` (import line 27), `queryClient` and `toast` already
   exist in the file.
   - Capture `sectionDialogScope` when starting the request. Compare it with `currentSectionDialogScope.current` before
     cache updates, inside functional local-state updates, and before toasts. Superseded visits perform none of these
     actions. (A chapter-ID comparison is not enough: an old completion after A -> B -> A would alter the returned-to
     chapter's newer state.)
   - When `saved.updatedAt !== undefined`, assign `patch.updatedAt = saved.updatedAt` and `patch.updatedBy = null`. Apply
     both fields to cache and local draft. NOTE-PAGE 3 expects null attribution. Show time alone until an authoritative
     display name is available; never attribute this save to the previous editor.
6. **Description draft sync (the `useEffect` at lines 172-174)**: synchronize `descDraft` from `description` only while
   `descOpen` is false, so a background refresh cannot overwrite a draft the user is typing:
   ```ts
   useEffect(() => {
     if (!descOpen) setDescDraft(description ?? "");
   }, [description, descOpen]);
   ```
   Closing the popover therefore resets the draft to the stored note; a failed save keeps it open, so the typed text stays.

Leave the other `updateSlide` calls (`:1473`, `:1930`, `:1960`) and the props wiring (`:154`, `:777`, `:1719`) unchanged.

## 5. The exact tests
Name every test with the exact prefix shown (`NOTE-API`, `NOTE-PG`, `NOTE-PAGE`, `NOTE-HOOK`); each group below is one
`it` or `it.each`.

### 5a. `.../[slideId]/__tests__/slide-description.test.ts` (node project, mocked Prisma; runs in CI)
Harness (copy as is):
```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const m = vi.hoisted(() => {
  const log: string[] = [];
  const tx = {
    $queryRaw: vi.fn(async (strings: unknown) => {
      const text = Array.isArray(strings) ? strings.join("?") : String(strings);
      log.push(/FROM "Chapter"/.test(text) ? "lock:Chapter" : /FROM "SlideDefinition"/.test(text) ? "lock:SlideDefinition" : `sql:${text}`);
      return [];
    }),
    slideDefinition: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  };
  return {
    log, tx,
    prisma: { slideDefinition: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() }, $transaction: vi.fn() },
    auth: vi.fn(), authorize: vi.fn(), updateChapterStats: vi.fn(),
    assets: { deleteAssetFiles: vi.fn(async () => ({ failed: [] })), diffAssetPaths: vi.fn(() => []), filterUnreferencedPaths: vi.fn(() => []) },
  };
});
vi.mock("@/lib/prisma", () => ({ prisma: m.prisma }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: m.authorize, authorizeChapterStatsRead: vi.fn() }));
vi.mock("@/lib/stats-change-history", () => ({ updateChapterStats: m.updateChapterStats, updateChapterStatsArchive: vi.fn() }));
vi.mock("@/lib/slide-content-assets", () => m.assets);
import { PUT } from "../route";

const CHAPTER = "chapter-1", SLIDE = "slide-1", ACTOR = "actor-1";
const row = (over: Record<string, unknown> = {}) => ({ id: SLIDE, chapterId: CHAPTER, slideKey: "custom_note", label: "Note slide",
  templateKey: "image_slide", isArchived: false, copyOfSlideId: null, config: {}, ...over });
const allowed = (userId = ACTOR) => ({ ok: true, actor: { userId, chapterId: CHAPTER } });
const put = (body: unknown) => PUT(new NextRequest(`http://localhost/api/chapters/${CHAPTER}/slide-definitions/${SLIDE}`, {
  method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
}), { params: Promise.resolve({ chapterId: CHAPTER, slideId: SLIDE }) });
const FRESH = { image: "/uploads/fresh.png", title: "Fresh" };

beforeEach(() => {
  vi.clearAllMocks();
  m.log.length = 0;
  m.auth.mockResolvedValue({ user: { id: ACTOR } });
  m.authorize.mockImplementation(async () => { m.log.push("authorize"); return allowed(); });
  m.prisma.$transaction.mockImplementation(async (cb: (t: typeof m.tx) => unknown) => cb(m.tx));
  // The unlocked first read (route.ts:93) is deliberately STALE; the locked re-read is fresh.
  m.prisma.slideDefinition.findFirst.mockResolvedValue(row({ config: { image: "/uploads/stale.png" } }));
  m.tx.slideDefinition.findFirst.mockImplementation(async () => { m.log.push("findFirst"); return row({ config: { ...FRESH } }); });
  m.tx.slideDefinition.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => { m.log.push("update"); return { ...row(), ...data }; });
  m.updateChapterStats.mockImplementation(async (_tx: unknown, args: { data: Record<string, unknown> }) => ({ ...row({ slideKey: "slide_28_global_stats" }), ...args.data }));
});
```
"No write" below means: `m.tx.slideDefinition.update`, `m.prisma.slideDefinition.update` and `m.updateChapterStats`
were all not called.

Implement groups 3, 8 and 9 as `it.each` cases, with exactly one PUT per case. Each case receives the complete
`beforeEach` harness. Assert zero calls only within an isolated rejection case. Red receipts must identify individual
failing cases; group-level failure alone is insufficient.

1. **`NOTE-API adds a trimmed note to the fresh locked row`**. `put({ description: "  VP  " })`:
   - status `200`; `(await res.json()).data.config` equals `{ ...FRESH, description: "VP" }`;
   - `m.tx.slideDefinition.update` called once with exactly
     `{ where: { id: SLIDE, chapterId: CHAPTER, isArchived: false, copyOfSlideId: null }, data: { config: { ...FRESH, description: "VP" }, updatedBy: ACTOR } }`;
   - `m.tx.slideDefinition.findFirst` called with `{ where: { id: SLIDE, chapterId: CHAPTER } }`;
   - `m.prisma.slideDefinition.update`, `m.prisma.slideDefinition.findMany`, `m.assets.diffAssetPaths`,
     `m.assets.filterUnreferencedPaths` and `m.assets.deleteAssetFiles` not called (nothing from the stale read, no asset work).
2. **`NOTE-API replaces or removes only the note`** (`it.each`). The fresh row's config is `{ ...FRESH, description: "old" }`
   (override `m.tx.slideDefinition.findFirst` for this group). Bodies and the expected written config:
   - `{ description: "new" }` -> `{ ...FRESH, description: "new" }`;
   - `{ description: null }`, `{ description: "" }`, `{ description: "   " }` -> exactly `{ ...FRESH }` (the key is gone).
3. **`NOTE-API length limit`** (`it.each`, one PUT per case):
   - `"a".repeat(2000)` -> `200`;
   - `"a".repeat(2000) + "   "` -> `200` and the written `description` has length `2000`;
   - `"a".repeat(2001)` -> `400`, body `error` is `"Validation error"`, `m.prisma.$transaction` not called.
4. **`NOTE-API rejects bad payloads before any transaction`** (`it.each`). Each gives `400` with `error: "Validation error"`,
   `m.prisma.$transaction` not called, no write:
   - description `123`, `true`, `{}`, `[]`;
   - `{ description: "VP" }` plus one of: `config: { a: 1 }`, `label: "X"`, `isEnabled: false`, `section: "S"`,
     `templateKey: "t"`, `slideType: "STATIC"`, `masterLayoutId: null`, `isArchived: true`, `expectedRevision: 0`.
5. **`NOTE-API denies before database work`**. (a) `m.auth.mockResolvedValue(null)` and
   `m.authorize.mockResolvedValueOnce({ ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) })` -> `401`;
   (b) `m.authorize.mockResolvedValueOnce({ ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) })` -> `403`.
   Both: `m.prisma.slideDefinition.findFirst` and `m.prisma.$transaction` not called; `m.authorize` was called with
   `(expect.anything(), CHAPTER, "ppt.edit")` or `(null, CHAPTER, "ppt.edit")`.
6. **`NOTE-API refuses on the fresh locked row`** (`it.each`; the unlocked first read always says "live, not a copy").
   Set the locked re-read to, and expect, no write in every case:
   - `null` -> `404` `"Slide definition not found"`;
   - `row({ isArchived: true })` -> `409`, `code: "SLIDE_ARCHIVED"`;
   - `row({ copyOfSlideId: "root" })` with `m.tx.slideDefinition.findMany` resolving
     `[row({ id: "root", label: "Root" }), row({ copyOfSlideId: "root" })]` -> `409`, `code: "COPY_FOLLOWS_ORIGINAL"`, `originalId: "root"`;
   - `row({ config: ["x"] })`, `row({ config: "text" })`, `row({ config: 5 })` -> `409`, `code: "SLIDE_CONFIG_UNEDITABLE"`.
7. **`NOTE-API stored JSON null counts as an empty config`**. Locked re-read `row({ config: null })`, body
   `{ description: "x" }` -> `200`, written `data.config` equals `{ description: "x" }`.
8. **`NOTE-API locks Chapter, then the slide, rechecks the actor, then re-reads`** (`it.each`, one PUT per case; body
   `{ description: "VP" }`):
   - Happy path: `m.log` equals exactly
     `["authorize", "lock:Chapter", "lock:SlideDefinition", "authorize", "findFirst", "update"]`.
   - Actor changed while waiting: `m.authorize.mockImplementationOnce(async () => allowed()).mockImplementationOnce(async () => allowed("someone-else"))`
     -> `403`, `code: "FORBIDDEN"`, no write, `m.tx.slideDefinition.findFirst` not called.
   - Access lost while waiting: second call returns `{ ok: false, response: Response.json({}, { status: 403 }) }` -> `403`, no write.
9. **`NOTE-API stats slides go through updateChapterStats in the same transaction`** (`it.each`, one PUT per case; body
   `{ description: "VP" }`). The first read is
   `row({ slideKey: "slide_28_global_stats", config: { hasOverride: true, title: "T", stats: [{ value: "1", label: "Chapters" }] } })`.
   - Locked re-read is the same row: `put(...)` -> `200`; `m.updateChapterStats` called once; its first argument
     `toBe(m.tx)`; its second argument `toMatchObject({ id: SLIDE, chapterId: CHAPTER, expectedRevision: undefined, actorRef: ACTOR,
     data: { config: { hasOverride: true, title: "T", stats: [{ value: "1", label: "Chapters" }], description: "VP" }, updatedBy: ACTOR } })`;
     `m.tx.slideDefinition.update` not called.
   - Locked re-read has `config: null` -> `409` `SLIDE_CONFIG_UNEDITABLE` and `m.updateChapterStats` not called.
10. **`NOTE-API general PUT is unchanged`** (regression guard). `put({ config: { image: "/uploads/b.png" } })` on a
    non-stats row: `200`; `m.prisma.$transaction` not called; `m.prisma.slideDefinition.update` called with
    `data` matching `{ config: { image: "/uploads/b.png" }, updatedBy: ACTOR }`; `m.assets.diffAssetPaths` called with
    `({ image: "/uploads/stale.png" }, { image: "/uploads/b.png" })`.

### 5b. `.../[slideId]/__tests__/slide-description.pg.test.ts` (db project, real PostgreSQL; CI does NOT run it)
This is the proof of the two things mocks can't show: the note really waits on the Chapter lock and re-reads after
it, and a note on a stats slide passes the real stats trigger without a revision or history row. It follows the
guard and seed of the sibling `layout/__tests__/layout.pg.test.ts` (lines 1-16, 98-124).

```ts
// @vitest-environment node
import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const url = process.env.UI_SAVE_DATABASE_URL;
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, userId: null as string | null }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  state.db = new PrismaClient({ datasources: { db: { url: process.env.UI_SAVE_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
  return { prisma: state.db };
});
// Only the session transport is substituted; authorization runs for real against the fixture rows.
vi.mock("@/lib/auth", () => ({ auth: async () => state.userId ? ({ user: { id: state.userId } }) : null }));
const assets = vi.hoisted(() => ({ deleteAssetFiles: vi.fn(async () => ({ failed: [] })) }));
vi.mock("@/lib/slide-content-assets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/slide-content-assets")>()), deleteAssetFiles: assets.deleteAssetFiles,
}));
import { PUT } from "../route";

const suite = url ? describe : describe.skip;
const db = () => state.db!;
let chapterId: string, adminId: string, slideId: string, statsId: string;
const put = (id: string, body: unknown) => PUT(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/${id}`, {
  method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
}), { params: Promise.resolve({ chapterId, slideId: id }) });
const NEW_CONTENT = { title: "New", image: "/uploads/slide-content/new.png" };
function signal() { let resolve!: () => void; const promise = new Promise<void>((done) => { resolve = done; }); return { promise, resolve }; }

// A second connection holds the Chapter lock (like a layout writer). Start the note, prove PostgreSQL reports it
// blocked behind that lock, then run `whileHeld` inside the holder's transaction and commit.
async function noteWhileChapterLocked(body: unknown, whileHeld: (tx: Prisma.TransactionClient) => Promise<void>) {
  const holder = new PrismaClient({ datasources: { db: { url } } });
  const monitor = new PrismaClient({ datasources: { db: { url } } });
  const held = signal(), release = signal();
  let holdingPid = 0;
  let holding: Promise<void> | undefined, note: Promise<Response> | undefined;
  try {
    holding = holder.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`;
      const [backend] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      holdingPid = backend.pid;
      held.resolve();
      await release.promise;
      await whileHeld(tx);
    }, { timeout: 15_000 });
    await held.promise;
    note = put(slideId, body);
    let blocked = false;
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const [activity] = await monitor.$queryRaw<Array<{ waiting: number }>>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity a
        WHERE ${holdingPid}::int = ANY(pg_blocking_pids(a.pid)) AND a.wait_event_type = 'Lock'`;
      if (activity.waiting > 0) { blocked = true; break; }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    release.resolve();
    await holding;
    return { blocked, response: await note };
  } finally {
    release.resolve();
    await Promise.allSettled([holding, note].filter((p): p is Promise<never> => p !== undefined));
    await holder.$disconnect();
    await monitor.$disconnect();
  }
}
const noteRow = () => db().slideDefinition.findUniqueOrThrow({ where: { id: slideId } });

suite.sequential("NOTE-PG description-only writes on a real disposable PostgreSQL", () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/ui_save_fixture" || process.env.UI_SAVE_DISPOSABLE !== "1") {
      throw new Error("UI-SAVE disposable loopback database required");
    }
    chapterId = (await db().chapter.create({ data: { name: "Note Fixture", slug: `note-${randomUUID()}` } })).id;
    const pptModule = await db().module.upsert({ where: { key: "ppt" }, update: {}, create: { key: "ppt", name: "Fixture PPT" } });
    const subscriptionEnd = new Date(); subscriptionEnd.setUTCFullYear(subscriptionEnd.getUTCFullYear() + 1);
    await db().chapterModuleSubscription.create({ data: { chapterId, moduleId: pptModule.id, currentPeriodStart: new Date(0), currentPeriodEnd: subscriptionEnd } });
    adminId = (await db().user.create({ data: { email: `${randomUUID()}@fixture.invalid`, passwordHash: "unused-fixture",
      firstName: "Fixture", lastName: "Admin", role: "CHAPTER_ADMIN", chapterId } })).id;
    const make = (slideKey: string, displayOrder: number) => db().slideDefinition.create({ data: {
      chapterId, slideKey, label: slideKey, slideType: "STATIC", section: "One", templateKey: "blank", displayOrder } });
    slideId = (await make(`note_${randomUUID()}`, 1)).id;
    statsId = (await make("slide_28_global_stats", 2)).id;
  });
  beforeEach(async () => {
    state.userId = adminId;
    assets.deleteAssetFiles.mockClear();
    await db().user.update({ where: { id: adminId }, data: { status: "ACTIVE" } });
    await db().slideDefinition.update({ where: { id: slideId }, data: { config: { title: "Old" }, isArchived: false, archivedAt: null, archiveBatchId: null } });
  });
  afterAll(async () => { await db().$disconnect(); });

  // tests 1-5 go here
});
```
The five tests (each asserts `assets.deleteAssetFiles` not called at the end):
1. **`NOTE-PG adding a note while another editor holds the chapter keeps their newer content`**.
   `noteWhileChapterLocked({ description: "VP" }, (tx) => tx.slideDefinition.update({ where: { id: slideId }, data: { config: NEW_CONTENT } }).then(() => undefined))`
   -> `blocked === true` (message: "the note must wait on the Chapter lock"), status `200`,
   `(await noteRow()).config` equals `{ ...NEW_CONTENT, description: "VP" }`.
2. **`NOTE-PG removing a note while another editor holds the chapter keeps their newer content`**. First set the row's
   config to `{ title: "Old", description: "Old note" }`. Holder writes `{ ...NEW_CONTENT, description: "Old note" }`;
   body `{ description: null }` -> blocked, `200`, config equals `NEW_CONTENT` exactly.
3. **`NOTE-PG a competing archive wins over a waiting note`**. `const batch = randomUUID();` Holder writes
   `{ isArchived: true, archivedAt: new Date(), archiveBatchId: batch }`; body `{ description: "VP" }` -> blocked,
   `409`, `code: "SLIDE_ARCHIVED"`; the row is still archived with `archiveBatchId === batch` and config `{ title: "Old" }`.
4. **`NOTE-PG access is rechecked after the lock`**. Holder runs
   `tx.user.update({ where: { id: adminId }, data: { status: "INACTIVE" } })`; body `{ description: "VP" }` -> blocked,
   `403`; config still `{ title: "Old" }`.
5. **`NOTE-PG a note on a stats slide keeps stats, revision and history`** (no lock holder):
   - Setup through the real route: `put(statsId, { expectedRevision: 0, config: { hasOverride: true, title: "Global Stats Fixture", stats: [{ value: "1", label: "Chapters" }] } })` -> `200`.
   - `const before = await db().slideDefinition.findUniqueOrThrow({ where: { id: statsId } })`; expect
     `before.statsConfigVersion` to be `1`.
   - History count: ``db().$queryRaw<Array<{ n: number }>>`SELECT count(*)::int AS n FROM "StatsChangeHistory" WHERE "slideDefinitionId" = ${statsId}` ``; expect `1`.
   - For `description` of `"VP"` then `null`: `put(statsId, { description })` -> `200`; re-read the row; its config
     without the `description` key equals `before.config`; `config.description` is `"VP"`, then absent;
     `statsConfigVersion` still `1`.
   - Then a stale actual stats write: `const afterNotes = await db().slideDefinition.findUniqueOrThrow({ where: { id: statsId } })`,
     then `put(statsId, { expectedRevision: 0, config: { hasOverride: true, title: "Stale Fixture", stats: [{ value: "2", label: "Chapters" }] } })`
     -> `409`, body `code` is `"STATS_VERSION_CONFLICT"`; the row re-read equals `afterNotes` (unchanged row).
   - History count still `1` at the end (unchanged history after the stale write).

### 5c. `slide-manager/__tests__/slide-description.page.test.tsx` (dom project; runs in CI)
Harness: the `k443-link-badge.test.tsx` mocks (lines 1-36), with these differences (copy as is):
```tsx
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import { layoutFixture } from "./layout-fixture";

const state = vi.hoisted(() => ({ slides: [] as SlideDefinition[], chapterId: "chapter" }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const queryClient = { invalidateQueries: vi.fn(), refetchQueries: vi.fn().mockResolvedValue(undefined),
  getQueryData: vi.fn(() => ({ data: state.slides })), setQueriesData: vi.fn() };
const mutation = { mutateAsync: vi.fn(), mutate: vi.fn(), isPending: false };
vi.mock("sonner", () => ({ toast }));
vi.mock("@/hooks/useSlideDefinitions", () => ({
  useSlideDefinitions: () => ({ data: { data: state.slides, sections: ["Opening"] }, isLoading: false }),
  useUpdateSlide: () => mutation, useReorderSlides: () => mutation, useCreateSlide: () => mutation,
  useDeleteSlide: () => mutation, useCloneSlide: () => mutation, useRestoreSlides: () => mutation,
}));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: state.chapterId }) }));
// ...then the remaining k443 mocks unchanged: next-auth/react, @tanstack/react-query, useSlideHealth (rows: []),
// useSlideSections, SlideContentPanel, SlidePreviewPanel, SequencesPanel, GenerateDeckPanel, AddSlideDialog.
import SlideManagerPage from "../page";

const base: SlideDefinition = { id: "custom", chapterId: "chapter", slideKey: "custom", label: "Committee",
  slideType: "STATIC", section: "Opening", templateKey: "image_slide", displayOrder: 1, isEnabled: true,
  isCustom: true, masterLayoutId: null, config: { image: "/uploads/a.png", title: "T" } };
beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/fixture/slide-manager");
  state.slides = [base];
  state.chapterId = "chapter";
  mutation.mutateAsync.mockReset().mockResolvedValue({ data: { ...base, config: { ...base.config, description: "VP" } } });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(layoutFixture(state.slides, ["Opening"]))));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => vi.unstubAllGlobals());
async function renderPage() {
  const view = render(<SlideManagerPage />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Preview Committee" })).toBeEnabled());
  return view;
}
async function openAddNote() {
  fireEvent.click(screen.getByRole("button", { name: "Add note for Committee" }));
  return within(await screen.findByRole("dialog"));
}
```
Typing: `fireEvent.change(pop.getByPlaceholderText("e.g. VP or ST"), { target: { value: "  VP  " } })`, then
`fireEvent.click(pop.getByRole("button", { name: "Save" }))`. For a row that already has a note, open with
`"Edit note for Committee"`.

1. **`NOTE-PAGE adding a note sends only the description`**. Type `"  VP  "`, Save -> `mutation.mutateAsync` called once,
   with exactly `{ slideId: "custom", description: "VP", deferInvalidation: true }` (`toHaveBeenCalledWith`; the row's
   `image`/`title` config is NOT sent).
2. **`NOTE-PAGE deleting a note sends description null`**. Row config `{ ...base.config, description: "Old" }`; open the
   edit popover; click `Delete` -> called with exactly `{ slideId: "custom", description: null, deferInvalidation: true }`.
3. **`NOTE-PAGE success merges the committed config and updatedAt with null attribution`**. `mutateAsync` resolves
   `{ data: { ...base, label: "Server label", updatedBy: "user-id-123", updatedAt: "server-stamp", config: { description: "VP", image: "/uploads/other-editor.png" } } }`.
   After Save:
   - `queryClient.setQueriesData` called once with `({ queryKey: ["slide-definitions", "chapter"] }, expect.any(Function))`;
   - call its updater with `cached = { data: [{ ...base, updatedBy: "Sasha Shah", updatedAt: "old-stamp" }, other], sections: ["Opening"] }`
     (`other = { ...base, id: "other" }`): result `data[0]` equals `{ ...cached.data[0], config: { description: "VP", image: "/uploads/other-editor.png" }, updatedAt: "server-stamp", updatedBy: null }`
     (so the label is untouched and the previous editor's name is gone: NOTE-PAGE 3 expects null attribution, never the
     server's user id and never the previous editor), `data[1]` is the same object (`toBe(other)`), `sections` kept;
   - `toast.success` called with `"Note updated"`; the popover closes (`waitFor` `queryByRole("dialog")` is null).
   - Second case: `mutateAsync` resolves `{}` -> `setQueriesData` not called, `toast.success("Note updated")` still called, popover closes.
4. **`NOTE-PAGE a failed save keeps the popover open with the typed draft`** (`it.each` over clicking Save and pressing
   Enter: `fireEvent.keyDown(input, { key: "Enter" })`). `mutateAsync` rejects `new Error("This slide follows 'Root'. Edit the original.")`:
   the dialog is still shown, the input value is still `"VP"` (typed `"VP"`), `toast.error` called with that message,
   `toast.success` not called, Save is enabled again. Vitest must report no unhandled rejection.
5. **`NOTE-PAGE a note save never freezes the list into a local draft`** (`it.each` over success and failure). Save a note
   `"VP"` (resolve as in the `beforeEach`, or reject `new Error("x")`). Then
   `state.slides = [{ ...base, config: { description: "From server" } }]` and `view.rerender(<SlideManagerPage />)` ->
   `await screen.findByText("From server")`. (The old code seeded `localSlides`, so the list kept showing its own copy.)
6. **`NOTE-PAGE a superseded chapter visit does not touch the cache or the toasts`** (`it.each` over the visit path A -> B
   and A -> B -> A, and over late success and late rejection: four cases). Make `mutateAsync` return a promise you
   settle by hand. Save `"VP"`; then `state.chapterId = "other"; view.rerender(<SlideManagerPage />)`; for A -> B -> A
   also `state.chapterId = "chapter"; view.rerender(<SlideManagerPage />)`; then settle it:
   `await act(async () => resolve({ data: { ...base, config: { description: "VP" } } }))` (success) or reject by hand
   (rejection). Expect no cache update from either superseded completion: `queryClient.setQueriesData` not called. Also
   `toast.success` not called (success) and `toast.error` not called (rejection).
7. **`NOTE-PAGE non-string stored notes render safely`** (`it.each([42, {}, ["x"], null])`). Row config
   `{ description: value }` -> the page renders (no throw) and `"Add note for Committee"` is shown.
8. **`NOTE-PAGE both note inputs are capped at 2000 characters`**. The add popover's input has attribute
   `maxlength="2000"`; for a row with a note, the edit popover's input has it too.
9. **`NOTE-PAGE a background description refresh does not overwrite an open draft`**. Row config
   `{ ...base.config, description: "Old" }`; open the edit popover and type `"Mine"`. Then
   `state.slides = [{ ...base, config: { ...base.config, description: "From server" } }]` and
   `view.rerender(<SlideManagerPage />)` (the background refresh): the input value is still `"Mine"`. Then
   `mutateAsync` rejects `new Error("x")` and you click Save: the dialog is still shown, the input value is still
   `"Mine"`, `toast.error` called.
10. **`NOTE-PAGE note saves keep an existing layout draft`** (`it.each` over success and failure). First build a layout
    draft through the page's own controls: an order change, a section change and an enable/disable toggle. Then save a
    note over it (resolve as in the `beforeEach`, or reject `new Error("x")`). Verify typed text, layout values (order,
    section, enabled flags), dirty state and held revision survive.

### 5d. Extend `src/hooks/__tests__/useSlideDefinitions-copies.test.tsx`
Change line 4 to `import { useSlideDefinitions, useUpdateSlide } from '../useSlideDefinitions';` and add
`act` to the `@testing-library/react` import on line 1. Leave the existing describe unchanged. Add:
```tsx
describe('NOTE-HOOK description-only requests', () => {
  function setup() {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { id: 's1', config: {} } }) });
    vi.stubGlobal('fetch', fetcher);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useUpdateSlide('chapter'), { wrapper });
    const bodies = () => fetcher.mock.calls.map(([target, init]) => [target, init.method, init.body]);
    return { fetcher, client, hook, bodies };
  }
  // tests 1-3 here; end each with client.clear()
});
```
1. **`NOTE-HOOK a note request carries only the description`**. `mutateAsync({ slideId: 's1', description: 'VP', deferInvalidation: true })`
   then `({ slideId: 's1', description: null, deferInvalidation: true })` (each inside `await act(async () => { ... })`):
   `bodies()` equals `[['/api/chapters/chapter/slide-definitions/s1', 'PUT', '{"description":"VP"}'], ['/api/chapters/chapter/slide-definitions/s1', 'PUT', '{"description":null}']]`.
2. **`NOTE-HOOK a note mixed with other fields fails before fetch`**. `mutateAsync({ slideId: 's1', description: 'VP', config: { image: '/a.png' } })`
   and `({ slideId: 's1', description: 'VP', label: 'X' })` each reject with
   `'A note update cannot carry other slide fields'`; `fetcher` not called.
3. **`NOTE-HOOK ordinary updates keep their exact payload`**. `({ slideId: 's1', config: { a: 1 }, expectedRevision: 2 })`
   sends `JSON.stringify({ config: { a: 1 }, expectedRevision: 2 })`; `({ slideId: 's1', masterLayoutId: null })` sends `'{"masterLayoutId":null}'`.

## 6. Commands

### 6a. Red receipts (BEFORE you change any code in §4)
Write all of §5 first (and create §4a's one-line constant file only if TypeScript needs it; the tests don't import it).
Then on the unchanged code:
```bash
npm run test:unit -- slide-description useSlideDefinitions-copies
```
Expected: failures in NOTE-API groups 1-4 and 6-9, NOTE-PAGE groups 1-9 (group 7 fails for 42, `{}` and `["x"]` with
"trim is not a function"; `null` passes), and NOTE-HOOK group 2. NOTE-PAGE group 10 guards a layout draft and may
already pass on the old code; paste its result either way. NOTE-API groups 3, 8 and 9 are `it.each`: the receipt must
name each failing case, and a group-level failure alone is not accepted. Expected to **pass** already:
NOTE-API 5 and 10, NOTE-HOOK 1 and 3, and the existing copies test. Copy the output. Run the PostgreSQL suite red as well once you have
the database from §6c (all 5 NOTE-PG tests fail on the old code); copy that output too.
Don't commit the old code with the new tests. The commit has both together.

### 6b. Green, plus the regression set (after §4)
```bash
npm run test:unit -- slide-description useSlideDefinitions-copies
npm run test:unit -- useSlideDefinitions r11-edit-history-mutation-tracking copy-policy-integration kfix-retention archive-default delete-copies-undo r11-delete-cascade-mappings k61-stats-read k61-history __tests__/authorization.test
npm run test:unit -- slide-manager/__tests__
```
- First command: every NOTE-API, NOTE-PAGE and NOTE-HOOK test passes, 0 failed, 0 skipped.
- Second command: 0 failed. It covers the existing PUT tests and the hook's own suites. Don't edit any of those files
  to make them pass.
- Third command (the page-directory filter, run on its own): 0 failed. It covers every Slide Manager page test
  (including `edit-link.page.test.tsx`, `k443-link-badge.test.tsx`, `save-refetch.test.tsx`,
  `generation-refetch.test.tsx`, `layout-failure.page.test.tsx`, `SlideContentPanel.stats-conflict.test.tsx`), which
  mock `@/hooks/useSlideDefinitions` or use the real hook. Run it separately and retain its collected-file list (the
  per-file lines the run prints) and paste it in the card; "No test files found" is a failure.
- These runs use the node and dom projects only, so they exclude the PostgreSQL regressions. Existing suites remain
  unchanged; unexecuted suites provide no passing receipt. Name any suite that skipped or was not collected, and don't
  count it as passed.

### 6c. The PostgreSQL suite (local only; CI never runs the db project)
Run in git-bash from the worktree. The container is throwaway (`--rm`), bound to loopback only:
```bash
docker run --rm -d --name pack09-pg -e POSTGRES_USER=fixture -e POSTGRES_HOST_AUTH_METHOD=trust \
  -e POSTGRES_DB=ui_save_fixture -p 127.0.0.1:55439:5432 postgres:15-alpine
# wait until it accepts connections:
until docker exec pack09-pg pg_isready -U fixture -d ui_save_fixture; do sleep 1; done
# bootstrap the empty database (first bullet below): db push, the DROP statements, then the stats migration file
DATABASE_URL=postgresql://fixture@127.0.0.1:55439/ui_save_fixture npx prisma db push --skip-generate
docker exec -i pack09-pg psql -U fixture -d ui_save_fixture -v ON_ERROR_STOP=1 <<'SQL'
DROP TABLE "StatsChangeHistory"; ALTER TABLE "PlatformSettings" DROP COLUMN "centralStatsVersion"; ALTER TABLE "SlideDefinition" DROP COLUMN "statsConfigVersion"; ALTER TABLE "SlideDefinition" DROP CONSTRAINT IF EXISTS "SlideDefinition_id_chapterId_key"; DROP INDEX IF EXISTS "SlideDefinition_id_chapterId_key";
SQL
docker exec -i pack09-pg psql -U fixture -d ui_save_fixture -v ON_ERROR_STOP=1 < prisma/migrations/20261020000100_k6_1_stats_revision/migration.sql
UI_SAVE_DATABASE_URL=postgresql://fixture@127.0.0.1:55439/ui_save_fixture UI_SAVE_DISPOSABLE=1 \
  npx vitest run --project db slide-description.pg
docker stop pack09-pg
docker ps -a --filter name=pack09-pg   # must list no container
```
- Bootstrap (the db push line, the psql statement and the psql file line above): on this disposable database only, run
  `DATABASE_URL=postgresql://fixture@127.0.0.1:55439/ui_save_fixture npx prisma db push --skip-generate`. Through
  `docker exec -i pack09-pg psql -U fixture -d ui_save_fixture -v ON_ERROR_STOP=1`, execute:
  `DROP TABLE "StatsChangeHistory"; ALTER TABLE "PlatformSettings" DROP COLUMN "centralStatsVersion"; ALTER TABLE "SlideDefinition" DROP COLUMN "statsConfigVersion"; ALTER TABLE "SlideDefinition" DROP CONSTRAINT IF EXISTS "SlideDefinition_id_chapterId_key"; DROP INDEX IF EXISTS "SlideDefinition_id_chapterId_key";`
  Then pipe `prisma/migrations/20261020000100_k6_1_stats_revision/migration.sql` into that same psql command. Stop on
  any error.
- Why not `prisma migrate deploy`: the first migration alters `ReportType`, which does not exist in the empty
  container, and `db push` alone would omit the stats triggers. Don't create or edit migrations.
- `postgres:15-alpine` is the same image `docker-compose.yml` uses. The URL points at **your machine's** loopback,
  never at staging or production.
- Expected: `Tests  5 passed (5)`, 0 skipped. **A skipped run is not proof.** Paste the whole vitest output in the card.

### 6d. Gate (each must exit 0)
```bash
npm run lint
npx tsc --noEmit
npm run build
```

## 7. Commit, push, MR
- One commit: `fix(slide-manager): description-only note writes on a fresh locked row (!488 follow-up)`.
- `git push gitlab fix/slide-note-description-only`.
- Open an MR to `next` with the same title. Description: the acceptance card (§8), then the merge-rules checklist (§8b),
  then this "Notes for reviewers" block, copied as is:
  ```
  Notes for reviewers
  - config.description is shared: Slide Rules uses it as the club-rule description (slide-rules/page.tsx), so a
    Slide Manager note on a RULES_BASED slide edits that text and vice versa. Not new; not changed here.
  - Whole-config saves (SlideContentPanel, Slide Rules) can still replace a note with a stale draft; two note edits
    are last-writer-wins. Both are outside this MR.
  - A stats slide whose stored config is not an object refuses notes with 409 SLIDE_CONFIG_UNEDITABLE.
  ```
- With glab, if you use it: `glab mr create --source-branch fix/slide-note-description-only --target-branch next --title "<the commit title>" --draft`,
  then `glab mr update <MR id> --ready --label status::ready-to-merge` once every card line you own is complete.

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA**;
2. the acceptance card (§8) is in the MR description with every line you own filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR;
4. the merge-rules checklist (§8b) is in the MR description with your lines ticked.

You don't need to ask anyone for a review or an approval. Our review job picks the MR up, runs the independent and the
security review (this pack touches authorization and database writes) on your exact head SHA, and merges it into
`next` in the next window. If we need changes, we post them as MR comments tied to a card line; fix them and push. A
new push means we review the new head again. **Do not merge, do not set auto-merge, do not rebase after review starts.**

## 8. Acceptance card (copy into the MR description and fill in every line)
```
PACK 09 (!488 follow-up: description-only note writes) acceptance card
Branched from (gitlab/next SHA): ________
Head SHA: ________   Pipeline: #____ success on this head: yes/no
[ ] 1. Base check (pack §2): the git diff --stat against b50071e3 printed nothing (paste the command and its empty output)
[ ] 2. `git diff --stat gitlab/next...HEAD` pasted: exactly the 8 files of pack §3
[ ] 3. route.ts: paste `git diff gitlab/next...HEAD -- "src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts"`.
       Only additions: the import, the schema + isPlainObject + updateSlideDescription block after updateSlideSchema,
       and the 3-line branch right after the body is read; no deleted or changed existing line
[ ] 4. hook: paste its diff; and `git grep -c "^export function" -- src/hooks/useSlideDefinitions.ts` prints 8 (no new export)
[ ] 5. page: paste its diff; and `git grep -n -F "setLocalSlides(before)" -- "src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx"`
       shows only the handleToggle line (none in handleUpdateDescription)
[ ] 6. Red receipts (pack §6a): node/dom run on the old code, with the expected failures named (NOTE-API 3, 8 and 9 case by case); NOTE-PG run on the old code (5 failed)
[ ] 7. Green: pack §6b first command, every NOTE-API / NOTE-PAGE / NOTE-HOOK test passed, 0 failed, 0 skipped (paste the summary)
[ ] 8. Regression set: pack §6b second and third commands, 0 failed (paste both summaries and the third command's collected-file list); any suite that did not execute is named and gives no passing receipt
[ ] 9. NOTE-PG (pack §6c): full vitest output, Tests 5 passed (5), 0 skipped; then the empty `docker ps -a --filter name=pack09-pg`
[ ] 10. lint, tsc, build: exit 0 (paste the last line of each and its exit code)
[ ] 11. Files outside pack §3 changed: "none"; package.json / package-lock.json unchanged
[ ] 12. "Notes for reviewers" block (pack §7) is in this description
[ ] 13. (we do this) independent + security review on the head SHA; merge into next in the next window; then on staging
        a note added, edited and removed on a slide with an image leaves the image and other content in place
```

### 8b. Merge-rules checklist (from KHUSHI-MERGE-RULES; copy it under the card)
Our review agents (not Sasha) review and merge through these gates; the lines marked "(us)" are ours, not yours. The
per-SHA approval line of the old checklist is replaced by our gate line.
```
[ ] Pipeline green on head <sha>
[ ] (us) Review by another agent posted: <link>   [ ] (us) Security review (authorization / DB writes): <link>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-12 above (unit + page + hook tests in CI, PostgreSQL suite on my machine)
[ ] status::ready-to-merge label
[ ] Branch up to date with next (`git merge-base --is-ancestor gitlab/next HEAD` -> exit 0)
[ ] (us) Gate decision to merge <sha>
[ ] (us) Merged head SHA: ________; staging health shows that SHA before another merge.
```

## 9. What "done" means
All of these are true:
- the MR is open from `fix/slide-note-description-only` to `next`;
- its pipeline is green on the head SHA;
- card lines 1-12 are filled with pasted evidence (line 9 with a real, non-skipped PostgreSQL run), and the §8b lines
  you own are ticked;
- the label `status::ready-to-merge` is on it;
- no file outside §3 is changed.

Anything less is **not done** and not ready to merge: the review job marks it CHANGES NEEDED.

## If you get stuck
- **A line number doesn't match:** search for the quoted code text instead and carry on. The code text is the source
  of truth.
- **Base moved (§2 diff not empty):** don't adapt the code yourself. Put `BLOCKED: base moved` at the top of a draft MR
  description with the diff output, push nothing else, and take the next READY pack. We update this pack.
- **The popover won't open in the page test:** check the `ResizeObserver` stub is in `beforeEach` (the `afterEach`
  unstubs globals). If it still fails, push, put `BLOCKED` at the top of the MR description with the test name and full
  error, and keep diagnosing.
- **The §6c bootstrap (`db push`, the DROP statements or the migration file) fails on the empty container, or you have no Docker:** don't edit migrations or the test
  guard. Fill card line 9 with `BLOCKED: <full error>` (or `BLOCKED: no Docker`), finish everything else and post the
  MR; we run the PostgreSQL suite ourselves. The MR is not merged until line 9 has a real passing run from you or us.
- **A NOTE-PG test hangs or times out:** paste the output as BLOCKED; never raise timeouts, remove the `blocked`
  assertion or add `isolationLevel` to make it pass.
- **TypeScript complains about the `where` or `data` types in `updateSlideDescription`:** the same shapes are already
  passed at `route.ts:147-153`; compare with those. Don't add `any`. If it still fails, BLOCKED with the tsc output.
- **A test outside the new files fails in the MR pipeline:** paste the job output in the MR as BLOCKED; don't edit that
  test.
- **Any test can't pass with the §4 code after a real attempt:** push what you have, put `BLOCKED` at the top of the MR
  description with the exact failing test name, its full error output and what you tried, and keep diagnosing. We
  answer on the MR. BLOCKED is not done and is never merged.
- Don't change the design (error codes and texts, the 2000 limit, the lock order, which files) to make a test pass.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Checked read-only at `b50071e3` with `git show` / `git grep`; nothing was run, no GitLab calls.

1. **Stored JSON null on a stats slide.** Scope says null counts as `{}`. On a stats slide that changes the stats
   projection's `containerKind` (NULL to OBJECT, `release1_stats_projection`, migration `20261020000100` lines 28-40), so
   `updateChapterStats` would demand a revision and then fail `validateChapterGroup`. The pack refuses with
   409 `SLIDE_CONFIG_UNEDITABLE` instead (stats slides only). `config` is `Json @default("{}")`, so this is rare.
2. **Edit-history badge after a note.** The page merges `config`, `updatedAt` and a null `updatedBy` (the PUT row's
   `updatedBy` is a user id; the list shows a display name). With deferred invalidation the badge shows the new time
   alone, with no editor name, until the next refetch; this save is never attributed to the previous editor. A later MR
   can have the PUT return the display name.
3. **Test ideas from the PROPOSAL dropped as low value:** hook `deferInvalidation` and 409-code tests (that code is
   unchanged), the separate note-vs-layout-POST deadlock race (replaced by the held-Chapter-lock harness, which proves
   the lock order and the re-read in one), and the copies-pencil pin. Unit lock order is proved by NOTE-API 8. Not
   dropped: layout-draft preservation is covered by page cases (NOTE-PAGE 9 and 10), not by helper tests or a grep, and a
   stale actual stats write is covered in NOTE-PG 5. Existing suites remain unchanged; unexecuted suites provide no
   passing receipt (the existing k61 PostgreSQL suites don't run in CI or in the §6b commands).
4. **Double recheck on stats slides.** `updateChapterStats` re-takes the locks it already holds and calls `reauthorize`
   (the same identity check) a second time. Harmless; avoiding it would mean editing the shared stats helper.
5. **403 text after the lock.** New body `{ code: "FORBIDDEN", error: "You no longer have permission to edit this
   slide." }`; the stats path's existing `StatsConfigError("FORBIDDEN")` shows the bare code as its error text.
6. **Not fixed, by scope:** whole-config saves in `SlideContentPanel` and Slide Rules can still overwrite a note with a
   stale draft; two note edits stay last-writer-wins; Slide Rules' `config.description as string` casts
   (`slide-rules/page.tsx:319,339,802`) have the same non-string crash exposure.
7. **PG proof depends on Khushi's Docker.** CI runs only the node and dom projects. If she has none, we run §6c ourselves
   before the merge gate; reviewers should rerun it on the head SHA either way.
8. **Vitest filters** in §6b are substring filters, and one unmatched filter does not fail a command whose other
   filters match. So the page-directory filter `slide-manager/__tests__` (which assumes forward-slash path matching on
   Windows) runs as its own command and its collected-file list is retained. If it matches nothing, the run says "No
   test files found", which counts as a failure of card line 8, not a pass. Confirm on the first review.
9. **Unpinned versions already in `package.json`** (e.g. `zod` `^4.3.2`, `@tanstack/react-query` `^5.90.16`) conflict
   with the pinning rule. This pack doesn't touch them; flag for a separate pin pass.
10. **Index row.** `00-INDEX.md` lists pack 09's merge window as "any window"; the pack says "the next window after
    review". Align the index when the pack is published.
