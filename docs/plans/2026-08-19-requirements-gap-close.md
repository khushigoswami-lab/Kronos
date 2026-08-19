# Requirements gap-close — BNI Meeting Automation & PPT Management

> **Predecessor**: `next` HEAD `9d8cc85` (meeting-day + PPT/profile/post-meeting gap commits already on the branch). Prior gap plan: [2026-08-19-missing-features.md](./2026-08-19-missing-features.md) (WS1–WS8 code is on `next`; that plan’s WhatsApp/in-app items are **superseded** here).
> **Plan date**: 2026-08-19
> **Scope**: Orchestration plan to close remaining gaps vs the 14-section product spec. **No product code in this document’s authoring session.** Implementation is delegated per `UNIVERSAL_MULTI_AGENT_ORCHESTRATION.md`.
> **Supersedes** (WhatsApp + notifications only): WS8 “share-link only / no in-app inbox” in `2026-08-19-missing-features.md`.

**Goal:** Ship a verified gap-close so the spec is met **except** explicitly deferred items. **Architecture:** reuse Next.js + Prisma + Flask PPT + Playwright BNI fetch; add WhatsApp Cloud API + in-app `Notification`. **Tech stack:** existing pinned versions only; new Meta SDK or HTTP client must be **pinned exact**.

---

## ⛔ Hard Rules (read first — every MR follows them)

1. **Orchestrator does not write the majority of product code.** Delegate per workstream; integrate and verify.
2. **Verify before acting.** If the repo contradicts this plan, STOP and ask. Reality wins.
3. **Baseline before code.** Commit-1 of every MR is baseline capture, not the feature.
4. **Schema-additive only.** No DROP / RENAME of existing columns or enums. Add, don’t remove.
5. **Reversible migrations.** Every Prisma migration: UP + DOWN SQL in a comment block.
6. **No `--no-verify`.** Pin versions (`no ^` / `~`). `npm ci` for installs.
7. **One MR = one branch = one worktree = one concern.** File ownership in this plan is exclusive.
8. **Exact-match member names** against **local roster** (`namesMatchBniDatabase`). No live BNI Connect API. No fuzzy match.
9. **Semantic UI tokens only.** Loading / empty / error on new UI. Track C flow section for member/public screens.
10. **Do not implement deferred items** listed under Decisions Locked.
11. **Secrets:** WhatsApp tokens stay server-side (env or encrypted chapter credentials). Never commit tokens.
12. **Preserve working PPT output** unless a workstream explicitly changes a template; then dual-stack Vitest + pytest.

---

## Decisions Locked (2026-08-19 — user)

| Topic | Decision |
|--------|----------|
| Scope | Close **all remaining gaps** vs the 14-section spec, **minus** deferred rows below. |
| Meeting frequency | **Keep weekly only** (Tue–Fri `selectableMeetingDays`). Spec’s Weekly/Monthly/Custom cadence is **out of scope**. |
| Member logins | **Keep CHAPTER_ADMIN password + member OTP/token.** Do not provision a User per member. |
| Name validation | **Local roster exact-match.** Advisory mismatch is OK; do **not** block VP approve. No live BNI API. |
| Payments | **Later.** No Razorpay, no RSVP payment page in this plan. |
| WhatsApp + notify | **WhatsApp Cloud API send** + **in-app dashboard notifications**. `wa.me` may remain as fallback when API is unconfigured. |
| PPT schedule | **Caps only** (5/day, 20/month). No PPT cron / custom auto-build clock. |
| Post-login | **Blocking first-run wizard:** PPT Type then PPT Layout, then dashboard. |

### Explicitly accepted as “done enough” (do not rebuild)

- Meeting cadence = weekly weekday.
- License count = existing member **band** → `Chapter.seatCeiling` (not a separate SKU).
- Individual member **password** accounts.
- Live BNI Connect name lookup.
- PPT auto-build scheduler.
- Payment collection pages.

### Explicitly in scope (were gray in discovery)

- Onboarding: LT role **count**, **skip LT for later**, chapter name + meeting day (already), CTA **“Setup My Site”** then login.
- Blocking PPT type → layout wizard after login.
- Mount unused UI (layout card, VP dashboards, connections dialog, sidebar).
- PPT metadata: **meeting number**, **chapter tagline**.
- Seed **Education Coordinator**, **Attendance Coordinator**, **Showrunner**; keep existing President / VP / Sec-Treas / Visitor Host.
- Slide **archive/restore** (not only disable/delete).
- Custom **named sequences** (lightweight — not a BPM engine). See architecture.
- Auto email **on mark complete**; role-audience reports in UI; WhatsApp API send; in-app notifications.
- Performance reports: keep PALMS as metric source; **order/filter by current seating** where the spec says “based on seating.”
- Attendance: keep mark/bulk; add a **downloadable/printable attendance report** for the selected meeting date.

---

## Architecture Gate — ONE AGREED ARCHITECTURE

```text
ONE AGREED ARCHITECTURE
+ DEPENDENCY MAP
+ WORKSTREAM PLAN
+ EXECUTION ORDER
+ ACCEPTANCE CRITERIA
```

**Do not invent a second PPT pipeline, a second auth system, or a second report calculator.**

### Current → target

| Layer | Keep | Change |
|--------|------|--------|
| App | Next.js App Router, NextAuth credentials | First-run wizard gate after login |
| Data | Prisma Postgres | Additive: tagline, meeting number counter, skip-LT, wizard complete, slide archive, Notification, WhatsApp credentials, named sequences |
| PPT | `ppt-service` + `auto-generate` + `layout-options.ts` + `deck-type.ts` | Inject name/date/number/tagline; optional traffic-light **slide** using existing scoring data |
| BNI | Playwright fetch → `Member` / `RawActivityData` | Unchanged |
| Mail | `src/lib/email.ts` | Call from mark-complete (not only manual button) |
| Chat | `wa.me` today | **WhatsApp Cloud API** adapter + fallback `wa.me` |
| Notify | None | `Notification` rows + dashboard bell |
| Auth | CHAPTER_ADMIN / SUPER_ADMIN + OTP | Unchanged. Capabilities stay **designation** slugs. |

### Data flow (post-login)

```text
Login success
  → if chapter.pptSetupCompletedAt is null
       → /onboarding/ppt-setup  (PPT type, then layout)  [blocking]
  → else dashboard (Traffic Lights or last route)
```

### WhatsApp (new)

```text
Chapter WhatsApp settings (phoneNumberId + encrypted token, or platform-level env)
  → src/lib/whatsapp/cloud-api.ts  (send template / session message)
  → RSVP invite + post-meeting report
  → on send success: write Notification for chapter operators
  → if not configured: UI offers wa.me fallback (existing)
```

Meta **message templates** must be created in the Business Manager (ops). Code ships with documented template names (`bni_rsvp_invite`, `bni_post_meeting_report`) and refuses send if templates are missing.

### Custom PPT “workflows”

**Not** a user-drawn workflow graph. A **named sequence** is: `{ name, deckType, orderedSlideDefinitionIds[] }` stored per chapter (`PptSequence`). Generate uses that list when selected. Showrunner can pick a sequence. This satisfies “custom slide sequences / templates / workflows” without a second engine.

### Traffic Lights PPT slide

Reuse `src/lib/scoring` color ranks for the selected meeting/month. New catalog key (e.g. `slide_traffic_lights_board`) + Python/template only if existing templates cannot bind the payload. Prefer a **data-driven** slide over a new chrome-only layout.

---

## Discovery summary (evidence — do not re-litigate)

See orchestrator notes 2026-08-19. Headline: **not 100% complete**. Much of §8–14 exists as **unlinked routes**. CSV `implementation_checklist.csv` is **not** the source of truth.

---

## Workstream plan (phases)

Each phase = one orchestration **Task**. Sub-phases = sequential MRs inside a phase when DB + API + UI would conflict if split poorly.

```text
Phase 0  Discovery + architecture          DONE (this plan)
   ↓
Phase 1  Foundation shell (nav + mount)    Wave A (no schema)
   ↓
Phase 2  Onboarding (LT skip/count + CTA)
   ↓
Phase 3  Post-login PPT wizard             [blocks later PPT UX]
   ├── 3a  persist type + layout + completedAt
   └── 3b  blocking UI + tests
   ↓
Phase 4  Roles seed (Education, Attendance, Showrunner)
   ↓
Phase 5  PPT content (metadata, TL slide, sequences, archive)
   ├── 5a  tagline + meeting number
   ├── 5b  slide archive/restore
   ├── 5c  named sequences
   └── 5d  traffic-light slide + starter set
   ↓
Phase 6  VP dashboards mounted (no approve-block)
   ↓
Phase 7  Connections UI
   ↓
Phase 8  Attendance report + performance seating order
   ↓
Phase 9  Notifications (in-app)            [before WA so sends can notify]
   ↓
Phase 10 WhatsApp Cloud API
   ↓
Phase 11 Post-meeting auto-distribute + role audiences
   ↓
Phase 12 Integration agent
   ↓
Phase 13 Testing agent (journeys + negative)
   ↓
Phase 14 Review agent
   ↓
Phase 15 Bug-fix → re-test → Final verify → Deliver
```

**Parallel only when file ownership does not overlap.** Phase 1 can start immediately. Phase 4 is independent of Phase 2–3 **if** it only touches `role-defaults.mjs` + seed tests. Phase 6 and 7 are independent of each other after Phase 1.

Phases 12–15 are **orchestration gates**, not product features.

---

## File ownership (exclusive)

| Phase | Owns (do not edit from other phases) |
|-------|--------------------------------------|
| 1 | `src/constants/routes.ts`, `src/components/layout/Sidebar.tsx`, settings page composition (`settings/page.tsx` **mount only**), `profile-reviews` page **mount** of VP widgets |
| 2 | `signup.ts` / `SignupWizard.tsx` / checkout+activate / `PurchaseStub.tsx` / `Chapter` fields for LT skip + `ltRoleCount` |
| 3 | `LoginForm` redirect, new `/onboarding/ppt-setup`, `Chapter.pptSetupCompletedAt`, `pptLayoutOption` + `preferredDeckType` persistence, `PptLayoutOptionCard` **move/wire** (Phase 1 may mount settings card **or** leave it for Phase 3 — **Phase 3 owns the card**) |
| 4 | `src/lib/role-defaults.mjs`, `seedRoleDefaults.ts`, role-defaults tests |
| 5 | `Chapter.tagline`, meeting number helper, `ppt-slides.ts`, `data-driven.ts`, `deck-type.ts`, `SlideDefinition.isArchived`, `PptSequence` model + APIs, `ppt-service` templates for TL/metadata |
| 6 | `profile-reviews/page.tsx` remaining, `VpFormMonitoringDashboard`, `DropOffTracking` **behavior** (form-funnel copy if needed) |
| 7 | `MemberConnectionsDialog`, members pages |
| 8 | `performance-report.ts`, attendance page report export |
| 9 | `Notification` model, bell UI, APIs |
| 10 | `src/lib/whatsapp/**`, chapter WhatsApp settings tab, RSVP/report send call sites **adapter only** (Phase 11 owns *when* to send reports) |
| 11 | `meetings/complete`, `reports/distribute`, post-meeting page audiences |

**Cross-stream rule:** Phase 10 exposes `sendWhatsAppTemplate(...)`. Phase 11 calls it. Phase 9 exposes `createNotification(...)`. Phases 10–11 call it. Do not duplicate send/notify helpers.

---

## Phase briefs

### Phase 1 — Foundation shell

**Purpose:** Features that already exist become reachable.  
**Owner:** Implementation agent (UI).  
**Dependencies:** none.  
**Out of scope:** New business logic, WhatsApp, schema.

**Acceptance:**
- Sidebar includes Attendance, President, Showrunner, Performance reports, Post-meeting (plan-gated like other PPT items).
- Settings mounts `ChapterInfoTab` (meeting day) if still unmounted.
- Profile Reviews page shows `VpFormMonitoringDashboard` (full wire can stay Phase 6 if drop-off needs copy change — **minimum** in Phase 1: monitoring cards visible).

**Tests:** Sidebar/nav unit tests; profile-reviews render test.

**Sub-phases:** none.

---

### Phase 2 — Onboarding

**Purpose:** Purchase/setup matches spec copy and LT options without changing weekly cadence.  
**Owner:** Implementation agent.  
**Dependencies:** none (can parallel Phase 1).  
**Files:** signup validation, wizard, checkout, `PurchaseStub`.

**Scope:**
- After activate: primary button **“Setup My Site”** → `/login` (query `?from=setup` optional).
- Ask **number of LT roles** (integer ≥ 0) and **Skip LT setup for later**.
- If skip: do not seed `DEFAULT_ROLES` (or seed a minimal empty set). If count provided: seed that many from the default catalog in order, **always including** required slugs when count is large enough; document mapping in tests.
- Persist `Chapter.ltSetupSkippedAt` / `ltRoleCount`.

**Out of scope:** Meeting frequency. Per-member accounts. Payments.

**Acceptance:** Wizard + checkout tests; skip means `/assignments` empty of tenure LT until admin adds; Setup My Site visible on purchase success.

---

### Phase 3 — Post-login PPT wizard

**Purpose:** Before any dashboard, first-run users pick **PPT type** then **layout**.  
**Owner:** Implementation agent.  
**Dependencies:** existing `deck-type.ts`, `layout-options.ts`, ppt-layout-option API.

**Sub-phases:**
- **3a (DB+API):** `preferredDeckType` on Chapter (enum matching `PPT_DECK_TYPES`), `pptSetupCompletedAt`. PATCH APIs. Tests.
- **3b (UI):** `/onboarding/ppt-setup` two steps; `LoginForm` / session gate middleware or layout check; cannot visit `/traffic-lights` until complete (SUPER_ADMIN exempt). Later visits skip wizard.

**Acceptance:** Unit tests for gate; e2e optional. Generate panel defaults to saved type.

---

### Phase 4 — Role catalog

**Purpose:** Seed Education Coordinator, Attendance Coordinator, Showrunner.  
**Owner:** Implementation agent.  
**Dependencies:** Phase 2 skip-LT must not break seed helper (seed function stays pure).

**Acceptance:** New chapters (when LT not skipped) include slugs `education-coordinator`, `attendance-coordinator`, `showrunner`. Existing chapters: **additive optional backfill** via documented one-off or admin “add missing defaults” — prefer **idempotent seed on assignments page** for missing slugs only, no overwrite.

---

### Phase 5 — PPT generation gaps

**Purpose:** Metadata + archive + sequences + traffic-light slide.  
**Owner:** Implementation + ppt-service agent (5d may be Py).

**5a Metadata:** `Chapter.tagline` (nullable). Meeting number = count of `MeetingCompletion` for chapter + 1 for next meeting (deterministic). Inject into welcome/title payload + Python.  
**5b Archive:** `SlideDefinition.isArchived` + restore; default slides archive instead of delete.  
**5c Sequences:** `PptSequence` CRUD in slide manager.  
**5d Traffic lights slide + starter:** include chapter stats keys in starter **or** enable when layout is Traffic Light Format — pick one in TDD; prefer **always available, enabled when layout is TRAFFIC_LIGHT_FORMAT**.

**Out of scope:** PPT cron.

---

### Phase 6 — VP monitoring UX

**Purpose:** Mount form monitoring + drop-off. Drop-off remains **membership INACTIVE vs join** unless a cheap form-funnel event exists — **do not invent a new analytics pipeline**. Label the UI honestly (“Membership drop-off”) so the spec’s “Data Drop-Off Tracking” is satisfied as **membership funnel**, not form-abandon pixels.

**Acceptance:** Visible on Profile Reviews; API already exists.

---

### Phase 7 — Connections

**Purpose:** Wire `MemberConnectionsDialog` on members list/detail. Searchable multi-select (checkbox list is acceptable if search works).

---

### Phase 8 — Reports polish

**Purpose:** Performance report optional `?order=seating` using published `SeatingAssignment`. Attendance page: export CSV/PDF of that date’s present/absent/sub.

**Out of scope:** Recalculating PALMS from seating.

---

### Phase 9 — In-app notifications

**Purpose:** `Notification` model, GET/PATCH read, header bell, empty/loading/error.

**Acceptance:** Creating a notification in tests appears for that user. Mark-read works.

---

### Phase 10 — WhatsApp Cloud API

**Purpose:** Server adapter + chapter (or platform) credentials UI + send RSVP invite.

**Acceptance:**
- With mocked Meta HTTP: invite send hits Graph API with template name.
- Without credentials: UI still offers `wa.me` and explains API not configured.
- Tokens not in client bundles.

**Ops dependency:** Meta app, phone number, approved templates. Document in `docs/DEPLOYMENT.md` (short section).

---

### Phase 11 — Post-meeting close-the-loop

**Purpose:** President marks complete → generate report payload → email all configured audiences → WhatsApp API if configured → in-app notifications per role bucket (President, VP, LT, role holders, members).

**Audience:** Reuse `meetings/reports?audience=`. Members without User accounts get **email if Member has email** and/or WhatsApp to phone on profile if present — **OTP members are not Users**; notify via email/WhatsApp only, not bell.

**Acceptance:** Completing a meeting in tests calls distribute once (`reportGeneratedAt` set). Manual email button remains idempotent.

---

### Phases 12–15 — Orchestration gates

**12 Integration:** Frontend↔API↔DB↔email/WhatsApp mocks↔PPT generate smoke.  
**13 Testing:** Journeys (signup→login→wizard→generate; RSVP; mark complete). Negative: unconfigured WA, expired session, missing chapter.  
**14 Review:** Adversarial (secrets, dead code, duplicate send).  
**15 Fix / re-test / final report** per orchestration §25.

---

## Global acceptance (Definition of Done)

The spec is **verified complete** for this engagement when:

1. Deferred items are documented as deferred (frequency, member passwords, live BNI API, payments, PPT cron).
2. Setup My Site → login → blocking PPT type → layout → app.
3. LT skip/count works.
4. Required role slugs exist on new (non-skip) chapters.
5. Sidebar reaches president / showrunner / attendance / performance / post-meeting.
6. Connections editable from members UI.
7. VP monitoring visible.
8. Welcome payload has chapter name, date, meeting number, tagline-if-set.
9. Caps 5/day 20/month unchanged; no new PPT cron.
10. Mark complete sends email + notification; WhatsApp API when configured.
11. `npm run lint`, `npx tsc --noEmit`, `npm run test:unit`, `npm run build` green.
12. Review has no open P0/P1.

**Production readiness** is **NOT READY** until Phase 15 and a prod smoke (wizard, generate, complete, email) on a non-prod chapter.

---

## Required Skill Stack (every MR)

```
superpowers:using-superpowers
superpowers:executing-plans
superpowers:using-git-worktrees
superpowers:subagent-driven-development
superpowers:test-driven-development
superpowers:systematic-debugging
superpowers:verification-before-completion
superpowers:requesting-code-review
```

UI MRs add `frontend-design` + `ui-ux-pro-max`. PPT Python MRs add pytest in the same MR as the TS payload change.

---

## Pre-commit gate (every MR)

```bash
npm run lint
npx tsc --noEmit
npm run test:unit
npm run build
```

Plus `ppt-service` pytest when Python changes.

---

## Risks

| Risk | Mitigation |
|------|------------|
| Meta template approval delay | Fallback `wa.me`; feature flag `WHATSAPP_CLOUD_ENABLED` |
| Skip-LT vs PPT slides expecting designations | Empty slides already handled; tests for generate with no president |
| Wizard blocks SUPER_ADMIN multi-chapter | Exempt SUPER_ADMIN; per-chapter flag for CHAPTER_ADMIN |
| Meeting number vs incomplete meetings | Count `MeetingCompletion` rows only |
| Uncommitted `.superpowers/` / CSV | Do not commit unless asked |

---

## Open items — RESOLVED 2026-08-19

- Cadence, logins, BNI API, payments, PPT cron, post-login wizard, WhatsApp API: **locked**.

## Remaining product questions (non-blocking)

None required to start Phase 1. Meta Business IDs are **ops** at Phase 10, not a code blocker for Phases 1–9.

---

## Fresh-chat execution (orchestrator)

Paste with this plan path. Start **Phase 1 only**. Do not implement later phases in the same agent without a phase report.

> You are the Lead Orchestrator. Read `UNIVERSAL_MULTI_AGENT_ORCHESTRATION.md` and `docs/plans/2026-08-19-requirements-gap-close.md`. Execute **Phase 1** only: worktree + TDD + implementation agent + QA. Do not start Phase 2 until Phase 1 acceptance is verified.
