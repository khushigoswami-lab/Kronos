# Task pack 06: SEC-1 phase 5: the recovery procedure, the correction-authorization tests and the offline staging pack, first checkpoint (SEC1-T13a..T14G)

For: Khushi. Written by the Kronos review session (Opus). Risk: Medium (two documents that a human operator will follow
on staging, plus mocked tests; no production code changes). Our review job merges your MR into `hotfix/sec1` in the next
window after review, not into `next` or `main`.

Target: see 00-INDEX.md

**Start rule:** don't start until our message says **pack 05's MR is merged into `hotfix/sec1`** and names the
`hotfix/sec1` SHA to branch from. Packs 02, 03, 04 and 05 were written in parallel; this pack assumes all four are merged
before it starts, and nothing below depends on their code except the base checks in §2. Until our message arrives, read
this pack but don't create branches or push anything.

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see in the
code, follow **"If you get stuck"** at the end; don't guess.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup, pack-02..05 checks and the baseline test counts | §2 |
| 2 | SEC1-T13b: add the five correction tests to AUTH_TEST and run them (they pass first time: they pin existing behaviour) | §5 |
| 3 | SEC1-T13a: create `docs/sec1/SEC-1-RECOVERY.md` | §4a |
| 4 | SEC1-T14a, T14b, T14c: create `docs/sec1/SEC-1-STAGING-PROOF-PACK.md` (Parts A, B, C) | §4b |
| 5 | Commit 1 (the checkpoint) | §7 |
| 6 | SEC1-T14G: the offline checklist, the gate (four commands) and the PROOF section, commit 2, MR | §6, §7 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json`.
  If you ever need to install, it is `npm ci`, never `npm install`.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` the way you do for
  your other worktrees. Don't run a separate install in the worktree. Remove the worktree after the MR merges.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- **You write the documents; you run nothing they contain.** No SQL, no seed script, no request, no deploy and no data
  change against staging or production, and no production logins. You open no database connection and send none of the
  requests in the documents. This pack needs neither staging nor production: your work is two documents, five mocked
  unit tests on your machine, and the MR pipeline. An operator we name runs the documents later.
- **`profilePreservationRequired` is read, never written, in this pack.** Setting it to `true` is irreversible once
  committed (the database refuses to clear it or to delete the chapter). Nothing in Parts A to C may set it. The only
  statements that ever set it are the rolled-back probes in a later pack, and those must never run under `psql -1` or
  `--single-transaction` and must never be followed by `COMMIT`. If you find yourself writing a statement that changes
  it, stop.
- Don't run the whole unit suite locally (this host's capacity rule). The MR pipeline's `unit-tests` job runs it.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts.

## 1. Why, and who does what
After packs 02 to 05 the code never sends a code to an unusable address, says so in the approved words, and keeps valid
notices. Two things are still missing before SEC-1 can be accepted:

1. **A member whose stored email is unusable has no way back in.** Owner decision D1 chose an interim path: a human
   administrator corrects the stored email through the existing members API, after independently checking the member's
   identity and the new inbox. It must be written down honestly (no invented screen, no agent correction, no promise to
   a member who has no inbox), and the tests must pin who is allowed to do it and that a failed attempt changes nothing
   (T13a, T13b).
2. **The staging proof has no recipe.** A human has to prove the served build on staging with a real database. That needs
   written requests to build the test chapters, a fixture plan with a reset rule for each test card, and read-only SQL
   to count rows and read the database protections (T14a, T14b, T14c). This pack writes those first three parts. The
   next pack adds the rest of the file (rollback probes, deployment and mail instructions, closure) and later reconciles
   the evidence the operator returns.

| Who | Does |
|---|---|
| **You (Khushi)** | Write the two documents and the five tests, run the gate (T14G), write the PROOF section. |
| **The operator** | The operator is the Kronos review team or the owner, never Khushi. Khushi writes documents and mocked tests and receives sanitized receipts. The operator later runs the requests and the SQL on staging, reads the results back, and writes the receipts. Not part of this MR. |
| **Our review job** | Checks your MR against this pack, runs the independent and the security review, merges into `hotfix/sec1` in the next window. |

Nothing in this pack is validated against a live environment. The documents say so in their first lines, and the PROOF
section says so again: source review is not operational validation.

Decisions already made for you (don't reopen them):
- **File locations.** `docs/sec1/SEC-1-RECOVERY.md` and `docs/sec1/SEC-1-STAGING-PROOF-PACK.md` (the plan's planning-folder
  paths are replaced; the proof stays in `docs/sec1/SEC-1-PROOF.md`).
- **No code change.** The members PUT route accepts any syntactically valid email, including `.bni` and reserved
  domains, and compares duplicates by exact text, case included. v6 says "Don't touch: permissions". The recovery
  document therefore tells the human to check those two things by hand (§4a, step 3).
- **Card E gets its own chapter.** E changes its chapter's OTP setting while A, B and D need it ON. A third test chapter
  makes the interference impossible instead of relying on a card order (§4b Part B). The ON read-back before every ON card
  stays.
- **Requests run from the browser console of a logged-in staging tab**, through one small helper. Nobody scripts the
  NextAuth login.
- **The tests change no production code.** They pass the first time. There is no red run for T13b.

## 2. Branch
```bash
HOTFIX_SHA=<the full SHA named in our start message>
git fetch gitlab
git rev-parse gitlab/hotfix/sec1                       # Must print $HOTFIX_SHA exactly. If the remote has advanced, obtain a replacement start message naming the approved SHA before branching.
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 gitlab/hotfix/sec1 && echo BASE-OK
git log --oneline ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85..gitlab/hotfix/sec1   # only packs 02, 03, 04 and 05 and our merges of them
git ls-tree --name-only gitlab/hotfix/sec1 src/lib/member-access/ src/test/ docs/sec1/
git ls-tree --name-only gitlab/hotfix/sec1 "src/app/profile/[token]/[memberId]/"
git grep -n "export async function safeSendMail" gitlab/hotfix/sec1 -- src/lib/email.ts && echo PACK02-OK
git grep -n "export function isEmailSendingDisabled" gitlab/hotfix/sec1 -- src/lib/email.ts && echo PACK03-OK
git grep -n "SEC-1 group 3 proof" gitlab/hotfix/sec1 -- docs/sec1/SEC-1-PROOF.md && echo PACK04-OK
git grep -n "SEC-1 group 4 proof" gitlab/hotfix/sec1 -- docs/sec1/SEC-1-PROOF.md && echo PACK05-OK
git grep -n "SEC1 admin" gitlab/hotfix/sec1 -- src/lib/member-access/sec1-transport.test.ts
```
The first `ls-tree` must list `src/lib/member-access/recipient.ts`, `recipient.test.ts`, `sec1-regression.test.ts`,
`sec1-transport.test.ts`, `src/test/sec1-recipient-cases.ts` and `docs/sec1/SEC-1-PROOF.md`, and must **not** list
`SEC-1-RECOVERY.md` or `SEC-1-STAGING-PROOF-PACK.md` (this pack creates them). The second must list `OtpModal.sec1.test.tsx`.
The four `-OK` words must print, and the last `git grep` must print at least one line (pack 05's admin tests). If any
check fails, stop (see "If you get stuck").

Then create your work branch from it:
```bash
git worktree add .worktrees/sec1-p5-recovery-pack -b sec1/p5-recovery-pack gitlab/hotfix/sec1
cd .worktrees/sec1-p5-recovery-pack
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK
```
- Run every later command inside that worktree.
- **Never** branch from `next` or `main`, and never merge or cherry-pick anything from `next` into this branch.
- If an earlier SEC-1 worktree is still there and its MR is merged (`git worktree list` shows them, for example
  `.worktrees/sec1-p4-notifications`), remove it now with `git worktree remove .worktrees/<its folder>` (from the main checkout).

**Baseline counts (do this before you edit anything).** Run the three gate files once on the clean branch. They must
all pass; this is also how you find a broken base, or a file filter that selects the wrong files, before you start:
```bash
npm run test:unit -- "members/[id]/__tests__/authorization.test.ts" src/lib/member-access/sec1-regression.test.ts "members/[memberId]/profile/route.test.ts" > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"
```
**Output rule for every local `npm` or `npx` command in this pack** (this one, §5a and §6b). Before executing each one,
append `> "$HOME/sec1-local-check.txt" 2>&1`; immediately record its exit code. Display or paste only exit codes,
test/file pass, fail and skip counts, and filenames or test names with timing fields removed. Never display or copy raw
logs. Capture each result before running the next command (the next command overwrites the file). To see only what you
may paste, run these on the file (git-bash, from the worktree; the file is outside the repository, so it never shows in
`git status`):
```bash
grep -E "^ *(Test Files|Tests) " "$HOME/sec1-local-check.txt"                                          # counts only
grep -E "\([0-9]+ tests?" "$HOME/sec1-local-check.txt" | sed -E 's/ +[0-9]+(\.[0-9]+)?m?s$//'         # file lines, timing removed
```
The run must report `Test Files 3 passed (3)`. Each file line ends with `(N tests)`: write down the three N values and the
total (card line 5). Known values from reading: AUTH_TEST 11; `sec1-regression.test.ts` 4 (pack 02's one plus pack 03's three).
The profile `route.test.ts` count is whatever packs 04 and 05 left, so it is not given: use yours. Everything below uses
the **difference** from your baseline. If the baseline is not green, or fewer than 3 files ran, stop (see "If you get stuck").

The filters are plain text matches on the file path (Vitest 4.1.4, the pinned version, matches each filter as a
case-insensitive piece of the relative path, so the square brackets are ordinary characters). In this pack AUTH_TEST is
the `authorization.test.ts` filter, PROFILE_TEST the profile `route.test.ts` filter and REG the `sec1-regression.test.ts`
filter. AUTH_TEST and PROFILE_TEST each match one file at `ac3ac9f5`. REG is created by pack 02; verify all three against
the merged starting SHA (the baseline run above is that check).

## 3. Files you may change (only these 4)
| # | File | New? | What |
|---|---|---|---|
| 1 | `docs/sec1/SEC-1-RECOVERY.md` | new | The interim recovery procedure (§4a, SEC1-T13a). |
| 2 | `docs/sec1/SEC-1-STAGING-PROOF-PACK.md` | new | The operator pack, Parts A, B and C (§4b, SEC1-T14a..T14c). |
| 3 | `src/app/api/chapters/[chapterId]/members/[id]/__tests__/authorization.test.ts` | | Two constants and five tests (§5, SEC1-T13b). Packs 02 to 05 did not touch this file; its lines are as at `ac3ac9f5`. |
| 4 | `docs/sec1/SEC-1-PROOF.md` | pack 02's file | Append a group-5 section (§6). Groups 1 to 4 stay word for word. |

Don't touch: `src/app/api/chapters/[chapterId]/members/[id]/route.ts` or any other production file, `src/lib/**`,
validations, authorization code, Prisma, `vitest.config.ts`, `package.json`, `docs/DEPLOYMENT.md` (stale and outside
SEC-1), the planning folder, and any other test file. The documents are plain Markdown: no script file, no `.sql` file
and no JSON fixture goes into the repo.

New test names must be exactly as written in §5 (later packs and the acceptance card search for them).

## 4. The exact documents
Both documents are plain Markdown. Copy each between the four-backtick fences **exactly** (the fences themselves are not
part of the file). Rules for both:
- Every `<ANGLE_BRACKET_NAME>` in them is a value the operator fills in at run time. **Leave all of them exactly as
  written.** Don't fill, replace, shorten or remove one, and don't turn one into an example value.
- No trailing spaces, no tabs, and the file ends with exactly one newline (`git diff --check` is part of the gate).
- No secret of any kind goes into either file: no PIN, no password, no private link, no token, no cookie, no real
  address. The only addresses are the schemes in Part B.
- Source line numbers in the documents are at `ac3ac9f5`. The documents tell the reader to search by quoted text if a
  number has moved.

### 4a. NEW `docs/sec1/SEC-1-RECOVERY.md` (SEC1-T13a)
Create the file with this content:

````markdown
# SEC-1 interim recovery: correcting a member's verification email

Status: written from the source (base `ac3ac9f5` plus SEC-1 packs 02 to 05). It has not been rehearsed on staging. Treat
every step as unvalidated until a "Staging rehearsal result" section is added at the end of this file.

Owner decision D1 (chosen): an authorized human administrator corrects the stored email through the existing members
API, after independently verifying the member's identity and the new inbox. No agent performs a correction. No
production correction happens without its own authorization from the owner. There is no "edit email" screen; do not
describe or promise one.

## 1. When this applies
A member sees this message (kept on one line on purpose, so it can be searched for):

"No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help."

That means the email stored for the member is one SEC-1 treats as unusable: blank, malformed, a placeholder such as
`first.last@kronos.bni`, an address starting `pending-`, the word PLACEHOLDER, or a test domain.

It does not apply, and the answer is "not supported yet", when the member has no inbox they control (section 6).

Turning the verification code off for the chapter, or letting the member type another address on the verification
screen, is not recovery. The server refuses a typed address ("OTP recipient is managed by the chapter"), and switching
the setting off changes the rule for the whole chapter.

## 2. Who may do it
- A SUPER_ADMIN, or the CHAPTER_ADMIN of the member's own chapter. Both hold the `chapter.manage` capability the PUT
  route asks for (`src/app/api/chapters/[chapterId]/members/[id]/route.ts:87`; `src/lib/authorization/chapter-action.ts:616-617`).
- Leadership Team accounts are refused with 403, with or without role designations: no designation grants
  `chapter.manage` (`chapter-action.ts:618-681`).
- A chapter administrator cannot act through another chapter's URL: the request is refused with 403 unless the account
  has access to that chapter (`chapter-action.ts:603-609`).
- Use your own login in a normal browser. Never share a session. Never paste a password, a cookie or a private link
  into a case note.

## 3. Step 1: verify the person and the inbox, before you change anything
Every item must be done and noted, or you stop.
1. Identity. Confirm the member is who they say through a contact you already trusted before this request (a known
   phone number, a known chat, in person). Do not use the unusable address, and do not use a contact that arrived in
   the same message that asked for the change.
2. New inbox. Get the replacement address from the member. Confirm they control it: send a short plain message from
   your own mailbox and have them read back a word you chose. Do not use the application to send it.
3. The address must be usable by SEC-1's rule. The members API does not check this: it saves anything shaped like an
   email, and the problem only shows later at the verification screen. Reject the address if it:
   - ends in `.bni`, has `seating.placeholder` or a name ending in `.seating.placeholder` after the `@`, starts with `pending-`, or is the word `PLACEHOLDER` in any case;
   - is on a test domain: `example.com`, `example.org`, `example.net`, `test.com`, `test.org`, `test.net`, `localhost`
     or any subdomain of those, or ends in `.test`, `.example`, `.invalid` or `.localhost`, or contains `@example.`;
   - is not one plain ASCII mailbox. Before the `@` only letters, digits and these characters are allowed: `` . ! # $ % & ' * + / = ? ^ _ ` { | } ~ - ``
     After the `@` only letters, digits, hyphens and dots, with at least one dot, no part between dots that is empty or starts
     or ends with a hyphen, and no dot at the end. Exactly one `@`. No spaces, commas, semicolons, parentheses, square brackets or angle brackets,
     double quotes or non-ASCII letters.
   The source of truth is `src/lib/member-access/recipient.ts`.
4. Type the address in lower case. The API stores it exactly as typed and matches duplicates by exact text, so
   `Priya@x.in` and `priya@x.in` would become two members.
5. Not already used in this chapter, ignoring case: run the search in section 4, request 1 (it covers current and
   archived members on every page). Any hit means stop.
Record in the case note: the member id, the chapter id, who verified what and how, and the new address with its middle
masked.

## 4. Step 2: the requests
Requests run from the browser console of a tab where you are logged in to the site (open the developer tools, then the
Console). Paste the helper once per tab. Chrome asks you to type "allow pasting" the first time. Replace the three
placeholders `<CHAPTER_ID>`, `<MEMBER_ID>` and `<NEW_EMAIL>` in every request; they are the only things you change.

The helper prints only the method, the path and the status. It never prints a body:
```js
async function sec1(method, path, body) {
  const init = { method, credentials: "same-origin", headers: {} };
  if (body !== undefined) { init.headers["content-type"] = "application/json"; init.body = JSON.stringify(body); }
  const res = await fetch(path, init);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
  console.log(method, path, "->", res.status);
  return { status: res.status, json, text };
}
```

1. Look for a duplicate (read only). Search both current and archived members, across every page. Any incomplete
   response or matching address means STOP. Inspect results privately.
   ```js
   const hits = [];
   for (const status of ["ALL", "ARCHIVED"]) {
     for (let page = 1, pages = 1; page <= pages; page++) {
       const q = await sec1("GET", "/api/chapters/<CHAPTER_ID>/members?search=" +
         encodeURIComponent("<NEW_EMAIL>") +
         `&status=${status}&limit=200&page=${page}`);
       if (q.status !== 200 || !Array.isArray(q.json?.data) ||
           !Number.isInteger(q.json?.pagination?.totalPages))
         throw Error("STOP: duplicate search incomplete");
       pages = q.json.pagination.totalPages;
       hits.push(...q.json.data.filter(
         m => m.email.toLowerCase() === "<NEW_EMAIL>".toLowerCase()));
     }
   }
   if (hits.length) throw Error("STOP: duplicate email");
   ```
   No `STOP` error means every page of both lists was read and no matching address exists.
2. Read the member (before). Check it is the member you verified in step 1 and that its address is the unusable one:
   ```js
   const before = await sec1("GET", "/api/chapters/<CHAPTER_ID>/members/<MEMBER_ID>");
   [before.json.data.id, before.json.data.firstName, before.json.data.lastName, before.json.data.status, before.json.data.email];
   ```
3. Correct the email. The body holds the email and nothing else:
   ```js
   const put = await sec1("PUT", "/api/chapters/<CHAPTER_ID>/members/<MEMBER_ID>", { email: "<NEW_EMAIL>" });
   put.status;
   ```
4. Read the member (after) and confirm the change:
   ```js
   const after = await sec1("GET", "/api/chapters/<CHAPTER_ID>/members/<MEMBER_ID>");
   after.json.data.email === "<NEW_EMAIL>";
   ```
   It must print `true`.

What each result means (the route checks in this order: permission, member in this chapter, address shape, duplicate,
then the write; so an id from another chapter is 404 even if the body is also wrong):

| Result | Meaning | What you do |
|---|---|---|
| PUT 200 and the "after" check is `true` | corrected | go to section 5 |
| 401 | your session ended | log in again; nothing changed |
| 403 `{"error":"Forbidden"}` | your account may not do this, or not for this chapter | stop; ask a SUPER_ADMIN or the chapter's CHAPTER_ADMIN; nothing changed |
| 404 `{"error":"Member not found"}` | that id is not a member of this chapter | stop; re-check both ids; nothing changed |
| 400 `{"error":"Validation error", ...}` | not shaped like an email address | fix the typing; nothing changed |
| 400 `{"error":"A member with this email already exists in this chapter"}` | another member holds exactly that text | stop; do not alter the address to get around it; tell the owner |
| 500 | the server failed | stop; run request 2 to see whether the address changed; report |

After **any** result other than a clean 200, run request 2 again and confirm the address is unchanged before you do
anything else.

## 5. Step 3: the member retries
In a fresh browser session with no saved draft, the member opens their private profile link, enters the chapter PIN
and asks for a code. What they see:
- The screen asks for the 6-digit code and shows the masked new address: success. The code arrives in the new inbox;
  the member enters it and the form opens.
- The 400 message of section 1 ("No code was sent because no usable email address is set up for your verification.
  Contact your chapter administrator for help."): the stored address is still unusable by the rule. Go back to step 1,
  item 3, and correct again only after a fresh check.
- "Verification email is temporarily unavailable. Please try again later or contact your chapter administrator." (503):
  sending is switched off on that server. Nothing is wrong with the member or the address. Tell whoever runs the
  server; try again later.
- "Too many verification codes requested. Please try again later." (429): the member has used their allowance of
  codes. Stop. Do not try to reset it.
- The screen says a code was sent but nothing arrives: check spam, then stop and report. This procedure does not prove
  that mail is delivered.

## 6. A member with no inbox of their own
Not supported until rescue links ship. Say so plainly and note "unsupported: no usable inbox" in the case record. Do
not use a shared inbox you control, do not put your own address on the member, do not invent an address, and do not
turn the verification code off for the chapter.

## 7. What not to do
- Do not have an agent, a script or a scheduled job make the correction.
- Do not change the member row with SQL.
- Do not put anything except the email in the PUT body.
- Do not treat a staging rehearsal as authority for a production correction. A production correction needs the owner's
  authorization for that member.

## 8. What the tests pin, and what they do not
`src/app/api/chapters/[chapterId]/members/[id]/__tests__/authorization.test.ts` (unit tests with mocked dependencies):
- `SEC1 correction: email-only update asks for chapter.manage and writes only the email`
- `SEC1 correction: a denied role gets 403 and nothing is read or written`
- `SEC1 correction: a member outside the chapter gets 404 and nothing is written`
- `SEC1 correction: an invalid email format gets 400 and nothing is written`
- `SEC1 correction: a duplicate email in the same chapter gets 400 and nothing is written`

They prove the route's checks and that a refused attempt writes nothing. They do not prove a live login, the real
database or a real inbox. That is the staging rehearsal (card D in `SEC-1-STAGING-PROOF-PACK.md`).

Known gap, for the owner: the PUT route does not apply the unusable-address rule and compares duplicates by exact text.
This document makes the human do both checks by hand (section 3, items 3 to 5).
````

Rules this document must keep (the review checks each one):
- It never claims an edit screen exists, never lets an agent perform a correction, and says a member with no inbox is
  unsupported.
- It says every step is unvalidated.
- The five test names in section 8 are the five names in §5, character for character.
- The 400 text in section 1 (on one line) and the 503 text in section 5 (on one line) are the approved D2 strings,
  character for character. The 429 text in section 5 is the existing `sendOtp` message.

### 4b. NEW `docs/sec1/SEC-1-STAGING-PROOF-PACK.md` (SEC1-T14a, T14b, T14c)
Create the file with the content of §4b-1 (the opening, Part A), §4b-2 (Part B) and §4b-3 (Part C), in that order, as one
file. The three parts carry the headings `Part A (T14a)`, `Part B (T14b)` and `Part C (T14c)`; the next pack finds them by
those words, so don't rename them.

#### 4b-1. The opening and Part A
````markdown
# SEC-1 staging proof pack (operator pack)

Status: UNVALIDATED. Written from the source at base `ac3ac9f5` with SEC-1 packs 02 to 05 merged. Nothing in it has
been run against staging. Only the operator's `operator-validation` receipt can change that, item by item.

This file has six parts. Parts A, B and C are here: A the requests, B the fixtures and the card resets, C the read-only
SQL. Parts D (rollback probes), E (deployment and mail) and F (closure and receipts) are added by a later change. Until
Part E exists, do not start a staging session from this file: there is no deployment recipe and no mail isolation
instruction yet.

## Who runs this, and the rules
- The operator is the Kronos review team or the owner, never Khushi. Khushi writes documents and mocked tests and
  receives sanitized receipts. The operator signs in with real accounts in a normal browser and runs the SQL in an
  authenticated staging SQL console.
- Staging only: `https://<STAGING_HOST>`. Never production. No production login.
- Fixtures are made through the normal routes in Part A, never by SQL. No SQL creates, edits, resets or deletes a
  fixture. Fixtures stay in place at the end; no delete (soft or hard) is part of this pack.
- A request or query that does not behave as written is BLOCKED with its output. Don't improvise another endpoint or
  another statement.
- Receipts never contain: a PIN, a private profile link, a public token, an OTP code, a password or temporary password,
  a cookie, or the secret columns `codeHash`, `recipientHash`, `nonceHash`, `idempotencyKey`, `finalPayloadHash`.
  Allowed: ids, counts, statuses, revisions, constraint and trigger names, masked inbox names.

## Values that are not in this file
The operator supplies these. All are UNVALIDATED until `operator-validation` says otherwise.

| Name | What it is |
|---|---|
| `<RUN>` | A short lower-case id for this session (letters and digits only), unique per run. Every fixture name carries it. A rerun uses a new `<RUN>` and new fixtures. |
| `<STAGING_HOST>` | The staging host name. |
| `<FIXTURE_DOMAIN>` | A domain whose mail the operator's capture receives. It must not be a reserved or test domain (`example.*`, `test.*`, `localhost`, or ending `.test`, `.example`, `.invalid`, `.localhost`) and must not end in `.bni`, because those are classified unusable. Never a real person's domain. |
| SUPER_ADMIN session | An existing active account that is not pending activation. |
| Database console | An authenticated console on the staging database, and the database identity the operator records. |
| Published role defaults | The "Role defaults for future chapters" card in Admin, Global settings, shows a version and role counts (the look the D0 check made). Without published defaults, chapter creation is refused: BLOCKED. |
| Mail capture | Part E (added later). |

## Part A (T14a): the requests

### A.0 Who signs in as whom
| Session | Account | Used for |
|---|---|---|
| S1 | An existing active SUPER_ADMIN | Everything that creates a chapter, user or fixture (REQ-1 to REQ-9). Chapter creation and user creation are SUPER_ADMIN-only: `src/app/api/chapters/route.ts:24` (`chapters.create`), `src/lib/roles/chapter-provisioning.ts:82-89` (active, not pending), `src/app/api/users/route.ts:95` (`users.manage`). A chapter administrator cannot bootstrap fixtures. |
| S2 | The test CHAPTER_ADMIN of the ON chapter (made by REQ-5) | Card D: the correction and its refusals. |
| S3 | The test LT account (made by REQ-7 and REQ-8) | Card D: the denied correction. |

Use a separate browser profile or private window per session, so cookies never mix. Sign in through the `/login` page
(`src/lib/auth.config.ts:391-392`; credentials `src/lib/auth.ts:127-133`; handlers `src/app/api/auth/[...nextauth]/route.ts:1-3`).
Don't script the login: the NextAuth credentials exchange is NextAuth behaviour and is NOT VERIFIED in this repo.

Every request below runs in the browser console of a tab where that session is signed in, through the helper defined
in `docs/sec1/SEC-1-RECOVERY.md` section 4 (paste it once per tab). The helper prints only method, path and status.
Whether a same-origin request from the console passes the staging edge protection is NOT VERIFIED: it is an
`operator-validation` item. Optional identity check:
`const identity = await sec1("GET", "/api/auth/session"); identity.status;` (standard NextAuth, NOT VERIFIED); then
`identity.json.user.role` alone should name the session's role. Never evaluate `identity` or `identity.json` itself: they
hold the account's details.

A placeholder such as `<CHAPTER_ON_ID>` is an id returned by an earlier request; record it in the fixture manifest
(Part B) when you get it.

### A.1 The requests
**REQ-1 Create a test chapter** (S1). Run three times with `<NAME_SUFFIX>` = `ON`, `OFF` and `E`.
```js
const reqId = crypto.randomUUID();
const c = await sec1("POST", "/api/chapters", { name: "SEC1 <RUN> <NAME_SUFFIX>", memberBandId: "under-30", creationRequestId: reqId });
[c.status, c.json.data.id, c.json.data.slug, c.json.data.status, c.json.data.settings.requireProfileOtp, c.json.data.profilePreservationRequired, reqId];
```
- Expected: `[201, "<uuid>", "<slug>", "ACTIVE", true, false, "<uuid>"]`. Extract `id` (the chapter id) and `slug`. The
  chapter's OTP setting is forced to `true` at creation; `profilePreservationRequired` must read `false`.
- Send nothing else. A `settings.publicPin` in the body is refused (`chapters/route.ts:26`); `requireProfileOtp` is
  forced on by the server (`:28`). Body fields: `src/lib/validations/chapter.ts:30-54`; band ids `src/lib/validations/member-bands.ts:3-20`.
- Generate the id with `crypto.randomUUID()` only: any other string is not accepted as a request id
  (`src/lib/roles/chapter-provisioning-contract.ts:26`) and the route answers a plain 500 (`chapters/route.ts:34-36`).
  Keep the id: the same id with the same body is a replay (200, same chapter, nothing new); the same id with a changed
  body is 409 `Chapter creation request changed. Start a new request.` (`chapter-provisioning.ts:208`).
- Refusals: 400 `Validation error` (name shorter than 3 characters, unknown band); 403 (the session is not an active
  SUPER_ADMIN: `chapters/route.ts:24`, `chapter-provisioning.ts:82-89`); a status and message from the role-defaults
  check when no defaults are published (`chapters/route.ts:35`): BLOCKED.
- Side effect: a "ready for setup" email is queued for S1's address and sent later by the worker
  (`chapter-provisioning.ts:243-250`; `src/app/api/internal/chapter-provisioning/notifications/route.ts:17-24`).

**REQ-2 Set the chapter PIN** (S1). Run once per test chapter, with a different throwaway PIN each (at most 20 characters).
```js
const p = await sec1("PUT", "/api/chapters/<CHAPTER_ID>", { publicPin: "<PIN>" });
p.status;
```
- Expected `200`. **Never print `p.json`**: the response carries the PIN in clear text
  (`src/app/api/chapters/[chapterId]/route.ts:50-63,265`). The PIN is stored encrypted (`src/lib/public-pin.ts:118-139`).
  Limit: `src/lib/validations/chapter.ts:87-92`. Route: `[chapterId]/route.ts:131-194`.
- Refusals: 400 `Validation error` (longer than 20); 403; 404 `Chapter not found`.
- Side effect: a "Settings changed" email to S1's address and to `CHAPTER_SETTINGS_NOTIFY_EMAIL`
  (`[chapterId]/route.ts:242-263`). There is no read-back that avoids printing the PIN; the proof that it works is the PIN
  page accepting it at the first card.
- Five wrong PIN entries lock that link and address for a while (`src/lib/public-pin.ts:7`). The lock clears by
  itself; don't keep trying.

**REQ-3 Set and read the chapter's OTP setting** (S1). `true` for ON and E, `false` for OFF.
```js
const s = await sec1("PATCH", "/api/chapters/<CHAPTER_ID>/settings", { requireProfileOtp: false });
const r = await sec1("GET", "/api/chapters/<CHAPTER_ID>/settings");
[s.status, r.status, r.json.data.requireProfileOtp];
```
- Expected `[200, 200, false]` (or `true`). **Never print `s.json` or `r.json`**: both contain the PIN (ciphertext in the
  PATCH, clear text in the GET: `settings/route.ts:52-57`). Route: `src/app/api/chapters/[chapterId]/settings/route.ts:11-28,65-116`.
- Send only `requireProfileOtp`. The route silently drops every key its schema does not list and still answers 200
  (`settings/route.ts:11-28`). `profilePreservationRequired` is not a setting: sending it does nothing, and this route is
  not an activation route.
- Refusals: 400 `Validation error` (not a boolean); 403; 404 `Chapter not found`.

**REQ-4 Create a test member** (S1). One per slot in Part B.
```js
const m = await sec1("POST", "/api/chapters/<CHAPTER_ID>/members", { firstName: "SEC1", lastName: "<SLOT>-<RUN>", email: "<MEMBER_EMAIL>", company: "SEC1 Fixture", category: "SEC1 Fixture", joinDate: "<ISO_DATE>" });
[m.status, m.json.data.id, m.json.data.status];
```
- Expected `[201, "<uuid>", "ACTIVE"]`. Extract the id. `<ISO_DATE>` is any valid ISO date string. Route:
  `src/app/api/chapters/[chapterId]/members/route.ts:114-165`; body: `src/lib/validations/member.ts:3-30`.
- Refusals: 400 `Validation error`; 400 `A member with this email already exists in this chapter` (exact-text match,
  `members/route.ts:135-149`); 404 `Chapter not found`; 403.

**REQ-5 Create the test CHAPTER_ADMIN** (S1, once, in the ON chapter).
```js
const u = await sec1("POST", "/api/users", { email: "<CA_EMAIL>", firstName: "SEC1", lastName: "CA-<RUN>", role: "CHAPTER_ADMIN", chapterId: "<CHAPTER_ON_ID>" });
[u.status, u.json.data.id, u.json.data.role, u.json.data.status];
```
- Expected `[201, "<uuid>", "CHAPTER_ADMIN", "ACTIVE"]`. The response also holds `tempPassword`: copy it straight into the
  operator's private map (Part B); never print it into a receipt. No email is sent (`src/app/api/users/route.ts:156-162`).
- **`<CA_EMAIL>` must be all lower case.** The route stores it as typed (`users/route.ts:129-133`), and the login lower-cases
  what is typed (`src/lib/auth.ts:138`), so an upper-case letter makes the account impossible to sign in to.
- Refusals: 400 `A user with this email already exists`; 400 `Chapter not found`; 400 `Validation error`; 403. Body:
  `src/lib/validations/user.ts:3-9`.
- S2 then signs in at `/login`. Record whether a password change was forced (NOT VERIFIED here).

**REQ-6 Find a role id** (S1, in the ON chapter).
```js
const roles = await sec1("GET", "/api/chapters/<CHAPTER_ON_ID>/role-definitions");
[roles.status, roles.json.data.length, roles.json.data.slice(0, 5).map((x) => [x.id, x.slug, x.isActive])];
```
- Pick one active role and record its id as `<ROLE_ID>`. Route: `src/app/api/chapters/[chapterId]/role-definitions/route.ts:9-17`.
  An empty `data` means no published defaults reached this chapter: BLOCKED. A 503 means a mapping integrity check failed:
  BLOCKED.

**REQ-7 Create the test LT account** (S1, in the ON chapter; the member is slot `L`).
```js
const lt = await sec1("POST", "/api/chapters/<CHAPTER_ON_ID>/lt-users", { memberId: "<MEMBER_L_ID>", email: "<LT_EMAIL>", roleDefinitionIds: ["<ROLE_ID>"] });
[lt.status, lt.json.data.id, lt.json.data.role, lt.json.data.status];
```
- Expected `[201, "<uuid>", "LT_MEMBER", "ACTIVE"]`. `<LT_EMAIL>` lower case. `tempPassword` is private, as in REQ-5.
  Route: `src/app/api/chapters/[chapterId]/lt-users/route.ts:105-263`; body: `src/lib/validations/lt-user.ts:28-41`.
- Refusals: 400 `Validation failed` (no role, bad uuid); 400 `Only active members can receive a Leadership Team login`;
  404 `Member not found in this chapter`; 409 `This member already has a login account`; 409 `A user with this email address
  already exists`; 400 `One or more selected roles are invalid for this chapter`.

**REQ-8 Remove the LT account's designations, then read them back** (S1).
```js
const d = await sec1("PATCH", "/api/chapters/<CHAPTER_ON_ID>/lt-users/<LT_USER_ID>", { roleDefinitionIds: [] });
const g = await sec1("GET", "/api/chapters/<CHAPTER_ON_ID>/lt-users/<LT_USER_ID>");
[d.status, g.status, g.json.data.designations.length];
```
- Expected `[200, 200, 0]`. `<LT_USER_ID>` is the `id` returned by REQ-7 (the user id, not the member id). An empty list
  is accepted by the update schema (`src/lib/validations/lt-user.ts:43-52`); routes
  `src/app/api/chapters/[chapterId]/lt-users/[userId]/route.ts:11-68` (read) and `:71-218` (update, role-id branch `:165-199`).
- Refusals: 404 `LT user not found`; 409 from the designation reconcile: BLOCKED.
- Then S3 closes the window and signs in again in a fresh one. Permissions are read live at each request, so this is the
  plan's "re-login".

**REQ-9 Public token** (S1, once per test chapter).
```js
const t = await sec1("GET", "/api/chapters/<CHAPTER_ID>/public-token");
t.json.publicToken === null;
```
- Route: `src/app/api/chapters/[chapterId]/public-token/route.ts:11-49`. If it prints `true` (a new chapter has no token),
  run `const createdToken = await sec1("POST", "/api/chapters/<CHAPTER_ID>/public-token");` once. Require
  `createdToken.status === 200`. Copy its token privately; never evaluate or capture the response object. The response
  holds the token and a `publicUrl`. **POST always replaces the token**, so never run it on a chapter whose GET returned
  a token. The token is private.
- The member link used in the browser is `https://<STAGING_HOST>/profile/<SLUG>/<MEMBER_ID>`, with the slug from REQ-1.
  The profile page redirects a token link to the slug link (`src/app/profile/[token]/[memberId]/page.tsx:54-56`), and the
  resolver accepts either (`src/lib/public-token.ts:19-23,45-51`). The token is recorded because the plan asks for it;
  the cards use the slug link.

**REQ-10 The correction requests** (S2, with S3 and S1 for the refusals). The four requests (search, read before,
email-only PUT, read after) are in `docs/sec1/SEC-1-RECOVERY.md` section 4. Card D uses them as written, with the ids
and addresses from the fixture manifest.

### A.2 The refusal matrix for card D
Run these in this order in the ON chapter. Each refusal must leave the target unchanged, which the "Then" column reads
back. If a refusal returns `200`, that is a FAIL: stop, record BLOCKED with the output, and do not continue card D.

| # | Session | Request | Expected | Then read back |
|---|---|---|---|---|
| D-1 | S3 (LT, no designations) | PUT `/api/chapters/<CHAPTER_ON_ID>/members/<MEMBER_D_ID>` with `{ "email": "<D2_EMAIL>" }` | `403` `{"error":"Forbidden"}` | S2: member D still has the `.bni` address |
| D-2 | S2 | PUT `/api/chapters/<CHAPTER_ON_ID>/members/<MEMBER_F_ID>` with `{ "email": "<D2_EMAIL>" }` (member F lives in the OFF chapter) | `404` `{"error":"Member not found"}` | S1: GET `/api/chapters/<CHAPTER_OFF_ID>/members/<MEMBER_F_ID>` still shows F's own address |
| D-3 | S2 | PUT member D with `{ "email": "not-an-email" }` | `400` with `error` = `Validation error` | S2: D unchanged |
| D-4 | S2 | PUT member D with `{ "email": "<X_EMAIL>" }` (member X is in the ON chapter) | `400` `{"error":"A member with this email already exists in this chapter"}` | S2: D unchanged |
| D-5 | S2 | PUT member D with `{ "email": "<D2_EMAIL>" }` | `200` | S2: D shows the new address; then the member retries (RECOVERY section 5) |

Order of checks in the route: permission, member in this chapter, address shape, duplicate, write
(`members/[id]/route.ts:87-121`; permission model `src/lib/authorization/chapter-action.ts:603-681`). D-1 and D-2 prove the first
two; D-3 and D-4 the next two. D-2 uses F, a member nobody else needs, so a wrong `200` damages nothing that a card
depends on.

### A.3 Where the anchors stop being exact
Every line number in Part A is at `ac3ac9f5`, in files that SEC-1 packs 02 to 05 do not change. If a number does not
match what the operator or a reviewer sees, search for the quoted text and carry on; the requests and bodies are the
contract, not the line numbers.
````

#### 4b-2. Part B
Append this to the same file, directly after Part A:

````markdown

## Part B (T14b): fixtures, creation order and card resets

### B.1 What gets made
Three test chapters, named `SEC1 <RUN> ON`, `SEC1 <RUN> OFF` and `SEC1 <RUN> E`. Card E changes its chapter's OTP
setting, so it gets a chapter of its own: the cards in the ON chapter can never be disturbed by it. (The ON read-back
before every ON card in B.5 still applies.)

All addresses are lower case and unique. `.bni` addresses are syntactically valid placeholders. Every usable address is
on `<FIXTURE_DOMAIN>`. No fixture address is in a reserved or test domain, because those are classified unusable too.

| Slot | Chapter | Stored email | Kind | Used for |
|---|---|---|---|---|
| A | ON | `sec1-<RUN>-a@kronos.bni` | placeholder | Card A: repeated code requests are refused |
| B | ON | `sec1-<RUN>-b@<FIXTURE_DOMAIN>` | usable, **inbox must be readable** | Card B: one code, verification, form access |
| D | ON | `sec1-<RUN>-d@kronos.bni` | placeholder | Card D: the recovery target |
| X | ON | `sec1-<RUN>-x@<FIXTURE_DOMAIN>` | usable | Card D: the same-chapter duplicate target (D-4) |
| L | ON | `sec1-<RUN>-l@<FIXTURE_DOMAIN>` | usable | The member the LT account is linked to |
| C | OFF | `sec1-<RUN>-c@kronos.bni` | placeholder | Card C: OTP-off submission |
| F | OFF | `sec1-<RUN>-f@<FIXTURE_DOMAIN>` | usable | Card D: the foreign-member target (D-2) |
| N1 to N6 | OFF | `sec1-<RUN>-n1@<FIXTURE_DOMAIN>` to `sec1-<RUN>-n6@<FIXTURE_DOMAIN>` | usable, **inboxes must be readable** | Notification and failure checks, one submission each |
| E | E | `sec1-<RUN>-e@kronos.bni` | placeholder | Card E: the server turns OTP off mid-card |
| E-AUTOSAVE | E | `sec1-<RUN>-e-autosave@<FIXTURE_DOMAIN>` | usable, **inbox must be readable** | Card E variant (autosave): see the card E variants note after the B.5 table |
| E-SUBMIT | E | `sec1-<RUN>-e-submit@<FIXTURE_DOMAIN>` | usable, **inbox must be readable** | Card E variant (submit): see the card E variants note after the B.5 table |

Not a member: `<D2_EMAIL>` = `sec1-<RUN>-d2@<FIXTURE_DOMAIN>`, the verified replacement inbox for D (**must be readable**).
Users: the CHAPTER_ADMIN `<CA_EMAIL>` = `sec1-<RUN>-ca@<FIXTURE_DOMAIN>` in the ON chapter, and the LT account
`<LT_EMAIL>` = `sec1-<RUN>-lt@<FIXTURE_DOMAIN>` linked to member L.

Notification slots: N1 usable member with a usable administrator list; N2 usable member with a mixed administrator list;
N3 usable member with an all-invalid administrator list; N4 usable member with member-confirmation failure injected;
N5 usable member with administrator-notice failure injected; N6 usable member again after the relay is restored (the
control). The placeholder-member confirmation check is card C. Part E says which mail setting each slot needs.

**One use per slot.** A second submission for a member who already has a PENDING one updates that row instead of creating
a new one, and a used code counts against the member's allowance of three. So no member is reused for a second check.
If a check must be repeated, make a new member with REQ-4 and give it the next free number (`N7`, and so on).

### B.2 Creation order
Do this after the environment is validated and before the first card (Part E, added later, covers the deployment).
Use the requests in Part A.

1. REQ-1 three times (ON, OFF, E). Record each id and slug. Each must show OTP setting `true` and
   `profilePreservationRequired` `false`.
2. REQ-2 three times, a different throwaway PIN per chapter. Put the PINs in the private map only.
3. REQ-3 on the OFF chapter with `false`. Then the REQ-3 read-back on all three: ON `true`, OFF `false`, E `true`.
4. REQ-4 for every member in B.1. Record each id.
5. Part C baseline (`db-baseline`): SQL-0, SQL-1, SQL-2, SQL-3, and SQL-11 for every member (with its manifest address).
6. REQ-5 (the CHAPTER_ADMIN). S2 signs in. Confirm S2 can read member D with the "read the member" request of REQ-10.
7. REQ-6, REQ-7, REQ-8. Then S3 signs in again in a fresh window and runs the **readiness check**: PUT member D with
   `{ "email": "sec1-<RUN>-d@kronos.bni" }`, which is D's own current address. Expected `403`. If it is wrongly allowed
   nothing changes (same value), but it is a FAIL: stop and record BLOCKED.
8. REQ-9 for the three chapters.
9. Write the fixture manifest and the private map (B.3), and run the card entry checks (B.5, "before every card") once
   for every card to confirm each starting state.

### B.3 The fixture manifest and the private map
`fixture-manifest` is sanitised and may be shared with the reviewers. Fill this skeleton; it holds ids, never secrets:

```
fixture-manifest
Run: <RUN>   Environment: staging   Served SHA: <full SHA>   Operator: <name>   Result: PASS | FAIL | BLOCKED
Chapters
| Suffix | Chapter id | Slug | OTP setting at creation | profilePreservationRequired | PIN set (yes/no) | Token recorded (yes/no) |
Members
| Slot | Chapter | Member id | Kind (placeholder / usable) | Stored email (placeholder: full; usable: masked) | Status | Consumed by |
Users
| Role | User id | Chapter | Email (masked) | Designations (count) |
Replacement inbox D2 (masked) and duplicate target X (masked)
Fixture disposition at the end: left in place (no delete, soft or hard, is part of this pack)
```
The common receipt header line is defined in Part F (added later).

The **private map** is a separate file the operator keeps outside the repository and outside every receipt: PINs,
private profile links, public tokens, temporary passwords. It is never attached, pasted, committed or shown in a
screenshot.

### B.4 Mail that setting up the fixtures causes (outside any OTP window)
| Source | Mail | Recipient | Subject starts |
|---|---|---|---|
| REQ-1 (chapter creation) | "ready for setup", sent later by the worker | S1's address | `<chapter name> is ready for setup` (`sendChapterProvisionedSetupEmail`) |
| REQ-2 (PIN set) | "Settings changed" | S1's address and `CHAPTER_SETTINGS_NOTIFY_EMAIL` | `[<chapter name>] Settings changed:` (`sendChapterSettingsChangeEmail`) |
| REQ-3, REQ-4, REQ-5, REQ-7, REQ-8, REQ-9 | none | none | none (`src/app/api/users/route.ts:156-157` sends nothing) |

Create every fixture before the first card, and take the capture's contents at the start of the first card as the setup
baseline (the worker can deliver a setup mail late). Classify every captured mail by its subject. OTP mail starts
`Your Profile Verification Code` (`sendOtpEmail`); the member's submission confirmation starts `Profile Update
Submitted`; the administrator notice starts `[<chapter name>] New profile submission`. Only OTP mail counts against
"zero OTP mail". The subjects are in `src/lib/email.ts` at `ac3ac9f5`.

### B.5 Card entry, exit and reset
**Before every card** (all of these, in this order; record the results):
1. Read the chapter's OTP setting by API (REQ-3's GET) and by SQL-3. It must equal the card's entry value below. If it
   does not, set it with REQ-3, read it back, record both readings, then continue.
2. SQL-3 `profilePreservationRequired` must read `false`. If it reads `true`, STOP: these fixtures are not meant to be
   protected, and a committed protected chapter can never be undone through the application. Escalate to the owner.
3. SQL-11 for the card's member: `status` `ACTIVE` and `email_matches_manifest` `true`.
4. Close any earlier capture window and start a fresh one (Part E defines windows).
5. SQL-4 and SQL-5 (and SQL-6 for the submission cards) for the card's member: these are the **before** counts.
6. Open a new private browser window with no cookies for the site. If the form offers to restore a draft, this fixture
   is not fresh: stop and use an unused slot (draft restoration can bring a placeholder back; it is outside SEC-1).
7. Record the served SHA (health reports the 8-character image tag; keep the tag-to-commit mapping).

| Card | Chapter, member | OTP setting at entry | Action | Leaves behind | Reset and read-back after |
|---|---|---|---|---|---|
| A | ON, A | ON (`true`) | Open the slug link, enter the PIN, request a code twice | No new OTP row, no grant, no OTP mail; the page stays on the sending screen | Nothing to restore. SQL-4 and SQL-5 again: the **after** counts equal the before counts. A is spent. D is untouched |
| B | ON, B | ON (`true`) | Request a code once, read the inbox, enter the code, open the form, then read SQL-4 and SQL-5 (the counts to compare). In the same member session, paste the helper and run `const followup = await sec1("GET", "/api/public/<SLUG>/members/<MEMBER_B_ID>/profile"); followup.status;` (`<SLUG>` is the ON chapter's slug). Require 200 and unchanged OTP/grant counts. | One new OTP row (verified after entry), one grant, one OTP mail; the follow-up request adds nothing | Close the window. SQL-4 and SQL-5 again: equal to the counts read before the follow-up request, and +1 and +1 against the before counts. B is spent |
| C | OFF, C | OFF (`false`); SQL-6 shows no draft | Open the link, enter the PIN, complete the minimum fields, submit | No OTP row, no grant, no OTP mail; one PENDING submission | SQL-6 and the counts again. C is spent |
| N1 to N6 | OFF, one slot each | OFF (`false`); SQL-6 shows no submission and no draft | One submission each, under the mail setting Part E names for that slot | No OTP; one PENDING submission each | SQL-6 and the counts again. Part E restores the mail setting after each failure case and before N6. Each slot is spent |
| E | E, E | ON (`true`); E has no OTP row, grant, submission or draft | Leave the sending screen open; the operator sets the E chapter OFF with REQ-3 and reads it back; request a code (expect OTP off and the ordinary form); submit; choose Update profile (no modal) | No OTP row, no grant, no OTP mail; one PENDING submission; **the E chapter is now OFF** | **Restore ON now:** REQ-3 with `true`, read back by API and SQL-3, before card D, before any other ON check on this chapter, and before closure. Record it as the card E reset. E is spent |
| D | ON, D | ON (`true`), read back immediately before; D is `.bni`; D2 is verified; X, F and L exist; S2 and S3 are ready; the readiness check passed | The matrix D-1 to D-5 in A.2, then the member's retry (RECOVERY section 5) | After D-5 the stored email is D2; the retry adds one OTP row and, after verification, one grant; every refusal leaves the email unchanged | Nothing to restore, and do not set D back. SQL-11 after each step (`expected_email` = D's manifest address after D-1 to D-4, `<D2_EMAIL>` after D-5); SQL-4 and SQL-5 after the retry. A rerun uses a new `<RUN>` |

**Card E variants.** E-AUTOSAVE and E-SUBMIT (B.1) are created with REQ-4 in B.2 step 4. Each variant runs as a card
of its own, after card E: all seven "Before every card" steps apply to it, with its own member and its own capture
window (never card E's window, which must show zero OTP mail). Entry: the E chapter ON (`true`), read back by API and
SQL-3; the variant's member has no OTP row, grant, submission or draft (SQL-4, SQL-5, SQL-6). Each variant records
dirty values, request identity and the draft and submission revisions (SQL-6) before and after re-verification
receives OTP off (C.1 row 12). The slot is spent afterwards. Reset: restore ON with REQ-3 and read it back by API and
SQL-3 after each variant, before the next variant and before card D. Human step - Kronos review team: supply the
operator trigger sequence in Part E. Until validated, these variants are BLOCKED.

No card is reset with SQL. A rerun (for example on a later build) uses a new `<RUN>` and a new set of fixtures; the old
ones stay in place.

### B.6 Walking the order on paper
Walk the table row by row: each row's entry must equal the previous exit of the same chapter.

| Step | Card | Chapter | OTP setting at entry | OTP setting at exit |
|---|---|---|---|---|
| 1 | A | ON | true | true |
| 2 | B | ON | true | true |
| 3 | C | OFF | false | false |
| 4 | N1 to N6 (order and mail settings: Part E) | OFF | false | false |
| 5 | E, then its variants E-AUTOSAVE and E-SUBMIT (BLOCKED until Part E gives the trigger sequence) | E | true | false in the middle, then restored to true after each |
| 6 | D | ON | true (read back again) | true |
| 7 | Closure | all three | ON true, OFF false, E true, or each restored to those values | as left (Part F) |

Card E to card D: E restores its own chapter to `true` and reads it back; D starts by reading the ON chapter back
separately. They share no chapter, so neither can disturb the other.

### B.7 The preservation limitation (applies to every card)
Fresh fixtures keep `Chapter.profilePreservationRequired` `false`. No supported application route or script turns it
on: outside tests, the name occurs only at `prisma/schema.prisma:106`. Don't invent a settings key for it, don't set it
with SQL, and don't claim that any journey with protection on has passed: preservation-enabled browser journeys are
**NOT PROVEN**. Record the flag value (SQL-3) for every card. Rolled-back database probes (Part D, added later) prove the
database guards only, not those journeys.
````

#### 4b-3. Part C
Append this to the same file, directly after Part B:

````markdown

## Part C (T14c): read-only SQL

**Nothing in this part writes.** Don't type `INSERT`, `UPDATE`, `DELETE`, `ALTER`, `DROP`, `TRUNCATE`, `CREATE`, `GRANT`,
`BEGIN` or `COMMIT` here. In particular nothing here changes `profilePreservationRequired`: SQL-3 only reads it. The
only statements that ever set it are the rollback probes in Part D (added later), which must never run under `psql -1`
or `--single-transaction` and must never be followed by `COMMIT`.

The statements are written for `psql`. Start it with `psql -X -q -v ON_ERROR_STOP=1` plus the operator's connection
options; never add `-1` or `--single-transaction`. In another console, replace each `:'name'` with the value in single
quotes and skip the lines that start with a backslash. Every query selects named columns only: none reads a secret
column.

Paste this header once per session. It makes the session refuse writes (a seatbelt, not permission to write):
```sql
\pset pager off
\x off
SET default_transaction_read_only = on;
```
Set the values you need (copy them from the fixture manifest):
```sql
\set chapter_on '<CHAPTER_ON_ID>'
\set chapter_off '<CHAPTER_OFF_ID>'
\set chapter_e '<CHAPTER_E_ID>'
\set member_id '<MEMBER_ID>'
\set expected_email '<EXPECTED_EMAIL>'
```

### SQL-0 The columns this part uses exist (run first; stop on a mismatch)
The base tables are not created by any migration in the repository, so their live definitions are checked, not assumed.
```sql
SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = current_schema()
  AND (table_name, column_name) IN (
    ('Chapter','id'), ('Chapter','name'), ('Chapter','slug'), ('Chapter','status'), ('Chapter','settings'), ('Chapter','profilePreservationRequired'),
    ('Member','id'), ('Member','chapterId'), ('Member','email'), ('Member','status'),
    ('ProfileOtp','id'), ('ProfileOtp','memberId'), ('ProfileOtp','verified'), ('ProfileOtp','expiresAt'), ('ProfileOtp','createdAt'),
    ('ProfileAccessGrant','id'), ('ProfileAccessGrant','memberId'), ('ProfileAccessGrant','purpose'), ('ProfileAccessGrant','expiresAt'), ('ProfileAccessGrant','consumedAt'), ('ProfileAccessGrant','finalSubmissionId'), ('ProfileAccessGrant','createdAt'),
    ('ProfileSubmission','id'), ('ProfileSubmission','memberId'), ('ProfileSubmission','status'), ('ProfileSubmission','revision'), ('ProfileSubmission','submittedAt'), ('ProfileSubmission','submittedData'),
    ('ProfileDraft','memberId'), ('ProfileDraft','state'), ('ProfileDraft','revision'), ('ProfileDraft','updatedAt'))
ORDER BY table_name, column_name;
```
Expected: **32 rows**; `Chapter.settings` and `ProfileSubmission.submittedData` are `jsonb`;
`Chapter.profilePreservationRequired` is `boolean`. Fewer rows or another type: STOP, because the statements below
assume them. Sources: `prisma/schema.prisma:65-106` (Chapter), `:167-219` (Member), `:914-926` (ProfileOtp),
`:928-948` (ProfileAccessGrant), `:507-528` (ProfileSubmission), `:495-505` (ProfileDraft).

### SQL-1 Which database is this
```sql
SELECT current_database() AS database_name, current_user AS db_user;
```
Compare with the identity recorded in `operator-validation`. A different database: STOP.

### SQL-2 Migration inventory
```sql
SELECT migration_name, finished_at IS NOT NULL AS finished, rolled_back_at IS NOT NULL AS rolled_back
FROM _prisma_migrations
ORDER BY migration_name;
```
`_prisma_migrations` is Prisma's own table; its columns are not defined in this repository (NOT VERIFIED). Compare with
the candidate's migration directories on any machine with the repository:
```bash
git ls-tree --name-only <CANDIDATE_SHA> prisma/migrations/ | sed 's#^prisma/migrations/##' | grep -v '^migration_lock.toml$' | LC_ALL=C sort > expected-migrations.txt
# save the migration_name column of SQL-2, one name per line, as applied-migrations.txt
LC_ALL=C sort applied-migrations.txt | comm -3 expected-migrations.txt -
```
At `ac3ac9f5` there are 129 migration directories. Staging may also hold `20261020000100_k6_1_stats_revision`, which
exists only on `next`: record it as "extra, expected". Any other difference, or any `finished` `false` or
`rolled_back` `true`: STOP and report.

### SQL-3 Chapter state: OTP setting and the preservation flag
```sql
SELECT "id", "name", "slug", "status", "profilePreservationRequired",
       "settings"->>'requireProfileOtp' AS require_profile_otp
FROM "Chapter"
WHERE "id" IN (:'chapter_on', :'chapter_off', :'chapter_e')
ORDER BY "name";
```
Expected: 3 rows, `status` `ACTIVE`, `profilePreservationRequired` `false`, and `require_profile_otp` as in B.5 (`true`
for ON and E at entry, `false` for OFF). The query never selects the `publicPin` key.

### SQL-4 OTP rows for one member
```sql
SELECT :'member_id' AS member_id, count(*) AS otp_rows, count(*) FILTER (WHERE "verified") AS verified_rows
FROM "ProfileOtp"
WHERE "memberId" = :'member_id';

SELECT "id", "verified", "expiresAt", "createdAt"
FROM "ProfileOtp"
WHERE "memberId" = :'member_id'
ORDER BY "createdAt";
```
The first statement is the receipt. The second lists rows without the code hash or the address.

### SQL-5 Access grants for one member
```sql
SELECT :'member_id' AS member_id, count(*) AS grants, count(*) FILTER (WHERE "consumedAt" IS NOT NULL) AS consumed
FROM "ProfileAccessGrant"
WHERE "memberId" = :'member_id';

SELECT "id", "purpose", "expiresAt", "consumedAt", ("finalSubmissionId" IS NOT NULL) AS has_final_submission, "createdAt"
FROM "ProfileAccessGrant"
WHERE "memberId" = :'member_id'
ORDER BY "createdAt";
```
Never add `recipientHash`, `nonceHash`, `idempotencyKey` or `finalPayloadHash`.

### SQL-6 Submissions and drafts for one member
```sql
SELECT "id", "status", "revision", "submittedAt",
       (COALESCE("submittedData"->>'email', '') = '') AS payload_email_blank,
       split_part(COALESCE("submittedData"->>'email', ''), '@', 2) AS payload_email_domain
FROM "ProfileSubmission"
WHERE "memberId" = :'member_id'
ORDER BY "submittedAt";

SELECT count(*) AS drafts, count(*) FILTER (WHERE "state" = 'EDITING') AS editing_drafts
FROM "ProfileDraft"
WHERE "memberId" = :'member_id';

SELECT "state", "revision", "updatedAt"
FROM "ProfileDraft"
WHERE "memberId" = :'member_id';
```
The third statement gives the draft's state and revision (never `draftData`); the card E variants read it before and after re-verification.
Expected for a placeholder fixture after its submission: one `PENDING` row and `payload_email_blank` `true` (a blank
prefill is not posted back as the placeholder). At entry the first statement shows no submission, the second shows
`drafts` 0 and the third shows no row. At most one
`PENDING` row per member can exist; the index in SQL-7 refuses a second.
The whole payload (private to the operator; it holds the fixture's profile text and is never a receipt):
```sql
SELECT "id", "status", "revision", "submittedData"
FROM "ProfileSubmission"
WHERE "memberId" = :'member_id'
ORDER BY "submittedAt";
```

### SQL-7 The one-pending-per-member index
```sql
SELECT c.relname AS index_name, i.indisunique AS is_unique, i.indisvalid AS is_valid, pg_get_indexdef(i.indexrelid) AS definition
FROM pg_index i
JOIN pg_class c ON c.oid = i.indexrelid
WHERE c.relname = 'ProfileSubmission_one_pending_per_member';
```
Expected: 1 row, both flags `true`, the definition a unique index on `("memberId")` with a `WHERE` clause on status
`PENDING` and `"memberId" IS NOT NULL` (the cast text may differ). Source:
`prisma/migrations/20260501b_pending_uniq_and_media_xor/migration.sql:24-26`.

### SQL-8 The video-or-photos constraint
```sql
SELECT conname, convalidated, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conname = 'MemberProfile_video_xor_photos';
```
Expected: 1 row. `convalidated` is expected `false`, because the migration adds the constraint `NOT VALID`
(`migration.sql:34-44`); a `true` is recorded, not a failure. Zero rows: STOP.

### SQL-9 The seven guards and four bridges
```sql
SELECT t.tgname AS trigger_name, c.relname AS table_name, p.proname AS function_name, t.tgenabled AS enabled
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_proc p ON p.oid = t.tgfoid
WHERE NOT t.tgisinternal
  AND t.tgname IN (
    'a_profile_preservation_chapter_guard', 'a_profile_preservation_member_delete_guard',
    'a_profile_preservation_member_profile_delete_guard', 'a_profile_preservation_draft_delete_guard',
    'a_profile_preservation_draft_update_guard', 'a_profile_preservation_submission_delete_guard',
    'a_profile_preservation_snapshot_immutable_guard', 'b_profile_preservation_member_bridge',
    'b_profile_preservation_member_profile_bridge', 'b_profile_preservation_draft_bridge',
    'b_profile_preservation_submission_bridge')
ORDER BY t.tgname;
```
Expected: **11 rows**, each `enabled` = `O`, with this pairing (`migration.sql:242-294`):

| Trigger | Table | Function |
|---|---|---|
| `a_profile_preservation_chapter_guard` | `Chapter` | `profile_preservation_chapter_guard_v1` |
| `a_profile_preservation_member_delete_guard` | `Member` | `profile_preservation_delete_guard_v1` |
| `a_profile_preservation_member_profile_delete_guard` | `MemberProfile` | `profile_preservation_delete_guard_v1` |
| `a_profile_preservation_draft_delete_guard` | `ProfileDraft` | `profile_preservation_delete_guard_v1` |
| `a_profile_preservation_draft_update_guard` | `ProfileDraft` | `profile_preservation_draft_update_guard_v1` |
| `a_profile_preservation_submission_delete_guard` | `ProfileSubmission` | `profile_preservation_delete_guard_v1` |
| `a_profile_preservation_snapshot_immutable_guard` | `ProfileSnapshot` | `profile_snapshot_immutable_guard_v1` |
| `b_profile_preservation_member_bridge` | `Member` | `profile_preservation_bridge_v1` |
| `b_profile_preservation_member_profile_bridge` | `MemberProfile` | `profile_preservation_bridge_v1` |
| `b_profile_preservation_draft_bridge` | `ProfileDraft` | `profile_preservation_bridge_v1` |
| `b_profile_preservation_submission_bridge` | `ProfileSubmission` | `profile_preservation_bridge_v1` |

### SQL-10 The five function definitions
```sql
SELECT p.proname AS function_name, md5(pg_get_functiondef(p.oid)) AS definition_md5, pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
WHERE p.proname IN (
  'profile_preservation_bridge_v1', 'profile_preservation_delete_guard_v1',
  'profile_preservation_draft_update_guard_v1', 'profile_preservation_chapter_guard_v1',
  'profile_snapshot_immutable_guard_v1')
ORDER BY p.proname;
```
Expected: 5 rows. Attach the full output. The reconciler compares each body with
`prisma/migrations/20261003120000_profile_preservation/migration.sql` (the functions start at lines 48, 108, 170, 205
and 223).

### SQL-11 Is this the member we think it is
```sql
SELECT "id", "chapterId", "status",
       ("email" = :'expected_email') AS email_matches_manifest,
       split_part("email", '@', 2) AS email_domain
FROM "Member"
WHERE "id" = :'member_id';
```
Expected: 1 row, `status` `ACTIVE`, and `email_matches_manifest` as the step says (`true` at card entry; during card D a
`false` after a refusal means the refusal changed the address: FAIL). It never prints the full address.

### C.1 Every acceptance assertion has a query and a before/after receipt
`db-baseline` holds the before readings, `db-after` the after readings, `db-protections` the catalog readings after the
deploy. Each reading is labelled with the card and the member.

| # | Assertion | Query | Before | After | Pass looks like |
|---|---|---|---|---|---|
| 1 | Card A: repeated unusable requests change no counts | SQL-4, SQL-5 for A | `db-baseline` | `db-after` | OTP rows and grants equal before and after |
| 2 | Card B: exactly one new OTP row, then one grant | SQL-4, SQL-5 for B | `db-baseline` | `db-after` | OTP rows +1 (verified), grants +1 |
| 3 | Cards C and E (not the E variants), and OTP off: no new OTP row, no grant | SQL-4, SQL-5 for C and E | `db-baseline` | `db-after` | both +0 |
| 4 | Submission is durable and the payload carries no placeholder | SQL-6 for C, E, N1 to N6 | `db-baseline` | `db-after` | one `PENDING` row each; `payload_email_blank` `true` for placeholder fixtures |
| 5 | No old draft at card entry | SQL-6 (drafts) | `db-baseline` | none | `drafts` 0 |
| 6 | OTP setting at entry, and ON again after card E | SQL-3 | `db-baseline` | `db-after` | values as in B.5 and B.6 |
| 7 | Preservation flag is `false` on every journey | SQL-3 | `db-baseline` | `db-after` | `false` |
| 8 | Recovery: every refusal leaves the email unchanged; D-5 changes it | SQL-11 | `db-baseline` | `db-after` | `true` after D-1 to D-4 with D's manifest address; after D-5, `false` with D's manifest address and `true` with `<D2_EMAIL>` |
| 9 | Migration inventory before and after the deploy | SQL-2 | `db-baseline` (before) | `db-protections` (after) | as SQL-2 says |
| 10 | Index, constraint, seven guards and four bridges exist | SQL-7, SQL-8, SQL-9, SQL-10 | `db-baseline` | `db-protections` | as each query says |
| 11 | The columns above exist as assumed | SQL-0 | `db-baseline` | none | 32 rows |
| 12 | Card E variants: dirty values, request identity and revisions survive re-verification with OTP off | SQL-4, SQL-5 and the three SQL-6 statements for E-AUTOSAVE and E-SUBMIT | `db-baseline` | `db-after` | BLOCKED until Part E gives the trigger sequence; then as Part E states |

The rollback probes and their independent read-back belong to Part D (added later); the read-back reuses SQL-3 and
SQL-4. `ProfileSnapshot` rows are not a stable "unchanged" signal for fixtures (ordinary writes add them), so no query
here uses them.

Stop conditions for this part: SQL-0 or SQL-1 does not match; a statement fails; any statement would need to write; any
value reads differently from "Expected"; the session is not read-only, or the client wraps these statements in an
unexpected transaction. Normal psql autocommit is permitted for Part C's read-only statements; Part D requires its
separate transaction controls. Record BLOCKED with the output; don't improvise another statement.
````

Rules the PACK text must keep (the review checks each one):
- The three headings are exactly `Part A (T14a): the requests`, `Part B (T14b): fixtures, creation order and card resets`
  and `Part C (T14c): read-only SQL`; the next pack searches for `T14a`, `T14b` and `T14c`.
- No statement in Part C writes, and none selects `codeHash`, `recipientHash`, `nonceHash`, `idempotencyKey`,
  `finalPayloadHash` or `publicPin`.
- Nothing in Parts A to C sets `profilePreservationRequired`, and none of them contains a PIN, password, link, token or
  cookie value.
- Parts D, E and F are **not** written here.

## 5. The exact tests (SEC1-T13b)
All changes are in `src/app/api/chapters/[chapterId]/members/[id]/__tests__/authorization.test.ts`. Nothing else in the
file changes: the 11 existing tests stay exactly as they are.

1. **Constants.** Directly below the `const existingMember = { ... };` line (line 42 at `ac3ac9f5`) add:
   ```ts
   const CORRECTED_EMAIL = "priya.shah@company.co.in";
   const OTHER_MEMBER_ID = "33333333-3333-4333-8333-333333333333";
   ```
   `existingMember.email` is `member@example.test`, so the corrected address is a different, usable one and the update
   really changes the email.
2. **Five new tests.** Add all five inside `describe("member detail authorization and protected deletion", ...)`, just
   above its closing `});` (the last line of the file), after the existing last test. Names exactly as written:

```ts
  // SEC-1 (SEC1-T13b): who may correct a member's email, and what a refused attempt leaves behind.
  // These tests pin the existing route with mocked dependencies. Live authority is proved on staging (card D).

  it("SEC1 correction: email-only update asks for chapter.manage and writes only the email", async () => {
    mockPrisma.member.findFirst.mockResolvedValue(existingMember);
    mockPrisma.member.update.mockResolvedValue({ ...existingMember, email: CORRECTED_EMAIL });
    const response = await PUT(putRequest({ email: CORRECTED_EMAIL }), params);
    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "chapter.manage");
    expect(mockPrisma.member.findFirst).toHaveBeenCalledWith({ where: { id: MEMBER_ID, chapterId: CHAPTER_ID } });
    expect(mockPrisma.member.findUnique).toHaveBeenCalledWith({ where: { chapterId_email: { chapterId: CHAPTER_ID, email: CORRECTED_EMAIL } } });
    expect(mockPrisma.member.update).toHaveBeenCalledTimes(1);
    expect(mockPrisma.member.update).toHaveBeenCalledWith({ where: { id: MEMBER_ID }, data: { email: CORRECTED_EMAIL } });
    expect(await response.json()).toEqual({ data: { ...existingMember, email: CORRECTED_EMAIL } });
  });

  it("SEC1 correction: a denied role gets 403 and nothing is read or written", async () => {
    mockAuth.mockResolvedValue({ user: { id: "lt-no-designations", role: "LT_MEMBER" } });
    deny();
    const response = await PUT(putRequest({ email: CORRECTED_EMAIL }), params);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "chapter.manage");
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.member.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.update).not.toHaveBeenCalled();
  });

  it("SEC1 correction: a member outside the chapter gets 404 and nothing is written", async () => {
    mockPrisma.member.findFirst.mockResolvedValue(null);
    const response = await PUT(putRequest({ email: CORRECTED_EMAIL }), params);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Member not found" });
    expect(mockPrisma.member.findFirst).toHaveBeenCalledWith({ where: { id: MEMBER_ID, chapterId: CHAPTER_ID } });
    expect(mockPrisma.member.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.update).not.toHaveBeenCalled();
  });

  it("SEC1 correction: an invalid email format gets 400 and nothing is written", async () => {
    mockPrisma.member.findFirst.mockResolvedValue(existingMember);
    for (const bad of ["not-an-email", "member@", "member @company.co.in", ""]) {
      const response = await PUT(putRequest({ email: bad }), params);
      const body = (await response.json()) as { error?: string };
      expect(response.status, JSON.stringify(bad)).toBe(400);
      expect(body.error, JSON.stringify(bad)).toBe("Validation error");
    }
    expect(mockPrisma.member.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.update).not.toHaveBeenCalled();
  });

  it("SEC1 correction: a duplicate email in the same chapter gets 400 and nothing is written", async () => {
    mockPrisma.member.findFirst.mockResolvedValue(existingMember);
    mockPrisma.member.findUnique.mockResolvedValue({ id: OTHER_MEMBER_ID, chapterId: CHAPTER_ID, email: CORRECTED_EMAIL });
    const response = await PUT(putRequest({ email: CORRECTED_EMAIL }), params);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "A member with this email already exists in this chapter" });
    expect(mockPrisma.member.findUnique).toHaveBeenCalledWith({ where: { chapterId_email: { chapterId: CHAPTER_ID, email: CORRECTED_EMAIL } } });
    expect(mockPrisma.member.update).not.toHaveBeenCalled();
  });
```

Notes:
- The route checks in this order: permission, member in this chapter, address shape, duplicate, write
  (`members/[id]/route.ts:87-121`), which is why test 3 sees no duplicate lookup and test 4 sees no write.
- The update's `data` is exactly `{ email }` because every other field spreads `undefined`/`false`
  (`route.ts:150-166`; `droppedAt` stays undefined when no `status` is sent, `src/lib/members/drop-tracking.ts:26-28`).
- The 400 for a bad address is the route's `ZodError` branch (`route.ts:169-175`, zod 4 names its error `ZodError`).
  The sibling test `members/__tests__/route.test.ts:97-108` already pins the same branch for the list route.
- Test 2 uses the file's own `deny()` helper: it proves that the route asks for `chapter.manage` and stops on a denial.
  It cannot tell an LT account without designations from any other denied account; the live card D does.

### 5a. Order of work (and why there is no red run)
These tests pin behaviour that already exists, so they are expected to **pass the first time**. A failure is a finding,
not a typo: see "If you get stuck".
1. Add the constants and the five tests.
2. Run the new tests alone:
   ```bash
   npm run test:unit -- "members/[id]/__tests__/authorization.test.ts" -t SEC1 > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"
   ```
   Expected: 5 passed (the 11 older tests are listed as skipped by `-t`; that's expected). Record the exit code and
   copy the sanitised counts only (the output rule of §2).
3. Run the whole file:
   ```bash
   npm run test:unit -- "members/[id]/__tests__/authorization.test.ts" > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"
   ```
   Expected: 16 passed (11 + 5). Record the exit code and copy the sanitised counts only.
4. Then write the two documents (§4), commit (§7), and run the gate (§6).

## 6. Commands: the SEC1-T14G gate (run at the checkpoint SHA; each command must exit 0)

### 6a. The offline checklist (documents against source and decisions)
Run each from the worktree at the checkpoint commit and paste the output. None of them touches staging.

1. **Whitespace and line endings.**
   ```bash
   git diff --check gitlab/hotfix/sec1 HEAD        # prints nothing
   ```
2. **The anchors are still true** (the cited source files are unchanged since the base):
   ```bash
   git diff --stat ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD -- \
     src/app/api/chapters/route.ts "src/app/api/chapters/[chapterId]/route.ts" "src/app/api/chapters/[chapterId]/settings/route.ts" \
     "src/app/api/chapters/[chapterId]/members/route.ts" "src/app/api/chapters/[chapterId]/members/[id]/route.ts" \
     src/app/api/users/route.ts "src/app/api/chapters/[chapterId]/lt-users/route.ts" "src/app/api/chapters/[chapterId]/lt-users/[userId]/route.ts" \
     "src/app/api/chapters/[chapterId]/public-token/route.ts" "src/app/api/chapters/[chapterId]/role-definitions/route.ts" \
     src/lib/validations/chapter.ts src/lib/validations/member.ts src/lib/validations/member-bands.ts src/lib/validations/user.ts src/lib/validations/lt-user.ts \
     src/lib/authorization/chapter-action.ts src/lib/auth.ts src/lib/auth.config.ts src/lib/public-pin.ts src/lib/public-token.ts \
     src/lib/roles/chapter-provisioning.ts src/lib/roles/chapter-provisioning-contract.ts \
     "src/app/api/internal/chapter-provisioning/notifications/route.ts" "src/app/profile/[token]/[memberId]/page.tsx" \
     prisma/schema.prisma prisma/migrations                       # prints nothing
   ```
   Any output means a cited file changed since `ac3ac9f5`: see "If you get stuck".
3. **Source-to-request checklist.** For each of REQ-1 to REQ-9 and the matrix rows D-1 to D-5, read the cited lines
   (`git show HEAD:"<path>" | sed -n '<from>,<to>p'`) and confirm the body fields, the success shape and every listed
   refusal text. Paste a table with one row per request: the request, the source file and lines, "body matches: yes",
   "refusals match: yes". Anything you cannot confirm is changed in the document, not in the table. Add one row for the
   card B follow-up request in B.5: it cites no lines, so read the `GET` handler in
   `src/app/api/public/[token]/members/[memberId]/profile/route.ts` at `HEAD` (packs 04 and 05 changed this file, so it
   is not in the item 2 list) and confirm the path, that the slug is accepted as the first segment
   (`resolveChapterByToken` in `src/lib/public-token.ts`) and that the `GET` handler writes nothing.
4. **SQL names against both snapshots** (the hotfix base and staging at `b50071e3a2ba1cea72fbfc8c880f26912d05c0a1`):
   ```bash
   check() { sha=$1; model=$2; shift 2; block=$(git show "$sha:prisma/schema.prisma" | awk -v m="model $model {" 'index($0,m)==1 {f=1} f {print} f && /^}/ {exit}'); for col in "$@"; do if echo "$block" | grep -Eq "^[[:space:]]+$col[[:space:]]"; then echo "ok   $model.$col"; else echo "MISSING $model.$col"; fi; done; }
   for sha in ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 b50071e3a2ba1cea72fbfc8c880f26912d05c0a1; do
     echo "== $sha"; git cat-file -e "$sha^{commit}" || { echo "commit missing: run git fetch gitlab"; continue; }
     check $sha Chapter id name slug status settings profilePreservationRequired
     check $sha Member id chapterId email status
     check $sha ProfileOtp id memberId verified expiresAt createdAt
     check $sha ProfileAccessGrant id memberId purpose expiresAt consumedAt finalSubmissionId createdAt
     check $sha ProfileSubmission id memberId status revision submittedAt submittedData
     check $sha ProfileDraft memberId state revision updatedAt
   done
   ```
   Each snapshot must print 32 `ok` lines and no `MISSING`. Then confirm the 11 triggers and 5 functions of SQL-9 and
   SQL-10 against the migration: `git show HEAD:prisma/migrations/20261003120000_profile_preservation/migration.sql | grep -n -E "CREATE TRIGGER|CREATE OR REPLACE FUNCTION"`
   must list 11 `CREATE TRIGGER` lines and 5 function lines with exactly the names in Part C. Paste both outputs.
5. **Acceptance-to-query map.**
   ```bash
   for n in 0 1 2 3 4 5 6 7 8 9 10 11; do git grep -c "^### SQL-$n " -- docs/sec1/SEC-1-STAGING-PROOF-PACK.md; done   # twelve lines, each ending :1
   ```
   and confirm table C.1 has 12 rows, each naming queries that exist.
6. **Safety scans.**
   ```bash
   git grep -n -E "^[[:space:]]*(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE|CREATE|GRANT|BEGIN|COMMIT)\b" -- docs/sec1/SEC-1-STAGING-PROOF-PACK.md docs/sec1/SEC-1-RECOVERY.md   # prints nothing
   git grep -n -E "COMMIT|psql -1|--single-transaction|profilePreservationRequired" -- docs/sec1/SEC-1-STAGING-PROOF-PACK.md docs/sec1/SEC-1-RECOVERY.md
   git grep -n -i -E "codeHash|recipientHash|nonceHash|idempotencyKey|finalPayloadHash|publicPin" -- docs/sec1/SEC-1-STAGING-PROOF-PACK.md
   git grep -n -i -E "(pin|password|token|cookie)[\"']?[[:space:]]*[:=][[:space:]]*[\"'][^<\"']" -- docs/sec1/SEC-1-STAGING-PROOF-PACK.md docs/sec1/SEC-1-RECOVERY.md
   git grep -n -E "[A-Za-z0-9._-]+@[A-Za-z0-9.-]+" -- docs/sec1/SEC-1-STAGING-PROOF-PACK.md docs/sec1/SEC-1-RECOVERY.md
   ```
   The first prints nothing. For the second, paste every hit and mark it "read" (a SELECT list, a heading, a sentence
   about reading) or "never" (a sentence that forbids it); a hit that sets the flag is a stop. In the third, every hit
   is a sentence that forbids selecting or printing the column, or the REQ-1 and REQ-2 request text that names
   `publicPin` as a body field; none is a column in a SELECT list. The fourth prints nothing. In the
   fifth, every address uses `<RUN>`, `<FIXTURE_DOMAIN>`, `<..._EMAIL>`, `kronos.bni` or is one of the document's own
   examples (`Priya@x.in`, `priya@x.in`, `first.last@kronos.bni`, `member@`, `@example.`).
7. **D1 checklist for the recovery document.** Paste this table with the section of `SEC-1-RECOVERY.md` that covers each
   row: independent identity check; independent inbox check; scoped GET; email-only PUT; read-back; member retry;
   permission stop (403); foreign member stop (404); format stop (400); duplicate stop (400); no-inbox limitation;
   no invented screen; no agent correction; production needs its own authorization. Then:
   ```bash
   git grep -c -F "No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help." -- docs/sec1/SEC-1-RECOVERY.md
   git grep -c -F "Verification email is temporarily unavailable. Please try again later or contact your chapter administrator." -- docs/sec1/SEC-1-RECOVERY.md
   ```
   Each prints a count of at least 1.
8. **Card walk on paper.** Walk cards A to E in B.5 and the order table in B.6, then the E-to-D step. Paste B.6 with
   "entry = previous exit: yes" on every row, and confirm every B.5 card row has an entry setting, a fixture state and a
   reset or read-back cell, and that the card E variants note names the two extra members that B.1 lists and gives each its
   own capture window, entry setting and reset.

### 6b. The four commands
First confirm nothing is left over from earlier edits: `git status --short` prints nothing. Then run each command on
its own and write down its exit code right after it. Each carries the output rule of §2 (`> "$HOME/sec1-local-check.txt"
2>&1`, then its exit code; display or paste only exit codes, test/file pass, fail and skip counts, and filenames or test
names with timing fields removed; never display or copy raw logs; capture each result before running the next command):
```bash
npm run lint > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"
npx tsc --noEmit > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"
npm run test:unit -- "members/[id]/__tests__/authorization.test.ts" src/lib/member-access/sec1-regression.test.ts "members/[memberId]/profile/route.test.ts" > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"
npm run build > "$HOME/sec1-local-check.txt" 2>&1; echo "exit code: $?"
```
For lint, tsc and build the exit code is the receipt. If one of them is not 0, record the exit code and the file names
and error counts only.
- The unfiltered test run must report `Test Files 3 passed (3)`, with `authorization.test.ts` at 16 tests,
  `sec1-regression.test.ts` unchanged at 4 and the profile `route.test.ts` unchanged from your baseline: the total is your
  baseline total plus 5. No skipped required cases.
- Then add `-t SEC1 --reporter=verbose` to the same test command, still ending with `> "$HOME/sec1-local-check.txt"
  2>&1; echo "exit code: $?"`. It must pass these nine cases, and no `SEC1` case may fail (Vitest lists the tests
  excluded by `-t` as skipped; that's expected). To list the case names with the timing removed:
  ```bash
  grep -E '^[[:space:]]+.*[.]test[.]tsx?(:[0-9]+:[0-9]+)? > .*SEC1' "$HOME/sec1-local-check.txt" | sed -E 's/ +[0-9]+(\.[0-9]+)?m?s$//'
  ```

  | # | Test name | File |
  |---|---|---|
  | 1 | `SEC1 policy and adapter agree` | `src/lib/member-access/sec1-regression.test.ts` |
  | 2 | `SEC1 route harness sends one code to a usable stored email` | same |
  | 3 | `SEC1 route with real sendOtp creates zero rows for unusable email` | same |
  | 4 | `SEC1 route authorization matrix` | same |
  | 5 | `SEC1 correction: email-only update asks for chapter.manage and writes only the email` | `src/app/api/chapters/[chapterId]/members/[id]/__tests__/authorization.test.ts` |
  | 6 | `SEC1 correction: a denied role gets 403 and nothing is read or written` | same |
  | 7 | `SEC1 correction: a member outside the chapter gets 404 and nothing is written` | same |
  | 8 | `SEC1 correction: an invalid email format gets 400 and nothing is written` | same |
  | 9 | `SEC1 correction: a duplicate email in the same chapter gets 400 and nothing is written` | same |

  The profile `route.test.ts` also contains `SEC1` cases from packs 04 and 05; they match the same filter. Paste their
  names with the timing fields removed (the command above), each `passed`. This pack asserts no count for them.
- Don't edit, skip or loosen any test to make the gate pass.

### The PROOF section: append to `docs/sec1/SEC-1-PROOF.md` (commit 2)
Don't change the group 1, 2, 3 or 4 sections. Add this at the end, filled in (paste the real git and document output; for every local `npm` or `npx` command paste the exit code and sanitised counts only, per the output rule of §2, never a raw log):

```markdown
# SEC-1 group 5 proof (SEC1-T13a..T14G)

- Branch: sec1/p5-recovery-pack, branched from gitlab/hotfix/sec1 at <SHA> (contains pack 05's merge)
- Base check: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD` -> BASE-OK
- Checkpoint SHA (the commit every command below ran on): <full 40-char SHA>
- Machine: <...>; `node -v`: <...>

## Gate exits at the checkpoint SHA
| Command | Exit | Exit code and sanitised counts only |
|---|---|---|
| npm run lint | 0 | exit code 0 |
| npx tsc --noEmit | 0 | exit code 0 |
| npm run test:unit -- <the 3 filters from pack 06 §6b> | 0 | Test Files 3 passed (3) / Tests N passed (N); no skipped required cases |
| npm run build | 0 | exit code 0 |

## Baseline and counts
Per file, before my change / after: authorization.test.ts 11 / 16; sec1-regression.test.ts <n> / <n>; profile route.test.ts <n> / <n>. Total before <N> / after <N+5>.

## Named SEC1 cases (verbose -t SEC1 run)
<the nine-row table from pack 06 §6b, each "passed">
Other SEC1 cases in the profile route test (packs 04 and 05): <names with timing fields removed, each "passed">
Name-filtered run: the nine named cases passed, 0 failed; the other tests were excluded by `-t` (expected).

## T13b run
New tests alone (`-t SEC1`, authorization file): <exit code and sanitised counts only>; whole file: <exit code and sanitised counts only>. They passed on the first run: they pin existing behaviour, so there is no red run.

## Offline checklist (T13a, T14a, T14b, T14c)
1. `git diff --check`: <pasted>   2. Anchors unchanged since the base: <pasted>
3. Source-to-request table: <pasted>   4. SQL names, both snapshots, plus trigger and function names: <pasted>
5. Acceptance-to-query map: <pasted>   6. Safety scans, every hit classified: <pasted>
7. D1 checklist and the two verbatim D2 strings: <pasted>   8. Card walk on paper and the E-to-D step: <pasted>

## What is and is not proved
Proved here: the documents agree with the source at the base, and the five mocked tests pin who may correct a member's
email and that a refused attempt writes nothing. NOT proved: any request, query, login, mail path or database state on
staging. Every request and every statement in `SEC-1-RECOVERY.md` and Parts A to C of `SEC-1-STAGING-PROOF-PACK.md` is
UNVALIDATED until the operator's `operator-validation` receipt says otherwise. Live correction authority is pending the
card D rehearsal. Preservation-enabled browser journeys remain NOT PROVEN.
```

## 7. Commit, push, MR
Two commits, because the PROOF has to name the SHA of the files it proves:
1. **Commit 1 (the checkpoint):** files 1 to 3 of §3.
   Message: `docs(sec1): recovery procedure, staging proof pack parts A-C, correction authorization tests (SEC1-T13a..T14c)`.
   Then do §6 on this commit.
2. **Commit 2:** only `docs/sec1/SEC-1-PROOF.md`.
   Message: `docs(sec1): SEC-1 group 5 proof at <checkpoint short SHA>`.
   Check `git diff --stat <checkpoint SHA>..HEAD` shows only that one file.

If a check fails and you fix a file, make a new commit, then redo §6 on it. The checkpoint is always the last commit
that changed files 1 to 3.

Push: `git push gitlab sec1/p5-recovery-pack`.

Open the MR:
- **Source** `sec1/p5-recovery-pack`, **target `hotfix/sec1`**. The GitLab form defaults to another target branch;
  change it. **Never** `main`, **never** `next`.
- Title: `SEC-1 phase 5: recovery procedure, correction tests, staging pack parts A-C (SEC1-T13a..T14G)`.
- Description: the acceptance card (§8) filled in, then the merge-rules checklist (§8b).
- With glab, if you use it:
  `glab mr create --source-branch sec1/p5-recovery-pack --target-branch hotfix/sec1 --title "SEC-1 phase 5: recovery procedure, correction tests, staging pack parts A-C (SEC1-T13a..T14G)" --draft`,
  then `glab mr update <MR id> --ready --label status::ready-to-merge` only once every card line you own is complete.

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA** (the PROOF commit);
2. the acceptance card (§8) is in the MR description with every line you own filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR;
4. the merge-rules checklist (§8b) is in the MR description with your lines ticked.

You don't need to ask anyone for a review or an approval. Our review job picks the MR up, runs the independent and the
security review on your exact head SHA, and merges it into `hotfix/sec1` in the next window. If we need changes, we post
them as MR comments tied to a card line; fix them and push. A new push means we review the new head again.
**Do not merge, do not set auto-merge, do not rebase after review starts.**

## 8. Acceptance card (copy into the MR description and fill in every line)
```
PACK 06 (SEC-1 phase 5: recovery document, correction tests, staging pack parts A-C) acceptance card
Start message seen (pack 05 merged into hotfix/sec1): yes/no, link ________
HOTFIX_SHA from the start message: ________   `git rev-parse gitlab/hotfix/sec1` before branching: ________
PACK02-OK, PACK03-OK, PACK04-OK, PACK05-OK printed: yes/no   `git ls-tree --name-only gitlab/hotfix/sec1 src/lib/member-access/ src/test/ docs/sec1/` (paste): ________
`git log --oneline ac3ac9f5..gitlab/hotfix/sec1` (paste; only packs 02 to 05 and their merges): ________
Branched from (gitlab/hotfix/sec1 SHA): ________
Checkpoint SHA (last commit that changed files 1-3): ________   Head SHA (PROOF commit): ________
Pipeline: #____ success on head: yes/no
[ ] 1. Base: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK` prints BASE-OK (paste)
[ ] 2. MR target is hotfix/sec1 (paste the MR's "into" line); not main, not next
[ ] 3. `git diff --stat gitlab/hotfix/sec1...HEAD` pasted: exactly the 4 files of pack §3
[ ] 4. AUTH_TEST: paste `git diff gitlab/hotfix/sec1...HEAD -- "src/app/api/chapters/[chapterId]/members/[id]/__tests__/authorization.test.ts"`.
       Only the two constants and the five tests were added; no existing line changed; the five names are exact
[ ] 5. Baseline (pack §2): `Test Files 3 passed (3)`; per-file counts and the total before the change (paste the exit code and sanitised counts only)
[ ] 6. T13b run (pack §5a): `-t SEC1` shows 5 passed; whole file shows 16 passed; no red run, by design (paste the exit code and sanitised counts only, for both)
[ ] 7. RECOVERY: the D1 checklist table, the two verbatim D2 string counts, and the statement that it claims no edit screen,
       no agent correction and no support for a member without an inbox (paste pack §6a item 7)
[ ] 8. PACK: the anchors check (empty output), the source-to-request table and the SQL-names output for both snapshots,
       32 `ok` lines each (paste pack §6a items 2, 3, 4)
[ ] 9. PACK: the acceptance-to-query map (twelve `:1` lines) and the card walk, including E to D (paste pack §6a items 5, 8)
[ ] 10. Safety scans: first scan empty, every hit of the others classified read/never/example (paste pack §6a item 6)
[ ] 11. `git diff --check gitlab/hotfix/sec1 HEAD` prints nothing (paste)
[ ] 12. Gate at the checkpoint SHA: lint, tsc, test:unit (Test Files 3 passed (3), total = baseline + 5, no skipped
        required cases), build: all exit 0 (paste the exit code and sanitised counts only)
[ ] 13. Verbose -t SEC1 run: the nine named cases of pack §6b passed, 0 failed, plus the profile route SEC1 names (paste the names with timing fields removed)
[ ] 14. Files outside pack §3 changed: "none" (anything else is BLOCKED, not fixed)
[ ] 15. docs/sec1/SEC-1-PROOF.md has the group-5 section naming the checkpoint SHA, groups 1-4 unchanged, and
        `git diff --stat <checkpoint>..HEAD` shows only that file (paste)
[ ] 16. The PROOF "What is and is not proved" paragraph is present and says UNVALIDATED, live authority pending and
        preservation journeys NOT PROVEN
[ ] 17. MR pipeline `unit-tests` (whole suite), `lint-and-typecheck` and `build-verify` green on the head SHA
[ ] 18. (we do this) our checks PASS and Sol PASS on the head SHA, MR mergeable; merged into hotfix/sec1 in the next
        window; hotfix/sec1 pipeline green afterward. Nothing in this MR is run on staging: the operator's session
        comes after the next pack.
```

### 8b. Merge-rules checklist (from KHUSHI-MERGE-RULES; copy it under the card)
For `hotfix/sec1` the lines marked "(us)" are ours, not yours. Review agents review and merge. For both `next` and
`hotfix/sec1`, these gates replace the per-SHA Sasha approval requirement: pipeline green on the exact head SHA, our
checks PASS, Sol PASS, mergeable, and next window. Every changed head requires fresh review. The requirement to be up to
date with `next` does not apply to `hotfix/sec1`.
```
[ ] Pipeline green on head <sha>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-17 above (documents, unit tests on my machine and the MR pipeline; no staging for this pack)
[ ] status::ready-to-merge label
[ ] (us) Our checks PASS on head <sha>: <links>
[ ] (us) Sol PASS on head <sha>: <link>
[ ] (us) MR mergeable
[ ] (us) Merged in the next window; hotfix/sec1 pipeline green afterward
```

## 9. What "done" means
All of these are true:
- the MR is open from `sec1/p5-recovery-pack` to `hotfix/sec1`;
- its pipeline is green on the head SHA;
- card lines 1-17 are filled with pasted evidence, and the §8b checklist lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- `docs/sec1/SEC-1-PROOF.md` has the group-5 section and names the checkpoint SHA;
- no file outside §3 is changed, and Parts D, E and F of the operator pack are not written.

Anything less is **not done** and not ready to merge: the review job marks it CHANGES NEEDED.

## If you get stuck
- **If a line number in this pack doesn't match the file:** search for the quoted code text instead, then carry on. Line
  numbers can drift; the code text is the source of truth.
- **If `hotfix/sec1` doesn't contain packs 02 to 05** (a `-OK` word is missing, files are missing from `ls-tree`, or
  `git rev-parse` doesn't match our start message): stop. Don't branch from anything else. Post the outputs of the §2
  commands to us.
- **If the baseline run shows fewer than 3 files, or any red:** stop and post the exit code and sanitised counts only (the output rule of §2). The three filters are plain
  text matches on the path; a filter that selects nothing means a typo in the command or a moved file.
- **If one of the five new tests fails on the unchanged route:** don't edit the route and don't change an expectation to
  make it pass. Copy the exit code, the sanitised counts and the failing test names (timing fields removed) and mark
  BLOCKED. Two cases to name: a `500` instead of `400` in the invalid-format test
  (the route's `ZodError` branch did not catch it), and an `update` call whose `data` holds more than `{ email }`. Either
  is a finding about the route, not about your test.
- **If the §6a item 2 command prints a file:** a cited source file changed since `ac3ac9f5`. Re-read the cited lines of
  that file. If only line numbers moved, correct the numbers in the PACK or RECOVERY text and say so on card line 8. If
  a body field, a status, a refusal text, a table or a column name changed, don't guess: BLOCKED with the diff.
- **If a doc check fails** (whitespace, a scan hit that sets `profilePreservationRequired`, a missing `### SQL-n`
  heading, a secret-looking value): fix the document, make a new commit, and redo §6 on it.
- **If you think a request or query in the documents is wrong against what you read in the source:** change the
  document to match the source, say what and why on the card, and keep every other word. If the source contradicts a
  decision in this pack (for example an endpoint that doesn't exist), don't invent a replacement: BLOCKED with the
  evidence.
- **If a required check fails after a real attempt** (a test, lint, tsc, build or the pipeline): diagnose and fix
  failures within the four permitted files, then repeat the required receipts at the new checkpoint. If an external
  prerequisite or necessary out-of-scope change prevents completion, push a Draft MR titled `BLOCKED:`, include the failure
  (the exit code, the sanitised counts and the failing file or test names, timing fields removed; no raw logs) and
  your diagnosis, and identify the missing prerequisite. This is an incomplete escalation, never a completed
  handoff.

  Do not start pack 07 or apply `status::ready-to-merge` while it's BLOCKED. BLOCKED is incomplete and never merges. We
  answer on the MR.
- Don't change the design to make a check pass: not the test names, not the five assertions' meaning, not the request
  bodies, not the fixture slots or the E chapter, not the "read, never write" rule for `profilePreservationRequired`,
  not the PROOF wording.
- Don't write Parts D, E or F, don't touch the route, and don't run any request or query from the documents.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Checked read-only at `ac3ac9f5` (`git show` / `git grep`) and against packs 03 to 05 and the part of 07 that exists when
this was written; nothing was run. Counts (AUTH_TEST 11 to 16, REG 4) and "the tests pass first time" are derived from
reading. Facts-file ambiguities touching group 5 are resolved from their PROPOSAL lines, as below.

1. **A13 (document locations).** `docs/sec1/SEC-1-RECOVERY.md` and `docs/sec1/SEC-1-STAGING-PROOF-PACK.md`; PROOF
   sections appended to `docs/sec1/SEC-1-PROOF.md`. The planning-folder copies of v6 stay with the controller.
2. **A14 (T13b target email).** `existingMember.email` is `member@example.test`; the tests use `priya.shah@company.co.in`
   and assert `data` equals `{ email }`.
3. **A15 (live authority).** The mocks prove the route's checks only. The denied-role test cannot tell an LT account
   without designations from any denied actor. In fact no LT designation grants `chapter.manage`
   (`chapter-action.ts:618-681`), so an LT with designations is refused too. Live proof is card D.
4. **A16 (PUT accepts unusable replacements; duplicates are exact-text).** No code change (v6 "Don't touch:
   permissions"). RECOVERY section 3 makes the human apply the SEC-1 rule and a case-insensitive duplicate search. The
   search covers current and archived members on every page, because at `ac3ac9f5` the members list route excludes
   archived members for `status=ALL` (`members/route.ts:61-62`) and paginates (`:85-86`), while the database uniqueness
   is on `(chapterId, email)` for all members.
   **Owner follow-up suggested:** apply `isUnusableMemberEmail` and a lower-cased duplicate check in the PUT route.
5. **A17 (public-token POST rotates).** Part A says GET first and POST once only for a new synthetic chapter whose GET
   returned `null`. Newly found: the profile page redirects a token link to the slug link and the resolver accepts either
   (`page.tsx:54-56`, `public-token.ts:45-51`), so the cards use the slug link and the token step is kept only because v6
   asks for it.
6. **A18 (card E shares chapter state).** Resolved with the first PROPOSAL option: E gets its own chapter, and the ON
   read-back before every ON card stays. This adds a third chapter to v6's "ON/OFF" naming; the owner may prefer strict card
   order on two chapters.
7. **A22 (settings-change mail from the PIN PUT)** is in Part B.4. **Newly found:** chapter creation also queues a
   "ready for setup" mail to the acting SUPER_ADMIN, delivered later by the worker (`chapter-provisioning.ts:243-250`,
   notifications route `:17-24`). Neither v6 nor the facts list it; Part B.4 tells the operator to take a setup baseline
   and classify mail by subject.
8. **A23 (fixture disposition).** Part B says "left in place; no delete, soft or hard". The closure wording itself is
   the next pack's.
9. **A25 (operator identity).** The PACK header and the table in section 1 say: the operator is the Kronos review team or
   the owner, never Khushi. Khushi writes documents and mocked tests and receives sanitized receipts.
10. **A26 (fixture inboxes and relay).** Items (a), (d), (e) are in Part B.1 (`<FIXTURE_DOMAIN>`, unique valid `.bni`
    placeholders, no reserved-domain fixture). Items (b) and (c) (a sink-only relay, a controlled notify address) are
    for Part E in the next pack; this pack says only that Part E must exist before a session starts.
11. **A30 (account emails).** REQ-5 requires a lower-case `<CA_EMAIL>` with the reason (`users/route.ts:129-133` vs
    `auth.ts:138`). LT creation lower-cases itself (`lt-users/route.ts:168-170,204`).
12. **A33 (redaction).** Part A names, per request, what is never printed. The common receipt header and filenames are
    Part F's.
13. **Newly found: a malformed `creationRequestId` is a plain 500.** The route reads any string
    (`chapters/route.ts:27`), the contract wants a UUID (`chapter-provisioning-contract.ts:26`) and its error type is not
    mapped (`chapters/route.ts:34-36`). Part A tells the operator to use `crypto.randomUUID()`. Not a SEC-1 fix.
14. **Newly found: the settings PATCH silently drops unknown keys with 200** (`settings/route.ts:11-28`). Part A warns
    that sending `profilePreservationRequired` there does nothing, so nobody mistakes it for an activation route (v6: no
    supported activation route exists; `git grep` at `ac3ac9f5` finds the name only at `schema.prisma:106` outside tests).
15. **Vitest file filters (closes the question in packs 02 to 05).** Vitest 4.1.4, the pinned version, matches each
    filter as a case-insensitive substring of the relative path (read from `filterFiles` in `vitest/dist/chunks/cli-api.*.js`
    in a sibling worktree's `node_modules`; main has none). Square brackets are literal. AUTH_TEST and PROFILE_TEST each
    match one file at `ac3ac9f5`. REG is created by pack 02; verify all three against the merged starting SHA. A real run
    is still the proof, so §2 has the baseline.
16. **Why the foreign-member and readiness checks use F and an identity body.** A refusal that wrongly returns 200 would
    write a real fixture. D-2 targets F (nobody depends on F) and the LT readiness check sends D's own current address,
    so a wrong success changes nothing.
17. **Console requests, not a login script.** Whether a same-origin request from the browser console passes the staging
    edge protection, `GET /api/auth/session`, a forced first-login password change and the NextAuth exchange are NOT
    VERIFIED. They are `operator-validation` items.
18. **Part C assumptions that need the live database.** `_prisma_migrations` columns, `jsonb` for `Chapter.settings` and
    `ProfileSubmission.submittedData`, and the base table definitions are not in the repository; SQL-0 checks them first
    (32 rows). `psql` is assumed; SQL-4 and SQL-6 give counts and flags instead of full addresses.
19. **No mutation receipt for T13b.** v6 asks for none, and the tests pin existing behaviour, so there is no red run. A
    mutation (for example changing the PUT capability in the route) would touch a "Don't touch: permissions" file, so it
    is left out. Add one only if you want it.
20. **Ordering with the next pack.** Pack 07 reads `Part A`, `Part B`, `Part C` by their `T14a`, `T14b`, `T14c` headings
    and appends `Part D`, `E`, `F` and a "Staging rehearsal result" section to RECOVERY. This pack leaves exactly those
    places open. R1 is decided: deploy the exact hotfix/sec1 SHA directly to staging, freeze next throughout the session,
    and forward-merge later through the reviewed gate. Human step — review team: supply the approved starting SHA and
    review/merge through the gate using merge commits. Human step — owner: name the operator. Human step — operator:
    validate operational inputs and execute only after Parts D–F are complete.
21. **Line numbers on staging.** `[chapterId]/route.ts` and `chapter-action.ts` differ on staging
    (`b50071e3a2ba1cea72fbfc8c880f26912d05c0a1`) from the base;
    the anchors in the documents are the hotfix base's. After the forward merge they may move. §6a item 2 is the check
    for any later re-use.
22. **Merge rules vs `hotfix/sec1`.** As in packs 03 to 05: review agents review and merge; per-SHA Sasha approval is
    replaced by the listed gates; up-to-date with `next` does not apply.
23. **T14b coverage (card B follow-up and the card E variants).** Card B's follow-up request is now specified: a `GET` of
    the member's profile through the ON chapter's slug (`src/app/api/public/[token]/members/[memberId]/profile/route.ts`,
    the `GET` handler; it checks the PIN cookie and the access grant and writes nothing), which must answer 200 with the
    OTP and grant counts unchanged. Card E also needs two further usable members in the E chapter (E-AUTOSAVE and
    E-SUBMIT, listed in B.1) whose dirty values, request identity and draft and submission revisions are recorded before
    and after re-verification receives OTP off. Each variant runs as a card of its own after card E, with its own
    capture window and the ON reset of B.5 after it. The receipt is SQL-4, SQL-5 and the three SQL-6 statements (the
    third reads the draft's state, revision and updatedAt, never `draftData`) in C.1 row 12; C.1 row 3 leaves the
    variants out because they verify once with OTP on and so add one OTP row and one grant. Their inboxes are marked
    "must be readable" because the first verification needs OTP on (inferred; Part E confirms). The trigger sequence for
    the two variants is not derivable from the source, so they are BLOCKED until Part E gives it. Human step — Kronos
    review team: supply the operator trigger sequence in Part E.
