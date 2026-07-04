# Public Self-Service Signup + Plan-Based Module Entitlements

> ⚠️ **Partially superseded (2026-07-03)** by [2026-07-03-real-module-subscription-billing.md](2026-07-03-real-module-subscription-billing.md). The `Plan` model (3 stacked tiers), flat pricing, and stubbed no-payment "Purchase" button described below are **replaced** by that plan's à la carte per-module subscriptions + real payment gateway billing. The landing page (`/welcome`), signup wizard shape (`/signup`), member-band mechanism, and the **entitlement-enforcement layers** (session/JWT plumbing, `Sidebar.tsx` nav filtering, API-level `requireModuleAccess()`) below all remain valid — only the data source for "which modules does this chapter have" changes. See the newer doc's §6 for the exact diff before implementing anything Plan/pricing/checkout-related here.

> **Plan date**: 2026-07-03
> **Status**: Planning complete — ready for execution. Not yet broken into lettered MRs; per [PLAN_STYLE_GUIDE.md](PLAN_STYLE_GUIDE.md), do that as the first step of implementation (this doc has enough detail — data model, exact file paths, sequencing — to letter directly into MR-A…MR-G without further discovery).
> **Scope**: One feature, ~7 sequenced units of work (schema → entitlement helpers → admin Plan CRUD → provisioning refactor → public signup flow → forgot/reset password → API-level enforcement).
> **Feature Log entry**: [2026-07-03-enterprise-multi-chapter-platform.md](2026-07-03-enterprise-multi-chapter-platform.md) §7.1.
> **Related**: [2026-07-02-chapter-onboarding-questionnaire.md](2026-07-02-chapter-onboarding-questionnaire.md) — this plan resolves that doc's Open Decision #1 (License model) by building a real `Plan` model. Update that doc's Open Decisions table once this ships.

## Context

Kronos is moving from a single-chapter tool to a platform any BNI chapter can run on. This plan is the first concrete Feature Log entry under that umbrella: a public, pre-login page that lets a visitor pick a member-count band and a pricing tier, and get a working chapter account — without needing a SUPER_ADMIN to manually provision anything via `/admin/chapters`.

Real payment does not exist anywhere in this codebase today (verified — zero hits for any payment SDK/gateway/webhook across the repo). Rather than block this whole feature on a Razorpay merchant account and KYC, this plan builds the **entire self-service flow end-to-end with the "purchase" step stubbed** (clicking Purchase provisions the account immediately, no charge, direct redirect to `/login`). This lets the actually-hard, actually-valuable part — **plan-based module entitlements and member-count enforcement** — get built and tested for real right now. Real recurring billing (Razorpay Subscriptions) becomes its own follow-up plan later; this one intentionally does not touch it.

**Nothing existing is deleted or modified in a way that changes current behavior.** The new landing/signup pages live at brand-new routes. `/`, `/login`, `LoginForm.tsx`, `(dashboard)/page.tsx`, and the existing manual `/admin/chapters` creation flow are all untouched. Kronos (the production chapter) is explicitly grandfathered onto an "everything unlocked, unlimited members" plan as part of the migration, so it sees zero behavior change.

## Locked flow — **superseded 2026-07-03 by §7.4, see the corrected version immediately below**

The diagram below is kept for historical record (it was the originally-locked flow, and the member-band/tier-pick shape it established is still partly valid) but its payment step is **stale** — §7.4 decoupled signup from any purchase entirely. Do not build against this version; use the corrected flow that follows it.

```
/welcome (new, public)
   "Get Started" button
        |
        v
/signup (new, public) — 3 steps in one page, client-side wizard
   Step 1: pick a MEMBER BAND (20-30 / 30-40 / 40-50 / 50+) — a real selection, not just browsing
   Step 2: Chapter Name + Admin Email
   Step 3: Meeting Day
        |
        v
/pricing (new, public) — pick one of 3 stacked tiers
   Basic (fewest pages) < Standard (more pages) < Enterprise (everything)
   + Your Name + Password + Confirm Password  →  click "Purchase"
        |
        v
  [no payment — Purchase provisions Chapter + CHAPTER_ADMIN User immediately,
   chapter's member cap = the band chosen in Step 1, modules = the tier chosen here]
        |
        v
  brief "Account created — redirecting..." message, then redirect to /login
  (UNCHANGED — existing LoginForm, existing NextAuth credentials flow)
        |
        v
  user logs in with the email from Step 2
        |
        v
  dashboard — only shows nav items the purchased tier includes;
  adding members beyond the chosen band is blocked with an upgrade message
```

### Corrected flow (current, per §7.4)

```
/welcome (public) → explore module cards + pricing preview → /pricing (public,
informational catalog, browse only) → "Get Started" → /signup (public, 4-step wizard)
   Step 1: MEMBER BAND   Step 2: Chapter Name + Admin Email   Step 3: Meeting Day
   Step 4: Admin Name + Password + Confirm Password  →  Submit
        |
        v
  Chapter + CHAPTER_ADMIN User created immediately (seatCeiling from Step 1) —
  but the User is INACTIVE. No working login yet. This is deliberate, not a
  pending-record hack: chapterId already exists so a payment webhook has
  something real to attach a subscription to.
        |
        v
  admin is walked straight into buying at least one module (real gateway
  charge) before ever reaching /login — this is the actual "purchase" moment,
  not something deferred to after login
        |
        v
  ON PAYMENT SUCCESS: webhook creates the ChapterModuleSubscription row(s)
  AND flips User.status to ACTIVE — only now does login work
        |
        v
  user logs in — lands on Traffic Lights (a free CORE_MODULE, see the
  module-catalog correction below), sees the §7.3 Getting Started checklist
  AND the always-visible Billing nav item (for buying MORE modules later,
  band upgrades, renewals, payment history — not the first purchase, which
  already happened above)
```

**Corrected again 2026-07-04** (reverses the version above): payment now gates login itself, not just module access — confirmed explicitly ("they need to pay first! and after that only they can able to login!"). The `Chapter`/`User` are still created immediately at signup (avoiding the pending-record complexity this doc originally sidestepped), but the `User` starts inactive and only activates on a confirmed module purchase. `/pricing` is public/informational only, browsed *before* `/signup`, not a checkout step — the actual purchase happens after the signup wizard, before login is granted. **Open item, not yet decided**: what happens to a `Chapter`/`User` created but never paid for — does it get cleaned up after some period, or sit indefinitely as an inactive account?

**Explicitly out of scope for this plan (logged, not forgotten):**
- Real payment/billing (Razorpay Subscriptions) — separate future plan.
- Per-band pricing and admin-editable bands — open with Sasha, revisit once confirmed.
- Collecting Currency/Timezone in the wizard — open with Sasha, revisit once confirmed; chapters keep today's defaults (USD/UTC/₹0 fee) for now, same as any manually-created chapter without those fields set.
- **Leadership-Team role-based logins/permissions** (President/VP/Secretary/Visitor Host/etc. each getting their own scoped login — e.g. "VP approves Profile Reviews," "Visitor Host finalizes Seating"). This is a materially bigger feature than page-level plan gating — multiple logins per chapter plus an action-level permission matrix, not just page visibility. The existing `RoleDefinition` model (chapter's LT role catalog, today used only for PPT/seating display) is the natural foundation for it later; nothing in this plan touches or blocks that. Tracked as its own future plan — logged in the master plan doc §7.2.
- Signup abuse protection / CAPTCHA — the shared 120 req/min/IP limiter is all that applies for now (testing phase, no payment friction to deter spam either way — accepted for now, revisit before any real public launch).

## Data model

New `Plan` model (tiers only — no member cap on this model, see below) + `Chapter` gains a plan link and its own `seatCeiling` (set independently by the band chosen at signup, not baked into the Plan) + a plain, non-enforced subscription-status field.

```prisma
enum PlanStatus {
  ACTIVE
  INACTIVE
}

enum ChapterSubscriptionStatus {
  ACTIVE
  INACTIVE
}

model Plan {
  id              String     @id @default(uuid())
  name            String     @unique          // "Basic" / "Standard" / "Enterprise"
  description     String?
  modules         String[]   @default([])     // module keys, see catalog below — strictly stacked: Standard ⊇ Basic, Enterprise ⊇ Standard
  price           Decimal    @default(0)
  currency        String     @default("USD")
  billingPeriod   String     @default("MONTHLY")  // display-only, nothing enforces it yet
  status          PlanStatus @default(ACTIVE)
  isGrandfathered Boolean    @default(false)   // true only on the Kronos safety-net plan
  displayOrder    Int        @default(0)
  createdAt       DateTime   @default(now())
  updatedAt       DateTime   @updatedAt

  chapters        Chapter[]

  @@index([status])
}
```

`Chapter` gains:
```prisma
planId             String?                     // nullable at DB level, always set in practice
plan                Plan?     @relation(fields: [planId], references: [id])
seatCeiling        Int?                        // member cap from the band chosen at signup; null = unlimited (Kronos + Enterprise-by-hand chapters)
subscriptionStatus ChapterSubscriptionStatus @default(ACTIVE)  // conceptual only — nothing enforces renewal/lapse yet
```

**Migration must, in one shot:** add these columns/tables, seed one `isGrandfathered: true` "Full Access" `Plan` row containing every module key, then backfill every existing `Chapter` row onto it with `seatCeiling = NULL` (unlimited). Runs automatically at deploy time — no manual data fix-up. Schema-additive, explicit DOWN SQL in a comment, per house convention (see any file under `prisma/migrations/`).

### Member bands — `src/constants/member-bands.ts` (new, hardcoded for now per open decision above)

> **Corrected 2026-07-04** (gap resolution): the band list is a finite ladder, no open-ended/unlimited option. An open-ended top band would set `seatCeiling = null`, which breaks §7.4's pricing formula (`price × seatCeiling`, undefined for `null`) and would accidentally make a paying chapter behave like Kronos's free grandfathered status. A chapter bigger than the top band is a manual/sales conversation with Sasha, not a self-serve pick.

```ts
export const MEMBER_BANDS = [
  { id: "30-40", label: "30–40 members", upperBound: 40 },
  { id: "40-50", label: "40–50 members", upperBound: 50 },
  { id: "50-60", label: "50–60 members", upperBound: 60 },
  { id: "60-70", label: "60–70 members", upperBound: 70 },
  { id: "70-80", label: "70–80 members", upperBound: 80 },
  { id: "80-90", label: "80–90 members", upperBound: 90 },
  { id: "90-100", label: "90–100 members", upperBound: 100 },
  { id: "100-110", label: "100–110 members", upperBound: 110 },
  { id: "110-120", label: "110–120 members", upperBound: 120 },
  { id: "120-130", label: "120–130 members", upperBound: 130 },
  { id: "130-140", label: "130–140 members", upperBound: 140 },
  { id: "140-150", label: "140–150 members", upperBound: 150 },
  { id: "150-200", label: "150–200 members", upperBound: 200 },
] as const;
```
The wizard shows these as radio/cards in Step 1; the chosen `upperBound` becomes `Chapter.seatCeiling` at provisioning time — always a real, finite number for any self-serve chapter. `seatCeiling = null` is reserved exclusively for explicitly-grandfathered chapters (Kronos, or any chapter Sasha manually grants free access to — see "Existing manual `/admin/chapters` flow" below), never assigned via the self-serve wizard. Kept as a plain constant (not a DB table) since band pricing/editability is still pending — trivial to swap for a DB-backed table later without touching anything downstream, since everything else just reads the resolved `seatCeiling` number.

### Module catalog — `src/constants/modules.ts` (new, plain TS, Edge-safe)

> **Corrected 2026-07-03** (during §7.4 gap analysis): `traffic-lights` and `evolution` moved from gateable `MODULE_KEYS` into `CORE_MODULES`. Reason: §7.4 decoupled signup from module purchase, so a fresh chapter can now genuinely have **zero** purchased modules. Since `traffic-lights` is the dashboard's hardcoded landing page (`(dashboard)/page.tsx` redirects there) and hosts the §7.3 Getting Started checklist, it — and `evolution`, the other pure-viewing/trend page — must be free/always-on, or a new chapter would be redirected to a page it can't access immediately after signing up. The originally-listed Basic tier bundling these two is moot now that tiers themselves are superseded by §7.4's à la carte model; `scoring-system` and everything else remain real, paid, gateable modules. `/roles` (§7.2, written after this doc) is **also** core/always-on — LT-login management is account administration, not a paid tool, same bucket as `settings`/`members`.

```ts
export const MODULE_KEYS = [
  "scoring-system",
  "profile-reviews", "assignments", "seating",
  "slide-manager", "layouts", "ppt-builder",
] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];

export const CORE_MODULES = ["settings", "members", "traffic-lights", "evolution", "roles"] as const;
```

`layouts` and `ppt-builder` currently carry `superAdminOnly: true` unconditionally (`src/constants/routes.ts:88,95`) — this plan replaces that blanket block with plan-based gating for chapter admins (SUPER_ADMIN still always sees everything regardless of any chapter's plan).

## Pages / routes — all new, nothing existing touched

> **Corrected 2026-07-03** (§7.4 superseded this table's `/signup`/`/pricing` split): `/pricing` is now a public, informational-only module catalog — no tier cards, no password field, no checkout, no login required. Password collection (Your Name + Password + Confirm Password) moved **into `/signup`** as its final step, since `/signup` alone now provisions the account (zero modules, real purchasing happens later, in-app, on §7.4's new Billing page). The row below reflects the corrected shape; see §7.4 §5 for the authoritative flow description.

| Route | Purpose |
|---|---|
| `src/app/welcome/page.tsx` | Public landing page. Solutions (one card per module) + pricing preview (from `GET /api/public/plans`, now sourced from `Module` rows per §7.4) + "Get Started" CTA → `/signup`. |
| `src/app/signup/page.tsx` + `SignupWizard.tsx` | 4-step wizard: band → chapter name + admin email → meeting day → **admin name + password + confirm password**. `Progress` component as step indicator. On finish, calls the provisioning API directly (no `/pricing` hand-off needed — nothing left for `/pricing` to read) and redirects to `/login`. |
| `src/app/pricing/page.tsx` | Public, informational only — module catalog with per-member prices, no selection UI, no auth. "Get Started" CTA → `/signup`. |
| `src/app/(auth)/forgot-password/page.tsx` **(new — the route is already reserved in `auth.config.ts`/`routes.ts` but no page exists yet)** | Email input → `POST /api/auth/forgot-password`. Always shows a generic "if that email exists, we've sent a link" message (no user enumeration). |
| `src/app/(auth)/reset-password/page.tsx` **(new)** | Reads `?token=` from the URL, new password + confirm → `POST /api/auth/reset-password`. |

`src/lib/auth.config.ts`'s `publicRoutes` array (`:53`) gets `/welcome`, `/signup`, `/pricing` appended (`/forgot-password`, `/reset-password` are already present — untouched). No changes to `src/middleware.ts`: new signup APIs live under the existing `/api/public` prefix, already no-auth + rate-limited + noindex with zero further edits.

### New API routes

- `GET /api/public/plans` — active `Module` rows (per §7.4, replacing the superseded `Plan` model), ordered for display. Powers `/welcome` and `/pricing`.
- `POST /api/public/signup/checkout` (**name kept for continuity; no checkout happens here anymore** — provisioning only, per §7.4 §5 correction) — validates (chapterName, adminName, adminEmail, meetingDay, memberBandId, password, confirmPassword; **no `planId`/module selection**), rejects if email already exists (mirrors `src/app/api/users/route.ts:113-122`). One transaction: create `Chapter` (slug via existing `slugify()` + collision-suffix pattern from `src/app/api/chapters/route.ts:96-106`, `seatCeiling` from the chosen band, zero `ChapterModuleSubscription` rows), call existing `seedDefaultRoles`/`seedDefaultSlides` exactly as `src/app/api/chapters/route.ts:128-129` already does, hash password with existing `hashPassword()`, create the `CHAPTER_ADMIN` `User`. Returns 201; client shows success state then redirects to `/login`.
- `POST /api/auth/forgot-password` — looks up user by email; if found, sets `passwordResetToken`/`passwordResetExpires` (using the existing but currently-unused `generateResetToken()` in `src/lib/auth-utils.ts`, ~1hr expiry), sends a reset-link email via a new `sendPasswordResetEmail()` in `src/lib/email.ts` (same structure as the existing `sendOtpEmail`). Always responds success regardless of whether the email matched, to avoid leaking which emails are registered.
- `POST /api/auth/reset-password` — validates the token against `passwordResetExpires` using the existing `isTokenExpired()` helper, hashes the new password with the existing `hashPassword()`, clears the reset token fields.

## Member-limit enforcement — corrected 2026-07-04, never blocks

**Superseded**: there is no `assertSeatAvailable()` hard-block. Confirmed during gap resolution: members are never added by an admin manually or via CSV — `src/lib/import/processor.ts` only imports PALMS/SLIPS *activity data* for members who already exist, it doesn't create roster rows. The only two real member-creation paths are (1) the rarely-used single "Add Member" form, and (2) the BNI-fetch scraper worker (`bni-fetch/submit/route.ts`), which auto-creates a `Member` row whenever scraped BNI Connect data mentions someone not already matched by email — a scheduled background job with nobody watching in real time.

**Decision**: member creation is never blocked, through either path. Hard-blocking the scraper would silently drop real members' scores/attendance from Kronos, undermining the app's core purpose. The seat-limit system's only job is the overflow warning banner (`2026-07-03-real-module-subscription-billing.md` §8) — it fires once active count crosses `seatCeiling + 2`, regardless of what caused the crossing, and is the sole enforcement/notification mechanism. No code changes needed to any member-creation route.

## Entitlement enforcement (module/page gating)

New `src/lib/entitlements.ts`:
```ts
export function hasModuleAccess(moduleKey: string, chapterModules: string[] | null | undefined): boolean {
  if (CORE_MODULES.includes(moduleKey)) return true;
  if (chapterModules == null) return true; // fail-open: a data-integrity bug should never lock out a real tenant
  return chapterModules.includes(moduleKey);
}
```
Four layers, in order of what actually matters:
1. **Session** — `src/lib/auth.ts` + `src/lib/auth.config.ts` jwt/session callbacks gain `chapterModules: string[] | null`, same mechanical pattern already used for `role`/`chapterId`.
2. **Nav** — `NavItem` (`src/constants/routes.ts:19-26`) gains `requiredModule?: ModuleKey`; `Sidebar.tsx:46` filter checks it (SUPER_ADMIN bypasses).
3. **Client route-guard** — `(dashboard)/layout.tsx` gets a server-wrapper split (mirrors the existing `admin/layout.tsx` + `admin/layout-client.tsx` pattern) that redirects away from a page whose `requiredModule` isn't in the chapter's plan.
4. **API routes — the real boundary.** `requireModuleAccess(chapterId, moduleKey)` added to each gated route family (`seating/*`, `slide-definitions/*`, `role-definitions/*`, `scores/*`, etc.), same "each route re-checks independently" convention already used for the `SUPER_ADMIN` check in `src/app/api/chapters/route.ts:18`.

## Admin Plan management

New SUPER_ADMIN-only surface mirroring `/admin/chapters` exactly:
- `ADMIN_NAV` gains a "Plans" entry → `/admin/plans`.
- `PlanForm.tsx` — name, description, checkbox group over `MODULE_KEYS`, price/currency, status. No band/seat-ceiling field on this form (that's per-chapter now, not per-plan).
- `/api/plans` + `/api/plans/[planId]` — same session+role-check shape as `/api/chapters`.
- Deactivate, never hard-delete (`Chapter.planId` uses `onDelete: SetNull`). The grandfathered plan's fields are read-only in this UI.
- Seed exactly the 3 tiers above at migration time; Sasha edits them afterward through this screen.

## Existing manual `/admin/chapters` flow

> **Corrected 2026-07-04** (gap resolution): the original default below ("grandfathered, everything unlocked, unlimited seats") contradicted §7.4's per-module model and is superseded.

Zero UI changes to `ChapterForm.tsx`. `src/app/api/chapters/route.ts`'s creation transaction (`:108-132`) is refactored into a small shared `provisionChapter()` helper (reused by the new self-service API). **New default**: manually-created chapters start at zero purchased modules and a real finite `seatCeiling` (Sasha picks a band, same list the self-serve wizard uses) — the same starting rule as every chapter, self-serve or not. Kronos remains the one specific, named exception (`seatCeiling: null`, all modules), not because it was manually created but because it's Kronos.

**Unlike self-serve signup, manual creation still activates the `User` login immediately** — no payment gate — since it's Sasha's own direct, trusted action rather than the unsupervised public flow. If she wants to comp a specific chapter with free modules (a friend's chapter, a beta tester), `ChapterForm.tsx` gains an explicit "Grant free access" toggle (SUPER_ADMIN-only) that sets `seatCeiling: null` and seeds a full-catalog `ChapterModuleSubscription` set, mirroring Kronos's own grandfathering — a deliberate, visible choice each time, never a silent default.

## Sequencing

1. **Schema** — `Plan`, `Chapter.planId`/`seatCeiling`/`subscriptionStatus`, migration with grandfathering seed+backfill.
2. **Entitlement + seat-limit helpers, nav/session gating** — `src/lib/entitlements.ts`, session/JWT plumbing, `Sidebar.tsx` filter, client route-guard split, member-add/import enforcement. Flips `layouts`/`ppt-builder` from `superAdminOnly` to `requiredModule`.
3. **Admin Plan CRUD** — `/admin/plans`, `/api/plans/*`, seed Basic/Standard/Enterprise.
4. **Shared provisioning helper** — extract `provisionChapter()`, wire existing `/api/chapters` through it with grandfathered-plan default (regression-check: existing chapter creation behaves identically).
5. **Public flow** — `/welcome`, `/signup`, `/pricing`, `/api/public/plans`, `/api/public/signup/checkout`, `member-bands.ts`, `auth.config.ts` publicRoutes update.
6. **Forgot/Reset password** — `/forgot-password`, `/reset-password` pages, both API routes, `sendPasswordResetEmail()`. Independent of steps 1-5; can run in parallel.
7. **API-level module enforcement** — `requireModuleAccess()` calls across gated route families (can trail slightly behind 5, but must land before this is called done).

Steps 2–4 can run in parallel once step 1 lands; step 5 depends on 1, 3, 4; step 6 is fully independent and can run any time after step 1's migration exists; step 7 should land in the same push as step 5 — hiding a nav item without a server-side check is not real entitlement enforcement.

## Amendments (2026-07-03, from `ui-ux-pro-max` audit)

A UX audit of this plan's full flow, done while brainstorming the follow-up "Getting Started" plan, surfaced fixes that belong here rather than in that separate doc. Fold these into step 5 (public flow) and step 7 (enforcement) above before/while implementing — not a separate phase:

1. **"Purchase" needs explicit "no payment required" messaging** on the tier cards/button (`/pricing`). Without it, a real visitor expecting a payment form and getting none will likely think something's broken rather than realize it's intentional.
2. **Move the duplicate-email check earlier.** Today it only fires in the final `POST /api/public/signup/checkout` call — someone can complete all 3 `/signup` steps, pick a tier on `/pricing`, and set a password before learning their email is already registered. Add an async availability check on blur at `/signup` Step 2, not just the final submit.
3. **Back navigation.** Nothing in the original design lets a visitor go from `/signup` Step 3 back to Step 2, or from `/pricing` back to `/signup` — the `sessionStorage` hand-off is one-directional only. Add explicit back controls.
4. **Reconsider hidden-vs-locked nav items.** The entitlement design (§ Entitlement enforcement above) fully *hides* nav items outside a chapter's plan. Per UX best practice ("when a nav destination is unavailable, explain why instead of silently hiding it"), consider a grayed-out "Upgrade to unlock" treatment instead for Standard/Enterprise-only modules on a Basic-tier chapter — full hiding gives no rediscovery path for something they saw on the pricing page. Flagged for a decision before/during step 2 (entitlement + nav gating) implementation, not silently kept as pure hide.
5. **Upgrade-message wording for the member-limit-exceeded error** must not imply a self-service upgrade path that doesn't exist yet (no real billing in this plan) — word it as "contact support to increase your limit," not "upgrade your plan" with a dead-end/no-op link.
6. **Minor, fold into step 5's UI work**: password show/hide toggle + live "passwords match" feedback on `/pricing`; a loading/disabled state on "Purchase" while the provisioning transaction runs (guards against a double-click race); an "Already have an account? Log in" link on `/welcome`; explicit dark-mode verification for the three new public pages (`/welcome`, `/signup`, `/pricing`) since they're new surfaces outside the existing themed app shell and could easily ship light-mode-only by oversight.

## Pre-commit gate (every MR)

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

## Verification

- `npx prisma migrate dev` — confirm Kronos's chapter row gets the grandfathered plan + `seatCeiling: null` post-migration (no regression).
- Manual click-through: `/welcome` → Get Started → pick a band → fill chapter name/email → meeting day → `/pricing` → pick "Basic" → Purchase → success message → `/login` → log in → confirm only Basic's pages show in the sidebar, and that navigating directly to a Standard/Enterprise-only URL redirects away.
- Confirm a hand-crafted `fetch()` to a locked module's API returns 403, not just that the nav item is hidden.
- Confirm adding members past the chosen band's cap (both single-add and CSV import) is blocked with a clear message; confirm Kronos (unlimited) is unaffected.
- Confirm Forgot Password end-to-end: request link → email arrives → reset with new password → log in with the new password → old password no longer works.
- Confirm existing `/admin/chapters` manual creation still works unchanged and lands on the grandfathered plan with unlimited members.
- Standard pre-commit gate above.

## Post-merge cleanup

- Update `docs/plans/2026-07-03-enterprise-multi-chapter-platform.md` §7.1 with this plan's outcome once shipped (mark Shipped with date).
- Resolve `docs/plans/2026-07-02-chapter-onboarding-questionnaire.md`'s Open Decision #1 — this plan builds a real `Plan`/license model, so that table should be updated to point here instead of staying "unresolved."
- Update `MEMORY.md` / project memory: Kronos now supports public self-service chapter signup with plan-based module entitlements; Leadership-Team role-based logins are a known, explicitly deferred next feature.
- Move this file to `docs/plans/archive/2026-07/` once merged and verified in prod, per house convention.
