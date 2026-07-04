# Kronos Enterprise Multi-Chapter Platform Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Predecessor**: No prior code for any of this exists. Everything below is planning-only today; this plan is the first execution artifact.
> **Plan date**: 2026-07-04
> **Scope**: 11 lettered MRs (MR-A…MR-K) turning Kronos from a single-chapter tool into a self-serve, multi-chapter, real-billing platform. Four source features consolidated into one buildable sequence: public self-service signup + module entitlements, real per-module subscription billing, Leadership Team role-based logins, and the post-signup Getting Started experience.
> **Source docs** (read for full rationale/history — this plan pulls the concrete, current, final details forward; where this plan and a source doc disagree, THIS PLAN WINS — it reflects every correction made through 2026-07-04):
> - `docs/plans/2026-07-03-self-service-signup-and-plan-entitlements.md`
> - `docs/plans/2026-07-03-leadership-team-role-logins.md`
> - `docs/plans/2026-07-03-getting-started-post-signup-experience.md`
> - `docs/plans/2026-07-03-real-module-subscription-billing.md`
> - `docs/plans/2026-07-03-enterprise-multi-chapter-platform.md` (master roadmap)

**Goal**: Ship a working, self-serve, module-based subscription platform on top of Kronos — a visitor can discover the product, pay for the modules they want, log in, connect their chapter's BNI Connect account, and run their chapter — while Kronos itself keeps working exactly as it does today.

**Architecture**: Next.js 16 App Router + Prisma 5/Postgres, schema-additive throughout. Four new/changed subsystems share one Prisma migration: (1) a per-module `Module`/`ChapterModuleSubscription`/`SubscriptionPayment` billing model gating access via the existing 4-layer entitlement pattern; (2) a new `LT_MEMBER` login tier scoped to one roster `Member`; (3) a payment-gated signup flow (account exists, login inactive until paid); (4) a self-serve onboarding checklist. No `Plan`/tier model is built at all — that design was superseded before any code existed, so this plan goes straight to the per-module model.

**Tech Stack**: Next.js 16, React 19, Prisma 5 (Postgres), NextAuth 5 (Credentials, JWT sessions), Tailwind v4 + shadcn/ui, nodemailer, a payment gateway (Razorpay proposed — **not yet confirmed, see Open Items #1; build the gateway-integration MR behind a swappable interface**).

## Global Constraints

- Schema-additive only — no DROP, no RENAME on existing columns/tables. Every migration carries explicit DOWN SQL in a comment block.
- Pin all dependency versions (no `^`/`~`); use `npm ci`.
- Exact-match names only — no fuzzy matching anywhere in this plan's scope.
- `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build` must pass before every commit that isn't a pure baseline capture.
- Nothing existing is deleted or modified in a way that changes current behavior for Kronos or any manually-created chapter, except where a task explicitly says so (e.g. MR-K's `/admin/chapters` default change).
- No `--no-verify`, no skipped hooks, no skipped tests.

---

## ⛔ Hard Rules (read first — every MR follows them)

1. **Verify before acting.** If a file, line number, or existing behavior this plan describes doesn't match reality, STOP and re-read the actual file before writing code. The plan is a contract; reality is the source of truth.
2. **Baseline before code change.** Commit-1 of every MR is a baseline capture (schema dump / route list / screenshot — see each MR's Pre-flight), not code.
3. **Schema-additive only.** No DROP, no RENAME, ever. Add columns/tables/enum values only.
4. **Reversible migrations.** Every Prisma migration carries UP + explicit DOWN SQL in a comment block.
5. **No hard seat-cap block, anywhere.** Member creation (via the BNI-fetch scraper, or the existing single Add Member form) is never blocked by `seatCeiling`. This reverses an earlier draft design — do not implement `assertSeatAvailable()` as a throwing guard. The overflow warning banner (MR-G) is the only enforcement mechanism.
6. **Payment gates login, not just modules.** A self-serve `Chapter`/`User` is created immediately at signup but the `User` is `INACTIVE` until a module purchase is confirmed. Manually-created chapters (`/admin/chapters`) are exempt from this gate.
7. **CORE_MODULES are never gated.** `settings`, `members`, `traffic-lights`, `evolution`, and `roles` are free for every chapter regardless of purchases. Only `scoring-system`, `profile-reviews`, `assignments`, `seating`, `slide-manager`, `layouts`, `ppt-builder` are real, paid, gateable `Module` rows.
8. **One MR = one branch = one worktree = one concern.** Don't bundle unrelated cleanups.
9. **Two named gaps stay unresolved by design — do not silently build a fix.** LT_MEMBER's actual page/nav/route isolation (MR-H) and the Getting Started checklist's member-add/role-assign copy (MR-I) both have known-correct answers documented below, but neither was approved for implementation as of this plan's writing — MR-H and MR-I explicitly stub the safe/minimal version and flag the unapproved piece; do not silently ship the fuller design without calling it out in the MR's report.
10. **One final report at end of each MR.** No mid-MR pauses for approval on anything covered in Decisions Locked.

## Decisions Locked

| Topic | Decision | Reason / provenance |
|---|---|---|
| Tier model | **No `Plan` model is built at all.** Go straight to per-module `Module`/`ChapterModuleSubscription`. | Plan/tier design was superseded before any code existed (2026-07-03 brainstorm reversal) — building then ripping it out wastes an MR. |
| Signup → payment order | `Chapter` + `CHAPTER_ADMIN` `User` created immediately at `/signup` submit; `User.status = INACTIVE` until first module purchase confirms via webhook; only then does `/login` work. | Confirmed 2026-07-04: "they need to pay first! and after that only they can able to login!" — reverses an earlier same-day decoupling decision. |
| Manual chapter creation | `/admin/chapters` chapters default to zero purchased modules + a real finite `seatCeiling` (same as self-serve), but the `User` login activates immediately (no payment gate) since it's Sasha's trusted action. An explicit "Grant free access" toggle lets her comp a specific chapter (`seatCeiling: null` + full module catalog). | Resolved 2026-07-04 gap #3 — fixes a direct contradiction between the original grandfathered-default design and the later per-module model. |
| Member-count bands | Finite ladder only: 30-40, 40-50, 50-60, 60-70, 70-80, 80-90, 90-100, 100-110, 110-120, 120-130, 130-140, 140-150, 150-200. **No open-ended/"unlimited" option for self-serve** — `seatCeiling: null` is reserved for explicit grandfathering only. | Resolved 2026-07-04 gap #6 — an open-ended band produced `seatCeiling: null`, breaking the pricing formula (`price × null`). |
| Member creation / seat limits | Never blocked. Members enter via the BNI-fetch scraper (background job, the only real path — confirmed against actual code, `src/lib/import/processor.ts` only imports activity reports for existing members, it does not create rosters) or the rarely-used manual Add Member form. Enforcement is the overflow warning banner only. | Resolved 2026-07-04 gap #1. |
| Seat-overflow grace buffer | Fixed `+2` members over `seatCeiling`, universal across every band. Crossing `seatCeiling + 2` sets `Chapter.seatOverflowWarningStartedAt`; a global dashboard banner appears with a 2-day informational window; nothing is blocked during it. | Confirmed 2026-07-03/04 across multiple rounds. |
| Band-upgrade pricing | Prorated **delta only**: `(newBand.upperBound − oldBand.upperBound) × pricePerMemberPerTenure`, summed across active modules, prorated to the remaining time until `Chapter.subscriptionRenewalDate`. Same formula as mid-cycle module addition. | Confirmed 2026-07-03: "pay for the 10 members only, not the entire band... payment is only for the remaining days." |
| Renewal-payment failure | Same 2-day-grace-then-warn pattern as seat overflow, via `Chapter.renewalPaymentFailedAt` + the same global banner. | Confirmed 2026-07-03, consolidates what was previously two separate open items. |
| Post-grace enforcement | **Explicitly deferred by the user — not decided.** Neither seat-overflow nor renewal-failure gets any enforcement beyond the banner until this is answered. MR-G ships the banner only; do not add blocking logic. | Open Items #2. |
| CORE_MODULES | `settings`, `members`, `traffic-lights`, `evolution`, `roles` are free/always-on. All other modules (`scoring-system`, `profile-reviews`, `assignments`, `seating`, `slide-manager`, `layouts`, `ppt-builder`) are real, paid, gateable `Module` rows, seeded via migration with real starting names/prices. | Resolved 2026-07-03/04 — fixes the "zero-module chapter has no landing page" contradiction. |
| Module catalog admin | Seeded via migration (7 real rows). No dedicated `/admin/modules` CRUD page — a lightweight editable table on an existing SUPER_ADMIN surface (`/admin/global-settings` or similar) instead. | Resolved 2026-07-04 gap #2 — pricing changes rarely, full CRUD page not worth building. |
| LT_MEMBER page isolation | **Recommended but not approved**: a fully separate minimal route/layout for LT_MEMBER sessions (no shared Sidebar), rather than sprinkling role checks into the existing dashboard shell. MR-H ships the minimal safe stub (see MR-H Goal) and flags the full design as pending approval — do not silently build the full isolation without flagging it in the MR report. | Open Items #7 / Hard Rule #9. |
| Getting Started checklist copy | **Known-wrong, left as-is on purpose.** Item 1 should say "Connect your BNI Connect account" (not "Add your members" — members never get added manually) and item 3 should link to `/roles` (not the gated `/assignments`). User said leave as-is for now — MR-I ships the checklist with today's (known-incorrect) copy; do not silently fix it. | Open Items #8 / Hard Rule #9. |
| Payment gateway | Razorpay proposed, **never explicitly re-confirmed**. Build MR-E's gateway integration behind a small interface (`src/lib/payments/gateway.ts`) so the concrete SDK is swappable without touching call sites. | Open Items #1. |

## Context

Kronos is a single-chapter (production: the "Kronos" chapter, Ahmedabad) BNI meeting-management tool: scoring, seating, PPT decks, member profiles, BNI Connect sync via a scraper worker. `Chapter`, `User` (`SUPER_ADMIN`/`CHAPTER_ADMIN`), and `Member` models already exist and are already chapter-scoped via `chapterId` FKs. This plan adds: a public self-serve signup funnel with real per-module billing; a third login tier (`LT_MEMBER`) for Leadership Team members; and a post-signup onboarding experience — turning Kronos into a platform any BNI chapter can run on, while Kronos itself is grandfathered to see zero behavior change.

## What already exists (reuse, don't rebuild)

- `hashPassword()`, `verifyPassword()`, `generateResetToken()`, `isTokenExpired()`, `generateRandomPassword(length=12)` — all in `src/lib/auth-utils.ts`, already exported.
- `sendOtpEmail()` in `src/lib/email.ts` — the nodemailer/SMTP pattern every new email function in this plan mirrors.
- `seedDefaultRoles()`, `seedDefaultSlides()` in `src/lib/seedRoleDefaults.ts` — the exact pattern `seedDefaultScoringRules()` (MR-I) follows.
- `slugify()` + collision-suffix pattern in `src/app/api/chapters/route.ts:96-106`.
- `ChapterDesignation` model (Member ↔ RoleDefinition join table) — reused, not duplicated, by MR-H's `/roles` page.
- `Member.status` 3-way enum (`ACTIVE`/`INACTIVE`/`ON_LEAVE`) — filter explicitly wherever "active member count" matters; never a plain truthy check.
- `formatCurrency()` in `src/lib/utils.ts` — use for all price display; wrap every `Decimal` field in `Number(...)` before serializing (confirmed: `Decimal` does not survive `JSON.stringify` cleanly).
- `getEncryptionKey()` pattern in `src/lib/crypto/credentials.ts` — the house convention for validating security-sensitive secrets lazily at point of use; MR-E's gateway secrets follow this, not `email.ts`'s unvalidated style.
- `ChapterInfoTab.tsx` (`src/components/settings/`) — already exists as a **read-only** display card; MR-I makes it editable rather than building from scratch.
- BNI Connect credential connection UI (Settings → BNI Automation) — **already fully built and working in production** (confirmed via live screenshots). No work needed here; MR-I's checklist links to it.

---

## Regression Protection Protocol

1. **Per-MR baseline before any code**: `pg_dump --schema-only` of the current `prisma/schema.prisma`-derived schema, plus `npx prisma migrate status`, captured as commit-1 of every MR (`chore: baseline schema for MR-X`).
2. **Post-change verification before merge**: `npx prisma migrate diff` against baseline shows only additive changes; run the full existing test suite (`npm run test:unit`) and confirm zero regressions; manually click through the existing Kronos login → dashboard → one existing feature (e.g. Traffic Lights) to confirm no behavior change.
3. **Strict invariants**: schema-additive, reversible migrations, PUBLISHED/production Kronos data is read-only during planning-verification steps (never mutate the real Kronos chapter row except via the explicit grandfathering seed in MR-A).
4. **Per-MR rollback**: `git revert <merge-sha>` and the migration's DOWN SQL block, in that order.

## Required Skill Stack (every MR — non-negotiable)

```
superpowers:using-superpowers
superpowers:executing-plans
superpowers:using-git-worktrees
superpowers:subagent-driven-development
superpowers:dispatching-parallel-agents
superpowers:test-driven-development
superpowers:systematic-debugging
superpowers:verification-before-completion
superpowers:requesting-code-review
superpowers:finishing-a-development-branch
simplify
```
**Append for UI MRs (D, F, G, H, I, K):** `frontend-design:frontend-design` + `ui-ux-pro-max`.

| MR | Subagents | TDD count | Verify | UI design |
|---|---|---|---|---|
| A | 1 (schema) | 3 (migration smoke tests) | schema diff + Kronos regression | no |
| B | 2 (entitlements, session) | 6 | manual role-matrix click-through | no |
| C | 1 (public pages) | 4 | manual `/welcome→/signup` walk | yes |
| D | 1 (checkout+webhook) | 8 | sandbox gateway round-trip | no |
| E | 1 (Billing page) | 6 | manual purchase-more-modules | yes |
| F | 1 (renewal job) | 5 | manual cron-trigger + DB check | no |
| G | 1 (banner) | 5 | manual overflow simulation | yes |
| H | 1 (LT roles) | 7 | manual add/login/delete cycle | yes |
| I | 1 (checklist+chapter info) | 6 | manual new-chapter walk | yes |
| J | 1 (forgot/reset password) | 5 | manual reset round-trip | no |
| K | 1 (admin retrofits) | 4 | manual admin click-through | no |

---

## Pre-flight — DONE during planning (2026-07-04). Locked baseline below.

### Locked baseline
- `prisma/schema.prisma` has no `Plan`, `Module`, `ChapterModuleSubscription`, `SubscriptionPayment`, `seatCeiling`, `subscriptionRenewalDate`, `chapterInfoConfirmedAt` fields today — confirmed by reading the file during this planning session.
- `UserRole` enum today is exactly `SUPER_ADMIN | CHAPTER_ADMIN` — confirmed.
- `Member` has no relation to `User` today — confirmed, clean to add.
- `src/lib/import/processor.ts` confirmed (via grep + read during this planning session) to only import PALMS/SLIPS activity data for existing members — it does not create `Member` rows. `bni-fetch/submit/route.ts` confirmed to call `prisma.member.create()` directly when scraped data doesn't match an existing member by email — this is the real member-creation path.
- `src/app/api/internal/bni-fetch/submit/route.ts` and siblings use a static `WORKER_API_KEY` header compared via `===` — confirmed too weak for a real payment webhook (MR-D needs real HMAC verification).
- No webhook endpoint, no payment gateway SDK, no `crypto.createHmac`/`timingSafeEqual` usage exists anywhere in the codebase today — MR-D is genuinely new infrastructure, not a reuse.
- `docs/plans/2026-07-02-chapter-onboarding-questionnaire.md` Open Decision #1 (License model) is resolved by this plan's `Module` model.

### Drift gate at execution start
If more than 24 hours have elapsed since 2026-07-04, re-run: `grep -n "model Chapter\|model User\|model Member\|enum UserRole" prisma/schema.prisma` and confirm none of the fields/enum values this plan adds already exist (someone else may have started). Halt and report only on drift; otherwise proceed with zero further discovery.

---

## Sequencing

```
MR-A (schema, all models/fields/migration+seed)
  |
  +---> MR-B (entitlements + session/JWT + nav/route-guard + member bands)
  |        |
  |        +---> MR-C (public /welcome, /pricing, /signup — account created, inactive)
  |        |        |
  |        |        +---> MR-D (checkout + gateway + webhook — activates the account)
  |        |                 |
  |        |                 +---> MR-E (in-app Billing page — buy more, band upgrade)
  |        |                 |        |
  |        |                 |        +---> MR-F (renewal-check cron job)
  |        |                 |
  |        |                 +---> MR-G (overflow/renewal-failure warning banner)
  |        |
  |        +---> MR-H (LT_MEMBER + /roles page)          [independent of C/D/E/F/G]
  |        |
  |        +---> MR-I (Getting Started checklist + Chapter Info tab + scoring seed)  [independent of C/D/E/F/G/H]
  |
  +---> MR-J (forgot/reset password)                     [independent of everything except A]
  |
  +---> MR-K (/admin/chapters + /admin/users retrofits)   [independent of everything except A]
```

**Rationale**: MR-A is the one unavoidable serial dependency (every model this plan touches). MR-B is the second gate (session/entitlement plumbing everything else reads). After that, C→D→E→F and C→D→G are the only real chains (checkout must exist before billing/banner can be exercised); H, I, J, K are independent side-branches that can run in parallel with each other and with the C-D-E-F-G chain once B lands.

---

## MR-A — Schema: billing, LT_MEMBER, chapter fields, seed data

**Branch**: `feat/schema-enterprise-platform`
**Worktree**: `.worktrees/enterprise-mr-a/`
**Goal**: One atomic migration adding every model/field this plan needs, plus the Module-catalog seed and Kronos grandfathering. ONE atomic MR — a partial schema landing (e.g. `Module` without `ChapterModuleSubscription`) is a broken intermediate state.

### Pre-flight DB checks
```sql
-- Run against local dev DB before starting. ABORT if any of these return rows —
-- it means someone already started this work.
SELECT 1 FROM information_schema.tables WHERE table_name = 'Module';
SELECT 1 FROM information_schema.columns WHERE table_name = 'Chapter' AND column_name = 'seatCeiling';
SELECT 1 FROM pg_enum WHERE enumlabel = 'LT_MEMBER';
```

### Files
- NEW: `prisma/migrations/<timestamp>_enterprise_platform_schema/migration.sql` (generated by `npx prisma migrate dev --name enterprise_platform_schema`, then hand-edit to prepend the DOWN SQL comment block per house convention)
- MODIFY: `prisma/schema.prisma` — additions below
- NEW: `prisma/seed-modules.ts` (or extend the existing seed script if one exists — verify first) — seeds the 7 real `Module` rows + Kronos grandfathering
- Test: `tests/unit/schema/enterprise-migration.test.ts`

### Schema additions (exact)

```prisma
enum UserRole {
  SUPER_ADMIN
  CHAPTER_ADMIN
  LT_MEMBER   // NEW
}

enum SubscriptionStatus {
  ACTIVE
  EXPIRED
  CANCELLED
}

enum ModuleStatus {
  ACTIVE
  INACTIVE
}

model User {
  // ...existing fields unchanged...
  memberId String? @unique
  member   Member? @relation(fields: [memberId], references: [id], onDelete: Cascade)
}

model Member {
  // ...existing fields unchanged...
  phone String?
  user  User?
}

model Chapter {
  // ...existing fields unchanged...
  seatCeiling                  Int?                          // null = explicitly grandfathered only (Kronos, or manual grant); self-serve always gets a real number
  subscriptionRenewalDate      DateTime?                     // shared renewal date for all active module subscriptions; null until first purchase
  seatOverflowWarningStartedAt DateTime?                     // set when active member count first exceeds seatCeiling + 2; cleared only on a successful band-upgrade purchase
  renewalPaymentFailedAt       DateTime?                     // set when the renewal-check job's charge fails; cleared only on a successful renewal charge
  chapterInfoConfirmedAt       DateTime?                      // set the first time the self-service Chapter Info tab is saved, even with unchanged defaults
  moduleSubscriptions          ChapterModuleSubscription[]
}

model Module {
  id                      String       @id @default(uuid())
  key                     String       @unique   // "scoring-system" | "profile-reviews" | "assignments" | "seating" | "slide-manager" | "layouts" | "ppt-builder"
  name                    String
  description             String?
  pricePerMemberPerTenure Decimal      @default(0)   // rate for one 6-month tenure, per member
  currency                String       @default("INR")
  status                  ModuleStatus @default(ACTIVE)
  displayOrder            Int          @default(0)
  createdAt               DateTime     @default(now())
  updatedAt               DateTime     @updatedAt

  subscriptions ChapterModuleSubscription[]

  @@index([status])
}

model ChapterModuleSubscription {
  id                 String             @id @default(uuid())
  chapterId          String
  chapter            Chapter            @relation(fields: [chapterId], references: [id], onDelete: Cascade)
  moduleId           String
  module             Module             @relation(fields: [moduleId], references: [id])
  status             SubscriptionStatus @default(ACTIVE)
  currentPeriodStart DateTime
  currentPeriodEnd   DateTime           // always equals Chapter.subscriptionRenewalDate
  createdAt          DateTime           @default(now())
  updatedAt          DateTime           @updatedAt

  payments SubscriptionPayment[]

  @@unique([chapterId, moduleId])
  @@index([chapterId])
  @@index([currentPeriodEnd])
}

model SubscriptionPayment {
  id               String                    @id @default(uuid())
  subscriptionId   String
  subscription     ChapterModuleSubscription @relation(fields: [subscriptionId], references: [id], onDelete: Cascade)
  amount           Decimal
  currency         String
  proratedMonths   Int?                       // null = full 6-month tenure
  gatewayPaymentId String                     @unique   // see MR-D's note on multi-module single-charge payments — may be `${realGatewayId}:${moduleId}` to satisfy uniqueness when one charge covers several modules
  status           String                     // "SUCCESS" | "FAILED"
  paidAt           DateTime                   @default(now())

  @@index([subscriptionId])
}
```

**DOWN SQL comment block** (prepend to the generated migration file):
```sql
-- DOWN (manual rollback, not run by Prisma):
-- DROP TABLE "SubscriptionPayment";
-- DROP TABLE "ChapterModuleSubscription";
-- DROP TABLE "Module";
-- ALTER TABLE "Chapter" DROP COLUMN "seatCeiling", DROP COLUMN "subscriptionRenewalDate", DROP COLUMN "seatOverflowWarningStartedAt", DROP COLUMN "renewalPaymentFailedAt", DROP COLUMN "chapterInfoConfirmedAt";
-- ALTER TABLE "Member" DROP COLUMN "phone";
-- ALTER TABLE "User" DROP COLUMN "memberId";
-- DROP TYPE "ModuleStatus";
-- DROP TYPE "SubscriptionStatus";
-- ALTER TYPE "UserRole" ... (Postgres cannot drop an enum value in place; would require recreating the type — do not attempt in a hot rollback, restore from backup instead)
```

### Seed data (in `prisma/seed-modules.ts`, run once via `npx tsx prisma/seed-modules.ts` after migration)

```ts
const MODULES = [
  { key: "scoring-system", name: "Scoring & Attendance", pricePerMemberPerTenure: 10, displayOrder: 1 },
  { key: "profile-reviews", name: "Profile Reviews", pricePerMemberPerTenure: 8, displayOrder: 2 },
  { key: "assignments", name: "Meeting Operations", pricePerMemberPerTenure: 10, displayOrder: 3 },
  { key: "seating", name: "Seating Arrangement", pricePerMemberPerTenure: 8, displayOrder: 4 },
  { key: "slide-manager", name: "Slide Manager", pricePerMemberPerTenure: 6, displayOrder: 5 },
  { key: "layouts", name: "Layout Builder", pricePerMemberPerTenure: 12, displayOrder: 6 },
  { key: "ppt-builder", name: "Presentation Suite", pricePerMemberPerTenure: 15, displayOrder: 7 },
];
// NOTE: prices above are placeholders pending Sasha's actual pricing (Open Items — per-band/per-module
// pricing was never finalized). Ship with these, editable via MR-E's lightweight edit surface.

async function seedModulesAndGrandfatherKronos(prisma: PrismaClient) {
  for (const m of MODULES) {
    await prisma.module.upsert({ where: { key: m.key }, create: m, update: {} });
  }
  const kronos = await prisma.chapter.findFirst({ where: { slug: "kronos" } });
  if (!kronos) throw new Error("Kronos chapter not found — abort, do not seed a fresh empty grandfathering");
  await prisma.chapter.update({
    where: { id: kronos.id },
    data: { seatCeiling: null, subscriptionRenewalDate: new Date("2099-01-01") },
  });
  const allModules = await prisma.module.findMany();
  for (const m of allModules) {
    await prisma.chapterModuleSubscription.upsert({
      where: { chapterId_moduleId: { chapterId: kronos.id, moduleId: m.id } },
      create: {
        chapterId: kronos.id,
        moduleId: m.id,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date("2099-01-01"),
      },
      update: {},
    });
  }
}
```

### TDD-first task order
1. **Capture baseline** — `pg_dump --schema-only $DATABASE_URL > tests/fixtures/baseline/mr-a-pre.sql`; commit as commit-1 (`chore: baseline schema for MR-A`).
2. **Write failing test** `tests/unit/schema/enterprise-migration.test.ts`:
   ```ts
   import { PrismaClient } from "@prisma/client";
   const prisma = new PrismaClient();
   test("Module table exists with 7 seeded rows", async () => {
     const modules = await prisma.module.findMany();
     expect(modules).toHaveLength(7);
   });
   test("Kronos chapter is grandfathered with null seatCeiling", async () => {
     const kronos = await prisma.chapter.findFirst({ where: { slug: "kronos" } });
     expect(kronos?.seatCeiling).toBeNull();
   });
   test("Kronos has an active subscription for every module", async () => {
     const kronos = await prisma.chapter.findFirst({ where: { slug: "kronos" } });
     const subs = await prisma.chapterModuleSubscription.findMany({ where: { chapterId: kronos!.id, status: "ACTIVE" } });
     expect(subs).toHaveLength(7);
   });
   ```
   Run: `npm run test:unit -- enterprise-migration` → expect FAIL ("Cannot read properties of undefined (reading 'findMany')" or Prisma client type error — `Module` doesn't exist yet).
3. **Add schema, migrate**: apply the schema additions above, run `npx prisma migrate dev --name enterprise_platform_schema`, prepend DOWN SQL comment to the generated `.sql` file.
4. **Run seed script**: `npx tsx prisma/seed-modules.ts`.
5. **Run test** → expect PASS.
6. **Full suite**: `npm run test:unit` → expected: no regressions (every pre-existing test still passes unmodified).
7. **Pre-commit gate** + commit: `git add prisma/ tests/unit/schema/ && git commit -m "feat: add Module/ChapterModuleSubscription/SubscriptionPayment schema, LT_MEMBER role, Chapter billing fields, seed catalog + grandfather Kronos"`.

### Verification
1. `npx prisma migrate status` shows the new migration applied, no drift.
2. `SELECT COUNT(*) FROM "Module"` returns 7.
3. `SELECT "seatCeiling" FROM "Chapter" WHERE slug = 'kronos'` returns `NULL`.
4. Existing Kronos login → dashboard → Traffic Lights still renders with real data (manual click-through, zero behavior change).
5. `npm run build` succeeds.

### Rollback
`git revert <merge-sha>`; manually run the DOWN SQL block from the migration file against a restored backup (Postgres cannot cleanly drop an enum value in place — do not attempt a live enum-value removal).

---

## MR-B — Entitlement engine, session/JWT plumbing, member bands, nav/route-guards

**Branch**: `feat/entitlements-and-session`
**Worktree**: `.worktrees/enterprise-mr-b/`
**Goal**: The shared machinery every other MR reads from — module-key catalog, `hasModuleAccess()`, session `chapterModules` + `role` (now 3-way), Sidebar filtering, dashboard route-guard, finite member-band ladder. ONE atomic MR — session shape and nav filtering are tightly coupled and must land together.

### Files
- NEW: `src/constants/modules.ts`
- NEW: `src/constants/member-bands.ts`
- NEW: `src/lib/entitlements.ts`
- MODIFY: `src/lib/auth.ts` — `authorize()`/`jwt`/`session` callbacks gain `"LT_MEMBER"` to the role union, `chapterModules: string[] | null`
- MODIFY: `src/lib/auth.config.ts` — same role union extension
- MODIFY: `src/types/next-auth.d.ts` — same role union extension
- MODIFY: `src/constants/routes.ts` — `NavItem` gains `requiredModule?: ModuleKey`; `layouts`/`ppt-builder` lose `superAdminOnly: true`, gain `requiredModule`
- MODIFY: `src/components/layout/Sidebar.tsx` (or wherever the nav filter lives — verify exact path first) — filter checks `requiredModule` against session `chapterModules`, `SUPER_ADMIN` bypasses
- MODIFY: `src/app/(dashboard)/layout.tsx` — server-wrapper split (mirror `admin/layout.tsx` + `admin/layout-client.tsx` pattern) redirecting away from a page whose `requiredModule` isn't in `chapterModules`
- Test: `tests/unit/lib/entitlements.test.ts`
- Test: `tests/unit/constants/member-bands.test.ts`

### Constants (exact)

`src/constants/modules.ts`:
```ts
export const MODULE_KEYS = [
  "scoring-system", "profile-reviews", "assignments",
  "seating", "slide-manager", "layouts", "ppt-builder",
] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];

export const CORE_MODULES = ["settings", "members", "traffic-lights", "evolution", "roles"] as const;
```

`src/constants/member-bands.ts`:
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
export type MemberBand = (typeof MEMBER_BANDS)[number];
```

`src/lib/entitlements.ts`:
```ts
import { CORE_MODULES } from "@/constants/modules";
import { prisma } from "@/lib/prisma";

export function hasModuleAccess(moduleKey: string, chapterModules: string[] | null | undefined): boolean {
  if ((CORE_MODULES as readonly string[]).includes(moduleKey)) return true;
  if (chapterModules == null) return true; // fail-open: a data-integrity bug should never lock out a real tenant
  return chapterModules.includes(moduleKey);
}

export async function getChapterModules(chapterId: string): Promise<string[]> {
  const subs = await prisma.chapterModuleSubscription.findMany({
    where: { chapterId, status: "ACTIVE", currentPeriodEnd: { gte: new Date() } },
    select: { module: { select: { key: true } } },
  });
  return subs.map((s) => s.module.key);
}
```

### TDD-first task order
1. **Capture baseline** — `git diff --stat` of `src/lib/auth.ts`, `src/constants/routes.ts` before any edit; commit as commit-1.
2. **Write failing tests** `tests/unit/lib/entitlements.test.ts`:
   ```ts
   import { hasModuleAccess } from "@/lib/entitlements";
   test("core modules always pass, even with null chapterModules", () => {
     expect(hasModuleAccess("settings", null)).toBe(true);
     expect(hasModuleAccess("traffic-lights", [])).toBe(true);
     expect(hasModuleAccess("roles", [])).toBe(true);
   });
   test("null chapterModules fails open for gated modules too", () => {
     expect(hasModuleAccess("scoring-system", null)).toBe(true);
   });
   test("gated module requires explicit membership in chapterModules", () => {
     expect(hasModuleAccess("scoring-system", [])).toBe(false);
     expect(hasModuleAccess("scoring-system", ["scoring-system"])).toBe(true);
   });
   ```
   Run: `npm run test:unit -- entitlements` → expect FAIL ("Cannot find module '@/lib/entitlements'").
3. **Implement** `src/lib/entitlements.ts` as above → run → PASS.
4. **Write failing test** `tests/unit/constants/member-bands.test.ts`:
   ```ts
   import { MEMBER_BANDS } from "@/constants/member-bands";
   test("every band has a finite upperBound, none null", () => {
     for (const band of MEMBER_BANDS) {
       expect(band.upperBound).not.toBeNull();
       expect(typeof band.upperBound).toBe("number");
     }
   });
   test("bands are 13 entries from 30-40 through 150-200", () => {
     expect(MEMBER_BANDS).toHaveLength(13);
     expect(MEMBER_BANDS[0].id).toBe("30-40");
     expect(MEMBER_BANDS.at(-1)?.id).toBe("150-200");
   });
   ```
   Run → expect FAIL. Implement `member-bands.ts` → run → PASS.
5. **Extend session plumbing**: add `chapterModules: string[] | null` to `auth.ts` jwt/session callbacks (populated via `getChapterModules()` at sign-in), `LT_MEMBER` to the role union in `auth.ts`, `auth.config.ts`, `next-auth.d.ts`.
6. **Update nav + route-guard**: add `requiredModule` to gated `NavItem`s in `routes.ts`, remove `superAdminOnly` from `layouts`/`ppt-builder`, update `Sidebar.tsx`'s filter to check `hasModuleAccess(item.requiredModule, session.chapterModules)`, split `(dashboard)/layout.tsx` per the admin-layout pattern for a server-side redirect guard.
7. **Full suite** → expected: no regressions.
8. **Pre-commit gate** + commit: `git add src/constants/ src/lib/entitlements.ts src/lib/auth.ts src/lib/auth.config.ts src/types/next-auth.d.ts src/components/layout/Sidebar.tsx "src/app/(dashboard)/layout.tsx" tests/unit/ && git commit -m "feat: module entitlement engine, finite member-band ladder, session/nav/route-guard plumbing"`.

### Verification
1. Log in as Kronos admin (grandfathered) → every nav item shows, including `layouts`/`ppt-builder`.
2. Manually set a test chapter's subscriptions to empty in the DB → log in as that chapter's admin → only `settings`/`members`/`traffic-lights`/`evolution`/`roles` show in nav.
3. Directly navigate to a gated URL (e.g. `/seating`) as the zero-module test chapter → redirected away, not just hidden from nav.
4. `npm run build` succeeds.

### Rollback
`git revert <merge-sha>` (no schema changes in this MR, pure code — no DOWN SQL needed).

---

## MR-C — Public pages: `/welcome`, `/pricing`, `/signup` (account created, inactive)

**Branch**: `feat/public-signup-flow`
**Worktree**: `.worktrees/enterprise-mr-c/`
**Goal**: A visitor can browse the module catalog and provision a chapter account — which stays inactive until MR-D's payment flow activates it.

### Files
- NEW: `src/app/welcome/page.tsx`
- NEW: `src/app/pricing/page.tsx` (informational only — no selection UI, no auth)
- NEW: `src/app/signup/page.tsx` + `src/components/signup/SignupWizard.tsx` (4 steps: band → chapter name + admin email → meeting day → admin name + password + confirm)
- NEW: `src/app/api/public/plans/route.ts` (`GET` — active `Module` rows, ordered by `displayOrder`; despite the name, this is the module catalog, not a `Plan` query — name kept only because it's referenced that way in source docs; rename freely if preferred, update both call sites)
- NEW: `src/app/api/public/signup/checkout/route.ts` (`POST` — provisioning only, no payment; see body below)
- MODIFY: `src/lib/auth.config.ts` — `publicRoutes` array gains `/welcome`, `/signup`, `/pricing`
- Test: `tests/unit/api/public-signup-checkout.test.ts`

### `POST /api/public/signup/checkout` (exact behavior)
Validates `{ chapterName, adminName, adminEmail, meetingDay, memberBandId, password, confirmPassword }` (zod schema, server-side only — no client-side validation library per house convention). Rejects if `adminEmail` already exists in `User` (mirror `src/app/api/users/route.ts:113-122`'s check). One transaction:
1. Create `Chapter`: `slug` via existing `slugify()` + collision-suffix pattern, `seatCeiling` from `MEMBER_BANDS.find(b => b.id === memberBandId).upperBound`.
2. Call existing `seedDefaultRoles(tx, chapter.id)`, `seedDefaultSlides(tx, chapter.id)`, and MR-I's new `seedDefaultScoringRules(tx, chapter.id)`.
3. Hash password with `hashPassword()`, create `CHAPTER_ADMIN` `User` with **`status: "INACTIVE"`** and `chapterId` set.
Returns `201 { chapterId, userId }` — client does **not** redirect to `/login` yet (that only happens after MR-D's purchase succeeds); instead redirects into MR-D's purchase flow, passing `chapterId`.

### TDD-first task order
1. **Capture baseline** — screenshot of current `/` and `/login` behavior (manual, attach to MR description); commit-1 is this plan file reference only (no code baseline needed, this is new routes).
2. **Write failing test** `tests/unit/api/public-signup-checkout.test.ts`:
   ```ts
   test("creates Chapter + inactive CHAPTER_ADMIN user, zero subscriptions", async () => {
     const res = await POST(mockRequest({ chapterName: "Test Chapter", adminName: "Jane", adminEmail: "jane@test.com", meetingDay: "WEDNESDAY", memberBandId: "50-60", password: "Password123!", confirmPassword: "Password123!" }));
     expect(res.status).toBe(201);
     const user = await prisma.user.findUnique({ where: { email: "jane@test.com" } });
     expect(user?.status).toBe("INACTIVE");
     const chapter = await prisma.chapter.findUnique({ where: { id: user!.chapterId! } });
     expect(chapter?.seatCeiling).toBe(60);
     const subs = await prisma.chapterModuleSubscription.count({ where: { chapterId: chapter!.id } });
     expect(subs).toBe(0);
   });
   test("rejects duplicate admin email", async () => {
     await prisma.user.create({ data: { email: "dup@test.com", passwordHash: "x", role: "CHAPTER_ADMIN" } });
     const res = await POST(mockRequest({ ...validBody, adminEmail: "dup@test.com" }));
     expect(res.status).toBe(409);
   });
   ```
   Run → expect FAIL (route doesn't exist).
3. **Implement** the route per the spec above → run → PASS.
4. **Build `/welcome`, `/pricing`, `SignupWizard`** using existing `src/components/ui` primitives, `Progress` component as step indicator.
5. **Full suite** → no regressions.
6. **Pre-commit gate** + commit: `git add src/app/welcome src/app/pricing src/app/signup src/app/api/public src/lib/auth.config.ts tests/unit/api/public-signup-checkout.test.ts && git commit -m "feat: public welcome/pricing/signup pages, provisioning API (account created inactive)"`.

### Verification
1. Manual click-through: `/welcome` → module cards render with real prices from MR-A's seed → `/signup` → complete all 4 steps → submit → chapter+user exist in DB with `status: INACTIVE`.
2. Attempting `/login` with the just-created credentials fails with a clear "account not yet active" message (NextAuth `authorize()` already rejects non-`ACTIVE` users — verify this existing check covers the new inactive case, don't assume).
3. Duplicate-email signup shows a clear error, not a 500.
4. `npm run build` succeeds.

### Rollback
`git revert <merge-sha>` — no schema changes.

---

## MR-D — Checkout: gateway integration, webhook, account activation

**Branch**: `feat/payment-gateway-webhook`
**Worktree**: `.worktrees/enterprise-mr-d/`
**Goal**: A real payment gateway charge, triggered right after MR-C's signup, that on success creates the chapter's first `ChapterModuleSubscription` row(s) and flips `User.status` to `ACTIVE`. This is genuinely new infrastructure — no webhook, HMAC verification, or gateway SDK exists in this codebase today.

### Files
- NEW: `src/lib/payments/gateway.ts` — a small interface (`createCheckoutSession()`, `verifyWebhookSignature()`) so the concrete gateway SDK is swappable; **gateway choice is unconfirmed (Open Items #1) — implement against Razorpay's Orders + Webhooks API but keep every gateway-specific call behind this file**.
- NEW: `src/app/api/public/signup/first-purchase/route.ts` (`POST` — takes `chapterId` + selected `moduleId[]`, creates a gateway checkout session, returns a redirect URL)
- NEW: `src/app/api/webhooks/payments/route.ts` (`POST` — verifies HMAC-SHA256 signature over raw request body bytes via `crypto.createHmac` + `crypto.timingSafeEqual`; on a `payment.captured`/equivalent event, creates `ChapterModuleSubscription` row(s) + `SubscriptionPayment` row(s), sets `Chapter.subscriptionRenewalDate = now + 6 months`, flips linked `User.status = "ACTIVE"`)
- MODIFY: `.env.example` — add `PAYMENT_GATEWAY_API_KEY`, `PAYMENT_GATEWAY_API_SECRET`, `PAYMENT_GATEWAY_WEBHOOK_SECRET` (labeled section + purpose comment)
- MODIFY: `docker-compose.yml` — same three vars, `.env.docker` value + explicit `environment:` entry for the `app` service
- NEW: `src/components/signup/FirstPurchaseForm.tsx` (module multi-select + running total, "Purchase" button)
- Test: `tests/unit/api/webhooks-payments.test.ts`

### Multi-module single-charge note (flagged, not silently resolved)
`SubscriptionPayment.gatewayPaymentId` is `@unique`, but a checkout can cover several modules in one gateway charge. **Interim approach for this MR**: create one `SubscriptionPayment` row per purchased module, with `gatewayPaymentId` set to `` `${realGatewayPaymentId}:${moduleId}` `` — satisfies the uniqueness constraint while every row still traces back to the one real charge via the shared prefix. This is a pragmatic implementation choice, not a re-litigation of the locked schema — **flag it in the MR report** as something to revisit if a cleaner join-table design is wanted later (see Open Items).

### TDD-first task order
1. **Capture baseline** — confirm no `src/app/api/webhooks` directory exists yet (`ls src/app/api/webhooks` should fail); commit-1 is this confirmation noted in the MR description.
2. **Write failing test** `tests/unit/api/webhooks-payments.test.ts`:
   ```ts
   test("rejects webhook with invalid signature", async () => {
     const res = await POST(mockRequest({ body: rawPayload, headers: { "x-webhook-signature": "wrong" } }));
     expect(res.status).toBe(401);
   });
   test("valid signature + payment.captured activates the user and creates subscriptions", async () => {
     const chapter = await createInactiveTestChapter(); // helper: mirrors MR-C's checkout output
     const payload = buildCapturedEventPayload({ chapterId: chapter.id, moduleIds: [mod1.id, mod2.id], gatewayPaymentId: "pay_test123" });
     const sig = signPayload(payload, process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET!);
     const res = await POST(mockRequest({ body: payload, headers: { "x-webhook-signature": sig } }));
     expect(res.status).toBe(200);
     const user = await prisma.user.findUnique({ where: { chapterId: chapter.id } });
     expect(user?.status).toBe("ACTIVE");
     const subs = await prisma.chapterModuleSubscription.count({ where: { chapterId: chapter.id, status: "ACTIVE" } });
     expect(subs).toBe(2);
   });
   test("duplicate webhook delivery (same gatewayPaymentId) does not double-create rows", async () => {
     // send the same valid payload twice; second call should succeed idempotently (unique constraint catch → no-op), not throw
   });
   ```
   Run → expect FAIL (route doesn't exist).
3. **Implement** `gateway.ts` interface + webhook route + HMAC verification → run → PASS.
4. **Build `first-purchase/route.ts` + `FirstPurchaseForm.tsx`** — wires MR-C's post-signup redirect into a real checkout session.
5. **Full suite** → no regressions.
6. **Pre-commit gate** + commit: `git add src/lib/payments src/app/api/public/signup/first-purchase src/app/api/webhooks src/components/signup/FirstPurchaseForm.tsx .env.example docker-compose.yml tests/unit/api/webhooks-payments.test.ts && git commit -m "feat: payment gateway integration, webhook with HMAC verification, first-purchase activation flow"`.

### Verification
1. In the gateway's sandbox/test mode: complete a full signup → first-purchase → sandbox payment → webhook fires → `User.status` flips to `ACTIVE` → `/login` now works with the credentials from MR-C.
2. Tamper with a webhook payload's signature → request rejected 401, no DB writes.
3. Manually re-deliver the same webhook payload (simulate gateway retry) → no duplicate subscription/payment rows.
4. `npm run build` succeeds.

### Rollback
`git revert <merge-sha>` — no schema changes (MR-A already added the tables this MR writes to).

---

## MR-E — In-app Billing page (buy more modules, band upgrade)

**Branch**: `feat/billing-page`
**Worktree**: `.worktrees/enterprise-mr-e/`
**Goal**: A dedicated, always-visible, entitlement-gating-exempt dashboard page for every purchase after the first one — more modules, band upgrades — plus payment history and the module-catalog self-service edit surface.

### Files
- NEW: `src/app/(dashboard)/billing/page.tsx` — exempt from `requiredModule` gating (add directly to `CORE_MODULES`-equivalent bypass list in the route-guard, or give it no `requiredModule` at all — verify MR-B's guard treats "no requiredModule" as always-visible)
- NEW: `src/components/billing/ModuleCatalog.tsx` (checkbox multi-select + running total, reuses `first-purchase`'s checkout-session creation logic — extract shared logic into `src/lib/payments/checkout.ts` if duplication would otherwise occur)
- NEW: `src/components/billing/BandUpgradeAction.tsx` — implements the Decisions Locked proration formula
- NEW: `src/components/billing/PaymentHistory.tsx`
- NEW: `src/app/api/chapters/[chapterId]/billing/upgrade-band/route.ts` (`POST` — computes prorated delta, creates a gateway checkout session)
- MODIFY: existing SUPER_ADMIN settings surface (verify exact path — likely `src/app/admin/global-settings/page.tsx`) — add the lightweight Module-catalog edit table (name, price, currency, status — inline-editable, no separate form/page)
- Test: `tests/unit/lib/proration.test.ts`

### Proration formula (exact, extract to a testable pure function)
```ts
// src/lib/billing/proration.ts
export function bandUpgradeDelta(oldUpperBound: number, newUpperBound: number, pricePerMemberPerTenure: number, monthsRemaining: number): number {
  const deltaMembers = newUpperBound - oldUpperBound;
  return deltaMembers * pricePerMemberPerTenure * (monthsRemaining / 6);
}
```

### TDD-first task order
1. **Capture baseline** — none needed (new page, no existing behavior to preserve); commit-1 is a `chore: scaffold billing route` empty-shell commit.
2. **Write failing test** `tests/unit/lib/proration.test.ts`:
   ```ts
   import { bandUpgradeDelta } from "@/lib/billing/proration";
   test("10-member delta, 3 months remaining, ₹10/member = ₹50", () => {
     expect(bandUpgradeDelta(60, 70, 10, 3)).toBe(50);
   });
   test("full 6 months remaining charges the full delta", () => {
     expect(bandUpgradeDelta(60, 70, 10, 6)).toBe(100);
   });
   ```
   Run → expect FAIL. Implement → PASS.
3. **Build the page + components** per Files above, wiring `bandUpgradeDelta()` into `BandUpgradeAction.tsx`.
4. **Verify route-guard exemption**: confirm `/billing` renders for a test chapter with zero `ChapterModuleSubscription` rows (simulating MR-D not yet having completed — should not happen in practice post-MR-D, but the page itself must not depend on having any modules to be reachable).
5. **Full suite** → no regressions.
6. **Pre-commit gate** + commit: `git add "src/app/(dashboard)/billing" src/components/billing src/app/api/chapters src/lib/billing tests/unit/lib/proration.test.ts && git commit -m "feat: in-app Billing page, module catalog purchase, band-upgrade proration, admin module-price edit table"`.

### Verification
1. Log in as an active test chapter admin → `/billing` shows active modules + renewal date + payment history.
2. Buy a second module → real gateway charge → new `ChapterModuleSubscription` row, nav updates to show the newly-unlocked page (verify session refresh mechanism — this was flagged as an open item; a manual re-login or a session `update()` call is acceptable for this MR, document which one was used).
3. Trigger a band upgrade on a test chapter near its ceiling → charge matches the proration formula exactly.
4. SUPER_ADMIN can edit a module's price via the lightweight table; the new price reflects immediately on `/billing` and `/pricing`.
5. `npm run build` succeeds.

### Rollback
`git revert <merge-sha>`.

---

## MR-F — Renewal-check cron job

**Branch**: `feat/renewal-check-job`
**Worktree**: `.worktrees/enterprise-mr-f/`
**Goal**: A daily job that charges every chapter whose `subscriptionRenewalDate` has passed, extends it on success, and sets `renewalPaymentFailedAt` on failure (MR-G's banner reads that field — no enforcement logic here).

### Files
- NEW: `src/app/api/cron/subscription-renewals/route.ts` (`POST`, authenticated via the same static-secret header pattern as existing internal routes — acceptable here since it's a trusted-caller-only internal trigger, not a public payment webhook)
- MODIFY: `.gitlab-ci.yml` — add a scheduled pipeline job hitting the route via `curl` daily (verify exact existing CI file structure before editing)
- Test: `tests/unit/api/cron-subscription-renewals.test.ts`

### TDD-first task order
1. **Capture baseline** — confirm no `src/app/api/cron` directory exists; commit-1 notes this.
2. **Write failing test** `tests/unit/api/cron-subscription-renewals.test.ts`:
   ```ts
   test("charges every chapter past its renewal date, extends on success", async () => {
     const chapter = await createChapterPastRenewal(); // helper, subscriptionRenewalDate = yesterday
     mockGatewayCharge({ success: true });
     const res = await POST(mockRequest({ headers: { "x-internal-key": process.env.WORKER_API_KEY } }));
     expect(res.status).toBe(200);
     const updated = await prisma.chapter.findUnique({ where: { id: chapter.id } });
     expect(updated!.subscriptionRenewalDate!.getTime()).toBeGreaterThan(Date.now());
   });
   test("sets renewalPaymentFailedAt on a failed charge, does not extend the date", async () => {
     const chapter = await createChapterPastRenewal();
     mockGatewayCharge({ success: false });
     await POST(mockRequest({ headers: { "x-internal-key": process.env.WORKER_API_KEY } }));
     const updated = await prisma.chapter.findUnique({ where: { id: chapter.id } });
     expect(updated!.renewalPaymentFailedAt).not.toBeNull();
   });
   test("rejects requests without the internal key", async () => {
     const res = await POST(mockRequest({ headers: {} }));
     expect(res.status).toBe(401);
   });
   ```
   Run → expect FAIL. Implement → PASS.
3. **Full suite** → no regressions.
4. **Pre-commit gate** + commit: `git add src/app/api/cron .gitlab-ci.yml tests/unit/api/cron-subscription-renewals.test.ts && git commit -m "feat: daily subscription-renewal cron job, charges active chapters, sets renewalPaymentFailedAt on failure"`.

### Verification
1. Manually `curl` the route with the correct internal key against a test chapter past renewal → charge fires, date extends.
2. Manually verify the GitLab CI scheduled pipeline config is syntactically valid (`gitlab-ci-local` or a dry-run, per existing project convention).
3. `npm run build` succeeds.

### Rollback
`git revert <merge-sha>`.

---

## MR-G — Overflow / renewal-failure warning banner

**Branch**: `feat/billing-warning-banner`
**Worktree**: `.worktrees/enterprise-mr-g/`
**Goal**: A global, sticky, dashboard-wide banner that fires on either `seatOverflowWarningStartedAt` or `renewalPaymentFailedAt` being set — informational only, per Hard Rule #9/Decisions Locked (post-grace enforcement is explicitly not decided; ship none).

### Files
- NEW: `src/components/dashboard/BillingWarningBanner.tsx`
- MODIFY: `src/app/(dashboard)/layout.tsx` — render the banner at the top, above page content, on every dashboard page
- NEW: `src/app/api/chapters/[chapterId]/billing-warning/route.ts` (`GET` — returns `{ type: "overflow" | "renewal-failure" | null, startedAt, daysRemaining }`)
- MODIFY: `src/app/api/internal/bni-fetch/submit/route.ts` — after a member-creation batch completes, check active count against `seatCeiling + 2` and set `seatOverflowWarningStartedAt` if newly crossed (idempotent — only set if currently null)
- Test: `tests/unit/api/billing-warning.test.ts`

### TDD-first task order
1. **Capture baseline** — screenshot current dashboard layout (no banner); commit-1.
2. **Write failing test** `tests/unit/api/billing-warning.test.ts`:
   ```ts
   test("returns overflow type when seatOverflowWarningStartedAt is set", async () => {
     const chapter = await createChapterWithOverflow();
     const res = await GET(mockRequest(), { params: { chapterId: chapter.id } });
     const body = await res.json();
     expect(body.type).toBe("overflow");
   });
   test("returns null when neither field is set", async () => {
     const chapter = await createHealthyChapter();
     const res = await GET(mockRequest(), { params: { chapterId: chapter.id } });
     expect((await res.json()).type).toBeNull();
   });
   test("bni-fetch submit sets seatOverflowWarningStartedAt exactly once when count first crosses seatCeiling+2", async () => {
     const chapter = await createChapterAt(chapterSeatCeiling: 60, activeMembers: 62);
     await submitBniFetchBatch(chapter.id, newMembersToCreate: 1); // → 63, crosses threshold
     const updated = await prisma.chapter.findUnique({ where: { id: chapter.id } });
     expect(updated!.seatOverflowWarningStartedAt).not.toBeNull();
     const firstSetAt = updated!.seatOverflowWarningStartedAt;
     await submitBniFetchBatch(chapter.id, newMembersToCreate: 1); // → 64, already over — must not reset the timestamp
     const updatedAgain = await prisma.chapter.findUnique({ where: { id: chapter.id } });
     expect(updatedAgain!.seatOverflowWarningStartedAt).toEqual(firstSetAt);
   });
   ```
   Run → expect FAIL. Implement → PASS.
3. **Build `BillingWarningBanner.tsx`** — 2-day countdown display, links to `/billing`, uses icon + text (not color alone, per accessibility guideline).
4. **Full suite** → no regressions.
5. **Pre-commit gate** + commit: `git add src/components/dashboard/BillingWarningBanner.tsx "src/app/(dashboard)/layout.tsx" src/app/api/chapters src/app/api/internal/bni-fetch tests/unit/api/billing-warning.test.ts && git commit -m "feat: global billing warning banner for seat overflow and renewal failure, sticky until resolved"`.

### Verification
1. Manually push a test chapter's active member count past `seatCeiling + 2` (simulate a scraper batch) → banner appears on every dashboard page on next load.
2. Remove members back under the threshold → banner **does not** disappear (sticky, per Decisions Locked) until the chapter actually completes a band upgrade.
3. Manually set `renewalPaymentFailedAt` → same banner, different copy.
4. Confirm no blocking behavior anywhere — the test chapter can still use every page it has access to.
5. `npm run build` succeeds.

### Rollback
`git revert <merge-sha>`.

---

## MR-H — Leadership Team role-based logins (`LT_MEMBER`, `/roles`)

**Branch**: `feat/lt-member-roles`
**Worktree**: `.worktrees/enterprise-mr-h/`
**Goal**: A `/roles` page for a `CHAPTER_ADMIN` to give roster members their own scoped `LT_MEMBER` login. **Per Hard Rule #9**: this MR ships the login + assignment mechanism, but the *page isolation* for a logged-in `LT_MEMBER` (so they see nothing beyond their own personal page) uses the minimal safe stub described below, not the fuller separate-layout design — that fuller design is documented but not approved for silent implementation.

### Files
- NEW: `src/app/(dashboard)/roles/page.tsx` — the admin-facing Add/Update/Delete page (CHAPTER_ADMIN only; no `requiredModule`, it's a CORE_MODULE per MR-B)
- NEW: `src/components/roles/RoleAssignmentForm.tsx`
- NEW: `src/app/api/chapters/[chapterId]/roles/route.ts` (`POST` — create), `src/app/api/chapters/[chapterId]/roles/[userId]/route.ts` (`PATCH` update/regenerate, `DELETE` soft-deactivate)
- NEW: `src/lib/email.ts` gains `sendRoleCredentialsEmail()` (mirrors existing `sendOtpEmail()` structure)
- MODIFY: `src/app/api/users/route.ts` — retrofit: remove `tempPassword` from the `POST` response, call the same credential-email function instead
- **MINIMAL STUB for LT_MEMBER's own landing experience** (flagged, not the full design): `src/app/(dashboard)/layout.tsx` (already touched in MR-B/MR-G) gains one additional check — `if (session.user.role === "LT_MEMBER") redirect to /roles/me` — a single new page:
  - NEW: `src/app/(dashboard)/roles/me/page.tsx` — shows the logged-in LT_MEMBER's name + assigned role(s) (looked up via `session.user.id → User.memberId → Member → ChapterDesignation[]`), nothing else. **This stub does NOT hide the Sidebar or block other routes** — an LT_MEMBER can still navigate directly to other CORE_MODULE pages (`/settings`, `/members`, `/billing`). That gap is real and intentionally not fixed here — **state this explicitly in the MR's final report**, referencing Decisions Locked's "LT_MEMBER page isolation" row.
- Test: `tests/unit/api/roles-assignment.test.ts`

### TDD-first task order
1. **Capture baseline** — confirm no `/roles` route exists; commit-1.
2. **Write failing test** `tests/unit/api/roles-assignment.test.ts`:
   ```ts
   test("creates ChapterDesignation + LT_MEMBER User, never returns password", async () => {
     const res = await POST(mockRequest({ memberId: testMember.id, roleDefinitionId: testRole.id, email: "vp@test.com", phone: "555-0100" }));
     const body = await res.json();
     expect(body.tempPassword).toBeUndefined();
     expect(body.password).toBeUndefined();
     const user = await prisma.user.findUnique({ where: { email: "vp@test.com" } });
     expect(user?.role).toBe("LT_MEMBER");
     expect(user?.memberId).toBe(testMember.id);
   });
   test("delete sets status INACTIVE, does not touch ChapterDesignation", async () => {
     const created = await createTestLtMember();
     await DELETE(mockRequest(), { params: { userId: created.userId } });
     const user = await prisma.user.findUnique({ where: { id: created.userId } });
     expect(user?.status).toBe("INACTIVE");
     const designation = await prisma.chapterDesignation.findUnique({ where: { id: created.designationId } });
     expect(designation).not.toBeNull();
   });
   test("existing /admin/users route no longer returns tempPassword", async () => {
     const res = await usersRoutePOST(mockRequest({ ...validAdminUserBody }));
     const body = await res.json();
     expect(body.tempPassword).toBeUndefined();
   });
   ```
   Run → expect FAIL. Implement → PASS.
3. **Build the LT_MEMBER minimal-stub landing page** per Files above.
4. **Full suite** → no regressions (this specifically must not break the existing `/admin/users` create flow — verify its existing tests still pass).
5. **Pre-commit gate** + commit: `git add "src/app/(dashboard)/roles" src/components/roles src/app/api/chapters src/app/api/users src/lib/email.ts tests/unit/api/roles-assignment.test.ts && git commit -m "feat: LT_MEMBER role-based logins, /roles admin page, credential email delivery, /admin/users tempPassword retrofit"`.

### Verification
1. CHAPTER_ADMIN creates a role assignment → a real email sends → password never appears in any API response or UI.
2. The new LT_MEMBER login works, lands on `/roles/me` showing correct name/role.
3. **Confirmed gap, not a failure**: that same LT_MEMBER can still navigate to `/settings` and see it — document this in the report as expected-per-plan, not a bug to silently fix.
4. Deleting the role-login blocks that login on next request; `ChapterDesignation` (PPT/seating data) is untouched.
5. `/admin/users` `POST` no longer returns `tempPassword`.
6. `npm run build` succeeds.

### Rollback
`git revert <merge-sha>`.

---

## MR-I — Getting Started checklist, self-service Chapter Info, scoring-rule seed

**Branch**: `feat/getting-started-onboarding`
**Worktree**: `.worktrees/enterprise-mr-i/`
**Goal**: A fresh chapter's first-login experience. **Per Hard Rule #9**: ships with the checklist copy exactly as originally drafted, including the two known-incorrect items — do not silently correct them.

### Files
- MODIFY: `src/lib/seedRoleDefaults.ts` — add `seedDefaultScoringRules(prisma, chapterId)`, same transaction-client-parameter pattern as `seedDefaultRoles`/`seedDefaultSlides`, cloning Kronos's own current `ScoringRule` values
- MODIFY: `src/app/api/public/signup/checkout/route.ts` (MR-C) and `src/app/api/chapters/route.ts` — both call the new seed function in their provisioning transaction
- NEW: `src/app/api/chapters/[chapterId]/info/route.ts` (`PATCH` — self-service, `session.user.chapterId === chapterId` check; reuses `updateChapterSchema.pick({currency, timezone, membershipFee})` from `src/lib/validations/chapter.ts`)
- MODIFY: `src/components/settings/ChapterInfoTab.tsx` — make editable (currently read-only), sets `chapterInfoConfirmedAt` on save
- MODIFY: `src/app/(dashboard)/settings/page.tsx` — register the now-editable tab
- NEW: `src/components/dashboard/GettingStartedChecklist.tsx` — dismissible `Card` on `src/app/(dashboard)/traffic-lights/page.tsx`, three items:
  1. **"Add your members"** (KNOWN-WRONG COPY, ship as-is — should say "Connect your BNI Connect account" per Decisions Locked, but left unchanged on purpose) — links to the Members page, complete when `prisma.member.count({ where: { chapterId, status: "ACTIVE" } }) > 0`.
  2. "Confirm chapter info" — links to the Chapter Info tab, complete when `chapterInfoConfirmedAt != null`.
  3. **"Assign Leadership Team roles"** (KNOWN-WRONG LINK, ship as-is — should link to `/roles` per Decisions Locked, but left pointing at `/assignments` on purpose) — complete when `prisma.chapterDesignation.count({ where: { chapterId } }) > 0`.
  Dismiss: `localStorage`, keyed `getting-started-dismissed-${chapterId}`, no expiry; auto-hides once all three are complete regardless of dismiss state.
- NEW: empty-state block on `src/app/(dashboard)/traffic-lights/page.tsx` for `activeMemberCount === 0`
- MODIFY: `prisma/migrations/` — new migration backfilling `chapterInfoConfirmedAt = now()` for every pre-existing chapter (Kronos included), so it's never nagged
- Test: `tests/unit/lib/seed-scoring-rules.test.ts`
- Test: `tests/unit/api/chapter-info.test.ts`

### TDD-first task order
1. **Capture baseline** — `pg_dump --schema-only` (this MR adds a migration); commit-1.
2. **Write failing test** `tests/unit/lib/seed-scoring-rules.test.ts`:
   ```ts
   test("clones Kronos's ScoringRule values onto a new chapter", async () => {
     const newChapter = await createTestChapter();
     await seedDefaultScoringRules(prisma, newChapter.id);
     const rules = await prisma.scoringRule.findMany({ where: { chapterId: newChapter.id } });
     const kronosRules = await prisma.scoringRule.findMany({ where: { chapter: { slug: "kronos" } } });
     expect(rules).toHaveLength(kronosRules.length);
   });
   ```
   Run → FAIL. Implement → PASS.
3. **Write failing test** `tests/unit/api/chapter-info.test.ts`:
   ```ts
   test("CHAPTER_ADMIN can PATCH their own chapter's info, sets chapterInfoConfirmedAt", async () => {
     const res = await PATCH(mockRequest({ currency: "INR", timezone: "Asia/Kolkata", membershipFee: 5000 }), { params: { chapterId: myChapter.id } }, sessionAs(myChapterAdmin));
     expect(res.status).toBe(200);
     const updated = await prisma.chapter.findUnique({ where: { id: myChapter.id } });
     expect(updated?.chapterInfoConfirmedAt).not.toBeNull();
   });
   test("CHAPTER_ADMIN cannot PATCH a different chapter's info", async () => {
     const res = await PATCH(mockRequest({ currency: "USD" }), { params: { chapterId: otherChapter.id } }, sessionAs(myChapterAdmin));
     expect(res.status).toBe(403);
   });
   ```
   Run → FAIL. Implement → PASS.
4. **Run migration + backfill**: `npx prisma migrate dev --name backfill_chapter_info_confirmed`; verify Kronos's row gets `chapterInfoConfirmedAt` set.
5. **Build the checklist card + empty state + editable tab** per Files above, using the known-wrong copy verbatim (do not "fix while you're in there").
6. **Full suite** → no regressions.
7. **Pre-commit gate** + commit: `git add src/lib/seedRoleDefaults.ts src/app/api src/components/settings src/components/dashboard/GettingStartedChecklist.tsx "src/app/(dashboard)/settings" "src/app/(dashboard)/traffic-lights" prisma/migrations tests/unit && git commit -m "feat: Getting Started checklist, self-service Chapter Info tab, scoring-rule auto-seed (checklist copy intentionally unchanged, see plan Decisions Locked)"`.

### Verification
1. Fresh test chapter (0 members, 0 designations, unconfirmed info) shows all 3 checklist items incomplete.
2. Adding a member flips item 1; saving Chapter Info flips item 2; assigning any role flips item 3.
3. Once all 3 complete, card disappears without a dismiss click.
4. Kronos's chapter shows `chapterInfoConfirmedAt` already set post-migration, never shows the checklist.
5. `npm run build` succeeds.

### Rollback
`git revert <merge-sha>` + the migration's DOWN SQL comment (`ALTER TABLE "Chapter" ...` — note: this migration only backfills data, MR-A already added the column; DOWN SQL here is a no-op data-wise, just document that reverting code doesn't need to un-backfill).

---

## MR-J — Forgot / reset password

**Branch**: `feat/forgot-reset-password`
**Worktree**: `.worktrees/enterprise-mr-j/`
**Goal**: Self-service password recovery — independent of every other MR except A (no schema needed at all, actually; the fields it uses already exist per source-doc research).

### Files
- NEW: `src/app/(auth)/forgot-password/page.tsx`
- NEW: `src/app/(auth)/reset-password/page.tsx`
- NEW: `src/app/api/auth/forgot-password/route.ts` (`POST` — looks up by email, sets `passwordResetToken`/`passwordResetExpires` via existing `generateResetToken()`, ~1hr expiry, sends via new `sendPasswordResetEmail()`; always responds success regardless of match, to avoid email enumeration)
- NEW: `src/app/api/auth/reset-password/route.ts` (`POST` — validates token via existing `isTokenExpired()`, hashes via existing `hashPassword()`, clears reset fields)
- MODIFY: `src/lib/email.ts` — add `sendPasswordResetEmail()`
- Test: `tests/unit/api/forgot-reset-password.test.ts`

### TDD-first task order
1. **Capture baseline** — confirm `/forgot-password`/`/reset-password` routes are reserved in `auth.config.ts`/`routes.ts` but no page exists (per source-doc research); commit-1.
2. **Write failing test** `tests/unit/api/forgot-reset-password.test.ts`:
   ```ts
   test("forgot-password always returns success, even for unknown email", async () => {
     const res = await forgotPasswordPOST(mockRequest({ email: "nobody@test.com" }));
     expect(res.status).toBe(200);
   });
   test("reset-password with valid unexpired token changes the password", async () => {
     const user = await createUserWithResetToken();
     const res = await resetPasswordPOST(mockRequest({ token: user.resetToken, newPassword: "NewPass123!" }));
     expect(res.status).toBe(200);
     const updated = await prisma.user.findUnique({ where: { id: user.id } });
     expect(await verifyPassword("NewPass123!", updated!.passwordHash)).toBe(true);
   });
   test("reset-password with expired token is rejected", async () => {
     const user = await createUserWithExpiredResetToken();
     const res = await resetPasswordPOST(mockRequest({ token: user.resetToken, newPassword: "NewPass123!" }));
     expect(res.status).toBe(400);
   });
   ```
   Run → FAIL. Implement → PASS.
3. **Build the two pages** per Files above.
4. **Full suite** → no regressions.
5. **Pre-commit gate** + commit: `git add "src/app/(auth)" src/app/api/auth src/lib/email.ts tests/unit/api/forgot-reset-password.test.ts && git commit -m "feat: self-service forgot/reset password flow"`.

### Verification
1. Request a reset link → email arrives (check dev SMTP catch-all/logs) → reset with new password → log in with the new password → old password no longer works.
2. Expired-token reset attempt shows a clear error.
3. `npm run build` succeeds.

### Rollback
`git revert <merge-sha>`.

---

## MR-K — `/admin/chapters` and `/admin/users` retrofits

**Branch**: `feat/admin-manual-chapter-defaults`
**Worktree**: `.worktrees/enterprise-mr-k/`
**Goal**: Manual chapter creation defaults to zero purchased modules + a real finite `seatCeiling` (not grandfathered), with an explicit opt-in "Grant free access" toggle. (The `/admin/users` `tempPassword` retrofit is already covered in MR-H — do not duplicate; if MR-H hasn't merged yet, this MR's scope is chapters only.)

### Files
- MODIFY: `src/app/api/chapters/route.ts` — refactor the creation transaction into a shared `provisionChapter({ grantFreeAccess: boolean, memberBandId: string, ... })` helper (reused by MR-C's self-service route); default `grantFreeAccess: false` → zero `ChapterModuleSubscription` rows + real `seatCeiling`; `true` → `seatCeiling: null` + full-catalog subscriptions mirroring Kronos's grandfathering.
- MODIFY: `src/components/admin/ChapterForm.tsx` — add member-band picker (same `MEMBER_BANDS` list) + "Grant free access" checkbox (SUPER_ADMIN only, visible always, unchecked by default)
- Test: `tests/unit/api/admin-chapters-provisioning.test.ts`

### TDD-first task order
1. **Capture baseline** — current `/admin/chapters` "+ Add Chapter" behavior, screenshot; commit-1.
2. **Write failing test** `tests/unit/api/admin-chapters-provisioning.test.ts`:
   ```ts
   test("default manual creation: zero modules, real seatCeiling, active login immediately", async () => {
     const res = await chaptersPOST(mockRequest({ name: "New Chapter", memberBandId: "40-50", adminEmail: "admin@new.com", ... }));
     const chapter = await prisma.chapter.findUnique({ where: { id: (await res.json()).id } });
     expect(chapter?.seatCeiling).toBe(50);
     const subs = await prisma.chapterModuleSubscription.count({ where: { chapterId: chapter!.id } });
     expect(subs).toBe(0);
     const user = await prisma.user.findUnique({ where: { email: "admin@new.com" } });
     expect(user?.status).toBe("ACTIVE"); // no payment gate for manual creation
   });
   test("grantFreeAccess: true mirrors Kronos's grandfathering", async () => {
     const res = await chaptersPOST(mockRequest({ name: "Comped Chapter", grantFreeAccess: true, adminEmail: "admin@comped.com", ... }));
     const chapter = await prisma.chapter.findUnique({ where: { id: (await res.json()).id } });
     expect(chapter?.seatCeiling).toBeNull();
     const subs = await prisma.chapterModuleSubscription.count({ where: { chapterId: chapter!.id, status: "ACTIVE" } });
     expect(subs).toBe(7);
   });
   ```
   Run → FAIL (current behavior is the opposite — grandfathered by default). Implement → PASS.
3. **Full suite** → no regressions. **Specifically verify**: re-run any existing test that asserted the OLD default (grandfathered-by-default) — it should now be updated to match the new default, not silently left asserting stale behavior.
4. **Pre-commit gate** + commit: `git add src/app/api/chapters src/components/admin/ChapterForm.tsx tests/unit/api/admin-chapters-provisioning.test.ts && git commit -m "feat: manual chapter creation defaults to zero modules (not grandfathered), adds explicit Grant Free Access toggle"`.

### Verification
1. Sasha creates a chapter via `/admin/chapters` with no toggle checked → new chapter has a real `seatCeiling`, zero modules, but its admin can log in immediately.
2. Checking "Grant free access" → chapter is fully unlocked, unlimited, exactly like Kronos.
3. Existing Kronos chapter is completely unaffected (it was seeded directly in MR-A, not through this code path).
4. `npm run build` succeeds.

### Rollback
`git revert <merge-sha>`.

---

## Pre-commit Gate (every MR)

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

## Cross-cutting regression checks (run after each MR)

- Existing Kronos login → Traffic Lights → Scoring System → Seating → PPT Builder all still render with real data, unchanged.
- Existing `/admin/chapters`, `/admin/users` manual flows still work end-to-end (until MR-K changes the default — after MR-K, re-verify against the *new* documented default, not the old one).
- `NextAuth` session shape change (MR-B) doesn't break any existing page that reads `session.user.role`/`chapterId` — grep for every read site and confirm each still type-checks.
- No existing email template (`sendOtpEmail`) is modified — only new functions are added alongside it.

## Cross-cutting "trap files"

| File | Why it's a trap | Mitigation |
|---|---|---|
| `src/lib/auth.ts` / `auth.config.ts` / `next-auth.d.ts` | Touched by MR-B (role union + chapterModules) and read by every other MR's route-guards | MR-B lands first and is the single source of truth for the session shape; no other MR redefines it |
| `src/app/(dashboard)/layout.tsx` | Touched by MR-B (route-guard), MR-G (banner), MR-H (LT_MEMBER redirect) | Land in that order (B→G→H per Sequencing); each MR only adds to the file, doesn't restructure it |
| `src/lib/email.ts` | Gains `sendRoleCredentialsEmail()` (H), `sendPasswordResetEmail()` (J) | Both are pure additions; never edit `sendOtpEmail()` itself |
| `src/app/api/chapters/route.ts` | Refactored into `provisionChapter()` by MR-K, but MR-C's checkout route (landed earlier) has its own separate provisioning logic | MR-K's helper is written to be reusable by MR-C's route too — if MR-C already merged with its own inline logic, MR-K's task includes migrating MR-C's route to call the shared helper, not leaving two parallel implementations |

## Required reading for the execution chat

- `docs/plans/2026-07-03-self-service-signup-and-plan-entitlements.md` — full history/rationale for MR-B, MR-C, MR-K.
- `docs/plans/2026-07-03-real-module-subscription-billing.md` — full history/rationale for MR-D, MR-E, MR-F, MR-G, including its own Changelog section.
- `docs/plans/2026-07-03-leadership-team-role-logins.md` — full rationale for MR-H.
- `docs/plans/2026-07-03-getting-started-post-signup-experience.md` — full rationale for MR-I.
- `docs/plans/2026-07-03-enterprise-multi-chapter-platform.md` §1-6 — platform-wide architecture/RBAC/design-system conventions that apply to every MR's UI work.

## Open items — carried forward, NOT resolved by this plan

| # | Item | Status |
|---|---|---|
| 1 | Payment gateway confirmation | Razorpay proposed, never explicitly re-confirmed. MR-D built behind a swappable interface — confirm before going live, not before writing code. |
| 2 | Post-grace enforcement (seat overflow / renewal failure) | Explicitly deferred by the user. MR-G ships the banner only — do not add blocking logic without a new decision. |
| 3 | Proration month-rounding rule | "Months remaining" needs an exact rounding rule (round up/down/exact-days). MR-E's `bandUpgradeDelta()` currently takes a pre-computed `monthsRemaining` float — the rounding decision happens at the call site, not yet specified. |
| 4 | GST/tax handling | Not discussed. MR-D/MR-E ship without tax calculation — prices are treated as final. |
| 5 | Voluntary cancellation flow | `SubscriptionStatus.CANCELLED` exists in the schema (MR-A) but no UI/API path sets it. Out of scope for this plan. |
| 6 | Cleanup policy for abandoned/unpaid signups | A `Chapter`/`User` created by MR-C but never activated by MR-D sits indefinitely today. No TTL/cleanup job specified. |
| 7 | LT_MEMBER full page isolation | MR-H ships a minimal stub (redirect to `/roles/me`) but does NOT hide the Sidebar or block other CORE_MODULE routes. The recommended fix (fully separate layout/route, no shared dashboard shell) is documented in Decisions Locked but not approved. |
| 8 | Getting Started checklist copy | Item 1 ("Add your members") and item 3's link target (`/assignments` vs `/roles`) are known-wrong. Left unchanged per explicit user instruction — MR-I ships as-is. |
| 9 | `SubscriptionPayment` multi-module-single-charge modeling | MR-D's interim `gatewayPaymentId:moduleId` composite-string workaround is functional but not a clean data model — revisit if reconciliation/refund tooling is ever built on top of this table. |

## Post-merge cleanup

- Update `docs/plans/2026-07-03-enterprise-multi-chapter-platform.md` Feature Log: mark §7.1-§7.4 `Shipped (date)` as each corresponding MR group lands.
- Update `MEMORY.md`: Kronos is now a multi-chapter, real-billing platform; LT_MEMBER logins exist; two known UX gaps (LT isolation, checklist copy) are tracked as future work, not oversights.
- Move the four source plan docs to `docs/plans/archive/2026-07/` once every MR here has shipped and been verified in prod.

---

## Fresh-Chat Execution Prompts

### Common autonomy directive (every MR)
> **Decisions locked**: §Decisions Locked at the top of this plan is final. Do NOT re-ask about anything covered there — including the two items marked "known-wrong, ship as-is" (LT_MEMBER isolation, checklist copy). Building the fuller/corrected version instead of the documented stub is **not** following this plan.
> **No assumptions** for anything in §Open Items: these are genuinely undecided — stub the minimal safe behavior described in the relevant MR, flag it in your final report, do not invent an answer.
> **No regressions**: follow §Hard Rules + §Regression Protection Protocol — capture baseline before code change, verify after, note results in your report.
> Send ONE final report at end. Do not bypass tests, lint, or pre-commit hooks (`--no-verify` is forbidden).

### Common skill stack
```
superpowers:using-superpowers, superpowers:executing-plans, superpowers:using-git-worktrees,
superpowers:subagent-driven-development, superpowers:dispatching-parallel-agents,
superpowers:test-driven-development, superpowers:systematic-debugging,
superpowers:verification-before-completion, superpowers:requesting-code-review,
superpowers:finishing-a-development-branch, simplify
```
UI MRs (C, E, F-not-UI-skip, G, H, I, K) append `frontend-design:frontend-design` + `ui-ux-pro-max`.

### Common pre-commit gate
```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

### MR-A prompt
> Execute MR-A from plan `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`.
> Branch `feat/schema-enterprise-platform` at `.worktrees/enterprise-mr-a/`. No dependencies — run first.
> **Context**: this is the one unavoidable serial gate — every other MR reads this schema.
> **Pre-flight**: run the 3 SQL checks in MR-A's Pre-flight DB checks block; ABORT and report if any return rows.
> **Files**: NEW `prisma/migrations/.../migration.sql`, `prisma/seed-modules.ts`, `tests/unit/schema/enterprise-migration.test.ts`. MODIFY `prisma/schema.prisma`.
> **Critical**: this is ONE atomic MR — do not split the schema additions across commits that leave the DB in a partial state.
> **Skills**: common stack, no UI skills.
> **Regression Protection**: `pg_dump --schema-only` baseline before touching schema; confirm Kronos's existing dashboard still renders after.
> **TDD-first**: write the failing migration-smoke test BEFORE running `prisma migrate dev`. Run → expect FAIL. Then migrate + seed → PASS. Full suite after.
> Pre-commit gate as common. Autonomy as common directive. Verify in local dev DB, then report.

### MR-B prompt
> Execute MR-B from plan `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`.
> Branch `feat/entitlements-and-session` at `.worktrees/enterprise-mr-b/`. **Run AFTER MR-A merges.**
> **Context**: shared entitlement/session machinery every later MR depends on.
> **Files**: NEW `src/constants/modules.ts`, `src/constants/member-bands.ts`, `src/lib/entitlements.ts`. MODIFY `src/lib/auth.ts`, `src/lib/auth.config.ts`, `src/types/next-auth.d.ts`, `src/constants/routes.ts`, the Sidebar component, `src/app/(dashboard)/layout.tsx`.
> **Critical**: verify the exact Sidebar component path before editing — this plan's guess (`src/components/layout/Sidebar.tsx`) may be wrong; grep for the actual nav-filter code first.
> **Skills**: common stack, no UI skills.
> **TDD-first**: entitlements + member-bands unit tests before any session/nav code.
> **Parallelism**: dispatch subagents — (1) entitlements.ts + its tests, (2) session/auth-file trio, (3) nav/route-guard — but land them in one commit sequence per the TDD task order, not as parallel unreviewed branches.
> Pre-commit gate as common. Autonomy as common directive. Manual role-matrix click-through, then report.

### MR-C prompt
> Execute MR-C from plan `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`.
> Branch `feat/public-signup-flow` at `.worktrees/enterprise-mr-c/`. **Run AFTER MR-B merges.**
> **Context**: public funnel ending in an INACTIVE account — do not redirect to `/login` on success, redirect into MR-D's flow (or a placeholder route if MR-D hasn't merged yet — coordinate via Sequencing).
> **Files**: NEW `src/app/welcome/page.tsx`, `src/app/pricing/page.tsx`, `src/app/signup/page.tsx` + `SignupWizard.tsx`, `src/app/api/public/plans/route.ts`, `src/app/api/public/signup/checkout/route.ts`.
> **Skills**: common stack + `frontend-design:frontend-design` + `ui-ux-pro-max`.
> **TDD-first**: checkout API tests before the wizard UI.
> Pre-commit gate as common. Autonomy as common directive. Manual `/welcome→/signup` walk-through, then report.

### MR-D prompt
> Execute MR-D from plan `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`.
> Branch `feat/payment-gateway-webhook` at `.worktrees/enterprise-mr-d/`. **Run AFTER MR-C merges.**
> **Context**: genuinely new infrastructure — no gateway SDK, webhook, or HMAC verification exists in this codebase today. Gateway is Razorpay-shaped but unconfirmed — build behind `src/lib/payments/gateway.ts`.
> **Files**: NEW `src/lib/payments/gateway.ts`, `src/app/api/public/signup/first-purchase/route.ts`, `src/app/api/webhooks/payments/route.ts`, `FirstPurchaseForm.tsx`. MODIFY `.env.example`, `docker-compose.yml`.
> **Critical / Semantic callouts**: HMAC verification must run over raw request body bytes, not re-serialized JSON. `SubscriptionPayment.gatewayPaymentId` uniqueness needs the `${realId}:${moduleId}` composite workaround for multi-module charges — flag this in your report per Open Items #9, don't silently redesign the schema.
> **Skills**: common stack, no UI skills (webhook/gateway is backend).
> **TDD-first**: signature-verification + activation tests before wiring the real SDK.
> Pre-commit gate as common. Autonomy as common directive. Sandbox gateway round-trip, then report.

### MR-E prompt
> Execute MR-E from plan `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`.
> Branch `feat/billing-page` at `.worktrees/enterprise-mr-e/`. **Run AFTER MR-D merges.**
> **Files**: NEW `src/app/(dashboard)/billing/page.tsx` + 3 components, `src/lib/billing/proration.ts`, upgrade-band API route. MODIFY the SUPER_ADMIN settings surface for the module-price edit table.
> **Skills**: common stack + `frontend-design:frontend-design` + `ui-ux-pro-max`.
> **TDD-first**: `bandUpgradeDelta()` pure-function tests before any UI.
> Pre-commit gate as common. Autonomy as common directive. Manual purchase-more-modules + band-upgrade walk-through, then report.

### MR-F prompt
> Execute MR-F from plan `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`.
> Branch `feat/renewal-check-job` at `.worktrees/enterprise-mr-f/`. **Run AFTER MR-D merges** (reuses its gateway charge logic); independent of MR-E.
> **Files**: NEW `src/app/api/cron/subscription-renewals/route.ts`. MODIFY `.gitlab-ci.yml`.
> **Skills**: common stack, no UI skills.
> **TDD-first**: success/failure/unauthorized cases before the CI schedule config.
> Pre-commit gate as common. Autonomy as common directive. Manual cron-trigger + DB check, then report.

### MR-G prompt
> Execute MR-G from plan `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`.
> Branch `feat/billing-warning-banner` at `.worktrees/enterprise-mr-g/`. **Run AFTER MR-D merges** (needs real subscription data to warn about); can run parallel with MR-E/F.
> **Files**: NEW `BillingWarningBanner.tsx`, billing-warning API route. MODIFY `src/app/(dashboard)/layout.tsx`, `bni-fetch/submit/route.ts`.
> **Critical**: no blocking logic anywhere — Open Items #2 is genuinely unresolved. If you find yourself writing an `if (daysPastGrace) block(...)`, stop — that's not in this plan.
> **Skills**: common stack + `frontend-design:frontend-design` + `ui-ux-pro-max`.
> **TDD-first**: idempotent-timestamp-setting test (sets once, doesn't reset) before the banner UI.
> Pre-commit gate as common. Autonomy as common directive. Manual overflow simulation, then report.

### MR-H prompt
> Execute MR-H from plan `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`.
> Branch `feat/lt-member-roles` at `.worktrees/enterprise-mr-h/`. **Run AFTER MR-B merges**; independent of C/D/E/F/G.
> **Context**: ships the minimal LT_MEMBER stub, NOT the full page-isolation design — see Hard Rule #9 and Decisions Locked. Do not build the fully-separate-layout version; that's explicitly unapproved.
> **Files**: NEW `/roles` page + API routes, `/roles/me`, email function. MODIFY `/admin/users` route (tempPassword retrofit).
> **Skills**: common stack + `frontend-design:frontend-design` + `ui-ux-pro-max`.
> **TDD-first**: assignment/delete/email-never-in-response tests before UI.
> Pre-commit gate as common. Autonomy as common directive. Manual add/login/delete cycle — **explicitly verify and report that the LT_MEMBER can still reach other CORE_MODULE pages (expected, per plan)**, then report.

### MR-I prompt
> Execute MR-I from plan `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`.
> Branch `feat/getting-started-onboarding` at `.worktrees/enterprise-mr-i/`. **Run AFTER MR-B and MR-C merge** (needs `provisionChapter` hook); independent of D/E/F/G/H.
> **Context**: ship the checklist with its **known-incorrect** copy verbatim — Hard Rule #9. Do not "fix while you're in there."
> **Files**: `seedDefaultScoringRules`, Chapter Info PATCH route + tab, checklist card, empty state, backfill migration.
> **Skills**: common stack + `frontend-design:frontend-design` + `ui-ux-pro-max`.
> **TDD-first**: scoring-seed + chapter-info-PATCH tests before UI.
> Pre-commit gate as common. Autonomy as common directive. Manual new-chapter walk-through, then report.

### MR-J prompt
> Execute MR-J from plan `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`.
> Branch `feat/forgot-reset-password` at `.worktrees/enterprise-mr-j/`. **Run AFTER MR-A merges**; independent of everything else.
> **Files**: two pages, two API routes, one email function.
> **Skills**: common stack, no UI skills needed beyond basic form styling (existing patterns).
> **TDD-first**: token validity/expiry tests before UI.
> Pre-commit gate as common. Autonomy as common directive. Manual reset round-trip, then report.

### MR-K prompt
> Execute MR-K from plan `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`.
> Branch `feat/admin-manual-chapter-defaults` at `.worktrees/enterprise-mr-k/`. **Run AFTER MR-A merges**; independent of everything else. If MR-H has already merged, do not duplicate its `/admin/users` retrofit — verify first.
> **Context**: this changes existing SUPER_ADMIN-facing default behavior — flag clearly in the MR description, this is a real behavior change for Sasha's existing manual-creation workflow, not just an addition.
> **Files**: MODIFY `src/app/api/chapters/route.ts`, `ChapterForm.tsx`.
> **Skills**: common stack, no UI skills (form addition, existing patterns).
> **TDD-first**: default-behavior-change tests before the UI toggle — and re-verify any pre-existing test that assumed the old grandfathered default.
> Pre-commit gate as common. Autonomy as common directive. Manual admin click-through covering both toggle states, then report.

## Master orchestration prompt (one-paste-to-execute)

> Execute the full plan at `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md`, 11 MRs (A→K), dependency order per its Sequencing DAG.
>
> **Step 0**: Load the full skill stack via the Skill tool before writing any code — `superpowers:using-superpowers`, then every skill in §Required Skill Stack.
> **Step 1 — Pre-flight**: run MR-A's Pre-flight DB checks. If >24h have elapsed since 2026-07-04, also run the plan's Drift gate check. Halt and report only on drift or a positive pre-flight hit.
> **Step 2 — Wave dispatch**:
> - Serial: MR-A alone first (nothing else can start).
> - Then MR-B alone (needs A).
> - **Wave A** (parallel, all need only B): MR-C, MR-H, MR-I, MR-J, MR-K — dispatch as 5 parallel subagents, one worktree/branch each per their prompts above.
> - Once MR-C merges: **Wave B** (parallel): MR-D alone first (needs C), then MR-E/MR-F/MR-G in parallel (all need D).
> **Step 3 — End-to-end verification**: after every MR has merged, run the full Cross-cutting regression checks list, then a complete manual walk-through: `/welcome` → `/signup` → sandbox payment → `/login` → dashboard checklist → connect BNI Connect (already-existing feature, just confirm it still works) → buy a second module on `/billing` → assign an LT role on `/roles` → confirm the two explicitly-open gaps (LT isolation, checklist copy) are exactly as documented, not silently different.
>
> **AUTONOMY MANDATE — DO NOT WAIT FOR ME.** Execute every MR end-to-end, including pushing branches, opening MRs, watching CI, and merging on green, per the existing fully-automated merge+deploy convention (no manual approval gate, per CLAUDE.md). The only exceptions: destructive git operations (force-push, hard reset) and anything touching real production Kronos data outside the explicit MR-A grandfathering seed — pause and ask for those specifically. Read this whole plan once at the start, then execute without further pauses. Begin with Step 0.
