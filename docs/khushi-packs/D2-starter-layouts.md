# Task pack D2: Starter layouts for every new chapter

For: Khushi. Written by the Kronos review session. Risk: Medium (it changes the chapter-creation transaction: every chapter created after the merge gets layouts linked to its slides; no schema, migration, permission or dependency change; no visible text is added; chapters that already exist are not touched). Merge: by our review job after its review.

Target: see 00-INDEX.md

Do everything below in order. Everything you need is in this file. If something here does not match what you see in the code, follow **"If you get stuck"** at the end; do not guess.

What this pack does, in plain words: at the floor a chapter created through the app (Admin, Add Chapter, or the public signup) gets its roles, role-to-slide links and 130 slide rows copied from the defaults version, but **none of its slides is linked to a layout**. Its layout library is empty and the layout picker in the Slide Manager has nothing to offer. This pack makes chapter creation also build the chapter's **starter layouts** (one managed layout per slide family, named `BNI — <name>`) and link every slide of the family to its layout, **inside the same creation transaction**. The layout-building code already exists in an older seeding path that never runs for a created chapter; this pack moves it into one function, calls that function from chapter creation, and fixes one number-comparison defect in it that a real database exposes. **Layouts only:** no theme, no chapter-wide layout choice, no role or slide-set decision.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup and base check | §2 |
| 2 | Write all the tests (three new files); run them on the unchanged code (red receipts) | §5, §6a, §6d |
| 3 | Make the code change (one new file, two edits) | §4 |
| 4 | Rerun: new tests green, regression set green, database suites green | §6b, §6c, §6d |
| 5 | lint, tsc, build; commit locally; mutation proofs; push; MR with the card | §6e, §6f, §7, §8 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json`.
  If you ever need to install, it is `npm ci`, never `npm install`.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` the way you do for
  your other worktrees. Don't run a separate install in the worktree. Remove the worktree after the MR merges.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- No SQL, no seed script and no data change against staging or production. No production logins. The only database this
  pack touches is a throwaway PostgreSQL container on your own machine (§6d), removed when you're done. Every database URL
  in this pack points at **your machine's** loopback (`127.0.0.1`), never at staging or production.
- Don't run the whole unit suite locally (host capacity rule). The MR pipeline's `unit-tests` job runs it.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts, never push to
  `main` or `next`.
- Never truncate data. This pack adds **no visible text** (no button, label or message); the layout names `BNI — <name>` come
  from the existing layout catalog and are not changed here.

## 1. Why, and what a new chapter gets

Facts, all re-read at the pack floor (§2); line numbers are for the floor plus pack D1:
- Chapter creation is `provisionInTransaction` in `src/lib/roles/chapter-provisioning.ts`: `createFreshChapter`, then
  `copyActiveRoleDefaults(tx, chapter.id)` (lines 211-212). `provisionChapterOnce` wraps it in
  `input.prisma.$transaction(...)` with no options (line 268). Both creation routes (`src/app/api/chapters/route.ts` and
  `src/app/api/public/signup/checkout/route.ts`) go through it.
- `copyActiveRoleDefaults` (`src/lib/roles/role-default-versions.ts`, lines 127-175) creates the 130 catalog `SlideDefinition`
  rows with **no layout field** (lines 155-158), plus the roles and role-to-slide links of the defaults version. Afterwards
  `masterLayoutId` and `appliedLayoutSnapshot` of every slide are empty, the chapter has no `MasterLayout` row,
  `Chapter.activeMasterLayoutId` is empty and `pptLayoutOption` is `CUSTOM` (the column default).
- The layout-building code exists: the first-time branch of `seedDefaultSlides` (`src/lib/seedRoleDefaults.ts`, lines 100-219;
  the layout part is lines 122-216). It cannot run for a created chapter: that branch needs a chapter with **zero** slide rows,
  and after the copy there are 130. Its planner `planManagedStarterLayouts` (`src/lib/ppt/managed-starter-layouts.ts`, lines
  16-62, no database access) picks for each slide a family (the role link's template key, else the slide's own, else
  `SLIDE_TEMPLATE_MAP`) and takes the first catalog entry of that family. Its layout name is `BNI — <entry name>`.
- A slide that carries a layout link (`masterLayoutId` plus a frozen copy of the layout in `appliedLayoutSnapshot`) renders with
  that layout; a slide without one keeps the baked look (`src/lib/ppt/chapter-layout-injection.ts`, lines 202-215).

| Situation | Before this pack | After this pack |
|---|---|---|
| A chapter is created through the app after the merge | 130 slides, none linked; no layouts; the Slide Manager's layout picker lists nothing (expected from the code, NOT VERIFIED on screen: the staging look was blocked); the Layouts page shows the empty-library "Start with a theme" gallery | The chapter has its starter layouts (names start with `BNI — `) and every slide whose family has one is linked to it; the picker lists them; the empty-library gallery is no longer shown |
| A chapter that was created before the merge | unchanged | **unchanged** (not repaired; see decision 3) |
| Creation fails (no defaults version, or any later step) | nothing is written | nothing is written; the layouts roll back with the chapter, the copy, the receipt and the notification |
| The same creation request is sent again | the first result is returned | the same; the layout step does not run again |
| A chapter-wide preset is chosen later in the PPT setup wizard | applies to every slide without a layout link | applies to the slides without a link; slides with a starter link keep their layout (decision 2) |

Counts, recomputed with the real planner on the floor plus pack D1 (informational: no test pins them, each test works from the chapter's own rows):
with the built-in role catalog (34 roles, 44 links) a new chapter gets **23** layouts and **122** of its 130 slides are linked (the
other 8 are slides whose family has no managed layout); with no role links at all it would be 21 layouts and 125 slides.

### Decisions this pack takes (the review checks that the code and tests follow them)
1. **Layouts only.** The step creates `MasterLayout` rows and links slides to them. It never creates a `ChapterTheme` or a
   theme preset, never sets `Chapter.activeMasterLayoutId` and never changes `pptLayoutOption`. The PostgreSQL test asserts
   all of that. The choice of a default theme belongs to the theme work (WP-07 and WP-15), not here.
2. **A starter link wins over a chapter-wide preset.** The preset a chapter admin picks in `/onboarding/ppt-setup`
   (`Chapter.pptLayoutOption`, written by `PATCH /api/chapters/:id/ppt-setup`) is only applied to slides **without** a
   per-slide link (`src/lib/ppt/layout-options.ts`, lines 8-12; `chapter-layout-injection.ts`, lines 202-215). So the starter
   links shadow a later preset where both apply. We measured where that is (with the real resolver, tests
   `SLAYOUT-HELPER ... preset ...` below): a preset renders only on slides of the three families `video`, `image_slide` and
   `title_only` (`src/lib/ppt/layout-compat.ts`, lines 46 and 67: the preset documents contain slots that every other family
   rejects, so for every other family a preset already does nothing at the floor). With the built-in catalog those three families are
   27 of the 122 linked slides (17 of them are switched on in the starter set). Those 27 keep their `BNI — ` layout when a chapter
   picks a preset. We accept that, because: the aim of this pack is per-slide links and a chapter-wide source cannot carry
   them; it is the behaviour of chapters seeded by the older path; no preset exists yet when a chapter is created, so a "link
   only when no preset" rule cannot be applied; the chapter stays in control (per slide, the layout picker's
   "Clear override (use chapter default)" button, `slide-manager/page.tsx` lines 1952-1970; a bulk route
   `POST .../slide-definitions/target-layout` also exists, whether a screen offers it was not checked); and the tests pin the
   resolver's behaviour, so any later change is a deliberate decision. **We do not change the wizard or the resolver.** The
   owner confirms this choice (Human steps, H2).
3. **Chapters that already exist are not repaired.** Staging's "QA Test" and every chapter created before the merge keep no
   layouts. The new function only touches unlinked, unarchived slides of the chapter it is given and never overwrites a
   layout, so it could be run per chapter later; no script or button for that is part of this pack.
4. **The empty-library gallery goes away for new chapters.** The Layouts page shows its "Start with a theme" gallery only
   when a chapter has zero layouts (`src/app/layouts/LayoutsEditor.tsx`, lines 526-531; `StarterThemeGallery.tsx`). A new chapter
   now starts with layouts, so it never sees that gallery. Accepted.
5. **One defect fixed on the way** (found by the PostgreSQL run, not by reading): the older code decides "this stored layout is the
   planned one" with strict equality. A real database hands stored numbers back with the last digit changed (the planned
   `0.18584070796460175` is stored as `0.1858407079646018`), so the family "Member identity group" never matched: its layout was
   created but **none of its slides was linked** (26 of the 122 in the catalog case, 32 of 125 without role links). The moved
   code compares numbers with a tolerance (`managedLayoutDocumentsMatch`); everything else must still match exactly. Mutation M4
   proves it, and the old seeding path gets the same fix because it now uses the same function.

### Seam for D6 (copy a template chapter's setup)
Pack D6 comes after this one and shares these files. What D6 may rely on, and what it must not change:
- File `src/lib/ppt/apply-managed-starter-layouts.ts` exports `applyManagedStarterLayouts(prisma, chapterId)`
  (`prisma` is a `Prisma.TransactionClient` or a `PrismaClient`; it returns `{ layouts, linkedSlides }`),
  `managedLayoutDocumentsMatch(a, b)` and the type `AppliedManagedStarterLayouts`.
- The function is **idempotent and local**: it reads and writes only the rows of the chapter it is given; it links only slides that
  are not archived and have neither a layout link nor an applied snapshot; it never edits or replaces an existing layout. So a
  template-copy step that links slides **before** it leaves those slides alone, and a second call changes nothing.
- There is exactly **one creation call site**: `provisionInTransaction` in `src/lib/roles/chapter-provisioning.ts`, the line
  `await applyManagedStarterLayouts(tx, chapter.id);` directly after `copyActiveRoleDefaults`. A D6 step that must replace the
  starter layouts for a chapter created from a template changes that one line (for example behind a condition); it does not edit
  the function. The second caller is `seedDefaultSlides`.
- The constant `PROVISIONING_TRANSACTION_TIMEOUT_MS` (same file) is the creation transaction's time limit; D6 runs inside the same
  transaction and raises it only with a test.
- The tests in `src/lib/roles/__tests__/chapter-provisioning-layouts.test.ts` (prefix `SLAYOUT-WIRE`) pin the order inside the
  transaction; D6 extends that file rather than adding a second wiring test. The receipt (`chapter-provisioning-contract.ts`) is a
  strict schema: do not add the layout counts to it.

Out of scope (do not add): a repair of existing chapters, a script or button to run the step later, a default theme or any
`ChapterTheme` row, a chapter-wide layout or preset choice at creation, a change to the PPT setup wizard, to the layout resolver or
to the layout catalog, a role or slide-set change, an audit-log row, any schema or migration change, any text on screen.

## 2. Branch and base

This pack comes **after pack D1 has merged**, because both packs touch the creation and defaults area. It is checked against
a **floor** commit and against D1's merge, not against one exact base, because `next` moves as other default-slides packs
merge: floor = `1b3256ce0d8094854913e7c574745ebf913ffa6f`. From the main checkout, in git-bash:
```bash
git fetch gitlab
FLOOR=1b3256ce0d8094854913e7c574745ebf913ffa6f
git merge-base --is-ancestor $FLOOR gitlab/next && echo FLOOR-OK
D1=$(git log --merges --first-parent -1 --format=%H --grep="^Merge branch 'feat/defaults-first-time-setup' into" gitlab/next)
test -n "$D1" && echo "D1-MERGE $D1"
git cat-file -e gitlab/next:src/lib/roles/catalog-default-source.ts \
  && git grep -q "export async function initializeRoleDefaultsFromCatalog" gitlab/next -- src/lib/roles/role-default-versions.ts \
  && echo D1-PRESENT
FILES="src/lib/seedRoleDefaults.ts src/lib/roles/chapter-provisioning.ts src/lib/roles/role-default-versions.ts \
  src/lib/roles/catalog-default-source.ts src/lib/roles/chapter-provisioning-contract.ts src/lib/chapter-access.ts \
  src/lib/billing/onboarding-attempt.ts src/lib/ppt-slides.ts src/lib/ppt/managed-starter-layouts.ts \
  src/lib/ppt/managed-layout-catalog.ts src/lib/ppt/chapter-layout-injection.ts src/lib/ppt/layout-compat.ts \
  src/lib/ppt/layout-options.ts src/lib/ppt/resolve-effective-layout.ts src/lib/__tests__/seedRoleDefaults.test.ts \
  src/lib/seedRoleDefaults.missing.test.ts src/lib/ppt/__tests__/managed-starter-layouts.test.ts \
  src/lib/ppt/__tests__/managed-starter-layouts.postgres.test.ts src/lib/ppt/__tests__/chapter-layout-injection.test.ts \
  src/lib/roles/__tests__/chapter-provisioning-contract.test.ts src/lib/roles/__tests__/chapter-provisioning.pg.test.ts \
  src/lib/roles/__tests__/role-default-versions.pg.test.ts src/app/api/chapters/__tests__/route.test.ts \
  src/app/api/chapters/__tests__/provisioning.pg.test.ts src/app/api/chapters/route.ts \
  src/app/api/public/signup/checkout/route.ts src/app/layouts/LayoutsEditor.tsx \
  src/app/layouts/components/StarterThemeGallery.tsx prisma/schema.prisma \
  prisma/migrations/20261003135000_add_versioned_role_defaults/migration.sql vitest.config.ts tsconfig.json package.json"
test -n "$D1" && test -z "$(git diff --stat $FLOOR ${D1}^1 -- $FILES)" && test -z "$(git diff --stat $D1 gitlab/next -- $FILES)" && echo ANCHORS-OK
```
- All four lines `FLOOR-OK`, `D1-MERGE <sha>`, `D1-PRESENT` and `ANCHORS-OK` must print. Paste the output in card line 1. The
  33 files in `FILES` are every existing file this pack edits (the first two) or reads its facts from or imports in its
  tests. `ANCHORS-OK` means: none of them changed between the floor and the commit just before D1 merged, and none changed after D1
  merged (D1's own changes are the difference between those two points). If D1 has not merged, `D1-MERGE` is missing: **stop** and take
  another pack. Anything else missing means the base moved: follow "If you get stuck".
- If all four print, create the branch from the **current** `gitlab/next`:
```bash
git worktree add -b feat/starter-layouts-new-chapters .worktrees/starter-layouts-new-chapters gitlab/next
cd .worktrees/starter-layouts-new-chapters
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
```
- Run every later command inside that worktree. Share the main checkout's `node_modules` as you do for your other worktrees;
  don't run `npm install`.
- Files that other default-slides packs edit (the Assignments page, `RoleDefaultsEditor.tsx`, the export and print files of D3,
  the generator and Slide Manager files of D4) are **not** in this pack and not in the list above, so those packs and this one
  can merge in either order.
- This MR is independent of the security work: it branches from `gitlab/next` and targets `next`.

## 3. Files you may change (only these 6)
| # | File | New/edit | What |
|---|---|---|---|
| 1 | `src/lib/ppt/apply-managed-starter-layouts.ts` | new | The one function that builds the starter layouts and links the slides (§4a). |
| 2 | `src/lib/seedRoleDefaults.ts` | edit | `seedDefaultSlides` calls the new function instead of holding the code (§4b). |
| 3 | `src/lib/roles/chapter-provisioning.ts` | edit | One import, one call, and an explicit time limit on the creation transaction (§4c). |
| 4 | `src/lib/ppt/__tests__/apply-managed-starter-layouts.test.ts` | new | Node tests of the function and of the preset behaviour (§5a). |
| 5 | `src/lib/roles/__tests__/chapter-provisioning-layouts.test.ts` | new | Node tests of the wiring inside the creation transaction (§5b). |
| 6 | `src/lib/roles/__tests__/chapter-provisioning-layouts.pg.test.ts` | new | Real PostgreSQL tests (§5c). |

Don't touch anything else. In particular: not `src/lib/__tests__/seedRoleDefaults.test.ts` (it must pass **unchanged**: that is
the proof that moving the code changed nothing else), not `role-default-versions.ts` or any role-defaults file, not
`chapter-provisioning-contract.ts` (the receipt schema is strict), not the planner or the layout catalog, not the layout resolver,
not the Prisma schema or migrations, not `vitest.config.ts`, `package.json` or `package-lock.json`, and not the existing pg tests.

## 4. The exact code

Create the new file exactly as shown (§4a) and apply the two diffs (§4b, §4c). To apply a diff, save it to a file and run
`git apply <file>`, or make the same edits by hand; each diff was checked with `git apply --check` against the floor's files, against
the floor plus pack D1, and against a checkout whose files have Windows line endings.

### 4a. New file `src/lib/ppt/apply-managed-starter-layouts.ts`
```ts
import { Prisma, type PrismaClient } from "@prisma/client";
import { planManagedStarterLayouts } from "./managed-starter-layouts";

// Works with both PrismaClient and transaction client
type PrismaTransactionClient = Prisma.TransactionClient | PrismaClient;

export interface AppliedManagedStarterLayouts {
  /** Planned layouts that exist in the chapter with exactly the planned document. */
  layouts: number;
  /** Slide rows this call linked to one of those layouts. */
  linkedSlides: number;
}

/**
 * Creates the chapter's managed starter layouts (one per slide family) and links every eligible slide to its layout.
 * "Eligible" means: not archived, no layout link yet and no applied snapshot yet. A slide that already has a link,
 * an archived slide, and a slide whose family has no managed layout are left exactly as they are.
 *
 * Each linked slide gets the layout id AND a frozen copy of the layout document (appliedLayoutSnapshot).
 * A layout of the same name that already exists with a different document is left alone and nothing is linked to it.
 * It touches only the rows of the given chapter, links only unlinked slides, and so a second call changes nothing.
 * It never sets Chapter.activeMasterLayoutId or Chapter.pptLayoutOption and never creates a theme.
 *
 * Callers: provisionInTransaction (a brand-new chapter, inside its creation transaction) and seedDefaultSlides.
 */
export async function applyManagedStarterLayouts(
  prisma: PrismaTransactionClient,
  chapterId: string,
): Promise<AppliedManagedStarterLayouts> {
  const slides = await prisma.slideDefinition.findMany({
    where: { chapterId },
    select: {
      id: true,
      slideKey: true,
      templateKey: true,
      masterLayoutId: true,
      appliedLayoutSnapshot: true,
      isArchived: true,
    },
  });

  const roleMappings = await prisma.roleSlideMapping.findMany({
    where: { chapterId },
    select: {
      slideId: true,
      templateKey: true,
    },
  });

  const planned = planManagedStarterLayouts({
    slides,
    roleMappings,
  });

  let layouts = 0;
  let linkedSlides = 0;

  if (planned.length > 0) {
    await prisma.masterLayout.createMany({
      data: planned.map((plan) => ({
        chapterId,
        name: plan.name,
        document: plan.document as unknown as Prisma.InputJsonValue,
        schemaVersion: 1,
      })),
      skipDuplicates: true,
    });

    const fetchedLayouts = await prisma.masterLayout.findMany({
      where: {
        chapterId,
        name: { in: planned.map((p) => p.name) },
        isArchived: false,
      },
      select: {
        id: true,
        chapterId: true,
        name: true,
        document: true,
        isArchived: true,
      },
    });

    for (const plan of planned) {
      const matchingLayout = fetchedLayouts.find((l) => l.name === plan.name);
      if (!matchingLayout) {
        continue;
      }

      if (!managedLayoutDocumentsMatch(matchingLayout.document, plan.document)) {
        // Name collision or modified existing document must remain untouched/unlinked.
        continue;
      }
      layouts += 1;

      const eligibleSlideKeys = [
        ...new Set(
          slides
            .filter(
              (s) =>
                plan.slideKeys.includes(s.slideKey) &&
                !s.isArchived &&
                s.masterLayoutId === null &&
                s.appliedLayoutSnapshot === null,
            )
            .map((s) => s.slideKey),
        ),
      ];

      if (eligibleSlideKeys.length === 0) {
        continue;
      }

      const updated = await prisma.slideDefinition.updateMany({
        where: {
          chapterId,
          slideKey: { in: eligibleSlideKeys },
          masterLayoutId: null,
          appliedLayoutSnapshot: { equals: Prisma.DbNull },
          isArchived: false,
        },
        data: {
          masterLayoutId: matchingLayout.id,
          appliedLayoutSnapshot: plan.document as unknown as Prisma.InputJsonValue,
        },
      });
      linkedSlides += updated.count;
    }
  }

  return { layouts, linkedSlides };
}

// Layout geometry is stored as JSON numbers. The database hands a stored number back with its last digit changed
// (found by a real run: 0.18584070796460175 is stored and read back as 0.1858407079646018), so numbers are compared
// with a tolerance far below anything a person could draw; every other value must match exactly.
const NUMBER_TOLERANCE = 1e-9;

/** True when the stored layout document is the planned one (same keys, same values, numbers within NUMBER_TOLERANCE). */
export function managedLayoutDocumentsMatch(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) <= NUMBER_TOLERANCE * Math.max(1, Math.abs(a), Math.abs(b));
  }
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!managedLayoutDocumentsMatch(a[i], b[i])) return false;
    }
    return true;
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
    if (!managedLayoutDocumentsMatch(objA[key], objB[key])) return false;
  }
  return true;
}
```
- The body is the code of the first-time branch of `seedDefaultSlides` (lines 122-216 at the floor) moved as it is: the same reads
  (with the same `select`), the same planner call, the same `createMany` with `skipDuplicates`, the same eligibility rule
  (not archived, no link, no snapshot) and the same `updateMany` filters. Only three things are new: the function returns
  `{ layouts, linkedSlides }`; the "same document" check is the exported `managedLayoutDocumentsMatch` (numbers within a tolerance
  of one billionth, everything else exact; decision 5); the function has its own name and doc comment.
- It writes `Prisma.DbNull` through the same filter as before (`appliedLayoutSnapshot: { equals: Prisma.DbNull }`), so the
  database itself guards "unlinked" on every update.

### 4b. Edit `src/lib/seedRoleDefaults.ts`
```diff
diff --git a/src/lib/seedRoleDefaults.ts b/src/lib/seedRoleDefaults.ts
index 8bc7c14..c99eb05 100644
--- a/src/lib/seedRoleDefaults.ts
+++ b/src/lib/seedRoleDefaults.ts
@@ -3,7 +3,7 @@ import { SLIDE_CATALOG, DEFAULT_STARTER_SLIDE_KEYS } from "./ppt-slides";
 // Pure-data role definitions live in role-defaults.mjs so they can be
 // imported by `node --test` unit tests without dragging in @prisma/client.
 import { DEFAULT_ROLES as DEFAULT_ROLES_DATA, missingDefaultRoles } from "./role-defaults";
-import { planManagedStarterLayouts } from "./ppt/managed-starter-layouts";
+import { applyManagedStarterLayouts } from "./ppt/apply-managed-starter-layouts";
 
 type DisplayMode = "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME";
 
@@ -119,101 +119,8 @@ export async function seedDefaultSlides(prisma: PrismaTransactionClient, chapter
       skipDuplicates: true,
     });
 
-    const slides = await prisma.slideDefinition.findMany({
-      where: { chapterId },
-      select: {
-        id: true,
-        slideKey: true,
-        templateKey: true,
-        masterLayoutId: true,
-        appliedLayoutSnapshot: true,
-        isArchived: true,
-      },
-    });
-
-    const roleMappings = await prisma.roleSlideMapping.findMany({
-      where: { chapterId },
-      select: {
-        slideId: true,
-        templateKey: true,
-      },
-    });
-
-    const planned = planManagedStarterLayouts({
-      slides,
-      roleMappings,
-    });
-
-    if (planned.length > 0) {
-      await prisma.masterLayout.createMany({
-        data: planned.map((plan) => ({
-          chapterId,
-          name: plan.name,
-          document: plan.document as unknown as Prisma.InputJsonValue,
-          schemaVersion: 1,
-        })),
-        skipDuplicates: true,
-      });
-
-      const fetchedLayouts = await prisma.masterLayout.findMany({
-        where: {
-          chapterId,
-          name: { in: planned.map((p) => p.name) },
-          isArchived: false,
-        },
-        select: {
-          id: true,
-          chapterId: true,
-          name: true,
-          document: true,
-          isArchived: true,
-        },
-      });
-
-      for (const plan of planned) {
-        const matchingLayout = fetchedLayouts.find((l) => l.name === plan.name);
-        if (!matchingLayout) {
-          continue;
-        }
-
-        if (!isJsonEqual(matchingLayout.document, plan.document)) {
-          // Name collision or modified existing document must remain untouched/unlinked.
-          continue;
-        }
-
-        const eligibleSlideKeys = [
-          ...new Set(
-            slides
-              .filter(
-                (s) =>
-                  plan.slideKeys.includes(s.slideKey) &&
-                  !s.isArchived &&
-                  s.masterLayoutId === null &&
-                  s.appliedLayoutSnapshot === null,
-              )
-              .map((s) => s.slideKey),
-          ),
-        ];
-
-        if (eligibleSlideKeys.length === 0) {
-          continue;
-        }
-
-        await prisma.slideDefinition.updateMany({
-          where: {
-            chapterId,
-            slideKey: { in: eligibleSlideKeys },
-            masterLayoutId: null,
-            appliedLayoutSnapshot: { equals: Prisma.DbNull },
-            isArchived: false,
-          },
-          data: {
-            masterLayoutId: matchingLayout.id,
-            appliedLayoutSnapshot: plan.document as unknown as Prisma.InputJsonValue,
-          },
-        });
-      }
-    }
+    // Link every eligible slide to its managed starter layout (the same step a brand-new chapter gets at creation).
+    await applyManagedStarterLayouts(prisma, chapterId);
 
     return;
   }
@@ -263,26 +170,3 @@ export async function seedDefaultSlides(prisma: PrismaTransactionClient, chapter
 function defaultEnabledForNewSlide(templateKey: string): boolean {
   return templateKey !== "video" && templateKey !== "traffic_lights" && templateKey !== "blank";
 }
-
-function isJsonEqual(a: unknown, b: unknown): boolean {
-  if (a === b) return true;
-  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
-  if (Array.isArray(a) !== Array.isArray(b)) return false;
-  if (Array.isArray(a) && Array.isArray(b)) {
-    if (a.length !== b.length) return false;
-    for (let i = 0; i < a.length; i++) {
-      if (!isJsonEqual(a[i], b[i])) return false;
-    }
-    return true;
-  }
-  const objA = a as Record<string, unknown>;
-  const objB = b as Record<string, unknown>;
-  const keysA = Object.keys(objA);
-  const keysB = Object.keys(objB);
-  if (keysA.length !== keysB.length) return false;
-  for (const key of keysA) {
-    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
-    if (!isJsonEqual(objA[key], objB[key])) return false;
-  }
-  return true;
-}
```
Rules the review checks: `seedDefaultSlides` keeps the same first call, `createMany` of the slides and the same `return;`; between them
it now has one call, in the same position where the moved code was; `isJsonEqual` is gone from this file (it lives on as
`managedLayoutDocumentsMatch`); the "sync" branch below the `return;` is untouched.

### 4c. Edit `src/lib/roles/chapter-provisioning.ts`
```diff
diff --git a/src/lib/roles/chapter-provisioning.ts b/src/lib/roles/chapter-provisioning.ts
index c6309d8..71d6206 100644
--- a/src/lib/roles/chapter-provisioning.ts
+++ b/src/lib/roles/chapter-provisioning.ts
@@ -1,6 +1,7 @@
 import { createHash } from "node:crypto";
 import { Prisma, PrismaClient } from "@prisma/client";
 import { reserveChapterSlugForCreate } from "@/lib/chapter-access";
+import { applyManagedStarterLayouts } from "@/lib/ppt/apply-managed-starter-layouts";
 import { memberBandUpperBound } from "@/lib/validations/member-bands";
 import {
   bindOnboardingAttemptRequest,
@@ -22,6 +23,9 @@ import { copyActiveRoleDefaults } from "./role-default-versions";
 
 export const CHAPTER_PROVISIONING_NOTIFICATION_TEMPLATE = "CHAPTER_PROVISIONED_SETUP" as const;
 const DELIVERY_KEY_VERSION = "B20_CHAPTER_PROVISIONING_NOTIFICATION_V1" as const;
+// Creation copies the role defaults and the starter layouts in one transaction; Prisma's default limit is shorter.
+// Same value the role-default transactions use (role-default-versions.ts).
+const PROVISIONING_TRANSACTION_TIMEOUT_MS = 20_000;
 
 type ProvisioningTransaction = Prisma.TransactionClient;
 type VerifiedAuthority = Readonly<{
@@ -210,6 +214,9 @@ async function provisionInTransaction(
 
   const chapter = await createFreshChapter(tx, input.command, input.now);
   const copied = await copyActiveRoleDefaults(tx, chapter.id);
+  // Starter layouts: link the copied slides to their managed layouts inside this same transaction, so a failure here
+  // (or in any later step) rolls back the chapter, the copy, the receipt and the notification together.
+  await applyManagedStarterLayouts(tx, chapter.id);
   let recipientUserId = verified.recipientUserId;
   let pendingOnboardingId: string | undefined;
   if (input.authority.kind === "ONBOARDING_ATTEMPT") {
@@ -270,7 +277,7 @@ export async function provisionChapterOnce(input: Readonly<{
         authority: input.authority,
         initializer: input.initializer,
         now,
-      }));
+      }), { timeout: PROVISIONING_TRANSACTION_TIMEOUT_MS });
     } catch (error) {
       if (!isChapterSlugCollision(error) || attempt === 2) {
         if (isChapterSlugCollision(error)) throw new ChapterProvisioningError("Could not reserve a unique chapter slug. Retry the request.", 409);
```
Rules the review checks: the call sits directly after `copyActiveRoleDefaults` and **before** the onboarding initializer and the receipt, in
the same transaction, with the transaction client `tx`; nothing is added to the result or to the receipt; the import is added next to
the other `@/lib/...` import near the top, not next to `./role-default-versions`; the only other change is the time limit on the
`$transaction` call (decision: the copy plus the layout step issue more statements than the copy alone, and the role-default
transactions already set an explicit limit).

## 5. The exact tests

Every test name starts with a fixed prefix (`SLAYOUT-HELPER`, `SLAYOUT-WIRE`, `SLAYOUT-PG`). Create the three files exactly as shown
**before** you write any code of §4 (the red receipts need that).

| File | Project | Tests | Selected by | Old code (red) | New code (green) |
|---|---|---|---|---|---|
| §5a `apply-managed-starter-layouts.test.ts` | node | 40 | `npm run test:unit -- apply-managed-starter-layouts` | the file cannot load (`Cannot find module '../apply-managed-starter-layouts'`) | 40 pass |
| §5b `chapter-provisioning-layouts.test.ts` | node | 5 | `npm run test:unit -- chapter-provisioning-layouts.test` | 3 fail, 2 pass | 5 pass |
| §5c `chapter-provisioning-layouts.pg.test.ts` | db | 7 | `npx vitest run --project db chapter-provisioning-layouts.pg` (with its environment variable, §6d) | 6 fail, 1 passes | 7 pass |

### 5a. New file `src/lib/ppt/__tests__/apply-managed-starter-layouts.test.ts` (node project, 40 tests; runs in CI)
```ts
// @vitest-environment node
import { describe, expect, it } from "vitest";
import { SLIDE_CATALOG } from "../../ppt-slides";
import { applyManagedStarterLayouts, managedLayoutDocumentsMatch } from "../apply-managed-starter-layouts";
import { resolveChapterSlideLayouts } from "../chapter-layout-injection";
import { createManagedLayoutDocument } from "../managed-layout-catalog";
import { planManagedStarterLayouts } from "../managed-starter-layouts";

const CHAPTER = "00000000-0000-4000-8000-0000000000a1";
const OTHER = "00000000-0000-4000-8000-0000000000b2";

type SlideRow = {
  id: string; chapterId: string; slideKey: string; templateKey: string;
  masterLayoutId: string | null; appliedLayoutSnapshot: unknown; isArchived: boolean;
};
type MappingRow = { chapterId: string; slideId: string; templateKey: string | null };
type LayoutRow = { id: string; chapterId: string; name: string; document: unknown; schemaVersion: number; isArchived: boolean };

const catalogRows = (chapterId: string): SlideRow[] => SLIDE_CATALOG.map((slide, index) => ({
  id: `${chapterId}-slide-${index + 1}`, chapterId, slideKey: slide.id, templateKey: slide.templateKey ?? "",
  masterLayoutId: null, appliedLayoutSnapshot: null, isArchived: false,
}));

type Where = { chapterId: string; slideKey?: { in: string[] }; name?: { in: string[] }; masterLayoutId?: null; isArchived?: boolean };
type LayoutData = { chapterId: string; name: string; document: unknown; schemaVersion: number };

// A small in-memory stand-in for the four Prisma delegates the step uses, so the tests can look at the END state.
function fakeDatabase(input: { slides?: SlideRow[]; mappings?: MappingRow[]; layouts?: LayoutRow[] } = {}) {
  const slides = input.slides ?? [...catalogRows(CHAPTER), ...catalogRows(OTHER)];
  const mappings = input.mappings ?? [];
  const layouts = [...(input.layouts ?? [])];
  const calls = {
    slideFind: [] as { where: Where }[], mappingFind: [] as unknown[], layoutCreate: [] as { data: LayoutData[]; skipDuplicates: boolean }[],
    layoutFind: [] as { where: Where }[], slideUpdate: [] as { where: Where; data: { masterLayoutId: string; appliedLayoutSnapshot: unknown } }[],
  };
  let next = 0;
  const prisma = {
    slideDefinition: {
      findMany: async (args: { where: Where }) => {
        calls.slideFind.push(args);
        return slides.filter((row) => row.chapterId === args.where.chapterId).map(({ id, slideKey, templateKey, masterLayoutId, appliedLayoutSnapshot, isArchived }) => (
          { id, slideKey, templateKey, masterLayoutId, appliedLayoutSnapshot, isArchived }));
      },
      updateMany: async (args: { where: Where; data: { masterLayoutId: string; appliedLayoutSnapshot: unknown } }) => {
        calls.slideUpdate.push(args);
        let count = 0;
        for (const row of slides) {
          if (row.chapterId === args.where.chapterId && args.where.slideKey?.in.includes(row.slideKey) && row.masterLayoutId === null
            && row.appliedLayoutSnapshot === null && row.isArchived === args.where.isArchived) {
            row.masterLayoutId = args.data.masterLayoutId; row.appliedLayoutSnapshot = args.data.appliedLayoutSnapshot; count += 1;
          }
        }
        return { count };
      },
    },
    roleSlideMapping: {
      findMany: async (args: { where: Where }) => {
        calls.mappingFind.push(args);
        return mappings.filter((row) => row.chapterId === args.where.chapterId).map(({ slideId, templateKey }) => ({ slideId, templateKey }));
      },
    },
    masterLayout: {
      createMany: async (args: { data: LayoutData[]; skipDuplicates: boolean }) => {
        calls.layoutCreate.push(args);
        let count = 0;
        for (const row of args.data) {
          if (layouts.some((layout) => layout.chapterId === row.chapterId && layout.name === row.name)) continue;
          next += 1; layouts.push({ id: `layout-${next}`, ...row, isArchived: false }); count += 1;
        }
        return { count };
      },
      findMany: async (args: { where: Where }) => {
        calls.layoutFind.push(args);
        return layouts.filter((layout) => layout.chapterId === args.where.chapterId && args.where.name?.in.includes(layout.name) && layout.isArchived === args.where.isArchived);
      },
    },
  } as unknown as Parameters<typeof applyManagedStarterLayouts>[0];
  return { prisma, slides, layouts, calls };
}

const nudge = (value: unknown, factor: number): unknown => {
  if (typeof value === "number") return value + value * factor;
  if (Array.isArray(value)) return value.map((item) => nudge(item, factor));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, nudge(item, factor)]));
  return value;
};

describe("SLAYOUT-HELPER applyManagedStarterLayouts on a chapter's own rows", () => {
  it("SLAYOUT-HELPER creates one layout per slide family and links every slide of the family, with a frozen copy of the layout", async () => {
    const db = fakeDatabase();
    const planned = planManagedStarterLayouts({ slides: db.slides.filter((row) => row.chapterId === CHAPTER), roleMappings: [] });
    const linkedKeys = new Set(planned.flatMap((plan) => plan.slideKeys));
    expect(planned.length).toBeGreaterThan(0);

    const result = await applyManagedStarterLayouts(db.prisma, CHAPTER);

    expect(result).toEqual({ layouts: planned.length, linkedSlides: linkedKeys.size });
    const own = db.layouts.filter((layout) => layout.chapterId === CHAPTER);
    expect(own.map((layout) => layout.name).sort()).toEqual(planned.map((plan) => plan.name).sort());
    expect(own.every((layout) => layout.name.startsWith("BNI — ") && layout.schemaVersion === 1)).toBe(true);
    for (const plan of planned) {
      const layout = own.find((candidate) => candidate.name === plan.name)!;
      for (const slideKey of plan.slideKeys) {
        const row = db.slides.find((candidate) => candidate.chapterId === CHAPTER && candidate.slideKey === slideKey)!;
        expect(row.masterLayoutId, slideKey).toBe(layout.id);
        expect(row.appliedLayoutSnapshot, slideKey).toEqual(plan.document);
      }
    }
    // Slides whose family has no managed layout stay exactly as they were.
    const unlinked = db.slides.filter((row) => row.chapterId === CHAPTER && !linkedKeys.has(row.slideKey));
    expect(unlinked.length).toBeGreaterThan(0);
    expect(unlinked.every((row) => row.masterLayoutId === null && row.appliedLayoutSnapshot === null)).toBe(true);
  });

  it("SLAYOUT-HELPER touches only the given chapter: every read and write is scoped, and another chapter's rows do not change", async () => {
    const db = fakeDatabase();
    const otherBefore = JSON.stringify(db.slides.filter((row) => row.chapterId === OTHER));
    await applyManagedStarterLayouts(db.prisma, CHAPTER);
    expect(db.calls.slideFind.map((call) => call.where)).toEqual([{ chapterId: CHAPTER }]);
    expect(db.calls.mappingFind).toEqual([{ where: { chapterId: CHAPTER }, select: { slideId: true, templateKey: true } }]);
    expect(db.calls.layoutCreate).toHaveLength(1);
    expect(db.calls.layoutCreate[0].skipDuplicates).toBe(true);
    expect(db.calls.layoutCreate[0].data.every((row) => row.chapterId === CHAPTER)).toBe(true);
    expect(db.calls.layoutFind[0].where).toMatchObject({ chapterId: CHAPTER, isArchived: false });
    expect(db.calls.slideUpdate.length).toBeGreaterThan(0);
    expect(db.calls.slideUpdate.every((call) => call.where.chapterId === CHAPTER && call.where.masterLayoutId === null && call.where.isArchived === false)).toBe(true);
    expect(JSON.stringify(db.slides.filter((row) => row.chapterId === OTHER))).toBe(otherBefore);
    expect(db.layouts.some((layout) => layout.chapterId === OTHER)).toBe(false);
  });

  it("SLAYOUT-HELPER uses the chapter's own role mappings to pick the family", async () => {
    const db = fakeDatabase({ slides: catalogRows(CHAPTER), mappings: [
      { chapterId: CHAPTER, slideId: "slide_04_president_announcement_1", templateKey: "multi_person" },
      { chapterId: OTHER, slideId: "slide_04_president_announcement_1", templateKey: "single_person" },
    ] });
    await applyManagedStarterLayouts(db.prisma, CHAPTER);
    const president = db.slides.find((row) => row.slideKey === "slide_04_president_announcement_1")!;
    expect((president.appliedLayoutSnapshot as { templateKey?: string }).templateKey).toBe("multi_person");
  });

  it("SLAYOUT-HELPER works when the chapter has no role mappings at all", async () => {
    const db = fakeDatabase({ slides: catalogRows(CHAPTER) });
    const planned = planManagedStarterLayouts({ slides: db.slides, roleMappings: [] });
    const result = await applyManagedStarterLayouts(db.prisma, CHAPTER);
    expect(planned.length).toBeGreaterThan(0);
    expect(result).toEqual({ layouts: planned.length, linkedSlides: new Set(planned.flatMap((plan) => plan.slideKeys)).size });
    expect(result.linkedSlides).toBeGreaterThan(0);
  });

  it("SLAYOUT-HELPER a second call changes nothing and reports no new link", async () => {
    const db = fakeDatabase({ slides: catalogRows(CHAPTER) });
    const first = await applyManagedStarterLayouts(db.prisma, CHAPTER);
    const slidesAfterFirst = JSON.stringify(db.slides);
    const layoutsAfterFirst = JSON.stringify(db.layouts);
    const updatesAfterFirst = db.calls.slideUpdate.length;
    const second = await applyManagedStarterLayouts(db.prisma, CHAPTER);
    expect(second).toEqual({ layouts: first.layouts, linkedSlides: 0 });
    expect(JSON.stringify(db.slides)).toBe(slidesAfterFirst);
    expect(JSON.stringify(db.layouts)).toBe(layoutsAfterFirst);
    expect(db.calls.slideUpdate).toHaveLength(updatesAfterFirst);
  });

  it("SLAYOUT-HELPER leaves a slide that already has a link, a slide that has a snapshot, and an archived slide alone", async () => {
    const rows = catalogRows(CHAPTER);
    const byKey = (key: string) => rows.find((row) => row.slideKey === key)!;
    byKey("slide_01_welcome").masterLayoutId = "chosen-by-the-chapter";
    byKey("slide_02_national_anthem").appliedLayoutSnapshot = { chosen: "by-the-chapter" };
    byKey("slide_04_president_announcement_1").isArchived = true;
    const db = fakeDatabase({ slides: rows });
    await applyManagedStarterLayouts(db.prisma, CHAPTER);
    expect(byKey("slide_01_welcome")).toMatchObject({ masterLayoutId: "chosen-by-the-chapter", appliedLayoutSnapshot: null });
    expect(byKey("slide_02_national_anthem")).toMatchObject({ masterLayoutId: null, appliedLayoutSnapshot: { chosen: "by-the-chapter" } });
    expect(byKey("slide_04_president_announcement_1")).toMatchObject({ masterLayoutId: null, appliedLayoutSnapshot: null });
    // A neighbour in the same family is still linked, so the three rows above were skipped on purpose.
    expect(byKey("slide_05b_title_sponsor_video").masterLayoutId).not.toBeNull();
  });

  it("SLAYOUT-HELPER keeps a same-name layout that holds another document: not overwritten, nothing linked to it", async () => {
    const foreign = { ...createManagedLayoutDocument("bni-welcome-standard"), background: { type: "color" as const, value: "#999999" } };
    const db = fakeDatabase({ slides: catalogRows(CHAPTER), layouts: [
      { id: "foreign-layout", chapterId: CHAPTER, name: "BNI — Meeting welcome", document: foreign, schemaVersion: 1, isArchived: false },
    ] });
    const planned = planManagedStarterLayouts({ slides: db.slides, roleMappings: [] });
    const result = await applyManagedStarterLayouts(db.prisma, CHAPTER);
    expect(result.layouts).toBe(planned.length - 1);
    expect(db.layouts.find((layout) => layout.id === "foreign-layout")?.document).toEqual(foreign);
    expect(db.layouts.filter((layout) => layout.name === "BNI — Meeting welcome")).toHaveLength(1);
    expect(db.slides.find((row) => row.slideKey === "slide_01_welcome")).toMatchObject({ masterLayoutId: null, appliedLayoutSnapshot: null });
    expect(db.slides.some((row) => row.masterLayoutId === "foreign-layout")).toBe(false);
  });

  it("SLAYOUT-HELPER links a layout whose stored numbers differ from the plan only in the last digit, and keeps one that really differs", async () => {
    const planned = planManagedStarterLayouts({ slides: catalogRows(CHAPTER), roleMappings: [] });
    const family = planned.find((plan) => plan.name === "BNI — Member identity group")!;
    const stored = nudge(family.document, 2e-16);
    expect(JSON.stringify(stored)).not.toBe(JSON.stringify(family.document));
    const near = fakeDatabase({ slides: catalogRows(CHAPTER), layouts: [
      { id: "stored-near", chapterId: CHAPTER, name: family.name, document: stored, schemaVersion: 1, isArchived: false },
    ] });
    await applyManagedStarterLayouts(near.prisma, CHAPTER);
    const linked = near.slides.filter((row) => row.masterLayoutId === "stored-near").map((row) => row.slideKey).sort();
    expect(linked).toEqual([...family.slideKeys].sort());

    const far = fakeDatabase({ slides: catalogRows(CHAPTER), layouts: [
      { id: "stored-far", chapterId: CHAPTER, name: family.name, document: nudge(family.document, 1e-6), schemaVersion: 1, isArchived: false },
    ] });
    await applyManagedStarterLayouts(far.prisma, CHAPTER);
    expect(far.slides.some((row) => row.masterLayoutId === "stored-far")).toBe(false);
  });

  it("SLAYOUT-HELPER a chapter with no slides gets no layout and no write", async () => {
    const db = fakeDatabase({ slides: [] });
    expect(await applyManagedStarterLayouts(db.prisma, CHAPTER)).toEqual({ layouts: 0, linkedSlides: 0 });
    expect(db.calls.layoutCreate).toHaveLength(0);
    expect(db.calls.slideUpdate).toHaveLength(0);
  });
});

describe("SLAYOUT-HELPER managedLayoutDocumentsMatch", () => {
  it.each([
    ["equal scalars", 1, 1, true],
    ["a number a few ulps apart", 0.18584070796460175, 0.1858407079646018, true],
    ["a number one millionth apart", 0.5, 0.500001, false],
    ["zero and a tiny number", 0, 1e-12, true],
    ["zero and a visible number", 0, 0.001, false],
    ["large numbers a visible amount apart", 1000, 1000.01, false],
    ["NaN and NaN", Number.NaN, Number.NaN, false],
    ["a number and its text", 1, "1", false],
    ["equal strings", "#112233", "#112233", true],
    ["different strings", "#112233", "#112234", false],
    ["null and an object", null, {}, false],
    ["an array and an object", [], {}, false],
    ["arrays of different length", [1, 2], [1, 2, 3], false],
    ["objects with a different key set", { a: 1 }, { a: 1, b: undefined }, false],
    ["objects with the same keys in another order", { a: 1, b: [0.5] }, { b: [0.5], a: 1 }, true],
    ["nested values that differ", { a: { b: [1, { c: "x" }] } }, { a: { b: [1, { c: "y" }] } }, false],
  ])("SLAYOUT-HELPER %s", (_label, a, b, expected) => {
    expect(managedLayoutDocumentsMatch(a, b)).toBe(expected);
  });
});

describe("SLAYOUT-HELPER starter links and the chapter-wide layout preset", () => {
  // Pins what the resolver does at this base, so that a later change to it is a deliberate decision. A chapter-wide preset (picked in
  // the PPT setup wizard) only reaches slides without a per-slide link, and at this base it only renders on the three direct families.
  const PRESETS = ["PPT_STANDARD", "COMPLETE_DASHBOARD", "EXECUTIVE_VIEW", "MEMBER_VIEW", "CHAPTER_SUMMARY"] as const;
  const link = (slideKey: string, templateKey: string) => {
    const plan = planManagedStarterLayouts({ slides: [{ slideKey, templateKey }], roleMappings: [] })[0];
    return { masterLayoutId: `layout-${slideKey}`, appliedLayoutSnapshot: plan.document };
  };
  const resolve = (pptLayoutOption: "CUSTOM" | (typeof PRESETS)[number], slides: { slideKey: string; templateKey: string; linked: boolean }[]) => resolveChapterSlideLayouts({
    chapterId: CHAPTER, isReferenceChapter: false, pptLayoutOption, activeLayoutSnapshot: null, masterLayouts: [],
    slideDefs: slides.map(({ slideKey, templateKey, linked }) => ({
      slideKey, templateKey, label: slideKey, masterLayoutId: null, appliedLayoutSnapshot: null, ...(linked ? link(slideKey, templateKey) : {}),
    })),
  }, []);
  const video = { slideKey: "slide_02_national_anthem", templateKey: "video" };

  it.each(PRESETS.filter((preset) => preset !== "PPT_STANDARD"))("SLAYOUT-HELPER under %s a video slide without a link takes the preset", (preset) => {
    const resolved = resolve(preset, [{ ...video, linked: false }]).resolvedLayouts[video.slideKey];
    expect(resolved).not.toBeNull();
    expect(resolved?.meta?.managedLayout).toBeUndefined();
  });

  it.each(PRESETS)("SLAYOUT-HELPER under %s the same video slide WITH its starter link keeps its managed layout", (preset) => {
    const resolution = resolve(preset, [{ ...video, linked: true }]);
    expect(resolution.resolvedLayouts[video.slideKey]?.meta?.managedLayout).toBeDefined();
    expect(resolution.linkedLayoutKeys).toEqual([video.slideKey]);
  });

  it.each([
    ["single_person", "slide_03_success_story"], ["multi_person", "slide_03a_birthdays"], ["welcome", "slide_01_welcome"],
    ["text_content", "slide_k_text"], ["stats", "slide_k_stats"],
  ])("SLAYOUT-HELPER under a preset a %s slide without a link is not changed by it at all (the preset is not compatible with its template)", (templateKey, slideKey) => {
    for (const preset of PRESETS) {
      expect(resolve(preset, [{ slideKey, templateKey, linked: false }]).resolvedLayouts[slideKey], `${preset} ${templateKey}`).toBeNull();
    }
  });

  it("SLAYOUT-HELPER without a preset, a slide without a link keeps its baked look and a linked slide gets its managed layout", () => {
    const resolution = resolve("CUSTOM", [
      { slideKey: "slide_01_welcome", templateKey: "welcome", linked: true },
      { slideKey: "slide_65_i_have", templateKey: "i_have", linked: false },
    ]);
    expect(resolution.resolvedLayouts.slide_65_i_have).toBeNull();
    expect(resolution.resolvedLayouts.slide_01_welcome?.meta?.managedLayout).toBeDefined();
    expect(resolution.linkedLayoutKeys).toEqual(["slide_01_welcome"]);
  });
});
```
- The function is tested against a small in-memory stand-in for the four Prisma delegates it uses, so each test can look at the
  **end state** (which layouts exist, which slides are linked), not only at the calls.
- The last `describe` uses the **real** `resolveChapterSlideLayouts` and the real planner. It pins three facts: under each preset a
  `video` slide without a link takes the preset; the same slide with its starter link keeps its `BNI — ` layout; slides of five other
  families are not changed by a preset at all. If one of these fails on a clean checkout, the resolver changed after the floor: that
  is "base moved", not a reason to edit the test.

### 5b. New file `src/lib/roles/__tests__/chapter-provisioning-layouts.test.ts` (node project, 5 tests; runs in CI)
```ts
// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseChapterProvisioningCommand } from "../chapter-provisioning-contract";
import { provisionChapterOnce } from "../chapter-provisioning";

// The real provisioning service and the real contract run on a fake transaction; the three collaborators are mocked and
// write their name into one list, so the ORDER of the steps inside the creation transaction can be checked.
const mocks = vi.hoisted(() => ({ order: [] as string[], copy: vi.fn(), layouts: vi.fn(), slug: vi.fn() }));
vi.mock("@/lib/chapter-access", () => ({ reserveChapterSlugForCreate: mocks.slug }));
vi.mock("../role-default-versions", () => ({ copyActiveRoleDefaults: mocks.copy }));
vi.mock("@/lib/ppt/apply-managed-starter-layouts", () => ({ applyManagedStarterLayouts: mocks.layouts }));

const ACTOR = "00000000-0000-4000-8000-0000000000a1";
const CHAPTER_ID = "00000000-0000-4000-8000-0000000000c1";
const VERSION_ID = "00000000-0000-4000-8000-0000000000d1";
const RECEIPT_ID = "00000000-0000-4000-8000-0000000000e1";
const authority = { kind: "ADMIN_USER" as const, userId: ACTOR };
const command = () => parseChapterProvisioningCommand({
  creationRequestId: "00000000-0000-4000-8000-0000000000f1",
  input: { name: "Wiring Chapter", memberBandId: "31-40" },
});

function fakeTransaction(existingReceipt: unknown = null) {
  const tx = {
    $executeRaw: vi.fn(async () => 1),
    $queryRaw: vi.fn(async () => [{ id: ACTOR }]),
    chapter: { create: vi.fn(async () => ({ id: CHAPTER_ID, slug: "wiring-chapter" })) },
    chapterProvisioningReceipt: {
      findUnique: vi.fn(async () => existingReceipt),
      create: vi.fn(async () => { mocks.order.push("receipt"); return { id: RECEIPT_ID }; }),
    },
    chapterProvisioningNotification: { create: vi.fn(async () => { mocks.order.push("notification"); return {}; }) },
  };
  const prisma = { $transaction: vi.fn(async (work: (client: typeof tx) => unknown) => work(tx)) };
  return { tx, prisma: prisma as unknown as PrismaClient & typeof prisma };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.order.length = 0;
  mocks.slug.mockResolvedValue("wiring-chapter");
  mocks.copy.mockImplementation(async () => { mocks.order.push("copy"); return { versionId: VERSION_ID, roleCount: 2, mappingCount: 3, blueprintCount: 0 }; });
  mocks.layouts.mockImplementation(async () => { mocks.order.push("layouts"); return { layouts: 1, linkedSlides: 1 }; });
});

describe("SLAYOUT-WIRE chapter creation links the starter layouts inside its transaction", () => {
  it("SLAYOUT-WIRE a new chapter runs the layout step once, on the same transaction client and the new chapter id, right after the copy and before the receipt", async () => {
    const { tx, prisma } = fakeTransaction();
    const outcome = await provisionChapterOnce({ prisma, command: command(), authority });
    expect(outcome.state).toBe("CREATED");
    expect(mocks.order).toEqual(["copy", "layouts", "receipt", "notification"]);
    expect(mocks.layouts).toHaveBeenCalledTimes(1);
    expect(mocks.layouts.mock.calls[0][0]).toBe(tx);
    expect(mocks.layouts.mock.calls[0][1]).toBe(CHAPTER_ID);
    expect(mocks.copy.mock.calls[0][0]).toBe(tx);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("SLAYOUT-WIRE the transaction gets an explicit time limit longer than Prisma's default", async () => {
    const { prisma } = fakeTransaction();
    await provisionChapterOnce({ prisma, command: command(), authority });
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 20_000 });
  });

  it("SLAYOUT-WIRE a failing layout step fails the creation and no receipt or notification is written", async () => {
    mocks.layouts.mockRejectedValueOnce(new Error("layout step failed"));
    const { tx, prisma } = fakeTransaction();
    await expect(provisionChapterOnce({ prisma, command: command(), authority })).rejects.toThrow("layout step failed");
    expect(tx.chapterProvisioningReceipt.create).not.toHaveBeenCalled();
    expect(tx.chapterProvisioningNotification.create).not.toHaveBeenCalled();
    expect(mocks.layouts).toHaveBeenCalledTimes(1);
    expect(mocks.order).toEqual(["copy"]);
  });

  it("SLAYOUT-WIRE a failing role-default copy never reaches the layout step", async () => {
    mocks.copy.mockRejectedValueOnce(new Error("copy failed"));
    const { prisma } = fakeTransaction();
    await expect(provisionChapterOnce({ prisma, command: command(), authority })).rejects.toThrow("copy failed");
    expect(mocks.layouts).not.toHaveBeenCalled();
  });

  it("SLAYOUT-WIRE a replayed request creates nothing: neither the copy nor the layout step runs", async () => {
    const first = fakeTransaction();
    await provisionChapterOnce({ prisma: first.prisma, command: command(), authority });
    const stored = first.tx.chapterProvisioningReceipt.create.mock.calls[0] as unknown as [{ data: { requestHash: string; resultJson: unknown } }];
    vi.clearAllMocks();
    mocks.order.length = 0;

    const replay = fakeTransaction({ requestHash: stored[0].data.requestHash, resultJson: stored[0].data.resultJson });
    const outcome = await provisionChapterOnce({ prisma: replay.prisma, command: command(), authority });
    expect(outcome.state).toBe("REPLAY");
    expect(mocks.copy).not.toHaveBeenCalled();
    expect(mocks.layouts).not.toHaveBeenCalled();
    expect(replay.tx.chapter.create).not.toHaveBeenCalled();
  });
});
```
- The real creation service and the real contract run on a fake transaction; only `copyActiveRoleDefaults`, the layout step and the
  slug reservation are replaced. All three write into one list, so the **order** of the steps is checked.

### 5c. New file `src/lib/roles/__tests__/chapter-provisioning-layouts.pg.test.ts` (db project, 7 tests; local only)
CI never runs the db project, and this file skips silently when its environment variable is missing. **A skipped run is not
proof.** It needs its **own empty database** (`bni_d2_layouts`, host `127.0.0.1`, port `55484`): defaults versions can never be
deleted, so a used database must be recreated, not cleaned (§6d). It uses pack D1's `initializeRoleDefaultsFromCatalog` to create
version 1, so it exercises the same path production will use.
```ts
// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOnboardingAttemptCapability } from "@/lib/billing/onboarding-attempt";
import { SLIDE_CATALOG } from "@/lib/ppt-slides";
import { createManagedLayoutDocument } from "@/lib/ppt/managed-layout-catalog";
import { planManagedStarterLayouts } from "@/lib/ppt/managed-starter-layouts";
import { provisionChapterOnce } from "../chapter-provisioning";
import { parseChapterProvisioningCommand } from "../chapter-provisioning-contract";
import { initializeRoleDefaultsFromCatalog } from "../role-default-versions";

// Needs its OWN empty database: the first test expects no defaults version at all. Defaults versions can never be
// deleted (database triggers), so a used database must be thrown away, not cleaned.
const testUrl = process.env.BNI_D2_LAYOUTS_TEST_DATABASE_URL;
const fixture = testUrl ? new URL(testUrl) : null;
if (fixture && (fixture.hostname !== "127.0.0.1" || fixture.port !== "55484" || fixture.pathname !== "/bni_d2_layouts")) {
  throw new Error("Starter layout PG tests require the explicit isolated fixture on 127.0.0.1:55484/bni_d2_layouts");
}
const db = new PrismaClient({ datasources: { db: { url: testUrl ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });

const command = (label: string, creationRequestId: string = randomUUID()) => parseChapterProvisioningCommand({
  creationRequestId,
  input: { name: `D2 Layouts ${label} ${randomUUID()}`, memberBandId: "31-40" },
});
const layoutCount = () => db.masterLayout.count();
// The new module is loaded on demand: on code without it the tests that need it fail one by one instead of the whole file failing to load.
const applyLayouts = async (chapterId: string) => (await import("@/lib/ppt/apply-managed-starter-layouts")).applyManagedStarterLayouts(db, chapterId);
const sameDocument = async (stored: unknown, planned: unknown) => (await import("@/lib/ppt/apply-managed-starter-layouts")).managedLayoutDocumentsMatch(stored, planned);

// What the planner says this chapter's own rows should get: the expected values come from the chapter, not from a pinned number.
async function planFor(chapterId: string) {
  const slides = await db.slideDefinition.findMany({ where: { chapterId }, select: { slideKey: true, templateKey: true } });
  const roleMappings = await db.roleSlideMapping.findMany({ where: { chapterId }, select: { slideId: true, templateKey: true } });
  return planManagedStarterLayouts({ slides, roleMappings });
}

// A chapter row with the catalog slides and nothing else (no role, no mapping): the shape provisioning leaves before the layout step.
async function bareChapter(label: string) {
  const chapter = await db.chapter.create({ data: { name: `D2 Bare ${label} ${randomUUID()}`, slug: `d2-bare-${randomUUID()}` }, select: { id: true } });
  await db.slideDefinition.createMany({
    data: SLIDE_CATALOG.map((slide, index) => ({
      chapterId: chapter.id, slideKey: slide.id, label: slide.label, slideType: slide.type, section: slide.section,
      templateKey: slide.templateKey ?? "", displayOrder: index + 1, isEnabled: true, isCustom: false, config: {},
    })),
  });
  return chapter.id;
}

describe.skipIf(!testUrl).sequential("SLAYOUT-PG starter layouts for new chapters against isolated PostgreSQL", () => {
  let actorId: string;
  beforeAll(async () => {
    actorId = (await db.user.create({
      data: { email: `d2-${randomUUID()}@fixture.invalid`, passwordHash: "fixture-only", role: "SUPER_ADMIN", firstName: "D2", lastName: "Fixture" },
    })).id;
  });
  afterAll(async () => { await db.$disconnect(); });

  it("SLAYOUT-PG starts on an empty database, and a creation refused for missing defaults leaves no layout behind", async () => {
    expect({ versions: await db.roleDefaultVersion.count(), layouts: await layoutCount(), chapters: await db.chapter.count() })
      .toEqual({ versions: 0, layouts: 0, chapters: 0 });
    const attempt = command("before");
    await expect(provisionChapterOnce({ prisma: db, command: attempt, authority: { kind: "ADMIN_USER", userId: actorId } }))
      .rejects.toMatchObject({ status: 503 });
    expect(await layoutCount()).toBe(0);
    expect(await db.chapter.count({ where: { name: attempt.input.name } })).toBe(0);
  });

  it("SLAYOUT-PG after the first-time setup, a new chapter is created with its starter layouts linked to its slides", async () => {
    await initializeRoleDefaultsFromCatalog(actorId, db);
    const created = await provisionChapterOnce({ prisma: db, command: command("first"), authority: { kind: "ADMIN_USER", userId: actorId } });
    expect(created.state).toBe("CREATED");
    const chapterId = created.result.chapterId;

    const planned = await planFor(chapterId);
    expect(planned.length).toBeGreaterThan(0);
    const layouts = await db.masterLayout.findMany({ where: { chapterId } });
    expect(layouts).toHaveLength(planned.length);
    expect(layouts.every((layout) => layout.name.startsWith("BNI — ") && !layout.isArchived && layout.schemaVersion === 1)).toBe(true);
    expect(layouts.map((layout) => layout.name).sort()).toEqual(planned.map((plan) => plan.name).sort());

    const slides = await db.slideDefinition.findMany({ where: { chapterId } });
    let linkedExpected = 0;
    for (const plan of planned) {
      const layout = layouts.find((candidate) => candidate.name === plan.name)!;
      expect(await sameDocument(layout.document, plan.document), plan.name).toBe(true);
      for (const slideKey of plan.slideKeys) {
        const slide = slides.find((candidate) => candidate.slideKey === slideKey)!;
        expect(slide.masterLayoutId, slideKey).toBe(layout.id);
        expect(await sameDocument(slide.appliedLayoutSnapshot, plan.document), slideKey).toBe(true);
        linkedExpected += 1;
      }
    }
    expect(linkedExpected).toBeGreaterThan(0);
    // Exactly the planned slides are linked; every other slide (no managed layout for its family) stays unlinked.
    expect(slides.filter((slide) => slide.masterLayoutId !== null)).toHaveLength(linkedExpected);
    expect(slides.filter((slide) => slide.masterLayoutId === null && slide.appliedLayoutSnapshot !== null)).toHaveLength(0);

    // Layouts only: nothing chapter-wide is chosen and no theme is created.
    const chapter = await db.chapter.findUniqueOrThrow({ where: { id: chapterId } });
    expect(chapter).toMatchObject({ activeMasterLayoutId: null, activeLayoutSnapshot: null, pptLayoutOption: "CUSTOM" });
    expect(await db.chapterTheme.count({ where: { chapterId } })).toBe(0);
    expect(await db.chapterThemePreset.count({ where: { chapterId } })).toBe(0);
  });

  it("SLAYOUT-PG a second chapter gets its own layouts, and the first chapter's rows are not touched", async () => {
    const [first] = await db.chapter.findMany({ where: { name: { startsWith: "D2 Layouts first " } }, select: { id: true } });
    const before = await db.masterLayout.findMany({ where: { chapterId: first.id }, orderBy: { name: "asc" } });
    const created = await provisionChapterOnce({ prisma: db, command: command("second"), authority: { kind: "ADMIN_USER", userId: actorId } });
    const second = await db.masterLayout.findMany({ where: { chapterId: created.result.chapterId }, orderBy: { name: "asc" } });
    expect(second).toHaveLength(before.length);
    expect(second.map((layout) => layout.name)).toEqual(before.map((layout) => layout.name));
    expect(second.some((layout) => before.some((other) => other.id === layout.id))).toBe(false);
    expect(await db.masterLayout.findMany({ where: { chapterId: first.id }, orderBy: { name: "asc" } })).toEqual(before);
    const secondSlides = await db.slideDefinition.findMany({ where: { chapterId: created.result.chapterId, masterLayoutId: { not: null } } });
    expect(secondSlides.length).toBeGreaterThan(0);
    expect(secondSlides.every((slide) => second.some((layout) => layout.id === slide.masterLayoutId))).toBe(true);
  });

  it("SLAYOUT-PG replaying the same request writes no further layout and no further link", async () => {
    const replayed = command("replay");
    const authority = { kind: "ADMIN_USER" as const, userId: actorId };
    const layoutsAtStart = await layoutCount();
    const first = await provisionChapterOnce({ prisma: db, command: replayed, authority });
    const layoutsBefore = await layoutCount();
    expect(layoutsBefore).toBeGreaterThan(layoutsAtStart);
    const linkedBefore = await db.slideDefinition.count({ where: { masterLayoutId: { not: null } } });
    const replay = await provisionChapterOnce({ prisma: db, command: replayed, authority });
    expect(replay).toEqual({ state: "REPLAY", result: first.result });
    expect(await layoutCount()).toBe(layoutsBefore);
    expect(await db.slideDefinition.count({ where: { masterLayoutId: { not: null } } })).toBe(linkedBefore);
  });

  it("SLAYOUT-PG a later failure in the creation transaction rolls the layouts back with the chapter", async () => {
    const issued = createOnboardingAttemptCapability(new Date());
    await db.onboardingAttempt.create({ data: issued.record });
    const unique = randomUUID();
    const attempt = parseChapterProvisioningCommand({
      creationRequestId: randomUUID(),
      input: { name: `D2 Rollback ${unique}`, memberBandId: "31-40" },
      signup: {
        memberBandId: "31-40", chapterName: `D2 Rollback ${unique}`, adminEmail: `d2-rollback-${unique}@fixture.invalid`, meetingDay: "WEDNESDAY",
        skipLtSetup: true, adminFirstName: "Rollback", adminLastName: "Admin", password: "candidate-password", confirmPassword: "candidate-password",
      },
    });
    const layoutsBefore = await layoutCount();
    const linkedBefore = await db.slideDefinition.count({ where: { masterLayoutId: { not: null } } });
    let layoutsSeenByInitializer = -1;
    await expect(provisionChapterOnce({
      prisma: db, command: attempt,
      authority: { kind: "ONBOARDING_ATTEMPT", attemptId: issued.record.id, capabilitySecret: issued.secret },
      initializer: async ({ tx, chapterId }) => {
        // The initializer runs after the layout step, inside the same transaction: the layouts are visible here and then rolled back.
        layoutsSeenByInitializer = await tx.masterLayout.count({ where: { chapterId } });
        throw new Error("fixture initializer failure");
      },
    })).rejects.toThrow("fixture initializer failure");
    expect(layoutsSeenByInitializer).toBeGreaterThan(0);
    expect(await db.chapter.count({ where: { name: attempt.input.name } })).toBe(0);
    expect(await layoutCount()).toBe(layoutsBefore);
    expect(await db.slideDefinition.count({ where: { masterLayoutId: { not: null } } })).toBe(linkedBefore);
  });

  it("SLAYOUT-PG the step also works with no role mappings at all, and a second call changes nothing", async () => {
    const chapterId = await bareChapter("nomap");
    expect(await db.roleSlideMapping.count({ where: { chapterId } })).toBe(0);
    const planned = await planFor(chapterId);
    const expectedLinks = new Set(planned.flatMap((plan) => plan.slideKeys)).size;
    expect(planned.length).toBeGreaterThan(0);

    const first = await applyLayouts(chapterId);
    expect(first).toEqual({ layouts: planned.length, linkedSlides: expectedLinks });
    expect(await db.masterLayout.count({ where: { chapterId } })).toBe(planned.length);
    expect(await db.slideDefinition.count({ where: { chapterId, masterLayoutId: { not: null } } })).toBe(expectedLinks);

    const snapshot = await db.slideDefinition.findMany({ where: { chapterId }, orderBy: { slideKey: "asc" } });
    const second = await applyLayouts(chapterId);
    expect(second).toEqual({ layouts: planned.length, linkedSlides: 0 });
    expect(await db.slideDefinition.findMany({ where: { chapterId }, orderBy: { slideKey: "asc" } })).toEqual(snapshot);
    expect(await db.masterLayout.count({ where: { chapterId } })).toBe(planned.length);
  });

  it("SLAYOUT-PG a same-name layout with another document, an already linked slide and an archived slide are left exactly as they are", async () => {
    const chapterId = await bareChapter("keep");
    const foreign = { ...createManagedLayoutDocument("bni-welcome-standard"), background: { type: "color" as const, value: "#999999" } };
    const collided = await db.masterLayout.create({ data: { chapterId, name: "BNI — Meeting welcome", document: foreign, schemaVersion: 1 } });
    const own = await db.masterLayout.create({ data: { chapterId, name: "Chapter Own Layout", document: createManagedLayoutDocument("bni-quote-standard"), schemaVersion: 1 } });
    await db.slideDefinition.update({ where: { chapterId_slideKey: { chapterId, slideKey: "slide_02_national_anthem" } }, data: { masterLayoutId: own.id, appliedLayoutSnapshot: { chosen: "by-the-chapter" } } });
    await db.slideDefinition.update({ where: { chapterId_slideKey: { chapterId, slideKey: "slide_04_president_announcement_1" } }, data: { isArchived: true } });
    const planned = await planFor(chapterId);
    const welcomePlan = planned.find((plan) => plan.name === "BNI — Meeting welcome")!;
    expect(welcomePlan.slideKeys).toContain("slide_01_welcome");
    // Both rows we change by hand must be ones the step would otherwise have linked, or the test below proves nothing.
    const plannedKeys = planned.flatMap((plan) => plan.slideKeys);
    expect(plannedKeys).toContain("slide_02_national_anthem");
    expect(plannedKeys).toContain("slide_04_president_announcement_1");

    const result = await applyLayouts(chapterId);

    expect(result.layouts).toBe(planned.length - 1);
    expect((await db.masterLayout.findUniqueOrThrow({ where: { id: collided.id } })).document).toEqual(foreign);
    expect(await db.masterLayout.count({ where: { chapterId, name: "BNI — Meeting welcome" } })).toBe(1);
    const welcome = await db.slideDefinition.findUniqueOrThrow({ where: { chapterId_slideKey: { chapterId, slideKey: "slide_01_welcome" } } });
    expect(welcome.masterLayoutId).toBeNull();
    expect(welcome.appliedLayoutSnapshot).toBeNull();
    const chosen = await db.slideDefinition.findUniqueOrThrow({ where: { chapterId_slideKey: { chapterId, slideKey: "slide_02_national_anthem" } } });
    expect(chosen.masterLayoutId).toBe(own.id);
    expect(chosen.appliedLayoutSnapshot).toEqual({ chosen: "by-the-chapter" });
    const archived = await db.slideDefinition.findUniqueOrThrow({ where: { chapterId_slideKey: { chapterId, slideKey: "slide_04_president_announcement_1" } } });
    expect(archived.masterLayoutId).toBeNull();
    expect(archived.appliedLayoutSnapshot).toBeNull();
  });
});
```
- Expected values come from the chapter's own rows through the real planner, not from a pinned number. Every test also asserts
  that its expected set is not empty, so none of them can pass by comparing nothing with nothing.
- The test "a later failure ... rolls the layouts back" makes the onboarding initializer read the layout count **inside** the
  transaction (it must be above 0) and then fail; afterwards no chapter, no layout and no link of that attempt may remain.

## 6. Commands

### 6a. Red receipts, node (BEFORE you change any code in §4)
After creating the files of §5 (and nothing of §4):
```bash
npx vitest list --filesOnly --project node --project dom apply-managed-starter-layouts chapter-provisioning-layouts.test
npm run test:unit -- apply-managed-starter-layouts chapter-provisioning-layouts.test
```
The first command must print exactly these two lines (in any order):
```
[node] src/lib/ppt/__tests__/apply-managed-starter-layouts.test.ts
[node] src/lib/roles/__tests__/chapter-provisioning-layouts.test.ts
```
The second must end with exactly `Test Files  2 failed (2)` and `Tests  3 failed | 2 passed (5)`. The helper file cannot load
(`Cannot find module '../apply-managed-starter-layouts'`). In the wiring file the three failures are
`SLAYOUT-WIRE a new chapter runs the layout step once ...`, `SLAYOUT-WIRE the transaction gets an explicit time limit ...` and
`SLAYOUT-WIRE a failing layout step fails the creation ...`; the two passing ones are
`SLAYOUT-WIRE a failing role-default copy never reaches the layout step` and `SLAYOUT-WIRE a replayed request creates nothing ...`
(they are guards that hold on the old code too). Paste the output in card line 3. If the numbers differ, don't edit the tests: ask on the MR.

### 6b. Green, after §4
```bash
npm run test:unit -- apply-managed-starter-layouts chapter-provisioning-layouts.test
```
Expected, exactly: `Test Files  2 passed (2)` and `Tests  45 passed (45)` (40 + 5), 0 failed, 0 skipped. Paste the summary in card line 5.

### 6c. Regression set (existing suites that load the changed files)
```bash
npx vitest list --filesOnly --project node --project dom seedRoleDefaults __tests__/managed-starter-layouts.test chapter-layout-injection chapter-provisioning-contract api/chapters/__tests__/route.test
npm run test:unit -- seedRoleDefaults __tests__/managed-starter-layouts.test chapter-layout-injection chapter-provisioning-contract api/chapters/__tests__/route.test
```
The first command must list exactly these 6 files (in any order):
```
[node] src/app/api/chapters/__tests__/route.test.ts
[node] src/lib/__tests__/seedRoleDefaults.test.ts
[node] src/lib/ppt/__tests__/chapter-layout-injection.test.ts
[node] src/lib/ppt/__tests__/managed-starter-layouts.test.ts
[node] src/lib/roles/__tests__/chapter-provisioning-contract.test.ts
[node] src/lib/seedRoleDefaults.missing.test.ts
```
The second must end with `Test Files  6 passed (6)` and `Tests  55 passed (55)` (6 + 13 + 22 + 4 + 8 + 2), 0 failed, 0 skipped. A higher
count is fine only if another merged pack added tests to one of these files; a lower one, a missing file or any failure is not.
`src/lib/__tests__/seedRoleDefaults.test.ts` (13 tests) is the proof that moving the code changed nothing else: **don't edit any of these
files to make them pass.** A filter is a case-insensitive piece of the file path, which is why the planner test is named with its
`__tests__/` (the plain `managed-starter-layouts.test` would also select the new `apply-managed-starter-layouts.test.ts`). Paste the
summary and the six file lines in card line 6.

### 6d. The PostgreSQL suites (local only; CI never runs the db project)
Run in git-bash from the worktree. If `docker ps -a` shows a container of yours from an earlier pack that publishes port `55457` or
`55484` (for example `d1-pg`), stop it first (`docker stop d1-pg`); never stop a container you did not start. The container is
throwaway (`--rm`), bound to loopback only, and holds four empty databases: `bni_d2_layouts` (this pack's file), `bni_o_r1` and
`bni_o_provisioning` (two existing suites) and `bni_d2_legacy` (the existing test of the older seeding path, which now runs through
the moved code):
```bash
docker rm -f d2-pg >/dev/null 2>&1
docker run --rm -d --name d2-pg -e POSTGRES_USER=fixture -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=bni_d2_layouts \
  -p 127.0.0.1:55484:5432 -p 127.0.0.1:55457:5432 postgres:15-alpine
until docker exec d2-pg pg_isready -h 127.0.0.1 -U fixture -d bni_d2_layouts; do sleep 1; done
sed -n '141p;188p' prisma/migrations/20261003135000_add_versioned_role_defaults/migration.sql
fresh() {  # fresh <database>: drop, create, load the schema and the 7 immutability triggers
  docker exec d2-pg psql -U fixture -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $1" -c "CREATE DATABASE $1" || return 1
  DATABASE_URL=postgresql://fixture@127.0.0.1:55484/$1 npx prisma db push --skip-generate || return 1
  sed -n '141,188p' prisma/migrations/20261003135000_add_versioned_role_defaults/migration.sql \
    | docker exec -i d2-pg psql -U fixture -d "$1" -v ON_ERROR_STOP=1 || return 1
  docker exec d2-pg psql -U fixture -d "$1" -Atc "select count(*) from pg_trigger where tgname like 'role_default_%'"
}
for d in bni_d2_layouts bni_o_r1 bni_o_provisioning bni_d2_legacy; do fresh $d; done
```
- The `sed -n '141p;188p'` line must print exactly `-- No existing row is rewritten. Snapshot composition is insert-only within`
  and `FOR EACH ROW EXECUTE FUNCTION bni_guard_role_default_component_insert();`. Each `fresh` pass must show `Your database is now in
  sync with your Prisma schema` (from `db push`) and end with the trigger count `7`. Stop on any error.
- Why not `prisma migrate deploy`: on an empty database the first old migration fails (`type "ReportType" does not exist`), and
  `db push` alone would leave out the immutability triggers. Lines 141-188 of the role-defaults migration are exactly those triggers.
  Don't create or edit migrations. `postgres:15-alpine` is the image `docker-compose.yml` uses.

**Red receipt for this pack's file (before §4, once the container exists):**
```bash
fresh bni_d2_layouts
BNI_D2_LAYOUTS_TEST_DATABASE_URL=postgresql://fixture@127.0.0.1:55484/bni_d2_layouts npx vitest run --project db --reporter=verbose chapter-provisioning-layouts.pg
```
Expected: `Test Files  1 failed (1)` and `Tests  6 failed | 1 passed (7)`; with `--reporter=verbose` the output has one `✓` line, `SLAYOUT-PG starts on an empty database, and a creation refused for
missing defaults leaves no layout behind` (on the old code a refused creation writes no layout either), and six `×` lines. Without that flag the run prints only the failing names, never the passing one. Some failures say
`Cannot find package '@/lib/ppt/apply-managed-starter-layouts'`: that is the missing module. Paste the output in card line 4.

**Green and the existing suites, all four files in one run (after §4).** Run the `fresh` loop of the block above first (the four databases
must be empty), then:
```bash
BNI_D2_LAYOUTS_TEST_DATABASE_URL=postgresql://fixture@127.0.0.1:55484/bni_d2_layouts \
BNI_ROLE_DEFAULTS_TEST_DATABASE_URL=postgresql://fixture@127.0.0.1:55484/bni_o_r1 \
BNI_CHAPTER_PROVISIONING_TEST_DATABASE_URL=postgresql://fixture@127.0.0.1:55457/bni_o_provisioning \
PPT_LIVE_GUARD_TEST_DATABASE_URL=postgresql://fixture@127.0.0.1:55484/bni_d2_legacy \
DATABASE_URL=postgresql://fixture@127.0.0.1:55484/bni_d2_legacy \
  npx vitest run --project db chapter-provisioning-layouts.pg managed-starter-layouts.postgres role-default-versions.pg __tests__/chapter-provisioning.pg
```
Expected: `Test Files  4 passed (4)` and `Tests  27 passed (27)` (7 + 2 + 12 + 6), 0 skipped. The four files are this pack's file, the existing
`managed-starter-layouts.postgres.test.ts` (the older seeding path, now through the moved code), `role-default-versions.pg.test.ts` and
`chapter-provisioning.pg.test.ts`. Check the selection with `npx vitest list --filesOnly --project db <the same four filters>`: it must list exactly those
four files. Paste the whole output in card line 7. The existing files each need their database empty the first time they run;
to run them again, run `fresh` on the databases first.
- When you are done with everything that needs it (including §6f), stop the container and prove it is gone:
```bash
docker stop d2-pg
docker ps -a --filter name=d2-pg   # must list no container
```

### 6e. Gate (each must exit 0)
```bash
npm run lint
npx tsc --noEmit
npm run build
```
Also, with the code in place, each of these must print what is shown (card line 9):
```bash
git grep --untracked -n "isJsonEqual" -- src                                            # prints nothing
git grep --untracked -c "applyManagedStarterLayouts(" -- src ':!*__tests__*'            # prints exactly 3 lines, each ending in :1
```
(`--untracked` is there because the new file is not committed yet when you run the gate.) The three files of the second command are `src/lib/ppt/apply-managed-starter-layouts.ts` (the definition), `src/lib/roles/chapter-provisioning.ts`
(the one creation call site) and `src/lib/seedRoleDefaults.ts`.

### 6f. Commit locally, then the mutation proofs
Commit once, locally (message in §7), so each proof can be undone with `git checkout -- <file>`. For each row: make the edit, run the
command (for the database rows run `fresh bni_d2_layouts` first), check that **exactly** the named tests fail, then restore with
`git checkout -- <file>` and confirm `git status --short` prints nothing. Paste the failing `×` lines of every row in card line 8.
The database rows use the green PostgreSQL command of §6d for this pack's file only:
`BNI_D2_LAYOUTS_TEST_DATABASE_URL=postgresql://fixture@127.0.0.1:55484/bni_d2_layouts npx vitest run --project db chapter-provisioning-layouts.pg`.

| # | Edit | Command | Expected |
|---|---|---|---|
| M1 | In `src/lib/roles/chapter-provisioning.ts`, delete the line `await applyManagedStarterLayouts(tx, chapter.id);` | `npm run test:unit -- chapter-provisioning-layouts.test`, then the database command | node: `2 failed \| 3 passed (5)`: `SLAYOUT-WIRE a new chapter runs the layout step once ...` and `SLAYOUT-WIRE a failing layout step fails the creation ...`. db: `4 failed \| 3 passed (7)`: `after the first-time setup ...`, `a second chapter gets its own layouts ...`, `replaying the same request ...`, `a later failure in the creation transaction rolls the layouts back ...` |
| M2 | In the same file, move the line `await applyManagedStarterLayouts(tx, chapter.id);` **above** the line `const copied = await copyActiveRoleDefaults(tx, chapter.id);` | `npm run test:unit -- chapter-provisioning-layouts.test` | `3 failed \| 2 passed (5)`: `a new chapter runs the layout step once ...`, `a failing layout step fails the creation ...`, `a failing role-default copy never reaches the layout step` |
| M3 | In the same file, change `}), { timeout: PROVISIONING_TRANSACTION_TIMEOUT_MS });` to `}));` | `npm run test:unit -- chapter-provisioning-layouts.test` | `1 failed \| 4 passed (5)`: `SLAYOUT-WIRE the transaction gets an explicit time limit ...` |
| M4 | In `src/lib/ppt/apply-managed-starter-layouts.ts`, delete the 3-line block `if (typeof a === "number" && typeof b === "number") { ... }` in `managedLayoutDocumentsMatch` | `npm run test:unit -- apply-managed-starter-layouts`, then the database command | node: `3 failed \| 37 passed (40)`: `links a layout whose stored numbers differ from the plan only in the last digit ...`, `a number a few ulps apart`, `zero and a tiny number`. db: `3 failed \| 4 passed (7)`: `after the first-time setup ...`, `the step also works with no role mappings ...`, `a same-name layout with another document ...` |
| M5 | In the same file, delete the 4-line block `if (!managedLayoutDocumentsMatch(matchingLayout.document, plan.document)) { ... continue; }` (with its comment) | `npm run test:unit -- apply-managed-starter-layouts`, then the database command | node: `2 failed \| 38 passed (40)`: `keeps a same-name layout that holds another document ...` and `links a layout whose stored numbers differ ... and keeps one that really differs`. db: `1 failed \| 6 passed (7)`: `a same-name layout with another document ...` |
| M6 | In the same file, change `where: { chapterId },` of `prisma.roleSlideMapping.findMany` to `where: {},` | `npm run test:unit -- apply-managed-starter-layouts` | `2 failed \| 38 passed (40)`: `touches only the given chapter ...` and `uses the chapter's own role mappings to pick the family` |
| M7 | In `src/lib/seedRoleDefaults.ts`, delete the line `await applyManagedStarterLayouts(prisma, chapterId);` | `npm run test:unit -- seedRoleDefaults.test` | `3 failed \| 10 passed (13)` (this is the existing file, unchanged): `first-time seeding creates ready per-family master layouts and binds exact immutable applied snapshots`, `scopes all slideDefinition, roleSlideMapping, and masterLayout operations to chapterId`, `applies role mapping templateKey over slide definition during first-time seeding` |

If a row fails differently (other tests, other counts, or nothing fails), a test or the code is wrong: don't weaken a test to make a row
match; stop and ask on the MR.

## 7. Commit, push, MR
- One commit: `feat(provisioning): link managed starter layouts to every new chapter's slides (D2)`.
- `git push gitlab feat/starter-layouts-new-chapters`.
- Open an MR to `next` with the same title. Description: the acceptance card (§8), then the merge-rules checklist (§8b), then this
  "Notes for reviewers" block, copied as is:
  ```
  Notes for reviewers
  - Chapter creation now builds the chapter's starter layouts and links its slides inside the creation transaction
    (src/lib/roles/chapter-provisioning.ts, directly after copyActiveRoleDefaults). Layouts only: no theme, no chapter-wide
    layout or preset, no role or slide-set decision. Chapters that already exist are not repaired.
  - The layout code was MOVED from the first-time branch of seedDefaultSlides into src/lib/ppt/apply-managed-starter-layouts.ts;
    seedDefaultSlides now calls it. src/lib/__tests__/seedRoleDefaults.test.ts is unchanged and passes.
  - One behaviour change in the moved code: the "same document" check compares numbers with a tolerance. A real database
    returns stored numbers with the last digit changed, so without it the largest family (Member identity group) was created
    but none of its slides was linked (26 of 122 slides). Found by the PostgreSQL run; mutation M4 proves it. The older seeding
    path gets the same fix.
  - The creation transaction gets an explicit time limit (PROVISIONING_TRANSACTION_TIMEOUT_MS), as the role-default
    transactions already have.
  - A chapter-wide preset from the PPT setup wizard does not override a slide's own layout link. At this base a preset only renders on
    video, image and title-only slides; tests pin that, nothing in the wizard or the resolver is changed.
  - No schema, migration, permission, dependency or visible-text change. The PostgreSQL file needs its own empty database; CI
    does not run the db project.
  ```
- With glab, if you use it: `glab mr create --source-branch feat/starter-layouts-new-chapters --target-branch next --title "<the commit title>" --draft`,
  then `glab mr update <MR id> --ready --label status::ready-to-merge` once every card line you own is complete.

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA**;
2. the acceptance card (§8) is in the MR description with card lines 1-10 filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR (set it only after lines 1-10 are complete; line 11 is ours);
4. the merge-rules checklist (§8b) is in the MR description with your lines ticked.

You don't need to ask anyone for a review or an approval. Our review job picks the MR up, reviews your exact head SHA and merges it into
`next` in the next window. If we need changes, we post them as MR comments tied to a card line; fix them and push. A new push means we
review the new head again. **Do not merge, do not set auto-merge, do not rebase after review starts.**

## 8. Acceptance card (copy into the MR description and fill in every line)
```
PACK D2 (starter layouts for every new chapter) acceptance card
Branched from (gitlab/next SHA): ________
Head SHA: ________   Pipeline: #____ success on this head: yes/no
[ ] 1. Base check (pack §2): paste the output: FLOOR-OK, D1-MERGE <sha>, D1-PRESENT, ANCHORS-OK (all four lines)
[ ] 2. `git diff --stat gitlab/next...HEAD` pasted: exactly the 6 files of pack §3, nothing else
[ ] 3. Red receipts, node (pack §6a): the two listed files, `Test Files  2 failed (2)`, `Tests  3 failed | 2 passed (5)`, the load error and the three failures visible
[ ] 4. Red receipt, PostgreSQL (pack §6d, run with --reporter=verbose): `Tests  6 failed | 1 passed (7)`, one `✓` line naming `SLAYOUT-PG starts on an empty database ...` and six `×` lines
[ ] 5. Green, node (pack §6b): `Test Files  2 passed (2)`, `Tests  45 passed (45)`, 0 failed, 0 skipped (paste the summary)
[ ] 6. Regression set (pack §6c): the 6 listed files, `Tests  55 passed (55)`, 0 failed, 0 skipped (paste the summary and the six file lines)
[ ] 7. PostgreSQL, four files in one run (pack §6d): `Test Files  4 passed (4)`, `Tests  27 passed (27)`, 0 skipped (paste the whole output); then the empty `docker ps -a --filter name=d2-pg`
[ ] 8. Mutation proofs M1-M7 (pack §6f): paste the failing `×` lines and counts of each row; `git status --short` clean after each restore
[ ] 9. lint, tsc, build: exit 0 (paste the last line of each and its exit code); the two `git grep` checks of pack §6e print what is shown there (paste both)
[ ] 10. Files outside pack §3 changed: "none"; package.json / package-lock.json / prisma/ unchanged; the "Notes for reviewers" block (pack §7) is in this description
[ ] 11. (we do this) review on the head SHA; merge into next in the next window; then the staging look of "Human steps" below, only after the owner allows it
```

### 8b. Merge-rules checklist (copy it under the card)
Our review agents (not Sasha) review and merge through these gates; the lines marked "(us)" are ours, not yours.
```
[ ] Pipeline green on head <sha>
[ ] (us) Review by another agent posted: <link>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-10 above (unit tests in CI, PostgreSQL suites on my machine)
[ ] status::ready-to-merge label
[ ] Branch up to date with next (`git merge-base --is-ancestor gitlab/next HEAD` -> exit 0)
[ ] (us) Gate decision to merge <sha>
[ ] (us) Merged head SHA: ________; staging health shows that SHA before another merge.
```

## 9. What "done" means
All of these are true:
- the MR is open from `feat/starter-layouts-new-chapters` to `next`, with the tests above in it;
- its pipeline is green on the head SHA;
- card lines 1-10 are filled with pasted evidence (lines 4 and 7 with real, non-skipped PostgreSQL runs), and the §8b lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- no file outside §3 is changed.

What the code must do when it is done: **a chapter created after the merge, through either creation route, has its starter layouts
(`BNI — ` names) and every slide whose family has one is linked to its layout, all inside the creation transaction; a refused or failed
creation leaves no layout behind; no theme, no chapter-wide layout and no preset change is created; chapters that already exist are not
changed.** The staging look of the Human steps checks the same thing in the running app once the owner allows it; it is not a step
for you.

Anything less is **not done** and not ready to merge: the review job marks it CHANGES NEEDED.

# Human steps (for the review team, not for Khushi)
Nothing below is a builder step. The builder never touches staging or production. Staging is shared: reserve the chapter you use
with Sasha before any look, and write every result (pass or fail, with the screenshot, address bar and Windows clock visible) on the MR.
- **H1. Staging look. Only after we allow it.** The owner must first allow **one** scratch chapter to be created on staging; without that
  go the look stays BLOCKED (as in the earlier staging check) and D2 is still judged by its local proof. Who: a named human with a staging
  Super Admin login (Sasha), or the review team's look-only agent for steps A and C. When: after the MR has merged into `next` and
  staging `/api/health` shows the merge SHA.
  - A. **Before-state, look only.** Open a chapter that was created before the merge (for example `https://staging.letsdoitsmartly.com/qa-test/slide-manager`).
    On the row "Welcome Slide" click the layout icon (its hover text is "Add Layout" or "Change this slide's layout"). A dialog titled
    `Choose a layout for “Welcome Slide”` opens. Write down what its list shows (expected from the code: "No saved layouts yet — define custom
    layouts in the Layouts section first."), then close it with the X without choosing anything.
  - B. **After-state.** Create the one allowed scratch chapter (Admin, Chapters, "Add Chapter", name `Layouts Scratch`, the other fields as the owner approved, then
    "Create Chapter"). Open the chapter's Slide Manager (its address is the chapter's slug, normally `layouts-scratch`:
    `https://staging.letsdoitsmartly.com/layouts-scratch/slide-manager`) and click the same layout icon on "Welcome Slide".
  - C. Open `https://staging.letsdoitsmartly.com/layouts-scratch/layouts` (it redirects to the Layouts page for that chapter).
  - Pass: in B the dialog shows `Saved Custom Layouts (N)` with N above 0, every name starts with `BNI — `, and the entry `BNI — Meeting welcome` shows
    "Currently Used". In C the library lists the same N layouts and the "Start with a theme" gallery is **not** shown. Record N. With the built-in
    catalog and with the Kronos version that the earlier staging check found active, the code gives 23 for N; a different N above 0 is not a failure,
    write it down. N = 0, a name without the `BNI — ` prefix, or the gallery still showing is a **fail**. Nothing may be clicked inside the dialog other
    than the X. The scratch chapter stays where it is: removing it is the owner's decision, an agent never deletes it.
- **H2. Owner decision on the preset (no click needed).** The owner reads decision 2 in §1 (a chapter-wide preset does not override a slide's own
  starter layout; at this base a preset only renders on video, image and title-only slides) and answers "accept" or "change". "Change" means a new pack that
  alters the wizard or the resolver; D2 is not held for it.
- **H3. Production.** Only when D2 reaches production by the next-to-main release path. Chapters created there afterwards get starter layouts;
  chapters that exist stay as they are. Nothing is run on production for this pack; whether a repair of existing chapters is wanted is an owner decision
  for a later pack.
- **H4. Index and D6.** The review team updates the D2 row of `00-INDEX.md` when the pack is released and again when it merges, and writes D6
  against the seam named in §1 (checking D6's anchors against the post-merge `next`).

## If you get stuck
- **A line number doesn't match:** search for the quoted code text instead and carry on. The code text is the source of truth.
- **Base moved (§2: `D1-MERGE`, `FLOOR-OK`, `D1-PRESENT` or `ANCHORS-OK` missing):** don't adapt the code yourself. If `D1-MERGE` is the one that is missing, D1 has
  not merged: take another pack. Otherwise put `BLOCKED: base moved` at the top of a draft MR description with the command output, push nothing
  else, and take the next READY pack. We update this pack.
- **Docker is missing, port 55484 or 55457 is busy with a container you may not stop, or the §6d bootstrap fails** (`db push`, the `sed` lines, the trigger
  count): don't edit migrations or the test guards. Fill card lines 4 and 7 with `BLOCKED: <full error>` (or `BLOCKED: no Docker`), finish everything
  else and post the MR; we run the PostgreSQL suites ourselves. The MR is not merged until those lines have a real passing run from you or us.
- **The PostgreSQL file fails its first test (counts are not zero) or says a version already exists:** the database was used. Run `fresh bni_d2_layouts` and run again.
- **A PostgreSQL test says `Unknown argument` or `Unknown field` for a Prisma model field:** the generated Prisma client in the shared `node_modules` is older than
  the schema. Paste the error as BLOCKED; don't run `prisma generate` in the shared `node_modules` on your own.
- **A `SLAYOUT-PG` test hangs or is cancelled for taking too long:** paste the output as BLOCKED; never raise a time limit, weaken an assertion or add an isolation level.
- **A test of `seedRoleDefaults.test.ts` fails after §4:** the move changed behaviour. Compare your new file and your diff with §4a and §4b; don't edit that test.
- **A `SLAYOUT-HELPER ... preset ...` test fails on a clean checkout:** the layout resolver changed after the floor. Paste the failure as BLOCKED (base moved); don't edit the test or the resolver.
- **The red receipt shows other numbers than §6a / §6d says:** don't edit the tests; ask on the MR.
- **TypeScript complains in a test file:** compare with the shown code; don't add `any`. If it still fails, BLOCKED with the `tsc` output.
- **A test outside the new files fails in the MR pipeline:** paste the job output in the MR as BLOCKED; don't edit that test.
- **Any test can't pass with the §4 code after a real attempt:** push what you have, put `BLOCKED` at the top of the MR description with the exact failing
  test name, its full error output and what you tried, and keep diagnosing. We answer on the MR. BLOCKED is not done and is never merged.
- Don't change the design (the decisions of §1, the position of the call, the tolerance, the file names) to make a test pass.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Everything below was checked read-only against the floor's files (the local copy `0e8fca44` is the first parent of the floor merge `1b3256ce`; the GitLab compare of the two lists exactly seven
bni-fetch and worker files, none of which this pack uses). The new code and tests were run in a scratch copy of the floor plus the **code blocks of pack D1** (its sections 4a-4f and 5a-5f), on a throwaway PostgreSQL 15
container (removed afterwards). Nothing ran on staging or production, and nothing in the shared working tree was touched.

1. **Scope (owner ruling).** Layouts only; no role mapping is needed (a chapter with no role links still gets 21 layouts and 125 linked slides; tests `SLAYOUT-HELPER ... no role mappings` and `SLAYOUT-PG the step also works with no role mappings at all`). The role list, the starter slide set and the theme are not touched. Done = the plan's item 3: a chapter created after the merge has starter layouts linked to its slides.
2. **The preset question, decided.** The risk named in the facts file (managed starter layouts shadow the chapter-wide preset) is real but narrower than the facts assumed. Measured with the real resolver: a preset renders only on `video`, `image_slide` and `title_only` slides (`layout-compat.ts:46,67`), so for the other families it does nothing at the floor; with the built-in catalog the three families are 27 of 122 linked slides (video 10, image 8, title-only 9; 17 of the 27 are in the 78-slide starter set; 72 of the 78 starter slides are linked). Choice: accept the shadowing, change neither wizard nor resolver, pin the behaviour with tests, give the owner the decision (H2). Alternatives considered and rejected: link only some families (arbitrary); skip linking where a preset exists (no preset exists at creation); make the resolver let a preset override managed links (it cannot tell a starter link from a link the chapter chose on purpose, and it is the generation path that pack D4 and the rendering depend on). NOT VERIFIED: how a deck actually looks with a preset over linked versus unlinked slides (no deck was generated); what the bulk `target-layout` route offers on a screen.
3. **A defect found by the real database (the one finding that changes the facts).** The facts file counted "about 23 layouts and about 122 slides" from the planner alone. A run against PostgreSQL showed that with the older code's strict equality only 96 of the 122 slides are linked: the layout "BNI — Member identity group" is created but never matches its own planned document, because the stored numbers come back with the last digit changed (`psql` shows the stored value `0.1858407079646018` for the planned `0.18584070796460175`; the cause is probably the Prisma engine's JSON number handling, NOT VERIFIED, the stored value is the measured fact). Without role links it is 93 of 125. The existing PostgreSQL test of the older path only checks the Welcome slide, which has no such numbers, so it never saw this; CI does not run the db project. The fix is the tolerance in `managedLayoutDocumentsMatch` (one billionth, relative above 1). It changes the older path too (it now links the slides it used to skip); that is the intent. Mutation M4 proves it.
4. **Where the function lives.** A new file instead of `seedRoleDefaults.ts` (the facts proposed that file). The import graph is not the reason (`chapter-access.ts`, which provisioning already imports, imports `seedRoleDefaults.ts`). The reasons: (a) seven existing test files replace `@/lib/seedRoleDefaults` with a fixed export list through `vi.mock` (`api/chapters/__tests__/route.test.ts`, `api/me/chapter-access/__tests__/authorization.test.ts`, `slide-definitions/__tests__/authorization.test.ts`, `slide-definitions/__tests__/r9-add-slide-section-end.test.ts`, `slide-definitions/[slideId]/__tests__/kfix-retention.test.ts`, `role-definitions/__tests__/maintenance-routes.test.ts`, `role-definitions/seed-missing/__tests__/route.test.ts`; found with `git grep`); a function exported from that module would be missing from every such mock, and vitest throws when a missing export of a mock is read, so any suite that ever loads the real creation service next to one of those mocks would break; (b) the wiring test can replace the layout step by mocking one small module without replacing the legacy seeding module; (c) it gives D6 and the rebuild's planned starter-kit work (WP-15 N9) one named seam. `seedDefaultSlides` keeps its behaviour; the existing 13 tests are the proof and mutation M7 shows they cover the call.
5. **Position of the call and rollback.** Directly after `copyActiveRoleDefaults`, before the onboarding initializer and the receipt, inside the existing transaction. A layout failure fails the creation with the original error and writes no receipt (test `SLAYOUT-WIRE a failing layout step ...`); an initializer failure after the layout step rolls the layouts back (test `SLAYOUT-PG a later failure ...`, which makes the initializer read the layout count inside the transaction). The replay path returns before the step (test `SLAYOUT-WIRE a replayed request ...`). The wiring test uses the direct administrator authority; the public-signup (onboarding) path is covered by the PostgreSQL test with a failing initializer and by the existing onboarding test of `chapter-provisioning.pg.test.ts`, which passes with the step in place.
6. **Time limit.** `provisionChapterOnce` passed no options, so Prisma's default interactive-transaction limits apply (documented by Prisma, not set anywhere in this repo; NOT VERIFIED here). The layout step issues `4 + (number of layouts)` statements (counted with Prisma's query log: 27 for the 23-layout case); the whole creation issues 52 statements (the log includes BEGIN and COMMIT), 27 of them the layout step. A longer explicit limit can only turn a previously failing creation into a succeeding one, never the reverse; the value is the one `role-default-versions.ts` uses for its transactions. NOT VERIFIED: behaviour under load on the production VM. No duration is quoted on purpose.
7. **Existing chapters.** Not repaired (staging "QA Test" and everything created before the merge), as the plan's WP-15 MR-5 scope also forbids. The function is idempotent and local, so a later per-chapter run is possible; no script or button is built.
8. **Dependency on D1, named exactly.** The code of this pack does not depend on D1. Only the PostgreSQL file does: it imports `initializeRoleDefaultsFromCatalog(actorUserId: string, db: PrismaClient): Promise<RoleDefaultSnapshot>` from `src/lib/roles/role-default-versions.ts` (D1 section 4b) to create version 1, and the fixture recipe of §6d is the one of D1 section 6d (`db push` plus lines 141-188 of the role-defaults migration) with other names and ports. §2 checks that D1's file `src/lib/roles/catalog-default-source.ts` and that function exist on `gitlab/next`. Built on the D1 pack text as read (1276 lines; its code blocks 4a-4f and 5a-5f were re-extracted and compared and are unchanged since they were first applied). If D1's function is renamed or its signature changes in review, only the PostgreSQL file and the §2 grep need updating. D1's branch name is used by the §2 search for its merge commit: `feat/defaults-first-time-setup`. The base check works without knowing D1's merge SHA: it finds the merge commit by its message, checks the anchor files **both** before D1 (floor to the commit before D1) and after D1 (D1's merge to `next`), and was exercised on a simulated history for four cases (all good; an anchor changed after D1; an anchor changed before D1; D1 not merged). One thing in D1's own base check, for its reviewers: the command contains a literal `\n` between `Dockerfile` and `scripts/seed-role-default-version.ts`, which git reads as a path called `\n`; it does no harm but that file is then not part of the check.
9. **Overlap with D3a, D3b, D4, D6.** None of the 6 files, and none of the anchor files, is in D3a's 19 files (`src/lib/export`, `src/lib/designations`, `src/lib/roles/role-defaults-export.ts` and its test, the Assignments page, `RoleDefaultsEditor.tsx` and its test, three hooks) or in D4's 14 (the generator, the auto-generate and job routes, the Slide Manager page and panel). `src/app/(dashboard)/[chapterSlug]/slide-manager/page.tsx` is cited only for the UI strings of the Human steps and is deliberately not in the anchor list, because D4 edits it. D6: the seam is in §1. D5 (demo chapter): a demo chapter created through the normal creation path gets starter layouts, so D5's sample deck will render managed layouts on the three direct families; D5 needs no change for that.
10. **Pack 16 (SEC-2, ON HOLD) and `chapter-provisioning.ts`.** Pack 16's C6b makes three edits there: it replaces the `settings:` line in `createFreshChapter`, adds `import { applyNewChapterMemberAccess } from "@/lib/ux/new-chapter";` below the `./role-default-versions` import, and adds a call between the receipt `create` and the notification `create`. This pack's edits are an import after the `@/lib/chapter-access` import (line 4), one call after `copyActiveRoleDefaults`, a constant after `DELIVERY_KEY_VERSION`, and the second argument of `$transaction`: no shared line and no shared hunk, so if pack 16 is ever resumed its edits apply with line offsets only (`git apply` tolerates those). Its source-text test `creation-paths.test.ts` checks the order replay exit, receipt, hook, notification: this pack's call is before the receipt, so the order holds; its allow-list of Chapter creators counts lines matching `chapter.create|createMany|upsert(`: the new file has none (checked with `grep`). One follow-up for a resumed pack 16: its hook import (`@/lib/ux/new-chapter`) would be loaded for real by this pack's wiring test, so pack 16 must add one `vi.mock("@/lib/ux/new-chapter", ...)` line to `chapter-provisioning-layouts.test.ts`. Pack 16 is not edited by this pack.
11. **Neighbouring suites run.** The existing PostgreSQL suites `role-default-versions.pg.test.ts` (12 tests), `chapter-provisioning.pg.test.ts` (6) and `managed-starter-layouts.postgres.test.ts` (2) pass with this pack's code in place (27 with this pack's 7). The writer's port 55457 was held by another container, so `chapter-provisioning.pg.test.ts` was run from a scratch copy with only its port guard changed; the pack's recipe maps 55457 as that file requires. S1.7's `src/app/api/chapters/__tests__/provisioning.pg.test.ts` (the creation route on a real database) was NOT run: its first check reads the server's own address and port (`127.0.0.1:55471`) from inside the server, which a published container port cannot satisfy (tried with a throwaway container: it stops at that check, with and without this pack's code). From reading, it asserts only `slideDefinition.count > 0` for the layout-relevant part and its 503 path writes nothing, so it should stay valid; the review team runs it where its fixture exists. Also run once, outside the pack: this pack's PostgreSQL file with the production statistics-guard triggers of migration `20261020000100_k6_1_stats_revision` loaded into the fixture (7 of 7 pass), because those triggers fire on every `SlideDefinition` insert and update; the recipe of §6d does not load them.
12. **Counts recomputed, not copied.** 6 files, 40 + 5 + 7 tests, 45 in the green node run, 55 in the regression run (6 + 13 + 22 + 4 + 8 + 2), 27 in the four-file PostgreSQL run (7 + 2 + 12 + 6), red 3 failed | 2 passed (5) and 6 failed | 1 passed (7), the mutation counts: all from real runs in the scratch copy with the commands as written here. Layout and slide counts (23 / 122 / 8; 21 / 125; the Kronos version 23 layouts / 124 slides; 27 direct-family slides, 17 of them in the starter set) are computed with the real planner and catalog. The vitest filter `managed-starter-layouts.test` also matches `apply-managed-starter-layouts.test.ts` (a filter is a piece of the path), which is why §6c uses `__tests__/managed-starter-layouts.test`; every command in §6 was checked with `vitest list --filesOnly`.
13. **Gate runs.** `eslint` on the six files: clean (0 warnings). `tsc --noEmit` on the whole scratch copy: no error in any file of this pack or of D1; 41 errors remain, all in three files this pack does not touch (`src/lib/import/html-parser.ts` and two sponsor tests) because the writer's `node_modules` lacks the package `cheerio`. NOT RUN by the writer: `npm run build` (her gate).
14. **Staging and the layout picker are still NOT VERIFIED.** The earlier staging check left the picker look blocked, so the before-state is expected from code only (`slide-manager/page.tsx` lines 1824-1860: the empty list shows "No saved layouts yet — define custom layouts in the Layouts section first."). The Human steps H1 give the look, behind the owner's go for one scratch chapter. Staging's active defaults are the Kronos version (67 roles); the planner gives 23 layouts for it as well (checked from the two fixture files), so the same N is expected there. The UI strings in H1 were read from the code at the floor, not seen on screen.
15. **Line endings.** The floor's files have LF in git; the diffs were also applied with `git apply` on a checkout with Windows line endings (`core.autocrlf=true`) and applied cleanly.
16. **No new dependency, no unpinned version added.** Existing unpinned entries in `package.json` are not touched by this pack.
17. **Hostile inputs.** `managedLayoutDocumentsMatch` is the only new parsing-like code; its table of cases covers NaN, a number against its text, null against an object, an array against an object, arrays of different length, objects with different key sets (including a key that is present with the value `undefined`), reordered keys, nested differences, and numbers one millionth apart (not equal) versus a few ulps apart (equal). The function itself takes only internal ids. No new input reaches a route, so no route test is added.
18. **Title Case and text.** No visible text is added; the layout names (`BNI — <name>`) are the existing catalog's and are not changed.
19. **Facts-file items not acted on.** Its proposal to edit `chapter-provisioning.pg.test.ts` and `provisioning.pg.test.ts` is replaced by a new PostgreSQL file (fewer edits to files other packs and the S1.7 fixture depend on); its proposal to add a case to `seedRoleDefaults.test.ts` is dropped so that file stays the unchanged proof of the move; its open question 6 (the stale docstring in `ppt-service/slide_templates.py`) is out of scope and untouched.
