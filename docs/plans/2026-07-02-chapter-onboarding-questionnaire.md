# Chapter Onboarding Questionnaire — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: `superpowers:executing-plans` to implement this plan task-by-task.
> **Prerequisite:** Read [AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md) first — environment, worktree, pre-commit gates, MR flow, deploy watching, memory updates. This plan only covers what's specific to the onboarding feature.
> **Plan date:** 2026-07-02
> **Status:** Planning only. Two decisions below are explicitly **not yet resolved** (user deferred them 2026-07-02) — Phase 1–5 below can be executed without them; anything touching seating auto-config or a license model is blocked until they're answered.

**Goal:** When a SUPER_ADMIN creates a new chapter (i.e. a new license is sold) and its CHAPTER_ADMIN logs in for the first time, show a one-time setup wizard that captures chapter size, meeting frequency, and number of Leadership Team (LT) roles (skippable), then store those answers against the chapter for later use. Existing chapters (Kronos included) are exempt — this only gates newly created chapters going forward.

**Architecture:**
1. `Chapter` gains onboarding-answer fields + a completion flag (`onboardingCompletedAt`).
2. A migration backfills `onboardingCompletedAt = now()` on every chapter that exists before this ships, so nobody currently using the app is ever prompted.
3. `src/middleware.ts` gains a redirect: any authenticated `CHAPTER_ADMIN` whose chapter has `onboardingCompletedAt === null` is sent to `/onboarding` for every route except the onboarding page/API itself, auth routes, and static assets.
4. `/onboarding` is a 3-step wizard (chapter size → meeting frequency → LT role count, with "Skip for now" on the LT step) that POSTs to a new API route and sets the completion flag.
5. Answers are **starting values for later screens, not auto-provisioning** in this phase — see Scope boundaries. The chapter admin can revisit/edit them afterward from Settings.

**Tech stack:** same as the rest of the app — Next.js 16 App Router, Prisma 5 + Postgres, NextAuth 5 session (already carries `role` + `chapterId`), Tailwind 4 + shadcn/ui for the wizard.

---

## Locked-in design decisions

Confirmed via `AskUserQuestion` on 2026-07-02.

| Concern | Decision |
|---|---|
| Who fills it out | **CHAPTER_ADMIN, on first login** — not the SUPER_ADMIN at chapter-creation time. |
| Trigger | Chapter is created via the existing `/admin/chapters` flow (unchanged). New chapters default to `onboardingCompletedAt = null`. |
| Gating | **Hard gate for new chapters only.** Chapter admin cannot reach the dashboard until onboarding is complete (LT step excepted — see below). Existing chapters are backfilled as already-complete during the migration and are never retroactively prompted. |
| LT step | **Skippable.** Choosing "Skip for now" leaves `ltRoleCount` null but still satisfies the gate — it does not block login. A reminder surfaces later (see Phase 5) until LT roles exist. |
| Editability | Chapter admin can revisit/edit all captured answers later from Settings → a new "Chapter Setup" section. |
| What the data does in this phase | Answers are **stored on `Chapter` only**. Nothing else in the app is auto-configured from them yet (no seating rings, no role rows, no license entity) — see Open Decisions for why, and Scope boundaries for the explicit ❌ list. |

## Open decisions — NOT YET RESOLVED (do not assume; ask before Phase 2/3 touches these)

The user explicitly skipped these two questions on 2026-07-02 rather than picking an option. Do not infer an answer from the rest of the plan — surface this table and ask again before any work that depends on them begins.

| # | Question | Options on the table | Non-binding lean |
|---|---|---|---|
| 1 | Is "number of licenses/members" a real **License/subscription model**, or just a plain field on `Chapter`? | **(A)** `Chapter.maxMembers Int?` — no billing semantics, just a config number. **(B)** New `License` model (`chapterId`, `seatCount`, plan tier, `purchasedAt`, `expiresAt`) — real groundwork for future billing. | Lean (A): no billing/subscription infrastructure exists anywhere in the codebase today (confirmed — zero hits for "license" pre-this-feature); a `License` model with nothing behind it to enforce/bill against would be a stub. Revisit if/when billing is actually planned. |
| 2 | Should chapter size **auto-configure seating** (`SeatingLayoutDefaults.innerPerSide` / `middlePerSide` / `outerPerSide`)? | **(A)** No auto-config — store the number only; seating stays the fully manual step it is today for every chapter. **(B)** Auto-calculate the ring split from chapter size via some formula at onboarding-submit time. **(C)** Defer the decision entirely; revisit after Phase 1–5 ship and real chapters have gone through onboarding once. | Lean (A) for launch: seat-ring math already encodes BNI head-table conventions (mirrored L/R, `ltSeats` defaulting to 3, current Kronos defaults of 26/0/27) and a wrong auto-formula actively breaks a chapter's physical meeting layout — worse than leaving it manual. Low cost to ship without it and add later once there's usage data on what admins actually pick. |

---

## Scope boundaries

- ✅ New `Chapter` fields for onboarding answers + a completion flag.
- ✅ Migration backfilling every pre-existing chapter as already-onboarded (schema-additive, per house style — no DROP/RENAME).
- ✅ `middleware.ts` redirect gate for any `CHAPTER_ADMIN` whose chapter has incomplete onboarding.
- ✅ `/onboarding` wizard UI — 3 steps, "Skip for now" on the LT step only.
- ✅ API route to submit onboarding answers and set the completion flag.
- ✅ Settings surface ("Chapter Setup") to view/edit the captured answers after the fact.
- ✅ Meeting frequency captured as a genuinely new field (Weekly / Monthly / Custom) — **stored only**. `Chapter.meetingDay` (day-of-week) already exists and is untouched.
- ❌ Auto-populating `SeatingLayoutDefaults` ring counts from chapter size — blocked on Open Decision #2.
- ❌ Any License/subscription/billing model — blocked on Open Decision #1.
- ❌ Auto-creating `RoleDefinition` rows from "number of LT roles" — there's no safe mapping (roles need real names). The captured number is stored as a target/reminder only; the chapter admin still creates named roles through the existing role management UI.
- ❌ Wiring MONTHLY/CUSTOM meeting frequency into BNI-scraper scheduling or PPT generation cadence — out of scope. BNI's standard is weekly and the existing scraper + slip-cutoff logic (`slipCutoffDayOffset`, `slipCutoffTimeOfDay`) assumes weekly throughout; changing that is a separate, larger effort.
- ❌ Any onboarding flow for `SUPER_ADMIN` — super admins aren't chapter-bound, nothing to onboard them into.
- ❌ Retroactive onboarding prompts for chapters that exist before this ships.

---

## Phases at a glance — 5 sequential MRs

| # | Phase | Surface | Scope |
|---|---|---|---|
| 1 | Data model + migration | DB | `Chapter` fields (`onboardingCompletedAt`, `maxMembers`, `meetingFrequency`, `meetingFrequencyNote`, `ltRoleCount`); backfill existing chapters as complete |
| 2 | Onboarding API | Server | `GET` onboarding status for the current session's chapter; `POST` submit answers (validates, sets `onboardingCompletedAt`) |
| 3 | Middleware gate | Server | Redirect `CHAPTER_ADMIN` with incomplete onboarding to `/onboarding`; allowlist onboarding/auth/static routes |
| 4 | Onboarding wizard UI | Frontend | `/onboarding` route, 3-step form (chapter size → meeting frequency → LT roles), skip button on step 3 |
| 5 | Settings surface | Frontend | "Chapter Setup" section in existing `/settings`, editable; LT-setup reminder banner shown while `ltRoleCount` is set but no `RoleDefinition` rows exist yet |

Each phase is one MR, sequential (2 depends on 1, 3+4 depend on 2, 5 depends on 2). Dispatch each to a fresh subagent per [AGENT_EXECUTION_GUIDE §2a](../AGENT_EXECUTION_GUIDE.md#2a-required-execution-skills-the-full-stack). Phases 4 and 5 touch UI — the subagent must also invoke `frontend-design:frontend-design` + `ui-ux-pro-max` per the standing rule.

---

## Phase 1 — Data model + migration

**Goal:** Add onboarding-answer storage to `Chapter` without breaking any existing chapter.

**Files:**
- Modify: [`prisma/schema.prisma`](../../prisma/schema.prisma) — extend the `Chapter` model (currently `prisma/schema.prisma:124`)

**Proposed additions** (schema-additive, matches existing enum/field conventions in the file):

```prisma
enum MeetingFrequency {
  WEEKLY
  MONTHLY
  CUSTOM
}

model Chapter {
  // ...existing fields unchanged...

  onboardingCompletedAt DateTime?          // null = onboarding gate is active for this chapter's CHAPTER_ADMIN
  maxMembers            Int?               // chapter size / license count, single field per Locked-in decisions
  meetingFrequency      MeetingFrequency?  // null until onboarding answered; existing chapters backfilled to WEEKLY
  meetingFrequencyNote  String?            // free text, only meaningful when meetingFrequency = CUSTOM
  ltRoleCount           Int?               // target LT role count from onboarding; null if skipped
}
```

**Migration:**
1. Add the columns (all nullable — no default-value backfill risk).
2. Data migration: `UPDATE "Chapter" SET "onboardingCompletedAt" = now(), "meetingFrequency" = 'WEEKLY' WHERE "onboardingCompletedAt" IS NULL;` run once, immediately after the column-add, in the same migration — so every chapter that exists at deploy time is exempt from the gate the instant this ships. New chapters created after this migration naturally get `NULL` and fall into the gate.
3. DOWN SQL: drop the four columns + enum (per house style, every migration carries an explicit DOWN comment).

**Verification:**
- `npx prisma migrate dev` locally, confirm existing Kronos chapter row has `onboardingCompletedAt` populated post-migration.
- `npx tsc --noEmit` passes with the new Prisma client types.

---

## Phase 2 — Onboarding API

**Goal:** Server endpoints the wizard talks to.

**Proposed routes** (under `src/app/api/onboarding/`, following existing API route conventions in `src/app/api/`):
- `GET /api/onboarding/status` — returns the current session's chapter onboarding state (`{ completed: boolean, maxMembers, meetingFrequency, meetingFrequencyNote, ltRoleCount }`). 401 if unauthenticated; only meaningful for `CHAPTER_ADMIN` sessions (a chapter-bound `chapterId`).
- `POST /api/onboarding/submit` — body `{ maxMembers: number, meetingFrequency: 'WEEKLY'|'MONTHLY'|'CUSTOM', meetingFrequencyNote?: string, ltRoleCount: number | null }`. Validates `maxMembers > 0`, `meetingFrequencyNote` required only when `meetingFrequency === 'CUSTOM'`, `ltRoleCount` may be `null` (skip). Sets `onboardingCompletedAt = now()` regardless of whether LT was skipped (per Locked-in decisions: skip doesn't re-block login).

**Verification:**
- Vitest unit tests for the validation branch (missing custom note on CUSTOM frequency, `ltRoleCount: null` still completes onboarding, non-`CHAPTER_ADMIN` sessions rejected).

---

## Phase 3 — Middleware gate

**Goal:** Force incomplete-onboarding chapter admins through `/onboarding` before anything else.

**Files:**
- Modify: [`src/middleware.ts`](../../src/middleware.ts) — add a check alongside the existing `SUPER_ADMIN`-only `/admin/*` enforcement.

**Logic:**
- If session role is `CHAPTER_ADMIN` AND session's chapter has `onboardingCompletedAt === null` (requires exposing this on the session/JWT — extend the NextAuth callbacks in `src/lib/auth.ts` similarly to how `role`/`chapterId` are already attached) AND the requested path is not `/onboarding`, not an API/auth/static route → redirect to `/onboarding`.
- If onboarding IS complete and the user manually navigates to `/onboarding` → redirect to the dashboard (don't let it be re-triggered as a gate, only reachable directly from Settings per Phase 5's "edit later" entry point).

**Verification:**
- Unit/integration test hitting middleware with a mock incomplete-onboarding `CHAPTER_ADMIN` session against a protected route → expect redirect to `/onboarding`.
- Same test with `onboardingCompletedAt` set → expect no redirect.

---

## Phase 4 — Onboarding wizard UI

**Goal:** The actual 3-step form.

**Files:**
- New: `src/app/onboarding/page.tsx` + step components (naming/location to match existing route-group conventions — check whether this should sit inside `(dashboard)` or stand alone, since a chapter admin mid-onboarding technically isn't "in" the dashboard yet).

**Steps:**
1. **Chapter size** — single numeric input, "How many members will this chapter have?" (maps to `maxMembers`).
2. **Meeting frequency** — radio: Weekly / Monthly / Custom. Custom reveals a free-text note field.
3. **Leadership Team roles** — numeric input, "How many LT roles will this chapter have?" + a visible **"Skip for later"** button/link that submits with `ltRoleCount: null`.
4. Submit → `POST /api/onboarding/submit` → on success, redirect to dashboard.

**Verification:**
- Manual run per CLAUDE.md ("verify in prod before claiming done" / start dev server and click through) — golden path (all 3 answered) and skip path (LT skipped) both land on the dashboard and don't re-trigger the gate.

---

## Phase 5 — Settings surface

**Goal:** Let the chapter admin see/edit what they entered, and nudge them if LT setup was skipped.

**Files:**
- Modify: `src/app/(dashboard)/settings/page.tsx` — add a "Chapter Setup" tab alongside the existing `ProfileTab`, `BniAutomationTab`, `SchedulingTab`, `ChapterPPTDefaultsTab`.

**Behavior:**
- Shows current `maxMembers`, `meetingFrequency` (+ note if custom), `ltRoleCount` — editable, saves via the same `/api/onboarding/submit` route (idempotent after first completion).
- If `ltRoleCount` is set but the chapter has zero `RoleDefinition` rows, show a dismissible reminder banner linking to the existing role management screen. (Only a reminder — no auto-creation, per Scope boundaries.)

**Verification:**
- Manual check: editing an answer persists and reflects on next load; banner appears/disappears correctly based on `RoleDefinition` row count.

---

## Pre-commit gate (every MR)

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

## Open items — carried forward, not resolved

| Item | Status |
|---|---|
| License vs plain field (Open Decision #1) | Unresolved — ask before any MR that would introduce a `License` model. |
| Seating auto-config from chapter size (Open Decision #2) | Unresolved — ask before any MR that touches `SeatingLayoutDefaults` from onboarding data. |

## Post-merge cleanup

- Update `MEMORY.md` / project memory with the shipped decisions (who/when/gating) once Phase 1–5 land, so future sessions don't re-ask what's already Locked-in above.
- Move this file to `docs/plans/archive/2026-07/` once all 5 phases are merged and verified in prod, per CLAUDE.md housekeeping convention.
