# BNI Connect Banner — Design

**Goal:** A new chapter that hasn't connected working BNI credentials sees a persistent, unmissable reminder on every dashboard page telling them to connect their BNI account first — not a confusing empty Traffic Lights report with no explanation. The reminder disappears automatically, on its own, the moment their credentials are confirmed valid.

**Architecture:** One new client component (`BniConnectBanner`), rendered once in the shared dashboard layout so it shows above every page's content. No new API routes, no schema changes — it reuses the existing `BniCredential` model and the existing `GET /api/chapters/[chapterId]/bni-credentials/status` endpoint.

## Background (what already exists)

- `BniCredential` (`prisma/schema.prisma:360`) stores encrypted BNI username/password per chapter, with `isValidated: boolean` and `validationStatus` fields set by the existing validation flow.
- `src/app/api/chapters/[chapterId]/bni-credentials/status/route.ts` already exposes this status.
- The Settings page (`src/app/(dashboard)/settings/page.tsx`) is a single stacked page (not tabs) with a "BNI Automation" section (`src/components/settings/BniAutomationTab.tsx`) that already has a working `CredentialForm` for entering/validating credentials.
- `src/app/(dashboard)/layout.tsx` currently renders the sidebar + page content with zero gating — a chapter with no credentials at all sees the same Traffic Lights page as a fully connected one, just with every count at zero. This is the confusing state being fixed.

## Design

**Component: `BniConnectBanner`**
- New file: `src/components/bni-automation/BniConnectBanner.tsx`.
- On mount, reads `selectedChapterId` from `useChapterContext` (same source `/traffic-lights` already uses) and fetches `GET /api/chapters/{chapterId}/bni-credentials/status`.
- While loading: renders nothing (avoids a flash of the banner before the status is known).
- The status endpoint returns `404` when no `BniCredential` row exists yet for the chapter, or `200` with `{ isValidated: boolean, ... }` once one does. Both "404" and "200 with `isValidated: false`" mean "not connected yet" — banner shows. Only "200 with `isValidated: true`" hides it.
- When showing: renders a slim, full-width notice bar with copy "Connect your BNI account to start pulling your chapter's data" and a "Connect Now" button linking to `/settings` (the BNI Automation section there).
- If `isValidated === true`: renders nothing. Since this check re-runs on every page load (not cached client-side across navigations beyond the component's own mount), the banner disappears the first time the dashboard is loaded after credentials are validated — no manual dismissal, no stale state.

**Wiring:** `src/app/(dashboard)/layout.tsx` renders `<BniConnectBanner />` once, directly above `{children}`, so every dashboard route (Traffic Lights, Members, Seating, Scoring, Settings, etc.) shows it consistently until resolved. This is a banner, not a page gate — existing pages keep rendering underneath exactly as they do today (including their own empty states); the only change is the added reminder above them.

**Not in scope:** No changes to the empty-state rendering of Traffic Lights/Members/etc. themselves, no changes to the credential validation flow itself, no new API routes, no dismiss/snooze behavior (the banner is meant to persist until actually resolved, per explicit requirement).

## Testing Approach

- Component test for `BniConnectBanner`: renders nothing while loading, renders the notice when `isValidated: false` or no credential row, renders nothing when `isValidated: true`.
- Integration check on the dashboard layout: banner appears above children when the status fetch resolves un-validated.
