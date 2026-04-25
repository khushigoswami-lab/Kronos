# Display Names on PPT + Display-Name Normalization Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
> Execution will be via superpowers:subagent-driven-development per the user's explicit instruction.

**Goal:** Make PPT slides show `MemberProfile.displayFirstName/displayLastName` (the author-controlled display form) instead of `Member.firstName/lastName` (the BNI-Connect matching form), normalize user-typed display names via an extended `titleCaseName()` that fixes both casing and spacing around titles (e.g. `Dr.Binny` → `Dr. Binny`), and backfill blank display-name rows on prod.

**Architecture:** One pure helper (`titleCaseName`) owns the normalization. A single change in `fullName()` at `src/lib/ppt/types.ts` routes every PPT name through Display Names with fallback. Profile save pipes user input through `titleCaseName`. A one-time idempotent SQL backfill fills blanks from `Member.firstName/lastName`.

**Tech Stack:** TypeScript, Prisma (read + single SQL backfill), Node's built-in `node:test` runner (no new deps).

**Non-goals (explicit — per user):**
- Do NOT remove `titleCaseName()` from the BNI fetch import path (`bni-fetch/submit/route.ts:328,329,679,680`). Existing members stay as they are.
- Do NOT touch `Member.firstName` / `Member.lastName`.
- Do NOT touch `nameAsPerBniConnect`.
- Do NOT change the 50% active/inactive guard; that's self-healing via scheduled fetches.

---

### Task 1: TDD — extend `titleCaseName()` to normalize title spacing

**Files:**
- Modify: `src/lib/utils.ts` (the existing `titleCaseName` helper)
- Create: `tests/unit/title-case-name.test.mjs` (new)

The current helper handles casing but assumes titles are separate tokens (split on whitespace). Real user input is messier: `"Dr.Binny"`, `"CAsaharsh"`, `"DR ronak"`. We want a case/space-normalization pass:
- `"Dr.Binny"` → `"Dr. Binny"`
- `"dr.binny"` → `"Dr. Binny"`
- `"DR.BINNY CHAUHAN"` → `"Dr. Binny Chauhan"`
- `"CA.saharsh gandhi"` → `"CA Saharsh Gandhi"` (CA has no trailing dot in convention)
- `"CSjaymeen trivedi"` → `"CS Jaymeen Trivedi"`
- `"ANKUSH DHARIKAR"` → `"Ankush Dharikar"` (no title, just cap-normalize)
- `"Virral Shah"` → `"Virral Shah"` (no change — spelling preserved)
- `"Viral Shah"` → `"Viral Shah"` (no change — preserved)

Two-step mental model: (a) add space after title prefix if missing; (b) then the existing word-by-word title-case/KEEP_UPPER rules apply.

**Rules the helper enforces (user-confirmed constraints):**
- Titles `Dr` / `DR` / `dr` (with or without `.`) → `"Dr."` (D capital, dot)
- All-caps keywords `CA CS LVH LT VP ST BNI IT HR` stay ALL-CAPS (no dot — `CA` not `CA.`)
- Everything else → Title Case (first letter upper, rest lower)
- Spelling is preserved — no phonetic corrections.

**Step 1: Write the failing tests**

Create `tests/unit/title-case-name.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { titleCaseName } from "../../src/lib/utils.mjs";

test("uppercase full name → title case", () => {
  assert.equal(titleCaseName("ANKUSH DHARIKAR"), "Ankush Dharikar");
});

test("lowercase full name → title case", () => {
  assert.equal(titleCaseName("ankush dharikar"), "Ankush Dharikar");
});

test("Dr with dot and space stays as Dr.", () => {
  assert.equal(titleCaseName("Dr. Ronak Patel"), "Dr. Ronak Patel");
});

test("Dr without dot gets a dot", () => {
  assert.equal(titleCaseName("Dr Keyur Akbari"), "Dr. Keyur Akbari");
});

test("Dr.Name with no space gets a space inserted", () => {
  assert.equal(titleCaseName("Dr.Binny Chauhan"), "Dr. Binny Chauhan");
});

test("all-caps Dr.NAME normalizes fully", () => {
  assert.equal(titleCaseName("DR.BINNY CHAUHAN"), "Dr. Binny Chauhan");
});

test("CA prefix stays all-caps, no dot", () => {
  assert.equal(titleCaseName("ca saharsh gandhi"), "CA Saharsh Gandhi");
});

test("CS prefix no space gets spaced", () => {
  assert.equal(titleCaseName("CSjaymeen trivedi"), "CS Jaymeen Trivedi");
});

test("title with trailing dot after CA is dropped (convention: no dot)", () => {
  assert.equal(titleCaseName("CA.Saharsh Gandhi"), "CA Saharsh Gandhi");
});

test("preserves author spelling — Virral stays Virral", () => {
  assert.equal(titleCaseName("Virral Shah"), "Virral Shah");
});

test("preserves author spelling — Dhrumell stays Dhrumell", () => {
  assert.equal(titleCaseName("Dhrumell Shah"), "Dhrumell Shah");
});

test("empty string returns empty string", () => {
  assert.equal(titleCaseName(""), "");
});

test("single word title-case", () => {
  assert.equal(titleCaseName("gaurang"), "Gaurang");
});

test("extra whitespace collapses", () => {
  assert.equal(titleCaseName("  Dr.   ronak    patel  "), "Dr. Ronak Patel");
});
```

**Step 2: Verify RED**

```bash
cd d:/Projects/GoGreen && node --test tests/unit/title-case-name.test.mjs
```
Expected: all fail — the .mjs mirror module doesn't exist yet, and even if it did, current implementation fails `Dr.Binny` and a few others.

**Step 3: Extract `titleCaseName` logic into an .mjs module + TS re-export**

Create `src/lib/utils/title-case-name.mjs`:

```js
const KEEP_UPPER = new Set(["CA", "CS", "LVH", "LT", "VP", "ST", "BNI", "IT", "HR"]);
const DR_VARIANTS = new Set(["DR", "DR.", "Dr", "Dr.", "dr", "dr."]);

function insertSpaceAfterTitle(raw) {
  // Fix "Dr.Binny" / "CASaharsh" / "DR.BINNY" / "CA.foo" → two tokens.
  // Match title prefix (Dr with optional dot, or any KEEP_UPPER with optional dot)
  // followed directly by an uppercase or lowercase letter (no whitespace).
  return raw.replace(
    /\b(Dr\.?|DR\.?|dr\.?|CA\.?|CS\.?|LVH\.?|LT\.?|VP\.?|ST\.?|BNI\.?|IT\.?|HR\.?)([A-Za-z])/g,
    (_, title, nextLetter) => `${title} ${nextLetter}`,
  );
}

/**
 * Normalize a name for display:
 *   - collapses whitespace
 *   - inserts a space after a title prefix when the author omitted it
 *   - maps any Dr/DR/dr (with or without dot) to "Dr." (capital D, dot)
 *   - keeps CA/CS/LVH/LT/VP/ST/BNI/IT/HR in ALL-CAPS (no dot, even if user typed one)
 *   - title-cases every other word
 *   - preserves spelling — "Virral" and "Dhrumell" are left alone
 */
export function titleCaseName(text) {
  if (!text) return text;
  const spaced = insertSpaceAfterTitle(text.trim()).replace(/\s+/g, " ");
  return spaced.split(" ").map((w) => {
    if (!w) return w;
    const stripped = w.replace(/\.$/, "");
    const upper = stripped.toUpperCase();
    if (KEEP_UPPER.has(upper)) return upper;
    if (DR_VARIANTS.has(w) || DR_VARIANTS.has(stripped + ".")) return "Dr.";
    if (w.length === 1) return w.toUpperCase();
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }).join(" ");
}
```

Then modify `src/lib/utils.ts` to re-export from the .mjs (keeping the same named export so existing imports continue to work):

```ts
// Replace the existing titleCaseName function body with:
export { titleCaseName } from "./utils/title-case-name.mjs";
```

Keep the `KEEP_UPPER` constant inside the .mjs — remove the duplicate from utils.ts.

**Step 4: Verify GREEN**

```bash
cd d:/Projects/GoGreen && node --test tests/unit/title-case-name.test.mjs && npx tsc --noEmit
```
Expected: all 14 tests pass. `tsc` exit 0.

**Step 5: Regression — run the full test suite**

```bash
cd d:/Projects/GoGreen && node --test tests/unit/
```
Expected: 47 previous tests + 14 new = at least 61/61 pass (the test runner needs explicit file paths on Windows; use the existing pattern from prior plans).

---

### Task 2: Normalize Display Names on profile save

**Files:**
- Modify: `src/app/api/public/[token]/members/[memberId]/profile/route.ts` (POST handler, after `safeParse`)

**Context:** The public profile form at `/profile/[token]/[memberId]` writes `displayFirstName` / `displayLastName` directly. Right now the server stores whatever the user typed — `"ANKUSH dharikar"`, `"dr.binny"`, etc. We want the DB to hold the normalized form so PPT and in-app displays never show raw input.

**Step 1: Add import + normalization**

Near the other imports:

```ts
import { titleCaseName } from "@/lib/utils";
```

Right after the existing `parsed.data` check (around line 126), before the diff calculation:

```ts
parsed.data.displayFirstName = titleCaseName(parsed.data.displayFirstName);
parsed.data.displayLastName  = titleCaseName(parsed.data.displayLastName);
```

**Step 2: Typecheck**

```bash
cd d:/Projects/GoGreen && npx tsc --noEmit
```
Expected: exit 0.

**Step 3: Check the dashboard-side form submission path**

Grep for any other API that writes `displayFirstName` / `displayLastName`. Apply the same normalization there.

```bash
grep -rn "displayFirstName" src/app/api/
```

Likely candidates:
- `src/app/api/chapters/[chapterId]/profile-submissions/[id]/route.ts` (admin approving a submission)
- `src/app/api/internal/bni-fetch/submit-profile/route.ts`
Apply the same `titleCaseName` wrap at each write site. If a path only reads, leave it alone.

**Step 4: No commit yet** — user batches.

---

### Task 3: PPT uses Display Names with fallback

**Files:**
- Modify: `src/lib/ppt/types.ts` — widen `MemberForSlide.profile` and update `fullName()`
- Modify: `src/lib/ppt/generators/designation.ts` — widen Prisma include
- Modify: `src/lib/ppt/generators/rules-based.ts` — widen Prisma include (all three sections)
- Modify: `src/app/api/ppt/auto-generate/route.ts` — if it holds the shared `MEMBER_SELECT`, widen there
- Modify: `src/app/api/ppt/members/route.ts` — same pattern

**Step 1: Widen `MemberForSlide`**

In `src/lib/ppt/types.ts`:

```ts
export interface MemberForSlide {
  firstName: string;
  lastName: string;
  company: string;
  category: string;
  subRoleTitle?: string | null;
  profile: {
    memberPhotoUrl: string | null;
    companyLogoUrl?: string | null;
    companyName?: string | null;
    presentingCategory?: string | null;
    bniCategory?: string | null;
    productServiceVideo?: string | null;
    displayFirstName?: string | null;   // NEW
    displayLastName?: string | null;    // NEW
  } | null;
}
```

**Step 2: Update `fullName()`**

```ts
export function fullName(m: MemberForSlide | { firstName: string; lastName: string }): string {
  const profile = "profile" in m ? m.profile : null;
  const first = profile?.displayFirstName?.trim() || m.firstName;
  const last  = profile?.displayLastName?.trim()  || m.lastName;
  return `${first} ${last}`;
}
```

Important: the union-type allows existing call sites that pass a plain `{ firstName, lastName }` (e.g. from rules-based `MonthlyScore` queries) to keep working. When `profile` isn't present, the fallback to `firstName`/`lastName` applies.

**Step 3: Widen the Prisma includes**

Every place that does `profile: { select: { memberPhotoUrl: true, ... } }` needs to add `displayFirstName: true, displayLastName: true`. Check each:

- `src/lib/ppt/generators/designation.ts` line ~29 — add the two fields
- `src/lib/ppt/generators/rules-based.ts` — all 3 `profile.select` blocks (Champions, Green Smiley, Club Recognition)
- Shared `MEMBER_SELECT` if one exists (`src/app/api/ppt/auto-generate/route.ts` per earlier investigation — has one)
- `src/app/api/ppt/members/route.ts` — check

**Step 4: Typecheck**

```bash
cd d:/Projects/GoGreen && npx tsc --noEmit
```
Expected: exit 0.

**Step 5: Quick smoke**

Hit `/ppt-builder` in the running dev server (port 3001) to confirm no runtime errors on page load.

---

### Task 4: One-time backfill of blank Display Names on prod

**Files:**
- Create: `prisma/scripts/backfill-display-names.sql` (new, not a Prisma migration since we don't want it in `_prisma_migrations`; it's a one-off)

**Step 1: Write the SQL**

```sql
-- Seed MemberProfile.displayFirstName / displayLastName from Member.firstName / lastName
-- when either is blank. Applies titleCaseName-style casing at the SQL level:
-- lower-case everything, then initcap (Postgres's built-in title-caser).
-- This is an approximation of our helper; the authoritative version runs in JS
-- at profile save time. For the backfill we only care about "not blank + reasonable casing".
BEGIN;

UPDATE "MemberProfile" mp
SET "displayFirstName" = INITCAP(LOWER(m."firstName"))
FROM "Member" m
WHERE mp."memberId" = m.id
  AND COALESCE(NULLIF(TRIM(mp."displayFirstName"), ''), '') = ''
  AND COALESCE(NULLIF(TRIM(m."firstName"), ''), '') <> '';

UPDATE "MemberProfile" mp
SET "displayLastName" = INITCAP(LOWER(m."lastName"))
FROM "Member" m
WHERE mp."memberId" = m.id
  AND COALESCE(NULLIF(TRIM(mp."displayLastName"), ''), '') = ''
  AND COALESCE(NULLIF(TRIM(m."lastName"), ''), '') <> '';

COMMIT;

-- Verify
SELECT
  COUNT(*) FILTER (WHERE COALESCE(NULLIF(TRIM("displayFirstName"), ''), '') <> '') AS with_first,
  COUNT(*) FILTER (WHERE COALESCE(NULLIF(TRIM("displayLastName"), ''), '') <> '')  AS with_last,
  COUNT(*)                                                                          AS total_profiles
FROM "MemberProfile";
```

**Note on the SQL INITCAP approximation:** Postgres's `INITCAP` does simple first-letter-upper for every whitespace-separated token. This handles 99% of cases. For the rare `Dr.`/`CA`/`CS` rows, the JS helper would produce `Dr. Foo Bar` but INITCAP would produce `Dr. Foo Bar` too (INITCAP capitalizes first char of every token — `dr.` becomes `Dr.`). The edge case where `firstName` is `"Dr."` alone and `lastName` is `"Mayur Raval"` (split wrong) would emerge as `displayFirstName="Dr."` / `displayLastName="Mayur Raval"` — which is acceptable (the member can edit in the profile form to fix the split).

**Step 2: Apply on prod via SSH**

```bash
scp prisma/scripts/backfill-display-names.sql bni@192.168.2.25:/tmp/
ssh bni@192.168.2.25 "cd /home/bni/bni-tlr && source .env && docker compose exec -T db psql -U \$DB_USER -d \$DB_NAME < /tmp/backfill-display-names.sql"
```

Expected: transaction commits, verification shows both columns filled on every profile row except truly-empty `firstName/lastName` edge cases.

**Step 3: Also apply on dev DB for local testing**

```bash
docker exec -i gogreen-db-1 psql -U postgres -d bni_tlr < prisma/scripts/backfill-display-names.sql
```

---

### Task 5: Verification Sweep

**Files:** none written; verification only.

**Step 1: All unit tests**

```bash
cd d:/Projects/GoGreen && node --test tests/unit/title-case-name.test.mjs tests/unit/resolve-role-subtitle.test.mjs tests/unit/distribute-evenly.test.mjs tests/unit/sort-roles-for-manage.test.mjs tests/unit/summarize-assignments.test.mjs tests/unit/find-duplicate-assignments.test.mjs tests/unit/resolve-category-subtitle.test.mjs
```

Expected: **61/61 pass** (47 existing + 14 new).

**Step 2: Typecheck**

```bash
cd d:/Projects/GoGreen && npx tsc --noEmit
```
Expected: exit 0.

**Step 3: Build**

```bash
cd d:/Projects/GoGreen && npx next build
```
Expected: compiles clean.

**Step 4: Manual smoke in dev browser**

- Open `/profile/<token>/<memberId>` — change Display First Name to something like "ANKUSH" and save — reload and confirm it shows "Ankush".
- Visit `/ppt-builder`, generate a PPT — verify a member who has a distinct Display Name (e.g., "Virral Shah" in display, but the BNI name in Member table might be different) shows the Display version on slides.

**Step 5: Per verification-before-completion**

Run each command in this Task, paste exit codes / counts, claim complete only after evidence.

**Do NOT commit.** User has deferred push until further changes are done.

---

## Execution Handoff

Plan complete and saved to `docs/plans/2026-04-17c-display-names-on-ppt.md`.

Per user preference established earlier this session: execute via **subagent-driven development** in this session — fresh implementer per task where scope justifies it (Task 1 TDD and Task 3 multi-file wiring are the natural subagent boundaries; Tasks 2, 4, 5 are small enough to do inline). TDD strictly on Task 1. Verification-before-completion before any done claim.
