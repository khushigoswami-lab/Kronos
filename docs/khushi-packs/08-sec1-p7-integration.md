# Task pack 08: SEC-1 phase 7: candidate scope audit, MAJOR review index and final technical gate (SEC1-T16a..T18)

For: Khushi. Written by the Kronos review session (Opus). Risk: High (the owner's release decision and Sol's MAJOR review
rest on what you record here; a wrong "clean" ships a wrong candidate). This pack changes **no code and no tests**: you run
read-only git commands and one gate, and you append sections to `docs/sec1/SEC-1-PROOF.md`. Our review job merges your
MRs into `hotfix/sec1` in the next window after review, not into `next` or `main`.

Target: see 00-INDEX.md.

**Start rule, Part A:** don't start until our message says **pack 07's MR is merged into `hotfix/sec1`**, names the
full `hotfix/sec1` SHA to audit (we call that SHA **CAND**), and names **SERVED_SHA**, the full SHA that staging served,
with its receipt reference. Until then, read this pack but don't create branches or push anything.

**Start rule, Part B:** Part B (T17) starts only on a follow-up message from us that says **Sol's disposition is recorded**,
links it, names the full SHA to gate (**CAND_B**), repeats SERVED_SHA with its receipt reference, and carries the T16b and
T16c receipts and the CI excerpts of §9 step 5. Until that message arrives, do nothing on Part B.

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see, follow
**"If you get stuck"** at the end; don't guess.

Work order:

| Step | Task | Who | Section |
|---|---|---|---|
| 1 | Branch setup and pack-07 check (Part A) | you | §2 |
| 2 | SEC1-T16a: candidate scope audit | you | §4 |
| 3 | SEC1-T16d: the seven-point review index | you | §5 |
| 4 | Part A PROOF section, commit, MR A | you | §6, §7, §8 |
| 5 | SEC1-T16b temporary integration, SEC1-T16c interface reconciliation and consumer search, Sol's MAJOR review | (us) | §1 |
| 6 | SEC1-T17: final candidate gate, Part B PROOF section, MR B (only after our follow-up message) | you | §9, §10 |
| 7 | SEC1-T18 downstream closure (owner go, production, forward merge, actual-SHA acceptance) | (us) and the owner | §1 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json`.
  If you ever need to install, it is `npm ci`, never `npm install`.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` the way you do for
  your other worktrees. Don't run a separate install in the worktree. Part A runs **no npm command at all**; Part B runs
  the gate. Remove each worktree after its MR merges.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- No SQL, no seed script and no data change against staging or production. No production logins. This pack needs neither:
  it is git read commands, one local gate and the MR pipelines. The staging proof is group 6's; you only quote it.
- Don't run the whole unit suite locally (this host's capacity rule). The CI `unit-tests` job runs it; T17's totals come
  from that job, as supplied by Kronos (§9 step 5).
- No hours, durations, estimates, calendar dates, clock times, timestamps or reviewer run ids in anything you show, paste
  or commit (remove them from logs, query output and screenshots before sharing; session and ordered-event identifiers
  stay). Show exit codes and pass, fail and skip counts, never raw log lines or `tail` output; every local `npm` or `npx`
  command follows the output rule of §9 step 3. Where the order of two events matters, name them "run 1" and "run 2"
  instead of giving times (§9 steps 3 to 5).
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts.
- **You change one file in each MR: `docs/sec1/SEC-1-PROOF.md`.** A finding of the audit is written down and handed to
  us. You never fix it, never edit the audit script's lists to make it pass, never touch a source or test file.
- **You never write a verdict for someone else.** "Sol PASS", "owner approved", "released", "merged into next" appear in
  your files only when pasted from our messages.

## 1. Why, and who does what
Kronos is the review team that wrote this pack; "we", "us" and "(us)" in this file mean Kronos.

Before the owner is asked for a release go, v6 wants a narrow, reviewable candidate: nothing outside the SEC-1 files
changed, no leftover test mutation (T16a); the tests hold when the candidate is merged into `next` (T16b); one contract and
no competing validators (T16c); one index Sol can review (T16d); then, after Sol, a final technical gate (T17); and later
the downstream closure (T18).

| Task | Who | What it produces |
|---|---|---|
| T16a scope audit | you | audit output and an exceptions table in PROOF (Part A) |
| T16b temporary integration | **(us)** | a temporary merge of CAND into `next` (at `d679946c` or later) made in an isolated checkout that never advances `next`, the six-file regression run on it, receipts labelled TEMPORARY with the temporary SHA, posted on MR A and repeated, with links, in the Part B message |
| T16c interface reconciliation and consumer search | **(us)** | comparison of `recipient.ts` with the shared interface contract, a search of the candidate for `isDummyEmail`, `resolveTrustedProfileOtpRecipient`, `pending-`, `.bni`, posted on MR A and repeated, with links, in the Part B message |
| T16d review index | you | the seven-point index in PROOF (Part A) |
| Sol's MAJOR: OTP path review | **(us)** | Sol's disposition, posted on MR A, and sent to you in the follow-up message |
| T17 final candidate gate | you | the four gate commands (exit codes and counts only), CI totals (counts only, supplied by Kronos), scope and mutation re-check, quoted staging criteria, and the T16b/T16c receipts copied from our message, in PROOF (Part B) |
| T18 downstream closure | **(us)** and the owner | RELEASE_SHA and its exact-SHA staging acceptance, exact-SHA owner go, production release, forward merge into `next`, actual-SHA regressions and staging acceptance, final closure, written up by Kronos in a reviewed documentation MR. Not part of any of your MRs |

Decisions already made for you (don't reopen them):
- **Two MRs.** Part A (T16a, T16d) goes before Sol's review. T17 must follow Sol's disposition (v6), so it is Part B, a
  separate MR. A single MR would change its head after review started.
- **CAND is a code SHA.** Your MRs only add text to one file. For each part you prove that the SHA you were given and your
  head differ by `docs/sec1/SEC-1-PROOF.md` only. This shows the code is the same. It is not exact-SHA evidence for the
  release: the owner's go names RELEASE_SHA, the final pack 08 merge commit on `hotfix/sec1`; obtaining it and the
  exact-SHA staging acceptance on RELEASE_SHA are human steps for Kronos and the owner (Plan gaps, item 2).
- **You record results, you don't judge the release.** T17 says "all four commands exit 0" or "not all", with the
  evidence. The release decision is the owner's.
- **Exceptions are not yours to fix.** An unexpected file, a leftover mutation or a failing gate is recorded in the
  exceptions table (§4c), the MR stays a `BLOCKED:` Draft while any row is OPEN, and we answer on the MR.
- **Receipts that come from Kronos (T16b, T16c) and the closure (T18).** Kronos supplies T16b/T16c receipt links, temporary SHA, inherited-test references, contract reconciliation and consumer-search results in the Part B message. Copy these into Part B PROOF. Temporary integration uses an isolated checkout and never advances next. Human step—Kronos: complete T18 through a reviewed documentation MR after downstream receipts exist, recording separate technical, authorization, release and integration statuses. Missing receipts keep T18 open.

Human steps in this pack (none is yours; they are listed so you know who acts):
- Kronos review agents: send both start messages (each with the validated SERVED_SHA and its receipt reference), run T16b,
  T16c and Sol's review, gate and merge both MRs.
- Kronos and the owner: freeze RELEASE_SHA (the final pack 08 merge commit on `hotfix/sec1`) and obtain the exact-SHA
  staging acceptance on it: the operator redeploys RELEASE_SHA to staging and re-checks it (Plan gaps, item 2). Pack 07's
  staging receipts are on STAGED_SHA, the `hotfix/sec1` SHA staging served while they were taken (equal to SERVED_SHA);
  STAGED_SHA can differ from RELEASE_SHA, and this closure step re-verifies it. The owner decides the release.
- Kronos: write up T18 (above).

## 2. Branch (Part A)
```bash
CAND=<the full 40-character SHA named in our start message>
git fetch gitlab
git rev-parse gitlab/hotfix/sec1                       # Must print $CAND exactly. If the remote has advanced, obtain a replacement start message naming the approved SHA before branching.
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 gitlab/hotfix/sec1 && echo BASE-OK
git log --oneline --first-parent ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85..gitlab/hotfix/sec1   # merges of packs 02-07's MRs; note any other commit on the card
git ls-tree --name-only gitlab/hotfix/sec1 docs/sec1/
git grep -n -E "^# SEC-1 group [0-9]+ proof" gitlab/hotfix/sec1 -- docs/sec1/SEC-1-PROOF.md
[ "$(git show "$CAND:docs/sec1/SEC-1-PROOF.md" | sed -nE 's/^# SEC-1 group ([1-6]) proof.*/\1/p' | sort -u | tr '\n' ' ')" = "1 2 3 4 5 6 " ] && echo PACK07-OK
[ "$(git show "$CAND:docs/sec1/SEC-1-PROOF.md" | grep -c -E '^# SEC-1 group 6 proof, part [AB]:')" = 2 ] && echo GROUP6-PARTS-OK
```
The `ls-tree` must list `docs/sec1/SEC-1-PROOF.md`, `docs/sec1/SEC-1-RECOVERY.md` and
`docs/sec1/SEC-1-STAGING-PROOF-PACK.md`. Require groups 1-5 and both group-6 Part A and Part B headings. Seven headings
represent six groups: the `git grep` lists seven lines, and both `PACK07-OK` and `GROUP6-PARTS-OK` must print. If one of
them doesn't print but you can see all six group sections under a slightly different heading spelling, write the
spelling on the card and carry on; if a group is missing, or `rev-parse` doesn't match, or `BASE-OK` doesn't print, stop
(see "If you get stuck").

Then create your work branch at exactly CAND:
```bash
git worktree add .worktrees/sec1-p7a-review-index -b sec1/p7a-review-index "$CAND"
cd .worktrees/sec1-p7a-review-index
git log -1 --format=%H   # must equal $CAND; write it in your MR description as "Branched from"
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK
```
- Run every later command inside that worktree.
- **Never** branch from `next` or `main`, and never merge or cherry-pick anything from `next` into this branch.
- Remove the worktrees of earlier SEC-1 packs whose MRs are merged (`git worktree list` shows them under
  `.worktrees/sec1-*`; remove each merged one from the main checkout with `git worktree remove <path>`). Don't remove one
  whose MR is still open.

## 3. Files you may change (only 1, in each MR)
| # | File | What |
|---|---|---|
| 1 | `docs/sec1/SEC-1-PROOF.md` | Part A appends the section of §6; Part B appends the section of §9 step 8. Groups 1-6 stay word for word |

Everything else you create (the audit script and its output) lives **outside the repository**, in `$HOME` (git-bash:
your home folder). Nothing else is committed.

Don't touch: any source file, any test file, `docs/sec1/SEC-1-RECOVERY.md`, `docs/sec1/SEC-1-STAGING-PROOF-PACK.md`,
`package.json`, `package-lock.json`, `vitest.config.ts`, Prisma, `.gitlab-ci.yml`, scripts.

## 4. SEC1-T16a: the candidate scope audit

### 4a. Save the audit script (outside the repo) and run it
Save this as `$HOME/sec1-scope-audit.sh` (LF line endings; `bash -n "$HOME/sec1-scope-audit.sh"` must print nothing). It
is read-only: it only runs `git diff`, `git grep`, `git show`, `git cat-file`, `git merge-base`, and writes its work
files into `$HOME/sec1-p7-audit`.

```bash
#!/usr/bin/env bash
# SEC-1 pack 08: candidate scope audit (SEC1-T16a plus the checks T16d and T17 reuse).
# READ-ONLY: only git read commands. Writes only inside $OUT (outside the repository).
# Usage:  bash sec1-scope-audit.sh <full 40-char candidate SHA> [<SERVED_SHA>]
set -u
BASE=ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85
CAND="${1:?give the full 40-character candidate SHA}"
shift
SERVED=("$@")
OUT="${SEC1_AUDIT_DIR:-$HOME/sec1-p7-audit}"
mkdir -p "$OUT"

git cat-file -e "$CAND^{commit}" 2>/dev/null || { echo "NO SUCH COMMIT: $CAND"; exit 2; }
CAND="$(git rev-parse "$CAND^{commit}")"

echo "== 1. BASE AND CANDIDATE"
echo "candidate: $CAND"
if git merge-base --is-ancestor "$BASE" "$CAND"; then echo "BASE-OK"; else echo "BASE-FAIL"; fi

git diff --name-only "$BASE" "$CAND" | sort > "$OUT/changed.txt"
echo
echo "== 2. CHANGED FILES: $(wc -l < "$OUT/changed.txt" | tr -d ' ') (git diff --name-only $BASE $CAND)"
cat "$OUT/changed.txt"

cat > "$OUT/allow.txt" <<'EOF'
src/lib/member-access/recipient.ts
src/lib/profile-otp-policy.ts
src/lib/email.ts
src/app/api/public/[token]/otp/send/route.ts
src/app/profile/[token]/[memberId]/OtpModal.tsx
src/app/profile/[token]/[memberId]/ProfileForm.tsx
src/app/api/public/[token]/members/[memberId]/profile/route.ts
src/lib/member-access/recipient.test.ts
src/lib/member-access/sec1-regression.test.ts
src/lib/member-access/sec1-transport.test.ts
src/test/sec1-recipient-cases.ts
src/lib/__tests__/profile-otp-policy.test.ts
src/lib/__tests__/email.test.ts
src/app/api/public/[token]/otp/send/route.test.ts
src/app/api/public/[token]/otp/verify/route.test.ts
src/app/api/public/[token]/members/[memberId]/profile/route.test.ts
src/app/profile/[token]/[memberId]/ProfileForm.test.tsx
src/app/profile/[token]/[memberId]/OtpModal.sec1.test.tsx
src/app/api/chapters/[chapterId]/members/[id]/__tests__/authorization.test.ts
src/app/api/profile/upload/s4-3-svg.test.ts
src/lib/__tests__/s4-3-upload-svg.test.ts
src/test/svg-encoding-fixture.ts
src/app/api/profile/[token]/otp-boundary.test.ts
docs/sec1/SEC-1-PROOF.md
docs/sec1/SEC-1-RECOVERY.md
docs/sec1/SEC-1-STAGING-PROOF-PACK.md
EOF

# every allow-listed file must exist at the candidate (a deleted test file must not escape the counts of section 12)
cp "$OUT/allow.txt" "$OUT/must-exist.txt"

cat > "$OUT/forbidden.regex" <<'EOF'
^prisma/
^\.gitlab-ci\.yml$
^scripts/
^package\.json$
^package-lock\.json$
^vitest\.config\.ts$
^docker-compose.*\.yml$
^src/lib/auth\.ts$
^src/lib/auth\.config\.ts$
^src/lib/authorization/
^src/lib/validations/
^src/app/api/chapters/\[chapterId\]/members/\[id\]/route\.ts$
^src/lib/otp\.ts$
^src/app/api/public/\[token\]/otp/verify/route\.ts$
^src/lib/public-upload-access\.ts$
^src/lib/__tests__/public-upload-access\.test\.ts$
EOF

echo
echo "== 3. UNEXPECTED: changed but not on the allow-list (must be empty)"
grep -vxF -f "$OUT/allow.txt" "$OUT/changed.txt" || echo "(none)"

echo
echo "== 4. MUST-BE-EMPTY HITS: schema, CI, scripts, dependencies, auth, OTP core, forward-merge conflict files (must be empty)"
grep -E -f "$OUT/forbidden.regex" "$OUT/changed.txt" || echo "(none)"

echo
echo "== 5. ALLOW-LISTED FILES ABSENT AT THE CANDIDATE (must be empty)"
absent=0
while IFS= read -r f; do
  if ! git cat-file -e "$CAND:$f" 2>/dev/null; then echo "ABSENT: $f"; absent=1; fi
done < "$OUT/must-exist.txt"
[ "$absent" = 0 ] && echo "(none)"

echo
echo "== 6. WHITESPACE: git diff --check $BASE $CAND (must print nothing)"
git diff --check "$BASE" "$CAND"; echo "diff --check exit: $? (0 = clean, 2 = problems listed above)"

echo
echo "== 7. SHAPE: git diff --stat (last line)"
git diff --stat "$BASE" "$CAND" | tail -n 1

echo
echo "== 8. LIVE-LINE MARKERS (each must say OK; a line that is only a comment does not count as live)"
live_hits() { # fixed_string pathspec -> hits that are not comment-only lines
  git grep -n -F -e "$1" "$CAND" -- "$2" \
    | sed -E 's/^[0-9a-f]{40}:[^:]*:[0-9]+://' \
    | grep -vE '^[[:space:]]*(//|\*|/\*)'
}
marker() { # expected_live_hits fixed_string pathspec
  total=$(git grep -n -F -e "$2" "$CAND" -- "$3" | wc -l | tr -d ' ')
  live=$(live_hits "$2" "$3" | wc -l | tr -d ' ')
  if [ "$live" = "$1" ]; then echo "OK    live=$live total=$total  $2   [$3]"
  else echo "FAIL  live=$live total=$total expected=$1  $2   [$3]"; fi
}
marker 1 '.filter((addr) => !isUnusableMemberEmail(addr)) // SEC1 recipient filter' src/lib/email.ts
marker 1 '!hasUsableRecipients(PROFILE_SUBMISSION_NOTIFY_EMAIL)' src/lib/email.ts
marker 1 'hasUsableRecipients(CHAPTER_SETTINGS_NOTIFY_EMAIL)' src/lib/email.ts
marker 1 'isDummyEmail(' src/lib/email.ts
marker 1 'export function isEmailSendingDisabled' src/lib/email.ts
marker 1 'if (!recipient) {' 'src/app/api/public/[token]/otp/send/route.ts'
marker 1 'if (isEmailSendingDisabled()) {' 'src/app/api/public/[token]/otp/send/route.ts'
marker 1 'if (recipient) {' 'src/app/api/public/[token]/members/[memberId]/profile/route.ts'
marker 1 'const data = { ...overlaid, email: prefillEmail(overlaid.email) };' 'src/app/api/public/[token]/members/[memberId]/profile/route.ts'
marker 1 'if (skipNextOtpOffBundleRef.current) {' 'src/app/profile/[token]/[memberId]/ProfileForm.tsx'
marker 1 'return codeEmailFor({ email });' src/lib/profile-otp-policy.ts
marker 1 'includes("@example.")' src/lib
echo "-- process.env.DISABLE_EMAILS outside tests (expected exactly 1 hit, inside isEmailSendingDisabled in src/lib/email.ts):"
git grep -n -F "process.env.DISABLE_EMAILS" "$CAND" -- src ':(exclude)*.test.ts' ':(exclude)*.test.tsx' | sed "s/^$CAND://"

echo
echo "== 9. ADDED COMMENT LINES THAT LOOK LIKE COMMENTED-OUT CODE (non-test source; explain each hit or the list is empty)"
git diff -U0 "$BASE" "$CAND" -- src ':(exclude)*.test.ts' ':(exclude)*.test.tsx' \
  | grep -E '^\+[[:space:]]*//.*[;{})][[:space:]]*$' || echo "(none)"

echo
echo "== 10. SWITCH SEMANTICS: added or removed lines mentioning the kill switch, the OTP setting, the signing key or process.env (non-test source; explain each group of hits)"
git diff -U0 "$BASE" "$CAND" -- src ':(exclude)*.test.ts' ':(exclude)*.test.tsx' \
  | grep -E '^[+-][^+-].*(DISABLE_EMAILS|requireProfileOtp|PROFILE_ACCESS_SIGNING_KEY|process\.env)' || echo "(none)"

echo
echo "== 11. TEST HYGIENE: skipped, focused or todo tests added (must be empty)"
git diff -U0 "$BASE" "$CAND" -- src \
  | grep -E '^\+.*(\b(it|test|describe)\.(skip|only|todo)\b|\b(xit|xtest|xdescribe|fit|fdescribe)\()' || echo "(none)"

echo
echo "== 12. TEST HYGIENE: it/test counts per modified test file, base vs candidate (candidate must be >= base)"
# deleted test files are not listed here (--diff-filter=M); sections 3 and 5 catch them
reduced=0
while IFS= read -r f; do
  b=$(git show "$BASE:$f" | grep -cE '^[[:space:]]*(it|test)(\.each\(.*\))?\(')
  c=$(git show "$CAND:$f" | grep -cE '^[[:space:]]*(it|test)(\.each\(.*\))?\(')
  if [ "$c" -lt "$b" ]; then echo "REDUCED  base=$b candidate=$c  $f"; reduced=1; else echo "ok       base=$b candidate=$c  $f"; fi
done < <(git diff --name-only --diff-filter=M "$BASE" "$CAND" | grep -E '\.test\.(ts|tsx)$')
[ "$reduced" = 0 ] && echo "(no file lost an it/test line)"

echo
echo "== 13. STAGING-SERVED CODE vs CANDIDATE (only docs/sec1/ may differ)"
if [ "${#SERVED[@]}" = 0 ]; then
  echo "(no SERVED_SHA given; pass the SERVED_SHA named in our message as the extra argument)"
else
  for s in "${SERVED[@]}"; do
    echo "-- served SHA: $s"
    if ! git cat-file -e "$s^{commit}" 2>/dev/null; then echo "NO SUCH COMMIT: $s"; continue; fi
    if git merge-base --is-ancestor "$s" "$CAND"; then echo "ancestor of candidate: yes"; else echo "ancestor of candidate: NO"; fi
    echo "files differing between served SHA and candidate that are NOT under docs/sec1/:"
    git diff --name-only "$s" "$CAND" | grep -v '^docs/sec1/' || echo "(none)"
  done
fi

echo
echo "== 14. TOUCHED TEST FILES (the gate filters must cover each of these)"
grep -E '\.test\.(ts|tsx)$' "$OUT/changed.txt" || echo "(none)"
echo "audit files kept in: $OUT"
```

Staging's served SHA is given to you; you never search for it. Human step—Kronos: include the validated full SERVED_SHA and its receipt reference in the start message. Khushi checks that value against group 6 Part B's served-SHA field and passes it to the audit. Do not infer commit SHAs from receipt digests. Packs 06 and 07 exist; use their written headings and receipt structure. (A 40-character hex pattern also matches the first 40 characters of every 64-character SHA-256 digest in group 6, which is why no such search is allowed.) Pack 07 records the served SHA (its `STAGED_SHA`, equal to SERVED_SHA under its route R1) in the `## T15G staging index` of group 6 Part B.
```bash
mkdir -p "$HOME/sec1-p7-audit"
git show "$CAND:docs/sec1/SEC-1-PROOF.md" > "$HOME/sec1-p7-audit/proof-at-cand.md"
awk '/^# SEC-1 group 6 proof/{p=1; print; next} /^# /{p=0} p' "$HOME/sec1-p7-audit/proof-at-cand.md" > "$HOME/sec1-p7-audit/group6.md"
wc -l < "$HOME/sec1-p7-audit/group6.md"                                            # must not be 0
grep -c -E '^# SEC-1 group 6 proof, part [AB]:' "$HOME/sec1-p7-audit/group6.md"    # must print 2 (part A and part B)
SERVED_SHA=<the full 40-character SERVED_SHA named in our start message>
git cat-file -e "$SERVED_SHA^{commit}" && echo SERVED-KNOWN
grep -n -F -- "$SERVED_SHA" "$HOME/sec1-p7-audit/group6.md"                        # must print the served-SHA line of group 6 Part B
grep -c -F -- "<the receipt reference named in our start message>" "$HOME/sec1-p7-audit/group6.md"   # must not be 0
```
`group6.md` holds both group 6 sections (part A and part B). If `SERVED-KNOWN` doesn't print, or a `grep` prints nothing or
`0`, don't pick a SHA from the file: run the audit without the extra argument and follow "If you get stuck". Otherwise run the audit with SERVED_SHA:
```bash
bash "$HOME/sec1-scope-audit.sh" "$CAND" "$SERVED_SHA" 2>&1 | tee "$HOME/sec1-p7-audit/part-a-audit.txt"
```

### 4b. Reading the output
| Section | Passes when | If not |
|---|---|---|
| 1 | `BASE-OK` | exception |
| 3 UNEXPECTED | `(none)` | one exception row per file. If you still have packs 02-07, `grep -l -F "<path>" 0*.md` shows whether a pack's own "Files you may change" table lists it; say so in the row, but still record it |
| 4 MUST-BE-EMPTY | `(none)` | one exception row per file. Of these two files, only `src/lib/public-upload-access.ts` conflicts on the forward merge (see N1 below). Its test is unchanged and remains a regression control. Changes to either file remain forbidden in this candidate, so a hit on either is always an exception |
| 5 ABSENT | `(none)` | exception row per file. Any missing expected test file is BLOCKED: the gate cannot cover a file that is not there |
| 6 whitespace | nothing printed, `exit: 0` | one exception row per file named (these files were merged by earlier packs; you do not fix them) |
| 8 markers | every line starts `OK`; exactly one `process.env.DISABLE_EMAILS` hit, in `isEmailSendingDisabled` | a `FAIL` line means a guarded line is missing, duplicated or commented out: exception row |
| 9 commented-code look-alikes | `(none)`, or every hit is an ordinary sentence comment | paste each hit with a one-line explanation; a hit that is real code in a comment is an exception row |
| 10 switch semantics | each hit explained: pack 03's `isEmailSendingDisabled` predicate and the one line it replaced, nothing else expected in non-test source | an unexplained hit, or any hit mentioning `requireProfileOtp` or `PROFILE_ACCESS_SIGNING_KEY`, is an exception row |
| 11 skip/only/todo | `(none)` | exception row per line |
| 12 test counts | no `REDUCED` line (a deleted test file is not counted here; sections 3 and 5 catch it) | exception row per file |
| 13 staging-served vs candidate | SERVED_SHA: `ancestor of candidate: yes` and `(none)` under it. This shows the code is the same; it is not exact-SHA acceptance | exception row (staging evidence would then belong to different code) |
| 14 touched tests | informational; Part B's gate must cover them. Edited existing test files are listed as well as new ones (for example `email.test.ts` and `profile-otp-policy.test.ts`, whose fixture lines pack 02 edited) | |

### 4c. The exceptions table
In PROOF (§6) write one row per exception: `# | check section | item | what it is | handling you propose | status | review link`.
You write "proposed handling" as a sentence; we decide. A new row has status OPEN and an empty review link. If there is no
exception, write exactly: `None. Every section of the audit output above passed.`

Retain every exception with OPEN or RESOLVED status and its review link. Apply readiness only when no exception remains OPEN and required rechecks pass. Review agents decide resolutions; Khushi never deletes findings or changes audit lists to obtain a pass.

In practice: **while any row is OPEN, the MR is a `BLOCKED:` Draft** (see "If you get stuck"). A row becomes RESOLVED only
when our ruling on the MR says so: change that row's status to RESOLVED, paste the link to our ruling in its "review link"
cell and leave the rest of the row as it was. Then do the rechecks our ruling names (for example the audit again at a new
CAND). Only when no row is OPEN and those rechecks pass do you apply the ready label. A changed head is reviewed again.

## 5. SEC1-T16d: the seven-point review index

### 5a. Gather the facts (read-only)
```bash
OUT="$HOME/sec1-p7-audit"
# i. the headings of PROOF at the candidate (cite sections from this list)
grep -nE '^#{1,2} ' "$OUT/proof-at-cand.md" | tee "$OUT/proof-headings.txt"
# ii. every SEC1 test and describe title at the candidate
git grep -n -E "(it|test|describe)(\.each\([^)]*\))?\(\s*[\"'\`][^\"'\`]*SEC1" "$CAND" -- 'src/*.test.ts' 'src/*.test.tsx' \
  | sed "s/^$CAND://" | tee "$OUT/sec1-titles.txt"
# iii. which staging receipts group 6 indexes (each must show at least 1 line), and what it calls blocked or failed
for r in deployment-manifest unpark operator-validation fixture-manifest session-auth browser-A browser-B browser-C browser-D browser-E reset-A reset-B reset-C reset-D reset-E db-baseline db-after db-protections mail-results recovery-D session-close; do
  printf '%-20s %s lines\n' "$r" "$(grep -c -F -- "$r" "$OUT/group6.md")"
done
grep -n -E 'BLOCKED|FAIL|NOT PROVEN' "$OUT/group6.md"
```
A receipt name with `0 lines` is "not indexed" and is an exception. Lines in (iii) are quoted in Part B (§9 step 6); in
Part A just paste them.

### 5b. The seven approved D2 strings, exact
```bash
d2() { # label, fixed string
  echo "-- $1"
  echo "   in source:"; git grep -n -F -e "$2" "$CAND" -- src ':(exclude)*.test.ts' ':(exclude)*.test.tsx' | sed "s/^$CAND:/      /" | cut -c1-150
  echo "   in tests:";  git grep -n -F -e "$2" "$CAND" -- 'src/*.test.ts' 'src/*.test.tsx' | sed "s/^$CAND:/      /" | cut -c1-150
}
d2 "S1 unusable recipient (400)" "No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help."
d2 "S2 sending disabled (503)" "Verification email is temporarily unavailable. Please try again later or contact your chapter administrator."
d2 "S3 before sending" "Request a verification code using the email address set up for your verification."
d2 "S4 address fallback" "Email address set up for your verification"
d2 "S5a code entry, first part" "Enter the 6-digit code for"
d2 "S5b code entry, last part" ". Check your inbox and spam folder."
d2 "S6 unexpected body" "Unable to confirm verification status. Please try again."
d2 "S7a submitted, first line" "Your profile has been submitted for review. Contact your chapter"
d2 "S7b submitted, last line" "administrator if you need help."
d2 "alternate-address error (unchanged)" "OTP recipient is managed by the chapter"
echo "-- old member-facing text that must be gone from the two member files (each must print nothing):"
git grep -n -F -e "registered email" -e "Enter the 6-digit code sent to" -e "Your registered email on BNI Connect" -e "notified" "$CAND" -- 'src/app/profile/[token]/[memberId]/OtpModal.tsx' 'src/app/profile/[token]/[memberId]/ProfileForm.tsx'
echo "-- the old send-route text (must print nothing):"
git grep -n -F "No trusted email address is available. Please contact your chapter administrator." "$CAND" -- src
echo "-- the verify route keeps its own old text on purpose (expected exactly 1 hit, in otp/verify/route.ts):"
git grep -n -F "No trusted email address is available" "$CAND" -- src | sed "s/^$CAND://"
```
Expected "in source" hits: S1 and S2: one each, `src/app/api/public/[token]/otp/send/route.ts`; S3, S4, S5a, S5b, S6: one
each, `OtpModal.tsx`; S7a and S7b: one each, `ProfileForm.tsx`; the alternate-address error: the send route. "In tests":
at least one hit per row (S5 appears in a test as the template `Enter the 6-digit code for ${mask}. Check your inbox and
spam folder.`, S7 as the full sentence). A row that doesn't match is an exception.

### 5c. Map the titles to the seven points
Take the list from 5a (ii) and assign **every** title to at least one point with this table (a title may sit under two
points). Titles that fit no row go under "Unmapped" and are an exception; a point with no title and no document is an
exception.

| Point | Titles belong here when |
|---|---|
| 1 Classifier | any title in `recipient.test.ts`; `SEC1 policy and adapter agree` |
| 2 Pre-accounting rejection | `SEC1 route ...` in `sec1-regression.test.ts` and in `otp/send/route.test.ts` |
| 3 Transport | `SEC1 transport ...` and `SEC1 admin ...` and `SEC1 recipients transport ...` in `sec1-transport.test.ts`; `SEC1 reserved recipients ...` and the suite title `SEC1 transport filter with the mocked transport` in `email.test.ts` |
| 4 Modal and state | every SEC1 test and suite title in `OtpModal.sec1.test.tsx` and every SEC1 OTP-off test or suite title in `ProfileForm.test.tsx` (this includes the suite title `ProfileForm: SEC1 OTP-off transition`) |
| 5 Prefill | every SEC1 prefill test in the profile `route.test.ts`, and the suite title `SEC1 profile prefill (GET)` |
| 6 Submission and notifications | `SEC1 submitted ...` in `ProfileForm.test.tsx`; `SEC1 confirmation ...`, `SEC1 notification ...`, `SEC1 recipients route ...` in the profile `route.test.ts`; also `SEC1 admin ...` and `SEC1 recipients transport ...` |
| 7 Recovery | `SEC1` titles in `members/[id]/__tests__/authorization.test.ts`; documents `SEC-1-RECOVERY.md` and `SEC-1-STAGING-PROOF-PACK.md` |

The names in packs 02-05 are the ones their PROOF tables list; **the listing from 5a (ii) is the truth**. If a name
you expected isn't in the listing, write the listing's name and say it was renamed. Suite titles are index entries, not
additional test cases.

## 6. The Part A PROOF section: append to `docs/sec1/SEC-1-PROOF.md`
Don't change groups 1-6. Add this at the end, filled in (paste real output; don't summarise it):

```markdown
# SEC-1 group 7 proof, part A: scope audit and review index (SEC1-T16a, T16d)

- Branch: sec1/p7a-review-index, branched from gitlab/hotfix/sec1 at <SHA> (contains pack 07's merge)
- Candidate audited (CAND, from our start message): <full 40-char SHA>
- Served SHA (SERVED_SHA, from our start message; checked against group 6 Part B): <full 40-char SHA>; receipt reference: <as named in the message>
- Base check: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 <CAND>` -> BASE-OK
- Machine: <...>; `git --version`: <...>
- Only read-only git commands ran. Nothing was run against staging or production. This section contains no verdict by
  anyone else.

## T16a scope audit output
<the whole pasted output of the audit script, "== 1." to the last line>

## Exceptions
<`None. Every section of the audit output above passed.` or the table: # | check section | item | what it is | handling I propose | status (OPEN or RESOLVED) | review link>

## Explanations for audit sections 9 and 10
<each hit with a one-line explanation, or `(none)` as printed>

## D2 strings
<pasted output of the d2 block of pack 08 §5b, and the three trailing greps>

## Staging receipt index and group 6 flags
<pasted output of §5a (iii)>

## All SEC1 test titles at the candidate
<pasted output of §5a (ii)>

## T16d seven-point index
Candidate `<CAND>`; whole diff: the `git diff --stat` line of audit section 7. Cite PROOF sections by the headings listed
in `proof-headings.txt` (pasted next).
<pasted proof-headings.txt>

### Decisions
| Decision | Where it lives at the candidate | Evidence |
|---|---|---|
| D1 interim recovery: documented, human-operated correction; no agent edits | `docs/sec1/SEC-1-RECOVERY.md`; `SEC1` cases in `members/[id]/__tests__/authorization.test.ts` | <titles from the listing> |
| D2 exact member-facing copy (seven strings) | `send/route.ts`, `OtpModal.tsx`, `ProfileForm.tsx` | the D2 section above |
| D3 prefill: sanitise GET defaults and the final overlay; drafts excluded | `prefillEmail` in the public member profile `route.ts` | <the `SEC1 prefill` title> |
| D4 proof environment: staging, operated by a human | group 6 section and its receipts | the receipt index above |

### The seven points
| # | Point | Tasks | Code at the candidate | Test titles (from the listing) | Red/mutation receipts (PROOF headings) | Staging receipts (group 6) |
|---|---|---|---|---|---|---|
| 1 | Classifier | T1, T2a, T5 | `src/lib/member-access/recipient.ts` (`isUnusableMemberEmail`, `codeEmailFor`); `src/lib/profile-otp-policy.ts` (`resolveTrustedProfileOtpRecipient` delegates) | <...> | <group 1 headings> | none (effect seen in browser-A) |
| 2 | Rejection before accounting | T6a, T6b, T7a-T7d, T7G | `send/route.ts` (order: supplied email, OFF return, unusable 400, disabled 503, `sendOtp`); `isEmailSendingDisabled` in `email.ts` | <...> | <group 2 headings: red receipts, T7d> | browser-A, browser-B, db-baseline, db-after |
| 3 | Transport | T3a, T3b, T4, T12c | `email.ts` (`safeSendMail` split-and-filter, `hasUsableRecipients`, `isEmailSendingDisabled`) | <...> | <groups 1, 2, 4 headings: T4 and T12 mutation receipts> | mail-results |
| 4 | Modal and state | T8a, T8b, T8c | `OtpModal.tsx`; `ProfileForm.tsx` (`handleOtpNotRequired`, `continueAfterOtpGate`, skip ref) | <...> | <group 3 headings: M1> | browser-C, browser-E |
| 5 | Prefill | T9a, T9b | public member profile `route.ts` (`prefillEmail`) | <...> | <group 3 headings: M2> | browser-C |
| 6 | Submission and notifications | T11, T12a-T12d | `ProfileForm.tsx` submitted paragraph; public member profile `route.ts` (`if (recipient) {` gate) | <...> | <group 4 headings> | browser-C, browser-E, db-after, mail-results |
| 7 | Recovery | T13a, T13b, T14a-T15c | no code; `SEC-1-RECOVERY.md`, `SEC-1-STAGING-PROOF-PACK.md`; AUTH_TEST | <...> | <groups 5, 6 headings> | recovery-D, browser-D, session-close |

Unmapped titles: <none, or the list>

Held by Kronos, not produced here: the temporary-integration receipts (T16b) and the consumer-search and contract receipts
(T16c) are posted by Kronos on this MR, and Sol's disposition is posted by Kronos. Kronos supplies receipt links, the
temporary SHA, inherited-test references, the contract reconciliation and the consumer-search results in the Part B
message, and they are copied into the Part B section of this file, not into this section. Temporary integration uses an
isolated checkout and never advances `next`.

### Carried statements (verbatim)
> Coverage limitation: `Chapter.profilePreservationRequired` stays false on every supported fresh fixture, so
> preservation-enabled browser submission and update journeys are NOT PROVEN. The transaction-local rollback probes prove
> the probes, not protected browser update compatibility. D3 covers the profile GET defaults and the final overlay only:
> old draft restoration can still reintroduce a placeholder email and remains excluded.

> Forward-acceptance obligation: after the production release, the controller forward-merges this candidate (cut from
> `ac3ac9f5`) into `next` (at `d679946c` or later), records the actual merge SHA, runs the inherited regressions on it and
> repeats the applicable staging acceptance on that exact SHA. Temporary-integration and candidate receipts do not
> substitute for it.

## Docs-only head
`git diff --stat <CAND>..HEAD`: <pasted; only docs/sec1/SEC-1-PROOF.md>
```

## 7. Commit, push, MR (Part A)
One commit (there is no code checkpoint: CAND is the code):
- Message: `docs(sec1): SEC-1 group 7 part A: scope audit and review index at <CAND short SHA>`.
- Check `git diff --stat <CAND>..HEAD` shows only `docs/sec1/SEC-1-PROOF.md`, and
  `git diff --numstat gitlab/hotfix/sec1...HEAD` ends in `0` deleted lines for it (additions only).

Push: `git push gitlab sec1/p7a-review-index`.

Open the MR:
- **Source** `sec1/p7a-review-index`, **target `hotfix/sec1`**. The GitLab form defaults to another target branch; change
  it. **Never** `main`, **never** `next`.
- Title: `SEC-1 phase 7A: candidate scope audit and MAJOR review index (SEC1-T16a, T16d)`. While any exceptions-table row
  is OPEN, the title starts with `BLOCKED: ` and the MR stays a Draft.
- Description: the acceptance card (§8) filled in, then the merge-rules checklist (§8b).
- With glab, if you use it:
  `glab mr create --source-branch sec1/p7a-review-index --target-branch hotfix/sec1 --title "SEC-1 phase 7A: candidate scope audit and MAJOR review index (SEC1-T16a, T16d)" --draft`,
  then `glab mr update <MR id> --ready --label status::ready-to-merge` only once every card line you own is complete and
  no exceptions-table row is OPEN (the table says `None`, or every row is RESOLVED with our link).

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA** (the PROOF commit);
2. the acceptance card (§8) is in the MR description with every line you own filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR;
4. the merge-rules checklist (§8b) is in the MR description with your lines ticked.

You don't need to ask anyone for a review or an approval. Our review job picks the MR up, runs the independent review and
Sol's review on your exact head SHA, and merges it into `hotfix/sec1` in the next window. If we need changes, we post
them as MR comments tied to a card line; fix them and push. A new push means we review the new head again.
**Do not merge, do not set auto-merge, do not rebase after review starts.**

After MR A is open and green, wait. We do T16b and T16c and Sol reviews. **Don't start Part B** until our follow-up message.

## 8. Acceptance card, Part A (copy into the MR description and fill in every line)
```
PACK 08 PART A (SEC-1 phase 7: scope audit T16a + review index T16d) acceptance card
Start message seen (pack 07 merged into hotfix/sec1): yes/no, link ________
CAND (from the start message): ________   `git rev-parse gitlab/hotfix/sec1` before branching: ________
SERVED_SHA (from the start message): ________   receipt reference: ________   SERVED-KNOWN printed and the `grep` on group6.md (paste): ________
PACK07-OK and GROUP6-PARTS-OK printed: yes/no   the seven headings, groups 1-5 and group 6 part A and part B (paste): ________   `git ls-tree --name-only gitlab/hotfix/sec1 docs/sec1/` (paste): ________
`git log --oneline --first-parent ac3ac9f5..gitlab/hotfix/sec1` (paste; merges of packs 02-07, any other commit named): ________
Branched from (gitlab/hotfix/sec1 SHA): ________   Head SHA (the one PROOF commit): ________
Pipeline: #____ success on head: yes/no
[ ] 1. Base: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK` prints BASE-OK (paste)
[ ] 2. MR target is hotfix/sec1 (paste the MR's "into" line); not main, not next
[ ] 3. `git diff --numstat gitlab/hotfix/sec1...HEAD` pasted: exactly one file, docs/sec1/SEC-1-PROOF.md, 0 deleted lines
[ ] 4. Audit output (pack §4a) pasted whole; sections 1, 3, 4, 5, 6, 8, 11, 12, 13 pass as in pack §4b, or each deviation is a row in line 5
[ ] 5. Exceptions table (pack §4c): "None", or one row per exception with its status (OPEN or RESOLVED) and review link. Any OPEN row: this MR is a BLOCKED Draft
[ ] 6. Audit sections 9 and 10: every hit pasted with its one-line explanation, or "(none)"
[ ] 7. D2 strings (pack §5b): the d2 output, the old-text greps and the verify-route grep pasted; counts match pack §5b
[ ] 8. Headings, SEC1 title listing and staging receipt index (pack §5a) pasted; every title mapped (pack §5c); no point empty; every receipt name indexed
[ ] 9. Seven-point index and both carried statements are in the PROOF section, the statements word for word
[ ] 10. PROOF: groups 1-6 unchanged: `git diff gitlab/hotfix/sec1...HEAD -- docs/sec1/SEC-1-PROOF.md | grep -c '^-[^-]'` prints 0 (paste); `git diff --stat <CAND>..HEAD` shows only that file (paste)
[ ] 11. MR pipeline `unit-tests` (whole suite), `lint-and-typecheck` and `build-verify` green on the head SHA
[ ] 12. (us) T16b temporary integration: temporary merge SHA, the six-file filter run, receipts labelled TEMPORARY, posted on this MR (and repeated in the Part B message): link ________
[ ] 13. (us) T16c: contract comparison and consumer-search receipt for isDummyEmail, resolveTrustedProfileOtpRecipient, pending-, .bni, posted on this MR (and repeated in the Part B message): link ________
[ ] 14. (us) Sol's MAJOR: OTP path review of CAND using this index: disposition posted on this MR: link ________
[ ] 15. (us) our checks PASS and Sol PASS on the head SHA, MR mergeable; merged into hotfix/sec1 in the next window; hotfix/sec1 pipeline green afterward
```

### 8b. Merge-rules checklist (from KHUSHI-MERGE-RULES; copy it under the card)
For `hotfix/sec1` the lines marked "(us)" are ours, not yours. Review agents review and merge. For both `next` and
`hotfix/sec1`, these gates replace the per-SHA Sasha approval requirement: pipeline green on the exact head SHA, our
checks PASS, Sol PASS, mergeable, and next window. Every changed head requires fresh review. The requirement to be up to
date with `next` does not apply to `hotfix/sec1`.
```
[ ] Pipeline green on head <sha>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-11 above (read-only git commands + MR pipeline; no staging, no local gate for this part)
[ ] status::ready-to-merge label
[ ] (us) Our checks PASS on head <sha>: <links>
[ ] (us) Sol PASS on head <sha>: <link>
[ ] (us) MR mergeable
[ ] (us) Merged in the next window; hotfix/sec1 pipeline green afterward
```

## 9. Part B: SEC1-T17, the final candidate technical gate
**Start only on our follow-up message.** It gives you: CAND_B (the full SHA to gate), the link and the exact words of Sol's
disposition, SERVED_SHA with its receipt reference, the T16b and T16c receipts (links, temporary SHA, inherited-test
references, contract reconciliation, consumer-search results), the CI excerpts of step 5, and a list of any correction
merges since Part A. Everything below runs at CAND_B.

**Step 0: branch.**
```bash
cd /g/Projects/GoGreen   # the main checkout (use its own path if yours differs); never run this step inside Part A's worktree
CAND_A=<CAND of Part A>
CAND_B=<the full SHA named in our follow-up message>
SERVED_SHA=<the full SERVED_SHA named in our follow-up message>
git fetch gitlab
git rev-parse gitlab/hotfix/sec1                       # Must print $CAND_B exactly; otherwise obtain a replacement message.
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 gitlab/hotfix/sec1 && echo BASE-OK
git grep -n "SEC-1 group 7 proof, part A" gitlab/hotfix/sec1 -- docs/sec1/SEC-1-PROOF.md && echo PARTA-OK
git worktree add .worktrees/sec1-p7b-final-gate -b sec1/p7b-final-gate "$CAND_B"
cd .worktrees/sec1-p7b-final-gate
git log -1 --format=%H   # must equal $CAND_B; "Branched from" in the MR description
CAND="$CAND_B"           # from here on, the name $CAND in sections 4a-5b means CAND_B
```
Remove Part A's worktree (`.worktrees/sec1-p7a-review-index`) now that its MR is merged (`git worktree remove
.worktrees/sec1-p7a-review-index`, run from the main checkout, not from the Part B worktree).

**Step 1: did the code change since Part A?**
```bash
git diff --name-only "$CAND_A" "$CAND_B"
```
- Only `docs/sec1/SEC-1-PROOF.md` listed: the code is unchanged since Part A. Write that in the section.
- Anything else listed: our correction merges changed the candidate, and v6 says a changed SHA invalidates the old
  receipts. Then do step 2 as written and, after it, repeat §5a and §5b at CAND_B (§5a reads the files step 2 regenerates),
  pasting them under "Part A re-check at CAND_B", and name the changed files in the section. Part A's index stays as
  merged; you add a short table of what moved.

**Step 2: scope and mutations again.** Rerun the extraction and the SERVED_SHA checks of §4a (they write `proof-at-cand.md`
and `group6.md` for CAND_B and check the SERVED_SHA of our follow-up message against group 6 Part B; skip the `SERVED_SHA=`
line, which Step 0 already set), then run the audit
script at CAND_B with the same SERVED_SHA and paste the whole output under "Scope audit at CAND_B":
```bash
bash "$HOME/sec1-scope-audit.sh" "$CAND_B" "$SERVED_SHA" 2>&1 | tee "$HOME/sec1-p7-audit/part-b-audit.txt"
```
Same pass rules as §4b and the same exceptions table (§4c). Every other non-clean item of steps 3 to 6 (a non-zero exit, a
MISSING name, a red or missing CI job, a group 6 item that is BLOCKED or FAIL, a `NOT FOUND` of step 6) is a row in that
table too, with the same OPEN and RESOLVED rules.

**Step 3: the four gate commands at CAND_B** (each on its own; write down each exit code right after it):
```bash
OUT="$HOME/sec1-p7-audit"
FILTERS=(
  "src/lib/member-access/"
  "src/lib/__tests__/email.test.ts"
  "src/lib/__tests__/profile-otp-policy.test.ts"
  "src/lib/__tests__/public-upload-access.test.ts"
  "src/lib/__tests__/s4-3-upload-svg.test.ts"
  "otp/send/route.test.ts"
  "otp/verify/route.test.ts"
  "otp-boundary.test.ts"
  "s4-3-svg.test.ts"
  "OtpModal.sec1.test.tsx"
  "[memberId]/ProfileForm.test.tsx"
  "members/[memberId]/profile/route.test.ts"
  "members/[id]/__tests__/authorization.test.ts"
)
# the filters must cover every test file the candidate touched (must print nothing)
while IFS= read -r t; do
  hit=0; for p in "${FILTERS[@]}"; do case "$t" in *"$p"*) hit=1 ;; esac; done
  [ "$hit" = 1 ] || echo "NOT COVERED BY A FILTER: $t"
done < <(grep -E '\.test\.(ts|tsx)$' "$OUT/changed.txt")

npm run lint > "$OUT/lint.txt" 2>&1;  echo "lint exit $?"
npx tsc --noEmit > "$OUT/tsc.txt" 2>&1; echo "tsc exit $?"
npm run test:unit -- "${FILTERS[@]}" > "$OUT/unit.txt" 2>&1; echo "unit exit $?"
sed -E 's/\x1b\[[0-9;]*m//g' "$OUT/unit.txt" | grep -E '(Test Files|Tests)[[:space:]]+[0-9]'   # counts only
grep -oE '[^[:space:]]+\.test\.tsx?' "$OUT/unit.txt" | sort -u                                  # test file names only
npm run build > "$OUT/build.txt" 2>&1; echo "build exit $?"
```
(`changed.txt` is the file the audit script wrote in step 2; if you ran the script from a different `SEC1_AUDIT_DIR`, use
that folder.) The four log files stay in `$OUT`. Never `tail`, paste or open-and-copy them: they hold hours, durations and
clock times. Rules:
- **Output rule for every local `npm` or `npx` command in this pack** (this step, step 4 and the retries under "If you
  get stuck"). Before executing each one, append `> "$OUT/<its own file>.txt" 2>&1` (the commands above already do; `$OUT`
  is outside the repository; packs 06 and 07 use `$HOME/sec1-local-check.txt`, here each command gets its own file so
  later steps can reread it); immediately record its exit code. Display or paste only exit codes, test/file pass, fail
  and skip counts, and filenames or test names with timing fields removed. Never display or copy raw logs. Capture each
  result before running the next command. Kronos supplies CI excerpts with the same fields removed.
- The filters are the union of the staging gate's files (REG, TRANSPORT_TEST, MODAL_TEST, FORM_TEST, AUTH_TEST), the
  regression files of T16b and acceptance card check 7 (including `public-upload-access.test.ts`, which the hotfix does
  not change and which is the control for the forward merge), and the test files whose fixtures pack 02 edited. Edits to
  existing test files count, not only new files: `src/lib/__tests__/email.test.ts` (fixture lines 93, 127, 153 and 159)
  and `src/lib/__tests__/profile-otp-policy.test.ts` (fixture line 30) are two such files. Both are in `FILTERS` and on the
  audit allow-list; `changed.txt` lists every file by name, so an edited fixture line is covered because its file is, and
  you never rely on an earlier fixture inventory to decide what the candidate edited. If the "NOT COVERED" check prints a
  file, add its path to `FILTERS`, rerun, and say so on the card; never remove a filter.
- The run must report no failed file and no skipped required case. We expect `Test Files 15 passed (15)`
  (3 under `member-access/` plus 12 single files; derived by reading, not run). Write the real number and the test file
  names the command above printed (names only, no times). If that name list comes out empty, write down the first run's
  counts, then rerun only that same unit command once with `--reporter=verbose` added and
  `> "$OUT/unit-verbose.txt" 2>&1` appended, record its exit code at once, and take the names from that file with the same
  file-name filter (`grep -oE '[^[:space:]]+\.test\.tsx?' "$OUT/unit-verbose.txt" | sort -u`); the counts must be the same.
- Any missing expected test file is BLOCKED. The 13 filters must select all 15 expected files; explaining a missing file does not pass the gate. A number above 15 means a filter also matched other files: name the extra files on the card. If a filter selects 0 files, see "If you get stuck".
- **Failures are recorded, not fixed.** This pack has no code you may change. A non-zero exit is a row in the exceptions
  table (OPEN) and a `BLOCKED:` Draft MR, with the exit code and the sanitised counts (and the names of any failing
  files, timing fields removed), never raw log lines.

**Step 4: the SEC1 cases and the names that must never disappear.**
```bash
# FILTERS and OUT come from step 3: stay in the same terminal session (or define them again)
npm run test:unit -- "${FILTERS[@]}" -t SEC1 --reporter=verbose > "$OUT/sec1-verbose.txt" 2>&1; echo "sec1 exit $?"
sed -E 's/\x1b\[[0-9;]*m//g' "$OUT/sec1-verbose.txt" | grep -E '(Test Files|Tests)[[:space:]]+[0-9]'   # counts only
grep -oE '[^[:space:]]+\.test\.tsx?' "$OUT/sec1-verbose.txt" | sort -u                                  # file names only
# every SEC1 name quoted in the PROOF file (groups 1-6) must still be listed by this run
git show "$CAND_B:docs/sec1/SEC-1-PROOF.md" | grep -oE '`SEC1 [^`]+`' | tr -d '`' | sort -u > "$OUT/proof-names.txt"
wc -l < "$OUT/proof-names.txt"
while IFS= read -r n; do
  key="${n%%\$*}"; key="${key%(}"; key="${key% ...}"
  grep -qF -- "$key" "$OUT/sec1-verbose.txt" || echo "MISSING: $n"
done < "$OUT/proof-names.txt"
```
`$label` rows of `it.each` titles are compared by the part before the `$` (the script does that). Pass: exit 0, 0 failed,
and no `MISSING` line. A `MISSING` name is explained only if a later pack renamed the test (cite the pack's PROOF
section) or the backticked text isn't a test name; otherwise it is an exception. Write the number of SEC1 cases that passed
and the per-file list.

**Step 5: CI totals (whole suite and `test:node`).** The CI `unit-tests` job runs the whole suite with
`npm run test:unit -- --maxWorkers=2 ...` **and** `npm run test:node` (`.gitlab-ci.yml:95-96`), on MR pipelines and on every
push to `hotfix/*`. Kronos supplies CI excerpts with dates, clock values and durations removed: our follow-up message
carries, for the `unit-tests` job of the `hotfix/sec1` pipeline for CAND_B:
1. the job link and the commit SHA the job ran on;
2. the closing vitest counts `Test Files  N passed (N)` and `Tests  N passed (N)`, plus any `failed` or `skipped` counts;
3. the counts of `npm run test:node`: the number in its `Running N Node unit test files.` line and the node test summary
   counts (tests, pass, fail).
Copy them into the PROOF exactly as supplied. Then check in GitLab (CI/CD, Pipelines, branch `hotfix/sec1`; the short SHA
is shown next to each pipeline; `glab ci view hotfix/sec1` shows the same pipeline if you prefer the terminal) that the
link is the `unit-tests` job of the pipeline for CAND_B and that it is green, with 0 failed. Copy nothing else from the
job page: its log lines and artifact fields hold dates, clock values and durations. If our message has no such excerpt,
write `NOT SUPPLIED: CI excerpt` in its place and tell us on the MR.
Then, **after you push MR B**, its own `unit-tests` job shows the same totals on your head; write the counts (numbers
only, typed by you, no log lines) on the card (line 9), not in the PROOF file (a file can't quote the pipeline of its own
commit). The two sets of totals must be equal because your head only adds text; if not, explain.
There is no whole-suite run on your machine. If there is no pipeline for CAND_B, or its `unit-tests` job is red or
cancelled, don't rerun the suite locally: record `BLOCKED` with the job link and tell us; we run it.

**Step 6: the retained staging criteria (quoted, not judged).** Paste, under "Retained staging criteria", from the group 6
section of PROOF at CAND_B: (a) its `## T15G gate exits` and `## T15G staging index` sections and its `T15G:` verdict
line, as recorded; if one of the three is missing, write `NOT FOUND: <the missing heading or line>` in its place and add
a row for it to the exceptions table; (b) the output of `grep -n -E 'BLOCKED|FAIL|NOT PROVEN' "$OUT/group6.md"` (rerun the
extraction of §4a on CAND_B first); (c) the audit section 13 result (SERVED_SHA vs candidate). For (a), after the
extraction of step 2:
```bash
OUT="$HOME/sec1-p7-audit"
# 0 lines for a name means NOT FOUND
for h in '## T15G gate exits' '## T15G staging index' 'T15G:'; do
  printf '%-24s %s lines\n' "$h" "$(grep -c -F -- "$h" "$OUT/group6.md")"
done
# the two sections, each up to the next heading
for h in '## T15G gate exits' '## T15G staging index'; do
  awk -v h="$h" 'index($0, h) == 1 {p=1; print; next} /^# / || /^## / {p=0} p' "$OUT/group6.md"
done
# the verdict line
grep -n -F -- 'T15G:' "$OUT/group6.md"
```
Then write one of two sentences. Choose solely from the staging index's FAIL/BLOCKED counts and list and the `T15G:`
verdict line. If FAIL and BLOCKED are both 0, their list is empty and the verdict is exactly `T15G: PASS`, write `The
group 6 T15G staging index lists 0 FAIL and 0 BLOCKED and the verdict T15G: PASS; the only NOT PROVEN item is the carried
coverage limitation.` Otherwise write `The group 6 T15G staging index lists these FAIL or BLOCKED items or this verdict:
...` and stop treating the gate as clean. Record each exception under §4c (the MR stays a `BLOCKED:` Draft while a row is
OPEN). Missing sections remain exceptions under (a). Gate exits are copied evidence and do not select this sentence. The
lines of (b) are context; paste them without judging them. You don't decide whether staging passed; you show what is
written there. Remove prohibited timing fields before copying; if a line you copy contains a date, a clock value or a
duration, copy it without that part and tell us on the MR.

**Step 7: Sol's disposition and the T16b/T16c receipts (input).** Paste the link and the exact words from our follow-up
message under "Sol disposition". Add nothing, interpret nothing, and never type PASS yourself. Copy the T16b and T16c
receipts from the same message under "T16b and T16c receipts" in the same way. For any item the message lacks, write
`NOT SUPPLIED: <item>` in its place and tell us on the MR; a missing receipt keeps T18 open and is not yours to fill.

**Step 8: append the Part B section to `docs/sec1/SEC-1-PROOF.md`** (groups 1-6 and part A stay word for word):

```markdown
# SEC-1 group 7 proof, part B: final candidate technical gate (SEC1-T17)

> Coverage limitation: `Chapter.profilePreservationRequired` stays false on every supported fresh fixture, so
> preservation-enabled browser submission and update journeys are NOT PROVEN. The transaction-local rollback probes prove
> the probes, not protected browser update compatibility. D3 covers the profile GET defaults and the final overlay only:
> old draft restoration can still reintroduce a placeholder email and remains excluded.

- Branch: sec1/p7b-final-gate, branched from gitlab/hotfix/sec1 at <CAND_B>
- Candidate gated (CAND_B): <full 40-char SHA>; part A audited <CAND_A>; `git diff --name-only <CAND_A> <CAND_B>` -> <only docs/sec1/SEC-1-PROOF.md | the list, and the re-check below>
- Base check: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 <CAND_B>` -> BASE-OK
- Served SHA (SERVED_SHA, from our follow-up message; checked against group 6 Part B): <full 40-char SHA>
- Machine: <...>; `node -v`: <...>
- This section records technical results only. It records no owner decision, no release and no production fact.

## Sol disposition (pasted from our follow-up message; I wrote none of it)
<link and exact words>

## T16b and T16c receipts (supplied by Kronos in the follow-up message; copied, none produced by me)
- T16b temporary integration (TEMPORARY; never candidate or actual-forward evidence): temporary SHA <...>; receipt links <...>; inherited-test references <...>
- T16c contract reconciliation <...>; consumer-search results (isDummyEmail, resolveTrustedProfileOtpRecipient, pending-, .bni) <...>
- Any item the message lacked: `NOT SUPPLIED: <item>` (a missing receipt keeps T18 open)

## Part A re-check at CAND_B (only if the code changed since part A)
<pasted §5a and §5b output, and what moved; or `Not needed: the code is unchanged since part A.`>

## Scope audit at CAND_B
<whole audit output, then `None. ...` or the exceptions table>

## Gate exits at CAND_B
| Command | Exit | Result (exit code and sanitised counts only; no log lines) |
|---|---|---|
| npm run lint | 0 | exit code only |
| npx tsc --noEmit | 0 | exit code only |
| npm run test:unit -- <the 13 filters of pack 08 §9 step 3> | 0 | Test Files <real N> passed (<real N>), 15 expected / Tests <real N> passed (<real N>); no skipped required cases; any missing expected test file is BLOCKED |
| npm run build | 0 | exit code only |
Filter coverage check (must print nothing): <pasted>
Files in the run: <the test file names the run reported, names only>

## Named SEC1 cases (verbose -t SEC1 run) and continuity
<the counts of the verbose run (the Test Files and Tests lines only): number of SEC1 cases passed, 0 failed; the file names>
Names quoted in groups 1-6 that this run no longer lists: <none, or each with its explanation>

## CI totals (whole suite and test:node)
- Pipeline on CAND_B (branch hotfix/sec1): <link>; job `unit-tests` <link>; commit <SHA>
- Vitest (counts as supplied by Kronos; no dates, clock values or durations): <Test Files N passed (N) / Tests N passed (N)>; failed <0>; skipped <n>
- test:node (counts as supplied by Kronos): <Node unit test files N; tests, pass, fail>
- The pipeline of the MR head is on the MR card (line 9).

## Retained staging criteria (from the group 6 section; quoted, not judged)
<the `## T15G gate exits` and `## T15G staging index` sections and the `T15G:` verdict line of group 6 Part B, as recorded (or `NOT FOUND: <name>`); the BLOCKED|FAIL|NOT PROVEN lines; audit section 13 result>
<one of the two sentences of pack 08 §9 step 6>

## Result
- Gate commands: <all four exit 0 | not all: which>
- Scope and mutations at CAND_B: <clean | exceptions listed above>
- CI whole suite and test:node on CAND_B: <green, totals above | BLOCKED: reason>
- Staging criteria carried: <as quoted above>
- Sol disposition: <as pasted above>
- Not recorded here, and not mine to record: RELEASE_SHA and the exact-SHA staging acceptance on it, owner exact-SHA
  release go, production release, forward merge, actual-SHA regressions and staging acceptance (SEC1-T18).

## Docs-only head
`git diff --stat <CAND_B>..HEAD`: <pasted; only docs/sec1/SEC-1-PROOF.md>

# SEC-1 group 7 proof, T18 downstream closure (pending; not part of any Khushi MR)
Human step—Kronos: complete T18 through a reviewed documentation MR after downstream receipts exist, recording separate technical, authorization, release and integration statuses. Missing receipts keep T18 open.
RELEASE_SHA and the exact-SHA staging acceptance on it, the owner exact-SHA release go with the limitation acknowledged,
the production release receipt, the actual forward-merge SHA with its regression and staging acceptance receipts, and the
final human closure are collected by Kronos after this section merges. Status: pending downstream.
```

## 10. Commit, push, MR (Part B)
One commit, docs only:
- Message: `docs(sec1): SEC-1 group 7 part B: final candidate gate at <CAND_B short SHA>`.
- Check `git diff --stat <CAND_B>..HEAD` shows only `docs/sec1/SEC-1-PROOF.md`.

Push: `git push gitlab sec1/p7b-final-gate`.

Open the MR: source `sec1/p7b-final-gate`, **target `hotfix/sec1`** (never `main`, never `next`). Title:
`SEC-1 phase 7B: final candidate technical gate (SEC1-T17)`; with a `BLOCKED: ` prefix and Draft while any exceptions-table
row is OPEN (a Result item that isn't clean is such a row, §9 step 2). Description: the Part B card below, then §8b with
"My proof: lines 1-15". With glab:
`glab mr create --source-branch sec1/p7b-final-gate --target-branch hotfix/sec1 --title "SEC-1 phase 7B: final candidate technical gate (SEC1-T17)" --draft`,
then `glab mr update <MR id> --ready --label status::ready-to-merge` once every line you own is complete and no
exceptions-table row is OPEN. The reporting rule of §7 applies unchanged (green on the exact head SHA, card filled, label,
checklist).

### Acceptance card, Part B
```
PACK 08 PART B (SEC-1 final candidate technical gate T17) acceptance card
Follow-up message seen (Sol disposition recorded): yes/no, link ________
CAND_B (from the message): ________   `git rev-parse gitlab/hotfix/sec1` before branching: ________   PARTA-OK printed: yes/no
SERVED_SHA (from the message): ________   receipt reference: ________   SERVED-KNOWN printed and the `grep` on group6.md (paste): ________
CAND_A (Part A): ________   `git diff --name-only <CAND_A> <CAND_B>` (paste): ________
Branched from (gitlab/hotfix/sec1 SHA): ________   Head SHA (the PROOF commit): ________
Pipeline: #____ success on head: yes/no
[ ] 1. Base: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK` prints BASE-OK (paste)
[ ] 2. MR target is hotfix/sec1 (paste the MR's "into" line); not main, not next
[ ] 3. `git diff --numstat gitlab/hotfix/sec1...HEAD` pasted: exactly one file, docs/sec1/SEC-1-PROOF.md, 0 deleted lines
[ ] 4. Scope audit at CAND_B (pack §9 step 2): whole output pasted; sections pass as in pack §4b, or each deviation is a row in the exceptions table
[ ] 5. Gate at CAND_B: lint, tsc, test:unit (the 13 filters; `Test Files 15 passed (15)` expected, the real N, the file names and the
       `Tests` line written down, no skipped required cases, a missing expected test file is BLOCKED), build: all exit 0
       (paste each exit code, and for test:unit the sanitised counts and file names only, timing fields removed; never raw log lines)
[ ] 6. Filter coverage check printed nothing (paste), or the added filter is named
[ ] 7. Verbose -t SEC1 run: 0 failed, count and per-file list pasted; the continuity loop printed no MISSING (paste), or each explained
[ ] 8. CI on CAND_B (hotfix/sec1 push pipeline): job link, SHA, vitest and test:node counts as supplied in our message (paste; no dates, clock values or durations)
[ ] 9. CI on this MR's head: `unit-tests` totals written as numbers only, equal to line 8 or explained; `lint-and-typecheck` and `build-verify` green
[ ] 10. Retained staging criteria quoted from group 6 (pack §9 step 6): its `## T15G gate exits` and `## T15G staging index` sections and its `T15G:` verdict line as recorded (or `NOT FOUND` with an exceptions-table row), the BLOCKED|FAIL|NOT PROVEN lines and audit section 13 pasted; the step 6 sentence chosen only from the staging-index FAIL/BLOCKED counts and list and the T15G verdict line
[ ] 11. The coverage limitation is the first thing in the Part B section, word for word (paste the quoted lines)
[ ] 12. Sol's disposition pasted exactly as we sent it, with the link; I wrote none of it
[ ] 13. PROOF: groups 1-6 and part A unchanged (`git diff gitlab/hotfix/sec1...HEAD -- docs/sec1/SEC-1-PROOF.md | grep -c '^-[^-]'` prints 0, paste); `git diff --stat <CAND_B>..HEAD` shows only that file (paste); T18 heading present, "pending downstream"
[ ] 14. Result section filled; nothing in it states an owner, production or integration outcome
[ ] 15. T16b and T16c receipts copied from our follow-up message into the PROOF section (links, temporary SHA, inherited-test references, contract reconciliation, consumer-search results), or `NOT SUPPLIED: <item>` written for each missing item (paste the section)
[ ] 16. (us) our checks PASS and Sol PASS on the head SHA, MR mergeable; merged into hotfix/sec1 in the next window; hotfix/sec1 pipeline green afterward
[ ] 17. (us) T18 downstream closure: RELEASE_SHA and its exact-SHA staging acceptance, owner exact-SHA go, production release, forward merge into next, actual-SHA regressions and staging acceptance, final closure. Human step—Kronos: reviewed documentation MR after downstream receipts exist. Not part of this MR
```
Merge-rules checklist (§8b), with the line "My proof: acceptance card lines 1-15 above (tests on my machine + MR pipeline; no
staging for this pack)".

## 11. What "done" means
Part A is done when all of these are true:
- the MR is open from `sec1/p7a-review-index` to `hotfix/sec1`, its pipeline is green on the head SHA;
- card lines 1-11 are filled with pasted evidence, no exceptions-table row is OPEN (the table says `None`, or every row is
  RESOLVED with our link; otherwise the MR is a `BLOCKED:` Draft), and the §8b lines you own are ticked;
- the label `status::ready-to-merge` is on it (not on a `BLOCKED:` Draft);
- the only file changed is `docs/sec1/SEC-1-PROOF.md`.

Part B is done when the same holds for `sec1/p7b-final-gate` with card lines 1-15. Anything less is **not done** and not
ready to merge: the review job marks it CHANGES NEEDED. Nothing here releases anything: SEC1-T18 and the owner's go are
downstream and are ours.

## If you get stuck
- **If the audit script prints an error** (not a finding): `bash -n "$HOME/sec1-scope-audit.sh"` must print nothing; run it
  from inside the worktree; `git fetch gitlab` if a SHA is unknown; re-save the file with LF line endings. Paste the error
  if it persists. Don't edit the script's lists.
- **If `hotfix/sec1` doesn't contain pack 07** (a group 1-5 heading or a group 6 part A or part B heading is missing from
  the heading grep, `PACK07-OK` or `GROUP6-PARTS-OK` doesn't print, files are missing from `ls-tree`, `BASE-OK` doesn't
  print, or `git rev-parse` doesn't match our message): stop. Don't branch from anything else. Post the
  outputs of the §2 commands to us.
- **If audit section 3, 4, 5, 6, 8, 11, 12 or 13 has a finding:** it is an exception row, not yours to fix. Don't change
  the allow-list, the must-be-empty list or any marker so that it passes. Push a Draft MR titled `BLOCKED: ...` with the
  PROOF section written as far as it goes, the exceptions table filled (each new row OPEN), and the exact output. We rule on
  each row on the MR (accept it, or a fix goes to the right pack). Retain every exception with OPEN or RESOLVED status and its review link. Apply readiness only when no exception remains OPEN and required rechecks pass. Review agents decide resolutions; Khushi never deletes findings or changes audit lists to obtain a pass.
  A `BLOCKED:` Draft is incomplete and never merges. Do not start pack 16 or apply `status::ready-to-merge` while any row is OPEN.
- **If SERVED_SHA is missing from our message, is not a known commit, or does not appear in group 6 Part B (the checks of
  §4a):** don't search group 6 for a SHA and don't use a receipt digest. Run the audit without the extra argument and add
  an exception row "SERVED_SHA not given / not found in group 6 Part B". The staging evidence can't be tied to the
  candidate until we answer.
- **If a Vitest file filter selects 0 files:** rerun only that file once with its full path and the appropriate
  `--project dom` or `--project node`. Redirect both output streams to `$HOME/sec1-p7-audit/filter-retry.txt` and
  immediately record the exit code. Display only sanitised counts and filenames using §9 step 3's filters. Record the
  working filter on the card. Never widen the run to the whole suite. (The bracketed `"[memberId]/ProfileForm.test.tsx"`,
  `"members/[memberId]/profile/route.test.ts"` and `"members/[id]/__tests__/authorization.test.ts"` are plain substrings of
  the path.) For example:
  ```bash
  npx vitest run --project dom "src/app/profile/[token]/[memberId]/ProfileForm.test.tsx" > "$HOME/sec1-p7-audit/filter-retry.txt" 2>&1; echo "retry exit $?"
  sed -E 's/\x1b\[[0-9;]*m//g' "$HOME/sec1-p7-audit/filter-retry.txt" | grep -E '(Test Files|Tests)[[:space:]]+[0-9]'   # counts only
  grep -oE '[^[:space:]]+\.test\.tsx?' "$HOME/sec1-p7-audit/filter-retry.txt" | sort -u                                  # file names only
  ```
- **If lint, tsc, a test or the build fails at CAND_B:** don't change anything. Rerun only the failing file once to see
  whether it is environmental (output to a file under `$OUT`, exit code recorded at once, per the output rule of §9 step 3),
  write both exit codes and both sets of sanitised counts (and the names of the failing files, timing fields removed;
  never raw log lines, which hold hours, durations and clock times), record it as an exceptions-table row (OPEN) and push
  the `BLOCKED:` Draft. We only ever ask for counts and names; never paste raw log lines. This pack has no file you may
  fix.
- **If CI has no pipeline for CAND_B, or its `unit-tests` job is red, cancelled or missing `test:node` output:** record
  `BLOCKED`, paste the job link, don't rerun the whole suite locally (host capacity rule). We run it.
- **If `git diff --check` lists files from earlier packs:** that is a finding, an exception row; the earlier packs' files
  are not yours to change.
- **If Sol's disposition (follow-up message) names findings:** the message also names what we changed and the new CAND_B. Do
  step 1's "anything else listed" path; don't interpret the findings.
- **If the continuity loop prints MISSING for a name you can't explain:** exception row. Never edit, rename or skip a test.
- Don't change the design to make a check pass: not the lists in the script, not the carried statements, not the wording
  of the exceptions rule, not the order of Part A before Part B.
- Don't write PASS, approved, released or merged for anyone else, in any file or in the MR text.

---

## Controller notes (for us, not Khushi)
Checked read-only at `ac3ac9f5`, `d679946c` and `b50071e3` (`git show` / `git grep` / `git diff` between commits); nothing was run
except the audit script's syntax test against `b50071e3` (read-only; its output was not used) and `git merge-file` on file
copies outside the repository for the second conflict of N1.

**N1. Forward merge: `src/lib/public-upload-access.ts` (the one conflict between `ac3ac9f5` and `next`) and one test-file conflict from the candidate.** With `gitlab/next` = `b50071e3`, Sol's card
update says `git merge-tree --write-tree ac3ac9f5 b50071e3` exits 1 with exactly one conflict, in this file. Reading the
three versions agrees: `ac3ac9f5` and `b50071e3` differ in this file only at lines 34 and 36 (2 insertions, 2 deletions),
and the test file `src/lib/__tests__/public-upload-access.test.ts` is identical on both (no conflict there).

| Line | `ac3ac9f5` (main) | `b50071e3` (next) |
|---|---|---|
| 34 | `const id = session.user.chapterId;` | `const targetChapterId = canonical ? segments[0] : session.user.chapterId;` |
| 36 | `if (id && (await authorizeChapterAction(session, id, "member.read")).ok) { scopes.add(id); sessionScopes.add(id); }` | `if (targetChapterId && (await authorizeChapterAction(session, targetChapterId, "member.read")).ok) { scopes.add(targetChapterId); sessionScopes.add(targetChapterId); }` |

Rule (the card's resolution): **take next's line 36 and change nothing else.** Why not main's line: from the merge base
(`60feeb11`) next changed lines 34 and 36 while main changed only line 36 (plus the `sessionScopes` declaration and the
imported-photos block, which next also contains, so those merge cleanly). Line 34 therefore merges automatically to next's
`targetChapterId`, and main's line 36 would reference an `id` that is out of scope (a `tsc` error; derived by reading, not compiled) and drop the
canonical-chapter target selection.

Resolving only the markers is not enough when the unsafe block merges automatically. At `d679946c` next still carried
!493's pending/draft authorization (lines 19-34: `profileSubmission.findFirst`, `JSON.stringify(submission.submittedData)`,
the draft lookup with `draftStr.includes(url)`), outside the conflict hunk, so it merges in silently. At `b50071e3` it is gone:
commit `1d117e9b` ("fix(profile): remove public pending and draft media authorization and upload draft link"), merged by
`41f67944`. How to check the actual forward-merge result before accepting it:
1. `git diff <NEXT_PRE_MERGE_SHA> <FORWARD_SHA> -- src/lib/public-upload-access.ts src/lib/__tests__/public-upload-access.test.ts` prints nothing. This holds while the hotfix leaves both files alone (pack 08's audit section 4 guarantees it) and next already contains main's hunks (true at `b50071e3`).
2. `git show <FORWARD_SHA>:src/lib/public-upload-access.ts | grep -nE "profileSubmission|JSON\.stringify|draft"` prints nothing. The three `.includes(` hits (lines 9, 29, 58: a layout-root array, the session-cookie name, the members/products array) are benign; the unsafe one is `JSON.stringify(...).includes(url)`.
3. The card's check 7: the two `git show`s, `git merge-base --is-ancestor $RELEASE_SHA $FORWARD_SHA` and `$NEXT_SHA $FORWARD_SHA`, and the six-file regression filter run in the forward-merge checkout.

If the forward-merge target is an older `next` that still has !493's block, use the card's historical two-part resolution
(replace the canonical block with main's exact published-profile check and drop both pending/draft lookups; resolve the
session hunk with `targetChapterId` plus `sessionScopes`; replace the two incoming "allows canonical media referenced..."
tests with denial tests for pending, retained-draft, free-text and longer-path cases).

**Second expected conflict, from the candidate: `src/app/api/public/[token]/members/[memberId]/profile/route.test.ts`.**
Both sides insert at its end after `60feeb11`: `next` (`b50071e3`) and `ac3ac9f5` carry the same 90-line `foreign media
guard on submit` block (the file is the same blob on both, so `merge-tree ac3ac9f5 b50071e3` cannot show this conflict),
and the candidate differs from that block in two places: one fixture line inside it (pack 02 changes `sasha@example.com`
to `sasha@company.co.in`, line 227 at `ac3ac9f5`) and the SEC1 blocks of packs 04 and 05 appended after it. Derived with
`git merge-file` on copies of the `60feeb11`, `b50071e3` and `ac3ac9f5` versions plus a model of the candidate, not run on
the real candidate: exit 2, two hunks (the fixture line, then the end of the file); the same run with only the appended
block as the candidate's change gives exit 1, one hunk. Resolution: keep next's lines, take the candidate's side for that
one fixture line, then the SEC1 blocks unchanged. The file then equals the candidate's, so `git diff <RELEASE_SHA>
<FORWARD_SHA> -- "src/app/api/public/[token]/members/[memberId]/profile/route.test.ts"` prints nothing (true while `next`
still has this file as at `b50071e3`; if its copy differs, stop for review). Run that file and the six-file filter in the
same checkout. Any other conflict stops for review.

**N2. T16b (us).** Temporary merge of CAND into `next` (`d679946c` or later). First run `mkdir -p "$HOME/sec1-p7-audit"`. Then
`npm run test:unit -- src/lib/member-access/recipient.test.ts src/lib/member-access/sec1-regression.test.ts src/lib/member-access/sec1-transport.test.ts "src/app/profile/[token]/[memberId]/OtpModal.sec1.test.tsx" "src/app/profile/[token]/[memberId]/ProfileForm.test.tsx" src/lib/__tests__/public-upload-access.test.ts > "$HOME/sec1-p7-audit/t16b-unit.txt" 2>&1; echo "t16b exit $?"`
(the card's six files; v6 lists five). After the test command, display only sanitised counts and filenames using §9 step 3's
filters against `t16b-unit.txt`; never display or copy raw logs. Receipts name the temporary merge SHA and say TEMPORARY; they are never reused as
candidate or actual-forward evidence. The temporary merge hits both N1 conflicts. Make it in an isolated checkout; it never advances
`next`. The receipt links, temporary SHA and inherited-test references go to Khushi in the Part B message.

**N3. T16c (us) consumer-search starting points at `ac3ac9f5`** (lines will have moved on the candidate; search by text):
- Duplicate "is this a placeholder" validators: `profile-otp-policy.ts:31-42` (trim, lower-case, `pending-` prefix, one regex; now a delegate); public member profile `route.ts:93` and `:153` (`startsWith("pending-")`, replaced by `prefillEmail`); transport `isDummyEmail` `email.ts:14-26`.
- Whole-list suppression: `isDummyEmail` uses `recipients.some(...)` (`email.ts:16`), so one reserved address suppressed the whole dispatch (`email.ts:49`) and the admin/settings prechecks (`:526`, `:735`, `:741`, `:746`). After SEC-1, `isDummyEmail(` should have one hit in `email.ts` (its definition; pack 05's marker, audit section 8).
- Callers of `resolveTrustedProfileOtpRecipient`: `api/profile/[token]/route.ts:81,154,186`; `api/profile/upload/route.ts:87,103`; `.../profile/draft/route.ts:99,215,249`; `.../profile/review-decision/[submissionId]/ack/route.ts:41,58`; `.../profile/route.ts:65,194,230`; `.../profile/status/route.ts:66`; `otp/send/route.ts:60`; `otp/verify/route.ts:67`; `public/[token]/upload/route.ts:96`; `upload/transcodes/[jobId]/route.ts:79`. After SEC-1 a `.bni` or reserved-domain member gets `recipient = null` in all of them (grants unavailable on ON chapters; OFF chapters unaffected).
- `.bni` producer: `api/internal/bni-fetch/submit/route.ts:411` and `:1024` (`first.last@kronos.bni`). The pattern `.bni` as plain text also matches `prisma.bniCredential`; use `\.bni\b`.
- Contract text: `detailed/00-SHARED-INTERFACES.md` section 2.6 (`isUnusableMemberEmail(email: unknown): boolean`, `codeEmailFor(member: { email: unknown }): string | null`); the planning-folder edit, if any, is ours.

**N4. T18 (us and the owner).** Owner exact-SHA go acknowledging the coverage limitation, production release receipt,
forward merge (N1), actual-SHA regressions and staging acceptance on that SHA, final closure; v6 "Later bundle for T18".
Pack 08 leaves only the pending heading; Kronos writes T18 up in a reviewed documentation MR after the downstream receipts
exist (separate technical, authorization, release and integration statuses; missing receipts keep T18 open). RELEASE_SHA
is the final pack 08 merge commit on `hotfix/sec1` (Plan gaps, item 2).

**N5. Start messages we owe.** First: pack 07 merged, full CAND, and the validated full SERVED_SHA with its receipt
reference. Follow-up: Sol's disposition recorded (link and exact words), full CAND_B, SERVED_SHA again, the T16b and T16c
receipts (links, temporary SHA, inherited-test references, contract reconciliation, consumer-search results), the CI
excerpts for CAND_B's `unit-tests` job with dates, clock values and durations removed, and the correction merges since the
first message, if any.

## Plan gaps found while writing (for reviewers, not Khushi)
1. **Two MRs for one pack.** v6 orders T17 after Sol's disposition, and Sol reviews after T16d. A single MR would change
   its head after review started (and "every changed head requires fresh review"). The pack therefore has Part A (T16a,
   T16d) and Part B (T17). If you prefer one MR held as a Draft until Sol answers, §9 and the cards collapse; say so.
2. **Which SHA the owner's exact-SHA go names: RELEASE_SHA, the final pack 08 merge commit on `hotfix/sec1`. The go and the staging acceptance on it are human steps.** Human step—Kronos/owner: freeze RELEASE_SHA as the final pack 08 merge commit on hotfix/sec1. Before owner authorization, obtain the required Sol disposition, T17 evidence and R1 staging acceptance tied to RELEASE_SHA. Kronos or the owner operates staging; next remains frozen throughout that session. Subsequent integrations use reviewed merge commits. Documentation-only equivalence does not substitute for exact-SHA evidence. (The pack still records the docs-only head checks and audit section 13; they support the audit, they are not that evidence. Naming: pack 07 calls the hotfix SHA it deployed to staging `STAGED_SHA` (equal to `SERVED_SHA` under its route R1) and its receipts are on that SHA; here `RELEASE_SHA` is the final pack 08 merge commit, which can differ from `STAGED_SHA`, and the redeploy and staging acceptance on `RELEASE_SHA` are a later session than the one pack 07 records and re-verify the build.)
3. **Packs 06 and 07 exist; the pack uses their written headings and receipt structure.** The allow-list (26 files) is
   exactly the union of the "Files you may change" tables of packs 02 to 07 (compared in memory), so
   `SEC-1-RECOVERY.md`, `SEC-1-STAGING-PROOF-PACK.md` and the authorization test file are on it; pack 02's stricter
   `MAILBOX_SYNTAX` changed no file list. The headings are `# SEC-1 group 1 proof` to `# SEC-1 group 5 proof` (one each)
   and **two** group 6 headings, `part A` and `part B` (pack 07), seven in all for six groups. The receipt names are pack
   07's F1 list: the five prerequisite receipts (`deployment-manifest`, `unpark`, `operator-validation`,
   `fixture-manifest`, `session-auth`), `browser-A..E`, `reset-A..E`, `db-baseline`, `db-after`, `db-protections`,
   `mail-results`, `recovery-D`, `session-close`. §9 step 6 cites three more names of group 6 Part B from pack 07 §7d: the
   headings `## T15G gate exits` and `## T15G staging index` and the `T15G:` verdict line; a missing one is a `NOT FOUND`
   exception row, never a silent pass. Packs 06 and 07 may still change: if a later change to either alters a file
   list, a heading or a receipt name, update the allow-list, the §2 checks and the §5a loop first. A mismatch only creates
   exception rows, not silent passes.
4. **Where the served SHA comes from (resolved in this pack).** Not from a search of group 6: its receipt digests are long hex strings
   too. Human step—Kronos: the start messages carry the validated full SERVED_SHA and its receipt reference; Khushi checks
   it against group 6 Part B's served-SHA field (pack 07 records it in the `## T15G staging index`) and passes it to the
   audit (section 13). If it is missing or does not match, the pack records an exception and we answer.
5. **"Switch changes" is undefined in v6 T16a.** The pack reads it as any change to the kill switch, the OTP setting, the
   signing key or `process.env` in non-test source (audit section 10, explained hit by hit) plus the live-marker checks.
   Confirm or replace.
6. **Pack 04's card line 7** says the old string `registered email` "must print nothing in src", but
   `src/components/settings/ProfileOtpCard.tsx:44` (an admin settings card) contains "member's registered email code" at
   `ac3ac9f5`. As worded, that grep prints one hit. This pack scopes the same check to `OtpModal.tsx` and
   `ProfileForm.tsx`; pack 04 should do the same.
7. **T17 "totals" come from CI, not from a local whole-suite run** (host capacity rule; the CI job also runs
   `npm run test:node`, `package.json:32`, which v6 doesn't name). The totals are cited from the `hotfix/sec1` push
   pipeline at CAND_B and from the MR pipeline (a file can't quote its own commit's pipeline, hence card line 9). Kronos
   supplies the CAND_B excerpt with dates, clock values and durations removed; Khushi writes her own MR's totals as numbers
   only (owner rule: no timing fields). If CI can't be used, we run the suite, not Khushi (facts A31).
8. **No predicted test totals; the file count is a hard expectation.** The filtered gate expects `Test Files 15 passed (15)`
   (derived by reading: the 13 filters select the 14 allow-listed test files plus the unchanged
   `public-upload-access.test.ts`). A missing expected file is BLOCKED, never explained away. Test counts per file depend
   on packs 06 and 07; the pack checks continuity instead (every `SEC1` name quoted in groups 1-6 is still listed, no
   `it/test` line lost, no skip/only/todo added, and a deleted allow-listed file fails audit section 5).
9. **Vitest bracket filters were not run** (carried from packs 04 and 05); the stuck rule covers a 0-file selection.
10. **T16b and T16c receipts (resolved in this pack).** Kronos supplies the receipt links, temporary SHA, inherited-test references,
    contract reconciliation and consumer-search results in the Part B message, and Khushi copies them into the Part B PROOF
    section. They come from Kronos and from a checkout she does not have, so she copies and never runs them. Temporary
    integration uses an isolated checkout and never advances `next`. A missing item is written `NOT SUPPLIED` and keeps T18
    open.
11. **`git diff --check` on markdown and line endings** may flag earlier packs' documents (trailing spaces, CRLF). It is
    reported as an exception, not fixed here; the fix would be a small separate change we assign.
12. **T18 (resolved in this pack).** Human step—Kronos: complete T18 through a reviewed documentation MR after downstream receipts exist, recording separate technical, authorization, release and integration statuses. Missing receipts keep T18 open. Pack 08 itself leaves only the "pending downstream" heading (facts finding, section 7.6); the Kronos MR is not a Khushi pack.
13. **The audit script is new and untested on a real candidate.** It was syntax-run once, read-only, against `b50071e3`
    (it flagged the expected non-SEC-1 files, proved `BASE-FAIL` for a non-descendant, and the marker and test-count
    sections ran); its pass criteria are derived from packs 02-05 as written, and its allow-list from packs 02-07. If Sol changes any of
    those packs, update the marker lines and the allow-list first. After the review corrections it was checked again with
    `bash -n` and run read-only against `b50071e3` as a non-candidate (section 5 listed exactly the nine allow-listed files
    that do not exist before packs 02 to 06, and `must-exist.txt` equalled `allow.txt`); the PACK07-OK predicate, the group 6
    extraction and the count and name filters of §9 were run in memory on sample text. Nothing was run on a real candidate.
14. **Test-fixture edits to existing files (round 2).** When pack 02's MR (!504) merged, the review noted that the PROOF
    fixture inventory omitted five fixture edits: `src/lib/__tests__/email.test.ts` lines 93, 127, 153 and 159, and
    `src/lib/__tests__/profile-otp-policy.test.ts` line 30 (the 23 listed entries were right). This pack never compares the
    candidate against such an inventory: the audit works on file names from `git diff --name-only` (sections 3, 5, 12 and 14)
    and the gate filters must cover every touched test file (§9 step 3), so those edits are covered because both files are on
    the 26-file allow-list (unchanged) and in `FILTERS`. The wording of §4b row 14 and §9 step 3 now says so, with those two
    files as the example. At `ac3ac9f5` the five lines are addresses on `example.com` and `example.test` (reserved
    domains the new classifier treats as unusable), which is why pack 02 had to edit them.
