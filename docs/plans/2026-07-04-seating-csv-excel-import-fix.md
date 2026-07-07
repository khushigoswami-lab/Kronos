# Seating Roster Import: Matching Fix + Excel Support

> **Plan date**: 2026-07-04
> **Status**: Planning complete — ready for execution.
> **Scope**: Fix the seating CSV importer's overly-strict exact-match logic (real production failures, confirmed via screenshot), add Excel (.xls/.xlsx) upload support, move from all-or-nothing to partial-success import.
> **Feature Log entry**: [2026-07-03-enterprise-multi-chapter-platform.md](2026-07-03-enterprise-multi-chapter-platform.md) §7.6 — new entry.
> **Explicit non-goal**: this is not fuzzy matching. Every normalization step below still requires the underlying name to be identical after well-defined, deterministic transforms — never an approximate/similarity match. This project has a standing rule against fuzzy member-name matching (CLAUDE.md: "Exact-match member names — no fuzzy matching... Mansi/Mani burn from earlier") and this plan does not weaken it.

## Context

A real production chapter's seating CSV import (screenshot provided by the user) failed on 19 of its real, active roster members with "No active member matches" errors — plus one entry for the literal placeholder value "VISITOR". Confirmed by reading `src/app/api/chapters/[chapterId]/seating/import-csv/route.ts` in full: matching does `memberKey = "${firstName.trim()} ${lastName.trim()}"` from the DB and compares it, case-sensitively, against the CSV's raw name string — the *only* transform applied is `.trim()`. Every one of the 19 failures in the screenshot is a real roster member whose name is formatted differently in the export than in the DB (ALL CAPS, inconsistent "Dr." spacing, trailing periods, lowercase first letters) — not a genuinely unmatched person.

The importer is also CSV-text-only today (`{ csv: string }` JSON body) — Excel files aren't accepted, even though this codebase already has a proven Excel-parsing pattern (`src/lib/import/excel-parser.ts`, using the `xlsx` library with magic-byte format detection) used for BNI Connect report imports elsewhere.

Separately confirmed (not a gap, no work needed): once a seating order is `PUBLISHED`, the Weekly Presentation (`slide_46_weekly_presentation`) and Referrals & Testimonials (`slide_66_referrals_testimonials`) PPT slides already pull their member ordering from it via `loadPublishedSeatingMembers()` (`src/lib/ppt/generators/rules-based.ts:66,170,275`). The reason this can *look* broken today is purely downstream of the import failures above: a failed/incomplete import means there's no correct published seating order for the PPT to follow — fixing the import fixes this transitively, no separate PPT-side work is needed.

## Confirmed starting facts (verified, not guessed)

- `titleCaseName()` (`src/lib/utils/title-case-name.mjs`) is the existing, canonical name-normalization function already used at BNI import ingestion — it fixes exactly the malformed patterns seen in the screenshot: maps any `Dr`/`DR`/`dr` (dot or no dot) to `"Dr."`, keeps `CA`/`CS`/`LVH`/`LT`/`VP`/`ST`/`BNI`/`IT`/`HR` upper-case, title-cases everything else, splits glued prefixes ("DR.BINNY" → "Dr. Binny", "CSJaymeen" → "CS Jaymeen"), collapses whitespace. This plan reuses it directly rather than reimplementing normalization.
- `SeatingAssignment.isVisitorAnchor: Boolean` already exists in the schema but is hardcoded to `false` by the importer today (`import-csv/route.ts:314`) — never populated from CSV data. It's the correct existing field for the "VISITOR" placeholder case, not a new field.
- `src/lib/import/excel-parser.ts` already handles `.xls`/`.xlsx`/XML-spreadsheet/HTML/CSV format detection via magic bytes, using the `xlsx` npm package — already a dependency, already proven against real BNI Connect exports.
- The importer's current contract is strict all-or-nothing: `parseAndValidateCsv` and the member-resolution loop both return early with a 400 and write nothing if *any* row fails, confirmed by reading the full route.

## Locked decisions (confirmed with the user during brainstorming)

| Decision | Choice |
|---|---|
| Name normalization | Reuse `titleCaseName()` as-is (no reimplementation) to fix case/spacing/dot-glue, **plus** a new `stripLeadingTitle()` helper that removes one leading recognized token (`Dr.`, `CA`, `CS`, `LVH`, `LT`, `VP`, `ST`, `BNI`, `IT`, `HR`) if present — applied symmetrically to both the CSV name and the DB's `firstName + " " + lastName` — so "CA Saharsh Gandhi" and "Saharsh Gandhi" resolve as the same person. Confirmed by the user explicitly: "if there is a CA saharsh gandhi then its fine! and if there is only saharsh gandhi!" |
| "VISITOR" placeholder | Case-insensitive literal match on `"VISITOR"`, checked *before* member-name resolution. Creates that seat with `isVisitorAnchor: true`, `memberId: null` — does not go through name matching at all. |
| Import behavior | **Partial success.** Structural errors (invalid seat number, missing required columns, two rows claiming the same seat number) still block the entire file — these indicate a genuinely malformed export, not a formatting quirk, and blocking is the correct behavior. A name that still fails to resolve *after* normalization no longer blocks the whole file — that row is skipped and reported as a warning; everything else still imports. |
| Duplicate-member-across-rows (same person assigned to 2+ seats) | Follows the same partial-success philosophy: the first occurrence is kept, later duplicate rows for the same resolved member are skipped and reported as warnings — not a full-file block. (Reverses today's behavior, which blocks the whole file on this condition.) |
| File formats accepted | `.csv`, `.xls`, `.xlsx` — reusing the exact `xlsx` + magic-byte detection pattern from `src/lib/import/excel-parser.ts`, not a new parser. |
| Fuzzy matching | Explicitly not introduced. Every step above is a deterministic, reversible transform of the *same* identity — never a similarity/distance-based approximate match. |

## 1. Matching logic (`src/app/api/chapters/[chapterId]/seating/import-csv/route.ts`)

Replace the current `memberKey()` function and its call sites:

```ts
import { titleCaseName } from "@/lib/utils/title-case-name.mjs";

const TITLE_TOKENS = new Set(["DR", "CA", "CS", "LVH", "LT", "VP", "ST", "BNI", "IT", "HR"]);

/** Strips one leading recognized title/designation token, if present. */
function stripLeadingTitle(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return name.trim();
  const first = parts[0].replace(/\.$/, "").toUpperCase();
  if (TITLE_TOKENS.has(first)) {
    return parts.slice(1).join(" ");
  }
  return name.trim();
}

/** Canonical comparison key: titleCaseName() normalization, then strip a leading title token. */
function matchKey(rawName: string): string {
  return stripLeadingTitle(titleCaseName(rawName)).toUpperCase();
}
```

Build the lookup map from DB members using `matchKey(memberKey(m.firstName, m.lastName))` instead of the raw `memberKey(...)`, and look up each CSV row via `matchKey(r.memberName)`. Both sides go through the identical function — this is the symmetry that makes "CA Saharsh Gandhi" and "Saharsh Gandhi" resolve identically regardless of which side the title appears on.

**Verification edge case, flagged not silently assumed**: it's possible a small number of existing `Member` rows already have a title fragment baked into `firstName` from how the original BNI import split the name (e.g. `firstName: "CA"`, `lastName: "Saharsh Gandhi"`). Since `matchKey()` is applied to the DB side too, this is handled correctly either way — but confirm this against real chapter data during implementation rather than assuming the DB is always clean.

## 2. "VISITOR" placeholder handling

Before the member-resolution loop, check each row's `memberName` against `/^visitor$/i`. If it matches, mark that row as a visitor-anchor row (no `memberId` lookup attempted) instead of pushing it into the resolution-error path. At write time, these rows get `assignmentType: "PERSON_LOCKED"` is wrong for a visitor with no person — use `assignmentType: "FREE"` (or whichever existing `SeatAssignmentType` value represents an anchored-but-personless seat; verify against the `SeatAssignmentType` enum's actual intended usage before picking) with `isVisitorAnchor: true`, `memberId: null`.

## 3. Partial-success response contract

Change the route's success/failure shape:
- **Structural errors** (bad seat number, missing columns, duplicate seat *number*) — unchanged behavior: 400, nothing written, `errors: [...]`.
- **Resolution failures** (name doesn't match after normalization, isn't "VISITOR", or is a duplicate-member-across-rows) — no longer block. These rows are excluded from the write; the route returns `201` with:
  ```ts
  { data: created, imported: resolved.length, warnings: resolutionWarnings }
  ```
  where `resolutionWarnings` uses the same `{ row, message }` shape as today's `errors[]`, just non-fatal.
- If **zero** rows resolve (every single row fails), return 400 — an import that saves nothing shouldn't report success.

## 4. Excel support

- MODIFY the route to accept `multipart/form-data` (a `file` field) instead of today's `{ csv: string }` JSON body — Excel files are binary, JSON-string transport doesn't work for them. Detect format from the uploaded buffer using the same magic-byte sniffing already implemented in `src/lib/import/excel-parser.ts` (reuse/export its `detectFileFormat()` if not already exported, rather than duplicating it).
- For `.xls`/`.xlsx`: parse with the `xlsx` library into a row-object array (matching the same `{ seat, member_name }` shape `parseAndValidateCsv` already expects) — reuse the column-header-alias-matching logic (`HEADER_ALIASES_SEAT`/`HEADER_ALIASES_MEMBER`) unchanged, since it should apply the same regardless of source format.
- For `.csv`: unchanged, still Papa.parse.
- MODIFY `src/components/seating/ImportCsvDialog.tsx`: file picker `accept` attribute becomes `.csv,.xls,.xlsx`; switch the fetch call from a JSON body to `FormData`; after a successful (possibly partial) import, render the warnings list (seat number + name) alongside the success count, so the admin can see exactly which rows need manual attention without re-uploading the whole file.

## Sequencing

1. Matching fix (§1) and "VISITOR" handling (§2) first — pure logic changes to the existing CSV-only path, independently testable.
2. Partial-success response contract (§3) depends on §1/§2 (needs the resolution-failure list to report as warnings instead of blocking).
3. Excel support (§4) is independent of §1-3 and could ship separately, but is bundled here since it touches the same route and dialog component — landing them together avoids two rounds of review on the same files.

## Pre-commit gate

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

## Verification

- Re-import the exact roster from the production screenshot (or an equivalent fixture built from those 19 names) — all 19 real members now resolve correctly; zero false negatives.
- A CSV containing "CA Saharsh Gandhi" matches a DB member stored as "Saharsh Gandhi" (and vice versa).
- A row with "VISITOR" creates a visitor-anchor seat, not a resolution error.
- A CSV with 50 valid rows and 1 genuinely-unmatched name imports the 50 and reports 1 warning — does not reject the whole file.
- A CSV with a genuinely malformed structure (missing required columns, invalid seat number) still returns 400 and writes nothing.
- The same fixture file, saved as `.xlsx` instead of `.csv`, produces an identical import result.
- Publishing the resulting seating order and generating a PPT deck shows the Weekly Presentation and Referrals & Testimonials slides in the correct seating order (confirms the existing downstream wiring still works, unchanged).
- A `CHAPTER_ADMIN` can only import seating for their own chapter; cross-chapter access attempts are rejected (existing check, must remain unaffected).

## Post-merge cleanup

- Update `docs/plans/2026-07-03-enterprise-multi-chapter-platform.md` §7.6 to `Shipped (date)`.
- Move this file to `docs/plans/archive/2026-07/` once merged and verified in prod, per house convention.
