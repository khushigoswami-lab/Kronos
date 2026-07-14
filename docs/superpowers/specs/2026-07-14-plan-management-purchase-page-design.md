# Plan Management (Admin) + Purchase Page Redesign — Design

**Date:** 2026-07-14
**Status:** Approved by user

## Context

The public `/onboarding/purchase?chapterId=...` page currently renders purchasable
modules as a plain checkbox list, pulling live data from `GET /api/public/modules`.
The underlying plan-gating pipeline (JWT `planKeys` from `ChapterModuleSubscription`
rows → route protection in `auth.config.ts` → sidebar filtering in `Sidebar.tsx`) is
already fully built and working — a chapter that buys only Traffic Light already only
sees Traffic Light in their nav and can't reach PPT Suite pages. That part needs no
new work.

What's missing: a way for the super admin to manage plans (name, price, status) and
each plan's sub-feature list (e.g. "Evolution", "Scoring System", "Members" under
Traffic Light) without a code deploy, and a purchase-page UI that presents plans as
cards (matching the welcome page's `ModuleShowcase` visual style) instead of a bare
checkbox list — while keeping multi-select purchase behavior (a chapter can buy
Traffic Light and PPT Suite together in one purchase, as today).

Reports stays `INACTIVE` in the database and does not appear as purchasable anywhere,
since no `/reports` page exists yet to deliver it — confirmed with the user, not
changed as part of this work.

## 1. Data model

New `ModuleSubFeature` model in `prisma/schema.prisma`, following the existing
`RoleDefinition`/`RoleSlideMapping` one-to-many child-table pattern already used in
this codebase:

```prisma
model ModuleSubFeature {
  id           String   @id @default(uuid())
  moduleId     String
  module       Module   @relation(fields: [moduleId], references: [id], onDelete: Cascade)
  name         String
  displayOrder Int      @default(0)
  isActive     Boolean  @default(true)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  @@index([moduleId])
}
```

`Module` gains a `subFeatures ModuleSubFeature[]` relation field. Admin can add, edit,
reorder, and delete sub-features freely (delete removes the row permanently — this is
the primary action, matching the user's example of removing "Profile Reviews" from a
package). `isActive` exists as a secondary soft-hide option, consistent with the
existing `RoleSlideMapping` convention, but is not the primary workflow.

Migration seeds initial sub-features matching what's already hardcoded on the welcome
page (from the prior copy-refresh work): Traffic Light → Evolution, Scoring System,
Members. PPT Suite → Seating Arrangement, Profile Form & Profile Reviews, Layouts,
Slide Manager. Reports gets no seeded sub-features yet (it's inactive and unused by
any live UI).

## 2. Admin API

New routes under `src/app/api/modules/` (no existing `/api/admin` prefix convention
exists in this codebase — admin-only mutations live directly under top-level resource
routes today, e.g. `/api/users`, `/api/scoring-rules` — so this follows that existing
pattern rather than inventing a new prefix):

- `GET /api/modules` — list all modules regardless of status (for the admin table).
  Super-admin only.
- `POST /api/modules` — create a new module (`name`, `pricePerMemberPerTenure`,
  `currency`, `status`, `displayOrder`). Super-admin only.
- `PATCH /api/modules/[id]` — edit a module's `name`/`pricePerMemberPerTenure`/
  `currency`/`status`/`displayOrder`. Super-admin only.
- `DELETE /api/modules/[id]` — delete a module. Returns 409 with a clear error message
  if the module has any `ChapterModuleSubscription` rows (active or historical) —
  never silently orphans subscription data.
- `POST /api/modules/[id]/sub-features` — add a sub-feature to a module. Super-admin
  only.
- `PATCH /api/modules/[id]/sub-features/[subFeatureId]` — edit a sub-feature's
  `name`/`displayOrder`/`isActive`. Super-admin only.
- `DELETE /api/modules/[id]/sub-features/[subFeatureId]` — remove a sub-feature.
  Super-admin only.

All mutating routes use the same inline auth guard already used by `api/users/route.ts`
and `api/scoring-rules/route.ts`: `session?.user` missing → 401; `session.user.role !==
"SUPER_ADMIN"` → 403. Same response shape as the rest of the app: `{ data: ... }` on
success, `{ error: "message" }` on failure, Zod validation returning 400 with
`{ error: "Validation error", details }` on `ZodError`, try/catch wrapping the handler
with a 500 fallback logged via `console.error`.

`GET /api/public/modules` (existing, public, no auth) is extended additively — still
filters `status: "ACTIVE"`, still orders by `displayOrder`, but now also selects each
module's active (`isActive: true`) sub-features ordered by their own `displayOrder`,
nested under a `subFeatures: string[]` (or `{ name: string }[]`) field in the response.
This is a backward-compatible additive change — existing consumers reading the
existing fields are unaffected.

## 3. Admin "Plan Management" page

New page: `src/app/admin/plan-management/page.tsx`. Automatically gated by the
existing `src/app/admin/layout.tsx` server-side check (redirects any non-`SUPER_ADMIN`
session away) — no new gating logic needed.

Follows the established `users`/`chapters` admin page pattern already in this
codebase:
- A table listing all modules (name, price, currency, status, display order) with
  Edit and Delete row actions, plus an "Add Plan" button opening a `Dialog` containing
  a new `PlanForm` component (`src/components/forms/PlanForm.tsx`).
- Each module row expands (or opens a second, nested dialog) to manage that module's
  sub-features: an ordered list with inline add/edit/delete/reorder controls.
- Data fetching via new React Query hooks in `src/hooks/`: `useModules`,
  `useCreateModule`, `useUpdateModule`, `useDeleteModule`, `useAddSubFeature`,
  `useUpdateSubFeature`, `useDeleteSubFeature` — matching the existing `useUsers`/
  `useChapters` hook style (typed response interfaces, `useQuery`/`useMutation`,
  `useQueryClient` invalidation on mutation success).
- Toast notifications (sonner) on success/error, matching existing admin pages.
- `src/components/layout/Sidebar.tsx` gets a new "Plan Management" nav entry, flagged
  `superAdminOnly` (matching the existing flag pattern already used for other
  super-admin-only nav items).

## 4. Purchase page redesign

`src/components/onboarding/PurchaseStub.tsx` changes from a checkbox list to plan
cards, visually matching the welcome page's `ModuleShowcase` (icon, name, price,
sub-feature bullets), while keeping multi-select behavior — each card has a
toggle/checkbox so a chapter can select more than one plan in a single purchase,
exactly as today.

- Data source stays `GET /api/public/modules` (now additionally returning
  sub-features) — no new endpoint needed for this page.
- The activation call (`POST /api/public/signup/activate` with
  `{ chapterId, moduleKeys[] }`) is unchanged. The existing gating pipeline (JWT
  `planKeys` → `auth.config.ts` route protection → `Sidebar.tsx` filtering) already
  correctly restricts a chapter to only what it purchased — no changes needed there.
- Only Traffic Light and PPT Suite render as options today (Reports stays `INACTIVE`
  in the database, so it simply won't appear in the `GET /api/public/modules`
  response — no special-casing needed in the component).

## 5. Welcome page wiring

`src/components/welcome/ModuleShowcase.tsx` (currently a hardcoded `MODULES` array,
shipped in the prior copy-refresh work) becomes a server component that fetches
modules and their sub-features from the same data source (either calling
`GET /api/public/modules` internally, or querying Prisma directly since this is
already server-rendered) instead of the hardcoded array. An admin edit made via Plan
Management shows up on both `/welcome` and `/onboarding/purchase` immediately,
without a code deploy.

## Explicitly out of scope

- Content Management (welcome page hero/FAQ/branding text editing) — still deferred,
  a separate future spec.
- Real payment gateway integration — activation remains a stub per
  `docs/plans/2026-07-03-real-module-subscription-billing.md`; no change to that here.
- Building the `/reports` page itself, or activating the Reports module — explicitly
  deferred per user's decision in this conversation.
- A shared `requireSuperAdmin()` helper — the codebase has no such helper today; this
  work follows the existing inline-check convention rather than introducing a new
  abstraction as a side effect.
