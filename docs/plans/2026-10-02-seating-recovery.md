# Seating Recovery Implementation Plan

> **For agentic workers:** use the worktree, test-driven development and verification skills. Execute the tasks in order. Follow `docs/AGENT_EXECUTION_GUIDE.md`, using verified current hosts and branches rather than its historical examples.

**Status:** implementation authorized by the user on 2026-10-02 and verified locally. Live activation and workbook restoration are pending release review. See `2026-10-02-seating-verification.md` for evidence and remaining decisions.

**Goal:** make member selection, explicit locks, XLSX import and shuffle reliable on `/kronos/seating`, and resolve the chapter in its URL correctly, before the other seven BNI changes.

**Architecture:** repair the existing seating feature. Retain its chart, draft/published orders and layout settings. Use explicit API serialization, server validation, guarded transactions and an import preview. Avoid a seating redesign or new reservation model.

**Tech stack:** existing Next.js, React Query, Prisma, Zod, XLSX, Vitest and Playwright dependencies.

**Spec:** the binding requirements below incorporate the user's latest answers. They replace earlier proposals to preserve visitor anchors or vacancy reservations.

## Binding requirements

- Seating contains members only. `VISITOR`, `Vacant Category` and blank workbook cells produce no seating assignments or reservations. Match these labels after trimming, collapsing whitespace and ignoring case.
- Preserve the original seat numbers of actual member rows; excluding a nonmember row must not silently move another member to a different numbered position. Available physical positions still come from the chapter layout.
- Selecting an already seated member swaps occupants when the target is occupied, or moves the member when the target is empty. Both affected seats must be unlocked. A locked source or target blocks the operation with an explanation.
- Only an explicit person lock or role lock protects a member from shuffle. Import does not lock members automatically.
- Shuffle includes all active chapter members, including those not already assigned. Each eligible member appears exactly once. Report insufficient capacity without saving a partial result.
- Sort the complete member picker by displayed full name, case insensitive, then member ID for a stable tie break. Fetch every required roster page.
- Import never creates member records. Exact normalized matches can be selected automatically only when they identify one eligible member. Aliases, spelling differences, ambiguous matches and repeated members require visible resolution.
- Do not silently delete, merge or deactivate the placeholder member records created by the old importer. Reconcile those records against genuine chapter members before the final live shuffle; preserve any score/history relationships.
- Save errors remain visible in the seat editor. Show saving state, prevent overlapping mutations, and close the editor only after successful persistence.
- Published orders remain read only. Validate member identity, chapter ownership, seat bounds, uniqueness and lock consistency before saving, importing, shuffling or publishing.
- Use native local commands and SSH; no MCPs. Keep all other BNI fixes parked.

## Confirmed RCA

Evidence was gathered against the deployed `c6e6066e` source and the staging Kronos chapter, not the old root checkout.

1. `useSeating.ts` submits nested `member` and `role` objects. The PUT schema expects flat `memberId` and `roleDefinitionId`. Zod strips the nested fields, and the replacement transaction saves null IDs. This must be fixed before another import.
2. The chart synthesizes missing empty seats, but `applyAssign()` refuses to create an assignment for a missing seat. Choosing a member can therefore submit an unchanged draft.
3. Already seated members are disabled in the picker. The required move/swap operation does not exist.
4. A corrupted person lock without a member cannot be unlocked through the current editor. Role locking also clears the member rather than preserving/resolving the role holder.
5. Shuffle uses only stored assignment rows as available positions. It fills as many as fit and silently omits the remaining active members.
6. Import creates placeholder ACTIVE members, silently skips repeated member IDs, treats `Vacant Category` as a member and locks every imported member. The chart parser also overwrites duplicate seat numbers before validation.
7. The generic member endpoint sorts by surname. The seat picker does not apply full-name sorting.

The read-only audit found a draft with 65 assignments and no member IDs. A code repair will stop further loss; the missing member identities must be restored from the workbook after its conflicts are resolved.

## Task 1: Reliable saving, selection and explicit locks

**Modify:**

- `src/hooks/useSeating.ts`
- `src/types/seating.ts`
- `src/lib/validations/seating.ts`
- `src/lib/seating/seat-editor-logic.ts`
- `src/components/seating/SeatEditor.tsx`
- `src/components/seating/SeatingChart.tsx`
- `src/app/(dashboard)/[chapterSlug]/seating/page.tsx`
- `src/app/api/chapters/[chapterId]/seating/route.ts`
- `src/app/api/chapters/[chapterId]/seating/[orderId]/route.ts`

**Create:** `src/lib/seating/api-contract.ts` for explicit request serialization and consistent resolved order responses.

**Tests:** extend the existing seat-editor and route tests; add `src/lib/seating/__tests__/api-contract.test.ts` and focused editor interaction tests.

- [x] Write regressions for ID preservation through save/schema/read, assignment to a missing position, move, swap, locked-source/target rejection, person lock/unlock and recoverable legacy empty locks. Run them and confirm the current failures.
- [x] Serialize every assignment into explicit flat IDs. Require those fields rather than accepting an accidental nested-only payload. Return the same resolved member/role shape from collection reads, single-order reads and mutations; unwrap `{ data }` correctly in hooks.
- [x] Upsert missing target positions. Make move/swap one operation; retain every unaffected assignment. Clearing a member creates no visitor or vacancy reservation.
- [x] Preserve member identity when locking. Resolve a role to its current chapter holder on the server; an unresolved or conflicting role cannot become a locked empty assignment. Allow legacy invalid locks to be explicitly cleared.
- [x] Validate the complete proposed assignment set before any deletion. Reject duplicate member IDs, duplicate seat numbers, foreign members/roles, out-of-layout seats and incompatible lock fields.
- [x] Carry the draft's `updatedAt` as `expectedUpdatedAt`. In the replacement transaction, claim the matching DRAFT version before deleting assignments. Return HTTP 409 when it changed; the client refreshes and asks the operator to retry the intended edit. Apply this guard to later shuffle/import/publish tasks too.
- [x] Sort the complete local member picker, enable unlocked move/swap choices, await mutation success and display failures. Block concurrent save/import/shuffle/publish actions until the mutation and refreshed draft are available.
- [x] Run the focused tests and a browser check: assign, reload, swap, lock, reload, unlock. A failed save must keep the editor open and leave the draft intact.

**Deliverable:** choosing and locking members persists correctly across reloads. This is the first working milestone.

## Task 2: Members-only XLSX import with reconciliation

**Modify:**

- `src/lib/seating/parse-sitting-arrangement.ts`
- `src/app/api/chapters/[chapterId]/seating/import-csv/route.ts`
- `src/components/seating/ImportCsvDialog.tsx`
- `src/hooks/useSeating.ts`
- Existing parser and import-route tests.

**Create:** `src/lib/seating/import-reconciliation.ts` and its unit tests.

- [x] Write failing cases for excluded labels/blanks, duplicate seat coordinates, repeated members, unmatched names, ambiguous roster names, explicit resolutions, no member creation and transaction rollback on invalid input.
- [x] Retain workbook source row/cell coordinates through parsing. Detect repeated seat numbers before constructing any map. Filter nonmember labels before name matching.
- [x] Add a read-only preview mode to the existing import endpoint. Return accepted rows, excluded row counts and all unresolved issues. Accept a file plus explicit row-to-member and repeated-member seat resolutions for apply; recompute and validate the file server side.
- [x] Match against genuine eligible chapter members. Show name suggestions for operator selection, with member identity and original workbook position. Never select a fuzzy match automatically.
- [x] Require exactly one retained seat for a repeated member. Other occurrences produce no assignment. Do not renumber retained member rows or guess the preferred duplicate seat.
- [x] Remove automatic member creation and import-wide person locking. Apply resolved assignments as FREE, retaining only explicitly supplied valid locks.
- [x] Apply the complete validated import in one guarded transaction. Any unresolved row, stale draft, duplicate identity or capacity error prevents replacement. Return imported member count plus excluded and resolved counts.
- [x] Verify the actual supplied workbook through preview and apply in a test environment, then reload and compare exact member IDs and seat numbers.

### Known workbook conflicts

`C:\Users\Administrator\Downloads\Sitting_Arragement LT19 Sept -26 updated 88 count (2).xlsx`

- 82 member occurrences, representing 78 distinct name strings before canonical identity reconciliation.
- Exclude five `Vacant Category` entries, two visitor labels and the blank numbered positions.
- Explicitly choose the retained seat for Dhaiwat Shukla (1/33), Jigar Shah (2/72), Vivek Kachhadiya (8/20) and Abhisek Mandhania (11/23).
- Resolve short names and spelling differences to existing canonical member IDs in the preview. Do not use the previously auto-created placeholder identities as substitutes for those members.

**Deliverable:** the workbook produces a reviewable member-only draft without silently skipped member rows or new roster records.

## Task 3: Complete shuffle, safe publication and verification

**Modify:**

- `src/lib/seating/randomize.ts`
- `src/app/api/chapters/[chapterId]/seating/[orderId]/randomize/route.ts`
- `src/app/api/chapters/[chapterId]/seating/[orderId]/publish/route.ts`
- `src/components/seating/ShuffleButton.tsx`
- Existing randomize and publish tests.

- [x] Write failing tests for sparse drafts, all active members, explicit lock preservation, insufficient capacity, duplicate roster IDs and impossible avoidance constraints. Check that every error leaves the draft unchanged.
- [x] Derive available positions from the configured chapter layout rather than only existing assignment rows. Remove visitor-anchor exclusion from the member-only workflow. Preserve explicit valid locks and allocate all remaining eligible active members once.
- [x] Before randomization, compare member demand with unlocked capacity. Abort with required/available counts when insufficient. Detect an avoidance pair fixed in adjacent locked positions before retrying; report unresolved constraints without saving.
- [x] Validate the final result and use the guarded transaction. Persist member assignments and valid locks; unused capacity must not create visitor/vacancy records.
- [x] Exclude legacy importer-created identities from the seating pool using their known `@seating.placeholder` marker. Preserve roster records, statuses and history. Any later roster reconciliation needs a separate reviewed correction; this seating repair does not merge or deactivate members.
- [x] Apply the same identity, uniqueness, chapter, lock and seat-bound validation at publish. Reject corrupted drafts.
- [x] Run lint, TypeScript, relevant tests, the required unit suite and production build. Review the seating-only diff against the requirements.
- [ ] Verify on staging: workbook preview -> resolve -> import -> reload -> move/swap -> lock -> shuffle -> reload -> publish. Compare total, distinct and non-null member IDs and confirm every explicitly locked member retained their seat.
- [x] Generate and download one PPT to confirm the existing seating consumers still receive the intended member order. Investigate a failed ordering check before declaring completion; do not include the unrelated seven fixes in this release.

**Deliverable:** shuffle includes the complete genuine active roster, preserves explicit locks, and publishes a valid member-only order.

## Task 4: Resolve chapter URLs and switches consistently

Added after the owner reported `/kronos/seating` showing Kronos1 and no selected chapter.

**RCA:** the chapter GET and shared route resolver included both `kronos` and `test-kronos` in an unordered OR query. The live read-only query returned Kronos1 (`test-kronos`) for `kronos`. The provider displayed that returned chapter while withholding its ID because its slug disagreed with the URL. Uncancelled requests could also replace a newer selection, and next-auth's changing update callback caused reloads during ordinary session polling.

**Modify:** shared chapter resolver, chapter GET, `ChapterContext`, `ChapterSelector` and the chapter dashboard layout. Add focused tests at each layer.

- [x] Resolve UUIDs by ID and slugs by normalized exact slug. A missing, inactive or inaccessible route must return its own error; it must not select a different chapter.
- [x] Give an explicit chapter URL precedence over stored/default chapter selection. Default selection on a bare route uses an ACTIVE chapter.
- [x] Abort obsolete requests and guard all state, storage and session side effects by the current request generation.
- [x] Hide previous chapter data immediately during navigation. Gate page content on completed chapter resolution; show an explicit error and Retry button when lookup fails.
- [x] Reset page-local forms and seat selections when the chapter ID changes. Retain chapter-scoped query keys.
- [x] Mark the destination before changing a supporting-admin session; navigate only after the returned session confirms that chapter. Recover rejected requests or session updates by retrying the current URL.
- [x] Depend on session identity fields rather than session object/callback identity. Verify ordinary session polling preserves an open seat editor.
- [ ] Verify the deployed two-chapter flow: direct URLs, selector, reload, back/forward, isolated rosters, delayed responses and failed-request recovery.

**Deliverable:** the URL, selector and page data identify the same chapter, with a retryable error when that chapter cannot load.

## Execution and release boundary

Start implementation from a freshly verified `next` baseline in a new seating worktree. Preserve the dirty root checkout and the parked weekly-media worktree. Recheck upstream and deployed state because the RCA baseline may have moved.

Implement Task 1 first, then Task 2 and Task 3 in the same seating branch. Repair and verify the code before restoring the corrupted live draft. Keep a snapshot of the current draft, layout and related roster records before any live data change. Use the current staging release procedure; the earlier PPT pipeline bypass is not blanket authorization for subsequent deployments.

## Completion criteria

- Every selected member survives a reload; empty-position assignment and unlocked move/swap work.
- Explicit locks survive shuffle and can be removed; corrupt legacy locks can be recovered.
- Member picker is alphabetical by displayed full name and includes the full eligible roster.
- Visitor, vacancy and blank workbook rows create no seating assignments or reservations.
- Import lists every conflict and applies only after resolution; no member is silently omitted or created.
- Shuffle includes each eligible active member once, or returns an actionable error with no draft change.
- Invalid or stale saves/imports/shuffles/publications cannot replace a valid draft.
- Published seating and the downloaded PPT pass the end-to-end checks.
- Direct chapter URLs, selector switches and browser history show the matching chapter and its own members.
