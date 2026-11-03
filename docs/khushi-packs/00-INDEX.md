# Khushi's task packs: index

**Target: the default slides and assignments, merged into `next`: export and print of a chapter's assignments (D3a, D3b), the first-time defaults setup (D1), starter layouts (D2), the sample deck with placeholder holders (D4), the demo chapter and sales deck (D5) and copying a template chapter's setup (D6). The security work, the bug fixes 14-15 and the role-list change (10) are on hold. No date is set yet; we agree one with you after the first pack has merged.**

Work through these **in order**. Each pack is self-contained: branch, files, the exact change, tests, an acceptance
card and what "done" means. Our review agents check, review and merge your MRs. You never merge.

**This index is live.** The rows marked "being written" or "needs plan sign-off first" become full packs as each one
passes our review. Every time a pack is added you get the new pack plus an updated copy of this index; the newest
copy always wins. Keep building whatever is READY. We keep the next pack ready before you reach it.

There is **one lane** now (a worktree under `.worktrees/`, sharing the main `node_modules`): the default slides and
assignments, in this order: **D3a** (D3b when we release it), then **D4**, **D1**, **D2**, **D5**, **D6**. Packs marked
"on hold" are not yours yet: don't start them and don't push to their open MRs. The security lane (A) is paused.
D1, D2 and D6 touch the same files, so they go one after the other.

| # | Lane | Pack | Branch from → MR target | Depends on | Merge window | State |
|---|---|---|---|---|---|---|
| 01 | B | [!491 follow-up: signup empty-body check](01-491-signup-empty-body.md) | `gitlab/next` → `next` | nothing | next window | MERGED |
| 02 | A | [SEC-1 phase 1: shared email rule and mail transport](02-sec1-p1-rule-transport.md) | `gitlab/hotfix/sec1` (you create it from `ac3ac9f5`) → `hotfix/sec1` | 01's MR is open (approved base SHA `ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85`) | next window | MERGED |
| 03 | A | [SEC-1 phase 2: OTP send route and harness (T6a-T7G)](03-sec1-p2-otp-route-harness.md) | `hotfix/sec1` → `hotfix/sec1` | 02 merged | next window | **ON HOLD: paused by the owner for now; don't start it**; your open MR stays as it is, don't push to it |
| 04 | A | [SEC-1 phase 3: OTP modal, parent state and prefill](04-sec1-p3-modal-prefill.md) | `hotfix/sec1` → `hotfix/sec1` | 03 merged | next window | **ON HOLD: paused by the owner for now; don't start it** |
| 05 | A | [SEC-1 phase 4: submissions and notifications](05-sec1-p4-notifications.md) | `hotfix/sec1` → `hotfix/sec1` | 04 merged | next window | **ON HOLD: paused by the owner for now; don't start it** |
| 06 | A | [SEC-1 phase 5: recovery procedure, correction tests and the offline staging pack](06-sec1-p5-recovery-pack.md) | `hotfix/sec1` → `hotfix/sec1` | 05 merged | next window | **ON HOLD: paused by the owner for now; don't start it** |
| 07 | A | [SEC-1 phase 6: the staging pack and the staging receipts](07-sec1-p6-staging-receipts.md) | `hotfix/sec1` → `hotfix/sec1` | 06 merged | next window | **ON HOLD: paused by the owner for now; don't start it** |
| 08 | A | [SEC-1 phase 7: candidate scope audit and final technical gate](08-sec1-p7-integration.md) | `hotfix/sec1` → `hotfix/sec1` | 07 merged | next window | **ON HOLD: paused by the owner for now; don't start it** |
| D0 | B | [Staging check of the default setup (look only, no code)](D0-staging-defaults-check.md) | none (a GitLab issue) | nothing | none | reported |
| 10 | B | !489 follow-up: 27 default roles for new chapters | `gitlab/next` → `next` | D0 reported | next window | **ON HOLD: paused by the owner for now; don't start it** |
| D1 | B | [Default setup: first-time defaults setup for Super Admin (reads the role catalog as it is now)](D1-defaults-first-time-setup.md) | `gitlab/next` → `next` | nothing | next window | **READY: start after D4's MR is open** |
| D2 | B | [Default setup: starter layouts for every new chapter](D2-starter-layouts.md) | `gitlab/next` → `next` | D1 merged (same files) | next window | **READY: start after D1 has merged** |
| D3a | B | [Export and print of a chapter's assignments, D3a / D3b: CSV export of the assignments and the role defaults (Part A)](D3-assignments-export-print.md) | `gitlab/next` → `next` | nothing | next window | **READY: start now** |
| D3b | B | [Export and print of a chapter's assignments, D3a / D3b: Print of the assignments (Part B)](D3-assignments-export-print.md) | `gitlab/next` → `next` | D3a merged | next window | **ON HOLD: starts only when we send "D3b ready" with the base SHA** |
| D4 | B | [Default setup: sample deck with placeholder role holders](D4-sample-deck-placeholder-holders.md) | `gitlab/next` → `next` | nothing | next window | **READY: start after D3a's MR is open** |
| D5 | B | [Default setup: demo chapter and a sample deck for sales](D5-demo-chapter-sales-deck.md) | `gitlab/next` → `next` | D4 merged | next window | **READY: start after D4 has merged** |
| D6 | B | Default setup: copy a template chapter's setup | `gitlab/next` → `next` | D2 merged (same files) | next window | being written: we send the pack when it passes our review |
| 09 | B | [!488 follow-up: description-only slide writes](09-488-description-only-writes.md) | `gitlab/next` → `next` | nothing | next window | MERGED |
| 11 | - | Old worktree rescue, row 40 (CI contract checks) | - | - | - | archived (not yours) |
| 12 | B | [Old worktree rescue, row 22: compose reserve](12-row22-compose-reserve.md) | `gitlab/next` → `next` | nothing | next window | MERGED |
| 13 | B | [Old worktree rescue, row 45: countdown timing](13-row45-countdown-timing.md) | `gitlab/next` → `next` | nothing | next window | MERGED |
| 14-15 | B | Old worktree rescues, rows 47 and 58 | `gitlab/next` → `next` | SEC-1 forward-merged into next; 15 after 14 | next window | **ON HOLD: paused by the owner for now; don't start it** |
| 16 | A | [SEC-2: the Member Access switch, closed settings bypasses, new-chapter hook held inert](16-sec2-member-access-switch.md) | `gitlab/next` → `next` | nothing | next window | **ON HOLD: paused by the owner for now; don't start it**; keep any local work as it is, don't push it |
| 17-19 | A | Security phase 2: SEC-3 (3 MRs) | `gitlab/next` → `next` | SEC-1 released and forward-merged | next window | **ON HOLD: paused by the owner for now; don't start it** |
| 20-26 | A | Security phase 3: SEC-4, SEC-5 and the security release (6 MRs + release) | `gitlab/next` → `next` | the previous security pack | next window | **ON HOLD: paused by the owner for now; don't start it** |
| 27+ | - | UX rebuild, core journey slices (WP-01 to WP-17) | - | - | - | **later: don't start** |

**Not yours:** the other worktree rows, including 9, 31 and 48 (records, which we handle), and any worktree clean-up.
We verified the triage ourselves.

## The rhythm
1. Take the next pack in the order named above (D3a, D4, D1, D2, D5, D6) whose state is READY and whose "depends on" is met.
2. When its MR is up with a green pipeline and a filled card, start the next READY pack. Don't wait for our review.
3. If we post CHANGES NEEDED on an MR, fix that MR first, then go back to where you were.

## How to report done (for every pack)
- An MR to the target branch named in the pack;
- a green pipeline on the exact head SHA;
- the pack's acceptance card in the MR description, every line filled with pasted evidence;
- the label `status::ready-to-merge`.

That's all. No chat message is needed: our review job sees the MR, checks it against the pack, runs an independent
review and merges it in the next merge window. It also records whether there was activity.

## Standing rules (from the owner)
- Never merge, set auto-merge, or push to `main` or `next` directly.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`. Never run seed or SQL scripts against
  staging or production. Never use production logins.
- Worktrees go under `.worktrees/` and share the main `node_modules`. Remove each worktree after its MR merges.
- If a pack says BLOCKED-with-evidence, follow its "If you get stuck" section. Don't redesign to get around it.
