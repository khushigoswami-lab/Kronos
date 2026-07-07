# Prompt: Fix Seating Roster Import (Matching + Excel Support)

> Copy everything below this line and hand it to a fresh implementing agent.

---

Execute a single, self-contained task: fix the seating roster importer's overly-strict name matching, add Excel upload support, and move from all-or-nothing to partial-success import. This is the full implementation of `docs/plans/2026-07-04-seating-csv-excel-import-fix.md` — read that file in full before starting; this prompt summarizes it into an execution-ready brief but that doc has the complete rationale.

**Context**: Kronos (Next.js 16 + React 19 + Prisma 5) is a BNI chapter-management tool. Its existing `/seating` page has an "Import CSV" feature (`src/app/api/chapters/[chapterId]/seating/import-csv/route.ts` + `src/components/seating/ImportCsvDialog.tsx`) that lets an admin bulk-assign seats from a spreadsheet export. **This is a real production bug**: a real chapter's import failed on 19 of its actual active roster members (confirmed via screenshot), purely because the matcher does a raw case-sensitive string comparison with no normalization — "KINNARI SONI" (CSV, all caps) doesn't match "Kinnari Soni" (DB, Title Case), even though it's the same person. The importer is also CSV-only today, and rejects the entire file if even one row fails to match.

**Do not touch**: the PPT generation pipeline already correctly uses the published seating order for the Weekly Presentation and Referrals & Testimonials slides (`src/lib/ppt/generators/rules-based.ts:66,170,275`, via `loadPublishedSeatingMembers()`). That is already working — nothing in this task should change it. Fixing the import is enough; the downstream PPT behavior follows automatically once a correct seating order can actually be published.

**Hard constraint — do not violate**: this project has a standing rule against fuzzy/approximate name matching (see `CLAUDE.md`: "Exact-match member names — no fuzzy matching anywhere — Mansi/Mani burn from earlier"). Everything below is *deterministic normalization of the same identity* (case, whitespace, punctuation, title prefixes) — never a similarity/distance-based match that could conflate two different real people. If you find yourself reaching for a fuzzy-matching library or a Levenshtein-distance threshold, stop — that is explicitly not what this task is asking for.

**Goal — four changes to the same route + dialog**:

**1. Fix name matching** — reuse the existing `titleCaseName()` function (`src/lib/utils/title-case-name.mjs`, already used elsewhere in this codebase at BNI import time — do not reimplement it) plus one new helper:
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
Apply `matchKey()` to **both sides** of the comparison — the DB's `"${firstName} ${lastName}"` and the CSV's raw name — so "CA Saharsh Gandhi" (CSV) and "Saharsh Gandhi" (DB) resolve as the same person regardless of which side has the title. **Verify during implementation** (don't assume): check whether any real `Member` row already has a title fragment baked into `firstName` from a historical import — since `matchKey()` runs on the DB side too, this should resolve correctly either way, but confirm against real data.

**2. Handle "VISITOR" as a real placeholder, not a match failure** — before member-name resolution, check each row's name against `/^visitor$/i`. If it matches, skip name lookup entirely and create that seat with `isVisitorAnchor: true` (the field already exists on `SeatingAssignment`, it's just hardcoded to `false` today — never populated) and `memberId: null`. Verify the correct `SeatAssignmentType` enum value for an anchored-but-personless seat before picking one (check how `isVisitorAnchor` is consumed elsewhere, e.g. in the seating UI or PPT pipeline, for the intended convention).

**3. Partial-success import** — split validation into two tiers:
   - **Structural errors** (invalid seat number, missing required columns, two rows claiming the same seat *number*) — unchanged: still a 400, nothing written.
   - **Resolution failures** (name doesn't match after normalization and isn't "VISITOR"; or a member is claimed by more than one row — keep the first, skip later ones) — no longer block the whole file. These rows are excluded from the write; everything else still imports. Response becomes `{ data: created, imported: N, warnings: [{ row, message }] }` with 201, instead of a blocking 400.
   - If literally every row fails resolution, still return 400 — an import that saves nothing shouldn't report success.

**4. Excel support** — accept `.csv`, `.xls`, `.xlsx`:
   - Change the route from today's `{ csv: string }` JSON body to `multipart/form-data` (a `file` field) — Excel is binary, JSON-string transport doesn't work for it.
   - Detect format from the uploaded buffer using the same magic-byte sniffing already implemented in `src/lib/import/excel-parser.ts` (reuse or export its `detectFileFormat()` rather than duplicating the logic).
   - For `.xls`/`.xlsx`, parse with the `xlsx` library (already a dependency) into the same `{ seat, member_name }` row shape the existing `parseAndValidateCsv` expects — reuse its `HEADER_ALIASES_SEAT`/`HEADER_ALIASES_MEMBER` header-matching unchanged.
   - For `.csv`, unchanged — still Papa.parse.
   - In `ImportCsvDialog.tsx`: update the file picker's `accept` attribute to `.csv,.xls,.xlsx`, switch the fetch call to send `FormData` instead of a JSON body, and render the `warnings` list (seat + name) alongside the success count after a (possibly partial) import — so the admin can see exactly which rows still need attention without re-uploading the whole file.

**Files**:
- MODIFY: `src/app/api/chapters/[chapterId]/seating/import-csv/route.ts` — matching fix, VISITOR handling, partial-success response, multipart/Excel parsing
- MODIFY: `src/components/seating/ImportCsvDialog.tsx` — file picker accepts Excel, FormData upload, warnings display
- Test: `src/app/api/chapters/[chapterId]/seating/import-csv/__tests__/route.test.ts` — an existing test file already covers this route; extend it, don't replace its existing coverage

**Explicitly out of scope for this task**:
- Any change to the PPT generation pipeline or `loadPublishedSeatingMembers()` — already correct, do not touch.
- Any fuzzy/similarity-based matching of any kind (see Hard Constraint above).
- New UI pages, new database fields/migrations (this task uses only the existing `isVisitorAnchor` field, already in the schema).
- Manual per-row correction UI for warning rows beyond just displaying them — the admin fixes their source file or uses the existing manual seat-assignment UI on `/seating`, no new inline-edit feature is being built here.

**Skills**: Use `superpowers:using-superpowers` first, then `superpowers:test-driven-development`, `superpowers:verification-before-completion` before reporting done. No design/UI-styling skills needed — this is a fix to an existing dialog, not new visual design.

**Pre-commit gate** (must pass before committing):
```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

**Verification** (do these before reporting done):
1. Build a test fixture reproducing the real screenshot's 19 name-formatting variants (ALL CAPS, "Dr." spacing variants, trailing periods, lowercase first letters) against a matching set of `Member` rows — confirm all 19 now resolve correctly.
2. A CSV with "CA Saharsh Gandhi" matches a DB member stored as "Saharsh Gandhi", and vice versa.
3. A row with "VISITOR" (case-insensitive) creates a visitor-anchor seat instead of a resolution error.
4. A file with 50 valid rows and 1 genuinely-unmatched name imports the 50 and reports exactly 1 warning — does not reject the whole file.
5. A file with a structural problem (missing required column, invalid seat number) still returns 400 and writes nothing.
6. The same fixture saved as `.xlsx` instead of `.csv` produces an identical import result.
7. Publish the resulting seating order and generate a PPT deck — Weekly Presentation and Referrals & Testimonials slides show the correct seating order (confirms existing downstream wiring is unaffected).
8. Cross-chapter access is still rejected (existing check, must remain unaffected).
9. `npm run build` succeeds with no new errors or warnings.

**Commit** with a message like `fix: normalize seating CSV/Excel name matching, add partial-success import + Excel support` (plus the `Co-Authored-By` trailer per house convention — check `git log` for the exact recent format before committing).

Report back with: what you built, the verification results above, and explicit confirmation that the PPT generation pipeline was not modified.
