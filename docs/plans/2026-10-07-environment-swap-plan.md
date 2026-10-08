# Environment Swap — Production moves to the bni VM, staging to the old kronos VM

> **Predecessor**: Investigation `INVESTIGATION.md` (2026-10-07, read-only) + owner task A01 in [2026-10-07-consolidated-task-list.md](2026-10-07-consolidated-task-list.md).
> **Plan date**: 2026-10-07 (gitlab/main = `23f56602`, gitlab/next = `d78dc9b5`; `main` is a strict ancestor of `next`, verified again today).
> **Scope**: swap environment ROLES (not data) in one controlled change window: CI/variables, hostnames, Cloudflare, git (`main` := `next`), backups, monitoring, staging data copy with all outbound OFF, kronos.letsdoitsmartly.com -> bni redirect.
> **Status**: DRAFT for owner review. Nothing in this plan has been executed. Items marked **[UNVERIFIED]** were not checked and must be confirmed in the step that uses them.
> **Execution model**: per owner memory, the main session plans/tracks/decides; Sonnet agents execute. Follow [AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md) for worktree/MR/pre-commit-gate mechanics. Agents never merge their own MR and never print secret values (tokens, keys, passwords, connection strings, the chapter `publicToken`).

---

## 0. Hard rules (read first)

1. **Order is the safety mechanism.** CI variables + hostnames are repointed BEFORE `main` advances (Phase 3 before Phase 4). `main` is only fast-forwarded to a commit that has already been deployed and verified on staging.
2. **Production data never moves.** The bni VM (192.168.10.61) keeps its DB and volumes. Staging gets a COPY, taken out of production read-only (`pg_dump`, `tar`), never the other way round.
3. **No pipeline may run on `next` or `main` between the moment a host variable changes and the moment the target host is ready.** A change freeze (no merges to `next`/`main`, no manual CI jobs) is in force from Phase 1 to the end of Phase 4.
4. **One concern per window.** The swap is not combined with runner, runtime, cache, dependency or schema changes. The CI MR contains hostnames, the one-time deploy guard and the rollback `PUBLIC_HOSTNAME` fix only (plus an optional "retag instead of rebuild", see D6).
5. **Keep**: `resource_group: bni-release`, SHA-immutable tags, 3-tag rotation, the 80 % disk gate, post-deploy smoke test + auto-rollback.
6. **Owner-only actions** (agents must not do them): rotate the leaked `MAINTENANCE_PAT`; any Cloudflare change; the Hyper-V RAM change; toggling `main` branch protection; deleting Docker volumes / old backups (agents were previously blocked from bulk volume removal, the classifier will deny it, the owner performs or explicitly approves each removal).
7. **Never** use fuzzy matching for member names (exact email / exact name only), never truncate data, pin dependency versions (unchanged repo conventions).
8. Secrets handling: no step below needs a secret value to be displayed. Where a value must move, it moves file-to-API or file-to-file without `echo`/`set -x`; the transcript must never contain it.

---

## 1. Decisions locked

### 1a. Owner decisions (binding, from the brief)

| # | Decision |
|---|---|
| 1 | Swap roles. Production = bni-staging VM `192.168.10.61` (`sasha@`, serves bni.letsdoitsmartly.com, holds all live data). Staging = old bni-server VM `192.168.10.60` (`bni@`, Hyper-V name `BNI-TLR-SERVER`), new hostname **staging.letsdoitsmartly.com**. |
| 2 | Tag old `main` as `archive/main-tenure1-2026-10`, then fast-forward `main` to `next`. Afterwards `main` -> bni VM (production), `next` -> old kronos VM (staging). |
| 3 | Repoint variables/hostnames BEFORE `main` advances. |
| 4 | kronos.letsdoitsmartly.com becomes a permanent full redirect to bni via a Cloudflare edge redirect rule with path mapping. |
| 5 | bni VM gets 6 GB static RAM; ~49 scratch volumes + 4.7 GB ad-hoc backups cleared only after backup verification, owner performs/approves removal. |
| 6 | Owner applies Cloudflare changes from the checklist in section 9. |
| 7 | Staging = production copy with ALL outbound OFF before its first start. |
| 8 | Archive EVERYTHING from the old kronos VM off-server with checksums; then import Oct 2025-Jan 2026 MonthlyScore/RawActivityData into bni's `kronos` chapter, exact email/name match only, owner-reviewed match list, dry run first. |
| 9 | Repoint backups, restic, cron, Prometheus alerts, blackbox, Grafana, internal DNS, GitLab environments, CLAUDE.md/docs, rollback `PUBLIC_HOSTNAME`, missing `.env` keys on the kronos VM, `DEPLOY_SSH_KEY` protection flags. |
| 10 | Prerequisite: owner rotates `MAINTENANCE_PAT`. |
| 11 | No member-facing downtime expected on bni. |

### 1b. Decisions made in this plan (owner may veto at review)

| ID | Decision | Reasoning |
|---|---|---|
| D1 | **Variables: swap VALUES, keep NAMES** (`DEPLOY_*` = production, `DEPLOY_*_NEXT` = staging). Do NOT use environment-scoped variables. | The names are already role-based, so only values change; no CI-file change for SSH targets; scoping would force every job to rely on `environment:` matching and adds a second mechanism to get wrong. |
| D2 | **Fresh deploy keys, not copied keys.** Generate two new ed25519 keypairs (one for `sasha@192.168.10.61`, one for `bni@192.168.10.60`), install the public halves, load the private halves into the variables from files, delete local copies, remove the old CI public keys in Phase 7. | Nobody has to read the old secret values (the PAT leak shows why that matters), and it fixes the protection mismatch: BOTH key variables end up `protected=true`. |
| D3 | **One-time deploy guard**: `deploy` runs automatically only when `PRODUCTION_DEPLOY_ARMED == "true"`, otherwise `when: manual`. | Gives the council-required "dry-run main pipeline without production deployment" using the real FF pipeline, and it is a structural (prevent-don't-alert) fix for the auto-deploy trap. Set to `true` at the end (restores fully automated merge+deploy). |
| D4 | **`main` fast-forward = owner temporarily switches `main` "Allowed to push and merge" from *No one* to *Maintainers* in the GitLab UI, owner pushes the exact SHA (non-force), owner switches it back to *No one*; agent verifies by read-only API before/after.** Not MR !304, not API delete/recreate. | The window is minutes, the push is server-side fast-forward-checked (rejected if `main` moved), result is `main == next` SHA (so the images already built for that SHA are the ones shipped). MR !304 would need `merge_method` changed project-wide, creates a merge commit, and `only_allow_merge_if_pipeline_succeeds` behaviour with a `manual` head pipeline is untested. |
| D5 | **Old opaque `/public/<publicToken>` links: REDIRECT at Cloudflare, do not copy the token to bni.** | A copy is a write to production data (decision 11 / rule 2) for ~11 hits/14 days; bni's `Chapter.publicToken` is NULL, which looks deliberate in `next` (slug-only); an edge rule is instantly revocable and keeps one fewer valid bearer token alive. Rule needs the token value: the agent writes it to a local file only (never prints), the owner pastes it into rule R1. |
| D6 | **Promote, don't rebuild (recommended, owner chooses at MR review):** in the `build` job, if `app/ppt-service/worker:$CI_COMMIT_SHORT_SHA` already exists in the registry (built by `build-next` for the same SHA), pull it and only add the `:latest` tag; else build as today. | The FF'd commit is the commit already built and verified on staging; rebuilding would overwrite the `:<sha>` tags with different digests (breaks SHA-immutability and the digest receipts). If the owner rejects D6, accept the rebuild but compare digests in step 4.5 and record them. |
| D7 | **Redirect status**: start with **307** (temporary) for the 7-day soak, change to **301/308** (permanent) in Phase 7. | Browsers cache 301 for a long time; if the swap has to be backed out, cached permanent redirects cannot be recalled. |
| D8 | **Redirect goes live EARLY (Phase 1)**, before the old kronos VM is touched. | bni is already production and serves every mapped path, so the redirect is safe at any time, and it means the ~9 admin users of the old UI land on bni rather than on a dead origin while the VM is archived and rebuilt. |
| D9 | **Staging is protected by Cloudflare Access** (owner emails) with a Bypass policy for `/api/health` only (needed by the deploy smoke test, blackbox and CI). | Staging will hold a copy of real member PII; it must not be a public site. Optional alternative if owner declines: `noindex` response header via Transform Rule. |
| D10 | **Hyper-V checkpoint of `BNI-TLR-SERVER` (.60) taken after the old stack is stopped and archived, before wipe; none on the production VM.** Kept until Phase 7. | Gives a full-VM revert for the one irreversible step (wipe) without touching production. Checkpoints on the live production VM add merge I/O and risk. |

---

## 2. Current state and target state

| | Today | After swap |
|---|---|---|
| Production (members) | VM `bni-staging` .61, `next` code, `bni.letsdoitsmartly.com`, CI `DEPLOY_*_NEXT`, branch `next` | same VM, same hostname, same data; CI `DEPLOY_*`, branch **`main`** |
| Staging | none distinct | VM `bni-server` .60 (`BNI-TLR-SERVER`), `staging.letsdoitsmartly.com`, CI `DEPLOY_*_NEXT`, branch **`next`**, production data copy, outbound OFF |
| kronos.letsdoitsmartly.com | VM .60, `main` code (`23f56602`, migration 56/126) | Cloudflare redirect to bni (no origin) |
| `main` | `23f56602` (1,198 commits behind `next`) | == `next` HEAD at swap (call it **X**); old tip tagged `archive/main-tenure1-2026-10` |

Current RAM (Hyper-V, read today): `bni-staging` dynamic, startup 4 GB, min 2 GB, max 8 GB, assigned 2.65 GB; guest `free` shows 2.5 GiB total / ~156 MB free / ~750 MB available. `BNI-TLR-SERVER`: dynamic, startup 4 GB, min 0.5, max 4. Hyper-V host has ~43 GB free RAM, G: 173 GB free. No checkpoints exist on either VM.

### Traps this plan is built around

| # | Trap | Consequence if ignored | Mitigation (step) |
|---|---|---|---|
| T1 | `main` pipeline auto-deploys; `DEPLOY_HOST` still = .60 | next code + ~70 migrations land on old kronos DB | variables repointed first (3.x/4.1); D3 guard |
| T2 | CI MR (new `deploy-next` hostname `staging.*`) merged to `next` while `DEPLOY_HOST_NEXT` is still .61 | `deploy-next` re-labels Traefik on the **production** VM with the staging hostname -> bni goes dark | `*_NEXT` flip and staging VM readiness come BEFORE the MR merge; freeze (3.x) |
| T3 | `rollback` job passes no `PUBLIC_HOSTNAME`; `rollback.sh` defaults the smoke URL to kronos; `.env.production` (sourced by the script) has no hostname | after the swap `https://kronos.../api/health` answers 3xx and `curl -sf` treats it as success: rollback "passes" even if bni is down | add `PUBLIC_HOSTNAME` to the job (MR, 3.1) |
| T4 | `main` `build` re-pushes `:<sha>` already pushed by `build-next` | tag now points at different digest than staging runs | D6 |
| T5 | First `next` deploy on .60 fails smoke (Cloudflare hostname/Access not ready) -> `rollback.sh` rolls to `.last-deploy-tag.prev` = OLD main images against the 126-migration copy | staging comes up on wrong code | Cloudflare staging hostname + Access bypass verified in 2.x before the first deploy; reset release state files (2.9) |
| T6 | Scale-and-swap deploy (app x2) on a 2.5 GiB VM with ~156 MB free | OOM during the production deploy | RAM change is a hard gate before Phase 4 (0.4) |
| T7 | Static-memory conversion needs the VM off | 2-4 min of 502s on bni, conflicts with decision 11 | owner accepts a short announced window, or uses the runtime-resize option (0.4) |
| T8 | Production backup lists lack `layout_assets` (user-created layouts, 25 MB) and `ppt_data`; hourly pulls are only 22:30-06:30; the `KronosAppBackupStale*` alerts watch the OLD host; no alert exists for the bni-staging pull | production data changes by day are exposed up to ~16 h; a production backup failure would raise no alert | 6.x |
| T9 | The kronos blackbox module `http_2xx` has `follow_redirects: true` | after the redirect the kronos probe reports "up" by following to bni: false comfort, duplicate of the bni probe | remove the kronos probe (6.x) |
| T10 | `bni-payments-reconcile.timer` (billing reconciliation) is installed on neither VM (`systemctl list-timers` checked today) | if checkout reconciliation is expected on production, it is not running | open question Q9, not a swap step |
| T11 | Chapter-admin `lastLoginAt` = today on the OLD kronos DB; only 2 of the 3 kronos users match a bni user by email | the person who uses the old UI daily may have no bni login | 0.9 |
| T12 | Staging inherits Gmail relay, live Zoho defaults (committed in `docker-compose.prod.yml`), WhatsApp config in DB, valid encrypted BNI credentials, enabled fetch schedules | duplicate scraping, real emails/payments from a copy | section 7 hardening + verification before first start |

---

## 3. Variable mapping (final state)

Project `tds/kronos` (id via `https://gitlab.letsdoitsmartly.com/api/v4/projects/tds%2Fkronos`; GitLab 18.10.3). All scope `*`.

| Variable | Now | After | Protected (now -> after) | Notes |
|---|---|---|---|---|
| `DEPLOY_HOST` | .60 | **192.168.10.61** | yes -> yes | production |
| `DEPLOY_USER` | bni | **sasha** | yes -> yes | |
| `DEPLOY_SSH_KEY` (file) | old bni@.60 key | **new key A -> sasha@.61** | **no -> yes** | file value must end with a newline |
| `DEPLOY_HOST_NEXT` | .61 | **192.168.10.60** | yes -> yes | staging |
| `DEPLOY_USER_NEXT` | sasha | **bni** | yes -> yes | |
| `DEPLOY_SSH_KEY_NEXT` (file) | old sasha@.61 key | **new key B -> bni@.60** | yes -> yes | |
| `PRODUCTION_DEPLOY_ARMED` (new) | - | `false` during swap, `true` at step 4.9 | yes | guard D3 |
| `MAINTENANCE_PAT` | leaked | **revoked; variable deleted** (nothing live uses it: only archived docs reference it; the registry-cleanup schedule is disabled) | yes | owner, step 0.1 |

Before ANY change: the agent saves the non-secret state (names, protected/masked flags, scopes, host/user VALUES only) to a local scratchpad file for rollback; secret values are never saved (rollback of key variables = re-run D2 with new keys, or restore from the owner's vault).

---

## 4. Phase 0 — Prerequisites and pre-flight (T-7 days .. T-1 day; every step reversible or read-only)

**Pre-flight checklist (all must be green at Stop Point 1):**

- [ ] 0.1 `MAINTENANCE_PAT` rotated/revoked, old value rejected
- [ ] 0.2 Backups of BOTH VMs verified by an actual restore test
- [ ] 0.3 Archive destination ready (G: space, offsite target agreed)
- [ ] 0.4 bni VM RAM raised and soaked >= 24 h
- [ ] 0.5 CI MR written, reviewed, MR-pipeline green, `ci/lint` simulation clean (NOT merged)
- [ ] 0.6 New deploy keys generated and installed (variables NOT yet changed)
- [ ] 0.7 Cloudflare checklist (section 9) reviewed by owner; tunnel name for the .60 VM identified
- [ ] 0.8 tds-infra and docs MRs drafted (Phase 6)
- [ ] 0.9 Kronos-UI users and the 3 old users checked against bni
- [ ] 0.10 Window chosen (no Wednesday, no Tuesday 21:30 IST R&T lock fetch, no scheduled BNI fetch inside the window), announcement sent
- [ ] 0.11 Break-glass access confirmed (SSH to both VMs from this PC, GitLab admin login, Cloudflare login)

### 0.1 Rotate `MAINTENANCE_PAT` — **Owner**
- **Action**: GitLab -> user menu -> Preferences -> Access tokens -> revoke the token behind `MAINTENANCE_PAT` (it was created 2026-04-24 as PAT id 15; confirm in the list which token it is). Then project -> Settings -> CI/CD -> Variables -> delete `MAINTENANCE_PAT` (nothing live references it; if the owner wants it kept, create a new token with the minimum scope and paste it into the variable; the agent must not see it).
- **Expected**: old token disappears from the list. **Verify (agent, read-only)**: `curl -sk -o /dev/null -w "%{http_code}" -H "PRIVATE-TOKEN: <the old token>"` is not possible without the value; instead verify via the owner's screenshot/confirmation that the token list no longer contains it and `GET /projects/tds%2Fkronos/variables` no longer lists the key (names only).
- **Rollback**: none needed. **Reversible**: n/a (security hygiene).

### 0.2 Backups verified with restore tests — **Agent (read-only on VMs) + Owner reviews**
1. Fresh dumps now: production `ssh sasha@192.168.10.61 'docker exec bni-tlr-db-1 pg_dump -U bni_user -d bni_tlr -Fc' > <scratch>/prod-pre-swap.dump`; old kronos `ssh bni@192.168.10.60 'sudo docker exec bni-tlr-db-1 pg_dump -U bni_user -d bni_tlr -Fc' > <scratch>/kronos-pre-swap.dump`.
2. Restore each into a throw-away `postgres:15-alpine` on THIS PC (`docker run --rm`, named volume removed after; never on staging/prod hosts, per memory rule "scratch work on this PC with --rm").
3. **Verify**: table-by-table `count(*)` equals the live DB (same method as `db-counts.txt`); `_prisma_migrations` = 126 (prod) / 56 (old kronos); the newest restic/daily/hourly artefact from `G:\BackupStaging` / Google Drive restic set `bni-staging` also restores and its counts are within the expected drift.
4. **Expected**: both restore clean, counts match. **Rollback**: delete the scratch container. **Reversible**: yes.
- **Gate**: if any restore fails, STOP; the swap does not start until production has a proven restore path.

### 0.3 Archive destination — **Agent prepares, Owner decides offsite target**
- Local: `G:\Archive\kronos-vm-tenure1-2026-10\` (NOT under `G:\BackupStaging`: the nightly restic job deletes uploaded files there). Space needed ~10 GB uncompressed (volumes 4.3 GB + ppt_downloads 3.3 GB + dumps + logs); G: has 173 GB free.
- Offsite: a NEW encrypted restic set (e.g. `kronos-vm-archive`) following the conventions of `C:\tds-infra\hyperv\restic-backup.ps1`, to the existing Google Drive repo. **[UNVERIFIED]**: exact restic invocation and whether the `H:\My Drive` path mentioned in the inventory is mounted (H: is not visible on this host today).
- **Rollback**: delete the empty folder. **Reversible**: yes.

### 0.4 RAM: bni VM to 6 GB static — **Owner (Hyper-V host = this PC)**
Read-only first: `Get-VM bni-staging | Get-VMMemory`.
- **Option A (preferred if the owner accepts ~3 minutes of 502s, announced, outside Wednesday/Tuesday evening):** `Stop-VM bni-staging` (graceful) ; `Set-VMMemory bni-staging -DynamicMemoryEnabled $false -StartupBytes 6GB` ; `Start-VM bni-staging`. Containers are `restart: always` and come back on their own.
- **Option B (no downtime, partial):** while running, raise Maximum only (`Set-VMMemory bni-staging -MaximumBytes 8GB` is already 8 GB; the constraint is Minimum/Startup). Runtime change of Minimum upwards is **[UNVERIFIED]** and probably refused; do not rely on it.
- **Do this at least 24 h before the cut-over, never in the cut-over window** (council: do not combine changes).
- **Verify**: `ssh sasha@192.168.10.61 'free -m; docker ps --format "{{.Names}} {{.Status}}"; curl -s localhost/api/health'` -> total ~5.8-6 GiB, all containers healthy, `https://bni.letsdoitsmartly.com/api/health` 200 with the unchanged version; Prometheus target `bni-staging.corp.technodoc.in` up; no alert fires after 15 min.
- **Rollback**: `Stop-VM`, `Set-VMMemory -DynamicMemoryEnabled $true -StartupBytes 4GB -MinimumBytes 2GB -MaximumBytes 8GB`, `Start-VM`. **Reversible**: yes. Member impact: the short outage in Option A (conflicts with decision 11; owner must accept it explicitly or defer the swap until a runtime option is confirmed).

### 0.5 CI MR (written, reviewed, not merged) — **Agent writes, Owner reviews and merges later**
Worktree `.worktrees/env-swap-ci`, branch `ci/environment-swap` from `gitlab/next`, MR target `next`. One concern: hostnames + guard.

| Change in `.gitlab-ci.yml` | From -> To |
|---|---|
| `deploy` `environment.url`, `PUBLIC_HOSTNAME=` | `kronos.letsdoitsmartly.com` -> `bni.letsdoitsmartly.com` |
| `deploy` rules | add guard D3 (auto only if `$PRODUCTION_DEPLOY_ARMED == "true"`, else `when: manual`, `allow_failure: true`) |
| `deploy` env passed to SSH | add `PPT_JOB_MIN_FREE_BYTES=8589934592` (keeps today's behaviour of the bni VM; the compose default is 15 GiB, so omitting it would silently change production behaviour) |
| `rollback` `environment.url` + passed env | url -> bni; **add `PUBLIC_HOSTNAME=bni.letsdoitsmartly.com`** (trap T3) |
| `deploy-next`, `cleanup-next-disk`, `seed-modules-next` `environment.url`, `PUBLIC_HOSTNAME=` | `bni.letsdoitsmartly.com` -> `staging.letsdoitsmartly.com` (keep `PPT_JOB_MIN_FREE_BYTES` on deploy-next) |
| header comment block | document the role mapping |
| optional D6 | `build`: reuse existing `:$CI_COMMIT_SHORT_SHA` images and only add `:latest` |

Not in this MR (follow-up docs/scripts MR, Phase 6): compose/script default hostnames (`docker-compose.yml` Host label default, `deploy-zero-downtime.sh`/`rollback.sh` `PUBLIC_HOSTNAME` defaults, `playwright.config.ts`, scripts, `.env.example`), CLAUDE.md/docs IPs.

Steps: (1) write; (2) `bash scripts/tests/test-deploy-helpers.sh` and `bash scripts/tests/test-release-failure-paths.sh` under git-bash (the harness may assert hostnames or job shapes in the CI file: update the assertions in the same MR if so **[UNVERIFIED]**); (3) `docker compose config -q` untouched; (4) push, open MR to `next`; MR pipeline must be green (`lint-and-typecheck`, `deploy-helpers-test` runs because `.gitlab-ci.yml` changed, `build-verify`); (5) **pipeline simulation, read-only**: `POST /projects/:id/ci/lint` with the new file content, `dry_run=true`, `dry_run_ref=main` -> expected jobs: `unit-tests, build, semgrep-sast, secret_detection, deploy (manual), rollback (manual)` and NO `deploy-next`; repeat with `dry_run_ref=next` -> `deploy-next` present, `deploy` absent. **[UNVERIFIED]** that `dry_run_ref` is accepted by GitLab 18.10.3 (it should be).
- **Rollback**: close the MR. **Reversible**: yes.

### 0.6 New deploy keys — **Owner-approved agent action**
1. Agent generates two ed25519 keypairs locally in the scratchpad (`ssh-keygen -t ed25519 -N ""`, no echo of private halves).
2. Append public key A to `sasha@192.168.10.61:~/.ssh/authorized_keys`, public key B to `bni@192.168.10.60:~/.ssh/authorized_keys` (append only; the old CI public keys stay until Phase 7).
3. **Verify**: from this PC `ssh -i keyA sasha@192.168.10.61 true` and `ssh -i keyB bni@192.168.10.60 true` succeed; `docker ps` works for both users.
4. Private halves are NOT loaded into GitLab yet (that is the repoint in 3.2/4.1). Keep them on this PC with ACL limited to the current user until loaded, then shred.
- **Rollback**: remove the appended public-key lines. **Reversible**: yes.

### 0.7 Cloudflare checklist ready — **Owner**
Read section 9. Identify, in Zero Trust -> Networks -> Tunnels, the tunnel whose connector is the `.60` VM's token-mode `cloudflared` (name/ID unknown to us **[UNVERIFIED]**; its status is HEALTHY now). Note the Cloudflare plan (Free vs Pro/Business) and whether Access is available: the redirect expressions in section 9 use only `eq`/`starts_with`/`concat`, which work on every plan; regex would need Business.
- **Reversible**: yes (read-only).

### 0.8 Draft the Phase 6 MRs — **Agent** (tds-infra MR in `C:\tds-infra`, GoGreen docs/scripts MR). Not merged until their phase.

### 0.9 People and accounts on the old kronos UI — **Owner + agent (read-only)**
- The Traefik log shows ~9 admin IPs using the old UI daily (`/assignments`, `/ppt-builder`, `/seating`...). Owner identifies who and tells them: after the window the old address redirects to bni and PPT/admin work continues there.
- Agent (read-only, counts/booleans only): list the 3 old kronos `User` rows by role and last login and check each has an ACTIVE bni `User` with the same email (**exact lowercase match**). Any user without a bni account is created/linked by the owner BEFORE the window (otherwise that person is locked out when the redirect goes live).
- **Reversible**: yes.

### 0.10 Choose the window — **Owner**
Proposed: **Saturday 2026-10-17, 13:00-19:00 IST** (earliest realistic: Sat 2026-10-10 if every pre-flight item is green by Fri 18:00). Reasons: Wednesday is meeting day; the kronos chapter's next scheduled BNI fetch on bni is Tuesday 2026-10-13 ~21:30 IST (R&T lock) and that must not coincide. Agent (read-only) checks `BniFetchSchedule.nextScheduledAt` on both DBs for anything inside the window. Announce to the chapter admin + the ~9 UI users 3 days before. Estimated durations: Phase 1 60-90 min, Phase 2 60-90, Phase 3 30-60 (cold builds can be slower; build timeout 60 min), Phase 4 45-90, Phase 5 30. **Total 4.5-6 h.** No member-facing outage expected.

### 0.11 Break-glass access confirmed — **Agent + Owner**: SSH to both VMs with the CURRENT keys works; GitLab admin login works; Cloudflare dashboard login works; Hyper-V console reachable.

### >> STOP POINT 1 (Owner go/no-go on the whole checklist above)

---

## 5. Phase 1 — Cut-over day, part A: freeze, redirect, archive the old kronos VM

Clock: T+0 = start.

### 1.1 Freeze — **Owner announces, Agent confirms**
- No merges to `next`/`main`; no manual CI jobs; no other agent runs deploys. Agent reads `GET /projects/tds%2Fkronos/pipelines?status=running` and `?status=pending`: both empty. Record current HEADs: `git rev-parse gitlab/main gitlab/next`; record `https://bni.letsdoitsmartly.com/api/health` version and `.last-deploy-tag` on .61.
- **Rollback**: lift the freeze. **Reversible**: yes.

### 1.2 Hot (rehearsal) archive of the old kronos VM — **Agent (read-only on the VM)**
Purpose: prove the procedure, sizes and transfer time while the old stack is still running. Final cold copy is taken in 1.5.
- Create `G:\Archive\kronos-vm-tenure1-2026-10\hot\`.
- DB: `ssh bni@192.168.10.60 'sudo docker exec bni-tlr-db-1 pg_dump -U bni_user -d bni_tlr -Fc' > bni_tlr.hot.dump`.
- Volumes, each streamed through a throw-away container (read-only mount), one file per volume: `ssh bni@192.168.10.60 'sudo docker run --rm -v bni-tlr_<vol>:/src:ro alpine tar czf - -C /src .' > vol-<vol>.tgz` for `audio_uploads member_photos ppt_data ppt_downloads ppt_uploads profile_uploads slide_content uploads_data postgres_data` and the two legacy un-prefixed `member_photos`, `uploads_data`. (`ppt_downloads` 3.3 GB and `slide_content` 560 MB are in NO existing backup.)
- Plus: Traefik access logs `/var/log/traefik/access.log*` (14 days, link-usage evidence), `docker ps`/`docker inspect` dump, `docker-compose*.yml`, `crontab -l`, `git -C ~/bni-tlr log -1`/`status`, `.last-deploy-*`, `~/bni-tlr/backups/*.sql`, `/etc/systemd/system/cloudflared.service` (token redacted by `sed` BEFORE saving).
- The env files (`.env`, `.env.docker`, `.env.production`) contain `BNI_ENCRYPTION_KEY`, DB, SMTP, tunnel secrets: they are NOT written into the archive folder; the owner stores a copy in the Vaultwarden vault (the old `BNI_ENCRYPTION_KEY` is needed to decrypt `BniCredential` rows in the archived dump). Agent records only the variable NAMES in `ENV_NAMES.txt`.
- **Verify**: `sha256sum * > SHA256SUMS`; per volume compare `find . -type f | wc -l` and `du -sb` on source (via `docker run ... alpine`) with the same figures after extracting the tarball into a scratch dir on this PC; restore `bni_tlr.hot.dump` into a scratch `postgres:15-alpine --rm` and compare counts to `db-counts.txt` for the kronos VM (e.g. Member 109, MonthlyScore 1,211, RawActivityData 1,649, SeatingOrder 17, ImportBatch 1,867).
- **Expected**: all parity checks pass. **Rollback**: delete the folder. **Reversible**: yes (read-only on the VM).

### 1.3 Enable the redirect — **Owner (Cloudflare, section 9 step C)**
- Create the four redirect rules (status **307**, D7) in the DISABLED state first, then enable them in the stated order. The DNS record for `kronos` must stay proxied.
- **Verify (agent, from this PC)**: the redirect test table in section 11 (`curl -sI`), every row. Also confirm bni is serving: `curl -s https://bni.letsdoitsmartly.com/api/health`.
- **Rollback**: disable the rules in Cloudflare (instant; the old origin is still running at this point). **Reversible**: yes.

### 1.4 Stop the old stack (quiesce) — **Owner-approved agent action**
- On .60: `cd ~/bni-tlr && docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml stop app bni-worker ppt-service` (stop, NOT `down`, NOT `-v`; `db`, `traefik`, `cloudflared` keep running). This stops the old worker scraping BNI (it is live and scraping today) and the old app writing.
- **Verify**: `docker ps` shows only db/traefik/exporters; `https://kronos...` serves the redirect (not the app).
- **Rollback**: `docker compose ... start app bni-worker ppt-service` (same tags). **Reversible**: yes.

### 1.5 Final cold archive — **Agent**
- Repeat 1.2 into `...\final\` (DB dump + any volume whose mtime/size changed since 1.2 — in practice re-take all except `ppt_downloads` and `slide_content` when `find -newer` shows no change; record that check in `MANIFEST.txt`). Add `sha256sum` for every artefact.
- Offsite: copy to the restic set from 0.3 and run the set's `restic check`/snapshot listing; restic snapshot id recorded in `MANIFEST.txt`.
- **Verify**: SHA256SUMS validates on both copies; a second restore test of `final\bni_tlr.final.dump` into a scratch container succeeds; owner opens `MANIFEST.txt` and confirms the list covers: DB dump, 11 volume tarballs, logs, compose/cron/state files, env-name list, vault entry for the keys.
- **Rollback**: none needed. **Reversible**: yes.

### 1.6 Hyper-V checkpoint of `BNI-TLR-SERVER` — **Owner (host)**
- `Checkpoint-VM -Name BNI-TLR-SERVER -SnapshotName "pre-swap-2026-10-DD"` (stack is stopped; app-consistent). Do NOT checkpoint `bni-staging`.
- **Verify**: `Get-VMSnapshot BNI-TLR-SERVER`. **Rollback**: `Remove-VMSnapshot` later (Phase 7). **Reversible**: yes.

### >> STOP POINT 2 (Owner confirms the archive is complete and verified, the redirect works, and authorises the wipe). After step 2.2 the old kronos data exists only in the archive, the checkpoint and the local tarballs.

---

## 6. Phase 2 — Build staging on .60 (production copy, all outbound OFF)

The staging VM is prepared COMPLETELY (data, env, hardening, Cloudflare hostname) before any pipeline is allowed to deploy to it.

### 2.1 Take the production copy — **Agent (read-only on production)**
- `ssh sasha@192.168.10.61 'docker exec bni-tlr-db-1 pg_dump -U bni_user -d bni_tlr -Fc' > G:\Archive\staging-seed\prod.dump` (consistent snapshot, no lock, no downtime; DB is 32 MB).
- Volumes needed by the DB's references: `uploads_data` (685 MB), `member_photos`, `profile_uploads`, `ppt_uploads`, `ppt_data`, `slide_content`, `layout_assets`; skip `ppt_downloads` (regenerable). Stream each: `ssh sasha@192.168.10.61 'docker run --rm -v bni-tlr_<vol>:/src:ro alpine tar czf - -C /src .' > seed-<vol>.tgz`. Run off-peak; watch `free -m` on .61 (RAM now 6 GB).
- **Verify**: record `SELECT count(*) FROM _prisma_migrations` (126), table counts, per-volume file counts; `sha256sum`.
- **Rollback**: delete files. **Reversible**: yes (production untouched).

### 2.2 Wipe the old DB and old volumes on .60 — **Owner approves, agent executes (point of no easy return)**
- Pre-check: Stop Point 2 passed, 1.6 checkpoint exists, `docker ps` shows app/worker/ppt stopped.
- `docker compose ... stop db`; list `docker volume ls`; **the owner removes** `bni-tlr_postgres_data` and the data volumes to be replaced (`audio_uploads member_photos ppt_data ppt_downloads ppt_uploads profile_uploads slide_content uploads_data` + legacy `member_photos`, `uploads_data`) — bulk volume removal is denied to agents by the classifier, so the owner runs `docker volume rm ...` or explicitly approves each command.
- **Verify**: `docker volume ls` shows none of them. **Rollback**: Hyper-V checkpoint revert (minutes) or restore from the archive (hours). **Reversible**: only via checkpoint/archive.

### 2.3 Restore the copy — **Agent**
- `docker compose ... up -d db` (empty fresh volume created by compose; DB/role from the existing `.env.docker`).
- `docker exec -i bni-tlr-db-1 pg_restore -U bni_user -d bni_tlr --no-owner --exit-on-error < prod.dump` (copy the dump in with `docker cp` or pipe through ssh).
- Volumes: `docker volume create bni-tlr_<vol>`; `ssh bni@192.168.10.60 'docker run --rm -i -v bni-tlr_<vol>:/dst alpine tar xzf - -C /dst' < seed-<vol>.tgz`; `layout_assets` volume is new on this VM (compose creates it).
- **Verify**: counts equal 2.1 (migrations 126; Member 206, MemberProfile 183, Chapter 2 as of the 2026-10-07 investigation, expect drift only from production activity since); per-volume file counts equal; `SELECT 1` as app role.
- **Rollback**: stop db, remove new volumes, checkpoint revert. **Reversible**: yes (checkpoint).

### 2.4 Scrub side-effect state in the DB — **Agent, inside one transaction**
Inspect first (`\d "BniFetchSchedule"`, `\d "BniCredential"`, `\d "Chapter"`, `SELECT status,count(*) FROM "BniFetchJob" GROUP BY 1`) and adjust names/enum values to the real schema **[UNVERIFIED: column names below come from the investigation]**.
```sql
BEGIN;
UPDATE "BniFetchSchedule" SET "isEnabled" = false;
DELETE FROM "BniCredential";
-- cancel any queued/pending fetch jobs (use the real enum value for "not run")
UPDATE "Chapter" SET "whatsappPhoneNumberId" = NULL, "whatsappTokenCiphertext" = NULL;
-- Owner decision O-5 (recommended structural email block; the app skips example.com):
-- UPDATE "Member" SET email = 'member-' || id || '@example.com', phone = NULL;
COMMIT;
```
- **Verify**: `SELECT count(*) FROM "BniFetchSchedule" WHERE "isEnabled"` = 0; `BniCredential` = 0; Chapter WhatsApp columns all NULL; (if O-5) no Member email outside `@example.com`.
- **Rollback**: re-restore 2.3. **Reversible**: yes.

### 2.5 Staging env files on .60 — **Agent (names/booleans only in transcript)**
Edit `~/bni-tlr/.env` (compose interpolation) and `~/bni-tlr/.env.docker` (container env). Add what is missing, set what differs; generate NEW random values on the VM (`openssl rand -hex 32 >> ...` style, never echo).

| Key | Value on staging | Why |
|---|---|---|
| `PUBLIC_HOSTNAME` (both files) | `staging.letsdoitsmartly.com` | Traefik rule + smoke URL; missing today |
| `NEXTAUTH_URL` | `https://staging.letsdoitsmartly.com` | must match hostname |
| `NEXTAUTH_SECRET` | NEW random | production sessions must not work on staging |
| `PROFILE_ACCESS_SIGNING_KEY` | NEW random | `next` code requires it; missing today; must differ from production |
| `BNI_ENCRYPTION_KEY` | NEW random (different from production) | copied `BniCredential` rows (already deleted in 2.4) could not be decrypted even if present. **[UNVERIFIED]** that app/worker start cleanly with a key that cannot decrypt anything; verify in 3.5 |
| `DISABLE_EMAILS` | `true` | kill switch in `src/lib/email.ts` |
| `SMTP_PASS` | removed/blank, `SMTP_HOST` blank | second lock |
| `FETCH_FAILURE_ALERT_EMAIL`, `PROFILE_SUBMISSION_NOTIFY_EMAIL`, `CHAPTER_SETTINGS_NOTIFY_EMAIL` | `disabled` | recipient overrides |
| `WHATSAPP_CLOUD_ENABLED` | `false` (must not be exactly `true`); `WHATSAPP_PHONE_NUMBER_ID`/`WHATSAPP_ACCESS_TOKEN` absent | |
| `ZOHO_ENVIRONMENT` | `sandbox` (in `.env.docker`; read at runtime by `zoho-settlement.ts`) | |
| `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`, `ZOHO_SIGNING_KEY`, `ZOHO_WEBHOOK_SIGNING_KEY`, `PAYMENTS_RECONCILE_SECRET` (in `.env`) | placeholder strings | `docker-compose.prod.yml` bakes LIVE defaults via `${VAR:-default}`; defining them in `.env` overrides the defaults so staging cannot authenticate to the live Zoho account (fails closed). If the owner has Zoho sandbox credentials (Q4) use those instead |
| `BYPASS_PROFILE_OTP` | REMOVED | old-code switch; `next` ignores it; kill it anyway |
| `requireProfileOtp` (chapter setting, DB) | leave as copied (false) | OTP behaviour identical to production; real OTP mail is blocked by `DISABLE_EMAILS` |

Plus the **structural backstop** (Owner-approved, **[UNVERIFIED]** on Ubuntu 24.04 nft backend): block outbound SMTP from the VM and from containers: `sudo iptables -I DOCKER-USER -p tcp -m multiport --dports 25,465,587 -j REJECT` and `sudo iptables -I OUTPUT -p tcp -m multiport --dports 25,465,587 -j REJECT`, persisted (e.g. `netfilter-persistent save`). WhatsApp/Zoho/BNI are HTTPS and are controlled by the flags above, not by this rule.
- **Rollback**: restore `.env*` from the backup copy the agent takes first (`cp -p .env.docker .env.docker.pre-swap` kept ROOT-owned 0600 until Phase 7); remove the iptables rules. **Reversible**: yes.

### 2.6 Bring `.60` to parity with `.61` (names only, no values) — **Agent**
- Compare `.env`/`.env.docker`/`.env.production` KEY NAMES with `.61`'s; every name on `.61` must exist on `.60` (values may differ by design). Compare `docker-compose.traefik.yml` and the running Traefik container's args between the two hosts (the Traefik overlay "never restarts on deploy", so a `next` change to it would not reach `.60`): if different, restart only Traefik on `.60` after `docker compose ... config -q`.
- `git -C ~/bni-tlr status --porcelain --untracked-files=no` must be empty (release-bootstrap refuses a dirty tracked tree). The checkout is on branch `fix/traefik-restart-always` at `23f5660`; the bootstrap `git reset --hard <X>` handles it.
- Remove the old crontab entry for `scripts/deploy/temp-backup.sh` (staging needs no nightly push): `crontab -l > archive; crontab -r` after confirming it only holds that line. `BYPASS_PROFILE_OTP` and `TUNNEL_TOKEN` handling: the token stays (cloudflared keeps running).
- **Verify/Rollback/Reversible**: names diff clean / restore files / yes.

### 2.7 Cloudflare staging hostname + Access (section 9 steps A and B) — **Owner**
- **Verify (agent)**: from this PC `curl -sI https://staging.letsdoitsmartly.com/` returns the Cloudflare Access challenge (302 to `*.cloudflareaccess.com`) and `curl -s https://staging.letsdoitsmartly.com/api/health` is reachable through the bypass policy (a 404 from Traefik/Cloudflare tunnel until the app runs is acceptable at this stage: it proves DNS + tunnel + Traefik-host path; 5xx from Cloudflare "tunnel error" is not).
- **Rollback**: delete the public hostname/DNS record/Access app. **Reversible**: yes.

### 2.8 Pre-start proof that every outbound channel is OFF — **Agent; Owner reads the output**
Run on .60 BEFORE any app container exists. Print booleans/flags only; secrets appear as `<set>`/`<unset>`.

| Channel | Check | Expected |
|---|---|---|
| Email kill switch | `grep -E '^DISABLE_EMAILS=' .env.docker` | `DISABLE_EMAILS=true` |
| SMTP creds | `grep -E '^SMTP_(HOST|PASS)=' .env.docker \| sed 's/=.*/=<value present?>/'` plus a length test | blank / absent |
| Notify recipients | `grep -E '^(FETCH_FAILURE_ALERT_EMAIL\|PROFILE_SUBMISSION_NOTIFY_EMAIL\|CHAPTER_SETTINGS_NOTIFY_EMAIL)=' .env.docker` | all `=disabled` |
| Structural SMTP block | `sudo iptables -S DOCKER-USER; sudo iptables -S OUTPUT` | REJECT rules for 25/465/587 present |
| Member emails (if O-5) | `SELECT count(*) FROM "Member" WHERE email NOT LIKE '%@example.com'` | 0 |
| WhatsApp env | `grep -E '^WHATSAPP' .env.docker .env` | no `WHATSAPP_CLOUD_ENABLED=true`, no phone id/token |
| WhatsApp DB | `SELECT count(*) FROM "Chapter" WHERE "whatsappPhoneNumberId" IS NOT NULL OR "whatsappTokenCiphertext" IS NOT NULL` | 0 |
| BNI schedules | `SELECT count(*) FROM "BniFetchSchedule" WHERE "isEnabled"` | 0 |
| BNI credentials | `SELECT count(*) FROM "BniCredential"` | 0 |
| BNI key differs | compare `sha256` of the key value on `.60` vs `.61` (hash only, hashes discarded) | different |
| Zoho | `docker compose ... config \| grep -E 'ZOHO_ENVIRONMENT'` and a check that `ZOHO_CLIENT_SECRET`/`ZOHO_REFRESH_TOKEN` render as the placeholder (compare to the placeholder string, never print the rendered default) | `sandbox`; placeholders |
| OTP / old bypass | `grep -c BYPASS_PROFILE_OTP .env .env.docker .env.production` | 0 |
| Session secrets | hashes differ from `.61` for `NEXTAUTH_SECRET` and `PROFILE_ACCESS_SIGNING_KEY` | different |
| Worker has nothing to do | covered by the two BNI rows above | |
| Containers | `docker ps` | only db, traefik, exporters (no app/worker/ppt) |

The agent writes the filled table into the execution log; **any non-expected row = STOP, do not proceed to Phase 3.**

### 2.9 Reset release state on `.60` — **Agent**
- Move aside (do not delete) `.last-deploy-tag` and `.last-deploy-tag.prev` into `~/bni-tlr/.pre-swap-state/` so a failed first deploy cannot "roll back" to the old `main` images (T5). **[UNVERIFIED]** how `rollback.sh` behaves with no previous tag; rehearse with the pipeline in Phase 3 and, if it errors, the staging VM simply stays down until the pipeline is re-run (staging only).
- Free disk check: `df -h /` (36 GB free before; expected ~30 GB free) < 80 % gate.
- **Reversible**: yes (move the files back).

### >> STOP POINT 3 (Owner reviews the 2.8 table and approves starting any container on `.60`)

---

## 7. Phase 3 — Repoint CI and first staging deploy (no production effect)

### 3.0 Record rollback state — **Agent**: save the current non-secret values and flags of all 10 variables, the protected-branch settings of `main`/`next`, `GET /environments` urls, open MR list.

### 3.1 Set the guard BEFORE anything else — **Owner-approved agent action**
- Create `PRODUCTION_DEPLOY_ARMED=false`, protected, not masked (`POST /projects/:id/variables`).
- **Verify**: `GET .../variables/PRODUCTION_DEPLOY_ARMED` -> `false`, `protected: true`. **Rollback**: delete variable. **Reversible**: yes. Note: the guard has no effect until the CI MR is on `main`.

### 3.2 Repoint STAGING variables (`*_NEXT`) — **Owner-approved agent action** (freeze confirmed again: no running/pending pipelines)
- `DEPLOY_HOST_NEXT=192.168.10.60`, `DEPLOY_USER_NEXT=bni`, `DEPLOY_SSH_KEY_NEXT` = key B (file type, protected=true) via `PUT /projects/:id/variables/<KEY>` with the value read from the file (`--form "value=<keyB"`), no echo.
- **Verify**: `GET` shows host/user values and `protected: true` for the key (the key value is never read). A manual check that the CI job can use it happens in 3.5.
- **Rollback**: restore `.61`/`sasha` (values from 3.0) and re-load the old key from the owner's vault. **Reversible**: yes, but until 3.4 completes NO pipeline may run on `next`.

### 3.3 Merge the CI MR to `next` — **Owner** (UI, merge commit; "Merge when pipeline succeeds" is not needed: the MR pipeline from 0.5 is already green)
- Merge creates commit **X** on `next`. The `next` branch pipeline starts: `unit-tests`, `build-next`, then **`deploy-next` to .60** with `PUBLIC_HOSTNAME=staging.letsdoitsmartly.com`. `.61` is not touched (its variables are unchanged and `deploy-next` now targets `.60`).
- If `next` has advanced since 0.5 (it must not; freeze), STOP and rebase the MR; X must contain no code other than what is on `next` today plus the CI file.
- **Rollback**: `git revert` of X on `next` (a new MR) — but note this would also trigger `deploy-next`; only do that after restoring variables. **Reversible**: with care.

### 3.4 Watch the first staging deploy — **Agent (read), Owner (stop point)**
- `glab ci view` / `GET /pipelines/<id>/jobs`; success signal in the `deploy-next` log: `Zero-downtime deploy complete! IMAGE_TAG=<X short>`. Expect `prisma migrate deploy` to apply 0 migrations (the copy is already at migration 126; if the tree has migrations beyond the copy, they apply here, which is also the rehearsal for production).
- If it rolls back or fails: read the job log, do NOT retry blindly (AGENT guide section 6), staging is allowed to stay down; production is unaffected.
- **Verify**: `ssh bni@192.168.10.60 'docker ps --format "{{.Names}} {{.Image}} {{.Status}}"'` all `<X short>`; `curl -s https://staging.letsdoitsmartly.com/api/health` -> `"version":"<X short>"`, `db: connected`.

### 3.5 Post-start proof that staging sends nothing — **Agent**
Immediately and again after 30 min:
- `docker logs` of app and worker for the first 5 min: no SMTP connect, no BNI login attempt, no WhatsApp/Zoho calls; worker reports no enabled schedules; startup did not crash on the BNI key mismatch.
- `SELECT max("createdAt") FROM "BniFetchJob"/"BniFetchHistory"` unchanged vs the restored copy; `sudo iptables -vnL DOCKER-USER` REJECT counters 0 (or only expected).
- Functional probe (staging only, via the Access-protected UI or `docker exec app node -e` sendEmail call): trigger forgot-password for a seeded dummy account; app log shows `[EMAIL] Email dispatch disabled via DISABLE_EMAILS`, nothing leaves.
- Staging login works for an admin (via Access), `/api/health` 200, a PPT generation runs end-to-end on staging (proves ppt-service + volumes + `layout_assets`).
- **Any non-expected result = STOP; stop the `app`/`bni-worker` containers on .60 and fix.**
- **Rehearse break-glass here (staging is the safe place):** run `./scripts/rollback.sh <prev tag>` by hand over SSH once and confirm the smoke URL used is the staging hostname (export `PUBLIC_HOSTNAME`), then redeploy by re-running the pipeline job. This validates the recovery route for production that does not depend on the `main` pipeline.

### >> STOP POINT 4 (Owner: staging is healthy, sends nothing, rehearsed rollback works; authorises touching `main`)

---

## 8. Phase 4 — `main`: tag, dry-run, fast-forward, production deploy

Pre-conditions (agent checks, all must hold): `deploy-next` for X green; `build-next` images for X exist in the registry (`app`, `ppt-service`, `worker` at `:<X short>`); `PRODUCTION_DEPLOY_ARMED=false`; no running pipelines; `git merge-base --is-ancestor gitlab/main gitlab/next` true; **production variables not yet repointed**.

### 4.1 Repoint PRODUCTION variables — **Owner-approved agent action**
- `DEPLOY_HOST=192.168.10.61`, `DEPLOY_USER=sasha`, `DEPLOY_SSH_KEY` = key A (file, **protected=true**). Done BEFORE `main` moves (decision 3). The guard (3.1) means that even a mistake here cannot auto-deploy.
- **Verify**: `GET` host/user/protected flags. **Rollback**: restore values from 3.0. **Reversible**: yes.

### 4.2 Archive tag and bundle — **Agent (tag push is a write; owner approves)**
- `git tag -a archive/main-tenure1-2026-10 23f56602a06cb2ef6659d201903aea5425173d6a -m "main before environment swap (tenure 1)"`; `git push gitlab archive/main-tenure1-2026-10`.
- Also keep an offline copy: `git bundle create G:\Archive\kronos-vm-tenure1-2026-10\main-tenure1.bundle archive/main-tenure1-2026-10`; verify with `git bundle verify`.
- Check no protected-tag restriction blocks it (none today: `protected_tags` is empty) and that the tag push did not start an unwanted pipeline (the workflow allows tag pipelines but no job matches a tag **[UNVERIFIED]**; if one appears, cancel it).
- **Verify**: `GET /repository/tags/archive%2Fmain-tenure1-2026-10` shows the SHA. **Rollback**: delete the tag. **Reversible**: yes.

### 4.3 Dry-run the main pipeline without deploying — **Agent**
- Repeat the `ci/lint` simulation for `main` against the FINAL content of X's `.gitlab-ci.yml`: jobs = `unit-tests, build, semgrep-sast, secret_detection, deploy[manual], rollback[manual]`.
- The real dry run is the first push (4.4) with the guard OFF: the full build runs, deploy does not.

### 4.4 Authorised administrative fast-forward — **Owner** (+ agent read-only verification)
GitLab UI, project `tds/kronos` -> Settings -> Repository -> Protected branches -> `main`:
1. Agent records via API: `main` push=No one (access level 0), merge=Maintainers (40), force push off.
2. Owner sets **Allowed to push and merge: Maintainers** (merge stays Maintainers; force push stays OFF). Nothing else is changed.
3. Owner, from a clean checkout with the `gitlab` remote: `git fetch gitlab && git push gitlab <X-full-sha>:refs/heads/main` (**no `--force`**; rejects if `main` moved or is not an ancestor).
4. Owner immediately sets **Allowed to push and merge: No one** again.
5. Agent verifies by API: protection restored exactly (push 0, merge 40, force-push false) and `GET /repository/branches/main` commit == X; `git rev-parse gitlab/main gitlab/next` equal.
- Window length target: < 5 minutes; no other maintainer pushes during it (freeze).
- MR !304 (`next` -> `main`) now has no diff: owner closes it (or it auto-merges); add a note linking this plan.
- **Rollback**: do NOT rewind `main` (needs force-push). Normal back-out is "fix forward": the code on `main` equals what production already runs, the guard prevents a deploy, and a bad CI change is reverted by an MR. Emergency rewind (owner decision only): temporarily allow force push, `git push --force gitlab archive/main-tenure1-2026-10:main`, restore protection — this would also flip variables back (Rollback matrix).
- **Reversible**: practically no (forward only); impact is nil while the guard is `false`.

### 4.5 Main pipeline = the dry run — **Agent watches**
- Expected: `unit-tests` green, `build` green (with D6: retag only; without D6: a cold build up to 60 min), `deploy` shows as **manual** (not started).
- **Verify**: images `app|ppt-service|worker:latest` exist; with D6, `:<X short>` digests unchanged versus before (`skopeo`/registry API compare against the 3.4 record); without D6, record old vs new digests; confirm `.61` is still on the previous tag (`d78dc9b5`) and healthy.
- **Rollback**: nothing deployed. If `build` fails: fix forward; production is unaffected.

### >> STOP POINT 5 (Owner: main pipeline built, nothing deployed; authorises the production deploy)

### 4.6 Production deploy — **Owner plays the manual `deploy` job** (agent watches)
- GitLab -> Pipelines -> main pipeline -> `deploy` -> Play. The job SSHes `sasha@192.168.10.61`, release-bootstrap pins the checkout to X (the preservation floor `5d9a370a` is an ancestor of X, so it passes), pre-migrate `pg_dump` (to `~/bni-tlr/backups`), `prisma migrate deploy` (0 new), scale-and-swap app/ppt-service, restart worker, **smoke `https://bni.letsdoitsmartly.com/api/health`**, drain old, record `.release-accepted`. Disk gate 80 % (45 % today).
- Expected log line: `Zero-downtime deploy complete! IMAGE_TAG=<X short>`; no `Initiating rollback`.
- **Verify**: `ssh sasha@192.168.10.61 'cd ~/bni-tlr; cat .last-deploy-tag; docker ps ...'` -> tag X, three images at X; `curl -s https://bni.letsdoitsmartly.com/api/health` -> version X short, `db connected`; Prometheus no new alerts; watch error log for 10 min. If with D6 off: record new digests.
- **If the script rolls back**: production stays on `d78dc9b5` (the accepted release); read the log; fix forward. If the main pipeline itself is unusable: use the break-glass route in section 12.
- **Reversible**: yes (rollback job / break-glass).

### 4.7 Arm the pipeline — **Owner-approved agent action**: set `PRODUCTION_DEPLOY_ARMED=true`. From now on a merge to `main` auto-deploys again (owner's "fully automated merge+deploy" convention). The guard stays as a tiny kill switch; removing it is optional follow-up.
- **Verify**: `GET` shows `true`. **Rollback**: set `false`. **Reversible**: yes.

### >> STOP POINT 6 (Owner: production deploy verified; authorises Phase 5/6)

---

## 9. Cloudflare checklist (OWNER, click-by-click)

Dashboard: https://dash.cloudflare.com (account that owns zone `letsdoitsmartly.com`). Zero Trust: https://one.dash.cloudflare.com. Names of menu items change over time; the intent matters. **[UNVERIFIED]**: nothing here has been seen in the dashboard (no credentials were available to the investigation).

### A. Staging hostname on the `.60` tunnel (do in Phase 2, step 2.7)
1. Zero Trust -> **Networks -> Tunnels** -> open the tunnel whose connector is the old kronos VM (status HEALTHY; if unsure, check the connector's host/IP shown in the tunnel's "Connectors" list and the `cloudflared` service on 192.168.10.60).
2. **Public Hostnames** tab -> **Add a public hostname**: Subdomain `staging`; Domain `letsdoitsmartly.com`; Path empty; Service Type `HTTP`; URL `localhost:80`. Save.
3. Zone `letsdoitsmartly.com` -> **DNS -> Records**: confirm a `CNAME staging -> <tunnel-id>.cfargotunnel.com`, **Proxied (orange cloud)**. If step 2 did not create it, add it manually with those values.
4. Do NOT touch the `bni` record or the `bni` tunnel (`8e21da27-...`, config-file mode on .61).

### B. Protect staging with Access (D9)
1. Zero Trust -> **Access -> Applications -> Add an application -> Self-hosted**. Name `staging`, hostname `staging.letsdoitsmartly.com`, session 24 h.
2. Policy `owners`: Action **Allow**, Include **Emails** = the owner/team addresses. Save.
3. Add a SECOND application, hostname `staging.letsdoitsmartly.com`, **path `api/health`**, policy `health-bypass`: Action **Bypass**, Include **Everyone**. (Needed for the deploy smoke test `curl https://staging.../api/health` run from the VM, for blackbox and for CI.) Cloudflare applies the most specific path app; confirm by testing in 2.7.
4. Optional extra (all plans): **Rules -> Transform Rules -> Modify Response Header**: when hostname equals `staging.letsdoitsmartly.com` set `X-Robots-Tag: noindex, nofollow`.

### C. Redirect rules for kronos (do in Phase 1, step 1.3)
Zone `letsdoitsmartly.com` -> **Rules -> Redirect Rules -> Create rule**. Create these four **in this order** (rules are evaluated top-down and the first match wins; verify the order in the list). For each: *Edit expression*, paste the expression, **Then -> URL redirect**, type as listed, status **307** (D7), **Preserve query string** as listed. Start each as **Disabled (Save as Draft)**, then enable all four, then run the curl table in section 11.

| # | Rule name | When incoming requests match (expression) | Type / target URL | Preserve query |
|---|---|---|---|---|
| R1 | kronos legacy public token | `(http.host eq "kronos.letsdoitsmartly.com" and starts_with(http.request.uri.path, "/public/<OLD_TOKEN>"))` | Static `https://bni.letsdoitsmartly.com/public/kronos` | No |
| R2 | kronos public member link | `(http.host eq "kronos.letsdoitsmartly.com" and starts_with(http.request.uri.path, "/public/kronos/"))` | Static `https://bni.letsdoitsmartly.com/public/kronos` | No |
| R3 | kronos profile member link | `(http.host eq "kronos.letsdoitsmartly.com" and starts_with(http.request.uri.path, "/profile/kronos/"))` | Static `https://bni.letsdoitsmartly.com/profile/kronos` | No |
| R4 | kronos catch-all | `(http.host eq "kronos.letsdoitsmartly.com")` | **Dynamic** `concat("https://bni.letsdoitsmartly.com", http.request.uri.path)` | **Yes** |

- `<OLD_TOKEN>` is the old chapter `publicToken`. The agent writes it to `G:\Archive\...\OLD_PUBLIC_TOKEN.txt` (ACL: owner only) from the archived DB; the owner copies it from there into R1 and deletes the file afterwards. It is never printed in a transcript.
- Why R2/R3: old member IDs do not exist on bni (0 of 109 overlap), so per-member links fall back to the chapter page (D-mapping from the investigation). Why not `/kronos/<id>`: there were zero hits in the 14 days of logs, and `/kronos/seating` etc. are legitimate `next` routes (a wildcard would break them), so those fall through to R4 unchanged.
- The `kronos` DNS record stays **Proxied**. Do not delete the `kronos` public hostname on the old tunnel until Phase 7.
- Check **Rules -> Page Rules / Configuration Rules / Cache Rules / Transform Rules** for anything that already references `kronos.` and would act before or against the redirect **[UNVERIFIED: unknown today]**; the 81 historical `429`s on `/public/kronos/*` suggest a rate-limit rule or app limiter exists: leave it.
- **Phase 7 (after 7 days)**: edit R1-R4 status 307 -> **301** (or 308 to keep the method for the stray API calls).

### D. Cache / SSL
- SSL/TLS mode and certificates: no change (TLS terminates at Cloudflare; origins are plain HTTP over the tunnel). `staging` is covered by the existing zone Universal certificate for `*.letsdoitsmartly.com` (single-level subdomain).
- Cache: add a **Cache Rule** for hostname `staging.letsdoitsmartly.com` -> **Bypass cache** (optional but prevents a stale staging after deploys). Redirects are not cached by default.

---

## 10. Phase 5 — Post-swap verification (agent runs, owner signs)

| # | Check | Command / action | Expected |
|---|---|---|---|
| 5.1 | Health + version, both hosts | `curl -s https://bni.letsdoitsmartly.com/api/health` ; `curl -s https://staging.letsdoitsmartly.com/api/health` | both `status ok`, `db connected`, version == X short |
| 5.2 | Containers/images | `ssh sasha@192.168.10.61` and `ssh bni@192.168.10.60`: `docker ps --format ...` | app, ppt-service, worker, db, traefik healthy; images at X |
| 5.3 | CI mapping | `GET /environments`: `production` url bni, `staging` url staging (updated by the first deploys) | match |
| 5.4 | Production member flows (owner or test member) | login; `/profile/kronos` loads; open one member's profile form (load only; save a draft only if the owner nominates a test member) | 200, data present |
| 5.5 | Production PPT generation | generate the current meeting deck via `/ppt-builder` | job completes, file downloads, ppt-service logs clean |
| 5.6 | Production data untouched | `_prisma_migrations` 126, Member/MemberProfile/Submission counts equal to 1.1-baseline (+ organic changes) | equal |
| 5.7 | Staging copy | table-count parity with 2.1 (minus changes since); admin login via Access; staging shows production's chapters/members | parity |
| 5.8 | Staging sends nothing | repeat 3.5 after >= 1 h and again next morning | no SMTP/BNI/WhatsApp/Zoho activity; fetch tables unchanged; REJECT counters 0 |
| 5.9 | Redirects | section 11 table | all rows as expected |
| 5.10 | Monitoring | Prometheus targets for both VMs up; no firing alerts; (after Phase 6) blackbox bni + staging OK | green |
| 5.11 | Backups running | run each retargeted task once manually (Phase 6) and confirm output files / `kronos_pull.prom` timestamp updated | fresh |
| 5.12 | Disk/RAM | `.61`: `df`, `free -m` (RAM 6 GB), `.60`: `df` | < 80 %, memory headroom >= 1.5 GiB |

### >> STOP POINT 7 (Owner signs the verification before the repoint phase and the cleanup)

---

## 11. Redirect test table (curl -I, from this PC; "Location" is the expected header)

Run before Cloudflare (baseline, expect old behaviour), after enabling (expect below), and again after 301 conversion.

| Request to `https://kronos.letsdoitsmartly.com` | Expected status | Expected `Location` |
|---|---|---|
| `/` | 307 | `https://bni.letsdoitsmartly.com/` |
| `/traffic-lights` | 307 | `https://bni.letsdoitsmartly.com/traffic-lights` |
| `/seating`, `/assignments`, `/members`, `/settings`, `/ppt-builder`, `/slide-manager`, `/scoring-system`, `/evolution`, `/profile-reviews`, `/login` | 307 | same path on bni |
| `/traffic-lights?foo=1` | 307 | `.../traffic-lights?foo=1` (query preserved) |
| `/public/kronos` | 307 | `https://bni.letsdoitsmartly.com/public/kronos` |
| `/profile/kronos` | 307 | `https://bni.letsdoitsmartly.com/profile/kronos` |
| `/kronos` | 307 | `https://bni.letsdoitsmartly.com/kronos` |
| `/public/kronos/<any uuid>` | 307 | `https://bni.letsdoitsmartly.com/public/kronos` |
| `/profile/kronos/<any uuid>` | 307 | `https://bni.letsdoitsmartly.com/profile/kronos` |
| `/public/<OLD_TOKEN>` (use the token from the local file; do not paste in chat) | 307 | `https://bni.letsdoitsmartly.com/public/kronos` |
| `/api/health` | 307 | `https://bni.letsdoitsmartly.com/api/health` |
| `/uploads/anything` | 307 | same path on bni |

Follow-up check for each: `curl -sIL <url>` ends at a 200 (public pages) or at `/login?callbackUrl=<same path>` (authenticated pages) on bni.

---

## 12. Phase 6 — Repoints (same day to D+2; each is its own small, reversible change)

| # | Item | Owner of action | Exact change | Verify | Rollback |
|---|---|---|---|---|---|
| 6.1 | **Windows pull tasks (this host)** | OA | `Kronos-Pull-0500/0900/1300` run `kronos-daily-pull.ps1`: set `$BniHost='192.168.10.61'`, `$BniUser='sasha'`, `$SshKey = Get-BackupSshKey -Type ed25519`, volumes += `bni-tlr_ppt_uploads`, **`bni-tlr_layout_assets`**, `bni-tlr_ppt_data`; keep metric/filenames (`kronos_pull_last_success_timestamp_seconds`, `G:\BackupStaging\kronos\daily`) so alerts and the health summary keep working. The `kronos` lineage now means "production" (documented in the script header). Retarget `Daily-BNI-Staging-Pull` / `GoGreen BNI-Staging Hourly Backup` (currently .61 = production, fine) only to add `layout_assets`/`ppt_data` to their volume lists (`run-bni-staging-backup.cmd` `BACKUP_VOLUMES`, `bni-staging-daily-pull.ps1` `$VolumeNames`); do not point anything at .60 (staging is rebuildable from production) | run each task once; backup file appears, `.prom` timestamp fresh, restore-test the newest DB dump | `git revert` in tds-infra + re-run `Set-BackupTaskOvernightSchedule.ps1` |
| 6.2 | **Backup gap: round the clock** | Owner decision | The inventory records an "approved overnight-only schedule". Production changes by day, so recommend re-enabling the existing disabled `Kronos-Pull-1700` / `Kronos-Pull-2100` (times **[UNVERIFIED]**) or adding a DB-only pull every 1-2 h between 07:30 and 21:30 (DB is 32 MB; volumes only nightly). Adjust `Daily-Health-Summary.ps1` `$ExpectedKronosPulls` to the new count | counts in the health summary | disable the added tasks |
| 6.3 | **restic sets** | OA | `restic-backup.ps1` set `kronos` now carries PRODUCTION data (continuity of alerting, and its older snapshots hold the old VM's DB); set `bni-staging` keeps carrying `.61` data too until its tasks are retired. Add an explicit note + snapshot tag `swap-2026-10-DD`. Park-VM map (`bni-staging` -> set `bni-staging`) now refers to the PRODUCTION VM: do NOT use Park-VM on it; document | `restic snapshots` shows a post-swap snapshot of the new lineage | revert script |
| 6.4 | **Kronos VM nightly cron** | Owner decision | Removed on .60 in 2.6. Optional: install the same `scripts/deploy/temp-backup.sh` cron on .61 (`sasha`, push to `gitlab@192.168.10.55:/srv/backups/kronos/`) as a second line; needs the .61 key authorised on .55 (write on the GitLab VM). Skip if 6.1/6.2 are accepted | file appears 02:00 | `crontab -r` |
| 6.5 | **Prometheus (tds-infra repo MR)** | OA | `monitoring/prometheus/prometheus.yml` blackbox list: **remove** `https://kronos.letsdoitsmartly.com/api/health` (T9) and keep `https://bni.letsdoitsmartly.com/api/health`; **add** `https://staging.letsdoitsmartly.com/api/health` (host label `bni-server`, `env: staging`); add `env: production` / `env: staging` labels to all `bni.corp` (.60) and `bni-staging.corp` (.61) targets (`host` labels stay the machine identity). Update comments in `alerts.yml` (lines ~660-675, "Production site"), `monitoring/alert-decisions.md`, `monitoring/runbook.md`, `monitoring/blackbox/blackbox.yml` comment. **Review `SiteDown`/`InternalServiceDown` expressions so production severity follows the production URL/VM and staging does not page [UNVERIFIED: expressions not inspected]** | `promtool check config/rules`; after reload targets up, test alert path in staging | revert MR + reload |
| 6.6 | **Backup-stale alerts** | OA | `KronosAppBackupStaleWarning/Critical` watch `kronos_pull_last_success_timestamp_seconds`: unchanged expression is now correct because 6.1 repoints the writer to production. Add an equivalent staleness alert for the `bni-staging` hourly/daily pulls (none exists today) | rules load; metric present | revert |
| 6.7 | **Grafana** | OA | `app-health.json`, `infra-overview.json`: `probe_success{instance="https://kronos.letsdoitsmartly.com"}` -> bni URL (production) and add a staging panel | dashboards render with data | revert |
| 6.8 | **Internal DNS (technitium .53/.54; zone files in `C:\tds-infra\dns\zones`)** | Owner approves | VM identity records stay (`bni` = .60, `bni-staging` = .61). Role alias `kronos.corp.technodoc.in` CNAME: `bni` -> **`bni-staging`** (production = .61). Add `staging.corp.technodoc.in` CNAME -> `bni`. Update `inventory.yaml` roles (bni-server = Staging, bni-staging = Production, `kronos: bni-staging`), `public_url`, and the Park-VM note. Apply via the existing zone-sync procedure **[UNVERIFIED]** | `dig @192.168.10.53 kronos.corp.technodoc.in` | revert zone |
| 6.9 | **GitLab environments** | Agent | URLs update automatically on the first deploy of each job after the MR; confirm in 5.3; if stale, `PUT /environments/<id>` external_url (write; owner approves) | 5.3 | n/a |
| 6.10 | **CLAUDE.md + docs + scripts defaults (GoGreen MR, 1 concern)** | Agent | CLAUDE.md: production = bni VM `192.168.10.61` (`ssh sasha@192.168.10.61`), staging = `192.168.10.60` (`ssh bni@192.168.10.60`), GitLab `https://gitlab.letsdoitsmartly.com` (192.168.10.55) instead of the stale `192.168.0.x` addresses, branch roles (`main` = production, `next` = staging), staging hostname; same for `docs/DEPLOYMENT.md`, `AGENT_EXECUTION_GUIDE.md` (deploy host), runbooks and the `scripts/deploy/temp-backup.sh` comments; defaults `PUBLIC_HOSTNAME` in `docker-compose.yml`, `deploy-zero-downtime.sh`, `rollback.sh`, `.env.example`, `playwright.config.ts` -> bni (or fail loudly if unset); update agent memory files (`reference_gogreen_environments.md`, `project_owner_tasks_20261006.md`) | MR pipeline green incl. `deploy-helpers-test` | revert MR |
| 6.11 | **Kronos VM `.env` gaps** | done in 2.5 | `PUBLIC_HOSTNAME`, `PROFILE_ACCESS_SIGNING_KEY` added; `BYPASS_PROFILE_OTP` removed | 2.8 | n/a |
| 6.12 | **DEPLOY_SSH_KEY protection flag** | done in 4.1 | now `protected=true` | `GET` | n/a |

---

### 6.R Rename the VMs to match their roles (owner decision 2026-10-08) — **Owner (Hyper-V) + Agent (guest, DNS, monitoring)**

The IPs stay the same: .61 is production and .60 is staging. Order matters, because the name `bni-staging` moves from one VM to the other:

1. **.61 first, to `bni-prod`:**
   - Hyper-V: `Rename-VM bni-staging -NewName bni-prod`.
   - Guest: `sudo hostnamectl set-hostname bni-prod`, then update `/etc/hosts`.
2. **.60 second, to `bni-staging`, only after step 1:**
   - Hyper-V: `Rename-VM BNI-TLR-SERVER -NewName bni-staging`.
   - Guest: `sudo hostnamectl set-hostname bni-staging`, then update `/etc/hosts`.
3. **Update everything that refers to the old names:**
   - internal DNS (Technitium): `bni.corp.technodoc.in` and `kronos.corp.technodoc.in` currently point at .60. Repoint them, or replace them with role names for .61 and .60;
   - Prometheus targets and `instance` labels, alert rules, blackbox checks and Grafana panels (tds-infra);
   - backup script names and paths;
   - the Hyper-V checkpoint name references;
   - CLAUDE.md, docs/DEPLOYMENT.md and the agent memory notes.
4. **Verify:**
   - `hostname` on both VMs;
   - `Get-VM` on the host;
   - Prometheus targets are up under the new labels;
   - a backup pull runs;
   - SSH by IP still works.
5. **Rollback:** rename back, in the reverse order.

## 13. Phase 7 — Soak and cleanup (D+1 .. D+7)

| # | Step | Who | Notes |
|---|---|---|---|
| 7.1 | Watch: pipelines on `main` and `next`, alerts, kronos redirect hit counts (Cloudflare analytics: first 60-day view), backup freshness. First normal merge to `next` must deploy to .60 only; first merge to `main` (or `next`->`main` promotion) must deploy to .61 only | Agent | Promotion path from now on: `next` (staging) -> verified -> MR/FF to `main` |
| 7.2 | **Production disk/RAM clean-up** after 7.1 shows backups healthy: remove the ~49 `bni-preservation-scratch-*` volumes (4.16 GB) and `~/bni-tlr/backups` campaign-*/ppt-photo-* dirs (4.7 GB) on .61. **Owner performs or approves each command**; first confirm with `restic snapshots` and a restore test that the data they hold exists elsewhere (they are campaign snapshots; ask the owner whether any must be archived first) | Owner (+ agent lists exact names) | `docker volume ls --filter name=bni-preservation-scratch`; then `docker volume rm ...`; verify `df` and app health; keep the 3 newest `pre-migrate-*.sql` |
| 7.3 | Redirect to permanent: Cloudflare R1-R4 status 307 -> 301/308. Remove the `kronos` public hostname from the old tunnel (record stays proxied for the redirect) | Owner | |
| 7.4 | Retire old CI public keys from `authorized_keys` on both VMs; delete local private-key files from the scratchpad | Agent (OA) | confirm pipelines still deploy first |
| 7.5 | Remove the Hyper-V checkpoint `pre-swap-2026-10-DD` (`Remove-VMSnapshot`), delete local `.pre-swap-state`, `.env*.pre-swap` copies, local hot archives that are verified offsite | Owner approves | keep the archive (G: + offsite) per retention the owner sets |
| 7.6 | Close MR !304; update `docs/plans` index; move this plan to `archive/2026-10/` when done | Agent | |
| 7.7 | `PRODUCTION_DEPLOY_ARMED` stays `true`; optionally remove the guard in a tiny follow-up MR | Owner decision | |
| 7.8 | tds-infra: rename task/scripts/sets from `kronos`/`bni-staging` to `prod`/`staging` semantics (separate planned change, not in the swap) | later | |

---

## 14. Phase 8 — Backfill Oct 2025 - Jan 2026 into bni's `kronos` chapter (separate change, after 7.1)

Not part of the cut-over window (council: do not combine). The archive from 1.5 is the source.

Keys (from `schema.prisma` on `next`): `MonthlyScore` unique `(memberId, month)`; `RawActivityData` unique `(memberId, reportMonth, reportType)`; `Member` unique `(chapterId, email)`; `RawActivityData.importBatchId` nullable; `ImportBatch.importedBy` is a required FK to `User`.

1. **Scratch environment on THIS PC**: restore `final\bni_tlr.final.dump` (old kronos) and a fresh `prod.dump` (bni) into two scratch Postgres containers (`--rm`). **Reversible: yes.**
2. **Match list (agent)**: join old `Member` -> bni `Member` (chapter `kronos` only) on **exact lowercase email**; for old members with no email match, list candidates by **exact** `firstName`+`lastName`+`company` equality only, flagged `NAME-ONLY`; nothing else. No fuzzy, no normalisation beyond `lower()`/`trim()`. Output `match-list.csv`: old member id, old name, email, bni member id or `UNMATCHED`, match type. Investigation baseline: 88 of 109 match by email; 21 old-only (some are old/inactive members: stay UNMATCHED and are NOT imported unless the owner assigns them by hand).
3. **Owner reviews `match-list.csv`** line by line and signs it. **STOP POINT 8.**
4. **Dry run (agent, on the scratch bni copy)**: script inserts only rows with `month`/`reportMonth` in 2025-10..2026-01 (MonthlyScore 365 rows, RawActivityData 2025-11..2026-01 exist only on the old DB), mapped member ids from the signed list, `chapterId` = bni `kronos`, `ON CONFLICT DO NOTHING` (preserve existing data), one new `ImportBatch` ("archive backfill 2025-10..2026-01", `importedBy` = an owner-named admin `User`) for the raw rows. Reports: rows read / inserted / skipped-existing / skipped-unmatched per month, and a before/after total of per-member score checksums for pre-existing months (must be identical).
5. **Apply on production** (owner approves; after a fresh `pg_dump`, inside one transaction, same script, `COMMIT` only if the dry-run counts reproduce exactly). Re-run scoring recalculation only if the owner asks (not part of the import).
6. **Verify**: counts per month, existing months unchanged, scorecard page for an old month renders; the staging copy is refreshed from production afterwards (so the next staging test sees the backfill).
7. **Rollback**: delete by the new `ImportBatch.id` / inserted ids list (kept in the script log). **Reversible: yes.**
- Seating history (17 orders / 1,376 assignments), 6 old profile submissions, 3 old users are archive-only unless the owner asks (Q7).

---

## 15. Rollback matrix (what to do if the swap fails at each stage)

| Stage reached | State | Back-out | Time | Customer impact |
|---|---|---|---|---|
| Phase 0 | nothing changed except RAM, scratch artefacts, public keys | revert RAM per 0.4; remove appended public keys; close MR | minutes | none (brief 502 only if the RAM change is reverted the same way) |
| 1.1-1.2 | read-only copy | delete files | - | none |
| 1.3-1.4 (redirect on, old stack stopped) | old VM intact | start the old containers (`docker compose ... start app bni-worker ppt-service`), disable R1-R4 in Cloudflare | 5 min | old-UI users briefly redirected |
| 1.5-1.6 | old VM intact + checkpoint + archive | as above | 5 min | none |
| 2.2 onwards (wiped) | old data only in archive/checkpoint | **fastest: `Restore-VMSnapshot BNI-TLR-SERVER`** (full VM back to the quiesced state) then start the stack and disable the redirect; slow route: restore `final\` dump + tarballs | 10-20 min / hours | old-UI users only; production unaffected |
| 3.2 (staging variables flipped, MR not merged) | freeze holds; no pipeline ran | restore `DEPLOY_*_NEXT` values (3.0) | 5 min | none |
| 3.3-3.5 (CI MR merged, staging deploy failed) | production untouched | leave staging down; fix and re-run the `deploy-next` job; or revert variables + revert MR if the CI change itself is wrong (revert MR re-triggers `deploy-next`: restore variables first) | 15-60 min | none |
| 4.1 (production variables flipped, `main` not moved) | guard is `false`, nothing can deploy to prod | restore `DEPLOY_*` values (3.0) | 5 min | none |
| 4.2-4.5 (tag pushed, `main` fast-forwarded, build green, deploy not played) | production unchanged; `main` == `next` | nothing to undo operationally; if the CI change must go, revert MR to `next` then re-promote; emergency rewind of `main` only by owner decision (force push + restore protection) | - | none |
| 4.6 (production deploy failed / rolled back) | production on previous accepted release (`d78dc9b5`) | read the log; fix forward. If the pipeline is unusable: **break-glass route below** | 5-30 min | none (zero-downtime path; auto-rollback) |
| After 4.6, a production defect appears | production on X | `rollback` job (manual, now with `PUBLIC_HOSTNAME`) or break-glass route | 5-10 min | brief |
| Redirect misbehaves | | disable/edit the rule in Cloudflare | instant | affects only kronos-host traffic |

**Break-glass route (independent of the `main` pipeline and of GitLab availability), Owner-approved agent action**, rehearsed on staging in 3.5: `ssh sasha@192.168.10.61`; `cd ~/bni-tlr`; `export PUBLIC_HOSTNAME=bni.letsdoitsmartly.com CI_REGISTRY_IMAGE=gitlab.letsdoitsmartly.com:5050/tds/kronos`; `docker login` with a registry credential held by the owner; `./scripts/rollback.sh <tag>` where `<tag>` is read from `.last-deploy-tag.prev` / `.release-accepted` (the 3-tag rotation keeps the last three images on the VM). If even that fails: `docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.traefik.yml up -d` with `IMAGE_TAG=<tag>` exported (images are local). Last resort: restore the latest verified production dump from `G:\BackupStaging`/restic into a scratch container first, never directly over the live DB. **[UNVERIFIED]** exact variable set `rollback.sh` needs; the 3.5 rehearsal confirms it.

---

## 16. Stop points (owner must say "continue")

| # | After | Question to the owner |
|---|---|---|
| SP1 | Phase 0 checklist | All pre-flight green; window and announcement confirmed? |
| SP2 | Steps 1.2-1.6 | Archive complete + verified (hot and final, checksums, offsite copy, vault entry for old keys), redirect works, checkpoint taken: authorise the wipe? |
| SP3 | Step 2.8 | Every outbound channel proven OFF in the table: authorise the first container on .60? |
| SP4 | Step 3.5 | Staging healthy, silent, break-glass rehearsed: authorise touching `main` (variables flip + tag + fast-forward)? |
| SP5 | Step 4.5 | Main pipeline built, nothing deployed: authorise the production deploy? |
| SP6 | Step 4.7 | Production deploy verified: authorise repoints and arming? |
| SP7 | Phase 5 | Verification signed: begin soak/cleanup? |
| SP8 | Phase 8 step 3 | Match list signed: apply backfill to production? |

---

## 17. Open questions (not resolvable from here)

| # | Question | Needed by |
|---|---|---|
| Q1 | Accept ~3 min of 502s on bni for the static-RAM conversion (0.4 Option A), or hold until a no-downtime runtime resize is confirmed? This conflicts with decision 11 as written | SP1 |
| Q2 | Cloudflare: plan level, the kronos tunnel's name/ID, existing rules touching `kronos.` (page/rate-limit/WAF; the 429s in the logs suggest one), and whether Access is enabled for the account | 0.7 |
| Q3 | Offsite target for the old-VM archive (new restic set vs a Google Drive folder; `H:` is not mounted on this host) and retention period for the archive | 0.3 |
| Q4 | Does the owner have Zoho sandbox credentials/test org? Otherwise staging payments fail closed (planned default) | 2.5 |
| Q5 | Replace member emails/phones on staging with `@example.com`/NULL (structural email block, recommended) or keep a byte-for-byte copy? (O-5) | 2.4 |
| Q6 | Will the first `next` deploy onto a `.60` with NO app containers work with `deploy-zero-downtime.sh` (scale-and-swap assumes existing containers)? Unverified; if not, bring the stack up once by hand at the pinned tag | 3.4 |
| Q7 | Seating history (17 orders), 6 legacy submissions, 3 users, ImportBatch history: archive-only (assumed) or import some? | Phase 8 |
| Q8 | Backup policy: allow daytime production pulls despite the "approved overnight-only schedule" (6.2)? Which cadence? | Phase 6 |
| Q9 | Billing reconciliation timer (`bni-payments-reconcile.timer`) is installed on neither VM: is it expected on production? | after swap |
| Q10 | The 3 old kronos users vs bni accounts (0.9) and who the ~9 old-UI users are | SP1 |
| Q11 | Does `rollback.sh` with no `.last-deploy-tag.prev` fail safely on a reset `.60`? Does the app/worker start with a `BNI_ENCRYPTION_KEY` that decrypts nothing? (both verified only by the 3.4/3.5 run) | 3.4 |
| Q12 | `docker-compose.prod.yml` commits live Zoho credentials as defaults: separate security finding for the owner; not changed by this plan (staging is protected by overriding them in `.env`) | later |
| Q13 | Tag push `archive/main-tenure1-2026-10` may create a tag pipeline (workflow allows tags; no job matches); cancel if it appears | 4.2 |
| Q14 | `dry_run_ref` on the GitLab `ci/lint` endpoint and the harness assertions in `scripts/tests/*` regarding hostnames/job shapes | 0.5 |

---

## 18. Execution log template (agent fills in during the window)

`step | start | end | who | result | evidence (command + trimmed output, no secrets) | owner ack`. Keep it in the execution chat and attach a copy to `artifacts/` after the window.
