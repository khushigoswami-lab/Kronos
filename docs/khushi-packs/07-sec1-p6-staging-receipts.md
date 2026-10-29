# Task pack 07: SEC-1 phase 6: the staging pack (rollback probes, deployment and mail instructions, closure) and the staging receipts (SEC1-T14d..T15G)

For: Khushi. Written by the Kronos review session (Opus). Risk: High (documents only, no code; but an operator will run
the SQL you write on the staging database and follow the deployment steps you document, and one wrong word in the probe
could commit an irreversible change). Our review job merges your MRs into `hotfix/sec1` in the next window after review, not into `next`
or `main`.

Target: see 00-INDEX.md

**This pack has two parts and two MRs, because a human operator's staging session sits between them.**
- **Part A (MR 1):** you write three sections of the operator pack (T14d, T14e, T14f). **Start rule A:** don't start
  until our message says **pack 06's MR is merged into `hotfix/sec1`**, names the `hotfix/sec1` SHA to branch from, and
  contains the line **`Staging route: R1`** (see §4). Until then, read this pack but don't create branches or push
  anything.
- **Part B (MR 2):** you reconcile the receipts the operator returns (T15a, T15b, T15c) and run the staging gate
  (T15G). **Start rule B:** don't start until our message says **the operator's receipts are returned**, names the
  folder they are in, names the SHA the staging session served, names the `hotfix/sec1` SHA to branch from, and contains
  the line **`Staging route: R1`**. Until then you do nothing for Part B. A message for Part B never means "go and run staging yourself".

**You never touch staging or production in this pack.** The SQL, the staging configuration and the deploy are run by
our operator: the Kronos review team or the owner (humans, never you). You write the files and later read the sanitised
receipts.

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see in the
code or the branch, follow **"If you get stuck"** at the end; don't guess.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Part A: branch setup, packs 02-06 check, route line check | §2 |
| 2 | Part A: write PACK Part D (T14d), Part E (T14e), Part F (T14f) and the PROOF part-A section | §4, §5a, §5b, §5c |
| 3 | Part A: the document checks, commit, MR | §6 |
| 4 | (wait: our operator runs the staging session; nothing for you) | §1 |
| 5 | Part B: branch setup, receipts check | §2 |
| 6 | Part B: reconcile T15a, T15b, T15c into PROOF (and the RECOVERY rehearsal note) | §7a, §7b, §7c |
| 7 | Part B: T15G, the gate (four commands, gate exits) + staging index and verdict line, commit, MR | §7d, §8 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json`.
  If you ever need to install, it is `npm ci`, never `npm install`.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` the way you do for
  your other worktrees. Don't run a separate install in the worktree. Remove each worktree after its MR merges.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- **No SQL, no seed script, no deploy and no data change against staging or production, by you.** No production
  logins. No SSH to the staging VM. This pack's SQL and staging configuration are written by you and run by our operator;
  the deploy command is not written by you at all (our review team supplies the reviewed one, Part E, E2). You also run no
  local database for them (the optional rehearsal in "Plan gaps" is ours).
- Don't run the whole unit suite locally (this host's capacity rule). The MR pipeline's `unit-tests` job runs it.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts.
- Receipts you receive are sanitised on purpose. If one contains a PIN, a private profile link, an OTP code, a
  temporary password, a cookie or a secret hash column, don't copy it anywhere: stop and tell us (see "If you get stuck").

## 1. Why, and who does what
SEC-1 is only accepted when a human has proved it on a served build with a real database and real mail paths. The unit
tests of packs 02-06 prove the code; they cannot prove committed rows, cookies, mail delivery, or that the database
protections hold. Those proofs are one operator session on staging. This pack is the written recipe for that session
(Part A) and the check that its returned evidence really shows what the cards require (Part B).

| Who | Does |
|---|---|
| **You (Khushi)** | Part A: write PACK Parts D, E, F. Part B: read the returned receipts, fill the PROOF tables, run the T15G gate. |
| **Our operator** (the Kronos review team or the owner; never you) | Validates the PACK against the live environment (environment, database definitions, mail isolation), takes the staging lease, unparks the VM, deploys, sets mail isolation, creates fixtures through the normal routes, runs the SQL probes, runs cards A-E in browsers, rehearses the recovery, restores settings and `next`, closes the session, writes the receipts. |
| **Our review team** | Supplies the reviewed staging-only SSH command and the reviewed operator recovery command (Part E, E2), validates migration compatibility before the deploy, and supplies the operator trigger sequence for the E-AUTOSAVE and E-SUBMIT variants of card E (Part E, E8). |
| **Our controller** | Records the production base, the pipeline and image digests, the route (§4, R1), freezes pushes to `next` and any deployment schedule for the session, holds the receipts. |
| **Owner** | Decisions only: the release-SHA policy (§2), the mail path, fixture disposition. |

Facts the PACK must carry (all checked at `ac3ac9f5`; the line numbers are in the exact text below):
1. **Staging is locked down on purpose** (`DISABLE_EMAILS=true`, SMTP blank, the notify addresses set to `disabled`,
   outbound ports 25/465/587 rejected). With pack 03, a usable member on a locked-down staging gets `503`, not a code.
   So the mail proof needs a deliberate, recorded, reversible change (Part E).
2. **There is no mail relay or failure-injection facility in the repository.** No relay, fault mode or "relay-failure
   procedure" exists in `docs`, `scripts`, the compose files or CI. Anything that needs one is **BLOCKED with evidence**
   unless the operator brings one and records it (Part E). You do not build one.
3. **Enabling `profilePreservationRequired` is irreversible once committed** (the database refuses to clear it or to
   delete the chapter). The probe may enable it only on a synthetic chapter, inside a transaction that always ends in
   `ROLLBACK`. The probe proves the database guards, **not** protected browser journeys. Those stay **NOT PROVEN**.
4. **A changed served SHA invalidates a receipt.** Every receipt names the full served SHA; Part B rejects mismatches.

## 2. Branches
### Part A
```bash
HOTFIX_SHA=<the full SHA named in our start message>
ROUTE=<copied from the line "Staging route: ..." in our start message; it must be R1>
git fetch gitlab
git rev-parse gitlab/hotfix/sec1                       # Must print $HOTFIX_SHA exactly. If the remote has advanced, obtain a replacement start message naming the approved SHA before branching.
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 gitlab/hotfix/sec1 && echo BASE-OK
git log --oneline ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85..gitlab/hotfix/sec1   # packs 02-06 and our merges of them
git ls-tree --name-only gitlab/hotfix/sec1 docs/sec1/
git grep -n -E "^# SEC-1 group [0-9] proof" gitlab/hotfix/sec1 -- docs/sec1/SEC-1-PROOF.md
git grep -n -E "T14a|T14b|T14c" gitlab/hotfix/sec1 -- docs/sec1/SEC-1-STAGING-PROOF-PACK.md
git grep -n "SEC1 admin" gitlab/hotfix/sec1 -- src/lib/member-access/sec1-transport.test.ts && echo PACK05-OK
git grep -n -F '(?:[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?\.)+[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?$/i' gitlab/hotfix/sec1 -- src/lib/member-access/recipient.ts && echo SYNTAX-OK
```
- The `ls-tree` must list `SEC-1-PROOF.md`, `SEC-1-RECOVERY.md` and `SEC-1-STAGING-PROOF-PACK.md`.
- The PROOF `grep` must list the proof headings of groups 1 to 5 (packs 02 to 06). The PACK `grep` must find all three of
  T14a, T14b and T14c (pack 06's parts). Write down the exact PACK headings that contain them: you cross-refer to them
  by those exact heading texts below.
- Packs 02-06 are merged prerequisites, including pack 02's corrected (stricter) `MAILBOX_SYNTAX`. `PACK05-OK` and
  `SYNTAX-OK` must both print (`SYNTAX-OK` finds the end of the corrected rule in `recipient.ts`).
- If `ROUTE` is not `R1`, or any check fails, stop (see "If you get stuck").

Then:
```bash
git worktree add .worktrees/sec1-p6-staging-pack -b sec1/p6-staging-pack gitlab/hotfix/sec1
cd .worktrees/sec1-p6-staging-pack
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK
```
- Run every later Part A command inside that worktree. **Never** branch from `next` or `main`, never merge or
  cherry-pick anything from `next`. Remove pack 06's worktree if its MR is merged:
  `git worktree remove .worktrees/<pack 06's folder>` (from the main checkout; `git worktree list` shows it).

### Part B (only after start rule B)
Same checks with the SHA of **Part B's** start message (it contains your merged Part A), then:
```bash
git worktree add .worktrees/sec1-p6-staging-receipts -b sec1/p6-staging-receipts gitlab/hotfix/sec1
cd .worktrees/sec1-p6-staging-receipts
git log -1 --format=%H   # "Branched from"
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK
SERVED_SHA=<the full SHA our Part B message says staging served>
git cat-file -e "$SERVED_SHA^{commit}" && echo SERVED-KNOWN
git merge-base --is-ancestor "$SERVED_SHA" HEAD && echo SERVED-IS-ANCESTOR
git diff --name-only "$SERVED_SHA" HEAD       # must list only files under docs/sec1/
```
- `STAGED_SHA` (defined in §4, next to `SERVED_SHA`) is the deployed hotfix SHA, equal to `SERVED_SHA` under R1; it is not
  Part B's branch-start SHA. Run
  `git merge-base --is-ancestor "$SERVED_SHA" HEAD` and `git diff --name-only "$SERVED_SHA" HEAD`; require ancestry and
  only `docs/sec1/` differences. This comparison does not establish exact-SHA acceptance. **Human step—owner/controller:**
  resolve the later proof-commit and production merge-commit SHA policy before the session. Never substitute a fast-forward.

## 3. Files you may change
| # | File | Part | What |
|---|---|---|---|
| 1 | `docs/sec1/SEC-1-STAGING-PROOF-PACK.md` | A | append Parts D, E, F (§5). Pack 06's text stays word for word. |
| 2 | `docs/sec1/SEC-1-PROOF.md` | A and B | append one section per part (§6, §7). Groups 1-5 stay word for word. |
| 3 | `docs/sec1/SEC-1-RECOVERY.md` | B | append one "Staging rehearsal result" section (§7c). Nothing else in it changes. |

Nothing else. Not code, not tests, not `docs/DEPLOYMENT.md` (it is stale and out of SEC-1), not the planning folder, not
`package.json`. The probe is a block of text inside the PACK, not a script file in the repo.

## 4. Staging route: R1 (decided; the start message repeats it)
The owner chose R1. This statement governs the pack, Part E and every receipt:

> Staging route: R1. Copy only R1 into Part E, including this line. Route not selected: R2, historical only and unavailable for this session. Packs 02–06, including corrected MAILBOX_SYNTAX, are merged prerequisites. The operator is the Kronos review team or owner, never Khushi.

This statement is addressed to you; it is not PACK text and is not copied into the PACK. Part E carries only the lines E2
lists, so the §6 `R2` grep finds exactly one line.

**Our start message for Part A carries exactly one route line, `Staging route: R1`.** You write only the R1 block
(below) into PACK Part E, copied verbatim, directly under the line `Staging route: R1`, and you end Part E's route text
with the two lines `Route not selected: R2, historical only and unavailable for this session.` and `The operator is the
Kronos review team or owner, never Khushi.` Everything else in Parts D, E, F, and all of Part B, is written for R1 only.
There is no R2 recipe in this pack, and none may appear in the PACK: the one `Route not selected` line is all it says
about R2.

`SERVED_SHA` is the full SHA the staging app serves. Health reports the 8-character image tag, not a full SHA
(`src/app/api/health/route.ts:93`), so every receipt keeps the pipeline-to-commit mapping.

`STAGED_SHA` is the full `hotfix/sec1` SHA that the controller froze and the operator deployed to staging; it is the build
staging serves while this pack's receipts are taken, so under R1 `STAGED_SHA` = `SERVED_SHA`. The receipts of this pack are
on `STAGED_SHA`, which can differ from `RELEASE_SHA` (the final pack 08 merge commit on `hotfix/sec1`, the SHA the owner's
exact-SHA go names); the closure step in pack 08, where the operator redeploys `RELEASE_SHA` to staging and re-checks it,
re-verifies it. Wherever `RELEASE_SHA` appears in this pack it means that pack 08 SHA, never the SHA staged for these receipts.

### Route R1: deploy the hotfix ref directly (v6 section 7 step 4)
PACK TEXT, copy verbatim into Part E:
1. **Meaning.** Staging serves the hotfix build alone. `SERVED_SHA` = `STAGED_SHA` = the full SHA of `hotfix/sec1` that
   the controller froze. `next` is not advanced to obtain this proof; the hotfix reaches `next` later by a forward merge
   (a merge commit), outside this session.
2. **Nothing in the repo does this automatically, and this pack contains no deploy command.** The only automated staging
   deploy is the `deploy-next` job (`.gitlab-ci.yml:456-519`); it runs only on `next` (`:472`) and hard-codes
   `DEPLOY_BRANCH=next` (`:485`). The hotfix push pipeline only builds images (`build-hotfix`, `:332-368`, push-only
   `:346-347`, SHA-tagged pushes `:361`, `:364`, `:367`). Therefore:
   > **Human step—review team:** supply the reviewed staging-only SSH command before Part A starts, using `.gitlab-ci.yml:483–486`, candidate bootstrap bytes, explicit hotfix ref/full SHA/tag, staging credentials and variables. Include the health checks from :487–519 bound to STAGED_SHA. Validate migration compatibility before deployment. Migration failure does not automatically roll back; stop, inspect served state, and invoke reviewed operator recovery. At closure restore mail settings, redeploy the frozen next head and verify health.

   Here "Part A" means the PACK's Part A (the T14a requests): the reviewed command is in hand before any of its requests
   is run.

   What the reviewed command must carry, so the operator can check it (the values are the operator's and are never
   written in the PACK): the `:483-486` SSH-and-bootstrap shape; `DEPLOY_BRANCH=hotfix/sec1` (or the controller's
   recorded replacement), `EXPECTED_COMMIT_SHA=<STAGED_SHA, 40 hex>` and `IMAGE_TAG=<the first 8 characters of
   STAGED_SHA = that pipeline's CI_COMMIT_SHORT_SHA>` in place of the `:485` values `DEPLOY_BRANCH=next`,
   `EXPECTED_COMMIT_SHA=$CI_COMMIT_SHA` and `IMAGE_TAG=$CI_COMMIT_SHORT_SHA`; the other `:485` variables
   (`CI_REGISTRY`, `CI_REGISTRY_USER`, `CI_REGISTRY_PASSWORD`, `CI_REGISTRY_IMAGE`, `DEPLOY_USER`, `DEPLOY_HOST`,
   `PUBLIC_HOSTNAME=staging.letsdoitsmartly.com`, `PPT_JOB_MIN_FREE_BYTES=8589934592`) as the staging job sets them;
   `scripts/release-bootstrap.sh` streamed on stdin, taken from the candidate, not from the VM or an old copy
   (`git show <STAGED_SHA>:scripts/release-bootstrap.sh`); and the health check of `:487-519` with `STAGED_SHA` where
   the job uses `CI_COMMIT_SHA` (`:503-505`): HTTP 200, `status:"ok"`, `db:"connected"`, `version` equal to
   `STAGED_SHA` or its first 8 characters, up to five attempts.
3. **What the scripts do** (so the operator knows what a stop means): `release-bootstrap.sh:9-11` requires the three
   variables; `:12` defaults `DEPLOY_BRANCH` to `next` (never leave it implicit); `:15-18` requires `IMAGE_TAG` to be a
   prefix of the SHA; `:28-33` takes the host's release lock or stops; `:38-41` refuses a dirty tracked checkout;
   `:43-45` fetches the named branch, requires the SHA to exist, resets to it. **It does not check that the SHA lies on
   that branch**, so the operator verifies `git ls-remote gitlab refs/heads/hotfix/sec1` equals `STAGED_SHA` first.
   The bootstrap then hands over to `deploy-next-remote.sh`, which runs `scripts/deploy/docker-cleanup.sh`
   (`deploy-next-remote.sh:52`: an image, build-cache and stopped-container prune) and then
   `deploy-zero-downtime.sh`. That script checks the preservation floor (`:262-285`), writes a pre-migration `pg_dump`
   under `backups/` (`:306-312`) and runs `prisma migrate deploy` from the new image (`:370`) under
   `set -euo pipefail` (`:2`). **There is no automatic rollback on a migration failure.** The script's rollback
   (`rollback_and_exit`, `:180-198`) is called only by the two post-swap image assertions (`:489`, `:497`); readiness,
   image-identity and smoke-test failures exit 1 with a message that the accepted containers are preserved
   (`:398-408`, `:434-444`, `:454-458`, `:475-478`). After any non-zero exit the operator stops, inspects the served
   state (health version and the running containers) and invokes the reviewed operator recovery. Nothing in this pack
   assumes a rollback happened.
4. **Freeze `next` for the session (controller).** The controller freezes pushes to `next` and any deployment schedule,
   from before the deploy until the closure redeploy (item 6) is verified, and records the frozen `next` head (full
   SHA) in `deployment-manifest`. Any push to `next` runs `deploy-next` and replaces the candidate on staging. The
   operator re-reads health after any restart.
5. **Known mismatch to record, not to fix.** Staging's database may already carry `20261020000100_k6_1_stats_revision`,
   which exists only on `next`; the hotfix image does not contain it. Before deploying, the operator saves the
   migration inventory (`db-baseline`) and the review team validates migration compatibility (item 2). Whether
   `migrate deploy` tolerates an applied migration the image lacks is **NOT VERIFIED**. If the first deploy stops on it
   there is no automatic rollback (item 3): the operator stops, inspects the served state, invokes the reviewed
   operator recovery and reports BLOCKED with the log.
6. **At closure** the operator restores every mail setting (E5), redeploys the frozen `next` head by the reviewed
   command (the same kind of command, with `DEPLOY_BRANCH=next` and that head's SHA and 8-character tag) and verifies
   health bound to that SHA. Staging does not stay on the hotfix build. `./scripts/rollback.sh [tag]` on the VM
   (`docs/DEPLOYMENT.md:172-185`; migrations are not reverted) is a recovery action, not a closure step; the operator
   records which was used.

### Host pre-checks (operator, in the PACK)
PACK TEXT, copy into Part E:
- `ls -l ~/bni-tlr/.preservation-release-floor` on the staging VM. Absent means no restriction. Present: record
  `floor_commit` and confirm `git merge-base --is-ancestor <floor_commit> <the SHA being deployed>` exits 0. A failure is a
  **STOP** (the script refuses with "release candidate is older than the preservation release floor",
  `scripts/lib/release-safety.sh:98-150`).
- `git -C ~/bni-tlr status --porcelain --untracked-files=no` prints nothing (`release-bootstrap.sh:38-41` refuses otherwise).
- Production base unchanged (controller): `GET https://bni.letsdoitsmartly.com/api/health` `version` reads `ac3ac9f5`
  and `git ls-remote gitlab refs/heads/main` equals `ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85`. If main has moved, stop
  and ask the owner.

## 5. What you write in Part A (three sections of the PACK, plus a PROOF section)
Append to `docs/sec1/SEC-1-STAGING-PROOF-PACK.md`, below pack 06's text, in this order and with these exact headings.
Blocks marked **PACK TEXT** are copied verbatim (they are the operator's recipe; a reworded line is a changed recipe).
Anything in `<angle brackets>` is filled by you from the repo (where the text says so) or stays as written for the
operator. Operator inputs remain placeholders marked `UNVALIDATED`; repository source literals and required public service
URLs are allowed. Never include operator credentials or personal data (an SSH host or user, a key, a registry value,
a password, a token, a PIN or a personal address).

### 5a. `## Part D: rollback probes (SEC1-T14d)` (doc only; nothing is run by you)
PACK TEXT:
> **Operator only.** These probes check three database protections on synthetic rows that exist only inside one
> transaction that always ends in `ROLLBACK`. They prove the database guards. They do **not** prove that a protected
> chapter's browser journeys work: that stays **NOT PROVEN**.
>
> **Never:** `psql -1`, `psql --single-transaction`, a `COMMIT`, an autocommit session that wraps the file in its own
> transaction, or any change to a real chapter. A committed `profilePreservationRequired = true` can't be undone through
> the application, and the database then refuses to delete that chapter
> (`prisma/migrations/20261003120000_profile_preservation/migration.sql:205-221`). If anything asks you to type
> `COMMIT`, stop (there is none).
>
> **Step 0 (separate statements, before the transaction).**
> 1. Identity and baseline; **all `sec1probe-%` counts must be 0**:
> ```sql
> SELECT current_database(), current_user;
> SELECT (SELECT count(*) FROM "Chapter" WHERE "id" LIKE 'sec1probe-%') AS chapters,
>        (SELECT count(*) FROM "Member" WHERE "id" LIKE 'sec1probe-%') AS members,
>        (SELECT count(*) FROM "MemberProfile" WHERE "id" LIKE 'sec1probe-%') AS profiles,
>        (SELECT count(*) FROM "ProfileSubmission" WHERE "id" LIKE 'sec1probe-%') AS submissions,
>        (SELECT count(*) FROM "ProfileSnapshot" WHERE "chapterId" LIKE 'sec1probe-%') AS snapshots,
>        (SELECT count(*) FROM "Chapter" WHERE "profilePreservationRequired") AS protected_chapters;
> ```
> Confirm the database is the **staging** one; write `protected_chapters` down (the read-back compares to it).
> 2. The base tables are not created by any migration in the repository, so the live columns are unverified. Print
> `\d "Chapter"`, `\d "Member"`, `\d "MemberProfile"`, `\d "ProfileSubmission"`. **Stop** if a NOT NULL column without a
> default is missing from the INSERT column lists in the script below.
> 3. Print the protections the probes rely on. Expected: 11 trigger rows (7 guards, 4 bridges) all `O`; 1 index row;
> 1 constraint row with `convalidated = f` (added `NOT VALID`; expected):
> ```sql
> SELECT tgname, tgrelid::regclass AS on_table, tgenabled FROM pg_trigger
>   WHERE NOT tgisinternal AND tgname LIKE '%profile_preservation%' ORDER BY tgname;
> SELECT indexname, indexdef FROM pg_indexes WHERE indexname = 'ProfileSubmission_one_pending_per_member';
> SELECT conname, convalidated, pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'MemberProfile_video_xor_photos';
> ```
>
> **The script.** Save the lines of the script block below as `probe.sql` without the leading `> ` quote marker and without
> the two fence lines (Step 0 statements are typed without the marker too), replace every `<RUN>` with the run id
> (lower-case letters and digits only), and check that `grep -c '<RUN>' probe.sql` and `grep -c '^>' probe.sql` both
> print 0. Run it through the operator's recorded connection method (the receipt names the method) with the command
> below. A plain pipe to `tee` would hide psql's own exit status, so the status line keeps both:
> ```bash
> set +e
> psql -X -v ON_ERROR_STOP=1 -f probe.sql 2>&1 | tee db-protections-raw.txt
> rc=("${PIPESTATUS[@]}")
> printf 'psql=%s tee=%s\n' "${rc[0]}" "${rc[1]}"
> ```
> Require both statuses 0, three probe notices, PROBE-END and independent read-back; otherwise STOP. Expected: the status
> line `psql=0 tee=0`, three `PROBE-PASS` lines, then `PROBE-END`. Any `PROBE-FAIL`, error or other exit status is a
> **STOP**: the open transaction is rolled back by the disconnect; report FAIL with the full text.
> ```sql
> SET client_min_messages = notice;
> BEGIN;
> INSERT INTO "Chapter" ("id","name","slug","updatedAt")
>   VALUES ('sec1probe-<RUN>-c','SEC1 probe <RUN>','sec1probe-<RUN>-slug', now());
> INSERT INTO "Member" ("id","chapterId","firstName","lastName","email","company","category","joinDate","updatedAt")
>   VALUES ('sec1probe-<RUN>-m','sec1probe-<RUN>-c','Probe','Member','sec1probe-<RUN>@probe.invalid','Probe Co','Probe', now(), now());
> INSERT INTO "MemberProfile" ("id","memberId","profileToken","displayFirstName","displayLastName","updatedAt")
>   VALUES ('sec1probe-<RUN>-p','sec1probe-<RUN>-m','sec1probe-<RUN>-tok','Probe','Member', now());
> INSERT INTO "ProfileSubmission" ("id","memberProfileId","memberId","submittedData")
>   VALUES ('sec1probe-<RUN>-s1','sec1probe-<RUN>-p','sec1probe-<RUN>-m','{"sec1probe":1}'::jsonb);
> -- PROBE 1: a second PENDING submission for the same member must hit the partial unique index
> DO $$ DECLARE c text; BEGIN
>   BEGIN
>     INSERT INTO "ProfileSubmission" ("id","memberProfileId","memberId","submittedData")
>       VALUES ('sec1probe-<RUN>-s2','sec1probe-<RUN>-p','sec1probe-<RUN>-m','{"sec1probe":2}'::jsonb);
>     RAISE EXCEPTION 'PROBE-FAIL 1: second PENDING was accepted';
>   EXCEPTION WHEN unique_violation THEN
>     GET STACKED DIAGNOSTICS c = CONSTRAINT_NAME;
>     IF c IS DISTINCT FROM 'ProfileSubmission_one_pending_per_member'
>        AND position('ProfileSubmission_one_pending_per_member' in SQLERRM) = 0 THEN
>       RAISE EXCEPTION 'PROBE-FAIL 1: wrong constraint % (%)', c, SQLERRM;
>     END IF;
>     RAISE NOTICE 'PROBE-PASS 1: % | %', c, SQLERRM;
>   END;
> END $$;
> -- PROBE 2: product video AND product photos on one profile must hit the XOR check
> DO $$ DECLARE c text; BEGIN
>   BEGIN
>     UPDATE "MemberProfile" SET "productServiceVideo" = 'https://sec1probe.invalid/v.mp4',
>       "productPhotos" = '["https://sec1probe.invalid/p.jpg"]'::jsonb WHERE "id" = 'sec1probe-<RUN>-p';
>     RAISE EXCEPTION 'PROBE-FAIL 2: video plus photos was accepted';
>   EXCEPTION WHEN check_violation THEN
>     GET STACKED DIAGNOSTICS c = CONSTRAINT_NAME;
>     IF c IS DISTINCT FROM 'MemberProfile_video_xor_photos'
>        AND position('MemberProfile_video_xor_photos' in SQLERRM) = 0 THEN
>       RAISE EXCEPTION 'PROBE-FAIL 2: wrong constraint % (%)', c, SQLERRM;
>     END IF;
>     RAISE NOTICE 'PROBE-PASS 2: % | %', c, SQLERRM;
>   END;
> END $$;
> -- PROBE 3: protection is switched on for the SYNTHETIC chapter only, inside this transaction
> UPDATE "Chapter" SET "profilePreservationRequired" = true WHERE "id" = 'sec1probe-<RUN>-c';
> DO $$ BEGIN
>   BEGIN
>     DELETE FROM "ProfileSubmission" WHERE "id" = 'sec1probe-<RUN>-s1';
>     RAISE EXCEPTION 'PROBE-FAIL 3: protected submission delete was accepted';
>   EXCEPTION WHEN raise_exception THEN
>     IF SQLERRM IS DISTINCT FROM 'Protected profile preservation record cannot be deleted' THEN RAISE; END IF;
>     RAISE NOTICE 'PROBE-PASS 3: guard raised "%"', SQLERRM;
>   END;
> END $$;
> ROLLBACK;
> SELECT 'PROBE-END: rolled back' AS result;
> ```
> **Independent read-back (a NEW psql session after the script ended).** Rerun the Step 0 count query: every `sec1probe-%`
> count is 0 (including `snapshots`) and `protected_chapters` equals the baseline. Then
> `SELECT "id","profilePreservationRequired" FROM "Chapter" WHERE "id" IN (<fixture chapter ids from fixture-manifest>);`
> shows all `false`. Compare the fixture-scoped OTP, grant and submission counts with `db-after`.
>
> **Stop conditions:** wrong database identity; any `sec1probe-%` row already present; a `\d` mismatch; any `PROBE-FAIL`;
> a `psql` or `tee` status other than 0; any need to type `COMMIT`; a connection method that auto-commits or wraps the file. A committed protected synthetic
> chapter is permanent and needs an owner decision: stop and report, never "fix" it.
>
> **Snapshot counts are not an "unchanged" signal.** The bridge triggers write `ProfileSnapshot` rows on every insert,
> update or delete of Member, MemberProfile, ProfileDraft and ProfileSubmission, even when the flag is off, so ordinary
> fixture creation leaves snapshot rows. Judge "unchanged" on the `sec1probe-%` rows and on fixture-scoped OTP, grant and
> submission counts.
>
> **Not probed on purpose:** the protected draft-update guard, and Member or MemberProfile deletes. Don't add probes.

### 5b. `## Part E: deployment and mail-failure instructions (SEC1-T14e)` (doc only)
Write these sub-parts in this order. Facts are checked; operator values stay placeholders.

**E1. Base and build.** PACK TEXT: "Hotfix base: `ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85`. Its job `build-hotfix` is
`.gitlab-ci.yml:332-368@ac3ac9f5`: it runs only on a push to a `hotfix/*` branch (`:346-347`), fails closed if
`NEXT_PUBLIC_ZOHO_ACCOUNT_ID` or `NEXT_PUBLIC_ZOHO_API_KEY` is missing (`:351-352`), and pushes SHA-tagged images: app
`:361`, ppt-service `:364`, worker `:367`. Default `next` deployment is **not** this recipe."

**E2. Route.** The line `Staging route: R1`; then the R1 block from §4, verbatim (it carries the review team's Human step
for the reviewed SSH command, the health gate bound to `STAGED_SHA`, the migration rule and the closure redeploy); then
the "Host pre-checks" block verbatim; then the two lines `Route not selected: R2, historical only and unavailable for this
session.` and `The operator is the Kronos review team or owner, never Khushi.` You write no deploy command and no SSH
line anywhere in Part E: the reviewed command is the review team's to supply.

**E3. Manifest to freeze before any deploy** (a table the operator fills; each row is a field of `deployment-manifest`):
`HOTFIX_REF` | `STAGED_SHA` (40 hex; equals `SERVED_SHA` under R1) | `git ls-remote gitlab refs/heads/<ref>` equals it | pipeline
link, green on exactly that SHA | `build-hotfix` success | `IMAGE_TAG` (8 characters, prefix of the SHA) | the health-to-pipeline
mapping (`HEALTH_VERSION` = `IMAGE_TAG` = the pipeline's short SHA = the first 8 characters of `STAGED_SHA`) | app, worker,
ppt-service digests | staging host and database identity | initial `GET /api/health` (`status`, `db`, `version`) | rollback
target (the accepted tag before the session) | the frozen `next` head (full SHA, from the controller) | the reviewed deploy
command and the reviewed recovery command, identified by name (never by their text) | active colour and health after the
deploy. **An unknown or mismatched row blocks the deploy.** Any restart (a container re-creation for mail settings counts)
needs the served SHA re-confirmed from health.

**E4. Operator-supplied inputs** (a list; each line ends `UNVALIDATED until ticked in operator-validation`): staging host,
SSH user and key; registry address, user, credential; the `psql` connection method; compose file set and env file
locations; Cloudflare Access: whether `/profile/...` and `/api/public/...` are reachable from fixture browsers without a
challenge; bootstrap SUPER_ADMIN login; the mail sink (host, port, credential names, reachable from the app container,
accepts and stores but **never forwards**); the sink's **rejection mode** (it must be able to reject the member's
confirmation alone and the administrator notice alone, as N4 and N5 need) and how it is switched; the controlled
inboxes (usable, replacement, notify) on a domain the operator controls; where private fixture links and PINs are kept;
who starts the staging VM (`unpark`); the reviewed staging-only SSH command and the reviewed operator recovery command
(supplied by the review team, E2); the reviewed trigger sequence for the E-AUTOSAVE and E-SUBMIT variants (supplied by
the review team, E8).

**E5. Mail isolation.** PACK TEXT table, then the rules:

| Setting (container env, `.env.docker`) | Lock-down value | Mail-proof value | Restore to |
|---|---|---|---|
| `DISABLE_EMAILS` | `true` | `false` (only exact `true` disables: `isEmailSendingDisabled` in `src/lib/email.ts`) | `true` |
| `SMTP_HOST` | blank | the sink's host. Never blank: blank falls back to `smtp.gmail.com` (`email.ts:5` at `ac3ac9f5`) | blank |
| `SMTP_PORT` | unset (default 587, `email.ts:6`) | the sink's port; not 25, 465 or 587 unless the owner approves a firewall exception in writing | unset |
| `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | blank | the sink's, if any; never a real provider credential | blank |
| `PROFILE_SUBMISSION_NOTIFY_EMAIL` | `disabled` | a controlled list on the sink: N1's usable list for every card outside N1 to N6, and the lists of slots N1 to N3 below (with `disabled` the administrator notice never sends, `email.ts:526`) | `disabled` |
| `CHAPTER_SETTINGS_NOTIFY_EMAIL`, `FETCH_FAILURE_ALERT_EMAIL` | `disabled` | leave `disabled` | `disabled` |
| `PROFILE_ACCESS_SIGNING_KEY` | set | set and non-blank, value never printed (verification fails closed without it) | set |

- `unset` or blank is not `disabled`: an unset or empty notify variable falls back to `developer02@technodoc.in`
  (`email.ts:275-276`, `:710-712`; `FETCH_FAILURE_ALERT_EMAIL` also `:141-142`). Every message, including the
  fixture-setup mail to S1 (Part B.4) and mail that other staging users trigger, must end in the sink.
- The reject rule for outbound 25/465/587 stays. Only the sink's own path may be permitted, only for the session.
  Container env changes need the containers re-created from `.env.docker`, then the served SHA re-confirmed.
- Read the settings back (names and booleans; secrets as `<set>`/`<unset>`) before and after, into `mail-results`.
  Prove an HTTPS login and a Secure-cookie round trip (the grant cookie is HttpOnly, Secure, SameSite=Lax:
  `src/lib/profile-access-grant.ts:92-104`), recorded in `session-auth`.
- Fixture addresses: usable and replacement addresses are controlled inboxes that the sink holds (readable by the
  operator, never forwarded); placeholders are unique, syntactically valid `.bni` addresses; **no fixture address in a
  reserved domain** (the rule treats those as unusable), and no bracket-wrapped address and no address ending in a dot (the corrected syntax rule from pack 02 treats those as
  unusable too). Copy the reserved-domain patterns from `src/lib/member-access/recipient.ts` into a table here (read
  them from the file in your branch; it is new in pack 02, so `git show ac3ac9f5:<that path>` has nothing to show).
- Fixture routes send mail too: saving the chapter PIN mails the acting user (`src/app/api/chapters/[chapterId]/route.ts:242-263`
  queues `sendChapterSettingsChangeEmail`); a submission sends member confirmation and administrator notice after the
  commit (profile `route.ts`, post-transaction block); OTP mail comes only from `sendOtp`. Every mail count in a receipt
  names its **window** and its **message class**.
- Mail absence alone never proves suppression. A zero-mail claim holds only if the same capture received a message in a
  positive control in the same session.

**N1 to N6 mail settings.** Pack 06 Part B.1 makes the six notification fixtures (one use per slot); these are the
settings and expected outcomes for each. PACK TEXT:
- N1: usable notify list; confirmation and administrator delivery.
- N2: controlled usable plus unusable notify entries; deliver only to usable entries.
- N3: all-unusable notify list; confirmation only.
- N4: reject only member confirmation; administrator delivery survives.
- N5: reject only administrator notice; confirmation survives.
- N6: restore normal capture and repeat both deliveries.
- Recreate affected containers and reconfirm SHA after env changes. Use fresh submissions; record committed rows, independent outcomes and positive controls. An unavailable case is BLOCKED.

Reading rules for the list above (also PACK TEXT): an unusable notify entry is a `.bni` placeholder or a reserved-domain
address from the table above, never an unset variable (the first rule of E5); a notify list is changed by the container
env, so N1 to N3 each need the containers re-created and the served SHA re-confirmed; N4 to N6 run with N1's usable
notify list; N4 and N5 are sink rejection modes (E6); normal capture is restored after N4 and again after N5, before the
next slot (pack 06 Part B.5). Every card outside N1 to N6 (A, B, C, D, E and the E variants) runs with N1's usable notify
list and the mail-proof values of the other rows. Set them before the fixtures are created (so the Part B.4 mail is
captured), re-create the containers and re-confirm the served SHA. After N3, N1's list is restored before N4.

**E6. Relay and failure injection: BLOCKED with evidence unless the operator brings one.** PACK TEXT: "No mail relay,
capture sink, fault-injection mode or relay-failure procedure exists in this repository at `ac3ac9f5`. Evidence:
`git grep -n -i -E "mailhog|mailpit|maildev|smtp4dev|fault-inject|relay-fail|failure-inject" ac3ac9f5 -- docs scripts docker-compose.yml docker-compose.prod.yml docker-compose.traefik.yml .gitlab-ci.yml`
prints nothing. The only SMTP sink in the repo is the test helper `tests/helpers/profile-otp-policy-fixture.ts:14-66`:
loopback only, no reject mode, unreachable from the staging VM. The operator brings the sink and its rejection mode (E4)
or the proof is BLOCKED. Do not build a relay as part of SEC-1." Then the outcomes: (i) sink with rejection mode: N4 (the
member-confirmation failure) and N5 (the administrator-notice failure) are exercised **separately** on fresh submissions;
each submission still succeeds and its row reads back; the mode is restored after each and a usable control repeated (N6);
(ii) sink without a rejection mode: delivery and zero-mail proofs (N1 to N3, N6) run, failure injection (N4, N5) is
**BLOCKED**. A mail path that delivers to real inboxes, even controlled ones, is not a sink and is a STOP (E7); (iii) no
capture at all: every proof needing a mail observation (N1 to N6 included) is **BLOCKED** and the counts-only halves (HTTP 400, unchanged OTP and grant counts, committed rows) are reported separately.
In (ii) and (iii) the mocked tests of pack 05 are the only evidence for notification failure.

**E7. Stop conditions.** Unknown or mismatched manifest row; wrong environment or database; floor failure; dirty checkout;
production base moved; no signing key; a notify variable unset or blank instead of `disabled`; a deploy without
`DEPLOY_BRANCH` spelled out; no reviewed SSH command or reviewed recovery command; a health check not bound to
`STAGED_SHA`; a migration failure (no automatic rollback: stop, inspect the served state, use the reviewed operator
recovery); a mail path that forwards anything out of the sink.

**E8. Card E variants: E-AUTOSAVE and E-SUBMIT (a human step: the review team supplies the operator trigger sequence).**
Pack 06 Part B.1 allocates two further usable members in the E chapter, E-AUTOSAVE and E-SUBMIT, and Part B.5 ("Card E
variants") runs each variant as a card of its own after card E, with its own capture window (card E's window must still
show zero OTP mail). PACK TEXT:
- The two variant fixture slots are named **E-AUTOSAVE** and **E-SUBMIT**. These slot names must not be renamed anywhere
  (`fixture-manifest`, the private map, `browser-E`, `reset-E`).
- The two variant inboxes must be readable. This is inferred, not verified: the first verification of a usable member in
  an ON chapter needs a delivered code, and while `DISABLE_EMAILS` is `true` the send route answers `503` for a usable
  member, not a code (E5), so the sequence also names the E5 mail setting each variant needs; the operator restores it
  afterwards (E5).
- Entry for each variant is the same as for card E: the E chapter ON, read back by API and SQL-3; the variant's member
  has no OTP row, grant, submission or draft (SQL-4, SQL-5, SQL-6). Each variant is a card of its own after card E: all
  seven "Before every card" steps of Part B.5 apply to it, in its own capture window. That window shows the
  variant's own OTP mail; card E's window must still show zero OTP mail.
- **Human step—review team:** supply the operator trigger sequence for the E-AUTOSAVE and E-SUBMIT variants before the
  operator starts card E. It cannot be derived from the source, and this PACK does not contain it. The operator follows
  only the sequence the review team supplied, and `operator-validation` ticks it as confirmed live (E4, F3).
  Until it is supplied and ticked, both variants are **BLOCKED**.
- Once the sequence is supplied, each variant records dirty values, request identity and the draft and submission
  revisions (Part C SQL-6) before and after re-verification receives OTP off, in `browser-E` under its slot name. The
  receipt for these readings is Part C table C.1 row 12 (SQL-4, SQL-5 and the three SQL-6 statements for the variant's
  member, in `db-baseline` and `db-after`). After each variant the operator restores the E chapter to ON and reads it
  back by API and SQL-3, in `reset-E` under the same slot name, before the next variant, before card D and before the
  session closes. The variants have no receipt names of their own.

You write the slots, the inbox rule and the BLOCKED-until-supplied wording above, never the trigger sequence itself (the
same pattern as the reviewed SSH command in E2): any step that changes a chapter's OTP setting stays the operator's, taken
from the sequence the review team supplies.

### 5c. `## Part F: closure and evidence (SEC1-T14f)` (doc only)
Put this statement at the top of Part F, verbatim: "Preservation-enabled browser submission and update journeys, including
the sealed-draft update guard operating during them, are **NOT PROVEN**. No supported activation route exists at
`ac3ac9f5`. The probes in Part D do not close this."

**F0. Session order** (receipts in brackets): 1 lease, unpark [`unpark`]; 2 every F3 line [`operator-validation`]; 3 host
pre-checks, manifest, reviewed deploy, health bound to `STAGED_SHA` [`deployment-manifest`]; 4 mail-proof values (E5) and
a positive control [`mail-results`]; 5 fixtures in Part B.2 order (S1 to S3 sign in there; its step 5 is `db-baseline`)
[`fixture-manifest`, `session-auth`, `db-baseline`]; 6 cards in Part B.6 order with entry and reset read-backs
[`browser-*`, `reset-*`, `recovery-D`]; 7 Part C after-counts [`db-after`]; 8 Part D probes and read-back
[`db-protections`]; 9 F4 [`session-close`]. A BLOCKED step blocks every later step that needs it.

**F1. Receipt files.** One sanitised `.md` per receipt (screenshots `<receipt>-NN.png`), each starting with
`ENV: staging | SERVED_SHA: <40 hex> | HEALTH_VERSION: <8 hex> | OPERATOR: <name> | SESSION: <session id> | EVENTS: <first event id>..<last event id> | FIXTURES: <ids> | VERDICT: PASS/FAIL/BLOCKED`
(under R1 `SERVED_SHA` is also the `STAGED_SHA`). The session id is the run id `<RUN>`. Event ids are `EV-001`,
`EV-002`, ... from one running counter for the whole session, shared by every receipt, and are used wherever order
matters: a capture window runs from one event id to another, an entry comes before its reset, ON is restored (`reset-E`)
before `browser-D` starts. **No receipt holds an hour, a duration, an estimate, a calendar date, a clock time, a timestamp or a reviewer run
id**: use the session and event ids instead. Receipts: `deployment-manifest`, `unpark`, `operator-validation`, `fixture-manifest`,
`session-auth`, `browser-A`, `browser-B`, `browser-C`, `browser-D`, `browser-E`, `reset-A` to `reset-E` (each holds an "entry"
and a "reset" read-back; `browser-E` and `reset-E` also carry one section per card E variant, labelled E-AUTOSAVE or
E-SUBMIT, E8), `db-baseline`, `db-after`, `db-protections` (it also holds the `psql=... tee=...` status line
of Part D), `mail-results`, `recovery-D`, `session-close`.

Required contents of the five prerequisite receipts (what Part B checks before anything else):
- `deployment-manifest`: every E3 row filled and matching, including the health-to-pipeline mapping (the 8-character
  `HEALTH_VERSION` equals `IMAGE_TAG`, the pipeline's short SHA and the first 8 characters of `STAGED_SHA`), the health
  reading after the deploy and after every restart or container re-creation, and the frozen `next` head.
- `unpark`: whether the staging VM was parked, who started it, and the first health reading after it started (`status`,
  `db`, `version`).
- `operator-validation`: every F3 line, in order, ticked as confirmed live or BLOCKED with the reason; none unticked.
- `fixture-manifest`: the pack 06 Part B.3 skeleton, filled: the three chapters (ON, OFF, E) with their OTP setting and
  `profilePreservationRequired` `false`, every member slot (A, B, D, X, L, C, F, N1 to N6, E, E-AUTOSAVE, E-SUBMIT), the users, the masked
  replacement and duplicate-target inboxes, and the disposition line.
- `session-auth`: the sessions S1, S2 and S3 of pack 06 Part A.0 (role, chapter, signed in yes or no), the HTTPS login and
  the Secure-cookie round trip (E5); never a cookie, token or password.

**F2. Redaction.** Never in a receipt: PINs, private profile links or tokens, OTP codes, temporary passwords, cookies,
`ProfileOtp.codeHash`, `ProfileAccessGrant.recipientHash`/`nonceHash`/`finalPayloadHash`/`idempotencyKey`, registry, SSH or CI
secrets, operator credentials or personal data, and hours, durations, estimates, calendar dates, clock times, timestamps
and reviewer run ids (remove these from logs, query output and screenshots before sharing; retain session and
ordered-event identifiers). Allowed: fixture ids, masked inbox
names, counts, statuses, revisions, constraint names, SQLSTATE texts.

**F3. Operator validation sign-off.** `operator-validation` ticks, line by line, each assumption of Parts D and E (the E4
list, which includes the reviewed SSH and recovery commands and the E-AUTOSAVE and E-SUBMIT trigger sequence; the migration-compatibility validation of E2; the `\d` check;
Cloudflare Access reachability; the sink and its rejection mode; the floor file; published role defaults needed to create a
chapter; the T14a requests and T14c queries) as confirmed live, or BLOCKED with the reason. An unticked line is unvalidated.

**F4. Restoration and closure** (operator, last): restore every row of the E5 table to "Restore to" and read it back;
restore the sink's rejection mode; restore ON=true, OFF=false, E=true (the OTP setting of the ON, OFF and E fixture
chapters) and verify each; redeploy the frozen `next` head by the reviewed command and verify health bound to that SHA
(R1 item 6); record the final `GET /api/health`; record whether staging stays running or is re-parked (the owner
decides); fixture disposition is **leave in place** (the soft chapter delete is SUPER_ADMIN only, strips the chapter's
access rows and renames its slug; the hard delete fails on restrictive keys: neither is run unless the owner says so in
writing). Inventory deployment, mail-recreation and sink resources (the backup `backups/pre-migrate-*.sql`,
`deploy-zero-downtime.sh:306-312`; the containers re-created for mail settings; the sink and anything it stores). Record
image pruning (`deploy-next-remote.sh:52`; `deploy-zero-downtime.sh:508` and the rotation at `:523-528`) and backup
retention separately; `deploy-zero-downtime.sh:537-539` deletes older backups. Remove only explicitly approved temporary
resources. Staging closes with `session-close`.

**F5. Dependency walk** (table, v6 section 7 order): 1 build go, preflight, offline tasks -> operator-ready pack; 2 operator
validation, deploy, fixtures, cards, closure -> T15a-c; 3 T15a-c and staging-only receipts -> T15G; 4 T15G -> scope audit,
MAJOR review, final gate; 5 final gate -> owner exact-SHA go -> human production release; 6 production -> forward merge and
actual-SHA acceptance; 7 later receipts -> closure. The **staging bundle** (what T15G consumes) is exactly the F1 list; rows
4-7 are the **later bundle** and never a staging prerequisite.

**F6. Unknown runtime inputs** (list): staging database identity and credentials; SSH user, host, key; registry credentials;
sink host, port, credentials; the fault mechanism; the reviewed SSH deploy and recovery commands; the E-AUTOSAVE and E-SUBMIT trigger sequence; the frozen `next` head;
bootstrap SUPER_ADMIN credentials; fixture inbox domain; parked state and who unparks; the PIN-to-link mapping.

## 6. Part A: document checks, PROOF, commit, MR
Run in the Part A worktree (all must pass; paste each output):
```bash
git diff --check gitlab/hotfix/sec1...HEAD                                   # exit 0, no output
git diff --name-only gitlab/hotfix/sec1...HEAD                               # only the two Part A files of §3
F=docs/sec1/SEC-1-STAGING-PROOF-PACK.md
git grep -c -E "^(> )?BEGIN;" -- $F ; git grep -c -E "^(> )?ROLLBACK;" -- $F  # 1 and 1 (with or without the "> " quote marker)
git grep -n -i -E "^[> ]*COMMIT[[:space:]]*;|^(> )?END[[:space:]]*;" -- $F    # no output (the indented END; lines inside the DO blocks do not match)
git grep -n -E "^## Part [DEF]:" -- $F                                       # exactly 3 lines
git grep -n -E "Staging route|Route not selected" -- $F                      # the Staging route: R1 line + the Route not selected: R2 line
git grep -n -E "R2" -- $F                                                    # exactly 1 line: the Route not selected line (no R2 recipe)
git grep -n -F "current_user, now()" -- $F                                   # no output (no clock in the identity query)
git grep -n -i -E "psql[^\`]*( -1|--single-transaction)" -- $F               # only sentences that say "never"
git grep -n -E "E-AUTOSAVE|E-SUBMIT" -- $F                                    # E4, E8, F1, F3, F6: every hit uses exactly these slot names (no rename, no other spelling)
git grep -n -E "RELEASE_SHA|STAGED_SHA" -- $F                                 # STAGED_SHA wherever the staged build is meant; RELEASE_SHA nowhere (it is pack 08's name)
```
**PROOF part A** (append to `docs/sec1/SEC-1-PROOF.md`, commit 2, don't touch groups 1-5): heading
`# SEC-1 group 6 proof, part A: staging pack (SEC1-T14d..T14f)`; branch and base lines as in pack 03; checkpoint SHA; the
route (`R1`) and the message link; the outputs above; a **walkthrough table** (rows: T14d, T14e, T14f; columns:
v6 "Done when" sentence | the PACK heading that satisfies it | evidence line); a **source-anchor table** with every
`path:line` cited in Parts D-F and, for each, `git show ac3ac9f5:<path>` confirming the text (paste the one-line
excerpt; for a file that is new since the base, such as `recipient.ts`, use `git show <Branched-from SHA>:<path>`); the
**operator-input checklist** copied from E4; and the sentence "No operational validation is claimed: every
operator input is UNVALIDATED until `operator-validation` ticks it."

Commit 1 (checkpoint): file 1 only. Message: `docs(sec1): staging pack parts D-F (SEC1-T14d..T14f)`. Commit 2: PROOF only
(`git diff --stat <checkpoint>..HEAD` shows only it). Push `git push gitlab sec1/p6-staging-pack`. MR: **source**
`sec1/p6-staging-pack`, **target `hotfix/sec1`** (not `main`, not `next`; change the form's default). Title:
`SEC-1 phase 6A: staging pack parts D-F (SEC1-T14d..T14f)`. Description: card A (§8) then the §8b checklist. Reporting
rule: the MR is ready for us only when the pipeline is green on the exact head SHA, card A lines 1-14 are complete with
pasted evidence, and only then `status::ready-to-merge` is put on it, and §8b is in the description. Card line 15 and the
`(us)` lines belong to the review agents: they come after the label (the merge line after the merge) and you never tick
them; never apply the label before lines 1-14 are complete. Don't merge, don't set auto-merge, don't rebase after review
starts. **Then stop: Part B waits for our receipts message.**

## 7. Part B: reconcile the receipts (SEC1-T15a, T15b, T15c) and run the staging gate (T15G)
**Step 1 (inputs).** Our message gives `SERVED_SHA` (full; under R1 it equals `STAGED_SHA`, the deployed hotfix SHA) and
the receipts folder. Read-only. For each file: compute `sha256sum <file>`; check the header line (§5c F1) has
`ENV: staging`, `SERVED_SHA` equal to the message's, a named operator, a session id and event ids, fixture ids and a
verdict. A missing receipt, wrong environment, a SHA mismatch or a missing header makes every claim that rests on it
**BLOCKED**, never PASS. Receipts hold no secrets by rule; if one does, stop (see "If you get stuck"). If a receipt
carries an hour, a duration, an estimate, a calendar date, a clock time, a timestamp or a reviewer run id, don't copy it
into PROOF: quote the session and event ids only, and tell us in the MR.

**Prerequisite receipts.** Check `deployment-manifest`, `unpark`, `operator-validation`, `fixture-manifest` and
`session-auth` against their required contents (§5c F1), including every validation tick and health-to-pipeline mapping.
Cite these prerequisites for dependent claims. Any required FAIL/BLOCKED prevents T15G PASS and the ready label. Complete
builder card lines first, then label; review-agent and post-merge lines remain subsequent.

**Staged SHA.** `STAGED_SHA` is the deployed hotfix SHA, equal to `SERVED_SHA` under R1; it is not Part B's branch-start
SHA. Run `git merge-base --is-ancestor "$SERVED_SHA" HEAD` and `git diff --name-only "$SERVED_SHA" HEAD` (§2, Part B);
require ancestry and only `docs/sec1/` differences (the staged build and this branch then differ in documents only); put
both outputs in PROOF. This comparison does not establish exact-SHA acceptance. **Human step—owner/controller:** resolve
the later proof-commit and production merge-commit SHA policy before the session. Never substitute a fast-forward.

**The only three verdict words are PASS, FAIL, BLOCKED.** PASS needs every listed item below evidenced in a receipt
(quote the line). A contradicted item is FAIL. A missing or unobservable item is BLOCKED. You never infer PASS, never
substitute a mock result for a staging result, and never write "accepted": acceptance is ours and the owner's.
**Every row records the preservation flag read in the receipt (expected `false`), and the limitation "protected
journeys NOT PROVEN".** No row may be PASS for a protected journey. **"Required" means** the five prerequisite receipts
and every item listed in 7a to 7c; a required item that is FAIL or BLOCKED is reported as such and stops T15G from being
PASS (7d).

### 7a. T15a: browser receipts A, B, C, E (+ reset receipts)
PROOF heading `# SEC-1 group 6 proof, part B: staging receipts (SEC1-T15a..T15G)`, sub-heading `## T15a browser cards`. One table
row per card: card | receipt | fixture id | served SHA matches | flag | verdict | evidence quotes | prerequisites cited
(from `deployment-manifest`, `fixture-manifest`, `session-auth`, `operator-validation`, `unpark`). Required items:
- **A (placeholder, ON):** ON read-back; two sends, **both** `400` with an error-only body equal to `No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help.`; the screen stays on the sending screen with no code-entry screen; fixture OTP count and grant count identical before and after; zero OTP mail in the capture window (named by event ids) **and** a capture positive control in the same session. If no capture exists the mail item is BLOCKED and the other items still get their own verdict.
- **B (usable control, ON):** ON read-back; one request; response `{otpRequired:true, maskedEmail}` with a server-made mask; OTP count +1 and exactly one OTP message in the capture; verify succeeds; grant count +1; a Secure cookie; a second cookie-backed request opens the form. **Follow-up request (pack 06 Part B.5, card B):** the `GET` of the member's profile through the ON chapter's slug answers `200` (quote the `followup.status` line), and the OTP and grant counts read before it equal the counts read after it, which are +1 and +1 against the entry counts; otherwise that item is FAIL (a different status or changed counts) or BLOCKED (not recorded).
- **C (OTP off, placeholder):** OFF read-back; form opens without OTP and the email field starts blank; submit; the screen shows exactly `Your profile has been submitted for review. Contact your chapter administrator if you need help.`; one PENDING row with the expected payload and revision; zero new OTP rows, grants and OTP mail; separately, no confirmation to the placeholder address and one administrator notice to the controlled inbox.
- **E (ON switched to OFF while the screen is open):** ON read-back; the operator's OFF change and read-back; the next code request returns `otpRequired:false` and the ordinary form; submit then "Update profile" opens the form with no modal; zero new OTP rows, grants and OTP mail; submission and administrator mail judged separately; dirty-state, request and revision preservation evidence; **ON restored and read back before card D, any later ON case or the session close** (the `reset-E` read-back must carry an earlier event id than `browser-D`'s entry).
- **E-AUTOSAVE and E-SUBMIT (the card E variants, E8; recorded in `browser-E` and `reset-E` under those exact slot names):** each variant runs as its own card after card E, with its own capture window (card E's window must still show zero OTP mail); it has an entry read-back (E chapter ON; its member has no OTP row, grant, submission or draft); it records the dirty values, request identity and the draft and submission revisions (Part C SQL-6) before and after re-verification receives OTP off, and its receipt is pack 06 table C.1 row 12 (SQL-4, SQL-5 and the three SQL-6 statements, in `db-baseline` and `db-after`); and ON is restored and read back after the variant (a `reset-E` read-back with an earlier event id than the next variant's entry and than `browser-D`'s entry). The review team's trigger sequence must be named in `operator-validation`. If the sequence was not supplied or `operator-validation` does not tick it, both variants are **BLOCKED** (never PASS, never FAIL), with the reason quoted; as a required item that stops T15G from being PASS (7d).
- Each card's entry and reset read-backs exist (`reset-A` to `reset-E`; for card E, one per variant too).

### 7b. T15b: persistence and protection receipts
Sub-heading `## T15b database and mail`. Tables: (1) fixture-scoped OTP and grant counts before and after each action
(from `db-baseline`, `db-after`; secrets excluded) matched to each card (for card B, before and after the follow-up request too; for each E variant, SQL-4, SQL-5 and the three SQL-6 statements of pack 06 table C.1 row 12, with the draft and submission revisions before and after); (2) committed submissions: id, status, revision;
(3) migration inventory against the 129 directories at `ac3ac9f5` (extra staging entries such as
`20261020000100_k6_1_stats_revision` are listed, not hidden); (4) catalog evidence: the index definition, the XOR
constraint (`convalidated = f` is expected), 7 guards and 4 bridges all enabled; (5) the probes: the status line
`psql=0 tee=0` (both statuses 0), the three `PROBE-PASS` notices, `PROBE-END`, the script text (or its SHA-256) with
exactly one `BEGIN;` and one `ROLLBACK;` and no `COMMIT`, the connection method, and the new-session read-back
(`sec1probe-%` counts 0, `protected_chapters` equal to the baseline, fixture chapters `false`); a missing status line is
BLOCKED and either status other than 0 is FAIL, never PASS; (6) `mail-results`: every mail count with window (event ids)
and class, the settings read-backs, and the N1 to N6 table: slot | E5 setting | fresh submission id | committed row (id,
status, revision) | member confirmation outcome | administrator notice outcome | positive control | expected outcome
(N1: confirmation and administrator delivery; N2: administrator delivery to the usable entries only; N3: confirmation
only; N4: administrator delivery survives; N5: confirmation survives; N6: both deliveries again) | verdict; an
unavailable case is BLOCKED. **Failure injection** (N4, N5): PASS only if each notification failure was exercised
separately with the sink's rejection mode, the submission succeeded, the committed row read back, the mode was restored
and a usable control repeated; otherwise **BLOCKED with the evidence the receipt gives** (including E6's repository grep
and the operator's statement).
"Unchanged post-probe state" is judged on the probe rows and fixture-scoped counts, never on snapshot totals. Probe PASS never
upgrades protected browser journeys: write the NOT PROVEN sentence under the table.

### 7c. T15c: recovery and closure
Sub-heading `## T15c recovery and session closure`. From `recovery-D`, `browser-D`, `session-close`: ON read-back
immediately before D; independent identity and inbox verification stated; each denied correction with its status (LT without
designations `403`; foreign member `404`; invalid-format email `400`; same-chapter duplicate `400`) and, after each, an
authorized read-back showing the email unchanged; the email-only PUT to a distinct verified inbox and its read-back; a fresh
session requesting an OTP to that inbox, verifying, and opening the form; a member with no usable inbox recorded as
**unsupported**, never as recovery. Closure items: every E5 setting restored (a table of setting | restored value | read-back
receipt); ON=true, OFF=false, E=true each read back (a table of chapter | restored value | read-back receipt); the frozen
`next` head redeployed and health verified bound to that SHA; fixture disposition (left in place or the owner's written
instruction); the final health; the parked state; the inventory of deployment, mail-recreation and sink resources; image
pruning and backup retention recorded separately; and which temporary resources, if any, were removed with the owner's
explicit approval. Also append to `docs/sec1/SEC-1-RECOVERY.md` one section `## Staging rehearsal result`
with the verdict, the receipt names and the served SHA, and nothing else.

### 7d. T15G: the gate (four commands, each on its own, record each exit code)
In the Part B worktree, run each command below with stdout and stderr redirected to a separate log outside the repository.
Record its exit code immediately. Display and paste exit codes and test/file pass, fail and skip counts only; remove timing
fields. **Output rule** (the same as pack 06 section 2): each command ends with
`> "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"`; never display or copy raw logs; capture each result before
running the next command (the next command overwrites the file). To see only what you may paste, run these on the file
(git-bash, from the worktree; the file is outside the repository, so it never shows in `git status`):
```bash
grep -E "^ *(Test Files|Tests) " "$HOME/sec1-local-check.txt"                                          # counts only
grep -E "\([0-9]+ tests?" "$HOME/sec1-local-check.txt" | sed -E 's/ +[0-9]+(\.[0-9]+)?m?s$//'         # file lines, timing removed
```
The four commands:
```bash
npm run lint > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"
npx tsc --noEmit > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"
npm run test:unit -- src/lib/member-access/sec1-regression.test.ts src/lib/member-access/sec1-transport.test.ts "src/app/profile/[token]/[memberId]/OtpModal.sec1.test.tsx" "src/app/profile/[token]/[memberId]/ProfileForm.test.tsx" "src/app/api/chapters/[chapterId]/members/[id]/__tests__/authorization.test.ts" > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"
npm run build > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"
```
For lint, tsc and build the exit code is the result; if one of them is not 0, record the exit code and the file names and
error counts only. In PROOF, record all four command exit codes, the test-file count and the actual test total, under the
heading `## T15G gate exits`, as a table `Command | Exit | Result` (counts only: no log lines, no timing fields; the Result
cell of lint, tsc and build is `exit code <n>`). The unit run must report 5 test files, all passed
(`Test Files 5 passed (5)`); its Result cell reads
`Test Files 5 passed (5) / Tests <real N> passed (<real N>); no skipped required cases`, with the real test total written
in place of `<real N>`. The bracketed paths are plain substrings of file paths; if a filter selects no file, see
"If you get stuck".

Then the **staging index** in PROOF (`## T15G staging index`): a table of every receipt in F1 with filename | SHA-256 |
holder (the controller) | verdict, never its content; counts of PASS, FAIL, BLOCKED; a list of every BLOCKED and FAIL with
its reason; the full served SHA (`SERVED_SHA`, the 40 hex characters, equal to `STAGED_SHA` under R1) and route; the
sentence "These receipts are on STAGED_SHA, which can differ from RELEASE_SHA; the closure step in pack 08 re-verifies
it."; the sentence "Preservation-enabled browser journeys: NOT PROVEN"; and, as the last line of the section, the
**verdict line** (`T15G: PASS` or `T15G: not PASS`, below). Your PROOF states the counts; it does not say "accepted".
Don't edit, skip or loosen any test.

**T15G is PASS only if** all four commands exit 0 **and** no required receipt or item (7) is FAIL or BLOCKED; then the
verdict line is exactly `T15G: PASS`. Any required FAIL or BLOCKED prevents T15G PASS and the ready label: write the
verdict line as `T15G: not PASS` with the list of FAIL and BLOCKED items, push the MR as a Draft titled `BLOCKED:` (see
"If you get stuck"), and don't apply `status::ready-to-merge`. We decide what happens next. When T15G is PASS, complete card
B lines 1-14 first, then the label; the review-agent and post-merge lines stay ours and come after.

## 8. Commit, push, MR (Part B) and the acceptance cards
Part B: commit 1 (checkpoint) = `SEC-1-RECOVERY.md` only, message `docs(sec1): staging rehearsal result (SEC1-T15c)`;
run §7d on it; commit 2 = `SEC-1-PROOF.md` only, message `docs(sec1): SEC-1 group 6 staging receipts proof at <checkpoint short SHA>`.
Push `git push gitlab sec1/p6-staging-receipts`. MR source `sec1/p6-staging-receipts`, **target `hotfix/sec1`**, title
`SEC-1 phase 6B: staging receipts reconciliation and gate (SEC1-T15a..T15G)`, `--draft` first with glab, ready only when
every line you own is complete. Reporting rule as in §6.

### Card A (copy into MR 1's description and fill in every line)
```
PACK 07 PART A (SEC-1 staging pack D-F) acceptance card
Start message seen (pack 06 merged into hotfix/sec1; route line): yes/no, link ________   Route: R1
HOTFIX_SHA from the start message: ________   `git rev-parse gitlab/hotfix/sec1` before branching: ________
PACK05-OK and SYNTAX-OK printed: yes/no   `git ls-tree --name-only gitlab/hotfix/sec1 docs/sec1/` and the PROOF/PACK greps (paste): ________
Branched from: ________   Checkpoint SHA: ________   Head SHA (PROOF commit): ________   Pipeline: #____ success on head: yes/no
[ ] 1. Base: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK` (paste)
[ ] 2. MR target is hotfix/sec1 (paste the MR's "into" line); not main, not next
[ ] 3. `git diff --stat gitlab/hotfix/sec1...HEAD` pasted: exactly the 2 files of pack §3 (PACK, PROOF)
[ ] 4. Parts D, E, F headings present; Part D has exactly one `BEGIN;`, one `ROLLBACK;`, no COMMIT/END (paste §6 greps)
[ ] 5. Probe text equals pack §5a, including the `PIPESTATUS` run block and the identity query without `now()` (paste `git diff` of Part D); `<RUN>` is the only placeholder in the script
[ ] 6. Only the R1 block is in Part E, verbatim (including the review team's Human step), under the line `Staging route: R1`, then the lines `Route not selected: R2, historical only and unavailable for this session.` and `The operator is the Kronos review team or owner, never Khushi.`; no other R2 text (paste the route lines and the `R2` grep)
[ ] 7. Part E: E1-E8 present; mail table has all 7 rows; the N1 to N6 settings block and its reading rules verbatim; reserved-domain table copied from recipient.ts (paste); E8 carries the review team's Human step for the E-AUTOSAVE and E-SUBMIT trigger sequence, the BLOCKED-until-supplied wording, the readable-inbox rule marked inferred, the no-rename sentence, the own-card and own-capture-window rule and the C.1 row 12 receipt, and no trigger sequence (paste the E-AUTOSAVE/E-SUBMIT grep and the `RELEASE_SHA|STAGED_SHA` grep of §6)
[ ] 8. Part F: top statement verbatim; F0-F6 present (F0 the session order); the required contents of the five prerequisite receipts listed; staging bundle equals the F1 list
[ ] 9. No operator input (SSH host or user, key, registry value, credential, token, PIN, personal address) and no personal data in the added text: operator inputs are placeholders; repository source literals and required public service URLs are allowed (paste the `git diff` grep for "@" and "ssh" and label every hit: placeholder, source literal, or public URL)
[ ] 10. Every cited path:line re-checked with `git show ac3ac9f5:<path>`; for files new since that base, including recipient.ts, use `git show <Branched-from SHA>:<path>` instead (source-anchor table in PROOF)
[ ] 11. `git diff --check` exits 0 (paste)
[ ] 12. Files outside pack §3 changed: "none" (anything else is BLOCKED, not fixed)
[ ] 13. docs/sec1/SEC-1-PROOF.md has the part-A section naming the checkpoint SHA, groups 1-5 unchanged, and `git diff --stat <checkpoint>..HEAD` shows only that file
[ ] 14. MR pipeline `unit-tests`, `lint-and-typecheck` and `build-verify` green on the head SHA
[ ] 15. (we do this) our checks PASS and Sol PASS on the head SHA, MR mergeable; merged into hotfix/sec1 in the next window; hotfix/sec1 pipeline green afterward. Staging runs after the merge, by our operator (the Kronos review team or owner).
```

### Card B (copy into MR 2's description and fill in every line)
```
PACK 07 PART B (SEC-1 staging receipts reconciliation) acceptance card
Receipts message seen: yes/no, link ________   SERVED_SHA (= STAGED_SHA under R1): ________   Route: R1
`git rev-parse gitlab/hotfix/sec1` before branching: ________   Branched from: ________   Checkpoint SHA: ________   Head SHA: ________   Pipeline: #____ success on head: yes/no
[ ] 1. Base: BASE-OK printed (paste)      [ ] 2. MR target is hotfix/sec1 (paste the "into" line)
[ ] 3. `git diff --stat gitlab/hotfix/sec1...HEAD` pasted: exactly SEC-1-PROOF.md and SEC-1-RECOVERY.md
[ ] 4. `git merge-base --is-ancestor "$SERVED_SHA" HEAD` (paste its SERVED-IS-ANCESTOR line) and `git diff --name-only "$SERVED_SHA" HEAD` lists only docs/sec1/ files (paste)
[ ] 5. Receipt inventory: every F1 receipt with SHA-256, header check result and verdict (paste the T15G staging index); the five prerequisite receipts (deployment-manifest, unpark, operator-validation, fixture-manifest, session-auth) checked against their required contents, every validation tick and the health-to-pipeline mapping (paste the check table)
[ ] 6. T15a table: cards A, B, C, E and the E-AUTOSAVE and E-SUBMIT variants, each item PASS/FAIL/BLOCKED with a quoted line and the prerequisites cited (card B: the follow-up status and the equal counts); flag recorded; no protected-journey PASS
[ ] 7. T15b tables 1-6; the `psql=0 tee=0` status line, probe notices, one BEGIN/one ROLLBACK, read-back; the N1 to N6 table; failure injection PASS or BLOCKED with evidence
[ ] 8. T15c: denied/foreign/invalid/duplicate statuses, unchanged read-backs, corrected-inbox OTP, ON-restored-before-D order (by event ids; after each E variant too), settings restored table, ON/OFF/E restored table, frozen `next` head redeployed with health, resource inventory
[ ] 9. RECOVERY got only the "Staging rehearsal result" section
[ ] 10. Gate at the checkpoint SHA: lint, tsc, test:unit (Test Files 5 passed (5), real test total, no skipped required cases), build: all exit 0; paste PROOF's `## T15G gate exits` section: each exit code and the test/file counts only, with no timing fields or raw log lines
[ ] 11. Counts of PASS/FAIL/BLOCKED and the list of every BLOCKED/FAIL stated; the NOT PROVEN sentence present; the word "accepted" appears nowhere; the T15G verdict line, last line of the staging index (`T15G: PASS`, or `T15G: not PASS` with a Draft `BLOCKED:` MR and no label)
[ ] 12. No secret, PIN, link, code, password, cookie or hash value copied from any receipt (paste a grep for those words)
[ ] 13. Files outside pack §3 changed: "none"
[ ] 14. MR pipeline `unit-tests` (whole suite), `lint-and-typecheck` and `build-verify` green on the head SHA
[ ] 15. (we do this) our checks PASS and Sol PASS on the head SHA, MR mergeable; merged into hotfix/sec1 in the next window; hotfix/sec1 pipeline green afterward
```

### 8b. Merge-rules checklist (from KHUSHI-MERGE-RULES; copy it under the card, for each MR)
For `hotfix/sec1` the lines marked "(us)" are ours, not yours. Review agents review and merge. For both `next` and
`hotfix/sec1`, these gates replace the per-SHA Sasha approval requirement: pipeline green on the exact head SHA, our
checks PASS, Sol PASS, mergeable, and next window. Every changed head requires fresh review. The requirement to be up to
date with `next` does not apply to `hotfix/sec1`. Order: you complete card lines 1-14 first, then put the label; the
review agents' lines and the post-merge line come after and are not yours to tick.
```
[ ] Pipeline green on head <sha>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-14 above, all complete (documents, tests on my machine where the card says so, MR pipeline; no staging by me)
[ ] status::ready-to-merge label (only after the line above is complete)
[ ] (us) Our checks PASS on head <sha>: <links>
[ ] (us) Sol PASS on head <sha>: <link>
[ ] (us) MR mergeable
[ ] (us) Merged in the next window; hotfix/sec1 pipeline green afterward
```

## 9. What "done" means
Part A is done when MR 1 is open from `sec1/p6-staging-pack` to `hotfix/sec1`, green on its head SHA, card A lines 1-14
filled, then the label, and §8b on it, only the two files of §3 changed. Part B is done the same way for MR 2 with card B
lines 1-14, and only when T15G is PASS (no required FAIL or BLOCKED; otherwise it is a Draft `BLOCKED:` MR without the
label). Anything less is **not done** and not ready to merge: the review job marks it CHANGES NEEDED.

## If you get stuck
- **A line number in this pack doesn't match the file:** search for the quoted text instead, then carry on.
- **The start message has no `Staging route: R1` line (or names anything else), or `hotfix/sec1` lacks packs 02-06
  (PROOF headings for groups 1-5, the three PACK files, T14a/T14b/T14c, `PACK05-OK`, `SYNTAX-OK`):** stop, don't branch,
  post the §2 outputs to us.
- **A cross-reference to pack 06's heading doesn't match:** use the exact heading text `grep` shows; never rename pack 06's text.
- **You can't tell whether a probe, command or setting is safe:** it isn't yours to run. Write it as the pack says and leave
  the decision to the operator's `operator-validation`. Never test the SQL against any database.
- **A receipt contains a secret** (a PIN, link, code, password, cookie, hash) or names production: don't copy or quote it;
  post the receipt name and the kind of secret to us and mark everything resting on that receipt BLOCKED.
- **A vitest filter selects 0 files:** run `npx vitest run --project dom "<the path>" > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"`
  (or `--project node`) once for that file, record the exit code at once, and display only the sanitised counts and
  file names with the two `grep` commands of §7d (timing fields removed). Note which spelling worked. Never widen the run to
  the whole suite.
- **A receipt contradicts the card** (for example OTP counts changed after a placeholder request): record FAIL with the
  quote. Don't explain it away and don't ask the operator to redo it; we decide.
- **A required check fails after a real attempt:** fix within the permitted files and repeat the receipts at the new
  checkpoint. If an external prerequisite or an out-of-scope change prevents completion, push a Draft MR titled `BLOCKED:`
  with the failure (the exit code, the sanitised counts and the failing file or test names, timing fields removed; no raw
  logs) and the diagnosis. This is an incomplete escalation, never a handoff; don't start pack 08 or apply
  `status::ready-to-merge` while BLOCKED. We answer on the MR.
- Don't change the design to make a document pass: not the probe text, the route blocks, the mail table, or the verdict rules.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Checked read-only at `ac3ac9f5` (`git show` / `git grep`); nothing was run, no SQL executed, no staging touched.

1. **Pack 06 exists and is a merged prerequisite.** Its PACK carries T14a, T14b and T14c, and `docs/sec1/SEC-1-RECOVERY.md`
   and `docs/sec1/SEC-1-STAGING-PROOF-PACK.md` exist (facts A13). Packs 02-06 are merged before Part A starts, including
   pack 02's corrected (stricter) `MAILBOX_SYNTAX`; Part A's §2 greps (`PACK05-OK`, `SYNTAX-OK`) make Khushi stop if not.
   Pack 06 hands the N1 to N6 mail settings, the receipt header and the closure to this pack (E5, F1, F4); pack 06's own
   text needs no change for that.
2. **A24 is settled: the owner chose R1.** The exact `hotfix/sec1` SHA is deployed to staging directly, `next` is frozen for
   the session, the forward merge comes later (a merge commit). The R2 recipe was removed from this pack; the PACK says
   only `Route not selected: R2, historical only and unavailable for this session.` The operator is the Kronos review team
   or the owner, never Khushi.
3. **Two MRs and a docs-only SHA drift.** The PROOF commits (and Part B's) change the `hotfix/sec1` head after the staged
   build. Part B checks that the served SHA is an ancestor of its branch and that only `docs/sec1/` differs, and states that
   this does not establish exact-SHA acceptance. The owner's exact-SHA release go, `build-hotfix` images per SHA and "a
   changed SHA invalidates receipts" (v6 7.10) still need an explicit ruling on the later proof-commit and the production
   merge-commit SHA (never a fast-forward): a human step for the owner/controller before the session.
4. **Freeze `next` during the session:** every `next` push runs `deploy-next` and silently replaces the staged build. This is
   a controller action, not Khushi's (R1 item 4), and it lasts until the closure redeploy of the frozen `next` head is
   verified (R1 item 6, F4).
5. **The probe is unrun.** The SQL derives from the schema and migrations; live DDL is unverified (hence the `\d` step), and
   the probe adds a small fallback (`position(... in SQLERRM)`) to the drafted constraint-name check so a diagnostics quirk
   can't cause a false stop. The run command keeps psql's own exit status (`PIPESTATUS`); that block was proved in memory
   with a stand-in for `psql` (statuses 3 and 0 both reported, where a plain `| tee` reports `tee`'s 0). Recommend our
   operator rehearses the probe once on a disposable local Postgres (`--rm`, labelled, removed; capacity rule) before
   staging, as the facts describe; I did not ask Khushi to.
6. **No relay or fault facility exists** (grep evidence in E6). The mail and failure-injection proofs (N1 to N6) are BLOCKED
   unless the operator brings a non-forwarding sink that can reject the member confirmation alone and the administrator
   notice alone, and a firewall path (swap plan rejects 25/465/587 and `SMTP_PORT` defaults to 587). Owner decision needed
   on a firewall exception or a non-standard port.
7. **Prisma tolerance of the `next`-only migration `20261020000100_k6_1_stats_revision` is NOT VERIFIED**, and a failed
   deploy does **not** roll back automatically: `deploy-zero-downtime.sh:370` runs `prisma migrate deploy` under
   `set -euo pipefail` (`:2`), and `rollback_and_exit` is called only at `:489` and `:497`. The pack no longer promises a
   rollback. No R1 deploy command exists in the repo and none is written here: the review team supplies the reviewed
   staging-only SSH command (with the health gate bound to `STAGED_SHA`) and the reviewed operator recovery as a human
   step (R1 item 2); the operator stops, inspects and recovers by that, and reports BLOCKED.
8. **The host release floor** (`~/bni-tlr/.preservation-release-floor`) is not in the repo; operator pre-check only (A29).
9. **Member PUT accepts reserved and `.bni` replacement addresses** and its duplicate check is case-sensitive (A16): the
   "distinct verified inbox" for card D is a human check; the PACK says so only through F3 and pack 06's RECOVERY.
10. **`POST /api/users` does not lower-case; login does** (A30): pack 06's request template must say lower-case; not repeated here.
11. **Bracketed vitest filters** in T15G are unproven (same risk as packs 02-05).
12. **Receipts are sanitised files held by the controller;** Khushi sees names, hashes and quoted lines only (A33).
13. **Deliberately not done:** no T14G-style four-command gate for Part A (documents only; the MR pipeline runs the suite); no
    optional Member/MemberProfile delete sub-probes; no change to `docs/DEPLOYMENT.md` (stale hosts, out of SEC-1).
14. **Plan task coverage after the review.** SEC1-T14d: Part D (probe, run block with both statuses, read-back). SEC1-T14e:
    Part E carries the R1 route text with the review team's Human step (reviewed SSH command, health gate bound to
    `STAGED_SHA`, migration check, no automatic rollback, closure redeploy), the host pre-checks, the manifest (E3), the
    mail table and the N1 to N6 settings (E5), E6, the stop conditions (E7) and the card E variants (E8); the SSH command
    itself is deliberately not written here (it holds credentials and is the review team's to supply), and neither is the
    variants' trigger sequence. SEC1-T14f (changed in round 3: one indexed operator checklist): Part F (F0 the session
    order with the receipt each step produces, receipt headers with session and event ids, required contents of the five
    prerequisite receipts, redaction including hours, durations, estimates, dates, clock times, timestamps and reviewer run
    ids, sign-off, closure with ON/OFF/E restored, next redeployed and resources inventoried). SEC1-T15a: 7a (with card B's
    follow-up and the E variants). SEC1-T15b: 7b (status
    line, N1 to N6 table). SEC1-T15c: 7c (ON/OFF/E restored, next redeployed, resource inventory). SEC1-T15G: 7d with the
    prerequisite-receipt checks, the `## T15G gate exits` table (exit codes and counts only), the `## T15G staging index`
    with its `T15G:` verdict line, and the rule that a required FAIL or BLOCKED stops a PASS and the label.
15. **The required contents of `unpark` and `session-auth` are defined by this pack** (F1), derived from E3, E5, F3 and pack
    06 Part A.0 and B.3, because no earlier pack defines them. Reviewers confirm the lists before the operator uses them.
16. **No timestamps, durations or estimates for Khushi or in receipts.** Receipts carry a session id (the `<RUN>`) and
    ordered-event ids (`EV-001`, ...); windows, entry-before-reset and "ON restored before card D" are judged on those ids.
    The identity query in Part D no longer selects `now()`; the probe's own inserts use `now()` only inside the rolled-back
    transaction and never print it. Local `npm` / `npx` output follows the output rule of 7d (the same wording and scratch
    path as pack 06 section 2): everything goes to a file outside the repository, the exit code is recorded at once, and
    only exit codes, test/file counts and names with timing fields removed are shown or pasted, never raw logs or a
    "last line of output" (Vitest's last lines carry a duration).
17. **A required BLOCKED stops T15G.** If the operator's sink has no per-recipient rejection mode (E6 outcomes ii and iii),
    N4 and N5 are BLOCKED, T15G is `not PASS` and Part B becomes a Draft `BLOCKED:` MR; the review team decides what
    happens next. A sink with that mode is therefore needed for a PASS.
18. **Source literals and public URLs are allowed in the PACK** (card line 9): for example the developer fallback address that
    `email.ts` hard-codes, and the staging and production health URLs. Operator inputs and credentials are never written.
19. **Closure redeploy is NOT VERIFIED.** That the images and the deploy path for the frozen `next` head are still available
    at closure is checked by the review team's reviewed command and the health gate; if not, the operator reports BLOCKED
    and uses the reviewed recovery.
20. **Card E variants E-AUTOSAVE and E-SUBMIT (pack 06 Part B.1, Part B.5 "Card E variants", pack 06 Plan gap 23).** Pack 06
    allocates the two usable members and marks both variants BLOCKED until this pack's Part E gives the operator trigger
    sequence. The sequence cannot be derived from the source (pack 06's finding), so Part E8 carries only the slots, the
    no-rename rule, the readable-inbox rule, the entry condition, the recording rule and the BLOCKED-until-supplied wording;
    **Human step—Kronos review team:** supply the operator trigger sequence for both variants before card E starts (listed in
    E4, F3, F6 and the section 1 table). The readable-inbox rule stays **inferred** (the first verification needs OTP on, so
    a delivered code), as in pack 06: it cannot be verified from the source without the sequence, and the review team's
    sequence confirms or corrects it. Each variant runs as a card of its own after card E, with its own member and its own
    capture window (card E's window must still show zero OTP mail), and records the draft AND submission revisions before
    and after re-verification; its receipt is pack 06 table C.1 row 12 (SQL-4, SQL-5 and the three SQL-6 statements in
    `db-baseline` and `db-after`). The variants add no receipt name: they are labelled sections of `browser-E` and
    `reset-E`, so the F1 list, the staging bundle and pack 08's receipt-name loop are unchanged. Reviewers confirm that the
    variants are required items (7a), so a variant that stays BLOCKED stops T15G from being PASS, the same rule as N4 and N5
    (item 17). Card B's follow-up status and equal counts (pack 06 Part B.5) are now required items of 7a, with a clause in
    7b table (1).
21. **`RELEASE_SHA` and `STAGED_SHA` (naming settled; no SHA policy decided here).** Pack 08 owns `RELEASE_SHA`: the final
    pack 08 merge commit on `hotfix/sec1`, the SHA the owner's exact-SHA go names, redeployed to staging and re-checked by
    the closure step in pack 08. This pack's receipts are on a different, earlier SHA, named `STAGED_SHA` (equal to
    `SERVED_SHA` under R1) and defined once in §4 next to `SERVED_SHA`. Pack 08 cites this pack's `## T15G staging index`, the
    F1 receipt names and the two group 6 headings; those are unchanged, and the staging index now says the full 40-hex served
    SHA explicitly, which pack 08's `grep` on `group6.md` needs. Round 3 adds one heading and one line to group 6 Part B:
    `## T15G gate exits` (the four command exit codes and the unit counts, counts only) and the `T15G: PASS` /
    `T15G: not PASS` verdict line, which is the last line of the `## T15G staging index` section (7d). Pack 08 step 6(a) and
    its template copy those two sections and the verdict line as recorded, and write `NOT FOUND` in an exception row for
    any that is missing.
22. **A mail path that forwards is a STOP, and blank is not `disabled`.** The fallback to `developer02@technodoc.in` also
    fires for an empty notify variable (`||` on an empty string: `email.ts:275-276`, `:710-712`, and
    `FETCH_FAILURE_ALERT_EMAIL` at `:141-142`), the fixture setup mails S1 (Part B.4), and a staging user can trigger the
    post-meeting report mail (`src/app/api/chapters/[chapterId]/meetings/complete/route.ts:62` calls
    `distributePostMeetingReport`, which sends through `sendPostMeetingReportEmail`). So E5 requires every message to
    end in the sink, E6 (ii) treats a path that delivers to real inboxes as not a sink, and E7 stops on a notify variable
    that is unset or blank and on any path that forwards out of the sink. No new human step: the operator already owns the
    mail isolation and the sink (E4, F3).
23. **Cards outside N1 to N6 run with N1's usable notify list** (E5 reading rules): `disabled` sends no administrator notice
    (`email.ts:526`), so card C's administrator notice and card E's administrator mail could not pass otherwise. The
    values are set before the fixtures are created so the Part B.4 setup mail is captured.

Human steps: review agents gate and merge both MRs and issue start messages; controller freezes next pushes and deployment schedules; owner resolves release-SHA policy and fixture disposition; operator takes the lease, unparks, validates environment/DDL/mail isolation, deploys, creates fixtures, runs cards/probes/recovery, restores configuration and next, and supplies sanitised receipts. The review team also supplies the reviewed staging-only SSH command and the reviewed operator recovery command, and validates migration compatibility, before the session (Part E, E2), and supplies the operator trigger sequence for the E-AUTOSAVE and E-SUBMIT variants of card E before card E starts (Part E, E8).
