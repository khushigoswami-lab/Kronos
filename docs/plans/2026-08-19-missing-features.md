# 2026-08-19 Missing features — architecture + workstreams

Branch: `next` (work in place; dirty tree already holds WS2/WS3 stubs).
Orchestration: `UNIVERSAL_MULTI_AGENT_ORCHESTRATION.md`.

## One agreed architecture

- Keep the Prisma `MeetingDay` enum as all 7 days so existing rows and cutoff math still load.
- New/changed meeting days are **Tuesday–Friday only** via `selectableMeetingDays` + Zod on create/update/signup.
- UI pickers use `selectableMeetingDays`, not the full enum.
- Do not add a second layout/PPT pipeline. Reuse `/layouts`, `layout-options.ts`, `auto-generate`, and `email.ts`.
- Do not add Razorpay in this plan (payment collection stays stubbed unless a later workstream is explicitly scoped).
- Name validation stays **exact match against local roster** (`namesMatchBniDatabase`). No live BNI Connect API unless a later workstream is scoped.
- Report distribution reuses `src/lib/email.ts`; WhatsApp stays share-link (same pattern as RSVP invite), not a WhatsApp Business API.

## Execution order

```
WS1 Meeting days (schema + pickers + admin can change day)
  → WS2 VP decision popup (ack column + profile dialog)
  → WS3 Slide background (solid vs theme image)
  → WS4 Duplicate templates
  → WS5 Showrunner PPT generate + review
  → WS6 PPT types (Welcome / Intro / Default Meeting Sequence)
  → WS7 Post-meeting extras + role views
  → WS8 Report distribution (email / WhatsApp link / in-app)
```

Independent later streams (WS4+) must not edit WS1–3 files.

## Global constraints

- Pin dependency versions; no `^` / `~`.
- Semantic UI tokens only; loading/empty/error states on new UI.
- Exact-match member names; no fuzzy matching.
- TDD: failing test first. Existing `src/lib/validations/chapter.test.ts` is the RED suite for WS1.
- Do not commit unless the orchestrator says so (user has not requested commits).
- Do not rewrite unrelated modules.

## Workstream 1 — Meeting days

**Purpose:** Chapters cannot pick Sunday, Monday, or Saturday. Chapter admin can change meeting day (Tue–Fri). Super-admin chapter form uses the same list.

**Owner:** Implementation agent  
**Dependencies:** none  
**Files owned:** `src/lib/validations/chapter.ts`, `src/lib/validations/chapter.test.ts`, `src/lib/validations/signup.ts`, `src/components/signup/SignupWizard.tsx`, `src/components/forms/ChapterForm.tsx`, `src/components/settings/ChapterInfoTab.tsx`, `src/app/api/chapters/[chapterId]/route.ts` (admin vs chapter-admin meetingDay allowlist only), tests next to those files.

**Out of scope:** Prisma enum change, pricing, WS2–8.

**Acceptance:**
- `selectableMeetingDays` is `TUESDAY WEDNESDAY THURSDAY FRIDAY`.
- create/update/signup Zod reject SUNDAY, MONDAY, SATURDAY.
- Signup wizard and ChapterForm dropdowns omit those days.
- CHAPTER_ADMIN of the chapter can update `meetingDay` only (not full chapter PUT). SUPER_ADMIN still does full PUT.
- Settings Chapter Info shows meeting day and lets CHAPTER_ADMIN / SUPER_ADMIN change it with loading/error toast.

**Tests:** existing `chapter.test.ts`; add API test for chapter-admin meetingDay update vs forbidden full update; component test for picker options if cheap.

## Later workstreams (briefs at dispatch time)

- **WS2:** Wire `ReviewDecisionDialog` + `decisionAcknowledgedAt` into public profile page + ack API.
- **WS3:** Finish `resolveSlideBackground` so color ≠ hardcoded theme image.
- **WS4:** Duplicate template action in slide/layout manager.
- **WS5:** Showrunner build BUILDING calls auto-generate; READY/REVIEWED opens/reviews deck.
- **WS6:** Persist PPT type Welcome / Intro / Default Meeting Sequence; picker after login or settings.
- **WS7:** Role completion, highlights, missing-data alerts; role-filtered report views.
- **WS8:** Email report on complete; WhatsApp share link; in-app notification.
