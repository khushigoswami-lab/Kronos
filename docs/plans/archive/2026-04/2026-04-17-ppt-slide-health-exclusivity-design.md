# PPT Slide Health & Designation Exclusivity — Design

**Date:** 2026-04-17
**Status:** Design approved, awaiting implementation plan
**Branch (planned):** `feat/ppt-slide-health-exclusivity`

## Problem

Designation-based slides have been rendering blank or with missing fields. Root causes found by auditing prod (`192.168.2.25`, DB `bni_tlr`):

1. **Template divergence** — `RoleSlideMapping.slideTemplateKey` stores stale names (`single_person`, `multi_person`) while `SLIDE_CATALOG` uses updated template keys (`grid`, `side_by_side`, `committee`, `image_slide`). The generator passes the stale DB value to Python, which renders the wrong template layout and the fields come out blank. Affects 16 slides including Gold Sponsor, Leadership Team, Membership Committee.
2. **Missing mappings** — 6 DESIGNATION slides in the catalog have no `RoleSlideMapping` row at all: `slide_13_leadership_team_2`, `slide_35_networking_education`, `slide_62c_feature_presentor_2`, `slide_63_launchpad`, `slide_70_st_report_2`, `slide_80_symposium_announcement`.
3. **Duplicate mapping** — `slide_14_visitor_host_lead` is mapped to two roles ("LVH" and "Visitor Host team - Lead"); the generator's iteration order silently overwrites one.
4. **Invalid mappings** — 3 DATA_DRIVEN slides have role mappings that should not exist: `slide_21c_one_plus`, `slide_43_new_induction_member`, `slide_78_event_announcement`.
5. **Empty role** — `slide_09_visitor_gifting_partners` is mapped to a role with 0 assigned members.
6. **Rules-based blank** — Club Recognition (`slide_18_club_recognition`) is blank because `rawRowData.lifetimeSponsorships` in the latest monthly raw data does not qualify any member for a tier (data availability, not linking).

No single UI today surfaces any of this — the admin sees a blank slide in the final PPT with no explanation.

## Goals

- **Diagnose** — one place to see, per slide, whether it will render correctly on the next auto-generate, and why not if not.
- **Enforce exclusivity** — each DESIGNATION slide can be linked to exactly one role. Non-DESIGNATION slides cannot be linked to any role.
- **Single source of truth for templates** — the catalog (`SLIDE_CATALOG` in TypeScript) owns the template key; the DB never stores it.

## Non-goals (YAGNI)

- Bulk "resolve all" operations in Slide Health.
- Auto-creating default role mappings when a new slide is added.
- Warnings on the `/ppt-builder` page — Slide Manager is enough.
- Rules-based slide generation fixes (Club Recognition data issue is diagnosed by this feature but fixed separately).

---

## Section 1 — Data Model Changes

### `RoleSlideMapping` schema

```prisma
model RoleSlideMapping {
  id               String           @id @default(uuid())
  roleDefinitionId String
  roleDefinition   RoleDefinition   @relation(fields: [roleDefinitionId], references: [id], onDelete: Cascade)
  slideId          String           @unique               // ← was [roleDefinitionId, slideId]
  // slideTemplateKey String                              ← REMOVED; derived from SLIDE_CATALOG at runtime
  displayMode      SlideDisplayMode @default(COMPANY_INFO) // kept as legacy fallback
  displayOrder     Int              @default(0)
  createdAt        DateTime         @default(now())

  @@index([roleDefinitionId])
}
```

### Migration `20260417_exclusive_role_slide_mappings`

Ordered steps in one SQL migration:

1. **Pre-flight check** — fail if duplicates still exist:
   ```sql
   DO $$
   BEGIN
     IF EXISTS (
       SELECT 1 FROM "RoleSlideMapping"
       GROUP BY "slideId" HAVING COUNT(*) > 1
     ) THEN
       RAISE EXCEPTION 'Duplicate RoleSlideMapping.slideId rows exist — resolve in Designations UI before migrating.';
     END IF;
   END $$;
   ```

2. **Delete invalid mappings** (non-DESIGNATION slides with role mappings — enumerated explicitly since the catalog lives in TS):
   ```sql
   DELETE FROM "RoleSlideMapping"
   WHERE "slideId" IN ('slide_21c_one_plus', 'slide_43_new_induction_member', 'slide_78_event_announcement');
   ```

3. **Drop `slideTemplateKey`** column.

4. **Swap unique constraint** — drop `@@unique([roleDefinitionId, slideId])`, add `slideId` as unique.

Pre-flight duplicate resolution (manual step before deploy): open Designations page, remove the duplicate `slide_14_visitor_host_lead` mapping from whichever role should not own it.

### App-layer enforcement (defense in depth)

- **Designations API** (PUT role slides in [src/app/api/chapters/[chapterId]/designations/route.ts](src/app/api/chapters/%5BchapterId%5D/designations/route.ts)): validate every incoming `slideId`:
  - Reject with 400 if `SLIDE_SPEC_MAP.get(slideId)?.type !== 'DESIGNATION'`.
  - Reject with 409 if another role's mapping already owns this `slideId` (race-safe check inside a transaction); response body `{ conflictSlide, owningRole }` so the UI can toast a useful message.
- **Designation generator** in [src/lib/ppt/generators/designation.ts](src/lib/ppt/generators/designation.ts): replace `mapping.slideTemplateKey` with `SLIDE_SPEC_MAP.get(mapping.slideId)?.templateKey`. If the lookup fails (shouldn't happen for valid slideIds), skip the mapping and record a warning in the slide-health dry run.

---

## Section 2 — Slide Health Diagnostic

### Endpoint

**`GET /api/ppt/slide-health`** — returns one row per slide in `SLIDE_CATALOG`. No caching — the check is cheap and stale data would defeat the purpose.

```ts
type SlideHealthRow = {
  slideId: string;
  label: string;
  type: "DESIGNATION" | "RULES_BASED" | "DATA_DRIVEN" | "STATIC";
  section: string;
  status: "OK" | "UNMAPPED" | "EMPTY_ROLE" | "NO_DATA" | "CONFLICT" | "INVALID_MAPPING";
  linkedRole?: { id: string; name: string; memberCount: number };
  issue?: string; // human-readable message
};
```

### Status rules per slide type

**DESIGNATION:**

| Status | Condition | `issue` message |
|---|---|---|
| `CONFLICT` | ≥2 `RoleSlideMapping` rows with this slideId (guardrail — impossible after migration) | `Mapped to multiple roles: {names}. Fix in Designations page.` |
| `UNMAPPED` | 0 mappings | `No role linked. Link a role in the Designations page.` |
| `EMPTY_ROLE` | 1 mapping, role has 0 `ChapterDesignation` | `Role '{name}' has 0 members assigned.` |
| `OK` | 1 mapping, role has ≥1 member | — |

**RULES_BASED:** the health check runs a *dry preview* that returns the row count the generator would produce, without building slide data:

| Slide | Preview query | `NO_DATA` when |
|---|---|---|
| `slide_37_champions` | latest `MonthlyScore` count | 0 rows |
| `slide_21_green_smiley` | count members GREEN in 3 prior months | 0 qualifying |
| `slide_18_club_recognition` | count members with `lifetimeSponsorships >= 4` in latest MONTHLY raw data | 0 qualifying (specific reason: `"No members with ≥4 lifetime sponsorships in {latestMonth} raw data"`) |
| `slide_46_weekly_presentation` | seating + weekly presenter data exists | 0 presenters |
| weekly stats slides | current-week data present | missing |

**DATA_DRIVEN / STATIC:** always `OK` (manually edited in PPT Builder). Still returned so the health page shows the full catalog.

**Cross-cutting guardrail:** `INVALID_MAPPING` — a `RoleSlideMapping` exists for a slide whose catalog type is not DESIGNATION. This should be impossible after the migration; kept as a regression alarm.

### Shared data loader

Refactor the rules-based generator's data queries ([src/lib/ppt/generators/rules-based.ts](src/lib/ppt/generators/rules-based.ts)) into `loadRulesBasedCounts(chapterId)` — returns `{ champions: n, greenSmiley: n, clubTierMembers: n, ... }`. Both the generator and the health endpoint consume it, so the diagnostic can never drift from actual generation logic.

---

## Section 3 — UI Changes

Applied `/ui-ux-pro-max` and `/frontend-design` guidance. Direction: match the existing shadcn/ui + Tailwind aesthetic (dark-first with light mode, lucide icons, `TYPE_CONFIG` token pattern already used in [src/app/(dashboard)/slide-manager/page.tsx](src/app/%28dashboard%29/slide-manager/page.tsx)). **Restraint over invention** — this is an internal admin tool; pills must not out-shout slide labels.

### Status color semantics

| Status | Severity | Token | Icon (lucide) |
|---|---|---|---|
| `OK` | none | — | — |
| `UNMAPPED` | warn | `text-amber-500 bg-amber-500/10` | `Link2Off` |
| `EMPTY_ROLE` | warn | `text-amber-500 bg-amber-500/10` | `UserX` |
| `NO_DATA` | info | `text-slate-500 bg-slate-500/10` | `Info` |
| `CONFLICT` | error | `text-red-500 bg-red-500/10` | `GitMerge` |
| `INVALID_MAPPING` | error | `text-red-500 bg-red-500/10` | `AlertTriangle` |

Red is reserved for "wrong PPT if unfixed." Amber is "attention." Slate is informational. OK is silent — no green pill, to avoid visual noise on the 80% of slides that are fine.

### Slide Manager row anatomy (≥1024px)

```
[≡ drag] [TypeIcon] Label                      [StatusPill] [RoleBadge] [⋯]
        [Section · templateKey]                 [👤 Gold Sponsor · 1]
```

- `StatusPill`: `h-6 px-2 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors duration-200` with a 12×12 icon.
- `RoleBadge`: existing shadcn `Badge variant="secondary"`, clickable, navigates to `/designations?highlight={roleId}`. `cursor-pointer`, `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`, `aria-label="Go to role {name} in Designations"`.
- Row hover: pill + badge shift to `bg-{color}-500/15` — color change only, no transform, no layout shift (respects `content-jumping` and `hover-vs-tap`).
- Unmapped slides show an inline ghost link: `Link a role →` in `text-amber-600 hover:text-amber-700`, deep-linking `/designations?addForSlide={id}`.

### Responsive (<1024px)

Pill + badge wrap beneath the label, full-width stacked with 4px gap. No horizontal scroll at 375px.

### Top-of-page banner

Only when issues exist:

```
┌─ AlertTriangle ─────────────────────────────────────────────────┐
│ 3 slides need attention                                          │
│ 1 unmapped · 1 empty role · 1 rules-based with no data          │
│                                    [Dismiss] [Scroll to first →]│
└──────────────────────────────────────────────────────────────────┘
```

- `bg-amber-500/5 border border-amber-500/20 rounded-lg px-4 py-3 text-sm`; inverts for dark mode.
- Dismiss uses session-scoped state (not persisted) — banner resurfaces next visit since problems persist.
- No banner when all slides are `OK`. Header stays quiet.

### Loading & animation

- Loading: `<Skeleton className="h-6 w-20 rounded-full" />` in the pill slot while `/api/ppt/slide-health` resolves. Reserves space, prevents CLS.
- Entry animation: staggered fade-in with `translate-y-[-2px]` over 200ms, 30ms per row, capped to viewport. Respects `prefers-reduced-motion` → instant.
- No spinner; the page has other content to look at.

### Designations page — picker refinements

Updated `AddSlideMapping` dropdown ([src/app/(dashboard)/designations/page.tsx](src/app/%28dashboard%29/designations/page.tsx)):

```
Success Story                          grid · DESIGNATION
Gold Sponsor      — linked to Gold Sponsor role (disabled, opacity-40)
Leadership Team                        side_by_side · DESIGNATION
slide_01_welcome  ← NOT SHOWN (filtered: type ≠ DESIGNATION)
```

- Non-DESIGNATION slides are filtered out entirely (invisible in picker).
- Already-linked slides: `opacity-40 cursor-not-allowed pointer-events-none` with a right-aligned muted suffix `— linked to {role}`. `aria-disabled="true"` + `aria-label="{label}, already linked to {role}, not selectable"`.
- The picker shows the **specific** owning role, so the admin knows whose turf it is.

Server 409 response (another role won a race) → toast: `slide "{label}" is now linked to "{owningRole}" — refresh to see latest.`

### Accessibility (must pass before merge)

- Every pill and badge has a full-context `aria-label`.
- Color is never the only signal — every pill has an icon + text label.
- Keyboard: Tab reaches badges in visual order; Enter/Space activates; visible focus ring.
- Dark mode contrast re-verified at both `/10` background and text token — all pills pass 4.5:1.
- Banner's Dismiss is a real `<button>`, not a styled div.

### Explicit no-gos (avoid AI-slop)

- No purple-on-white gradients, no generic spring hover animations, no glass-blur on the banner.
- No emoji status (`🚨`, `✅`) — lucide icons only.
- No progress bars or percentage circles — status is categorical, not quantitative.
- No celebration animation when all slides are OK; admins return here often.

---

## Section 4 — Testing & Rollout

### Tests (TDD — write first)

**Unit (`tests/unit/`):**
- `slide-health.test.ts` — table-driven: for each `{slideType, mappings, members, rulesData}` combo, assert correct `status` + `issue`.
- `designation-generator.test.ts` — add cases: (a) template key derives from catalog not DB, (b) unmapped designation slide produces no slide entry, (c) role with 0 members produces empty-members slide so health check can flag it.
- `designations-api.test.ts` — POST/PUT role mappings: reject non-DESIGNATION slideId (400), reject already-owned (409), happy path (200).

**Integration:**
- Prisma migration test: seed one duplicate row → migration fails pre-flight. Remove duplicate → migration succeeds.

**Manual verification before MR:**
- Run dev against a prod DB snapshot; hit `/api/ppt/slide-health`; confirm it flags exactly: 6 `UNMAPPED`, 1 `EMPTY_ROLE`, 1 `CONFLICT` (until slide_14 resolved), 3 `INVALID_MAPPING` (until migration), plus any `NO_DATA` rules-based.
- Resolve in UI; re-run auto-generate; verify previously-blank slides (Gold Sponsor, Leadership Team, Membership Committee) now render correctly.

### Rollout order (one branch, one MR, separate commits)

1. Generator reads template from `SLIDE_SPEC_MAP` — ignore DB column. *(Backward-compatible, no schema change; fixes template-divergence symptom immediately.)*
2. `/api/ppt/slide-health` endpoint + shared `loadRulesBasedCounts` helper + unit tests.
3. Slide Manager UI: fetch health, render pills + badges + banner. *(Invoke `/ui-ux-pro-max` + `/frontend-design` at implementation.)*
4. Designations API validation + picker filter (DESIGNATION-only, exclude already-owned).
5. Prisma migration: pre-flight check, delete 3 invalid mappings, drop column, swap unique.
6. **Manual prod cleanup:** resolve `slide_14_visitor_host_lead` duplicate in UI before deploying migration.
7. Deploy; verify via Slide Health that every DESIGNATION slide is `OK` or `EMPTY_ROLE` — zero `CONFLICT`, zero `INVALID_MAPPING`.

### Risks

- **Step 6 ordering** — if migration deploys before duplicate is resolved, CI fails the pre-flight and blocks the pipeline. That's the intended safety net, not a bug.
- **Dry-preview drift** — if `loadRulesBasedCounts` and the generator diverge, the diagnostic lies. Mitigation: the generator consumes the same helper, so drift can only happen via an explicit refactor and will be caught in tests.
- **Stale `displayMode` column** — retained as a legacy fallback per the current comment in `designation.ts`. Not dropped in this migration; can be revisited separately.
