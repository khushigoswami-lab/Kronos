# Task pack 12: row 22 rescue: the dev compose file's PPT free-space reserve accepts an override, with a test CI really runs

For: Khushi. Written by the Kronos review session (Opus). Risk: Low (one line in the local-development compose file
plus a text-only test; staging and production behaviour do not change). Merge: the next window after review.

Target: see 00-INDEX.md

**When to take it:** depends on nothing. Take it in the order `00-INDEX.md` gives, or as a filler whenever one of your
SEC-1 MRs is up and waiting for our review. If we post CHANGES NEEDED on another MR of yours, fix that first.

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see in the
code, follow **"If you get stuck"** at the end; don't guess.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup and base check | §2 |
| 2 | Cherry-pick `e74b4f1d` (commit 1) | §4a |
| 3 | Replace its docker-CLI test with the docker-free test | §4b, §5 |
| 4 | Red receipt, then green receipt | §6a, §6b |
| 5 | lint, tsc; commit 2, push, MR with the card | §6c, §7, §8 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json`.
  If you ever need to install, it is `npm ci`, never `npm install`.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules`. Verify the main
  checkout has the pinned dependencies installed. Inside the new worktree, create the dependency link with
  `node -e "require('node:fs').symlinkSync(require('node:path').resolve('../../node_modules'),'node_modules','junction')"`.
  If dependencies are absent, report BLOCKED; do not install separately. Remove the worktree after the MR merges (§7).
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- No SQL, no seed script and no data change against staging or production. No production logins. This pack needs no
  database and no Docker at all.
- Don't run the whole unit suite locally (host capacity rule). The MR pipeline's `unit-tests` job runs it.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts.

## 1. Why
Commit `e74b4f1d` ("fix(ppt): make minimum disk reserve configurable") was left in an old worktree and never reached
`next`. It changes one environment line of the `ppt-service` service in both compose files:

```
- PPT_JOB_MIN_FREE_BYTES=16106127360
+ PPT_JOB_MIN_FREE_BYTES=${PPT_JOB_MIN_FREE_BYTES:-16106127360}
```

- `docker-compose.prod.yml` on `next` already has the new form (it landed through `409dc27a`, "lower staging disk
  reserve to 8 GiB"). That half of the cherry-pick becomes a no-op.
- `docker-compose.yml` on `next` still hard-codes `16106127360` (15 GiB) at line 121. So on a developer machine the
  reserve can't be lowered without editing the file. That one line is the real change this pack lands.
- The deploy jobs in `.gitlab-ci.yml` already pass `PPT_JOB_MIN_FREE_BYTES=8589934592` explicitly (lines 429 and
  489), so staging and production behave exactly as before.

The commit also added `scripts/tests/test-ppt-job-min-free-bytes-compose.mjs`. We don't keep it, for three reasons:
1. It runs `docker compose config`, and the CI `unit-tests` image (`node:24-alpine`) has no docker CLI.
2. It lives under `scripts/tests/`, and nothing collects it: `npm run test:node` only collects `tests/unit/**/*.test.mjs`.
3. It renders `docker-compose.yml` and `docker-compose.prod.yml` combined, and the prod file wins. So it passes even
   **without** the fix: it can't catch the one line this pack changes.

So commit 2 replaces it with a docker-free text test under `tests/unit/`, which `npm run test:node` collects and the
CI `unit-tests` job runs (`.gitlab-ci.yml` line 96). The precedent is `tests/unit/profile-otp-compose-config.test.mjs`,
which reads `docker-compose.yml` as text the same way.

## 2. Branch
From the main checkout:
```bash
git fetch gitlab
git rev-parse gitlab/next   # must equal b50071e3a2ba1cea72fbfc8c880f26912d05c0a1; record this output in card line 1
git worktree add -b fix/ppt-min-free-bytes-compose .worktrees/ppt-min-free-bytes-compose gitlab/next
cd .worktrees/ppt-min-free-bytes-compose
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
```
- We wrote and checked this pack against `gitlab/next` = `b50071e3`. Immediately after fetching, run
  `git rev-parse gitlab/next`. It must equal `b50071e3a2ba1cea72fbfc8c880f26912d05c0a1`. Otherwise stop under the
  base-moved procedure ("If you get stuck"). Record this output in card line 1 before creating the worktree.
- Run every later command inside that worktree, in git-bash.
- Dependencies: verify the main checkout has the pinned dependencies installed. Inside the new worktree, create the
  dependency link with
  `node -e "require('node:fs').symlinkSync(require('node:path').resolve('../../node_modules'),'node_modules','junction')"`.
  If dependencies are absent, report BLOCKED; do not install separately (and don't run `npm install`).

## 3. Files you may change (net result: only these 2)
| # | File | New/edit | What |
|---|---|---|---|
| 1 | `docker-compose.yml` | edit (by the cherry-pick) | Line 121, `ppt-service` environment: the override form (§4a). |
| 2 | `tests/unit/ppt-job-min-free-bytes-compose.test.mjs` | new | The docker-free test (§5). |

The cherry-pick (commit 1) also adds `scripts/tests/test-ppt-job-min-free-bytes-compose.mjs`; commit 2 deletes it
again, so it is **not** in the net diff. Don't touch `docker-compose.prod.yml`, `docker-compose.traefik.yml`,
`.env.example`, `.gitlab-ci.yml`, `package.json`, `scripts/tests/run-node-unit-tests.mjs` or anything else.

## 4. The exact change

### 4a. Commit 1: the cherry-pick
```bash
git cherry-pick -x e74b4f1d3a1c84c3e052e22aa5cfd6b1307af074
git show --stat HEAD
git log -1 --format=%B HEAD | grep -Fx '(cherry picked from commit e74b4f1d3a1c84c3e052e22aa5cfd6b1307af074)'
```
- We tested this on `b50071e3`: it applies **clean** (git says "Auto-merging docker-compose.prod.yml" and
  "Auto-merging docker-compose.yml"; that is not a conflict).
- `git show --stat HEAD` must list exactly 2 files: `docker-compose.yml` (1 line changed) and
  `scripts/tests/test-ppt-job-min-free-bytes-compose.mjs` (new). `docker-compose.prod.yml` is not listed (its change is
  already on next).
- The last command prints `(cherry picked from commit e74b4f1d3a1c84c3e052e22aa5cfd6b1307af074)` (the exact-match
  grep finds that line and exits 0).
- `grep -n "PPT_JOB_MIN_FREE_BYTES" docker-compose.yml` now prints
  `121:      - PPT_JOB_MIN_FREE_BYTES=${PPT_JOB_MIN_FREE_BYTES:-16106127360}`.

### 4b. Commit 2 (staged now, committed in §7): swap the test
```bash
git rm scripts/tests/test-ppt-job-min-free-bytes-compose.mjs
```
Then create `tests/unit/ppt-job-min-free-bytes-compose.test.mjs` with the content of §5, exactly, and
`git add tests/unit/ppt-job-min-free-bytes-compose.test.mjs`.

## 5. The exact test: `tests/unit/ppt-job-min-free-bytes-compose.test.mjs`
Copy this file exactly. It uses only Node built-ins (no new dependency; don't use `js-yaml`, it is only a transitive
package here).

```js
import { readFileSync, readdirSync } from "node:fs";
import { strict as assert } from "node:assert";
import test from "node:test";

// Docker-free guard for e74b4f1d: the ppt-service free-space reserve keeps its
// 15 GiB default and can be overridden by the deployment environment.
const ROOT = new URL("../../", import.meta.url);
const EXPECTED = ["${PPT_JOB_MIN_FREE_BYTES:-16106127360}"];

function read(name) {
  return readFileSync(new URL(name, ROOT), "utf8");
}

function pptServiceReserveValues(compose) {
  const lines = compose.split(/\r?\n/);
  const start = lines.findIndex((line) => /^  ppt-service:\s*$/.test(line));
  assert.notEqual(start, -1, "ppt-service block not found");
  const values = [];
  for (const line of lines.slice(start + 1)) {
    if (/^ {0,2}[A-Za-z0-9_-]+:/.test(line)) break; // next service or top-level key
    const match = line.match(/^\s*-\s*PPT_JOB_MIN_FREE_BYTES=(.*)$/);
    if (match) values.push(match[1].trim());
  }
  return values;
}

for (const file of ["docker-compose.yml", "docker-compose.prod.yml"]) {
  test(`PPT-MIN-FREE ${file}: ppt-service reserve has the default and accepts an override`, () => {
    assert.deepEqual(pptServiceReserveValues(read(file)), EXPECTED);
  });
}

test("PPT-MIN-FREE no compose file hard-codes the reserve", () => {
  const files = readdirSync(ROOT).filter((name) => /^docker-compose.*\.ya?ml$/.test(name));
  assert.ok(files.includes("docker-compose.yml"), "compose files not found");
  for (const name of files) {
    assert.equal(
      /^\s*-\s*PPT_JOB_MIN_FREE_BYTES=\d+\s*$/m.test(read(name)),
      false,
      `${name} hard-codes PPT_JOB_MIN_FREE_BYTES`,
    );
  }
});
```

What it checks (3 tests, all named `PPT-MIN-FREE ...`):
1. In `docker-compose.yml`, the `ppt-service` block has exactly one `PPT_JOB_MIN_FREE_BYTES` line, and its value is
   exactly `${PPT_JOB_MIN_FREE_BYTES:-16106127360}`.
2. The same for `docker-compose.prod.yml`.
3. No `docker-compose*.yml` file in the repo root has a hard-coded number for it.

`EXPECTED` is a normal double-quoted string, not a template literal: the `${...}` is the literal compose text. Leave it
that way.

## 6. Commands

### 6a. Red receipt (the test must catch the missing fix)
With commit 1 done and §4b staged (not committed), put next's old `docker-compose.yml` back for a moment.
`HEAD~1` is your branch point, because commit 1 is the only commit on the branch so far:
```bash
git rev-parse HEAD~1        # must equal your "Branched from" SHA
git checkout HEAD~1 -- docker-compose.yml
node --test tests/unit/ppt-job-min-free-bytes-compose.test.mjs; echo "exit=$?"
```
Expected (we ran exactly this on Node 24.12): `tests 3`, `pass 1`, `fail 2`, `exit=1`.
- Failing: `PPT-MIN-FREE docker-compose.yml: ...` and `PPT-MIN-FREE no compose file hard-codes the reserve`.
- Passing: `PPT-MIN-FREE docker-compose.prod.yml: ...` (prod already has the fix on next).

Copy the whole output. Then restore the fixed file:
```bash
git checkout HEAD -- docker-compose.yml
grep -n "PPT_JOB_MIN_FREE_BYTES" docker-compose.yml   # the ${...:-16106127360} form again
```

### 6b. Green receipt
```bash
node --test tests/unit/ppt-job-min-free-bytes-compose.test.mjs; echo "exit=$?"
git status --short
```
- Expected: `tests 3`, `pass 3`, `fail 0`, `exit=0`. Copy the output.
- `git status --short` shows exactly two lines: `D  scripts/tests/test-ppt-job-min-free-bytes-compose.mjs` and
  `A  tests/unit/ppt-job-min-free-bytes-compose.test.mjs`. Nothing else (in particular, no ` M docker-compose.yml`).

### 6c. Gate (each must exit 0)
```bash
npm run lint; echo "lint exit=$?"
npx tsc --noEmit; echo "tsc exit=$?"
```
Paste both outputs and exit codes. Successful gates may produce no diagnostic final line.

`npm run build` is not needed here: no app source changes, and the MR pipeline builds anyway. Don't run
`npm run test:node` locally (it runs every Node unit file; the CI `unit-tests` job does that).

## 7. Commit, push, MR
- Commit 2: `git commit -m "test(ppt): docker-free guard for the PPT_JOB_MIN_FREE_BYTES compose default (row 22)"`.
- Check: `git log --oneline gitlab/next..HEAD` shows exactly 2 commits (the cherry-pick, then commit 2).
- `git push gitlab fix/ppt-min-free-bytes-compose`.
- Open an MR to `next` titled `fix(ppt): make minimum disk reserve configurable in the dev compose file (row 22 rescue)`.
  Description: the acceptance card (§8), then the merge-rules checklist (§8b), then this block, copied as is:
  ```
  Notes for reviewers
  - Net change: docker-compose.yml line 121 + tests/unit/ppt-job-min-free-bytes-compose.test.mjs. The cherry-picked
    docker-CLI test (scripts/tests/test-ppt-job-min-free-bytes-compose.mjs) is removed in commit 2: CI has no docker
    CLI, nothing collected it, and its combined render passed even without the fix.
  - The new test is text-based. It proves the compose text, not compose interpolation itself.
  - Staging and production are unchanged: the deploy jobs pass PPT_JOB_MIN_FREE_BYTES=8589934592 explicitly, and
    docker-compose.prod.yml already had this form.
  ```
- With glab, if you use it: `glab mr create --source-branch fix/ppt-min-free-bytes-compose --target-branch next --title "<the MR title>" --draft`,
  then `glab mr update <MR id> --ready --label status::ready-to-merge` once every card line you own is complete.
- After the MR is merged (not before): from the main checkout,
  `git worktree remove .worktrees/ppt-min-free-bytes-compose` and `git branch -D fix/ppt-min-free-bytes-compose`.

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA**;
2. the acceptance card (§8) is in the MR description with every line you own filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR;
4. the merge-rules checklist (§8b) is in the MR description with your lines ticked.

You don't need to ask anyone for a review or an approval. Our review job picks the MR up, runs the independent review
on your exact head SHA, and merges it into `next` in the next window. If we need changes, we post them as MR comments
tied to a card line; fix them and push. A new push means we review the new head again. **Do not merge, do not set
auto-merge, do not rebase after review starts.**

## 8. Acceptance card (copy into the MR description and fill in every line)
```
PACK 12 (row 22 rescue: compose free-space reserve) acceptance card
Branched from (gitlab/next SHA): ________
Head SHA: ________   Pipeline: #____ success on this head: yes/no
[ ] 1. Base check (pack §2): `git rev-parse gitlab/next` run immediately after the fetch printed
       b50071e3a2ba1cea72fbfc8c880f26912d05c0a1 (paste the command and its output, recorded before creating the worktree)
[ ] 2. `git log --oneline gitlab/next..HEAD` pasted: exactly 2 commits; and
       `git log -1 --format=%B HEAD~1 | grep -Fx '(cherry picked from commit e74b4f1d3a1c84c3e052e22aa5cfd6b1307af074)'`
       prints that line
[ ] 3. `git diff --stat gitlab/next...HEAD` pasted: exactly docker-compose.yml (1 line) and
       tests/unit/ppt-job-min-free-bytes-compose.test.mjs; no docker-compose.prod.yml, no scripts/tests/ file
[ ] 4. `git diff gitlab/next...HEAD -- docker-compose.yml` pasted: one removed line `=16106127360`, one added line
       `=${PPT_JOB_MIN_FREE_BYTES:-16106127360}`, nothing else
[ ] 5. The test file is exactly pack §5 (`git diff --no-index` against a copy of §5, or say "copied exactly")
[ ] 6. Red receipt (pack §6a): full output with docker-compose.yml from the branch point: tests 3, pass 1, fail 2, exit=1,
       the two failing names as listed in §6a
[ ] 7. Green receipt (pack §6b): full output, tests 3, pass 3, fail 0, exit=0; then `git status --short` with only the D and A lines
[ ] 8. lint, tsc (pack §6c): paste both outputs and exit codes (`lint exit=0`, `tsc exit=0`); successful gates may
       produce no diagnostic final line
[ ] 9. CI proof: from this MR's `unit-tests` job log, paste the three lines that name `PPT-MIN-FREE` (all passing) and the
       `npm run test:node` result lines (fail 0); job link: ________
[ ] 10. Files outside pack §3 changed (net): "none"; package.json / package-lock.json unchanged
[ ] 11. "Notes for reviewers" block (pack §7) is in this description
[ ] 12. (we do this) independent review on the head SHA; merge into next in the next window
```

### 8b. Merge-rules checklist (from KHUSHI-MERGE-RULES; copy it under the card)
Our review agents (not Sasha) review and merge through these gates; the lines marked "(us)" are ours, not yours. The
per-SHA approval line of the old checklist is replaced by our gate line.
```
[ ] Pipeline green on head <sha>
[ ] (us) Review by another agent posted: <link>   (no security review needed: compose default + test only)
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-11 above (red/green on my machine, PPT-MIN-FREE lines from the CI unit-tests job)
[ ] status::ready-to-merge label
[ ] Branch up to date with next (`git merge-base --is-ancestor gitlab/next HEAD` -> exit 0)
[ ] (us) Gate decision to merge <sha>
[ ] (us) Merged commit: `<sha>` · staging health confirms this next SHA before another merge
```
If next advances, remove `status::ready-to-merge`. Before review starts, rebase onto next and repeat every receipt and
gate. After review starts, report `BLOCKED: target advanced` on the MR; our review agents provide refresh instructions
and review the resulting head again.

## 9. What "done" means
All of these are true:
- the MR is open from `fix/ppt-min-free-bytes-compose` to `next`;
- its pipeline is green on the head SHA;
- card lines 1-11 are filled with pasted evidence (line 9 from the real CI job log, not from your machine), and the
  §8b lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- the net diff is only the 2 files of §3.

Anything less is **not done** and not ready to merge: the review job marks it CHANGES NEEDED.

## If you get stuck
- **A line number doesn't match:** search for the quoted text instead (`PPT_JOB_MIN_FREE_BYTES=`) and carry on. The text
  is the source of truth.
- **Base moved / cherry-pick conflict:** Base moved: return `BLOCKED: pack 12 — base moved` in the task handoff, with
  expected and actual SHAs. Cherry-pick conflict: capture the full `git status` and conflict output before running
  `git cherry-pick --abort`; return them as `BLOCKED: pack 12 — cherry-pick conflict`. Neither path requires an MR or an
  empty commit. We update the pack. Don't adapt anything or resolve a conflict by hand.
- **The red run passes (3 of 3) or the green run fails:** check `grep -n "PPT_JOB_MIN_FREE_BYTES" docker-compose.yml`
  and that the test file is exactly §5. If it still doesn't match §6a/§6b, push what you have, put `BLOCKED` at the top
  of the MR description with both full outputs, and keep diagnosing. We answer on the MR.
- **No `PPT-MIN-FREE` lines in the CI `unit-tests` log:** check the file is under `tests/unit/` and ends in `.test.mjs`
  (only those are collected). If it is, paste the job's `Running N Node unit test files.` line and the end of the log as
  BLOCKED.
- **A test outside this pack fails in the MR pipeline:** paste the job output in the MR as BLOCKED; don't edit that test.
- BLOCKED is not done and is never merged. Don't change the design (which files, the expected value, the test names)
  to make a test pass.

---

## Plan gaps found while writing (for US, not Khushi)
Checked read-only at `b50071e3` with `git show` / `git grep`; the cherry-pick and both receipts were run in a scratch
clone outside the repo (Node 24.12): clean cherry-pick, green 3/3, red 2 fail / 1 pass with exit 1.

1. **The replacement test is text-based.** It proves the compose text, not that `docker compose` interpolates it
   (the dropped docker test did that, but could not run in CI and could not fail on this change). Accept, or add a
   compose-render check to a CI job that has a docker CLI in a separate MR.
2. **Where a developer sets the override.** Default interpolation uses the shell/project `.env`; explicit `--env-file`
   can select `.env.docker`. `ppt-service` has no service-level `env_file`.
3. **Low value, low risk.** The only behavioural change is local development. If the owner prefers not to spend a
   review slot on it, this pack can be archived like pack 11 with no loss on staging or production.
4. **Index row.** The index already says "next window"; no window mismatch exists.
