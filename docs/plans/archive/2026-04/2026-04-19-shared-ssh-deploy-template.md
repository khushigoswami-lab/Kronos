# Shared SSH-Deploy CI Template Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Stop SSH-from-CI deploy jobs from showing "failed" when the deploy actually succeeded. Build the fix as a reusable GitLab CI template so every project we ship benefits from it, not just kronos.

**Architecture:** Create a `tds/ci-templates` repo on the self-hosted GitLab. It exports one job, `.deploy_ssh`, that wraps every deploy in a "detach + poll" pattern: the runner kicks off `nohup` on the remote host then polls a log file with short SSH calls until a sentinel appears. SSH disconnects mid-deploy no longer break the job — the runner just reconnects on the next poll. Layered on top: SSH keepalive + connect-timeout flags as the cheap first line of defense. Migrate kronos as the reference consumer; document for the next project.

**Tech Stack:** GitLab CE 17.x (self-hosted at `192.168.2.30`), Alpine-based CI runner, OpenSSH client, plain POSIX shell. No new dependencies.

**Concrete data driving this plan:**

23 main-branch deploys observed since 2026-04-15. 3 deploy jobs marked `failed`: `#30` (27s), `#38` (35s), `#74` (39s) — 13% false-failure rate. Each one died at the same shape of phase: right after `Both X containers healthy after 6s`, before any later step (smoke test, prune, cleanup, completion banner) ran. Container rollout had already succeeded in every case; only the wrapper SSH session died. Tier 1 (keepalives) helps with idle drops but these are active disconnects mid-script, so Tier 2 (detach + poll) is the only thing that fully eliminates the false-failure class.

---

## Task 0: Confirm prerequisites

**Files:** none.

**Step 1: Confirm GitLab token + access**

```bash
export GITLAB_TOKEN=$(cat ~/.config/gitlab/token)
curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "https://192.168.2.30/api/v4/user" \
  | python -c "import json,sys; u=json.load(sys.stdin); print('user:', u['username'], 'admin:', u.get('is_admin'))"
```
Expected: `user: Sasha admin: True`

**Step 2: Confirm the `tds` group exists**

```bash
curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "https://192.168.2.30/api/v4/groups/tds" \
  | python -c "import json,sys; g=json.load(sys.stdin); print('group:', g.get('full_path'), 'id:', g.get('id'))"
```
Expected: `group: tds id: <some int>`. Note the id — referenced in Task 1.

**Step 3: Confirm there is no `tds/ci-templates` already**

```bash
curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "https://192.168.2.30/api/v4/projects/tds%2Fci-templates" | head -c 100
```
Expected: `{"message":"404 Project Not Found"}`. If it exists, skip Task 1 step 1 and pull it locally instead.

---

## Task 1: Create `tds/ci-templates` repo

**Files:**
- Local clone path: `D:/Projects/ci-templates/`
- Create on GitLab: `https://192.168.2.30/tds/ci-templates`

**Step 1: Create the GitLab project via API**

Replace `<TDS_GROUP_ID>` with the id from Task 0 step 2.

```bash
curl -sk -X POST -H "PRIVATE-TOKEN: $GITLAB_TOKEN" -H "Content-Type: application/json" \
  "https://192.168.2.30/api/v4/projects" \
  -d '{
    "name": "ci-templates",
    "path": "ci-templates",
    "namespace_id": <TDS_GROUP_ID>,
    "description": "Reusable GitLab CI templates for tds projects (SSH deploy, etc.)",
    "visibility": "internal",
    "initialize_with_readme": true,
    "default_branch": "main"
  }' | python -c "import json,sys; r=json.load(sys.stdin); print('created:', r.get('web_url') or r)"
```
Expected: `created: https://192.168.2.30/tds/ci-templates`.

**Step 2: Allow other projects' job tokens to clone this repo**

Job tokens (`$CI_JOB_TOKEN`) need explicit allow-list access since GitLab 15. Open
[https://192.168.2.30/tds/ci-templates/-/settings/ci_cd](https://192.168.2.30/tds/ci-templates/-/settings/ci_cd),
expand **Job token permissions**, and **disable** the "Limit access to this project" toggle (or add `tds/kronos` to the allow-list). Without this, `git clone` from kronos's runner will fail with 401.

**Step 3: Clone locally**

```bash
mkdir -p D:/Projects/ci-templates
git clone git@192.168.2.30:tds/ci-templates.git D:/Projects/ci-templates
cd D:/Projects/ci-templates
git remote -v
```
Expected: `origin git@192.168.2.30:tds/ci-templates.git (fetch)` and `(push)`.

(Note: kronos uses `gitlab` as remote name per project convention. Different repo, different convention — `origin` is fine here since this repo only has one remote.)

**Step 4: Commit**

Already initialized with README. No commit needed yet.

---

## Task 2: Add the SSH-detach-poll script

**Files:**
- Create: `D:/Projects/ci-templates/scripts/ssh-detach-poll.sh`

**Step 1: Write the script**

```bash
#!/bin/sh
# ssh-detach-poll.sh — run a remote command via SSH using detach + poll so a
# transient SSH disconnect doesn't fail the CI job when the underlying deploy
# actually completed.
#
# Usage:
#   ssh-detach-poll.sh <ssh_target> <remote_cmd>
#
# Required env:
#   SSH_KEY        path to private key file
#   SSH_OPTS       extra SSH options (set by the calling CI template)
#   SHA            short identifier baked into log/pid filenames (e.g. CI_COMMIT_SHORT_SHA)
#
# Optional env:
#   MAX_WAIT       cap on total wait in seconds (default 1800 = 30 min)
#   POLL_INTERVAL  seconds between polls (default 15)

set -eu

SSH_TARGET="${1:?ssh target required}"
REMOTE_CMD="${2:?remote command required}"
MAX_WAIT="${MAX_WAIT:-1800}"
POLL_INTERVAL="${POLL_INTERVAL:-15}"

LOG="/tmp/deploy-${SHA}.log"
PID_FILE="/tmp/deploy-${SHA}.pid"
DONE_SENTINEL="DEPLOY_DONE_OK"
FAIL_SENTINEL="DEPLOY_FAILED"

ssh_remote() {
  ssh -i "$SSH_KEY" $SSH_OPTS "$SSH_TARGET" "$@"
}

echo "[ssh-deploy] launching detached deploy on $SSH_TARGET (SHA=$SHA, log=$LOG)"

# Ship the wrapped command via stdin so the runner doesn't have to triple-quote
# everything. The wrapper appends a sentinel line for poll() to look for.
ssh_remote "cat > /tmp/deploy-${SHA}.sh && chmod +x /tmp/deploy-${SHA}.sh" <<EOF
#!/bin/sh
set -o pipefail 2>/dev/null || true
( $REMOTE_CMD ) 2>&1
rc=\$?
if [ \$rc -eq 0 ]; then
  echo "$DONE_SENTINEL"
else
  echo "$FAIL_SENTINEL rc=\$rc"
fi
EOF

# nohup + setsid so the deploy keeps running if every SSH session dies.
ssh_remote "rm -f $LOG $PID_FILE; nohup setsid sh /tmp/deploy-${SHA}.sh > $LOG 2>&1 < /dev/null & echo \$! > $PID_FILE; cat $PID_FILE"

LAST_BYTES=0
ELAPSED=0
while [ $ELAPSED -lt $MAX_WAIT ]; do
  # Single short SSH call: stream new bytes since LAST_BYTES, then a META block
  # describing current state. Tolerate poll-time SSH failures by retrying.
  STATE=$(ssh_remote "
    if [ -f $LOG ]; then
      CURRENT=\$(wc -c < $LOG | tr -d ' ')
      tail -c +\$((${LAST_BYTES} + 1)) $LOG
      echo '<<<META'
      echo \"BYTES=\$CURRENT\"
      if grep -q '^${DONE_SENTINEL}\$' $LOG; then echo 'STATUS=done'
      elif grep -q '^${FAIL_SENTINEL}' $LOG; then echo 'STATUS=failed'
      elif [ -f $PID_FILE ] && kill -0 \$(cat $PID_FILE) 2>/dev/null; then echo 'STATUS=running'
      else echo 'STATUS=died'
      fi
    else
      echo '<<<META'
      echo 'STATUS=missing'
    fi
  " 2>&1) || {
    echo "[ssh-deploy] poll SSH failed at ${ELAPSED}s, retrying after ${POLL_INTERVAL}s"
    sleep "$POLL_INTERVAL"
    ELAPSED=$((ELAPSED + POLL_INTERVAL))
    continue
  }

  # Strip META block for the streamed log section
  echo "$STATE" | sed '/^<<<META$/,$d'

  STATUS=$(echo "$STATE" | grep -E '^STATUS=' | tail -1 | cut -d= -f2)
  BYTES=$(echo "$STATE" | grep -E '^BYTES=' | tail -1 | cut -d= -f2)
  if [ -n "${BYTES:-}" ] && [ "$BYTES" -gt "$LAST_BYTES" ] 2>/dev/null; then
    LAST_BYTES=$BYTES
  fi

  case "$STATUS" in
    done)
      echo "[ssh-deploy] deploy completed successfully after ~${ELAPSED}s"
      exit 0
      ;;
    failed)
      echo "[ssh-deploy] deploy reported failure (see remote log above)"
      exit 1
      ;;
    died)
      echo "[ssh-deploy] deploy process disappeared without a sentinel — treating as failure"
      exit 1
      ;;
    missing)
      echo "[ssh-deploy] log file missing on remote — launch may have failed"
      exit 1
      ;;
    running|"")
      sleep "$POLL_INTERVAL"
      ELAPSED=$((ELAPSED + POLL_INTERVAL))
      ;;
    *)
      echo "[ssh-deploy] unknown poll status: $STATUS"
      exit 1
      ;;
  esac
done

echo "[ssh-deploy] timeout after ${MAX_WAIT}s — deploy may still be running on host"
exit 1
```

Save to `D:/Projects/ci-templates/scripts/ssh-detach-poll.sh`.

**Step 2: Make sure it's executable**

```bash
cd D:/Projects/ci-templates
git update-index --chmod=+x scripts/ssh-detach-poll.sh
ls -l scripts/ssh-detach-poll.sh
```
Expected: starts with `-rwxr-xr-x` (after the next add+commit). On Windows, `git update-index --chmod=+x` flips the executable bit in git's tree even when the working file isn't.

**Step 3: Sanity-check the script with `sh -n`**

```bash
sh -n D:/Projects/ci-templates/scripts/ssh-detach-poll.sh && echo "syntax OK"
```
Expected: `syntax OK`.

**Step 4: Commit**

```bash
cd D:/Projects/ci-templates
git add scripts/ssh-detach-poll.sh
git commit -m "feat(scripts): add ssh-detach-poll wrapper for deploy jobs"
```

---

## Task 3: Add the `.deploy_ssh` template

**Files:**
- Create: `D:/Projects/ci-templates/deploy/ssh-deploy.yml`
- Create: `D:/Projects/ci-templates/README.md` (overwrite the autogenerated one)

**Step 1: Write the template**

```yaml
# deploy/ssh-deploy.yml
#
# Reusable deploy job that runs a remote command via SSH using detach + poll.
# Solves the false-"failed" pipelines that come from SSH disconnects mid-deploy.
#
# Consumers extend `.deploy_ssh` and pass DEPLOY_USER, DEPLOY_HOST,
# DEPLOY_REMOTE_CMD as job-level variables, plus a `DEPLOY_SSH_KEY`
# CI/CD file variable holding the private key.

.deploy_ssh:
  image: alpine:latest
  variables:
    # Tier 1: SSH defaults that survive idle drops and quick connect glitches.
    SSH_OPTS: "-o StrictHostKeyChecking=no -o ServerAliveInterval=30 -o ServerAliveCountMax=20 -o ConnectTimeout=30 -o BatchMode=yes"
    # Used by ssh-detach-poll.sh — overridable per consumer if a deploy is
    # known to take longer than 30 min.
    MAX_WAIT: "1800"
    POLL_INTERVAL: "15"
  before_script:
    - apk add --no-cache openssh-client git
    - sed -i 's/\r$//' "$DEPLOY_SSH_KEY"
    - chmod 600 "$DEPLOY_SSH_KEY"
    - mkdir -p ~/.ssh && chmod 700 ~/.ssh
    # Pull our own scripts/ at the same ref the consumer included us at.
    # CI_JOB_TOKEN lets us clone tds/* repos that have job-token access enabled.
    - git clone --depth 1 --branch "${CI_TEMPLATES_REF:-v1}" "https://gitlab-ci-token:${CI_JOB_TOKEN}@${CI_SERVER_HOST}/tds/ci-templates.git" /tmp/ci-templates
    - cp /tmp/ci-templates/scripts/ssh-detach-poll.sh /tmp/ssh-detach-poll.sh
    - chmod +x /tmp/ssh-detach-poll.sh
  script:
    - export SSH_KEY="$DEPLOY_SSH_KEY"
    - export SHA="${CI_COMMIT_SHORT_SHA:-manual-$(date +%s)}"
    - /tmp/ssh-detach-poll.sh "$DEPLOY_USER@$DEPLOY_HOST" "$DEPLOY_REMOTE_CMD"
```

Save to `D:/Projects/ci-templates/deploy/ssh-deploy.yml`.

**Step 2: Write the README**

```markdown
# tds/ci-templates

Reusable GitLab CI templates shared across tds projects.

## deploy/ssh-deploy.yml — `.deploy_ssh`

Wraps a remote shell command in detach + poll so transient SSH disconnects don't false-fail the pipeline.

### Required CI/CD variables (per consuming project)

| Variable | Type | Description |
|---|---|---|
| `DEPLOY_SSH_KEY` | File | Private SSH key with access to the deploy host |
| `DEPLOY_USER` | Variable | SSH user on the deploy host (e.g. `bni`) |
| `DEPLOY_HOST` | Variable | Hostname or IP of the deploy host |
| `DEPLOY_REMOTE_CMD` | Variable | Shell command to run on the host (typically `cd ~/app && git pull && ./scripts/deploy.sh $CI_COMMIT_SHORT_SHA`) |

### Consumer example

```yaml
include:
  - project: tds/ci-templates
    ref: v1
    file: deploy/ssh-deploy.yml

deploy:
  extends: .deploy_ssh
  stage: deploy
  variables:
    DEPLOY_USER: bni
    DEPLOY_HOST: 192.168.2.25
    DEPLOY_REMOTE_CMD: "cd ~/bni-tlr && git pull gitlab main && ./scripts/deploy-zero-downtime.sh $CI_COMMIT_SHORT_SHA"
  rules:
    - if: $CI_COMMIT_BRANCH == "main"
```

### Tuning

Override `MAX_WAIT` (seconds, default `1800`) or `POLL_INTERVAL` (seconds, default `15`) on the consuming job.

### Versioning

Pin `ref:` to a tag (`v1.0.0`), not `main`. Templates evolve and `main` is allowed to break.
```

Save to `D:/Projects/ci-templates/README.md` (overwrite).

**Step 3: Sanity-check YAML syntax**

```bash
python -c "import yaml; yaml.safe_load(open('D:/Projects/ci-templates/deploy/ssh-deploy.yml')); print('YAML OK')"
```
Expected: `YAML OK`. (Requires `pip install pyyaml` if not already installed.)

**Step 4: Commit**

```bash
cd D:/Projects/ci-templates
git add deploy/ssh-deploy.yml README.md
git commit -m "feat(deploy): add .deploy_ssh template (Tier 1 keepalives + Tier 2 detach/poll)"
git push origin main
```

---

## Task 4: Tag `v1` and push

**Files:** tag-only.

**Step 1: Tag**

```bash
cd D:/Projects/ci-templates
git tag -a v1.0.0 -m "v1.0.0 — initial .deploy_ssh template (detach+poll, SSH keepalives)"
git tag -a v1 -m "v1 floating — tracks latest 1.x"
git push origin v1.0.0 v1
```
Expected: both tags pushed.

**Step 2: Confirm both tags exist on GitLab**

```bash
curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "https://192.168.2.30/api/v4/projects/tds%2Fci-templates/repository/tags" \
  | python -c "import json,sys; print([t['name'] for t in json.load(sys.stdin)])"
```
Expected: `['v1.0.0', 'v1']` (order may vary).

---

## Task 5: Migrate kronos to use the template

**Files:**
- Modify: `d:/Projects/GoGreen/.gitlab-ci.yml`

**Step 1: Read the current deploy job**

```bash
grep -n "^deploy:\|deploy-zero-downtime\|DEPLOY_SSH_KEY" d:/Projects/GoGreen/.gitlab-ci.yml | head
```

Note the current deploy job's stage, image, before_script, script, and rules — we're replacing the body but keeping the stage + rules.

**Step 2: Branch off main**

```bash
cd d:/Projects/GoGreen
git fetch gitlab main
git checkout -b chore/use-shared-ssh-deploy gitlab/main
```

**Step 3: Edit the deploy job**

Replace the entire `deploy:` job in `.gitlab-ci.yml` with:

```yaml
include:
  - project: tds/ci-templates
    ref: v1
    file: deploy/ssh-deploy.yml

deploy:
  extends: .deploy_ssh
  stage: deploy
  needs:
    - build
  variables:
    DEPLOY_USER: bni
    DEPLOY_HOST: 192.168.2.25
    DEPLOY_REMOTE_CMD: "cd ~/bni-tlr && git pull gitlab main && CI_REGISTRY=$CI_REGISTRY CI_REGISTRY_USER=$CI_REGISTRY_USER CI_REGISTRY_PASSWORD=$CI_REGISTRY_PASSWORD CI_REGISTRY_IMAGE=$CI_REGISTRY_IMAGE ./scripts/deploy-zero-downtime.sh $CI_COMMIT_SHORT_SHA"
  rules:
    - if: $CI_COMMIT_BRANCH == "main"
```

(Keep any `include:` lines that already exist for other templates — merge into a single `include:` list.)

**Step 4: Validate the merged CI config**

Use GitLab's CI lint API:

```bash
cd d:/Projects/GoGreen
export GITLAB_TOKEN=$(cat ~/.config/gitlab/token)
curl -sk -X POST -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  -H "Content-Type: application/json" \
  "https://192.168.2.30/api/v4/projects/1/ci/lint" \
  --data "$(python -c "import json; print(json.dumps({'content': open('.gitlab-ci.yml').read()}))")" \
  | python -c "import json,sys; r=json.load(sys.stdin); print('valid:', r.get('valid'), 'errors:', r.get('errors'))"
```
Expected: `valid: True errors: []`.

**Step 5: Pre-commit checks**

```bash
cd d:/Projects/GoGreen
node --test tests/unit/*.test.mjs 2>&1 | tail -5
```
Expected: `pass: 184` (or current count), `fail: 0`. (Lint/typecheck unaffected — config-only change.)

**Step 6: Commit + push**

```bash
cd d:/Projects/GoGreen
git add .gitlab-ci.yml
git commit -m "ci(deploy): use shared tds/ci-templates .deploy_ssh template

Replaces the inline ssh-into-prod step with the detach+poll template.
Stops the false-failed pipelines we hit on #30, #38, #74 (deploy work
finished, SSH session died mid-script, exit 255 surfaced as failed).

Template lives at tds/ci-templates@v1, deploy/ssh-deploy.yml.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
git push -u gitlab chore/use-shared-ssh-deploy
```

**Step 7: Open MR + wait for green pipeline**

```bash
curl -sk -X POST -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  -H "Content-Type: application/json" \
  "https://192.168.2.30/api/v4/projects/1/merge_requests" \
  -d '{"source_branch":"chore/use-shared-ssh-deploy","target_branch":"main","title":"ci(deploy): use shared tds/ci-templates .deploy_ssh template"}' \
  | python -c "import json,sys; r=json.load(sys.stdin); print('MR:', r.get('web_url'))"
```

Wait for the MR pipeline to go green, then auto-merge using the same pattern as MRs #25/#26/#27.

---

## Task 6: Validate against the next deploy on main

**Files:** none.

**Step 1: After the merge, watch the first main pipeline use the new template**

```bash
export GITLAB_TOKEN=$(cat ~/.config/gitlab/token)
curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "https://192.168.2.30/api/v4/projects/1/pipelines?ref=main&per_page=1" \
  | python -c "import json,sys; p=json.load(sys.stdin)[0]; print(f'pipeline #{p[\"id\"]}  status={p[\"status\"]}  sha={p[\"sha\"][:8]}')"
```

**Step 2: When it finishes, fetch the deploy job log and confirm structure**

```bash
PIPELINE=<id-from-step-1>
JOB=$(curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "https://192.168.2.30/api/v4/projects/1/pipelines/$PIPELINE/jobs" \
  | python -c "import json,sys
for j in json.load(sys.stdin):
  if j['name']=='deploy': print(j['id']); break")

curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "https://192.168.2.30/api/v4/projects/1/jobs/$JOB/trace" | grep -E "ssh-deploy|DEPLOY_DONE_OK|Zero-downtime deploy complete"
```

Expected lines (in order):
- `[ssh-deploy] launching detached deploy on bni@192.168.2.25 (SHA=...)`
- `[2026-... ] [INFO] Zero-downtime deploy complete!` (streamed in via the poll)
- `DEPLOY_DONE_OK`
- `[ssh-deploy] deploy completed successfully after ~Ns`

**Step 3: Sample 10 main-branch deploys post-rollout**

After the next ~10 merges to main, run:

```bash
curl -sk -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "https://192.168.2.30/api/v4/projects/1/pipelines?ref=main&per_page=10" \
  | python -c "
import json,sys,subprocess
ps = json.load(sys.stdin)
for p in ps:
    jobs = json.loads(subprocess.check_output(['curl','-sk','-H',f'PRIVATE-TOKEN:{__import__(\"os\").environ[\"GITLAB_TOKEN\"]}',f'https://192.168.2.30/api/v4/projects/1/pipelines/{p[\"id\"]}/jobs']))
    for j in jobs:
        if j['name']=='deploy':
            print(f'pipeline {p[\"id\"]:>3}  deploy: {j[\"status\"]:>8}')
            break
"
```

Acceptance: 0 of 10 deploy jobs marked `failed`. If any fail, fetch the trace and decide whether it's a real deploy failure or a residual edge case in the script.

---

## Task 7: Document for future projects

**Files:**
- Modify: `d:/Projects/GoGreen/CLAUDE.md` (or wherever the deploy convention is captured)

**Step 1: Add a one-liner pointing future deploy work at the template**

Append to the deploy/ops section of `CLAUDE.md`:

```markdown
**Deploy CI template:** Every project that deploys via SSH from CI uses the shared `tds/ci-templates@v1` `.deploy_ssh` template. See [tds/ci-templates README](https://192.168.2.30/tds/ci-templates) for the variables it needs. Don't re-invent the SSH wrapper per project — extend the template.
```

**Step 2: Save a memory entry**

Save a `reference` memory pointing future sessions at the template:

```
- [ci-templates](reference_ci_templates.md) — tds/ci-templates@v1 .deploy_ssh for all SSH deploys
```

with body:
```
GitLab CE has a tds/ci-templates repo (id from `curl /api/v4/projects/tds%2Fci-templates`). Exports .deploy_ssh from deploy/ssh-deploy.yml. Wraps remote command in nohup + poll so SSH disconnects mid-deploy don't false-fail. Required CI vars per consumer: DEPLOY_SSH_KEY (file), DEPLOY_USER, DEPLOY_HOST, DEPLOY_REMOTE_CMD. Pin `ref: v1.0.0` (or `v1` floating).
```

**Step 3: Commit**

```bash
cd d:/Projects/GoGreen
git add CLAUDE.md
git commit -m "docs: point future deploy work at shared ci-templates"
git push gitlab main  # or PR-and-merge per usual flow
```

---

## Risks + rollback

- **CI_JOB_TOKEN clone fails 401**: forgot Task 1 step 2. Fix by toggling job-token allow-list in the templates project's CI/CD settings.
- **Tag confusion**: a consumer pinned to `v1` (floating) gets surprised by a breaking change. Mitigation: only update floating `v1` for backward-compatible changes; create `v2` for breaking ones.
- **Rollback from kronos perspective**: revert the `.gitlab-ci.yml` change on a hotfix branch. The old inline `deploy:` job still works; deleting the include + restoring the old script restores the old behavior.
- **Long deploys**: if any project's deploy ever exceeds `MAX_WAIT=1800s`, the poll loop times out even if the deploy is still healthy. Bump `MAX_WAIT` per consumer when needed.

## Out of scope

- Kubernetes / pull-based deploys (Argo, Flux). Different tool, not what we run.
- Adding a self-hosted runner on prod. Decided against in brainstorming — runner already exists and we don't want CI workloads sharing prod resources.
- Reworking `scripts/deploy-zero-downtime.sh` itself (e.g., the ppt-service skip bug from memory). Separate problem; this plan only changes how the script is launched, not what it does.
