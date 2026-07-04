# Real Per-Module Subscription Billing

> **Plan date**: 2026-07-03
> **Status**: Planning complete for the core model; several items explicitly flagged as open (see §9) — resolve before implementation.
> **Supersedes**: the `Plan` model, tier structure, and stubbed-checkout portions of [2026-07-03-self-service-signup-and-plan-entitlements.md](2026-07-03-self-service-signup-and-plan-entitlements.md) (§7.1). That doc's landing page, signup wizard shape, and **entitlement-enforcement mechanism** (session/JWT plumbing, Sidebar nav filtering, API-level `requireModuleAccess()` checks) all remain valid — only the *source* of "which modules does this chapter have" changes, from a single `Chapter.planId` FK to a live set of per-module subscriptions. See §6 for the exact diff.
> **Feature Log entry**: [2026-07-03-enterprise-multi-chapter-platform.md](2026-07-03-enterprise-multi-chapter-platform.md) — new entry, §7.4.

## Context

Through iterative brainstorming (confirmed with the user across several rounds), the original §7.1 design — three stacked tiers (Basic/Standard/Enterprise), a stubbed "Purchase" button with no real charge — has been replaced with a materially different model:

- Plans are **not** stacked tiers. Each tool/module (Scoring & Attendance, Meeting Operations, Presentation Suite, etc.) is **independently purchasable**, à la carte.
- Each module has a **per-member price** for one **6-month tenure**.
- A chapter's total bill for a module = per-member rate × member count (using the member band's upper bound chosen at signup — carried forward from §7.1's existing band mechanism, which is otherwise unchanged).
- Modules can be added **after** signup, at any point in a chapter's cycle — mid-cycle additions are **prorated** to the chapter's next shared renewal date, not given their own independent 6-month clock.
- All of a chapter's active modules renew together on **one shared renewal date** — confirmed as the better fit over independent per-module clocks, since proration already delivers the fairness independent clocks would otherwise be for, without the complexity of multiple renewal dates per chapter.
- **This is real billing** — confirmed explicitly by the user, reversing §7.1's "Purchase is stubbed, no charge" decision. A real payment gateway integration is now in scope.

## 1. Data model

```prisma
enum SubscriptionStatus {
  ACTIVE
  EXPIRED
  CANCELLED
}

model Module {
  id                      String     @id @default(uuid())
  key                     String     @unique   // matches the existing MODULE_KEYS values from §7.1 (e.g. "scoring-system", "seating")
  name                    String                // display name, e.g. "Scoring & Attendance"
  description             String?
  pricePerMemberPerTenure Decimal    @default(0)  // rate for one full 6-month tenure, per member — bare Decimal, matching Chapter.membershipFee's existing convention
  currency                String     @default("INR")
  status                  PlanStatus @default(ACTIVE)  // reuses the PlanStatus enum name/shape already used in §7.1's superseded design
  displayOrder            Int        @default(0)
  createdAt               DateTime   @default(now())
  updatedAt                DateTime  @updatedAt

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
  currentPeriodEnd   DateTime           // always equals the chapter's shared subscriptionRenewalDate
  createdAt          DateTime           @default(now())
  updatedAt          DateTime           @updatedAt

  payments SubscriptionPayment[]

  @@unique([chapterId, moduleId])  // one row per chapter+module; renewals update this row in place rather than creating new ones — payment history lives in SubscriptionPayment instead
  @@index([chapterId])
  @@index([currentPeriodEnd])       // for the renewal-check job (§4) to efficiently find expiring/expired rows
}

model SubscriptionPayment {
  id                String                    @id @default(uuid())
  subscriptionId    String
  subscription      ChapterModuleSubscription @relation(fields: [subscriptionId], references: [id], onDelete: Cascade)
  amount            Decimal
  currency          String
  proratedMonths    Int?                       // null = full 6-month tenure; otherwise how many months this specific charge covered
  gatewayPaymentId  String                     @unique  // Razorpay (or chosen gateway) payment ID — idempotency + reconciliation
  status            String                     // e.g. "SUCCESS" | "FAILED"
  paidAt            DateTime                   @default(now())

  @@index([subscriptionId])
}
```

`Chapter` gains:
```prisma
subscriptionRenewalDate    DateTime?  // the single shared renewal date for every active module subscription; null until the chapter's first purchase
seatOverflowWarningStartedAt DateTime?  // set when active member count first exceeds seatCeiling + 2; cleared only on a successful band-upgrade purchase — see §8
renewalPaymentFailedAt       DateTime?  // set when the renewal-check job's charge fails (§4); cleared only on a successful renewal charge — see §8
```

**`seatCeiling` (from §7.1) is retained and now does double duty**: it remains the hard member-count cap it already was, and it's also the figure multiplied into each module's per-member price (using the chosen band's upper bound, consistent with the earlier "use the band's upper bound, not a live-recalculated count" decision). No new field needed for this.

**Decimal/serialization convention** (verified against `Chapter.membershipFee`, the existing precedent): declare price fields as bare `Decimal @default(0)`, no `@db.Decimal(x,y)` override. Every server-side read must be wrapped in `Number(...)` before use or serialization — Prisma's `Decimal` type does not survive `JSON.stringify`/Next.js server→client boundaries cleanly. Use the existing `formatCurrency()` helper (`src/lib/utils.ts`) for display, exactly as `membershipFee` already does throughout the admin chapter pages.

## 2. Pricing calculation

**At initial signup** (no existing chapter, no existing renewal date):
```
total = Σ (module.pricePerMemberPerTenure × chapterSeatCeiling)  for each selected module
Chapter.subscriptionRenewalDate = now + 6 months
Each selected module → a ChapterModuleSubscription row: currentPeriodStart = now, currentPeriodEnd = renewalDate
```

**Adding a module to an existing chapter, mid-cycle**:
```
monthsRemaining = monthsBetween(now, chapter.subscriptionRenewalDate)   // rounded per §9 open item
proratedAmount = module.pricePerMemberPerTenure × chapterSeatCeiling × (monthsRemaining / 6)
New ChapterModuleSubscription row: currentPeriodStart = now, currentPeriodEnd = chapter.subscriptionRenewalDate  (catches up to the SAME shared date — does not get its own fresh 6-month clock)
```

**At the shared renewal date** (renewal-check job, §4):
```
For each chapter with subscriptionRenewalDate <= now:
  renewalAmount = Σ (module.pricePerMemberPerTenure × chapterSeatCeiling)  for each ACTIVE ChapterModuleSubscription
  Charge renewalAmount via the gateway's recurring-charge mechanism
  On success: extend subscriptionRenewalDate by 6 months, extend every active ChapterModuleSubscription.currentPeriodEnd to match
  On failure: see §9 open item #2 — the 2-day grace-warning pattern is locked (§8), but post-grace enforcement is not yet decided
```

## 3. Payment gateway integration

**No payment infrastructure exists anywhere in this codebase today** (confirmed by exhaustive search earlier in this planning process — zero hits for any gateway SDK, webhook route, or billing-related code). This is new from scratch.

**Recommended gateway: Razorpay** (India-first, UPI support, subscription/recurring-charge product available) — carried forward from earlier in this planning process as the natural fit given the business is India-based (TechnoDoc Solutions). **Not yet explicitly re-confirmed by the user in this specific billing conversation — flagged in §9, confirm before implementation.**

**Webhook handling** — confirmed via direct codebase verification that **no webhook endpoint of any kind exists today**. The closest internal precedent (`src/app/api/internal/bni-fetch/submit/route.ts` and siblings) uses a static shared-secret header (`WORKER_API_KEY` compared via plain `===`) — confirmed this is **too weak for a real payment webhook** and should not be reused as-is. A real gateway webhook (e.g. Razorpay's `payment.captured`/`subscription.charged` events) must:
- Verify the **HMAC-SHA256 signature** over the *raw request body bytes* (not re-serialized JSON) using `crypto.createHmac` + `crypto.timingSafeEqual` — neither exists anywhere in this codebase today, confirmed via grep; this is genuinely new code, not a reuse of an existing pattern.
- Dedupe by the gateway's event/payment ID (`SubscriptionPayment.gatewayPaymentId @unique` above handles this at the DB level — a duplicate webhook delivery fails the unique constraint instead of double-processing).
- Respond quickly (gateways expect a fast 200 OK). No queue/async-job infrastructure exists in this codebase (confirmed) — keep the webhook handler's synchronous DB work minimal (verify signature → upsert `SubscriptionPayment` → update subscription dates) rather than introducing new queue infrastructure for this alone.

**Secrets**: three new env vars (API key, API secret, webhook signing secret), following the exact existing convention (confirmed): `SCREAMING_SNAKE_CASE`, documented in `.env.example` with a labeled section + purpose comment, double-declared in `docker-compose.yml` (`.env.docker` value + explicit `environment:` entry for the `app` service). Validate shape/presence lazily at point of use with a helpful thrown error, following `src/lib/crypto/credentials.ts`'s `getEncryptionKey()` pattern (confirmed as the house convention for security-sensitive secrets) rather than the unvalidated `email.ts` style.

## 4. Renewal-check job

**No general-purpose scheduler exists in this codebase** (confirmed) — the only scheduled-work mechanism, `bni-worker`'s poll loop, is tightly coupled to BNI-fetch domain logic (chapter credentials, Playwright jobs, cutoff windows) and not a reasonable fit to force this into.

**Recommended approach**: a new protected API route (e.g. `POST /api/cron/subscription-renewals`, authenticated the same static-secret way as the existing internal routes — acceptable here since it's a trusted-caller-only internal trigger, not a public payment webhook) triggered by a **GitLab CI scheduled pipeline** (native cron-syntax scheduling already available in the self-hosted GitLab CE instance this project already uses, per `docs/DEPLOYMENT.md`) hitting the route via `curl` daily. This avoids standing up a new always-on container for a once-a-day check. Alternative considered: a small independent loop added to the existing `bni-worker` container — rejected as a needless coupling between unrelated domains (subscription billing has nothing to do with BNI scraping) purely to avoid one new scheduled-pipeline config.

The job: find `ChapterModuleSubscription` rows (or simply chapters via `Chapter.subscriptionRenewalDate`) where the renewal date has passed, run the renewal charge per §2; on failure, set `Chapter.renewalPaymentFailedAt` per §8, then handle post-grace enforcement per §9's open item #2 once resolved.

## 5. Checkout flow changes (supersedes §7.1's `/pricing` design AND this doc's own earlier §5 — corrected 2026-07-03, then reversed again 2026-07-04)

**2026-07-04 correction — payment now gates login itself.** Confirmed explicitly ("they need to pay first! and after that only they can able to login!"), reversing the 2026-07-03 decoupling below. The mechanism keeps the useful part of that earlier decision (no separate pending-signup holding record) while restoring a real payment gate:

- **`/signup`** creates the `Chapter` (with `seatCeiling` from the chosen band) + `CHAPTER_ADMIN` `User` immediately, exactly as described below — but the `User` is created **inactive**. `chapterId` exists immediately, so the payment webhook has something real to attach a subscription to (this is why the 2026-07-03 "create it all up front" approach was kept even though the payment-gating decision reversed) — there is still no separate pending-signup table.
- The admin is walked directly into a first-purchase flow (real gateway charge for at least one module) **before** ever reaching `/login` — not deferred to after login as the paragraph below originally said.
- **On payment success**: the webhook creates the `ChapterModuleSubscription` row(s) *and* flips `User.status` to `ACTIVE`. Only then does `/login` actually work for that account.
- **Open item, not yet decided**: what happens to a `Chapter`/`User` created but never paid for (abandoned signup) — cleanup policy or indefinite inactive record.
- **Manually-created chapters are exempt from this gate** (`/admin/chapters` — see the self-service plan doc's "Existing manual flow" section) — Sasha's direct creation activates the login immediately, no payment required, since it's a trusted action rather than the unsupervised public flow.

**Superseded 2026-07-03 text, kept for history — do not build against this:** ~~Signup and payment are fully decoupled... by the time any payment happens, the chapterId already exists, so a webhook only ever needs to attach a subscription to a chapter that's already real.~~

- **`/pricing`** is still a **public, informational-only** page — the module catalog with per-member prices, browsed *before* `/signup`, no login required, no checkout UI. A "Get Started" CTA points to `/signup`.
- **In-app Billing page** (§7 below) is where every purchase *after* the first one happens — band upgrades, adding more modules later, renewals, payment history. The very first purchase now happens as part of the signup-to-activation sequence above, not on this page.

## 6. Entitlement enforcement — what changes, what doesn't

§7.1's four-layer enforcement (session/JWT `chapterModules`, `Sidebar.tsx` nav filtering, client route-guard, API-level `requireModuleAccess()`) is **structurally unchanged**. Only the query that resolves "which modules does this chapter currently have" changes:

**Before (§7.1, superseded)**:
```ts
const chapter = await prisma.chapter.findUnique({ where: { id: chapterId }, select: { plan: { select: { modules: true } } } });
return chapter?.plan?.modules ?? null;
```

**After (this plan)**:
```ts
const subs = await prisma.chapterModuleSubscription.findMany({
  where: { chapterId, status: "ACTIVE", currentPeriodEnd: { gte: new Date() } },
  select: { module: { select: { key: true } } },
});
return subs.map((s) => s.module.key);
```

Kronos's grandfathering (§7.1's "everything unlocked" safety net) becomes: seed one `ChapterModuleSubscription` row per module for Kronos with `currentPeriodEnd` set far in the future (or a dedicated `isGrandfathered` bypass in the query above, mirroring §7.1's original `Plan.isGrandfathered` flag) — exact mechanism to finalize during implementation, not a design risk.

**Gap found and resolved 2026-07-03**: decoupling signup from module purchase (§5) means a fresh chapter can genuinely own zero modules — which broke the assumption (baked into §7.1's original tier design and §7.3's checklist placement) that every chapter always has at least `traffic-lights`. Fixed at the source, in §7.1's module catalog: `traffic-lights`, `evolution`, and `/roles` (§7.2) are now `CORE_MODULES` — free, always-on for every chapter regardless of purchases, the same tier as `settings`/`members`. Only `scoring-system`, `profile-reviews`, `assignments`, `seating`, `slide-manager`, `layouts`, and `ppt-builder` remain real, paid, gateable `Module` rows. This means every chapter, from the moment they log in with zero purchases, has a working dashboard home page (Traffic Lights) and can reach the Getting Started checklist (§7.3) and manage LT logins (§7.2) — only the deeper tools require a purchase.

## 7. In-app Billing page (new — resolves gaps found in a post-hoc self-audit of this plan)

A dedicated, **always-visible top-level dashboard nav item** — "Billing" (working name; final label TBD at implementation) — explicitly **exempt from module-entitlement gating**, since it must stay reachable even for a chapter with zero purchased modules (otherwise a fresh chapter could never discover how to buy its first one). Decided via `ui-ux-pro-max` reasoning: not folded into the Getting Started checklist (§7.3 — that's a one-time dismissible nudge, this is a recurring "pay or lose access" concern) and not buried in a Settings tab (under-signals importance).

Consolidates everything a chapter admin needs for billing in one place:
- **Active modules list** — each with its current `ChapterModuleSubscription.status` and `currentPeriodEnd`.
- **Shared renewal date** (`Chapter.subscriptionRenewalDate`) and payment history (`SubscriptionPayment` rows).
- **Buy modules** — every `Module` not yet subscribed, priced live against `Chapter.seatCeiling` (checkbox multi-select, running total), "Purchase" triggers a real gateway charge exactly per §2/§3. This is the **same surface** used for a chapter's very first purchase (post-`/signup`, when they own zero modules) and every subsequent add — not two separate flows.
- **Member-band upgrade action** — see §8 below.
- **Billing warning banner detail** — the global banner (§8) links here; this page shows the full context (which threshold was crossed, when, what it costs to resolve).

### 7a. Module catalog — how the real `Module` rows come to exist (resolved 2026-07-04, gap resolution)

**Gap found**: unlike the `Plan` model it superseded (which had a full `/admin/plans` CRUD page and a migration seed step), nothing anywhere specified how the real `Module` rows (name, `pricePerMemberPerTenure`, currency, status for `scoring-system`, `profile-reviews`, `assignments`, `seating`, `slide-manager`, `layouts`, `ppt-builder`) actually get created. The Billing page's catalog had nothing to display.

**Resolution**: confirmed with the user — pricing changes rarely, so a full separate `/admin/modules` CRUD page (mirroring the superseded `/admin/plans`) isn't worth building. Instead:
- The migration that creates the `Module` table also **seeds all 7 real module rows** with actual names/starting prices (same pattern as seeding Kronos's grandfathered plan in §7.1).
- A **lightweight, self-service edit surface** — not a dedicated page, just an editable table (name, price, currency, status) reachable from `/admin/global-settings` or similar existing SUPER_ADMIN surface — lets Sasha tweak a price or retire a module herself without needing an engineer, without the full form/routes/polish a separate CRUD page would need.

## 8. Member-band overflow & renewal-payment-failure grace warnings (new)

Two distinct triggers, one shared warning mechanism — designed together via `superpowers:brainstorming` after the user introduced a grace-period requirement for band overflow, then confirmed the same pattern should also resolve the pre-existing "renewal payment failure" open item rather than inventing a second, different rule.

**Trigger A — member-band overflow.** A fixed **+2-member grace buffer** applies to every band tier (confirmed universal, not per-band-specific) — e.g. a chapter on a 50-60 band can carry 61-62 active members with zero friction. The moment active member count first exceeds `seatCeiling + 2` (e.g. member #63), `Chapter.seatOverflowWarningStartedAt DateTime?` is set. **Null `seatCeiling` (Kronos's grandfathered unlimited plan, and any other chapter Sasha explicitly grants free access to) never triggers this.**

**Corrected 2026-07-04** (gap resolution — supersedes the "hard cap" framing this section originally implied): there is no hard block anywhere, at `seatCeiling`, `seatCeiling + 2`, or any other threshold. Member creation is never prevented — see the self-service plan doc's "Member-limit enforcement" section for why (members are added by the BNI-fetch scraper, a background job with nobody watching in real time; hard-blocking it would silently drop real members' scores). This banner is the *only* mechanism that responds to overflow — there was never a companion hard-block to reconcile it with, that assumption in earlier drafts of this doc was itself the bug.

**Trigger B — renewal payment failure.** When the renewal-check job's charge (§4) fails, `Chapter.renewalPaymentFailedAt DateTime?` is set.

**Shared behavior for both triggers**:
- A **global warning banner renders on every dashboard page** (not just Billing) the moment either field is set — confirmed explicitly: must be visible even if the admin never navigates to Billing during the window.
- **2-day grace window** from the trigger timestamp, during which nothing is blocked — informational only.
- **Sticky, not live-reevaluated**: once triggered, the warning does **not** auto-clear on its own if the underlying condition later resolves itself (e.g. the over-limit member gets removed, dropping the count back under `seatCeiling + 2`). It only clears when the admin takes the actual resolving action — purchasing the band upgrade (Trigger A) or a successful renewal charge (Trigger B). Confirmed explicitly: "once triggered it must be resolved by upgrading."
- **Band-upgrade charge** (resolves Trigger A): prorated **delta only** — `(newBand.upperBound − oldBand.upperBound) × pricePerMemberPerTenure`, summed across every active module, prorated to the remaining time until `Chapter.subscriptionRenewalDate`. This is the exact same formula §2 already uses for mid-cycle module additions, just driven by a seat-ceiling delta instead of a new module — confirmed explicitly ("pay for the 10 members only, not the entire band... payment is only for the remaining days"). No second pricing mechanism. On success: `Chapter.seatCeiling` updates to the new band's upper bound, `seatOverflowWarningStartedAt` clears.

**⚠️ Open item, explicitly deferred by the user ("I don't have an answer for this, I'll answer it later")**: what happens once the 2-day window lapses with **no** resolving action taken, for *either* trigger. Candidates raised but not chosen: (a) block only the specific offending action — new-member-add for Trigger A, presumably module access for Trigger B — while leaving everything else untouched; (b) restrict full dashboard access; (c) no hard enforcement at all, just an indefinitely-escalating warning. **Do not implement any post-grace enforcement until this is answered** — everything else in §7/§8 (banner, 2-day window, sticky state, upgrade pricing) can be built and shipped independently of this one unresolved piece.

## 9. Open items — explicitly flagged, not assumed

| # | Item | Why it's unresolved |
|---|---|---|
| 1 | **Payment gateway confirmation** | Razorpay proposed (India/UPI fit), carried forward from earlier discussion, but not re-confirmed by the user specifically for this real-billing pass. Confirm before implementation. |
| 2 | **Post-grace enforcement action** (supersedes the old "renewal payment failure handling" item — now partially resolved, see §8) | The 2-day warning-before-enforcement pattern is locked for both member-band overflow and renewal-payment failure. What enforcement (if any) kicks in *after* those 2 days is explicitly deferred by the user — see §8's open item. |
| 3 | **Proration month-rounding rule** | "Months remaining" needs an exact rule (round up? round down? charge by exact days rather than whole months?) for the mid-cycle-addition formula in §2, and now also for the band-upgrade delta charge in §8. |
| 4 | ~~In-app "add a module" UI~~ | **Resolved by §7** — the new Billing page is the single surface for first purchase and every subsequent module add. |
| 5 | **GST / tax handling** | TechnoDoc Solutions is an Indian business; whether GST needs to be calculated/invoiced on top of the module prices, or prices are already GST-inclusive, hasn't been discussed. Matters for both the pricing display and the payment gateway's invoicing features. |
| 6 | **Cancellation** | `SubscriptionStatus.CANCELLED` exists in the model but no flow for a chapter admin to voluntarily cancel a module before its renewal date has been designed. |

## Post-approval documentation plan

- Update `docs/plans/2026-07-03-enterprise-multi-chapter-platform.md` Feature Log: add §7.4 (this plan), and mark §7.1's Plan/tier/checkout sections as superseded with a pointer here.
- Amend the header of `docs/plans/2026-07-03-self-service-signup-and-plan-entitlements.md` to point to this doc for the pricing/Plan/checkout portions (already done — see this doc's header).

## Changelog

- **2026-07-03 (later same day)**: Corrected §5 — signup and payment are decoupled (signup provisions the account immediately with zero modules; all real purchasing, first and subsequent, happens post-login on the new Billing page). Added §7 (Billing page) and §8 (member-band overflow + renewal-failure grace warnings, with a 2-day warning window before any enforcement). Consolidated the old "renewal payment failure" open item with the new band-overflow enforcement question into one shared, still-open item (§9 #2). Marked the "in-app add a module" open item resolved.
- **2026-07-03 (gap-analysis pass)**: Found and fixed a real conflict between today's §5 correction and §7.1/§7.3 — a zero-module chapter had no accessible landing page. Fixed by reclassifying `traffic-lights`, `evolution`, and `/roles` as `CORE_MODULES` (free/always-on) in §7.1's module catalog. Also corrected §7.1's own doc, which still described password collection happening on `/pricing` (stale — password is now part of `/signup`, per today's §5).
- **2026-07-04 (multi-doc gap-resolution pass)**: A dedicated audit across all 5 platform planning docs found ~15 confirmed/high-confidence gaps; five were resolved in this session (see each doc's own inline "Corrected 2026-07-04" notes for detail): (1) member creation is never blocked anywhere — §8 Trigger A's implied hard-cap reconciliation was itself the bug, removed; (2) the `Module` catalog now has a real path to exist — migration seed + a lightweight edit surface, not a full separate admin page (new §7a); (3) manually-created chapters now default to zero modules like everyone else, with an explicit "grant free access" toggle for deliberate comping, rather than a blanket grandfathered default; (4) the member-band list is now a finite ladder with no open-ended/unlimited option (self-service plan doc); (5) **payment now gates login itself** — §5 is corrected again, reversing this doc's own 2026-07-03 decoupling decision (new open item: cleanup policy for abandoned/unpaid signups). Two gaps were explicitly deferred by the user for a later session: LT_MEMBER's access boundaries still aren't wired into real nav/route-guard code, and the Getting Started checklist's "add members"/"assign roles" steps still point at the wrong actions/pages.
