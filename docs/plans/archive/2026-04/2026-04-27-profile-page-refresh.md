# Plan: Profile Page Refresh — UX, OTP-First, Draft Autosave, + Critical Save-Path Bugfix

> **Status:** **All 4 tasks landed 2026-04-27** on `feat/profile-page-refresh` (10 commits). Pre-commit gate clean: lint 0 errors / 112 warnings (down from 121 baseline due to dead-code removal), tsc clean, vitest 231/231 pass (+71 new tests), legacy mjs suite 259/259 pass, build successful. Awaiting MR + visual verification in staging/prod.
> **Branch:** `feat/profile-page-refresh` (worktree at `.worktrees/profile-page-refresh`, off `gitlab/main`).
> **Untracked migrations** on parent `docs/monitoring-phase-a` branch are unrelated and stay out of scope.
>
> **Deploy notes:**
> 1. Legacy `MemberProfile` rows in prod with `maritalStatus = 'MARRIED'` (uppercase) or `null` (from the silently-dropped pre-fix path) will diff as "changed" on every submission until each member re-submits. Acceptable noise.
> 2. Migration `20260427_add_profile_draft_and_spouse_details/` is idempotent. On prod's first apply: creates `ProfileDraft` table + adds `spouseDetails` column to `MemberProfile`. Re-runs are no-ops.
>
> **Visual verification gap (must close in staging/prod):** browser-based verification was blocked throughout this branch by a pre-existing Turbopack CSS bug in `src/app/globals.css` (introduced by an unrelated parent-branch commit) plus local Postgres unavailability. Production build passes, all behavior is unit-tested. Items to confirm post-deploy: portrait member-photo crop matches PPT slide; logo `object-contain` on white card; video player; product grid + lightbox; OTP modal cannot be backdrop-dismissed pre-verification; banners render correct colors; autosave pill transitions; mobile (375px) stack layout on each MediaPreviewCard.

---

## Context

The public profile form at `/profile/[token]/[memberId]` (members fill their own data, gated by OTP-to-BNI-email, written as a `ProfileSubmission` for admin approval) has accumulated four real problems:

1. **A serious save-path bug** — a hidden mismatch between the frontend payload shape and the zod validation schema means submissions either fail with a generic "Validation error" or, when they pass, **silently drop most of the data** (member photo URL, product video, all addresses, spouse, children, parents, marital status, phone). Members see "Profile Submitted!" — but the database keeps almost nothing.
2. **Photo / logo / media previews waste space and don't show what the member is actually publishing** — uploads render as a generic 4:3 box up to 192px tall. Members can't see how their photo will appear in the PPT single-person slide (3.8" × 4.5", rounded portrait, ≈ 4:5 aspect), can't see their company logo at sensible scale, and can't see the product video / product photo grid they uploaded at all in a meaningful way.
3. **OTP comes too late.** Members fill the entire 1127-line form, then are asked to verify identity. If their email is wrong / undelivered, all that work is at risk. OTP should gate the form, not the submit.
4. **No draft autosave and no visibility on submission status.** Members lose work on refresh. After submitting, returning members see a blank-looking form again with no indicator that their last submission is pending review.

This refresh fixes all four in a single coherent pass, member-side, with one tiny admin-side touch (an endpoint to expose pending-status to the member view).

---

## Scope

### In scope
- Fix payload-mapping bug in `ProfileForm.tsx` → `profileSubmissionSchema`
- New `<MediaPreviewCard>` layout: half upload control / half live preview, with format-aware preview frames per category
- Move OTP from end-of-form to start-of-flow (member selector → OTP → form)
- Server-side draft autosave (debounced PATCH; new endpoint and table)
- "Pending review" banner on form re-entry, showing what's awaiting approval
- One small admin-side addition: `GET /api/public/[token]/members/[memberId]/profile/status` returning latest pending submission summary (consumed by the member-facing pending banner)

### Out of scope
- Changes to the admin review/approval UI itself
- The 3 untracked migrations on the current branch (unrelated)
- Wizard / stepped form (single-page form stays; better section anchors instead)
- New form fields beyond the one bugfix-driven `spouseDetails` column

---

## Implementation

### 1. Payload-mapping bugfix (must-do; lifts data loss across the board)

**File:** [src/app/profile/[token]/[memberId]/ProfileForm.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/ProfileForm.tsx) (`handleVerified`, lines 254–303)

Replace the spread-and-rename `payload` with an explicit mapping that matches `profileSubmissionSchema` ([src/lib/validations/profile.ts](../../src/lib/validations/profile.ts)). Required transforms:

| Current frontend key | Schema-correct key / shape | Transform |
|---|---|---|
| `phone` | `phoneNumber` | rename |
| `photoUrl` | `memberPhotoUrl` | rename |
| `videoUrl` | `productServiceVideo` | rename |
| `email: ""` | `email: undefined` | empty string → undefined (zod `.email()` rejects "") |
| `maritalStatus: "MARRIED" \| "UNMARRIED"` | `"Married" \| "Unmarried"` | title-case at submit |
| `officeAddress: {line1, line2, area, city, state, country, lat, lng}` | flat `officeAddressLine1`, `officeAddressLine2`, `officeArea`, `officeCity`, `officeState`, `officeCountry` | flatten (lat/lng dropped — schema doesn't take them) |
| `residenceAddress: {…}` | flat `residenceAddressLine1`–`residenceCountry` | flatten |
| `children: ChildData[]` | `childrenDetails: string` | `JSON.stringify(form.children)` when `hasChildren` |
| `parents: {motherName, motherDob, fatherName, fatherDob}` | `parentsDetails: string` | `JSON.stringify(form.parents)` when `hasParents` |
| `spouse: {name, dob, anniversary}` | (no schema field today) | merge into `spouseDetails` JSON string — see decision below |
| `hasParentsDetails` | `hasParents` | rename |

**Spouse decision:** the schema has zero spouse fields, but the form collects them and the `MemberProfile` table has no spouse column either (verified — no `spouse*` cols in schema). Two options:
- **A. Add `spouseDetails: z.string().optional()` to the schema** and store as serialized JSON, mirroring `childrenDetails` / `parentsDetails`. Requires: schema field + column on `MemberProfile`, i.e., a small migration. **Recommended** — without this the spouse fields are lie-fields.
- B. Strip spouse from form. Worse — it's already shown to members.

Pick A. This is the only schema change in this plan; one column add, idempotent migration.

**Also fix the symmetric GET response** in [src/app/api/public/[token]/members/[memberId]/profile/route.ts](../../src/app/api/public/%5Btoken%5D/members/%5BmemberId%5D/profile/route.ts) to return data shaped for the form (rebuild `officeAddress` object from flat columns, parse `childrenDetails` / `parentsDetails` / `spouseDetails` JSON strings back into typed arrays/objects) so re-loading a saved profile re-hydrates correctly.

**Verification gate:** test that a fully filled form round-trips — fill → submit → admin approves → reload form → every field is still there. This is currently broken silently.

---

### 2. `<MediaPreviewCard>` — half-upload / half-preview layout

**New file:** `src/app/profile/[token]/[memberId]/MediaPreviewCard.tsx`

Replaces `<FileUpload/>` usage for the four media slots. Layout:
- `grid grid-cols-2 gap-4` on `sm:` and up; stacks on mobile (upload on top, preview below — preview retains correct frame)
- Left column: existing `<FileUpload/>` upload control, but compacted (single dashed-border box, ~120px tall, no preview inside)
- Right column: a **format-faithful preview frame** styled per category

Preview frames (using `aspect-ratio` CSS, rounded corners matching PPT `_add_rounded_photo`):

| Category | Frame | Reasoning |
|---|---|---|
| `photo` (member photo) | **`aspect-[3.8/4.5]`** (≈ 4:5 portrait), `rounded-2xl`, soft shadow, neutral card background | Mirrors single-person slide photo dimensions ([ppt-service/templates_person.py:141-145](../../ppt-service/templates_person.py#L141-L145)) — what they see is what gets printed |
| `logo` | `aspect-[3/2]` on white card, `object-contain` (so transparent / square logos display as-is) | Logos vary; white-card framing matches PPT single-person slide logo treatment |
| `video` (products/services) | `aspect-video` (16:9), HTML5 `<video controls>` with poster from first frame | Video should be playable; current code already uses `<video controls>` but in the cramped existing frame |
| `product` (multi, up to 8) | Existing grid stays, but each tile gets `aspect-square` with thumbnail `object-cover`; full-size lightbox on click (new — uses existing `lucide-react` icons + a tiny modal) | Members couldn't actually verify uploads at thumbnail size; lightbox solves it |

Preview always shows current value; "Replace" / "Remove" controls overlay top-right of preview (matching existing UX).

**Refactor:** `<FileUpload/>` keeps its current API; `<MediaPreviewCard/>` wraps it for composed layout. No regressions to other callers (FileUpload is currently only used here).

**Files to modify:**
- New `MediaPreviewCard.tsx`
- [src/app/profile/[token]/[memberId]/ProfileForm.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/ProfileForm.tsx) — replace 4 `<FileUpload/>` usages with `<MediaPreviewCard/>`
- [src/app/profile/[token]/[memberId]/FileUpload.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/FileUpload.tsx) — minor: factor preview render into optional `compact` prop so it can render without preview (preview moves to MediaPreviewCard)

---

### 3. OTP-first flow

**Files:**
- [src/app/profile/[token]/[memberId]/ProfileForm.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/ProfileForm.tsx) (rework component flow)
- [src/app/profile/[token]/[memberId]/OtpModal.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/OtpModal.tsx) (already exists; reuse — change call sites)

State machine inside `ProfileForm`:

```
idle  →  otpSent  →  otpVerified  →  formReady  →  submitting  →  submitted
              ↑              ↓
           (resend)      (form unlocks here)
```

Behavior:
1. On member-id route load → automatically `POST /api/public/[token]/otp/send` (same endpoint as today).
2. Render `<OtpModal/>` immediately on top of a skeleton form. Member cannot dismiss.
3. On verify success → modal closes, form unlocks with profile data fetched (`GET …/profile`), draft autosave begins (Section 4).
4. On submit (Section 1's fixed payload) → no second OTP. The verified OTP from step 3 is held in component state and re-sent with the final POST. Server reuses the existing `verifyOtp` check.
   - **Caveat to handle:** OTP currently expires after a window (check [src/lib/otp.ts](../../src/lib/otp.ts)). If expired at submit time, server returns 401; UI re-prompts via the same `<OtpModal/>` and resubmits transparently.
5. Any `POST .../profile/draft` calls (Section 4) **also include the otpCode** so drafts can't be poisoned by anyone else holding a token URL.

**Why this is safe:** OTP's only role today is "prove the email-on-file matches a person who can read it." Doing it once at session start preserves that guarantee; binding draft + final POST to that same OTP keeps the gate.

---

### 4. Server-side draft autosave

**New table** (only schema change after Section 1's `spouseDetails`):

```prisma
model ProfileDraft {
  id              String   @id @default(cuid())
  memberId        String   @unique
  member          Member   @relation(fields: [memberId], references: [id], onDelete: Cascade)
  draftData       Json
  updatedAt       DateTime @updatedAt
  createdAt       DateTime @default(now())
}
```

One draft per member. Drafts are wiped on successful `ProfileSubmission` create.

**New endpoint:** `src/app/api/public/[token]/members/[memberId]/profile/draft/route.ts`
- `PUT` — upsert `ProfileDraft.draftData` with body. Requires valid OTP in body. **No** zod validation on draft (drafts are partial / messy by design).
- `GET` — return current draft if any.

**Client behavior** in `ProfileForm.tsx`:
- After OTP-verify, fetch both `…/profile` and `…/profile/draft`.
- If draft exists, prompt: "You have unsaved changes from [N min/hours ago]. Restore?"
  - Yes → `setForm(draft.draftData)`
  - No → load from saved profile, delete draft
- Debounce (500ms) `setForm` writes through to `PUT …/profile/draft` while form is unlocked.
- Show subtle "Saving…" / "Saved" indicator near the submit button.

**Migration:** new file `prisma/migrations/<date>_add_profile_draft_and_spouse_details/migration.sql` containing both the new table and the `spouseDetails` column add. Idempotent style (matches existing pattern in `20260417b_sync_member_profile_schema/`).

---

### 5. "Pending review" banner

**Server:** new route `src/app/api/public/[token]/members/[memberId]/profile/status/route.ts`
- `GET` — returns `{ pendingSubmission: { id, submittedAt, fieldCount } | null, lastApprovedAt: Date | null }`. Reads `ProfileSubmission` filtered by `memberId` ordered desc.

**Client:** in `ProfileForm.tsx`, after OTP-verify, also fetch this status. Render a top-of-form banner:
- If `pendingSubmission` → amber banner: "Your last update from {when} is awaiting review. New changes you save now will be queued behind it."
- Else if recently approved → success-tone banner: "Profile last updated {when}. Approved."
- Else → no banner.

Banner uses existing token classes (`bg-status-warning`, `bg-status-success`) — already in use in `ProfileForm` line 314.

---

## Critical files (modify)

| File | Change |
|---|---|
| [src/app/profile/[token]/[memberId]/ProfileForm.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/ProfileForm.tsx) | Payload mapping (Sec 1), OTP-first flow (Sec 3), draft autosave wiring (Sec 4), pending banner (Sec 5), swap `<FileUpload/>` → `<MediaPreviewCard/>` |
| [src/app/api/public/[token]/members/[memberId]/profile/route.ts](../../src/app/api/public/%5Btoken%5D/members/%5BmemberId%5D/profile/route.ts) | GET response: rebuild nested address/family objects from flat columns + JSON strings (Sec 1) |
| [src/lib/validations/profile.ts](../../src/lib/validations/profile.ts) | Add `spouseDetails: z.string().optional()` (Sec 1A); accept `email: ""` as undefined via `.transform` |
| [src/app/profile/[token]/[memberId]/FileUpload.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/FileUpload.tsx) | Add `compact` prop (no preview when used inside MediaPreviewCard) |
| `src/app/profile/[token]/[memberId]/MediaPreviewCard.tsx` | **New** — wraps FileUpload with format-aware preview |
| `src/app/api/public/[token]/members/[memberId]/profile/draft/route.ts` | **New** — GET/PUT draft endpoint |
| `src/app/api/public/[token]/members/[memberId]/profile/status/route.ts` | **New** — submission status endpoint |
| [prisma/schema.prisma](../../prisma/schema.prisma) | Add `ProfileDraft` model + `spouseDetails` column on `MemberProfile` |
| `prisma/migrations/<date>_add_profile_draft_and_spouse_details/migration.sql` | **New** — idempotent SQL for both schema additions |

## Existing utilities to reuse (do not reinvent)

- [src/lib/otp.ts](../../src/lib/otp.ts) — `verifyOtp(memberId, otpCode)` — already used; reuse for draft endpoint and on-submit re-check
- [src/lib/utils.ts](../../src/lib/utils.ts) — `titleCaseName()` — keep using for display names
- [src/lib/upload.ts](../../src/lib/upload.ts) — file storage; no change needed
- [src/lib/public-token.ts](../../src/lib/public-token.ts) — `resolveChapterByToken` — reuse for new endpoints
- [src/app/profile/[token]/[memberId]/OtpModal.tsx](../../src/app/profile/%5Btoken%5D/%5BmemberId%5D/OtpModal.tsx) — reuse as-is; only the call site moves

---

## Verification

Per [docs/AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md):

1. **Pre-commit gate (mandatory):** `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build`
2. **Round-trip test (critical — covers Section 1 bugfix):**
   - Fill *every* field in the form (photo, logo, video, 8 product photos, both addresses, spouse, 2 children, both parents)
   - Submit
   - Locally approve the resulting `ProfileSubmission` via direct DB write or admin route
   - Reload the form; every field must be re-populated correctly
3. **OTP-first manual test:** open `/profile/<token>/<memberId>` → verify OTP modal appears immediately and form is locked behind it
4. **Photo preview visual check:** upload portrait + landscape + square photos; preview frame stays 4:5 portrait; member can see actual crop. Generate a single-person PPT slide for the same member and confirm match.
5. **Logo / video / product previews:** logos render with `object-contain` on white background; video is playable; product photos open lightbox.
6. **Draft autosave:** make changes, refresh page (without submitting), confirm prompt to restore appears with correct timestamp; restore loads exact prior state.
7. **Pending banner:** submit (don't approve), reload — amber banner appears. Approve, reload — success banner with timestamp.
8. **OTP expiration during long session:** start session, wait until OTP TTL passes (check `src/lib/otp.ts` for the value), try to submit — UI re-prompts cleanly and resubmits.
9. **Mobile (DevTools 375px):** upload + preview stacks vertically; touch targets ≥44px; OTP modal usable.
10. **Type-check + lint clean.** Build clean. Unit tests pass. No new console errors / warnings.
11. **Production verification (per CLAUDE.md "Verify in prod before claiming done"):** after deploy, fill a profile end-to-end as a real test member; confirm DB row matches.

## Skills to invoke during execution

- `superpowers:using-git-worktrees` — start work in `.worktrees/profile-page-refresh/`
- `superpowers:test-driven-development` — write a payload-mapping test first that proves Section 1's bug, then fix
- `superpowers:subagent-driven-development` — Sections 2 (MediaPreviewCard) and 4/5 (new endpoints) are independent and can be parallelized
- `frontend-design:frontend-design` + `ui-ux-pro-max` — for the MediaPreviewCard visual design
- `superpowers:verification-before-completion` — gate before MR open
