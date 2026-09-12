# Workstream Plan

## Objective
Implement a production-grade, secure, fail-closed Zoho Payments integration (India regional gateway) and public `/pricing` page for the BNI Chapter Management platform (`https://bni.letsdoitsmartly.com`), adhering strictly to the 3-step transaction lifecycle in `UNIVERSAL_ZOHO_PAYMENTS_INTEGRATION.md` and following the multi-agent orchestration lifecycle defined in `UNIVERSAL_MULTI_AGENT_ORCHESTRATION.md`.

---

## Architecture
**Agreed Architecture: Server-Authoritative 3-Step Hybrid Checkout with Cryptographic HMAC Verification**

1. **Database Persistence & State Machine (Prisma)**:
   - Add a `PendingCheckout` model in `schema.prisma`:
     - `referenceId` (`ORD-...` unique primary key)
     - `chapterId`, `customerEmail`, `customerName`, `customerPhone`
     - `payload` (JSON of selected modules, seat count, unit prices)
     - `totalAmount` (Decimal, server-calculated)
     - `currency` (INR)
     - `paymentsSessionId` (Zoho session identifier, indexed)
     - `paymentId` (Zoho payment identifier upon client checkout)
     - `signature` (HMAC hex signature returned by widget)
     - `status` (`pending` | `processing` | `completed` | `failed`)
     - `createdAt`, `updatedAt`
   - Maintain `SubscriptionPayment` and `ChapterModuleSubscription` records for atomic post-payment provisioning and financial audit trails.

2. **Backend API Layer (Next.js App Router & Node crypto)**:
   - **OAuth Token Manager (`src/lib/zoho/token.ts`)**:
     - Manages `grant_type=refresh_token` requests to `https://accounts.zoho.in/oauth/v2/token`.
     - In-memory caching of the 1-hour `access_token` with proactive refresh before expiry.
   - **Order Session Initializer (`src/app/api/public/signup/create-order/route.ts`)**:
     - Authoritative price calculation: `totalAmount = sum(module.pricePerMemberPerTenure * chapter.seatCeiling)`. Rejects client-supplied prices.
     - Persists pending record in `PendingCheckout`.
     - Calls Zoho Payments API: `POST https://payments.zoho.in/api/v1/paymentsessions?account_id={ACCOUNT_ID}` with Bearer token.
     - Stores `payments_session_id` and returns `{ success: true, payments_session_id, reference_id, total_amount }`.
   - **Cryptographic Verification & Provisioning (`src/app/api/public/signup/verify/route.ts`)**:
     - Verifies incoming `{ payment_id, signature, payments_session_id, reference_id }`.
     - Fail-Closed HMAC Verification: `crypto.createHmac('sha256', ZOHO_SIGNING_KEY).update(payment_id).digest('hex')`.
     - Constant-time comparison using `crypto.timingSafeEqual()`.
     - Replay protection & idempotency check: if `status === 'completed'`, return existing success without re-provisioning.
     - Atomic status transition: `UPDATE PendingCheckout SET status = 'processing' WHERE status = 'pending'`.
     - Atomic transaction: activates `User` (`ACTIVE`), upserts `ChapterModuleSubscription` for purchased modules, records `SubscriptionPayment`, marks `PendingCheckout` as `completed`.
     - Returns auto-login credentials and redirect URL.

3. **Frontend UI Layer (React 19, TypeScript, Tailwind v4, shadcn/ui)**:
   - **Zoho Payments SDK Hook (`src/hooks/useZohoPayments.ts`)**:
     - Loads `https://static.zohocdn.com/zpay/zpay-js/v1/zpayments.js`.
   - **Real Widget Checkout (`src/components/onboarding/PurchaseStub.tsx`)**:
     - Eliminates all fake simulated payment modals.
     - Initializes `new window.ZPayments({ account_id, domain: 'IN', otherOptions: { api_key } })`.
     - Calls `zp.requestPaymentMethod({ amount, currency_code: 'INR', payments_session_id, invoice_number: reference_id, ... })`.
     - Upon completion, forwards `{ payment_id, signature, payments_session_id, reference_id }` to backend verification.
   - **Dedicated Public Pricing Page (`src/app/pricing/page.tsx`)**:
     - Standalone, highly responsive pricing showcase with interactive member band calculator (30 to 200 members), module comparison cards (Traffic Light ₹12/6mo, Presentation Suite ₹25/6mo, Reports ₹5/6mo), FAQ, and "Start Your Chapter" CTA.
     - Registered in `src/lib/auth.config.ts` (`publicRoutes`) and `src/middleware.ts`.
     - Linked from header navigation (`WelcomeHeader.tsx`) and footer (`page.tsx`).

4. **Diagnostics & Testing**:
   - Standalone CLI health check script `scripts/verify-zoho-health.ts` implementing Step 6.1 of the universal specification.
   - End-to-end integration tests for order creation, signature verification, and replay rejection.

---

## Discovery Summary
- **Current State**:
  - The repository has partial Zoho code in `create-order` and `PurchaseStub`, but it lacks `ZOHO_REFRESH_TOKEN`, `ZOHO_API_KEY`, and `ZOHO_SIGNING_KEY`.
  - The payment creation endpoint called `/payment_sessions` (incorrect) instead of `/paymentsessions` (spec).
  - The verification endpoint was a stub with a note: `"For this implementation, we trust the frontend signal"` with zero cryptographic verification.
  - The frontend had a simulated payment dialog popup instead of launching `ZPayments.js`.
  - `/pricing` currently 404s/redirects to `/login` because it is not routed or whitelisted in `publicRoutes`.
  - Navigation header and footer on `https://bni.letsdoitsmartly.com` have no link to pricing or modules.
- **Relevant Files**:
  - `src/app/api/public/signup/create-order/route.ts`
  - `src/app/api/public/signup/verify/route.ts`
  - `src/components/onboarding/PurchaseStub.tsx`
  - `src/app/pricing/page.tsx` [NEW]
  - `src/lib/auth.config.ts`
  - `src/middleware.ts`
  - `src/components/welcome/WelcomeHeader.tsx`
  - `src/app/page.tsx`
  - `prisma/schema.prisma`
  - `scripts/verify-zoho-health.ts` [NEW]
  - `src/lib/zoho/token.ts` [NEW]
- **Risks**:
  - Without valid `ZOHO_REFRESH_TOKEN`, `ZOHO_API_KEY`, and `ZOHO_SIGNING_KEY`, live API requests will be rejected by Zoho.
  - Potential schema migration conflicts in PostgreSQL if not handled with non-destructive additions.
- **Unknowns**:
  - Exact merchant Account ID (`60035396803` in local `.env` vs `60072140518` in the specification doc).
  - Status of Zoho KYC and Developer Space API activation in merchant portal.

---

## Execution Order

| Order | ID | Workstream | Owner | Depends on | Parallel with |
|---|---|---|---|---|---|
| 1 | WS-01 | Storage & Database Schema (PendingCheckout Model) | Storage Agent | none | WS-02 |
| 1 | WS-02 | Zoho Token Manager & Gateway Client (`src/lib/zoho`) | API Agent | none | WS-01 |
| 2 | WS-03 | Server-Side Order Session API (`create-order`) | API Agent | WS-01, WS-02 | none |
| 3 | WS-04 | Fail-Closed Cryptographic Verification API (`verify`) | Security/API Agent | WS-01, WS-02 | none |
| 4 | WS-05 | Client-Side ZPayments.js Integration (`PurchaseStub`) | Frontend Agent | WS-03, WS-04 | WS-06 |
| 4 | WS-06 | Dedicated Public `/pricing` Page & Nav Linking | Frontend Agent | none | WS-05 |
| 5 | WS-07 | Diagnostic Tooling & Automated Test Suite | QA/Testing Agent | WS-04, WS-05 | none |
| 6 | — | Integration Pass & End-to-End Verification | Integration Agent | WS-05, WS-06, WS-07 | none |
| 7 | — | Adversarial Code Review & Security Audit | Review Agent | Integration | none |
| 8 | — | Final Delivery & Operational Report | Lead Orchestrator | Review | none |

---

## Workstreams

### WS-01 Storage & Database Schema
- **Purpose**: Add database persistence for checkout state machine and replay prevention.
- **Owner Agent**: Storage Agent
- **Dependencies**: none
- **Files Owned**: `prisma/schema.prisma`
- **Scope**:
  - Add `model PendingCheckout` with `referenceId` primary key, `paymentsSessionId`, `totalAmount`, `status` (`pending`, `processing`, `completed`, `failed`), and customer metadata.
  - Generate Prisma client (`npx prisma generate`).
  - Apply non-destructive migration.
- **Out of Scope**: Editing unrelated models (`Member`, `SlideDefinition`, etc.).
- **Acceptance Criteria**: `prisma.pendingCheckout` compiles and supports atomic status locking.
- **Tests Required**: Prisma client generation check and query test.
- **Expected Output**: Updated `schema.prisma` with `PendingCheckout`.
- **Parallel With**: WS-02

### WS-02 Zoho Token Manager & Gateway Client
- **Purpose**: Robust, cached OAuth token management and typed Zoho Payments HTTP client.
- **Owner Agent**: API Agent
- **Dependencies**: none
- **Files Owned**: `src/lib/zoho/token.ts`, `src/lib/zoho/client.ts`, `src/lib/zoho/types.ts`
- **Scope**:
  - Token refresh logic contacting `https://accounts.zoho.in/oauth/v2/token`.
  - In-memory caching with 5-minute safety buffer before token expiration.
  - Typed error reporting for KYC issues, invalid scopes, or revoked refresh tokens.
- **Out of Scope**: Frontend UI.
- **Acceptance Criteria**: `getZohoAccessToken()` returns valid token string or throws explicit descriptive exception.
- **Tests Required**: Unit test for token caching and refresh behavior.
- **Expected Output**: Reusable Zoho auth/client module.
- **Parallel With**: WS-01

### WS-03 Server-Side Order Session API
- **Purpose**: Authoritative order initialization and Zoho payment session creation.
- **Owner Agent**: API Agent
- **Dependencies**: WS-01, WS-02
- **Files Owned**: `src/app/api/public/signup/create-order/route.ts`
- **Scope**:
  - Authoritatively compute total from DB module prices × chapter seat ceiling.
  - Insert record into `PendingCheckout` (`status: 'pending'`).
  - Call `POST /paymentsessions?account_id={ZOHO_ACCOUNT_ID}`.
  - Update `PendingCheckout` with `payments_session_id`.
  - Return `{ success: true, payments_session_id, reference_id, total_amount }`.
- **Out of Scope**: Client payment widget.
- **Acceptance Criteria**: Never trusts client amount; returns 400 on tampering; saves session ID to database.
- **Tests Required**: Route test verifying price recalculation and error handling.
- **Expected Output**: Fully compliant `create-order` endpoint.
- **Parallel With**: none

### WS-04 Fail-Closed Cryptographic Verification API
- **Purpose**: Verify HMAC-SHA256 signature, prevent replay attacks, and atomically provision subscriptions.
- **Owner Agent**: Security/API Agent
- **Dependencies**: WS-01, WS-02
- **Files Owned**: `src/app/api/public/signup/verify/route.ts`
- **Scope**:
  - Calculate `hash_hmac('sha256', payment_id, ZOHO_SIGNING_KEY)` and compare with constant-time equality.
  - Return HTTP 400 if signature fails or is missing.
  - Query `PendingCheckout` by `reference_id` and assert session match.
  - Check idempotency: if already `completed`, return cached success without duplicate provisioning.
  - Atomic lock (`pending` -> `processing`).
  - In transaction: activate `User`, provision `ChapterModuleSubscription`, log `SubscriptionPayment`, set `status = 'completed'`.
- **Out of Scope**: Client UI.
- **Acceptance Criteria**: Fake or altered signatures rejected with 400; valid signatures provision account atomically.
- **Tests Required**: Unit/integration tests with valid and forged HMAC signatures.
- **Expected Output**: Secure, fail-closed verification route.
- **Parallel With**: none

### WS-05 Client-Side ZPayments.js Integration
- **Purpose**: Connect client checkout to real Zoho Payments widget.
- **Owner Agent**: Frontend Agent
- **Dependencies**: WS-03, WS-04
- **Files Owned**: `src/hooks/useZohoPayments.ts`, `src/components/onboarding/PurchaseStub.tsx`
- **Scope**:
  - Dynamically load official script `https://static.zohocdn.com/zpay/zpay-js/v1/zpayments.js`.
  - Instantiate `new window.ZPayments` with `account_id`, `domain: 'IN'`, and `api_key`.
  - Call `requestPaymentMethod(...)`.
  - Remove all mock/simulated modal code.
  - Transmit `payment_id` and `signature` to `/verify`.
  - Handle user cancellation (`widget_closed`) and errors cleanly.
- **Out of Scope**: Backend endpoints.
- **Acceptance Criteria**: Opens real Zoho hosted modal; handles success, cancellation, and error without page breakage.
- **Tests Required**: Component test mocking window.ZPayments.
- **Expected Output**: Clean, production-ready checkout UX.
- **Parallel With**: WS-06

### WS-06 Dedicated Public `/pricing` Page & Nav Linking
- **Purpose**: Deliver a public, informational pricing page and connect site navigation.
- **Owner Agent**: Frontend Agent
- **Dependencies**: none
- **Files Owned**: `src/app/pricing/page.tsx`, `src/lib/auth.config.ts`, `src/middleware.ts`, `src/components/welcome/WelcomeHeader.tsx`, `src/app/page.tsx`
- **Scope**:
  - Build `src/app/pricing/page.tsx` with modern typography (Fraunces / Inter), glassmorphic module cards, interactive member-band pricing calculator (30 to 200 members), feature breakdown matrix, and "Start Your Chapter" CTA to `/signup`.
  - Whitelist `/pricing` in `publicRoutes` in `auth.config.ts` and `middleware.ts`.
  - Add "Pricing" to `WelcomeHeader.tsx` nav links.
  - Add "Pricing" to footer Product links in `src/app/page.tsx`.
- **Out of Scope**: Payment execution.
- **Acceptance Criteria**: Unauthenticated visitors can view `/pricing` without login redirect; interactive calculator works smoothly; CTAs link directly to `/signup`.
- **Tests Required**: Navigation and route test for `/pricing`.
- **Expected Output**: Complete public pricing page and navigation linking.
- **Parallel With**: WS-05

### WS-07 Diagnostic Tooling & Automated Test Suite
- **Purpose**: Provide operational verification scripts and automated tests.
- **Owner Agent**: QA/Testing Agent
- **Dependencies**: WS-04, WS-05
- **Files Owned**: `scripts/verify-zoho-health.ts`, `tests/zoho-payments.test.ts`
- **Scope**:
  - CLI script verifying: (1) OAuth token refresh, (2) Payment session creation, (3) Signing key validation.
  - Automated test suite covering HMAC verification, replay attempts, and invalid payloads.
- **Out of Scope**: Production route alterations.
- **Acceptance Criteria**: `npm run test:unit` passes; CLI script outputs clear diagnostic messages.
- **Tests Required**: Vitest test execution.
- **Expected Output**: Diagnostic script and passing test suite.
- **Parallel With**: none

---

## Integration / Test / Review
- **Integration Owner**: Integration Agent (verifies full flow: Signup -> Purchase -> Zoho Session -> Widget -> Verify -> Auto-login -> Dashboard).
- **Testing Owner**: Testing Agent (tests edge cases: network timeout, widget close, double submit, invalid signatures).
- **Review Owner**: Review Agent (adversarial audit for secret exposure, timing attacks, SQL injection, CSP compliance).
- **Final Verification Owner**: Lead Orchestrator (verifies build, lint, typecheck, and definition of done).

---

## Approval
- [ ] User approved this plan
- Approved by: 
- Date: 
