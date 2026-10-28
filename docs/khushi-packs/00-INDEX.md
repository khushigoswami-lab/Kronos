# Khushi's task packs: index

**Target: the default setup (default slides with default assignments), the bug fixes and all security work (SEC-1, SEC-2/3, SEC-4/5 and its release), merged and live in next and main, by Thu 5 Nov 2026.**

Work through these **in order**. Each pack is self-contained: branch, files, the exact change, tests, an acceptance
card and what "done" means. Our review agents check, review and merge your MRs. You never merge.

**This index is live.** The rows marked "being written" or "needs plan sign-off first" become full packs as each one
passes our review. Every time a pack is added you get the new pack plus an updated copy of this index; the newest
copy always wins. Keep building whatever is READY. We keep the next pack ready before you reach it.

Work in **two lanes** (two worktrees under `.worktrees/`, sharing the main `node_modules`):
- **Lane A, security:** SEC-1 (02-08), then SEC-2/3 (16-19), then SEC-4/5 and its release (20-26), in order.
- **Lane B, default setup and bug fixes:** D0, 09, 12, 13, then D3, 14, 15, in order. Packs marked "on hold" are not yours yet.
When a lane is waiting for our review, keep going in the other lane.

| # | Lane | Pack | Branch from → MR target | Depends on | Merge window | State |
|---|---|---|---|---|---|---|
| 01 | B | [!491 follow-up: signup empty-body check](01-491-signup-empty-body.md) | `gitlab/next` → `next` | nothing | next window | **READY: start now** |
| 02 | A | [SEC-1 phase 1: shared email rule and mail transport](02-sec1-p1-rule-transport.md) | `gitlab/hotfix/sec1` (you create it from `ac3ac9f5`) → `hotfix/sec1` | 01's MR is open (approved base SHA `ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85`) | next window | **READY: start after 01's MR is open** |
| 03 | A | [SEC-1 phase 2: OTP send route and harness (T6a-T7G)](03-sec1-p2-otp-route-harness.md) | `hotfix/sec1` → `hotfix/sec1` | 02 merged | next window | **READY: start after 02 is merged** |
| 04 | A | [SEC-1 phase 3: OTP modal, parent state and prefill](04-sec1-p3-modal-prefill.md) | `hotfix/sec1` → `hotfix/sec1` | 03 merged | next window | **READY: start after 03 is merged** |
| 05 | A | [SEC-1 phase 4: submissions and notifications](05-sec1-p4-notifications.md) | `hotfix/sec1` → `hotfix/sec1` | 04 merged | next window | **READY: start after 04 is merged** |
| 06-08 | A | SEC-1 phases 5-7 (recovery pack, staging receipts, integration) | `hotfix/sec1` → `hotfix/sec1` | the previous phase | next window | being written |
| D0 | B | [Staging check of the default setup (look only, no code)](D0-staging-defaults-check.md) | none (a GitLab issue) | nothing | none | **READY: start now** |
| 10 | B | !489 follow-up: 27 default roles for new chapters | `gitlab/next` → `next` | D0 reported | next window | on hold: waiting for the owner's default-setup decision |
| D1 | B | Default setup: first-time defaults setup for Super Admin | `gitlab/next` → `next` | 10 | next window | on hold: waiting for the owner's default-setup decision |
| D2 | B | Default setup: starter layouts for every new chapter | `gitlab/next` → `next` | D1 | next window | on hold: waiting for the owner's default-setup decision |
| D3 | B | Export and print of a chapter's assignments | `gitlab/next` → `next` | nothing | next window | being written |
| D4 | B | Default setup: sample deck with placeholder role holders | `gitlab/next` → `next` | nothing | next window | on hold: waiting for the owner's default-setup decision |
| D5 | B | Default setup: demo chapter and a sample deck for sales | `gitlab/next` → `next` | D4 | next window | on hold: waiting for the owner's default-setup decision |
| D6 | B | Default setup: copy a template chapter's setup | `gitlab/next` → `next` | D2 | next window | on hold: waiting for the owner's default-setup decision |
| 09 | B | [!488 follow-up: description-only slide writes](09-488-description-only-writes.md) | `gitlab/next` → `next` | nothing | next window | **READY: start now** |
| 11 | - | Old worktree rescue, row 40 (CI contract checks) | - | - | - | archived (not yours) |
| 12 | B | [Old worktree rescue, row 22: compose reserve](12-row22-compose-reserve.md) | `gitlab/next` → `next` | nothing | next window | **READY: start now** |
| 13 | B | [Old worktree rescue, row 45: countdown timing](13-row45-countdown-timing.md) | `gitlab/next` → `next` | nothing | next window | **READY: start now** |
| 14-15 | B | Old worktree rescues, rows 47 and 58 | `gitlab/next` → `next` | SEC-1 forward-merged into next; 15 after 14 | next window | being written |
| 16-19 | A | Security phase 2: SEC-2 and SEC-3 (member access, 4 MRs) | `gitlab/next` → `next` | 16: nothing; 17-19: SEC-1 released and forward-merged | next window | being written |
| 20-26 | A | Security phase 3: SEC-4, SEC-5 and the security release (6 MRs + release) | `gitlab/next` → `next` | the previous security pack | next window | being written |
| 27+ | - | UX rebuild, core journey slices (WP-01 to WP-17) | - | - | - | **later: don't start** |

**Not yours:** the other worktree rows, including 9, 31 and 48 (records, which we handle), and any worktree clean-up.
We verified the triage ourselves.

## The rhythm
1. In each lane, take the next pack (top to bottom) whose state is READY and whose "depends on" is met.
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
