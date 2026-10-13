# BNI additional requests: isolation, billing, layouts and Showrunner RCA

> **Status:** Investigation and delivery design. These findings were checked against live `4140c98a` and its deployed source ancestry. This audit did not modify application code, subscriptions, payments, vouchers, accounts or live configuration.
> **Delivery:** Independent fixes progress in parallel under the existing authorization to review, merge, deploy and verify live. Coordinate shared authorization, billing, profile and PPT files. Each included issue needs its own completion receipt.
> **Parent plan:** [BNI permanent fixes](2026-10-02-bni-permanent-fixes-rca-and-plan.md). This adds B12–B19 and extends the existing B04/B06/B07 scopes.

**2026-10-03 handoff:** [parallel delivery](2026-10-03-bni-parallel-execution-and-handoff.md) supplies exact quote endpoints/shared interfaces and release ownership. [Profile preservation](2026-10-03-bni-profile-data-preservation-plan.md) is mandatory for all changes. Calendar proration is now owner-resolved; no implementation occurred during planning.
> **TDD revision:** 2026-10-03. The [implementation matrix](2026-10-03-bni-tdd-implementation-matrix.md) specifies exact source/test paths, fixtures, expected assertions and commands for all 19 requirements. It also records verified Zoho webhook handling; one failed attempt on an active session must not finalize the checkout or release its voucher reservation.

## 1. Requirements and current verdict

| ID | Request | Current verdict | Evidence level |
|---|---|---|---|
| B12 | Chapter isolation and Super Admin caching | **Broken; highest priority.** Legacy PPT APIs disclose data without login; several authenticated API families omit chapter authorization for LT users. Browser cache also survives account changes. | Anonymous live GET plus source audit. |
| B13 | ₹5,000 PPT setup service | **Missing.** Plan Management works, but the service does not exist and normal plans bill per member per tenure. | Live catalog/Admin page plus pricing/schema audit. |
| B14 | Configurable vouchers throughout Purchase Modules | **Partly working; editor selection broken.** Ordinary DB-scoped pricing works. Clicking a module checkbox crashes the editor; quoting, upgrades and redemption integrity also need repair. | Live browser crash, order/configuration and focused checks/source audit. |
| B15 | Current PPT preview and linked layout editing | **Partly working.** Per-slide linking exists. Layouts' Preview is disabled; preview and download resolve some selected layouts differently. | Live disabled control, layout configuration and source audit. |
| B16 | Card payment and payment completion | **Cards requested by checkout; actual card success unverified.** Audited successful payments were UPI. Two paid provider sessions remain pending in the application. | Read-only Zoho session/payment records plus source audit. |
| B17 | Existing member's own Showrunner login | **Feature exists but requested access is incomplete.** No Showrunner account is provisioned in either audited chapter. Layout writes are denied; account revocation is unreliable. | Live counts plus permissions/authentication source audit. |
| B18 | High checkout total becoming ₹1 | **Cause confirmed.** Today's coupon sets the unrestricted eligible cart's final total to ₹1. That is the stored configuration's result. Server quoting, UI explanation and payment completion still need work. | Live order, voucher and Zoho records. |
| B19 | Purchase other modules after signup | **Existing and live; end-to-end settlement still needs repair.** Billing offers missing active modules and an enabled checkout button. Server ownership checks, expired-module handling, voucher consistency and renewal dates need completion. | Authenticated live Billing pages/catalog plus source audit. |

### Owner decisions supplied during this audit

- PPT setup costs **₹5,000 once per chapter**, is **optional**, and can be purchased later when support is needed. It is always **excluded from voucher discounts**.
- Vouchers must support one module, several modules or all eligible modules; one use, multiple uses or unlimited use; optional validity dates and the configured discount calculation. Admin chooses those rules. Do not replace this flexibility with a forced Traffic Lights-only policy or forced disabling of test-named codes.
- Showrunner uses an **existing chapter member's own login**. An external operator account is not requested.
- Showrunner has **no profile approval permission by default**. VP has approval by default; Admin may explicitly enable or disable VP/Showrunner approval through the chapter policy. Admin always retains approval authority. Grant that specific permission rather than granting an unrelated administrative role.
- Preserve the prior chapter-specific OTP, layout, media and seating requirements. All completed fixes must survive redeployment.
- Every active, released catalog module skipped at signup can be purchased later through the authorized chapter's Billing/Purchase Modules flow. The optional setup service shares this entry point under its one-time rules.

## 2. B12 — Chapter isolation and account cache

### Confirmed RCA

1. An anonymous browser GET to `/api/ppt/members` returned HTTP200 and **188 member records**, including the `profile` field. This equals the two audited chapters' active-member totals. `/api/ppt/stats` also returned HTTP200 without a session. The audit retained counts/field names only.
2. `src/app/api/ppt/route.ts` proxies legacy save/upload/generate/read operations without authentication. `/api/ppt` is excluded from the middleware matcher. Its related members/stats/seating routes lack appropriate authentication and chapter scope.
3. The legacy Flask flow uses one global `meeting_data.json`. A login check alone cannot isolate it: chapter users would still read or replace the same backing data.
4. Several chapter route families run `userMayAccessChapterRoute` only when the user is `CHAPTER_ADMIN`. An `LT_MEMBER` falls through that conditional. Examples include slide definitions/sections/content, themes, public-token changes, activity data and BNI credential routes. These are source-confirmed authorization gaps; destructive requests were not attempted live.
5. The single-slide preview checks that a session exists, then accepts an arbitrary `chapterId`. Several other routes use a first-active-chapter fallback when scope is missing.
6. A shared React Query client keeps data for minutes across login/logout. Identity-sensitive keys such as chapters, users and profile are not scoped by the authenticated actor, and the client is not consistently cleared on account changes.
7. Supporting-chapter self-service can grant an unowned active chapter and copy credentials/subscriptions. Under the requested isolation rule, additional access requires an explicit Super Admin grant.
8. Correct-password login automatically reactivates an inactive account. Existing JWTs are not universally checked against live account status. This undermines revocation as well as Showrunner controls.

The known public slug alias defect is another issue within B02. Wrong URL resolution and missing authorization each require a fix; neither is resolved by clearing browser cache alone.

### Required permanent changes

- [ ] Inventory every chapter read/write, preview, job, download and upload boundary. Record intended public routes separately with explicit allowed fields and chapter ownership.
- [ ] Introduce one mandatory server guard that validates the active authenticated user, direct/granted chapter access and required action capability. Apply it to all roles; Super Admin retains deliberate access with an explicit target chapter.
- [ ] Require an explicit chapter context. Remove first-active/default-chapter fallbacks from multi-chapter operations.
- [ ] Retire the generic legacy proxy and move remaining `/ppt-builder` consumers to the existing chapter-bound database/job flow. Protect any transitional route before it reaches Flask. Eliminate global meeting data as a multi-chapter source of truth.
- [ ] Bind nested member, slide, submission, layout, asset and job IDs to the authorized chapter. A valid ID from another chapter must not pass because the route itself contains an allowed chapter ID.
- [ ] Stop automatic self-grants and copying of BNI credentials. Additional chapters are granted explicitly by Super Admin and remain individually scoped.
- [ ] Reject inactive/revoked users. Check live user status and current capability on sensitive API actions; ensure old sessions lose access after revocation.
- [ ] Scope identity-sensitive caches and stored chapter choice by user and authorization version. Clear sensitive queries on logout/account change; cancel stale requests and avoid rendering the previous chapter while the next one loads.
- [ ] Enable the currently skipped P0 PPT security tests and expand them into an API authorization inventory. Public profile/scorecard behavior remains governed by its explicit publishing/OTP rules; private member profile/administration data must not be exposed through public legacy APIs.

**Affected files:** `src/lib/chapter-access.ts`, authentication/session configuration, `src/app/providers.tsx`, `src/contexts/ChapterContext.tsx`, identity-sensitive hooks, all affected chapter/PPT API routes, `src/middleware.ts`, `ppt-service/app.py`, and existing PPT job authorization helpers.

**Acceptance:** anonymous protected reads fail; Chapter A Admin/LT/Showrunner cannot read, mutate, preview, upload into or download Chapter B resources; Super Admin switches chapters without stale data; changing users in one browser renders no prior Super Admin results; revocation immediately denies protected operations; public links resolve exactly to their intended chapter. Exercise API-level denials rather than inferring isolation from hidden navigation.

## 3. B13 — Optional ₹5,000 PPT setup service

### Confirmed RCA/current state

Plan Management loads successfully and the live catalog contains Traffic Lights, Presentation Suite and inactive Reports. There is no setup service. `Module.pricePerMemberPerTenure` is currently the only pricing model, and checkout multiplies it by the chapter's seat count. Entering ₹5,000 there would produce ₹5,000 × members.

Module subscriptions also drive page entitlement and recurring renewal. The existing `Chapter.pptSetupCompletedAt` tracks completion of an onboarding wizard and was backfilled for old chapters; it is not proof of a purchased setup service.

### Required service contract

| Property | Value/behavior |
|---|---|
| Catalog key | `ppt-setup-service` |
| Name | `PPT Setup & Chapter Branding` |
| Price | ₹5,000 INR, once per chapter |
| Selection | Optional beside a PPT purchase; available later in Purchase Modules to a chapter with PPT |
| Voucher eligibility | Always false, including an all-modules voucher |
| Renewal/seat upgrade | Excluded; changing member count does not change the fee |
| Entitlement | Does not grant PPT access, create a recurring subscription or add a plan key |
| Purchase persistence | Unique chapter/service purchase, linked to the verified checkout and payment audit |
| Fulfilment | Paid/requested and fulfilled are distinct states; an authorized operator records completion |

Suggested description: “One-time assistance configuring chapter branding, linked slide layouts and Slide Manager settings, with a presentation preview/export check and handover of the setup.” Keep the displayed ₹5,000 consistent with the existing tax treatment; this request introduces no new tax rule.

### Required changes

- [ ] Add a typed billing model: existing `PER_MEMBER_PER_TENURE` and new `ONE_TIME_PER_CHAPTER`; store setup `oneTimePricePaise=500000`, `requiresModuleKey=ppt`, `voucherEligible=false`. Convert the Admin's displayed ₹5,000 once; recurring legacy prices remain decimal INR until the quote conversion boundary. Subscription seeding selects recurring billing models only.
- [ ] Extend Plan Management form/API/table to display the correct price basis, description and service relationship. Seed/update this service idempotently at exactly ₹5,000.
- [ ] Add a dedicated setup-service purchase record with a unique `(chapterId, moduleId)` and payment/order/fulfilment audit. Do not reuse wizard completion or module subscriptions as a paid marker.
- [ ] Offer the service at initial purchase and later. Never auto-select it. Selecting it requires PPT in the cart or a valid existing PPT entitlement; removing PPT from the same cart must not leave a misleading unsupported purchase.
- [ ] Quote it once as an immutable non-discountable line. After verified settlement, record it atomically. A repeated callback or concurrent purchase cannot charge/record it twice.
- [ ] Exclude it from subscription seeding, JWT plan keys, renewal and seat-upgrade calculations. Existing customers are not automatically charged; they may opt in later if they have not bought it.
- [ ] Show Purchased/Requested/Fulfilled state and a clear Admin fulfilment view. Preserve payment history if the service is later hidden in the catalog.

**Affected files:** Prisma schema/migration; module APIs/hooks/forms; Plan Management; public catalog and `PurchaseStub`; checkout quote/create/settlement; subscription seeding/renewal and plan-key derivation.

**Acceptance:** with any member count, the service is exactly ₹5,000; a ₹1 voucher can reduce eligible subscription lines while this service remains ₹5,000; optional omission leaves PPT purchasing functional; later purchase succeeds once; repeated callbacks/parallel attempts do not create a second purchase; no renewal or seat upgrade charges it; payment completion survives restart.

## 4. B14 — Flexible vouchers and Purchase Modules

### What already works

The DB model already exposes discount type/value, module/chapter restrictions, usage limits, dates, minimum cart/module requirements, caps and a custom formula. `computeVoucherCartTotal` correctly preserves full-price ineligible modules in ordinary cart pricing. A passing focused test proves a Traffic Lights-only ₹1 voucher leaves PPT at full price.

An empty module restriction currently means the entire eligible cart. That explains today's `TEST1RS` result and is a supported business choice, provided Admin intentionally chooses it and protected setup charges remain excluded.

### Confirmed gaps and remaining evidence

- Client voucher paths recognize certain code names and attach hardcoded rules, while the server resolves DB rules first. Preview can disagree with the saved voucher.
- Some UI copy says vouchers apply only to Traffic Lights, despite configurable PPT/multi-module/all-module scopes.
- Seat-upgrade checkout uses separate whole-cart discount logic, so an eligible-module restriction can be ignored.
- Custom-formula evaluation differs between validation/preview and eligible cart pricing. Settlement does not preserve a complete immutable formula/discount allocation.
- Limits are checked before payment against completed orders, then incremented after payment without an atomic quota claim. Two orders can consume a one-use voucher concurrently.
- Admin APIs accept arbitrary module/chapter identifiers and insufficiently validate date ordering and formula changes. Redeemed vouchers can be deleted, losing their readable configuration history.
- B04's selection failure was reproduced live: clicking a module checkbox replaces the editor with “Something went wrong” and React error185. No HTTP404 occurred. The row's `onClick` and Checkbox's `onCheckedChange` both invert the same selected state. Radix's hidden form input emits a bubbling click when controlled checked state changes; the row toggles again, causing another controlled change and emitted click. The cycle reaches React's maximum update depth. The same handler structure exists on chapter rows. [React error185](https://react.dev/errors/185) identifies the update-loop failure.

### Required changes

- [ ] Make the server's saved voucher rules authoritative in Admin simulation, Purchase Modules quote, checkout and settlement. Resolve one normalized voucher code through one rule evaluator.
- [ ] Replace clickable-row inversion with one controlled Checkbox handler that assigns the requested boolean state. Use an associated label for row/text activation; no second row handler may mutate selection when the hidden form input bubbles. Apply the same structure to module and chapter rows. Verify checkbox, label and keyboard selection/deselection each update once without unmounting the editor.
- [ ] Make `All eligible modules` versus selected modules explicit in the editor. Store `applicableModuleKeys` as Module.key strings and `applicableChapterIds` as chapter UUIDs; validate each independently. Support one/many/all modules and one/many/all authorized chapters. Prevent an empty selected-only list from accidentally meaning all; migrate recognized legacy IDs to keys and flag unknown values without widening scope.
- [ ] Preserve all configured calculation types with clear labels: eligible cart's final price, percentage discount, amount off, or a validated restricted formula. Keep legacy formula inputs/results/literals in decimal INR under `INR_V1`, convert quote paise to INR once and round the result back to paise once. Support optional caps/minimums and explicit one-use, N-use or unlimited global/per-chapter limits.
- [ ] Allow optional start/end dates; validate ordering and use a deliberate timezone in the editor. Preserve one-time/N/unlimited global and per-chapter limits independently.
- [ ] Mark setup as non-discountable before applying any voucher scope. An all-modules voucher covers all eligible lines, never the setup fee.
- [ ] Use the same line model for normal purchase, add-ons and prorated seat upgrades. Show eligible lines, untouched lines, discount, applicable trial/tenure and final payable amount explicitly.
- [ ] Remove code-name-based client shortcuts and production fallback vouchers that bypass Admin configuration. Preserve any legitimately configured DB voucher, including an intentionally configured ₹1 final-price voucher.
- [ ] Introduce a normalized redemption/reservation record with expiry and an atomic global/per-chapter claim. Prevent two accepted orders from exceeding a quota before collecting funds. If an already-paid exceptional order requires review, record it for reconciliation instead of silently losing its payment.
- [ ] Keep checkout snapshots of rule version and allocations; retire redeemed vouchers through status/versioning rather than erasing history.
- [ ] Cover clearing/changing the voucher, changing modules/chapter, valid/expired/future vouchers and failure/retry without consuming extra redemptions.

**Affected files:** voucher Admin page/APIs/schema, public validation, `voucher-pricing.ts`, `voucher-formula.ts`, `billing/voucher-chapter-uses.ts`, `PurchaseStub`, shared quote/create-order/settlement.

**Acceptance matrix:** single module; two eligible modules plus an ineligible line; all eligible modules plus setup; one-use/N/unlimited; global/per-chapter limits; no dates/start/end/both; fixed/percentage/flat/formula; add-on/seat-upgrade; expired/disabled/unknown; simultaneous orders and repeated callbacks. For every case, displayed total, stored quote, provider charge and payment allocations agree exactly.

## 5. B15 — Preview the current PPT and edit its linked layout

### Confirmed RCA/current state

Slide Manager already stores `SlideDefinition.masterLayoutId` and opens the exact layout using `layoutId`. Generation supports per-slide override, chapter-selected source and blank fallback. Slide Manager also has a rendered single-slide preview path.

Layouts' live Preview control is disabled and labeled “coming soon.” Its canvas is an editor preview rather than the actual slide rendered with chapter data. The preview endpoint reads `activeLayoutSnapshot` without resolving `pptLayoutOption`, while export honors the selected option; built-in selections can therefore preview differently from the downloaded deck. Editing a master layout also does not update its applied snapshot until Apply is performed.

Live layout configuration: `test-kronos` has 27 saved layouts, an active custom snapshot and one explicitly assigned slide; `kronos` has 27 layouts, no active snapshot and no per-slide assignments. These are current configuration facts, not a claim that every edit/export has been verified.

### Required changes

- [ ] Use the existing chapter layout resolver for all preview/export paths. Resolve the exact chapter, presentation/slide, selected option, per-slide override and applied snapshot consistently.
- [ ] Pass `slideId`/`slideKey`, chapter and originating presentation context into Layouts from Slide Manager. Provide an obvious return link to that same slide.
- [ ] Enable Preview Actual Slide with approved current chapter data and the effective layout; add a selected presentation preview action in Slide Manager. Render through the same PPT service/data contract used for download.
- [ ] Display current PPT layout, editing layout, per-slide override, unsaved state and saved-but-not-applied state, incorporating B06.
- [ ] Require an explicit preview choice for unsaved edits: saved/applied preview by default, clearly labeled draft preview when requested. An unsaved preview must not silently apply or change the chapter.
- [ ] Apply changes to the intended scope and preserve explicit per-slide assignments when changing the chapter-wide layout.
- [ ] Enforce B12 chapter/asset authorization and B07/B08 approved-media/geometry contracts in both preview and export.

**Affected files:** Slide Manager page; Layouts page/editor/toolbar/hooks; `chapter-layout-injection.ts`; preview-slide route; generation routes; preview and renderer tests.

**Acceptance:** open a specific slide's layout, edit/save/apply, preview that actual slide and download it; content and geometry match. Cover built-in/custom/per-slide override, saved versus unsaved edits, chapter switch and another chapter's layout ID. No Apply or save happens merely by opening a preview.

## 6. B16 — Cards, settlement and paid-order recovery

### Verified current state

Checkout requests `card`, `upi` and `net_banking`. Read-only Zoho retrieval confirms those allowed methods in the two most recent sessions. The three audited successful payments were **UPI**, so no successful card transaction is established by this audit. The current app uses live credentials/test mode false.

The 2 October **14:28:42 IST** Kronos order and the 1 October **15:34:32 IST** test-kronos order are **succeeded** in Zoho at ₹1.00 with matching order reference/session/currency. Both application orders remain **pending** without a recorded payment ID. The September completed order was also UPI.

### Confirmed code defects; incident root cause still open

- Verification accepts a client-supplied `bypassPayment` flag and can provision without an authenticated server-owned free order.
- A nonempty request `moduleKeys` overrides the stored paid order's module selection.
- Verification does not consistently bind requested chapter, pending order, provider payment/session, amount, currency and customer authority before provisioning or returning auto-login.
- The provider lookup fallback recognizes `captured/success/paid` but omits Zoho's actual `succeeded` status. Its current success check also lacks complete order/amount binding.
- A valid signature alone is accepted without a consistent successful-payment-state check. An authentic failed/in-progress result must not provision a paid entitlement.
- Fulfilment relies on the browser reaching a return/verification path. No working signed payment webhook/reconciliation completion is established by the audit.
- The source contains redirect HMAC handling and an atomic pending-to-processing update, but those checks alone do not close the above gaps.

The exact reason the two live callbacks did not complete is not yet reproduced. Selected last-24-hour log markers were absent. Do not claim a signature mismatch caused these specific pending orders, and do not charge them again to test recovery.

### Required changes and card verification

- [ ] Use one server-owned immutable checkout snapshot. Derive chapter, user, modules/service, amount, currency, entitlement periods and allocations from it; reject client overrides.
- [ ] Require appropriate chapter billing authority for add-on/seat upgrades. For pre-login onboarding, use a chapter-bound, expiring onboarding capability rather than an arbitrary chapter ID.
- [ ] Remove the client bypass. A valid zero-price quote still creates a server-owned order, passes quota/authorization checks and settles atomically using that persisted order.
- [ ] Verify the redirect signature or authoritative provider result, normalize documented success/failure/in-progress statuses, and bind provider account, payment, session, reference, amount/currency and chapter before activating anything.
- [ ] Add a signed Zoho webhook plus an idempotent reconciliation worker/recovery action. Browser redirect, webhook and reconciliation call the same settlement function; duplicate/reordered events cannot duplicate entitlement, service purchase or voucher redemption.
- [ ] Recover the two existing paid/pending orders only after their bindings and persisted pricing are reconciled. Preserve the original paid reference and avoid another collection or fabricated payment history.
- [ ] Confirm merchant card availability and use Zoho sandbox credentials/account configuration for success, authentication failure, decline, cancel and retry scenarios. Make API, hosted-checkout URL and widget environment agree; the current fixed-host helper does not demonstrate a verified sandbox environment contract. Verify merchant namespace/credentials as well as documented origins because providers may share a host. Never use sandbox card details on the current live account.
- [ ] Cover signature tampering, wrong chapter/order/session/amount/currency, attempted module injection, duplicate callbacks, closed browser and provider success with local failure. Refresh session plan keys after valid completion.
- [ ] Perform an operator-entered live card checkout after sandbox/reconciliation checks; the operator enters card details in Zoho. Record only method/status/order/amount, never PAN/CVV.

**Affected files:** public signup create-order/verify and return page; `src/lib/zoho/`; shared checkout quote/settlement helpers; checkout/redemption/service schemas; signed webhook/reconciliation routes; authentication/session entitlement refresh.

**Acceptance:** a real card success is settled exactly once, a decline/cancel grants nothing, UPI continues working, paid pending orders recover without charging again, and every fabricated cross-order/client-bypass request is rejected. Passing helper unit tests is not a successful card checkout.

**Provider references:** [Zoho hosted checkout](https://www.zoho.com/in/payments/developerdocs/web-integration/hosted-checkout/) documents signed redirects and session/webhook recovery; [Zoho sandbox testing](https://www.zoho.com/in/payments/developerdocs/sandbox/testing/) documents card success/failure testing. Keep actual statuses and signing fields aligned with those contracts.

## 7. B17 — Member-linked Showrunner and delegated approval

### Confirmed RCA/current state

Roles & Logins can create an `LT_MEMBER` linked to an existing member and assign Showrunner. The existing preset includes `/showrunner`, `/slide-manager`, `/seating` and `/layouts`. Meeting build and seating edits/shuffle/publish have Showrunner support. Neither audited chapter currently has an LT/Showrunner account.

The requested capabilities do not line up: master-layout writes require Chapter Admin, the preset omits slide rules, approval is hardcoded to VP/Admin, and inactive accounts reactivate on password login. Sidebar visibility alone cannot enforce the requested access.

### Required permission contract

| Page/action | Default Showrunner access |
|---|---|
| Showrunner meeting build; Slide Manager; PPT generation/download | Read/edit/build for the assigned chapter |
| Layouts and linked template/media assets | Create/edit/apply/archive within the assigned chapter |
| Seating | Member selection, locks, import, shuffle and publish within existing rules |
| Slide Rules | Configure PPT-specific recognition/meeting rules for the assigned chapter |
| Profile Reviews/approval | No approval access by default; enabled only by an explicit chapter Admin grant |
| Roles, chapter administration, billing, credentials, global Admin | No entitlement from the Showrunner designation |

### Required changes

- [ ] In Roles & Logins, choose an active existing chapter member and create/reuse their own member-linked login. Prevent duplicate accounts and cross-chapter member links. No account/member is selected by this audit.
- [ ] Apply one PPT-edit capability preset consistently to pages and API actions. Check live status, designation/capability and target chapter through B12's mandatory guard.
- [ ] Add Admin-controlled `profile.review.approve` through `Chapter.settings.profileReviewApprovalRoles`, default `['vp']`; Admin always retains authority. Admin may enable/disable VP or Showrunner. A nonempty allowedPages list must not accidentally remove default VP authority, and a page grant alone cannot bypass the action policy. Record changes atomically in `ChapterPermissionAudit`; apply current policy/designations to direct page/API requests and old sessions.
- [ ] Do not grant VP or Chapter Admin wholesale to work around a missing PPT permission. Grant only the requested action, including the existing profile-review approval operation when delegated.
- [ ] Separate inactive/revoked status from login success. Revocation removes capabilities for existing sessions; preserve member/history records.
- [ ] Provide the existing password/reset flow without sending credentials during this audit. Provisioning should expose a clear active/inactive account state and chapter/page permission list.

**Affected files:** Roles & Logins page/preset; LT-user APIs and validation; chapter settings API and permission audit schema; auth/session handling; route/navigation protection; master-layout and Slide Manager APIs; seating authorization; profile-review permission guard/tests. Exact paths and assertions are in B17 of the TDD matrix.

**Acceptance:** the member signs in with their own account and can perform every listed PPT operation only in their chapter; no global/billing/credential access; profile approval denied by default, works after Admin grant and stops after revocation; another chapter's direct API requests fail; an inactive login stays inactive.

## 8. B18 — Explain and reconcile the ₹1 checkout

### Exact incident evidence

- Order: `ORD-6F3D5CCD3EFB7D2B`, Kronos, created **2 October 2026 at 14:28:42 IST**, matching the supplied “post 2PM” window.
- Paid subscription lines: Traffic Lights at ₹72 × 100 = **₹7,200**; Presentation Suite at ₹150 × 100 = **₹15,000**. Undiscounted total: **₹22,200**.
- Voucher: DB `TEST1RS`, `FIXED_TOTAL`, value **1**, empty module/chapter restrictions, no trial-tenure override. It replaces the whole eligible cart's total with **₹1**.
- Stored order and Zoho session/payment amount: **₹1.00 INR**. Provider status: **succeeded**, method UPI. Application status: **pending**.

Thus the low amount follows the saved voucher configuration. It is not evidence that the gateway changed a ₹22,200 charge. The inconsistent payment completion and unsafe verification boundary are real additional defects covered by B16.

### Required changes

- [ ] Display the exact Admin-configured voucher behavior: final eligible price versus amount off, eligible module names, untouched charges and tenure. Do not describe an all-module voucher as Traffic Lights-only.
- [ ] Obtain one server-authoritative quote after chapter/modules/voucher change. The displayed final total, order and provider session must use that same versioned quote.
- [ ] Persist original subtotal, discount, non-discountable setup, final amount and line allocations in integer paise; allocate rounding deterministically so line sums equal the charged amount.
- [ ] Keep legitimate arbitrary voucher rules working. Require Admin configuration for live codes and remove hidden code-name behavior. A configured ₹1 full-cart voucher remains a deliberate valid option.
- [ ] Compare this and other low-value orders to their actual saved rule snapshots. Do not rewrite past amounts or impose a new voucher scope on a payment already collected.
- [ ] Complete B16's audited recovery, then verify normal full-price, eligible-only discount, all-module final-price and setup-inclusive carts through the same settlement flow.

**Acceptance examples:** with current Kronos prices, TL-only final-price ₹1 plus PPT = **₹15,001**; a full-subscription final-price ₹1 plus optional setup = **₹5,001**; no voucher with both subscriptions plus setup = **₹27,200**. These are quote/contract test cases, not payment attempts made during this audit.

## 9. B19 — Buy additional modules after signup

### Verified current behavior

The later-purchase feature already exists at `/<chapterSlug>/billing`, linked as Billing in navigation. `BillingPurchase` renders `PurchaseStub` with `purchaseContext="addon"` and the selected chapter ID. It loads the active catalog, removes owned module keys and allows missing modules to be selected even when they were not available at signup. Checkout already accepts the addon context and returns to the chapter's Billing page.

Authenticated live checks on `4140c98a`:

| Chapter | Catalog-reported active subscriptions | Later-purchase options | UI result |
|---|---|---|---|
| Kronos | None | Traffic Lights and Presentation Suite | HTTP200, two selection controls, payment button enabled |
| test-kronos | Traffic Lights | Presentation Suite | HTTP200, one selection control, payment button enabled |

These checks exercised the page/catalog and did not click payment, create a session or purchase a module. The payment-completion defects in B16 prevent claiming the entire buy-and-activate flow is working.

### Confirmed remaining causes

- The UI filters owned keys, but the server does not consistently reject an already-owned module or a stale/tampered cart. Unknown/inactive keys can be silently dropped rather than producing a precise quote error.
- `activeModuleKeys` is derived from subscription status alone; expiry/renewal state is not part of that catalog decision. An expired ACTIVE record can incorrectly hide a needed renewal/purchase.
- Addon UI and checkout use code-name/trial restrictions and copy that can disagree with Admin-configured voucher scopes. B14 must make the same configured voucher work across eligible initial and later purchases.
- Current settlement starts a new full tenure and overwrites `chapter.subscriptionRenewalDate` whenever any ordered module is activated. Buying one module later can change the chapter-wide overdue behavior without extending the existing modules' own expiry dates.
- Catalog/settings/page-map updates, user/session plan keys and navigation need to refresh after verified activation. An available Buy option alone is not proof that the purchased pages unlock correctly.

### Required permanent behavior

- [ ] Keep the existing chapter Billing route and make its label/action explicitly identify Purchase Modules. It remains accessible to chapter billing operators even when no paid module is active or the chapter is overdue; Showrunner membership alone grants no billing access.
- [ ] Offer every active released module that the chapter has not purchased. A new catalog module becomes available there without a chapter-specific code change. Inactive/unfinished modules, such as the current Reports entry, remain unavailable until activated for release.
- [ ] Show Active, Available to buy, Expired/renewal required and Purchased one-time service as distinct states. Resolve them from authoritative subscription dates/service records under the existing grace policy.
- [ ] Let the chapter select one or several available modules; charge only the chosen lines. The setup service stays optional, one-time and non-discountable when bought initially or later.
- [ ] Authorize the requested chapter on the server. Validate every selected module, required entitlement and ownership state during quote creation and settlement. Reject duplicate, unknown, inactive and stale selections explicitly; protect concurrent purchase attempts.
- [ ] Apply B14's Admin-configured voucher rules equally to eligible initial and later purchases. Preserve module scope, limits, dates and any configured trial duration on the affected lines.
- [ ] Snapshot each selected line's amount, period start/end and existing subscription state. Buying a new module must preserve unselected modules' entitlements, expiry dates and payment history.
- [ ] Finish B16's secure settlement and refresh the catalog, chapter subscription state, session plan keys and permitted navigation after success. Failure/cancellation/retry must not activate anything prematurely or create another charge automatically.
- [ ] Make an optional later setup purchase available to an existing PPT customer without requiring another PPT subscription purchase.

### Billing-period decision — resolved2026-10-03

The owner specified actual remaining-day proration, with six-month tenures Apr–Sep and Oct–Mar. Current code charges a full tenure; the new quote must use fixed calendar boundaries in Asia/Kolkata and actual day counts. Preserve existing collected amounts/paid periods rather than rewriting history.

The owner clarified this applies to first/signup purchases too. Buying in November uses only the remaining actual days of Oct–Mar. Keep the configured module price as the full six-month basis; do not edit catalog prices each month or use5/6 as a monthly approximation. Both purchase contexts use the same quote service. Setup always remains₹5000.

- Fixed windows are `[Apr1,Oct1)` and `[Oct1,Apr1)`, using the purchase/effective-start day through the day before the boundary. Price is `HALF_UP(fullTenureLinePaise × remainingDays / tenureDays)`, retaining paise and actual182/183-day denominators as applicable. Apply vouchers after proration; setup is unchanged.
- Example: on2026-10-03, Oct–Mar has182days and180remaining. A full PPT line₹15000 becomes₹14835.16 before voucher and ends2027-04-01T00:00+05:30. On the first day charge full cost; on the last day charge one actual day.
- Existing module dates remain. Early renewal of an active canonical term purchases the next fixed tenure; expired renewal purchases the current remaining days. Preserve valid historical noncanonical paid time. Per-module access, quotes and settlement use the same stored periods; no independent rolling six-month start.

One-time services have no subscription term. Display the full tenure, remaining/total days and prorated price; persist the policy and periods per quote line for idempotent settlement.

**Affected files:** `src/app/(dashboard)/[chapterSlug]/billing/page.tsx`, `src/components/onboarding/PurchaseStub.tsx`, `src/constants/routes.ts`, chapter-scoped catalog/quote APIs, create-order/verify and their shared settlement helpers, `src/lib/billing/proration.ts`, auth/session plan-key refresh and renewal/lockout handling.

**Acceptance:** a Traffic Lights-only chapter buys PPT later; a chapter with no module buys either/both; already-owned modules are not charged twice; an expired module has a clear renewal path; a newly released active module becomes buyable; applicable vouchers work; an optional setup purchase works later; the selected period policy is quoted accurately and unselected module dates remain unchanged; successful payment unlocks only the purchased chapter's pages; cancellation, retry and another chapter's requests are handled correctly.

### Additional source findings in the TDD revision, 2026-10-03

- `src/app/api/public/signup/activate/route.ts` still has an unauthenticated provisioning stub: chapterId is enough to activate its inactive Admin and seed modules without payment. It was read, not invoked. B16 retires it with410 and routes paid/server-owned-zero activation through persisted-order settlement.
- `src/app/api/chapters/[chapterId]/renew/route.ts` has an authenticated stub that changes chapter renewal and every ACTIVE module expiry without a charge. `src/app/api/internal/subscription-renewals/route.ts` and auth still use global chapter dates. These were read, not invoked. B19 replaces the stub with selected-module quote/payment and per-module expiry/grace authorization.
- The exact B19 test to extend is existing `src/app/api/public/modules/route.test.ts`. Chapter plan-keys/renew/internal-renewal and auth tests are included in the matrix; existing skipped lockout tests must become real assertions.
- Chapter subscriptionRenewalDate becomes a compatibility/display aggregate; it must not grant or revoke unrelated module access. Initial/later/renewal checkout, card retries and webhook recovery share one quote/settlement contract. The fixed-calendar proration decision does not permit renewal without verified payment.

**Receipt:** `.worktrees/seating-recovery/.superpowers/seating-recovery/bni-commercial-audit/later-modules-read-only.json` records the safe live page/catalog/button checks. It contains no checkout credentials and no actual payment attempt.

## 10. Parallel implementation boundaries and release checks

- **Authorization/cache:** B12 with B02 and B17 capability contracts. Close anonymous legacy access and actor/chapter boundary defects before provisioning a Showrunner or exercising payment/approval recovery.
- **Commerce:** B13, B14, B16, B18 and B19 share one catalog/quote/order/redemption/settlement contract and one writer per shared file. Optional setup, later module purchasing and vouchers can be developed concurrently against those agreed interfaces. Billing must not grant access to an unauthorized chapter.
- **Presentation/editor:** B15 with B05–B09. Preview and export share one layout/data resolver; coordinate generator/renderer changes with Champions and video placement.
- **Seating and traffic:** their existing workstreams continue independently; apply the common chapter guard at integration and verify chapter/actor changes.

A shared live deployment has one coordinator. Independent branches progress and release as ready; dependency tests determine when a coupled change can activate. Do not hold a ready isolation repair for an unrelated presentation design change. Retain the permanent LT20 asset or restore its verified runtime hotfix during transitional releases.

For each issue record RCA evidence, changed source/schema/config, migration/backfill treatment, focused checks, review, merge commit, app/PPT versions, live reproduction and rollback. A grouped release still has separate acceptance receipts.

## 11. Audit receipts and limitations

- Live app/health: `4140c98a`, database connected, HTTP200 checked through an unauthenticated browser and container health request.
- Safe read-only evidence: `.worktrees/seating-recovery/.superpowers/seating-recovery/bni-commercial-audit/` contains catalog/order summaries, sanitized Zoho session/payment summaries, anonymous endpoint counts, browser checks and selected log-marker counts. No credentials or card details are stored there.
- Four focused test files passed **9 tests**: voucher pricing, per-chapter voucher use, hosted-checkout helpers and phone normalization. These do not cover actual card checkout, malicious verification or concurrent redemption.
- Additional agent checks: LT permissions 3/3 passed; existing Plan Management tests failed because their test setup lacks a SessionProvider; some DB-dependent layout/LT checks could not run in that worktree without its local DB configuration. The legacy P0 security suite is skipped and executed zero tests.
- Authenticated browser confirmed Plan Management HTTP200 with no setup service, Layouts HTTP200 with Preview disabled, and the voucher checkbox crash. `voucher-after-click.png` shows React error185; browser HTTP-error list was empty. No voucher save or payment session was created by the audit.
- The exact callback failure for the two paid/pending orders, actual successful card checkout and complete endpoint denial matrix remain verification work. Requirements are now clear; these are technical evidence gaps.
