# Prompt: Build the Kronos Signup Page (`/signup`)

> Copy everything below this line and hand it to a fresh implementing agent.

---

Execute a single, self-contained task: build the public self-serve signup wizard at `/signup` for the Kronos multi-chapter platform, plus its provisioning API route. This is MR-C's core wizard from the full implementation plan at `docs/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md` — read that file's Context, Decisions Locked, and MR-C section for full background before starting.

**Hard dependency — verify before starting**: this task requires MR-A's schema (`docs/plans/2026-07-04-schema-migration-prompt.md`) to already be merged — `Module`, `ChapterModuleSubscription`, `Chapter.seatCeiling` must already exist. Run this check first and **abort with a report if it fails**:
```sql
SELECT 1 FROM information_schema.tables WHERE table_name = 'Module';
```
If that returns no rows, MR-A hasn't landed yet — stop and report back rather than building against tables that don't exist.

**Context**: Kronos (Next.js 16 + React 19 + Tailwind v4 + shadcn/ui + Prisma 5) is moving from single-chapter to a self-serve, multi-chapter platform. `/welcome` (the public marketing page) already exists and links its "Get Started" CTA to `/signup` — today that 404s; this task makes it real. **Payment gates login, not signup**: this wizard creates the `Chapter` + `CHAPTER_ADMIN` `User` immediately, but the `User` is created `INACTIVE` — nothing in this task makes login work yet. That happens in a separate, later task (first-purchase flow) that is explicitly out of scope here — see below.

**Goal**: A 4-step wizard at `src/app/signup/page.tsx` + `SignupWizard.tsx`:

**Step 1 — License & pack details** (informational only — no selection is purchased or charged here):
- Present the finite member-band ladder as radio/cards the visitor picks from — this becomes `Chapter.seatCeiling`:
  ```ts
  const MEMBER_BANDS = [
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
  ];
  ```
  No open-ended/"unlimited" option — every self-serve chapter gets a real finite `seatCeiling`.
- Alongside the band picker, show a **read-only "what's included" panel** listing the real modules from the DB (`GET /api/public/plans`, already reading from the `Module` table per MR-A's seed) with their prices — e.g. Scoring & Attendance, Profile Reviews, Meeting Operations, Seating Arrangement, Slide Manager, Layout Builder, Presentation Suite, Meeting Attendance. Label this panel clearly as informational, e.g. "Available add-ons — purchase these after your account is set up" — **no checkbox, no add-to-cart, no price total on this screen**. This step's only real output is the chosen `memberBandId`.

**Step 2 — Chapter name + Admin email**:
- Chapter name (text input).
- Admin email, with helper text directly under the field: **"This is your login email — you'll use it to sign in and manage your account. It can't be changed later, so make sure it's one you'll keep using."** (Confirmed while designing this: there is no self-service email-change capability anywhere in this codebase today — `PUT /api/profile`'s schema only accepts `firstName`/`lastName`/password fields — so don't imply otherwise in the copy.)
- **Duplicate-email check on blur**: as soon as the visitor tabs out of the email field, fire an async check (new lightweight `GET /api/public/signup/check-email?email=...` route, or reuse the final submit's own validation logic client-side against a dedicated check endpoint — implementer's choice, but it must happen at this step, not only silently at final submit) and show an inline error immediately if that email already has an account. Don't let someone complete all 4 steps before learning their email is taken.

**Step 3 — Meeting day**:
- Single select: Sunday–Saturday (`MeetingDay` enum, already exists in the schema). No default pre-selected.

**Step 4 — Admin name + password**:
- Admin first name, last name.
- Password + confirm password (8-char minimum, matching the existing `hashPassword()`/validation convention used elsewhere in this codebase — check `src/lib/auth-utils.ts` and the existing `/admin/users` create-user form for the exact validation rule before implementing).
- Submit button: "Create account".

**On submit**: `POST /api/public/signup/checkout` (name kept for continuity with the already-locked design — no checkout/payment happens in this route, it's provisioning only):
- Validates all fields from all 4 steps (chapterName, adminEmail, meetingDay, memberBandId, adminFirstName, adminLastName, password, confirmPassword). Reject if email already exists (mirror the existing check pattern in `src/app/api/users/route.ts:113-122`).
- One transaction: create `Chapter` (slug via the existing `slugify()` + collision-suffix pattern in `src/app/api/chapters/route.ts:96-106`; `seatCeiling` from the chosen band's `upperBound`; zero `ChapterModuleSubscription` rows), call the existing `seedDefaultRoles()`/`seedDefaultSlides()` exactly as `src/app/api/chapters/route.ts:128-129` already does, hash the password with the existing `hashPassword()`, create the `CHAPTER_ADMIN` `User` with **`status: "INACTIVE"`** (this is the one deliberate difference from the existing `/admin/chapters` manual-creation flow — self-serve accounts start inactive, manual ones don't).
- Returns 201 on success.
- **On the client, redirect to `/onboarding/purchase` on success** — a route that does not exist yet and will 404 today. That's expected and correct: the first-purchase flow (the step that actually activates the account) is a separate task, out of scope here. Do not redirect to `/login` — an inactive user can't log in yet, and sending them there would be misleading.

**Files**:
- NEW: `src/app/signup/page.tsx`
- NEW: `src/components/signup/SignupWizard.tsx` (multi-step form, `Progress` component as step indicator — check `src/components/ui/progress.tsx` or equivalent exists before building a new one)
- NEW: `src/app/api/public/signup/checkout/route.ts`
- NEW: `src/app/api/public/signup/check-email/route.ts` (or fold into checkout's validation — implementer's call, but the on-blur check in Step 2 needs *something* to call)
- MODIFY: `src/lib/auth.config.ts` — add `/signup` to the `publicRoutes` array (find the existing array, which already has `/welcome` from the prior task — append, don't restructure)
- Test: `tests/unit/api/signup-checkout.test.ts` — cover: successful provisioning creates an INACTIVE user with zero module subscriptions and the correct `seatCeiling`; duplicate email is rejected; missing/invalid fields are rejected.

**Explicitly out of scope for this task** (do not build, even if it seems like the natural next step):
- `/onboarding/purchase` or any first-purchase/payment/gateway logic — the account stays inactive after this task, by design. A 404 on that redirect is expected and correct.
- `/pricing` (separate, already-scoped task).
- Any change to `/login`, `/welcome`, or the existing `/admin/chapters` manual-creation flow.
- Module selection or checkout of any kind — Step 1's module panel is read-only display.

**Skills**: Use `superpowers:using-superpowers` first, then `superpowers:test-driven-development`, `frontend-design:frontend-design` + `ui-ux-pro-max` for the wizard UI, `superpowers:verification-before-completion` before reporting done.

**Pre-commit gate** (must pass before committing):
```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

**Verification** (do these before reporting done):
1. Complete all 4 steps with valid data → account is created, response is 201, and a DB check confirms the new `User.status === "INACTIVE"` and the `Chapter` has zero `ChapterModuleSubscription` rows and the correct `seatCeiling` for the chosen band.
2. Try to sign up with an email that already exists → step 2 shows an inline error on blur, before reaching step 4.
3. Submit succeeds → browser redirects to `/onboarding/purchase` (404 expected and correct, not a bug).
4. Visit `/signup` in both light and dark mode — confirm it reads correctly in both.
5. Resize to a mobile viewport — confirm no horizontal scroll, the step wizard stacks sensibly.
6. `npm run build` succeeds with no new errors or warnings.
7. Confirm `/welcome`, `/login`, and `/admin/chapters` are all completely unchanged.

**Commit** with a message like `feat: add self-serve signup wizard, provisions inactive chapter+admin account` (plus the `Co-Authored-By` trailer per house convention — check `git log` for the exact recent format before committing).

Report back with: what you built, the verification results above, and explicit confirmation that no login is possible yet for a freshly-signed-up account (that's correct, not a bug to fix).
