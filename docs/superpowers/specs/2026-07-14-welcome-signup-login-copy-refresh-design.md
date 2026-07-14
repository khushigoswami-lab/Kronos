# Welcome / Signup / Login Copy Refresh — Phase 1 Design

**Date:** 2026-07-14
**Status:** Approved by user, pending spec self-review
**Phase:** 1 of 2 (Phase 2 — admin Content Management + Plan Management tabs — is a separate, later spec)

## Context

The public `/welcome` marketing page, `/signup` wizard, and `/login` page currently brand
everything as "Kronos" and reference chapter-specific details (Wednesday meeting day, an
8-module à-la-carte catalog with stale pricing) that don't belong on a page meant to sell
the product to any BNI chapter. This spec covers a content-only refresh: copy, branding
text, module structure, signup band ranges, and login title — no new admin tooling yet.

Phase 2 (not covered here) will add a super-admin-only "Content Management" tab and a
"Plan Management" tab so these same fields become editable without a code deploy. This
phase's job is to get the actual content correct today, and to make sure the underlying
data (Module table pricing) is already correct so Phase 2 has nothing stale to inherit.

## 1. Branding (header, hero, footer)

Replace the "K" badge + "Kronos" wordmark with a "BNI" badge + generic wordmark. No image
logo for now — plain text badge, by user's choice (an image logo becomes possible via
Phase 2's Content Management tab).

- `src/components/welcome/WelcomeHeader.tsx`: badge text "K" → "BNI"; wordmark "Kronos" →
  "Chapter Management"
- `src/app/welcome/page.tsx` footer: same badge change; copyright line
  `"© {year} Kronos — built for BNI chapters."` → `"© {year} BNI Chapter Management."`
- All other "Kronos" mentions in hero/CTA/HowItWorks/TrustStrip copy reworded — see §4

## 2. Header nav — FAQ section (new, not a relabel)

- `WelcomeHeader.tsx` nav link "Modules" → **"FAQ'S"**, linking to a new `#faq` anchor
  (NOT reusing `#modules` — user explicitly does not want a duplicate/placeholder link)
- "How it works" nav link unchanged
- New `FaqSection` component added to `src/app/welcome/page.tsx`, positioned after
  `TrustStrip` and before the closing CTA band
- Content — 5 Q&A pairs, simple accordion or stacked list:

  1. **How much does it cost?** Traffic Light Scoring is ₹20/member per 6 months, PPT
     Suite is ₹30/member per 6 months, and Reports is free.
  2. **How long does setup take?** Setup typically takes a few days, not same-day — most
     chapters finish between Monday and Thursday, ahead of their weekly meeting.
  3. **Do members need to install anything?** No — members fill in their profile and
     photo through a link, no app or account required for them.
  4. **Can we start with just one module and add more later?** Yes — each module is
     independent, so you can start with what you need and add the others anytime.
  5. **Is our chapter's data private to us?** Yes — each chapter's members, scores, and
     reports are isolated from other chapters. The platform's super admin can access any
     chapter's data for support purposes.

  (A 6th FAQ about band-upgrade proration was proposed and dropped — user confirmed it
  isn't accurate to how the product works today.)

## 3. Module Showcase restructure

`src/components/welcome/ModuleShowcase.tsx` changes from the current 3-category/8-module
layout (stale hardcoded prices ₹149/₹179/₹199, unrelated to the live `Module` table) to
**3 main modules**, each with sub-feature bullets:

| Module | Price | Sub-features shown |
|---|---|---|
| **Traffic Light** | ₹20/member/6mo | Evolution, Scoring System, Members |
| **PPT Suite** | ₹30/member/6mo | Seating Arrangement, Profile Form & Profile Reviews, Layouts, Slide Manager |
| **Reports** | Free | Events, MC Reports, Kitty (Finance Management), EduSlots Management, Feature Slots, 30 sec, Custom Achievements, Specific Ask |

Notes:
- Content is hardcoded in Phase 1 (per user instruction: "list them anyway, changeable
  later" — Phase 2 makes prices/names/sub-items editable).
- Several Reports sub-items (MC Reports, Kitty, 30 sec, Custom Achievements) do not
  correspond to any built feature today — confirmed verified against the codebase and
  explicitly approved by the user as marketing-only for now, not an oversight.
- The live `Module` table (via `prisma/seed-modules.ts` or equivalent) gets its pricing
  corrected to match: Traffic Light ₹20, PPT Suite ₹30, Reports ₹0 — keeping the DB and
  marketing page consistent so Phase 2's live-data wiring has correct source data.
- `ModuleShowcase.tsx`'s stale TODO referencing a nonexistent `/api/public/plans` should
  be removed/corrected as part of this change (the real endpoint is
  `/api/public/modules`); actually wiring the component to fetch from it is a Phase 2
  concern, not Phase 1 — Phase 1 only fixes the hardcoded content and DB data to agree
  with each other.

## 4. Wording cleanup — Kronos & "Wednesday" removal

| Location | Current | New |
|---|---|---|
| `HowItWorks.tsx` heading | "From Tuesday prep to Wednesday wrap-up, Kronos carries the chapter through every step." | "From pre-meeting prep to post-meeting wrap-up, this carries your chapter through every step." |
| `TrustStrip.tsx` point 1 | "TechnoDoc Solutions built Kronos to run its own chapter's Wednesdays — not as a generic template." | "TechnoDoc Solutions built this to run real BNI chapter meetings — not as a generic template." |
| `TrustStrip.tsx` point 2 | "Proven every Wednesday" / "...runs live, week after week, for the Kronos chapter in Ahmedabad." | "Proven every meeting" / "...runs live, week after week, for a real BNI chapter in Ahmedabad." |
| `TrustStrip.tsx` point 3 | "Seven modules, priced individually per member..." | "Three modules, priced individually per member..." (fixes existing 7-vs-8 inconsistency, matches new 3-module structure) |
| `welcome/page.tsx` closing CTA band | "...the same way Kronos runs them every Wednesday." | "...the same way real BNI chapters run their meetings." |

All content in this section becomes admin-editable in Phase 2.

## 5. Signup member bands

`src/lib/validations/signup.ts` `MEMBER_BANDS` changes from overlapping bands:
```
50–60, 60–70, 70–80, 80–90, 90–100, 100–110, 110–120, 120–130, 130–140, 140–150, 150–200
```
to non-overlapping bands:
```
51–60, 61–70, 71–80, 81–90, 91–100, 101–110, 111–120, 121–130, 131–140, 141–150, 151–200
```
- `upperBound` values are unchanged (60, 70, 80 ... 200) — only `id` and `label` shift
- Top band stays wide and open-ended: "151–200"
- **Data-safety requirement:** band `id`s change format (e.g. `"50-60"` → `"51-60"`),
  which is a breaking change for any already-persisted `memberBandId` values. The
  implementation plan must include a check (and migration if needed) for any existing
  chapters/records referencing the old IDs before the schema/validation change ships —
  this must not silently break existing signups.
- Any other consumer of `MEMBER_BANDS` (e.g. `SignupWizard.tsx`) updates automatically
  since it imports the shared constant — no separate duplicate list should be introduced
  (per prior project history of a duplicate list going stale).

## 6. Login page title/subtitle

`src/app/(auth)/layout.tsx` (shared across all `(auth)` routes, including login):
- Badge: stays "BNI" (already generic, unchanged)
- `<h1>`: "TLR Tracker" → **"BNI Chapter Management"**
- Subtitle: "Traffic Light Report Management System" → **"Meeting, Scoring & Slide
  Management for BNI Chapters"**

`src/app/(auth)/login/page.tsx` metadata:
- `title`: "Sign In | BNI TLR Tracker" → "Sign In | BNI Chapter Management"
- `description`: "Sign in to your BNI TLR Tracker account" → updated to match new naming

**Explicitly out of scope for Phase 1:** other "TLR Tracker" mentions elsewhere in the
app (root layout metadata, `src/app/admin/page.tsx`, `src/app/admin/analytics/page.tsx`,
`src/components/layout/Sidebar.tsx`, `src/lib/export/pdf.ts`) are untouched — user only
asked about the login page specifically.

## Testing / verification notes

- No new server logic beyond the seed/migration data correction (§3) and the signup band
  ID data-safety check (§5) — this is primarily a content/copy change.
- Should verify in a dev build that: FAQ section renders and anchors correctly from the
  nav link, ModuleShowcase displays correct 3-module/pricing content, signup band
  dropdown shows correct non-overlapping ranges, and login page renders new title/subtitle.
- Existing unit tests referencing old `MEMBER_BANDS` ids/labels, old ModuleShowcase
  category names, or "TLR Tracker" login title text will need updating to match.

## Explicitly deferred to Phase 2 (separate spec, not part of this plan)

- Super-admin-only "Content Management" tab: editable fields for logo/branding text, hero
  copy, HowItWorks/TrustStrip wording, FAQ items, module descriptions and Reports
  sub-items list.
- Super-admin-only "Plan Management" tab: admin API routes (`/api/admin/modules` or
  similar) for editing `Module` price/name/status/add/remove, plus wiring
  `ModuleShowcase.tsx` on the public page to fetch live data from
  `/api/public/modules` instead of hardcoded content.
