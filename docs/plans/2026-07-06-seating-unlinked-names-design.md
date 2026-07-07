# Seating Import: Show Every Name, Even When It Doesn't Match a Member

> **Plan date**: 2026-07-06
> **Status**: Design approved — ready for implementation planning.
> **Scope**: When a seating CSV/Excel import can't match a row's name to an ACTIVE `Member` record (or the same member is listed on two seats), stop silently dropping that seat. Store and display the raw name instead, so every name present in the source file is visible somewhere on the chart.
> **Explicit non-goals**:
> - The "VISITOR" literal placeholder (`isVisitorAnchor`) is untouched — kept exactly as it works today, not folded into this change.
> - No member-linking workflow. An unlinked name is just text on the seat, permanently — there is no UI to later resolve it to a real `Member` record.
> - Not a fuzzy-matching change. `matchKey()`'s deterministic normalization (title-case, leading-title-token strip) is unchanged; this only changes what happens *after* normalization still fails to find a match.

## Context

Investigated from a production screenshot of the in-app seating chart showing scattered empty seats (029, 083, 085, plus others). Root-caused via `docs/plans/2026-07-04-seating-csv-excel-import-fix.md` + reading `src/app/api/chapters/[chapterId]/seating/import-csv/route.ts` in full:

- The 2026-07-04 fix (commit `60c8984`) deliberately moved the importer from all-or-nothing to **partial success**: a name that doesn't match any `status: "ACTIVE"` member (after normalization) is excluded from the write and reported in a non-fatal `warnings` array — the seat simply has no `SeatingAssignment` row and renders as an empty "—" placeholder. This is working exactly as designed; it is not a bug.
- Separately, we found and confirmed (via code read, not guessed) a real display bug: `SeatCell.tsx`'s `resolveName()` and `resolveVariant()` both check `assignmentType === "EMPTY"` *before* checking `isVisitorAnchor`, so a `VISITOR` seat (stored with `assignmentType: "EMPTY", isVisitorAnchor: true`) renders identically to a truly-empty seat except for a barely-visible "V" tag. **This is explicitly out of scope for this design** — the user asked to leave `VISITOR` handling alone for now.
- Also found in passing (not part of this design, noted for awareness): three DB rows all effectively named "Kronos" (`slug: kronos`, `kronos-mr8xwtyk`, `kronos-mr8zf2o5`) in the local dev DB, likely stray duplicates from testing the new self-serve signup wizard. Not investigated further; not part of this change.

The actual ask, after clarifying: every name present in the imported seating file should be visible on the chart, whether or not it resolves to a `Member` record — not silently dropped with only a transient warning message.

## Locked decisions (confirmed with the user during brainstorming)

| Decision | Choice |
|---|---|
| Unmatched real name (fails `matchKey()` lookup) | Instead of a non-fatal warning + no row, create a `SeatingAssignment` with a new `assignmentType: "NAME_LOCKED"`, `memberId: null`, `unlinkedName: <raw name>`. |
| Duplicate-across-rows (same resolved member listed on 2+ seats) | Same treatment as an unmatched name: the first occurrence keeps the real `memberId`; every later occurrence becomes a `NAME_LOCKED` row with that row's raw name text — not skipped. |
| Member-linking workflow | None. Unlinked names are not editable/promotable to a real `Member` link through any new UI. |
| `VISITOR` literal | Completely untouched — still its own `isVisitorAnchor: true` path, still renders via the existing (buggy) logic. Not touched by this work. |
| Downstream PPT (Weekly Presentation, Referrals & Testimonials) | `NAME_LOCKED` seats DO appear in PPT output, in seat order, by name — company/category render blank for these entries since there's no real `Member`/`MemberProfile` to pull from. |
| Randomizer | Must NOT treat `NAME_LOCKED` seats as available to auto-fill, and must NOT displace them when shuffling remaining seats. |
| Import response shape | The blocking-vs-warning distinction for name mismatches goes away (nothing is unresolved anymore — every row produces some assignment). A lightweight non-blocking `notices` list is kept purely so an admin isn't puzzled by the new "unlinked" marker on the chart. |

## 1. Schema change (`prisma/schema.prisma`)

```prisma
enum SeatAssignmentType {
  PERSON_LOCKED
  ROLE_LOCKED
  FREE
  EMPTY
  NAME_LOCKED   // new — seat has a name from import, no linked Member
}

model SeatingAssignment {
  ...
  unlinkedName String?   // new — set only when assignmentType = NAME_LOCKED
}
```

New Prisma migration required (`npx prisma migrate dev`). `NAME_LOCKED` is deliberately a distinct type:
- Not `FREE` — the randomizer's allowlist (`assignmentType === "FREE"`, `randomize.ts:81`) treats `FREE` seats as available to auto-fill; reusing it would let the randomizer silently overwrite an imported name with a random member.
- Not `EMPTY` — that is exactly today's bug (`SeatCell.tsx` renders `EMPTY` as blank before checking anything else); reusing it would recreate the same invisibility problem this design exists to fix.

## 2. Import route (`src/app/api/chapters/[chapterId]/seating/import-csv/route.ts`)

In the resolution loop (currently lines ~343–367):
- Unmatched name (`memberByKey.get(matchKey(r.memberName))` returns `undefined`): instead of pushing to `warnings` and `continue`, push a resolved row `{ ...r, memberId: null, isVisitor: false, unlinkedName: r.memberName }`.
- Duplicate member (`seenMemberIds.has(memberId)`): same treatment — resolved row with `memberId: null, unlinkedName: r.memberName` instead of a warning-and-skip.
- `VISITOR` branch (`VISITOR_RE.test(...)`) is unchanged — still checked first, still `memberId: null, isVisitor: true`, no `unlinkedName`.

In the write step (currently lines ~400–409), add the `NAME_LOCKED` case:
```ts
assignmentType: r.isVisitor ? "EMPTY" : r.unlinkedName ? "NAME_LOCKED" : "PERSON_LOCKED",
memberId: r.memberId,
unlinkedName: r.unlinkedName ?? null,
isVisitorAnchor: r.isVisitor,
```

Consequence: since every input row now produces *some* resolved entry (matched member, visitor anchor, or unlinked name), `resolved.length === 0` can only happen when `rows.length === 0`, which is already caught earlier ("File contained no data rows"). The existing `if (resolved.length === 0) return 400 ...` block (lines ~369–374) becomes dead code and should be deleted as part of this change.

Rename `warnings` → `notices` in the response (still `{ row, message }` shape), now purely informational (e.g. `"Seat 83: 'Ankus Dharikar' didn't match an active member — saved as unlinked text."`) — never blocking.

## 3. Types + chart rendering

`src/types/seating.ts`:
```ts
export type SeatAssignmentType = "PERSON_LOCKED" | "ROLE_LOCKED" | "FREE" | "EMPTY" | "NAME_LOCKED";

export type ResolvedAssignment = {
  ...
  unlinkedName: string | null;
};
```

`src/components/seating/SeatCell.tsx`:
- `resolveName()`: check `a.unlinkedName` before falling through to the `member`/`role`/"—" chain.
- `resolveVariant()`: return a new `"unlinked"` variant when `assignmentType === "NAME_LOCKED"`. Needs a subtle, non-alarming visual treatment distinguishing it from a normal filled seat (small tag or muted border tone) — exact styling deferred to implementation, not a spec-level decision.
- `resolveTag()`: unaffected (visitor tag logic stays as-is; no tag needed for `NAME_LOCKED` beyond what the variant styling conveys).

## 4. PPT generation (`src/lib/ppt/seating-members.ts`)

`loadPublishedSeatingMembers()` currently queries `where: { memberId: { not: null } }`, which excludes `NAME_LOCKED` rows entirely. Change to include rows where `memberId is not null OR assignmentType = 'NAME_LOCKED'`, and map `NAME_LOCKED` rows to a minimal `MemberForSlide`:
```ts
{
  id: undefined,               // MemberForSlide.id is already optional
  firstName: unlinkedName.split(" ")[0],
  lastName: unlinkedName.split(" ").slice(1).join(" "),   // "" if no space
  company: "",
  category: "",
  profile: null,               // MemberForSlide.profile already accepts null
}
```
(Splitting on the first space and rejoining reproduces the original `unlinkedName` exactly wherever the slide code does `${firstName} ${lastName}`.trim() — confirmed this is how `fullName()` builds display names in `rules-based.ts`.)
No changes needed to `MemberForSlide`'s type itself — `id?`, `profile: ... | null` already accommodate this. Downstream slide code (`companyLine()` etc.) already has fallback behavior for blank company/category, confirmed by reading `rules-based.ts`.

## 5. Randomizer (`src/lib/seating/randomize.ts`)

- Line 81 allowlist (`assignmentType === "FREE" && !isVisitorAnchor`) already excludes `NAME_LOCKED` for free — no change needed there.
- Line 131 blocklist (`assignmentType !== "PERSON_LOCKED" && assignmentType !== "ROLE_LOCKED" && !isVisitorAnchor`) must be extended to also exclude `NAME_LOCKED`, or the randomizer could treat an imported unlinked name as displaceable.

## Sequencing

1. Schema migration (§1) first — everything else depends on the new enum value and column existing.
2. Import route change (§2) — depends on §1.
3. Types + chart rendering (§3) — depends on §1, independently testable from §2 via component/unit tests with hand-built fixtures.
4. PPT generation (§4) — depends on §1, independent of §2/§3.
5. Randomizer guard (§5) — depends on §1, small and independent.

## Pre-commit gate

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

## Verification

- Re-import a fixture containing: a name that matches no active member, and a member listed on two seats — both produce visible seats with the raw name text, not blank "—" seats. No `notices` block the import; the response still reports which seats/names were unlinked.
- The same fixture's `VISITOR` row is completely unaffected — still renders exactly as it does today (including the known display quirk, which is out of scope here).
- Publishing this order and generating a Weekly Presentation / Referrals & Testimonials deck shows the unlinked-name seats in correct seat order, by name, with blank company/category.
- Running "randomize" on a draft containing `NAME_LOCKED` seats leaves them untouched — doesn't overwrite them, doesn't select them as displaceable.
- A CSV with a genuinely malformed structure (bad seat number, missing columns, duplicate seat *number*) still 400s and writes nothing — structural validation is unchanged.

## Post-merge cleanup

- Move this file to `docs/plans/archive/2026-07/` once merged and verified in prod, per house convention.
