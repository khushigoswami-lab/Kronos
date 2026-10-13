# Shared rules for both pathways (Wed 14 Oct to Fri 16 Oct 09:00 IST)

For: Khushi (Antigravity, pathway **K**) and the owner's Codex orchestrator (pathway **S**). Read this before either pathway file.
- Pathway K: `docs/plans/2026-10-14-pathway-K-khushi-antigravity.md`: slides and PPT.
- Pathway S: `docs/plans/2026-10-14-pathway-S-sasha-codex.md`: data, worker, security, members, billing, CI.

## 1. Goal and deadline
- **Everything below is built, merged to `next`, deployed to staging and proven by Thu 15 Oct 22:00 IST.** Fri–Sat are for UX/rebuild and the large items marked FRIDAY.
- **Production is out of scope.** No push to `main`, no production data write, no production login. The owner releases later, separately.
- **Out of scope:** UX/design and rebuild work (W1–W10 screens, J-series, themes), the BNI visitor report import.
- **Reference for a correct deck:** the V1 deck the client received (`main-with-years.pptx`). Comparison: `artifacts/ppt-tuesday-20261013/RECONCILIATION-V1-20261013.md`.

## 2. Task IDs and status labels
- Task IDs: `K<lane>.<n>` (Khushi), `S<lane>.<n>` (owner/Codex). Put the ID at the start of the branch name and MR title, e.g. branch `k1-1-fix-c-deck-order`, MR title `K1.1 Fix C: deck follows Slide Manager order`.
- GitLab labels on every MR (the checkups read them):
  - `lane::K1` … `lane::S7`
  - `status::building` → `status::ready-to-merge` → `status::merged` → `status::proven` (or `status::blocked` with a comment saying on what)
- One task = one MR, unless the task says otherwise. Keep MRs small.

## 3. Merge windows (both sides merge their own MRs)
- `next` takes merges **only in the first 10 minutes of each hour** (xx:00–xx:10), 09:00–22:00 IST.
- **At most one MR per side per window.** If both sides have one, K merges first, then S, inside the same window.
- An MR may merge only when: its own MR pipeline is green on its exact head, it has the `status::ready-to-merge` label, it has had a review (section 6), and it is rebased on the current `next` if GitLab says it is behind.
- After the window: **do not merge again** until the `next` pipeline has deployed and `https://staging.letsdoitsmartly.com/api/health` shows the new `next` SHA. Then staging stays on that SHA until the next window. All proofs in that hour run against that SHA.
- If a `next` pipeline fails: nobody merges until the side that merged last fixes or reverts it (revert MR, normal window rules).
- Never start the manual CI jobs `seed-modules-next` or `cleanup-next-disk`. Never touch `main`.

## 4. Database changes (both sides add migrations)
- One migration per MR. Before creating it: rebase on the latest `next`, then `npx prisma migrate dev --create-only --name <task-id>-<topic>`.
- Migrations must be additive (new nullable column, new table, new index). No drops, no renames, no type changes, no data rewrites inside the migration.
- Each migration MR includes a written down-SQL file next to it (`down.sql` in the MR description is fine) and the line "Tested: migrate on a copy of staging-shaped data" with evidence.
- If two open MRs both carry migrations, the one merged second must be rebased and its migration regenerated if timestamps clash.
- Known migration tasks: K4.3 (R&T upload log), S2.2 (removed-by-admin flag), S5.2 (photo rule constraint, only if needed), FRIDAY S7.1/S7.2.

## 5. Proof: two independent pathways for every task
A task is **DONE** only when both proofs below exist **on the same staging SHA** and agree. If they disagree, it is a defect, not a pass.

**A. Automatic proof (made by the building agent):**
1. MR pipeline green on the exact head SHA (link).
2. The task's automated checks from its "Auto proof" line, run against **staging after deploy**, not localhost. Use the shared proof tools from S1.3 (`scripts/acceptance/`) once merged; until then the existing tools in `artifacts/ppt-tuesday-20261013/tools/` (`staging_deck.py`, `pptx_facts.py`, `render_slides.py`).
3. For deck tasks: a deck generated on staging, read by `pptx_facts.py` (facts JSON) and the named slides exported to PNG with **native PowerPoint on Windows** (`render_slides.py`, one PowerPoint driver at a time: it uses a lock).
4. For app/screen tasks: a browser script (Playwright, or Antigravity's browser agent) logs in with a staging test account, performs the steps and saves screenshots.

**B. Manual proof (Khushi, on Windows):**
- Follow the task's "Manual proof" steps on staging. Decks are checked in **Windows PowerPoint, slideshow (F5)**. LibreOffice and Linux viewers are not accepted (timers do not play there).
- Screenshots, or a short screen recording for anything that moves (timers, drag and drop).

**Evidence comment (paste on the MR, fill every line):**
```
EVIDENCE <task-id>
Staging SHA: <from /api/health>
MR pipeline: <link> (green)
Auto proof: <tool + command>, result <PASS/FAIL>, files: <paths or attachments>
Manual proof (Khushi, Windows): <steps done>, result <PASS/FAIL>, screenshots: <attachments>
Success criteria: SC1 <PASS/FAIL>, SC2 <PASS/FAIL>, ...
Notes / known gaps:
```
Then set `status::proven`.

## 6. Reviews
- Every MR gets a review **before** merge by someone or something that did not write it: for K, a different Antigravity agent with a "review this diff against the task's success criteria" prompt, or Codex; for S, a separate Codex reviewer run. The coordinator Claude session reviews evidence before tasks are counted DONE and does a full review of anything touching auth, PIN, migrations or the import route.
- The reviewer writes `REVIEW <task-id>: OK` or a list of findings on the MR.

## 7. Staging use
- Only one deck generation at a time on staging. Before generating, take the lease: `python -I artifacts/ppt-tuesday-20261013/tools/staging_lease.py acquire --owner <K|S>-<task>`; release after. (S1.3 moves this into `scripts/acceptance/`.)
- Staging data changes only on the `Test` chapter or with a before-copy saved in the evidence. Never delete real Kronos data on staging.
- Staging test logins: `C:\Users\Administrator\.secrets\staging-test.env` on the owner's PC (never print or paste them). Khushi uses her own staging account.

## 8. House rules (from CLAUDE.md, always apply)
- Never truncate text in a deck: shrink the font. Title case. Weekly and R&T follow seating order.
- Exact-match member names, no fuzzy matching.
- Pin dependency versions, `npm ci` only.
- Member active/inactive comes from BNI fetches with the 50 % guard (S2.2 adds an admin override; nothing else adds manual member controls except S5.1).
- Prevent, don't just alert.

## 9. Checkups (coordinator Claude session, read-only)
- Every 30 minutes from Wed 11:00 to Thu 23:00, then hourly until Fri 09:00.
- Each checkup reads: GitLab MRs and labels, `next` pipelines and deploys, staging health, both status files (K: MR labels and comments; S: `artifacts/pathways-20261014/S-STATUS.md`).
- It reports to the owner in at most 8 lines: what merged, what was proven, what is stuck more than 30 minutes, any rule broken (merge outside a window, two merges in one window from one side, merge with a red pipeline, migration clash, production touched), and what is waiting on the owner.
- It never merges, comments, retries pipelines or touches staging.

## 10. Owner inputs already given (13 Oct)
- R&T page uploads are the app's own deck with edits: yes. Admins still see the chapter PIN: yes (store encrypted, not one-way hashed). Add Member by hand: yes, with auto-link on exact name. Members may not remove their photo, only replace it.
- Sponsor report reference copy: `artifacts/inputs/sponsor-report.html` (owner's browser copy, 149 sponsors, 537 rows). The date range must start 01/01/2000.
- Owner answers 13 Oct ~17:15:
  - "Never free" minimum is **₹1** (S6.1).
  - Showrunner = Chapter Admin covers all presentation work, not settings, users, billing or the BNI login (K6.2). The owner creates a Showrunner login for Kronos, and they test it.
  - A second CI runner is being checked by the owner on the runner VM, which has spare resources (S1.1).
- Still needed later: the Zoho key rotation (S4.2, owner), one real card payment (S6.5, owner), the list of reports for the TLR module (FRIDAY S7.3), the join-date source for history (FRIDAY S7.4).
- Files only on the owner's PC (not in git, some contain member data): the V1 deck, `artifacts/inputs/sponsor-report.html`, `artifacts/ppt-tuesday-20261013/…` (tools, mock-ups, proofs). Khushi asks the owner for a copy when a task needs one. S1.3 moves the proof tools into the repo.
