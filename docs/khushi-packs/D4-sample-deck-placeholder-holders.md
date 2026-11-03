# Task pack D4: Sample deck with placeholder role holders

For: Khushi. Written by the Kronos review session. Risk: Low to Medium (one new optional request flag on the deck generator, a change to which job results update the slide numbers, and one new button; no database schema, permission or dependency change; no roster row is ever written).

Target: see 00-INDEX.md

**When to take it:** right after D3a, in the order of the index. It depends on nothing. D5 (demo chapter and sales deck) is built on top of this pack, so keep the names and the request flag exactly as written here.

Do everything below in order. Everything you need is in this file. If something here does not match what you see in the code, follow **"If you get stuck"** at the end; don't guess.

## What this pack does, in one paragraph
At present a chapter with no holders for a role gets a deck **without** that role's slides (the generator drops them). This pack adds a **sample deck**: one extra button, "Sample Deck (Placeholder Names)", next to "Auto Generate PPT" in the Slide Manager. It builds the same deck, but every active role that is linked to slides and has no active holder shows clearly fake holders ("Sample Holder 1", company "Sample Company", category "Sample Category", no photo) instead of being dropped. It reads the chapter, writes **no** roster data (no Member, no Designation, no Assignment, no role, no slide row), and does not touch the slide numbering that the real deck maintains.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup and base check | §2 |
| 2 | Write all the tests; run them on the unchanged code (red receipts) | §5, §6a |
| 3 | Add the new helper file and make the edits | §4 |
| 4 | Rerun: everything green, regression set green; lint, tsc, build | §6b, §6c, §6d |
| 5 | Commit locally, run the mutation proofs, push, MR with the card | §6e, §7, §8 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json`. If you ever need to install, it is `npm ci`, never `npm install`.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` (don't run a separate install in the worktree). Remove the worktree after the MR merges.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- No SQL, no seed script and no data change against staging or production. No production logins. **This pack needs no database at all**: every test uses mocks.
- Don't run the whole unit suite locally (host capacity rule). The MR pipeline's `unit-tests` job runs it.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts, never push to `main` or `next`.
- Title Case for every visible button and message text, exactly as given. Never truncate data in PPT output (the renderer auto-sizes fonts). Member names are never matched or changed: the fake holders have no id and are never looked up.
- No Python file changes in this pack, so the `ppt-service` tests are not part of it.

## 1. Why, and what the user gets
The D0 look at staging found that a chapter's deck depends on holders: the generator drops every role slide that has no active holder (`designation-core.mjs`, the `roleMembers.length === 0` branch). A brand-new chapter therefore produces a deck with almost no role slides, and nothing can be shown to a prospect. The owner wants a way to see the deck with the role slides present, without inventing any member in the database.

| Where | What changes |
|---|---|
| Slide Manager, next to "Auto Generate PPT" | New button **Sample Deck (Placeholder Names)** with the line "Fills Empty Roles With Fake Names. Roles With Holders Keep Their Real Names. Nothing Is Saved." The button exists only where a page asks for it (Slide Manager). |
| The downloaded file | Named `Sample_BNI_<Chapter>_Meeting_<date>_<time>.zip`. A real deck never starts with `Sample_`. |
| The deck | Each active role that has slide links and no active holder shows fake holders. How many: 1 for a role that does not allow several holders; for a role that does: 2 for a sponsor sequence, up to 3 (never more than fits on one page) for a multi-holder slide, otherwise 1. Photos are empty, so the renderer draws its grey "No Photo" box. |
| What is NOT filled | Roles that already have an active holder (their real data is shown as is), inactive roles, roles with no slide link, and every roster-driven slide (weekly presenter, referrals, birthdays, champions from PALMS, stats). Image, video and education slides are still dropped when their media is missing. |
| What is NOT written | No Member, Designation, Assignment, RoleDefinition, RoleSlideMapping or SlideDefinition row. Also nothing in `Chapter.lastDeckNumbering` (the slide numbers shown in the Slide Manager): a sample deck never reserves, records or publishes numbering. |

Rules the tests pin:
- The request flag is `sample: true` on `POST /api/ppt/auto-generate` (a boolean; anything else is a 400). Same authorization as a normal deck (`ppt.generate`).
- The fake names are exactly `Sample Holder 1`, `Sample Holder 2`, `Sample Holder 3` (first name `Sample`, last name `Holder <n>`). Title Case, obviously fake, never a real person's name; the number keeps the holders of one slide apart. They have no `id`, no profile and no photo, so nothing can match them to a real member.
- A sample job is recognised by its download file name (`Sample_` prefix). The status poll (`GET /api/ppt/jobs/[jobId]`) skips the numbering write for such a job. Without that, a brand-new chapter (no numbering yet) would still get numbering written by the first poll.
- The sample job's cache key (fingerprint) can never equal a real deck's, even when the payload text is equal.
- The sample button runs its own retry: "Try Again" after a failed sample builds a sample again, never a real deck.

**Seam for D5 (the demo chapter and sales deck):** D5 uses (1) the request flag `sample: true` (hook input `sample`, panel prop `showSampleDeck`), and (2) the helper `src/lib/ppt/generators/sample-placeholders.mjs` (`applySamplePlaceholders`, `samplePlaceholderMembers`, `SAMPLE_*` constants, `isSampleDeckFilename`). Because real holders are kept and only empty roles are filled, D5's demo chapter can carry a few fictional members and still call the sample button for the rest. D5 must give its fictional members names that do **not** start with `Sample Holder`.

## 2. Branch and base
We wrote and checked this pack against `gitlab/next` = `1b3256ce0d8094854913e7c574745ebf913ffa6f` (the **floor**). Other default-slides packs merge into `next` before you start, so `next` may be ahead of the floor. That is fine, **as long as none of the files this pack edits or reads has changed**. Check both:
```bash
git fetch gitlab
git merge-base --is-ancestor 1b3256ce0d8094854913e7c574745ebf913ffa6f gitlab/next && echo FLOOR-OK
git diff --stat 1b3256ce0d8094854913e7c574745ebf913ffa6f gitlab/next -- \
  src/lib/ppt/generators/designation-core.mjs \
  src/lib/ppt/generators/designation.ts \
  src/lib/ppt/generators/distribute-evenly.mjs \
  src/lib/ppt/designation-slide-count.mjs \
  src/lib/ppt/champion-pages.mjs \
  src/lib/ppt/types.ts \
  src/lib/ppt/build-chapter-generated-slides.ts \
  src/lib/ppt/jobs/numbering.ts \
  src/lib/ppt/jobs/fingerprint.ts \
  src/lib/ppt/jobs/types.ts \
  src/lib/ppt/slide-asset-check.mjs \
  src/app/api/ppt/auto-generate/route.ts \
  src/app/api/ppt/auto-generate/cutoff.ts \
  "src/app/api/ppt/jobs/[jobId]/route.ts" \
  src/hooks/usePptAutoGenerate.ts \
  src/hooks/usePptAutoGenerate.test.ts \
  src/hooks/usePptGenerationJob.ts \
  src/components/ppt/GenerateDeckPanel.tsx \
  src/components/ppt/GenerateDeckPanel.test.tsx \
  src/components/ppt/PptGenerationProgress.tsx \
  "src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx" \
  src/app/api/ppt/auto-generate/__tests__/route-numbering-readback.test.ts \
  src/lib/ppt/__tests__/build-chapter-generated-slides.test.ts \
  vitest.config.ts \
  scripts/tests/run-node-unit-tests.mjs \
  ppt-service/theme.py \
  ppt-service/tests/test_p11_rect_photos.py \
  ppt-service/ppt_jobs/routes.py \
  ppt-service/ppt_jobs/store.py \
  && echo ANCHORS-OK
```
- `FLOOR-OK` must print, and the `git diff --stat` must print **nothing** before `ANCHORS-OK`. Paste both outputs in card line 1.
- If either check fails (no `FLOOR-OK`, or the diff prints anything): **stop**. Follow "If you get stuck" (base moved). Don't adapt the code yourself.
- If both pass, branch from the current tip:
```bash
git worktree add -b feat/sample-deck-placeholders .worktrees/sample-deck-placeholders gitlab/next
cd .worktrees/sample-deck-placeholders
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
```
- Run every later command inside that worktree. Share the main checkout's `node_modules` as you do for your other worktrees.
- This pack doesn't touch any of the D3a files (`src/lib/export/*`, `src/lib/designations/*`, `src/lib/roles/*`, the Assignments page, `RoleDefaultsEditor.tsx` and their hooks and tests), so D3a and D4 can be merged in either order.

## 3. Files you may change (only these 14)
| # | File | New/edit | What |
|---|---|---|---|
| 1 | `src/lib/ppt/generators/sample-placeholders.mjs` | new | Pure helper: fake holders, counts, `applySamplePlaceholders`, file-name prefix (§4a) |
| 2 | `src/lib/ppt/generators/designation.ts` | edit | Optional third argument `{ samplePlaceholders }` (§4b) |
| 3 | `src/lib/ppt/build-chapter-generated-slides.ts` | edit | Optional fourth argument, forwarded only when on (§4c) |
| 4 | `src/app/api/ppt/auto-generate/route.ts` | edit | `sample` flag, no numbering, file-name prefix, fingerprint marker (§4d) |
| 5 | `src/app/api/ppt/jobs/[jobId]/route.ts` | edit | Skip the numbering write for a sample job (§4e) |
| 6 | `src/hooks/usePptAutoGenerate.ts` | edit | `sample` input and a separate storage key (§4f) |
| 7 | `src/components/ppt/GenerateDeckPanel.tsx` | edit | The button, the mode-aware retry (§4g) |
| 8 | `src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx` | edit | One line: `showSampleDeck` (§4h) |
| 9 | `tests/unit/sample-placeholders.test.mjs` | new | node:test for the helper and the real core (§5a) |
| 10 | `src/lib/ppt/generators/__tests__/designation-sample.test.ts` | new | `designation.ts` with mocked Prisma and write spies (§5b) |
| 11 | `src/lib/ppt/__tests__/build-chapter-generated-slides-sample.test.ts` | new | Argument forwarding (§5c) |
| 12 | `src/app/api/ppt/auto-generate/__tests__/route-sample.test.ts` | new | The real route, real poll route, real numbering (§5d) |
| 13 | `src/hooks/usePptAutoGenerate.test.ts` | edit | One new `describe` (§5e) |
| 14 | `src/components/ppt/GenerateDeckPanel.test.tsx` | edit | One new `describe` (§5f) |

Don't touch anything else. In particular: no change to `designation-core.mjs` (every existing core test stays valid), `numbering.ts`, `probe/route.ts`, `preview-slide`, any file under `ppt-service/`, the Showrunner page, `vitest.config.ts`, `package.json` or `package-lock.json`.

## 4. The exact code

### 4a. New file `src/lib/ppt/generators/sample-placeholders.mjs`
Create it exactly as shown (it was run against the real `designation-core.mjs` and passed all 11 tests of §5a).
```js
// Pure, DB-free helpers for the "sample deck" mode of the PPT generator.
//
// A sample deck fills ROLE slides that have no active holder with clearly fake
// placeholder holders, so a brand-new chapter can see what its deck looks like.
// Nothing here reads or writes the database: the functions take plain objects
// and return NEW plain objects. The fake holders have no `id`, no photo and no
// profile, so no later step can match them to (or write them as) a real member.
//
// Name convention: first name "Sample", last name "Holder <n>", company
// "Sample Company", category "Sample Category". Title Case, obviously fake, never
// a real person's name. The number keeps several fake holders of one slide apart.

import {
  MULTI_MEMBER_TEMPLATES,
  SPONSOR_SEQUENCE_TEMPLATES,
  designationRolePageCapacity,
} from "../designation-slide-count.mjs";

export const SAMPLE_FIRST_NAME = "Sample";
export const SAMPLE_LAST_NAME = "Holder";
export const SAMPLE_COMPANY = "Sample Company";
export const SAMPLE_CATEGORY = "Sample Category";

/**
 * Download names of real decks always start with "BNI" (see formatChapterFilenamePrefix),
 * so a name that starts with this prefix can only come from a sample deck.
 */
export const SAMPLE_FILENAME_PREFIX = "Sample_";

/** Most holders a sample shows on one multi-holder role slide (one page, never overflow). */
const MAX_SAMPLE_HOLDERS = 3;
/** A sponsor sequence shows two name cards. */
const SEQUENCE_SAMPLE_HOLDERS = 2;

/** @param {unknown} filename */
export function isSampleDeckFilename(filename) {
  return typeof filename === "string" && filename.startsWith(SAMPLE_FILENAME_PREFIX);
}

/**
 * Same rule as the K3.2 filter in designation-core.mjs: a missing status counts as active.
 * @param {any} member
 */
function isActiveHolder(member) {
  return Boolean(member && (!member.status || member.status === "ACTIVE"));
}

/**
 * @param {number} count
 * @returns {Array<{ firstName: string; lastName: string; company: string; category: string; status: string; subRoleTitle: null; profile: null }>}
 */
export function samplePlaceholderMembers(count) {
  const holders = [];
  for (let index = 1; index <= count; index += 1) {
    holders.push({
      firstName: SAMPLE_FIRST_NAME,
      lastName: `${SAMPLE_LAST_NAME} ${index}`,
      company: SAMPLE_COMPANY,
      category: SAMPLE_CATEGORY,
      status: "ACTIVE",
      subRoleTitle: null,
      profile: null,
    });
  }
  return holders;
}

/**
 * How many fake holders one role gets. A role that does not allow several holders gets one.
 * A role that does allows: 2 for a sponsor sequence, up to 3 (and never more than one page)
 * for multi_person / champions_auto, otherwise 1.
 * @param {{ allowMultiple?: boolean; maxPerSlide?: number }} role
 * @param {string[]} templateKeys the role's mapping template keys
 */
export function sampleHolderCount(role, templateKeys) {
  if (role.allowMultiple !== true) return 1;
  let count = 1;
  for (const templateKey of templateKeys) {
    if (SPONSOR_SEQUENCE_TEMPLATES.has(templateKey)) {
      count = Math.max(count, SEQUENCE_SAMPLE_HOLDERS);
    } else if (MULTI_MEMBER_TEMPLATES.has(templateKey)) {
      count = Math.max(
        count,
        Math.min(MAX_SAMPLE_HOLDERS, designationRolePageCapacity(templateKey, role.maxPerSlide)),
      );
    }
  }
  return count;
}

/**
 * Returns NEW groups: every group whose role is active, has at least one slide mapping and
 * has no ACTIVE holder gets fake holders instead of its members. Any other group is returned
 * as the same object. A role with only departed holders is filled too, and the departed
 * member objects are not copied into the result. Never mutates its input.
 *
 * @template {{ role: any, members: any[] }} G
 * @param {G[]} groups
 * @param {{ lookupCatalogTemplateKey?: (slideId: string) => string | undefined }} [deps]
 * @returns {G[]}
 */
export function applySamplePlaceholders(groups, deps = {}) {
  const { lookupCatalogTemplateKey = () => undefined } = deps;
  return groups.map((group) => {
    const role = group.role;
    const mappings = role && Array.isArray(role.slideMappings) ? role.slideMappings : [];
    if (!role || role.isActive === false || mappings.length === 0) return group;
    if ((group.members ?? []).some(isActiveHolder)) return group;
    const templateKeys = mappings
      .map((mapping) => mapping.templateKey ?? lookupCatalogTemplateKey(mapping.slideId))
      .filter((templateKey) => typeof templateKey === "string" && templateKey.length > 0);
    return { ...group, members: samplePlaceholderMembers(sampleHolderCount(role, templateKeys)) };
  });
}
```

### 4b. `src/lib/ppt/generators/designation.ts`
Three edits. Search for the quoted text.

(1) Add one import after the `resolveMaxSlidePages` import (`import { resolveMaxSlidePages } from "../resolve-max-slide-pages.mjs";`):
```ts
import { applySamplePlaceholders } from "./sample-placeholders.mjs";
```
(2) Replace the signature
```ts
export async function buildDesignationSlides(
  slides: Record<string, SlideData>,
  chapterId: string
): Promise<string[]> {
```
with
```ts
export async function buildDesignationSlides(
  slides: Record<string, SlideData>,
  chapterId: string,
  // Sample deck: fill active mapped roles that have no active holder with fake holders.
  // Reads only; every existing caller passes two arguments and is unchanged.
  options?: { samplePlaceholders?: boolean }
): Promise<string[]> {
```
(3) Replace the whole final `return buildDesignationSlidesCore(...)` statement (from the comment "Delegate to the pure core" to the closing `);`) with:
```ts
  const lookupCatalogTemplateKey = (slideId: string) =>
    SLIDE_SPEC_MAP.get(slideId)?.templateKey ??
    CANONICAL_DESIGNATION_TEMPLATES[slideId];
  const finalGroups = options?.samplePlaceholders
    ? applySamplePlaceholders(groups, { lookupCatalogTemplateKey })
    : groups;

  // Delegate to the pure core. `buildSlideData` is typed with DisplayMode but
  // the core is plain JS — the cast is safe because the core only ever passes
  // our own groups back into the injected helpers.
  return buildDesignationSlidesCore(
    slides as Record<string, unknown>,
    finalGroups,
    {
      buildSlideData: (templateKey: string, members: unknown[], roleName: string, displayMode: string, fieldsUnderPhoto?: Parameters<typeof buildSlideData>[4]) =>
        buildSlideData(
          templateKey,
          members as Parameters<typeof buildSlideData>[1],
          roleName,
          displayMode as DisplayMode,
          fieldsUnderPhoto
        ),
      resolveUploadPath,
      lookupCatalogTemplateKey,
      getSlideConfig: (slideId: string) => slideConfigByKey.get(slideId),
    }
  );
```
Nothing else in the file changes. The function makes no new database call; in sample mode it only changes the in-memory `groups`.

### 4c. `src/lib/ppt/build-chapter-generated-slides.ts`
(1) Signature: replace
```ts
  body: { meetingDate?: string; weeklyMembers?: string[] },
  cutoff?: Date,
): Promise<ChapterGeneratedSlides> {
```
with
```ts
  body: { meetingDate?: string; weeklyMembers?: string[] },
  cutoff?: Date,
  options?: { samplePlaceholders?: boolean },
): Promise<ChapterGeneratedSlides> {
```
(2) Replace the line `  await buildDesignationSlides(slides, chapterId);` with (two arguments exactly when sample mode is off: an existing test pins that):
```ts
  if (options?.samplePlaceholders) {
    await buildDesignationSlides(slides, chapterId, { samplePlaceholders: true });
  } else {
    await buildDesignationSlides(slides, chapterId);
  }
```

### 4d. `src/app/api/ppt/auto-generate/route.ts`
Seven small edits (search for the quoted text; line numbers are for the floor).

(1) Import, after `import { isEmptyDesignationSlide } from "@/lib/ppt/generators/designation-core.mjs";` (line 24):
```ts
import { SAMPLE_FILENAME_PREFIX } from "@/lib/ppt/generators/sample-placeholders.mjs";
```
(2) Schema (line 60-67): add one property after `themePresetId`:
```ts
  themePresetId: z.string().uuid().optional(),
  // Sample deck: fill empty role slides with fake holders. Nothing is saved, and the slide numbers are not touched.
  sample: z.boolean().optional(),
}).passthrough();
```
(3) Right after the `if (!parsedBody.success) { return errorResponse("Invalid deckType", 400); }` block (line 363-366) add:
```ts
    const sample = parsedBody.data.sample === true;
```
(4) The builder call (line 440-444): replace
```ts
    const { slides, warnings: generatedWarnings } = await buildChapterGeneratedSlides(
      chapterId,
      body,
      cutoff,
    );
```
with (three arguments exactly when sample mode is off: existing tests read `calls[0][2]`):
```ts
    const { slides, warnings: generatedWarnings } = await (sample
      ? buildChapterGeneratedSlides(chapterId, body, cutoff, { samplePlaceholders: true })
      : buildChapterGeneratedSlides(chapterId, body, cutoff));
```
(5) The fingerprint (line 898-905): replace
```ts
        payload: { ...payloadToSubmit, numberingDefinitions: enabledDefinitions },
```
with
```ts
        // A sample deck never shares a cache key with a real deck, even if the payload text were equal.
        // This marker is part of the fingerprint only; it is not sent to the renderer.
        payload: { ...payloadToSubmit, numberingDefinitions: enabledDefinitions, ...(sample ? { sampleDeck: true } : {}) },
```
(6) Numbering (line 907-908): replace
```ts
      const selection = await reserveDeckNumberingSelection(chapterId)
        .catch(() => { console.error("[auto-generate] numbering selection failed"); return null; });
```
with
```ts
      // A sample deck never reserves numbering. With no selection, the record, reject and cache steps below
      // are all skipped (they are guarded by `selection`), exactly as when reserving fails.
      const selection = sample ? null : await reserveDeckNumberingSelection(chapterId)
        .catch(() => { console.error("[auto-generate] numbering selection failed"); return null; });
```
(7) The file name (line 912): replace
```ts
        downloadFilename: buildZipDownloadFilename(chapter.name),
```
with
```ts
        downloadFilename: sample
          ? `${SAMPLE_FILENAME_PREFIX}${buildZipDownloadFilename(chapter.name)}`
          : buildZipDownloadFilename(chapter.name),
```
Everything else in the route stays. The route still has no database write of its own.

### 4e. `src/app/api/ppt/jobs/[jobId]/route.ts`
(1) Add an import after the `addPublicPptJobUrls` import:
```ts
import { isSampleDeckFilename } from "@/lib/ppt/generators/sample-placeholders.mjs";
```
(2) Replace
```ts
  if (
    job.status === "READY" &&
    job.completedAt && pollToken !== undefined
  ) {
```
with
```ts
  if (
    job.status === "READY" &&
    job.completedAt && pollToken !== undefined &&
    // A sample deck never publishes slide numbering (its file name starts with the sample prefix).
    !isSampleDeckFilename(job.filename)
  ) {
```

### 4f. `src/hooks/usePptAutoGenerate.ts`
(1) In `PptAutoGenerateInput`, after the `deckType?: PptDeckType;` property add:
```ts
  /**
   * Build a sample deck: empty role slides are filled with fake holders and nothing is saved.
   * Sent only when true. A sample keeps its own resume pointer, apart from the real deck's.
   */
  sample?: boolean;
```
(2) In `generate`, replace
```ts
          ...(input.deckType ? { deckType: input.deckType } : {}),
        },
        storageKey: storageKey(input.chapterId, input.meetingDate),
```
with
```ts
          ...(input.deckType ? { deckType: input.deckType } : {}),
          ...(input.sample ? { sample: true } : {}),
        },
        storageKey: input.sample
          ? `${storageKey(input.chapterId, input.meetingDate)}:sample`
          : storageKey(input.chapterId, input.meetingDate),
```
`resume` is unchanged: it only ever resumes the real deck's pointer.

### 4g. `src/components/ppt/GenerateDeckPanel.tsx`
(1) Props: replace
```tsx
  onGenerated?: () => Promise<void> | void;
}

export function GenerateDeckPanel({
  meetingDate: lockedMeetingDate,
  onReady,
  onGenerated,
}: GenerateDeckPanelProps = {}) {
```
with
```tsx
  onGenerated?: () => Promise<void> | void;
  /** Show the "Sample Deck (Placeholder Names)" button. Off unless a page asks for it. */
  showSampleDeck?: boolean;
}

export function GenerateDeckPanel({
  meetingDate: lockedMeetingDate,
  onReady,
  onGenerated,
  showSampleDeck = false,
}: GenerateDeckPanelProps = {}) {
```
(2) After the line `const submittingRef = useRef(false);` add:
```tsx
  // Which kind of deck the last run built, so "Try Again" repeats the same kind.
  const lastRunWasSampleRef = useRef(false);
```
(3) Replace the whole `handleGenerate` (from `const handleGenerate = async () => {` to its closing `};`, just before `return (`) with:
```tsx
  const runGenerate = async (sample: boolean) => {
    if (isGenerating || submittingRef.current) return;
    if (!isPptMeetingDate(meetingDate)) {
      toast.error("Pick a meeting date first");
      return;
    }
    if (!selectedChapterId) {
      toast.error("Select a chapter first");
      return;
    }
    submittingRef.current = true;
    lastRunWasSampleRef.current = sample;
    const epoch = ++completionEpochRef.current;

    // Display Slips Audit status while generation runs in browser runtime.
    // A sample deck uses no Slips Audit data, so it does not open this dialog.
    if (!sample && process.env.NODE_ENV !== "test") {
      setSlipsAuditModalOpen(true);
      if (selectedChapterId) {
        void fetchSlipsAuditStatus(selectedChapterId);
      }
    }

    try {
      const result = await generate({
        meetingDate,
        weeklyMembers: [],
        chapterId: selectedChapterId,
        // Without saved decks, leave the choice to the server (nothing to pick).
        ...(hasSavedDecks
          ? { sequenceId: selectedDeck === CURRENT_SLIDE_ORDER ? null : selectedDeck }
          : {}),
        ...(selectedTheme !== ACTIVE_THEME ? { themePresetId: selectedTheme } : {}),
        ...(sample ? { sample: true } : {}),
      });
      // Business completion (onGenerated) is for a real deck only.
      await completeGeneration(result, epoch, !sample);
    } catch (error) {
      if (completionEpochRef.current === epoch && !(error instanceof DOMException && error.name === "AbortError")) {
        toast.error(error instanceof Error ? error.message : "PPT generation failed. Please try again.");
      }
    } finally {
      if (completionEpochRef.current === epoch) submittingRef.current = false;
    }
  };
  const handleGenerate = () => runGenerate(false);
  const handleGenerateSample = () => runGenerate(true);
```
(4) After the closing `</Button>` of the "Auto Generate PPT" button (the one with `onClick={handleGenerate}`), add:
```tsx
            {showSampleDeck && (
              <div className="flex-shrink-0 w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleGenerateSample}
                  disabled={isGenerating}
                  className="gap-2 sm:w-auto"
                >
                  Sample Deck (Placeholder Names)
                </Button>
                <p className="text-xs text-muted-foreground mt-1" data-testid="sample-deck-help">
                  Fills Empty Roles With Fake Names. Roles With Holders Keep Their Real Names. Nothing Is Saved.
                </p>
              </div>
            )}
```
(5) Replace both `onRetry={handleGenerate}` in this file: the one on its own line inside the `PptGenerationProgress` under `generate-deck-result-row` (22 spaces of indent), and the one in the single line `<PptGenerationProgress progress={{ ...progress, warnings: [] }} onRetry={handleGenerate} />` inside the Slips Audit dialog, each with `onRetry={() => runGenerate(lastRunWasSampleRef.current)}`. `handleGenerate` stays: the Auto Generate PPT button still uses it as `onClick`. The first one looks like this:
```tsx
                      onRetry={() => runGenerate(lastRunWasSampleRef.current)}
```

### 4h. `src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx`
Replace the single line `      <GenerateDeckPanel />` with `      <GenerateDeckPanel showSampleDeck />`. Nothing else in this file changes. (The Showrunner page keeps `<GenerateDeckPanel ...>` without the prop, so it shows no sample button.)

## 5. The exact tests
Name every test with the exact prefix shown. Where a count is not given, **record the real number**; the rule is stated.

### 5a. `tests/unit/sample-placeholders.test.mjs` (node:test; CI runs it with `npm run test:node`)
```js
// Unit tests for sample-placeholders.mjs (pure, DB-free) and its use with the real
// designation core. Run with: node --test tests/unit/sample-placeholders.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  SAMPLE_CATEGORY,
  SAMPLE_COMPANY,
  SAMPLE_FILENAME_PREFIX,
  applySamplePlaceholders,
  isSampleDeckFilename,
  sampleHolderCount,
  samplePlaceholderMembers,
} from "../../src/lib/ppt/generators/sample-placeholders.mjs";
import { buildDesignationSlidesCore } from "../../src/lib/ppt/generators/designation-core.mjs";

const role = (over = {}) => ({
  name: "Role",
  allowMultiple: false,
  maxPerSlide: 8,
  isActive: true,
  displayMode: "COMPANY_INFO",
  slideMappings: [{ slideId: "slide_x", templateKey: "single_person" }],
  ...over,
});
const real = (first, last, status = "ACTIVE") => ({
  id: `id-${first}`, firstName: first, lastName: last, status, company: "Real Co", category: "Real",
  subRoleTitle: null, profile: { memberPhotoUrl: "/uploads/real.jpg" },
});
// A stand-in for buildSlideData: it keeps what a real slide shows (name, company, photo).
const deps = {
  buildSlideData: (_template, members) => ({
    people: members.map((m) => ({ name: `${m.firstName} ${m.lastName}`, company: m.company, photo: m.profile?.memberPhotoUrl ?? "" })),
  }),
  resolveUploadPath: (url) => url ?? "",
  lookupCatalogTemplateKey: () => undefined,
};
const run = (groups) => {
  const slides = {};
  buildDesignationSlidesCore(slides, groups, deps);
  return slides;
};

test("SAMPLE-PURE every placeholder is clearly fake: Title Case name, no id, no photo, no profile", () => {
  const holders = samplePlaceholderMembers(3);
  assert.deepEqual(holders.map((h) => `${h.firstName} ${h.lastName}`), ["Sample Holder 1", "Sample Holder 2", "Sample Holder 3"]);
  for (const holder of holders) {
    assert.equal(Object.hasOwn(holder, "id"), false);
    assert.equal(holder.profile, null);
    assert.equal(holder.status, "ACTIVE");
    assert.equal(holder.subRoleTitle, null);
    assert.equal(holder.company, SAMPLE_COMPANY);
    assert.equal(holder.category, SAMPLE_CATEGORY);
    assert.match(`${holder.firstName} ${holder.lastName}`, /^Sample Holder [1-9]$/);
  }
  assert.deepEqual(samplePlaceholderMembers(0), []);
});

test("SAMPLE-PURE holder counts follow the role and its templates", () => {
  const cases = [
    [{ allowMultiple: false, maxPerSlide: 8 }, ["multi_person"], 1],
    [{ allowMultiple: undefined, maxPerSlide: 8 }, ["sponsor_video_sequence"], 1],
    [{ allowMultiple: true, maxPerSlide: 8 }, ["single_person"], 1],
    [{ allowMultiple: true, maxPerSlide: 8 }, ["sponsor_card", "presenter_card"], 1],
    [{ allowMultiple: true, maxPerSlide: 2 }, ["sponsor_video_sequence"], 2],
    [{ allowMultiple: true, maxPerSlide: 8 }, ["multi_person"], 3],
    [{ allowMultiple: true, maxPerSlide: 2 }, ["multi_person"], 2],
    [{ allowMultiple: true, maxPerSlide: 1 }, ["multi_person"], 1],
    [{ allowMultiple: true, maxPerSlide: 6 }, ["champions_auto"], 3],
    [{ allowMultiple: true, maxPerSlide: 1 }, ["champions_auto"], 1],
    [{ allowMultiple: true, maxPerSlide: 8 }, [], 1],
    [{ allowMultiple: true, maxPerSlide: 8 }, ["single_person", "multi_person"], 3],
  ];
  for (const [r, templates, expected] of cases) {
    assert.equal(sampleHolderCount(r, templates), expected, JSON.stringify([r, templates]));
  }
});

test("SAMPLE-APPLY fills an active mapped role with no holder, and never touches the input", () => {
  const groups = Object.freeze([Object.freeze({ role: Object.freeze(role({ slideMappings: Object.freeze([{ slideId: "slide_x", templateKey: "single_person" }]) })), members: Object.freeze([]) })]);
  const out = applySamplePlaceholders(groups);
  assert.notEqual(out, groups);
  assert.deepEqual(out[0].members.map((m) => `${m.firstName} ${m.lastName}`), ["Sample Holder 1"]);
  assert.equal(out[0].role, groups[0].role);
  assert.equal(groups[0].members.length, 0);
});

test("SAMPLE-APPLY leaves a role with a real active holder as the very same object", () => {
  const groups = [
    { role: role(), members: [real("Real", "Person")] },
    { role: role({ name: "NoStatus" }), members: [{ firstName: "Mem", lastName: "Ber", company: "Co", category: "C", profile: null }] },
  ];
  const out = applySamplePlaceholders(groups);
  assert.equal(out[0], groups[0]);
  assert.equal(out[1], groups[1]);
});

test("SAMPLE-APPLY skips inactive and unmapped roles", () => {
  const groups = [
    { role: role({ isActive: false }), members: [] },
    { role: role({ slideMappings: [] }), members: [] },
    { role: role({ slideMappings: undefined }), members: [] },
  ];
  const out = applySamplePlaceholders(groups);
  groups.forEach((group, index) => assert.equal(out[index], group));
});

test("SAMPLE-APPLY replaces departed-only holders and does not carry them over", () => {
  const departed = real("Gone", "Away", "INACTIVE");
  const out = applySamplePlaceholders([{ role: role(), members: [departed] }]);
  assert.equal(out[0].members.includes(departed), false);
  assert.equal(JSON.stringify(out).includes("Gone"), false);
  assert.equal(JSON.stringify(out).includes("Away"), false);
});

test("SAMPLE-APPLY uses the catalog template when a mapping has none", () => {
  const groups = [{ role: role({ allowMultiple: true, slideMappings: [{ slideId: "slide_06_gold_sponsor", templateKey: null }] }), members: [] }];
  assert.equal(applySamplePlaceholders(groups)[0].members.length, 1);
  const out = applySamplePlaceholders(groups, { lookupCatalogTemplateKey: (id) => (id === "slide_06_gold_sponsor" ? "multi_person" : undefined) });
  assert.equal(out[0].members.length, 3);
});

test("SAMPLE-CORE without the helper an empty role slide is dropped; with it every mapped slide appears", () => {
  const roles = [
    role({ name: "President", slideMappings: [{ slideId: "slide_a", templateKey: "sponsor_card" }, { slideId: "slide_b", templateKey: "sponsor_card" }] }),
    role({ name: "Mentors", allowMultiple: true, slideMappings: [{ slideId: "slide_c", templateKey: "multi_person" }] }),
    role({ name: "Silver", allowMultiple: true, slideMappings: [{ slideId: "slide_d", templateKey: "sponsor_video_sequence" }] }),
    role({ name: "Champions", allowMultiple: true, maxPerSlide: 6, slideMappings: [{ slideId: "slide_e", templateKey: "champions_auto" }] }),
  ];
  const groups = roles.map((r) => ({ role: r, members: [] }));
  assert.deepEqual(Object.keys(run(groups)), []);
  const slides = run(applySamplePlaceholders(groups));
  assert.deepEqual(Object.keys(slides), ["slide_a", "slide_b", "slide_c", "slide_d", "slide_d__2", "slide_e"]);
  assert.deepEqual(slides.slide_c.people.map((p) => p.name), ["Sample Holder 1", "Sample Holder 2", "Sample Holder 3"]);
  assert.equal(slides.slide_a.people[0].name, "Sample Holder 1");
  assert.equal(slides.slide_a.people[0].photo, "");
  // A sponsor sequence shows two name cards and no video card (a fake holder has no video).
  assert.deepEqual([slides.slide_d.__unit, slides.slide_d__2.__unit], ["name", "name"]);
});

test("SAMPLE-CORE a real holder keeps the real slide while an empty role next to it is filled", () => {
  const groups = [
    { role: role({ name: "Has Holder", slideMappings: [{ slideId: "slide_a", templateKey: "single_person" }] }), members: [real("Real", "Person")] },
    { role: role({ name: "Empty", slideMappings: [{ slideId: "slide_b", templateKey: "single_person" }] }), members: [] },
  ];
  const slides = run(applySamplePlaceholders(groups));
  assert.equal(slides.slide_a.people[0].name, "Real Person");
  assert.equal(slides.slide_b.people[0].name, "Sample Holder 1");
});

test("SAMPLE-FILE the sample filename prefix is recognised and a real deck name never matches", () => {
  assert.equal(SAMPLE_FILENAME_PREFIX, "Sample_");
  assert.equal(isSampleDeckFilename("Sample_BNI_Kronos_Meeting_2026-10-28_10-00-00.zip"), true);
  for (const name of ["BNI_Kronos_Meeting_2026-10-28_10-00-00.zip", "BNI_Meeting_2026-10-28_10-00-00.zip", "sample_BNI.zip", " Sample_BNI.zip", "", null, undefined, 42]) {
    assert.equal(isSampleDeckFilename(name), false, String(name));
  }
});

test("SAMPLE-FILE the helper module touches no database and no file system", () => {
  const source = readFileSync(new URL("../../src/lib/ppt/generators/sample-placeholders.mjs", import.meta.url), "utf8");
  const code = source.split("\n").filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*") && !line.trim().startsWith("/**")).join("\n");
  assert.doesNotMatch(code, /prisma|@\/lib|node:fs|fetch\(|\.create\(|\.update\(|\.upsert\(|\.delete\(|\.createMany\(|\.updateMany\(|\.deleteMany\(|\$transaction|\$executeRaw|\$queryRaw/);
  const imports = [...code.matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(imports, ["../designation-slide-count.mjs"]);
});
```
Count: **11 tests**. Run: `node --test tests/unit/sample-placeholders.test.mjs`. Red (helper file not created yet): the file fails to load (`ERR_MODULE_NOT_FOUND` for `sample-placeholders.mjs`), 0 tests run. Green: `tests 11`, `pass 11`, `fail 0`.

### 5b. `src/lib/ppt/generators/__tests__/designation-sample.test.ts` (vitest, node project)
This proves the "no roster data" claim at the Prisma boundary: every write method of every model, and every `$`-method of the client, records a write; the tests assert the list stays empty. It also runs the real `buildSlideData`.
```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  writes: [] as string[],
  designations: [] as unknown[],
  unassignedRoles: [] as unknown[],
}));
const WRITE_METHODS = new Set(["create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany"]);

vi.mock("@/lib/prisma", () => {
  const reads: Record<string, Record<string, () => unknown>> = {
    chapterDesignation: { findMany: async () => state.designations },
    roleDefinition: { findMany: async () => state.unassignedRoles },
    slideDefinition: { findMany: async () => [] },
    chapter: { findUnique: async () => ({ settings: {} }) },
  };
  const delegate = (model: string) => new Proxy({}, {
    get: (_target, method) => {
      if (typeof method !== "string") return undefined;
      if (WRITE_METHODS.has(method)) return async () => { state.writes.push(`${model}.${method}`); return null; };
      const read = reads[model]?.[method];
      if (!read) throw new Error(`Unexpected read ${model}.${method}`);
      return read;
    },
  });
  const prisma = new Proxy({}, {
    get: (_target, name) => {
      if (typeof name !== "string") return undefined;
      if (name.startsWith("$")) return async () => { state.writes.push(name); return null; };
      return delegate(name);
    },
  });
  return { prisma };
});

import { buildDesignationSlides } from "../designation";
import { isEmptyDesignationSlide } from "../designation-core.mjs";

const KEY = "slide_04_president_announcement_1";
const role = (over: Record<string, unknown> = {}) => ({
  id: "role-1", name: "President", slug: "president", allowMultiple: false, maxPerSlide: 8, maxSlidePages: null,
  displayMode: "ROLE_TITLE", fieldsUnderPhoto: null, isActive: true, displayOrder: 1,
  slideMappings: [{ slideId: KEY, templateKey: "sponsor_card", displayOrder: 1, displayMode: "COMPANY_INFO" }],
  ...over,
});
const member = (status: string) => ({
  id: "member-1", status, firstName: "Real", lastName: "Person", company: "Real Co", category: "Real Category", profile: null,
});
const designationOf = (status: string) => [{ roleDefinitionId: "role-1", roleDefinition: role(), member: member(status), title: null }];

beforeEach(() => {
  state.writes.length = 0;
  state.designations = [];
  state.unassignedRoles = [];
});

describe("DSAMPLE designation slides in sample mode", () => {
  it("DSAMPLE fills a mapped role that has no holder and writes nothing", async () => {
    state.unassignedRoles = [role()];
    const slides: Record<string, Record<string, unknown>> = {};
    const filled = await buildDesignationSlides(slides, "chapter-1", { samplePlaceholders: true });
    expect(slides[KEY]).toMatchObject({ name: "Sample Holder 1", subtitle: "President", photo: "" });
    expect(filled).toEqual(["President"]);
    expect(state.writes).toEqual([]);
  });

  it.each([undefined, { samplePlaceholders: false }])("DSAMPLE without sample mode (%j) the same role is still dropped", async (options) => {
    state.unassignedRoles = [role()];
    const slides: Record<string, Record<string, unknown>> = {};
    await buildDesignationSlides(slides, "chapter-1", options);
    expect(slides[KEY]).toBeUndefined();
    expect(isEmptyDesignationSlide(slides, KEY)).toBe(true);
    expect(state.writes).toEqual([]);
  });

  it("DSAMPLE a role with a real active holder keeps the real name", async () => {
    state.designations = designationOf("ACTIVE");
    const slides: Record<string, Record<string, unknown>> = {};
    await buildDesignationSlides(slides, "chapter-1", { samplePlaceholders: true });
    expect(slides[KEY]).toMatchObject({ name: "Real Person" });
    expect(JSON.stringify(slides)).not.toContain("Sample Holder");
    expect(state.writes).toEqual([]);
  });

  it("DSAMPLE a role whose only holder has left is filled, and the departed name never reaches the deck", async () => {
    state.designations = designationOf("INACTIVE");
    const slides: Record<string, Record<string, unknown>> = {};
    await buildDesignationSlides(slides, "chapter-1", { samplePlaceholders: true });
    expect(slides[KEY]).toMatchObject({ name: "Sample Holder 1" });
    expect(JSON.stringify(slides)).not.toContain("Real");
    expect(state.writes).toEqual([]);
  });

  it("DSAMPLE an inactive role stays empty", async () => {
    state.unassignedRoles = [role({ isActive: false })];
    const slides: Record<string, Record<string, unknown>> = {};
    await buildDesignationSlides(slides, "chapter-1", { samplePlaceholders: true });
    expect(slides[KEY]).toBeUndefined();
    expect(isEmptyDesignationSlide(slides, KEY)).toBe(true);
  });
});
```
New tests: DSAMPLE has 1 + 2 (the `it.each`) + 1 + 1 + 1 = **6 test cases**. Run: `npm run test:unit -- designation-sample`. Red (old code): the options argument is ignored, so `DSAMPLE fills a mapped role that has no holder and writes nothing` and `DSAMPLE a role whose only holder has left is filled...` fail (no fake holder); the other four cases (both `it.each` cases, the real-holder case and the inactive-role case) pass on the old code; record the real list. Green: 6 passed, 0 failed, 0 skipped.

### 5c. `src/lib/ppt/__tests__/build-chapter-generated-slides-sample.test.ts` (vitest, node project)
```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMembers: vi.fn(),
  buildDesignationSlides: vi.fn(),
  buildRulesBasedSlides: vi.fn(),
  buildDataDrivenSlides: vi.fn(),
  loadPublishedSeatingMembers: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findMany: mocks.findMembers },
    monthlyScore: { findMany: vi.fn().mockResolvedValue([]) },
    chapterAudioTrack: { findUnique: vi.fn().mockResolvedValue(null) },
    slideDefinition: { findUnique: vi.fn().mockResolvedValue(null) },
    rawActivityData: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
    },
    chapterDesignation: { findMany: vi.fn().mockResolvedValue([]) },
    chapter: { findUnique: vi.fn().mockResolvedValue(null) },
  },
}));
vi.mock("@/lib/ppt", () => ({
  buildDesignationSlides: mocks.buildDesignationSlides,
  buildRulesBasedSlides: mocks.buildRulesBasedSlides,
  buildDataDrivenSlides: mocks.buildDataDrivenSlides,
}));
vi.mock("@/lib/ppt/seating-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ppt/seating-members")>()),
  loadPublishedSeatingMembers: mocks.loadPublishedSeatingMembers,
}));

import { buildChapterGeneratedSlides } from "../build-chapter-generated-slides";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMembers.mockResolvedValue([]);
  mocks.loadPublishedSeatingMembers.mockResolvedValue(null);
  mocks.buildDesignationSlides.mockResolvedValue([]);
  mocks.buildRulesBasedSlides.mockResolvedValue([]);
  mocks.buildDataDrivenSlides.mockResolvedValue(undefined);
});

describe("BSAMPLE buildChapterGeneratedSlides sample option", () => {
  it("BSAMPLE asks the designation builder for placeholders when sample mode is on", async () => {
    const result = await buildChapterGeneratedSlides("chapter-a", {}, undefined, { samplePlaceholders: true });
    expect(mocks.buildDesignationSlides).toHaveBeenCalledTimes(1);
    expect(mocks.buildDesignationSlides).toHaveBeenCalledWith(result.slides, "chapter-a", { samplePlaceholders: true });
  });

  it.each([[undefined], [{}], [{ samplePlaceholders: false }]])("BSAMPLE keeps the exact two-argument call for options %j", async (options) => {
    await buildChapterGeneratedSlides("chapter-a", {}, undefined, options);
    expect(mocks.buildDesignationSlides.mock.calls[0]).toHaveLength(2);
  });
});
```
New test cases: 1 + 3 = **4**. Run: `npm run test:unit -- build-chapter-generated-slides-sample`. Red: the first case fails (old code never passes a third argument); the three `it.each` cases pass. Green: 4 passed.

### 5d. `src/app/api/ppt/auto-generate/__tests__/route-sample.test.ts` (vitest, node project)
This drives the **real** auto-generate route, the **real** status route and the **real** numbering code over a fake `Chapter.lastDeckNumbering` (the harness is copied from `route-numbering-readback.test.ts`). `stored` is that column.
```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { PptJobAdmission } from "@/lib/ppt/jobs/types";

const CHAPTER_ID = "chapter-numbering";
const JOB_ID = "11111111-1111-4111-8111-111111111111";
const SAMPLE_FILE = "Sample_BNI_Fixture_Meeting_2026-10-15_08-00-00.zip";
const mocks = vi.hoisted(() => ({
  definitions: vi.fn(), chapter: vi.fn(), transaction: vi.fn(),
  generatedSlides: vi.fn(), submit: vi.fn(), job: vi.fn(), sequence: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "fixture-admin" } }) }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: async () => ({ ok: true }),
}));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: async () => ({ ok: true, chapterId: "chapter-numbering" }),
  isValidPptJobId: () => true,
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  $transaction: mocks.transaction,
  chapter: { findUnique: mocks.chapter },
  slideDefinition: { count: async () => 3, findMany: mocks.definitions },
  roleSlideMapping: { findMany: async () => [] },
  chapterDesignation: { findMany: async () => [] },
  masterLayout: { findMany: async () => [] }, layoutAsset: { findMany: async () => [] },
  chapterTheme: { findUnique: async () => null },
  pptSequence: { findFirst: mocks.sequence }, bniFetchJob: { findMany: async () => [] },
} }));
vi.mock("@/lib/ppt/build-chapter-generated-slides", async importOriginal => ({
  ...(await importOriginal<typeof import("@/lib/ppt/build-chapter-generated-slides")>()),
  buildChapterGeneratedSlides: mocks.generatedSlides,
}));
vi.mock("@/lib/ppt/bundle", async importOriginal => ({
  ...(await importOriginal<typeof import("@/lib/ppt/bundle")>()),
  prepareExternalPptxPayload: () => ({}),
}));
vi.mock("@/lib/ppt/jobs/client", async importOriginal => ({
  ...(await importOriginal<typeof import("@/lib/ppt/jobs/client")>()),
  submitPptJob: mocks.submit, getPptJob: mocks.job,
}));

import { POST } from "../route";
import { GET as readJob } from "../../jobs/[jobId]/route";

function definition(slideKey: string, displayOrder: number) {
  return {
    id: `id-${slideKey}`, chapterId: CHAPTER_ID, slideKey, displayOrder,
    section: "Opening", templateKey: "title_only", label: slideKey,
    isEnabled: true, isArchived: false, isCustom: true, copyOfSlideId: null,
    slideType: "STATIC", config: {}, updatedBy: null,
    createdAt: new Date("2026-10-01T00:00:00Z"), updatedAt: new Date("2026-10-01T00:00:00Z"),
    masterLayoutId: null, appliedLayoutSnapshot: null,
  };
}
function admission(overrides: Partial<PptJobAdmission> = {}): PptJobAdmission {
  return {
    jobId: JOB_ID, chapterId: CHAPTER_ID, status: "QUEUED", phase: "queued",
    queuePosition: 1, slidesCount: null, slideKeys: [], filename: null,
    artifactSize: null, etag: null, createdAt: "2026-10-15T08:00:00.000Z",
    startedAt: null, completedAt: null, expiresAt: null, error: null,
    deduplicated: false, ...overrides,
  };
}
function ready(filename: string) {
  return admission({ status: "READY", phase: "ready", queuePosition: null,
    slidesCount: 2, slideKeys: ["a", "b"], filename,
    artifactSize: 123, etag: "fixture", completedAt: "2026-10-15T08:01:00.000Z",
    expiresAt: "2026-10-16T08:01:00.000Z" });
}
let stored: unknown;
function generate(body: Record<string, unknown> = {}) {
  return POST(new NextRequest("http://fixture/api/ppt/auto-generate", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chapterId: CHAPTER_ID, ...body }),
  }));
}
async function poll() {
  const response = await readJob(new Request(`http://fixture/api/ppt/jobs/${JOB_ID}?chapterId=${CHAPTER_ID}`), {
    params: Promise.resolve({ jobId: JOB_ID }),
  });
  expect(response.status).toBe(200);
}

beforeEach(() => {
  vi.clearAllMocks(); stored = null;
  mocks.definitions.mockImplementation(async () => [definition("a", 1), definition("b", 2)]);
  mocks.chapter.mockImplementation(async ({ select }: { select?: Record<string, unknown> }) =>
    select?.lastDeckNumbering ? { lastDeckNumbering: stored } : {
      id: CHAPTER_ID, name: "Fixture", slug: "fixture", meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata", slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30",
      isReferenceChapter: false,
    });
  mocks.transaction.mockImplementation(async callback => callback({
    $queryRaw: async () => [{ id: CHAPTER_ID }],
    chapter: {
      findUnique: async () => ({ lastDeckNumbering: stored }),
      update: async ({ data }: { data: { lastDeckNumbering: unknown } }) => {
        stored = JSON.parse(JSON.stringify(data.lastDeckNumbering));
        return data;
      },
    },
  }));
  // A fresh object per call: the route edits `slides` in place, and the fingerprint test makes two calls.
  mocks.generatedSlides.mockImplementation(async () => ({ slides: { a: { title: "A" }, b: { title: "B" } }, warnings: [] }));
  mocks.sequence.mockResolvedValue(null);
  mocks.submit.mockResolvedValue(admission());
  mocks.job.mockResolvedValue(ready("fixture.zip"));
});

describe("RSAMPLE sample decks through the real route, status route and numbering", () => {
  it("RSAMPLE a sample asks for placeholders, is named Sample_, and never touches numbering (POST then poll)", async () => {
    mocks.job.mockResolvedValue(ready(SAMPLE_FILE));
    expect((await generate({ sample: true })).status).toBe(202);
    const builderCall = mocks.generatedSlides.mock.calls[0];
    expect(builderCall[0]).toBe(CHAPTER_ID);
    expect(builderCall[1]).toMatchObject({ sample: true });
    expect(builderCall[3]).toEqual({ samplePlaceholders: true });
    const sent = mocks.submit.mock.calls[0][0];
    expect(sent.downloadFilename).toMatch(/^Sample_BNI_Fixture_Meeting_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.zip$/);
    expect(sent.payload).not.toHaveProperty("sampleDeck");
    expect(mocks.transaction).not.toHaveBeenCalled();
    await poll();
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(stored).toBeNull();
  });

  it("RSAMPLE a normal request keeps the three-argument builder call and still publishes numbering (control)", async () => {
    expect((await generate()).status).toBe(202);
    expect(mocks.generatedSlides.mock.calls[0]).toHaveLength(3);
    expect(mocks.submit.mock.calls[0][0].downloadFilename).toMatch(/^BNI_Fixture_Meeting_/);
    await poll();
    expect(mocks.transaction).toHaveBeenCalled();
    expect(stored).not.toBeNull();
  });

  it("RSAMPLE the poll alone cannot publish numbering for a sample job, but does for a normal job (new chapter, no numbering yet)", async () => {
    mocks.job.mockResolvedValue(ready(SAMPLE_FILE));
    await poll();
    expect(stored).toBeNull();
    mocks.job.mockResolvedValue(ready("BNI_Fixture_Meeting_2026-10-15_08-00-00.zip"));
    await poll();
    expect(stored).not.toBeNull();
  });

  it("RSAMPLE a sample and a normal request never share a fingerprint", async () => {
    await generate();
    await generate({ sample: true });
    const [normal, sample] = mocks.submit.mock.calls.map(([request]) => request.fingerprint);
    expect(normal).toMatch(/^[0-9a-f]{64}$/);
    expect(sample).toMatch(/^[0-9a-f]{64}$/);
    expect(sample).not.toBe(normal);
  });

  it.each(["yes", 1, null, {}])("RSAMPLE a non-boolean sample (%j) is a 400 before any work", async (value) => {
    expect((await generate({ sample: value })).status).toBe(400);
    expect(mocks.generatedSlides).not.toHaveBeenCalled();
    expect(mocks.submit).not.toHaveBeenCalled();
  });
});
```
New test cases: 1 + 1 + 1 + 1 + 4 = **8**. Run: `npm run test:unit -- route-sample`. Red (old code): `RSAMPLE a sample asks for placeholders, is named Sample_...` fails (no `Sample_` name, the builder gets three arguments, numbering is reserved), `RSAMPLE the poll alone cannot publish numbering...` fails on its sample half (`stored` is not null), `RSAMPLE a sample and a normal request never share a fingerprint` fails (equal fingerprints), and the four `it.each` cases fail (the schema is `passthrough`, so a non-boolean `sample` is accepted and the route answers 202); `RSAMPLE a normal request keeps the three-argument builder call...` passes on the old code. Green: 8 passed.

### 5e. Extend `src/hooks/usePptAutoGenerate.test.ts`
Append at the very end of the file (the file already imports `act`, `renderHook`, `afterEach`, `beforeEach`, `describe`, `expect`, `it`, `vi` and defines `readyAdmission()`; its `afterEach` restores mocks):
```ts
describe("HSAMPLE usePptAutoGenerate sample deck", () => {
  it("HSAMPLE sends sample only when true and keeps the sample pointer apart from the real pointer", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    const { result } = renderHook(() => usePptAutoGenerate());

    await act(() => result.current.generate({ meetingDate: "2026-05-13", chapterId: "chapter-7" }));
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).not.toHaveProperty("sample");

    await act(() => result.current.generate({ meetingDate: "2026-05-13", chapterId: "chapter-7", sample: true }));
    expect(JSON.parse(String(fetchSpy.mock.calls[1][1]?.body)).sample).toBe(true);

    const keys = setItem.mock.calls.map(([key]) => key);
    expect(keys.filter((key) => key === "ppt-generation:chapter-7:2026-05-13")).toHaveLength(1);
    expect(keys.filter((key) => key === "ppt-generation:chapter-7:2026-05-13:sample")).toHaveLength(1);
  });
});
```
New test: 1 (`HSAMPLE`). Run: `npm run test:unit -- usePptAutoGenerate`. Red: HSAMPLE fails; every existing test of the file passes. Green: record the real total; all pass, 0 skipped, and HSAMPLE is in the list.

### 5f. Extend `src/components/ppt/GenerateDeckPanel.test.tsx`
Append at the very end of the file (it already imports `fireEvent`, `render`, `screen`, `waitFor`, `within`, `vi` and defines `mocks`, `readyAdmission()` and a file-level `beforeEach` that clears `localStorage` and stubs the anchor click):
```tsx
describe("PSAMPLE GenerateDeckPanel sample deck", () => {
  const SAMPLE_BUTTON = "Sample Deck (Placeholder Names)";
  const readyFetch = () => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
    status: 202,
    headers: { "Content-Type": "application/json" },
  }));
  const postBodies = (spy: ReturnType<typeof readyFetch>) => spy.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init?.body)));

  it("PSAMPLE shows no sample button unless a page asks for it", () => {
    render(<GenerateDeckPanel />);
    expect(screen.queryByRole("button", { name: SAMPLE_BUTTON })).not.toBeInTheDocument();
    expect(screen.queryByTestId("sample-deck-help")).not.toBeInTheDocument();
  });

  it("PSAMPLE the sample button posts sample:true, offers the download and never calls business completion", async () => {
    const fetchSpy = readyFetch();
    const onGenerated = vi.fn();
    render(<GenerateDeckPanel showSampleDeck onGenerated={onGenerated} />);
    expect(screen.getByTestId("sample-deck-help")).toHaveTextContent("Fills Empty Roles With Fake Names. Roles With Holders Keep Their Real Names. Nothing Is Saved.");
    fireEvent.click(screen.getByRole("button", { name: SAMPLE_BUTTON }));
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    expect(postBodies(fetchSpy)).toHaveLength(1);
    expect(postBodies(fetchSpy)[0].sample).toBe(true);
    expect(onGenerated).not.toHaveBeenCalled();
  });

  it("PSAMPLE the normal button never sends sample, even when the sample button is shown", async () => {
    const fetchSpy = readyFetch();
    render(<GenerateDeckPanel showSampleDeck />);
    fireEvent.click(screen.getByRole("button", { name: /auto generate ppt/i }));
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    expect(postBodies(fetchSpy)[0]).not.toHaveProperty("sample");
  });

  it("PSAMPLE Try Again after a failed sample builds a sample again, never a real deck", async () => {
    let calls = 0;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(readyAdmission()), { status: 202 });
    });
    render(<GenerateDeckPanel showSampleDeck />);
    fireEvent.click(screen.getByRole("button", { name: SAMPLE_BUTTON }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByRole("link", { name: "Download Deck (ZIP)" })).toBeInTheDocument();
    expect(postBodies(fetchSpy).map((body) => body.sample)).toEqual([true, true]);
  });
});
```
New tests: **4** (`PSAMPLE`). Run: `npm run test:unit -- GenerateDeckPanel`. Red: `PSAMPLE the sample button posts sample:true...` and `PSAMPLE Try Again after a failed sample...` fail (no such button); `PSAMPLE shows no sample button unless a page asks for it` and `PSAMPLE the normal button never sends sample...` pass on the old code; every existing test of the file passes. Green: record the real total; all pass, 0 skipped.
A sample run never opens the Slips Audit dialog (section 4g(3) opens it only when the run is not a sample), so the failed sample's error alert and its Try Again button are in the panel itself, not in a dialog. PSAMPLE 4 therefore uses screen and not within(dialog), and needs no NODE_ENV stub. If this test fails for a reason that looks like its own setup, BLOCKED with the output; don't change the panel code to fit.

## 6. Commands
All in git-bash inside the worktree. Vitest 4.1.4 treats each word after `--` as a **case-insensitive substring of the test file path** (not a glob, not a test name). A word that matches nothing does not fail a command whose other words match, so always check the **file count** in the summary line, not just "0 failed". "No test files found" is a failure.

### 6a. Red receipts (BEFORE you create or edit any file of §4)
Create the six test files of §5 (§3 files 9-14) first. Then:
```bash
node --test tests/unit/sample-placeholders.test.mjs
npm run test:unit -- designation-sample build-chapter-generated-slides-sample route-sample usePptAutoGenerate GenerateDeckPanel
```
Expected on the unchanged code (copy both outputs into the card):
- node:test: the file fails to load (`ERR_MODULE_NOT_FOUND`), no test runs.
- vitest: `Test Files` shows 3 files that fail (`designation-sample`, `build-chapter-generated-slides-sample`, `route-sample`; the first two may fail to load or fail by test, record which) and the two extended files with only their new tests failing. The failing names must be exactly the ones listed in §5b to §5f as red; any other failing name means stop and report BLOCKED. Other files whose path contains `GenerateDeckPanel` or `usePptAutoGenerate` also run; they must pass. Don't commit the old code with the new tests; the commit has both together.

### 6b. Green (after §4)
```bash
node --test tests/unit/sample-placeholders.test.mjs
npm run test:unit -- designation-sample build-chapter-generated-slides-sample route-sample usePptAutoGenerate GenerateDeckPanel
```
Expected: node:test `tests 11`, `pass 11`, `fail 0`. Vitest: 0 failed, 0 skipped. Record the real totals. The new named tests must all be in the output: DSAMPLE (6 cases), BSAMPLE (4), RSAMPLE (8), HSAMPLE (1), PSAMPLE (4) = **23 new vitest cases**.

### 6c. Regression set (existing suites that load the changed files)
```bash
node --test tests/unit/designation-core.test.mjs tests/unit/designation-slide-count.test.mjs tests/unit/sponsor-sequence-per-slot-videos.test.mjs tests/unit/sample-placeholders.test.mjs
npm run test:unit -- route-numbering-readback route-deck-cutoff route-deck-type route-warnings route-chapter-theme build-chapter-generated-slides.test "[jobId]/__tests__/route" usePptGenerationJob l4-generator-contract
npm run test:unit -- slide-manager/__tests__
```
Expected: 0 failed in all three commands. Existing suites stay unchanged (don't edit them). Name any suite that skipped or was not collected; it gives no passing receipt (`describe.skip` suites count as not run). Run the third command on its own and paste its collected-file list ("No test files found" is a failure). The MR pipeline's `unit-tests` and node-test jobs run everything; their green result on the head SHA is the full regression proof.

### 6d. Gate (each must exit 0)
```bash
npm run lint
npx tsc --noEmit
npm run build
```
If `tsc` complains about the types of `applySamplePlaceholders` (it is a plain `.mjs` file with JSDoc types), compare with how `designation-core.mjs` is imported in `designation.ts`; don't add `any` and don't change the design. Report BLOCKED with the tsc output.

### 6e. Commit locally, then the mutation proofs
Make the one commit **now, before pushing** (message in §7). Then, for each mutation: make exactly the edit, run the command shown, check the result, then restore **only that file** with `git checkout -- <file>` and check `git status --short` prints nothing.

| # | File | Edit | Command | Must fail |
|---|---|---|---|---|
| M1 | `sample-placeholders.mjs` | in `isActiveHolder` return `Boolean(member)` | node:test | `SAMPLE-APPLY replaces departed-only holders...` (1 failed, 10 passed) |
| M2 | `sample-placeholders.mjs` | delete `role.isActive === false \|\| ` | node:test | `SAMPLE-APPLY skips inactive and unmapped roles` (1 failed, 10 passed) |
| M3 | `sample-placeholders.mjs` | delete the line `if (role.allowMultiple !== true) return 1;` | node:test | `SAMPLE-PURE holder counts follow the role and its templates` (1 failed) |
| M4 | `sample-placeholders.mjs` | add ``id: `sample-${index}`,`` to the holder object | node:test | `SAMPLE-PURE every placeholder is clearly fake...` (1 failed) |
| M5 | `sample-placeholders.mjs` | replace `Math.min(MAX_SAMPLE_HOLDERS, designationRolePageCapacity(templateKey, role.maxPerSlide))` by `MAX_SAMPLE_HOLDERS` | node:test | `SAMPLE-PURE holder counts follow the role and its templates` (1 failed) |
| M6 | `sample-placeholders.mjs` | delete the line `if ((group.members ?? []).some(isActiveHolder)) return group;` | node:test | `SAMPLE-APPLY leaves a role with a real active holder...` and `SAMPLE-CORE a real holder keeps the real slide...` (2 failed, 9 passed) |
| M7 | `auto-generate/route.ts` | change `const selection = sample ? null : await reserveDeckNumberingSelection` to `const selection = await reserveDeckNumberingSelection` | `npm run test:unit -- route-sample` | `RSAMPLE a sample asks for placeholders...` |
| M8 | `jobs/[jobId]/route.ts` | delete the line `!isSampleDeckFilename(job.filename)` and the `&&` before it | `npm run test:unit -- route-sample` | `RSAMPLE the poll alone cannot publish numbering...` |
| M9 | `auto-generate/route.ts` | delete `, ...(sample ? { sampleDeck: true } : {})` | `npm run test:unit -- route-sample` | `RSAMPLE a sample and a normal request never share a fingerprint` |
| M10 | `build-chapter-generated-slides.ts` | always call `buildDesignationSlides(slides, chapterId, { samplePlaceholders: Boolean(options?.samplePlaceholders) })` (one call, no if/else) | `npm run test:unit -- build-chapter-generated-slides` | the three `BSAMPLE keeps the exact two-argument call...` cases and the existing `builds every export fact from one chapter...` |
| M11 | `usePptAutoGenerate.ts` | use `storageKey(input.chapterId, input.meetingDate)` for every deck (drop the `:sample` key) | `npm run test:unit -- usePptAutoGenerate` | `HSAMPLE sends sample only when true...` |
| M12 | `GenerateDeckPanel.tsx` | both `onRetry={() => runGenerate(lastRunWasSampleRef.current)}` back to `onRetry={handleGenerate}` | `npm run test:unit -- GenerateDeckPanel` | `PSAMPLE Try Again after a failed sample...` |
| M13 | `GenerateDeckPanel.tsx` | `completeGeneration(result, epoch, true)` instead of `!sample` | `npm run test:unit -- GenerateDeckPanel` | `PSAMPLE the sample button posts sample:true...` |
| M14 | `designation.ts` | replace `finalGroups` by `groups` in the `buildDesignationSlidesCore(` call | `npm run test:unit -- designation-sample` | `DSAMPLE fills a mapped role...` and `DSAMPLE a role whose only holder has left...` |

M1 to M6 were run by us against the real `designation-core.mjs`; the results above are the real ones. M7 to M14 are derived by reading (we could not run vitest against this base): the named test must fail; **paste the real failing names and the summary line for each**. If a mutation fails other tests too, list them; if it fails nothing, that test is weaker than this pack says: stop and report BLOCKED with the output.

## 7. Commit, push, MR
- One commit: `feat(ppt): sample deck with placeholder role holders (nothing saved)` (add the trailer lines your tooling normally adds).
- `git push gitlab feat/sample-deck-placeholders`
- Open an MR to `next` with the same title. Description: the acceptance card (§8), then the merge-rules checklist (§8b), then this "Notes for reviewers" block, copied as is:
  ```
  Notes for reviewers
  - Sample mode fills only active roles that have slide links and no ACTIVE holder. Real holders are kept as they are, so a
    sample deck made on a chapter with real data still shows that real data; the button text says so.
  - Nothing is written: the generator path has no database write (Prisma write spies in DSAMPLE), and a sample deck skips the
    deck-numbering reserve/record/cache steps in the auto-generate route and the numbering write in the status route.
  - A sample job is recognised by its download file name (prefix Sample_; real names always start with BNI). The sample
    fingerprint also carries a marker that is not sent to the renderer.
  - The status route fence matters for a new chapter: with no numbering yet, the first poll would otherwise publish numbering.
  - No Python change: empty photos already render the grey "No Photo" box (ppt-service/theme.py).
  ```
- With glab, if you use it: `glab mr create --source-branch feat/sample-deck-placeholders --target-branch next --title "<the commit title>" --draft`, then `glab mr update <MR id> --ready --label status::ready-to-merge` once every card line 1-12 is complete.

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA**;
2. the acceptance card (§8), lines 1-12, is in the MR description with every line filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR **after** lines 1-12 are complete (card line 13 belongs to the review job after the merge);
4. the merge-rules checklist (§8b) is in the MR description with your lines ticked.

You don't need to ask anyone for a review or an approval. Our review job picks the MR up, reviews your exact head SHA and, if it passes our merge gate, merges it into `next` in the next window. If we need changes, we post them as MR comments tied to a card line; fix them and push. A new push means we review the new head again. **Do not merge, do not set auto-merge, do not rebase after review starts.** If `next` moves before review starts, remove the label, redo the §2 checks, rebase onto `gitlab/next`, repeat every receipt and gate, and push; after review starts, write `BLOCKED: target advanced` on the MR and wait for our instructions.

## 8. Acceptance card (copy into the MR description and fill in every line)
```
PACK D4 (sample deck with placeholder role holders) acceptance card
Branched from (gitlab/next SHA): ________
Head SHA: ________   Pipeline: #____ success on this head: yes/no
[ ] 1. Base check (pack §2): paste the output with FLOOR-OK, the empty `git diff --stat` and ANCHORS-OK
[ ] 2. `git diff --stat gitlab/next...HEAD` pasted: exactly the 14 files of pack §3 (5 new: files 1, 9, 10, 11, 12; 9 edited)
[ ] 3. Diffs of designation.ts, build-chapter-generated-slides.ts, auto-generate/route.ts, jobs/[jobId]/route.ts pasted; they equal packs §4b to §4e (additions and the listed replacements only)
[ ] 4. Diffs of usePptAutoGenerate.ts, GenerateDeckPanel.tsx and slide-manager/page.tsx pasted; they equal packs §4f to §4h (page.tsx: one changed line)
[ ] 5. Red receipts (pack §6a): both outputs on the old code, failing names match the pack
[ ] 6. Green (pack §6b): node:test `tests 11 / pass 11 / fail 0`; vitest 0 failed, 0 skipped, the 23 new case names listed
[ ] 7. Regression (pack §6c): all three commands 0 failed; the collected-file list of the third; any suite that did not run is named
[ ] 8. lint, tsc, build: exit 0 for each (paste the last line of each and its exit code)
[ ] 9. Mutation proofs M1-M14 (pack §6e): failing test names, summary lines, and the empty `git status --short` after each restore
[ ] 10. `git diff --stat gitlab/next...HEAD -- package.json package-lock.json` prints nothing; no file outside pack §3 changed; no `ppt-service/` file changed
[ ] 11. `git grep -n -E "prisma\.[a-zA-Z]+\.(create|update|upsert|delete|createMany|updateMany|deleteMany)" -- src/lib/ppt/generators/sample-placeholders.mjs src/lib/ppt/generators/designation.ts src/lib/ppt/build-chapter-generated-slides.ts` pasted: prints nothing
[ ] 12. The "Notes for reviewers" block (pack §7) is in this description
[ ] 13. (we do this) independent review on the head SHA; merge into next in the next window; the human steps H1-H3 below on a scratch chapter, only after we allow it
```
Complete card lines 1-12 before adding `status::ready-to-merge`. Review agents independently review the exact head, perform the merge gate, merge using a merge commit, and record deployment and human-check results separately. Khushi never merges.

### 8b. Merge-rules checklist (copy it under the card)
Our review agents (not Sasha) review and merge through these gates; the lines marked "(us)" are ours, not yours.
```
[ ] Pipeline green on head <sha>
[ ] (us) Review by another agent posted: <link>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-12 above
[ ] status::ready-to-merge label
[ ] Branch up to date with next (`git merge-base --is-ancestor gitlab/next HEAD` -> exit 0)
[ ] (us) Gate decision to merge <sha>
[ ] (us) Merged head SHA: ________; staging health shows that SHA before another merge.
```

## 9. What "done" means
All of these are true:
- the MR is open from `feat/sample-deck-placeholders` to `next`;
- its pipeline is green on the head SHA;
- card lines 1-12 are filled with pasted evidence and the checklist lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- no file outside §3 is changed.
Anything less is **not done** and not ready to merge; the review job marks it CHANGES NEEDED.

The owner's definition of done for the feature is: a deck generated for a scratch chapter that has no holders shows the role slides with clearly fake holders and writes no roster data. Your tests prove the second half and the content of the first half. The look in PowerPoint is a human step (below).

# Human steps (for the review team, not for Khushi)
These need staging and PowerPoint. **Only after we allow it.** Khushi does none of them and the MR does not wait on her for them. Whoever does a step writes the result (pass or fail, with the screenshot) on the MR. Use a scratch chapter that has no members and no holders; never Kronos. The slide-definitions read seeds an empty chapter, so confirm first that the chapter already has its slide rows; if not, record NOT VERIFIED and don't open the page.
- **H1 (a reviewer with a Super Admin or Chapter Admin login, staging, after the merge): the sample deck looks right.**
  1. Open Slide Manager of the scratch chapter. Note the numbers column of the slide list (screenshot).
  2. Click "Sample Deck (Placeholder Names)". Wait for "Download Deck (ZIP)". The file name starts with `Sample_BNI_`.
  3. Open the deck in PowerPoint. Pass: role slides (President, Sponsors, Announcements, Mentors and the others that are enabled for the chapter) are present; every name reads `Sample Holder <n>`; company `Sample Company` where a company is shown; the photo area is the grey "No Photo" box; no real person or company appears anywhere in the deck. Record the slide count and attach the slide sorter. Also record how the deck looks with no layout or theme (the layout-picker look was BLOCKED in D0 for lack of a scratch chapter; this is the same look, so note it, it is not a fail).
- **H2 (same reviewer): nothing was written.**
  1. Reload Slide Manager: the numbers column is exactly as in H1 step 1. Open Members and Assignments: still empty, same counts as before.
  2. Pass: all three unchanged. Paste before and after screenshots.
- **H3 (same reviewer): the normal button still works and the sample did not disturb it.**
  1. Click "Auto Generate PPT" on the same chapter. Pass: the file name starts with `BNI_` (not `Sample_`), the deck has no `Sample Holder` text, and after the page refreshes the numbers column fills in as it did before this change.
  2. Reload the page: the real deck's download link comes back (resume), the sample's does not. Paste a screenshot.
- **H4 (review job, after the merge): D5 note.** Tell the D5 writer the seam of §1 is merged, with the merge SHA.

## If you get stuck
- **A line number or a hunk does not match:** search for the quoted code text instead and carry on. The code text is the source of truth, not the line number.
- **Base moved (the §2 check does not print `FLOOR-OK`, or the `git diff --stat` prints anything):** don't adapt the code. Return `BLOCKED: pack D4 - base moved` in your task handoff with the printed output. No MR, no empty commit. We update the pack.
- **A test in the selected set fails with the pack's code in place, or a count differs:** don't edit the test, the code or the counts to make it pass. Put `BLOCKED` at the top of the MR description (open it as a draft) with the exact failing test name, its full output and what you tried, and keep diagnosing. BLOCKED is not done and never merges; don't add `status::ready-to-merge`.
- **A vitest file in §5b to §5f fails to load or fails for a reason that looks like the test's own setup (not the product code):** same as above: BLOCKED with the output. We could run the node:test file of §5a but could not run the vitest files against this base.
- **A mutation proof does not produce the failures listed:** BLOCKED with the output.
- **`tsc`, `lint` or `build` fails:** paste the full output as BLOCKED.
- **A test outside the new files fails in the MR pipeline:** paste the job output in the MR as BLOCKED; don't edit that test.
- Don't change the design (the fake names, the counts, the `Sample_` prefix, the flag name, the button text, where the button shows) to make a test pass.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Checked read-only against local `0e8fca44`, which equals the floor `1b3256ce` except seven bni-fetch and worker files (verified with a GitLab compare, GET only; none is cited here). Line numbers in `PACK-D3-D6-FACTS.md` were for `b50071e3`; every cite used here was re-read at `0e8fca44`.

1. **How the sample is triggered.** The plan names a "generator mode" and a UI entry but no screen. Chosen: a request flag plus one panel button, opt-in by a prop (`showSampleDeck`), switched on only in the Slide Manager. Reason: the Showrunner page (an LT member preparing a real meeting) should not offer it, and the pack has to be provable without staging. Cost: one line in `slide-manager/page.tsx`, which is a busy file (it is in the §2 anchor list; if another pack changes it first, the base check stops her).
2. **Numbering is not roster data, but it is written by a normal deck.** `auto-generate/route.ts` reserves, records and caches `Chapter.lastDeckNumbering`, and the status route caches it on a poll. The owner's wording is only "no Member/Designation/Assignment row". Chosen: a sample also never touches numbering, because sample slides (role slides a real deck would omit) would corrupt the numbers shown in the Slide Manager.
3. **The status-poll trap (from the facts file) needs a second fence.** Skipping the three calls in the auto-generate route is not enough: for a chapter with no numbering yet, `numbering.ts` lets a poll with a null token publish. Chosen option A of the facts file (marker in the job's download file name, one shared constant), not B (a contract field, touches `ppt-service` and `contractVersion`) and not C (reserve then reject, fragile). The prefix is `Sample_` rather than uppercase to keep Title Case; real names always start with `BNI`. Whether `werkzeug.secure_filename` keeps the prefix in the browser's download name is NOT VERIFIED (not run); it does not matter for the fence, which reads the stored file name from the job status, not the sanitized download name.
4. **A fingerprint marker was added** (`sampleDeck: true` inside the fingerprint input only). Without it a sample whose payload text equalled a real deck's (D5's demo chapter could do that) would share a cache key and the job store would return the other kind's job. The marker is not sent to the renderer.
5. **Fake-name convention.** The facts file proposed `Sample Member <n>`. Chosen `Sample Holder <n>`: "Member" can be confused with a roster member, "Holder" matches the owner's wording ("role holders"); the number is needed where several holders share a slide. All Title Case. Never a real name; no `id`, so nothing can look them up or write them (the exact-match rule is never exercised).
6. **Holder counts per role are a choice.** Rule: 1 unless the role allows several holders; then 2 for a sponsor sequence, `min(3, page capacity)` for multi_person/champions_auto, otherwise 1. Reasons: one page per slide (no overflow pages that a real deck at this size would not have), and a mixed role such as "Secretary / Treasurer" in the static catalog (one multi_person and one single_person mapping, `allowMultiple` false) gets one holder on both. For an `allowMultiple` role with both a single-person and a multi mapping, the single-person mapping repeats once per fake holder (as it does for real holders). The counts were computed from the static catalog `DEFAULT_ROLES` (34 roles, 44 links); the live default version in the database (D0 reported frozen Kronos V1, 67 roles) was not read, so its template mix is NOT VERIFIED. The rule works on whatever mappings a chapter has.
7. **Real holders are never altered, so a sample on a chapter with real data shows real names.** Refusing would block D5 (a demo chapter with a few fictional members plus a sample fill for the rest). Mitigation: the file name, the button label and the helper text say it. A reviewer who wants a hard refusal for chapters with members should say so; it is a small follow-up.
8. **Scope of "role slides".** Only DESIGNATION role slides are filled. Weekly presenter, referrals, birthdays, PALMS champions and stats have their own empty behaviour and are not touched. Image, video and education slides are still dropped when media is missing (`slide-asset-check.mjs`). The owner's "done" is about role slides; this is stated in §1.
9. **No fake photo.** The renderer's asset guard rejects existing files outside the upload roots, so a bundled silhouette would need an environment change in both environments. Empty photo renders the grey "No Photo" box (`ppt-service/theme.py`, existing pytest in `test_p11_rect_photos.py`); no Python change, so no pytest in this pack. A "Sample" watermark on the slide would be a Python change (a new payload flag) and is not in scope.
10. **Inactive roles.** The real generator does not look at `RoleDefinition.isActive` (it builds slides for any role with holders); sample mode does (inactive roles stay empty). Chosen so retired roles do not appear in a sales deck. Both behaviours are pinned by tests.
11. **Departed holders.** A role whose only holders have left is filled with fake holders; the departed member objects are not copied (tested: the departed name never reaches the slides). The real (non-sample) generator keeps dropping that role.
12. **Misleading 400 text.** A non-boolean `sample` returns the existing text "Invalid deckType" because the route returns that for any schema failure. Left unchanged: an existing test pins the text for deckType, and only a hand-made request can send a bad flag.
13. **Retry trap in the panel.** `PptGenerationProgress` calls `onRetry`; the old code wired it to `handleGenerate`, which would have turned a failed sample's "Try Again" into a real deck (and a real numbering write). Fixed with `lastRunWasSampleRef`, pinned by PSAMPLE 4 and mutation M12. The Slips Audit dialog is not opened for a sample.
14. **Resume pointer.** The sample keeps its own localStorage key (`...:sample`) so it never overwrites the real deck's pointer. Nobody resumes the sample key, so after a reload the sample link is gone and the pointer stays in the browser until storage is cleared. Harmless; not cleaned up.
15. **Staging layout look.** D0 could not look at the layout picker on a scratch chapter. A sample deck on a new chapter has no layout or theme (blank base). Not part of D4; H1 records how it looks.
16. **Tests not run by the writer.** The node:test file (§5a) and the six mutations M1-M6 were run for real against `designation-core.mjs` copied from the base (11 of 11 passed; each mutation failed exactly the named test). The vitest files (§5b to §5f) and the TypeScript edits were written from the existing tests' own harnesses and NOT run (the shared working tree is dirty and not ours). Their totals are therefore rules ("record the real number"), M7-M14 are derived, and the new case counts (6, 4, 8, 1, 4 = 23) were counted from the code in this file.
17. **Why not a PostgreSQL test.** The generator path has no database write at all; the Prisma-boundary write spies (DSAMPLE) and the numbering-column check (RSAMPLE) prove "no roster data, no numbering" more directly than a row count would, and keep the pack free of Docker. The staging row-count check is human step H2.
18. **Overlap.** No file of D3a's 19 (`src/lib/export/*`, `src/lib/designations/*`, `src/lib/roles/*`, Assignments page, `RoleDefaultsEditor.tsx`, their hooks and tests) is touched. D1, D2 and D6 may touch `slide-manager/page.tsx`; D4 runs before them in the lane order, and §2's anchor list stops her if that changes.
19. **Pre-existing, not touched:** `route-job-submission.test.ts` is `describe.skip` in the base (so it gives no coverage and isn't used here); unpinned versions already in `package.json` (for example `pdf-parse`, `xlsx`) conflict with the pinning rule and are left for a separate pin pass.
