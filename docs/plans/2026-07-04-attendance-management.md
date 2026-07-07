# Attendance Management

> **Plan date**: 2026-07-04
> **Status**: Planning complete — ready for execution.
> **Scope**: A new `/attendance` page letting a `CHAPTER_ADMIN` mark per-meeting attendance (Present/Absent/Sub) for their roster, plus a same-page exportable report.
> **Feature Log entry**: [2026-07-03-enterprise-multi-chapter-platform.md](2026-07-03-enterprise-multi-chapter-platform.md) §7.5 — new entry, Planned.
> **Explicit non-goal**: this does **not** touch the existing scoring engine. `RawActivityData.attendanceRate`/`attendanceCount` (sourced from BNI PALMS/SLIPS scrapes, used by `src/lib/scoring/metrics/attendance.ts`) is untouched — this plan adds a parallel, purely operational attendance record, not a replacement data source for scoring.

## Context

Kronos already has an "attendance" concept, but only as a monthly rate imported from BNI's own scrape (`RawActivityData.attendanceRate`), used exclusively to compute the scoring engine's attendance metric. There is no per-meeting, per-member marking system anywhere in the codebase — confirmed by reading `prisma/schema.prisma` in full (no `AttendanceRecord`-shaped model exists) and grepping the whole `src/` tree for "attendance" (41 matches, all either scoring-engine code or the import pipeline that only updates *existing* members' monthly stats).

This plan builds a real, weekly, per-meeting attendance register: an admin opens the page, sees every active member defaulted to Present, flips the few exceptions (Absent/Sub), and can export a named breakdown report for that date. Designed via `superpowers:brainstorming`, verifying every reusable pattern against the real codebase before designing around it (seating-order helper, per-row autosave convention, existing CSV/PDF export mechanics) rather than inventing new ones.

## Confirmed starting facts (verified, not guessed)

- No `AttendanceRecord`-shaped model or `Present`/`Absent`/`Sub` enum exists today — confirmed by reading the full `prisma/schema.prisma`.
- Member ordering "by seating order" (the house convention per `CLAUDE.md`: *"R&T + Weekly follow seating order, not alphabetical"*) is implemented today only inside the PPT pipeline, via `loadPublishedSeatingMembers(chapterId)` + `mergeSeatingWithActive()` in `src/lib/ppt/seating-members.ts:30-51` — queries the chapter's currently `PUBLISHED` `SeatingOrder`, orders assignments by `seatNumber asc`, then appends any active members missing from that seating order. Confirmed by reading the file; currently only called from `src/lib/ppt/generators/rules-based.ts` and `src/app/api/ppt/auto-generate/route.ts`, but nothing prevents reuse elsewhere.
- The house per-row "autosave on click/blur" pattern is `MaxPerSlideInline`'s `commit()` function and `handleDisplayModeChange` in `src/app/(dashboard)/assignments/page.tsx`, both calling `useUpdateRole.mutateAsync(...)` then relying on `onSuccess: () => queryClient.invalidateQueries(...)` — no optimistic cache writes anywhere in this codebase's mutation hooks (confirmed in `useMembers.ts`, `useActivityData.ts`, `useRoleDefinitions.ts`). This plan's per-member toggle follows the exact same shape.
- `src/components/ui/date-picker.tsx` exports a reusable `DatePicker` (`value`/`onChange` as `YYYY-MM-DD` strings, built on `Calendar` + `Popover`), already imported in three places (`GenerateDeckPanel.tsx`, `ProfileForm.tsx`, `ppt-builder/page.tsx`). Reused as-is, no new date picker built.
- `src/lib/export/csv.ts` and `src/lib/export/pdf.ts` are both **pure client-side** — no server-side PDF/CSV generation exists anywhere in this codebase. CSV uses `papaparse` to build text, wraps it in a `Blob`, and triggers a download via a temporary `<a download>` element. "PDF" export is actually: open a new browser window, write print-styled HTML into it, call `window.print()` — the user's browser handles the actual PDF creation via "Save as PDF" in its print dialog. Both take data that's already been fetched client-side; neither makes a dedicated export API call. Confirmed by reading both files in full.

## Locked decisions (confirmed with the user across this brainstorming session)

| Decision | Choice |
|---|---|
| Relationship to existing scoring attendance data | Fully separate, operational-only. The BNI-scrape-sourced `RawActivityData.attendanceRate` keeps powering scoring exactly as today; this feature's data never feeds into or overrides it. |
| Who can mark attendance | `CHAPTER_ADMIN` only for v1 — consistent with how most admin pages work today (Scoring System, Seating, etc.). Extending to specific `LT_MEMBER` roles (e.g. Secretary) is a natural fast-follow once the still-unresolved LT_MEMBER access-isolation gap (see the master implementation plan's Hard Rule #9 / Open Items) is resolved — explicitly not blocking this feature. |
| Member ordering on the page | Seating order (via the existing `loadPublishedSeatingMembers` + `mergeSeatingWithActive` helpers), not alphabetical — matches the house convention. |
| Meeting date selection | Manual `DatePicker`, no default/auto-pick of "today" or "this week" — admin explicitly picks any date, past or present, every time. |
| Default status | Present. Nothing needs to be clicked for a member who attended — only exceptions (Absent/Sub) require action. |
| Storage model | **Exceptions-only.** Only `ABSENT`/`SUB` rows are ever written. No row for a member on a given date means Present, implicitly. Marking someone back to Present **deletes** their row rather than writing a third enum value. Chosen over "one row per member per meeting always" specifically because most members attend most weeks — this keeps writes and row counts proportional to actual absences, not roster size × meeting count. |
| "Bulk attendance update" meaning | Mark-all-then-flip-exceptions: the page's default render already shows every member as Present (no button needed to reach that state); a "Reset all to Present" button bulk-deletes all exception rows for the selected date, for correcting a mismarked sheet. No multi-select-and-apply UI. |
| "Substitute (Sub)" detail | Status only — no name of who the substitute was is captured in v1. |
| Reports | No separate reports page/tab. The report is a same-page "Export Report" action: takes whatever's currently on screen for the selected date, splits it into three named lists (Present/Absent/Sub), and downloads it as CSV or PDF — mirroring the existing Traffic Lights export's two-button pattern (`exportToCSV`/`exportToPDF`), reusing the same underlying mechanics (papaparse+Blob for CSV, print-window for PDF) via two new sibling files rather than modifying the existing Traffic-Lights-specific ones. |
| Module gating | New paid, gateable `Module` — **not** `CORE_MODULE`. This is a genuinely new addition to the `MODULE_KEYS` list already locked into `2026-07-03-self-service-signup-and-plan-entitlements.md` and the master implementation plan (was 7 modules, becomes 8) — both docs are updated as part of this plan (see §6 below). |
| Module naming | Key `"attendance"`, display name **"Meeting Attendance"** — deliberately not "Attendance" alone or anything overlapping "Scoring & Attendance" (the existing display name of the unrelated `scoring-system` module, which is about the scoring engine, not this feature). Flagged explicitly here since both modules will sit side-by-side in the same catalog and a name collision would confuse a chapter admin deciding what to purchase. |

## 1. Data model

```prisma
enum AttendanceStatus {
  ABSENT
  SUB
}

model AttendanceRecord {
  id             String           @id @default(uuid())
  chapterId      String
  chapter        Chapter          @relation(fields: [chapterId], references: [id], onDelete: Cascade)
  memberId       String
  member         Member           @relation(fields: [memberId], references: [id], onDelete: Cascade)
  meetingDate    DateTime         // date-only semantics, stored at midnight UTC
  status         AttendanceStatus // no PRESENT value — absence of a row IS present
  markedByUserId String           // plain field, no relation — matches RawActivityData.importedBy's existing convention
  markedAt       DateTime         @default(now())
  updatedAt      DateTime         @updatedAt

  @@unique([memberId, meetingDate])
  @@index([chapterId, meetingDate])
}
```

Add the back-relation to `Member`:
```prisma
model Member {
  // ...existing fields unchanged...
  attendanceRecords AttendanceRecord[]
}
```

Schema-additive, explicit DOWN SQL comment block per house convention:
```sql
-- DOWN
-- DROP TABLE "AttendanceRecord";
-- DROP TYPE "AttendanceStatus";
```

## 2. `/attendance` page (new)

`src/app/(dashboard)/attendance/page.tsx`:
- `DatePicker` at the top (reusing `src/components/ui/date-picker.tsx`), empty by default — nothing else renders until a date is picked.
- A summary strip showing Present/Absent/Sub counts for the selected date, computed client-side as `presentCount = totalActiveMembers - exceptionRows.length`, then `absentCount`/`subCount` from the exception rows themselves.
- The member list, ordered via `loadPublishedSeatingMembers(chapterId)` + `mergeSeatingWithActive()` (reused directly from `src/lib/ppt/seating-members.ts` — not PPT-specific despite its current file location).
- Each row: member name + a 3-way segmented toggle (Present/Absent/Sub) using existing `src/components/ui` primitives (`ToggleGroup` or equivalent button-group already in the design system — verify exact component name at implementation time), pre-selected from the fetched data.
- "Reset all to Present" button above the list.
- "Export as CSV" / "Export as PDF" buttons, matching the Traffic Lights page's two-button pattern exactly.

## 3. API routes

`src/app/api/chapters/[chapterId]/attendance/route.ts`:
- `GET ?date=YYYY-MM-DD` — returns active members (ordered per §2) with each member's status: `"ABSENT"`/`"SUB"` if an `AttendanceRecord` row exists for `(memberId, date)`, else `"PRESENT"` (implicit, no row).
- `PUT` body `{ memberId, meetingDate, status }` — if `status === "PRESENT"`, delete any existing `AttendanceRecord` row for that `(memberId, meetingDate)`; otherwise upsert one with the given `status` and `markedByUserId` set from the session. This single endpoint handles both marking an exception and reverting one — the per-row autosave fires this on every toggle click.
- `DELETE ?date=YYYY-MM-DD` — deletes every `AttendanceRecord` row for that `(chapterId, meetingDate)`, backing the "Reset all to Present" button.

Both routes require session `chapterId === params.chapterId` (existing self-service route-scoping convention, e.g. `scheduling/route.ts`) plus the module-access check described in §6 below (`requireModuleAccess(chapterId, "attendance")`).

## 4. Export (client-side only, no new API call)

New sibling files (not modifying the existing Traffic-Lights-specific ones, since they're tightly typed to `TrafficLightMember` — a different domain):
- `src/lib/export/attendance-csv.ts` — `exportAttendanceToCSV(present: string[], absent: string[], sub: string[], options: { meetingDate: string; chapterName?: string })`, following `csv.ts`'s exact mechanics (papaparse → Blob → temporary `<a download>` link).
- `src/lib/export/attendance-pdf.ts` — `exportAttendanceToPDF(...)` with the same signature, following `pdf.ts`'s exact mechanics (print-styled HTML in a new window, `window.print()`).

Both take data already rendered on the page (the three name lists derived from the `GET` response already in React state) — no new API endpoint, matching how the existing Traffic Lights export never makes its own fetch.

## 5. Access

`CHAPTER_ADMIN` only for v1, matching the existing pattern for most operational admin pages. `SUPER_ADMIN` bypasses as usual. `LT_MEMBER` access is explicitly out of scope until the separately-tracked LT_MEMBER access-isolation gap is resolved (see master implementation plan Hard Rule #9) — revisit then, not before.

## 6. Module catalog — cross-doc updates required

`"attendance"` is added to the `MODULE_KEYS` list wherever it's already locked in:

1. `docs/plans/2026-07-03-self-service-signup-and-plan-entitlements.md` — `MODULE_KEYS` constant (§ "Module catalog").
2. `docs/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md` — `MODULE_KEYS` constant in MR-B, plus the seed data list in MR-A (`prisma/seed-modules.ts`), which gets an 8th row:
   ```ts
   { key: "attendance", name: "Meeting Attendance", pricePerMemberPerTenure: 8, displayOrder: 8 },
   ```
   (Price is a placeholder, like the other 7 — editable later via the Billing page's inline module-price edit surface per `2026-07-03-real-module-subscription-billing.md` §7a.)
3. A new MR-L is added to the master implementation plan for this feature's own build sequence — see that document directly.

Both doc edits and the new MR are applied as part of landing this plan (not left as a dangling TODO) — see Post-merge cleanup.

## Sequencing

1. Schema (§1) first.
2. API routes (§3) depend on §1, plus MR-B's `requireModuleAccess()` helper and the `"attendance"` module-key addition (§6) existing.
3. Page (§2) depends on §3 and the reused `loadPublishedSeatingMembers`/`DatePicker`.
4. Export (§4) depends on §2 (needs the page's rendered data shape to exist first, even though it's a pure client-side add with no data dependency of its own beyond that).

## Pre-commit gate

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

## Verification

- A chapter without the "attendance" module purchased cannot reach `/attendance` (redirected, same as any other gated module) and doesn't see it in the sidebar.
- Opening `/attendance` and picking a date with no prior records shows every active member as Present, in seating order.
- Marking a member Absent creates exactly one `AttendanceRecord` row; marking them back to Present deletes that row (verify via direct DB query, not just UI state).
- "Reset all to Present" removes every exception row for that date in one action.
- "Export as CSV" and "Export as PDF" each produce a report listing the correct named members under Present/Absent/Sub for the selected date.
- A `CHAPTER_ADMIN` can only mark/view attendance for their own chapter; cross-chapter access attempts are rejected.
- The existing scoring engine's attendance metric (`src/lib/scoring/metrics/attendance.ts`) and its inputs (`RawActivityData.attendanceRate`) are provably untouched — no shared code path, no shared table.

## Post-merge cleanup

- Update `docs/plans/2026-07-03-enterprise-multi-chapter-platform.md` §7.5 to `Shipped (date)`.
- Move this file to `docs/plans/archive/2026-07/` once merged and verified in prod, per house convention.
