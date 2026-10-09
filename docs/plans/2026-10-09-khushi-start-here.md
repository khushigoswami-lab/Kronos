# Start here: PPT build handoff (for Khushi, from 10 Oct 2026)
> **Friday 9 Oct: start with [2026-10-09-ppt-friday-waves.md](2026-10-09-ppt-friday-waves.md).**

**Goal:** the presentation (PPT) system works fully for the Wednesday meeting. You build it phase by phase, in the order below. Every task is written out, with its cause in the code, the files to change, the test to write first, and how it counts as done.

**Read in this order:**
1. This page (10 minutes).
2. [Phase 1 plan](2026-10-09-ppt-phase1-change-plan.md), sections 1 and 2, then Task 1.
3. The approved UX journey for the workflow you touch: [docs/ux/workflows/](../ux/workflows/README.md). Sections 7, 10 and 11 are the approved design.
4. The visual overview: GoGreen Delivery Map (the owner shares the link). Its tabs are Roadmap, UX journeys and Build plan.

---

## 1. Priority order

| Order | What | Plan | Tasks | Deadline |
|---|---|---|---|---|
| **1** | **Phase 1, Task 1 (F02):** every fetch schedule moves to the meeting-day ramp (every 12 h, then 6, 4 and 2 h before the meeting, plus the 21:30 lock) | [Phase 1](2026-10-09-ppt-phase1-change-plan.md) | 1 | **In production before Tue 13 Oct, 20:00 IST** |
| 2 | **Phase 1, Task 4 (N09):** on a Wednesday morning the deck date defaults to that day's meeting | Phase 1 | 1 | **In production before Wed 14 Oct morning** |
| 3 | The rest of **Phase 1: PPT bug fixes.** One bad slide never stops the deck, one download, missing slides, "no role linked", timers, Display Category, birthdays, renewals and overlap fixes, hand-added members | Phase 1 | 15 in total | Rolling, Task 2 (N01) first after 14 Oct |
| 4 | **Phase 2: one way to do each thing.** Saved decks removed, one Generate and one Download on Showrunner, readiness checks, errors never silent, one home per setting, one approval gate, Showrunner permissions, central Global/India stats | [Phase 2](2026-10-09-ppt-phase2-change-plan.md) | 14 | After Phase 1 tasks 1 to 6 |
| 5 | **Phase 3: the slide master.** Live layouts (move existing slides onto them first), single or multi member slides, themes, Slide Manager copies, seating extras, Weekly and R&T media | [Phase 3](2026-10-09-ppt-phase3-change-plan.md) | 30, in milestones M0 to M5, then the LT21 rehearsal | After Phase 2 (K09) and Phase 1 N01 |

Profile review, the profile form, new-chapter setup and billing (W7 to W9, D-items) come **after** the PPT work, except where a plan names a profile fix the deck needs (H01 gates L04 and L06).

## 2. Environments (after 8 Oct)

| | Branch | URL | Server | Data |
|---|---|---|---|---|
| **Staging** | `next` | https://staging.letsdoitsmartly.com (Cloudflare Access: log in with your @technodoc.in email) | 192.168.10.60 | Scrubbed copy of production. Emails, WhatsApp and BNI fetches are **off**. |
| **Production** | `main` | https://bni.letsdoitsmartly.com | 192.168.10.61 | Real chapters |

kronos.letsdoitsmartly.com redirects to bni.letsdoitsmartly.com.

## 3. How a change flows

1. Branch from a fresh `gitlab/next` in a worktree (Phase 1 plan, section 1.1). One branch and one MR per concern.
2. Write the failing test first, then fix, then run the gates: `npm run lint`, `npx tsc --noEmit`, `npm run test:unit`, `npm run test:node`, plus `npm run build` for routes, and `pytest` for `ppt-service/` (Python tests are **not** in CI, so run them locally and paste the result in the MR).
3. Open the MR against **`next`**. When CI is green, **merge it yourself**. A merge to `next` deploys staging automatically (about 25 to 30 minutes for the whole pipeline). There are no manual approval gates.
4. Check it on staging with the three-part verification (section 4).
5. **Production release:** the owner (or Claude on the owner's behalf) merges a `next` → `main` MR. That deploys production automatically, with automatic rollback if the health check fails. You cannot push or merge to `main`, by design.

**Where older docs disagree, this page wins.** `docs/AGENT_EXECUTION_GUIDE.md` still says MRs target `main`. They target `next` now. The release step to `main` is the owner's.

## 4. When a task counts as done

All three, every task. None is skipped, and "it looked fine" is not evidence.
- **(a) Technical evidence:** test output, logs, database rows or the rendered deck, pasted into the MR.
- **(b) Real-role test:** the named role (Chapter Admin, VP, Showrunner, member) logs in on staging and does the steps. Where possible this is someone other than you; the owner's team helps.
- **(c) Your own visual walkthrough:** open the generated deck in PowerPoint and look at the slides the task names.

Every task starts with **"check before building"**. A lot was worked on between 1 and 6 Oct. If it already works on staging, record the evidence and close the task.

## 5. House rules (from CLAUDE.md, binding)

- Never truncate text in the PPT. Auto-size fonts instead. Title case everywhere.
- R&T and Weekly follow the **seating order**, not alphabetical.
- Member names match **exactly**. No fuzzy matching.
- Pin every dependency version (no `^` or `~`), and use `npm ci`.
- Member active/inactive is auto-synced from BNI with a 50% safety guard.
- Prevent problems structurally first; alerts are second.
- Don't call something done until it is verified on staging (and on production after release).

## 6. Dates to know

| Date | What |
|---|---|
| Sat 10 Oct | Start. Phase 1 Task 1 code and tests. Rebase the open MRs !373 (K03) and !374 (N01, first part). |
| Sun 11 to Mon 12 Oct | Task 1 and Task 4 to staging, then the owner releases them to production. |
| **Tue 13 Oct, 20:00 IST onwards** | **Deploy freeze** until the 21:30 R&T lock has finished. Watch the lock with the owner (Phase 1, Task 1, section 3.1.6 d). |
| Wed 14 Oct | Meeting. Generate the deck and record anything that went wrong. |

## 7. Things only the owner can do (ask early)

- **Production database reads.** You have no production access. The owner runs the read-only `SELECT`s in Phase 1 Task 1 (section 3.1.1) and pastes the results. Ask for them on 10 Oct.
- **Production releases** (`next` → `main`).
- **Answers to these questions.** Each has a default, so work continues while you wait.

| From | Question | Default |
|---|---|---|
| Phase 1, L05 | Which slide shows the joining year, and in what words? | Task blocked until answered |
| Phase 1, N09 | The date default moves to next week at the end of the meeting day (00:00 local)? | Yes |
| Phase 1, I02 | Which hand-added members (for example Deepak) are set to "waiting for BNI" now, and who runs that production update? | Owner names them |
| Phase 2, T13 | Showrunner = Chapter Admin for presentation work: can a Showrunner also (a) edit role definitions, (b) give any role to anyone, including VP; and (c) do "Give login" and Roles & Logins stay admin-only? | Yes, yes (every change stamped with who made it), yes |
| Phase 2, T3, T9, T11 | Only if a staging check finds a mismatch (saved deck, members per slide, layout preset) | See the Phase 2 plan, section 3 |
| Phase 3, B1 (J10) | The exact starter slides, layouts and field mix | You build the inventory sheet; the owner approves the list |
| Phase 3, B2 (K11) | Which deck is "the most recent good deck" for the section migration | The deck in `Chapter.lastDeckNumbering` |
| Phase 3, B3 (J13) | What public pages show when a theme has no public logo | The chapter name as text, plus a warning |
| Phase 3, B4/B5 (M05, W1) | Border thickness range; are title size and contrast rules or warnings? | 1 to 20 pt; warnings |
| Phase 3, B6 (W5) | First-run seating order | Fixed seats, then joining date, then A to Z |
| Phase 3, B9 (J06) | The LT20 card has three caption rows but Name plus three optional fields are allowed | Role and Category share one row |
| Phase 3, B10 (J05) | Chapter-wide grouping applies only to single and multi member slides (not sponsor, presenter or champions cards)? | Yes |

## 8. Where things are

| What | Where |
|---|---|
| Phase plans | `docs/plans/2026-10-09-ppt-phase1-change-plan.md`, `…phase2…`, `…phase3…` |
| Roadmap and phases | `docs/plans/2026-10-08-delivery-roadmap.md` |
| Every task, with owner decisions | `docs/plans/2026-10-07-consolidated-task-list.md` |
| Approved UX journeys (W1 to W10) | `docs/ux/workflows/` |
| PPT service architecture | `docs/architecture/ppt-service.md` |
| Deploy, rollback, safe migrations | `docs/DEPLOYMENT.md` |
| Project rules | `CLAUDE.md` |
