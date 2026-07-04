# Kronos Enterprise Multi-Chapter Platform — Master Plan

> **Plan date**: 2026-07-03
> **Status**: **Living roadmap document** — not a single-shot execution plan. This deviates from [PLAN_STYLE_GUIDE.md](PLAN_STYLE_GUIDE.md) on purpose: that guide is for a *fully-specified, ready-to-execute* plan (locked decisions, lettered MRs, TDD task order). This doc instead holds the **standing architecture decisions** for the "any chapter" enterprise direction, plus a **Feature Log** that grows one entry at a time as features are supplied. When a logged feature is ready to build, it gets promoted into its own PLAN_STYLE_GUIDE-conformant execution plan (own file, own MRs) before a subagent touches code.
> **Scope**: Turn Kronos from a single-chapter tool (built for the Kronos chapter specifically) into a platform any BNI chapter can run on — while keeping Kronos itself as the first, fully-working tenant throughout.
> **Related plan**: [2026-07-02-chapter-onboarding-questionnaire.md](2026-07-02-chapter-onboarding-questionnaire.md) — in-flight, first-login setup wizard for newly created chapters. Read it before building anything onboarding-adjacent; its two open decisions (License model, seating auto-config) are carried forward below because they're directly relevant to this plan's direction.

---

## How this document works

1. **§1–6 below are the foundation** — architecture, design system, RBAC, and theming decisions that apply to *every* feature that gets added later. Settled once, referenced everywhere, not re-litigated per feature.
2. **§7 Feature Log** is where the actual page/component/UX work lives. You hand me a feature; I append a section under §7 following the **Feature Entry Template**; we iterate on that section together; when it's locked, status flips to "Ready to build" and it either gets executed inline or promoted to its own dated plan file for a subagent to pick up.
3. Nothing in §7 is speculative — I will not invent features you haven't asked for. §1–6 exist so that when a feature *does* land, I'm not re-deriving "what theme system do we use" or "what's a Chapter vs a User" from scratch every time.

---

## 1. Current state (as of 2026-07-03)

More multi-tenant scaffolding already exists than a fresh "make it enterprise" ask usually implies — this is a genericization + hardening effort, not a rebuild.

**Already in place:**
- `Chapter` model (`prisma/schema.prisma`) — `id, name, slug, timezone, meetingDay, currency, membershipFee, slipCutoffDayOffset/TimeOfDay, publicToken, settings (Json)`.
- Every domain model is chapter-scoped via `chapterId` FK + cascade delete (members, scores, imports, BNI-fetch jobs, roles, slides, seating, audio, theme, designations — see full list in research notes).
- Two-tier RBAC already: `User.role` = `SUPER_ADMIN | CHAPTER_ADMIN`, session (NextAuth 5, JWT) carries `role` + `chapterId`. `/admin/*` gated to `SUPER_ADMIN` only via `authorized()` callback.
- Per-chapter branding already exists: `ChapterTheme` model (logo, header/footer bands, colors, gradient, fonts) — used for PPT decks, one row per chapter. Separate concern from app-wide dark/light mode.
- App-wide dark/light theme system is built and documented: `docs/architecture/theme-system.md`, CSS-variable tokens in `src/app/globals.css`, `getCssVar()` / `getChartColors()` in `src/lib/constants/colors.ts`, `ThemeToggle` + `PublicThemeToggle`.
- Component layer: shadcn/ui ("new-york" style) + Radix primitives + Tailwind CSS v4, organized under `src/components/{ui,forms,dashboard,ppt,seating,slide-manager,bni-automation,charts,layout,members,scorecard,audio}`.
- `admin/chapters`, `admin/users`, `admin/global-settings`, `admin/analytics` already exist as SUPER_ADMIN surfaces — i.e. there's already a cross-tenant console, it just needs enterprise-grade depth.

**Concrete gaps blocking true multi-chapter use** (candidates for an early Feature Log entry — see §7.0):
- `PUBLIC_CHAPTER_SLUGS` (`src/lib/public-chapter-slugs.ts`) is a **hardcoded `Set(["kronos"])`** — every new chapter's public pages are broken until someone manually edits this file and redeploys. Edge middleware can't query Prisma directly, so this needs a real fix (KV/edge-readable cache, or move the check off Edge), not a one-line patch.
- `docker-compose.yml` Traefik rule assumes one hostname (`kronos.letsdoitsmartly.com`), env-overridable but not multi-hostname-aware.
- `src/lib/email.ts` hardcodes `SMTP_FROM` fallback and `<h1>BNI Kronos</h1>` in email HTML — every chapter's transactional email currently says "Kronos."
- No `License`/subscription model above `Chapter` — flagged as **Open Decision #1** in the onboarding plan. This plan's "any chapter" framing is a point in favor of eventually building the real model (Option B) rather than staying with a plain `maxMembers` field — but per that plan, **do not build it until asked**; the decision is explicitly deferred.
- CLAUDE.md's own framing ("BNI chapter management tool for the Kronos chapter") — doc-only, but worth a pass once the platform direction is real, so future agent sessions don't inherit the wrong mental model.

---

## 2. Vision

Kronos becomes a platform where:
- **Any BNI chapter** can be onboarded (by a SUPER_ADMIN) and run its full weekly-meeting workflow — scoring, seating, PPT decks, member profiles, BNI Connect sync — without code changes or manual config edits per chapter.
- **Kronos chapter remains tenant #1** throughout — nothing in this plan degrades what Sasha/Kronos already has; genericization must be backward-compatible (schema-additive, existing chapter behavior unchanged), matching the standing convention already used for the onboarding plan.
- The app **feels enterprise-grade** to a chapter admin logging in for the first time: consistent design system, sensible permissions, real reporting, not "a tool built for one customer that happens to work for you too."

## 3. Architecture direction

- **Shared DB, multi-tenant via `chapterId`** — not per-tenant deployments. This is what the schema already does; no reason to move to schema-per-tenant or DB-per-tenant given single-VM/single-Postgres deployment model (`docs/DEPLOYMENT.md`). Revisit only if a real scaling or data-isolation requirement shows up (e.g. a chapter demanding physical data separation) — not a default assumption.
- **RBAC stays two-tier (`SUPER_ADMIN` / `CHAPTER_ADMIN`) unless a specific feature needs more.** Don't pre-build a granular permissions matrix (per-LT-role permissions, read-only viewer roles, etc.) speculatively — that's exactly the kind of thing that should arrive as a Feature Log entry with a real use case behind it, not get bootstrapped here.
- **Licensing/billing model stays undecided** (Open Decision #1, carried from the onboarding plan). Not building it now. If/when a feature needs it (e.g. a real "sell a license to a new chapter" flow), resolve it then via AskUserQuestion, don't assume.

## 4. Design system & component library

- **Single source of truth: the existing shadcn/ui + Tailwind v4 + Radix stack** (`src/components/ui`). Enterprise-level here means *consistency and completeness*, not a new stack. Audit for gaps (missing states: loading/empty/error patterns, consistent form validation UX, consistent table/list patterns) as features touch each area — not as one giant up-front redesign.
- **App chrome (nav, dashboard, forms, tables, dialogs) uses the app-wide dark/light theme tokens** (`globals.css` CSS variables), the same system already documented in `docs/architecture/theme-system.md`. This is what "use the app's own colors accordingly in light/dark mode" means in practice — new UI must consume `getCssVar()` / the existing token set, not hardcode colors or bleed a chapter's `ChapterTheme` branding (logo/colors used for PPT decks) into the product UI. Those are deliberately separate systems: **`ChapterTheme` = chapter's brand identity in exported artifacts (PPT/public pages)**, **app theme tokens = the product's own light/dark UI**. Keep that boundary — don't let one leak into the other unless a feature explicitly asks for per-chapter UI branding (not currently in scope).
- Component/page work for each Feature Log entry should default to reusing existing patterns under `src/components/` before adding new primitives.

## 5. RBAC & permissions

- Baseline stays `SUPER_ADMIN` (cross-tenant, platform operator — i.e. Sasha/TechnoDoc) and `CHAPTER_ADMIN` (single chapter, full access within it).
- Enterprise-grade here means **hardening what exists**, not necessarily adding new roles: consistent server-side authorization checks on every mutation (not just middleware route gating), audit-worthy logging of admin actions (who changed what — see §6), and no client-only permission checks.
- If a specific feature needs a new role or scoped permission (e.g. a read-only LT member view), that's decided at that feature's Feature Log entry, with rationale, not pre-built here.

## 6. Analytics, reporting & audit trail

- `admin/analytics` already exists as a SUPER_ADMIN cross-chapter surface — treat as the anchor point for enterprise reporting work rather than a greenfield build. Depth (chapter health metrics, attendance/referral/TYFCB trends, exportable reports) gets defined per Feature Log entry.
- No audit-log model exists yet. If/when a feature needs "who changed X and when," that's a real schema addition (an `AuditLog`-style model) — flag it as its own Feature Log entry when it comes up rather than bolting it onto an unrelated feature.

---

## 7. Feature Log

Features arrive one at a time from the chapter owner/stakeholder. Each gets a numbered entry below using this template. Status values: **Proposed** (just captured) → **Planned** (design/UX settled, open questions resolved) → **Ready to build** (promoted to its own execution plan or being built directly) → **Shipped** (live in prod, dated).

### Feature Entry Template
```markdown
### 7.N — <Feature name>
**Status**: Proposed | Planned | Ready to build | Shipped (date)
**Why**: <the actual need, in the requester's words if possible>

**Pages**: <new/modified routes, under which route group>
**Components**: <new/reused components, referencing existing patterns from §4 where applicable>
**UX notes**: <flows, states — loading/empty/error, light+dark behavior>
**Data model**: <Prisma changes, chapter-scoping confirmed>
**RBAC impact**: <who can see/do what — default to existing SUPER_ADMIN/CHAPTER_ADMIN split unless justified otherwise>
**Open questions**: <anything needing AskUserQuestion before this can move to "Ready to build">
```

---

### 7.0 — Multi-chapter genericization cleanup
**Status**: Proposed
**Why**: Structural prerequisite for "any chapter" — without this, a second real chapter's public pages/emails break even though the data model already supports it. Surfaced during codebase research for this plan (§1), not yet requested as a standalone feature — confirm before promoting to "Planned."

**Pages**: N/A (infra/config, not a new page)
**Components**: N/A
**UX notes**: N/A
**Data model**: Possibly none — depends on chosen fix for `PUBLIC_CHAPTER_SLUGS` (e.g. Edge-readable KV/cache vs moving the check server-side).
**RBAC impact**: None.
**Open questions**:
- Replace `PUBLIC_CHAPTER_SLUGS` hardcoded `Set` with what — a periodically-synced Edge KV, or restructure so the slug check happens in a Node (non-Edge) runtime?
- Multi-hostname strategy for Traefik/docker-compose: one shared hostname with path-based chapter routing (already partly there via `/:slug` rewrite) vs per-chapter subdomains?
- Should this ship as its own small MR ahead of any user-visible feature, or bundled with the first real multi-chapter feature?

### 7.1 — Public self-service signup + plan-based module entitlements
**Status**: Planned — full plan written; superseded/corrected multiple times by §7.4 and the 2026-07-04 gap-resolution pass (this entry reflects the current, final understanding — see the full plan's "Corrected flow" section for the historical record of what changed).
**Why**: Let a visitor pick a member-count band, buy the modules they want, and get a working chapter account without a SUPER_ADMIN manually provisioning it via `/admin/chapters`. Real payment is genuinely required — this is real billing, not a stub — and now gates login itself, not just module access.

**Full plan**: [2026-07-03-self-service-signup-and-plan-entitlements.md](2026-07-03-self-service-signup-and-plan-entitlements.md)

**Pages**: `/welcome` (landing) → `/pricing` (public, browse the module catalog and pricing) → purchase → account activates → `/login`. `/signup` collects chapter name/admin email/meeting day/member band (picked from the finite band ladder, no open-ended "unlimited" option) and admin credentials, but does **not** grant a working login by itself. `/forgot-password`, `/reset-password` unchanged. No `/admin/plans` — the `Plan`/tier model is superseded by §7.4's per-module `Module` catalog, seeded via migration with a lightweight self-service edit surface (not a full separate admin page — pricing changes rarely enough that a dedicated CRUD page isn't worth building).
**Components**: `SignupWizard`, module picker/checkout on the new Billing page (§7.4 §7) — `SignupCheckoutForm`/`PlanForm` no longer apply.
**UX notes**: Purchase requires a real charge before the account's login activates — the `Chapter`/`User` are created at signup time (so a `chapterId` exists for the webhook to attach a purchase to) but the `User` stays inactive until the first payment confirms. Manually-created chapters (`/admin/chapters`) are the one path that skips this gate — Sasha's direct creation activates immediately, same as today, since it's a trusted action rather than the unsupervised public flow. Nothing existing is deleted or modified in a way that changes current behavior.
**Data model**: `Module`/`ChapterModuleSubscription`/`SubscriptionPayment` (§7.4) replace the `Plan` model entirely. `Chapter.seatCeiling` comes from the finite band ladder (30-40 through 150-200, no null/unlimited option for self-serve). Kronos remains the one named, grandfathered exception — not because of how it was created, but specifically because it's Kronos.
**RBAC impact**: None to the SUPER_ADMIN/CHAPTER_ADMIN split itself — self-serve accounts are normal `CHAPTER_ADMIN` users, just inactive until paid. Adds the module-level entitlement layer (nav + session + API enforcement) on top, per §7.4 §6.
**Open questions**: Per-band pricing and Currency/Timezone collection in the wizard remain deferred pending Sasha's input. Admin-editable member bands is resolved (finite ladder, decided). What happens to a chapter that abandons signup before paying (does the inactive account/data get cleaned up, or sit indefinitely?) is a new open item from this correction, not yet decided.

### 7.2 — Leadership Team role-based logins
**Status**: Planned — full plan written, ready for execution (promoted from Proposed 2026-07-03 after a dedicated brainstorming pass).
**Why**: A BNI chapter's Leadership Team (President, VP, Secretary/Treasurer, Visitor Host, Education Coordinator, Attendance Coordinator, Showrunner, other LT members) currently share one `CHAPTER_ADMIN` login. This lets an admin give each LT member their own scoped login instead.

**Full plan**: [2026-07-03-leadership-team-role-logins.md](2026-07-03-leadership-team-role-logins.md)

**Pages**: new `/roles` page (Add/Update/Delete), explicitly kept separate from the existing `/assignments` page.
**Components**: role-assignment form (member picker, `RoleDefinition` picker, email, phone) — new, built on existing UI primitives.
**UX notes**: system auto-generates the login password and emails it (never shown on-screen) — fixes the same "dev only, shown in response" shortcut already sitting in the existing `/admin/users` route, applied to both.
**Data model**: new `UserRole.LT_MEMBER` tier + `User.memberId` (links a login to a roster `Member`) + `Member.phone`. Reuses the existing `ChapterDesignation` role-assignment table rather than duplicating it.
**RBAC impact**: Real — moves from "one login per chapter" to "multiple scoped logins per chapter." **Scope boundary, explicit**: this plan builds the login + assignment mechanism only; a v1 `LT_MEMBER` login lands on a minimal personal page with no page/action-level permission differentiation yet. The originally-illustrative examples (VP approves Profile Reviews, Visitor Host finalizes Seating) were never confirmed as requirements — a real per-role permission matrix is deliberately deferred as its own future plan, once this ships and real usage shows what's actually needed.
**Open questions**: none blocking — the permission-matrix follow-up is the only known next step, and it's intentionally out of this plan's scope rather than an open question within it.

### 7.3 — Getting Started post-signup experience
**Status**: Planned — full plan written, ready for execution.
**Why**: A freshly self-served chapter (§7.1) has zero members, zero scoring rules, and no LT role assignments — today's post-login landing page (Traffic Lights) would be empty and non-functional for a brand-new chapter.

**Full plan**: [2026-07-03-getting-started-post-signup-experience.md](2026-07-03-getting-started-post-signup-experience.md)

**Pages**: no new routes — a dismissible checklist `Card` added to the existing Traffic Lights page, plus a new "Chapter Info" tab on the existing Settings page (extending an already-built-but-unwired `ChapterInfoTab.tsx` component).
**Components**: Getting Started checklist card; editable Chapter Info tab — both new, both reuse existing `Card`/tab patterns.
**UX notes**: checklist items auto-detect completion from real data (member count, `chapterInfoConfirmedAt`, `ChapterDesignation` count) — no manual checkboxes. Dismiss state is `localStorage`-based (per-browser), matching an existing precedent (`usePeriodTransition`) rather than adding new server-side state for a one-time nudge.
**Data model**: new `Chapter.chapterInfoConfirmedAt`; new `seedDefaultScoringRules()` cloning Kronos's own rule set onto every new chapter (self-serve and manually-created alike).
**RBAC impact**: None.
**Open questions**: None blocking — fully specified.

### 7.4 — Real per-module subscription billing
**Status**: Planning complete for the core model; several items explicitly flagged as open (see the full plan's §9) — resolve before implementation.
**Why**: Following up on §7.1's brainstorm, the pricing model changed from 3 stacked tiers with a stubbed no-payment checkout to real, à la carte, per-module billing — confirmed explicitly by the user, reversing the earlier "defer real payment" decision.

**Full plan**: [2026-07-03-real-module-subscription-billing.md](2026-07-03-real-module-subscription-billing.md) — **supersedes** §7.1's `Plan` model, tier structure, and stubbed checkout (§7.1's landing page, signup wizard, member-band mechanism, and entitlement-enforcement layers all remain valid; only the pricing/checkout/"which modules does this chapter have" data source changes).

**Pages**: `/signup` now provisions the account only (no module/payment step); `/pricing` becomes a public informational-only catalog page (no checkout); new in-app **Billing page** (dashboard, always-visible nav item, exempt from entitlement gating) is where all real purchasing happens — first module and every subsequent one, same surface.
**Components**: module picker/checkout on the Billing page; a global warning banner (member-band overflow / renewal-failure) shown on every dashboard page — all new.
**UX notes**: signup and payment are fully decoupled — signup provisions `Chapter` + `CHAPTER_ADMIN` immediately with zero purchased modules (like §7.1's original stub), payment happens later from the dashboard. Member-band overflow gets a fixed +2-member grace buffer, then a sticky global-banner warning with a 2-day grace window before any enforcement (post-grace enforcement itself is still an open question). Band upgrades charge only the prorated delta between old/new band ceilings, reusing the existing mid-cycle-addition formula.
**Data model**: new `Module`, `ChapterModuleSubscription`, `SubscriptionPayment` models; `Chapter.subscriptionRenewalDate`, `seatOverflowWarningStartedAt`, `renewalPaymentFailedAt`. Each chapter's active modules share one renewal date; mid-cycle module additions (and band-upgrade deltas) are prorated to catch up to it rather than starting their own clock.
**RBAC impact**: None beyond §7.1's existing entitlement layers, which are reused as-is (only their data source changes). The new Billing page is deliberately exempt from module-entitlement gating so a zero-module chapter can still reach it.
**Open questions**: payment gateway confirmation, what enforcement (if any) kicks in after the 2-day grace window lapses for either member-band overflow or renewal failure (explicitly deferred by the user), proration month-rounding rule, GST/tax handling, and voluntary cancellation flow — all itemized in the full plan's §9, none silently assumed.

**Gap fix (2026-07-03)**: decoupling signup from purchase meant a fresh chapter could own zero modules, leaving it no accessible landing page (Traffic Lights was gated, and both §7.2's `/roles` and §7.3's checklist live behind/alongside it). Resolved by reclassifying `traffic-lights`, `evolution`, and `/roles` as free `CORE_MODULES` in §7.1's catalog — every chapter has a working home page and can manage LT logins from day one; only the deeper tools (scoring, seating, PPT, etc.) require a purchase.

---

## 8. Open items carried forward (not resolved by this plan)

| Item | Source | Status |
|---|---|---|
| License vs plain `maxMembers` field | [2026-07-02 onboarding plan](2026-07-02-chapter-onboarding-questionnaire.md) Open Decision #1 | **Resolved by §7.4** (originally §7.1, since superseded) — a real per-module subscription model was built. Update the onboarding plan's Open Decisions table to point here once 7.4 ships. |
| Seating auto-config from chapter size | Same plan, Open Decision #2 | Unresolved — unrelated to this plan's scope, carried forward for awareness only. |
| `PUBLIC_CHAPTER_SLUGS` hardcoding | This plan, §1 / §7.0 | Unresolved — needs a decision before any second chapter goes fully public. |
| Real billing open items (gateway, failure handling, proration rounding, GST, cancellation) | §7.4 | Unresolved — see the full plan's §9 table. |

## 9. Post-merge / housekeeping

- As Feature Log entries ship, mark them `Shipped (YYYY-MM-DD)` in place rather than deleting — this doc is the historical record of the platform direction, not just a backlog.
- Once this doc has enough shipped entries that it gets unwieldy, split shipped ones into `docs/decisions/` per the existing convention (see CLAUDE.md's Decisions section) and keep this file focused on Proposed/Planned/Ready-to-build.
- Update `MEMORY.md` once §7.0's genericization questions are resolved, so future sessions know Kronos-the-app is explicitly multi-chapter-oriented now, not single-chapter.
