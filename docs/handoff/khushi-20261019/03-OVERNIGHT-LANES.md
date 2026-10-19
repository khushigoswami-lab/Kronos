# 03 - What was built overnight (Sun 18 to Mon 19 Oct 2026) and what is still unproven

Written for Khushi, who checks this on STAGING from 09:30 IST. Sasha is away until 09:00. Nothing was pushed to GitLab, merged or deployed. **Nothing below has been run on staging. Everything was tested only on the build PC, by Codex (Sol) runs that the orchestrator read, and by Sol and Argon reviews. GitLab CI on your merge request is the first independent check.**

## 1. What to merge
ONE merge request from `integration/staging-candidate-20261018` (head `dea2127b`), not five. The five lane branches below are kept as history: several fixes exist only on the combined branch (see section 3). If you prefer separate merges the order is 02E, K5.1, copy tools, K6.2, K6.1 last (K6.1 carries a database migration).
How to get it: git bundle `HANDOFF-PACK-for-Khushi/bundles/kronos-overnight-20261019.bundle` (sha256 `d2131937605f948a3dd040e1b0e3a5dc9074a41c7c666210ec774f9da3e306bd`; it needs the staging `next` commit `60feeb11` that you already have). `git fetch kronos-overnight-20261019.bundle 'refs/heads/*:refs/remotes/overnight/*'` then push the branch you want to GitLab yourself; Sasha decides at 09:00 whether the agents may push instead.
Merge windows stay: first 10 minutes of each hour, 09:00-22:00 IST. You merge.

## 2. The lanes
| Lane | What changes for users | Branch and tip | Evidence on this PC | Reviews |
|---|---|---|---|---|
| K6.1 central stats | Global and India stats come from one place, only a Super Admin edits them, a version check (409) and a history table protect them; editor keeps typed values after a conflict; archive/restore of a stats slide is recorded in the history. DATABASE MIGRATION `20261020000100_k6_1_stats_revision`. | `fix/k6-1-stats-correction-20261018` `0c76f47e` | pg tests 49 + archive 58 together; resolver, renderer, Python (CI font fixed) 414 + 111 pass; tsc, lint, build pass | Sol 3 rounds, Flash 2, Astra 1; the last Sol and Flash findings are fixed or accepted (section 5) |
| K5.1 progress bar | One progress card for deck generation across the screens and states | `test/k5-1-loader-matrix-20261018` `c16ae49d` | 348 unit tests, tsc 0 | Flash OK |
| K6.2 access | Server-side checks so Showrunner and LT cannot reach chapter settings or the PIN; PIN sharing through the new narrow endpoint `public-scoreboard-share` | `fix/k6-2-showrunner-server-audit-20261018` `cde74302` | 1,411 targeted tests | Astra: safe to merge to staging |
| 02E Slide Manager Save | One atomic Save for slide order, switches and sections with a revision (409 when stale); section Move Up/Down guarded | `fix/02e-slide-manager-atomic-save-20261018` `21b492a0` | many tests, see ledger | Sol, 4 rounds |
| Copy and tidy tools | Offline tools: convert slide clones to linked copies (K04) and tidy saved decks (02D), staging only, with dry run, plan hash and database identity check | `fix/k04-copy-conversion-deck-tidy-20261018` `22c54a4c` | 52 unit, 38 pg | Sol, 3 rounds |

## 3. Fixes that exist ONLY on the combined branch
1. Layout Save retries up to 3 times on a database serialization failure (a stats edit committing at the same moment gave a false "stale" 409). Real stale edits still get 409.
2. Chapter row lock is `FOR NO KEY UPDATE` in four slide routes (create, archive, clone, restore) like every other writer.
3. Copy converter also protects stats slides whose key has a numeric suffix (it would have tried an update the K6.1 database guard rejects).
4. Slide Manager page and hook (found when the old page tests ran against 02E): bounded initial reads, Undo of a dirty draft, restore visibility after a failed refresh; after any restore/Undo the rows and the revision come only from the fresh paired response; cold load waits for slide metadata and blocks editing if the list is incomplete.
5. Test repairs for tests that failed only on the combined tree (older Slide Manager page tests, chapter GET and PIN tests, two timing budgets, one stale SQL expectation).

## 4. Checks run on `dea2127b` (this PC)
Passed: type-check; lint 0 errors (501 warnings); production build; Vitest DOM 1,722 passed; Vitest node 7,954 passed (91 skipped); native node tests 824 passed; lane database tests 170/170 three times (forward, forward, reversed); Python tests 414 + 111 on the CI image with the CI fonts (run on `8f8ed12f`, no Python file changed afterwards).
Not run on `dea2127b`: nothing on staging; the 70 database suites that the unit projects exclude other than the lane ones; native PowerPoint.
Known failures that exist on the base too (not ours): `sponsor.postgres` reference read-back (a 5 second Prisma transaction expires); migration `20260411_add_slips_audit_and_profile_otp` cannot be replayed from an empty database (missing `ReportType`); linked-copies racing-copy test (expects 409, gets 200); preview-signing tests need a signing configuration. The K6.1 migration itself was checked on an empty and on a legacy-seeded snapshot: legacy stats strings and array order unchanged.

**Unproven, in one place:** anything running on staging; the first independent run (GitLab CI on your merge request); native PowerPoint rendering; the Visitor photos, Champions order (A to Z by name, per owner 19 Oct), circular ring and Tenure derivation (no automated test, check by eye); the stats-history protection under the real runtime database role (Sasha decides the role); ingress behaviour of the new `public-scoreboard-share` endpoint. **Proven on this PC only:** the checks listed above.

## 5. Accepted risks and known limits (decided overnight, no owner available)
1. Deploy order: the migration runs before the new app replica. If the replica fails its readiness check, the old replica cannot save stats edits until you fix forward (everything else keeps working). Deploy K6.1 in a quiet window and watch readiness.
2. The migration holds strong table locks briefly while it validates; tables are small.
3. An admin demoted in the same instant as a stats write could still save once (microsecond window).
4. A missing Noto Sans font makes the stats slide get left out of a deck with a log line (existing slide-isolation design). The runtime image installs `fonts-noto-core`: after deploy run `fc-list | grep -i "noto sans"` in the ppt-service container and generate one deck. The CI python job now installs the font too (one line in `.gitlab-ci.yml`).
5. Copy tools: the database identity check falls back to name, address and port when the role cannot read the cluster id, so two clusters with identical values would look the same. Record the identity on staging first, never run through a tunnel, read the strength line it prints; follow `C:/CodexWorkspaces/gogreen-ui-20261018/copy/.ui-evidence/RUNBOOK-STAGING-K15.md` and `RUNBOOK-STAGING-02D.md`.
6. Slide Manager: after "dirty draft, archive a slide, Discard" the next ordinary Save can show a false stale message and ask for a reload. Nothing is lost. Suggested follow-up: Discard reloads the baseline without keeping the draft.
7. Migration CHECK expressions use unqualified operators; the migration runs as the database owner, so this is outside the threat model.
8. Archive without a revision in the request skips the stale-intent check (the lock and history still apply).
9. K6.2 behaviour to CONFIRM with Sasha: settings including the PIN are now hidden from LT members in the chapter GET (the old test expected them); sharing the PIN goes through `public-scoreboard-share`. One older test was changed to expect this.
10. Merge check (Argon, read-only) of the three files both K6.1 and K6.2 changed: authorization still runs before every stats read or write, central stats stay Super Admin only, and the chapter GET gives LT and Showrunner only metadata fields (no settings, PIN or stats). It also noted that `ppt-draft` lets a Chapter Admin through without the PPT module check; that is the base behaviour (the base route checked `chapter.manage` only), not something the merge introduced.
11. Not covered by any automated test, so check by eye on a generated staging deck: Visitor slide photos (the four-field layout, pagination and fonts do have tests), Champions order (A to Z by name, per owner 19 Oct), the circular ring layout, Tenure derived from the join date.

## 6. Your checks on staging
Each lane has click-by-click manual proof steps in its evidence folder: `C:/CodexWorkspaces/gogreen-k61-20261018/k61/.k61-evidence/MANUAL-PROOF.md`, and `C:/CodexWorkspaces/gogreen-ui-20261018/{k51,k62,save}/.ui-evidence/MANUAL-PROOF.md`; the copy tools use the two runbooks above. Everything the agents wrote is in `G:/Projects/GoGreen/artifacts/owner-decisions-20261018/` (`LANE-LEDGER.md` is the full log, `lane-reports/` the task reports, `ui-plan-20261018/reviews/` the review outputs). The evidence folders live on the build PC; ask to have them copied if you cannot reach them.
Minimum after deploy: stats edit as Super Admin (and a conflicting edit from a second tab); one generated deck with a stats slide, Visitor, Champions, ring and tenure inspected; Slide Manager Save from two tabs (stale 409), section Move Up/Down, archive and restore of a slide; progress card on a generation; LT member cannot see the PIN in the chapter GET, share works; font check from section 5.4.

## 7. Waiting for Sasha (from 09:00)
1. May the agents push these branches to GitLab, or do you push from the bundle?
2. The runtime database role: the protection of the stats history assumes the app role is not the table owner (see `.k61-evidence/OWNER-RUNTIME-ROLE.md` in the K6.1 worktree). Decide before the K6.1 deploy.
3. Confirm the K6.2 PIN behaviour for LT members (section 5.9).
4. Timing of the one production release after staging is signed off; afterwards hotfixes only.
