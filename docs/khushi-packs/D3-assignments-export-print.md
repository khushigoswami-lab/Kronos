# Task pack D3: Export and print of a chapter's assignments

For: Khushi. Written by the Kronos review session. Risk: Low (browser-only features that read data the page already loads; no API, database, permission or dependency change). Merge: by our review job after its review of each of the two MRs. This handoff contains no delivery dates, clock times, durations or estimates.

Target: `next`. D3a uses §A2’s pinned base. D3b remains unreleased until the review job sends ‘D3b ready’ with `BASE_B` after D3a merges and H0 passes. This handoff governs D3’s scope and release state.

This pack is **two MRs, one after the other** (a deliberate design decision):

| MR | Branch | What it adds | Starts |
|---|---|---|---|
| **D3a** | `feat/assignments-export-print` | "Export CSV" on the Assignments page and "Export Published CSV" on the platform role-defaults list (Global Settings). Part A of this file. | first |
| **D3b** | `feat/assignments-print` | "Print" on the Assignments page (a print view in its own window). Part B of this file. | only when we send you the D3b base SHA after D3a has merged (see §B2) |

Do everything below in order. Everything you need is in this file. If something here does not match what you see in the
code, follow **"If you get stuck"** at the end; do not guess.

Work order for D3a:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup and base check | §A2 |
| 2 | Write all the tests (new files and the test-file edit); run them on the unchanged code (red receipts) | §A5, §A6a |
| 3 | Add the six new source files and make the five edits | §A4 |
| 4 | Rerun: everything green, regression set green; lint, tsc, build | §A6b, §A6c, §A6d |
| 5 | Commit locally, run the mutation proofs, then push and open the MR with the card | §A6e, §A7, §A8 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json`.
  If you ever need to install, it is `npm ci`, never `npm install`.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` (do not run a
  separate install in the worktree; if your worktrees already link or reuse the main `node_modules`, do the same).
  Remove the worktree after the MR merges.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- No SQL, no seed script and no data change against staging or production. No production logins. This pack needs **no
  database at all**.
- Do not run the whole unit suite locally (host capacity rule). The MR pipeline's `unit-tests` job runs it.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts, never push to
  `main` or `next`.
- Title Case for every visible button, column, reason and message text, exactly as given in this pack. Never truncate data
  in an export or in the print view. Member names are copied exactly as stored (no matching, no changing).

## 1. Why and what the user gets
The Assignments page shows each role, its holders and (in a small popover) its linked slides. There is no way to take that
list out of the app: the staging look-through (D0) found that the page header has only the "Download PPT" control and no
export or print control. The owner wants a chapter to be able to hand its role list to a spreadsheet or to paper, and to
export the platform's default role list.

Behaviour (the tests below pin every line):

| Where | New control | Who can use it | What it does |
|---|---|---|---|
| Assignments page header | **Export CSV** | Anyone whose browser loaded all of the page's data: Super Admin, Chapter Admin, a Showrunner, or an LT member who can read the slides. It needs **no** `assignments.manage`; an LT member without slide read access sees the button disabled. | Downloads one CSV file of the **saved** assignments |
| Assignments page header (D3b) | **Print** | Same | Opens a print view in a new window and starts printing |
| Global Settings, next to "Version N" | **Export Published CSV** | Only Super Admin (the whole editor only exists for them: its data comes from `GET /api/admin/role-defaults`, which needs `role-defaults.manage`) | Downloads the **published** role defaults (never the unpublished draft) |

Rules for the Assignments export (they come from the approved design):
- **One row per role**, in this order: Weekly, Monthly, Tenure (each by display order, then name), **inactive roles last**.
- Holders are listed **primary first**, then by their order, then by name; a sub-role goes in brackets: `Asha Rao (Co-Host)`.
- A member's name is written exactly as stored, leading and trailing spaces and non-Latin letters included; the CSV adds
  only the formula guard and the quoting described below.
- A role nobody holds says `Unassigned`.
- A holder whose member is no longer ACTIVE in BNI is marked `[Inactive in BNI - Not on Slides]` (the deck ignores them).
- Linked slides: archived links are left out; the label is the chapter's own slide label, else the catalog label, else the
  slide key; a slide that is switched off ends with `[Disabled]`.
- The controls are **outside** the page's disabled editing fieldset, and are **disabled** (with the reason shown next to
  them) while the page is loading, when any of its three reads failed (roles, assignments, slides), while there are
  unsaved changes, while a write of this chapter is running (a save, a role change or a slide-link change), while the
  roles, assignments or slides are being read again after a change, and when the page asks for a reload after a save.
  A pending request that has nothing to do with these lists (for example the notification bell marking a notification as
  read) never disables them.
  Why the "reads failed" rule matters: slides need `ppt.read`. A user without it still sees the page, but a file made from
  half the data would look complete and list every role as `Unassigned`.
- The CSV is built in the browser from the data the page already holds. **No new API route.**
- CSV format: comma separated, quotes doubled, every line ends CRLF, the file starts with the UTF-8 byte order mark (so
  Excel reads non-Latin names correctly), and any cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return
  (also after leading white space) gets an apostrophe in front so a spreadsheet cannot run it as a formula.
- File names: `assignments-<chapter slug>-<UTC date>.csv` and `role-defaults-v<version>-<UTC date>.csv` (the date is
  year-month-day in UTC; a slug with nothing usable becomes `chapter`).

Out of scope (do not add): printing the role defaults, XLSX or PDF files, any permission change, changes to the existing
exporters (`src/lib/export/csv.ts`, `pdf.ts`, `attendance-report.ts`), any API or schema change, new dependencies.

# PART A: MR D3a (CSV export of both lists)

## A2. Branch and base
Everything here was written and checked against `gitlab/next` = `b50071e3a2ba1cea72fbfc8c880f26912d05c0a1` and re-checked against `gitlab/next` = `1b3256ce0d8094854913e7c574745ebf913ffa6f`; none of the files D3a changes or loads differs between the two (the one cited file that does, `src/hooks/useSlideDefinitions.ts`, changed only inside `useUpdateSlide`, which D3a neither uses nor quotes). The base you use is `1b3256ce0d8094854913e7c574745ebf913ffa6f`.
From the main checkout, in git-bash:
```bash
git fetch gitlab
git rev-parse gitlab/next
```
The printed SHA **must equal** `1b3256ce0d8094854913e7c574745ebf913ffa6f`. Paste the output in card line 1. If it differs,
stop: follow "If you get stuck" (base moved). If it matches:
```bash
git worktree add -b feat/assignments-export-print .worktrees/assignments-export-print gitlab/next
cd .worktrees/assignments-export-print
test "$(git rev-parse HEAD)" = 1b3256ce0d8094854913e7c574745ebf913ffa6f && echo BASE-OK
```
- Run every later command inside that worktree. `BASE-OK` must print.
- Share the main checkout's `node_modules` as you do for your other worktrees; do not run `npm install`.
- This MR is independent of the SEC work: it branches from `gitlab/next` and targets `next`.

## A3. Files you may change in D3a (only these 19)
| # | File | New/edit | What |
|---|---|---|---|
| 1 | `src/lib/export/csv-text.ts` | new | Pure CSV text builder: quoting, formula guard, CRLF, BOM (§A4a) |
| 2 | `src/lib/export/export-file-name.ts` | new | Pure helpers: UTC date stamp and safe file-name word (§A4b) |
| 3 | `src/lib/export/download-text.ts` | new | Browser helper that saves text as a file (§A4c) |
| 4 | `src/lib/designations/assignments-export.ts` | new | Assignments export model, CSV rows, file name (§A4d) |
| 5 | `src/lib/roles/role-defaults-export.ts` | new | Published role-defaults CSV and file name (§A4e) |
| 6 | `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx` | edit | Gate, handler and the "Export CSV" button (§A4f) |
| 7 | `src/components/admin/RoleDefaultsEditor.tsx` | edit | The "Export Published CSV" button (§A4g) |
| 8 | `src/lib/export/__tests__/csv-text.test.ts` | new | Node tests (§A5a) |
| 9 | `src/lib/export/__tests__/export-file-name.test.ts` | new | Node tests (§A5b) |
| 10 | `src/lib/export/__tests__/download-text.test.ts` | new | jsdom tests that run in the node project (§A5c) |
| 11 | `src/lib/designations/__tests__/assignments-export.test.ts` | new | Node tests (§A5d) |
| 12 | `src/lib/roles/__tests__/role-defaults-export.test.ts` | new | Node tests (§A5e) |
| 13 | `src/app/(dashboard)/[chapterSlug]/assignments/export-controls.test.tsx` | new | Page tests, dom project (§A5f) |
| 14 | `src/components/admin/__tests__/RoleDefaultsEditor.test.tsx` | edit | Add one `describe` and one mock (§A5g) |
| 15 | `src/lib/designations/assignment-write-key.ts` | new | The one mutation key for assignment, role and slide-link writes (§A4h) |
| 16 | `src/hooks/useDesignations.ts` | edit | The key on the save mutation (§A4i) |
| 17 | `src/hooks/useRoleDefinitions.ts` | edit | The key on the six role mutations (§A4j) |
| 18 | `src/hooks/useRoleSlideLinks.ts` | edit | The key on slide-link apply and undo (§A4k) |
| 19 | `src/hooks/__tests__/assignment-write-keys.test.tsx` | new | Hook tests that pin the key (§A5h) |

Do not touch anything else. In particular: no edit to `vitest.config.ts`, `vitest.setup*.ts`, `package.json`,
`package-lock.json`, the existing `assignments/page.test.tsx`, `display-mode-settings.test.tsx` or
`save-identity.test.tsx` (their mocks are fixed; the new page tests live in their own file), no edit to the existing hook
tests `useDesignations.test.tsx`, `useRoleDefinitions.test.tsx` or `useRoleSlideLinks.test.tsx` (the key tests live in their
own file), no change in the three hooks beyond the import and the `mutationKey` entries of §A4i to §A4k, and no edit to the
existing exporters or any API route.

## A4. The exact code (D3a)
Create the six new source files exactly as shown (§A4a to §A4e and §A4h) and apply the five diffs (§A4f, §A4g, §A4i, §A4j,
§A4k). To apply a diff, save it to a file and run `git apply <file>`, or make the same edits by hand; each diff was checked
to apply cleanly with `git apply --check` to the base files. Every block below was run as written against the base SHA. Keep the `\u{FEFF}` escape spelled out as written; do not paste an invisible character in its place.

### A4a. New file `src/lib/export/csv-text.ts`
```ts
/**
 * Pure CSV text builder for the Assignments and Role Defaults exports.
 * Rules: RFC 4180 quoting, CRLF line breaks, optional UTF-8 BOM (Excel needs it to read non-Latin names), and an
 * apostrophe prefix on any cell a spreadsheet could run as a formula. Safe in the browser and in Node.
 */

/** UTF-8 byte order mark. */
export const CSV_BOM = "\u{FEFF}";

/** RFC 4180 line break. */
export const CSV_LINE_BREAK = "\r\n";

// A cell is dangerous when it starts with = + - @, a tab or a carriage return, or when one of the four markers
// follows leading white space (spreadsheets trim before they parse a formula).
const FORMULA_START = /^(?:[\t\r]|\s*[=+\-@])/;

/** Prefix an apostrophe so a spreadsheet shows the cell as plain text instead of running it. */
export function guardCsvFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

/** One CSV cell: formula-guarded, then quoted (with doubled quotes) when it holds a comma, quote or line break. */
export function csvCell(value: string): string {
  const safe = guardCsvFormula(value);
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Rows to CSV text. Every row, including the last, ends with CRLF. The BOM is on unless `bom: false`. */
export function toCsv(rows: ReadonlyArray<ReadonlyArray<string>>, options: { bom?: boolean } = {}): string {
  const body = rows.map((row) => `${row.map(csvCell).join(",")}${CSV_LINE_BREAK}`).join("");
  return options.bom === false ? body : `${CSV_BOM}${body}`;
}
```
- `guardCsvFormula` runs **before** quoting, so a hostile cell that also contains a comma stays one safe, quoted cell.
- The guard also applies to header cells and to every other cell; no caller needs to remember it.

### A4b. New file `src/lib/export/export-file-name.ts`
```ts
/** Pure helpers for export file names. */

/** The UTC calendar date as YYYY-MM-DD, so every viewer gets the same stamp. */
export function utcDateStamp(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Safe file-name word: lower-case a-z and 0-9 groups joined by single hyphens, at most 60 characters.
 * Returns `fallback` when nothing usable is left (empty, null, or only non-Latin characters).
 */
export function fileNameSlug(value: string | null | undefined, fallback = "chapter"): string {
  const cleaned = String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return cleaned || fallback;
}
```

### A4c. New file `src/lib/export/download-text.ts`
```ts
/**
 * Browser only. Saves text as a file through a temporary Blob link, then releases the object URL.
 * Call it from a click handler.
 */
export function downloadTextFile(fileName: string, text: string, mimeType = "text/csv;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Revoke after the click has been handed to the browser; revoking in the same tick can cancel the save.
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
```
- The object URL is released one tick **after** the click, never in the same tick (revoking at once can cancel the save
  in some browsers). The link is added to the page and removed again so Firefox accepts the click.

### A4d. New file `src/lib/designations/assignments-export.ts`
```ts
import { toCsv } from "@/lib/export/csv-text";
import { fileNameSlug, utcDateStamp } from "@/lib/export/export-file-name";
import { SLIDE_LABEL_MAP } from "@/lib/ppt-slides";

/**
 * Chapter assignments export model: one row per role, shared by the CSV file and (later) the print view.
 * Pure. The caller passes SAVED data only (the page disables export while edits are unsaved).
 */

export interface AssignmentsExportRole {
  id: string;
  name: string;
  frequency: "WEEKLY" | "MONTHLY" | "TENURE";
  displayOrder: number;
  isActive: boolean;
  allowMultiple: boolean;
  /** `slideId` holds the slide KEY (for example `slide_04_president_announcement_1`). */
  slideMappings: ReadonlyArray<{ slideId: string; displayOrder: number }>;
}

export interface AssignmentsExportHolder {
  roleDefinitionId: string;
  memberName: string;
  /** True when the member is no longer ACTIVE in BNI; the deck ignores such holders. */
  memberInactive?: boolean;
  /** Sub-role title, for example "Co-Host". */
  title?: string | null;
  isPrimary: boolean;
  order: number;
}

export interface AssignmentsExportSlide {
  slideKey: string;
  label: string;
  isEnabled: boolean;
  isArchived?: boolean;
}

export interface AssignmentsExportInput {
  roles: ReadonlyArray<AssignmentsExportRole>;
  holders: ReadonlyArray<AssignmentsExportHolder>;
  slides: ReadonlyArray<AssignmentsExportSlide>;
}

export interface AssignmentsExportRow {
  roleName: string;
  /** Weekly, Monthly or Tenure. */
  frequency: string;
  roleStatus: "Active" | "Inactive";
  allowsSeveral: "Yes" | "No";
  /** One text per holder, primary first; exactly ["Unassigned"] when the role has no holder. */
  holders: string[];
  holderCount: number;
  /** Holders whose member is not inactive in BNI. */
  activeHolders: number;
  /** One label per non-archived linked slide; a disabled slide ends with " [Disabled]". */
  linkedSlides: string[];
}

export interface AssignmentsExportModel {
  rows: AssignmentsExportRow[];
}

export const UNASSIGNED_TEXT = "Unassigned";
export const INACTIVE_HOLDER_MARKER = "[Inactive in BNI - Not on Slides]";
export const DISABLED_SLIDE_MARKER = "[Disabled]";

export const ASSIGNMENTS_CSV_HEADERS = [
  "Role",
  "Frequency",
  "Role Status",
  "Allows Several Holders",
  "Holders",
  "Holder Count",
  "Active Holders",
  "Linked Slides",
  "Linked Slide Count",
] as const;

const FREQUENCY_RANK: Record<string, number> = { WEEKLY: 0, MONTHLY: 1, TENURE: 2 };
const FREQUENCY_LABEL: Record<string, string> = { WEEKLY: "Weekly", MONTHLY: "Monthly", TENURE: "Tenure" };
const compareText = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

function holderText(holder: AssignmentsExportHolder): string {
  const name = holder.memberName;
  const title = holder.title?.trim();
  return `${name}${title ? ` (${title})` : ""}${holder.memberInactive ? ` ${INACTIVE_HOLDER_MARKER}` : ""}`;
}

export function buildAssignmentsExportModel(input: AssignmentsExportInput): AssignmentsExportModel {
  const slideByKey = new Map(input.slides.map((slide) => [slide.slideKey, slide]));
  const holdersByRole = new Map<string, AssignmentsExportHolder[]>();
  for (const holder of input.holders) {
    const list = holdersByRole.get(holder.roleDefinitionId) ?? [];
    list.push(holder);
    holdersByRole.set(holder.roleDefinitionId, list);
  }

  const orderedRoles = [...input.roles].sort((a, b) =>
    Number(!a.isActive) - Number(!b.isActive)
    || (FREQUENCY_RANK[a.frequency] ?? 9) - (FREQUENCY_RANK[b.frequency] ?? 9)
    || a.displayOrder - b.displayOrder
    || compareText(a.name, b.name));

  const rows = orderedRoles.map((role): AssignmentsExportRow => {
    const holders = [...(holdersByRole.get(role.id) ?? [])].sort((a, b) =>
      Number(b.isPrimary) - Number(a.isPrimary)
      || a.order - b.order
      || compareText(a.memberName, b.memberName));

    const linkedSlides = [...role.slideMappings]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .flatMap((mapping) => {
        const slide = slideByKey.get(mapping.slideId);
        if (slide?.isArchived) return [];
        const label = slide?.label.trim() || SLIDE_LABEL_MAP.get(mapping.slideId) || mapping.slideId;
        return [slide && !slide.isEnabled ? `${label} ${DISABLED_SLIDE_MARKER}` : label];
      });

    return {
      roleName: role.name,
      frequency: FREQUENCY_LABEL[role.frequency] ?? role.frequency,
      roleStatus: role.isActive ? "Active" : "Inactive",
      allowsSeveral: role.allowMultiple ? "Yes" : "No",
      holders: holders.length > 0 ? holders.map(holderText) : [UNASSIGNED_TEXT],
      holderCount: holders.length,
      activeHolders: holders.filter((holder) => !holder.memberInactive).length,
      linkedSlides,
    };
  });
  return { rows };
}

export function assignmentsCsvRows(model: AssignmentsExportModel): string[][] {
  return [
    [...ASSIGNMENTS_CSV_HEADERS],
    ...model.rows.map((row) => [
      row.roleName,
      row.frequency,
      row.roleStatus,
      row.allowsSeveral,
      row.holders.join("; "),
      String(row.holderCount),
      String(row.activeHolders),
      row.linkedSlides.join("; "),
      String(row.linkedSlides.length),
    ]),
  ];
}

export function buildAssignmentsCsv(input: AssignmentsExportInput): string {
  return toCsv(assignmentsCsvRows(buildAssignmentsExportModel(input)));
}

export function assignmentsCsvFileName(chapterSlug: string | null | undefined, date: Date): string {
  return `assignments-${fileNameSlug(chapterSlug)}-${utcDateStamp(date)}.csv`;
}
```
- The input types are structural on purpose: the page passes its `RoleDefinition[]`, its saved `RoleAssignment[]` and
  its `SlideDefinition[]` unchanged. `slideMappings[].slideId` holds the slide **key** (this is how the page already
  matches archived slides: `archivedSlideKeys.has(m.slideId)`).
- `memberName` is `"First Last"` as the page already builds it. Nothing is matched or changed: `holderText` does not trim
  the stored name (only the sub-role title is trimmed).
- Requirement: Test leading/trailing whitespace and Unicode in member names. The shared model must preserve the complete name; CSV may add only the required formula protection and escaping.

### A4e. New file `src/lib/roles/role-defaults-export.ts`
```ts
import { toCsv } from "@/lib/export/csv-text";
import { utcDateStamp } from "@/lib/export/export-file-name";
import { SLIDE_LABEL_MAP } from "@/lib/ppt-slides";
import { DESIGNATION_TEMPLATES, designationDisplayModeLabel } from "@/lib/ppt/designation-template-registry";
import type { RoleDefaultSnapshot } from "@/lib/roles/default-version-contract";

/**
 * Export of the PUBLISHED platform role defaults (the baseline snapshot, never an unpublished draft).
 * One row per role. Defaults carry policy only, so there are no member or holder columns.
 */

export const ROLE_DEFAULTS_CSV_HEADERS = [
  "Version",
  "Role",
  "Role Key",
  "Enabled for Future Chapters",
  "Frequency",
  "Display Mode",
  "Allows Several Holders",
  "Members per Slide",
  "Page Limit",
  "Order",
  "Linked Slides",
] as const;

const FREQUENCY_LABEL: Record<string, string> = { WEEKLY: "Weekly", MONTHLY: "Monthly", TENURE: "Tenure" };
const templateLabel = (key: string) =>
  DESIGNATION_TEMPLATES.find((template) => template.key === key)?.label
  ?? (key === "title_only" ? "Report Title (Existing)" : key);

export type RoleDefaultsExportSource = Pick<RoleDefaultSnapshot, "versionNumber" | "templates" | "blueprints">;

export function roleDefaultsCsvRows(snapshot: RoleDefaultsExportSource): string[][] {
  const blueprintName = new Map(snapshot.blueprints.map((blueprint) => [blueprint.slideKey, blueprint.name]));
  const slideLabel = (key: string) => SLIDE_LABEL_MAP.get(key) ?? blueprintName.get(key) ?? key;
  const templates = [...snapshot.templates].sort((a, b) =>
    a.displayOrder - b.displayOrder
    || a.name.localeCompare(b.name, "en", { sensitivity: "base" })
    || a.slug.localeCompare(b.slug, "en"));

  return [
    [...ROLE_DEFAULTS_CSV_HEADERS],
    ...templates.map((role) => [
      String(snapshot.versionNumber),
      role.name,
      role.slug,
      role.isEnabled ? "Yes" : "No",
      FREQUENCY_LABEL[role.frequency] ?? role.frequency,
      designationDisplayModeLabel(role.displayMode),
      role.allowMultiple ? "Yes" : "No",
      String(role.maxPerSlide),
      role.maxSlidePages === null ? "Default" : String(role.maxSlidePages),
      String(role.displayOrder),
      [...role.mappings]
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((mapping) => `${slideLabel(mapping.slideKey)} - ${templateLabel(mapping.templateKey)} - ${designationDisplayModeLabel(mapping.displayMode)}`)
        .join("; "),
    ]),
  ];
}

export function buildRoleDefaultsCsv(snapshot: RoleDefaultsExportSource): string {
  return toCsv(roleDefaultsCsvRows(snapshot));
}

export function roleDefaultsCsvFileName(versionNumber: number, date: Date): string {
  const version = Number.isFinite(versionNumber) ? Math.max(0, Math.trunc(versionNumber)) : 0;
  return `role-defaults-v${version}-${utcDateStamp(date)}.csv`;
}
```
- It takes only `versionNumber`, `templates` and `blueprints` of the snapshot. There is no member, holder, email or phone
  field in the defaults, and none is exported.

### A4f. Edit `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx`
Apply this diff (six hunks). It adds the imports, reads `isError` / `isLoading` from the three hooks, counts the pending
writes of this chapter (only those that carry the key of §A4h) and the pending refetches of its three lists, computes the
gate and the saved-data input, and puts the button **outside** the `<fieldset disabled=...>`:
```diff
--- a/src/app/(dashboard)/[chapterSlug]/assignments/page.tsx
+++ b/src/app/(dashboard)/[chapterSlug]/assignments/page.tsx
@@ -2,6 +2,7 @@
 
 import { useState, useMemo, useCallback, useRef, useEffect, Suspense } from "react";
 import { useSession } from "next-auth/react";
+import { useIsFetching, useIsMutating } from "@tanstack/react-query";
 import { actorCacheScope } from "@/lib/authorization/cache-scope";
 import { RoleDefinitionDialog } from "@/components/roles/RoleDefinitionDialog";
 import { FieldsUnderPhotoControl } from "@/components/roles/FieldsUnderPhotoControl";
@@ -48,6 +49,7 @@
   AlertCircle,
   ChevronDown,
   Crown,
+  Download,
   GripVertical,
   Loader2,
   Plus,
@@ -66,6 +68,9 @@
 import { findDuplicateAssignments } from "@/lib/designations/find-duplicate-assignments";
 import { countAssignmentChanges } from "@/lib/designations/count-assignment-changes";
 import { isMemberInactive } from "@/lib/designations/is-member-inactive";
+import { assignmentWriteKey } from "@/lib/designations/assignment-write-key";
+import { assignmentsCsvFileName, buildAssignmentsCsv } from "@/lib/designations/assignments-export";
+import { downloadTextFile } from "@/lib/export/download-text";
 import { resolveHighlightTab } from "@/lib/designations/resolve-highlight-tab";
 import { UnsavedChangesBar } from "@/components/layout/UnsavedChangesBar";
 import { toast } from "sonner";
@@ -184,14 +189,22 @@
   const highlightRoleId = searchParams.get("highlight");
   const { selectedChapterId, selectedChapter } = useChapterContext();
   // Always fetch inactive roles too — frequency groups filter to active only, Manage Roles shows all.
-  const { data: rolesData, isLoading: loadingRoles } = useRoleDefinitions(selectedChapterId, { includeInactive: true });
-  const { data: designationsData, isLoading: loadingDesignations } = useDesignations(selectedChapterId);
+  const { data: rolesData, isLoading: loadingRoles, isError: rolesFailed } = useRoleDefinitions(selectedChapterId, { includeInactive: true });
+  const { data: designationsData, isLoading: loadingDesignations, isError: designationsFailed } = useDesignations(selectedChapterId);
   const { data: membersData, isLoading: loadingMembers } = useMembers(selectedChapterId, { status: "ACTIVE", limit: 100 });
-  const { data: slideDefinitions } = useSlideDefinitions(selectedChapterId, false, true, true);
+  const { data: slideDefinitions, isLoading: loadingSlides, isError: slidesFailed } = useSlideDefinitions(selectedChapterId, false, true, true);
   const archivedSlideKeys = useMemo(() => new Set(
     (slideDefinitions?.data ?? []).filter(slide => slide.isArchived).map(slide => slide.slideKey),
   ), [slideDefinitions]);
   const saveMutation = useSaveDesignations(selectedChapterId);
+  // D3 export gate inputs. Role and slide-link writes do not go through saveMutation, so every write that carries this
+  // chapter's assignment-writes key is counted (unrelated mutations of the app are not). Their invalidations leave a
+  // refetch running after the write itself has finished, so the refetches are counted too.
+  const writesPending = useIsMutating({ mutationKey: assignmentWriteKey(selectedChapterId) });
+  const readsPending =
+    useIsFetching({ queryKey: ["role-definitions", selectedChapterId] }) +
+    useIsFetching({ queryKey: ["designations", selectedChapterId] }) +
+    useIsFetching({ queryKey: ["slide-definitions", selectedChapterId] });
 
   const { data: session } = useSession();
   const canManageProtectedRoles = session?.user?.role === "SUPER_ADMIN" || session?.user?.role === "CHAPTER_ADMIN";
@@ -426,6 +439,35 @@
     );
   }
 
+  // D3 export: only fully loaded, SAVED data may be exported. A read that failed (no member.read or ppt.read, offline)
+  // would otherwise give a file that looks complete but lists every role as Unassigned.
+  const exportBlockedReason = (() => {
+    if (loadingSlides) return "Still Loading Slides";
+    if (rolesFailed || designationsFailed || slidesFailed || !rolesData || !designationsData || !slideDefinitions?.data) {
+      return "Not All Assignment Data Could Be Read, So Nothing Can Be Exported";
+    }
+    if (!initialized) return "Still Loading Assignments";
+    if (savingAssignments || saveMutation.isPending || writesPending > 0)
+      return "Saving in Progress";
+    if (readsPending > 0) return "Still Loading Assignment Data";
+    if (identityRefreshRequired) return "Reload This Page First";
+    if (hasChanges) return "Save Your Changes First";
+    return null;
+  })();
+  // baselineAssignments is the last saved state; unsaved edits in `assignments` are never exported.
+  const exportInput = slideDefinitions?.data
+    ? { roles: roleDefinitions, holders: baselineAssignments, slides: slideDefinitions.data }
+    : null;
+
+  const handleExportCsv = () => {
+    if (exportBlockedReason !== null || !exportInput) return;
+    try {
+      downloadTextFile(assignmentsCsvFileName(selectedChapter?.slug, new Date()), buildAssignmentsCsv(exportInput));
+    } catch {
+      toast.error("The Export File Could Not Be Created. Try Again.");
+    }
+  };
+
   return (
     <div
       className={cn(
@@ -461,6 +503,22 @@
             Assign chapter roles and leadership positions. These feed into PPT slides automatically.
           </p>
         </div>
+        {/* Export sits outside the editing fieldset: anyone who can read this page's data may export it. */}
+        <div className="flex flex-wrap items-center gap-2">
+          {exportBlockedReason !== null && (
+            <span id="assignments-export-status" className="text-xs text-muted-foreground">{exportBlockedReason}</span>
+          )}
+          <Button
+            variant="outline"
+            size="sm"
+            onClick={handleExportCsv}
+            disabled={exportBlockedReason !== null}
+            aria-describedby={exportBlockedReason !== null ? "assignments-export-status" : undefined}
+          >
+            <Download className="h-4 w-4 mr-1" aria-hidden="true" />
+            Export CSV
+          </Button>
+        </div>
       </div>
 
       {/* Summary badges (unsaved-changes badge moved into the sticky bar) */}
```
Rules the review checks:
- The data comes from `baselineAssignments` (the last **saved** state), never from `assignments` (unsaved edits).
- `writesPending` and `readsPending` are read immediately after `useSaveDesignations`, at the top of the component and
  before any early return, so the hook order of the page does not change. The gate itself lives before the JSX `return`,
  after the page's existing early returns, and calls no hook.
- `writesPending` counts only the mutations that carry this chapter's key (`assignmentWriteKey`, §A4h): a save, a role
  change or a slide-link change of the selected chapter disables the controls, and nothing else does. The query client is
  shared by the whole dashboard, and the header's notification bell sits on this very page with a mutation of its own
  (mark as read) that has no key and can stay pending, for example while the browser is offline; an unfiltered
  `useIsMutating()` would keep Export CSV and Print disabled for as long as it is pending. Role and slide-link writes do
  not go through `saveMutation`, and each one only starts a refetch of the roles, assignments or slides when it ends, so
  `readsPending` adds up the refetches of those three lists for the selected chapter. Until a refetch ends, the old roles
  and links are still on screen and must not be exported.
- Test requirement: Hold a role/link mutation pending, then hold its refetch pending. Export CSV and Print must remain disabled throughout.
- Test requirement: Unrelated pending mutations (a mutation without a key, an assignment write of another chapter, a mutation
  of another feature) must not disable Export CSV or Print.
- `Export CSV` has no `title` attribute; the reason is visible text next to the button and the button points at it with
  `aria-describedby`. Every reason is Title Case, exactly as in the diff.
- Nothing else in the file changes. The `useCallback` warning that ESLint prints for `handleSave` is old and stays.

### A4g. Edit `src/components/admin/RoleDefaultsEditor.tsx`
Apply this diff (two hunks):
```diff
--- a/src/components/admin/RoleDefaultsEditor.tsx
+++ b/src/components/admin/RoleDefaultsEditor.tsx
@@ -7,6 +7,8 @@
 import { SLIDE_CATALOG } from "@/lib/ppt-slides";
 import { roleDefaultDraftSchema, type RoleDefaultDraft } from "@/lib/roles/role-default-validation";
 import { reviewRoleDefaultChanges, type PublishRoleDefaultsInput, type RoleDefaultSnapshot } from "@/lib/roles/default-version-contract";
+import { buildRoleDefaultsCsv, roleDefaultsCsvFileName } from "@/lib/roles/role-defaults-export";
+import { downloadTextFile } from "@/lib/export/download-text";
 
 const selectClass = "min-h-11 min-w-0 max-w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
 const cloneDraft = (snapshot: RoleDefaultSnapshot): RoleDefaultDraft => ({
@@ -46,12 +48,20 @@
     finally { setPending(false); }
   };
   const changes = reviewRoleDefaultChanges(baseline, draft);
+  // D3: the export always reads `baseline` (the published snapshot), never `draft`.
+  const exportPublished = () => {
+    try {
+      downloadTextFile(roleDefaultsCsvFileName(baseline.versionNumber, new Date()), buildRoleDefaultsCsv(baseline));
+    } catch {
+      setError("The Export File Could Not Be Created. Try Again.");
+    }
+  };
   const slideChoices = [
     ...SLIDE_CATALOG.filter((slide) => slide.type === "DESIGNATION").map((slide) => ({ key: slide.id, name: `${slide.label} · ${slide.section}` })),
     ...draft.blueprints.map((blueprint) => ({ key: blueprint.slideKey, name: blueprint.name })),
   ];
   return <Card>
-    <CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle>Role defaults for future chapters</CardTitle><span className="rounded-full bg-muted px-3 py-1 text-sm">Version {baseline.versionNumber}</span></div><CardDescription>Applies to chapters created after publication. Existing chapters keep their current roles.</CardDescription></CardHeader>
+    <CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle>Role defaults for future chapters</CardTitle><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-muted px-3 py-1 text-sm">Version {baseline.versionNumber}</span><Button variant="outline" size="sm" disabled={pending} title={`Downloads the Published Version ${baseline.versionNumber}, Not Unpublished Edits`} onClick={exportPublished}>Export Published CSV</Button></div></div><CardDescription>Applies to chapters created after publication. Existing chapters keep their current roles.</CardDescription></CardHeader>
     <CardContent className="space-y-5">
       <p className="text-sm text-muted-foreground">{draft.templates.length} roles · {draft.templates.filter((role) => role.isEnabled).length} enabled · {draft.templates.reduce((count, role) => count + role.mappings.length, 0)} slide links</p>
       <p className="text-sm text-muted-foreground">{baseline.sourceKind === "CANONICAL_CHAPTER" ? "Initial source: Kronos" : "Source: Published platform defaults"}</p>
```
Rules the review checks: `exportPublished` reads `baseline` (the published snapshot held in state), never `draft`; the
button is disabled while a publication is in flight; the tooltip and the error message are Title Case, as in the diff; the version badge text stays `Version {baseline.versionNumber}` so
the existing test `getByText("Version 1")` still finds exactly one element.

### A4h. New file `src/lib/designations/assignment-write-key.ts`
```ts
/**
 * The one mutation key shared by every write that changes what the Assignments page shows for a chapter:
 * saving assignments, every role change (src/hooks/useRoleDefinitions.ts) and applying or undoing slide links
 * (src/hooks/useRoleSlideLinks.ts). The Assignments page counts only mutations with this key, so an unrelated
 * pending mutation on the shared query client (for example the notification bell's mark-as-read) can never
 * disable Export CSV or Print.
 */
export function assignmentWriteKey(chapterId: string | null | undefined) {
  return ["assignment-writes", chapterId ?? ""] as const;
}
```
- The one key for every write that changes what the Assignments page shows for a chapter. The page counts only mutations
  that carry it (§A4f), the three hooks below put it on their write mutations, and nothing else uses it.

### A4i. Edit `src/hooks/useDesignations.ts`
Apply this diff (two hunks): the import, and the key on the one mutation of this file, the save of the assignments:
```diff
--- a/src/hooks/useDesignations.ts
+++ b/src/hooks/useDesignations.ts
@@ -4,6 +4,7 @@
 import { useEffect, useRef } from "react";
 import { useSession } from "next-auth/react";
 import { actorCacheScope } from "@/lib/authorization/cache-scope";
+import { assignmentWriteKey } from "@/lib/designations/assignment-write-key";
 import type { RoleDefinition } from "./useRoleDefinitions";
 
 interface MemberInfo {
@@ -45,7 +46,7 @@
   const queryClient = useQueryClient(); const { data: session, status } = useSession(); const actorId = status === "authenticated" ? session?.user?.id : null;
   const scope = actorCacheScope(session?.user, selectedChapterId); const current = useRef(scope); current.current = scope; const controllers = useRef(new Set<AbortController>());
   useEffect(() => { const active = controllers.current; return () => { active.forEach((controller) => controller.abort()); active.clear(); }; }, [scope]);
-  return useMutation({ mutationFn: async ({ chapterId, assignments }: { chapterId: string; assignments: DesignationSaveRow[] }) => {
+  return useMutation({ mutationKey: assignmentWriteKey(selectedChapterId), mutationFn: async ({ chapterId, assignments }: { chapterId: string; assignments: DesignationSaveRow[] }) => {
     if (!actorId || !chapterId || (selectedChapterId !== undefined && chapterId !== selectedChapterId)) throw new Error("Sign in and select the same chapter."); const controller = new AbortController(); controllers.current.add(controller);
     try { const res = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/designations`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assignments }), signal: controller.signal, cache: "no-store" }); const body = await res.json(); if (current.current !== scope || controller.signal.aborted) throw new DOMException("Actor changed", "AbortError"); if (!res.ok) throw new Error(body.error || "Failed to save designations");
       // Bulk writes may return only a count. Read server-owned identities before
```

### A4j. Edit `src/hooks/useRoleDefinitions.ts`
Apply this diff (two hunks): the import, and the key on all six role mutations (`useCreateRole`, `useUpdateRole`,
`useDeleteRole`, `useReorderRoles`, `useUpdateSlideMappings`, `useSeedMissingDefaultRoles`):
```diff
--- a/src/hooks/useRoleDefinitions.ts
+++ b/src/hooks/useRoleDefinitions.ts
@@ -3,6 +3,7 @@
 import { useSession } from "next-auth/react";
 import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
 import { actorCacheScope } from "@/lib/authorization/cache-scope";
+import { assignmentWriteKey } from "@/lib/designations/assignment-write-key";
 export class ApiError extends Error {
   constructor(message: string, public readonly status: number, public readonly body: unknown) { super(message); this.name = "ApiError"; }
 }
@@ -42,21 +43,21 @@
   return { ...query, data: query.isError ? undefined : query.data };
 }
 export function useCreateRole(chapterId: string | null) {
-  const transport = useRoleTransport(chapterId); return useMutation({ mutationFn: (data: RoleMetadataInput) => transport.mutate<{ data: RoleDefinition }>("", "POST", data), onSuccess: transport.invalidate });
+  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: (data: RoleMetadataInput) => transport.mutate<{ data: RoleDefinition }>("", "POST", data), onSuccess: transport.invalidate });
 }
 export function useUpdateRole(chapterId: string | null) {
-  const transport = useRoleTransport(chapterId); return useMutation({ mutationFn: ({ roleId, ...data }: Partial<RoleMetadataInput> & { roleId: string; isActive?: boolean; expectedMappingRevision?: number }) => transport.mutate<{ data: RoleDefinition }>(`/${encodeURIComponent(roleId)}`, "PUT", data), onSuccess: transport.invalidate });
+  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: ({ roleId, ...data }: Partial<RoleMetadataInput> & { roleId: string; isActive?: boolean; expectedMappingRevision?: number }) => transport.mutate<{ data: RoleDefinition }>(`/${encodeURIComponent(roleId)}`, "PUT", data), onSuccess: transport.invalidate });
 }
 export const useUpdateRoleDefinition = useUpdateRole;
 export function useDeleteRole(chapterId: string | null) {
-  const transport = useRoleTransport(chapterId); return useMutation({ mutationFn: (roleId: string) => transport.mutate(`/${encodeURIComponent(roleId)}`, "DELETE"), onSuccess: transport.invalidate });
+  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: (roleId: string) => transport.mutate(`/${encodeURIComponent(roleId)}`, "DELETE"), onSuccess: transport.invalidate });
 }
 export function useReorderRoles(chapterId: string | null) {
-  const transport = useRoleTransport(chapterId); return useMutation({ mutationFn: (orderedIds: string[]) => transport.mutate("/reorder", "PUT", { orderedIds }), onSuccess: transport.invalidate });
+  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: (orderedIds: string[]) => transport.mutate("/reorder", "PUT", { orderedIds }), onSuccess: transport.invalidate });
 }
 export function useUpdateSlideMappings(chapterId: string | null) {
-  const transport = useRoleTransport(chapterId); return useMutation({ mutationFn: ({ roleId, mappings, expectedMappingRevision }: { roleId: string; mappings: RoleMappingInput[]; expectedMappingRevision?: number }) => transport.mutate(`/${encodeURIComponent(roleId)}/slide-mappings`, "PUT", { mappings, ...(expectedMappingRevision !== undefined ? { expectedMappingRevision } : {}) }), onSuccess: transport.invalidate });
+  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: ({ roleId, mappings, expectedMappingRevision }: { roleId: string; mappings: RoleMappingInput[]; expectedMappingRevision?: number }) => transport.mutate(`/${encodeURIComponent(roleId)}/slide-mappings`, "PUT", { mappings, ...(expectedMappingRevision !== undefined ? { expectedMappingRevision } : {}) }), onSuccess: transport.invalidate });
 }
 export function useSeedMissingDefaultRoles(chapterId: string | null) {
-  const transport = useRoleTransport(chapterId); return useMutation({ mutationFn: () => transport.mutate<{ data: { added: number; slugs: string[] } }>("/seed-missing", "POST"), onSuccess: transport.invalidate });
+  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: () => transport.mutate<{ data: { added: number; slugs: string[] } }>("/seed-missing", "POST"), onSuccess: transport.invalidate });
 }
```

### A4k. Edit `src/hooks/useRoleSlideLinks.ts`
Apply this diff (two hunks): the import, and the key on `apply` and `undo`:
```diff
--- a/src/hooks/useRoleSlideLinks.ts
+++ b/src/hooks/useRoleSlideLinks.ts
@@ -1,6 +1,7 @@
 "use client";
 import { useCallback, useEffect, useRef } from "react";
 import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
+import { assignmentWriteKey } from "@/lib/designations/assignment-write-key";
 import type { ApplyRoleSlideLinksInput, PreviewRoleSlideLinksInput } from "@/lib/ppt/role-slide-link-contract";
 import type { RoleSlideLinkPreview, RoleSlideLinkResult } from "@/lib/ppt/role-slide-mapping-service";
 export type RoleSlideLinkScope = { chapterId: string | null; actorUserId: string | null; permissionRevision?: string; enabled?: boolean; roleIds?: string[]; intent?: "onboarding" | "manual" };
@@ -35,7 +36,7 @@
   });
   const review = useMutation({ mutationFn: (input: PreviewRoleSlideLinksInput) => mutationPost<RoleSlideLinkPreview>("preview", input) });
   const invalidateRoles = () => { void client.invalidateQueries({ predicate: (query) => query.queryKey[0] === "role-definitions" && query.queryKey.includes(chapterId) }); };
-  const apply = useMutation({ mutationFn: (input: ApplyRoleSlideLinksInput) => mutationPost<RoleSlideLinkResult>("apply", input), onSuccess: invalidateRoles });
-  const undo = useMutation({ mutationFn: ({ receiptId, idempotencyKey }: { receiptId: string; idempotencyKey: string }) => mutationPost<RoleSlideLinkResult>(`${encodeURIComponent(receiptId)}/undo`, { idempotencyKey }), onSuccess: invalidateRoles });
+  const apply = useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: (input: ApplyRoleSlideLinksInput) => mutationPost<RoleSlideLinkResult>("apply", input), onSuccess: invalidateRoles });
+  const undo = useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: ({ receiptId, idempotencyKey }: { receiptId: string; idempotencyKey: string }) => mutationPost<RoleSlideLinkResult>(`${encodeURIComponent(receiptId)}/undo`, { idempotencyKey }), onSuccess: invalidateRoles });
   return { preview, review, apply, undo };
 }
```
Rules the review checks for §A4i, §A4j and §A4k:
- Only the import and the `mutationKey` entries change in these three files. The lines are long because that is how the
  files are written; do not reformat them.
- The key is `assignmentWriteKey(chapterId)`; in `useSaveDesignations` it is `assignmentWriteKey(selectedChapterId)`, the
  chapter the hook was given. A write of another chapter therefore never counts for this page.
- `review` in `useRoleSlideLinks` has no key on purpose: it only asks for a preview and writes nothing.
  `FieldsUnderPhotoControl` saves with a plain request, not a mutation, so it has no key either; it opens in a modal
  dialog and ends by refetching the roles and assignments, which the refetch check of §A4f already counts.
- `useReorderRoles`, `useUpdateSlideMappings` and `useSeedMissingDefaultRoles` are not used by the Assignments page at the
  base; they get the key because every role write belongs to the same family, so a later caller is covered. Do not add
  the key anywhere else.

## A5. The exact tests (D3a)
Eight test files, 115 tests in the selected set. Every test name starts with `D3-` and a group word so a run can be
read at a glance. Copy each file as shown. None of them needs a database, a network or a browser.

| Group (describe name) | File | Project | What it proves |
|---|---|---|---|
| `D3-CSV quotes delimiters` | `src/lib/export/__tests__/csv-text.test.ts` | node | commas, quotes, CR, LF, semicolons, padding; CRLF after every row including the last |
| `D3-CSV guards formulas` | same | node | 13 hostile cells get an apostrophe (`=`, `+`, `-`, `@`, tab, CR, LF, NBSP, BOM and white space before a marker, `=HYPERLINK`, `=cmd\|...`); 10 safe cells are left alone; guard first, quote second |
| `D3-CSV preserves Unicode, BOM and CRLF` | same | node | BOM bytes `EF BB BF`, Gujarati/Chinese/accented text intact, BOM off only on request |
| `D3-NAME file name helpers` | `src/lib/export/__tests__/export-file-name.test.ts` | node | UTC date stamp from epoch-millisecond fixtures (the last millisecond of a UTC day keeps that day; month and leap-day counting); slug cleaning with path, device-name, non-Latin and over-long input |
| `D3-DOWNLOAD saves text as a file` | `src/lib/export/__tests__/download-text.test.ts` | node project, jsdom environment (file docblock) | one temporary link with the file name and blob address, exact bytes incl. BOM, URL released after the click not in the same tick, cleanup when the click fails |
| `D3-MODEL orders roles and holders` | `src/lib/designations/__tests__/assignments-export.test.ts` | node | weekly, monthly, tenure, inactive last; primary holder first; sub-role in brackets; inputs not reordered |
| `D3-MODEL resolves slide labels` | same | node | chapter label, else catalog label, else key; link order |
| `D3-MODEL omits archived links` | same | node | archived links dropped, switched-off slide marked `[Disabled]` |
| `D3-MODEL marks inactive holders and unassigned roles` | same | node | `Unassigned`, `[Inactive in BNI - Not on Slides]`, counts |
| `D3-MODEL builds the CSV file text` | same | node | the full file text for a fixture (header, BOM, CRLF, counts, guarded role name and holder), member names kept exactly as stored (surrounding spaces, non-Latin text), the file name |
| `D3-DEFAULTS exports version, policies and blueprint labels without holders` | `src/lib/roles/__tests__/role-defaults-export.test.ts` | node | version on every row, display order, readable policy text, `Default` page limit, catalog/blueprint/unknown slide labels, no member columns, guarded role name, BOM and CRLF, file name |
| `D3-PAGE gates exports` | `src/app/(dashboard)/[chapterSlug]/assignments/export-controls.test.tsx` | dom | enabled when fully loaded and outside the fieldset; enabled for an ordinary read-only LT member; disabled (reason shown) when slides load, the slide / role / assignment read failed, and while there are unsaved changes |
| `D3-PAGE exports saved data` | same | dom | the exact file name and the exact file text; a new holder appears only after the save completed; a failing download shows a message |
| `D3-PAGE waits for writes and refetches` | same | dom | disabled from the start of a held write of this chapter (it carries the chapter's key) until its held refetch has ended, on the page's own `QueryClient`; disabled while each of the three reads (roles, assignments, slides) refetches |
| `D3-PAGE ignores unrelated pending mutations` | same | dom | a held mutation without a key (like the notification bell's mark-as-read), a held assignment write of another chapter and a held mutation of another feature leave Export CSV enabled and working |
| `D3-EDITOR exports the published baseline despite an unpublished draft` | `src/components/admin/__tests__/RoleDefaultsEditor.test.tsx` | dom | exact CSV of the published snapshot while the draft is edited; the new version after an accepted publication; disabled while publishing; absent without a version; failing download shows a message |
| `D3-KEYS every assignment, role and slide-link write carries the chapter's key` | `src/hooks/__tests__/assignment-write-keys.test.tsx` | dom | the nine real write hooks (save, the six role writes, slide-link apply and undo) carry `["assignment-writes", "chapter-a"]` and no other key; the key follows the chapter the hook was given; the slide-link review stays without it |

### A5a. New file `src/lib/export/__tests__/csv-text.test.ts`
```ts
import { describe, expect, it } from "vitest";
import { CSV_BOM, csvCell, guardCsvFormula, toCsv } from "../csv-text";

describe("D3-CSV quotes delimiters", () => {
  it.each([
    ["plain", "plain"],
    ["", ""],
    ["a,b", '"a,b"'],
    ['say "hi"', '"say ""hi"""'],
    ["two\nlines", '"two\nlines"'],
    ["two\r\nlines", '"two\r\nlines"'],
    ["lone\rreturn", '"lone\rreturn"'],
    ["semi;colon", "semi;colon"],
    [" padded ", " padded "],
    ["Name (Co-Host); Other", "Name (Co-Host); Other"],
  ])("csvCell(%j) is %j", (input, expected) => {
    expect(csvCell(input)).toBe(expected);
  });

  it("joins cells with commas and ends every row, including the last, with CRLF", () => {
    expect(toCsv([["a", "b,c"], ["d", 'e"f']], { bom: false })).toBe('a,"b,c"\r\nd,"e""f"\r\n');
    expect(toCsv([], { bom: false })).toBe("");
  });
});

describe("D3-CSV guards formulas", () => {
  it.each([
    "=1+1",
    "+91 98765",
    "-5",
    "@SUM(A1)",
    "\t=1+1",
    "\r=1+1",
    " =1+1",
    "  +1",
    "\n=1+1",
    "\u{00A0}=1+1",
    "\u{FEFF}@x",
    "=HYPERLINK(\"http://evil.example\",\"x\")",
    "=cmd|' /C calc'!A0",
  ])("prefixes an apostrophe: %j", (input) => {
    expect(guardCsvFormula(input)).toBe(`'${input}`);
  });

  it.each([
    "Asha =Rao",
    "Name - Title",
    "a+b",
    "x@y",
    "'=already quoted",
    "\u{200B}=zero width",
    "\u{FF1D}full width",
    "",
    "   ",
    "0",
  ])("leaves a safe cell alone: %j", (input) => {
    expect(guardCsvFormula(input)).toBe(input);
  });

  it("guards first and quotes second, so a hostile cell with a comma stays one safe cell", () => {
    expect(csvCell('=A1,"x"')).toBe('"\'=A1,""x"""');
    expect(csvCell("\r=1+1")).toBe('"\'\r=1+1"');
  });
});

describe("D3-CSV preserves Unicode, BOM and CRLF", () => {
  it("starts with the UTF-8 BOM by default and keeps non-Latin text intact", () => {
    const csv = toCsv([["નામ", "Zoë García", "李雷"]]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe(`${CSV_BOM}નામ,Zoë García,李雷\r\n`);
    const bytes = new TextEncoder().encode(csv);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes)).toBe(csv);
  });

  it("omits the BOM only when asked", () => {
    expect(toCsv([["a"]], { bom: false })).toBe("a\r\n");
    expect(toCsv([["a"]], { bom: true })).toBe(`${CSV_BOM}a\r\n`);
  });

  it("uses CRLF between rows and never a bare LF outside a quoted cell", () => {
    const csv = toCsv([["h1", "h2"], ["a", "b"], ["c", "d"]], { bom: false });
    expect(csv).toBe("h1,h2\r\na,b\r\nc,d\r\n");
    expect(csv.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });
});
```

### A5b. New file `src/lib/export/__tests__/export-file-name.test.ts`
```ts
import { describe, expect, it } from "vitest";
import { fileNameSlug, utcDateStamp } from "../export-file-name";

// Epoch fixtures: day 0 of the epoch is 1970-01-01 (UTC). Every expected stamp below is counted by hand from it.
const DAY_MS = 86_400_000;

describe("D3-NAME file name helpers", () => {
  it("stamps the UTC date, not the local date", () => {
    expect(utcDateStamp(new Date(0))).toBe("1970-01-01");
    expect(utcDateStamp(new Date(DAY_MS - 1))).toBe("1970-01-01"); // last millisecond of day 0
    expect(utcDateStamp(new Date(DAY_MS))).toBe("1970-01-02");
    expect(utcDateStamp(new Date(59 * DAY_MS))).toBe("1970-03-01"); // 31 + 28 days after day 0
    expect(utcDateStamp(new Date(789 * DAY_MS))).toBe("1972-02-29"); // 365 + 365 + 59 days: a leap day
  });

  it.each([
    ["kronos", "kronos"],
    ["Kronos Chapter", "kronos-chapter"],
    ["  --Kronos__2--  ", "kronos-2"],
    ["../../etc/passwd", "etc-passwd"],
    ['a/b\\c:d*e?"f<g>h|i', "a-b-c-d-e-f-g-h-i"],
    ["CON", "con"],
    ["நிலா", "chapter"],
    ["", "chapter"],
    ["   ", "chapter"],
    [null, "chapter"],
    [undefined, "chapter"],
    ["a".repeat(80), "a".repeat(60)],
    [`${"a".repeat(59)}-b`, "a".repeat(59)],
  ])("fileNameSlug(%j) is %j", (input, expected) => {
    expect(fileNameSlug(input as string | null | undefined)).toBe(expected);
  });
});
```

### A5c. New file `src/lib/export/__tests__/download-text.test.ts`
The first line is a docblock that pins the jsdom environment for this one file, so it runs in the `node` project without
editing `vitest.config.ts` (the config allows this: "a file may pin its own environment"). Keep it as the first line.
```ts
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadTextFile } from "../download-text";

type UrlWithBlobApi = typeof URL & { createObjectURL?: unknown; revokeObjectURL?: unknown };
const urlApi = URL as UrlWithBlobApi;
const readBytes = (blob: Blob) => new Promise<Uint8Array>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
  reader.onerror = () => reject(reader.error);
  reader.readAsArrayBuffer(blob);
});
const original = { create: urlApi.createObjectURL, revoke: urlApi.revokeObjectURL };

describe("D3-DOWNLOAD saves text as a file", () => {
  const createObjectURL = vi.fn<(blob: Blob) => string>();
  const revokeObjectURL = vi.fn<(url: string) => void>();
  let clicked: Array<{ download: string; href: string; inDom: boolean }>;
  let clickSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createObjectURL.mockReset().mockReturnValue("blob:fixture-1");
    revokeObjectURL.mockReset();
    urlApi.createObjectURL = createObjectURL;
    urlApi.revokeObjectURL = revokeObjectURL;
    clicked = [];
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ download: this.download, href: this.href, inDom: document.body.contains(this) });
    });
  });

  afterEach(() => {
    clickSpy.mockRestore();
    vi.useRealTimers();
    urlApi.createObjectURL = original.create;
    urlApi.revokeObjectURL = original.revoke;
  });

  it("clicks one temporary link that carries the file name and the blob address, then removes it", () => {
    downloadTextFile("assignments-example.csv", "a,b\r\n");
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clicked).toEqual([{ download: "assignments-example.csv", href: "blob:fixture-1", inDom: true }]);
    expect(document.querySelectorAll("a[download]")).toHaveLength(0);
  });

  it("puts the exact text and the CSV type into the blob", async () => {
    downloadTextFile("x.csv", "\u{FEFF}namé,\"quoted\"\r\n");
    const blob = createObjectURL.mock.calls[0][0];
    expect(blob.type).toBe("text/csv;charset=utf-8");
    const bytes = await readBytes(blob);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toBe("namé,\"quoted\"\r\n");
  });

  it("revokes the object URL after the click, not in the same tick", () => {
    vi.useFakeTimers();
    downloadTextFile("x.csv", "a\r\n");
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:fixture-1");
  });

  it("still removes the link and revokes the URL when the click fails", () => {
    vi.useFakeTimers();
    clickSpy.mockImplementation(() => { throw new Error("blocked"); });
    expect(() => downloadTextFile("x.csv", "a\r\n")).toThrow("blocked");
    expect(document.querySelectorAll("a")).toHaveLength(0);
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:fixture-1");
  });
});
```

### A5d. New file `src/lib/designations/__tests__/assignments-export.test.ts`
```ts
import { describe, expect, it } from "vitest";
import {
  ASSIGNMENTS_CSV_HEADERS,
  assignmentsCsvFileName,
  buildAssignmentsCsv,
  buildAssignmentsExportModel,
  type AssignmentsExportHolder,
  type AssignmentsExportRole,
  type AssignmentsExportSlide,
} from "../assignments-export";

const role = (over: Partial<AssignmentsExportRole> & Pick<AssignmentsExportRole, "id" | "name">): AssignmentsExportRole => ({
  frequency: "TENURE", displayOrder: 1, isActive: true, allowMultiple: false, slideMappings: [], ...over,
});
const holder = (over: Partial<AssignmentsExportHolder> & Pick<AssignmentsExportHolder, "roleDefinitionId" | "memberName">): AssignmentsExportHolder => ({
  isPrimary: false, order: 0, ...over,
});
const slide = (over: Partial<AssignmentsExportSlide> & Pick<AssignmentsExportSlide, "slideKey" | "label">): AssignmentsExportSlide => ({
  isEnabled: true, ...over,
});

describe("D3-MODEL orders roles and holders", () => {
  const roles = [
    role({ id: "inactive", name: "Former Role", frequency: "WEEKLY", displayOrder: 0, isActive: false }),
    role({ id: "tenure", name: "President", frequency: "TENURE", displayOrder: 1 }),
    role({ id: "monthly", name: "Monthly Host", frequency: "MONTHLY", displayOrder: 1 }),
    role({ id: "weekly-b", name: "Weekly B", frequency: "WEEKLY", displayOrder: 2 }),
    role({ id: "weekly-a", name: "Weekly A", frequency: "WEEKLY", displayOrder: 1 }),
    role({ id: "weekly-c", name: "weekly c", frequency: "WEEKLY", displayOrder: 2 }),
  ];

  it("lists weekly, monthly, then tenure by display order, with inactive roles last", () => {
    const names = buildAssignmentsExportModel({ roles, holders: [], slides: [] }).rows.map((row) => row.roleName);
    expect(names).toEqual(["Weekly A", "Weekly B", "weekly c", "Monthly Host", "President", "Former Role"]);
  });

  it("does not change the order of the input arrays", () => {
    const before = roles.map((entry) => entry.id);
    buildAssignmentsExportModel({ roles, holders: [], slides: [] });
    expect(roles.map((entry) => entry.id)).toEqual(before);
  });

  it("lists the primary holder first, then by order, then by name, with the sub-role in brackets", () => {
    const holders = [
      holder({ roleDefinitionId: "tenure", memberName: "Zed Last", order: 1 }),
      holder({ roleDefinitionId: "tenure", memberName: "Mia Second", order: 1, title: "Co-Host" }),
      holder({ roleDefinitionId: "tenure", memberName: "Asha Rao", order: 5, isPrimary: true, title: "  Founder  " }),
      holder({ roleDefinitionId: "tenure", memberName: "Ben First", order: 0 }),
      holder({ roleDefinitionId: "monthly", memberName: "Other Role Holder" }),
    ];
    const row = buildAssignmentsExportModel({ roles, holders, slides: [] }).rows.find((entry) => entry.roleName === "President");
    expect(row?.holders).toEqual(["Asha Rao (Founder)", "Ben First", "Mia Second (Co-Host)", "Zed Last"]);
    expect(row?.holderCount).toBe(4);
    expect(row?.activeHolders).toBe(4);
  });
});

describe("D3-MODEL resolves slide labels", () => {
  it("uses the chapter label first, then the catalog label, then the raw key", () => {
    const roles = [role({
      id: "r", name: "President",
      slideMappings: [
        { slideId: "slide_04_president_announcement_1", displayOrder: 1 },
        { slideId: "slide_05_title_sponsor", displayOrder: 2 },
        { slideId: "custom_welcome", displayOrder: 3 },
        { slideId: "custom_unknown", displayOrder: 4 },
      ],
    })];
    const slides = [
      slide({ slideKey: "slide_04_president_announcement_1", label: "President Spot (Our Name)" }),
      slide({ slideKey: "custom_welcome", label: "Welcome Back" }),
      slide({ slideKey: "slide_05_title_sponsor", label: "   " }),
    ];
    const row = buildAssignmentsExportModel({ roles, holders: [], slides }).rows[0];
    expect(row.linkedSlides).toEqual(["President Spot (Our Name)", "Title Sponsor", "Welcome Back", "custom_unknown"]);
  });

  it("orders links by their display order", () => {
    const roles = [role({ id: "r", name: "President", slideMappings: [
      { slideId: "custom_b", displayOrder: 2 }, { slideId: "custom_a", displayOrder: 1 },
    ] })];
    expect(buildAssignmentsExportModel({ roles, holders: [], slides: [] }).rows[0].linkedSlides).toEqual(["custom_a", "custom_b"]);
  });
});

describe("D3-MODEL omits archived links", () => {
  it("drops archived slide links, keeps the rest, and marks a disabled slide", () => {
    const roles = [role({
      id: "r", name: "President",
      slideMappings: [
        { slideId: "custom_old", displayOrder: 1 },
        { slideId: "custom_off", displayOrder: 2 },
        { slideId: "custom_on", displayOrder: 3 },
      ],
    })];
    const slides = [
      slide({ slideKey: "custom_old", label: "Old Slide", isArchived: true, isEnabled: false }),
      slide({ slideKey: "custom_off", label: "Switched Off", isEnabled: false }),
      slide({ slideKey: "custom_on", label: "Live", isArchived: false }),
    ];
    const row = buildAssignmentsExportModel({ roles, holders: [], slides }).rows[0];
    expect(row.linkedSlides).toEqual(["Switched Off [Disabled]", "Live"]);
  });
});

describe("D3-MODEL marks inactive holders and unassigned roles", () => {
  const roles = [
    role({ id: "empty", name: "Empty Role", frequency: "WEEKLY" }),
    role({ id: "team", name: "Team Role", frequency: "MONTHLY", allowMultiple: true }),
    role({ id: "gone", name: "Gone Role", frequency: "TENURE", isActive: false }),
  ];

  it("shows Unassigned for a role with no holder, for active and inactive roles alike", () => {
    const rows = buildAssignmentsExportModel({ roles, holders: [], slides: [] }).rows;
    expect(rows.map((row) => row.holders)).toEqual([["Unassigned"], ["Unassigned"], ["Unassigned"]]);
    expect(rows.map((row) => row.holderCount)).toEqual([0, 0, 0]);
    expect(rows.map((row) => row.roleStatus)).toEqual(["Active", "Active", "Inactive"]);
    expect(rows.map((row) => row.allowsSeveral)).toEqual(["No", "Yes", "No"]);
    expect(rows.map((row) => row.frequency)).toEqual(["Weekly", "Monthly", "Tenure"]);
  });

  it("flags a holder who is inactive in BNI as not on the slides and counts only active holders", () => {
    const holders = [
      holder({ roleDefinitionId: "team", memberName: "Ravi Menon", memberInactive: true, isPrimary: true }),
      holder({ roleDefinitionId: "team", memberName: "Asha Rao", order: 1, title: "Co-Host" }),
    ];
    const row = buildAssignmentsExportModel({ roles, holders, slides: [] }).rows[1];
    expect(row.holders).toEqual(["Ravi Menon [Inactive in BNI - Not on Slides]", "Asha Rao (Co-Host)"]);
    expect(row.holderCount).toBe(2);
    expect(row.activeHolders).toBe(1);
  });
});

describe("D3-MODEL builds the CSV file text", () => {
  it("writes the header, one line per role, counts, and guards a hostile role name", () => {
    const roles = [
      role({ id: "a", name: "=SUM(1,2)", frequency: "WEEKLY", displayOrder: 1, allowMultiple: true, slideMappings: [
        { slideId: "slide_05_title_sponsor", displayOrder: 1 }, { slideId: "custom_off", displayOrder: 2 },
      ] }),
      role({ id: "b", name: "Treasurer", frequency: "TENURE", displayOrder: 1 }),
    ];
    const holders = [
      holder({ roleDefinitionId: "a", memberName: "Asha Rao", isPrimary: true, title: 'The "Boss", Jr' }),
      holder({ roleDefinitionId: "a", memberName: "@evil", order: 1, memberInactive: true }),
    ];
    const slides = [slide({ slideKey: "custom_off", label: "Off Slide", isEnabled: false })];
    const csv = buildAssignmentsCsv({ roles, holders, slides });
    expect(csv).toBe(
      "\u{FEFF}"
      + `${ASSIGNMENTS_CSV_HEADERS.join(",")}\r\n`
      + `"'=SUM(1,2)",Weekly,Active,Yes,"Asha Rao (The ""Boss"", Jr); @evil [Inactive in BNI - Not on Slides]",2,1,Title Sponsor; Off Slide [Disabled],2\r\n`
      + "Treasurer,Tenure,Active,No,Unassigned,0,0,,0\r\n",
    );
    expect(ASSIGNMENTS_CSV_HEADERS).toHaveLength(9);
  });

  it("guards a holder cell that starts with a formula marker", () => {
    const roles = [role({ id: "a", name: "Treasurer" })];
    const holders = [holder({ roleDefinitionId: "a", memberName: "=cmd|' /C calc'!A0" })];
    const line = buildAssignmentsCsv({ roles, holders, slides: [] }).split("\r\n")[1];
    expect(line).toBe("Treasurer,Tenure,Active,No,'=cmd|' /C calc'!A0,1,1,,0");
  });

  it("keeps member names exactly as stored and adds only the formula guard in the CSV", () => {
    const roles = [
      role({ id: "a", name: "Treasurer", displayOrder: 1 }),
      role({ id: "b", name: "Secretary", displayOrder: 2 }),
    ];
    const holders = [
      holder({ roleDefinitionId: "a", memberName: "  李雷  ", isPrimary: true }),
      holder({ roleDefinitionId: "a", memberName: "નામ Zoë García ", order: 1 }),
      holder({ roleDefinitionId: "b", memberName: "  =Ravi", isPrimary: true }),
    ];
    const input = { roles, holders, slides: [] };
    expect(buildAssignmentsExportModel(input).rows.map((row) => row.holders)).toEqual([
      ["  李雷  ", "નામ Zoë García "],
      ["  =Ravi"],
    ]);
    const lines = buildAssignmentsCsv(input).split("\r\n");
    expect(lines[1]).toBe("Treasurer,Tenure,Active,No,  李雷  ; નામ Zoë García ,2,2,,0");
    expect(lines[2]).toBe("Secretary,Tenure,Active,No,'  =Ravi,1,1,,0");
  });

  it("names the file from the chapter slug and the UTC date", () => {
    const at = new Date(86_399_999); // last millisecond of epoch day 0: the UTC stamp is still that day
    expect(assignmentsCsvFileName("kronos", at)).toBe("assignments-kronos-1970-01-01.csv");
    expect(assignmentsCsvFileName("Kronos / BNI", at)).toBe("assignments-kronos-bni-1970-01-01.csv");
    expect(assignmentsCsvFileName(undefined, at)).toBe("assignments-chapter-1970-01-01.csv");
    expect(assignmentsCsvFileName("நிலா", at)).toBe("assignments-chapter-1970-01-01.csv");
  });
});
```

### A5e. New file `src/lib/roles/__tests__/role-defaults-export.test.ts`
```ts
import { describe, expect, it } from "vitest";
import { ROLE_DEFAULTS_CSV_HEADERS, buildRoleDefaultsCsv, roleDefaultsCsvFileName, roleDefaultsCsvRows, type RoleDefaultsExportSource } from "../role-defaults-export";

const snapshot: RoleDefaultsExportSource = {
  versionNumber: 3,
  blueprints: [{ slideKey: "custom_award", name: "Annual Award", type: "DESIGNATION", displayOrder: 1, config: {} }],
  templates: [
    {
      slug: "treasurer", name: "Treasurer", displayOrder: 2, isEnabled: false, allowMultiple: true, frequency: "MONTHLY",
      displayMode: "COMPANY_ONLY", maxPerSlide: 4, maxSlidePages: 2,
      mappings: [
        { slideKey: "custom_award", displayOrder: 2, displayMode: "BLANK", templateKey: "multi_person" },
        { slideKey: "slide_06_gold_sponsor", displayOrder: 1, displayMode: "COMPANY_INFO", templateKey: "sponsor_card" },
      ],
    },
    {
      slug: "president", name: "=HYPERLINK(\"http://evil.example\")", displayOrder: 1, isEnabled: true, allowMultiple: false, frequency: "TENURE",
      displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null,
      mappings: [{ slideKey: "custom_unknown", displayOrder: 1, displayMode: "MEMBER_NAME", templateKey: "single_person" }],
    },
    {
      slug: "report", name: "Report", displayOrder: 3, isEnabled: true, allowMultiple: false, frequency: "WEEKLY",
      displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null,
      mappings: [{ slideKey: "slide_70_st_report_2", displayOrder: 1, displayMode: "ROLE_TITLE", templateKey: "title_only" }],
    },
  ],
};

describe("D3-DEFAULTS exports version, policies and blueprint labels without holders", () => {
  it("has one row per role, in display order, each carrying the published version number", () => {
    const rows = roleDefaultsCsvRows(snapshot);
    expect(rows[0]).toEqual([...ROLE_DEFAULTS_CSV_HEADERS]);
    expect(rows.slice(1).map((row) => [row[0], row[2]])).toEqual([["3", "president"], ["3", "treasurer"], ["3", "report"]]);
  });

  it("writes policy fields in readable form and a blank page limit as Default", () => {
    const rows = roleDefaultsCsvRows(snapshot);
    expect(rows[2]).toEqual([
      "3", "Treasurer", "treasurer", "No", "Monthly", "Company only", "Yes", "4", "2", "2",
      "Gold Sponsor - Sponsor card - Company (+ category on single cards); Annual Award - Group grid - Blank",
    ]);
    expect(rows[1][8]).toBe("Default");
  });

  it("labels a blueprint slide by its name, a catalog slide by its catalog label, and an unknown slide by its key", () => {
    const rows = roleDefaultsCsvRows(snapshot);
    expect(rows[2][10]).toContain("Annual Award - Group grid - Blank");
    expect(rows[2][10]).toContain("Gold Sponsor - Sponsor card - ");
    expect(rows[1][10]).toBe("custom_unknown - Single member card - Name only");
    expect(rows[3][10]).toBe("ST Announcement — Fees & Renewals - Report Title (Existing) - Assignment title");
  });

  it("has no member or holder column and guards a hostile role name", () => {
    expect(ROLE_DEFAULTS_CSV_HEADERS.some((header) => /member name|holder name|email|phone/i.test(header))).toBe(false);
    const line = buildRoleDefaultsCsv(snapshot).split("\r\n")[1];
    expect(line.startsWith("3,\"'=HYPERLINK(\"\"http://evil.example\"\")\",president,Yes,Tenure,")).toBe(true);
  });

  it("starts with the BOM and ends every line with CRLF", () => {
    const csv = buildRoleDefaultsCsv(snapshot);
    expect(csv.startsWith("\u{FEFF}Version,Role,Role Key,")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.split("\r\n")).toHaveLength(5);
  });

  it("names the file from the version number and the UTC date", () => {
    const at = new Date(86_399_999); // last millisecond of epoch day 0: the UTC stamp is still that day
    expect(roleDefaultsCsvFileName(3, at)).toBe("role-defaults-v3-1970-01-01.csv");
    expect(roleDefaultsCsvFileName(Number.NaN, at)).toBe("role-defaults-v0-1970-01-01.csv");
  });
});
```

### A5f. New file `src/app/(dashboard)/[chapterSlug]/assignments/export-controls.test.tsx`
This is a new file next to the existing page tests, **not** an edit of `page.test.tsx`: the existing file's mocks are
fixed data (one inactive role, no `selectedChapter`, no loading or error states) and cannot express these cases.
The fake clock is set from a plain millisecond number (the last millisecond of the first UTC day of the epoch), so no
calendar or clock text is written in these fixtures; the expected UTC stamp is `1970-01-01`. The two helpers `holdWrite`
and `holdRefetch` hold work open on the same `QueryClient` the page uses, and the tests wait with `waitFor` for each
change, because TanStack Query tells React about each change asynchronously. `holdWrite` takes the mutation key of the
write it holds: `CHAPTER_A_WRITE` is the key that every write of chapter-a carries (written out on purpose, it is the
contract with the hooks, and §A5h pins the same literal), and leaving the key out holds a plain mutation like the
notification bell's mark-as-read. To prove that something does NOT change, `settle()` first waits one timer turn.
```tsx
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MutationObserver, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Page from "./page";

type Query<T> = { data: T | undefined; isLoading: boolean; isError: boolean };
const mocks = vi.hoisted(() => ({
  download: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
  save: vi.fn(),
  userRole: "CHAPTER_ADMIN",
  roles: { data: undefined, isLoading: false, isError: false } as Query<{ data: unknown[] }>,
  designations: { data: undefined, isLoading: false, isError: false } as Query<{ data: unknown[] }>,
  slides: { data: undefined, isLoading: false, isError: false } as Query<{ data: unknown[] }>,
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/lib/export/download-text", () => ({ downloadTextFile: mocks.download }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "actor-a", role: mocks.userRole, designations: [], allowedPages: [], permissionRevision: "rev-a" } }, status: "authenticated" }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter-a", selectedChapter: { id: "chapter-a", name: "Kronos", slug: "kronos" } }) }));
vi.mock("@/hooks/useRoleDefinitions", () => ({ useRoleDefinitions: () => mocks.roles, useCreateRole: () => ({ mutateAsync: vi.fn() }), useUpdateRole: () => ({ mutateAsync: vi.fn() }), useDeleteRole: () => ({ mutateAsync: vi.fn() }), useUpdateSlideMappings: () => ({ mutateAsync: vi.fn() }), useSeedMissingDefaultRoles: () => ({ mutateAsync: vi.fn() }), isConflictError: () => false }));
vi.mock("@/hooks/useDesignations", () => ({ useDesignations: () => mocks.designations, useSaveDesignations: () => ({ mutateAsync: mocks.save }) }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: { data: [{ id: "member-new", firstName: "New", lastName: "Holder", company: "Fixture", status: "ACTIVE" }] }, isLoading: false }) }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("@/hooks/useSlideDefinitions", () => ({ useSlideDefinitions: () => mocks.slides }));
vi.mock("@/hooks/useRoleSlideLinks", () => ({ useRoleSlideLinks: () => ({ preview: {}, review: { mutateAsync: vi.fn() }, apply: {}, undo: {} }) }));

const PRESIDENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const GREETER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const baseRole = { chapterId: "chapter-a", maxPerSlide: 1, maxSlidePages: null, displayMode: "ROLE_TITLE", assigneeCount: 0, lastUpdated: null, mappingRevision: 0, updatedAt: new Date(0).toISOString(), defaultTemplateSlug: null };
const roles = [
  { ...baseRole, id: PRESIDENT_ID, name: "President", slug: "president", allowMultiple: false, frequency: "TENURE", displayOrder: 1, isActive: true,
    slideMappings: [
      { id: "m1", slideId: "slide_04_president_announcement_1", displayOrder: 1, displayMode: "ROLE_TITLE", templateKey: "single_person" },
      { id: "m2", slideId: "custom_old", displayOrder: 2, displayMode: "ROLE_TITLE", templateKey: "single_person" },
    ] },
  { ...baseRole, id: GREETER_ID, name: "Greeter", slug: "greeter", allowMultiple: true, frequency: "WEEKLY", displayOrder: 1, isActive: true, slideMappings: [] },
];
const designation = { id: "d1", chapterId: "chapter-a", roleDefinitionId: PRESIDENT_ID, memberId: "member-asha", title: null, isPrimary: true, order: 0, member: { firstName: "Asha", lastName: "Rao", company: "Fixture", category: "Fixture", status: "ACTIVE" } };
const slides = [
  { id: "s1", slideKey: "slide_04_president_announcement_1", label: "President Spot", isEnabled: true, isArchived: false },
  { id: "s2", slideKey: "custom_old", label: "Old Spot", isEnabled: false, isArchived: true },
];
const HEADER = "Role,Frequency,Role Status,Allows Several Holders,Holders,Holder Count,Active Holders,Linked Slides,Linked Slide Count";
// Fake clock: the last millisecond of epoch day 0, so the expected UTC stamp is 1970-01-01.
const FIXTURE_NOW_MS = 86_399_999;

function mount(client = new QueryClient()) { return render(<QueryClientProvider client={client}><Page /></QueryClientProvider>); }
const exportButton = () => screen.getByRole("button", { name: "Export CSV" });

// The mutation key that every assignment, role and slide-link write of chapter-a carries (written out on purpose:
// this key is the contract between the page and the hooks; the hook tests pin the same literal).
const CHAPTER_A_WRITE = ["assignment-writes", "chapter-a"] as const;

// Hold a write or a refetch open on the SAME QueryClient the page uses, so the page's own useIsMutating and
// useIsFetching see it. Each helper returns a function that lets the held work finish. A held write with no key is
// the same state as the notification bell's mark-as-read (a plain mutation without a key), also when it is paused offline.
async function holdWrite(client: QueryClient, mutationKey?: readonly unknown[]) {
  let release!: () => void;
  const observer = new MutationObserver(client, { mutationKey, mutationFn: () => new Promise<void>((resolve) => { release = resolve; }) });
  await act(async () => { void observer.mutate(); });
  return () => act(async () => { release(); });
}
// TanStack Query tells React about a change one timer turn later: wait one turn before asserting that NOTHING changed.
const settle = () => act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)); });
async function holdRefetch(client: QueryClient, root: string) {
  let release!: () => void;
  await act(async () => {
    void client.fetchQuery({ queryKey: [root, "chapter-a"], queryFn: () => new Promise<null>((resolve) => { release = () => resolve(null); }) });
  });
  return () => act(async () => { release(); });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.userRole = "CHAPTER_ADMIN";
  mocks.roles = { data: { data: roles }, isLoading: false, isError: false };
  mocks.designations = { data: { data: [designation] }, isLoading: false, isError: false };
  mocks.slides = { data: { data: slides }, isLoading: false, isError: false };
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FIXTURE_NOW_MS);
});
afterEach(() => vi.useRealTimers());

// Shared CI runner load can push assignment page user-event flows past Vitest's default test timeout.
describe("D3-PAGE gates exports", { timeout: 15_000 }, () => {
  it("enables Export CSV, outside the editing fieldset, when the saved data is fully loaded", () => {
    mount();
    expect(exportButton()).toBeEnabled();
    expect(exportButton().closest("fieldset")).toBeNull();
    expect(exportButton()).not.toHaveAttribute("aria-describedby");
    expect(screen.queryByText(/Nothing Can Be Exported|Save Your Changes First|Still Loading|Saving in Progress|Reload This Page/)).not.toBeInTheDocument();
  });

  it("enables Export CSV for an ordinary read-only LT member (no assignments.manage needed)", () => {
    mocks.userRole = "LT_MEMBER";
    mount();
    expect(screen.getByRole("button", { name: "Link roles to slides" })).toBeDisabled();
    expect(exportButton()).toBeEnabled();
  });

  it.each([
    ["slides are still loading", () => { mocks.slides = { data: undefined, isLoading: true, isError: false }; }, "Still Loading Slides"],
    ["the slide read failed (for example no ppt.read)", () => { mocks.slides = { data: undefined, isLoading: false, isError: true }; }, "Not All Assignment Data Could Be Read, So Nothing Can Be Exported"],
    ["the role read failed", () => { mocks.roles = { data: undefined, isLoading: false, isError: true }; }, "Not All Assignment Data Could Be Read, So Nothing Can Be Exported"],
    ["the assignment read failed", () => { mocks.designations = { data: undefined, isLoading: false, isError: true }; }, "Not All Assignment Data Could Be Read, So Nothing Can Be Exported"],
  ])("disables Export CSV when %s", async (_name, arrange, reason) => {
    arrange();
    mount();
    expect(exportButton()).toBeDisabled();
    expect(screen.getByText(reason)).toBeVisible();
    expect(exportButton()).toHaveAccessibleDescription(reason);
    await userEvent.click(exportButton());
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it("disables Export CSV while there are unsaved changes and never exports them", async () => {
    mount();
    await userEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await userEvent.click(screen.getByRole("button", { name: /New Holder/ }));
    expect(exportButton()).toBeDisabled();
    expect(screen.getByText("Save Your Changes First")).toBeVisible();
    expect(exportButton()).toHaveAccessibleDescription("Save Your Changes First");
    await userEvent.click(exportButton());
    expect(mocks.download).not.toHaveBeenCalled();
  });
});

describe("D3-PAGE exports saved data", { timeout: 15_000 }, () => {
  it("downloads one CSV named from the chapter slug and the UTC date, with a BOM, CRLF and one row per role", async () => {
    mount();
    await userEvent.click(exportButton());
    expect(mocks.download).toHaveBeenCalledTimes(1);
    const [fileName, text] = mocks.download.mock.calls[0];
    expect(fileName).toBe("assignments-kronos-1970-01-01.csv");
    expect(text).toBe(
      `\u{FEFF}${HEADER}\r\n`
      + "Greeter,Weekly,Active,Yes,Unassigned,0,0,,0\r\n"
      + "President,Tenure,Active,No,Asha Rao,1,1,President Spot,1\r\n",
    );
  });

  it("includes a new holder only after the save has completed", async () => {
    const names: Record<string, [string, string]> = { "member-asha": ["Asha", "Rao"], "member-new": ["New", "Holder"] };
    mocks.save.mockImplementation(async (input: { assignments: Array<{ memberId: string }> }) => ({
      data: input.assignments.map((row, index) => ({ ...row, id: `saved-${index}`, member: { firstName: names[row.memberId][0], lastName: names[row.memberId][1], status: "ACTIVE" } })),
    }));
    mount();
    await userEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await userEvent.click(screen.getByRole("button", { name: /New Holder/ }));
    expect(exportButton()).toBeDisabled();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(exportButton()).toBeEnabled());
    await userEvent.click(exportButton());
    const text = mocks.download.mock.calls[0][1] as string;
    expect(text).toContain("\r\nGreeter,Weekly,Active,Yes,New Holder,1,1,,0\r\n");
    expect(text).toContain("\r\nPresident,Tenure,Active,No,Asha Rao,1,1,President Spot,1\r\n");
  });

  it("shows an error message instead of crashing when the file cannot be created", async () => {
    mocks.download.mockImplementation(() => { throw new Error("blocked"); });
    mount();
    await userEvent.click(exportButton());
    expect(mocks.toast.error).toHaveBeenCalledWith("The Export File Could Not Be Created. Try Again.");
  });
});

describe("D3-PAGE waits for writes and refetches", { timeout: 15_000 }, () => {
  it("stays disabled from the start of a role or slide-link write until its refetch has finished", async () => {
    const client = new QueryClient();
    mount(client);
    expect(exportButton()).toBeEnabled();
    const finishWrite = await holdWrite(client, CHAPTER_A_WRITE);
    await waitFor(() => expect(exportButton()).toBeDisabled());
    expect(screen.getByText("Saving in Progress")).toBeVisible();
    const finishRefetch = await holdRefetch(client, "role-definitions");
    await finishWrite();
    await waitFor(() => expect(screen.getByText("Still Loading Assignment Data")).toBeVisible());
    expect(exportButton()).toBeDisabled();
    await userEvent.click(exportButton());
    expect(mocks.download).not.toHaveBeenCalled();
    await finishRefetch();
    await waitFor(() => expect(exportButton()).toBeEnabled());
    expect(screen.queryByText(/Saving in Progress|Still Loading Assignment Data/)).not.toBeInTheDocument();
  });

  it.each(["role-definitions", "designations", "slide-definitions"])("stays disabled while a %s refetch is running", async (root) => {
    const client = new QueryClient();
    mount(client);
    const finish = await holdRefetch(client, root);
    await waitFor(() => expect(exportButton()).toBeDisabled());
    expect(screen.getByText("Still Loading Assignment Data")).toBeVisible();
    expect(exportButton()).toHaveAccessibleDescription("Still Loading Assignment Data");
    await userEvent.click(exportButton());
    expect(mocks.download).not.toHaveBeenCalled();
    await finish();
    await waitFor(() => expect(exportButton()).toBeEnabled());
  });
});

describe("D3-PAGE ignores unrelated pending mutations", { timeout: 15_000 }, () => {
  it.each([
    ["a mutation without a key (like the notification bell's mark-as-read)", undefined],
    ["an assignment write of another chapter", ["assignment-writes", "chapter-b"]],
    ["a mutation of another feature", ["seating", "chapter-a"]],
  ] as const)("keeps Export CSV enabled and working while %s is pending", async (_name, key) => {
    const client = new QueryClient();
    mount(client);
    const finish = await holdWrite(client, key);
    await settle();
    expect(client.isMutating()).toBe(1);
    expect(exportButton()).toBeEnabled();
    expect(screen.queryByText(/Saving in Progress|Still Loading/)).not.toBeInTheDocument();
    await userEvent.click(exportButton());
    expect(mocks.download).toHaveBeenCalledTimes(1);
    await finish();
    expect(exportButton()).toBeEnabled();
  });
});
```

### A5g. Edit `src/components/admin/__tests__/RoleDefaultsEditor.test.tsx`
Apply this diff (it widens one import, adds one mock of the download helper for the whole file, and appends one
`describe`). The 8 existing tests stay untouched and must still pass:
```diff
--- a/src/components/admin/__tests__/RoleDefaultsEditor.test.tsx
+++ b/src/components/admin/__tests__/RoleDefaultsEditor.test.tsx
@@ -1,3 +1,3 @@
-import { describe, expect, it, vi } from "vitest";
+import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
 import { render, screen, waitFor } from "@testing-library/react";
 import userEvent from "@testing-library/user-event";
@@ -5,4 +5,7 @@
 import type { RoleDefaultSnapshot } from "@/lib/roles/default-version-contract";
 
+const download = vi.hoisted(() => vi.fn());
+vi.mock("@/lib/export/download-text", () => ({ downloadTextFile: download }));
+
 const snapshot: RoleDefaultSnapshot = {
   versionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", versionNumber: 1,
@@ -91,2 +94,68 @@
   });
 });
+
+const EXPORT_HEADER = "Version,Role,Role Key,Enabled for Future Chapters,Frequency,Display Mode,Allows Several Holders,Members per Slide,Page Limit,Order,Linked Slides";
+
+describe("D3-EDITOR exports the published baseline despite an unpublished draft", { timeout: 15_000 }, () => {
+  beforeEach(() => {
+    download.mockReset();
+    vi.useFakeTimers({ toFake: ["Date"] });
+    vi.setSystemTime(86_399_999); // last millisecond of epoch day 0: every stamp below must read 1970-01-01
+  });
+  afterEach(() => vi.useRealTimers());
+
+  it("exports exactly the published version, not the edited draft", async () => {
+    const user = userEvent.setup();
+    render(<RoleDefaultsEditor snapshot={snapshot} publish={vi.fn()} />);
+    const name = screen.getByLabelText("Role name for president");
+    await user.clear(name); await user.type(name, "Chapter President");
+    await user.click(screen.getByLabelText("Enable Chapter President for future chapters"));
+    await user.click(screen.getByRole("button", { name: "Add role" }));
+    await user.click(screen.getByRole("button", { name: "Export Published CSV" }));
+    expect(download).toHaveBeenCalledTimes(1);
+    const [fileName, text] = download.mock.calls[0];
+    expect(fileName).toBe("role-defaults-v1-1970-01-01.csv");
+    expect(text).toBe(
+      `\u{FEFF}${EXPORT_HEADER}\r\n`
+      + "1,President,president,Yes,Tenure,Assignment title,No,1,Default,1,President Announcement - Sponsor card - Assignment title\r\n",
+    );
+    expect(text).not.toContain("Chapter President");
+    expect(text).not.toContain("new-role-2");
+  });
+
+  it("exports the new version after a publication is accepted", async () => {
+    const user = userEvent.setup();
+    const accepted = { ...snapshot, versionNumber: 2, versionId: "version-two", templates: [{ ...snapshot.templates[0], name: "Chapter President" }] };
+    render(<RoleDefaultsEditor snapshot={snapshot} publish={vi.fn().mockResolvedValue(accepted)} />);
+    const name = screen.getByLabelText("Role name for president");
+    await user.clear(name); await user.type(name, "Chapter President");
+    await user.click(screen.getByRole("button", { name: "Review changes" }));
+    await user.click(screen.getByRole("button", { name: "Publish defaults" }));
+    await screen.findByText("Version 2 published for future chapters.");
+    await user.click(screen.getByRole("button", { name: "Export Published CSV" }));
+    const [fileName, text] = download.mock.calls[0];
+    expect(fileName).toBe("role-defaults-v2-1970-01-01.csv");
+    expect(text).toContain("\r\n2,Chapter President,president,Yes,");
+  });
+
+  it("is disabled while a publication is in flight", async () => {
+    const user = userEvent.setup();
+    render(<RoleDefaultsEditor snapshot={snapshot} publish={vi.fn().mockReturnValue(new Promise(() => {}))} />);
+    await user.click(screen.getByRole("button", { name: "Review changes" }));
+    await user.click(screen.getByRole("button", { name: "Publish defaults" }));
+    expect(screen.getByRole("button", { name: "Export Published CSV" })).toBeDisabled();
+    expect(download).not.toHaveBeenCalled();
+  });
+
+  it("is not offered when no version has been configured", () => {
+    render(<RoleDefaultsEditor snapshot={null} publish={vi.fn()} />);
+    expect(screen.queryByRole("button", { name: "Export Published CSV" })).not.toBeInTheDocument();
+  });
+
+  it("shows an error message instead of crashing when the file cannot be created", async () => {
+    download.mockImplementation(() => { throw new Error("blocked"); });
+    render(<RoleDefaultsEditor snapshot={snapshot} publish={vi.fn()} />);
+    await userEvent.setup().click(screen.getByRole("button", { name: "Export Published CSV" }));
+    expect(await screen.findByRole("alert")).toHaveTextContent("The Export File Could Not Be Created. Try Again.");
+  });
+});
```

### A5h. New file `src/hooks/__tests__/assignment-write-keys.test.tsx`
This file runs the REAL hooks (only the session is mocked, and every request waits at one gate). It starts one write of
each kind for chapter-a and asks the query client which mutation keys are pending. It ties the hooks (§A4i to §A4k) to the
key the page counts (§A4f, §A5f).
```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSaveDesignations } from "../useDesignations";
import { useCreateRole, useDeleteRole, useReorderRoles, useSeedMissingDefaultRoles, useUpdateRole, useUpdateSlideMappings } from "../useRoleDefinitions";
import { useRoleSlideLinks } from "../useRoleSlideLinks";

vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "actor-a", permissionRevision: "revision-a" } }, status: "authenticated" }) }));

// The mutation key is the contract with the Assignments page (export-controls.test.tsx uses the same literal).
const CHAPTER_A_WRITE = ["assignment-writes", "chapter-a"] as const;
const CHAPTER_B_WRITE = ["assignment-writes", "chapter-b"] as const;

// Every request waits at one gate. The returned function opens it, and every request is then answered with an empty list.
function holdRequests() {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => { open = resolve; });
  vi.stubGlobal("fetch", vi.fn(async () => { await gate; return new Response(JSON.stringify({ data: [] }), { status: 200 }); }));
  return () => act(async () => { open(); });
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

afterEach(() => vi.unstubAllGlobals());

// Each entry calls one REAL hook for chapter-a and returns a function that starts its write.
const writes: Array<[string, () => () => void]> = [
  ["saving assignments (useSaveDesignations)", () => { const write = useSaveDesignations("chapter-a"); return () => write.mutate({ chapterId: "chapter-a", assignments: [] }); }],
  ["creating a role (useCreateRole)", () => { const write = useCreateRole("chapter-a"); return () => write.mutate({ name: "Role", allowMultiple: false, frequency: "WEEKLY" }); }],
  ["changing a role (useUpdateRole)", () => { const write = useUpdateRole("chapter-a"); return () => write.mutate({ roleId: "role-1", name: "Renamed" }); }],
  ["deleting a role (useDeleteRole)", () => { const write = useDeleteRole("chapter-a"); return () => write.mutate("role-1"); }],
  ["reordering roles (useReorderRoles)", () => { const write = useReorderRoles("chapter-a"); return () => write.mutate(["role-1"]); }],
  ["changing the slide links of a role (useUpdateSlideMappings)", () => { const write = useUpdateSlideMappings("chapter-a"); return () => write.mutate({ roleId: "role-1", mappings: [] }); }],
  ["adding the missing default roles (useSeedMissingDefaultRoles)", () => { const write = useSeedMissingDefaultRoles("chapter-a"); return () => write.mutate(); }],
  ["applying slide links (useRoleSlideLinks apply)", () => { const links = useRoleSlideLinks({ chapterId: "chapter-a", actorUserId: "actor-a" }); return () => links.apply.mutate({ idempotencyKey: "key", previewToken: "token", operations: [], confirmedRoleIds: [] }); }],
  ["undoing slide links (useRoleSlideLinks undo)", () => { const links = useRoleSlideLinks({ chapterId: "chapter-a", actorUserId: "actor-a" }); return () => links.undo.mutate({ receiptId: "receipt", idempotencyKey: "key" }); }],
];

describe("D3-KEYS every assignment, role and slide-link write carries the chapter's key", () => {
  it.each(writes)("%s", async (_name, useStarter) => {
    const open = holdRequests();
    const { client, wrapper } = setup();
    const { result } = renderHook(useStarter, { wrapper });
    act(() => result.current());
    expect(client.isMutating({ mutationKey: CHAPTER_A_WRITE })).toBe(1);
    expect(client.isMutating({ mutationKey: CHAPTER_B_WRITE })).toBe(0);
    expect(client.isMutating({ mutationKey: ["seating", "chapter-a"] })).toBe(0);
    await open();
    await waitFor(() => expect(client.isMutating()).toBe(0));
  });

  it("scopes the key to the chapter the hook was given", async () => {
    const open = holdRequests();
    const { client, wrapper } = setup();
    const { result } = renderHook(() => { const write = useUpdateRole("chapter-b"); return () => write.mutate({ roleId: "role-1", name: "Renamed" }); }, { wrapper });
    act(() => result.current());
    expect(client.isMutating({ mutationKey: CHAPTER_B_WRITE })).toBe(1);
    expect(client.isMutating({ mutationKey: CHAPTER_A_WRITE })).toBe(0);
    await open();
    await waitFor(() => expect(client.isMutating()).toBe(0));
  });

  it("leaves the slide-link review (a preview that writes nothing) without the key", async () => {
    const open = holdRequests();
    const { client, wrapper } = setup();
    const { result } = renderHook(() => { const links = useRoleSlideLinks({ chapterId: "chapter-a", actorUserId: "actor-a" }); return () => links.review.mutate({ intent: "manual", roleIds: [] }); }, { wrapper });
    act(() => result.current());
    expect(client.isMutating()).toBe(1);
    expect(client.isMutating({ mutationKey: CHAPTER_A_WRITE })).toBe(0);
    await open();
    await waitFor(() => expect(client.isMutating()).toBe(0));
  });
});
```

## A6. Commands (D3a)
All commands run in git-bash inside the worktree. Vitest 4.1.4 treats each word after `--` as a **case-insensitive
substring of the test file path** (not a glob, not a test name). Every word below was checked so that it selects only the
files named. A word that matches nothing does not fail a command whose other words match, so always check the **file
count** in the summary line, not just "0 failed".

### A6a. Red receipts (BEFORE you create any file of §A4)
Create the eight test files (§A3 files 8-14 and 19) first. Do not create files 1-5 and 15, and do not apply the diffs of
§A4f, §A4g, §A4i, §A4j and §A4k yet. Then run:
```bash
npm run test:unit -- csv-text export-file-name download-text assignments-export role-defaults-export export-controls RoleDefaultsEditor assignment-write-keys
```
Expected on the unchanged code (copy the output into the card):
- `Test Files  8 failed (8)` and `Tests  31 failed | 10 passed (41)`.
- Five files fail to **load** with an import-resolution error for the module they test (that module does not exist yet;
  this is the expected red for a brand-new module; for example `Failed to resolve import "../download-text"`):
  `csv-text.test.ts`, `export-file-name.test.ts`, `download-text.test.ts`, `assignments-export.test.ts`,
  `role-defaults-export.test.ts`.
- 31 named tests fail: the 17 tests of `export-controls.test.tsx` (every test of the groups `D3-PAGE gates exports`,
  `D3-PAGE exports saved data`, `D3-PAGE waits for writes and refetches` and `D3-PAGE ignores unrelated pending
  mutations`), 4 of the 5 new `D3-EDITOR` tests (all except `is not offered when no version has been configured`) and 10
  of the 11 `D3-KEYS` tests (all except `leaves the slide-link review (a preview that writes nothing) without the key`).
- The 10 that pass are the 8 existing tests of `RoleDefaultsEditor.test.tsx`, `D3-EDITOR is not offered when no version
  has been configured` (correct on old code: there is no button) and `D3-KEYS leaves the slide-link review (a preview that
  writes nothing) without the key` (correct on old code: nothing carries a key yet).
Do not commit the old code with the new tests; the commit has both together.

### A6b. Green (after §A4)
Same command:
```bash
npm run test:unit -- csv-text export-file-name download-text assignments-export role-defaults-export export-controls RoleDefaultsEditor assignment-write-keys
```
Expected: `Test Files  8 passed (8)` and `Tests  115 passed (115)`, 0 failed, 0 skipped. By file: `csv-text` 38, `export-file-name` 14,
`download-text` 4, `assignments-export` 12, `role-defaults-export` 6, `export-controls` 17, `RoleDefaultsEditor` 13,
`assignment-write-keys` 11.
If your counts differ, you changed a file: do not edit a test to make a number match; compare with this pack.

### A6c. Regression set (existing suites that load the changed files)
```bash
npm run test:unit -- "assignments/page.test" "assignments/display-mode-settings" "assignments/save-identity" useRoleDefaults "role-defaults/__tests__" useDesignations useRoleDefinitions useRoleSlideLinks FieldsUnderPhotoControl
```
Expected: `Test Files  9 passed (9)` and `Tests  56 passed (56)` (page.test 6, display-mode-settings 2, save-identity 3,
useRoleDefaults 5, the role-defaults API route test 12, useDesignations 5, useRoleDefinitions 6, useRoleSlideLinks 9,
FieldsUnderPhotoControl 8). The last four are the existing suites that run the edited hooks. Do not edit any of those
files. The MR pipeline's `unit-tests` job runs the whole suite; its green result on the head SHA is the full regression
proof.

### A6d. Gate (each must exit 0)
```bash
npm run lint
npx tsc --noEmit
npm run build
```

### A6e. Commit locally, then the mutation proofs
Make the one commit **now, before pushing** (message in §A7). Then, for each mutation: make exactly the edit, run the
green command of §A6b, check the result below, then restore **only that file** with `git checkout -- <file>` (safe,
because your work is committed) and check `git status --short` prints nothing.

| # | File | Edit |
|---|---|---|
| M1 | `src/lib/export/csv-text.ts` | in `FORMULA_START` change `[=+\-@]` to `[=+\-]` (stop guarding `@`) |
| M2 | `src/lib/export/csv-text.ts` | in `csvCell` change `/[",\r\n]/` to `/[",\n]/` (stop quoting a carriage return) |
| M3 | `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx` | delete the line `if (hasChanges) return "Save Your Changes First";` |
| M4 | `src/components/admin/RoleDefaultsEditor.tsx` | change `buildRoleDefaultsCsv(baseline)` to `buildRoleDefaultsCsv({ ...draft, versionNumber: baseline.versionNumber })` (export the draft) |
| M5 | `src/lib/designations/assignments-export.ts` | delete the line `if (slide?.isArchived) return [];` |
| M6 | `src/lib/designations/assignments-export.ts` | in `holderText` change `const name = holder.memberName;` to `const name = holder.memberName.trim();` (trim the stored name) |
| M7 | `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx` | change `if (savingAssignments || saveMutation.isPending || writesPending > 0)` to `if (savingAssignments || saveMutation.isPending)` (ignore other pending writes) |
| M8 | `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx` | delete the line `if (readsPending > 0) return "Still Loading Assignment Data";` (ignore pending refetches) |
| M9 | `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx` | change `useIsMutating({ mutationKey: assignmentWriteKey(selectedChapterId) })` to `useIsMutating()` (count every pending mutation of the app again) |
| M10 | `src/hooks/useDesignations.ts` | in `useSaveDesignations` delete `mutationKey: assignmentWriteKey(selectedChapterId), ` (the key, its comma and the space after it) |
| M11 | `src/hooks/useRoleDefinitions.ts` | in `useUpdateRole` delete `mutationKey: assignmentWriteKey(chapterId), ` (the key, its comma and the space after it) |
| M12 | `src/hooks/useRoleSlideLinks.ts` | in the line `const apply = useMutation({ ... })` delete `mutationKey: assignmentWriteKey(chapterId), ` (the key, its comma and the space after it) |

Expected result of the §A6b command after each edit (these exact failures and no others):
- **M1**: `Tests  2 failed | 113 passed (115)`. Failing: `D3-CSV guards formulas > prefixes an apostrophe: "@SUM(A1)"` and the
  case whose input is `@x` behind an invisible BOM.
- **M2**: `Tests  2 failed | 113 passed (115)`. Failing: `D3-CSV quotes delimiters > csvCell("lone\rreturn") ...` and
  `D3-CSV guards formulas > guards first and quotes second, so a hostile cell with a comma stays one safe cell`.
- **M3**: `Tests  2 failed | 113 passed (115)`. Failing: `D3-PAGE gates exports > disables Export CSV while there are unsaved
  changes and never exports them` and `D3-PAGE exports saved data > includes a new holder only after the save has completed`.
- **M4**: `Tests  1 failed | 114 passed (115)`. Failing: `D3-EDITOR ... > exports exactly the published version, not the
  edited draft`.
- **M5**: `Tests  3 failed | 112 passed (115)`. Failing: `D3-MODEL omits archived links > drops archived slide links, keeps
  the rest, and marks a disabled slide`, `D3-PAGE exports saved data > downloads one CSV named from the chapter slug and the
  UTC date, with a BOM, CRLF and one row per role`, and `D3-PAGE exports saved data > includes a new holder only after the
  save has completed`.
- **M6**: `Tests  1 failed | 114 passed (115)`. Failing: `D3-MODEL builds the CSV file text > keeps member names exactly as
  stored and adds only the formula guard in the CSV`.
- **M7**: `Tests  1 failed | 114 passed (115)`. Failing: `D3-PAGE waits for writes and refetches > stays disabled from the
  start of a role or slide-link write until its refetch has finished`.
- **M8**: `Tests  4 failed | 111 passed (115)`. Failing: `D3-PAGE waits for writes and refetches > stays disabled from the
  start of a role or slide-link write until its refetch has finished` and the three tests `D3-PAGE waits for writes and
  refetches > stays disabled while a role-definitions refetch is running` (and the same for `designations` and
  `slide-definitions`).
- **M9**: `Tests  3 failed | 112 passed (115)`. Failing: the three tests of `D3-PAGE ignores unrelated pending mutations`
  (`... while a mutation without a key (like the notification bell's mark-as-read) is pending`, `... while an assignment
  write of another chapter is pending`, `... while a mutation of another feature is pending`).
- **M10**: `Tests  1 failed | 114 passed (115)`. Failing: `D3-KEYS every assignment, role and slide-link write carries the
  chapter's key > saving assignments (useSaveDesignations)`.
- **M11**: `Tests  2 failed | 113 passed (115)`. Failing: `D3-KEYS ... > changing a role (useUpdateRole)` and `D3-KEYS ... >
  scopes the key to the chapter the hook was given`.
- **M12**: `Tests  1 failed | 114 passed (115)`. Failing: `D3-KEYS ... > applying slide links (useRoleSlideLinks apply)`.

Paste, for each of M1-M12, the failing test names and the summary line, and the empty `git status --short` after the
restore. A mutation that does not produce exactly its failures means a test is weaker than this pack says: stop and report
it as BLOCKED with the output.

## A7. Commit, push, MR (D3a)
- One commit: `feat(assignments): export the assignments and the published role defaults as CSV`
  (add the trailer lines your tooling normally adds).
- `git push gitlab feat/assignments-export-print`
- Open an MR to `next` with the same title. Description: the acceptance card (§A8), then the merge-rules checklist (§A8b),
  then this "Notes for reviewers" block, copied as is:
  ```
  Notes for reviewers
  - Browser only: the CSV is built from data the page already loads. No API route, schema, permission or dependency change.
    Outside the page, the only change is a mutationKey entry on the assignment, role and slide-link write hooks.
  - Export CSV needs no assignments.manage. It is enabled only when roles, assignments and slides all loaded (slides need
    ppt.read), nothing is unsaved, and no write of this chapter or refetch is running, so a user without ppt.read gets a
    disabled button, never a half-empty file.
  - Pending writes are counted by one chapter-scoped mutation key (assignment-writes) that the save, role and slide-link
    write hooks carry. Unrelated mutations on the shared query client, such as the notification bell's mark-as-read, do
    not disable the buttons (page tests and hook tests).
  - The file date and the file name use the UTC date, which can be the previous calendar day in Ahmedabad because
    Ahmedabad is ahead of UTC.
  - Part B (Print) is a second MR that starts after this one is merged.
  ```
- With glab, if you use it: `glab mr create --source-branch feat/assignments-export-print --target-branch next --title "<the commit title>" --draft`,
  then `glab mr update <MR id> --ready --label status::ready-to-merge` once every numbered card line is complete.

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA**;
2. the acceptance card (§A8), lines 1-11, is in the MR description with every line filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR **after** lines 1-11 are complete;
4. the merge-rules checklist (§A8b) is in the MR description with your lines ticked.

You do not need to ask anyone for a review or an approval. Our review job picks the MR up, reviews your exact head SHA
and, if it passes our merge gate, merges it into `next`. If we need changes, we post them as MR comments tied to a card line; fix
them and push. A new push means we review the new head again. **Do not merge, do not set auto-merge, do not rebase after
review starts.** If `next` moves before review starts, remove the label, rebase onto `gitlab/next`, repeat every receipt
and gate, and push; after review starts, write `BLOCKED: target advanced` on the MR and wait for our instructions.

## A8. Acceptance card (copy into the MR description and fill in every line)
```
PACK D3a (assignments and role-defaults CSV export) acceptance card
Branched from (gitlab/next SHA): ________
Head SHA: ________   Pipeline: #____ success on this head: yes/no
[ ] 1. Base check (pack A2): paste the output of `git rev-parse gitlab/next` (must be 1b3256ce0d8094854913e7c574745ebf913ffa6f) and `BASE-OK`
[ ] 2. `git diff --stat gitlab/next...HEAD` pasted: exactly the 19 files of pack A3 (13 new, 6 edited)
[ ] 3. page.tsx: paste `git diff gitlab/next...HEAD -- "src/app/(dashboard)/[chapterSlug]/assignments/page.tsx"`; it must equal the diff of pack A4f
[ ] 4. RoleDefaultsEditor.tsx and the three hook files: paste their diffs; they must equal packs A4g, A4i, A4j and A4k
[ ] 5. Red receipts (pack A6a): the output on the old code: the five load failures and `31 failed | 10 passed (41)`
[ ] 6. Green (pack A6b): the summary `Test Files  8 passed (8)` / `Tests  115 passed (115)` and the list of the eight test files
[ ] 7. Regression (pack A6c): `Test Files  9 passed (9)` / `Tests  56 passed (56)`; any file that did not run is named and counts as not passed
[ ] 8. lint, tsc, build: exit 0 for each (paste the last line of each and its exit code)
[ ] 9. Mutation proofs M1-M12 (pack A6e): for each, the failing test names and the summary line, and the empty `git status --short` after restoring
[ ] 10. `git diff --stat gitlab/next...HEAD -- package.json package-lock.json` prints nothing; no file outside pack A3 changed
[ ] 11. The "Notes for reviewers" block (pack A7) is in this description
```
Complete every numbered card line before adding `status::ready-to-merge`. Review agents independently review the exact head, perform the merge gate, merge using a merge commit, and record deployment and assigned human-check results separately. Khushi never merges.

### A8b. Merge-rules checklist (copy it under the card)
Our review agents (not Sasha) review and merge through these gates; the lines marked "(us)" are ours, not yours.
```
[ ] Pipeline green on head <sha>
[ ] (us) Review by another agent posted: <link>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-11 above
[ ] status::ready-to-merge label
[ ] Branch up to date with next (`git merge-base --is-ancestor gitlab/next HEAD` -> exit 0)
[ ] (us) Gate decision to merge <sha>
[ ] (us) Merged head SHA: ________; staging health shows that SHA before another merge.
```

## A9. What "done" means (D3a)
All of these are true:
- the MR is open from `feat/assignments-export-print` to `next`;
- its pipeline is green on the head SHA;
- card lines 1-11 are filled with pasted evidence and the checklist lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- no file outside pack A3 is changed.
Anything less is **not done** and not ready to merge; the review job marks it CHANGES NEEDED.

# PART B: MR D3b (Print of the assignments)

**Do not start Part B until we send you a message "D3b ready" containing the D3b base SHA.** We send it after D3a has
merged and after we re-checked every anchor of Part B against that SHA (a human step of ours, see H0). Until then, work
on the next READY pack of your lane.

Work order for D3b: B2 branch and base check, then write the tests (B5) and run them red (B6a), add the code (B4), run
green (B6b), regression (B6c), gate (B6d), commit locally, mutation proofs (B6e), push and MR (B7), card (B8).

## B2. Branch and base
`BASE_B` is the SHA in our "D3b ready" message. In git-bash from the main checkout:
```bash
git fetch gitlab
git rev-parse gitlab/next
```
The printed SHA **must equal** `BASE_B`. If it does not, stop: follow "If you get stuck" (base moved). Then:
```bash
git merge-base --is-ancestor <your D3a head SHA from its MR> gitlab/next && echo D3A-MERGED
git worktree add -b feat/assignments-print .worktrees/assignments-print gitlab/next
cd .worktrees/assignments-print
test "$(git rev-parse HEAD)" = <BASE_B> && echo BASE-OK
git diff --stat <your D3a head SHA> HEAD -- src/lib/export src/lib/designations/assignments-export.ts src/lib/designations/assignment-write-key.ts src/lib/roles/role-defaults-export.ts src/components/admin/RoleDefaultsEditor.tsx "src/app/(dashboard)/[chapterSlug]/assignments/page.tsx" "src/app/(dashboard)/[chapterSlug]/assignments/export-controls.test.tsx"
```
`D3A-MERGED` and `BASE-OK` must print, and the last command must print **nothing** (D3a's files are exactly as you left
them; if anything is printed, someone changed them: BLOCKED, we update this part). Run every later command inside the
new worktree and share the main `node_modules` as before.

## B3. Files you may change in D3b (only these 6)
| # | File | New/edit | What |
|---|---|---|---|
| 1 | `src/lib/export/escape-html.ts` | new | `escapeHtml` (§B4a) |
| 2 | `src/lib/export/print-window.ts` | new | Opens the print window, writes the document, prints (§B4b) |
| 3 | `src/lib/designations/assignments-print-html.ts` | new | Builds the print document from the same model as the CSV (§B4c) |
| 4 | `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx` | edit | The "Print" button and its handler (§B4d) |
| 5 | `src/lib/designations/__tests__/assignments-print-html.test.ts` | new | Node tests (§B5a) |
| 6 | `src/app/(dashboard)/[chapterSlug]/assignments/export-controls.test.tsx` | edit | Add the print tests (§B5b) |

## B4. The exact code (D3b)
Why a separate print window and not `window.print()` on the page: the dashboard shell is a fixed-height, scrolling
layout (`overflow-hidden` with an inner `overflow-y-auto` main area) with no print styles, so printing the page itself
would include the sidebar and cut long lists off. A window that holds only the table prints cleanly on any number of pages.

### B4a. New file `src/lib/export/escape-html.ts`
```ts
const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escape text for use in HTML element content and in quoted attribute values. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ENTITIES[character]);
}
```

### B4b. New file `src/lib/export/print-window.ts`
```ts
/**
 * Browser only. Opens a blank window, writes one complete HTML document into it and prints it.
 * The window MUST be opened inside the click handler itself (nothing awaited before this call), otherwise the
 * browser's pop-up blocker refuses it. Returns false when the window was blocked.
 */
export function printHtmlDocument(html: string): boolean {
  const popup = window.open("", "_blank", "width=1000,height=800");
  if (!popup) return false;
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  popup.print();
  return true;
}
```
- The window is opened with a blank address and **without** `noopener` on purpose: `noopener` makes `window.open` return
  `null`, and then nothing could be written into it. The window only ever holds the escaped document below, which contains
  no script.

### B4c. New file `src/lib/designations/assignments-print-html.ts`
```ts
import { escapeHtml } from "@/lib/export/escape-html";
import { UNASSIGNED_TEXT, type AssignmentsExportModel, type AssignmentsExportRow } from "@/lib/designations/assignments-export";

/**
 * Print document for the chapter assignments: one table, one row per role, header row repeated on every page.
 * Pure. Every piece of text that comes from data goes through escapeHtml; the only unescaped text is the template.
 */

const STYLE = `
@page { size: A4 landscape; margin: 12mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 11px/1.4 "Segoe UI", Arial, sans-serif; color: #111; overflow-wrap: anywhere; }
h1 { margin: 0 0 2px; font-size: 18px; }
.meta { margin: 0 0 10px; color: #444; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { break-inside: avoid; page-break-inside: avoid; }
th, td { border: 1px solid #888; padding: 4px 6px; text-align: left; vertical-align: top; }
th { background: #eee; }
ul { margin: 0; padding-left: 14px; }
.none { color: #666; font-style: italic; }
`;

const list = (items: ReadonlyArray<string>) =>
  items.length === 0
    ? '<span class="none">None</span>'
    : `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;

function rowHtml(row: AssignmentsExportRow): string {
  const roleName = row.roleStatus === "Inactive" ? `${row.roleName} (Inactive)` : row.roleName;
  const holders = row.holderCount === 0 ? `<span class="none">${escapeHtml(UNASSIGNED_TEXT)}</span>` : list(row.holders);
  return `<tr><td>${escapeHtml(roleName)}</td><td>${escapeHtml(row.frequency)}</td><td>${holders}</td><td>${list(row.linkedSlides)}</td></tr>`;
}

/** `generatedOn` is a YYYY-MM-DD UTC date string chosen by the caller. */
export function buildAssignmentsPrintHtml(
  model: AssignmentsExportModel,
  meta: { chapterName: string; generatedOn: string },
): string {
  const chapter = escapeHtml(meta.chapterName);
  const generatedOn = escapeHtml(meta.generatedOn);
  const unassigned = model.rows.filter((row) => row.holderCount === 0).length;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Assignments - ${chapter} - ${generatedOn}</title>
<style>${STYLE}</style>
</head>
<body>
<h1>Assignments</h1>
<p class="meta">${chapter} - Generated ${generatedOn} (UTC) - ${model.rows.length} Roles, ${unassigned} Unassigned</p>
<table>
<thead><tr><th>Role</th><th>Frequency</th><th>Holders</th><th>Linked Slides</th></tr></thead>
<tbody>
${model.rows.map(rowHtml).join("\n")}
</tbody>
</table>
</body>
</html>
`;
}
```
- Every piece of text that comes from data (chapter name, role, holder, sub-role, slide label, even the date string) goes
  through `escapeHtml`. The only unescaped text is the fixed template.
- Headers repeat across pages. Long values wrap; oversized rows may continue across pages. No content is omitted.
  (`thead { display: table-header-group; }` repeats the header row; `overflow-wrap: anywhere` on `body` wraps long unbroken
  text instead of letting it run out of its cell; `break-inside: avoid` only asks the browser to keep a row together when
  the row fits on one page, and a row taller than a page simply continues on the next one.)
- Every fixed text of the print view is Title Case, including the line under the title (`2 Roles, 1 Unassigned`).

### B4d. Edit `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx`
Apply this diff (four hunks; it applies on top of D3a):
```diff
--- a/src/app/(dashboard)/[chapterSlug]/assignments/page.tsx
+++ b/src/app/(dashboard)/[chapterSlug]/assignments/page.tsx
@@ -53,6 +53,7 @@
   GripVertical,
   Loader2,
   Plus,
+  Printer,
   RotateCcw,
   Search,
   Settings,
@@ -69,8 +70,11 @@
 import { countAssignmentChanges } from "@/lib/designations/count-assignment-changes";
 import { isMemberInactive } from "@/lib/designations/is-member-inactive";
 import { assignmentWriteKey } from "@/lib/designations/assignment-write-key";
-import { assignmentsCsvFileName, buildAssignmentsCsv } from "@/lib/designations/assignments-export";
+import { assignmentsCsvFileName, buildAssignmentsCsv, buildAssignmentsExportModel } from "@/lib/designations/assignments-export";
+import { buildAssignmentsPrintHtml } from "@/lib/designations/assignments-print-html";
 import { downloadTextFile } from "@/lib/export/download-text";
+import { utcDateStamp } from "@/lib/export/export-file-name";
+import { printHtmlDocument } from "@/lib/export/print-window";
 import { resolveHighlightTab } from "@/lib/designations/resolve-highlight-tab";
 import { UnsavedChangesBar } from "@/components/layout/UnsavedChangesBar";
 import { toast } from "sonner";
@@ -468,6 +472,22 @@
     }
   };
 
+  const handlePrint = () => {
+    if (exportBlockedReason !== null || !exportInput) return;
+    try {
+      const html = buildAssignmentsPrintHtml(buildAssignmentsExportModel(exportInput), {
+        chapterName: selectedChapter?.name ?? "Chapter",
+        generatedOn: utcDateStamp(new Date()),
+      });
+      // The window is opened right here, inside the click handler, so the pop-up blocker allows it.
+      if (!printHtmlDocument(html)) {
+        toast.error("Your Browser Blocked the Print Window. Allow Pop-Ups for This Site, Then Click Print Again.");
+      }
+    } catch {
+      toast.error("The Print View Could Not Be Opened. Try Again.");
+    }
+  };
+
   return (
     <div
       className={cn(
@@ -518,6 +538,16 @@
             <Download className="h-4 w-4 mr-1" aria-hidden="true" />
             Export CSV
           </Button>
+          <Button
+            variant="outline"
+            size="sm"
+            onClick={handlePrint}
+            disabled={exportBlockedReason !== null}
+            aria-describedby={exportBlockedReason !== null ? "assignments-export-status" : undefined}
+          >
+            <Printer className="h-4 w-4 mr-1" aria-hidden="true" />
+            Print
+          </Button>
         </div>
       </div>
 
```
Rules the review checks: `printHtmlDocument` is called inside the click handler with nothing awaited before it (a window
opened later is refused by pop-up blockers); a blocked window shows the message and does not throw; the Print button has
the same gate, the same position (outside the fieldset) and the same `aria-describedby` reason as Export CSV. The gate
includes the pending-write and pending-refetch checks of D3a (§A4f); the tests hold a write and then its refetch pending,
and Print must remain disabled throughout. A pending mutation that has nothing to do with the Assignments data (no key,
another chapter, another feature) must not disable Print (test in §B5b). Both messages are Title Case, exactly as in the diff.

## B5. The exact tests (D3b)
| Group (describe name) | File | Project | What it proves |
|---|---|---|---|
| `D3-PRINT escapes all text` | `src/lib/designations/__tests__/assignments-print-html.test.ts` | node | the five characters; with hostile text in the chapter name, role, holder, sub-role and slide label, the output contains no tag other than the template's own and no raw hostile string |
| `D3-PRINT builds a printable document` | same | node | one header row of 4 columns, one body row per role, repeating-header CSS, long-value wrapping CSS, very long unbroken role, holder, slide and chapter text written in full, `Unassigned` / `None` cells, no script, no `on...=` attribute |
| `D3-PAGE prints` | `src/app/(dashboard)/[chapterSlug]/assignments/export-controls.test.tsx` | dom | Print sits outside the fieldset with the same gating (slide read failed, unsaved changes, a write and then its refetch held pending); an unrelated pending mutation does not block it and the window still opens; one window opened synchronously by the click, then open, write, close, focus, print in that order; escaped chapter name; archived link left out; a blocked window shows the message; a failing print shows a message |

### B5a. New file `src/lib/designations/__tests__/assignments-print-html.test.ts`
```ts
import { describe, expect, it } from "vitest";
import { escapeHtml } from "@/lib/export/escape-html";
import { utcDateStamp } from "@/lib/export/export-file-name";
import { buildAssignmentsExportModel } from "../assignments-export";
import { buildAssignmentsPrintHtml } from "../assignments-print-html";

// The builder only echoes (and escapes) the date text it is given. Derive it from epoch day 0 instead of writing a date.
const GENERATED_ON = utcDateStamp(new Date(0));

const HOSTILE = [
  `<script>alert("role")</script>`,
  `<img src=x onerror=alert(1)>`,
  `Tom & "Jerry" <b>Co</b>`,
  `'single' </td><td>`,
];

// Every tag the template itself writes. Any other tag in the output means data was not escaped.
const TEMPLATE_TAGS = new Set(["html", "head", "meta", "title", "style", "body", "h1", "p", "table", "thead", "tbody", "tr", "th", "td", "ul", "li", "span"]);
const tagNames = (html: string) => [...html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)/g)].map((match) => match[1].toLowerCase());

describe("D3-PRINT escapes all text", () => {
  it("escapes the five HTML characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
    expect(escapeHtml("plain text 123")).toBe("plain text 123");
    expect(escapeHtml("&lt;")).toBe("&amp;lt;");
    expect(escapeHtml("")).toBe("");
  });

  const model = buildAssignmentsExportModel({
    roles: [
      { id: "r1", name: HOSTILE[0], frequency: "WEEKLY", displayOrder: 1, isActive: true, allowMultiple: true,
        slideMappings: [{ slideId: "custom_x", displayOrder: 1 }, { slideId: "custom_off", displayOrder: 2 }] },
      { id: "r2", name: HOSTILE[1], frequency: "TENURE", displayOrder: 1, isActive: false, allowMultiple: false, slideMappings: [] },
    ],
    holders: [
      { roleDefinitionId: "r1", memberName: HOSTILE[2], title: HOSTILE[3], isPrimary: true, order: 0 },
      { roleDefinitionId: "r1", memberName: HOSTILE[1], memberInactive: true, isPrimary: false, order: 1 },
    ],
    slides: [
      { slideKey: "custom_x", label: HOSTILE[0], isEnabled: true },
      { slideKey: "custom_off", label: HOSTILE[2], isEnabled: false },
    ],
  });
  const html = buildAssignmentsPrintHtml(model, { chapterName: HOSTILE[0], generatedOn: GENERATED_ON });

  it("writes no tag other than the ones the template writes, and no raw hostile string", () => {
    expect(tagNames(html).filter((name) => !TEMPLATE_TAGS.has(name))).toEqual([]);
    for (const text of HOSTILE) expect(html).not.toContain(text);
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
  });

  it("shows every hostile string as escaped text in the chapter name, title, role, holder, sub-role and slide cells", () => {
    expect(html).toContain(`<title>Assignments - ${escapeHtml(HOSTILE[0])} - ${GENERATED_ON}</title>`);
    expect(html).toContain(`<p class="meta">${escapeHtml(HOSTILE[0])} - Generated ${GENERATED_ON} (UTC) - 2 Roles, 1 Unassigned</p>`);
    expect(html).toContain(`<td>${escapeHtml(HOSTILE[0])}</td><td>Weekly</td>`);
    expect(html).toContain(`<td>${escapeHtml(HOSTILE[1])} (Inactive)</td><td>Tenure</td>`);
    expect(html).toContain(`<li>${escapeHtml(`${HOSTILE[2]} (${HOSTILE[3]})`)}</li>`);
    expect(html).toContain(`<li>${escapeHtml(`${HOSTILE[1]} [Inactive in BNI - Not on Slides]`)}</li>`);
    expect(html).toContain(`<li>${escapeHtml(HOSTILE[0])}</li><li>${escapeHtml(`${HOSTILE[2]} [Disabled]`)}</li>`);
  });
});

describe("D3-PRINT builds a printable document", () => {
  const model = buildAssignmentsExportModel({
    roles: [
      { id: "a", name: "Greeter", frequency: "WEEKLY", displayOrder: 1, isActive: true, allowMultiple: true, slideMappings: [] },
      { id: "b", name: "President", frequency: "TENURE", displayOrder: 1, isActive: true, allowMultiple: false, slideMappings: [{ slideId: "slide_04_president_announcement_1", displayOrder: 1 }] },
    ],
    holders: [{ roleDefinitionId: "b", memberName: "Asha Rao", isPrimary: true, order: 0, title: "Founder" }],
    slides: [],
  });
  const html = buildAssignmentsPrintHtml(model, { chapterName: "Kronos", generatedOn: GENERATED_ON });

  it("is a complete document with one header row and one body row per role", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html.match(/<th>/g)).toHaveLength(4);
    expect(html).toContain("<thead><tr><th>Role</th><th>Frequency</th><th>Holders</th><th>Linked Slides</th></tr></thead>");
    expect(html.match(/<tbody>[\s\S]*<\/tbody>/)?.[0].match(/<tr>/g)).toHaveLength(2);
  });

  it("repeats the header row on every printed page and lets long values wrap", () => {
    expect(html).toContain("thead { display: table-header-group; }");
    expect(html).toContain("tr { break-inside: avoid; page-break-inside: avoid; }");
    expect(html).toContain("@page { size: A4 landscape; margin: 12mm; }");
    expect(html).toMatch(/body \{[^}]*overflow-wrap: anywhere;[^}]*\}/);
  });

  it("writes very long unbroken values in full, so nothing is cut off", () => {
    const long = (letter: string) => letter.repeat(500);
    const longModel = buildAssignmentsExportModel({
      roles: [{ id: "x", name: long("R"), frequency: "TENURE", displayOrder: 1, isActive: true, allowMultiple: false, slideMappings: [{ slideId: "custom_long", displayOrder: 1 }] }],
      holders: [{ roleDefinitionId: "x", memberName: long("H"), isPrimary: true, order: 0 }],
      slides: [{ slideKey: "custom_long", label: long("S"), isEnabled: true }],
    });
    const longHtml = buildAssignmentsPrintHtml(longModel, { chapterName: long("C"), generatedOn: GENERATED_ON });
    for (const letter of ["R", "H", "S", "C"]) expect(longHtml).toContain(long(letter));
  });

  it("shows Unassigned and None for empty cells, and the holder with the sub-role", () => {
    expect(html).toContain('<td>Greeter</td><td>Weekly</td><td><span class="none">Unassigned</span></td><td><span class="none">None</span></td>');
    expect(html).toContain("<td>President</td><td>Tenure</td><td><ul><li>Asha Rao (Founder)</li></ul></td><td><ul><li>President Announcement</li></ul></td>");
    expect(html).toContain(`Kronos - Generated ${GENERATED_ON} (UTC) - 2 Roles, 1 Unassigned`);
  });

  it("contains no script, so opening it cannot run code", () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\son[a-z]+=/i);
  });
});
```

### B5b. Edit `src/app/(dashboard)/[chapterSlug]/assignments/export-controls.test.tsx`
Apply this diff (it makes the chapter name settable, restores spies after each test, and appends the print `describe`):
```diff
--- a/src/app/(dashboard)/[chapterSlug]/assignments/export-controls.test.tsx
+++ b/src/app/(dashboard)/[chapterSlug]/assignments/export-controls.test.tsx
@@ -7,6 +7,7 @@
 type Query<T> = { data: T | undefined; isLoading: boolean; isError: boolean };
 const mocks = vi.hoisted(() => ({
   download: vi.fn(),
+  chapterName: "Kronos",
   toast: { success: vi.fn(), error: vi.fn() },
   save: vi.fn(),
   userRole: "CHAPTER_ADMIN",
@@ -18,7 +19,7 @@
 vi.mock("@/lib/export/download-text", () => ({ downloadTextFile: mocks.download }));
 vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
 vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "actor-a", role: mocks.userRole, designations: [], allowedPages: [], permissionRevision: "rev-a" } }, status: "authenticated" }) }));
-vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter-a", selectedChapter: { id: "chapter-a", name: "Kronos", slug: "kronos" } }) }));
+vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter-a", selectedChapter: { id: "chapter-a", name: mocks.chapterName, slug: "kronos" } }) }));
 vi.mock("@/hooks/useRoleDefinitions", () => ({ useRoleDefinitions: () => mocks.roles, useCreateRole: () => ({ mutateAsync: vi.fn() }), useUpdateRole: () => ({ mutateAsync: vi.fn() }), useDeleteRole: () => ({ mutateAsync: vi.fn() }), useUpdateSlideMappings: () => ({ mutateAsync: vi.fn() }), useSeedMissingDefaultRoles: () => ({ mutateAsync: vi.fn() }), isConflictError: () => false }));
 vi.mock("@/hooks/useDesignations", () => ({ useDesignations: () => mocks.designations, useSaveDesignations: () => ({ mutateAsync: mocks.save }) }));
 vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: { data: [{ id: "member-new", firstName: "New", lastName: "Holder", company: "Fixture", status: "ACTIVE" }] }, isLoading: false }) }));
@@ -75,13 +76,17 @@
 beforeEach(() => {
   vi.clearAllMocks();
   mocks.userRole = "CHAPTER_ADMIN";
+  mocks.chapterName = "Kronos";
   mocks.roles = { data: { data: roles }, isLoading: false, isError: false };
   mocks.designations = { data: { data: [designation] }, isLoading: false, isError: false };
   mocks.slides = { data: { data: slides }, isLoading: false, isError: false };
   vi.useFakeTimers({ toFake: ["Date"] });
   vi.setSystemTime(FIXTURE_NOW_MS);
 });
-afterEach(() => vi.useRealTimers());
+afterEach(() => {
+  vi.useRealTimers();
+  vi.restoreAllMocks();
+});
 
 // Shared CI runner load can push assignment page user-event flows past Vitest's default test timeout.
 describe("D3-PAGE gates exports", { timeout: 15_000 }, () => {
@@ -219,3 +224,115 @@
     expect(exportButton()).toBeEnabled();
   });
 });
+
+const printButton = () => screen.getByRole("button", { name: "Print" });
+
+function fakePopup() {
+  const log: string[] = [];
+  const written: string[] = [];
+  const popup = {
+    document: {
+      open: vi.fn(() => { log.push("open"); }),
+      write: vi.fn((html: string) => { log.push("write"); written.push(html); }),
+      close: vi.fn(() => { log.push("close"); }),
+    },
+    focus: vi.fn(() => { log.push("focus"); }),
+    print: vi.fn(() => { log.push("print"); }),
+  };
+  return { popup, log, written };
+}
+
+describe("D3-PAGE prints", { timeout: 15_000 }, () => {
+  it("offers Print beside Export CSV, outside the editing fieldset, with the same gating", async () => {
+    mocks.slides = { data: undefined, isLoading: false, isError: true };
+    const openSpy = vi.spyOn(window, "open");
+    mount();
+    expect(printButton()).toBeDisabled();
+    expect(printButton().closest("fieldset")).toBeNull();
+    expect(printButton()).toHaveAccessibleDescription("Not All Assignment Data Could Be Read, So Nothing Can Be Exported");
+    await userEvent.click(printButton());
+    expect(openSpy).not.toHaveBeenCalled();
+  });
+
+  it("is disabled while there are unsaved changes", async () => {
+    const openSpy = vi.spyOn(window, "open");
+    mount();
+    expect(printButton()).toBeEnabled();
+    await userEvent.click(screen.getByRole("button", { name: /^Add$/ }));
+    await userEvent.click(screen.getByRole("button", { name: /New Holder/ }));
+    expect(printButton()).toBeDisabled();
+    await userEvent.click(printButton());
+    expect(openSpy).not.toHaveBeenCalled();
+  });
+
+  it("stays disabled while a write is pending and while its refetch is running, and never opens a window", async () => {
+    const openSpy = vi.spyOn(window, "open");
+    const client = new QueryClient();
+    mount(client);
+    expect(printButton()).toBeEnabled();
+    const finishWrite = await holdWrite(client, CHAPTER_A_WRITE);
+    await waitFor(() => expect(printButton()).toBeDisabled());
+    const finishRefetch = await holdRefetch(client, "slide-definitions");
+    await finishWrite();
+    await waitFor(() => expect(screen.getByText("Still Loading Assignment Data")).toBeVisible());
+    expect(printButton()).toBeDisabled();
+    expect(printButton()).toHaveAccessibleDescription("Still Loading Assignment Data");
+    await userEvent.click(printButton());
+    expect(openSpy).not.toHaveBeenCalled();
+    await finishRefetch();
+    await waitFor(() => expect(printButton()).toBeEnabled());
+  });
+
+  it("stays enabled and still prints while an unrelated mutation is pending", async () => {
+    const { popup, log } = fakePopup();
+    const openSpy = vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
+    const client = new QueryClient();
+    mount(client);
+    await holdWrite(client); // no key: like the notification bell's mark-as-read
+    await settle();
+    expect(client.isMutating()).toBe(1);
+    expect(printButton()).toBeEnabled();
+    await userEvent.click(printButton());
+    expect(openSpy).toHaveBeenCalledTimes(1);
+    expect(log).toEqual(["open", "write", "close", "focus", "print"]);
+    expect(mocks.toast.error).not.toHaveBeenCalled();
+  });
+
+  it("opens the window inside the click, writes escaped content, then prints", () => {
+    mocks.chapterName = `Kronos & Friends <script>alert(1)</script>`;
+    const { popup, log, written } = fakePopup();
+    const openSpy = vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
+    mount();
+    fireEvent.click(printButton());
+    // No await above: the window was opened synchronously by the click itself.
+    expect(openSpy).toHaveBeenCalledTimes(1);
+    expect(log).toEqual(["open", "write", "close", "focus", "print"]);
+    const html = written[0];
+    expect(html).toContain("Kronos &amp; Friends &lt;script&gt;alert(1)&lt;/script&gt;");
+    expect(html).not.toContain("<script");
+    expect(html).toContain("<td>Greeter</td><td>Weekly</td>");
+    expect(html).toContain("<li>Asha Rao</li>");
+    expect(html).toContain("<li>President Spot</li>");
+    expect(html).not.toContain("Old Spot");
+    expect(html).toContain("Generated 1970-01-01 (UTC)");
+    expect(mocks.download).not.toHaveBeenCalled();
+    expect(mocks.toast.error).not.toHaveBeenCalled();
+  });
+
+  it("tells the user when the browser blocks the window, and does not throw", () => {
+    vi.spyOn(window, "open").mockReturnValue(null);
+    mount();
+    expect(() => fireEvent.click(printButton())).not.toThrow();
+    expect(mocks.toast.error).toHaveBeenCalledTimes(1);
+    expect(mocks.toast.error).toHaveBeenCalledWith("Your Browser Blocked the Print Window. Allow Pop-Ups for This Site, Then Click Print Again.");
+  });
+
+  it("shows an error message when printing itself fails", () => {
+    const { popup } = fakePopup();
+    popup.print.mockImplementation(() => { throw new Error("no printer"); });
+    vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
+    mount();
+    fireEvent.click(printButton());
+    expect(mocks.toast.error).toHaveBeenCalledWith("The Print View Could Not Be Opened. Try Again.");
+  });
+});
```

## B6. Commands (D3b)

### B6a. Red receipts (BEFORE the code of §B4)
Create file 5 and apply the test diff (file 6) first. Then:
```bash
npm run test:unit -- assignments-print-html export-controls
```
Expected on the unchanged code: `Test Files  2 failed (2)` and `Tests  7 failed | 17 passed (24)`. The file
`assignments-print-html.test.ts` fails to load (the module it imports does not exist yet); the 7 failing tests are exactly
the seven `D3-PAGE prints` tests; the 17 that pass are the D3a page tests. Paste the output.

### B6b. Green (after §B4)
Same command. Expected: `Test Files  2 passed (2)` and `Tests  32 passed (32)` (`assignments-print-html` 8, `export-controls` 24), 0 failed,
0 skipped.

### B6c. Regression set (D3a and the existing suites)
```bash
npm run test:unit -- "assignments/page.test" "assignments/display-mode-settings" "assignments/save-identity" RoleDefaultsEditor useRoleDefaults "role-defaults/__tests__" csv-text export-file-name download-text assignments-export role-defaults-export assignment-write-keys useDesignations useRoleDefinitions useRoleSlideLinks FieldsUnderPhotoControl
```
Expected: `Test Files  16 passed (16)` and `Tests  154 passed (154)`. Do not edit any of those files.

### B6d. Gate (each must exit 0)
```bash
npm run lint
npx tsc --noEmit
npm run build
```

### B6e. Commit locally, then the mutation proofs
Commit once now (message in §B7). For each mutation: make exactly the edit, run the §B6b command, check the result,
restore only that file with `git checkout -- <file>`, and check `git status --short` prints nothing.

| # | File | Edit |
|---|---|---|
| M13 | `src/app/(dashboard)/[chapterSlug]/assignments/page.tsx` | change `useIsMutating({ mutationKey: assignmentWriteKey(selectedChapterId) })` to `useIsMutating()` (count every pending mutation of the app again) |
| M14 | `src/lib/export/escape-html.ts` | change `/[&<>"']/g` to `/[&>"']/g` (stop escaping `<`) |
| M15 | `src/lib/export/print-window.ts` | delete the line `popup.print();` |

- **M13**: `Tests  4 failed | 28 passed (32)`. Failing: the three tests of `D3-PAGE ignores unrelated pending mutations`
  and `D3-PAGE prints > stays enabled and still prints while an unrelated mutation is pending`.
- **M14**: `Tests  3 failed | 29 passed (32)`. Failing: `D3-PRINT escapes all text > escapes the five HTML characters`,
  `D3-PRINT escapes all text > writes no tag other than the ones the template writes, and no raw hostile string`, and
  `D3-PAGE prints > opens the window inside the click, writes escaped content, then prints`.
- **M15**: `Tests  3 failed | 29 passed (32)`. Failing: `D3-PAGE prints > opens the window inside the click, writes escaped
  content, then prints`, `D3-PAGE prints > shows an error message when printing itself fails` and `D3-PAGE prints > stays
  enabled and still prints while an unrelated mutation is pending`.

## B7. Commit, push, MR (D3b)
- One commit: `feat(assignments): print the assignments from a print view`
  (add the trailer lines your tooling normally adds).
- `git push gitlab feat/assignments-print`; open an MR to `next` with the same title. Description: the card (§B8), the
  merge-rules checklist (the §A8b block, with "acceptance card lines 1-11" changed to "acceptance card lines 1-10"), and this block, copied as is:
  ```
  Notes for reviewers
  - Browser only; builds on the merged D3a model (assignments-export.ts). No API route, schema, permission or dependency change.
  - The print view is a separate window that holds only the escaped table; it contains no script. Pop-up blockers are
    answered with a message, not an error.
  - Print is gated exactly like Export CSV (all reads loaded, nothing unsaved, no write of this chapter or refetch running).
  ```
- Apply §A7's reporting rule using §B8's acceptance card, lines 1-10, and the checklist specified above. The "do not merge /
  no auto-merge / no rebase after review starts" rules remain unchanged.

## B8. Acceptance card (D3b)
```
PACK D3b (print of the assignments) acceptance card
Branched from (gitlab/next SHA = BASE_B): ________
Head SHA: ________   Pipeline: #____ success on this head: yes/no
[ ] 1. Base check (pack B2): paste the outputs of `git rev-parse gitlab/next`, `D3A-MERGED`, `BASE-OK` and the empty output of the last command of B2
[ ] 2. `git diff --stat gitlab/next...HEAD` pasted: exactly the 6 files of pack B3 (4 new, 2 edited)
[ ] 3. page.tsx: paste its diff; it must equal the diff of pack B4d
[ ] 4. Red receipts (pack B6a): the output on the old code (`Test Files  2 failed (2)`, `7 failed | 17 passed (24)`)
[ ] 5. Green (pack B6b): `Test Files  2 passed (2)` / `Tests  32 passed (32)`
[ ] 6. Regression (pack B6c): `Test Files  16 passed (16)` / `Tests  154 passed (154)`
[ ] 7. lint, tsc, build: exit 0 for each (paste the last line of each and its exit code)
[ ] 8. Mutation proofs M13, M14 and M15 (pack B6e): failing test names, summary lines, and the empty `git status --short` after restoring
[ ] 9. `git diff --stat gitlab/next...HEAD -- package.json package-lock.json` prints nothing; no file outside pack B3 changed
[ ] 10. The "Notes for reviewers" block (pack B7) is in this description
```
Complete every numbered card line before adding `status::ready-to-merge`. Review agents independently review the exact head, perform the merge gate, merge using a merge commit, and record deployment and assigned human-check results separately. Khushi never merges.
"Done" for D3b is the list of §A9 with these changes: the MR is open from `feat/assignments-print` to `next`, the card is
§B8 (lines 1-10), and no file outside pack B3 is changed.

# Human steps (for the review team, not for Khushi)
These checks need staging, a spreadsheet program or a printer dialog. Khushi does not do them and the MRs do not wait on
her for them. Whoever does a step writes the result (pass or fail, with the screenshot) on the MR.
H1, H2 and H4 may use only a reviewer-approved chapter already verified to contain slide definitions before Assignments is opened. The existing slide-definitions GET seeds an empty chapter. Without that precondition, record NOT VERIFIED and do not open the page. Khushi performs none of these staging checks.

- **H0 (review job, after D3a is merged):** re-check every anchor of Part B against the post-merge `next` (the page.tsx
  diff of §B4d must still apply, and `git diff <D3a head> <next>` for the D3a-owned paths listed in §B2 must be empty), then
  send Khushi "D3b ready" with `BASE_B`. If an anchor moved, update Part B first.
- **H1 (Sasha or a review agent with Excel, on staging, after D3a): the file opens correctly.**
  1. Sign in to staging as a Chapter Admin of a reviewer-approved chapter (see the precondition above) that has holders,
     ideally one with a non-English name.
  2. Open "Assignments". Wait until the role cards are shown.
  3. Click "Export CSV". The browser saves `assignments-<chapter>-<date>.csv`.
  4. Double-click the saved file so Excel opens it directly (do not use Data > From Text).
  - Pass: the header row has the nine columns `Role, Frequency, Role Status, Allows Several Holders, Holders, Holder Count,
    Active Holders, Linked Slides, Linked Slide Count`; names with accents or Gujarati letters display correctly (no
    strings like `à¤`); weekly roles come first, then monthly, then tenure, inactive roles last; a role nobody holds says
    `Unassigned`; a holder who left BNI shows `[Inactive in BNI - Not on Slides]`; Excel shows no security warning. Paste one screenshot.
- **H2 (same people, staging): the gating.**
  1. As the Chapter Admin on "Assignments": the button "Export CSV" is enabled and there is no grey text beside it.
  2. Click "Add" on any role that has one, pick a member, do **not** save: the grey text "Save Your Changes First" appears
     and "Export CSV" is disabled. Reload the page without saving (nothing is written).
  3. Sign in as an ordinary LT member who can open "Assignments" but has no Showrunner role, if such an account exists: the
     button is disabled with "Not All Assignment Data Could Be Read, So Nothing Can Be Exported". NOT VERIFIED beforehand
     that this account sees the page at all; if it does not, write "account cannot open the page".
  - PASS requires all three observations. A missing or inaccessible LT account leaves H2.3 NOT VERIFIED. Paste screenshots of 1 and 2.
- **H3 (Sasha, Super Admin, staging, after D3a): the published defaults.**
  1. Open the user menu entry "Global Settings"; scroll to "Role defaults for future chapters".
  2. Note the number in the badge `Version N` and the count line (`<n> roles · ...`).
  3. Click "Export Published CSV". The browser saves `role-defaults-vN-<date>.csv`.
  4. Change one role's name in the editor but do **not** click "Review changes" or "Publish defaults"; click "Export Published CSV" again.
  - Pass: in both files the first column `Version` is N on every row; the number of data rows equals `<n>`; the second file
    still has the old role name; no column holds a member name, email or phone. Then reload the page to discard the edit. Paste the first lines of the file.
- **H4 (Sasha or a review agent, Chrome and Edge, staging, after D3b): the print view.**
  1. On "Assignments" (the reviewer-approved chapter) click "Print". A new window opens and the print dialog (or print
     preview) appears.
  2. In the preview choose the paper size A4 and read the pages.
  - Pass: the title "Assignments", the chapter name and `Generated <date> (UTC)` are at the top, followed by the line
    with the counts of roles and unassigned roles; there is a table with `Role, Frequency, Holders, Linked Slides`;
    nothing from the app (menu, sidebar, buttons) is printed. Paste a screenshot of page 1.
  3. Reviewers must exercise a synthetic multipage fixture containing long unbroken role, holder and slide text, including a row taller than one page, and confirm every value remains readable.
     Build the fixture on a review machine from invented data with `buildAssignmentsExportModel` and
     `buildAssignmentsPrintHtml`, save the output as an `.html` file and open it in Chrome and Edge; nothing is created on staging.
  - Pass: the header row repeats across pages, long values wrap inside their cells, a row taller than one page continues
    on the next page, and no value is omitted. Paste a screenshot of the first two pages in each browser.
  4. Close the window. Block pop-ups for the staging site in the browser, return to "Assignments" and click "Print".
  - Pass: the message "Your Browser Blocked the Print Window. Allow Pop-Ups for This Site, Then Click Print Again." appears and nothing else happens.

## If you get stuck
- **A line number or a hunk does not match:** search for the quoted code text instead and carry on. The code text is the
  source of truth, not the line number.
- **Base moved (the `git rev-parse gitlab/next` check fails):** do not adapt the code. Return `BLOCKED: pack D3 - base moved`
  in your task handoff with the expected and the actual SHA. No MR, no empty commit. We update the pack.
- **A test in the selected set fails with the pack's code in place, or a count differs:** do not edit the test, the code
  or the counts to make it pass. Put `BLOCKED` at the top of the MR description (open it as a draft) with the exact
  failing test name, its full output and what you tried, and keep diagnosing. BLOCKED is not done and never merges; do not
  add `status::ready-to-merge`.
- **A mutation proof does not produce exactly the failures listed:** same as above: BLOCKED with the output.
- **`tsc`, `lint` or `build` fails:** paste the full output as BLOCKED. For a type complaint about the structural input
  types in `assignments-export.ts`, compare with `RoleDefinition` in `src/hooks/useRoleDefinitions.ts` and
  `SlideDefinition` in `src/hooks/useSlideDefinitions.ts`; do not add `any` and do not change the design.
- **A test outside the new files fails in the MR pipeline:** paste the job output in the MR as BLOCKED; do not edit that test.
- **jsdom prints "Not implemented" noise in a test you did not change:** ignore it unless a test fails.
- Do not change the design (column names, markers, messages, file names, the gate, the UTC date) to make a test pass.
