# Blue/Green Production Migration — New VM at bni.letsdoitsmartly.com

> **Predecessor**: main shipped + verified. Latest `gitlab/main` HEAD: `c6919be`.
> **Plan date**: 2026-06-17
> **Scope**: Stand up a second, prod-grade VM that hosts the new dev's feature branch behind a Cloudflare-Access-gated `bni.letsdoitsmartly.com`, validate it, then cut it over to *become* production — while the current `kronos.letsdoitsmartly.com` stays live, untouched, and editable throughout. **8 scaffolding MRs (A–H, this plan) + a feature-integration section (pending the dev's feature list).**
> **Mode**: Planning only. Execution + verification happen in SEPARATE fresh chats, per MR.
> **Companion**: authoring style [docs/plans/PLAN_STYLE_GUIDE.md](PLAN_STYLE_GUIDE.md). Cross-repo work lands in [`tds/tds-infra`](https://192.168.0.25/tds/tds-infra) (`D:\Projects\TDS_Infra`).

---

## 🛑 VERIFY FIRST — three discovery findings that reshape this plan

These were surfaced by the planning discovery pass (2026-06-17) and **must be reconciled before MR-B (provision VM) starts**. Per §Hard Rules #1, the plan is a contract; reality is the source of truth.

1. **The cutover is a Cloudflare Tunnel route reassignment, NOT a DNS A-record swap.** `kronos.letsdoitsmartly.com` is served by a **Cloudflare Tunnel** (`cloudflared` systemd service on the VM) → `localhost:80` → Traefik → app. There is *no* A-record pointing at the VM. The tds-infra Proxmox plan confirms it: *"tunnel is host-independent — just verify curl"* after moving the VM ([tds-infra docs/plans/2026-06-15-proxmox-migration.md:356]). **Cutover = repoint the `kronos.letsdoitsmartly.com` ingress/route to the new VM's tunnel; rollback = repoint it back.** All "DNS swap" language from the planning conversation is superseded by this.

2. **Cloudflare is 100% dashboard-managed — Access is greenfield.** No Terraform, no DNS-as-code, no committed `cloudflared` config, and **no Cloudflare Access (Zero Trust) anywhere on the platform today** ([tds-infra grep: no CF Access config]). Tunnel ID, zone ID, account, and API token are deliberately gitignored / dashboard-only. So MR-C (the Access gate) is **manual dashboard ops with no precedent to copy** — it is a "manual ops + doc" MR, not a code change.

3. **A fleet-wide Proxmox migration exists in tds-infra (~2026-07-15)** ([tds-infra docs/plans/2026-06-15-proxmox-migration.md]) but is a **separate effort and does NOT block this one** (RESOLVED 2026-06-17, Sasha: *"that plan is separate; for now we provision on Hyper-V — no other option"*). So **MR-B provisions on the current Hyper-V host now.** If the Proxmox migration later lands before cutover, it will carry this VM across like any other (its plan already has a "bni convert+replicate" step) — revisit only MR-H's backup target at that point.

---

## Provisioning status — bni-staging (LIVE 2026-06-17)

| Field | Value |
|-------|-------|
| Hostname | `bni-staging` |
| IP | `192.168.0.41/24` — gateway `.1`, DNS `.71` + `8.8.8.8` |
| Network switch | External (same switch as `BNI-TLR-SERVER`) |
| OS | Ubuntu 26.04 LTS cloud image |
| Docker | 29.5.3 + compose plugin |
| RAM / swap | 8 GB static + 2 GB swap |
| Disk | 80 GB VHDX |
| SSH user | `sasha` (sudo + docker group) |
| SSH key (Hyper-V host) | `E:\Virtual\bni-staging\bni-staging_ed25519` |
| Secure Boot | Off |
| **MR-B status** | **NOT YET DONE** — repo clone → `next`, secrets, stack bring-up still pending |

---

## ⛔ Hard Rules (read first — every MR follows them)

1. **Verify before acting.** If reality contradicts this plan, STOP and call AskUserQuestion. Several facts live **only on the VM** (cloudflared config, `.env.production` secrets, the live `~/bni-tlr` checkout, the prod scraper's DB schedule rows) — these are the explicit pre-flight `ssh` checks in §Pre-flight, not assumptions.
2. **kronos.letsdoitsmartly.com is sacred.** No MR in Phase 1 touches the running prod VM, its DB, its tunnel, or `main`'s deploy. The current prod stays live and **editable** (seating, photos, content) the entire time.
3. **Baseline before cutover.** A full prod snapshot (DB row counts + a regenerated reference deck + key-page screenshots) is captured and committed BEFORE Phase 2, as the cutover regression baseline.
4. **Schema-additive only / reversible.** Any code/schema change carries an explicit DOWN. No DROP/RENAME on shared schema.
5. **Secrets never enter git.** New-VM `.env.docker`/`.env.production`, tunnel creds, and CI variables are provisioned out-of-band; the repo keeps only `.env.example`-style placeholders.
6. **No `--no-verify`**, no skipped tests, no skipped hooks.
7. **One MR = one branch = one worktree = one concern.** Tag each MR by `repo` + `domain`.
8. **`next` is transitional.** It carries the new dev's work + the new VM's hostname config until cutover, after which it is merged to `main` and **deleted**. `main` stays the kronos-prod branch until the moment of cutover.
9. **One final report per MR**, with prod/staging verification evidence.

---

## Decisions Locked

| # | Decision | Choice | Provenance |
|---|----------|--------|------------|
| 1 | Migration model | Blue/green: new VM is built, validated, then **becomes** prod | user 2026-06-17 |
| 2 | New VM standard | Built to **prod standard** from day one (backups + monitoring + auto-rollback) — not throwaway staging | user 2026-06-17 |
| 3 | Build/test hostname | `bni.letsdoitsmartly.com`, **Cloudflare-Access-gated** during Phase 1 | user 2026-06-17 |
| 4 | Cutover URL | Keep `kronos.letsdoitsmartly.com` as the permanent user-facing URL; cutover repoints its **tunnel route** to the new VM. `bni.*` is build/test only | user 2026-06-17 + finding #1 |
| 5 | Branch topology | `main` → old prod (kronos) until cutover; **`next` → new VM**; merge `main`→`next` periodically; at cutover `next`→`main`, repoint `main`'s deploy target to new VM, delete `next` | user 2026-06-17 |
| 6 | Scraper on new VM | **Same code**, own DB, **staggered timing via DB/env only** (no code fork) — `BniFetchSchedule` + `POLL_INTERVAL_MS` | user 2026-06-17 + scraper discovery |
| 7 | Scraper rate/session | User accepts running both scrapers against the same BNI account (no rate limits); stagger crons to avoid concurrent-session contention | user 2026-06-17 |
| 8 | Data seed | Full clone of prod data to the new VM ("get all data to make it worthwhile") | user 2026-06-17 |
| 9 | Data freshness at cutover | Scraped data self-heals via the new VM's own scraper; **app-authored data** (photos/audio/seating/manual edits) brought current by a **final dump→migrate→restore of old prod at go-live** | user 2026-06-17 |
| 10 | Old VM fate | After cutover, **old VM → permanent staging** (validate future changes before prod) | user 2026-06-17 |
| 11 | Cutover mechanism | **Cloudflare Tunnel route reassignment** (host-independent), not A-record DNS | finding #1 |
| 12 | Access gate | Greenfield, **manual Cloudflare dashboard** (Zero Trust app + policy); no IaC | finding #2 |
| 13 | Provisioning host | **Hyper-V — `bni-staging` LIVE 2026-06-17** (Ubuntu 26.04, IP 192.168.0.41, SSH user `sasha`). The tds-infra Proxmox plan is separate and not blocking | user 2026-06-17 |

---

## Context

Two environments today, both on the `192.168.0.x` LAN (authoritative per the live `tds-infra` `prometheus.yml`; note [docs/DEPLOYMENT.md](../DEPLOYMENT.md) lists stale `192.168.2.x` values — confirm on the VM, do not assume):

| Host | Role | Notes |
|------|------|-------|
| `bni-server` **192.168.0.40** (`bni@`) | **current prod app VM** | Docker stack + Traefik + `cloudflared` systemd tunnel |
| `gitlab-vm` **192.168.0.25** | GitLab CE + registry + co-located runner | self-signed TLS (`curl -k`) |
| `monitor-vm` **192.168.0.26** (`sasha@`) | Prometheus/Grafana/Alertmanager/Blackbox | `tds-infra` at `/home/sasha/tds-infra` |
| `TDSSERVER` **192.168.0.20** | Hyper-V host + backup target (`E:\Backups\kronos`) | golden VM templates live here |

**The kronos stack** (5 services on `bni-network`, deployed with a 3-file compose overlay `-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml`):

| Service | Image (prod) | Port | Role |
|---------|--------------|------|------|
| `app` | `${CI_REGISTRY_IMAGE:-bni-tlr}/app:${IMAGE_TAG:-latest}` | 3000 (internal) | Next.js 16 / React 19 |
| `db` | `postgres:15-alpine` | 5432 (internal) | Postgres; container `bni-tlr-db-1`, user `bni_user`, db `bni_tlr` |
| `bni-worker` | `…/worker:…` | — | Playwright BNI scraper (registry path is `worker`, service is `bni-worker`) |
| `ppt-service` | `…/ppt-service:…` | 5051 (internal) | Python Flask + python-pptx + FFmpeg |
| `traefik` | `traefik:v2.11` | 80, 8082 | reverse proxy; routes `Host(kronos.letsdoitsmartly.com)` → app:3000 |

**Public ingress:** Cloudflare Tunnel (`cloudflared` systemd, `/etc/cloudflared/config.yml`) → `localhost:80` → Traefik → app. **TLS terminates at Cloudflare**; Traefik is plain `:80`.

**Deploy today:** GitLab CI `deploy` job (main-only, auto) SSHes `$DEPLOY_USER@$DEPLOY_HOST` (CI variable = Tailscale IP) and runs `cd ~/bni-tlr && git pull gitlab main && … ./scripts/deploy-zero-downtime.sh $CI_COMMIT_SHORT_SHA`. The `build` job (main-only) builds + pushes all 3 images to the GitLab registry tagged `<sha>`+`latest`. **A `next` branch triggers no pipeline today** — workflow rules only fire on MR / main / tag.

**Migrations:** applied on the VM during deploy by `docker compose … run --rm --no-deps app npx prisma migrate deploy` ([scripts/deploy-zero-downtime.sh:219-222]). CI never migrates.

**Scraper timing is data-driven, not a code cron:** `BniFetchSchedule.frequencyConfig` (JSON), `useMeetingDayScheduling`, the legacy `{early,mid,late}MonthCron` columns, and `nextScheduledAt` live in the **DB**; the only env knob is `POLL_INTERVAL_MS` (prod `30000`). So "same code, different timing" (Decision #6) is a DB/env change.

### What already exists (reuse, don't rebuild)
- **VM provisioning:** Hyper-V clone from `E:\Virtual\_Templates\Debian-13-Docker-Template.vhdx` (~5 min), documented in [tds-infra hyperv/setup-guides/linux-vm-template.md].
- **Data seed/restore:** [scripts/make-dev-dump.sh] (clone+scrub+dump+tar) and [docs/dev-dump-import.md] (restore). For a **full** (un-scrubbed) seed per Decision #8, reuse the same `pg_dump -Fc | pg_restore` + volume-tar pattern without the scrub block.
- **Monitoring onboarding:** documented 9-step [tds-infra runbooks/onboarding-new-project.md]; exporters compose [tds-infra projects/kronos/exporters/bni-server-compose.yml]; alerts auto-apply by `host`/`project` label.
- **Backup:** [tds-infra hyperv/kronos-daily-pull.ps1] (daily 02:50 → TDSSERVER, GFS 7d+4w+6m, textfile-collector monitored).
- **Deploy/rollback + helper tests:** [scripts/deploy-zero-downtime.sh], [scripts/rollback.sh], [scripts/tests/test-deploy-helpers.sh] (10 tests, no bats).

---

## Regression Protection Protocol (non-negotiable)

The protected artifact is **the running kronos production system**. Per Hard Rule #2 it must stay untouched and functionally identical throughout Phase 1.

1. **Phase-1 invariant — zero prod mutation.** No Phase-1 MR SSHes to `bni@192.168.0.40` for anything but **read-only** inspection (pre-flight checks). No write to prod DB, prod tunnel, or `main`'s deploy. CI changes (MR-D) add *new* jobs keyed on `next`; they must not alter the `main`/`production` deploy or `build` jobs (assert via a `.gitlab-ci.yml` diff that the `deploy`/`build`/`rollback` job bodies are byte-identical).
2. **Cutover baseline BEFORE Phase 2** (commit-1 of the cutover MR): `pg_dump` of prod + row-count snapshot per key table (`Member`, `MemberProfile`, `MonthlyScore`, `RawActivityData`, `SeatingArrangement`, `BniFetchSchedule`), a regenerated reference `.pptx` for a fixed input, and screenshots of `/`, `/login`, a public chapter page. Stored in `tests/fixtures/baseline/cutover-pre.*`.
3. **Post-cutover verification BEFORE removing the Access gate / deleting `next`:** the new VM regenerates the same deck (compare slide-by-slide to baseline — only data-current diffs allowed), row counts ≥ baseline, all key pages render, auth works on the kronos hostname.
4. **Strict invariants:** new VM gets its **own** DB + secrets (no prod-credential reuse); the new VM's scraper writes only to the new DB; the Access gate stays on `bni.*` until cutover.
5. **Rollback (per phase):**
   - *Phase 1:* `docker compose … down` the new VM and/or `git revert <merge-sha>` on `next`; prod is unaffected by construction.
   - *Cutover:* **repoint the `kronos.letsdoitsmartly.com` tunnel route back to the old VM** (and/or restart old-VM `cloudflared`); the old VM is still running and authoritative. Then `git revert` the `main` deploy-target repoint.

---

## Required Skill Stack (every MR — non-negotiable)

```
superpowers:using-superpowers
superpowers:executing-plans
superpowers:using-git-worktrees
superpowers:subagent-driven-development
superpowers:dispatching-parallel-agents
superpowers:test-driven-development
superpowers:systematic-debugging
superpowers:verification-before-completion
superpowers:requesting-code-review
superpowers:finishing-a-development-branch
simplify
```
**Append for UI work** (only the feature-integration section, if the dev's features touch `.tsx`): `frontend-design:frontend-design` + `ui-ux-pro-max`.

### Skill cheat sheet
| MR | Repo | Domain | Subagents | TDD | Verify | UI |
|----|------|--------|-----------|-----|--------|----|
| A | kronos | code (hostname param) | 1–2 | yes (deploy-helpers + new unit) | staging curl | — |
| B | infra | ops (provision VM) | 1 | n/a (smoke) | `docker compose ps` health | — |
| C | cloudflare | manual dashboard | 1 | n/a (Access challenge) | browser + `cf-access` | — |
| D | kronos | CI (`next` target) | 1–2 | yes (deploy-helpers) | pipeline green on `next` | — |
| E | data | ops (seed) | 1 | n/a (row-count smoke) | counts + photos render | — |
| F | worker | DB/env (stagger) | 1 | yes (schedule unit) | staggered fetch logs | — |
| G | infra | config (monitoring) | 1 | n/a (promtool) | `/targets` UP | — |
| H | infra | config (backup) | 1 | n/a (restore drill) | backup artifact + restore | — |

---

## Pre-flight — to run at the START of execution (these facts live only on the VM/dashboard)

Unlike a code-only round, this migration has irreducible VM/dashboard state. Run these **read-only** checks first and record the values into the executing chat; ABORT and ask if any contradict Decisions Locked.

```bash
# A. Confirm the live prod SSH target + repo dir (RESOLVED: prod=192.168.0.40, staging=192.168.0.41)
ssh bni@192.168.0.40 'hostname; ls -d ~/bni-tlr && cd ~/bni-tlr && git remote -v && git rev-parse --abbrev-ref HEAD'

# B. Read the cloudflared tunnel config — how kronos.* ingress maps, single host vs wildcard
ssh bni@192.168.0.40 'sudo cat /etc/cloudflared/config.yml; ls /etc/cloudflared/*.json; systemctl status cloudflared --no-pager'

# C. Capture the live scraper schedule (so the new VM can be staggered, not duplicated)
ssh bni@192.168.0.40 "docker exec bni-tlr-db-1 psql -U bni_user -d bni_tlr -c \
 'SELECT \"useMeetingDayScheduling\",\"frequencyConfig\",\"earlyMonthCron\",\"midMonthCron\",\"lateMonthCron\",\"nextScheduledAt\",timezone FROM \"BniFetchSchedule\";'"

# D. Read the real .env on the VM (names only — DO NOT paste secret VALUES into the chat/plan)
ssh bni@192.168.0.40 'cd ~/bni-tlr && cut -d= -f1 .env.docker; test -f .env.production && cut -d= -f1 .env.production'

# E. Confirm current backup chain is live (Hyper-V pull vs decommissioned temp-backup)
ssh bni@192.168.0.40 'crontab -l | grep -i backup || echo "no app-VM cron"'
#   + on TDSSERVER: check Scheduled Task "kronos-daily-pull" Last Run Result
```

### Drift gate at execution start
HEAD pinned at `c6919be` (2026-06-17). If >24h elapsed or `gitlab/main` advanced, re-confirm the 3 hostname-coupling line refs in MR-A and the `.gitlab-ci.yml` job line refs in MR-D before editing; halt only on drift.

---

## Sequencing / Parallel Execution Plan

```
        ┌─────────────────────────── Wave A (parallel, independent) ───────────────────────────┐
        │                                                                                       │
   MR-A (kronos: hostname param) ──┐                                                             │
   MR-B (provision new VM) ────────┤                                                             │
        │                          │                                                             │
        └──────────────┬───────────┘                                                            │
                       ▼                                                                          │
   MR-D (CI: next→new-VM deploy)  ──needs A (param) + B (host)──▶ first `next` deploy lands       │
                       ▼                                                                          │
   MR-C (Cloudflare Access gate) ──needs B (VM reachable on :80)                                  │
                       ▼                                                                          │
   MR-E (seed data) ──needs B+D (stack running on new VM)                                         │
                       ▼                                                                          │
   MR-F (stagger scraper) ──needs E (DB seeded) + pre-flight C (live schedule)                    │
                                                                                                  │
   MR-G (monitoring) ──needs B──┐  parallel with C/E/F                                            │
   MR-H (backup)      ──needs B──┘                                                                │
        └──────────────────────────────────────────────────────────────────────────────────────┘
                       ▼
   ───────── validate on gated bni.* ─────────▶  PHASE 2 CUTOVER (separate MR + baseline)
```
Rationale: MR-A and MR-B have no dependency and start together. MR-D wires the deploy once both exist. C/E/F/G/H then proceed largely in parallel against the live new VM. Cutover is gated on full Phase-1 validation + the feature-integration section.

---

## MR-A — Parameterize the public hostname + smoke-test URL

**Repo**: kronos · **Domain**: code · **Branch**: `feat/parameterize-public-hostname` · **Worktree**: `.worktrees/bg-mr-a/`
**Goal**: Remove the 3 hardcoded `kronos.letsdoitsmartly.com` couplings so the same images serve a different hostname per VM, driven by env.

### Pre-flight checks
- Confirm the 3 coupling sites still match (drift gate): `docker-compose.yml:31`, `scripts/deploy-zero-downtime.sh:307,310` + `scripts/rollback.sh:165,168`, `.gitlab-ci.yml:182-184,215-217`.

### Files
- MODIFY `docker-compose.yml:31` — Traefik router rule → `Host(\`${PUBLIC_HOSTNAME:-kronos.letsdoitsmartly.com}\`)` (compose interpolates env at `up`).
- MODIFY `scripts/deploy-zero-downtime.sh:300-321` — smoke test URL → `https://${PUBLIC_HOSTNAME}/api/health` (default kronos for backward-compat).
- MODIFY `scripts/rollback.sh:160-170` — same smoke-URL parameterization.
- MODIFY `.env.example` — document `PUBLIC_HOSTNAME` (no trailing slash) + that `NEXTAUTH_URL` must match it.
- VERIFY (Do-NOT-touch the behavior of): `.gitlab-ci.yml` `environment.url` — handled per-target in MR-D, not here.
- Test: MODIFY `scripts/tests/test-deploy-helpers.sh` — add a case asserting the smoke-URL builder honors `PUBLIC_HOSTNAME` and defaults to kronos when unset.

### TDD-first task order
1. **Baseline**: `git rev-parse HEAD` recorded; run `bash scripts/tests/test-deploy-helpers.sh` → all green (commit-1: `chore: baseline deploy-helpers before hostname param`).
2. **Write failing test** for the smoke-URL builder honoring `PUBLIC_HOSTNAME` → run → expect FAIL (`unbound variable`/old hardcoded host).
3. **Implement** the env-driven URL in deploy + rollback; default to kronos.
4. Run helper tests → PASS; `npm run build` (compose interpolation is runtime, so also `docker compose -f docker-compose.yml config` to confirm the label renders).
5. Pre-commit gate + commit. Push, MR, merge to **`next`** (NOT main — this rides with the new VM).

### Verification
- `PUBLIC_HOSTNAME=bni.letsdoitsmartly.com docker compose -f docker-compose.yml config | grep Host(` shows the bni rule.
- Unset → renders the kronos rule (prod unaffected).

### Rollback
- `git revert <merge-sha>` on `next`. Prod never saw it.

---

## MR-B — Provision the new prod-grade VM

**Repo**: infra (tds-infra docs/runbooks) · **Domain**: ops · **Branch**: `chore/provision-bni-vm` · **Worktree**: n/a (ops)
**Goal**: A Debian-13 + Docker VM, reachable on `:80`, with a `~/bni-tlr` clone tracking `next` and its own secrets.

> **Provisioning host LOCKED: Hyper-V** (Decision #13). The Proxmox plan is separate and not blocking; if it lands before cutover it will carry this VM like any other.

### Steps (Hyper-V path)
1. Clone `Debian-13-Docker-Template.vhdx` per [tds-infra hyperv/setup-guides/linux-vm-template.md]; set hostname (e.g. `bni-staging`), static LAN IP, SSH keys, timezone Asia/Kolkata.
2. `git clone` the kronos repo to `~/bni-tlr`, add remote `gitlab`, `git checkout next`.
3. Create `.env.docker` + `.env.production` with **new-VM** values: `NEXTAUTH_URL=https://bni.letsdoitsmartly.com`, fresh `NEXTAUTH_SECRET`, its **own** `DB_PASSWORD`, `BNI_ENCRYPTION_KEY`, `WORKER_API_KEY`, registry creds. (Hard Rule #5 — out of band.)
4. `PUBLIC_HOSTNAME=bni.letsdoitsmartly.com docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml up -d` (images pulled from registry — confirm the VM can `docker login` the GitLab registry; else build locally).
5. Open exporter ports (9100/8080/9187) from `192.168.0.26` only (for MR-G).

### Verification
- `docker compose ps` → all 5 healthy; `curl -sf http://localhost:80/api/health` (via Traefik) on the VM → 200.
- App reachable on `:80` from the LAN (pre-Cloudflare).

### Rollback
- Destroy the clone; nothing else depends on it yet.

---

## MR-C — Stand up bni.letsdoitsmartly.com tunnel route + Cloudflare Access gate

**Repo**: cloudflare (dashboard) + tds-infra doc · **Domain**: manual ops · **Branch**: `docs/bni-tunnel-and-access` (runbook only)
**Goal**: `bni.letsdoitsmartly.com` resolves to the new VM via tunnel and is gated by Cloudflare Access (Zero Trust) so it is not publicly reachable.

> **Greenfield, manual (finding #2).** No IaC precedent. Record exactly what is clicked in a new [tds-infra projects/kronos] runbook so cutover + future staging can repeat it.

### Steps
1. On the new VM: install `cloudflared`, create a **new tunnel** (or add ingress to a new tunnel), `config.yml` ingress `hostname: bni.letsdoitsmartly.com → service: http://localhost:80`, enable systemd service.
2. Cloudflare dashboard: DNS `CNAME bni → <new-tunnel-id>.cfargotunnel.com` (proxied).
3. Cloudflare Zero Trust → Access → add an **Application** for `bni.letsdoitsmartly.com`; policy = allow only Sasha's email(s) (decide IdP: one-time-PIN email is simplest greenfield).
4. Decide gate scope: since this is staging, **gate the entire hostname** (including the app's normally-public `/public`, `/profile`, `/api/public` paths) — simplest and safest. Document that cutover will remove the gate.

### Verification
- Browser → `https://bni.letsdoitsmartly.com` shows the **Cloudflare Access challenge**, then the app after auth.
- `curl https://bni.letsdoitsmartly.com/api/health` without an Access token → blocked (302/403).
- Prod `kronos.letsdoitsmartly.com` unaffected (separate tunnel/route).

### Rollback
- Disable the Access app + delete the DNS record + stop the new tunnel. Old prod untouched.

---

## MR-D — Add `next` branch pipeline + new-VM deploy target

**Repo**: kronos · **Domain**: CI · **Branch**: `ci/next-branch-deploy-target` · **Worktree**: `.worktrees/bg-mr-d/`
**Goal**: Pushing `next` builds images and deploys them to the new VM, without touching the `main`/production path.

### Files
- MODIFY `.gitlab-ci.yml`:
  - workflow rules (`:22-26`) — add a branch arm so `next` pushes run a pipeline.
  - `build` (`:114-149`) — allow on `next`; tag `next` images distinctly (`$CI_COMMIT_SHORT_SHA` + a `next-latest`) to avoid `:latest` collision with prod (gap flagged in discovery).
  - NEW job `deploy-next` (clone of `deploy`, `:173-202`) — rule `CI_COMMIT_BRANCH == "next"`; `environment: { name: staging, url: https://bni.letsdoitsmartly.com }`; remote cmd `cd ~/bni-tlr && git pull gitlab next && … ./scripts/deploy-zero-downtime.sh $CI_COMMIT_SHORT_SHA`; uses **new** CI vars `DEPLOY_HOST_NEXT`, `DEPLOY_USER_NEXT`, `DEPLOY_SSH_KEY_NEXT`.
  - Do-NOT-touch: the existing `deploy`, `build`, `rollback` job bodies (assert byte-identical per §Regression #1).
- Test: MODIFY `scripts/tests/test-deploy-helpers.sh` if the `next` image tag changes the `SVC_IMAGE`/rotation logic.
- New CI/CD variables (GitLab UI, out of band): `DEPLOY_HOST_NEXT` (new VM IP), `DEPLOY_USER_NEXT`, `DEPLOY_SSH_KEY_NEXT`.

### TDD-first task order
1. Baseline helper tests green (commit-1).
2. Write/extend failing test if tag logic changes → FAIL → implement → PASS.
3. `git diff` proves `deploy`/`build`/`rollback` bodies unchanged (only additions).
4. Pre-commit gate + commit; push `next`; watch the pipeline create + run `deploy-next` (MWPS not applicable — direct branch push); confirm new VM updates.

### Verification
- Pushing `next` → pipeline builds + `deploy-next` succeeds → new VM serves the new SHA at `https://bni.letsdoitsmartly.com` (behind Access).
- A `main` push still deploys ONLY to old prod (unchanged).

### Rollback
- `git revert <merge-sha>` on `next`; remove the new CI vars.

---

## MR-E — Seed the new VM's DB + uploads from prod (full clone)

**Repo**: data · **Domain**: ops · **Branch**: `chore/seed-bni-vm-data` · **Worktree**: n/a
**Goal**: New VM's DB + upload volumes carry a full copy of prod data (Decision #8).

### Steps
1. On prod VM (read-only): `docker exec bni-tlr-db-1 pg_dump -Fc --no-owner --no-acl -U bni_user bni_tlr > kronos-full-<date>.dump` (full, **un-scrubbed** per Decision #8 — note PII stays behind the Access gate, Decision #3/#12).
2. Tar the prod volume set (authoritative per the off-host/Hyper-V backup): `bni-tlr_uploads_data`, `bni-tlr_member_photos`, `bni-tlr_profile_uploads`, `bni-tlr_slide_content`.
3. On new VM: `pg_restore --no-owner --no-acl --clean --if-exists` into its DB; extract volume tars into `/var/lib/docker/volumes/<vol>/_data`.
4. Run new VM's `docker compose … run --rm --no-deps app npx prisma migrate deploy` to apply any migrations the restored `_prisma_migrations` doesn't have (see feature-integration note on untracked migrations).

### Verification
- Row counts on new VM == prod for `Member`, `MemberProfile`, `MonthlyScore`, `RawActivityData`, `SeatingArrangement`.
- Member photos + profile media render in the new VM's UI; a generated deck matches prod for the same input.

### Rollback
- Drop + recreate the new VM's DB; re-seed.

---

## MR-F — Stagger the new VM's scraper timing (DB/env only)

**Repo**: worker · **Domain**: DB/env · **Branch**: `chore/stagger-bni-vm-scraper` · **Worktree**: `.worktrees/bg-mr-f/`
**Goal**: New VM runs the **same** scraper code but on an offset schedule so it doesn't collide with prod's BNI session (Decision #6/#7). No code fork.

### Pre-flight
- Use the live prod schedule captured in §Pre-flight check C as the thing to offset *away from*.

### Files / changes
- DB (new VM only): `UPDATE "BniFetchSchedule" SET "frequencyConfig" = <offset JSON> / "nextScheduledAt" = <staggered>` and/or adjust the `{early,mid,late}MonthCron` columns to non-overlapping hours.
- env (new VM `.env.docker`): keep `POLL_INTERVAL_MS=30000` (or higher on staging).
- Test (kronos repo, TDD): add/confirm a `worker` unit test asserting `getFrequencyForPhase` prefers the DB `frequencyConfig` over `DEFAULT_FREQUENCY_CONFIG` (locks the "DB overrides code" contract we rely on). Write failing → implement/confirm → PASS.

### Verification
- New VM worker logs show fetches at the offset times; new VM DB receives fresh `RawActivityData`; prod schedule unchanged.

### Rollback
- Reset the new VM's `BniFetchSchedule` row.

---

## MR-G — Onboard the new VM to monitoring (tds-infra)

**Repo**: tds-infra · **Domain**: config · **Branch**: `feat/monitor-bni-staging` (in tds-infra)
**Goal**: New VM is a Prometheus scrape target with alerts auto-applied.

### Files (tds-infra)
- `cp -r projects/_template projects/bni-staging` (or extend `projects/kronos`).
- Deploy exporters on the new VM via a `*-compose.yml` modeled on `projects/kronos/exporters/bni-server-compose.yml` (node:9100 host-net, cadvisor:8080, postgres:9187 → new VM's `localhost:5433` + DB pw in non-committed `.env`).
- MODIFY `monitoring/prometheus/prometheus.yml` — add `node`/`cadvisor`/`postgres`/`traefik`(:8082)/`blackbox` targets with `host: bni-staging, project: kronos` labels.

### Verification
- `promtool check config` passes; after `git pull` + `curl -X POST http://127.0.0.1:9090/-/reload` on `monitor-vm`, `/targets` shows the new VM **UP**; a deliberate stop triggers `PrometheusTargetDown` after 10m.

### Rollback
- Revert the prometheus.yml block + reload; stop exporters on the VM.

---

## MR-H — Add the new VM to the backup chain (tds-infra)

**Repo**: tds-infra · **Domain**: config · **Branch**: `feat/backup-bni-staging` (in tds-infra)
**Goal**: New VM's DB + uploads are backed up to prod standard (Decision #2).

> Hyper-V pull path (Decision #13). Only if the separate Proxmox migration lands before cutover, switch this to a PBS job.

### Files (tds-infra, Hyper-V path)
- Extend [hyperv/kronos-daily-pull.ps1] (or a parallel `bni-staging-daily-pull.ps1`) to pull the new VM's `pg_dump` + the 4 volume tarballs to `E:\Backups\bni-staging\daily`; emit a `bni_staging_pull_last_success_timestamp_seconds` textfile metric (so MR-G's alerts cover backup staleness).
- Register the Windows Scheduled Task on TDSSERVER.

### Verification
- A manual run produces `<date>.db.sql.gz` + `.uploads.tar.gz`; a restore drill into a scratch DB succeeds; the staleness metric is fresh.

### Rollback
- Disable the scheduled task; remove the script.

---

## Phase 2 — Cutover (separate MR + its own baseline)

Outlined here; gets its own kickoff once Phase 1 + feature-integration validate.

1. **Capture cutover baseline** (§Regression #2) — commit-1.
2. **Freeze app-authored edits on old prod** (announce a short window; stop seating/photo/content edits).
3. **Final data sync**: fresh `pg_dump` of old prod → `pg_restore` into the new VM → `prisma migrate deploy` (brings the new VM's data fully current incl. last-week's seating/photos).
4. **Repoint ingress (finding #1)**: move the `kronos.letsdoitsmartly.com` tunnel route to the new VM; set the new VM's `NEXTAUTH_URL=https://kronos.letsdoitsmartly.com`; **remove the Cloudflare Access gate** (app's own NextAuth takes over).
5. **Repoint code ownership**: merge `next` → `main`; change `main`'s deploy target to the new VM (the `deploy` job's `DEPLOY_HOST` now = new VM, or swap which host `main` tracks); **delete `next`**.
6. **Verify** (§Regression #3): deck diff, row counts, page renders, auth on the kronos hostname, scraper running.
7. **Rollback if needed**: repoint the tunnel route back to the old VM (still live) + revert the `main` deploy-target change.

## Phase 3 — Steady state

- Old VM → **permanent staging** (Decision #10): point `bni.letsdoitsmartly.com` (still Access-gated) at the *old* box; future feature branches deploy there for validation before `main`→prod. Single `main` → new-prod pipeline (your normal trunk model).
- Retire the dual-branch model — `next` is gone; all churn is single-trunk on `main`.

---

## 🧩 Feature-integration section — PLACEHOLDER (pending the dev's feature list)

To be filled when Sasha shares the features. Known concrete items already surfaced by discovery that belong here:

- **Untracked migrations must be committed/converted before they reach any VM:** `prisma/migrations/20260417_designation_improvements/` and `20260417b_sync_member_profile_schema/` are valid migration folders but **untracked in git** — `git pull` won't bring them, so `migrate deploy` won't apply them. `prisma/migrations/add_validation_status.sql` is a **loose file**, not a migration folder — `migrate deploy` ignores it entirely; fold its `ALTER TABLE "BniCredential" ADD COLUMN IF NOT EXISTS "validationStatus" TEXT;` into a proper migration folder.
- **Schema drift:** prod has `NOT NULL` on `MemberProfile.displayFirstName/displayLastName` while the Prisma schema says nullable ([[project-schema-drift-memberprofile]]) — verify live DDL before any migration that touches those columns.
- Each feature MR follows the same per-MR structure (Branch/Worktree/Goal/Pre-flight/Files/TDD/Verification/Rollback), lands on `next`, deploys to the new VM via MR-D, and is validated behind the Access gate.

---

## Pre-commit Gate (every MR)

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```
- Deploy/CI MRs (A, D): also `bash scripts/tests/test-deploy-helpers.sh`.
- Worker MR (F): also `cd worker && npm test`.
- tds-infra MRs (G, H): `promtool check config` / `promtool check rules` (G); a restore-drill smoke (H). `npm`/`tsc` N/A — state so explicitly.

## Cross-cutting regression checks (run after each MR)
- `kronos.letsdoitsmartly.com` still serves 200 on `/api/health` and renders `/` (prod untouched).
- A `main` push still deploys only to the old VM.
- The new VM's scraper writes only to the new DB; prod's `BniFetchSchedule` is unchanged.

## Cross-cutting "trap files"
| File | Why it's a trap | Mitigation |
|------|-----------------|------------|
| `.gitlab-ci.yml` | MR-A (env doc) + MR-D (new jobs) both touch it; risk of altering the prod `deploy`/`build` | MR-D asserts those job bodies byte-identical; sequence A before D |
| `docker-compose.yml` | MR-A edits the Traefik label that also serves prod | env-default to kronos so unset = prod behavior |
| `scripts/deploy-zero-downtime.sh` / `rollback.sh` | shared by both VMs; **`rollback.sh` still has the legacy `ps -q \| head -1` picker** (the 2026-04-24 bug class, [[project-deploy-head1-bug]]) | MR-A only touches the smoke URL; flag the rollback picker as a separate known risk, do NOT bundle a fix |
| `prisma/migrations/` | untracked new migrations (feature section) | commit/convert before any VM `migrate deploy` |

## Required reading for the execution chat
- This plan + [docs/plans/PLAN_STYLE_GUIDE.md](PLAN_STYLE_GUIDE.md) + [docs/DEPLOYMENT.md](../DEPLOYMENT.md).
- tds-infra: `runbooks/onboarding-new-project.md`, `hyperv/setup-guides/linux-vm-template.md`, `hyperv/kronos-daily-pull.ps1`, `docs/plans/2026-06-15-proxmox-migration.md` (the overlap).

## Open items — TO RESOLVE before execution
| # | Item | Resolution |
|---|------|------------|
| 1 | Provisioning host | **RESOLVED 2026-06-17 — Hyper-V now** (Proxmox plan separate, not blocking) |
| 2 | Live prod SSH IP (`.0.40` vs `.2.25`) + repo dir (`~/bni-tlr`) | pre-flight check A |
| 3 | Tunnel: single-host vs wildcard ingress (affects whether bni.* is a new entry) | pre-flight check B |
| 4 | Whether `temp-backup.sh` (gitlab@.25) is decommissioned vs the Hyper-V pull is authoritative | pre-flight check E |
| 5 | Access gate scope: whole hostname vs carve-outs for public paths | MR-C (recommend whole-hostname for staging) |
| 6 | `next` image tagging to avoid `:latest` registry collision with prod | MR-D (recommend `next-latest` + sha) |

## Post-merge cleanup (per MR + at cutover)
- Archive this plan to `docs/plans/archive/2026-06/` after cutover completes.
- Update `MEMORY.md`: add a `project_blue_green_migration.md` entry (decisions + cutover-via-tunnel + old-VM-is-now-staging); update `project_pending_features.md`; at cutover write a `docs/decisions/2026-XX-blue-green-landed.md` record (per the `2026-04-24-infra-landed.md` precedent).
- `git worktree remove` each `.worktrees/bg-mr-*`.

## Fresh-Chat Execution Prompts

### Common autonomy directive (every MR)
> **Decisions locked**: §Decisions Locked at the top of this plan is final. Do NOT re-ask about anything covered there.
> **No assumptions** for anything NOT in §Decisions Locked — especially the §Pre-flight VM/dashboard facts: read them first; if reality contradicts the plan, STOP and call AskUserQuestion. Routine implementation choices — pick sensibly.
> **kronos prod is sacred** (Hard Rule #2): Phase-1 MRs touch prod read-only at most. Capture the cutover baseline before Phase 2.
> Send ONE final report at end. Do not bypass tests, lint, or pre-commit hooks (`--no-verify` is forbidden).

### Common skill stack (every MR)
> Invoke the full stack in §Required Skill Stack via the Skill tool before writing any code. UI work (feature section only) appends `frontend-design:frontend-design` + `ui-ux-pro-max`.

### Common pre-commit gate
> `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build` (+ per-MR extras in §Pre-commit Gate).

### MR-A prompt
> Execute MR-A from `docs/plans/2026-06-17-blue-green-prod-migration.md`. Branch `feat/parameterize-public-hostname` at `.worktrees/bg-mr-a/`, merge to **`next`** (not main).
> **Context**: three sites hardcode `kronos.letsdoitsmartly.com` — make them env-driven (`PUBLIC_HOSTNAME`, default kronos) so the same images serve `bni.letsdoitsmartly.com` on the new VM.
> **Files**: MODIFY `docker-compose.yml:31`, `scripts/deploy-zero-downtime.sh:300-321`, `scripts/rollback.sh:160-170`, `.env.example`; test in `scripts/tests/test-deploy-helpers.sh`.
> **Skills**: full stack. **TDD-first**: failing helper test for the env-driven smoke URL → FAIL → implement → PASS. **Regression**: unset `PUBLIC_HOSTNAME` must render the kronos rule (prod-safe). Pre-commit gate + `docker compose config` check. Verify, then report.

### MR-B prompt
> Execute MR-B (provision the new VM) on the **Hyper-V host** (Decision #13): clone the Debian-13 Docker template per [tds-infra hyperv/setup-guides/linux-vm-template.md]; clone repo to `~/bni-tlr` tracking `next`; create new-VM `.env.docker`/`.env.production` (Hard Rule #5, out of band); `PUBLIC_HOSTNAME=bni.letsdoitsmartly.com docker compose <3-file overlay> up -d`. Verify all 5 services healthy + `curl localhost:80/api/health`. Report.

### MR-C prompt
> Execute MR-C (manual Cloudflare). Create the new tunnel + `bni.letsdoitsmartly.com` ingress → new VM `localhost:80`; DNS CNAME; a Zero-Trust Access application gating the whole hostname to Sasha's email (greenfield, finding #2). Record every step in a tds-infra runbook. Verify the Access challenge appears and unauthenticated curl is blocked; confirm prod kronos is unaffected. Report.

### MR-D prompt
> Execute MR-D from the plan. Branch `ci/next-branch-deploy-target` → `next`. Add a `next` arm to workflow rules, allow `build` on `next` (distinct `next-latest`+sha tags), add a `deploy-next` job (env staging, url bni.*) using new CI vars `DEPLOY_HOST_NEXT`/`DEPLOY_USER_NEXT`/`DEPLOY_SSH_KEY_NEXT`, remote `git pull gitlab next`. **Do NOT alter** the `deploy`/`build`/`rollback` bodies (assert byte-identical). TDD via deploy-helpers. Push `next`, watch `deploy-next` go green, confirm the new VM updates. Report.

### MR-E / MR-F / MR-G / MR-H prompts
> Execute MR-E (full data seed) / MR-F (stagger scraper via DB+env) / MR-G (monitoring onboarding in tds-infra) / MR-H (backup chain in tds-infra) per their sections. Each: pre-flight read-only check first, then the steps, then the listed verification; prod stays untouched; report with evidence.

### Master orchestration prompt (one-paste-to-execute)
> You are executing the Blue/Green Production Migration plan at `docs/plans/2026-06-17-blue-green-prod-migration.md`. Read it once, then execute.
> **Step 0** — invoke the §Required Skill Stack.
> **Step 1** — run §Pre-flight checks A–E (read-only). Provisioning host is locked to Hyper-V (Decision #13). If >24h since 2026-06-17, run the §Drift gate.
> **Step 2** — Wave A: dispatch MR-A and MR-B in parallel (separate worktrees/branches, A→`next`). Then MR-D (needs A+B), then C/E/F/G/H against the live new VM.
> **Step 3** — validate fully on the gated `bni.letsdoitsmartly.com`; fold in the feature-integration section once Sasha provides it; only then proceed to Phase 2 cutover (its own baseline + MR).
> **AUTONOMY MANDATE — DO NOT WAIT FOR ME** except: (a) a §Pre-flight check contradicts a Locked Decision, (b) any step would mutate kronos prod, or (c) the irreversible cutover ingress repoint — pause for those. Read it once at start, then execute. Begin with Step 0.
