# Pathway S: owner with Codex: data, worker, security, members, billing, CI (Wed 14 Oct to Thu 15 Oct 22:00 IST)

For: the owner's Codex orchestrator chat. Read `docs/plans/2026-10-14-shared-rules-wed-fri.md` first: merge windows, migrations, the two proofs, labels and reviews apply to every task below.

**Scope:** imports and data feeds, the fetch worker, security (except the public PIN, which is K4.1), members and profiles, billing, CI and housekeeping, and the shared proof tools.
**Not yours:** anything that changes what the deck or the Slide Manager shows, and the public R&T page (pathway K, Khushi with Antigravity). If a task needs a file that pathway K owns, ask on the MR and wait.

---

## 1. How to run Codex for this pathway

**One orchestrator chat** (the owner pastes this file). The orchestrator:
- creates one git worktree per lane: `git worktree add .worktrees/s<lane> -b s<lane>-work gitlab/next`;
- starts workers through Agent Hub, one per lane, at most **4 at once**:
  `python C:/Users/Administrator/.agent-hub/agentrun.py run --use sol61 --effort high --access edit --cwd "G:/Projects/GoGreen/.worktrees/s<lane>" --label s<lane>-<task> --task-file <brief file>`;
- **workers only edit files and run tests in their worktree.** Only the orchestrator commits, pushes, opens MRs, labels and merges (in merge windows);
- runs the pre-commit gate for each task: `npm run lint`, `npx tsc --noEmit`, `npm run test:unit`, `npm run build`, `docker compose run --rm ppt-service pytest` if `ppt-service/` changed, and worker tests (`cd worker && npm test`) if `worker/` changed;
- asks a separate Codex reviewer run for each MR (`--access read`), and writes `REVIEW <task>: OK` or findings on the MR;
- keeps `artifacts/pathways-20261014/S-STATUS.md` up to date after every task step (the checkups read it): one line per task with ID, state, branch, MR, head SHA, pipeline, staging SHA proven on, and evidence path.

**Never:** push to `next` or `main` directly, run manual CI jobs, touch production (no login, no SQL, no deploy), or start a task marked FRIDAY before Fri. Production is the owner's separate step later.

**Owner's role:** answers questions, does the steps marked OWNER, and gives staging-proof sign-off on the S2 data tasks.

---

## 2. Order and timing

| When | S1 CI and proof | S2 Data imports | S3 Worker | S4 Security | S5 Members | S6 Billing |
|---|---|---|---|---|---|---|
| Tue night | S0.1 (owner) | | | | | |
| Wed after meeting – 13:00 | **S1.1**, S1.3 | S2.1 step 1 | (wait) | (wait) | (wait) | (wait) |
| Wed 13:00 – 18:00 | S1.3, S1.2 | S2.1, S2.2 | S3.1 | S4.3, S4.4 | S5.1 | (wait) |
| Wed 18:00 – 22:00 | S1.6, S1.4 | S2.3, S2.4 | S3.2 | S4.1 | S5.2, S5.3 | S6.1 |
| Thu 09:00 – 14:00 | S1.5 | S2.5, S2.6 | S3.3, S3.4 | S4.2, S4.5 | S5.4, S5.5 | S6.2, S6.3 |
| Thu 14:00 – 22:00 | buffer | S2.7, buffer | buffer | buffer | buffer | S6.4, S6.5 |
| **FRIDAY** | | S7.1 | S7.4 | S7.2 | | S7.3 |

**S1.1 and S1.3 come first**, because both pathways need them. S1.6 (hotfix route) follows S1.1. If a lane falls behind, cut in this order: S3.4, S3.3, S6.3, S2.7, S4.5. Never cut S1.1, S1.3, S2.1, S2.2, S4.1.

---

## 3. S0: tonight (Tue 13 Oct, OWNER only)

### S0.1 Release the 524 fix to production
- `next` already has it (merge `12bdf618`, MR !421). Production gets **only** `1a5dd045` (the fix on top of `ec3e9d07`).
- **Steps (owner):**
  1. Generate one deck on staging once it shows `12bdf618`: no 524 error.
  2. Set `main` "Allowed to push" to Maintainers.
  3. `git fetch gitlab && git push gitlab 1a5dd045:refs/heads/main`.
  4. Set it back to No one.
  5. Watch the deploy, then check `https://bni.letsdoitsmartly.com/api/health` shows `1a5dd045`.
  6. Rollback if needed: the CI `rollback` job with `ROLLBACK_TAG=ec3e9d07`.
- **Success criteria:**
  - SC1: production health shows `1a5dd045`.
  - SC2: one production deck generates without 524.
  - SC3: no other change reaches production.
- **Outcome 13 Oct ~17:35:** the owner pushed `main` to `1a5dd045`. Production pipeline 2334 stopped in `build`: "app:1a5dd045 does not exist in the registry. build-next on the next branch must have built this exact commit before it reaches main". Nothing was deployed. Production stays healthy on `ec3e9d07`. `main` = `1a5dd045` is an ancestor of `next` (`12bdf618`), so the next normal release fast-forwards cleanly. **Owner decision:** production stays on `ec3e9d07`. The 524 fix ships with the next normal release after Thursday. S1.6 adds a proper hotfix route.

---

## 4. Lane S1: CI, shared proof tools, housekeeping

### S1.1 CI settings for two pathways (first thing Wed)
- **What:**
  - Mark `lint-and-typecheck`, `unit-tests`, `ppt-service-pytest`, `build-verify`, `semgrep-sast` and `secret_detection` `interruptible: true`, so outdated MR pipelines cancel themselves.
  - `build-next` and `deploy-next` stay **not** interruptible, and `deploy-next` keeps `resource_group: bni-release`, so a started deploy always finishes.
  - At the end of `deploy-next`, print `STAGING_SHA=<sha>` and the health JSON.
  - Raise the vitest timeout for the suites that time out under load (SignupWizard, RoleDefaultsEditor, slide-manager save-refetch 02A, assignments page) with a comment saying why. Do this only in those files.
- **OWNER option:** a second runner on the runner VM (192.168.10.56) needs root there. Say yes or no. Without it, plan for about 4 parallel jobs.
- **Success criteria:**
  - SC1: two pushes to the same MR branch within a minute leave only the newest MR pipeline running.
  - SC2: two merges to `next` inside one window end with staging on the newest `next` SHA and `deploy-next` succeeded (no cancelled deploy).
  - SC3: `deploy-next` log shows `STAGING_SHA`.
  - SC4: 3 consecutive `next` pipelines without a timeout failure.
- **Auto proof:** pipeline links for SC1–SC4. **Manual proof:** owner looks at the pipeline list once (screenshot).
- **Size:** S (2–3 h). Touches `.gitlab-ci.yml`: the coordinator Claude session reviews before merge.

### S1.6 Hotfix route to production that does not go through `next`
- **Why:** on 13 Oct a one-commit production fix (`1a5dd045`, on top of production `ec3e9d07`) could not be released. The `main` build only re-tags images that `build-next` built for the exact SHA. A fix merged into `next` arrives inside a merge commit, so its own SHA is never built.
- **What:**
  - Pipelines on `hotfix/*` branches run the normal checks plus a `build-hotfix` job. It builds and pushes `app`, `ppt-service` and `worker` images tagged with the branch head SHA, exactly as `build-next` does. There is no deploy job on hotfix branches.
  - Pushing that SHA to `main` then passes the existing "image must exist" check unchanged. The check stays: it is what stops unbuilt code reaching production.
  - Document the hotfix route in `docs/DEPLOYMENT.md`:
    1. Branch from `main`.
    2. MR pipeline green.
    3. The hotfix pipeline builds the images.
    4. Prove on staging (merge the same branch into `next` in a window).
    5. Owner pushes the hotfix SHA to `main`.
    6. Merge `main` back into `next` if needed.
- **Success criteria:**
  - SC1: a test branch `hotfix/ci-route-test` (docs-only change on top of `main`) produces the three images tagged with its SHA in the registry.
  - SC2: no deploy job runs on `hotfix/*`.
  - SC3: `next` and `main` pipelines behave exactly as before (two runs each).
  - SC4: `DEPLOYMENT.md` describes the route in numbered steps.
  - SC5: the test branch is **not** pushed to `main` (proof stops at the images).
- **Auto proof:** pipeline links and registry tag listing. **Manual proof:** owner reads the `DEPLOYMENT.md` steps.
- **Size:** S–M (2–3 h). Touches `.gitlab-ci.yml`: the coordinator Claude session reviews before merge. **After S1.1.**
- **Then (owner, not Codex):** release the 524 fix (`1a5dd045`, or a rebased hotfix SHA) through this route, or with the next normal release, whichever comes first.

### S1.2 Flaky tests (takes over Khushi's Draft !402)
- **What:** fix or stabilise the four flaky suites from !402 and the load timeouts above. Prove with 20 runs. Close !402 or finish it.
- **Success criteria:**
  - SC1: 20 consecutive local runs of each suite with `--maxWorkers=2` while another build runs: 0 failures (log attached).
  - SC2: no test is deleted or skipped.
- **Size:** S–M (2–4 h).

### S1.3 Shared proof tools in the repo (needed by both pathways)
- **What:** move the reviewed tools from `artifacts/ppt-tuesday-20261013/tools/` into `scripts/acceptance/`:
  - `staging_lease.py`, `staging_deck.py`, `pptx_facts.py`, `render_slides.py`, `proof_common.py`, `deck_client.py`, `run_gate.py` and their tests;
  - a Playwright login helper for staging (`scripts/acceptance/staging_login.ts`) that reads credentials from environment variables, never from files in the repo.
  
  Add a hard host guard: refuse anything except `staging.letsdoitsmartly.com` and localhost. Add a README with one example per tool, including how Khushi runs them on her Windows PC.
- **Success criteria:**
  - SC1: `python -I scripts/acceptance/run_gate.py` passes on this PC and on Khushi's Windows PC (her screenshot).
  - SC2: pointing any tool at `bni.letsdoitsmartly.com` exits with an error before any network call (test).
  - SC3: no credentials or tokens in the repo (secret detection green).
  - SC4: one real staging deck is generated, read and rendered with the repo copy (evidence attached).
- **Size:** M (3–5 h). **Due Wed 15:00** (pathway K needs it).

### S1.4 Housekeeping
- **What:**
  - close stale MRs: !403, !405, !318, !286, !300, !258, !113, !416, !422. !373 is closed when K1.3 merges; !420 or !423 per K3.5;
  - fix the wrong rollback instruction (`docs/DEPLOYMENT.md` "Option 3: Git revert + auto-deploy") and the stale staging host in `docs/runbooks/test-member-form-pipeline.md` and `bni-staging-hourly-backup.md`;
  - merge the docs-only MR from branch `docs/plans-20261013` (pushed on 13 Oct with all October plans; open the MR if it does not exist) in a merge window;
  - delete the three staging Codex test accounts (OWNER confirms the list first).
- **Success criteria:**
  - SC1: each listed MR is closed with a one-line reason.
  - SC2: the docs MR is merged.
  - SC3: the staging accounts are gone (screenshot).
- **Size:** S (2 h).

### S1.5 Database builds from empty (CI check)
- **Source:** A04.
- **What:** a CI job (validate stage, interruptible) that runs all migrations on an empty Postgres. If an old migration fails, add a guarded baseline instead of editing applied migrations.
- **Success criteria:**
  - SC1: the job passes on `next`.
  - SC2: no applied migration file is changed (checksum list in the MR).
- **Size:** M (3–4 h).

---

## 5. Lane S2: data imports (what reaches the slides)

### S2.1 Sponsor import works again
- **Facts (13 Oct):**
  - Production fetches the sponsor report every run (476,760 bytes of real sponsor content).
  - The app rejects every one with "No recognized sponsor groups in the report".
  - The production reader **succeeds** on the owner's browser copy `artifacts/inputs/sponsor-report.html` (149 sponsors, 537 rows).
  - So the worker's download differs from the browser copy. Only a hash of the payload is stored.
- **Steps:**
  1. Make the worker (or the submit route) save the extracted sponsor HTML when parsing fails, on the server only, deleted after 7 days.
  2. Get one failing download on staging.
  3. Diff it against the reference copy and fix the reader or the extraction.
  4. Change the start date from `01/01/2010` to `01/01/2000` (`worker/src/browser/report-download.ts` `setSponsorLifetimeDateRange`).
  5. Add both files (names replaced with fake names) as test fixtures.
- **Success criteria:**
  - SC1: a staging sponsor fetch completes with success, and the job history shows the sponsor count.
  - SC2: for every active Kronos member whose name exactly matches a sponsor in the reference copy, the stored lifetime sponsorships equal that sponsor's "Total Members Sponsored".
  - SC3: unmatched sponsor names are listed in the job result, not silently dropped.
  - SC4: a failed parse still never clears existing values.
  - SC5: tests with both fixtures pass.
- **Auto proof:** tests, the staging job history row, and a SQL read-back on staging of 10 members against the reference copy. **Manual proof:** Khushi or the owner checks 5 members' club placement on a staging deck against BNI Connect.
- **Size:** M (4–6 h). Touches `submit/route.ts` and the worker. Do not ship to production on a Tuesday.

### S2.2 "Removed by admin" members stay removed
- **Facts:** the PALMS roster import marks every member BNI lists as ACTIVE (`submit/route.ts`, roster block). BNI still lists Manish Desai, Mani Gupta and Sanjeev Shroff, so each fetch brings them back onto the slides.
- **What:**
  - Migration: nullable `Member.removedByAdminAt` and `removedByAdminReason`.
  - The roster import never re-activates a member with this set, and logs that it skipped them.
  - The member page gets "Remove from chapter (BNI still lists them)" with a reason, plus "Undo" (Chapter Admin only).
  - Removed members are inactive and appear on no slide.
- **Success criteria:**
  - SC1: on staging, flag a test member, run a PALMS fetch that lists them: they stay inactive.
  - SC2: Undo, then the next fetch re-activates them.
  - SC3: the 50 % guard is unchanged.
  - SC4: a flagged member never appears in Weekly, R&T or seating.
- **Auto proof:** route tests and a staging run on the `Test` chapter. **Manual proof:** owner flags one test member on staging and checks the deck.
- **Size:** M (4–5 h).

### S2.3 Role holders are not deactivated by one report
- **Source:** FB-3 (prevent, don't just alert).
- **What:** a member holding a role is only made inactive when two consecutive PALMS reports both leave them out. The first time, keep them active and raise an alert to the owner (the existing fetch alert path).
- **Success criteria:**
  - SC1: one report without the role holder leaves them active, plus an alert.
  - SC2: two reports in a row make them inactive.
  - SC3: non-role members behave as today.
- **Size:** M (3–4 h).

### S2.4 Duplicate members (Jinal has two records)
- **Source:** FB-4.
- **What:** the matcher stops on a same-name tie (no silent "last one wins"), plus a merge script (dry run, then apply, with undo) that moves seats, roles and monthly scores to the active record.
- **Success criteria:**
  - SC1: a same-name tie is reported, not guessed.
  - SC2: on staging, the two Jinal records are merged into the active one by the script; her seat, roles and October row are kept; undo restores both.
  - SC3: no other member changes (row counts before and after).
- **Size:** M (4 h).

### S2.5 Lifetime counts: one parser, junk repaired
- **Source:** FB-1 (lifetime part).
- **What:** one shared parser for lifetime sponsorship values (blank, junk, numbers). Manual imports keep the raw data.
- **Success criteria:**
  - SC1: tests for blank, junk and text values.
  - SC2: no existing valid value changes on staging (before and after compare).
- **Size:** S–M (2–3 h).

### S2.6 Manual PALMS/Excel upload keeps totals
- **Source:** FP-H-B and F08 (gap spec "Task F08").
- **What:** a PALMS-only upload must not wipe lifetime sponsorships or the PALMS base for that month. Fix the Excel header row and medical leave handling. The "Total" row is not a member. Pin `xlsx` (currently `^0.18.5`).
- **Success criteria:**
  - SC1: upload a real PALMS Excel on the staging `Test` chapter: lifetime totals unchanged.
  - SC2: the header row and the Total row are handled.
  - SC3: tests.
- **Size:** M (3–4 h).

### S2.7 Strict dates
- **Source:** F11-A and F11-B (gap spec). Close the stale !318.
- **Success criteria:**
  - SC1: impossible dates are rejected with the field named.
  - SC2: two-digit years are read as 20xx.
  - SC3: the deck cutoff uses the strict helper.
  - SC4: tests.
- **Size:** M (3–4 h). After S2.1 (same file).

---

## 6. Lane S3: fetch worker

### S3.1 Retry after a rejected submit (redo !348)
- The next retry must re-download a report after the app rejects it, instead of skipping it. Redo by hand on the current `worker/src/queue/processor.ts`, normalise CRLF, then close !348.
- **Success criteria:**
  - SC1: worker test, rejected submit then retry re-downloads.
  - SC2: the R&T lock tests still pass.
  - SC3: one staging fetch run end to end.
- **Size:** M (3–4 h). **Never released to production on a Tuesday.**

### S3.2 Automation follow-ups (F02)
- A Settings status line showing the next run and lock status, and retry and time-zone handling.
- **Success criteria:**
  - SC1: Settings shows the next scheduled run and the R&T lock state for the next meeting.
  - SC2: times shown in IST.
  - SC3: tests.
- **Size:** M (3 h).

### S3.3 12 months of history for new chapters (E06)
- **Success criteria:**
  - SC1: a new staging test chapter gets 12 months.
  - SC2: the fetch time is measured and written in the MR.
  - SC3: Kronos is unaffected.
- **Size:** S–M (2–3 h). **Cut early if late.**

### S3.4 Fetch speed: measure only (E04)
- **Success criteria:** SC1: per-report timings for 3 staging runs, and 2–3 options with expected gains. No code change.
- **Size:** S (1–2 h). **Cut first if late.**

---

## 7. Lane S4: security (the public PIN is K4.1, not here)

### S4.1 Postgres port not open to the network (B12)
- Bind to `127.0.0.1:5433` (or remove the port) in both compose files, after checking every consumer (postgres exporter in tds-infra, backup scripts use `docker exec`).
- **Success criteria:**
  - SC1: from another LAN machine, port 5433 on staging is closed.
  - SC2: the app, backups and monitoring still work on staging (checks attached).
- **Size:** S (2 h). The staging db container restarts: announce it in the status file and do it outside proof windows.

### S4.2 Zoho credentials out of the compose files (B10)
- Remove the fallback values after confirming both VMs' `.env.docker` hold them. OWNER then rotates the keys in the Zoho console and Codex puts the new ones in the env files.
- **Success criteria:**
  - SC1: no Zoho secret in any tracked file (secret detection green).
  - SC2: staging boots and the billing page loads.
  - SC3: after rotation (owner), one staging quote works.
- **Size:** S–M (2–3 h).

### S4.3 Block SVG uploads for member photos and logos (H07)
- **Success criteria:**
  - SC1: an SVG upload is refused with a clear message.
  - SC2: PNG and JPG still work.
  - SC3: existing SVGs (if any) are listed in the MR.
- **Size:** S (1–2 h).

### S4.4 LT page paths normalised (MR !393)
- Finish !393: a slashless `showrunner` must not redirect to `/kronosshowrunner`.
- **Success criteria:**
  - SC1: tests for slashless values and ids.
  - SC2: an LT login with a slashless page lands on the right page on staging.
- **Size:** S (1–2 h). Touches `src/lib/auth.ts`: the coordinator Claude session reviews before merge.

### S4.5 Isolation checks on staging (B01, B05, B06, B07, I03, F05, D09)
- **What:** a test-only script using two staging chapters (Kronos and `Test`), a revoked user and an inactive user: foreign-chapter reads and writes refused, slide preview and presentation delete scoped, chapter-access self-grant refused, parallel settings saves keep both keys, seating extras refuse foreign or inactive members, the BNI credential status is redacted, and the payment return path refuses an open redirect.
- **Success criteria:** SC1: every check PASS, or a defect MR opened with the failing case.
- **Size:** M (3–4 h).

---

## 8. Lane S5: members and profiles

### S5.1 Add Member by hand, with auto-link (MR !390)
- Owner said yes. Finish !390. A hand-added member is marked "waiting for BNI". When a BNI report later lists the **exact same name**, the records link automatically (no duplicate). A different spelling is not linked: it is listed for the admin.
- **Success criteria:**
  - SC1: an admin adds a member on staging, who shows in seating and the deck.
  - SC2: a simulated PALMS import with the exact name links instead of creating a second member.
  - SC3: the 50 % guard ignores waiting members.
- **Size:** M (3–4 h).

### S5.2 Photos are replaced, never removed (H05)
- Owner said members may not remove their photo, only replace it. The server refuses a profile submission that clears an existing photo or logo. Product photo and video are both kept, and one is shown.
- **Success criteria:**
  - SC1: a submission clearing a photo is refused with a clear message.
  - SC2: replacing works.
  - SC3: no existing photo is lost on staging (count before and after).
- **Size:** M (3 h).

### S5.3 Profile validation at submit and approval (H02)
- **Success criteria:**
  - SC1: impossible dates and bad phone numbers are refused at submit with the field named.
  - SC2: approving an old invalid submission is refused with the reason.
  - SC3: tests.
- **Size:** S–M (2–3 h).

### S5.4 Checks only: H01, H03, H06, H09, H11, O01
- One staging run each:
  - approval works (H01);
  - resubmission works (H03);
  - the OTP switch per chapter (H06; list members without a real email);
  - test-kronos and Kronos1 are absent from dropdowns and old links land on Kronos (H09);
  - the cause of photos missing after import from main (H11, read-only);
  - admin analytics counts all rows (O01).
- **Success criteria:** SC1: a PASS or defect line per item with a screenshot.
- **Size:** S–M (3 h).

### S5.5 Super Admin never lands on a dead chapter
- **Facts (13 Oct):** after login the app sends Super Admin to `/traffic-lights`, which fills in the last chapter used. On staging that is `test-kronos` (merged into Kronos and retired), so the page shows "Unable to load this chapter / Chapter not found" with only a Retry button.
- **Owner decision:**
  1. After login, Super Admin lands on the **last chapter they used, if it is still active**.
  2. Otherwise they land on the **first active chapter by name (A→Z)**.
  3. Never an error page after login.
- **Also:**
  - Old retired chapter links (`/test-kronos/…`, `/kronos1/…`) redirect to the same page in the chapter they were merged into (Kronos). This matches H09: merged, never hard-deleted.
  - The "Chapter not found" page offers "Go to <first active chapter>" and "Choose a chapter", not only Retry.
  - Chapter Admin and LT users are unchanged: they always land in their own chapter.
- **Success criteria:**
  - SC1: a Super Admin whose last chapter is `test-kronos` logs in on staging and lands on Kronos Traffic Lights.
  - SC2: a Super Admin whose last chapter is active lands on that chapter.
  - SC3: `/test-kronos/traffic-lights` and `/kronos1/members` redirect to the Kronos pages.
  - SC4: an unknown slug shows the new error page with both buttons.
  - SC5: a Chapter Admin of Kronos still lands on Kronos.
  - SC6: tests for the landing rule (last active, retired, none active).
- **Auto proof:** Playwright on staging for SC1–SC5 with screenshots. **Manual proof:** the owner logs in as Super Admin on staging.
- **Size:** S–M (2–4 h). Touches login and routing: the coordinator Claude session reviews before merge.

---

## 9. Lane S6: billing

### S6.1 Nothing is ever free (D02, D08 rule)
- Owner rule: no voucher may make a purchase free. The maximum discount is 99 %. Something is always paid. Fix `voucher-rule-snapshot.ts` (percentage up to 100), `admin/vouchers/page.tsx`, `checkout-quote.ts` (fixed total and flat discount reaching 0), and remove "Confirm zero-total purchase".
- **Success criteria:**
  - SC1: a 100 % voucher cannot be created.
  - SC2: any voucher combination leaves at least ₹1 (owner confirmed ₹1 as the minimum).
  - SC3: tests.
- **Size:** S–M (2–3 h).

### S6.2 Setup service pre-ticked (D01)
- The ₹5,000 PPT setup service is an optional checkout line, **pre-ticked**. Check whether its catalog row exists on staging (the seed job is manual: do **not** run it; ask the owner).
- **Success criteria:**
  - SC1: the checkout shows the line ticked, and it can be unticked.
  - SC2: the totals are right both ways.
- **Size:** S (1–2 h).

### S6.3 Purchase screen text and trial setting (D05, D08)
- Fix the three garbled strings in `PurchaseStub.tsx`. Super Admin can set a 1/3/6-month Traffic Lights trial on a voucher.
- **Success criteria:**
  - SC1: no garbled text.
  - SC2: trial months are settable and applied.
  - SC3: tests.
- **Size:** S–M (2–3 h).

### S6.4 Membership fee required for new chapters (F06)
- Fee required at setup. While the fee is 0, the TYFCB score and the "Total Business Done" slide are blocked with a message, instead of showing the maximum score.
- **Success criteria:**
  - SC1: a new chapter cannot finish setup without a fee.
  - SC2: a chapter with fee 0 shows the message, not a score.
  - SC3: Kronos is unaffected.
- **Size:** M (3 h).

### S6.5 Live checks (D03, D04, D06)
- OWNER makes one small real card payment through staging (Cards must be enabled on the Zoho merchant account). Codex checks that the quote equals the Zoho amount, proration matches the owner's example, and the reconcile path completes.
- **Success criteria:** SC1: the payment completes, the module is active, and the amounts match (screenshots).
- **Size:** S plus owner time.

---

## 10. FRIDAY (large, start Fri; not due Thursday)

### S7.1 Hide inactive members, archive after 30 days, never hard-delete (I04)
- **Success criteria:**
  - SC1: inactive members are hidden from lists, with "Recently removed" for 30 days.
  - SC2: archived after 30 days, history kept.
  - SC3: waiting members are never archived.
  - SC4: migration additive.

### S7.2 Audit log (B08)
- Scope first: profile, member, settings, seating changes. Who, when, what.
- **Success criteria:**
  - SC1: each scoped change writes one row.
  - SC2: there is a readable list for Super Admin.

### S7.3 Chapter TLR module, ₹3,000 per tenure (D07)
- Waits for the OWNER's list of reports.
- **Success criteria:** SC1: purchasable per chapter per tenure, price editable, and the listed reports available after purchase.

### S7.4 History completeness for all chapters (E07)
- Waits for the OWNER's join-date source decision.
- **Success criteria:** SC1: every chapter has complete monthly history from its join date, and gaps are listed.

---

## 11. Daily wrap-up (orchestrator, 21:45 Wed and Thu)
Update `S-STATUS.md` and send the owner: tasks DONE with evidence, merged but not proven, blocked and why, tomorrow's first tasks.
