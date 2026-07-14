# Kronos — UI/UX process, per feature (Track C: live product)

> The Kronos-specific cut of the company process doc (`TDS-UIUX-Process-Unified-v2.md`, kept with
> the owner — ask for the current copy/artifact link). Kronos's declared profile: **Track C · tier:
> standard** — but treat member/public-facing surfaces (scoreboards, profile forms) as **showcase**.
> **In-flight branches are grandfathered; this applies from your next feature onward.**

## Before you build — the plan doc gets a Flow section (Gate 1)

Every plan (`docs/plans/YYYY-MM-DD-<topic>.md`, authored per
[`PLAN_STYLE_GUIDE.md`](../plans/PLAN_STYLE_GUIDE.md) §10) whose MRs change user-facing flow includes:

1. **The job in one sentence** — "A member updates their profile photo from a WhatsApp link in under 2 minutes."
2. **The straight-line path** as numbered steps.
3. Each step attacked with the **four reduction questions** — mark the surviving verdict per step:
   **Remove** (does it need to exist?) · **Default** (prefill, user confirms) · **Defer** (ask at the
   moment of need, never earlier) · **Automate** (system does it).
4. **Unhappy paths**: first-run/empty, zero results, error, no permission. No unhappy paths = not finished.

Plans with no user-facing change write `No user-facing flow change` in Context instead.

**Member/public-facing screens** additionally get a **UX Council** run *before* the owner reviews
them — five critics as **parallel subagents** + a judge:

> "Run a UX council on this. Simulate five independent critics — First-Timer, Distracted User, Power
> User, Error Magnet, Accessibility Auditor — each giving their harshest specific critique without
> seeing the others'. Then act as Judge: dedupe, rank by user impact vs effort, output the top 5
> changes with rationale. Context: [users, job, device]. Material: [flow steps or screenshots]."

Tie-breaks favour the **First-Timer** for public surfaces, the **Power User** for daily-operator
screens (seating editor, slide manager). Record the judge's top findings in the plan doc.

## While you build — Gates 0 + 2 are already locked

- **Semantic tokens only in components** — the rule and its scope live in
  [`docs/architecture/theme-system.md`](../architecture/theme-system.md); tokens are defined in
  `src/app/globals.css`. Hardcoded palette values in new app/component code are a review defect.
- **Documented exceptions follow the token-export rule instead**: PDF/email exports, the
  `ppt-service` python-pptx templates, and the theme-independent traffic-light hexes may hardcode —
  each copy carries a comment pointing back at the token source so drift is traceable.
- **PPT decks are a UI surface.** The weekly deck is the most-seen output of this product — deck
  template changes get the same ease/consistency bar (and council, when member-facing) as DOM screens.
- `frontend-design:frontend-design` + `ui-ux-pro-max` for anything touching `src/app/**`,
  `src/components/**`, or design tokens (already mandated — [`docs/AGENT_EXECUTION_GUIDE.md`](../AGENT_EXECUTION_GUIDE.md)).
- **Reopening a locked decision** (theme, approved flow, scope) = an entry in
  [`docs/decisions/`](../decisions/) with an estimated cost in days; the owner accepts or declines
  *before* the work happens.

## Before you merge — Gate 5, Kronos's own path

- [ ] Pre-commit gate green: `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build`
- [ ] Every new/changed screen demonstrated in **loading / empty / error** with realistic data
      (a 40-character member name, a full-chapter roster, ₹12,34,567.89 TYFCB amounts)
- [ ] Ease-heuristics pass: one primary action per screen · core job ≤3 screens · never ask what you
      can infer/default · next action always obvious · buttons say what happens ("Generate deck",
      never "Submit") · instant visible feedback · undo beats confirm dialogs · empty states teach
- [ ] Council run + findings recorded (member/public-facing screens only)
- [ ] **Staging verification**: exercised on the staging VM (branch `next` auto-deploys there);
      a written audit note in [`docs/audits/`](../audits/) for risky or wide-reaching changes
- [ ] **Verify in prod before claiming done** (CLAUDE.md standing convention)

**Do not add manual approval gates to CI/CD** — merge→deploy→auto-rollback is fully automated here by
design (CLAUDE.md). This checklist is *pre-merge* discipline, never a deploy-time human gate.
