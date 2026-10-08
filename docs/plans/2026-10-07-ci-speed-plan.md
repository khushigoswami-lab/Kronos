# CI Speed + Disk Plan - Faster MR/Deploy Pipelines, Lower Runner and Registry Disk

> **Predecessor**: MR !371 (parallel build/scans on `next`, merged 6 Oct 2026). Latest `gitlab/next` HEAD read for this plan: `d78dc9b5`.
> **Plan date**: 2026-10-07
> **Mode**: Planning only. Execution happens in separate agent sessions, one stage at a time.
> **Scope**: 10 stages (S0-S9), each reversible on its own. Inputs: council verdict `C:\Users\Administrator\.agent-hub\runs\20261007-175623-council-standard-ci-speed-cache-disk-d8fa\final.md` (binding except where the owner decisions below override it), council brief (evidence), `.gitlab-ci.yml` + Dockerfiles + `vitest.config.ts` read from `gitlab/next` on 2026-10-07.
> **Companion plan**: `2026-10-07-environment-swap-plan.md` (not yet present in `docs/plans/` when this was written; re-check at the S2 drift gate).
> **Legend**: (M) measured, (E) estimate/model, (U) unverified. Every number marked (E) or (U) is a pilot hypothesis, not a promise.

---

## Hard rules (every stage follows them)

1. **Keep every required gate**: lint, `tsc --noEmit`, vitest + `node --test`, `next build`, Semgrep SAST, secret detection, on MRs and on both deploy branches. AI review stays off and is not a gate (owner, 2026-10-07). Nothing here may weaken a gate to gain speed.
2. **Fully automated merge-to-deploy with auto-rollback. No manual gates.** Keep `resource_group: bni-release`, immutable SHA tags, VM 3-tag rotation, rollback floors, the 80% VM disk gate, forward-deployment protection with rollback allowed.
3. **`npm ci` in every job. No restored `node_modules`.** Pin everything (images by digest where feasible, Python by hash, no new `^`/`~`).
4. **One material change at a time, each with a tested revert path.** No CI-speed change is bundled into the environment-swap MR. CI-speed stages that change deploy behaviour (S2 onward, except S5a and S0) start only after the swap is verified.
5. **Read-only first.** No runner/registry/GitLab setting is changed by an agent without the owner grant recorded in the stage's "Owner" row.
6. **No secret values in logs, plans, artifacts or MR text.** `config.toml`, CI variables and tokens are redacted at the shell (patterns below).
7. **Evidence before claims.** A stage is done only when its exit criteria are met with receipts saved under `artifacts/ci-speed/<stage>/` (untracked evidence folder, same convention as `artifacts/bni-execution/`).
8. **Scratch work** (benchmarks, experiments) runs with `docker run --rm` on a scratch host (qualified z840 or the agent's own machine), never on staging or production VMs.

## Decisions locked (2026-10-07)

| # | Decision | Source |
|---|---|---|
| D1 | AI review is not a required gate; stays off/optional. Required gates are the six above. Semgrep and secret detection do not run on MRs today (M: absent in all 25 MR pipelines) and are added in S2. | Owner |
| D2 | Owner grants an agent account full docker + sudo on `gitlab-runner-01`. S0-B, S4 and S5b are **WAITING ON OWNER** for that grant. | Owner |
| D3 | Qualify `z840-runner-01` (hardware, disk, Docker) first, then route test/lint/scan jobs there with **no Docker socket**. `kronos-lane` (runner 3) keeps trusted image builds. | Owner |
| D4 | Rollback depth = last 5 releases **or** 7 days, whichever is more, per environment, with protected tags for current production/staging and rollback floors. Registry retention moves 14 d -> 7 d only after those protections exist (S8). | Owner |
| D5 | `kronos-lane` stays at 4 slots until measured limits exist (council). Shards: 3 x 2 workers (pilot). Registry cache `mode=max` and `node_modules` restore are NOT adopted. | Council |
| D6 | Full gated rebuild on `main` is the default. Provenance-verified promotion (S9) is optional, last, and never changes the default path until separately validated. Tree-hash promotion is out. | Council |
| D7 | After the swap: `main` -> production on the bni VM, `next` -> staging on the old kronos VM (new hostname). CI-speed rollout order is adjusted so only measurement and test-suite fixes run in parallel with the swap. | Owner |
| D8 | Pilots are run as draft MRs whose `.gitlab-ci.yml` carries the change (MR pipelines read the CI file from the source branch), so production CI is untouched until acceptance. | This plan |

## Current state (evidence summary)

Read-only checks repeated on 2026-10-07: project settings match the brief (merge method `merge`, pipeline-must-succeed on, auto-cancel pending on, `ci_separated_caches=true`, `shared_runners_enabled=false`, forward deployment + rollback allowed). Protected branches: `main` (push: no one, merge: maintainers), `next` (developers push/merge); **no wildcard protected branch** (so why MR jobs see a `-protected` cache suffix is an open question, S0). Only runner 3 (`kronos-lane`) is attached to the project. Registry cleanup policy: cadence 1 d, `keep_n=10`, `older_than=14d`, keep-regex includes `latest`, `.*-latest`, `prod-.*`, `buildcache.*`, `lts-.*`, semver, two pinned SHAs; next run 7 Oct 20:50 IST.

| Pipeline (today) | Wall (M) | Long pole |
|---|---|---|
| MR | quiet 14.3-18.5 min (median 17.7); saturated 23-29 | `unit-tests` 1049 s p50 (vitest 931 s) |
| `next` (post-!371, n=1) | 18.4 min | unit-tests 1023 s, build-next 513 s, deploy 85 s |
| `main` push (modelled, not run with this file) | ~22-27 min serial | `build` has no `needs`, waits for tests |
| Release = MR + next | ~41 min median | |

Facts that drive the plan:

- Vitest: 616 files / 4,722 tests (453 skipped, 66 files fully skipped of which 49 are DB-named). 88% of worker-seconds (1,607 of 1,818) is per-file setup, only 211 s is test execution (M). 361 pure `.ts` files run under jsdom for no reason (M: 2.92 s vs 1.82 s). `--maxWorkers=2` (commit 03e0aea6) cost ~3x versus the unbounded 274 s run, but 13 timeouts occurred unbounded on 3 Oct.
- Queue: 224 of 232 queued minutes on 6 Oct happened with all 4 slots busy while z840 was 0% used (M). Slot-seconds per release ~3,170 (~53 slot-min) (M/E).
- `lint-and-typecheck` (6.2 min p50, 413 s p90) and `build-verify` (363 s p50) run **only on MRs**; `next`/`main` branch pipelines run no lint/tsc (code read, `rules:`). Scanner jobs are `needs: ... optional: true` for `deploy-next`, and the GitLab templates normally set `allow_failure: true` (U: confirm), so today scan findings cannot block a deploy.
- Disk (M): runner hit 100% on 6 Oct 12:00 IST; BuildKit cache reached ~72 GB because the prune lacked `--all` (now fixed by a 4-hourly systemd timer). App image adds ~240 MB compressed per commit: 105 MB layer from `RUN chown -R nextjs:uploads /app`, ~39 MB regenerated Prisma layers (`prisma generate` runs after `COPY . .`). Registry 54 of 105 GB (51%), ~134 SHA tags per repo.
- Dockerfile facts read from `gitlab/next`: the `deps` stage (`npm ci --only=production`) is never copied from (dead stage); `RUN npm install lightningcss-linux-x64-musl 2>/dev/null || true` is an unpinned network install at build time even though the lockfile already lists the musl package (6 matches; U whether still needed); `ppt-service` and `worker` Dockerfiles are already layer-cache friendly; base images are floating tags (`node:20-alpine`, `alpine:latest`, `python:3.12-slim`; the worker is pinned to `playwright:v1.57.0-jammy`).
- Side observations, not in scope: Node 20 (prod/lint/build) reached upstream EOL in April 2026 (E: from release schedule, verify); `package.json` has 49 caret ranges (lockfile pins resolution, so `npm ci` is reproducible); `ai-code-review` runs unpinned `npm install @anthropic-ai/sdk` (only matters if re-enabled).

## Sequencing

```
swap plan:  [prepare/dry-run] -> [swap executed] -> [swap verified]
                                                        |
S0 measure (A now; B,C wait on owner) ---+--------------+---------------------------------------------
S1 vitest in-suite fixes (test code only) +  (parallel with swap; merge only outside swap window)
S5a z840 qualification (read-only+scratch) +
                                                        v
                                   S2 pipeline shape + scans on MRs
                                                        v
                                   S3 Dockerfile layer fixes
                                                        v
                                   S4 runner disk GC policy + budget   (owner sudo)
                                                        v
                                   S5b z840 routing + deploy lane      (owner runner admin)
                                                        v
                                   S6 3 shards x 2 workers pilot
                                                        v
                                   S7 cache separation + Next.js cache pilot
                                                        v
                                   S8 registry retention 14 d -> 7 d (+ protected tags)
                                                        v
                                   S9 (optional) provenance-verified promotion
```

### Where this deviates from the suggested order, and why

| Change | Reason (evidence) |
|---|---|
| S1 (vitest fixes) runs **before** S2 and in parallel with the swap | Largest single win (worker-seconds -34% (E; node-env part M)), touches no deploy behaviour (permitted by owner point 6), and it offsets the slot cost that S2 adds: MR ~ -350 slot-s (E) vs +165 slot-s for new MR scans; `next` ~ -250 vs +374 for new lint job. Net slot demand stays about flat until capacity (S5b) arrives, so S2 cannot worsen the 6 Oct queue. |
| S4 (runner GC + budget) moved **before** routing, shards and caches | The only outage in the data was the 6 Oct full disk. Shards, caches and extra jobs all consume disk; the budget must exist before it is spent. S4 is runner-side only (no pipeline behaviour change). |
| S5a (z840 qualification) starts in parallel with S0 | Read-only/scratch work, no deploy impact, and it is the long-lead item (hardware unknown). Routing (S5b) waits for the swap and S2. |
| S3 (Dockerfile) before S8 (registry 7 d) | At 25 builds/day, 7 d x 0.26 GB/build = 45 GB (E) before S3 versus ~23 GB (E) after. S3 makes the 45 GB registry target robust to bursts. |
| S9 stays optional/last | Council: untrusted `next` push access, merge commits and unverified build-input equivalence make exact-SHA reuse unsafe by default. |

## Common validation protocol (referenced as CVP-n by every stage)

| ID | Check | Method |
|---|---|---|
| CVP-1 | >= 10 representative pipelines | Replay the 10 most recent real MR source commits as draft MRs from `ci-pilot/<n>` branches that contain the pilot CI/config change (target `next`, never merged, closed after). Mix required: 5 plain-source, 2 lockfile-change, 1 docs-only, 1 deploy-script change, 1 Dockerfile change. For branch-shaped changes (S2, S3) the cumulative count is taken from real `next` pushes over several days (n >= 10), plus the CI Lint dry-run for `main` (CVP-7). |
| CVP-2 | Burst test (where relevant) | Open 8 draft MRs within 120 s (about the 6 Oct pattern: 24 pipelines/day, 4 slots busy 91 min). Record queue p90, wall p90, failures, retries, peak runner CPU/RAM/disk. |
| CVP-3 | Vitest pass-list identity | Baseline = 3 full runs of the pre-change commit (flaky tests = those that differ between the 3 runs). After = run on the changed commit. Compare `{file, fullName}` of `status == "passed"` from the JSON reporter (`.ci/unit-tests.json`): sets must be equal; skipped/excluded delta must equal an explicit, reviewed list (the 49 DB-named files); failed = 0. Expected totals: 616 files; passed = 4,722 - 453 = 4,269 if the baseline had no failures (U: confirm in S0). Sketch: `jq -r '.testResults[] | .name as $f | .assertionResults[] | select(.status=="passed") | "\($f)\t\(.fullName)"' .ci/unit-tests.json \| sed "s#$PWD/##" \| sort > passed.tsv` then `diff`. `node --test`: 622 tests, all pass. |
| CVP-4 | Image digest/size budget | Per stage touching images: record digest, `docker image inspect` size, `docker history`, and compressed unique bytes per commit (layer-digest diff over 4 consecutive SHAs via `docker buildx imagetools inspect --raw <img>:<sha>`). `scripts/ci/check-image-size.sh` must pass. |
| CVP-5 | Staging smoke + rollback drill | After a staged change reaches `next`: deploy-next green incl. the deploy script's own smoke; then roll staging back to the previous SHA tag with `scripts/rollback.sh <tag>` over SSH and redeploy forward. Plus `bash scripts/tests/test-deploy-helpers.sh` and `test-release-failure-paths.sh` (the auto-rollback harness). Reuse the swap plan's recovery drill receipt for unchanged paths. |
| CVP-6 | Metrics | One script `scripts/ci/pipeline-stats.mjs` (NEW in S0, GET-only GitLab API): p50/p90/max pipeline wall, per-job duration and `queued_duration`, failure and retry rate, slot-seconds (sum of job durations), by pipeline type. Output JSON + markdown table under `artifacts/ci-speed/<stage>/`. Compare to the S0 baseline at comparable load; always report load (runner slot occupancy). |
| CVP-7 | `main` DAG dry run (S2 onward) | `GET /projects/1/ci/lint?content_ref=<sha>&dry_run=true&dry_run_ref=main&include_jobs=true` (no pipeline created); assert job set, `needs` graph and rules equal the `next` graph except deploy target and tags. (U: parameter names on GitLab CE 18.10.3; fall back to `POST /projects/1/ci/lint` with `dry_run`.) |

Failure policy for every stage: if CVP shows any new test failure, any gate silently missing, flake rate above the S0 baseline, or any deploy/rollback anomaly, revert (see each stage's Rollback) and report; do not tune around it.

## Pilot acceptance targets (not outcomes)

| Metric | Target | Today (M) |
|---|---|---|
| MR wall p90, no queue | <= 8 min | quiet 14-18 min; saturated 23-29 |
| Merge-to-live, `next` and `main` | <= 10 min | `next` 18.4 (n=1); `main` modelled 22-27 |
| Queue p90 | < 60 s | 597 s on 6 Oct (max 1071) |
| Runner disk steady state | <= 60% (alert 70%, defer builds before 85%) | 55% now; 100% on 6 Oct |
| Registry | ~45 GB of 105 GB | 54 GB |
| Eligible promotion (S9, optional) | <= 4 min | n/a |

Critical-path model after S1 + S6 (E), for sanity: MR = max(shard ~5.3 min, lint+tsc ~6.2-6.9, build-verify ~6.0-6.8) -> **lint/tsc and build-verify, not vitest, become the MR long pole**; p90 <= 8 min is reachable only with zero queue. Branch = max(shard 5.3, lint 6.2, build ~6.6-7.8 incl. 3 images, semgrep 1.8-4.6) + deploy 1.3-1.7 = ~8-9.5 min: meeting <= 10 depends on S3 (-12 s chown, cached Prisma) and S7 (Next cache, E -60 to -100 s). If MR p90 stays above 8 min, S7 includes the conditional lint || tsc split (166 s || 98 s) and an eslint cache.

Slot model (E): MR ~1,860 slot-s after S1/S6 (3 shards x ~320 s + lint 374 + build-verify 363 + semgrep ~130 + secrets ~35); `next` ~1,985; a full release with a `main` pass ~5,800 slot-s (~97 slot-min) versus 3,170 today for MR + next. Sharding adds ~250 slot-s per pipeline of fixed overhead (3 x ~100 s npm ci/prisma). Sizing: one release every 10 min needs ~6.4 busy slots on average (E); with test-type jobs on z840 and builds/deploys on `kronos-lane`, `kronos-lane` carries only ~485 slot-s per release (build ~400 + deploy ~85) and z840 carries ~3,360 (E).

---

## S0 - Measurement baseline (read-only first)

**Goal**: replace every (U) that gates a later stage; freeze a baseline to judge pilots against.
**Owner vs agent**: Part A agent now. Part B **WAITING ON OWNER** (agent account with docker + sudo on `gitlab-runner-01`). Part C needs owner-provided access to z840. Part D owner provides registry-server df or Prometheus URL.
**Expected saving**: none (decision quality). Risk: none if commands stay read-only; the one sampling loop (B2) writes only to the agent's home dir.
**Changes**: NEW `scripts/ci/pipeline-stats.mjs` (GET-only). No CI/config change.

### A. GitLab API (agent, now; `curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN"`, never echo the token)

```bash
B=https://gitlab.letsdoitsmartly.com/api/v4
# A1 job stats window (paginate); fields: name, status, duration, queued_duration, runner.id, pipeline.id, ref
curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" "$B/projects/1/jobs?scope[]=success&scope[]=failed&per_page=100&page=1"
# A2 the 5 failed + 2 cancelled unit-tests jobs: classify cause from traces
curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" "$B/projects/1/jobs/<ID>/trace" | grep -nE 'FAIL|Timeout|timed out|Killed|OOM|exit code|ENOSPC|heap'
# A3 cache-suffix puzzle: protected branches show no wildcard (checked); open one draft MR from a feature
#    branch and read the 'Checking cache for ...-protected|non_protected' line in the job trace
# A4 registry inventory (GET): repos, tag counts, per-tag total_size/created_at
curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" "$B/projects/1/registry/repositories?tags_count=true"
curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" "$B/projects/1/registry/repositories/<id>/tags?per_page=100"
# A5 cadence: pushes/merges per day from pipelines list (feeds the burst model)
```

Also in A: with a scratch host and `docker run --rm node:20-alpine`, time `npm ci --foreground-scripts --loglevel=http` once cold and once with a warm `.npm`, and `du -sh node_modules/puppeteer ~/.cache/puppeteer` to learn whether `npm ci` time is download (small), extract, or postinstall (puppeteer browser download, prisma/lightningcss/sharp). **Do not** set `PUPPETEER_SKIP_DOWNLOAD` yet (council: verify consumers first).

### B. Runner `gitlab-runner-01` (WAITING ON OWNER; all read-only)

```bash
mkdir -p ~/s0
# B1 disk and daemon
df -hT / ; df -i / ; lsblk ; free -m ; nproc ; uptime
docker version --format '{{.Server.Version}}' ; docker info --format '{{.Driver}} {{.DockerRootDir}} cgroup={{.CgroupVersion}}'
docker system df -v            > ~/s0/system-df.txt
docker buildx ls               > ~/s0/buildx-ls.txt
docker buildx du --builder default --verbose > ~/s0/buildx-du-default.txt
docker buildx du --builder ci-cache  > ~/s0/buildx-du-ci-cache.txt   # expected empty
sudo du -xh --max-depth=1 /var/lib/docker | sort -h | tail -15
for v in $(docker volume ls -q | grep '^runner-'); do echo "$(sudo du -sm /var/lib/docker/volumes/$v | cut -f1) MB $v"; done | sort -n
docker image ls --digests --format '{{.Repository}}:{{.Tag}} {{.ID}} {{.Size}} {{.CreatedSince}}' > ~/s0/images.txt
# B2 config and GC stack (REDACT: show structure, never values)
sudo sed -E 's/^([[:space:]]*(token|password|secret|access_key|secret_key)[[:space:]]*=[[:space:]]*).*/\1"REDACTED"/I' /etc/gitlab-runner/config.toml | grep -viE 'token|password|secret|key' 
sudo cat /etc/docker/daemon.json /etc/cron.d/docker-prune
systemctl list-timers --all | grep -iE 'prune|docker|buildx|runner'
sudo sed -n 1,120p /usr/local/sbin/runner_image_rotation.py
gitlab-runner --version ; ps aux | grep -E '[b]uildkitd'
# B3 per-job CPU/memory (cgroup v2), sampled every 2 s over a natural burst or CVP-2
while true; do for c in $(docker ps -q --no-trunc); do
  d=/sys/fs/cgroup/system.slice/docker-$c.scope
  printf '%s,%s,%s,%s,%s,%s\n' "$(date +%s)" "$(docker inspect -f '{{.Name}}' $c)" \
    "$(docker inspect -f '{{index .Config.Labels "com.gitlab.gitlab-runner.job.id"}}' $c)" \
    "$(cat $d/memory.current)" "$(cat $d/memory.peak 2>/dev/null)" "$(awk '/usage_usec/{print $2}' $d/cpu.stat)"
done; sleep 2; done >> ~/s0/cgroup-samples.csv   # label name is (U); fall back to container name
```

Reconcile local uncompressed growth versus compressed registry deltas (council gap: 15-20 GB/day local vs ~0.26 GB/commit compressed): categorize `system df -v` and `buildx du` by (images, build cache, volumes, containers) and by shared vs unique.

### C. z840 (access from owner) - see S5a.

### D. Registry/GitLab server (owner or Prometheus)

Registry filesystem df (105 GB volume), GC schedule/lag settings, whether the cleanup policy honors tag-protection rules (U), config of `registry-cleanup`/online GC; runner-vs-server version supportability note (runner 19.1.1 vs server 18.10.3, U).

**Validation**: baseline report `artifacts/ci-speed/s0/baseline.md` containing: stats table (CVP-6), failure causes of the 5 + 2 jobs, per-job peak RSS/CPU (p50/p90 per job type), disk categories, redacted config summary (concurrency, volumes, pull policy, limits), the `-protected` explanation, npm ci time split, registry bytes by tag class, z840 summary.
**Rollback**: nothing to roll back (stop sampling loop, delete `~/s0/cgroup-samples.csv` if disk matters).
**Exit**: all (U) items in the "Could not verify" list of the council brief are either resolved or explicitly parked with a reason; the budget table in S4 is reconciled against measured categories; failures diagnosed (no worker/shard increase before this is true, council).

## S1 - Vitest in-suite fixes (parallel with the swap; test code only)

**Goal**: cut worker-seconds 1,818 -> ~1,206 (-34%, E; node-env part M) without changing what is tested.
**Owner vs agent**: agent end to end (one MR per change class, TDD-style baseline). No owner action. Merge outside the swap window (coordinate with the swap plan; these MRs only change test config/files, but they produce a `next` pipeline and deploy).
**Changes** (`vitest.config.ts`, `vitest.setup.ts`, test files; vitest is pinned 4.1.4):

1. *Diagnose first*: the 5 failed unit-test jobs from S0-A2, plus the 13 timeouts seen 3 Oct (SignupWizard, seating-page, vouchers, DemoViewer). Fix the 5 slow files (ProfileForm, ThemeTab x2, seating-page, SignupWizard: 13-21 s each) by reducing render/user-event/import cost, not by raising timeouts or adding retries.
2. *Node environment by default, jsdom opt-in*, in three PRs: (a) docblock `// @vitest-environment node` on a verified batch, (b) once the pattern is proven, switch to vitest `projects`; sketch (vitest 4 replaces `environmentMatchGlobs` with projects; U: confirm exact option names against 4.1.4 docs):

```ts
// vitest.config.ts (sketch)
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  test: {
    globals: true, css: false,
    projects: [
      { extends: true, test: { name: "node", environment: "node",
          include: ["src/**/*.{test,spec}.ts", "worker/src/**/*.test.ts"],
          exclude: [...DOM_TS_FILES, ...DB_NAMED_FILES],        // reviewed lists, committed
          setupFiles: ["./vitest.setup.node.ts"] } },           // crypto polyfill + nodemailer mock only
      { extends: true, test: { name: "dom", environment: "jsdom",
          include: ["src/**/*.{test,spec}.tsx", ...DOM_TS_FILES],
          setupFiles: ["./vitest.setup.ts"] } },                // jest-dom + RTL cleanup + same mocks
    ],
  },
});
```
   Classification procedure: start all `.ts` files in `node`; any failure containing `document is not defined|window is not defined|ReferenceError` moves to `DOM_TS_FILES`. Never reclassify to hide a failure.
3. *Slim setup*: `vitest.setup.ts` currently imports jest-dom and `@testing-library/react` for every file; the node project loads only the `crypto.randomUUID` polyfill and the global `nodemailer` mock (must exist in both setups).
4. *DB-named files* (49 `*.pg`/`*.integration` skipped without DB): move to a third project `db`, excluded from `npm run test:unit`, run by a documented separate script. They keep running wherever the native PostgreSQL receipts run today. Account for them separately from the 66 fully skipped files: record the other 17 files and their skip reasons; do not label all 66 as DB tests.

**Expected saving**: unit job 16.8 -> ~11.7 min at 2 workers, single job (E; sim in brief); ~-350 slot-s per MR pipeline. Disk: none.
**Validation**: CVP-3 (pass-list identity vs 616 files / 4,722 tests, with the 49 excluded files as the only reviewed delta), CVP-1 on 10 draft MRs (job time, failure rate), CVP-2 not needed. Include local run under `--maxWorkers=2` on the scratch host to cross-check CI timing. Confirm test-env choice does not depend on Node 24 vs 20 (U): run the node project once under node:20.
**Rollback**: `git revert` the MR (config-only). Each PR in (2a)/(2b)/(3)/(4) reverts independently.
**Exit**: identical pass-list; unit job failure rate (baseline 5/50 = 10%) at or below baseline and causes of the 5 documented; vitest step <= ~700 s p50 on MR at 2 workers (E target).

## S2 - Pipeline shape: parity of `main`/`next`, strict `needs`, scans on MRs

**Goal**: same DAG on both deploy branches (build, tests, lint, scans in parallel; deploy needs every gate); scans on MRs; remove the optional-scanner loophole.
**Starts**: after the swap is verified (drift gate: re-read the swap plan variable table and hostnames, `gitlab/next` HEAD, `.gitlab-ci.yml`).
**Owner vs agent**: agent; owner decisions needed: SAST severity threshold + baseline for existing findings (see below), and policy for release MRs (open question 2).
**Changes** (`.gitlab-ci.yml`; code sketch, job names preserved so dashboards/needs stay stable):

```yaml
# branch rules shared by next and main (scheduled pipelines excluded as today)
.rules-mr:      { rules: [ { if: '$CI_PIPELINE_SOURCE == "merge_request_event"' } ] }
.rules-branch:  { rules: [ { if: '($CI_COMMIT_BRANCH == "next" || $CI_COMMIT_BRANCH == "main") && $CI_PIPELINE_SOURCE != "schedule"' } ] }

lint-and-typecheck:            # was MR-only; now MR + both branches
  rules: [ { if: '$CI_PIPELINE_SOURCE == "merge_request_event"', interruptible: true },
           { if: '($CI_COMMIT_BRANCH == "next" || $CI_COMMIT_BRANCH == "main") && $CI_PIPELINE_SOURCE != "schedule"' } ]
  needs: []

semgrep-sast:  { needs: [], allow_failure: false, rules: <MR + branches, replace template rules> }
secret_detection: { needs: [], allow_failure: false, rules: <MR + branches> }
sast-gate:                      # NEW (~10 s, alpine+jq): fail on Critical/High not in baseline
  needs: [ { job: semgrep-sast, artifacts: true } ]
  script: [ 'sh scripts/ci/sast-gate.sh gl-sast-report.json .gitlab/sast-baseline.json' ]

build:        # main: was stage-ordered (waits for tests); now independent like build-next
  needs: []
  # (build-next unchanged apart from rules) - both build gates also satisfy "next build"

deploy:       # and deploy-next: strict, no optional scanners, no artifact download
  needs:
    - { job: unit-tests,          artifacts: false }
    - { job: lint-and-typecheck,  artifacts: false }
    - { job: build,               artifacts: false }   # build-next on next
    - { job: semgrep-sast,        artifacts: false }
    - { job: secret_detection,    artifacts: false }
    - { job: sast-gate,           artifacts: false }
```

Also in S2:
- Mark validation/build jobs `interruptible: true` **only for MR pipelines** (via rules); branch-pipeline jobs and all deploy/rollback jobs stay non-interruptible. Do not auto-cancel superseded *branch* pipelines (council: never interrupt active deploy/rollback; and rapid pushes to `next` would otherwise starve deploys). Forward-deployment protection already skips outdated deploys.
- `ai-code-review`: no behaviour change; add `needs: []` so that if it is ever enabled it does not wait for the build stage; it remains advisory.
- Pin job images by digest (`node:20-alpine`, `node:24-alpine`, `alpine`, `docker:cli`, semgrep) in one place via variables; keeps behaviour identical but makes `pull_policy = if-not-present` safe in S5b. Update digests deliberately (monthly) via MR.
- **Scanner enforcement** (CE has no scan-result policies): `sast-gate.sh` + `.gitlab/sast-baseline.json`. Two phases: (a) report-only (gate job `allow_failure: true`) for >= 10 pipelines while the owner triages current findings into the baseline; (b) enforce. Secret detection: prove it fails the job on a synthetic canary (throwaway branch, synthetic non-real token pattern chosen at execution) before relying on `allow_failure: false` (U: job exit behaviour).
- Release-MR suppression (`workflow:rules` first rule drops MRs whose source branch is `next`/`main`): council says remove it so release MRs get gates; the cost is a duplicate pipeline on the same tree. Decide with the swap plan (open question 2); default here = keep the suppression, because the head pipeline of the `next` branch already supplies the same gates for that SHA.
- Do not touch `resource_group`, deploy scripts, variables, hostnames.

**Expected saving** (E): `main` 22-27 min serial -> ~max(tests, build)+deploy; with S1 this is ~12-14 min before S6, ~9-10 min after. `next` unchanged in wall (adds lint in parallel, tests are the pole until S6) but strict. Slots: `next` +374 s (lint), MR +165 s (scans), offset by S1. Disk: neutral to slightly up (more images pushed before tests finish; deploys use only the SHA tag).
**Validation**: CVP-7 (dry-run `main` graph equal to `next` graph), CVP-1 on real `next` pushes (n >= 10 cumulative) plus draft MRs for the MR shape, scanner canary, `sast-gate` report-only run, CVP-5. First real `main` push after the swap is watched live with rollback ready (the `rollback` job exists).
**Rollback**: `git revert` of the S2 MR (single file). A broken `main` pipeline cannot block recovery: `rollback` and the `scripts/rollback.sh` SSH path do not depend on the new DAG.
**Exit**: scans visible on MRs; deploy impossible with a failed/cancelled/missing gate (prove by cancelling a scan on a throwaway pipeline: deploy job must not start); `next` and `main` graphs identical; no new failures in 10 pipelines.

## S3 - Dockerfile layer fixes (disk first, speed second)

**Goal**: roughly halve new app-image bytes per commit and make Prisma cacheable.
**Owner vs agent**: agent; deploy to staging via normal pipeline.
**Changes** (`Dockerfile`; `worker/` and `ppt-service/` mostly untouched):

1. Replace `RUN ... chown -R nextjs:uploads /app` (105 MB layer, 11.6 s) with `COPY --chown=nextjs:uploads --from=builder ...` for each copied tree; keep one small `RUN mkdir -p ... && chown nextjs:uploads /app /app/uploads /app/public/uploads{,/slide-content,/members,/profile,/layouts} && chmod 2775 ...` (non-recursive). The `su-exec` entrypoint already self-heals upload ownership at start.
2. Move `npx prisma generate` ahead of `COPY . .`: `COPY prisma ./prisma` -> `RUN npx prisma generate` -> `COPY . .`. Required inputs verified from the read of `schema.prisma`: generator `prisma-client-js` with default output (`node_modules/.prisma`), no custom output; inputs are `prisma/schema.prisma` + `@prisma/client`/`prisma` from the `npm ci` layer. Re-verify no other file feeds the generator (e.g. `package.json` `prisma` key only configures seed).
3. Delete the dead `deps` stage (never copied from; BuildKit skips it, so this is clarity only) and resolve `npm install lightningcss-linux-x64-musl ... || true`: test whether `npm ci` already installs the musl binary from the lockfile; if yes delete the line, if no pin the exact version in the lockfile (never an unpinned install at build time).
4. Pin base images by digest (same variables as S2); `worker`: confirm `playwright:v1.57.0-jammy` matches the Playwright package version in `worker/package.json` (pin check only).
5. After the pushes and `check-image-size.sh`, remove local SHA tags in `after_script` (`docker rmi $CI_REGISTRY_IMAGE/{app,ppt-service,worker}:$CI_COMMIT_SHORT_SHA || true`; keep `*-latest` cache seeds). Confirm first that `runner_image_rotation.py` and any other consumer does not need those tags (council condition).
6. Tighten `scripts/ci/check-image-size.sh` budgets to ~+25% of measured (today 1200/1200/4000 MiB vs measured 274/413/917 MiB (M)) so growth cannot hide.
7. Optional (do last, may be dropped): reproducible layer timestamps (`SOURCE_DATE_EPOCH` fixed + buildx `rewrite-timestamp=true`) so `public/` and static layers dedupe across commits (U: requires containerd image store or a builder that supports it; measure unique bytes before keeping). Optional pip hash pinning for `ppt-service` (`--require-hashes`, BuildKit cache mount for pip outside the final layer).

**Expected**: compressed new app bytes per commit ~240 MB -> ~80-130 MB (E); local runner growth for app about halves (E, runner uncompressed growth must be re-measured, council); `docker build` app 304 s -> ~290 s (E; Prisma layer cached when schema unchanged). Time win is small; the point is disk.
**Validation**: CVP-4 on the same source commit old vs new (contents and permissions: `docker run --rm --entrypoint sh <img> -c 'find /app -xdev -printf "%u:%g %m %y %p\n" | sort'` for old and new, diff must be empty or only the intended changes; compare `docker history`); compressed unique bytes over 4 consecutive SHAs; CVP-5 staging smoke **and** a rollback from the new image to the previous (old-layout) image and forward again (entrypoint self-heal across the permission change); upload round-trip on staging (profile/members/slide-content write by app and ppt-service, group `uploads` setgid check).
**Rollback**: revert the Dockerfile MR (independent from S2); image tags are SHA-immutable so a redeploy of any earlier tag works.
**Exit**: permission diff clean; staging smoke + rollback drill pass; unique bytes per commit within target; budgets tightened.

## S4 - Runner disk GC policy and budget (WAITING ON OWNER: sudo on `gitlab-runner-01`)

**Goal**: runner steady state <= 60% (<= 88 GB of 147 GB), alert 70% (103 GB), defer new builds before 85% (125 GB), without removing the corrected existing cleanup.
**Owner vs agent**: owner grant + one approved maintenance window (any `daemon.json` change needs a daemon restart that kills running jobs). Agent writes the guard script in the repo for review (`scripts/runner/ci-disk-guard.sh` + systemd unit/timer files), installs after approval. Alerts: rules live in `tds/tds-infra` (see CLAUDE.md), written there, not here.

Provisional budget (council envelope, **proposed, not measured, not enforced caps**; reconcile with S0-B categories before committing):

| Category | GB | Held by | Enforced by |
|---|---|---|---|
| OS + tools | 20 | host | none (monitor) |
| Retained images (3 newest SHA sets + bases) | 12 | Docker image store | `runner_image_rotation.py` (keep newest 3, >= 12 h) + S3 `rmi` after push |
| BuildKit cache (`default` builder) | 25 | `/var/lib/docker/buildkit` | `buildx prune --all` timer (keep) + `builder.gc` (verify, U) |
| Package/build/cache volumes (npm, Next, vitest) | 8 | `runner-*-cache-*` volumes | cache-volume reaper (lower threshold from 60% use to a size cap) |
| Workspaces + transient exports | 15 | job containers | per-job cleanup; shrinks after S5b moves tests off this host |
| Logs | 5 | journald/runner | journald `SystemMaxUse` (U: check) |
| **Total** | **85** (57.8% of 147) | | ceiling 60% = 88.2; only 3.2 GB slack |

After S5b the volumes and workspace lines should drop (E: ~13 GB) because test/lint containers leave this host; rebalance toward BuildKit headroom only after measuring.

**Changes**:
1. Keep the existing 4-hourly `buildx prune --builder default --all --filter until=72h` (+ 24 h variant below 35 GB free), the image prune cron, and the nightly image rotation. Do **not** remove the allegedly inert `daemon.json` gc policy or the empty `ci-cache` prune until S0-B shows they are inert (council).
2. One free-space ladder in `ci-disk-guard.sh` (systemd timer, every 15 min, `flock` so runs never overlap):

| Used | Action |
|---|---|
| < 60% | none |
| >= 60% | prune cache volumes beyond newest 2 per group; log |
| >= 70% | ALERT (tds-infra rule) + `buildx prune --all --filter until=24h`, then `until=6h` if still >= 70%; skip filters that would touch records used by a build container started < 20 min ago |
| >= 80% | also prune dangling images and volumes; page the owner |
| >= 85% | **defer builds**: pause the build runner entry (`PUT /runners/3 paused=true` via a project-scoped token held on the host, not in the repo); unpause at < 75%. Deploy lane (S5b) is a separate runner entry and is never paused. Build jobs also run `sh scripts/ci/disk-gate.sh` (fail fast with a clear message if > 85%) as a backstop |
3. Verify `builder.gc` behaviour on the builder actually used (the daemon's own BuildKit): in the maintenance window set `defaultKeepStorage` (e.g. 25 GB) and observe `buildx du` after a burst; keep the timer either way.

**Expected**: no direct speed change. Disk steady state <= 60% (target), no repeat of 100%. Over-pruning risk: warm-cache loss makes builds slower (watch build-next time).
**Validation**: dry-run mode first (log what would be deleted); then **burst simulation** (idle window, agent with docker): 25 sequential local builds of the last 25 distinct `next` commits in a scratch worktree on the runner with tags `bench-<sha>` (no push), recording `df`, `buildx du`, image store size after each; confirm the guard keeps disk under 70% and that a concurrent real build is unaffected; then remove `bench-*` tags. Also CVP-1/2 build times unchanged within noise. Test the 85% pause/unpause path with a lowered threshold (e.g. 40%) on a quiet runner, then restore.
**Rollback**: `systemctl disable --now ci-disk-guard.timer`; old timers/cron untouched; `daemon.json` backed up outside `/etc/cron.d`/`/etc/docker` before edit and restored with a restart in a window.
**Exit**: 5 consecutive busy days (>= 15 pipelines/day) with runner disk <= 60% steady and a peak < 70%; guard receipts for every action; 85% pause path tested.

## S5 - z840: qualification (S5a, early) and routing (S5b, after S2)

### S5a - Qualify `z840-runner-01` (parallel with S0; read-only/scratch)
**Owner vs agent**: owner provides access (SSH/sudo or console output) and confirms what resources z840 may use. Agent runs the checks.
Commands: `lscpu; free -h; lsblk; df -hT; cat /etc/os-release; docker version; docker info; gitlab-runner --version; uptime` ; network: time `docker pull node:24-alpine` and a 100 MB download from the GitLab host (`curl -sk -o /dev/null -w '%{speed_download}'`); disk: sequential write check (`dd` 2 GB to a scratch dir, removed) ; benchmark: in `docker run --rm` (non-privileged, no socket) run the vitest suite at `--maxWorkers=2` 3 times alone and 6 concurrent containers, compare with the quiet `kronos-lane` figure (vitest step 703-931 s today, M).
**Qualification thresholds (E, owner may adjust)**: >= 24 hardware threads and >= 48 GB RAM free for 8 slots; >= 150 GB free on SSD; Docker >= 24; solo benchmark within 20% of `kronos-lane` quiet; 6-concurrent benchmark within 40% of solo; runner version supportable with server 18.10.3 (do not register a 19.x runner against 18.10.3 without evidence; prefer the matching 18.10.x).
**Exit**: written qualification with the slot count z840 can support; if it fails, the owner supplies resources or a second runner (council: do not assume hardware or RAM).

### S5b - Routing (after swap + S2; WAITING ON OWNER for runner admin)
**Changes** (owner registers/edits runners; agent edits `.gitlab-ci.yml` tags):
- Register z840 as a **project** runner (new registration, tag `ci-test`, protected=off, no `/var/run/docker.sock` volume, non-privileged) and disable the instance-runner registration for this project; keep `shared_runners_enabled=false`. Test/lint/scan jobs get `tags: [ci-test]`: `unit-tests`, `lint-and-typecheck`, `build-verify`, `deploy-helpers-test`, `semgrep-sast`, `secret_detection`, `sast-gate`.
- `kronos-lane` keeps `build`/`build-next` (tag `ci-build`; keep `docker` during transition so reverting a tag is a one-line change). No MR job ever lands on a socket-mounted runner.
- **Reserved deploy lane**: second runner entry on `gitlab-runner-01` (tag `ci-deploy`, `limit = 1`, global `concurrent` +1) for `deploy`, `deploy-next`, `rollback`, `cleanup-next-disk`, `seed-modules-next`. Validation saturation can no longer starve recovery; `resource_group: bni-release` still serializes. Bound a stuck deployment with a job `timeout` (e.g. 15 min; value from S0 deploy durations 75-106 s (M)) rather than cancel; do not interrupt an active deployment.
- Scope secrets to environments: `DEPLOY_SSH_KEY*`, `DEPLOY_HOST*`, `DEPLOY_USER*` as environment-scoped protected variables so test jobs on protected branches (now on z840) never see them (U: current scoping, check S0).
- Runner config (agent with sudo, window): `pull_policy = ["if-not-present"]` for digest-pinned images only (saves ~18 s semgrep image pull, ~15-25 s overhead per job, E); keep concurrency 4 on `kronos-lane` until S0 limits are known.
- `workflow:auto_cancel:on_new_commit: interruptible` for MR pipelines only (see S2).
**Expected** (E): queue p90 597 s -> < 60 s (224 of 232 queued min on 6 Oct were with 4/4 slots busy while z840 idle); MR saturated 23-29 min -> quiet-runner figures. Disk: the `kronos-lane` volumes/workspace lines shrink; z840 gets its own small GC (daily `docker system prune --filter until=24h`, cache volume cap).
**Validation**: CVP-1, CVP-2 (queue p90, wall p90), tag audit (`GET /projects/1/jobs` runner ids by job name: no test job on runner 3, no build job on z840), socket check from inside a test job (`ls /var/run/docker.sock` must fail), deploy-lane drill (saturate test slots with the burst, then run a deploy and a rollback: both start within 30 s).
**Rollback**: revert the tag edits (jobs fall back to `docker` tag on `kronos-lane`); unpause/re-enable the old registration; remove the extra deploy runner entry.
**Exit**: queue p90 < 60 s over a burst; MR and branch pipelines identical in outcome to baseline on 10 runs; no job on the wrong runner.

## S6 - Pilot: 3 shards x 2 workers

**Goal**: unit job 11.7 -> ~5.3 min (E at N=3, 2 workers, after S1) without new flakes.
**Owner vs agent**: agent; requires S1, S5b done and capacity confirmed (council: pilot only after capacity is available).
**Changes** (pilot as draft MRs with the CI change, D8):

```yaml
unit-tests:
  parallel: 3
  interruptible: true            # MR rule only
  script:
    - mkdir -p .ci
    - npm run test:unit -- --shard=$CI_NODE_INDEX/$CI_NODE_TOTAL --maxWorkers=2
        --reporter=json --outputFile=.ci/unit-tests-$CI_NODE_INDEX.json
    - if [ "$CI_NODE_INDEX" = "1" ]; then npm run test:node; fi    # run once, ~6 s
  artifacts: { when: always, paths: [ .ci/ ], expire_in: 7 days }
```
`deploy*` already `needs: unit-tests` (waits for all instances). Keep `--maxWorkers=2` per shard (the 3 Oct run shows unbounded workers cause timeouts). Fallback is N=2 (E: 7.0 min post-S1) if contention or failures rise. A shard-coverage guard in the pilot analysis (not a pipeline job): the union of shard JSON files must list all 616 files; if a later guard job is wanted, add it only if it stays off the critical path.
**Expected**: MR critical path moves to lint/build-verify (~6-7 min); slot demand +~250 s/pipeline (E); needs S5b capacity.
**Validation**: CVP-3 on the merged shard JSON versus baseline; CVP-1 (>= 10) and CVP-2 (burst) reporting shard wall p50/p90, per-shard job failure rate (a single failing shard fails the MR, so compare rate x3), peak RAM from the S0-B3 sampler, total slot demand.
**Rollback**: revert the MR (or switch `parallel` to 2). Flake threshold: if per-pipeline unit failure rate rises above baseline + 2 points, stop.
**Exit**: MR p90 <= 8 min without queue; no pass-list drift; shard imbalance <= 10% (E: model says 5-10%).

## S7 - Cache separation and Next.js cache pilot

**Goal**: remove the shared-namespace poisoning surface, bound cache disk, and keep only caches with a measured gain.
**Owner vs agent**: agent; owner for runner-side separation (already given by S5b registration split).
**Changes**:
1. *Separation*: z840 (runs MR-controlled code) and `kronos-lane` (runs only trusted `next`/`main` builds) have physically separate Docker cache volumes, which gives the strongest boundary. Within z840 set explicit keys that include the trust domain regardless of GitLab's suffix: `cache:key: { prefix: "$CI_JOB_NAME-$CI_COMMIT_REF_PROTECTED", files: [package-lock.json] }`. Resolve S0's "why `-protected` on MR jobs" and enforce in runner `config.toml` (not overridable by MR YAML): cache volume per runner, no cache sharing between the two registrations.
2. *npm*: keep `.npm` download cache but key it on trust domain + Node major with a rotation (monthly prefix) so it stays bounded; `npm ci` still runs in every job. If S0 shows `npm ci` time is install/postinstall rather than download, drop the npm cache rather than keep it.
3. *Next.js cache pilot*: first an experiment on the scratch host: `next build` cold vs with a preserved `.next/cache`, 3 runs each (U: Next 16.1.1 build cache behaviour under its default bundler). Only if the gain is >= ~40 s: (a) `build-verify`: `cache: { key: { prefix: next-$CI_COMMIT_REF_PROTECTED-node20, files: [package-lock.json, next.config.*] }, paths: [.next/cache] }`; (b) image build: `RUN --mount=type=cache,id=next-cache-${CACHE_DOMAIN},target=/app/.next/cache npm run build` with `CACHE_DOMAIN=next` on `next` builds and `CACHE_DOMAIN=main` on `main` builds, so developer-writable `next` can never seed a cache used by production builds. Layer cache itself is content-addressed and safe to share; only mutable cache mounts are the risk.
4. Vitest transform cache stays ephemeral; eslint/tsc incremental caches only if MR p90 > 8 min after S6 (then also split lint || tsc, 166 s || 98 s).
5. Do not suppress puppeteer's browser download without proving which jobs need it (S0-A).
**Expected** (E/U): `next build` 190-256 s -> ~100-150 s (U); effect on merge-to-live ~ -60 to -100 s; disk cost one cache dir per domain, budgeted inside the 8 GB volume line.
**Validation**: CVP-1 on 10 pairs (cold vs warm), output equivalence (build artifact hash of `.next/standalone` file list/sizes identical or explained; app smoke), cache-volume sizes recorded, a poisoning test (a draft MR writes a marker into its cache; confirm a `next`/`main` job cannot restore it), CVP-4 for the image.
**Rollback**: revert the MR; delete the cache volumes/mount IDs.
**Exit**: kept caches each show a measured gain with size recorded; separation test passes.

## S8 - Registry retention 14 d -> 7 d, with protected rollback tags

**Goal**: registry ~45 GB of 105 GB under 15-25 pipelines/day; rollback depth = max(5 releases, 7 days) per environment (D4).
**Owner vs agent**: owner edits the project cleanup policy and any deletion of stale tags (admin authorization); agent builds the protection mechanism and measures.
**Changes**:
1. *Protection first (the policy cannot know about releases)*: on each successful deploy, the deploy job adds a keep tag per image: `rel-prod-<sha>` (main) / `rel-stg-<sha>` (next) via `docker buildx imagetools create -t <img>:rel-<env>-<sha> <img>:<sha>` (shares blobs, ~0 bytes). A rotation step in the same serialized job (`resource_group: bni-release`) deletes keep tags beyond the newest 5 per env per image (deletion needs a project token with registry write scope, env-scoped protected variable; the job token cannot be assumed to delete, U). Extend the policy keep-regex with `^rel-(prod|stg)-[0-9a-f]{7,40}$` and keep the existing keeps. Current production/staging and the VM rollback floor tags (`.last-deploy-tag.prev`) are always inside the newest-5 set. Production releases may be weeks apart, so the keep tags (not the 7-day window) provide depth for production.
2. *Policy*: `older_than=7d`, `keep_n=10`, cadence 1 d (unchanged). Effective retention = max(10 newest tags/image, 7 days).
3. Delete stale `buildcache` and `staging` tags (same digest, 21 Sep) only after S0-D shows no consumer (owner authorizes). Do not touch `prod-.*`/pinned SHAs without checking consumers.
4. Measure reclaimed bytes and GC lag (online GC delay) with `df` on the registry volume before/after; remember restoring the policy does not restore deleted blobs.

Registry model (E; fixed part ~6 GB: bases ~3 GB, keep tags/floors ~2.6 GB, pointers/other):

| Builds/day | 14 d x 0.26 GB (today) | 7 d x 0.26 GB | 7 d x ~0.13 GB (after S3) |
|---|---|---|---|
| 10 | ~42 GB | ~24 GB | ~15 GB |
| 16 | ~64 GB | ~35 GB | ~21 GB |
| 25 | ~100 GB | ~52 GB | ~29 GB |

Measured 54 GB today at ~9.6 builds/day is consistent with the first column (E). Hence S3 precedes S8 and the 25 builds/day row is the burst test.
**Validation**: dry-run first: list tags the new policy would delete (GitLab has no dry-run; compute from the tag list with the same rules); CVP-5 rollback drill to the oldest protected tag on both environments (pull succeeds from registry after local rotation removed it); measure registry df for 7 days at the observed cadence; confirm `rel-*` rotation keeps exactly 5.
**Rollback**: set `older_than` back to 14d (deleted blobs are not restored: hence the dry run and the staged change); remove the keep-tag step.
**Exit**: policy at 7 d with rotation verified for 2 deploy cycles per environment; registry <= 45 GB at steady state; rollback drill from a 5th-newest release passes.

## S9 - Optional, later: provenance-verified promotion on `main`

Not started unless the owner asks after S0-S8 meet targets. Default stays the fully gated rebuild (D6).
**Design constraints (council)**: reuse an image for `main` only when all hold: same project, trusted build job output with recorded digests, reviewed CI config (blob hash of `.gitlab-ci.yml` + Dockerfiles equal), all required gates green for **that exact SHA** by API (not job names), identical environment-sensitive build inputs (`NEXT_PUBLIC_ZOHO_*` args must be identical, U for anything else baked at build time), and promotion credentials held only by the `main` job. Any missing evidence, API error or SHA mismatch takes the rebuild path. Tree-hash promotion stays disabled. Merge commits mean `main` SHA usually differs from the `next` SHA, so applicability is limited to fast-forward releases.
**Known interaction to resolve first**: when `main` is fast-forwarded to a `next` SHA, both pipelines push the same `app:<short-sha>` tag; a rebuild would overwrite the staging build's tag with a different digest, breaking the immutable-SHA/recorded-digest rule. Options: `main` pushes `main-<sha>` and deploy scripts accept that tag, or `main` skips the push and promotes (this stage). Needs the swap plan and deploy-script owners; flagged in open question 1.
**Expected** (E): eligible production release ~3-4 min; removes duplicate builds. **Validation/Rollback/Exit**: separate plan if pursued.

---

## Expected results by stage (summary; E unless noted)

| Stage | Risk | Time win (E) | Disk win (E) |
|---|---|---|---|
| S0 measure | none | none | none |
| S1 vitest fixes | low | unit job 16.8 -> ~11.7 min; -350 slot-s/MR | none |
| S2 shape + scans | low-med | `main` 22-27 -> ~12-14 min (-> 9-10 after S6); scans/lint on all pipelines | slightly up |
| S3 Dockerfile | low-med | -12 s build; Prisma cached | app bytes/commit 240 -> 80-130 MB compressed |
| S4 runner GC | low (runner only) | none | steady <= 60%, no repeat of 100% |
| S5 z840 + deploy lane | med | queue p90 597 s -> < 60 s | `kronos-lane` volumes/workspace ~ -13 GB |
| S6 3 shards | med | MR unit 11.7 -> ~5.3 min; MR p90 <= 8 (no queue) | none |
| S7 caches | med | `next build` -60 to -150 s (U) | bounded within 8 GB |
| S8 registry 7 d | med | none | 54 -> ~21-35 GB at 16 builds/day |
| S9 promotion | high | prod release ~4 min | fewer duplicate builds |

## Pre-commit gate (every MR in this plan)

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run test:node && npm run build
bash scripts/tests/test-deploy-helpers.sh && bash scripts/tests/test-release-failure-paths.sh   # when CI/deploy scripts change (git-bash/WSL)
```
Plus the stage's CVP checks. Branches `ci/<topic>`, worktrees `.worktrees/ci-<topic>/` (per `docs/AGENT_EXECUTION_GUIDE.md`). Commit trailer per repo convention.

## What I need from the owner

| # | Needed | For |
|---|---|---|
| 1 | Grant the agent account full docker + sudo on `gitlab-runner-01` (read `config.toml`, run `docker system df -v`, `buildx du`, install timers/units, edit runner config in windows) | S0-B, S4, S5b |
| 2 | z840 access (SSH/sudo or pasted `lscpu/free/df/docker info`), and what CPU/RAM/disk it may use; permission to register a project runner and disable its instance registration for this project | S5a, S5b |
| 3 | Registry/GitLab server facts: registry volume df (or Prometheus URL), online-GC delay settings, whether cleanup honors tag protection; admin OK to delete stale `buildcache`/`staging` tags | S0-D, S8 |
| 4 | Project-scoped token (maintainer) for runner pause/unpause (S4 guard) and registry tag deletion (S8), stored as env-scoped protected variables; environment scoping of `DEPLOY_*` variables | S4, S5b, S8 |
| 5 | Decisions: SAST severity threshold + baseline triage; release-MR suppression policy; approve the S4 85% build-pause behaviour; maintenance windows for daemon/runner restarts | S2, S4, S5b |
| 6 | Swap status: date the swap is verified, the final variable/hostname table, and the swap plan file | S2 start (drift gate) |
| 7 | Alert rules for runner disk 70% in `tds/tds-infra` (owner or an agent working in that repo) | S4 |

## Open questions

1. **SHA-tag collision after the swap**: `main` fast-forwarded to a `next` SHA pushes the same `app:<short-sha>` as the staging build. Which tag scheme does the swap/deploy plan use, and may CI-speed assume it? (Blocks S9; affects S8 keep tags.)
2. **Release MRs (`next` -> `main`)**: keep the `workflow:rules` suppression (gates come from the `next` head pipeline) or remove it (council) at the cost of a duplicate pipeline? How is the initial fast-forward authorized under `main`'s no-push protection, and what is the recovery route if the first `main` pipeline is broken?
3. Why do MR jobs receive the `-protected` cache suffix with no wildcard protected branch (S0-A3)? Does `config.toml` allow MR YAML to override cache/volume settings?
4. Real per-job memory and CPU (S0-B3): the elastic RAM (3-11 GB) and unknown memory per job gate any slot or shard increase. What do z840's hardware and disk allow?
5. Root cause of the 5 failed unit-test jobs (S0-A2): flake, OOM, timeout, or real failures masked by retries?
6. Do SAST/secret-detection templates fail the job on findings in 18.10.3 (U), and what baseline of existing findings must be triaged before enforcement?
7. Runner 19.1.1 vs server 18.10.3 supportability; which runner version should z840 run?
8. Does the Docker daemon's `builder.gc` actually bound the builder in use, and does the registry cleanup policy honor tag-protection rules?
9. Node 20 (prod/lint/build) vs Node 24 (unit tests): separate plan for a supported pinned runtime; not bundled here.
10. Is the 6 Oct cadence (24 pipelines/day, agent-driven) the steady state? If so, releasing in batches or auto-cancelling superseded MR validation matters as much as capacity.
11. Does the registry cleanup `keep_n=10` per image name interact badly with 25 builds/day (10 newest tags span < 1 day)? Verify the effective window under burst.

## Post-merge cleanup

- After each stage: save receipts under `artifacts/ci-speed/<stage>/`, update `docs/DEPLOYMENT.md` (runner/registry sections), and add the stage result to this plan's table (date-stamped).
- When S8 completes: move this plan to `docs/plans/archive/2026-10/` and update `MEMORY.md` with one line: "CI speed plan S0-S8 done, runner disk guard + 7 d registry in place; targets met/not met".
