# Task pack 13: row 45 rescue: one media node per countdown so the Weekly and R&T timer runs

For: Khushi. Written by the Kronos review session (Opus). Risk: Medium (the PPT output of every Weekly and R&T member
slide with a countdown or intro movie). Merge: the next window after review.

Target: see 00-INDEX.md

**When to take it:** depends on nothing. Take it in the order `00-INDEX.md` gives, or as a filler whenever one of your
SEC-1 MRs is up and waiting for our review. If we post CHANGES NEEDED on another MR of yours, fix that first.

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see in the
code, follow **"If you get stuck"** at the end; don't guess.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup and base check | §2 |
| 2 | Local Python setup; note the base `ppt-service-pytest` numbers | §5a, §5b |
| 3 | Cherry-pick `80f73cc0` | §4 |
| 4 | Local: collect 17, green 6, red 4 failed / 2 passed, restore, repeat green | §6a-§6c |
| 5 | Push, MR, CI proof from the `ppt-service-pytest` job | §7, §8 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json`, `package-lock.json`
  nor `ppt-service/requirements.txt`. If you ever need to install Node packages, it is `npm ci`, never `npm install`.
  The Python packages in §5a go into a virtual environment **outside** the repo, pinned.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` the way you do for
  your other worktrees (this pack doesn't use Node locally). Remove the worktree after the MR merges (§7).
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`. Never start a pipeline on `next` yourself.
- No SQL, no seed script and no data change against staging or production. No production logins. This pack needs no
  database and no Docker.
- Don't run the whole ppt-service test suite or the whole unit suite locally (host capacity rule). CI runs them.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts.

## 1. Why
Commit `80f73cc0` ("fix(ppt): one media node per countdown so the timer runs") was left in an old worktree and never
reached `next`.

- python-pptx writes a default `<p:video><p:cMediaNode vol="80000">` into the slide timing for every `add_movie`.
- `_merge_slide_timing` in `ppt-service/templates_weekly.py` then appends our own `<p:cMediaNode showWhenStopped="1">`
  for the **same** shape. So every Weekly and R&T countdown (and every Weekly intro movie beside it) carries two media
  nodes for one shape, and the countdown does not run in a slideshow.
- The commit makes `_merge_slide_timing` leave exactly one `p:video`/`p:audio` media node per target shape (ours with
  `showWhenStopped` wins, otherwise the latest), skip a `playFrom` action whose movie already starts, and give the same
  result when repeated. New helpers: `_media_node_target`, `_dedupe_media_nodes`, `_action_targets`,
  `_merge_into_existing_timing`. Timer geometry, ring and tenure drawing are untouched.
- It adds `ppt-service/tests/test_countdown_media_timing.py`: 17 test cases (11 functions, two parametrized). They build
  real Weekly and R&T member slides through `render_selected_member_master` and `build_full_presentation`, save them,
  reopen them and check the saved OOXML.

**Why the proof is split.** 11 of the 17 cases render a real countdown movie and need ffmpeg at `/usr/bin/ffmpeg`
(Linux). On Windows they fail with `FileNotFoundError` before reaching the code under test. So:
- **locally** you run only 6 cases (green, and red on the old code). These six cases avoid the Linux-only countdown
  renderer. The intro-only and without-timer cases still require the executable resolved by `member_intro_media.FFMPEG`;
  Windows normally uses imageio-ffmpeg's bundled executable.
- **the CI job `ppt-service-pytest`** (`python:3.12-slim` with ffmpeg) runs all 17, and its log is the proof for them.

**Not a re-introduction of a revert.** The !486 revert merged by !499 (`b50071e3`) restores `_status_ring_pt()` from 2
to 6. The clean cherry-pick adds only the timing helpers and test file (+430/-1); it preserves that function and
reintroduces none of the changes removed by !498, !497 or !499. Card line 4 checks that.

## 2. Branch
From the main checkout:
```bash
git fetch gitlab
git worktree add -b fix/countdown-one-media-node .worktrees/countdown-one-media-node gitlab/next
cd .worktrees/countdown-one-media-node
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
test "$(git rev-parse HEAD)" = b50071e3a2ba1cea72fbfc8c880f26912d05c0a1
```
- We wrote and checked this pack against `gitlab/next` = `b50071e3`. Require exit 0 before proceeding. Otherwise report
  `BLOCKED: base moved`; review agents must refresh this pack. Use the recorded branch-point SHA for subsequent log/diff
  receipts. If `next` advances, review agents resolve the up-to-date gate before review starts.
- Run every later command inside that worktree, in git-bash.
- Use this new branch name. Don't reuse the commit's old branch (`fix/day-countdown-timing-dedupe-...`), which is
  still on GitLab.

## 3. Files you may change (only these 2, both by the cherry-pick)
| # | File | New/edit | What |
|---|---|---|---|
| 1 | `ppt-service/templates_weekly.py` | edit | The media-node dedupe in `_merge_slide_timing` (+66/-1 from the commit). |
| 2 | `ppt-service/tests/test_countdown_media_timing.py` | new | The 17 test cases (365 lines). |

You write no code in this pack: the commit is applied as it is. Don't touch `ppt-service/ci-deselect.txt`,
`.gitlab-ci.yml`, `ppt-service/requirements.txt`, `theme.py`, `member_intro_media.py` or anything else. Never add any of
the new tests to `ci-deselect.txt`.

## 4. The exact change: the cherry-pick
```bash
git cherry-pick -x 80f73cc0888e4b14237989e9d1498caecfa5ec6b
git show --stat HEAD
git log -1 --format=%B HEAD | grep -Fx '(cherry picked from commit 80f73cc0888e4b14237989e9d1498caecfa5ec6b)'
```
- We tested this on `b50071e3`: it applies **clean** ("Auto-merging ppt-service/templates_weekly.py" is not a conflict).
- `git show --stat HEAD`: exactly the 2 files of §3, `2 files changed, 430 insertions(+), 1 deletion(-)`.
- The last command prints the provenance line and exits 0.

## 5. Setup and the base numbers

### 5a. Local Python environment (once; outside the repo)
You need Python 3 (CI uses 3.12). Make a virtual environment in your home folder, not in the worktree:
```bash
python -m venv "$HOME/.venvs/kronos-ppt"
source "$HOME/.venvs/kronos-ppt/Scripts/activate"     # git-bash on Windows
python -m pip install -r ppt-service/requirements-dev.txt
```
- This existing file pins pytest to 8.3.4. Run this installation even when reusing a venv. CI currently installs pytest
  unpinned; record its version separately.

### 5b. The base numbers (from the `next` pipeline at your branch point)
Before you push anything, find the `ppt-service-pytest` job on `next` for the exact SHA you branched from:
1. In GitLab, open the project, then **Build > Pipelines**.
2. Filter by branch `next`. Find the pipeline whose commit is your "Branched from" SHA (the short SHA is shown on the
   row). Open it.
3. Open the job **ppt-service-pytest**. Scroll to the end of its log.
4. Copy two lines:
   - the line starting `ci-deselect.txt check: max-entries = ...`, exactly as printed;
   - the last pytest summary line, which looks like `<P> passed, <S> skipped, <D> deselected ...` (pytest prints only
     the counts that are not zero). Paste pytest count fields without the elapsed suffix.
5. Also copy the job's URL.

That job must have **succeeded** with **0 failed**. If the base job is unavailable (it failed, or there is no such
pipeline or job for that SHA), continue with a draft MR, mark card lines 9–10 BLOCKED, and finish independent checks.
Review agents supply baseline evidence. Lines 5–7 may be completed by you or a review agent. Every line 1–12 must hold
before ready status. Never start a pipeline on `next` to get one.

## 6. Local commands (only the 6 cases that avoid the Linux-only countdown renderer)
Run from the worktree root with the venv active. `-p no:cacheprovider` stops pytest from leaving an untracked
`.pytest_cache` folder in the worktree.

These six cases avoid the Linux-only countdown renderer. The intro-only and without-timer cases still require the
executable resolved by `member_intro_media.FFMPEG`; Windows normally uses imageio-ffmpeg's bundled executable.

### 6a. Collect: all 17 cases exist
```bash
cd ppt-service
python -m pytest tests/test_countdown_media_timing.py --collect-only -q -p no:cacheprovider
cd ..
```
Expected: 17 test ids (the 4 `test_selected_master_*`, 6 `test_full_presentation_weekly_has_one_media_node_per_movie[...]`,
2 `test_full_presentation_rnt_has_one_media_node[...]`, `test_full_presentation_weekly_without_timer_or_intro_has_no_media_timing`,
and the 4 `test_merge_*` / `test_dedupe_*`), then `17 tests collected`. Copy the output. Collection doesn't render
anything, so it works without ffmpeg.

### 6b. Green (the commit as applied)
```bash
cd ppt-service
python -m pytest tests/test_countdown_media_timing.py -v -p no:cacheprovider -k "merge or dedupe or intro_only or without_timer"
cd ..
```
Expected (we ran exactly this, without the cache flag, on Windows): `6 passed, 11 deselected`. The 6 are:
`test_selected_master_weekly_intro_only_timing_is_the_established_autoplay_xml`,
`test_full_presentation_weekly_without_timer_or_intro_has_no_media_timing`,
`test_merge_keeps_our_show_when_stopped_node_and_drops_the_default`, `test_merge_is_idempotent`,
`test_merge_leaves_other_movies_untouched`, `test_dedupe_media_nodes_is_idempotent_and_prefers_show_when_stopped`.
Copy the output.

### 6c. Red (the same tests on the old code), then restore
`HEAD~1` is your branch point, because the cherry-pick is the only commit on the branch:
```bash
git rev-parse HEAD~1        # must equal your "Branched from" SHA
git checkout HEAD~1 -- ppt-service/templates_weekly.py
cd ppt-service
python -m pytest tests/test_countdown_media_timing.py -v -p no:cacheprovider -k "merge or dedupe or intro_only or without_timer"
cd ..
git checkout HEAD -- ppt-service/templates_weekly.py
git status --short          # must print nothing
```
Expected on the old code (we ran this): `4 failed, 2 passed, 11 deselected`.
- Failing: `..._intro_only_timing_is_the_established_autoplay_xml`, `test_merge_keeps_our_show_when_stopped_node_and_drops_the_default`,
  `test_merge_is_idempotent`, `test_dedupe_media_nodes_is_idempotent_and_prefers_show_when_stopped`.
- Passing (they guard behaviour the old code already had): `..._without_timer_or_intro_has_no_media_timing`,
  `test_merge_leaves_other_movies_untouched`.

Require duplicate-media assertion failures for intro-only and merge-keeps, an XML/idempotency assertion failure for
merge-is-idempotent, and `AttributeError` for the absent `_dedupe_media_nodes` helper. Environment/import failures do
not qualify. After restoration, repeat §6b and require `6 passed, 11 deselected` before pushing.

Copy the whole output, and the empty `git status --short`. If `git status --short` prints anything (for example a
`__pycache__` or `.pytest_cache` folder), don't commit it: delete that folder and run it again.

**Don't run the other 11 cases locally** on Windows: they fail for lack of ffmpeg, which proves nothing. Their proof is
CI (§8 lines 8-10). If you happen to work on Linux with ffmpeg at `/usr/bin/ffmpeg`, you may add a local run of the
whole file to the MR as extra evidence; it doesn't replace the CI lines.

### 6d. Gate
No Node or TypeScript file changes, so `npm run lint`, `npx tsc --noEmit` and `npm run build` are not needed for this
pack; the MR pipeline runs them anyway. The gate for this pack is §6a-§6c locally plus a green MR pipeline that
**includes** the `ppt-service-pytest` job (it runs on an MR because `ppt-service/**` changed).

## 7. Push, MR
- No extra commit: the cherry-pick is the only commit. Check: `git log --oneline b50071e3a2ba1cea72fbfc8c880f26912d05c0a1..HEAD` shows exactly 1 commit.
- `git push gitlab fix/countdown-one-media-node`.
- Open an MR to `next` titled `fix(ppt): one media node per countdown so the timer runs (row 45 rescue)`.
  Description: the acceptance card (§8), then the merge-rules checklist (§8b), then this block, copied as is:
  ```
  Notes for reviewers
  - Clean cherry-pick of 80f73cc0 (-x), no edits. Net: ppt-service/templates_weekly.py + the new test file.
  - 11 of the 17 cases need ffmpeg; they are proved only by this MR's ppt-service-pytest job. That job runs with -q,
    so the log shows counts, not names; card line 10 is the count delta against the next pipeline at the branch point.
  - The !486 revert merged by !499 (b50071e3) restored _status_ring_pt() from 2 to 6; this diff adds only the timing
    helpers and the test file (+430/-1), preserves that function and reintroduces none of the changes removed by !498,
    !497 or !499 (card line 4).
  ```
- With glab, if you use it: `glab mr create --source-branch fix/countdown-one-media-node --target-branch next --title "<the MR title>" --draft`,
  then `glab mr update <MR id> --ready --label status::ready-to-merge` once every card line you own is complete.
- After the MR is merged (not before): from the main checkout,
  `git worktree remove .worktrees/countdown-one-media-node` and `git branch -D fix/countdown-one-media-node`.

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA**, with the `ppt-service-pytest` job in it;
2. the acceptance card (§8) is in the MR description with every line you own filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR;
4. the merge-rules checklist (§8b) is in the MR description with your lines ticked.

You don't need to ask anyone for a review or an approval. Our review job picks the MR up, runs the independent review
on your exact head SHA, and merges it into `next` in the next window. If we need changes, we post them as MR comments
tied to a card line; fix them and push. A new push means we review the new head again. **Do not merge, do not set
auto-merge, do not rebase after review starts.**

## 8. Acceptance card (copy into the MR description and fill in every line)
```
PACK 13 (row 45 rescue: one media node per countdown) acceptance card
Branched from (gitlab/next SHA): ________
Head SHA: ________   Pipeline: #____ success on this head: yes/no
[ ] 1. Base check (pack §2): `test "$(git rev-parse HEAD)" = b50071e3a2ba1cea72fbfc8c880f26912d05c0a1` exited 0
       (paste the command and its exit code)
[ ] 2. `git log --oneline b50071e3a2ba1cea72fbfc8c880f26912d05c0a1..HEAD` pasted: exactly 1 commit;
       `git log -1 --format=%B HEAD | grep -Fx '(cherry picked from commit 80f73cc0888e4b14237989e9d1498caecfa5ec6b)'`
       prints the provenance line and exits 0
[ ] 3. `git diff --stat b50071e3a2ba1cea72fbfc8c880f26912d05c0a1...HEAD` pasted: exactly ppt-service/templates_weekly.py
       and ppt-service/tests/test_countdown_media_timing.py, 2 files changed, 430 insertions(+), 1 deletion(-)
[ ] 4. `git diff b50071e3a2ba1cea72fbfc8c880f26912d05c0a1...HEAD -- ppt-service/templates_weekly.py | grep -n -E "_status_ring_pt|return 6"`
       prints nothing (paste the command and its empty output)
[ ] 5. Collect (pack §6a): 17 test ids listed, "17 tests collected"
[ ] 6. Local green (pack §6b): 6 passed, 11 deselected, the 6 names as listed
[ ] 7. Local red (pack §6c): on the old templates_weekly.py 4 failed, 2 passed, the failing names as listed, with the
       failure types as listed (duplicate-media assertions for intro-only and merge-keeps, an XML/idempotency assertion
       for merge-is-idempotent, `AttributeError` for the absent `_dedupe_media_nodes` helper; environment/import
       failures do not qualify); then restored and `git status --short` empty; then §6b repeated: 6 passed, 11 deselected
[ ] 8. CI, this MR: job ppt-service-pytest link ________ ; paste
       - the "ci-deselect.txt check: ..." line, exactly as printed:
       - the final pytest summary line (count fields without the elapsed suffix):
[ ] 9. CI, base: next pipeline at the "Branched from" SHA, job ppt-service-pytest link ________ (status: success); paste
       - the "ci-deselect.txt check: ..." line, exactly as printed:
       - the final pytest summary line (count fields without the elapsed suffix):
[ ] 10. Delta: MR passed = base passed + 17 exactly (write both numbers: ____ = ____ + 17); 0 failed and 0 errors in both;
        skipped equal; deselected equal; the two ci-deselect.txt lines identical
[ ] 11. Files outside pack §3 changed: "none"; ci-deselect.txt, requirements.txt, package.json, package-lock.json unchanged
[ ] 12. "Notes for reviewers" block (pack §7) is in this description
[ ] 13. (we do this) independent review on the head SHA; merge into next in the next window; then on staging a Weekly deck
        and an R&T deck are generated, opened as a slideshow, and the countdown on a member slide runs (and a Weekly
        intro movie plays)
```

### 8b. Merge-rules checklist (from KHUSHI-MERGE-RULES; copy it under the card)
Our review agents (not Sasha) review and merge through these gates; the lines marked "(us)" are ours, not yours. The
per-SHA approval line of the old checklist is replaced by our gate line.
```
[ ] Pipeline green on head <sha> (including ppt-service-pytest)
[ ] (us) Review by another agent posted: <link>   (no security review needed: PPT timing XML + tests only)
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-12 above (6 cases red/green on my machine, all 17 by the CI count delta)
[ ] status::ready-to-merge label
[ ] Branch up to date with next (`git merge-base --is-ancestor gitlab/next HEAD` -> exit 0)
[ ] (us) Gate decision to merge <sha>
[ ] (us) Merged head: <sha> · staging health shows the new next sha before the next merge
```

## 9. What "done" means
All of these are true:
- the MR is open from `fix/countdown-one-media-node` to `next`;
- its pipeline is green on the head SHA, and that pipeline includes a successful `ppt-service-pytest` job;
- card lines 1-12 are filled with pasted evidence (lines 8-10 from the real CI job logs, with the +17 delta exact), and
  the §8b lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- no file outside §3 is changed.

If the base job is unavailable, continue with a draft MR, mark card lines 9–10 BLOCKED, and finish independent checks.
Review agents supply baseline evidence. Lines 5–7 may be completed by you or a review agent. Every line 1–12 must hold
before ready status.

Anything less is **not done** and not ready to merge: the review job marks it CHANGES NEEDED.

## If you get stuck
- **A line number or name doesn't match:** search for the quoted text instead and carry on. The text is the source of
  truth.
- **Base moved (§2 `test` did not exit 0):** don't adapt anything yourself. Put `BLOCKED: base moved` at the top of a
  draft MR description with the `git rev-parse HEAD` output, push nothing else, and take the next READY pack. Review
  agents must refresh this pack.
- **The cherry-pick stops with a conflict:** `git cherry-pick --abort`, then report `BLOCKED: cherry-pick conflict` with
  the full `git status` output on a draft MR. Don't resolve it by hand.
- **No `next` pipeline for your branch point, or its `ppt-service-pytest` job failed or is missing:** don't start a
  pipeline on `next`. If the base job is unavailable, continue with a draft MR, mark card lines 9–10 BLOCKED (line 9 as
  `BLOCKED: no green base job for <SHA>` and what you saw), and finish independent checks. Review agents supply baseline
  evidence. Lines 5–7 may be completed by you or a review agent. Every line 1–12 must hold before ready status.
- **`ppt-service-pytest` is not in the MR pipeline:** check `git diff --stat b50071e3a2ba1cea72fbfc8c880f26912d05c0a1...HEAD` lists the two
  `ppt-service/` files. If it does, paste the pipeline's job list as BLOCKED.
- **The CI delta is not exactly +17, or anything failed:** don't add anything to `ci-deselect.txt` and don't edit a test.
  Paste the whole end of the MR job log (the `FAILED ...` lines pytest prints even with `-q`) as BLOCKED and keep
  diagnosing. We answer on the MR.
- **Local numbers differ from §6b/§6c** (for example a collection error, or an `ImportError` for `pptx` or `lxml`):
  check the venv is active (`which python` points into `.venvs/kronos-ppt`) and
  `python -m pip install -r ppt-service/requirements-dev.txt` ran without errors. If it still differs, paste the full output as BLOCKED.
- **No Python on your machine and you can't install it:** fill lines 5-7 with `BLOCKED: no Python`, finish everything
  else (the CI lines are still yours) and post the MR; we run §6 ourselves. The MR is not merged until lines 5-7 hold
  from you or us.
- BLOCKED is not done and is never merged. Don't change the design (the commit's code, which files, the test set) to
  make a test pass.

---

## Plan gaps found while writing (for US, not Khushi)
Checked read-only at `b50071e3` with `git show` / `git grep`; the cherry-pick and the local 6-case green and red runs
were done in a scratch clone outside the repo (clean; `6 passed, 11 deselected`; red `4 failed, 2 passed`).

1. **CI `-q` hides test names.** `ppt-service-pytest` runs `python -m pytest tests/ -q ...`, so the job log proves the
   17 cases only by count: MR passed = base passed + 17 with 0 failed. A test that silently skipped instead of running
   would break the delta, so "skipped equal" is in line 10; a renamed or swapped test would not be caught by counts.
   Fix outside this pack: add `-rA` or a JUnit report artifact to the job.
2. **No red receipt for the 11 ffmpeg cases.** They were never seen failing on the old code (Windows can't run them,
   and CI only runs the new code). Reviewers who want it: run the whole file on Linux with ffmpeg against
   `HEAD~1:ppt-service/templates_weekly.py` before the merge gate.
3. **Base pipeline dependency.** Line 9 needs a successful `ppt-service-pytest` job on `next` at the exact branch-point
   SHA. If `next` merges land without that job (it runs on every `next` push per its rules), we supply the numbers.
4. **pytest is unpinned in CI** (`pip install ... pytest -r ppt-service/requirements.txt`), which conflicts with the
   pinning rule; the local venv uses the pin in `ppt-service/requirements-dev.txt` (8.3.4), so CI's version is recorded
   separately. Pin it in `.gitlab-ci.yml` in a separate MR.
5. **Staging proof needs a human slideshow check** (card line 13): saved OOXML is checked by the tests, but "the timer
   runs" is only visible in PowerPoint's slideshow. Ours, after merge.
6. **Index row.** The index already groups packs 12–15 under 'next window'; no merge-window alignment is needed.
