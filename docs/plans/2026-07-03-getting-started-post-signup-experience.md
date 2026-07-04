# Getting Started Post-Signup Experience

> **Plan date**: 2026-07-03
> **Status**: Planning complete — ready for execution.
> **Scope**: Four small, mostly-independent units (A1–A4) closing the gaps a freshly self-served chapter admin hits on first login.
> **Feature Log entry**: [2026-07-03-enterprise-multi-chapter-platform.md](2026-07-03-enterprise-multi-chapter-platform.md) §7.3.
> **Depends on**: [2026-07-03-self-service-signup-and-plan-entitlements.md](2026-07-03-self-service-signup-and-plan-entitlements.md) §7.1 (uses its `provisionChapter()` helper as the seeding hook).

## Context

§7.1 lets a visitor self-provision a chapter with zero payment friction. That leaves a real gap: the resulting chapter has zero members, zero scoring rules, no Leadership Team role assignments, and default (likely wrong) currency/timezone/fee — so a fresh admin's first login lands on an empty, non-functional dashboard. This plan closes that gap using existing pages wherever possible, adding only what's genuinely missing.

Designed via `superpowers:brainstorming` with facts verified against the real codebase at each step (not assumed) — see inline citations below. A `ui-ux-pro-max` audit of the surrounding flow also surfaced fixes; the ones affecting *this* feature are folded into A3/A4 below, the ones affecting §7.1's own pages are tracked as amendments to that plan's doc instead.

**Confirmed gaps** (verified, not guessed):
- Zero `Member` rows exist at signup.
- Zero `ScoringRule` rows exist for **any** newly created chapter today — confirmed by reading `src/lib/seedRoleDefaults.ts` in full: it only seeds `RoleDefinition` slots and `SlideDefinition` rows via `seedDefaultRoles()`/`seedDefaultSlides()`. No scoring-rule seeding exists anywhere in the codebase (grep confirmed zero hits). This applies to manually-created chapters too, not just self-serve ones.
- `RoleDefinition` slots (President, VP, etc.) exist post-seed, but nobody is assigned to them — chicken-and-egg, since assignment requires members to exist first.
- `Chapter.currency`/`timezone`/`membershipFee` default to USD/UTC/0, and there is currently **no self-service way to change them** — only `SUPER_ADMIN` can, via `/admin/chapters/[id]`.

---

## A1 — Auto-seed default scoring rules

**Goal**: every new chapter starts with a working, editable scoring configuration instead of nothing.

**Implementation**: new `seedDefaultScoringRules(prisma, chapterId)` in `src/lib/seedRoleDefaults.ts`, following the exact shape of the existing `seedDefaultRoles`/`seedDefaultSlides` functions in that same file (same transaction-client parameter type, same "works with both PrismaClient and transaction client" pattern). Called from the shared `provisionChapter()` helper introduced in §7.1, so it applies uniformly to **both** self-serve and manually-created (`/admin/chapters`) chapters.

**Source of the default rules**: clone Kronos's own currently-configured `ScoringRule` rows (values only, not chapter-specific IDs) as the template. Locked decision — confirmed with the user: a real, working rule set already in production beats inventing a "generic BNI standard" set from nothing, since no such generic set exists anywhere in the codebase or docs today.

**No UI work.** Editing happens through the existing Scoring System page exactly as it does today.

**Verification**: create a new chapter (either path), confirm its `ScoringRule` rows exist immediately and match Kronos's current values; confirm the Scoring System page renders them without needing configuration first.

---

## A2 — "Chapter Info" Settings tab (self-service)

**Goal**: let a chapter admin fix their own currency/timezone/membership fee without needing Sasha.

**Key finding — less new work than expected**: `src/components/settings/ChapterInfoTab.tsx` **already exists** as a read-only display card (timezone/currency/membershipFee/chapter admin), confirmed by reading it directly. It's just never imported into `src/app/(dashboard)/settings/page.tsx`, and has no edit form. This plan makes it editable and registers it, rather than building from scratch.

**Pattern to follow** (confirmed by reading `settings/page.tsx` and its existing tabs in full): tabs are plain stacked `"use client"` components (no dynamic tab-registry), each self-contained with local `useState`, a TanStack Query hook pair (`useX`/`useUpdateX` in `src/hooks/`) for fetch/save, and `sonner` `toast` for success/error. **No react-hook-form or zod on the client** — validation is manual, matching every existing tab (`ProfileTab.tsx`, `SchedulingTab.tsx`); zod runs server-side only, in the API route.

**New API route**: `src/app/api/chapters/[chapterId]/info/route.ts` — a `PATCH` following the exact self-service-scoping pattern already used in `src/app/api/chapters/[chapterId]/scheduling/route.ts` and `.../settings/route.ts` (both confirmed to check `session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId` → 403, i.e. a `CHAPTER_ADMIN` may PATCH their own chapter). This is a genuinely new route because the actual chapter identity fields (name/currency/timezone/membershipFee) today only live behind `PUT /api/chapters/[chapterId]/route.ts`, which is hard-restricted to `SUPER_ADMIN` only.

**Validation**: reuse `updateChapterSchema.pick({ currency: true, timezone: true, membershipFee: true })` from `src/lib/validations/chapter.ts` (confirmed exact schema: `currency` enum of `USD/INR/GBP/EUR/AUD/CAD`, `timezone` string, `membershipFee` number ≥ 0) — no new validation logic needed.

**Data model**: `Chapter` gains `chapterInfoConfirmedAt DateTime?` — set the first time this tab is successfully saved, **even if the values are unchanged**. This is a deliberate distinction: USD/UTC/0 might genuinely be correct for some chapter, so "values differ from default" can't be the completion signal — only an explicit save can.

**Migration**: schema-additive, explicit DOWN SQL per house convention. **Must backfill `chapterInfoConfirmedAt = now()` for every pre-existing chapter** (Kronos included) in the same migration — otherwise Kronos would show as "unconfirmed" forever once this field exists, and the A3 checklist below would nag an already-fully-configured production chapter indefinitely. Same grandfathering pattern §7.1 already uses for `Plan` assignment.

**Verification**: existing Kronos chapter has `chapterInfoConfirmedAt` populated immediately post-migration; a `CHAPTER_ADMIN` can PATCH their own chapter's info via the new route; a `CHAPTER_ADMIN` cannot PATCH a different chapter's info (403); saving with unchanged default values still sets the timestamp.

---

## A3 — Getting Started checklist Card

**Goal**: guide a fresh admin to the 2-3 things that actually need doing, without rebuilding anything that already exists.

**Location**: confirmed the actual dashboard home page is `src/app/(dashboard)/traffic-lights/page.tsx` (`src/app/(dashboard)/page.tsx` is just a `redirect("/traffic-lights")`, unreachable in normal flow). The checklist is a `Card` (confirmed: no `Alert`/`Banner` primitive exists anywhere in `src/components/ui/` — `card.tsx` is the correct base to build on) rendered at the top of that page, shown only while setup is incomplete.

**Items, each auto-detected from real data — no manual checkboxes, so state can never drift from reality**:

1. **Add your members** — links to the existing Members/Upload page. Complete when:
   ```ts
   const activeMemberCount = await prisma.member.count({
     where: { chapterId, status: "ACTIVE" },
   });
   ```
   Confirmed this exact query shape matches the established codebase convention in `src/app/api/chapters/[chapterId]/scores/summary/route.ts:161-163`. `Member.status` is a 3-way enum (`ACTIVE`/`INACTIVE`/`ON_LEAVE`), **not** a boolean — must filter explicitly, a plain truthy check would be wrong.

2. **Confirm chapter info** — links to the A2 tab. Complete when `chapter.chapterInfoConfirmedAt != null`.

3. **Assign Leadership Team roles** — links to the existing Assignments page. **Soft/non-blocking** — locked decision, confirmed with the user: a chapter may legitimately not have decided its LT on day one, so this must never gate anything. Complete when:
   ```ts
   const hasAnyAssignment = await prisma.chapterDesignation.count({
     where: { chapterId },
   }) > 0;
   ```
   Confirmed `ChapterDesignation` is the exact join table already used to link `Member` ↔ `RoleDefinition` for PPT/seating purposes (`prisma/schema.prisma`, migration `20260417_designation_improvements`).

**Dismiss mechanism**: confirmed no existing per-chapter, server-side "dismissed" pattern exists in the codebase. The closest precedent — `src/hooks/usePeriodTransition.ts`, used for a similar banner (`PeriodTransitionBanner.tsx`) on this exact same page — persists dismissal in `localStorage`, per-browser, with a 14-day staleness expiry and an SSR-hydration guard. Locked decision: follow that convention rather than inventing a DB-backed alternative — `localStorage`, keyed `getting-started-dismissed-${chapterId}`, but with **no expiry** (unlike the 14-day re-surface on the period banner — this is a one-time setup nudge, not a recurring event, so once dismissed it should stay dismissed). Separately, and regardless of dismiss state, the card **auto-hides once all three items are genuinely complete**.

**Trade-off accepted, stated explicitly**: dismissal is per-browser, not per-account — an admin dismissing on their laptop will see it again on their phone. Matches existing house convention rather than adding new server-side state for a one-time nudge.

**Accessibility**: completion indicators use an icon + text state (e.g. filled check vs. outline circle), not color alone — a plain green/gray dot fails the "don't convey info by color alone" guideline.

**Verification**: new chapter with 0 members shows all 3 items incomplete; adding one member flips item 1 automatically on next load; saving the A2 tab flips item 2; assigning any role via the existing Assignments page flips item 3; once all 3 are complete the card disappears without requiring a dismiss click; dismissing early hides it in that browser only, confirmed via a second browser/incognito session still showing it.

---

## A4 — Empty-state messaging on Traffic Lights itself

**Goal**: the page isn't confusing even before/without the checklist being dismissed.

Per the UX audit: the checklist card sitting above an otherwise-blank rankings table is still a poor first impression on its own. Add an explicit empty state to the Traffic Lights content area for the zero-active-member case — e.g. "No members yet — add your first member to see rankings," with a direct link to the Members page. Independent of A3's dismiss state; shows purely based on `activeMemberCount === 0`.

**Verification**: a chapter with 0 active members sees a clear, actionable empty state in the rankings area itself, not just a blank table/chart.

---

## Sequencing

A1 and A2 can be built in parallel once §7.1's `provisionChapter()` helper exists. A3 depends on both (it reads completion signals A1 implicitly provides via a working chapter, and A2's `chapterInfoConfirmedAt` field directly). A4 is fully independent and can ship any time.

## Pre-commit gate

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

## Post-merge cleanup

- Update `docs/plans/2026-07-03-enterprise-multi-chapter-platform.md` §7.3 to `Shipped (date)`.
- Move this file to `docs/plans/archive/2026-07/` once merged and verified in prod, per house convention.
