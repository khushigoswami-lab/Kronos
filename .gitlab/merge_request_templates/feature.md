## What & why

<!-- Link the plan doc: docs/plans/YYYY-MM-DD-<topic>.md -->

## UI/UX gates — [docs/process/uiux-track-c.md](../../docs/process/uiux-track-c.md)

- [ ] Plan doc has a **Flow** section (numbered steps + Remove/Default/Defer/Automate + unhappy paths) — or states `No user-facing flow change`
- [ ] **Semantic tokens only** in components (`docs/architecture/theme-system.md`); documented exceptions (PPT/PDF/email, traffic-light hexes) comment back to the token source
- [ ] Every new/changed screen shown in **loading / empty / error** with realistic data
- [ ] **UX Council** run on member/public-facing screens, judge's findings recorded in the plan — or N/A
- [ ] Pre-commit gate green: `lint · tsc · test:unit · build`
- [ ] Verified on **staging** (`next` → staging VM); audit note in `docs/audits/` if risky

<!-- Reminder: no manual approval gates on CI/CD — pipeline + auto-rollback is the deploy discipline. -->
