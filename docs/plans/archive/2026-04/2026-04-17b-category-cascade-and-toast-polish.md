# Category Cascade + Profile Label + Toast Polish Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
> Execution will be via superpowers:subagent-driven-development per the user's explicit instruction.

**Goal:** Improve subtitle quality on PPT slides (prefer Display Category, fall back to the *last* BNI category segment), rename the profile form label from "Presenting Category" to "Display Category", and fix the Toaster so it no longer covers the Download PPT button.

**Architecture:** One pure TS helper (`resolveCategorySubtitle`) owns the cascade and is unit-tested. Every existing subtitle-producing path (`types.ts resolveSubtitle COMPANY_INFO`, `rules-based.ts companySubtitle`, `data-driven.ts` weekly/testimonial cards) delegates to that helper so there's a single source of truth. The profile form rename is label-only (DB column stays `presentingCategory`). The Toaster fix changes placement from `top-right` → `bottom-right` in the global provider so prod-builder's top-right Download link is no longer overlapped.

**Tech Stack:** TypeScript, Prisma (read-only for this plan), sonner toast, React client components, Node's built-in `node:test` runner (no new deps).

---

### Task 1: TDD — pure `resolveCategorySubtitle` helper

**Files:**
- Create: `src/lib/ppt/resolve-category-subtitle.mjs`
- Create: `src/lib/ppt/resolve-category-subtitle.ts`
- Create: `tests/unit/resolve-category-subtitle.test.mjs`

**Rule (cascade):**
1. If `profile.presentingCategory` (trimmed) is non-empty → use it verbatim.
2. Else if `profile.bniCategory` is non-empty → take the LAST `>`-delimited segment, trimmed. Example: `"Retail > Diamonds > Diamonds"` → `"Diamonds"`; `"IT Consultants"` → `"IT Consultants"`.
3. Else → fall back to `member.category` (Member table field from BNI import).
4. If all three blank → return `""`.

**Step 1: Write the failing test**

Create `tests/unit/resolve-category-subtitle.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCategorySubtitle } from "../../src/lib/ppt/resolve-category-subtitle.mjs";

const input = (opts = {}) => ({
  presentingCategory: opts.presentingCategory ?? null,
  bniCategory: opts.bniCategory ?? null,
  memberCategory: opts.memberCategory ?? "",
});

test("prefers presenting category when present", () => {
  assert.equal(
    resolveCategorySubtitle(input({ presentingCategory: "Web Development", bniCategory: "Tech > IT Consultants > Consulting", memberCategory: "Consulting" })),
    "Web Development",
  );
});

test("trims whitespace from presenting category", () => {
  assert.equal(
    resolveCategorySubtitle(input({ presentingCategory: "  Ayurveda  " })),
    "Ayurveda",
  );
});

test("blank presenting category falls through to bni category last segment", () => {
  assert.equal(
    resolveCategorySubtitle(input({ presentingCategory: "", bniCategory: "Retail > Diamonds > Diamonds", memberCategory: "IGNORED" })),
    "Diamonds",
  );
});

test("bni category with no separator returns the whole value trimmed", () => {
  assert.equal(
    resolveCategorySubtitle(input({ bniCategory: "  IT Consultants  " })),
    "IT Consultants",
  );
});

test("bni category with trailing separator ignores empty last segment and uses prior", () => {
  assert.equal(
    resolveCategorySubtitle(input({ bniCategory: "Retail > Diamonds >  " })),
    "Diamonds",
  );
});

test("all blank returns empty string, not undefined", () => {
  assert.equal(resolveCategorySubtitle(input()), "");
});

test("falls back to member.category when profile fields are blank", () => {
  assert.equal(
    resolveCategorySubtitle(input({ presentingCategory: null, bniCategory: null, memberCategory: "Consulting" })),
    "Consulting",
  );
});

test("whitespace-only presenting category is treated as blank", () => {
  assert.equal(
    resolveCategorySubtitle(input({ presentingCategory: "   ", bniCategory: "Tech > Dev" })),
    "Dev",
  );
});

test("handles single segment with leading/trailing separators", () => {
  assert.equal(
    resolveCategorySubtitle(input({ bniCategory: "> Financial Services >" })),
    "Financial Services",
  );
});
```

**Step 2: Run test to verify it fails**

```bash
cd d:/Projects/GoGreen && node --test tests/unit/resolve-category-subtitle.test.mjs
```

Expected: all tests FAIL with `Cannot find module '.../resolve-category-subtitle.mjs'`.

**Step 3: Write minimal implementation**

Create `src/lib/ppt/resolve-category-subtitle.mjs`:

```js
/**
 * Pick the best subtitle for "what this person sells". Cascade:
 *   1. presentingCategory (Display Category) — author-entered, wins.
 *   2. last ">"-separated segment of bniCategory — BNI-system taxonomy.
 *   3. member.category — value from BNI import on the Member table.
 *   4. empty string if all are blank.
 *
 * Example: "Retail > Diamonds > Diamonds" → "Diamonds".
 * Handles trailing separators and whitespace.
 *
 * @param {{ presentingCategory: string | null | undefined, bniCategory: string | null | undefined, memberCategory: string | null | undefined }} opts
 * @returns {string}
 */
export function resolveCategorySubtitle(opts) {
  const presenting = (opts.presentingCategory ?? "").trim();
  if (presenting.length > 0) return presenting;

  const bni = (opts.bniCategory ?? "").trim();
  if (bni.length > 0) {
    const segments = bni.split(">").map((s) => s.trim()).filter((s) => s.length > 0);
    if (segments.length > 0) return segments[segments.length - 1];
  }

  const fallback = (opts.memberCategory ?? "").trim();
  return fallback;
}
```

Create `src/lib/ppt/resolve-category-subtitle.ts`:

```ts
import { resolveCategorySubtitle as _resolveCategorySubtitle } from "./resolve-category-subtitle.mjs";

export interface CategorySources {
  presentingCategory: string | null | undefined;
  bniCategory: string | null | undefined;
  memberCategory: string | null | undefined;
}

export function resolveCategorySubtitle(opts: CategorySources): string {
  return _resolveCategorySubtitle(opts) as string;
}
```

**Step 4: Run test to verify it passes**

```bash
cd d:/Projects/GoGreen && node --test tests/unit/resolve-category-subtitle.test.mjs
```

Expected: `ℹ tests 9 … pass 9 fail 0`.

**Step 5: DO NOT commit yet** — plan says user is batching commits.

---

### Task 2: Wire `resolveCategorySubtitle` into every subtitle path

**Files:**
- Modify: `src/lib/ppt/types.ts` — `resolveSubtitle()` COMPANY_INFO branch
- Modify: `src/lib/ppt/generators/rules-based.ts` — `companySubtitle()` helper
- Modify: `src/lib/ppt/generators/data-driven.ts` — weekly cards (line ~60-65) + testimonial cards (line ~112-115)

**Context:** Four places currently assemble `"{company} - {category}"` with their own logic for the category half. All must use the same helper so a single DB change surfaces everywhere.

**Step 1: Update `types.ts` resolveSubtitle COMPANY_INFO branch**

Before (around line 50-60):

```ts
case "COMPANY_INFO":
  return [
    member.profile?.companyName || member.company,
    member.profile?.presentingCategory || member.category,
  ].filter(Boolean).join(" - ");
```

After:

```ts
case "COMPANY_INFO": {
  const category = resolveCategorySubtitle({
    presentingCategory: member.profile?.presentingCategory,
    bniCategory: member.profile?.bniCategory,
    memberCategory: member.category,
  });
  return [
    member.profile?.companyName || member.company,
    category,
  ].filter(Boolean).join(" - ");
}
```

Add the import at the top of `types.ts`:

```ts
import { resolveCategorySubtitle } from "./resolve-category-subtitle";
```

**Step 2: Update `rules-based.ts` companySubtitle**

Before (the helper defined near the top):

```ts
const company = member.profile?.companyName || member.company || "";
const category = member.profile?.presentingCategory || member.category || "";
```

After:

```ts
import { resolveCategorySubtitle } from "../resolve-category-subtitle";
// ...
const company = member.profile?.companyName || member.company || "";
const category = resolveCategorySubtitle({
  presentingCategory: member.profile?.presentingCategory,
  bniCategory: member.profile?.bniCategory,
  memberCategory: member.category,
});
```

Also update the `companySubtitle` helper's member type to include `bniCategory` in the profile shape.

**Widen the Prisma include in rules-based.ts** — currently selects `{ memberPhotoUrl, companyName, presentingCategory }`. Add `bniCategory` to all three include blocks (Champions, Green Smiley, Club Recognition).

**Step 3: Update `data-driven.ts` weekly + testimonial cards**

Two locations (weekly presentation ~line 60, testimonial ~line 110) currently do:

```ts
business_type: profile?.presentingCategory || member?.category || "",
```

Replace both with:

```ts
business_type: resolveCategorySubtitle({
  presentingCategory: profile?.presentingCategory,
  bniCategory: profile?.bniCategory,
  memberCategory: member?.category,
}),
```

Add the import at the top of `data-driven.ts`.

**Verify the Member Prisma select includes `bniCategory`** — if not, add it. It lives on `MemberProfile`, so the profile-select needs it.

**Step 4: Typecheck**

```bash
cd d:/Projects/GoGreen && npx tsc --noEmit
```

Expected: exit 0, no output.

**Step 5: Rerun unit tests + dev server smoke**

```bash
cd d:/Projects/GoGreen && node --test tests/unit/
```

Expected: all existing tests + the 9 new ones pass. Dev server HMR log stays clean (no Prisma errors).

---

### Task 3: Rename "Presenting Category" label → "Display Category"

**Files:**
- Modify: `src/components/forms/ProfileForm.tsx` (dashboard-side, line ~457-466)
- Modify: `src/app/profile/[token]/[memberId]/ProfileForm.tsx` (public token form, lines ~611-619, plus error messages ~246-247)
- Modify: `src/app/(dashboard)/profiles/submissions/[id]/page.tsx` (if label is shown — verify)
- Modify: `src/app/(dashboard)/profile-reviews/[id]/SubmissionReview.tsx` (if label is shown — verify)

**Scope boundary — do NOT change:**
- Prisma column name `presentingCategory` (DB stays)
- API request/response field names (`presentingCategory`)
- Zod validation key (`presentingCategory` in `src/lib/validations/profile.ts`)
- React Hook Form `register("presentingCategory")`
- React state keys in the public form (`form.presentingCategory`)

This is **label text only**. User said "for now" — structural rename is out of scope.

**Step 1: Grep every user-visible "Presenting Category" string**

```bash
cd d:/Projects/GoGreen && grep -rn "Presenting Category" src/
```

Replace with "Display Category" in every match except:
- Test fixtures (none currently)
- Code comments that reference the DB column name (keep those — they document the underlying field)

**Step 2: Change error messages**

In `src/app/profile/[token]/[memberId]/ProfileForm.tsx` ~line 247:

```ts
setError("Presenting Category is required");
```

→

```ts
setError("Display Category is required");
```

**Step 3: Typecheck**

```bash
cd d:/Projects/GoGreen && npx tsc --noEmit
```

Expected: exit 0.

**Step 4: Manual smoke**

Visit `/profile/<token>/<memberId>` and confirm the label reads "Display Category"; submit with it blank and confirm the error says "Display Category is required".

---

### Task 4: Move Toaster so it doesn't cover Download PPT button

**Files:**
- Modify: `src/app/providers.tsx` (line 38)

**Context:** `Toaster position="top-right"` places every toast over the top-right corner of the viewport. On `/ppt-builder`, the "Download PPT" link sits in that exact corner of the page header (line 505-509 of `src/app/(dashboard)/ppt-builder/page.tsx`), so generate-success toasts hide the very link the user just asked the app to produce.

**Decision:** Move toaster to **bottom-right**. Rationale:
- Top-center would overlap the global nav on some pages
- Bottom-right is out of the way on all pages we have (ppt-builder's sticky footer is center-aligned, so no collision)
- Follows sonner's default placement

**Step 1: Edit providers.tsx**

Before:

```tsx
<Toaster position="top-right" richColors />
```

After:

```tsx
<Toaster position="bottom-right" richColors />
```

**Step 2: Typecheck (sanity)**

```bash
cd d:/Projects/GoGreen && npx tsc --noEmit
```

Expected: exit 0.

**Step 3: Manual smoke**

Navigate to `/ppt-builder`, click Save & Generate PPT. Confirm the success toast appears bottom-right and the "Download PPT" link in the header is fully visible.

---

### Task 5: Verification Sweep

**Files:** none written; verification only.

**Step 1: All unit tests**

```bash
cd d:/Projects/GoGreen && node --test tests/unit/resolve-role-subtitle.test.mjs tests/unit/distribute-evenly.test.mjs tests/unit/sort-roles-for-manage.test.mjs tests/unit/summarize-assignments.test.mjs tests/unit/find-duplicate-assignments.test.mjs tests/unit/resolve-category-subtitle.test.mjs
```

Expected: all tests pass. Count should be **38 + 9 = 47**.

**Step 2: Typecheck**

```bash
cd d:/Projects/GoGreen && npx tsc --noEmit
```

Expected: exit 0.

**Step 3: Grep confirmation — no leftover "Presenting Category" labels**

```bash
cd d:/Projects/GoGreen && grep -rn "Presenting Category" src/
```

Expected: **0 matches** (DB column and API field are `presentingCategory`, not `Presenting Category`, so those stay).

**Step 4: Per-skill verification-before-completion**

Before reporting completion:
- Run every verification command listed above.
- Paste exit codes and pass counts.
- Claim success only after evidence.

**Do NOT commit or push.** User has explicitly deferred that.

---

## Execution Handoff

Plan complete and saved to `docs/plans/2026-04-17b-category-cascade-and-toast-polish.md`.

Per the user's instruction — "Then use /subagent-driven-development /verification-before-completion /test-driven-development for implementation" — execution will use **subagent-driven development** (this session), with fresh implementer + spec reviewer + code-quality reviewer per task where beneficial, TDD for Task 1 (pure helper), and verification before any completion claim.
