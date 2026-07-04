# Prompt: Build the Kronos Public Marketing Page (`/welcome`)

> Copy everything below this line and hand it to a fresh implementing agent.

---

Execute a single, small, self-contained task: build the public marketing/landing page for the Kronos multi-chapter platform at `/welcome`. This is a carved-out first slice of MR-C from the full implementation plan at `docs/superpowers/plans/2026-07-04-kronos-enterprise-multi-chapter-platform.md` — read that file's Context, Decisions Locked, and MR-C section for full background before starting, but this task is scoped narrower than that MR: **build only the page itself, nothing behind it.**

**Context**: Kronos (Next.js 16 + React 19 + Tailwind v4 + shadcn/ui) is a BNI chapter-management tool moving from single-chapter to a self-serve, multi-chapter platform. `/welcome` is the first thing a visitor sees — a marketing page showcasing the product's modules and inviting them to sign up. Nothing else in the platform (signup wizard, pricing checkout, billing) exists yet — this page's "Get Started" button should link to `/signup`, a route that does not exist yet and will 404 today. That's expected and fine for this task; do not build `/signup` as part of this work, and do not treat the 404 as something to fix.

**Goal**: A polished, on-brand, dark/light-theme-aware public page at `src/app/welcome/page.tsx` that:
1. Has a hero section — product name/tagline, a primary "Get Started" CTA linking to `/signup`, and a secondary "Already have an account? Log in" link to the existing `/login` page (unchanged, do not touch it).
2. Shows a card per purchasable module — pull the list from `GET /api/public/plans` if that route already exists in the codebase; **if it doesn't exist yet, do not build it** — hardcode a static array of module names/descriptions/placeholder prices directly in the page component instead, clearly commented `// TODO: replace with GET /api/public/plans once MR-A/MR-D ship`, so swapping in the real API later is a one-line change. The real module list (for the hardcoded placeholder): Scoring & Attendance, Profile Reviews, Meeting Operations, Seating Arrangement, Slide Manager, Layout Builder, Presentation Suite.
3. Uses the app's existing dark/light theme token system (`getCssVar()` / the CSS variable set in `src/app/globals.css` — do not hardcode colors) and existing `src/components/ui` primitives (Card, Button, etc.) — follow whatever component patterns are already established elsewhere in the app; do not introduce a new design system or new UI primitives.
4. Is a genuinely new, standalone route — it must not modify, delete, or change the behavior of `/`, `/login`, `LoginForm.tsx`, or `(dashboard)/page.tsx` in any way.

**Files**:
- NEW: `src/app/welcome/page.tsx`
- NEW: `src/components/welcome/ModuleShowcase.tsx` (the module-cards section, kept separate from the page file per house convention of small, focused files)
- MODIFY: `src/lib/auth.config.ts` — add `/welcome` to the `publicRoutes` array (find the existing array and append; do not restructure it)
- Test: `tests/unit/app/welcome.test.tsx` (if this codebase has existing page-level component tests — check for an existing pattern under `tests/unit/app/` or similar before deciding whether to add one; if no such pattern exists anywhere in the codebase, skip a dedicated test file and instead verify via `npm run build` + manual browser check, and say so explicitly in your final report)

**Explicitly out of scope for this task** (do not build, even if it seems like the natural next step):
- `/pricing`, `/signup`, or any checkout/provisioning logic
- The real `GET /api/public/plans` API route
- Any payment, module-purchase, or account-creation logic

**Skills**: Use `superpowers:using-superpowers` first, then `frontend-design:frontend-design` + `ui-ux-pro-max` for the visual/UX work, `superpowers:test-driven-development` if a test file is added, `superpowers:verification-before-completion` before reporting done.

**Pre-commit gate** (must pass before committing):
```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

**Verification** (manual, do these before reporting done):
1. Visit `/welcome` in both light and dark mode — confirm it reads correctly in both, no hardcoded colors that break in either theme.
2. Click "Get Started" — confirm it attempts to navigate to `/signup` (a 404 is expected and correct right now).
3. Click "Already have an account? Log in" — confirm it correctly reaches the existing, unchanged `/login` page and that page still works exactly as before.
4. Resize to a mobile viewport — confirm no horizontal scroll, module cards stack sensibly.
5. `npm run build` succeeds with no new errors or warnings introduced.

**Commit** with a message like `feat: add public marketing page at /welcome` (plus the `Co-Authored-By` trailer per house convention — check `git log` for the exact recent format before committing).

Report back with: what you built, the verification results above, and explicitly confirm you did NOT touch `/`, `/login`, or build anything from the "explicitly out of scope" list.
