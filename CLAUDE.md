# Kronos BNI TLR Tracker — Project Context for Claude

> Auto-loaded every prompt. Keep this short; put depth in `docs/` and link.

## What this is

BNI chapter management tool for the **Kronos chapter** (Ahmedabad, India; meeting day Wednesday). Owner: **Sasha** of TechnoDoc Solutions. Production app at **kronos.letsdoitsmartly.com**.

Stack: Next.js 16 + React 19 + Prisma 5 (Postgres) + Python Flask (PPT service via `python-pptx`) + Playwright (BNI scraper worker) + Traefik. Dockerized, deployed to a single VM, CI via self-hosted GitLab CE.

## Environment (developer host)

- Primary working dir: `d:\Projects\GoGreen`
- Platform: Windows Server 2022. Shell: bash (NOT PowerShell for shell scripts — use git-bash or WSL for anything `#!/usr/bin/env bash`).
- Worktrees live at `.worktrees/<topic-kebab>/` (already gitignored). Create with `git worktree add .worktrees/<topic> -b <branch>`.
- Git remote: `gitlab` only (no `origin` — GitHub mirror was removed).
- GitLab CE at `https://192.168.0.25` (self-signed TLS — every `curl` needs `-k`).
- Prod VM: `ssh bni@192.168.2.25` (key auth, no password, passwordless sudo).

## Key scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Next.js dev server on localhost:3000 |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | TypeScript type check |
| `npm run test:unit` | Vitest unit tests |
| `npm run build` | Next.js production build |
| `npx prisma migrate dev` | Create/apply local migrations |
| `docker compose up -d` | Full local stack |
| `docker compose up -d db` | Just Postgres (for Prisma work) |
| `bash scripts/tests/test-deploy-helpers.sh` | Deploy script unit tests (needs git-bash/WSL) |

## Workflow for implementation work

Follow [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md) — this is the canonical reference for:
- Worktree + branch setup
- Per-task pre-commit gate (lint, tsc, tests, build)
- MR flow + GitLab CE approval quirks
- Deploy watching (`glab ci view`, success signal, rollback response)
- Memory updates on success

For non-trivial work, always use the skill stack: `superpowers:using-git-worktrees` + `superpowers:subagent-driven-development` + `superpowers:test-driven-development` + `superpowers:verification-before-completion`. When UI is touched, also `frontend-design:frontend-design` + `ui-ux-pro-max`.

Plans live in [docs/plans/YYYY-MM-DD-<topic>.md](docs/plans/). Completed plans don't get deleted — move old ones to `docs/plans/archive/YYYY-MM/` when doing housekeeping.

For any user-facing UI change, follow [docs/process/uiux-track-c.md](docs/process/uiux-track-c.md) — Flow section in the plan (PLAN_STYLE_GUIDE §10), semantic tokens only, loading/empty/error states, UX Council on member/public-facing screens, staging verification.

## Where to find things

### Architecture (stable reference material)
- PPT service (Python): [docs/architecture/ppt-service.md](docs/architecture/ppt-service.md) — pipeline, module layout, photo sizing, theme system
- App theme (dark/light): [docs/architecture/theme-system.md](docs/architecture/theme-system.md)
- Future PPT theme builder: [docs/architecture/theme-builder.md](docs/architecture/theme-builder.md)

### Runbooks (operational)
- Deployment + troubleshooting + safe migrations: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) (absorbed the old ZERO-DOWNTIME-DEPLOY-RUNBOOK on 2026-04-24)
- **Platform infra (monitoring + GitLab CE)** lives in a separate repo: [`tds/tds-infra`](https://192.168.0.25/tds/tds-infra). Anything about Prometheus rules, alerts, dashboards, scrape targets, GitLab tokens / users / approval quirks, backup retention, etc. — go there. Local clone path on dev machine: `D:\Projects\TDS_Infra`.

### Decisions (historical record)
- Infra work landed 2026-04-24 (MR !41/!42/!43): [docs/decisions/2026-04-24-infra-landed.md](docs/decisions/2026-04-24-infra-landed.md)
- Multi-person PPT layout tuning (RESOLVED): [docs/decisions/multi-person-layout-tuning.md](docs/decisions/multi-person-layout-tuning.md)

### Plans (active + historical)
- All plans: [docs/plans/](docs/plans/)
- Agent execution guide: [docs/AGENT_EXECUTION_GUIDE.md](docs/AGENT_EXECUTION_GUIDE.md)
- Currently open plans (2026-04-24):
  - [2026-04-24-deploy-head1-picker-fix.md](docs/plans/2026-04-24-deploy-head1-picker-fix.md) — deploy swap picker
  - [2026-04-24-chapter-role-enum-cleanup.md](docs/plans/2026-04-24-chapter-role-enum-cleanup.md) — drop dead ChapterRole enum

## Standing conventions

- **Never truncate data** in PPT output — auto-size fonts instead. Title case everywhere. R&T + Weekly follow seating order, not alphabetical.
- **Exact-match member names** — no fuzzy matching (Mansi/Mani burn from earlier).
- **Pin all dependency versions** (no `^` or `~`). Use `npm ci` not `npm install` for installs. This is a supply-chain security stance; applies to every language.
- **Prevent, don't just alert** — for operational guardrails (disk, deploy, monitoring), the primary defense is structural prevention, with notification as a secondary layer.
- **Verify in prod before claiming done** — code compiling isn't the same as the feature working.
- **Member active/inactive is auto-synced** from scheduled BNI fetches with a 50% safety guard. Don't propose manual cleanup controls unprompted.
- **Fully automated merge+deploy** — don't add manual approval gates to CI/CD unless there's a specific reason. Trust the pipeline + auto-rollback.
