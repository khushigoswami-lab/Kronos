# Task pack 16: SEC-2: the Member Access switch (`ux.memberAccess`), owned PostgreSQL proof, closed settings bypasses, new-chapter hook held inert

For: Khushi. Written by the Kronos review session. Risk: High / Security (every writer of `Chapter.settings`, an authority
route, new audit rows, a new CI job). Deploys inert: nothing in this MR can turn `ux.memberAccess` on anywhere (§1,
"Containment"). Our review job merges your MR into `next` through the gate, not into `main`.

Target: see 00-INDEX.md

**When to take it:** this is the first pack of the security phase 2 chain (index rows 16-19). It depends on nothing; it
branches from `gitlab/next` and targets `next`. Take it after any SEC-1 MR of yours that is waiting on our review has
been handled (CHANGES NEEDED comes first).

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see in the
code, follow **"If you get stuck"** at the end; don't guess.

This is ONE merge request built as **six checkpoint commits plus a proof commit**. Each checkpoint ends with its own gate
(lint, tsc, that checkpoint's tests, and a build where a route, page or client boundary changed). Work order:

| Step | Task | Where |
|---|---|---|
| 1 | Branch, base check, scratch database | §2, §6a |
| 2 | **C1** owned PostgreSQL proof: helper, guard script, CI job, smoke test (tests first, then code, gate, commit) | §5 C1, §4 C1, §6b, §7 |
| 3 | **C2** contracts, registry, activation hold, the one switch writer | §5 C2, §4 C2, §6b, §7 |
| 4 | **C3** close the settings bypasses (`ux.` keys refused; chapter PUT under the lock) | §5 C3, §4 C3, §6b, §7 |
| 5 | **C4** switch API (route #1), `useUxArea` hook, Super Admin panel on the chapter page | §5 C4, §4 C4, §6b, §7 |
| 6 | **C5** writer inventory and "every writer keeps the switch" proofs | §5 C5, §4 C5, §6b, §7 |
| 7 | **C6** new-chapter hook (held), creation-path guard, emergency runbook and its SQL test | §5 C6, §4 C6, §6b, §7 |
| 8 | Mutation proofs (on the C6 commit), the final checks, the PROOF commit, push, MR with the card | §6c, §6d, §6e, §7, §8 |

Inside every checkpoint the order is the same: write that checkpoint's tests (§5), run them on the code you have (red
receipt), write that checkpoint's code (§4), run them again (green), run the checkpoint gate (§6), commit (§7). A later
checkpoint never edits an earlier checkpoint's test to make itself pass (the only intended cross-checkpoint edits are
listed in §3).

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json`.
  If you ever need to install, it is `npm ci`, never `npm install`.
- This pack has **no database migration** and no change under `prisma/`. SEC-3A (a later pack) owns the only SEC-2/3
  migration. If you think this pack needs a migration, that is "If you get stuck", not a thing to create.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` the way you do for
  your other worktrees. Don't run a separate install in the worktree. Remove the worktree after the MR merges.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- No SQL, no seed script and no data change against staging or production. No production logins. The only database
  this pack touches is a throwaway PostgreSQL container on your own machine (§6a), removed when you're done. The
  emergency SQL in §4 C6 is run only by the test, on that container; you never run it anywhere else.
- Don't run the whole unit suite locally (host capacity rule). Run only the commands this pack names. The MR pipeline's
  `unit-tests` job runs the whole suite.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts, never push to
  `next`, `main`, `hotfix/*` or `sec1/*`.
- Title Case in every piece of visible UI text. Never truncate data. Exact-match member names, no fuzzy matching.
- Every new PostgreSQL test file starts with the line `// @vitest-environment node` (the `db` project defaults to
  jsdom) and is named `*.pg.test.ts` (never `.tsx`: a `.pg.test.tsx` belongs to no Vitest project and would never run).

## 1. Why
SEC-2 is the first half of the member-access security release: **one per-chapter switch, `ux.memberAccess`**, stored in
`Chapter.settings` under the key `"ux.memberAccess"`, changed only by one audited writer, shown on a Super Admin screen,
and born "on" for new chapters. Everything later (SEC-3 member credential, SEC-4 email code, SEC-5 backfill, the release)
reads this one switch. This pack builds the switch and the proof infrastructure; **it turns nothing on**.

What is wrong today, and what this pack does about it:
1. **There is no switch.** No registry, no reader, no writer, no audit trail. C2 adds `src/lib/ux/registry.ts` (all 16
   `ux.*` keys; only `ux.memberAccess` is built, the other 15 always read as off) and `src/lib/ux/switches.ts`
   (`changeUxSwitches`, the only ordinary writer; one `UX_SWITCH_CHANGED` audit row per changed switch, in the same
   transaction; replay by `requestId`; forward-only: an ordinary writer can never turn `ux.memberAccess` off).
2. **Several code paths can erase or forge a switch.** `Chapter.settings` is one JSON blob that several routes read, change
   and write back. A stale read can write back an old copy and silently drop `ux.memberAccess` (the chapter PUT does this
   today for the PIN), and two generic inputs (chapter create/update validation, the settings PATCH) accept any key, so a
   caller could forge `"ux.memberAccess": true`. C3 refuses `ux.` keys in all of them and moves the chapter PUT's read
   and write under a row lock. C5 proves every other writer keeps the switch.
3. **There is no database proof lane.** Existing PostgreSQL tests are skipped in CI, so a lock or a transaction bug passes
   unseen. C1 adds a helper that refuses to touch any database that is not clearly a throwaway test database, a CI job
   `ux-postgres-tests` with a PostgreSQL service, and a guard script that fails the job when the tests were skipped.
4. **No Super Admin screen and no emergency exit.** C4 adds route #1 (`GET`/`POST .../ux-switches`) and the panel on
   `/admin/chapters/[id]`. C6 adds the written emergency procedure `MA-EMERGENCY-OFF` (a runbook with one SQL statement)
   and a test that runs that exact SQL text on a scratch database so the document cannot drift from the schema.
5. **New chapters would be born without the switch.** C6 adds `applyNewChapterMemberAccess` and calls it from the one
   chapter-creation service. See "Containment" for why it is wired in but held inert.

### Containment (owner decision: this pack merges early, activation waits for the security release)
`ux.memberAccess` must not be switched on anywhere until the security release (SEC-R) and the SEC-5 backfill. So this
pack prevents **both** ways of turning it on, structurally, in the writer (not in a screen), and makes the reader agree:
- **Manual** (Super Admin panel, route #1): the writer refuses a false-to-true change with `ACTIVATION_HELD` (HTTP 409,
  "Member Access Activation Is Held Until The Security Release."). The panel stays exactly as the
  plan describes; on staging its "Turn On" button therefore always fails with that sentence, which is correct.
- **Fresh chapter** (the new-chapter hook): the writer's `creation` origin never throws (a signup must not fail) but
  keeps the switch off: it returns a receipt with `changed: []` and one `kept` entry, writes no settings and no audit row. The creation service
  also drops any `ux.` key from the settings it stores, so a hand-built (forged) command cannot create a chapter that is already on.
- **Reading**: while the hold is in force, `isUxAreaOn` reads Member Access as off, so a `true` that arrives outside the
  writer (written by hand, from a restored dump, by a writer we missed) is stored but still reads as off. SEC-R's
  read-only count (human step 7) shows what turns on at the lift (§ Plan gaps, item 2).
- The hold is one production file (`src/lib/ux/activation-hold.ts`). SEC-R empties the set and, in the same commit,
  rewrites `activation-hold.test.ts` and deletes or inverts `activation-hold.pg.test.ts` and
  `activation-hold-creation.pg.test.ts`. Activation requires SEC-R and the SEC-5 backfill. Every chapter created between
  this merge and SEC-R has no `ux.memberAccess` key and no switch audit row. It is an existing chapter for SEC-5 and
  SEC-R (copy report and per-chapter activation), not a born-on chapter.
- Consequences for you: the plan's "tester cards" TC-SEC2-A and TC-SEC2-B (turn it on, see it on) cannot pass while the
  hold is in force; they move to SEC-R. The tests that need the switch to *turn on* or to *read as on* mock the hold file
  with an empty set (§5 C2); the mock-free files prove the shipped state.

What this MR does **not** do: no member credential, no email code, no protected route (SEC-3/4); it does not turn the
switch on for any existing chapter; it changes no existing behaviour while the switch is off (C5's "all off" tests prove
the chapter and settings responses are unchanged).

## 2. Branch
From the main checkout:
```bash
git fetch gitlab
git rev-parse gitlab/next   # must print b50071e3a2ba1cea72fbfc8c880f26912d05c0a1 ; record this output in card line 1
git worktree add -b feat/sec2-member-access-switch .worktrees/sec2-member-access-switch gitlab/next
cd .worktrees/sec2-member-access-switch
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
node -e "require('node:fs').symlinkSync(require('node:path').resolve('../../node_modules'),'node_modules','junction')"
```
- We wrote and checked this pack against `gitlab/next` = `b50071e3a2ba1cea72fbfc8c880f26912d05c0a1`. Immediately after
  fetching, `git rev-parse gitlab/next` must print exactly that. If it prints anything else, follow "If you get stuck"
  (base moved); don't adapt the code yourself.
- Run every later command inside that worktree, in git-bash.
- Controller Preflight: Supply working shared dependencies installed with npm ci and a working disposable PostgreSQL container before assigning this pack. Otherwise record BLOCKED in the controller queue; do not assign a build that cannot execute its gates.
- If you find anyway that the main checkout has no installed dependencies, the junction line gives you a dead link: report BLOCKED, don't
  install separately and don't run `npm install`.
- The branch name is exactly `feat/sec2-member-access-switch`, the MR target is `next`. The project merges with merge
  commits only; you never squash and never rebase.

## 3. Files you may change (only these 45)
"CP" is the checkpoint that creates or first edits the file. Paths containing `[` must be quoted in the shell.

| # | File | New/edit | CP | What |
|---|---|---|---|---|
| 1 | `tests/helpers/ux-postgres.ts` | new | C1 | Owned-database helper (§4 C1a). |
| 2 | `scripts/ci/assert-ux-pg-ran.mjs` | new | C1 | Guard script: fails the CI job when the PostgreSQL tests were skipped (§4 C1b). |
| 3 | `.gitlab-ci.yml` | edit | C1 | One new job `ux-postgres-tests`, insertions only (§4 C1c). |
| 4 | `src/lib/ux/__tests__/ux-postgres-helper.test.ts` | new | C1 | 7 tests (§5 C1a). |
| 5 | `src/lib/ux/__tests__/assert-ux-pg-ran.test.ts` | new | C1 | 10 tests (§5 C1b). |
| 6 | `src/lib/ux/__tests__/ux-postgres-smoke.pg.test.ts` | new | C1 | 1 PostgreSQL test (§5 C1c). |
| 7 | `src/lib/ux/contracts.ts` | new | C2 | Shared types, `assertRevision` (§4 C2a). |
| 8 | `src/lib/ux/registry.ts` | new | C2 | The 16 keys, reader (applies the hold), reserved-key helper (§4 C2b). |
| 9 | `src/lib/ux/activation-hold.ts` | new | C2 | The activation hold, one set (§4 C2c). |
| 10 | `src/lib/ux/switches.ts` | new | C2 | The one audited switch writer (§4 C2d). |
| 11 | `src/lib/ux/__tests__/contracts.test.ts` | new | C2 | 1 test (§5 C2a). |
| 12 | `src/lib/ux/__tests__/registry.test.ts` | new | C2 | 5 tests (§5 C2b). |
| 13 | `src/lib/ux/__tests__/activation-hold.test.ts` | new | C2 | 3 tests, the tripwire (§5 C2c). |
| 14 | `src/lib/ux/__tests__/pg-fixture.ts` | new | C2 | Shared PostgreSQL helpers, not a test file (§5 C2d). |
| 15 | `src/lib/ux/__tests__/switches.pg.test.ts` | new | C2 | 12 PostgreSQL tests, hold lifted by a mock (§5 C2e). |
| 16 | `src/lib/ux/__tests__/activation-hold.pg.test.ts` | new | C2 | 5 PostgreSQL tests, nothing mocked (§5 C2f). |
| 17 | `src/lib/validations/chapter.ts` | edit | C3 | `ux.` keys refused in both `settings` fields (§4 C3a). |
| 18 | `src/lib/chapter-settings-merge.ts` | edit | C3 | `ReservedSwitchKeyError` and the guard (§4 C3b). |
| 19 | `src/app/api/chapters/[chapterId]/settings/route.ts` | edit | C3 | Raw-body check in PATCH (§4 C3c). |
| 20 | `src/app/api/chapters/[chapterId]/route.ts` | edit | C3 | PUT read and write under the Chapter lock (§4 C3d). |
| 21 | `src/app/api/chapters/[chapterId]/__tests__/pin-response.test.tsx` | edit | C3 | Prisma mock only: `$queryRaw`, `$transaction` (§4 C3e). |
| 22 | `src/lib/ux/__tests__/reserved-keys.test.ts` | new | C3 | 3 tests (§5 C3a). |
| 23 | `src/lib/ux/__tests__/bypass-locks.pg.test.ts` | new | C3 | 2 PostgreSQL tests (§5 C3b). |
| 24 | `src/app/api/chapters/[chapterId]/ux-switches/route.ts` | new | C4 | Route #1, GET and POST (§4 C4a). |
| 25 | `src/hooks/useUxArea.ts` | new | C4 | `useUxArea`, `useUxSwitches`, `useChangeUxSwitches` (§4 C4b). |
| 26 | `src/components/ux/UxSwitchPanel.tsx` | new | C4 | Super Admin panel (§4 C4c). |
| 27 | `src/app/admin/chapters/[id]/page.tsx` | edit | C4 | Renders the panel, 6 inserted lines (§4 C4d). |
| 28 | `src/lib/ux/__tests__/switch-routes.test.ts` | new | C4 | 5 tests (§5 C4a). |
| 29 | `src/hooks/__tests__/useUxArea.test.tsx` | new | C4 | 4 tests (§5 C4b). |
| 30 | `src/components/ux/__tests__/UxSwitchPanel.test.tsx` | new | C4 | 6 tests (§5 C4c). |
| 31 | `src/app/admin/chapters/[id]/__tests__/page.test.tsx` | new | C4 | 1 test (§5 C4d). |
| 32 | `src/lib/ux/writer-inventory.ts` | new | C5 | Inventory list and scanner (§4 C5a). |
| 33 | `src/lib/ux/__tests__/writer-inventory.test.ts` | new | C5 | 3 tests (§5 C5a). |
| 34 | `src/lib/ux/__tests__/all-off.test.ts` | new | C5 | 3 tests (§5 C5b). |
| 35 | `src/lib/ux/__tests__/settings-writers.pg.test.ts` | new | C5 | 5 PostgreSQL tests (§5 C5c). |
| 36 | `src/lib/ux/new-chapter.ts` | new | C6 | `applyNewChapterMemberAccess` (§4 C6a). |
| 37 | `src/lib/roles/chapter-provisioning.ts` | edit | C6 | Settings filter, import and one hook call on the fresh path (§4 C6b). |
| 38 | `scripts/voucher-selection-fixture.cjs` | edit | C6 | Two comment lines only (§4 C6c). |
| 39 | `docs/runbooks/member-access-emergency.md` | new | C6 | Runbook MA-EMERGENCY-OFF with one SQL block (§4 C6d). |
| 40 | `src/lib/ux/__tests__/provisioning-fixture.ts` | new | C6 | Shared provisioning helpers, not a test file (§5 C6a). |
| 41 | `src/lib/ux/__tests__/creation-paths.test.ts` | new | C6 | 4 tests (§5 C6b). |
| 42 | `src/lib/ux/__tests__/new-chapter.pg.test.ts` | new | C6 | 4 PostgreSQL tests (§5 C6c). |
| 43 | `src/lib/ux/__tests__/activation-hold-creation.pg.test.ts` | new | C6 | 4 PostgreSQL tests (§5 C6d). |
| 44 | `src/lib/ux/__tests__/member-access-emergency.pg.test.ts` | new | C6 | 6 PostgreSQL tests (§5 C6e). |
| 45 | `docs/sec2/SEC-2-PROOF.md` | new | PROOF | Proof file, last commit (§6). |
Don't touch anything else. In particular: no `prisma/` change, no migration, no `package.json` / `package-lock.json`,
no `vitest.config.ts` or `vitest.shared.ts` (the `.test.tsx` files are discovered by the `dom` project, the
`.pg.test.ts` files by the `db` project, the other `.test.ts` files by `node`), no change to
`scripts/set-seat-scenario.cjs` or `scripts/generate-migration-master-layouts.ts` (neither writes `Chapter.settings`; §4 C5
explains), no field added to the GET response of route #1 (its shape is a contract for later packs).

## 4. The exact code
Each checkpoint below gives its code in the order you create it. Create each file with exactly this content (LF line
endings, UTF-8, the first line is a comment or import as shown). A line number quoted from the code base is a hint; the
quoted code text is the source of truth.

### 4 C1. Owned PostgreSQL proof (plan SEC2-N1a, N1b, N1d; N1c is evidence only)

**4 C1a. New file `tests/helpers/ux-postgres.ts`** (`tests/**` is excluded from test collection by `vitest.shared.ts:17`;
the file is only imported by tests, by relative path):
```ts
// Owned-database helper for the ux PostgreSQL tests (SEC-2). It is the ONLY place that reads
// UX_TEST_DATABASE_URL, and it refuses any database that is not clearly a throwaway test database.
// Error messages name the rule that failed and never print the URL, the host or the password.
const ALLOWED_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "::1", "postgres"]);
const DATABASE_NAME_SUFFIX = "_ux_test";

export function requireUxTestDatabaseUrl(): string {
  const raw = process.env.UX_TEST_DATABASE_URL;
  if (raw === undefined || raw.trim() === "") {
    throw new Error("UX_TEST_DATABASE_URL is not set: point it at a throwaway database whose name ends with _ux_test");
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("UX_TEST_DATABASE_URL is not a valid URL");
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("UX_TEST_DATABASE_URL must use the postgres: or postgresql: protocol");
  }

  // More than one "@" before the path is read differently by different drivers: refuse it.
  const authority = raw.slice(raw.indexOf("//") + 2).split(/[/?#]/)[0];
  if (authority.split("@").length > 2) {
    throw new Error("UX_TEST_DATABASE_URL must have at most one @ in its user and host part");
  }

  // The WHATWG URL parser keeps the brackets of an IPv6 host ("[::1]") and does not lower-case
  // the host of a non-special scheme, so normalise both before the allow-list check.
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) {
    throw new Error("UX_TEST_DATABASE_URL host must be localhost, 127.0.0.1, ::1 or the CI service host postgres");
  }

  // Prisma and libpq let a query parameter replace the host. Never allow that here.
  if (url.searchParams.has("host") || url.searchParams.has("hostaddr")) {
    throw new Error("UX_TEST_DATABASE_URL must not override the host with a query parameter");
  }

  let databaseName: string;
  try {
    databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  } catch {
    throw new Error("UX_TEST_DATABASE_URL database name is not valid");
  }
  if (!databaseName.endsWith(DATABASE_NAME_SUFFIX) || databaseName.includes("/")) {
    throw new Error("UX_TEST_DATABASE_URL database name must end with _ux_test");
  }

  return raw;
}
```
(We ran this exact logic on 25 hostile and valid URLs with `node`.)

**4 C1b. New file `scripts/ci/assert-ux-pg-ran.mjs`:**
```js
// Fails the CI job `ux-postgres-tests` unless the PostgreSQL tests REALLY ran.
// Usage: node scripts/ci/assert-ux-pg-ran.mjs <vitest-json-report>
// Reads the report written by `vitest run --reporter=json --outputFile=...` (Jest-style fields) and exits 1 unless:
//   - at least one test ran, none is skipped/pending/todo, none failed (counts AND per-test statuses AND suite failures);
//   - the smoke test `ux_database_is_migrated_and_owned` is present and passed.
import { readFileSync } from "node:fs";

const SMOKE_TEST_NAME = "ux_database_is_migrated_and_owned";

function fail(reason) {
  console.error(`assert-ux-pg-ran: FAILED: ${reason}`);
  process.exit(1);
}

const file = process.argv[2];
if (!file) fail("usage: node scripts/ci/assert-ux-pg-ran.mjs <vitest-json-report>");

let report;
try {
  report = JSON.parse(readFileSync(file, "utf8"));
} catch {
  fail(`cannot read ${file} as JSON (the vitest run may have crashed before writing it)`);
}
if (report === null || typeof report !== "object" || Array.isArray(report)) fail("the report is not a JSON object");

const count = (name) => (Number.isInteger(report[name]) ? report[name] : null);
const total = count("numTotalTests");
if (total === null || total < 1) fail(`numTotalTests must be at least 1 (got ${report.numTotalTests})`);
for (const name of ["numPendingTests", "numFailedTests"]) {
  if (count(name) !== 0) fail(`${name} must be 0 (got ${report[name]})`);
}
for (const name of ["numTodoTests", "numFailedTestSuites"]) {
  if (report[name] !== undefined && report[name] !== 0) fail(`${name} must be 0 (got ${report[name]})`);
}

const results = Array.isArray(report.testResults) ? report.testResults : [];
const assertions = [];
for (const suite of results) {
  if (suite && suite.status !== undefined && suite.status !== "passed") {
    fail(`a test file has status ${suite.status}: ${String(suite.name ?? "(unnamed file)")}`);
  }
  for (const a of Array.isArray(suite?.assertionResults) ? suite.assertionResults : []) assertions.push(a);
}
if (assertions.length < 1) fail("the report lists no individual test results");
const notPassed = assertions.filter((a) => a.status !== "passed");
if (notPassed.length > 0) {
  fail(`${notPassed.length} test(s) did not pass: ${notPassed.map((a) => `${a.fullName ?? a.title} [${a.status}]`).slice(0, 5).join("; ")}`);
}

const smoke = assertions.find((a) => {
  const names = [a.title, a.fullName].filter((n) => typeof n === "string");
  return names.some((n) => n === SMOKE_TEST_NAME || n.endsWith(` ${SMOKE_TEST_NAME}`));
});
if (!smoke) fail(`the smoke test ${SMOKE_TEST_NAME} is not in the report`);

console.log(`assert-ux-pg-ran: OK: ${total} test(s) ran, 0 skipped, 0 failed, smoke test present`);
```
Source-verified, not run: Vitest 4.1.4's JSON reporter emits both `title` and `fullName`; the guard accepts either.
Complete runtime execution remains unverified. If the MR job reports the smoke test missing despite a visibly passing
test, record BLOCKED with the JSON report; do not edit the guard.

**4 C1c. `.gitlab-ci.yml`: add one job.** Insert this block **between the end of the `unit-tests` job and the top-level
`variables:` key** (the line after the last `unit-tests` rule `- if: '$CI_PIPELINE_SOURCE == "push" && $CI_COMMIT_BRANCH =~ /^hotfix\/.+/'`,
which is followed by an empty line and `variables:`). Add lines only; change no existing line. Use an editor that keeps
the file's UTF-8 encoding and LF endings (the file's header comments contain non-ASCII dashes; don't let a tool rewrite them).
```yaml
# Real-PostgreSQL proof lane for the member-access switch (SEC-2). Owned database only: the helper
# tests/helpers/ux-postgres.ts refuses any URL that is not a *_ux_test database on a loopback host or the
# `postgres` service, and scripts/ci/assert-ux-pg-ran.mjs fails the job when the tests were skipped or did not run.
# The database is built with `prisma db push` (the migration chain cannot be applied to an empty database).
ux-postgres-tests:
  interruptible: true
  extends: .node-setup
  image: node:24-alpine
  stage: validate
  needs: []
  services:
    - name: postgres:15-alpine
      alias: postgres
  variables:
    NPM_CACHE_FAMILY: "node24-alpine-v1"
    POSTGRES_DB: kronos_ux_test
    POSTGRES_USER: ux_test
    POSTGRES_PASSWORD: ux_test_ci_only
    UX_TEST_DATABASE_URL: "postgresql://ux_test:ux_test_ci_only@postgres:5432/kronos_ux_test"
    DATABASE_URL: "postgresql://ux_test:ux_test_ci_only@postgres:5432/kronos_ux_test"
  script:
    - mkdir -p .ci
    # Project, group or pipeline variables can override the job variables above, so pin the target again here,
    # before anything touches a database.
    - export DATABASE_URL='postgresql://ux_test:ux_test_ci_only@postgres:5432/kronos_ux_test'
    - export UX_TEST_DATABASE_URL="$DATABASE_URL"
    - npx prisma db push --skip-generate
    # Vitest file arguments are substring filters, not globs: this selects every test under src/lib/ux/__tests__/.
    - npx vitest run --project db --maxWorkers=2 --reporter=default --reporter=json --outputFile=.ci/ux-pg.json src/lib/ux/__tests__/
    - node scripts/ci/assert-ux-pg-ran.mjs .ci/ux-pg.json
  artifacts:
    when: always
    paths:
      - .ci/ux-pg.json
  rules:
    - if: '$CI_PIPELINE_SOURCE == "merge_request_event"'
    - if: '$CI_COMMIT_BRANCH == "next" && $CI_PIPELINE_SOURCE != "schedule"'
    - if: '$CI_COMMIT_BRANCH == "main" && $CI_PIPELINE_SOURCE != "schedule"'
    - if: '$CI_PIPELINE_SOURCE == "push" && $CI_COMMIT_BRANCH =~ /^hotfix\/.+/'
```
- Do not override `before_script`: the shared `.node-setup` one already installs `openssl` (Prisma needs it on Alpine),
  runs `npm ci --cache .npm --prefer-offline --no-audit --no-fund` and `npx prisma generate`.
- The job uses the throwaway credentials above on purpose; they are CI-only and the database exists only inside the job.
- Adding a CI job makes the MR pipeline also start `ppt-service-pytest` and `deploy-helpers-test` (they are triggered by
  `.gitlab-ci.yml` changes). That is expected. They must be green too.
- Check after editing: `git diff --stat -- .gitlab-ci.yml` shows insertions only (`0 deletions`), and
  `git diff -- .gitlab-ci.yml | grep -c '^-[^-]'` prints `0`.

**4 C1d. Nothing else.** There is no code for the migration probe (plan N1c): it is a command you run once (§6a) and
paste. It is expected to FAIL at base (Plan gaps, item 3); that failure is the evidence.

### 4 C2. Contracts, registry, activation hold, the one switch writer (plan T1a, T1b, T5a-T5c, plus the hold)

**4 C2a. New file `src/lib/ux/contracts.ts`** (the shared types later packs import; `UxArea` comes from the registry):
```ts
import type { Prisma } from "@prisma/client";
import type { UxArea } from "./registry";

export type Tx = Prisma.TransactionClient;
export type Revision = number;
export type Actor =
  | { kind: "user"; id: string }
  | { kind: "member"; id: string }
  | { kind: "system"; id: "chapter-provisioning" | "bni-fetch" | "worker" };
export type ScreenVersion = "old" | "new";

export interface Command<P> {
  chapterId: string;
  area: UxArea;
  actor: Actor;
  key: string;
  screen: ScreenVersion;
  baseRevision: Revision | null;
  payload: P;
}
export interface CommandReceipt<R> {
  receiptId: string;
  key: string;
  replayed: boolean;
  value: R;
}
export interface LiveAuthority {
  actor: Actor;
  chapterId: string;
  actions: readonly string[];
  permissionRevision: string;
}

/** A revision is always a nonnegative safe integer. Validate it at every boundary. */
export function assertRevision(value: unknown): asserts value is Revision {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("A revision must be a nonnegative safe integer");
  }
}
```

**4 C2b. New file `src/lib/ux/registry.ts`** (the one list of the 16 keys; the reader; the reserved-key helper that C3 reuses):
```ts
import { isActivationHeld } from "./activation-hold";

export type UxArea =
  | "ux.navigation" | "ux.oneDeckOrder" | "ux.weeklyHome"
  | "ux.liveLayouts" | "ux.layoutsScreen" | "ux.themes"
  | "ux.slideManager" | "ux.assignments" | "ux.seating"
  | "ux.profileReview" | "ux.memberAccess" | "ux.profileForm"
  | "ux.memberLifecycle" | "ux.import" | "ux.onboarding" | "ux.billing";

/** The one list of the 16 chapter switches, in the order the spec gives them. No second list may exist. */
export const UX_AREAS: readonly UxArea[] = [
  "ux.navigation", "ux.oneDeckOrder", "ux.weeklyHome",
  "ux.liveLayouts", "ux.layoutsScreen", "ux.themes",
  "ux.slideManager", "ux.assignments", "ux.seating",
  "ux.profileReview", "ux.memberAccess", "ux.profileForm",
  "ux.memberLifecycle", "ux.import", "ux.onboarding", "ux.billing",
];

/** Only a built area can ever read as on. In SEC-2 that is Member Access alone, and it reads as off while its activation hold is in force; the other 15 are reserved. */
export const BUILT_AREAS: ReadonlySet<UxArea> = new Set<UxArea>(["ux.memberAccess"]);

/** An ordinary writer can turn these on but never off (the emergency procedure is the only way off). */
export const MONOTONIC_AREAS: ReadonlySet<UxArea> = new Set<UxArea>(["ux.memberAccess"]);

/** Areas that must already be on before an area can be turned on. Member Access has none. */
export const PREREQUISITES: Readonly<Partial<Record<UxArea, readonly UxArea[]>>> = {};

export interface SwitchSnapshot {
  chapterId: string;
  values: Record<UxArea, boolean>;
}

/** Every switch lives in Chapter.settings under a literal key that starts with this prefix. */
export const UX_KEY_PREFIX = "ux.";

/** The one message every generic settings input shows when it is given a ux.* key. */
export const RESERVED_SWITCH_KEY_MESSAGE = "Switches Are Set On The Switch Screen";

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * True when `value` is a plain object with at least one OWN key that starts with "ux." (case-sensitive).
 * Not reserved: "UX.memberAccess", "ux", " ux.x", and a nested { ux: { memberAccess: true } }.
 * Non-objects and arrays are never reserved.
 */
export function hasReservedSwitchKey(value: unknown): boolean {
  return isPlainObject(value) && Object.keys(value).some((key) => key.startsWith(UX_KEY_PREFIX));
}

/**
 * True only when settings is a plain object, the area is built and NOT held (activation-hold.ts), and the stored
 * value is the literal `true`. While an area is held it reads as off even if a stray `true` is stored.
 */
export function isUxAreaOn(chapter: { settings: unknown }, area: UxArea): boolean {
  if (!BUILT_AREAS.has(area) || isActivationHeld(area)) return false;
  const settings = chapter.settings;
  return (
    isPlainObject(settings) &&
    Object.prototype.hasOwnProperty.call(settings, area) &&
    settings[area] === true
  );
}

/** All 16 keys, each a boolean. An area that is not built, or is held, is always false. */
export function readUxSnapshot(chapter: { id: string; settings: unknown }): SwitchSnapshot {
  const values = {} as Record<UxArea, boolean>;
  for (const area of UX_AREAS) values[area] = isUxAreaOn(chapter, area);
  return { chapterId: chapter.id, values };
}
```
- Reading is case-sensitive and top-level only. `"UX.memberAccess"`, `"ux"` and a nested `{ ux: { memberAccess: true } }`
  are **not** switches and are **not** reserved keys; `"ux."` and `"ux.anything"` are reserved. The tests pin this.
- `registry.ts` imports `isActivationHeld` from `activation-hold.ts`, and `activation-hold.ts` imports only a type from
  `registry.ts` (erased at compile time), so there is no runtime import cycle.

**4 C2c. New file `src/lib/ux/activation-hold.ts`** (the whole hold: one set, one function):
```ts
import type { UxArea } from "./registry";

/**
 * Areas whose false-to-true change the switch writer refuses (operator) or silently keeps off (new chapter)
 * until the security release (SEC-R). While an area is held, `isUxAreaOn` also reads it as off, even if a stray
 * `true` was written by hand. SEC-R empties this set (the lift changes no other production file) and, in the
 * same commit, updates the three hold test files: `activation-hold.test.ts` (the tripwire
 * `activation_hold_is_in_force`), `activation-hold.pg.test.ts` and `activation-hold-creation.pg.test.ts`.
 */
export const ACTIVATION_HELD_AREAS: ReadonlySet<UxArea> = new Set<UxArea>(["ux.memberAccess"]);

export function isActivationHeld(area: UxArea): boolean {
  return ACTIVATION_HELD_AREAS.has(area);
}
```

**4 C2d. New file `src/lib/ux/switches.ts`** (the writer, its receipt types and its four error classes):
```ts
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { isActivationHeld } from "./activation-hold";
import type { Actor, Tx } from "./contracts";
import { BUILT_AREAS, MONOTONIC_AREAS, UX_AREAS, isPlainObject, type UxArea } from "./registry";

export interface SwitchReceipt {
  requestId: string;
  changed: Array<{ area: UxArea; before: boolean; after: boolean }>;
  kept: Array<{ area: UxArea; reason: string }>;
}

export interface SwitchCommand {
  chapterId: string;
  requestId: string;
  actorUserId: string;
  changes: Partial<Record<UxArea, boolean>>;
  evidenceRefs: readonly string[];
}

/** "operator" = a person using the Super Admin screen. "creation" = the new-chapter hook (it must never fail a signup). */
export type SwitchOrigin = "operator" | "creation";

export interface LockedSwitchWrite {
  chapterId: string;
  changes: Partial<Record<UxArea, boolean>>;
  actor: Actor;
  requestId: string;
  evidenceRefs: readonly string[];
  origin: SwitchOrigin;
}

export const UX_SWITCH_AUDIT_ACTION = "UX_SWITCH_CHANGED";
export const ACTIVATION_HELD_REASON = "activation held until the security release";

/** The same request id was used before with a different payload (HTTP 409). */
export class UxSwitchConflictError extends Error {
  constructor() {
    super("This Request ID Was Already Used For Different Changes");
    this.name = "UxSwitchConflictError";
  }
}

export type UxSwitchRefusal = "FORWARD_ONLY" | "ACTIVATION_HELD";

/** The writer refuses the change on purpose (HTTP 409). `code` is stable; `message` is shown to the person. */
export class UxSwitchRefusedError extends Error {
  readonly code: UxSwitchRefusal;
  constructor(code: UxSwitchRefusal) {
    super(
      code === "FORWARD_ONLY"
        ? "This Switch Can't Be Turned Off Here. Use The Emergency Procedure."
        : "Member Access Activation Is Held Until The Security Release.",
    );
    this.name = "UxSwitchRefusedError";
    this.code = code;
  }
}

/** The request itself is not acceptable: missing evidence, unknown switch, bad value (HTTP 422). */
export class UxSwitchInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UxSwitchInvalidError";
  }
}

/** The chapter row does not exist (HTTP 404). */
export class UxSwitchNotFoundError extends Error {
  constructor() {
    super("Chapter Not Found");
    this.name = "UxSwitchNotFoundError";
  }
}

const EVIDENCE_MIN = 1;
const EVIDENCE_MAX = 10;
const EVIDENCE_MAX_LENGTH = 200;
const KNOWN_AREAS: ReadonlySet<string> = new Set<string>(UX_AREAS);

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function normalizeChanges(changes: Partial<Record<UxArea, boolean>>): Array<[UxArea, boolean]> {
  if (!isPlainObject(changes)) throw new UxSwitchInvalidError("The Changes Must Be An Object");
  const entries: Array<[UxArea, boolean]> = [];
  for (const [area, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    if (!KNOWN_AREAS.has(area)) throw new UxSwitchInvalidError("Unknown Switch");
    if (typeof value !== "boolean") throw new UxSwitchInvalidError("A Switch Value Must Be True Or False");
    entries.push([area as UxArea, value]);
  }
  entries.sort((a, b) => compareText(a[0], b[0]));
  return entries;
}

/** sha256 (hex) of the canonical JSON of the requested changes (sorted by area) and the evidence references. */
export function hashSwitchPayload(
  changes: ReadonlyArray<readonly [UxArea, boolean]>,
  evidenceRefs: readonly string[],
): string {
  return createHash("sha256").update(JSON.stringify({ changes, evidenceRefs })).digest("hex");
}

function assertEvidence(evidenceRefs: readonly string[]): void {
  const ok =
    evidenceRefs.length >= EVIDENCE_MIN &&
    evidenceRefs.length <= EVIDENCE_MAX &&
    evidenceRefs.every((ref) => ref.trim() !== "" && ref.length <= EVIDENCE_MAX_LENGTH);
  if (!ok) {
    throw new UxSwitchInvalidError(
      `Turning A Switch On Needs ${EVIDENCE_MIN} To ${EVIDENCE_MAX} Evidence References, Each Up To ${EVIDENCE_MAX_LENGTH} Characters`,
    );
  }
}

interface StoredSwitchRow {
  area: UxArea;
  before: boolean;
  after: boolean;
  payloadHash: string;
  kept: SwitchReceipt["kept"];
}

function parseStoredRow(details: unknown): StoredSwitchRow {
  if (
    !isPlainObject(details) ||
    typeof details.area !== "string" ||
    !KNOWN_AREAS.has(details.area) ||
    typeof details.before !== "boolean" ||
    typeof details.after !== "boolean" ||
    typeof details.payloadHash !== "string"
  ) {
    throw new Error("A stored UX_SWITCH_CHANGED audit row is malformed");
  }
  const kept = Array.isArray(details.kept) ? (details.kept as SwitchReceipt["kept"]) : [];
  return {
    area: details.area as UxArea,
    before: details.before,
    after: details.after,
    payloadHash: details.payloadHash,
    kept,
  };
}

async function resolveAuditActor(tx: Tx, actor: Actor) {
  if (actor.kind === "system") return { userId: null, email: null, role: "SYSTEM" };
  if (actor.kind === "user") {
    const user = await tx.user.findUnique({ where: { id: actor.id }, select: { id: true, email: true, role: true } });
    if (!user) throw new UxSwitchInvalidError("The Acting User Was Not Found");
    return { userId: user.id, email: user.email, role: String(user.role) };
  }
  throw new UxSwitchInvalidError("A Member Cannot Change A Switch");
}

/**
 * The ONE place that changes a ux.* switch. Runs inside the caller's transaction:
 * lock the Chapter row (FOR NO KEY UPDATE), then replay lookup, forward-only rule, activation hold, evidence,
 * then write the merged settings and one UX_SWITCH_CHANGED audit row per changed switch. Any failure, including
 * a failed audit insert, aborts the caller's transaction. Use `changeUxSwitches` for operators; the new-chapter
 * hook calls this with origin "creation".
 */
export async function writeSwitchesLocked(tx: Tx, input: LockedSwitchWrite): Promise<SwitchReceipt> {
  const { chapterId, requestId, origin } = input;
  if (typeof requestId !== "string" || requestId.trim() === "") {
    throw new UxSwitchInvalidError("A Request ID Is Required");
  }
  const evidenceRefs = [...input.evidenceRefs];
  if (!evidenceRefs.every((ref) => typeof ref === "string")) {
    throw new UxSwitchInvalidError("Evidence References Must Be Text");
  }
  const requested = normalizeChanges(input.changes);
  if (requested.length === 0) throw new UxSwitchInvalidError("At Least One Switch Change Is Required");
  const payloadHash = hashSwitchPayload(requested, evidenceRefs);

  // 1. Lock the Chapter row first (same statement as slide-sections/route.ts and slide-definitions/layout/route.ts).
  const locked = await tx.$queryRaw<Array<{ id: string }>>(
    Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`,
  );
  if (locked.length === 0) throw new UxSwitchNotFoundError();

  // 2. Replay: the same request id returns the same receipt; a different payload is a conflict.
  const prior = await tx.auditLog.findMany({
    where: { chapterId, action: UX_SWITCH_AUDIT_ACTION, details: { path: ["requestId"], equals: requestId } },
  });
  if (prior.length > 0) {
    const rows = prior.map((row) => parseStoredRow(row.details));
    if (rows.some((row) => row.payloadHash !== payloadHash)) throw new UxSwitchConflictError();
    const changed = rows
      .map(({ area, before, after }) => ({ area, before, after }))
      .sort((a, b) => compareText(a.area, b.area));
    return { requestId, changed, kept: rows[0].kept };
  }

  // 3. Fresh read under the lock.
  const chapter = await tx.chapter.findUnique({ where: { id: chapterId }, select: { settings: true } });
  if (!chapter) throw new UxSwitchNotFoundError();
  const current: Record<string, unknown> = isPlainObject(chapter.settings) ? chapter.settings : {};

  // 4. Decide every requested switch before writing anything.
  const pending: SwitchReceipt["changed"] = [];
  const kept: SwitchReceipt["kept"] = [];
  for (const [area, after] of requested) {
    if (!BUILT_AREAS.has(area)) {
      kept.push({ area, reason: "not built" });
      continue;
    }
    if (!after && MONOTONIC_AREAS.has(area)) throw new UxSwitchRefusedError("FORWARD_ONLY");
    const before = current[area] === true;
    if (before === after) {
      kept.push({ area, reason: after ? "already on" : "already off" });
      continue;
    }
    if (after && isActivationHeld(area)) {
      if (origin === "operator") throw new UxSwitchRefusedError("ACTIVATION_HELD");
      kept.push({ area, reason: ACTIVATION_HELD_REASON });
      continue;
    }
    pending.push({ area, before, after });
  }

  // 5. Evidence is needed only when a switch really turns on.
  if (pending.some((change) => change.after)) assertEvidence(evidenceRefs);
  if (pending.length === 0) return { requestId, changed: [], kept };

  // 6. Write: merged settings (every other key kept), then one audit row per changed switch.
  const auditActor = await resolveAuditActor(tx, input.actor);
  const merged: Record<string, unknown> = { ...current };
  for (const change of pending) merged[change.area] = change.after;
  await tx.chapter.update({
    where: { id: chapterId },
    data: { settings: merged as Prisma.InputJsonValue },
    select: { settings: true },
  });
  for (const change of pending) {
    await tx.auditLog.create({
      data: {
        chapterId,
        actorUserId: auditActor.userId,
        actorEmail: auditActor.email,
        actorRole: auditActor.role,
        entityType: "SETTINGS",
        entityId: chapterId,
        action: UX_SWITCH_AUDIT_ACTION,
        details: {
          area: change.area,
          before: change.before,
          after: change.after,
          requestId,
          payloadHash,
          evidenceRefs,
          kept,
          origin,
          actor: { kind: input.actor.kind, id: input.actor.id },
        } as Prisma.InputJsonObject,
      },
    });
  }
  return { requestId, changed: pending, kept };
}

/** The only ordinary writer: a signed-in person changes switches. Call it inside prisma.$transaction. */
export function changeUxSwitches(tx: Tx, command: SwitchCommand): Promise<SwitchReceipt> {
  return writeSwitchesLocked(tx, {
    chapterId: command.chapterId,
    changes: command.changes,
    actor: { kind: "user", id: command.actorUserId },
    requestId: command.requestId,
    evidenceRefs: command.evidenceRefs,
    origin: "operator",
  });
}
```
How to read it (the order is part of the design, don't reorder it):
1. Cheap input checks (request id, evidence shape, change list) before any query.
2. **Lock first**: `SELECT ... FOR NO KEY UPDATE` on the Chapter row (the same statement `slide-sections/route.ts` and
   `slide-definitions/layout/route.ts` use). A missing row means HTTP 404 (`UxSwitchNotFoundError`).
3. **Replay**: audit rows of this chapter with `action "UX_SWITCH_CHANGED"` and the same `details.requestId`. Same payload
   hash returns the SAME receipt (rebuilt from the rows; `kept` is stored in each row for that reason); a different hash
   is `UxSwitchConflictError` (409). A replay does not look at the current switch value.
4. **Forward-only** (turning `ux.memberAccess` OFF, even when it is already off) is refused with `FORWARD_ONLY` before
   anything else about that area. Then **already in that state** is kept with no write. Then the **hold**: a real
   false-to-true change on a held area is refused with `ACTIVATION_HELD` for an operator, and kept off (no throw, no
   write, no audit row) for the `"creation"` origin. Every area is decided BEFORE anything is written.
5. **Evidence** (1 to 10 non-empty references, each at most 200 characters) is checked only when a switch really turns on.
6. One `tx.chapter.update` of the merged settings (every other key kept, and a settings value that is `null`, an array
   or text is treated as `{}`), then one `tx.auditLog.create` per changed switch. It uses `tx.auditLog.create`, **never**
   `recordAuditLog` (that helper swallows errors and uses the global client, so an audit failure would not roll the
   switch back). Actor columns: a `user` actor fills `actorUserId`, `actorEmail`, `actorRole` from that user's row in the
   same transaction; a `system` actor stores `actorUserId` and `actorEmail` as null and `actorRole "SYSTEM"`.
- `changeUxSwitches` must be called inside `prisma.$transaction`; the writer never opens a transaction itself.

### 4 C3. Close the settings bypasses (plan T7a, T7b, T7c, T7d)
Five edits to existing files. Each shows the old text (copy-matched at base `b50071e3`) and the new text. Edit nothing else.

**4 C3a. `src/lib/validations/chapter.ts`** (T7a). Add one import below the existing `member-bands` import, and one `.refine(...)`
line on each of the two `settings` fields, **before** `.optional()` (the schemas stay `ZodObject`s, so
`createChapterSchema.strict()` in `chapter-provisioning-contract.ts` keeps working):
```ts
// add below: import { memberBandIdSchema } from "@/lib/validations/member-bands";
import { RESERVED_SWITCH_KEY_MESSAGE, hasReservedSwitchKey } from "@/lib/ux/registry";
```
In `createChapterSchema` replace
```ts
  settings: z
    .record(z.string(), z.unknown())
    .optional()
    .default({}),
```
with
```ts
  settings: z
    .record(z.string(), z.unknown())
    .refine((value) => !hasReservedSwitchKey(value), RESERVED_SWITCH_KEY_MESSAGE)
    .optional()
    .default({}),
```
In `updateChapterSchema` replace
```ts
  settings: z
    .record(z.string(), z.unknown())
    .optional(),
```
with
```ts
  settings: z
    .record(z.string(), z.unknown())
    .refine((value) => !hasReservedSwitchKey(value), RESERVED_SWITCH_KEY_MESSAGE)
    .optional(),
```
(Each old text occurs once; the `createChapterSchema` one ends in `.default({})`, the `updateChapterSchema` one in `.optional(),` right
before `tagline`.)

**4 C3b. `src/lib/chapter-settings-merge.ts`** (T7c, merge entry point). Add the import and the error class, and one guard
as the first statement of `mergeChapterSettingsInTransaction` (before its `findUnique`). The Serializable retry stays as is:
```ts
// add below: import { prisma } from "@/lib/prisma";
import { RESERVED_SWITCH_KEY_MESSAGE, hasReservedSwitchKey } from "@/lib/ux/registry";
```
```ts
// add below: type SettingsRecord = Record<string, unknown>;
/** A generic settings writer was handed a ux.* key. Switches are changed only by the switch writer. */
export class ReservedSwitchKeyError extends Error {
  constructor() {
    super(RESERVED_SWITCH_KEY_MESSAGE);
    this.name = "ReservedSwitchKeyError";
  }
}
```
```ts
export async function mergeChapterSettingsInTransaction(
  tx: SettingsTx,
  chapterId: string,
  patch: SettingsRecord,
): Promise<SettingsRecord | null> {
  if (hasReservedSwitchKey(patch)) throw new ReservedSwitchKeyError(); // add this line
  const existing = await tx.chapter.findUnique({
```

**4 C3c. `src/app/api/chapters/[chapterId]/settings/route.ts`** (T7c, PATCH). The schema strips unknown keys, so a
`ux.` key would be silently dropped and the request would answer 200. Check the RAW body before parsing. Add the import:
```ts
// add below: import { z } from "zod";
import { RESERVED_SWITCH_KEY_MESSAGE, hasReservedSwitchKey } from "@/lib/ux/registry";
```
and in `PATCH`, between `const body = await request.json();` and `const parsed = patchSettingsSchema.parse(body);`:
```ts
    const body = await request.json();
    if (hasReservedSwitchKey(body)) {
      return NextResponse.json({ error: RESERVED_SWITCH_KEY_MESSAGE }, { status: 400 });
    }
    const parsed = patchSettingsSchema.parse(body);
```

**4 C3d. `src/app/api/chapters/[chapterId]/route.ts`** (T7b, `PUT`). Keep the order authority, body read, admin allow-list. Then replace
everything from `const existingChapter = await prisma.chapter.findUnique({` through the end of the
`const chapter = await prisma.chapter.update({ ... });` statement (the one with `include: { _count: ... }`) with ONE
transaction. The fee recalculation, the change list, the e-mail and the response stay exactly as they are, AFTER the commit. The
lock is the same statement the other writers use; the inner `findUnique`, `update` arguments and `include` are unchanged
(only indented one level deeper):
```ts
    // Read, validate and write under the Chapter row lock, so a stale read can never write an old copy of
    // Chapter.settings back over a ux.* switch (or any other key) that committed in between.
    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`,
      );
      const existingChapter = await tx.chapter.findUnique({
        where: { id: chapterId },
      });
      if (!existingChapter) return null;

      const data = updateChapterSchema.parse(body);

      const chapter = await tx.chapter.update({
        // ...the SAME `where`, `data` and `include` arguments as before, copied unchanged...
      });
      return { existingChapter, data, chapter };
    });

    if (!updated) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }
    const { existingChapter, data, chapter } = updated;

    const oldFee = Number(existingChapter.membershipFee);
```
- Delete the old standalone `if (!existingChapter) { ... 404 ... }`, the old `const data = updateChapterSchema.parse(body);` and the
  old `const oldFee = ...` lines (they are now inside or right after the block above). `Prisma` is already imported in this file.
- A `ZodError` thrown inside the callback rolls the transaction back and reaches the existing `catch`
  (`error.name === "ZodError"`), so an invalid body still answers 400 and writes nothing. A missing chapter still answers 404
  before the body is validated, as today.
- Check after editing: `git diff -- "src/app/api/chapters/[chapterId]/route.ts"` shows the `update` arguments only as re-indented
  lines (use `git diff -w` to see that nothing else in them changed).

**4 C3e. `src/app/api/chapters/[chapterId]/__tests__/pin-response.test.tsx`** (existing test; extend ONLY its Prisma mock, no
assertion). The PUT now calls `prisma.$transaction` and `tx.$queryRaw`. In the `vi.mock("@/lib/prisma", ...)` factory add two entries,
and in `beforeEach` add two lines right after the `userChapterAccess.findUnique` line:
```ts
vi.mock("@/lib/prisma", () => ({ prisma: {
  user: { findUnique: vi.fn() },
  chapter: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  userChapterAccess: { findUnique: vi.fn() },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
} }));
```
```ts
  vi.mocked(prisma.userChapterAccess.findUnique).mockResolvedValue(null);
  vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: chapterId }] as never);
  vi.mocked(prisma.$transaction).mockImplementation(((callback: (tx: unknown) => unknown) => callback(prisma)) as never);
```
Do not touch any other line of that file. Every test in that file must still pass (the card records its real total).

### 4 C4. Switch API (route #1), `useUxArea` hook, Super Admin panel, page placement (plan T25a, T25b, T27a, T27b)

**4 C4a. New file `src/app/api/chapters/[chapterId]/ux-switches/route.ts`** (quote the path in the shell):
```ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { UX_AREAS, readUxSnapshot, type UxArea } from "@/lib/ux/registry";
import {
  UX_SWITCH_AUDIT_ACTION,
  UxSwitchConflictError,
  UxSwitchInvalidError,
  UxSwitchNotFoundError,
  UxSwitchRefusedError,
  changeUxSwitches,
} from "@/lib/ux/switches";

type RouteParams = { params: Promise<{ chapterId: string }> };

// Zod 4: z.partialRecord (plain z.record with an enum key is exhaustive), and ids from randomUUID() are accepted by .uuid().
const postSchema = z.object({
  requestId: z.string().uuid(),
  changes: z.partialRecord(z.enum(UX_AREAS as readonly [UxArea, ...UxArea[]]), z.boolean()),
  evidenceRefs: z.array(z.string().max(200)).max(10),
});

// GET /api/chapters/:chapterId/ux-switches - the 16 switch values and the newest switch change (any signed-in reader)
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const authorization = await authorizeChapterAction(session, chapterId, "member.read");
    if (!authorization.ok) return authorization.response;

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { id: true, settings: true },
    });
    if (!chapter) {
      return NextResponse.json({ error: "Chapter Not Found" }, { status: 404 });
    }

    const last = await prisma.auditLog.findFirst({
      where: { chapterId, action: UX_SWITCH_AUDIT_ACTION },
      orderBy: { createdAt: "desc" },
    });
    let lastChange: {
      area: string;
      at: string;
      actorName: string | null;
      evidenceRefs: string[];
      origin: "operator" | "creation";
    } | null = null;
    if (last) {
      const details = (last.details ?? {}) as Record<string, unknown>;
      let actorName: string | null = null;
      if (last.actorUserId) {
        const actor = await prisma.user.findUnique({
          where: { id: last.actorUserId },
          select: { firstName: true, lastName: true },
        });
        actorName = actor ? `${actor.firstName} ${actor.lastName}`.trim() : null;
      }
      lastChange = {
        area: String(details.area ?? ""),
        at: last.createdAt.toISOString(),
        actorName,
        evidenceRefs: Array.isArray(details.evidenceRefs) ? details.evidenceRefs.map(String) : [],
        origin: details.origin === "creation" ? "creation" : "operator",
      };
    }

    const snapshot = readUxSnapshot(chapter);
    return NextResponse.json({ data: { chapterId, values: snapshot.values, lastChange } });
  } catch (error) {
    console.error("Error reading ux switches:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// POST /api/chapters/:chapterId/ux-switches - Super Admin only; changes switches through the one audited writer
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;
    if (authorization.actor.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ code: "INVALID", error: "The Request Body Must Be JSON" }, { status: 422 });
    }
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ code: "INVALID", error: "Validation Error" }, { status: 422 });
    }

    const receipt = await prisma.$transaction((tx) =>
      changeUxSwitches(tx, {
        chapterId,
        requestId: parsed.data.requestId,
        actorUserId: authorization.actor.userId,
        changes: parsed.data.changes,
        evidenceRefs: parsed.data.evidenceRefs,
      }),
    );
    return NextResponse.json({ data: receipt });
  } catch (error) {
    if (error instanceof UxSwitchConflictError) {
      return NextResponse.json({ code: "REQUEST_CONFLICT", error: error.message }, { status: 409 });
    }
    if (error instanceof UxSwitchRefusedError) {
      return NextResponse.json({ code: error.code, error: error.message }, { status: 409 });
    }
    if (error instanceof UxSwitchInvalidError) {
      return NextResponse.json({ code: "INVALID", error: error.message }, { status: 422 });
    }
    if (error instanceof UxSwitchNotFoundError) {
      return NextResponse.json({ error: "Chapter Not Found" }, { status: 404 });
    }
    console.error("Error changing ux switches:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
```
- GET answers `{ data: { chapterId, values, lastChange } }`; that shape is a contract for the later packs, so add no field to it
  (the panel learns about the activation hold from the server's refusal text, not from a flag).
- POST needs `chapter.manage` AND a Super Admin actor (a Chapter Admin has the first and is refused with 403). Replies: 200 receipt;
  409 `{ code: "REQUEST_CONFLICT" | "FORWARD_ONLY" | "ACTIVATION_HELD", error }`; 422 `{ code: "INVALID", error }`; 404; 500 without
  internal detail.

**4 C4b. New file `src/hooks/useUxArea.ts`:**
```ts
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useChapterContext } from "@/contexts/ChapterContext";
import type { UxArea } from "@/lib/ux/registry";

export interface UxSwitchLastChange {
  area: string;
  /** ISO time of the newest switch change. */
  at: string;
  actorName: string | null;
  evidenceRefs: string[];
  /** "creation" = the system turned it on when the chapter was created. */
  origin: "operator" | "creation";
}

export interface UxSwitchState {
  chapterId: string;
  values: Record<UxArea, boolean>;
  lastChange: UxSwitchLastChange | null;
}

export const uxSwitchesKey = (chapterId: string | null | undefined) => ["ux-switches", chapterId] as const;

async function fetchUxSwitches(chapterId: string): Promise<UxSwitchState> {
  const response = await fetch(`/api/chapters/${chapterId}/ux-switches`, { cache: "no-store" });
  if (!response.ok) throw new Error("Could Not Read The Switches");
  const json = await response.json();
  return json.data as UxSwitchState;
}

/** All switch values (and the newest change) of one chapter. Used by the Super Admin panel. */
export function useUxSwitches(chapterId: string | null | undefined) {
  return useQuery({
    queryKey: uxSwitchesKey(chapterId),
    queryFn: () => fetchUxSwitches(chapterId as string),
    enabled: !!chapterId,
    retry: false,
  });
}

/** One switch of the CURRENT chapter. On any failure it reports `on: false`, so a screen simply stays as it is today. */
export function useUxArea(area: UxArea): { on: boolean; loading: boolean; error: string | null } {
  const { selectedChapterId } = useChapterContext();
  const query = useUxSwitches(selectedChapterId);
  if (!selectedChapterId) return { on: false, loading: false, error: null };
  if (query.isLoading) return { on: false, loading: true, error: null };
  if (query.isError) {
    return { on: false, loading: false, error: query.error instanceof Error ? query.error.message : "Could Not Read The Switches" };
  }
  return { on: query.data?.values[area] === true, loading: false, error: null };
}

/** Super Admin: ask the server to change switches. The caller supplies the request id (one per form session). */
export function useChangeUxSwitches(chapterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { requestId: string; changes: Partial<Record<UxArea, boolean>>; evidenceRefs: string[] }) => {
      const response = await fetch(`/api/chapters/${chapterId}/ux-switches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.error === "string" ? json.error : "Could Not Change The Switch");
      }
      return json.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: uxSwitchesKey(chapterId) }),
  });
}
```
- `useUxArea(area)` takes the chapter from `useChapterContext()` (the spec signature has no chapter argument). The panel sits on
  `/admin/chapters/[id]`, where the chapter is the page's id, so it uses `useUxSwitches(chapterId)` / `useChangeUxSwitches(chapterId)`
  from this same file. Do not add exports to any other hook file.

**4 C4c. New file `src/components/ux/UxSwitchPanel.tsx`** (all wording is DRAFT until the owner approves it, human step 2).
Use Title Case for all new visible copy, including server errors displayed by the panel. Use "Member Access Activation Is Held Until The Security Release." Update matching assertions.
Remove literal calendar and clock examples from builder material; generate synthetic fixture values programmatically. The controller supplies operator-only incident instructions separately, preserving required audit field names.
```tsx
"use client";

import { useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useChangeUxSwitches, useUxSwitches } from "@/hooks/useUxArea";

const AREA = "ux.memberAccess" as const;

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Super Admin switch panel for Member Access. It has no control that turns the switch off. */
export function UxSwitchPanel({ chapterId }: { chapterId: string }) {
  const state = useUxSwitches(chapterId);
  const change = useChangeUxSwitches(chapterId);
  const [formOpen, setFormOpen] = useState(false);
  const [evidence, setEvidence] = useState("");
  const [ownerGo, setOwnerGo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One request id per form session: a retry after a failure repeats the same id, a new session gets a new one.
  const requestId = useRef<string | null>(null);

  const on = state.data?.values[AREA] === true;
  const last = state.data?.lastChange ?? null;
  const canConfirm = evidence.trim() !== "" && ownerGo && !change.isPending;

  const openForm = () => {
    requestId.current = crypto.randomUUID();
    setError(null);
    setFormOpen(true);
  };

  const confirm = async () => {
    setError(null);
    try {
      await change.mutateAsync({
        requestId: requestId.current ?? crypto.randomUUID(),
        changes: { [AREA]: true },
        evidenceRefs: [evidence.trim()],
      });
      setFormOpen(false);
      setEvidence("");
      setOwnerGo(false);
      requestId.current = null;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could Not Turn On Member Access");
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-3">
          <CardTitle>Member Access</CardTitle>
          {state.data && <Badge variant={on ? "default" : "secondary"}>{on ? "On" : "Off"}</Badge>}
        </div>
        <CardDescription>Controls How Members Open Their Own Profile Link For This Chapter.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {state.isLoading && <p className="text-muted-foreground">Loading...</p>}
        {state.isError && <p className="text-destructive">Could Not Load The Member Access Switch.</p>}

        {state.data && on && (
          <div className="space-y-2">
            <p>
              {last?.origin === "creation"
                ? "Turned On When The Chapter Was Created."
                : last
                  ? `Turned On By ${last.actorName ?? "A Super Admin"} On ${formatDay(last.at)}. Evidence: ${last.evidenceRefs.join(", ")}`
                  : "Turned On."}
            </p>
            <p className="text-sm text-muted-foreground">This Can&apos;t Be Turned Off Here. Use The Emergency Procedure.</p>
          </div>
        )}

        {state.data && !on && !formOpen && <Button onClick={openForm}>Turn On Member Access</Button>}

        {state.data && !on && formOpen && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (canConfirm) void confirm();
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="ux-evidence">Evidence Reference (Copy Report ID Or Note)</Label>
              <Input id="ux-evidence" value={evidence} maxLength={200} onChange={(event) => setEvidence(event.target.value)} />
            </div>
            <div className="flex items-start gap-2">
              <input
                id="ux-owner-go"
                type="checkbox"
                className="mt-1 h-4 w-4"
                checked={ownerGo}
                onChange={(event) => setOwnerGo(event.target.checked)}
              />
              <Label htmlFor="ux-owner-go">I Have The Owner&apos;s Go For This Chapter</Label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={!canConfirm}>
                Turn On
              </Button>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        <p aria-live="polite" role="status" className="text-sm text-destructive">
          {error}
        </p>
      </CardContent>
    </Card>
  );
}
```
- There is no control that turns the switch off. On staging the "Turn On" button always fails with the activation-hold sentence until
  the security release; that is the intended behaviour of this MR.

**4 C4d. `src/app/admin/chapters/[id]/page.tsx`** (quote the path). Add one import under the other `@/components/...` imports:
```tsx
import { UxSwitchPanel } from "@/components/ux/UxSwitchPanel";
```
and one block between the BNI Automation block and the Scoring Rules block (the admin layout already redirects every non-Super-Admin,
`src/app/admin/layout.tsx`):
```tsx
      {/* BNI Automation Section */}
      <div className="mt-6">
        <BniAutomationSection chapterId={id} userRole="SUPER_ADMIN" />
      </div>

      {/* Member Access switch */}
      <div className="mt-6">
        <UxSwitchPanel chapterId={id} />
      </div>

      {/* Scoring Rules Section */}
```
Change nothing else in that file (`git diff --stat` shows 1 file, 6 insertions: the import line, and the five lines of the block including its blank line).

### 4 C5. The writer inventory and its scanner (plan T29a, T29d)
Only one new source file. No existing file is edited in this checkpoint.

**4 C5a. New file `src/lib/ux/writer-inventory.ts`:**
```ts
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

export type ChapterSettingsWriterClass =
  | "switch-writer"
  | "merge-serializable"
  | "fresh-read-under-lock"
  | "create-only"
  | "no-settings-write";

export interface ChapterSettingsWriter {
  /** Path relative to the repository root, with forward slashes. */
  file: string;
  /** How many write sites the text scan finds in that file. */
  sites: number;
  class: ChapterSettingsWriterClass;
  /** Why this writer keeps (or cannot touch) a ux.* switch. */
  note: string;
}

/**
 * EVERY production code path that writes Chapter.settings (found by the text scan below at the base of SEC-2).
 * A new writer must be added here, with a class, in the same change, and must be proven in settings-writers.pg.test.ts
 * (or be create-only / a dev script). The scanner is a tripwire, not a parser: it cannot see a write made through a
 * renamed delegate, which is why a human reviewer also reads every new `settings` write.
 */
export const CHAPTER_SETTINGS_WRITERS: readonly ChapterSettingsWriter[] = [
  {
    file: "src/app/api/chapters/[chapterId]/route.ts",
    sites: 1,
    class: "fresh-read-under-lock",
    note: "PUT reads the chapter and writes it inside one transaction after the Chapter row lock (SEC-2 C3); settings are merged over the fresh row.",
  },
  {
    file: "src/app/api/chapters/[chapterId]/slide-definitions/layout/route.ts",
    sites: 1,
    class: "fresh-read-under-lock",
    note: "Layout save locks the Chapter row, re-reads settings, then spreads them before writing slideSections.",
  },
  {
    file: "src/app/api/chapters/[chapterId]/slide-sections/route.ts",
    sites: 4,
    class: "fresh-read-under-lock",
    note: "Add, rename, reorder and delete run in withLockedChapter: lock, fresh read, spread the current settings.",
  },
  {
    file: "src/app/api/chapters/[chapterId]/whatsapp-settings/route.ts",
    sites: 1,
    class: "no-settings-write",
    note: "Writes only the whatsapp* columns; the scan hit is the word settings in its log text.",
  },
  {
    file: "src/lib/chapter-profile-review-policy.ts",
    sites: 1,
    class: "fresh-read-under-lock",
    note: "Locks the row (FOR UPDATE), reads the raw settings, writes them back with only the review-policy key changed.",
  },
  {
    file: "src/lib/chapter-settings-merge.ts",
    sites: 1,
    class: "merge-serializable",
    note: "Reads and merges inside a Serializable transaction and retries a serialization failure; refuses ux.* keys (SEC-2 C3).",
  },
  {
    file: "src/lib/roles/chapter-provisioning.ts",
    sites: 1,
    class: "create-only",
    note: "Creates a new chapter row; it can only start a chapter without a switch (the new-chapter hook adds it, held in SEC-2).",
  },
  {
    file: "src/lib/ux/switches.ts",
    sites: 1,
    class: "switch-writer",
    note: "The one audited writer of ux.* keys; locks the row, re-reads, merges, audits.",
  },
];

const WRITE_CALL = /chapter\.(?:update|updateMany|upsert|create|createMany)\(|UPDATE\s+"Chapter"|INSERT\s+INTO\s+"Chapter"/g;
const LOOKAHEAD_LINES = 15;
const SOURCE_FILE = /\.(?:ts|tsx|js|cjs|mjs)$/;
const NOT_PRODUCTION = /(?:^|\/)(?:__tests__|node_modules|\.next)\/|\.(?:test|spec)\.[cm]?[jt]sx?$|\.d\.ts$/;
const ROOTS = ["src", "scripts", "worker"];

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stats = statSync(full);
    if (stats.isDirectory()) {
      if (name !== "node_modules" && name !== ".next") yield* walk(full);
    } else if (SOURCE_FILE.test(name)) {
      yield full;
    }
  }
}

/** Counts, per production file, the Chapter write calls that mention `settings` within the next 15 lines. */
export function scanForChapterSettingsWriters(rootDir: string): Array<{ file: string; sites: number }> {
  const found: Array<{ file: string; sites: number }> = [];
  for (const top of ROOTS) {
    const start = join(rootDir, top);
    try {
      if (!statSync(start).isDirectory()) continue;
    } catch {
      continue;
    }
    for (const full of walk(start)) {
      const file = relative(rootDir, full).split(sep).join("/");
      if (NOT_PRODUCTION.test(file)) continue;
      const lines = readFileSync(full, "utf8").split(/\r?\n/);
      let sites = 0;
      lines.forEach((line, index) => {
        WRITE_CALL.lastIndex = 0;
        if (!WRITE_CALL.test(line)) return;
        const window = lines.slice(index, index + 1 + LOOKAHEAD_LINES).join("\n");
        if (/\bsettings\b/.test(window)) sites += 1;
      });
      if (sites > 0) found.push({ file, sites });
    }
  }
  return found.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}
```
- We ran this scanner with `node` over a copy of `src`, `scripts` and `worker` at `b50071e3` and got exactly 7 files / 10 write sites; with
  this MR's new `switches.ts` added that is the 8 files / 11 sites listed above. The edits of C3 do not change a count (the `update` call
  keeps its `settings` mention within 15 lines). The test below checks this on your tree; if it reports a different count, do not edit the
  list to match: report it as BLOCKED with the scan output.
- `whatsapp-settings/route.ts` is listed as `no-settings-write`: it writes only the `whatsapp*` columns; the scan sees the word "settings" in its
  log message. It is a known false positive, listed so that the scan equals the list.
- Scripts (plan T29d): `scripts/set-seat-scenario.cjs` updates only seat columns and `scripts/generate-migration-master-layouts.ts` only the layout
  columns; neither writes `settings`, and the scan confirms it (neither appears). So no header comment is added to either file, and `scripts/voucher-selection-fixture.cjs`
  gets its comment in C6 (it creates chapters; it is a creation-path question, not a settings-writer one).

### 4 C6. New-chapter hook (held), creation-path guard, emergency runbook (plan N3b, N3d, N4a)

**4 C6a. New file `src/lib/ux/new-chapter.ts`:**
```ts
import type { Tx } from "./contracts";
import { writeSwitchesLocked, type SwitchReceipt } from "./switches";

/**
 * Called by chapter provisioning on the FRESH path only, inside the creation transaction, right after the creation
 * receipt is written. It asks the one switch writer (creation origin) to turn Member Access on and links the audit row to
 * the receipt. While the activation hold is in force the writer keeps the switch off and writes nothing; it never throws
 * for the hold, so a signup cannot fail because of it. Replays never reach this function.
 */
export function applyNewChapterMemberAccess(
  tx: Tx,
  input: { chapterId: string; creationReceiptId: string; requestId: string },
): Promise<SwitchReceipt> {
  return writeSwitchesLocked(tx, {
    chapterId: input.chapterId,
    changes: { "ux.memberAccess": true },
    actor: { kind: "system", id: "chapter-provisioning" },
    requestId: input.requestId,
    evidenceRefs: [input.creationReceiptId],
    origin: "creation",
  });
}
```

**4 C6b. `src/lib/roles/chapter-provisioning.ts`** (quote nothing; plain path). Three edits: sanitize the creation settings, import the hook, and call it.
The replay exit (`decision.state === "REPLAY"`) and the sanitized result stay untouched.

Edit 1, the creation settings. At base, `createFreshChapter` stores `command.input.settings` as it is, and nothing between the caller and the
database parses it again, so a forged command (one built by hand, not through `parseChapterProvisioningCommand`) that carries `"ux.memberAccess": true`
would create an enabled chapter and bypass the hold. In `createFreshChapter`, replace the line
```ts
      settings: command.input.settings as Prisma.InputJsonValue,
```
with
```ts
      settings: Object.fromEntries(
        Object.entries(command.input.settings).filter(([key]) => !key.startsWith("ux.")),
      ) as Prisma.InputJsonValue,
```
Every ordinary key is kept; every `ux.` key is dropped, whatever its value. A held creation therefore keeps its ordinary settings, creates no `ux.*` key and
writes no switch audit row (the tests in §5 C6c and C6d pin this, for both authority kinds, with `true` and with `false`).

Edit 2, add the import below the `./role-default-versions` import:
```ts
// add below: import { copyActiveRoleDefaults } from "./role-default-versions";
import { applyNewChapterMemberAccess } from "@/lib/ux/new-chapter";
```
Edit 3, in `provisionInTransaction`, between the end of the `tx.chapterProvisioningReceipt.create({ ... select: { id: true }, });` statement and
`await tx.chapterProvisioningNotification.create({`:
```ts
    select: { id: true },
  });
  // Fresh path only (the replay exit above never reaches this line). Born-on Member Access, linked to this receipt.
  // While the activation hold is in force the writer keeps the switch off and writes nothing; it never fails a signup.
  await applyNewChapterMemberAccess(tx, {
    chapterId: chapter.id,
    creationReceiptId: receipt.id,
    requestId: request.creationRequestId,
  });
  await tx.chapterProvisioningNotification.create({
```
(We applied exactly these three edits to a copy of the base file and ran the source-text checks of `creation-paths.test.ts` (one call, the import, the order, the creator count) and the writer-inventory scan on it with `node`: they passed. The filter keeps `UX.x` and a nested `ux` object, and drops `ux.memberAccess` and `ux.`.)

**4 C6c. `scripts/voucher-selection-fixture.cjs`: comments only.** Put this exact line, with the same 4-space indent, directly above BOTH
`await prisma.chapter.upsert({` lines (there are two, near lines 209 and 214; a search for `prisma.chapter.upsert(` finds both):
```js
    // Test fixture only. Not a production creator: chapters made here do not get member access. See SEC2-N3.
```
No code in the file changes.

**4 C6d. New file `docs/runbooks/member-access-emergency.md`** (the runbook MA-EMERGENCY-OFF). It must contain exactly ONE fenced block whose language is `sql`
(the other code blocks use the language `text`), because the PostgreSQL test below extracts and runs that block. We ran this exact SQL on a throwaway
PostgreSQL 15 container against a minimal copy of the three tables (happy path, second run, stale hash, unknown operator, and for each of the seven authorization
and incident markers: blank, left unfilled, half filled): it changed only `ux.memberAccess`, wrote one audit row, and returned nothing in every refusal case. The test
`unresolved_authorization_markers_change_nothing` in §5 C6e pins the unfilled-marker guard (the `NOT EXISTS` block). The pack
shows the file inside a four-backtick fence; create the file with the content between the fences:
````markdown
# Runbook MA-EMERGENCY-OFF: turn Member Access off for one chapter

Use this only when Member Access (`ux.memberAccess`) is causing harm for a chapter and must be switched off at once.
It is the ONLY way to turn the switch off: the Super Admin screen and the API can turn it on, never off.

## Who may run it
- The owner, or a named human operator that the owner has authorized for this one chapter in writing.
- **Agents (AI assistants, automation, CI jobs) never run this procedure.** They may help prepare the text, a person runs it.

## Before you start (all five must be true)
1. A written owner authorization for THIS chapter exists. Write down its reference (message link or ticket id): `OWNER_AUTHORIZATION_REF`.
2. You have an incident id: `INCIDENT_ID`.
3. You know the chapter id: `CHAPTER_ID` (a UUID from the Chapters list or `SELECT "id", "slug" FROM "Chapter" WHERE "slug" = '...'`).
4. You know the release SHA that is running now: `OBSERVED_RELEASE_SHA`.
5. You know your own user id in the app (`SELECT "id" FROM "User" WHERE "email" = '...'`): `OPERATOR_USER_ID`.

## Exposure acknowledgement
Turning the switch off makes every profile route of this chapter go back to the old access behaviour (the old chapter link and PIN
and the old email code). Say so to the owner before you run the statement, and write down the answer in the incident.

## Step 1: read the expected settings hash
This proves nobody changed the chapter settings between your check and your change. Run:
```text
SELECT md5("settings"::text) AS expected_settings_hash, "settings" -> 'ux.memberAccess' AS member_access
FROM "Chapter" WHERE "id" = '<chapter id>';
```
`member_access` must be `true`. Copy `expected_settings_hash` into `EXPECTED_SETTINGS_HASH`. If you wait and the settings change,
the hash no longer matches and the statement does nothing; read the hash again.

## Step 2: fill in the markers and run the statement
Replace every `<<MARKER>>` below with its value, typed WITHOUT single quotes (if a value really contains one, double it: `''`).
`AUTHORIZED_BY` is the name of the person who authorized this; `AUTHORIZED_AT` is the moment the authorization was given, copied exactly as the
authorization message shows it; `REASON` is one plain sentence; `RESTORE_BY` is the restore-by point that the incident record names, copied exactly as the
record states it (never invented). A marker that is left unfilled stops the statement: it changes nothing and prints `INSERT 0 0`.
Run it as ONE statement in `psql` (it is atomic by itself). Do not run it against any database you are not meant to change.
```sql
WITH target AS (
  SELECT "id", "settings" FROM "Chapter" WHERE "id" = '<<CHAPTER_ID>>' FOR NO KEY UPDATE
),
flipped AS (
  UPDATE "Chapter" AS c
  SET "settings" = jsonb_set(c."settings", '{ux.memberAccess}', 'false'::jsonb, false)
  FROM target AS t
  WHERE c."id" = t."id"
    AND md5(t."settings"::text) = '<<EXPECTED_SETTINGS_HASH>>'
    AND (t."settings" -> 'ux.memberAccess') = 'true'::jsonb
    AND btrim('<<OWNER_AUTHORIZATION_REF>>') <> ''
    AND btrim('<<AUTHORIZED_BY>>') <> ''
    AND btrim('<<AUTHORIZED_AT>>') <> ''
    AND btrim('<<INCIDENT_ID>>') <> ''
    AND btrim('<<REASON>>') <> ''
    AND btrim('<<OBSERVED_RELEASE_SHA>>') <> ''
    AND btrim('<<RESTORE_BY>>') <> ''
    AND NOT EXISTS (
      SELECT 1 FROM unnest(ARRAY[
        '<<OWNER_AUTHORIZATION_REF>>', '<<AUTHORIZED_BY>>', '<<AUTHORIZED_AT>>',
        '<<INCIDENT_ID>>', '<<REASON>>', '<<OBSERVED_RELEASE_SHA>>', '<<RESTORE_BY>>'
      ]) AS marker(value)
      WHERE marker.value LIKE '%<<%' OR marker.value LIKE '%>>%'
    )
    AND EXISTS (SELECT 1 FROM "User" AS u WHERE u."id" = '<<OPERATOR_USER_ID>>')
  RETURNING c."id" AS chapter_id
)
INSERT INTO "AuditLog" ("id", "actorUserId", "actorEmail", "actorRole", "chapterId", "entityType", "entityId", "action", "details")
SELECT
  gen_random_uuid()::text,
  '<<OPERATOR_USER_ID>>',
  (SELECT u."email" FROM "User" AS u WHERE u."id" = '<<OPERATOR_USER_ID>>'),
  (SELECT u."role"::text FROM "User" AS u WHERE u."id" = '<<OPERATOR_USER_ID>>'),
  f.chapter_id,
  'SETTINGS',
  f.chapter_id,
  'MEMBER_ACCESS_EMERGENCY_OFF',
  jsonb_build_object(
    'incidentId', '<<INCIDENT_ID>>',
    'chapterId', f.chapter_id,
    'ownerAuthorizationRef', '<<OWNER_AUTHORIZATION_REF>>',
    'authorizedBy', '<<AUTHORIZED_BY>>',
    'authorizedAt', '<<AUTHORIZED_AT>>',
    'operatorUserId', '<<OPERATOR_USER_ID>>',
    'reason', '<<REASON>>',
    'observedReleaseSha', '<<OBSERVED_RELEASE_SHA>>',
    'expectedSettingsHash', '<<EXPECTED_SETTINGS_HASH>>',
    'before', true,
    'after', false,
    'restoreBy', '<<RESTORE_BY>>'
  )
FROM flipped AS f
RETURNING "id" AS audit_id;
```
- When it worked, `psql` prints ONE row (the audit id) followed by `INSERT 0 1`. **`INSERT 0 0` (no row) means nothing changed**: the hash
  was stale, the switch was not on, a marker was blank or left unfilled, or the operator id does not exist. Fix the cause and run it again; do not edit the
  statement itself.
- The `NOT EXISTS` block with the two `LIKE` lines is a guard: it refuses the statement while any authorization or incident marker still reads `<<...>>`
  (an unfilled marker is not blank, so the blank checks alone would let it through). Leave those lines exactly as they are.
- Only the `ux.memberAccess` key changes. No other key of the chapter settings is touched.

## Step 3: read it back
```text
SELECT "settings" -> 'ux.memberAccess' AS member_access FROM "Chapter" WHERE "id" = '<chapter id>';
SELECT "createdAt", "actorUserId", "details" FROM "AuditLog"
WHERE "chapterId" = '<chapter id>' AND "action" = 'MEMBER_ACCESS_EMERGENCY_OFF' ORDER BY "createdAt" DESC LIMIT 1;
```
`member_access` must be `false` and the audit row must show your incident id. Then open one profile link of that chapter and check it behaves the old way.

## Step 4: tell the owner
Send the owner: the chapter, the incident id, the audit id from Step 2, the `createdAt` value shown by the Step 3 read-back, and the `RESTORE_BY` value.

## Step 5: turning it back on
Use the ordinary Super Admin screen (Admin, Chapters, the chapter, Member Access, Turn On) with an evidence reference
(the incident id). That writes its own audit row. Do not use SQL to turn it on.

## Closure receipt (paste into the incident when it is closed)
```
Incident: <INCIDENT_ID>        Chapter: <CHAPTER_ID>
Switched Off By: <your name>   Recorded At: <createdAt from Step 3>   Audit ID: <audit id>
Owner Authorization: <OWNER_AUTHORIZATION_REF> (<AUTHORIZED_BY>, <AUTHORIZED_AT>)
Turned Back On (Who, Evidence Reference), Or "Left Off, Reason": <...>
```
````
- A person runs the statement; an agent never does. Neither you nor the review agents run it anywhere except through the test in §5 C6 on the scratch database.
- The statement is ONE atomic statement: the audit insert reads the `UPDATE ... RETURNING` result, and every refusal condition (stale hash, switch not on, a blank
  or unfilled marker, unknown operator) is part of the `UPDATE`'s `WHERE`, because a data-modifying CTE runs even when the outer statement selects no rows.

## 5. The exact tests
Write each checkpoint's tests before its code (§4), run them, keep the red output (the card asks for it), then write the
code. Test names are exactly as given: the commands in §6 and the card select by them. Filters in `npm run test:unit --`
and `npx vitest run` are **substring** matches on the file path (not globs, and case-insensitive for bracket paths such as
`members/[id]/...`), so each command below names the whole path or a unique part of it.

### 5 C1. Tests for the owned PostgreSQL proof

**5 C1a. New file `src/lib/ux/__tests__/ux-postgres-helper.test.ts`** (node project; no database needed; 7 tests):
```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { requireUxTestDatabaseUrl } from "../../../../tests/helpers/ux-postgres";

const KEY = "UX_TEST_DATABASE_URL";
const SECRET = "S3cretPw-Zq9";
let saved: string | undefined;

beforeEach(() => {
  saved = process.env[KEY];
});
afterEach(() => {
  if (saved === undefined) delete process.env[KEY];
  else process.env[KEY] = saved;
});

function attempt(value: string | undefined): string {
  if (value === undefined) delete process.env[KEY];
  else process.env[KEY] = value;
  return requireUxTestDatabaseUrl();
}

function messageOf(value: string): string {
  try {
    attempt(value);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("the helper accepted a URL it must refuse");
}

describe("requireUxTestDatabaseUrl", () => {
  it("rejects_absent_variable", () => {
    expect(() => attempt(undefined)).toThrow(/is not set/);
    expect(() => attempt("")).toThrow(/is not set/);
    expect(() => attempt("   ")).toThrow(/is not set/);
  });

  it("rejects_non_allowlisted_host", () => {
    for (const host of ["db.example.com", "192.168.0.40", "localhost.evil.com", "localhost,prod", "10.0.0.5"]) {
      expect(() => attempt(`postgresql://u:p@${host}:5432/shop_ux_test`), host).toThrow(/host must be/);
    }
    // A query parameter can replace the host in Prisma/libpq connection strings.
    expect(() => attempt("postgresql://u:p@localhost:5432/shop_ux_test?host=prod.example.com")).toThrow(
      /must not override the host/,
    );
    expect(() => attempt("postgresql://u:p@localhost:5432/shop_ux_test?hostaddr=10.0.0.5")).toThrow(
      /must not override the host/,
    );
    // Two "@" characters are read differently by different drivers.
    expect(() => attempt("postgresql://u:p@evil.example@localhost:5432/shop_ux_test")).toThrow(/at most one @/);
  });

  it("rejects_database_name_without_ux_test_suffix", () => {
    for (const name of ["production", "bni", "ux_test_extra", "shop_ux_testing", ""]) {
      expect(() => attempt(`postgresql://u:p@localhost:5432/${name}`), name).toThrow(/must end with _ux_test/);
    }
    expect(() => attempt("postgresql://u:p@localhost:5432")).toThrow(/must end with _ux_test/);
    expect(() => attempt("postgresql://u:p@localhost:5432/shop_ux_test/")).toThrow(/must end with _ux_test/);
  });

  it("rejects_other_protocols", () => {
    expect(() => attempt("mysql://u:p@localhost:5432/shop_ux_test")).toThrow(/protocol/);
    expect(() => attempt("http://u:p@localhost:5432/shop_ux_test")).toThrow(/protocol/);
    expect(() => attempt("not a url")).toThrow(/not a valid URL/);
  });

  it("accepts_ci_service_url", () => {
    const url = "postgresql://ux_test:ux_test_ci_only@postgres:5432/kronos_ux_test";
    expect(attempt(url)).toBe(url);
  });

  it("accepts_loopback_forms", () => {
    const urls = [
      "postgresql://u:p@localhost:5432/a_ux_test",
      "postgres://u:p@127.0.0.1:55441/a_ux_test",
      "postgresql://u:p@[::1]:5432/a_ux_test",
      "postgresql://u:p@LOCALHOST:5432/a_ux_test?schema=public",
    ];
    for (const url of urls) expect(attempt(url)).toBe(url);
  });

  it("error_never_contains_the_password", () => {
    const refused = [
      `postgresql://u:${SECRET}@db.example.com:5432/shop_ux_test`,
      `postgresql://u:${SECRET}@localhost:5432/production`,
      `mysql://u:${SECRET}@localhost:5432/shop_ux_test`,
      `postgresql://u:${SECRET}@localhost:5432/shop_ux_test?host=db.example.com`,
      `postgresql://u:${SECRET}@evil.example@localhost:5432/shop_ux_test`,
      `not a url ${SECRET}`,
    ];
    refused.forEach((value, index) => {
      const message = messageOf(value);
      // Label by index: a failure message must not print the secret either.
      expect(message.includes(SECRET), `case ${index} leaks the password`).toBe(false);
      expect(message.includes("db.example.com"), `case ${index} leaks the host`).toBe(false);
      expect(message.includes("evil.example"), `case ${index} leaks the host`).toBe(false);
    });
  });
});
```
Command (this file only): `npm run test:unit -- src/lib/ux/__tests__/ux-postgres-helper.test.ts`.
- **Red** (helper not written yet): the file fails to load (`Failed to resolve import "../../../../tests/helpers/ux-postgres"`), `Test Files 1 failed (1)`, 0 tests run.
- **Green:** `Tests 7 passed (7)`.

**5 C1b. New file `src/lib/ux/__tests__/assert-ux-pg-ran.test.ts`** (node project; 10 tests; it runs the real script in a child process on fixture JSON files, so it needs no database):
```ts
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../../../../scripts/ci/assert-ux-pg-ran.mjs", import.meta.url));
const SMOKE = "ux_database_is_migrated_and_owned";
const dir = mkdtempSync(join(tmpdir(), "ux-pg-guard-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Assertion = { title: string; fullName: string; status: string };
const entry = (title: string, status = "passed"): Assertion => ({ title, fullName: `ux owned postgres ${title}`, status });

function report(over: Record<string, unknown> = {}, assertions: Assertion[] = [entry(SMOKE), entry("other")]) {
  return {
    numTotalTests: assertions.length,
    numPendingTests: 0,
    numFailedTests: 0,
    numTodoTests: 0,
    numFailedTestSuites: 0,
    testResults: [{ name: "x.pg.test.ts", status: "passed", assertionResults: assertions }],
    ...over,
  };
}

let counter = 0;
function run(content: unknown, rawText?: string) {
  const file = join(dir, `report-${++counter}.json`);
  writeFileSync(file, rawText ?? JSON.stringify(content));
  const result = spawnSync(process.execPath, [SCRIPT, file], { encoding: "utf8" });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

describe("assert-ux-pg-ran", () => {
  it("accepts_a_run_that_really_ran", () => {
    const result = run(report());
    expect(result.status).toBe(0);
    expect(result.out).toMatch(/assert-ux-pg-ran: OK/);
  });

  it("accepts_the_smoke_test_found_by_full_name_only", () => {
    const only = [{ title: "", fullName: `ux owned postgres ${SMOKE}`, status: "passed" }];
    expect(run(report({}, only as unknown as Assertion[])).status).toBe(0);
  });

  it("rejects_a_run_with_skipped_tests", () => {
    const skipped = [entry(SMOKE), entry("other", "skipped")];
    const byCount = run(report({ numPendingTests: 1 }, skipped));
    expect(byCount.status).toBe(1);
    expect(byCount.out).toMatch(/assert-ux-pg-ran: FAILED: numPendingTests must be 0/);
    // Even when the counters say nothing, a skipped assertion alone must fail the run.
    const byStatus = run(report({}, skipped));
    expect(byStatus.status).toBe(1);
    expect(byStatus.out).toMatch(/assert-ux-pg-ran: FAILED: 1 test\(s\) did not pass/);
  });

  it("rejects_an_empty_run", () => {
    const result = run({ numTotalTests: 0, numPendingTests: 0, numFailedTests: 0, testResults: [] });
    expect(result.status).toBe(1);
    expect(result.out).toMatch(/assert-ux-pg-ran: FAILED: numTotalTests must be at least 1/);
  });

  it("rejects_a_failed_test", () => {
    const result = run(report({ numFailedTests: 1 }));
    expect(result.status).toBe(1);
    expect(result.out).toMatch(/assert-ux-pg-ran: FAILED: numFailedTests must be 0/);
  });

  it("rejects_a_failed_test_file", () => {
    const result = run(
      report({ numFailedTestSuites: 1, testResults: [{ name: "broken.pg.test.ts", status: "failed", assertionResults: [] }] }),
    );
    expect(result.status).toBe(1);
    expect(result.out).toMatch(/assert-ux-pg-ran: FAILED: numFailedTestSuites must be 0/);
  });

  it("rejects_a_run_without_the_smoke_test", () => {
    const result = run(report({}, [entry("other"), entry("another")]));
    expect(result.status).toBe(1);
    expect(result.out).toMatch(/assert-ux-pg-ran: FAILED: the smoke test .* is not in the report/);
  });

  it("rejects_a_lookalike_smoke_test_name", () => {
    const result = run(report({}, [entry(`not_${SMOKE}`)]));
    expect(result.status).toBe(1);
    expect(result.out).toMatch(/assert-ux-pg-ran: FAILED: the smoke test .* is not in the report/);
  });

  it("rejects_a_file_that_is_not_json", () => {
    const result = run(null, "{ not json");
    expect(result.status).toBe(1);
    expect(result.out).toMatch(/assert-ux-pg-ran: FAILED: cannot read/);
  });

  it("rejects_a_missing_file_or_argument", () => {
    const missing = spawnSync(process.execPath, [SCRIPT, join(dir, "does-not-exist.json")], { encoding: "utf8" });
    expect(missing.status).toBe(1);
    expect(missing.stderr).toMatch(/assert-ux-pg-ran: FAILED: cannot read/);
    const noArgument = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
    expect(noArgument.status).toBe(1);
    expect(noArgument.stderr).toMatch(/assert-ux-pg-ran: FAILED: usage/);
  });
});
```
Command: `npm run test:unit -- src/lib/ux/__tests__/assert-ux-pg-ran.test.ts`.
- **Red** (script not written yet): all 10 fail (Node reports `Cannot find module` and exits 1, but no test passes because
  every test also asserts the script's own `assert-ux-pg-ran:` text). `Tests 10 failed (10)`.
- **Green:** `Tests 10 passed (10)`.

**5 C1c. New file `src/lib/ux/__tests__/ux-postgres-smoke.pg.test.ts`** (db project; needs the scratch database; 1 test):
```ts
// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { requireUxTestDatabaseUrl } from "../../../../tests/helpers/ux-postgres";

// Skips only when no owned database is configured (so `npm run test:db` still works for people without one).
// A skip proves nothing: the CI job and the card both require a run that is NOT skipped.
const suite = process.env.UX_TEST_DATABASE_URL ? describe : describe.skip;

suite("ux owned postgres", () => {
  it("ux_database_is_migrated_and_owned", async () => {
    const url = requireUxTestDatabaseUrl();
    const db = new PrismaClient({ datasources: { db: { url } } });
    try {
      const [{ name }] = await db.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
      expect(name.endsWith("_ux_test")).toBe(true);

      const chapter = await db.chapter.create({ data: { name: "UX Smoke Chapter", slug: `ux-smoke-${randomUUID()}` } });
      try {
        const read = await db.chapter.findUniqueOrThrow({ where: { id: chapter.id }, select: { settings: true } });
        expect(read.settings).toEqual({});
      } finally {
        await db.chapter.delete({ where: { id: chapter.id } });
      }
      expect(await db.chapter.findUnique({ where: { id: chapter.id } })).toBeNull();
    } finally {
      await db.$disconnect();
    }
  });
});
```
(The test name keeps the plan's word "migrated" because the guard script and later packs look for this exact name; the
scratch and CI databases are built with `prisma db push`, see Plan gaps item 3.)

Command (local, with the scratch database from §6a up and `UX_TEST_DATABASE_URL` set on the same line):
`UX_TEST_DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:55441/sec2_ux_test npx vitest run --project db src/lib/ux/__tests__/ux-postgres-smoke.pg.test.ts`
- **Red** (helper not written yet): the file fails to load, `Test Files 1 failed (1)`.
- **Green:** `Tests 1 passed (1)`, 0 skipped. **Run the same command once WITHOUT `UX_TEST_DATABASE_URL`**: it must report
  the test as skipped. Paste both; that pair shows why the guard script exists.

### 5 C2. Tests for contracts, registry, hold and writer

Three node-project files (no database), then the shared PostgreSQL fixture, then two PostgreSQL files.

**5 C2a. New file `src/lib/ux/__tests__/contracts.test.ts`** (1 test):
```ts
import { describe, expect, it } from "vitest";
import { assertRevision } from "../contracts";

describe("contracts", () => {
  it("revision_is_a_nonnegative_safe_integer", () => {
    for (const good of [0, 5, 1_000_000, Number.MAX_SAFE_INTEGER]) {
      expect(() => assertRevision(good), String(good)).not.toThrow();
    }
    for (const bad of [-1, 1.5, Number.NaN, 2 ** 53, "3", null, undefined, Number.POSITIVE_INFINITY, {}]) {
      expect(() => assertRevision(bad), String(bad)).toThrow(RangeError);
    }
  });
});
```

**5 C2b. New file `src/lib/ux/__tests__/registry.test.ts`** (5 tests):
```ts
import { describe, expect, it, vi } from "vitest";

// The shipped hold makes Member Access read as off (proved in activation-hold.test.ts). This file tests the reader
// itself, so it lifts the hold with an empty set.
const hold = vi.hoisted(() => ({ areas: new Set<string>() }));
vi.mock("../activation-hold", () => ({
  ACTIVATION_HELD_AREAS: hold.areas,
  isActivationHeld: (area: string) => hold.areas.has(area),
}));

import {
  BUILT_AREAS,
  MONOTONIC_AREAS,
  PREREQUISITES,
  UX_AREAS,
  hasReservedSwitchKey,
  isUxAreaOn,
  readUxSnapshot,
} from "../registry";

const EXPECTED_KEYS = [
  "ux.navigation", "ux.oneDeckOrder", "ux.weeklyHome",
  "ux.liveLayouts", "ux.layoutsScreen", "ux.themes",
  "ux.slideManager", "ux.assignments", "ux.seating",
  "ux.profileReview", "ux.memberAccess", "ux.profileForm",
  "ux.memberLifecycle", "ux.import", "ux.onboarding", "ux.billing",
];

describe("registry", () => {
  it("registry_matches_C05_and_defaults_off", () => {
    expect([...UX_AREAS]).toEqual(EXPECTED_KEYS);
    expect(new Set(UX_AREAS).size).toBe(16);
    for (const area of UX_AREAS) expect(isUxAreaOn({ settings: {} }, area), area).toBe(false);
    expect(readUxSnapshot({ id: "c1", settings: {} })).toEqual({
      chapterId: "c1",
      values: Object.fromEntries(EXPECTED_KEYS.map((key) => [key, false])),
    });
    expect(PREREQUISITES).toEqual({});
  });

  it("unknown_or_malformed_value_is_off", () => {
    for (const settings of [null, undefined, [], ["ux.memberAccess"], "true", 1, true]) {
      expect(isUxAreaOn({ settings }, "ux.memberAccess"), JSON.stringify(settings)).toBe(false);
    }
    for (const value of ["true", 1, "yes", null, {}, [], 0, false]) {
      expect(isUxAreaOn({ settings: { "ux.memberAccess": value } }, "ux.memberAccess"), JSON.stringify(value)).toBe(false);
    }
    expect(isUxAreaOn({ settings: { "ux.memberAccess": true } }, "ux.memberAccess")).toBe(true);
    // A differently cased key, a nested object and an inherited property are not the switch.
    expect(isUxAreaOn({ settings: { "UX.memberAccess": true } }, "ux.memberAccess")).toBe(false);
    expect(isUxAreaOn({ settings: { ux: { memberAccess: true } } }, "ux.memberAccess")).toBe(false);
    expect(isUxAreaOn({ settings: Object.create({ "ux.memberAccess": true }) }, "ux.memberAccess")).toBe(false);
  });

  it("unbuilt_area_true_is_off", () => {
    const settings = Object.fromEntries(EXPECTED_KEYS.map((key) => [key, true]));
    for (const area of UX_AREAS) {
      expect(isUxAreaOn({ settings }, area), area).toBe(area === "ux.memberAccess");
    }
    const snapshot = readUxSnapshot({ id: "c1", settings });
    expect(Object.keys(snapshot.values)).toHaveLength(16);
    expect(snapshot.values["ux.memberAccess"]).toBe(true);
    expect(Object.values(snapshot.values).filter(Boolean)).toHaveLength(1);
  });

  it("only_member_access_is_built", () => {
    expect([...BUILT_AREAS]).toEqual(["ux.memberAccess"]);
    expect([...MONOTONIC_AREAS]).toEqual(["ux.memberAccess"]);
  });

  it("reserved_key_check_handles_hostile_keys", () => {
    const reserved: unknown[] = [{ "ux.": 1 }, { "ux.anything": 1 }, { "ux.memberAccess": false }, { a: 1, "ux.memberAccess": true }];
    for (const value of reserved) expect(hasReservedSwitchKey(value), JSON.stringify(value)).toBe(true);
    // Case-sensitive on purpose, prefix only, own keys only, plain objects only.
    const allowed: unknown[] = [
      { "UX.memberAccess": 1 }, { ux: { memberAccess: true } }, { ux: 1 }, { " ux.x": 1 }, { xux: 1 },
      { settingsTabVisibility: { "ux.memberAccess": true } }, {}, null, undefined, [], ["ux.x"], "ux.x", 5,
    ];
    for (const value of allowed) expect(hasReservedSwitchKey(value), JSON.stringify(value)).toBe(false);
  });
});
```

**5 C2c. New file `src/lib/ux/__tests__/activation-hold.test.ts`** (3 tests; the tripwire):
```ts
import { describe, expect, it } from "vitest";
import { ACTIVATION_HELD_AREAS, isActivationHeld } from "../activation-hold";
import { UX_AREAS, isUxAreaOn, readUxSnapshot } from "../registry";

describe("activation hold (tripwire)", () => {
  // SEC-R lifts the hold: it empties ACTIVATION_HELD_AREAS in src/lib/ux/activation-hold.ts and, in the same commit,
  // rewrites THIS file and the two hold PostgreSQL files (activation-hold.pg.test.ts, activation-hold-creation.pg.test.ts).
  // Nobody else edits any of them.
  it("activation_hold_is_in_force", () => {
    expect([...ACTIVATION_HELD_AREAS]).toEqual(["ux.memberAccess"]);
  });

  it("is_activation_held_reads_the_set", () => {
    for (const area of UX_AREAS) expect(isActivationHeld(area), area).toBe(area === "ux.memberAccess");
  });

  it("the_hold_makes_the_area_read_as_off", () => {
    // A true stored outside the writer (by hand, from a restored dump) must not read as on while the hold is in force.
    const chapter = { id: "c1", settings: { "ux.memberAccess": true } };
    expect(isUxAreaOn(chapter, "ux.memberAccess")).toBe(false);
    expect(readUxSnapshot(chapter).values["ux.memberAccess"]).toBe(false);
  });
});
```

Command for the three node files:
`npm run test:unit -- src/lib/ux/__tests__/contracts.test.ts src/lib/ux/__tests__/registry.test.ts src/lib/ux/__tests__/activation-hold.test.ts`
- **Red** (code not written yet): `Test Files 3 failed (3)` (each fails to load its module), 0 tests run.
- **Green:** `Test Files 3 passed (3)`, `Tests 9 passed (9)`.

**5 C2d. New file `src/lib/ux/__tests__/pg-fixture.ts`** (shared helpers for every PostgreSQL file of this pack; it is not
a test file, so Vitest does not collect it. Later checkpoints import it and never edit it):
```ts
// Shared helpers for the ux PostgreSQL tests (SEC-2). Not a test file: Vitest only collects *.test.ts.
// Every database connection made here goes through requireUxTestDatabaseUrl(), so a test can only ever touch an
// owned *_ux_test database on a loopback host or the CI service host.
import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { requireUxTestDatabaseUrl } from "../../../../tests/helpers/ux-postgres";

/** True when an owned test database is configured. The PG suites skip otherwise, and a skip proves nothing. */
export const hasUxTestDatabase = Boolean(process.env.UX_TEST_DATABASE_URL);

let client: PrismaClient | null = null;

/** The one PrismaClient of a test file. */
export function uxDb(): PrismaClient {
  if (!client) client = new PrismaClient({ datasources: { db: { url: requireUxTestDatabaseUrl() } } });
  return client;
}

/** A second, separate client used only to watch pg_stat_activity. Disconnect it in afterAll. */
export function monitorClient(): PrismaClient {
  return new PrismaClient({ datasources: { db: { url: requireUxTestDatabaseUrl() } } });
}

/** Value for `vi.mock("@/lib/prisma", ...)`: libraries and routes under test then use the owned database too. */
export function prismaModuleMock() {
  const db = hasUxTestDatabase ? uxDb() : (null as unknown as PrismaClient);
  return { prisma: db, default: db };
}

export async function createChapter(settings: Prisma.InputJsonValue = {}): Promise<string> {
  const chapter = await uxDb().chapter.create({
    data: { name: "UX Fixture Chapter", slug: `ux-${randomUUID()}`, settings },
  });
  return chapter.id;
}

export async function createUser(role: "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER", chapterId?: string): Promise<string> {
  const user = await uxDb().user.create({
    data: {
      email: `${randomUUID()}@fixture.invalid`,
      passwordHash: "unused-fixture",
      firstName: "Fixture",
      lastName: "Operator",
      role,
      chapterId: chapterId ?? null,
    },
  });
  return user.id;
}

export async function readSettings(chapterId: string): Promise<Record<string, unknown>> {
  const row = await uxDb().chapter.findUniqueOrThrow({ where: { id: chapterId }, select: { settings: true } });
  return row.settings as Record<string, unknown>;
}

export function switchAuditRows(chapterId: string) {
  return uxDb().auditLog.findMany({ where: { chapterId, action: "UX_SWITCH_CHANGED" }, orderBy: { id: "asc" } });
}

export function lockChapter(tx: Prisma.TransactionClient, chapterId: string) {
  return tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR NO KEY UPDATE`);
}

/** Wraps a transaction so that every audit insert fails. Everything else is passed through. */
export function withFailingAudit(tx: Prisma.TransactionClient): Prisma.TransactionClient {
  return new Proxy(tx, {
    get(target, property) {
      if (property === "auditLog") {
        return {
          findMany: (...args: Parameters<typeof target.auditLog.findMany>) => target.auditLog.findMany(...args),
          create: async () => {
            throw new Error("audit write failed");
          },
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as Prisma.TransactionClient;
}

export function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/**
 * Opens a real interactive transaction, runs `before`, then PAUSES until `release()` is called, then runs `after`
 * and commits. `ready` resolves once the transaction is paused (or rejects if `before` failed); `pid()` is its
 * PostgreSQL backend id, for waitUntilBlocked. No fixed sleeps and no hooks in production code.
 */
export function holdTransaction<T = void>(
  db: PrismaClient,
  steps: {
    before: (tx: Prisma.TransactionClient) => Promise<void>;
    after?: (tx: Prisma.TransactionClient) => Promise<T>;
    isolationLevel?: Prisma.TransactionIsolationLevel;
  },
) {
  const held = signal();
  const release = signal();
  let backendPid = 0;
  const done = db.$transaction(
    async (tx) => {
      await steps.before(tx);
      const [backend] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
      backendPid = backend.pid;
      held.resolve();
      await release.promise;
      return (steps.after ? await steps.after(tx) : undefined) as T;
    },
    { timeout: 30000, maxWait: 10000, ...(steps.isolationLevel ? { isolationLevel: steps.isolationLevel } : {}) },
  );
  return {
    ready: Promise.race([held.promise, done.then(() => undefined)]),
    pid: () => backendPid,
    release: release.resolve,
    done,
  };
}

/** Polls PostgreSQL until some other backend is waiting for a lock held by `holderPid`. */
export async function waitUntilBlocked(monitor: PrismaClient, holderPid: number, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const [row] = await monitor.$queryRaw<Array<{ waiting: number }>>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity a
      WHERE ${holderPid}::int = ANY(pg_blocking_pids(a.pid)) AND a.wait_event_type = 'Lock'
    `;
    if (row.waiting > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("the second writer never blocked behind the first writer's lock");
}
```

**5 C2e. New file `src/lib/ux/__tests__/switches.pg.test.ts`** (db project; 12 tests; the hold is lifted by a mock of
`../activation-hold`, which is why this file can test turning the switch on at all):
```ts
// @vitest-environment node
import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// This file tests the writer with the activation hold LIFTED (an empty set). The shipped state, where the hold is
// in force, is proved by activation-hold.pg.test.ts, which does not mock anything.
const hold = vi.hoisted(() => ({ areas: new Set<string>() }));
vi.mock("../activation-hold", () => ({
  ACTIVATION_HELD_AREAS: hold.areas,
  isActivationHeld: (area: string) => hold.areas.has(area),
}));
vi.mock("@/lib/prisma", async () => {
  const { prismaModuleMock } = await import("./pg-fixture");
  return prismaModuleMock();
});

import { mergeChapterSettingsInTransaction, mergeChapterSettingsWithRetry } from "@/lib/chapter-settings-merge";
import {
  UxSwitchConflictError,
  UxSwitchInvalidError,
  UxSwitchNotFoundError,
  UxSwitchRefusedError,
  changeUxSwitches,
  type SwitchCommand,
} from "../switches";
import {
  createChapter,
  createUser,
  hasUxTestDatabase,
  holdTransaction,
  lockChapter,
  monitorClient,
  readSettings,
  switchAuditRows,
  uxDb,
  waitUntilBlocked,
  withFailingAudit,
} from "./pg-fixture";

const suite = hasUxTestDatabase ? describe : describe.skip;
const db = () => uxDb();
const run = <T>(work: (tx: Prisma.TransactionClient) => Promise<T>) => db().$transaction(work);

suite("ux switch writer (real PostgreSQL, hold lifted)", () => {
  let operatorId: string;
  let monitor: PrismaClient;

  const command = (chapterId: string, over: Partial<SwitchCommand> = {}): SwitchCommand => ({
    chapterId,
    requestId: randomUUID(),
    actorUserId: operatorId,
    changes: { "ux.memberAccess": true },
    evidenceRefs: ["report-1"],
    ...over,
  });
  const change = (cmd: SwitchCommand) => run((tx) => changeUxSwitches(tx, cmd));
  const expectNothingWritten = async (chapterId: string, settings: Record<string, unknown>) => {
    expect(await readSettings(chapterId)).toEqual(settings);
    expect(await switchAuditRows(chapterId)).toHaveLength(0);
  };

  beforeAll(async () => {
    expect(hold.areas.size, "the hold must be lifted in this file").toBe(0);
    operatorId = await createUser("SUPER_ADMIN");
    monitor = monitorClient();
  });
  afterAll(async () => {
    await monitor.$disconnect();
    await db().$disconnect();
  });

  it("switches_merge_without_lost_keys", async () => {
    const id = await createChapter({ keepMe: "yes", nested: { a: 1 } });
    const receipt = await change(command(id));
    expect(receipt.changed).toEqual([{ area: "ux.memberAccess", before: false, after: true }]);
    expect(await readSettings(id)).toEqual({ keepMe: "yes", nested: { a: 1 }, "ux.memberAccess": true });
    await mergeChapterSettingsWithRetry(id, { another: 2 });
    expect(await readSettings(id)).toEqual({ keepMe: "yes", nested: { a: 1 }, another: 2, "ux.memberAccess": true });
  });

  it("audit_failure_rolls_back_switch", async () => {
    const id = await createChapter({ keepMe: "yes" });
    await expect(run((tx) => changeUxSwitches(withFailingAudit(tx), command(id)))).rejects.toThrow("audit write failed");
    await expectNothingWritten(id, { keepMe: "yes" });
  });

  it("one_audit_row_per_changed_switch", async () => {
    const id = await createChapter({});
    const cmd = command(id, { changes: { "ux.memberAccess": true, "ux.navigation": true } });
    const receipt = await change(cmd);
    expect(receipt.changed).toHaveLength(1);
    expect(receipt.kept).toEqual([{ area: "ux.navigation", reason: "not built" }]);
    const rows = await switchAuditRows(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      chapterId: id,
      entityType: "SETTINGS",
      entityId: id,
      action: "UX_SWITCH_CHANGED",
      actorUserId: operatorId,
      actorRole: "SUPER_ADMIN",
    });
    expect(rows[0].actorEmail).toMatch(/@fixture\.invalid$/);
    expect(rows[0].details).toMatchObject({
      area: "ux.memberAccess",
      before: false,
      after: true,
      requestId: cmd.requestId,
      evidenceRefs: ["report-1"],
      origin: "operator",
    });
    expect((rows[0].details as { payloadHash: string }).payloadHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("switch_changes_only_requested_settings_keys", async () => {
    const before = { a: 1, settingsTabVisibility: { x: true }, "ux.navigation": true, "ux.billing": "stray" };
    const id = await createChapter(before);
    await change(command(id));
    expect(await readSettings(id)).toEqual({ ...before, "ux.memberAccess": true });
  });

  it("same_switch_request_returns_same_receipt", async () => {
    const id = await createChapter({});
    const cmd = command(id, { changes: { "ux.navigation": true, "ux.memberAccess": true } });
    const first = await change(cmd);
    // Someone turns the key off by hand (the emergency procedure does this). A replay must not turn it back on.
    await db().chapter.update({ where: { id }, data: { settings: { "ux.memberAccess": false } } });
    const second = await change({ ...cmd, changes: { "ux.memberAccess": true, "ux.navigation": true } });
    expect(second).toEqual(first);
    expect(await readSettings(id)).toEqual({ "ux.memberAccess": false });
    expect(await switchAuditRows(id)).toHaveLength(1);
  });

  it("same_request_different_payload_conflicts", async () => {
    const id = await createChapter({});
    const cmd = command(id);
    await change(cmd);
    await expect(change({ ...cmd, evidenceRefs: ["a-different-report"] })).rejects.toBeInstanceOf(UxSwitchConflictError);
    expect(await readSettings(id)).toEqual({ "ux.memberAccess": true });
    expect(await switchAuditRows(id)).toHaveLength(1);
  });

  it("member_access_cannot_be_turned_off_by_the_ordinary_writer", async () => {
    const on = await createChapter({ "ux.memberAccess": true });
    const refusedOn = await change(command(on, { changes: { "ux.memberAccess": false } })).catch((error) => error);
    expect(refusedOn).toBeInstanceOf(UxSwitchRefusedError);
    expect((refusedOn as UxSwitchRefusedError).code).toBe("FORWARD_ONLY");
    await expectNothingWritten(on, { "ux.memberAccess": true });
    // Even when it is already off, the request is refused (it is not a no-op).
    const off = await createChapter({});
    const refusedOff = await change(command(off, { changes: { "ux.memberAccess": false } })).catch((error) => error);
    expect((refusedOff as UxSwitchRefusedError).code).toBe("FORWARD_ONLY");
    await expectNothingWritten(off, {});
  });

  it("turning_on_requires_evidence", async () => {
    const id = await createChapter({});
    const refused: string[][] = [[], ["   "], ["x".repeat(201)], Array.from({ length: 11 }, (_, i) => `ref-${i}`)];
    for (const evidenceRefs of refused) {
      await expect(change(command(id, { evidenceRefs })), JSON.stringify(evidenceRefs.length)).rejects.toBeInstanceOf(
        UxSwitchInvalidError,
      );
    }
    await expectNothingWritten(id, {});
    // The boundaries are accepted: 10 references of 200 characters each.
    const ok = await change(command(id, { evidenceRefs: Array.from({ length: 10 }, () => "y".repeat(200)) }));
    expect(ok.changed).toHaveLength(1);
  });

  it("already_on_is_kept_without_an_audit_row", async () => {
    const id = await createChapter({ "ux.memberAccess": true });
    const receipt = await change(command(id));
    expect(receipt.changed).toEqual([]);
    expect(receipt.kept).toEqual([{ area: "ux.memberAccess", reason: "already on" }]);
    await expectNothingWritten(id, { "ux.memberAccess": true });
  });

  it("unknown_or_unbuilt_areas_are_never_written", async () => {
    const id = await createChapter({ keepMe: 1 });
    const receipt = await change(command(id, { changes: { "ux.navigation": true } }));
    expect(receipt).toMatchObject({ changed: [], kept: [{ area: "ux.navigation", reason: "not built" }] });
    const unknown = { "ux.bogus": true } as unknown as SwitchCommand["changes"];
    await expect(change(command(id, { changes: unknown }))).rejects.toBeInstanceOf(UxSwitchInvalidError);
    await expectNothingWritten(id, { keepMe: 1 });
  });

  it("missing_chapter_and_unknown_user_are_refused", async () => {
    await expect(change(command(randomUUID()))).rejects.toBeInstanceOf(UxSwitchNotFoundError);
    const id = await createChapter({});
    await expect(change(command(id, { actorUserId: randomUUID() }))).rejects.toBeInstanceOf(UxSwitchInvalidError);
    await expectNothingWritten(id, {});
  });

  it("concurrent_switch_and_settings_writes_keep_both_keys", async () => {
    // Order 1: the switch writer holds the Chapter lock while a settings PATCH starts; neither key may be lost.
    const first = await createChapter({ base: 1 });
    const writer = holdTransaction(db(), {
      before: async (tx) => {
        await lockChapter(tx, first);
      },
      after: (tx) => changeUxSwitches(tx, command(first)),
    });
    await writer.ready;
    const patch = mergeChapterSettingsWithRetry(first, { patched: "yes" });
    await waitUntilBlocked(monitor, writer.pid());
    writer.release();
    await Promise.all([writer.done, patch]);
    expect(await readSettings(first)).toEqual({ base: 1, patched: "yes", "ux.memberAccess": true });

    // Order 2: a settings PATCH transaction is open (uncommitted) while the switch writer starts.
    const second = await createChapter({ base: 1 });
    const patcher = holdTransaction(db(), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      before: async (tx) => {
        await mergeChapterSettingsInTransaction(tx, second, { patched: "yes" });
      },
    });
    await patcher.ready;
    const write = change(command(second));
    await waitUntilBlocked(monitor, patcher.pid());
    patcher.release();
    await Promise.all([patcher.done, write]);
    expect(await readSettings(second)).toEqual({ base: 1, patched: "yes", "ux.memberAccess": true });
  });
});
```

**5 C2f. New file `src/lib/ux/__tests__/activation-hold.pg.test.ts`** (db project; 5 tests; nothing mocked, so it proves the
shipped state):
```ts
// @vitest-environment node
// The SHIPPED state of the activation hold: nothing in this file is mocked. The hold file is the real one, so these
// tests fail the moment someone empties ACTIVATION_HELD_AREAS (that is SEC-R's one production-file change, made
// together with the rewrite of the three hold test files).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ACTIVATION_HELD_AREAS } from "../activation-hold";
import { isUxAreaOn, readUxSnapshot } from "../registry";
import {
  ACTIVATION_HELD_REASON,
  UxSwitchRefusedError,
  changeUxSwitches,
  writeSwitchesLocked,
  type SwitchCommand,
} from "../switches";
import { createChapter, createUser, hasUxTestDatabase, readSettings, switchAuditRows, uxDb } from "./pg-fixture";

const suite = hasUxTestDatabase ? describe : describe.skip;
const db = () => uxDb();

suite("ux activation hold (real PostgreSQL, nothing mocked)", () => {
  let operatorId: string;

  const command = (chapterId: string, over: Partial<SwitchCommand> = {}): SwitchCommand => ({
    chapterId,
    requestId: randomUUID(),
    actorUserId: operatorId,
    changes: { "ux.memberAccess": true },
    evidenceRefs: ["report-1"],
    ...over,
  });
  const change = (cmd: SwitchCommand) => db().$transaction((tx) => changeUxSwitches(tx, cmd));
  const creation = (chapterId: string, requestId: string) =>
    db().$transaction((tx) =>
      writeSwitchesLocked(tx, {
        chapterId,
        changes: { "ux.memberAccess": true },
        actor: { kind: "system", id: "chapter-provisioning" },
        requestId,
        evidenceRefs: ["creation-receipt-1"],
        origin: "creation",
      }),
    );

  beforeAll(async () => {
    expect([...ACTIVATION_HELD_AREAS], "the hold must be in force for this file").toEqual(["ux.memberAccess"]);
    operatorId = await createUser("SUPER_ADMIN");
  });
  afterAll(async () => {
    await db().$disconnect();
  });

  it("operator_turn_on_is_refused_while_held", async () => {
    const id = await createChapter({ keepMe: 1 });
    const refused = await change(command(id)).catch((error) => error);
    expect(refused).toBeInstanceOf(UxSwitchRefusedError);
    expect((refused as UxSwitchRefusedError).code).toBe("ACTIVATION_HELD");
    expect((refused as UxSwitchRefusedError).message).toBe(
      "Member Access Activation Is Held Until The Security Release.",
    );
    expect(await readSettings(id)).toEqual({ keepMe: 1 });
    expect(await switchAuditRows(id)).toHaveLength(0);
  });

  it("refusal_comes_before_the_evidence_check", async () => {
    const id = await createChapter({});
    const refused = await change(command(id, { evidenceRefs: [] })).catch((error) => error);
    expect((refused as UxSwitchRefusedError).code).toBe("ACTIVATION_HELD");
  });

  it("forward_only_is_checked_before_the_hold", async () => {
    const id = await createChapter({});
    const refused = await change(command(id, { changes: { "ux.memberAccess": false } })).catch((error) => error);
    expect((refused as UxSwitchRefusedError).code).toBe("FORWARD_ONLY");
  });

  it("creation_origin_is_kept_off_without_failing", async () => {
    const id = await createChapter({ keepMe: 1 });
    const requestId = randomUUID();
    const first = await creation(id, requestId);
    expect(first).toEqual({
      requestId,
      changed: [],
      kept: [{ area: "ux.memberAccess", reason: ACTIVATION_HELD_REASON }],
    });
    expect(await readSettings(id)).toEqual({ keepMe: 1 });
    expect(await switchAuditRows(id)).toHaveLength(0);
    expect(await creation(id, requestId)).toEqual(first);
  });

  it("a_stray_true_reads_as_off_and_is_not_refused", async () => {
    // A true written outside the writer (by hand, from a restored dump) is stored, but the hold makes it read as off.
    // Asking for true on such a chapter is a no-op, not a refusal.
    const id = await createChapter({ "ux.memberAccess": true });
    const row = await db().chapter.findUniqueOrThrow({ where: { id }, select: { id: true, settings: true } });
    expect(isUxAreaOn(row, "ux.memberAccess")).toBe(false);
    expect(readUxSnapshot(row).values["ux.memberAccess"]).toBe(false);
    const receipt = await change(command(id));
    expect(receipt).toMatchObject({ changed: [], kept: [{ area: "ux.memberAccess", reason: "already on" }] });
    expect(await switchAuditRows(id)).toHaveLength(0);
  });
});
```

Command for the two PostgreSQL files (scratch database from §6a up):
`UX_TEST_DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:55441/sec2_ux_test npx vitest run --project db src/lib/ux/__tests__/switches.pg.test.ts src/lib/ux/__tests__/activation-hold.pg.test.ts`
- **Red** (writer not written yet): `Test Files 2 failed (2)` (cannot load `../switches`).
- **Green:** `Test Files 2 passed (2)`, `Tests 17 passed (17)`, 0 skipped. A run without the variable reports them skipped:
  that is not a pass.
- What the test names prove: `audit_failure_rolls_back_switch` (the switch write and the audit row commit together or not
  at all), `concurrent_switch_and_settings_writes_keep_both_keys` (both orders: the writer holds the lock while a settings
  PATCH starts, and a settings PATCH is open while the writer starts; Postgres is polled until the second writer is really
  blocked, so the test cannot pass by luck), and the two hold files (the shipped hold refuses operators, keeps new
  chapters off, and makes a stray `true` read as off).

### 5 C3. Tests for the closed bypasses

**5 C3a. New file `src/lib/ux/__tests__/reserved-keys.test.ts`** (node project, mocked Prisma; 3 tests: `generic_settings_reject_reserved_switch_keys`,
`settings_patch_cannot_set_ux_keys`, `merge_entry_rejects_ux_keys`):
```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: vi.fn(), chapter: { findUnique: vi.fn() } } }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn() }));
vi.mock("@/lib/chapter-profile-review-policy", () => ({ updateProfileReviewApprovalPolicy: vi.fn() }));
// Keep the real merge helpers; replace only the retrying entry point the PATCH route calls.
vi.mock("@/lib/chapter-settings-merge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/chapter-settings-merge")>();
  return { ...actual, mergeChapterSettingsWithRetry: vi.fn() };
});

import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import {
  ReservedSwitchKeyError,
  mergeChapterSettingsInTransaction,
  mergeChapterSettingsWithRetry,
} from "@/lib/chapter-settings-merge";
import { createChapterSchema, updateChapterSchema } from "@/lib/validations/chapter";
import { PATCH } from "@/app/api/chapters/[chapterId]/settings/route";

const MESSAGE = "Switches Are Set On The Switch Screen";
const chapterId = "chapter-a";
const params = { params: Promise.resolve({ chapterId }) };

function patch(body: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("reserved ux.* keys in generic settings input", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "live-admin" } } as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: true,
      actor: { userId: "live-admin", role: "SUPER_ADMIN", capabilities: ["settings.manage"] },
    } as never);
    vi.mocked(mergeChapterSettingsWithRetry).mockResolvedValue({ maxPerSlide: 6 });
  });

  it("generic_settings_reject_reserved_switch_keys", () => {
    for (const [name, field] of [
      ["create", createChapterSchema.shape.settings],
      ["update", updateChapterSchema.shape.settings],
    ] as const) {
      for (const bad of [{ "ux.memberAccess": true }, { "ux.anything": 1 }, { ok: 1, "ux.": 0 }]) {
        const result = field.safeParse(bad);
        expect(result.success, `${name} ${JSON.stringify(bad)}`).toBe(false);
        if (!result.success) {
          expect(result.error.issues[0].message).toBe(MESSAGE);
          expect(result.error.issues[0].path).toEqual([]);
        }
      }
      // Ordinary keys, case differences and nested objects are still accepted, as today.
      for (const good of [{}, { maxPerSlide: 6 }, { "UX.memberAccess": true }, { ux: { memberAccess: true } }]) {
        expect(field.safeParse(good).success, `${name} ${JSON.stringify(good)}`).toBe(true);
      }
    }
    // The whole update schema reports the message under "settings".
    const whole = updateChapterSchema.safeParse({ settings: { "ux.memberAccess": true } });
    expect(whole.success).toBe(false);
    if (!whole.success) expect(whole.error.issues.map((issue) => issue.path.join("."))).toContain("settings");
    // Absent settings still default / stay optional.
    expect(createChapterSchema.shape.settings.parse(undefined)).toEqual({});
    expect(updateChapterSchema.shape.settings.parse(undefined)).toBeUndefined();
    // The provisioning contract builds createChapterSchema.strict(): it must stay a plain object schema.
    expect(() => createChapterSchema.strict()).not.toThrow();
  });

  it("settings_patch_cannot_set_ux_keys", async () => {
    for (const body of [
      { "ux.memberAccess": true },
      { maxPerSlide: 6, "ux.memberAccess": true },
      { "ux.anything": false },
    ]) {
      const response = await PATCH(patch(body), params);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(await response.json()).toEqual({ error: MESSAGE });
    }
    expect(mergeChapterSettingsWithRetry).not.toHaveBeenCalled();

    // An ordinary body still merges; a nested ux object is not a switch key and is dropped by the schema as before.
    const ok = await PATCH(patch({ maxPerSlide: 6, ux: { memberAccess: true } }), params);
    expect(ok.status).toBe(200);
    expect(mergeChapterSettingsWithRetry).toHaveBeenCalledWith(chapterId, { maxPerSlide: 6 });
  });

  it("merge_entry_rejects_ux_keys", async () => {
    const findUnique = vi.fn().mockResolvedValue({ settings: { keep: 1 } });
    const update = vi.fn().mockImplementation(async ({ data }) => ({ settings: data.settings }));
    const tx = { chapter: { findUnique, update } };

    await expect(mergeChapterSettingsInTransaction(tx, "c1", { "ux.memberAccess": true })).rejects.toBeInstanceOf(
      ReservedSwitchKeyError,
    );
    await expect(mergeChapterSettingsInTransaction(tx, "c1", { a: 1, "ux.x": 1 })).rejects.toThrow(MESSAGE);
    expect(findUnique).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();

    // Ordinary patches are unchanged, including a nested settingsTabVisibility object.
    const merged = await mergeChapterSettingsInTransaction(tx, "c1", { added: 2 });
    expect(merged).toEqual({ keep: 1, added: 2 });
    expect(update).toHaveBeenCalledTimes(1);
  });
});
```

Command: `npm run test:unit -- src/lib/ux/__tests__/reserved-keys.test.ts`
- **Red** (C3 code not written yet): `Tests 3 failed (3)` (the schemas accept `ux.` keys, the PATCH answers 200, and
  `ReservedSwitchKeyError` does not exist, so the file may instead report `Test Files 1 failed (1)` with a load error: either
  is a valid red; paste it).
- **Green:** `Tests 3 passed (3)`.

**5 C3b. New file `src/lib/ux/__tests__/bypass-locks.pg.test.ts`** (db project; 2 tests: `pin_write_cannot_erase_the_switch`,
`settings_patch_and_switch_write_interleave_both_orders`; the hold is lifted by a mock, as in `switches.pg.test.ts`):
```ts
// @vitest-environment node
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { Prisma, type PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The hold is lifted here (empty set) so the switch writer can turn the switch on; see activation-hold.pg.test.ts for
// the shipped state.
const hold = vi.hoisted(() => ({ areas: new Set<string>() }));
vi.mock("../activation-hold", () => ({
  ACTIVATION_HELD_AREAS: hold.areas,
  isActivationHeld: (area: string) => hold.areas.has(area),
}));
const state = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/prisma", async () => {
  const { prismaModuleMock } = await import("./pg-fixture");
  return prismaModuleMock();
});
// Only session transport, mail and score recalculation are replaced. Authorization uses the real database.
vi.mock("@/lib/auth", () => ({
  auth: async () =>
    state.userId
      ? { user: { id: state.userId, role: "SUPER_ADMIN", firstName: "Fixture", lastName: "Operator", email: "f@fixture.invalid" } }
      : null,
}));
vi.mock("@/lib/email", () => ({ sendChapterSettingsChangeEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/scoring/calculator", () => ({ recalculateAllScores: vi.fn().mockResolvedValue(undefined) }));

import { PUT } from "@/app/api/chapters/[chapterId]/route";
import { mergeChapterSettingsInTransaction, mergeChapterSettingsWithRetry } from "@/lib/chapter-settings-merge";
import { changeUxSwitches } from "../switches";
import {
  createChapter,
  createUser,
  hasUxTestDatabase,
  holdTransaction,
  lockChapter,
  monitorClient,
  readSettings,
  signal,
  uxDb,
  waitUntilBlocked,
} from "./pg-fixture";

const suite = hasUxTestDatabase ? describe : describe.skip;
const db = () => uxDb();

/**
 * Pauses the first chapter read made INSIDE a transaction (after the read returns), without any hook in production
 * code: it wraps $transaction so the callback sees a proxied client. If the route under test never reads the chapter
 * inside a transaction, isPaused() stays false and the test fails with a clear message.
 */
function pauseAfterFirstChapterRead() {
  const held = signal();
  const release = signal();
  let seen = false;
  let pausedPid = 0;
  const original = db().$transaction.bind(db()) as unknown as (work: unknown, options?: unknown) => Promise<unknown>;
  const spy = vi.spyOn(db(), "$transaction").mockImplementation(((work: unknown, options?: unknown) => {
    if (typeof work !== "function") return original(work, options);
    const callback = work as (tx: unknown) => Promise<unknown>;
    return original((tx: Prisma.TransactionClient) =>
      callback(
        new Proxy(tx, {
          get(target, property) {
            if (property === "chapter") {
              return new Proxy(target.chapter, {
                get(delegate, name) {
                  if (name !== "findUnique") {
                    const member = Reflect.get(delegate, name);
                    return typeof member === "function" ? member.bind(delegate) : member;
                  }
                  return async (...args: unknown[]) => {
                    const row = await (delegate.findUnique as (...a: unknown[]) => Promise<unknown>)(...args);
                    if (!seen) {
                      seen = true;
                      const [backend] = await target.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
                      pausedPid = backend.pid;
                      held.resolve();
                      await release.promise;
                    }
                    return row;
                  };
                },
              });
            }
            const value = Reflect.get(target, property);
            return typeof value === "function" ? value.bind(target) : value;
          },
        }),
      ), options);
  }) as never);
  return {
    held: held.promise,
    isPaused: () => seen,
    pid: () => pausedPid,
    release: release.resolve,
    restore: () => spy.mockRestore(),
  };
}

suite("settings writers that could erase a switch (real PostgreSQL, hold lifted)", () => {
  let superAdminId: string;
  let monitor: PrismaClient;
  const command = (chapterId: string) => ({
    chapterId,
    requestId: randomUUID(),
    actorUserId: superAdminId,
    changes: { "ux.memberAccess": true as const },
    evidenceRefs: ["report-1"],
  });

  beforeAll(async () => {
    vi.stubEnv("APP_SECRET", "synthetic-ux-bypass-test-only-0123456789abcdef");
    vi.stubEnv("AUTH_SECRET", "");
    vi.stubEnv("NEXTAUTH_SECRET", "");
    expect(hold.areas.size, "the hold must be lifted in this file").toBe(0);
    superAdminId = await createUser("SUPER_ADMIN");
    monitor = monitorClient();
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await monitor.$disconnect();
    await db().$disconnect();
  });

  it("pin_write_cannot_erase_the_switch", async () => {
    const id = await createChapter({ keep: "yes" });
    state.userId = superAdminId;
    const plainTransaction = db().$transaction.bind(db());
    const paused = pauseAfterFirstChapterRead();
    try {
      const put = PUT(
        new NextRequest(`http://localhost/api/chapters/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ publicPin: "4321" }),
        }),
        { params: Promise.resolve({ chapterId: id }) },
      );
      await Promise.race([paused.held, put.then(() => undefined)]);
      expect(paused.isPaused(), "the PUT must read the chapter inside a transaction, under the lock").toBe(true);

      // A switch write now either waits for the PUT's lock (correct) or commits at once (the bug being fixed).
      const write = plainTransaction((tx) => changeUxSwitches(tx, command(id)));
      await Promise.race([write.then(() => undefined), waitUntilBlocked(monitor, paused.pid()).catch(() => undefined)]);
      paused.release();
      const [response] = await Promise.all([put, write]);

      expect(response.status).toBe(200);
      const settings = await readSettings(id);
      expect(settings["ux.memberAccess"]).toBe(true);
      expect(String(settings.publicPin)).toMatch(/^enc:gcm:/);
      expect(settings.keep).toBe("yes");
    } finally {
      paused.release();
      paused.restore();
    }
  });

  it("settings_patch_and_switch_write_interleave_both_orders", async () => {
    // Order 1: the switch writer holds the lock; the Serializable settings PATCH must retry once and keep both keys.
    const first = await createChapter({ base: 1 });
    const writer = holdTransaction(db(), {
      before: async (tx) => {
        await lockChapter(tx, first);
      },
      after: (tx) => changeUxSwitches(tx, command(first)),
    });
    await writer.ready;
    const attempts = vi.spyOn(db(), "$transaction");
    try {
      const patch = mergeChapterSettingsWithRetry(first, { patched: "yes" });
      await waitUntilBlocked(monitor, writer.pid());
      writer.release();
      await Promise.all([writer.done, patch]);
      expect(attempts, "the PATCH must have failed once with a serialization conflict and retried").toHaveBeenCalledTimes(2);
    } finally {
      attempts.mockRestore();
    }
    expect(await readSettings(first)).toEqual({ base: 1, patched: "yes", "ux.memberAccess": true });

    // Order 2: a Serializable settings transaction is open and uncommitted; the switch writer must wait for it.
    const second = await createChapter({ base: 1 });
    const patcher = holdTransaction(db(), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      before: async (tx) => {
        await mergeChapterSettingsInTransaction(tx, second, { patched: "yes" });
      },
    });
    await patcher.ready;
    const write = db().$transaction((tx) => changeUxSwitches(tx, command(second)));
    await waitUntilBlocked(monitor, patcher.pid());
    patcher.release();
    await Promise.all([patcher.done, write]);
    expect(await readSettings(second)).toEqual({ base: 1, patched: "yes", "ux.memberAccess": true });
  });
});
```
- The first test drives the REAL `PUT` handler against the scratch database with a real Super Admin row (only the session,
  the mail sender and the score recalculation are replaced). It pauses the PUT right after its first chapter read inside a
  transaction. A correct PUT holds the Chapter lock at that moment, so the switch write blocks until the PUT commits and both
  the PIN and `ux.memberAccess: true` survive. The old PUT reads outside any transaction, so the test fails at its first
  `expect` ("the PUT must read the chapter inside a transaction, under the lock").
- NOT VERIFIED: that `authorizeChapterAction` accepts a freshly created Super Admin row (status `ACTIVE`, no `chapterId`) for
  `chapter.manage`. We read its code (it checks status, `activationPending`, and chapter status) but could not run it. If the PUT
  answers 403, that is BLOCKED (§ If you get stuck), not a reason to change the route.

Command (scratch database up):
`UX_TEST_DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:55441/sec2_ux_test npx vitest run --project db src/lib/ux/__tests__/bypass-locks.pg.test.ts`
- **Red** (C3 code not written yet): `pin_write_cannot_erase_the_switch` fails at "the PUT must read the chapter inside a
  transaction"; `settings_patch_and_switch_write_interleave_both_orders` passes already (it exercises the existing Serializable
  merge and the C2 writer). Paste both results.
- **Green:** `Tests 2 passed (2)`, 0 skipped.
- Existing suites that the PUT change touches (run them with the C3 regression command of §6b; do not edit them): the `[chapterId]` route tests
  (`route.test.ts`: the stale-PUT denial; `pin-response.test.tsx`: the mock edit of §4 C3e) and `settings/route.test.ts`.

### 5 C4. Tests for route #1, the hook, the panel and the page

**5 C4a. New file `src/lib/ux/__tests__/switch-routes.test.ts`** (node, mocked Prisma and authorization, real error classes; 5 tests):
```ts
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    chapter: { findUnique: vi.fn() },
    auditLog: { findFirst: vi.fn() },
    user: { findUnique: vi.fn() },
  },
}));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn() }));
// The shipped hold makes Member Access read as off. The GET shape test needs a stored true to read as on, so the hold
// is lifted here with an empty set (the same mock switches.pg.test.ts uses); one assertion puts it back to prove the read-off.
const hold = vi.hoisted(() => ({ areas: new Set<string>() }));
vi.mock("@/lib/ux/activation-hold", () => ({
  ACTIVATION_HELD_AREAS: hold.areas,
  isActivationHeld: (area: string) => hold.areas.has(area),
}));
// Keep the real error classes; replace only the writer.
vi.mock("@/lib/ux/switches", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ux/switches")>();
  return { ...actual, changeUxSwitches: vi.fn() };
});

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import {
  UxSwitchConflictError,
  UxSwitchInvalidError,
  UxSwitchNotFoundError,
  UxSwitchRefusedError,
  changeUxSwitches,
} from "@/lib/ux/switches";
import { GET, POST } from "@/app/api/chapters/[chapterId]/ux-switches/route";

const chapterId = "chapter-a";
const params = { params: Promise.resolve({ chapterId }) };
const url = `http://localhost/api/chapters/${chapterId}/ux-switches`;
const tx = { marker: "tx" };
const receipt = { requestId: "r", changed: [], kept: [] };

const get = () => new NextRequest(url);
const post = (body: unknown, raw?: string) =>
  new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: raw ?? JSON.stringify(body),
  });
const goodBody = () => ({ requestId: randomUUID(), changes: { "ux.memberAccess": true }, evidenceRefs: ["report-1"] });
const allowed = (role: string) =>
  vi.mocked(authorizeChapterAction).mockResolvedValue({ ok: true, actor: { userId: "u1", role } } as never);

beforeEach(() => {
  vi.resetAllMocks();
  hold.areas.clear();
  vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
  allowed("SUPER_ADMIN");
  vi.mocked(prisma.$transaction).mockImplementation(((work: (t: unknown) => unknown) => work(tx)) as never);
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: chapterId, settings: {} } as never);
  vi.mocked(prisma.auditLog.findFirst).mockResolvedValue(null as never);
  vi.mocked(changeUxSwitches).mockResolvedValue(receipt as never);
});

describe("route #1 ux-switches", () => {
  it("switch_api_authority_matrix", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await GET(get(), params)).status).toBe(401);
    expect((await POST(post(goodBody()), params)).status).toBe(401);

    vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
    // Chapter Admin: has chapter.manage but is not a Super Admin.
    allowed("CHAPTER_ADMIN");
    expect((await POST(post(goodBody()), params)).status).toBe(403);
    // LT member / ordinary reader: no chapter.manage at all.
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    } as never);
    expect((await POST(post(goodBody()), params)).status).toBe(403);
    expect(changeUxSwitches).not.toHaveBeenCalled();

    // An ordinary reader may read; a Super Admin may read and write.
    allowed("LT_MEMBER");
    expect((await GET(get(), params)).status).toBe(200);
    expect(authorizeChapterAction).toHaveBeenLastCalledWith(expect.anything(), chapterId, "member.read");
    allowed("SUPER_ADMIN");
    expect((await GET(get(), params)).status).toBe(200);
    expect((await POST(post(goodBody()), params)).status).toBe(200);
    expect(authorizeChapterAction).toHaveBeenLastCalledWith(expect.anything(), chapterId, "chapter.manage");
  });

  it("switch_api_get_shape", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: chapterId, settings: { "ux.memberAccess": true } } as never);
    const none = await (await GET(get(), params)).json();
    expect(Object.keys(none.data)).toEqual(["chapterId", "values", "lastChange"]);
    expect(Object.keys(none.data.values)).toHaveLength(16);
    expect(none.data.values["ux.memberAccess"]).toBe(true);
    expect(none.data.lastChange).toBeNull();

    // While the hold is in force the same stored true reads as off.
    hold.areas.add("ux.memberAccess");
    expect((await (await GET(get(), params)).json()).data.values["ux.memberAccess"]).toBe(false);
    hold.areas.clear();

    // Synthetic timestamp, generated at run time (no literal dates in this pack).
    const createdAt = new Date();

    vi.mocked(prisma.auditLog.findFirst).mockResolvedValue({
      actorUserId: "u1",
      createdAt,
      details: { area: "ux.memberAccess", evidenceRefs: ["report-1"], origin: "operator" },
    } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ firstName: "Asha", lastName: "Rao" } as never);
    const operator = await (await GET(get(), params)).json();
    expect(operator.data.lastChange).toEqual({
      area: "ux.memberAccess",
      at: createdAt.toISOString(),
      actorName: "Asha Rao",
      evidenceRefs: ["report-1"],
      origin: "operator",
    });

    vi.mocked(prisma.auditLog.findFirst).mockResolvedValue({
      actorUserId: null,
      createdAt,
      details: { area: "ux.memberAccess", evidenceRefs: ["receipt-1"], origin: "creation" },
    } as never);
    const created = await (await GET(get(), params)).json();
    expect(created.data.lastChange).toMatchObject({ actorName: null, origin: "creation" });

    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(null as never);
    expect((await GET(get(), params)).status).toBe(404);
  });

  it("switch_api_replay_and_conflict", async () => {
    const body = goodBody();
    const first = await POST(post(body), params);
    const second = await POST(post(body), params);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ data: receipt });
    expect(await second.json()).toEqual({ data: receipt });
    expect(changeUxSwitches).toHaveBeenCalledTimes(2);
    expect(changeUxSwitches).toHaveBeenLastCalledWith(tx, {
      chapterId,
      requestId: body.requestId,
      actorUserId: "u1",
      changes: { "ux.memberAccess": true },
      evidenceRefs: ["report-1"],
    });

    vi.mocked(changeUxSwitches).mockRejectedValue(new UxSwitchConflictError());
    const conflict = await POST(post(body), params);
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: "REQUEST_CONFLICT" });
  });

  it("switch_api_maps_errors", async () => {
    const cases: Array<[Error, number, Record<string, unknown>]> = [
      [new UxSwitchRefusedError("FORWARD_ONLY"), 409, { code: "FORWARD_ONLY", error: "This Switch Can't Be Turned Off Here. Use The Emergency Procedure." }],
      [
        new UxSwitchRefusedError("ACTIVATION_HELD"),
        409,
        { code: "ACTIVATION_HELD", error: "Member Access Activation Is Held Until The Security Release." },
      ],
      [new UxSwitchInvalidError("Turning A Switch On Needs Evidence"), 422, { code: "INVALID", error: "Turning A Switch On Needs Evidence" }],
      [new UxSwitchNotFoundError(), 404, { error: "Chapter Not Found" }],
    ];
    for (const [error, status, expected] of cases) {
      vi.mocked(changeUxSwitches).mockRejectedValue(error);
      const response = await POST(post(goodBody()), params);
      expect(response.status, error.name).toBe(status);
      expect(await response.json()).toEqual(expected);
    }
    // An unexpected failure answers 500 without leaking its message.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(changeUxSwitches).mockRejectedValue(new Error("secret database detail"));
    const failure = await POST(post(goodBody()), params);
    expect(failure.status).toBe(500);
    expect(JSON.stringify(await failure.json())).not.toContain("secret");
  });

  it("switch_api_rejects_bad_bodies", async () => {
    const good = goodBody();
    const bad: unknown[] = [
      { ...good, requestId: "not-a-uuid" },
      { ...good, requestId: undefined },
      { ...good, changes: { "ux.bogus": true } },
      { ...good, changes: { "ux.memberAccess": "true" } },
      { ...good, changes: undefined },
      { ...good, evidenceRefs: "report-1" },
      { ...good, evidenceRefs: Array.from({ length: 11 }, () => "x") },
      { ...good, evidenceRefs: ["x".repeat(201)] },
      null,
      [],
    ];
    for (const body of bad) {
      const response = await POST(post(body), params);
      expect(response.status, JSON.stringify(body)).toBe(422);
    }
    expect((await POST(post(undefined, "{ not json"), params)).status).toBe(422);
    expect(changeUxSwitches).not.toHaveBeenCalled();
  });
});
```

**5 C4b. New file `src/hooks/__tests__/useUxArea.test.tsx`** (dom; 4 tests):
```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uxSwitchesKey, useUxArea } from "../useUxArea";

const state = vi.hoisted(() => ({ chapterId: "chapter-a" as string | null }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: state.chapterId }) }));

const values = (on: boolean) => ({ "ux.memberAccess": on, "ux.navigation": false });
const ok = (on: boolean) =>
  new Response(JSON.stringify({ data: { chapterId: "chapter-a", values: values(on), lastChange: null } }), { status: 200 });

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

beforeEach(() => {
  state.chapterId = "chapter-a";
  vi.unstubAllGlobals();
});

describe("useUxArea", () => {
  it("reads_value_from_the_switch_api", async () => {
    const fetch = vi.fn().mockResolvedValue(ok(true));
    vi.stubGlobal("fetch", fetch);
    const { wrapper } = setup();
    const { result } = renderHook(() => useUxArea("ux.memberAccess"), { wrapper });
    expect(result.current).toEqual({ on: false, loading: true, error: null });
    await waitFor(() => expect(result.current.on).toBe(true));
    expect(result.current).toEqual({ on: true, loading: false, error: null });
    expect(fetch.mock.calls[0][0]).toBe("/api/chapters/chapter-a/ux-switches");
    const other = renderHook(() => useUxArea("ux.navigation"), { wrapper });
    await waitFor(() => expect(other.result.current.loading).toBe(false));
    expect(other.result.current.on).toBe(false);
  });

  it("failure_returns_on_false_with_message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 500 })));
    const { wrapper } = setup();
    const { result } = renderHook(() => useUxArea("ux.memberAccess"), { wrapper });
    await waitFor(() => expect(result.current.error).toBe("Could Not Read The Switches"));
    expect(result.current.on).toBe(false);
    expect(result.current.loading).toBe(false);
  });

  it("refetches_after_invalidate", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(ok(false)).mockResolvedValue(ok(true));
    vi.stubGlobal("fetch", fetch);
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useUxArea("ux.memberAccess"), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.on).toBe(false);
    await client.invalidateQueries({ queryKey: uxSwitchesKey("chapter-a") });
    await waitFor(() => expect(result.current.on).toBe(true));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("no_chapter_selected_stays_off_without_fetching", () => {
    state.chapterId = null;
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { wrapper } = setup();
    const { result } = renderHook(() => useUxArea("ux.memberAccess"), { wrapper });
    expect(result.current).toEqual({ on: false, loading: false, error: null });
    expect(fetch).not.toHaveBeenCalled();
  });
});
```

**5 C4c. New file `src/components/ux/__tests__/UxSwitchPanel.test.tsx`** (dom; 6 tests):
```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UxSwitchPanel } from "../UxSwitchPanel";

const HELD = "Member Access Activation Is Held Until The Security Release.";
// Synthetic timestamp, generated at run time (no literal dates in this pack). The panel shows the UTC day.
const createdAt = new Date();
const day = createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function state(on: boolean, lastChange: unknown = null) {
  return new Response(
    JSON.stringify({ data: { chapterId: "chapter-a", values: { "ux.memberAccess": on }, lastChange } }),
    { status: 200 },
  );
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <UxSwitchPanel chapterId="chapter-a" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe("UxSwitchPanel", () => {
  it("shows_off_with_turn_on_form", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(state(false)));
    const user = userEvent.setup();
    renderPanel();
    expect(await screen.findByText("Off")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Member Access" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Turn On Member Access" }));
    expect(screen.getByLabelText("Evidence Reference (Copy Report ID Or Note)")).toBeInTheDocument();
    expect(screen.getByLabelText("I Have The Owner's Go For This Chapter")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn On" })).toBeInTheDocument();
  });

  it("turn_on_disabled_until_evidence_and_owner_go_ticked", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(state(false)));
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole("button", { name: "Turn On Member Access" }));
    const confirm = screen.getByRole("button", { name: "Turn On" });
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText("Evidence Reference (Copy Report ID Or Note)"), "REP-1");
    expect(confirm).toBeDisabled();
    await user.click(screen.getByLabelText("I Have The Owner's Go For This Chapter"));
    expect(confirm).toBeEnabled();
    await user.clear(screen.getByLabelText("Evidence Reference (Copy Report ID Or Note)"));
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText("Evidence Reference (Copy Report ID Or Note)"), "   ");
    expect(confirm).toBeDisabled();
  });

  it("shows_receipt_line_when_on", async () => {
    const last = { area: "ux.memberAccess", at: createdAt.toISOString(), actorName: "Asha Rao", evidenceRefs: ["REP-1", "REP-2"], origin: "operator" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(state(true, last)));
    renderPanel();
    expect(await screen.findByText("On")).toBeInTheDocument();
    expect(screen.getByText(`Turned On By Asha Rao On ${day}. Evidence: REP-1, REP-2`)).toBeInTheDocument();
  });

  it("no_turn_off_control_when_on", async () => {
    const last = { area: "ux.memberAccess", at: createdAt.toISOString(), actorName: "Asha Rao", evidenceRefs: ["REP-1"], origin: "operator" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(state(true, last)));
    renderPanel();
    await screen.findByText("On");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    expect(screen.getByText("This Can't Be Turned Off Here. Use The Emergency Procedure.")).toBeInTheDocument();
  });

  it("error_message_is_announced", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(state(false))
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: "ACTIVATION_HELD", error: HELD }), { status: 409 }));
    vi.stubGlobal("fetch", fetch);
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole("button", { name: "Turn On Member Access" }));
    await user.type(screen.getByLabelText("Evidence Reference (Copy Report ID Or Note)"), "REP-1");
    await user.click(screen.getByLabelText("I Have The Owner's Go For This Chapter"));
    await user.click(screen.getByRole("button", { name: "Turn On" }));
    const message = await screen.findByText(HELD);
    expect(message.closest("[aria-live='polite']")).not.toBeNull();
    // The server was asked exactly once, for this switch only, with the typed evidence and a request id.
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    const [url, init] = fetch.mock.calls[1];
    expect(url).toBe("/api/chapters/chapter-a/ux-switches");
    const body = JSON.parse(init.body);
    expect(body.changes).toEqual({ "ux.memberAccess": true });
    expect(body.evidenceRefs).toEqual(["REP-1"]);
    expect(typeof body.requestId).toBe("string");
    // Still off, and the form stays open so the person can read the reason.
    expect(screen.getByText("Off")).toBeInTheDocument();
  });

  it("shows_the_creation_line_for_a_system_actor", async () => {
    const last = { area: "ux.memberAccess", at: createdAt.toISOString(), actorName: null, evidenceRefs: ["receipt-1"], origin: "creation" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(state(true, last)));
    renderPanel();
    expect(await screen.findByText("Turned On When The Chapter Was Created.")).toBeInTheDocument();
  });
});
```

**5 C4d. New file `src/app/admin/chapters/[id]/__tests__/page.test.tsx`** (dom; 1 test; the page uses `use(params)`, so it is rendered inside
`Suspense` with an already-resolved promise and `await act(async ...)`):
```tsx
import { act, render, screen } from "@testing-library/react";
import { Suspense, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/useChapters", () => ({
  useChapter: () => ({
    isLoading: false,
    error: null,
    data: {
      data: {
        id: "chapter-1",
        name: "Fixture Chapter",
        slug: "fixture-chapter",
        status: "ACTIVE",
        membershipFee: 0,
        currency: "INR",
        timezone: "Asia/Kolkata",
        meetingDay: "WEDNESDAY",
        createdAt: new Date(0).toISOString(),
        updatedAt: new Date(0).toISOString(),
        _count: { members: 3, users: 1 },
        users: [],
      },
    },
  }),
  useUpdateChapter: () => ({ mutateAsync: vi.fn() }),
  useDeleteChapter: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/components/forms/ChapterForm", () => ({ ChapterForm: () => null }));
vi.mock("@/components/forms/ChapterScoringRulesForm", () => ({ ChapterScoringRulesForm: () => <div>scoring rules stub</div> }));
vi.mock("@/components/bni-automation", () => ({ BniAutomationSection: () => <div>bni automation stub</div> }));
vi.mock("@/components/ux/UxSwitchPanel", () => ({
  UxSwitchPanel: ({ chapterId }: { chapterId: string }) => <div data-testid="ux-switch-panel">{chapterId}</div>,
}));

import ChapterDetailPage from "../page";

describe("admin chapter page", () => {
  it("admin_page_renders_member_access_panel", async () => {
    const params = Promise.resolve({ id: "chapter-1" });
    await act(async () => {
      render(
        <Suspense fallback={<div>loading</div>}>
          <ChapterDetailPage params={params} />
        </Suspense>,
      );
    });
    const panel = await screen.findByTestId("ux-switch-panel");
    expect(panel).toHaveTextContent("chapter-1");
    // The rest of the page is still there.
    expect(screen.getByRole("heading", { name: "Fixture Chapter" })).toBeInTheDocument();
    expect(screen.getByText("bni automation stub")).toBeInTheDocument();
    expect(screen.getByText("scoring rules stub")).toBeInTheDocument();
  });
});
```

Command (all four files; quote the bracket path):
`npm run test:unit -- src/lib/ux/__tests__/switch-routes.test.ts src/hooks/__tests__/useUxArea.test.tsx src/components/ux/__tests__/UxSwitchPanel.test.tsx "src/app/admin/chapters/[id]/__tests__/page.test.tsx"`
- **Red** (C4 code not written yet): `Test Files 4 failed (4)` (each cannot load its module), 0 tests run.
- **Green:** `Test Files 4 passed (4)`, `Tests 16 passed (16)` (5 + 4 + 6 + 1), 0 skipped. If one filter matches nothing Vitest still runs the
  others, so check the file count says 4.
- Source-verified, not run (Zod, React Query and the DOM could not run here): Zod 4.3.5 `z.partialRecord` with an enum key rejects an unknown key (the
  `switch_api_rejects_bad_bodies` case `ux.bogus`). If only that case fails, report it; the writer would still answer 422 for an unknown switch,
  so the route stays safe, but do not change the route to make the test pass.
- The manual check of the panel by keyboard (visible focus), at phone width (360 px) and in light and dark mode is part of the staging check after merge (§8 card line 15), not yours.

### 5 C5. Tests: inventory, every writer keeps the switch, all-off

**5 C5a. New file `src/lib/ux/__tests__/writer-inventory.test.ts`** (node; 3 tests; it reads the real repository and temp-dir fixtures):
```ts
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { CHAPTER_SETTINGS_WRITERS, scanForChapterSettingsWriters } from "../writer-inventory";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const dirs: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "ux-writers-"));
  dirs.push(root);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  return root;
}
afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const listed = CHAPTER_SETTINGS_WRITERS.map(({ file, sites }) => ({ file, sites }));
const filler = (n: number) => "// filler\n".repeat(n);

describe("chapter settings writer inventory", () => {
  it("unlisted_switch_or_settings_writer_fails", () => {
    // 1. The real repository: the scan equals the list, file by file and site by site.
    expect(scanForChapterSettingsWriters(repoRoot)).toEqual(listed);

    // 2. A new writer is found, so the comparison above would fail for it.
    const added = fixture({
      "src/lib/new-writer.ts": "await tx.chapter.update({ where: { id }, data: { settings: next } });\n",
    });
    expect(scanForChapterSettingsWriters(added)).toEqual([{ file: "src/lib/new-writer.ts", sites: 1 }]);

    // 3. Every kind of write call is seen, in every scanned root, and the sites are counted.
    const kinds = fixture({
      "src/a.ts":
        "prisma.chapter.updateMany({ data: { settings: s } });\n" +
        "prisma.chapter.upsert({ create: { settings: s } });\n" +
        "prisma.chapter.create({ data: { name, settings: s } });\n",
      "scripts/b.cjs": "await client.$executeRawUnsafe(`UPDATE \"Chapter\" SET settings = $1`);\n",
      "worker/src/c.ts": "INSERT INTO \"Chapter\" (id, settings) VALUES ($1, $2);\n",
    });
    expect(scanForChapterSettingsWriters(kinds)).toEqual([
      { file: "scripts/b.cjs", sites: 1 },
      { file: "src/a.ts", sites: 3 },
      { file: "worker/src/c.ts", sites: 1 },
    ]);
  });

  it("scan_ignores_tests_other_models_and_distant_mentions", () => {
    const quiet = fixture({
      // not production: tests, __tests__ folders, declaration files
      "src/x/__tests__/w.ts": "tx.chapter.update({ data: { settings: s } });\n",
      "src/x/w.test.ts": "tx.chapter.update({ data: { settings: s } });\n",
      "src/x/w.spec.tsx": "tx.chapter.update({ data: { settings: s } });\n",
      "worker/src/__tests__/claim-fence.native-pg.test.ts": "chapter.create({ data: { settings: {} } });\n",
      // a Chapter write that never mentions settings, and one that mentions it only after the 15-line window
      "src/y.ts": "await tx.chapter.update({ where: { id }, data: { seatCeiling: 5 } });\n",
      "src/z.ts": `await tx.chapter.update({ where: { id }, data: {\n${filler(15)}  settings: s } });\n`,
      // other models are not Chapter
      "src/m.ts": "await tx.member.update({ data: { settings: s } });\nawait tx.chapterTheme.update({ data: { settings: s } });\n",
      // not a source file
      "src/n.md": "tx.chapter.update({ data: { settings: s } })\n",
    });
    expect(scanForChapterSettingsWriters(quiet)).toEqual([]);
    // The window is 15 lines after the call line: a mention on the 15th following line is still found.
    const edge = fixture({ "src/e.ts": `await tx.chapter.update({ where: { id }, data: {\n${filler(14)}  settings: s } });\n` });
    expect(scanForChapterSettingsWriters(edge)).toEqual([{ file: "src/e.ts", sites: 1 }]);
  });

  it("every_listed_writer_exists_and_is_classified", () => {
    const classes = new Set(["switch-writer", "merge-serializable", "fresh-read-under-lock", "create-only", "no-settings-write"]);
    const files = CHAPTER_SETTINGS_WRITERS.map((writer) => writer.file);
    expect(new Set(files).size).toBe(files.length);
    expect([...files].sort()).toEqual(files);
    for (const writer of CHAPTER_SETTINGS_WRITERS) {
      expect(existsSync(join(repoRoot, writer.file)), writer.file).toBe(true);
      expect(classes.has(writer.class), writer.file).toBe(true);
      expect(writer.sites, writer.file).toBeGreaterThan(0);
      expect(writer.note.length, writer.file).toBeGreaterThan(20);
    }
  });
});
```

**5 C5b. New file `src/lib/ux/__tests__/all-off.test.ts`** (node, mocked Prisma; 3 tests; a guard that the chapter and settings GET answers carry no `ux.` key
when nothing is switched on, and that the detector itself finds a literal `ux.` key):
```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { chapter: { findFirst: vi.fn(), findUnique: vi.fn() } } }));
vi.mock("@/lib/chapter-access", () => ({ archivedSlugForSoftDelete: vi.fn(), userCanAccessChapter: vi.fn() }));
vi.mock("@/lib/scoring/calculator", () => ({ recalculateAllScores: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendChapterSettingsChangeEmail: vi.fn() }));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { GET as chapterGet } from "@/app/api/chapters/[chapterId]/route";
import { GET as settingsGet } from "@/app/api/chapters/[chapterId]/settings/route";

const chapterId = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ chapterId }) };
const settings = { maxPerSlide: 6, requireProfileOtp: false, settingsTabVisibility: { chapter: true } };
const stored = {
  id: chapterId,
  slug: "fixture",
  name: "Fixture Chapter",
  status: "ACTIVE",
  membershipFee: 0,
  currency: "INR",
  timezone: "Asia/Kolkata",
  meetingDay: "WEDNESDAY",
  tagline: null,
  settings,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  _count: { users: 1, members: 2 },
  users: [],
};

function keysOf(value: unknown, path = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((item, index) => keysOf(item, `${path}[${index}]`));
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, item]) => [`${path}.${key}`, ...keysOf(item, `${path}.${key}`)]);
  }
  return [];
}
// A literal key such as "ux.memberAccess" contains a dot, so test the whole path: splitting on dots would cut it in two.
const switchKeys = (body: unknown) =>
  keysOf(body).filter((path) => path.includes(".ux."));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_SECRET", "synthetic-all-off-test-only-0123456789abcdef");
  vi.mocked(auth).mockResolvedValue({ user: { id: "super-admin", role: "SUPER_ADMIN" } } as never);
  vi.mocked(authorizeChapterAction).mockResolvedValue({
    ok: true,
    actor: {
      userId: "super-admin", chapterId, role: "SUPER_ADMIN", memberId: null,
      capabilities: ["member.read", "settings.manage"], permissionRevision: "fixture-v1",
    },
  } as never);
  vi.mocked(prisma.chapter.findFirst).mockResolvedValue(stored as never);
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue(stored as never);
});

describe("a chapter with every switch off", () => {
  it("all_off_chapter_get_json_has_no_ux_keys", async () => {
    const response = await chapterGet(new Request(`http://localhost/api/chapters/${chapterId}`) as never, params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toBeDefined();
    expect(switchKeys(body)).toEqual([]);
    // The complete response equals the pinned pre-change fixture (the stored row as JSON, nothing added or removed).
    expect(body).toEqual({ data: JSON.parse(JSON.stringify(stored)) });
  });

  it("all_off_settings_get_json_has_no_ux_keys", async () => {
    const response = await settingsGet(new Request(`http://localhost/api/chapters/${chapterId}/settings`) as never, params);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(switchKeys(body)).toEqual([]);
    expect(body).toEqual({ data: settings });
  });

  it("all_off_detector_finds_a_literal_switch_key", () => {
    // Guards the detector itself: an injected literal "ux.memberAccess" key must be found, at any depth.
    expect(switchKeys({ data: { settings: { "ux.memberAccess": true } } })).not.toEqual([]);
    expect(switchKeys({ "ux.memberAccess": false })).not.toEqual([]);
    expect(switchKeys({ data: [{ settings: { a: 1, "ux.billing": 0 } }] })).not.toEqual([]);
    // Ordinary keys are not flagged.
    expect(switchKeys({ data: { settings, linux: { x: 1 }, uxLike: 1 } })).toEqual([]);
  });
});
```

Command: `npm run test:unit -- src/lib/ux/__tests__/writer-inventory.test.ts src/lib/ux/__tests__/all-off.test.ts`
- **Red** (before `writer-inventory.ts` exists): `writer-inventory.test.ts` fails to load. `all-off.test.ts` already passes (it guards behaviour that
  does not change); paste both results.
- **Green:** `Test Files 2 passed (2)`, `Tests 6 passed (6)` (3 + 3).
- The all-off test cannot prove the staging screens; the screenshot version (plan "OFF-E") is not part of this pack.

**5 C5c. New file `src/lib/ux/__tests__/settings-writers.pg.test.ts`** (db project; 5 tests: `chapter_put_preserves_switches`, `settings_patch_preserves_switches`,
`review_policy_update_preserves_switches`, `slide_sections_writes_preserve_switches` (all four write sites), `layout_save_preserves_switches`). It
runs the REAL route handlers and library function against the scratch database; only the session, mail and score recalculation are replaced:
```ts
// @vitest-environment node
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Every writer that is run here must leave an existing ux.memberAccess key (and every other key) in place.
// The switch is written straight into the row, so the activation hold is not involved in this file.
const state = vi.hoisted(() => ({ userId: null as string | null, role: "SUPER_ADMIN" as string }));
vi.mock("@/lib/prisma", async () => {
  const { prismaModuleMock } = await import("./pg-fixture");
  return prismaModuleMock();
});
vi.mock("@/lib/auth", () => ({
  auth: async () =>
    state.userId
      ? { user: { id: state.userId, role: state.role, firstName: "Fixture", lastName: "Operator", email: "f@fixture.invalid" } }
      : null,
}));
vi.mock("@/lib/email", () => ({ sendChapterSettingsChangeEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/scoring/calculator", () => ({ recalculateAllScores: vi.fn().mockResolvedValue(undefined) }));

import { PUT as chapterPut } from "@/app/api/chapters/[chapterId]/route";
import { PATCH as settingsPatch } from "@/app/api/chapters/[chapterId]/settings/route";
import { GET as layoutGet, POST as layoutPost } from "@/app/api/chapters/[chapterId]/slide-definitions/layout/route";
import {
  DELETE as sectionDelete,
  PATCH as sectionPatch,
  POST as sectionPost,
} from "@/app/api/chapters/[chapterId]/slide-sections/route";
import { updateProfileReviewApprovalPolicy } from "@/lib/chapter-profile-review-policy";
import { createUser, hasUxTestDatabase, readSettings, uxDb } from "./pg-fixture";

const suite = hasUxTestDatabase ? describe : describe.skip;
const db = () => uxDb();
const SWITCH = "ux.memberAccess";

const request = (method: string, id: string, path: string, body?: unknown) =>
  new NextRequest(`http://localhost/api/chapters/${id}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const params = (id: string) => ({ params: Promise.resolve({ chapterId: id }) });

suite("every settings writer keeps the switch (real PostgreSQL)", () => {
  let superAdminId: string;
  let chapterAdminId: string;
  let chapterId: string;
  let slideA: string;
  let slideB: string;

  // Reset the chapter to a known state: the switch on, one other key, two sections, one slide in each.
  const seed = async (extra: Record<string, unknown> = {}) => {
    await db().chapter.update({
      where: { id: chapterId },
      data: { settings: { [SWITCH]: true, keep: "yes", slideSections: ["One", "Two"], ...extra } },
    });
    await db().slideDefinition.update({ where: { id: slideA }, data: { section: "One", displayOrder: 1, isEnabled: true } });
    await db().slideDefinition.update({ where: { id: slideB }, data: { section: "Two", displayOrder: 2, isEnabled: true } });
  };
  const expectKept = async (more: Record<string, unknown> = {}) => {
    const settings = await readSettings(chapterId);
    expect(settings[SWITCH]).toBe(true);
    expect(settings.keep).toBe("yes");
    for (const [key, value] of Object.entries(more)) expect(settings[key], key).toEqual(value);
  };
  const revision = async () => (await (await layoutGet(request("GET", chapterId, "/slide-definitions/layout"), params(chapterId))).json()).revision as string;

  beforeAll(async () => {
    vi.stubEnv("APP_SECRET", "synthetic-ux-writers-test-only-0123456789abcdef");
    vi.stubEnv("AUTH_SECRET", "");
    vi.stubEnv("NEXTAUTH_SECRET", "");
    chapterId = (await db().chapter.create({ data: { name: "UX Writers Fixture", slug: `ux-writers-${randomUUID()}` } })).id;
    const make = (slideKey: string, section: string, displayOrder: number) =>
      db().slideDefinition.create({
        data: { chapterId, slideKey, label: slideKey, slideType: "STATIC", section, templateKey: "blank", displayOrder },
      });
    slideA = (await make("a", "One", 1)).id;
    slideB = (await make("b", "Two", 2)).id;
    const pptModule = await db().module.upsert({ where: { key: "ppt" }, update: {}, create: { key: "ppt", name: "Fixture PPT" } });
    await db().chapterModuleSubscription.create({
      data: { chapterId, moduleId: pptModule.id, currentPeriodStart: new Date(0), currentPeriodEnd: new Date(Date.now() * 2) },
    });
    superAdminId = await createUser("SUPER_ADMIN");
    chapterAdminId = await createUser("CHAPTER_ADMIN", chapterId);
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await db().$disconnect();
  });

  it("chapter_put_preserves_switches", async () => {
    await seed();
    state.userId = superAdminId;
    state.role = "SUPER_ADMIN";
    const rename = await chapterPut(request("PUT", chapterId, "", { name: "Renamed Fixture Chapter" }), params(chapterId));
    expect(rename.status).toBe(200);
    const pin = await chapterPut(request("PUT", chapterId, "", { publicPin: "4321" }), params(chapterId));
    expect(pin.status).toBe(200);
    const merged = await chapterPut(request("PUT", chapterId, "", { settings: { extra: 1 } }), params(chapterId));
    expect(merged.status).toBe(200);
    await expectKept({ extra: 1 });
    expect(String((await readSettings(chapterId)).publicPin)).toMatch(/^enc:gcm:/);
    // A body that carries a switch key is refused and writes nothing.
    const forged = await chapterPut(request("PUT", chapterId, "", { settings: { "ux.billing": true } }), params(chapterId));
    expect(forged.status).toBe(400);
    expect((await readSettings(chapterId))["ux.billing"]).toBeUndefined();
  });

  it("settings_patch_preserves_switches", async () => {
    await seed();
    state.userId = superAdminId;
    state.role = "SUPER_ADMIN";
    const response = await settingsPatch(request("PATCH", chapterId, "/settings", { maxPerSlide: 7 }), params(chapterId));
    expect(response.status).toBe(200);
    await expectKept({ maxPerSlide: 7 });
    const forged = await settingsPatch(request("PATCH", chapterId, "/settings", { [SWITCH]: false }), params(chapterId));
    expect(forged.status).toBe(400);
    await expectKept({ maxPerSlide: 7 });
  });

  it("review_policy_update_preserves_switches", async () => {
    await seed();
    const settings = await updateProfileReviewApprovalPolicy({
      chapterId,
      actorUserId: superAdminId,
      profileReviewApprovalRoles: ["showrunner"],
    });
    expect(settings?.profileReviewApprovalRoles).toEqual(["showrunner"]);
    await expectKept({ profileReviewApprovalRoles: ["showrunner"] });
  });

  it("slide_sections_writes_preserve_switches", async () => {
    await seed();
    state.userId = chapterAdminId;
    state.role = "CHAPTER_ADMIN";
    // add
    const added = await sectionPost(request("POST", chapterId, "/slide-sections", { name: "Three", insertAfter: "Two", expectedRevision: await revision() }), params(chapterId));
    expect(added.status).toBe(200);
    await expectKept({ slideSections: ["One", "Two", "Three"] });
    // rename (also renames the slides of that section)
    const renamed = await sectionPatch(request("PATCH", chapterId, "/slide-sections", { action: "rename", oldName: "One", newName: "Uno", expectedRevision: await revision() }), params(chapterId));
    expect(renamed.status).toBe(200);
    await expectKept({ slideSections: ["Uno", "Two", "Three"] });
    // reorder
    const reordered = await sectionPatch(request("PATCH", chapterId, "/slide-sections", { action: "reorder", orderedSections: ["Three", "Uno", "Two"], expectedRevision: await revision() }), params(chapterId));
    expect(reordered.status).toBe(200);
    await expectKept({ slideSections: ["Three", "Uno", "Two"] });
    // delete (the new section holds no slides)
    const removed = await sectionDelete(request("DELETE", chapterId, "/slide-sections", { name: "Three", expectedRevision: await revision() }), params(chapterId));
    expect(removed.status).toBe(200);
    await expectKept({ slideSections: ["Uno", "Two"] });
  });

  it("layout_save_preserves_switches", async () => {
    await seed();
    state.userId = chapterAdminId;
    state.role = "CHAPTER_ADMIN";
    const saved = await layoutPost(
      request("POST", chapterId, "/slide-definitions/layout", {
        expectedRevision: await revision(),
        sections: ["Two", "One"],
        changes: [
          { id: slideB, displayOrder: 1, isEnabled: true, section: "Two" },
          { id: slideA, displayOrder: 2, isEnabled: true, section: "One" },
        ],
      }),
      params(chapterId),
    );
    expect(saved.status).toBe(200);
    await expectKept({ slideSections: ["Two", "One"] });
  });
});
```
- NOT VERIFIED (read, not run): that the request bodies for the slide-sections add / rename / reorder / delete calls and the layout save are accepted exactly as
  written, and that a Chapter Admin with a `ppt` module subscription row passes `ppt.read` / `ppt.edit` (the existing `layout.pg.test.ts` uses the same fixture). If one
  of those calls answers 400 or 403, that is BLOCKED with the response body; do not change the route.

Command (scratch database up):
`UX_TEST_DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:55441/sec2_ux_test npx vitest run --project db src/lib/ux/__tests__/settings-writers.pg.test.ts`
- There is no red phase: these tests prove behaviour that the C2 and C3 code already has (they would fail at the C1 commit). The mutation proofs in §6d show they can fail.
- **Green:** `Tests 5 passed (5)`, 0 skipped.

### 5 C6. Tests: held fresh chapters, born-on creation, creation paths, runbook SQL

**5 C6a. New file `src/lib/ux/__tests__/provisioning-fixture.ts`** (shared by the two creation PG files; not a test file; it mirrors the fixture of
`src/lib/roles/__tests__/chapter-provisioning.pg.test.ts` but runs on the owned database):
```ts
// Shared provisioning fixture for the ux PostgreSQL tests (new-chapter.pg.test.ts, activation-hold-creation.pg.test.ts).
// Not a test file. It copies the shape of src/lib/roles/__tests__/chapter-provisioning.pg.test.ts, on the owned database.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { derivePendingOnboardingSecret, createOnboardingAttemptCapability } from "@/lib/billing/onboarding-attempt";
import {
  hashChapterProvisioningRequest,
  parseChapterProvisioningCommand,
  type ChapterProvisioningCommand,
} from "@/lib/roles/chapter-provisioning-contract";
import type { ChapterProvisioningInitializerContext } from "@/lib/roles/chapter-provisioning";
import { bootstrapCanonicalRoleDefaults } from "@/lib/roles/role-default-versions";
import { createUser, uxDb } from "./pg-fixture";

const canonicalSource = {
  roleJson: readFileSync(new URL("../../roles/__tests__/fixtures/canonical-kronos-role-metadata.json", import.meta.url), "utf8"),
  mappingJson: readFileSync(new URL("../../roles/__tests__/fixtures/canonical-kronos-role-mapping-metadata.json", import.meta.url), "utf8"),
};

/** Publishes the canonical role defaults once (idempotent when they already exist), as the provisioning service needs them. */
export async function bootstrapRoleDefaults(): Promise<void> {
  const actorId = await createUser("SUPER_ADMIN");
  await bootstrapCanonicalRoleDefaults(canonicalSource, actorId, uxDb());
}

export function adminCommand(label: string, creationRequestId: string = randomUUID()) {
  return parseChapterProvisioningCommand({
    creationRequestId,
    input: { name: `UX Born ${label} ${randomUUID()}`, memberBandId: "31-40" },
  });
}

/**
 * A FORGED command: the same command, but carrying `settings` that the contract would refuse (for example a ux.* key).
 * parseChapterProvisioningCommand cannot build it, so it is built by hand to call the service directly. The request hash
 * is recomputed so that the receipt and the onboarding binding still agree with the forged body.
 */
export function forgeSettings(command: ChapterProvisioningCommand, settings: Record<string, unknown>): ChapterProvisioningCommand {
  const input = { ...command.input, settings };
  return { ...command, input, requestHash: hashChapterProvisioningRequest({ input, ...(command.signup ? { signup: command.signup } : {}) }) };
}

/**
 * A persisted onboarding attempt (the public checkout kind of authority) with its trusted initializer. Pass `forgedSettings`
 * to get a forged command (see forgeSettings); the initializer then binds to the forged request hash.
 */
export async function onboardingFixture(forgedSettings?: Record<string, unknown>) {
  const issued = createOnboardingAttemptCapability(new Date());
  await uxDb().onboardingAttempt.create({ data: issued.record });
  const authority = { kind: "ONBOARDING_ATTEMPT" as const, attemptId: issued.record.id, capabilitySecret: issued.secret };
  const unique = randomUUID();
  const parsed = parseChapterProvisioningCommand({
    creationRequestId: randomUUID(),
    input: { name: `UX Born Onboarding ${unique}`, memberBandId: "31-40" },
    signup: {
      memberBandId: "31-40", chapterName: `UX Born Onboarding ${unique}`, adminEmail: `ux-onboarding-${unique}@fixture.invalid`,
      meetingDay: "WEDNESDAY", skipLtSetup: false, ltRoleCount: 3, adminFirstName: "Pending", adminLastName: "Admin",
      password: "candidate-password", confirmPassword: "candidate-password",
    },
  });
  const command = forgedSettings === undefined ? parsed : forgeSettings(parsed, forgedSettings);
  const initializer = async ({ tx, chapterId, onboardingAttemptExpiresAt }: ChapterProvisioningInitializerContext) => {
    const pendingId = randomUUID();
    const secret = derivePendingOnboardingSecret(authority, pendingId);
    const admin = await tx.user.create({
      data: {
        email: command.signup!.adminEmail, passwordHash: "generated-only-inside-callback", role: "CHAPTER_ADMIN", chapterId,
        firstName: command.signup!.adminFirstName, lastName: command.signup!.adminLastName, status: "INACTIVE", activationPending: true,
        chapterAccesses: { create: { chapterId, kind: "PRIMARY" } },
      },
    });
    await tx.pendingOnboarding.create({
      data: {
        id: pendingId, chapterId, adminUserId: admin.id, customerEmail: command.signup!.adminEmail,
        acceptedPlanHash: command.requestHash, capabilityHash: createHash("sha256").update(secret).digest("hex"),
        expiresAt: onboardingAttemptExpiresAt,
      },
    });
    return { kind: "ONBOARDING_ADMIN" as const, recipientUserId: admin.id };
  };
  return { command, authority, initializer };
}
```

**5 C6b. New file `src/lib/ux/__tests__/creation-paths.test.ts`** (node; reads source text; 4 tests). Before C6's code exists it fails on two of its four tests (the hook test and the voucher-marker test; the scan and the entry-point test already pass):
```ts
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const read = (file: string) => readFileSync(join(repoRoot, file), "utf8");

// Production code that is allowed to create a Chapter row, with the number of creating calls in each file.
// The one real creator is the provisioning service. The voucher fixture script is a test fixture only (it is never run
// against staging or production) and its two upserts are the only other creators in src, scripts and worker.
const CHAPTER_CREATORS: Record<string, number> = {
  "scripts/voucher-selection-fixture.cjs": 2,
  "src/lib/roles/chapter-provisioning.ts": 1,
};

const CREATE_CALL = /chapter\.(?:create|createMany|upsert)\(|INSERT\s+INTO\s+"Chapter"/;
const SOURCE_FILE = /\.(?:ts|tsx|js|cjs|mjs)$/;
const NOT_PRODUCTION = /(?:^|\/)(?:__tests__|node_modules|\.next)\/|\.(?:test|spec)\.[cm]?[jt]sx?$|\.d\.ts$/;

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== "node_modules" && name !== ".next") yield* walk(full);
    } else if (SOURCE_FILE.test(name)) {
      yield full;
    }
  }
}

function scanCreators(): Record<string, number> {
  const found: Record<string, number> = {};
  for (const top of ["src", "scripts", "worker"]) {
    for (const full of walk(join(repoRoot, top))) {
      const file = relative(repoRoot, full).split(sep).join("/");
      if (NOT_PRODUCTION.test(file)) continue;
      const hits = readFileSync(full, "utf8").split(/\r?\n/).filter((line) => CREATE_CALL.test(line)).length;
      if (hits > 0) found[file] = hits;
    }
  }
  return found;
}

describe("how chapters get created", () => {
  it("no_other_production_code_creates_chapters", () => {
    expect(scanCreators()).toEqual(CHAPTER_CREATORS);
    // The allow-list is two entries on purpose: a new creator must go through provisionChapterOnce.
    expect(Object.keys(CHAPTER_CREATORS)).toHaveLength(2);
  });

  it("both_entry_points_call_the_provisioning_service", () => {
    for (const file of ["src/app/api/chapters/route.ts", "src/app/api/public/signup/checkout/route.ts"]) {
      const text = read(file);
      expect(text, file).toMatch(/import\s*\{[^}]*\bprovisionChapterOnce\b[^}]*\}\s*from\s*"@\/lib\/roles\/chapter-provisioning"/);
      expect(text, file).toMatch(/\bprovisionChapterOnce\(/);
    }
  });

  it("provisioning_calls_the_member_access_hook_once_on_the_fresh_path_only", () => {
    const text = read("src/lib/roles/chapter-provisioning.ts");
    const calls = text.match(/applyNewChapterMemberAccess\(/g) ?? [];
    expect(calls).toHaveLength(1);
    expect(text).toMatch(/import\s*\{\s*applyNewChapterMemberAccess\s*\}\s*from\s*"@\/lib\/ux\/new-chapter"/);
    const replayExit = text.indexOf('decision.state === "REPLAY"');
    const receipt = text.indexOf("tx.chapterProvisioningReceipt.create(");
    const hook = text.indexOf("await applyNewChapterMemberAccess(");
    const notification = text.indexOf("tx.chapterProvisioningNotification.create(");
    // replay exit, then the receipt is written, then the hook, then the outbox row.
    expect(replayExit).toBeGreaterThan(-1);
    expect(receipt).toBeGreaterThan(replayExit);
    expect(hook).toBeGreaterThan(receipt);
    expect(notification).toBeGreaterThan(hook);
  });

  it("voucher_fixture_is_marked_as_not_a_production_creator", () => {
    const text = read("scripts/voucher-selection-fixture.cjs");
    const marker = "Test fixture only. Not a production creator: chapters made here do not get member access. See SEC2-N3.";
    expect(text.split(marker).length - 1).toBe(2);
    const lines = text.split(/\r?\n/);
    lines.forEach((line, index) => {
      if (/prisma\.chapter\.upsert\(/.test(line)) expect(lines[index - 1], `line ${index + 1}`).toContain(marker);
    });
  });
});
```

**5 C6c. New file `src/lib/ux/__tests__/new-chapter.pg.test.ts`** (db; 4 tests; hold lifted by a mock, the real hook wrapped so a test can make it fail once):
```ts
// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The activation hold is LIFTED in this file (empty set) so the fresh-creation hook can be seen turning the switch on.
// The shipped state (hold in force, fresh chapters stay off) is proved by activation-hold-creation.pg.test.ts.
const hold = vi.hoisted(() => ({ areas: new Set<string>() }));
vi.mock("../activation-hold", () => ({
  ACTIVATION_HELD_AREAS: hold.areas,
  isActivationHeld: (area: string) => hold.areas.has(area),
}));
vi.mock("@/lib/prisma", async () => {
  const { prismaModuleMock } = await import("./pg-fixture");
  return prismaModuleMock();
});
// The real hook, wrapped so a test can make it fail once and count its calls.
vi.mock("../new-chapter", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../new-chapter")>();
  return { ...actual, applyNewChapterMemberAccess: vi.fn(actual.applyNewChapterMemberAccess) };
});

import { hashChapterProvisioningRequest } from "@/lib/roles/chapter-provisioning-contract";
import { provisionChapterOnce } from "@/lib/roles/chapter-provisioning";
import { applyNewChapterMemberAccess } from "../new-chapter";
import { createUser, hasUxTestDatabase, uxDb } from "./pg-fixture";
import { adminCommand, bootstrapRoleDefaults, onboardingFixture } from "./provisioning-fixture";

const suite = hasUxTestDatabase ? describe : describe.skip;
const db = () => uxDb();

suite("fresh chapter creation turns Member Access on (real PostgreSQL, hold lifted)", () => {
  beforeAll(async () => {
    expect(hold.areas.size, "the hold must be lifted in this file").toBe(0);
    await bootstrapRoleDefaults();
  });
  afterAll(async () => {
    await db().$disconnect();
  });

  async function expectBornOn(chapterId: string) {
    const chapter = await db().chapter.findUniqueOrThrow({ where: { id: chapterId }, select: { settings: true } });
    expect((chapter.settings as Record<string, unknown>)["ux.memberAccess"]).toBe(true);
    const receipt = await db().chapterProvisioningReceipt.findFirstOrThrow({ where: { chapterId } });
    const rows = await db().auditLog.findMany({ where: { chapterId, action: "UX_SWITCH_CHANGED" } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorUserId: null, actorEmail: null, actorRole: "SYSTEM", entityType: "SETTINGS", entityId: chapterId });
    expect(rows[0].details).toMatchObject({
      area: "ux.memberAccess",
      before: false,
      after: true,
      origin: "creation",
      evidenceRefs: [receipt.id],
      actor: { kind: "system", id: "chapter-provisioning" },
    });
    return rows[0];
  }

  it("fresh_creation_turns_member_access_on_with_audit_linked_to_receipt", async () => {
    // Authority kind 1: a Super Admin creating a chapter (what POST /api/chapters does).
    const admin = await createUser("SUPER_ADMIN");
    const direct = await provisionChapterOnce({ prisma: db(), command: adminCommand("direct"), authority: { kind: "ADMIN_USER", userId: admin } });
    expect(direct.state).toBe("CREATED");
    await expectBornOn(direct.result.chapterId);
    // The sanitized result is unchanged: no switch information leaks into it.
    expect(JSON.stringify(direct.result)).not.toContain("ux.");

    // Authority kind 2: a persisted onboarding attempt (what the public checkout does).
    const { command, authority, initializer } = await onboardingFixture();
    const onboarded = await provisionChapterOnce({ prisma: db(), command, authority, initializer });
    expect(onboarded.state).toBe("CREATED");
    await expectBornOn(onboarded.result.chapterId);
  });

  it("caller_supplied_false_still_ends_true", async () => {
    // parseChapterProvisioningCommand now refuses ux.* keys, so build the command by hand to call the service directly.
    const admin = await createUser("SUPER_ADMIN");
    const base = adminCommand("forged");
    const input = { ...base.input, settings: { "ux.memberAccess": false, keep: "yes" } };
    const forged = { ...base, input, requestHash: hashChapterProvisioningRequest({ input }) };
    const created = await provisionChapterOnce({ prisma: db(), command: forged, authority: { kind: "ADMIN_USER", userId: admin } });
    expect(created.state).toBe("CREATED");
    const chapter = await db().chapter.findUniqueOrThrow({ where: { id: created.result.chapterId }, select: { settings: true } });
    expect(chapter.settings).toMatchObject({ "ux.memberAccess": true, keep: "yes" });
    const rows = await db().auditLog.findMany({ where: { chapterId: created.result.chapterId, action: "UX_SWITCH_CHANGED" } });
    expect(rows).toHaveLength(1);
    expect(rows[0].details).toMatchObject({ before: false, after: true });
  });

  it("hook_failure_rolls_back_the_whole_creation", async () => {
    const admin = await createUser("SUPER_ADMIN");
    const command = adminCommand("rollback");
    vi.mocked(applyNewChapterMemberAccess).mockImplementationOnce(async () => {
      throw new Error("hook down");
    });
    await expect(provisionChapterOnce({ prisma: db(), command, authority: { kind: "ADMIN_USER", userId: admin } })).rejects.toThrow("hook down");
    expect(await db().chapter.count({ where: { name: command.input.name } })).toBe(0);
    expect(await db().chapterProvisioningReceipt.count({ where: { scopeKind: "ADMIN_USER", scopeId: admin, requestId: command.creationRequestId } })).toBe(0);
    expect(await db().chapterProvisioningNotification.count({ where: { recipientUserId: admin } })).toBe(0);
  });

  it("creation_replay_does_not_reapply_or_retrofit", async () => {
    const admin = await createUser("SUPER_ADMIN");
    const command = adminCommand("replay", randomUUID());
    const authority = { kind: "ADMIN_USER" as const, userId: admin };
    const first = await provisionChapterOnce({ prisma: db(), command, authority });
    const row = await expectBornOn(first.result.chapterId);
    // Someone turns the key off by hand; the replay must neither turn it back on nor write a second audit row.
    await db().chapter.update({ where: { id: first.result.chapterId }, data: { settings: { "ux.memberAccess": false } } });
    const calls = vi.mocked(applyNewChapterMemberAccess).mock.calls.length;
    const replay = await provisionChapterOnce({ prisma: db(), command, authority });
    expect(replay).toEqual({ state: "REPLAY", result: first.result });
    expect(vi.mocked(applyNewChapterMemberAccess).mock.calls.length).toBe(calls);
    const chapter = await db().chapter.findUniqueOrThrow({ where: { id: first.result.chapterId }, select: { settings: true } });
    expect(chapter.settings).toEqual({ "ux.memberAccess": false });
    const rows = await db().auditLog.findMany({ where: { chapterId: first.result.chapterId, action: "UX_SWITCH_CHANGED" } });
    expect(rows.map((r) => r.id)).toEqual([row.id]);
  });
});
```

**5 C6d. New file `src/lib/ux/__tests__/activation-hold-creation.pg.test.ts`** (db; 4 tests; NOTHING mocked, the shipped state):
```ts
// @vitest-environment node
// The SHIPPED state, through the real provisioning service: nothing about the hold or the hook is mocked.
// A fresh chapter is created normally, but while the hold is in force it has NO ux.memberAccess key and no switch audit row.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { prismaModuleMock } = await import("./pg-fixture");
  return prismaModuleMock();
});

import { provisionChapterOnce } from "@/lib/roles/chapter-provisioning";
import { ACTIVATION_HELD_AREAS } from "../activation-hold";
import { createUser, hasUxTestDatabase, uxDb } from "./pg-fixture";
import { adminCommand, bootstrapRoleDefaults, forgeSettings, onboardingFixture } from "./provisioning-fixture";

const suite = hasUxTestDatabase ? describe : describe.skip;
const db = () => uxDb();

suite("fresh chapters stay off while the activation hold is in force (real PostgreSQL, nothing mocked)", () => {
  beforeAll(async () => {
    expect([...ACTIVATION_HELD_AREAS], "the hold must be in force for this file").toEqual(["ux.memberAccess"]);
    await bootstrapRoleDefaults();
  });
  afterAll(async () => {
    await db().$disconnect();
  });

  async function expectBornOff(chapterId: string) {
    const chapter = await db().chapter.findUniqueOrThrow({ where: { id: chapterId }, select: { settings: true } });
    expect(Object.keys(chapter.settings as Record<string, unknown>).filter((key) => key.startsWith("ux."))).toEqual([]);
    expect(await db().auditLog.count({ where: { chapterId, action: "UX_SWITCH_CHANGED" } })).toBe(0);
  }

  it("held_fresh_chapter_via_admin_user_has_no_switch", async () => {
    const admin = await createUser("SUPER_ADMIN");
    const created = await provisionChapterOnce({ prisma: db(), command: adminCommand("held-admin"), authority: { kind: "ADMIN_USER", userId: admin } });
    expect(created.state).toBe("CREATED");
    await expectBornOff(created.result.chapterId);
    // The creation itself is complete: receipt and notification exist.
    expect(await db().chapterProvisioningReceipt.count({ where: { chapterId: created.result.chapterId } })).toBe(1);
    expect(await db().chapterProvisioningNotification.count({ where: { recipientUserId: admin } })).toBe(1);
  });

  it("held_fresh_chapter_via_onboarding_attempt_has_no_switch", async () => {
    const { command, authority, initializer } = await onboardingFixture();
    const created = await provisionChapterOnce({ prisma: db(), command, authority, initializer });
    expect(created.state).toBe("CREATED");
    await expectBornOff(created.result.chapterId);
  });

  it("held_creation_replay_changes_nothing", async () => {
    const admin = await createUser("SUPER_ADMIN");
    const command = adminCommand("held-replay");
    const authority = { kind: "ADMIN_USER" as const, userId: admin };
    const first = await provisionChapterOnce({ prisma: db(), command, authority });
    const replay = await provisionChapterOnce({ prisma: db(), command, authority });
    expect(replay).toEqual({ state: "REPLAY", result: first.result });
    await expectBornOff(first.result.chapterId);
  });

  it("held_creation_ignores_forged_switch_settings_under_both_authority_kinds", async () => {
    // parseChapterProvisioningCommand refuses ux.* keys, so the commands are built by hand (forged) to call the service
    // directly. At base the service stored the settings as given; it must now drop every ux.* key, true or false, keep the
    // ordinary keys, and write no switch audit row.
    const admin = await createUser("SUPER_ADMIN");
    const settingsOf = async (chapterId: string) =>
      (await db().chapter.findUniqueOrThrow({ where: { id: chapterId }, select: { settings: true } })).settings;
    for (const forgedValue of [true, false]) {
      const forged = { "ux.memberAccess": forgedValue, keep: "yes" };
      const direct = await provisionChapterOnce({
        prisma: db(),
        command: forgeSettings(adminCommand(`held-forged-${forgedValue}`), forged),
        authority: { kind: "ADMIN_USER", userId: admin },
      });
      expect(direct.state, `admin ${forgedValue}`).toBe("CREATED");
      await expectBornOff(direct.result.chapterId);
      expect(await settingsOf(direct.result.chapterId), `admin ${forgedValue}`).toEqual({ keep: "yes" });

      const { command, authority, initializer } = await onboardingFixture(forged);
      const onboarded = await provisionChapterOnce({ prisma: db(), command, authority, initializer });
      expect(onboarded.state, `onboarding ${forgedValue}`).toBe("CREATED");
      await expectBornOff(onboarded.result.chapterId);
      expect(await settingsOf(onboarded.result.chapterId), `onboarding ${forgedValue}`).toEqual({ keep: "yes" });
    }
  });
});
```

**5 C6e. New file `src/lib/ux/__tests__/member-access-emergency.pg.test.ts`** (db; 6 tests; runs the runbook's SQL block; shown in a four-backtick fence because the file itself contains a triple-backtick pattern):
````ts
// @vitest-environment node
// Runs the EXACT sql block of docs/runbooks/member-access-emergency.md on the owned database, so the document cannot drift
// from the schema. Only a person runs that statement in real life; this test is the only other place it is executed.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createChapter, createUser, hasUxTestDatabase, uxDb } from "./pg-fixture";

const suite = hasUxTestDatabase ? describe : describe.skip;
const db = () => uxDb();

const RUNBOOK = readFileSync(new URL("../../../../docs/runbooks/member-access-emergency.md", import.meta.url), "utf8");
const MARKERS = [
  "CHAPTER_ID", "EXPECTED_SETTINGS_HASH", "OWNER_AUTHORIZATION_REF", "AUTHORIZED_BY", "AUTHORIZED_AT",
  "OPERATOR_USER_ID", "INCIDENT_ID", "REASON", "OBSERVED_RELEASE_SHA", "RESTORE_BY",
];
const AUDIT_KEYS = [
  "incidentId", "chapterId", "ownerAuthorizationRef", "authorizedBy", "authorizedAt", "operatorUserId", "reason",
  "observedReleaseSha", "expectedSettingsHash", "before", "after", "restoreBy",
];
// The seven authorization and incident markers (the ones the statement checks for blank and for unfilled).
const METADATA_MARKERS = [
  "OWNER_AUTHORIZATION_REF", "AUTHORIZED_BY", "AUTHORIZED_AT", "INCIDENT_ID", "REASON", "OBSERVED_RELEASE_SHA", "RESTORE_BY",
];
// Synthetic values, generated at run time: this pack contains no literal dates or times.
const AUTHORIZED_AT = new Date().toISOString();
const RESTORE_BY = `restore-by-${new Date().getTime()}`;

function sqlBlock(): string {
  const blocks = [...RUNBOOK.matchAll(/```sql\n([\s\S]*?)```/g)];
  expect(blocks, "the runbook must contain exactly one ```sql block").toHaveLength(1);
  return blocks[0][1];
}
function fill(sql: string, values: Record<string, string>): string {
  let text = sql;
  for (const [marker, value] of Object.entries(values)) text = text.split(`<<${marker}>>`).join(value);
  return text;
}

suite("MA-EMERGENCY-OFF runbook sql (real PostgreSQL)", () => {
  let operatorId: string;
  const values = (chapterId: string, hash: string, over: Record<string, string> = {}) => ({
    CHAPTER_ID: chapterId,
    EXPECTED_SETTINGS_HASH: hash,
    OWNER_AUTHORIZATION_REF: "MSG-OWNER-1",
    AUTHORIZED_BY: "Owner Name",
    AUTHORIZED_AT,
    OPERATOR_USER_ID: operatorId,
    INCIDENT_ID: "INC-1",
    REASON: "Members cannot open their profile links",
    OBSERVED_RELEASE_SHA: "abc1234",
    RESTORE_BY,
    ...over,
  });
  const run = (sql: string) => db().$queryRawUnsafe<Array<{ audit_id: string }>>(sql);
  const hashOf = async (chapterId: string) =>
    (await db().$queryRawUnsafe<Array<{ h: string }>>(`SELECT md5("settings"::text) AS h FROM "Chapter" WHERE "id" = '${chapterId}'`))[0].h;
  const settingsOf = async (chapterId: string) =>
    (await db().chapter.findUniqueOrThrow({ where: { id: chapterId }, select: { settings: true } })).settings;
  const auditRows = (chapterId: string) =>
    db().auditLog.findMany({ where: { chapterId, action: "MEMBER_ACCESS_EMERGENCY_OFF" } });

  beforeAll(async () => {
    operatorId = await createUser("SUPER_ADMIN");
  });
  afterAll(async () => {
    await db().$disconnect();
  });

  it("runbook_has_one_sql_block_with_every_marker", () => {
    const sql = sqlBlock();
    const found = [...new Set([...sql.matchAll(/<<([A-Z_]+)>>/g)].map((m) => m[1]))].sort();
    expect(found).toEqual([...MARKERS].sort());
    expect(RUNBOOK).toContain("Agents (AI assistants, automation, CI jobs) never run this procedure");
    const filled = fill(sql, values("c", "h"));
    // No marker is left. (The statement itself contains the two guard patterns '%<<%' and '%>>%', so "<<" alone is not a test.)
    expect(filled).not.toMatch(/<<[A-Z_]+>>/);
    // One statement only: no semicolon except the final one.
    expect(filled.trim().replace(/;$/, "")).not.toContain(";");
  });

  it("emergency_sql_flips_only_member_access_and_writes_audit", async () => {
    const id = await createChapter({ "ux.memberAccess": true, keep: 1, nested: { a: 1 } });
    const rows = await run(fill(sqlBlock(), values(id, await hashOf(id))));
    expect(rows).toHaveLength(1);
    expect(await settingsOf(id)).toEqual({ "ux.memberAccess": false, keep: 1, nested: { a: 1 } });
    const audit = await auditRows(id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      id: rows[0].audit_id,
      actorUserId: operatorId,
      actorRole: "SUPER_ADMIN",
      chapterId: id,
      entityType: "SETTINGS",
      entityId: id,
    });
    // Running it again changes nothing: the switch is already off and the settings hash moved on.
    expect(await run(fill(sqlBlock(), values(id, await hashOf(id))))).toHaveLength(0);
    expect(await auditRows(id)).toHaveLength(1);
  });

  it("stale_hash_changes_nothing", async () => {
    const id = await createChapter({ "ux.memberAccess": true, keep: 1 });
    const stale = await hashOf(id);
    await db().chapter.update({ where: { id }, data: { settings: { "ux.memberAccess": true, keep: 2 } } });
    expect(await run(fill(sqlBlock(), values(id, stale)))).toHaveLength(0);
    expect(await run(fill(sqlBlock(), values(id, "not-a-hash")))).toHaveLength(0);
    expect(await settingsOf(id)).toEqual({ "ux.memberAccess": true, keep: 2 });
    expect(await auditRows(id)).toHaveLength(0);
  });

  it("blank_authorization_changes_nothing", async () => {
    const id = await createChapter({ "ux.memberAccess": true });
    const hash = await hashOf(id);
    for (const marker of METADATA_MARKERS) {
      expect(await run(fill(sqlBlock(), values(id, hash, { [marker]: "   " }))), marker).toHaveLength(0);
    }
    // An operator id that is not a user, and a chapter whose switch is not on, also change nothing.
    expect(await run(fill(sqlBlock(), values(id, hash, { OPERATOR_USER_ID: "no-such-user" })))).toHaveLength(0);
    const off = await createChapter({ keep: 1 });
    expect(await run(fill(sqlBlock(), values(off, await hashOf(off))))).toHaveLength(0);
    expect(await settingsOf(id)).toEqual({ "ux.memberAccess": true });
    expect(await auditRows(id)).toHaveLength(0);
    expect(await auditRows(off)).toHaveLength(0);
  });

  it("unresolved_authorization_markers_change_nothing", async () => {
    // A marker left exactly as the runbook prints it is NOT blank, so the blank checks alone would let it through.
    const id = await createChapter({ "ux.memberAccess": true, keep: 1 });
    const hash = await hashOf(id);
    for (const marker of METADATA_MARKERS) {
      for (const left of [`<<${marker}>>`, "half-filled>>", "<<half-filled"]) {
        expect(await run(fill(sqlBlock(), values(id, hash, { [marker]: left }))), `${marker} ${left}`).toHaveLength(0);
      }
    }
    expect(await settingsOf(id)).toEqual({ "ux.memberAccess": true, keep: 1 });
    expect(await auditRows(id)).toHaveLength(0);
    // Control: the same chapter and hash with every marker filled does run, so the refusals above are the guard's doing.
    expect(await run(fill(sqlBlock(), values(id, hash)))).toHaveLength(1);
    expect(await settingsOf(id)).toEqual({ "ux.memberAccess": false, keep: 1 });
    expect(await auditRows(id)).toHaveLength(1);
  });

  it("audit_details_have_every_field", async () => {
    const id = await createChapter({ "ux.memberAccess": true });
    const hash = await hashOf(id);
    await run(fill(sqlBlock(), values(id, hash)));
    const [audit] = await auditRows(id);
    const details = audit.details as Record<string, unknown>;
    expect(Object.keys(details).sort()).toEqual([...AUDIT_KEYS].sort());
    expect(details).toEqual({
      incidentId: "INC-1",
      chapterId: id,
      ownerAuthorizationRef: "MSG-OWNER-1",
      authorizedBy: "Owner Name",
      authorizedAt: AUTHORIZED_AT,
      operatorUserId: operatorId,
      reason: "Members cannot open their profile links",
      observedReleaseSha: "abc1234",
      expectedSettingsHash: hash,
      before: true,
      after: false,
      restoreBy: RESTORE_BY,
    });
  });
});
````

Commands (PostgreSQL files need the scratch database; the first one does not):
```bash
npm run test:unit -- src/lib/ux/__tests__/creation-paths.test.ts
UX_TEST_DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:55441/sec2_ux_test npx vitest run --project db src/lib/ux/__tests__/new-chapter.pg.test.ts src/lib/ux/__tests__/activation-hold-creation.pg.test.ts src/lib/ux/__tests__/member-access-emergency.pg.test.ts
```
- **Red** (C6 code not written): `creation-paths.test.ts`: `Tests 2 failed | 2 passed (4)` (hook and fixture marker missing; the scan and the entry-point test already pass).
  `new-chapter.pg.test.ts` fails to load (`../new-chapter` missing). `activation-hold-creation.pg.test.ts` passes 3 and fails 1 (no hook yet, so the three held-chapter tests pass; the
  forged-settings test fails because the service still stores the forged `ux.` key: that is expected, paste it). `member-access-emergency.pg.test.ts` fails to load (the runbook file is
  missing, so no test runs).
- **Green:** `creation-paths.test.ts` `Tests 4 passed (4)`; the PG command `Test Files 3 passed (3)`, `Tests 14 passed (14)` (4 + 4 + 6), 0 skipped.
- Prerequisites the PG files rely on, written down because we could not run them: the scratch database has the canonical role defaults published by `bootstrapRoleDefaults()`
  (idempotent); `copyActiveRoleDefaults` runs before the hook (read in `provisionInTransaction`), so it never sees the hook's update; the migration-only
  guards of the provisioning tables are not required (see Plan gaps, NOT VERIFIED).

## 6. Commands

### 6a. The scratch database (local; throwaway; removed at the end)
Run in git-bash. The container is `--rm`, bound to your machine's loopback only, with its own throwaway password. It is the only database this pack touches.
```bash
docker run --rm -d --name pack16-pg -e POSTGRES_USER=fixture -e POSTGRES_PASSWORD=fixture -e POSTGRES_DB=sec2_ux_test \
  -p 127.0.0.1:55441:5432 postgres:15-alpine
until docker exec pack16-pg pg_isready -U fixture -d sec2_ux_test; do sleep 1; done
DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:55441/sec2_ux_test npx prisma db push --skip-generate ; echo "db push exit: $?"
```
- Type the URL literally, as above, for `db push`: never run it with a `DATABASE_URL` you did not type yourself (it creates tables).
- From now on every PostgreSQL command in this pack has the form
  `UX_TEST_DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:55441/sec2_ux_test npx vitest run --project db <files>`. Call that URL `$UX` below
  (the shell variable is for reading only; the commands in §5 spell the URL out).
- `postgres:15-alpine` is the image `docker-compose.yml` uses. The migration chain is NOT used to build this database (Plan gaps, item 3): `db push` builds the
  tables from `prisma/schema.prisma`.
- **N1c probe (evidence only, paste it in the card):** create a second empty database and try the migration chain once:
  ```bash
  docker exec pack16-pg createdb -U fixture probe_ux_test
  DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:55441/probe_ux_test npx prisma migrate deploy ; echo "migrate deploy exit: $?"
  ```
  We expect it to FAIL at the first migration (it alters a table, `ReportType`, that does not exist in an empty database). That failure is the evidence that
  the plan's "apply all 130 migrations from empty" step does not hold; paste the error and the exit code. If it unexpectedly succeeds, paste that instead and
  say so in the card. Either way you change nothing.
- At the very end: `docker stop pack16-pg`, then `docker ps -a --filter name=pack16-pg` must list no container.

### 6b. Every checkpoint ends with the same gate
Run each command on its own, in the worktree, and write down its exit code (`echo $?` right after it). All must exit 0. Paste the last line of each.
```bash
npm run lint
npx tsc --noEmit
```
plus that checkpoint's test commands (the ones in §5 for that checkpoint), plus, for **C3, C4 and C6** only (a route, a page or the creation service changed):
```bash
npm run build
```
Never run the whole unit suite (host capacity rule; the MR pipeline runs it). Don't edit, skip or loosen any test to make a gate pass. Then commit (§7).

| CP | Tests to run at the gate (commands are in §5) | Expected |
|---|---|---|
| C1 | helper + guard (node), smoke (db) | 7 + 10 passed; 1 passed, not skipped |
| C2 | contracts + registry + activation-hold (node), switches + activation-hold (db) | 9 passed; 12 + 5 passed |
| C3 | reserved-keys (node), bypass-locks (db), plus the regression command below | 3 passed; 2 passed; 0 failed |
| C4 | switch-routes + useUxArea + UxSwitchPanel + admin page | 16 passed (4 files) |
| C5 | writer-inventory + all-off (node), settings-writers (db) | 6 passed; 5 passed |
| C6 | creation-paths (node), new-chapter + activation-hold-creation + member-access-emergency (db), plus the regression command below | 4 passed; 14 passed; 0 failed |

**C3 regression command** (existing tests that the PUT, the PATCH and the schema change touch; don't edit any of them except the one mock edit of §4 C3e):
```bash
npm run test:unit -- "src/app/api/chapters/[chapterId]/__tests__/route.test.ts" "src/app/api/chapters/[chapterId]/__tests__/pin-response.test.tsx" "src/app/api/chapters/[chapterId]/__tests__/get-route.test.ts" "src/app/api/chapters/[chapterId]/settings/route.test.ts" "src/app/api/chapters/__tests__/route.test.ts" src/lib/__tests__/chapter-settings-merge.test.ts src/lib/roles/__tests__
```
Expected: 0 failed. Record the `Test Files` and `Tests` totals and that no file was reported as not found (a filter that matches nothing does not fail the command; count the files).
If `pin-response.test.tsx` fails after the mock edit, paste the failure; do not edit its assertions.

**C6 regression command** (the creation service and its callers; their route tests mock the service, so they only prove the routes still load):
```bash
npm run test:unit -- src/lib/roles/__tests__ "src/app/api/chapters/__tests__/route.test.ts" src/app/api/public/signup/__tests__/checkout.test.ts
```
Expected: 0 failed. The existing PostgreSQL tests of the provisioning service (`src/lib/roles/__tests__/chapter-provisioning.pg.test.ts`,
`src/app/api/chapters/__tests__/provisioning.pg.test.ts`) need their own fixture variables and are not run by this pack (Plan gaps, item 22).

### 6c. Local simulation of the CI job (run once after C6, before the mutation proofs)
This is what the `ux-postgres-tests` job does. It must print `assert-ux-pg-ran: OK`:
```bash
mkdir -p .ci
UX_TEST_DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:55441/sec2_ux_test npx vitest run --project db --maxWorkers=2 --reporter=default --reporter=json --outputFile=.ci/ux-pg.json src/lib/ux/__tests__/
node scripts/ci/assert-ux-pg-ran.mjs .ci/ux-pg.json ; echo "guard exit: $?"
```
Expected: `Test Files 8 passed (8)`, `Tests 39 passed (39)`, `guard exit: 0`. Then run the guard once on a report from a run WITHOUT the variable
(`npx vitest run --project db --reporter=json --outputFile=.ci/ux-pg-skipped.json src/lib/ux/__tests__/`): the guard must exit 1. Delete `.ci/` afterwards (it is untracked; `git status --short` must show no new file).
Source-verified, not run: Vitest 4.1.4's JSON reporter emits the fields the guard reads (`numTotalTests`, `numPendingTests`, `numFailedTests`, `testResults[].assertionResults[].title|fullName|status`).
If the real report differs and the guard rejects a good run, that is BLOCKED (do not edit the guard to match without us).

### 6d. Mutation proofs (on the C6 commit, one at a time; M1 to M7)
Each proof shows that a guard really guards. Before each: `git status --short` prints nothing. After each: restore with `git checkout -- <the one file>` and `git status --short`
prints nothing again. Paste: the failing output (it must name the listed tests), then the restored green output.

| # | Mutate (delete or change only this) | Run | Must fail |
|---|---|---|---|
| M1 | `src/lib/ux/switches.ts`: delete the writer's activation-hold branch, the block `if (after && isActivationHeld(area)) { ... }` inside the loop of step 4, and leave `ACTIVATION_HELD_AREAS` unchanged | db: `activation-hold.pg.test.ts` and `activation-hold-creation.pg.test.ts` | the operator-refusal and held-creation assertions: `operator_turn_on_is_refused_while_held`, `creation_origin_is_kept_off_without_failing`, and the held-chapter tests of `activation-hold-creation.pg.test.ts` |
| M2 | `src/lib/ux/switches.ts`: delete the line `if (!after && MONOTONIC_AREAS.has(area)) throw new UxSwitchRefusedError("FORWARD_ONLY");` | db: `switches.pg.test.ts` | `member_access_cannot_be_turned_off_by_the_ordinary_writer` |
| M3 | `src/app/api/chapters/[chapterId]/route.ts`: delete the 3-line `await tx.$queryRaw(Prisma.sql...FOR NO KEY UPDATE...)` statement of the PUT transaction | db: `bypass-locks.pg.test.ts` | `pin_write_cannot_erase_the_switch` |
| M4 | `src/app/api/chapters/[chapterId]/settings/route.ts`: delete the `if (hasReservedSwitchKey(body)) { ... }` block | `npm run test:unit -- src/lib/ux/__tests__/reserved-keys.test.ts` | `settings_patch_cannot_set_ux_keys` |
| M5 | `src/lib/roles/chapter-provisioning.ts`: delete the `await applyNewChapterMemberAccess(tx, { ... });` statement | `creation-paths.test.ts` (node) and db: `new-chapter.pg.test.ts` | `provisioning_calls_the_member_access_hook_once_on_the_fresh_path_only`; `fresh_creation_turns_member_access_on_with_audit_linked_to_receipt`, `caller_supplied_false_still_ends_true` |
| M6 | `src/lib/ux/new-chapter.ts`: add the line `// tx.chapter.update({ data: { settings: next } });` at the end | `npm run test:unit -- src/lib/ux/__tests__/writer-inventory.test.ts` | `unlisted_switch_or_settings_writer_fails` |
| M7 | `src/lib/ux/registry.ts`: change the first line of `isUxAreaOn` back to `if (!BUILT_AREAS.has(area)) return false;` (the read-side hold removed) | `npm run test:unit -- src/lib/ux/__tests__/activation-hold.test.ts` and db: `activation-hold.pg.test.ts` | `the_hold_makes_the_area_read_as_off`; `a_stray_true_reads_as_off_and_is_not_refused` |

M5 note: with M5 applied `new-chapter.pg.test.ts` needs the scratch database. The commit does not change; M1-M7 are never committed.
M1 and M7 change production code on purpose. Emptying the set in `activation-hold.ts` is deliberately NOT one of the mutations: it would fail the tripwire tests at their
set-up assertions before any containment code runs, so it proves nothing about the writer. The tripwire tests are the proof that a lift is noticed, and SEC-R rewrites them.

### 6e. The final checks (after M1-M7, on the C6 commit, before the PROOF file)
```bash
git status --short                                                         # prints nothing
git diff --name-only gitlab/next...HEAD | grep -E '^(prisma/|package(-lock)?\.json$)'   # prints nothing (no schema, migration or dependency change)
git diff --name-only gitlab/next...HEAD | wc -l                           # 44
git grep -n -F 'activation-hold' -- src/lib/ux/switches.ts                 # the import is there
git grep -c -F 'ACTIVATION_HELD_AREAS' -- src/lib/ux/activation-hold.ts    # src/lib/ux/activation-hold.ts:2
```
Then run the §6c simulation once more (it must still print `assert-ux-pg-ran: OK`), and `docker stop pack16-pg`.

### The PROOF section: create `docs/sec2/SEC-2-PROOF.md` (commit 7)
New directory `docs/sec2/`. Fill every field with pasted output (don't summarise):
```markdown
# SEC-2 proof (Member Access switch, ux.memberAccess)

- Branch: feat/sec2-member-access-switch, branched from gitlab/next at b50071e3a2ba1cea72fbfc8c880f26912d05c0a1 (`git rev-parse gitlab/next` printed that)
- Checkpoint SHAs (full 40 characters): C1 <..>  C2 <..>  C3 <..>  C4 <..>  C5 <..>  C6 <..>
- The checks below ran on the C6 SHA unless a row says otherwise. Machine: <...>; `node -v`: <...>
- Containment: ux.memberAccess cannot be turned on by any path in this MR (activation hold in src/lib/ux/activation-hold.ts); see tests `activation-hold*`.

## Gate exits per checkpoint
| CP | lint | tsc | tests | build | last line of the test output |
|---|---|---|---|---|---|
| C1 | 0 | 0 | 0 | n/a | ... |
(one row each for C2 to C6; build is `n/a` for C1, C2 and C5)

## Counts
Node and DOM tests: 55 in 13 files. PostgreSQL tests: 39 in 8 files. Per file: <the list from the card, each "passed">.

## Scratch database
`db push` exit: <..>. N1c probe (`migrate deploy` on an empty database), exit and error: <..>.

## Local CI simulation (§6c)
<pasted: Test Files / Tests lines, the guard line, the skipped-run guard exit 1>

## Mutation receipts (§6d)
M1 <failing output> / restored <..>   M2 ...   M3 ...   M4 ...   M5 ...   M6 ...   M7 ...

## Final checks (§6e)
<pasted output of the five commands>

## What these tests prove, and what they do not
They prove the writer, the locks, the closed bypasses and the hold on a throwaway PostgreSQL 15 built with `db push`. They do not prove the production
database (its migration-only triggers and constraints), the staging screens, mail, or that the CI runner can start a PostgreSQL service
(the MR pipeline job does). Human steps are listed in the MR card.
```

## 7. Commit, push, MR
Seven commits, in this order, because the PROOF has to name the checkpoint SHAs. Each checkpoint commit contains exactly the files that checkpoint creates or edits (§3 column CP) and nothing else.

| # | Files | Commit message (exact) |
|---|---|---|
| 1 | C1 | `test(sec2): owned PostgreSQL proof - helper, ux-postgres-tests CI job, guard script, smoke test (SEC2-N1)` |
| 2 | C2 | `feat(sec2): ux.memberAccess registry, activation hold and the one audited switch writer (T1, T5)` |
| 3 | C3 | `fix(sec2): refuse ux keys in generic settings input and run the chapter PUT under the lock (T7)` |
| 4 | C4 | `feat(sec2): switch API, useUxArea hook and Super Admin panel (T25, T27)` |
| 5 | C5 | `test(sec2): chapter settings writer inventory and switch preservation proofs (T29)` |
| 6 | C6 | `feat(sec2): new-chapter hook (held), creation-path guard, emergency runbook and its SQL test (N3, N4)` |
| 7 | `docs/sec2/SEC-2-PROOF.md` only | `docs(sec2): SEC-2 proof at <C6 short SHA>` |

- After each commit check `git show --stat HEAD` lists only that checkpoint's files. Never `git add -A` (the worktree may hold `.ci/` output or other untracked files).
- If a gate fails and you fix code, add a NEW commit `fix(sec2): <what>` on top (never amend, never rebase). The checkpoint SHA that the PROOF cites for a checkpoint is the last commit that touched it,
  and the mutation proofs and final checks (§6d, §6e) are redone on the last code commit.
- Push: `git push gitlab feat/sec2-member-access-switch`. Open the MR:
  - **Source** `feat/sec2-member-access-switch`, **target `next`** (the GitLab form may default to another branch; change it). Never `main`, never a `hotfix/*` branch.
  - Title: `SEC-2: Member Access switch (ux.memberAccess), owned PostgreSQL proof, closed settings bypasses, activation held`
  - Description: the acceptance card (§8), then the merge-rules checklist (§8b), then this block, copied as is:
    ```
    Notes for reviewers
    - Deploys inert. No migration, no prisma/ change, no dependency change. ux.memberAccess cannot be turned on by the panel, the API or a new chapter:
      the activation hold (src/lib/ux/activation-hold.ts) refuses an operator, keeps new chapters off and makes a stray true read as off. SEC-R lifts it (one production file plus three hold test files).
    - The new CI job ux-postgres-tests builds its database with prisma db push (the migration chain cannot be applied to an empty database). Adding a CI job also
      triggers ppt-service-pytest and deploy-helpers-test on this MR; that is expected.
    - Fresh-chapter hook runs on both creation entry points (POST /api/chapters and the public checkout) through provisionChapterOnce, which also drops any ux. key from the settings it stores.
    - The emergency runbook SQL is executed by member-access-emergency.pg.test.ts. Agents never run it.
    - Not independently releasable: with the switch on and no member credential yet, nothing protects a profile; SEC-3 to SEC-5 and SEC-R come first.
    ```
  - With glab, if you use it: `glab mr create --source-branch feat/sec2-member-access-switch --target-branch next --title "SEC-2: Member Access switch (ux.memberAccess), owned PostgreSQL proof, closed settings bypasses, activation held" --draft`,
    then `glab mr update <MR id> --ready --label status::ready-to-merge` only once every card line you own is complete.

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA** (the PROOF commit), including the job `ux-postgres-tests`;
2. the acceptance card (§8) is in the MR description with card lines 1 to 14 filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR (set it only after lines 1 to 14 are complete);
4. the merge-rules checklist (§8b) is in the MR description with your lines ticked.

You don't need to ask anyone for a review or an approval, and you don't collect the human evidence listed under §8 (the review team records it). Our review job picks the MR up, runs the independent and the security review on your exact head SHA, and merges it into `next` in the next window.
If we need changes, we post them as MR comments tied to a card line; fix them and push. A new push means we review the new head again. **Do not merge, do not set auto-merge, do not rebase after review starts.**

## 8. Acceptance card (copy into the MR description and fill in every line)
```
PACK 16 (SEC-2: Member Access switch) acceptance card
Branched from (gitlab/next SHA): ________
Head SHA (PROOF commit): ________   Pipeline: #____ success on this head: yes/no
Checkpoint SHAs: C1 ____ C2 ____ C3 ____ C4 ____ C5 ____ C6 ____
[ ] 1. Base check (pack §2): `git rev-parse gitlab/next` printed b50071e3a2ba1cea72fbfc8c880f26912d05c0a1 (paste the command and its output)
[ ] 2. `git diff --name-only gitlab/next...HEAD` pasted: exactly the 45 files of pack §3; and the command of §6e that greps for prisma/ and package files printed nothing
[ ] 3. C1: red outputs (helper 7 failed to load, guard 10 failed, smoke failed to load), green outputs (7 + 10 passed; smoke 1 passed NOT skipped), the same smoke command without UX_TEST_DATABASE_URL showing it skipped,
       the `db push` exit code, and the N1c probe output with its exit code (§6a)
[ ] 4. C2: red and green for the 3 node files (9 passed) and the 2 PostgreSQL files (17 passed, 0 skipped)
[ ] 5. C3: red and green for reserved-keys (3) and bypass-locks (2; the red names which test failed and why); the C3 regression command of §6b with 0 failed and its file totals; `git diff -w` of the chapter PUT route pasted (the update arguments appear unchanged)
[ ] 6. C4: red and green for the 4 files (16 passed); `git diff` of the admin page pasted (6 inserted lines: the import, and the block with its blank line)
[ ] 7. C5: writer-inventory + all-off (6 passed), settings-writers (5 passed, 0 skipped); paste the scan result line of the inventory test if it differs from the list (it must not)
[ ] 8. C6: creation-paths (4 passed), the three PostgreSQL files (14 passed, 0 skipped); the C6 regression command of §6b with 0 failed
[ ] 9. Gates (§6b) for C1 to C6: the table of exit codes and last lines (lint, tsc, tests, and build for C3, C4, C6), all 0
[ ] 10. Local CI simulation (§6c): `Test Files 8 passed (8)`, `Tests 39 passed (39)`, `guard exit: 0`, and the skipped run with `guard exit: 1`
[ ] 11. Mutation proofs M1 to M7 (§6d): each failing output naming the tests, each restored green output, `git status --short` empty after each
[ ] 12. `docker ps -a --filter name=pack16-pg` pasted empty; `docs/sec2/SEC-2-PROOF.md` committed (the PROOF section of §6) and `git show --stat HEAD` pasted showing only that file
[ ] 13. Pipeline: the MR pipeline is green on the head SHA, and the job `ux-postgres-tests` ran (paste its link and the lines `Test Files 8 passed (8)`, `Tests 39 passed (39)` and `assert-ux-pg-ran: OK` from its log).
        If the runner could not start the postgres service, write `BLOCKED: runner` and the job error; the review team decides (human step 1)
[ ] 14. Files outside pack §3 changed: "none"; package.json / package-lock.json / prisma/ unchanged; the "Notes for reviewers" block (pack §7) is in this description
[ ] 15. (we do this, after merge; no data is created) the Member Access panel on an existing staging chapter shows Off; Turn On answers with the held message and the panel and audit log are unchanged;
        the panel works by keyboard with visible focus, at 360 px width, light and dark. The fresh-chapter case is proven by `activation-hold-creation.pg.test.ts` in the MR job.
        Tester cards TC-SEC2-A and TC-SEC2-B are NOT run now (security release)
```

### Human steps (the review team does these; none is yours)
| # | Step | Who |
|---|---|---|
| 1 | Confirm the GitLab runner can start a `postgres:15-alpine` service reachable as host `postgres` (the green `ux-postgres-tests` job on the MR head is the evidence; if the job cannot start the service, card line 13 is BLOCKED and the team decides) | GitLab operator / review team |
| 2 | Approve the wording of the Super Admin panel (§4 C4c is draft) (a merge condition) | the owner, asked by the review team |
| 3 | Rehearse the emergency runbook on a throwaway database built as in §6a (never a copy of staging or production data); the test runs the same SQL, and a person must also read and follow the document once. Required before SEC-R lifts the hold; not a merge condition for this MR | a human operator named by the owner, not Khushi and not an agent |
| 4 | Independent review and security-focused review of the head SHA, and the merge through the gate (merge conditions) | review agents (replaces the plan's per-MR owner `APPROVED` line) |
| 5 | Staging check after merge (card line 15), on an existing staging chapter; no staging data is created | review team |
| 6 | Tester cards TC-SEC2-A and TC-SEC2-B (turn it on, see it on) | moved to the security release (SEC-R) because the activation hold is in force |
| 7 | Before SEC-R lifts the hold: a read-only count, on staging and on production, of chapters whose settings contain `ux.memberAccess` (expected 0) | the owner or a person the owner names; agents only prepare the query |

**Merge conditions.** Before merge, the review team records the owner's wording approval (step 2), the independent review and the security review (step 4), each against the current head. Missing evidence blocks merge.
The rehearsal receipt of step 3 is not a merge condition for this MR; it is required before SEC-R lifts the hold. Khushi completes card lines 1-14 before applying `status::ready-to-merge`; card line 15 remains the review team's after-merge work.

### 8b. Merge-rules checklist (from KHUSHI-MERGE-RULES; copy it under the card)
Our review agents (not Sasha) review and merge through these gates; the lines marked "(us)" are ours, not yours.
```
[ ] Pipeline green on head <sha>
[ ] (us) Review by another agent posted: <link>   [ ] (us) Security review (authorization / DB writes / new audit rows): <link>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-14 above (unit, page, hook tests in CI; PostgreSQL suite on my machine and in the ux-postgres-tests job)
[ ] status::ready-to-merge label
[ ] (us) Branch up to date with next; if `next` moved, do nothing and write `next moved: <sha>`; we merge `next` in.
[ ] (us) Gate decision to merge <sha>
[ ] (us) Merged head SHA: ________; staging health shows that SHA before another merge.
```

## 9. What "done" means
All of these are true:
- the MR is open from `feat/sec2-member-access-switch` to `next`, with seven commits in the order of §7;
- its pipeline is green on the head SHA, and the job `ux-postgres-tests` ran the PostgreSQL tests (not skipped);
- card lines 1 to 14 are filled with pasted evidence (the PostgreSQL lines with real, non-skipped runs), and the §8b lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- no file outside §3 is changed, and nothing under `prisma/` or in the package files.

Anything less is **not done** and not ready to merge: the review job marks it CHANGES NEEDED.

## If you get stuck
- **Controller Preflight (before assignment, not yours):** Supply working shared dependencies installed with npm ci and a working disposable PostgreSQL container before assigning this pack. Otherwise record BLOCKED in the controller queue; do not assign a build that cannot execute its gates.
- **A line number or quoted text doesn't match:** search for the quoted code text and carry on. The code text is the source of truth. If it is not there at all, stop (next bullet).
- **Base moved (`git rev-parse gitlab/next` is not b50071e3...):** don't adapt the code yourself. Put `BLOCKED: base moved` at the top of a draft MR description with the output, push nothing else, take the next READY pack.
- **No Docker, or the scratch database won't start / `db push` fails:** fill the PostgreSQL card lines with `BLOCKED: <full error>` (or `BLOCKED: no Docker`), do everything else, push, and open the MR as a draft. We run the PostgreSQL files and decide.
- **A PostgreSQL test fails because a table, trigger or constraint that only the migrations create is missing** (the scratch database is built with `db push`): paste the error as BLOCKED. Don't edit a migration, don't hand-create objects in the scratch database to make it pass, don't change the test.
- **A PostgreSQL test hangs or times out** (the concurrency tests wait until Postgres reports a blocked writer and give up after the helper's built-in limit): paste the output as BLOCKED; never raise timeouts or remove the blocked-writer check.
- **`pin_write_cannot_erase_the_switch` or `settings-writers.pg.test.ts` gets 403 or 400 from a route:** paste the response body as BLOCKED (we could read but not run `authorizeChapterAction` and the slide-sections request bodies). Don't change a route to make it pass.
- **A vitest filter matched no file** (the run still exits 0 for the other filters): count the files in the output against the table in §6b; a missing file is a failure.
- **`assert-ux-pg-ran` rejects a good run, or says the smoke test is missing:** BLOCKED with the JSON report attached (Plan gaps, NOT VERIFIED). Don't edit the guard.
- **The inventory scan reports other files or counts than the list:** don't edit the list to match. BLOCKED with the scan output (a writer may have been added upstream: base moved).
- **A test outside the new files fails in the MR pipeline** (for example a provisioning test whose fake transaction lacks something the new hook calls): paste the job output as BLOCKED; don't edit that test.
- **TypeScript or ESLint complains about the test helpers:** compare with the pattern in `src/app/api/chapters/[chapterId]/slide-definitions/layout/__tests__/layout.pg.test.ts`; don't add `any` and don't disable a rule. If it still fails, BLOCKED with the output.
- **Any test can't pass with the §4 code after a real attempt:** push what you have, put `BLOCKED` at the top of the MR description with the exact failing test name and full error output, and keep diagnosing.
- Don't change the design (error codes and texts, the evidence limits, the lock statement, the check order of the writer, which files) to make a test pass.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Read at `b50071e3` with `git show` / `git grep`. What could be run in memory was run with `node` (helper, guard script, writer with a fake transaction, scanner on a copy of the tree
plus this pack's edits, the creation-path test on that copy, and the runbook SQL on a throwaway `postgres:15-alpine` container with a minimal copy of three tables). The main checkout's
`node_modules` is a stub, so Vitest, Zod, Prisma, TypeScript and React could not run: every test file below is **unrun** except where §4/§5 says otherwise.

1. **One MR, 27 build tasks, 7 gates (plan) -> one pack, six checkpoint commits plus a PROOF commit.** Each checkpoint is a plan group and ends with its own gate. The plan's per-MR final gate "SEC2-FINAL" (full unit suite, `ux-postgres-tests`, build, rebase and `ready for approval`) is replaced by: the MR pipeline runs the full suite, and the pack forbids rebasing after review starts; the plan's rebase step (C2-FIX F6) is the review team's, because a rebase voids a review.
2. **Containment (owner decision; Astra: prevent both manual and fresh-chapter activation, structurally), amended after review.** Added to the plan: `src/lib/ux/activation-hold.ts`, the hold branch inside the writer, and the same hold in the reader `isUxAreaOn` (§1, §4 C2). Operator turn-on is refused with `ACTIVATION_HELD` (HTTP 409); the `creation` origin keeps the switch off without throwing and without a settings write or audit row; provisioning drops every `ux.` key from the settings it stores, so a forged command cannot create an enabled chapter. The hook is wired in now, so the lift (SEC-R) changes one production file (it empties the set) and, in the same commit, rewrites three hold test files: `activation-hold.test.ts`, `activation-hold.pg.test.ts` and `activation-hold-creation.pg.test.ts` (their set-up assertions fail the moment the set is empty). Every chapter created between this merge and SEC-R has no `ux.memberAccess` key and no switch audit row; it is an existing chapter for SEC-5 and SEC-R (copy report and per-chapter activation), not a born-on chapter, and the hook never retrofits it, so the plan's step "born On ... need no historical classification" does not hold for those chapters. A `true` written outside the writer (by hand, from a restored dump, by a writer we missed) is stored but reads as off while the hold is in force; SEC-R must first run a read-only count of chapters whose settings contain `ux.memberAccess` (expected 0; human step 7) to see what turns on at the lift. The plan's tester cards TC-SEC2-A/B cannot pass while the hold is in force and move to SEC-R. The panel is unchanged from the plan, so on staging its Turn On button always fails with the hold sentence; the GET response of route #1 has no field for the hold (a binding contract for SEC-3 and Lane B), and its `values["ux.memberAccess"]` reads false while the hold is in force.
3. **`prisma migrate deploy` cannot build an empty database at the base** (the first migration alters `ReportType`, which does not exist; facts finding 3; ROADMAP:43). Plan tasks N1b/N1c are replaced: the CI job and the scratch database use `prisma db push --skip-generate`, and N1c becomes an evidence-only probe that is expected to fail (§6a). The smoke test keeps the plan's name `ux_database_is_migrated_and_owned` (the guard script and later packs look for it) although the database is `db push`-built.
4. **The plan's vitest arguments are globs; Vitest arguments are substring filters.** `"src/lib/ux/**/*.pg.test.ts"` would select nothing. The job runs `npx vitest run --project db ... src/lib/ux/__tests__/` and the pack names whole paths. Consequence: every PostgreSQL test of this pack lives in `src/lib/ux/__tests__/` (the settings-writer, creation and runbook tests too), or the CI job would not select it. SEC-3's `.postgres.test.ts` files need their own path in the job; that pack must extend it.
5. **openssl:** the plan's before_script copies cache variables and installs; `.node-setup` already does `apk add --no-cache openssl`, `npm ci` and `prisma generate`, so the job extends it and overrides nothing.
6. **T7c: Zod strips unknown keys,** so the settings PATCH schema alone would answer 200 and drop a `ux.` key. The route checks the raw body before parsing (400 with the sentence), and the merge entry point throws `ReservedSwitchKeyError` as defence in depth. Reserved means: a plain object with an own key starting `ux.`, case-sensitive; `UX.memberAccess`, `ux`, and a nested `{ ux: { memberAccess: true } }` are NOT reserved (the tests pin this). A nested `ux.` key inside `settingsTabVisibility` is not a switch key and is not checked.
7. **N3a: after T7a `parseChapterProvisioningCommand` rejects `ux.` keys,** so the "caller supplied false" test builds the command by hand (spread plus `requestHash: hashChapterProvisioningRequest(...)`, exported at `chapter-provisioning-contract.ts:131`). `bindChapterProvisioningAuthority` does not re-parse `input`, so a forged command reaches the service, and at base `createFreshChapter` stores `command.input.settings` as given: a forged `true` would create an enabled chapter and bypass the hold. The pack therefore filters every `ux.` key out of the stored settings (§4 C6b, edit 1; in-memory check with `node`: the filter keeps ordinary keys, `UX.x` and a nested `ux` object, and drops `ux.memberAccess` and `ux.`). With the hold in force a forged `true` or `false` leaves no `ux.` key at all (test `held_creation_ignores_forged_switch_settings_under_both_authority_kinds`); with the hold lifted the hook sets the key `true` (test `caller_supplied_false_still_ends_true`).
8. **Lock mode:** the plan cites `chapter-profile-review-policy.ts:45` as the precedent for `FOR NO KEY UPDATE`, but that line is `FOR UPDATE`. The precedent for `FOR NO KEY UPDATE` is `slide-sections/route.ts:64` and `slide-definitions/layout/route.ts:88`; the pack uses that statement. The review-policy writer keeps its `FOR UPDATE`; the two modes conflict with each other, so serialization holds.
9. **`recordAuditLog` swallows errors** (`audit-logger.ts:56-58`) and uses the global client, so the writer uses `tx.auditLog.create`. A failed audit insert aborts the transaction (test `audit_failure_rolls_back_switch`).
10. **T7b: the chapter PUT** now reads, validates and writes inside one transaction after the lock; the fee recalculation, change list, e-mail and response stay after commit. This breaks the Prisma mock of the existing `pin-response.test.tsx` (it has no `$transaction`/`$queryRaw`); the pack edits only that mock and no assertion. A missing chapter still answers 404 before body validation.
11. **Zod 4 pitfalls in route #1:** `z.partialRecord(z.enum(...), z.boolean())` (a plain `z.record` with an enum key is exhaustive) and `z.string().uuid()` (checks version bits, so tests use `randomUUID()`). Source-verified in the pinned Zod 4.3.5 source (not run): the refinement chain is supported and `partialRecord` rejects an unknown enum key; the writer also rejects unknown switches with 422.
12. **Plan silent, choices made:** (a) a missing chapter row -> `UxSwitchNotFoundError`, HTTP 404; (b) an unknown or missing acting user -> `UxSwitchInvalidError`, HTTP 422 (audit columns need the user row); (c) `kept`, `origin` and `actor` are stored in each audit row's `details` (the plan lists only `area, before, after, requestId, payloadHash, evidenceRefs`) so a replay returns the SAME receipt; (d) a request that changes nothing writes nothing and is not replay-recorded, so a repeat of it can produce a different receipt after the state has changed; (e) evidence is required only when a switch really turns on; (f) the check order inside the writer is replay -> forward-only (turning `ux.memberAccess` off is refused even when it is already off) -> already-in-that-state -> hold -> evidence; (g) a `null`, array or text `settings` value is treated as `{}`; (h) a `member` actor is refused.
13. **Route #1 GET has no hold field** (its shape is unchanged; while the hold is in force `values["ux.memberAccess"]` reads false because the reader applies the hold) and returns `{ data: { chapterId, values, lastChange } }`; `lastChange` is `{ area, at, actorName, evidenceRefs, origin } | null` (the plan names "time, actor name, evidenceRefs, area"; `origin` is added so the panel can show the creation line).
14. **T29a scanner:** text scan, tripwire not parser (a write through a renamed delegate is invisible). At the base it finds 7 files / 10 sites; with `switches.ts` 8 / 11. `whatsapp-settings/route.ts` is a known false positive (the word `settings` in a log text) and is listed as `no-settings-write`. The plan's `merge-under-lock` class is `merge-serializable` here (the merge helper takes no row lock; it uses Serializable and retries). The `script` class is unused: no script writes `settings`. `worker/src/__tests__/claim-fence.native-pg.test.ts:56` is a test and excluded.
15. **T29d: neither `scripts/set-seat-scenario.cjs` nor `scripts/generate-migration-master-layouts.ts` writes `settings`,** so no header comment is added to either (plan: "only if they overwrite settings"). The voucher fixture gets the plan's creation-path comment (C6).
16. **Plan owner steps replaced by agent gates:** the per-MR owner `APPROVED <task-id> <sha>` comment is replaced by the review team's gate decision (STATUS decision record). The owner's approval of the panel wording stays a human step (human step 2).
17. **The hold also affects the public checkout:** the hook runs inside `provisionChapterOnce`, so both entry points are covered by the same code; the PostgreSQL files exercise both authority kinds (`ADMIN_USER` and `ONBOARDING_ATTEMPT`). The plan's source assertion "both entry points call the provisioning service" is the node test `both_entry_points_call_the_provisioning_service`.
18. **`useUxArea(area)` has no chapter argument** (spec signature), so it reads `useChapterContext().selectedChapterId`; the panel takes `chapterId` and uses `useUxSwitches`/`useChangeUxSwitches` from the same hook file. Error or loading state returns `on: false`.
19. **Existing PostgreSQL tests gate on their own variables;** these gate on `UX_TEST_DATABASE_URL` and skip when it is absent (so `npm run test:db` still works for others). A skip is not proof: the card requires non-skipped runs and the CI guard fails on skips.
20. **Files added beyond the plan:** `src/lib/ux/__tests__/pg-fixture.ts` and `provisioning-fixture.ts` (shared PostgreSQL helpers, not test files), `reserved-keys.test.ts` and `bypass-locks.pg.test.ts` (the plan puts T7a/T7c in `switch-routes.test.ts` and T7b/T7d in `switches.pg.test.ts`; split so each checkpoint creates its own files and does not edit an earlier one), `activation-hold.test.ts`, `activation-hold.pg.test.ts` and `activation-hold-creation.pg.test.ts` (containment), `ux-switches/route.ts` tests in `switch-routes.test.ts` (C4). T5c (`concurrent_switch_and_settings_writes_keep_both_keys`) and T7d overlap; T7d additionally asserts that the Serializable PATCH retried once.
21. **Helper and guard are stricter than the plan on purpose:** the helper also refuses a host override in the query string (`?host=`, `?hostaddr=`) and more than one `@`, and normalises the IPv6 form `[::1]` and upper case (the WHATWG parser keeps the brackets and does not lower-case a non-special scheme); the guard also checks per-test statuses, failed suites and `numTodoTests`.
22. **Existing provisioning PostgreSQL tests** (`src/lib/roles/__tests__/chapter-provisioning.pg.test.ts`, `src/app/api/chapters/__tests__/provisioning.pg.test.ts`) now execute the hook when someone runs them with their own fixture databases. They are not run by this pack or by CI: this is the plan's Gate 6 deferral, recorded on purpose. NOT VERIFIED that they still pass; the review team runs them before SEC-R.
23. **The plan's "SEC2-FINAL" rebase and the migration rules do not apply:** this pack has no migration, so the migration timestamp rule and `down.sql` text do not apply (SEC-3A owns `000200_sec3_member_access`).
24. **CRLF:** the blobs at the base are LF; on Windows the working tree may be CRLF through `core.autocrlf`. Edit with an editor that keeps the file's line ending. The new files in this pack are LF.
25. **Staging checks:** none is possible for Khushi (no staging writes). The review team's check (card line 15) needs a staging deploy of the merge and writes no staging data: it uses an existing staging chapter, and the fresh-chapter case is proven by `activation-hold-creation.pg.test.ts` in the MR job.
26. **Plan §5 row 1 (SEC-1 merged first) is not a precondition here** (the index says this pack depends on nothing). N1b's `glab ci lint` proof is replaced by the MR pipeline. T29a's `symbol` field is replaced by `sites`. T27a step 3 (keyboard, 360 px, dark) moves to the review team's staging check (card line 15).
27. **Plan coverage account (tasks and gates).** Covered: N1a, N1d; T1a/b; T5a-c; T7a-d; T25a/b; T29a-c; N3c/d. Changed: N1b/c, T27a/b, N3a/b, N4a/b. Not fully covered: T29d's all-off response proof (covered by the corrected detector and the complete-response comparison of §5 C5b; the screenshot version, plan OFF-E, is not part of this pack). Gates 1/2 use final-pipeline evidence; Gate 3 omits the existing settings-merge tests (the C3 regression command of §6b now includes `src/lib/__tests__/chapter-settings-merge.test.ts`); Gate 4 is covered; Gate 5 needs the corrected all-off proof; Gate 6 defers the existing provisioning PostgreSQL tests (item 22); FINAL changes full-suite ownership and rebasing (item 1). TC-SEC2-A/B move to SEC-R. N1b requires a valid GitLab CI Lint receipt: the receipt is the MR pipeline itself (GitLab lints the configuration when it creates the pipeline, and card line 13 records the pipeline and the job).

**Source-verified (read in the pinned sources and at the base, not run):** Zod supports the refinement chain and rejects unknown `partialRecord` enum keys; Vitest emits the reporter fields used here. Authorization fixtures, slide request shapes, and copy-before-hook ordering match the base. Runner service capability and complete runtime execution remain unverified. No-op requests are not replay-recorded and can produce a different receipt after state changes.

**NOT VERIFIED (consolidated; each is safe either way as described in its section):**
- The runner can start the `postgres:15-alpine` service as host `postgres` (the `ux-postgres-tests` job on the MR is the evidence). There is no `services:` precedent in the repo; the tds-infra runner plan uses a docker executor, which supports services.
- The guard script's reading of Vitest 4.1.4's JSON report (`fullName` vs `title`; `numPendingTests`, `numFailedTestSuites`): source-verified, and checkable read-only from any `unit-tests` artifact `.ci/unit-tests.json`.
- Every SEC-2 PostgreSQL test runs on a `db push`-only database (migration-only triggers and constraints are guards, not requirements); if one is missing the test fails and is BLOCKED.
- Complete runtime execution of the test files: all Vitest, React and Prisma behaviour (none could run here), including the Serializable PATCH retrying exactly once in `settings_patch_and_switch_write_interleave_both_orders`.
