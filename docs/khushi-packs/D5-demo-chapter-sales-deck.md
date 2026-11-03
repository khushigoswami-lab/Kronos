# Task pack D5: Demo chapter and sample deck for sales

For: Khushi. Written by the Kronos review session. Risk: Medium (a new Super Admin only page and route that create one chapter with invented members and role holders; they are switched off unless a server variable is set; no existing file, database schema, permission or dependency is changed; nothing in this pack runs against staging or production).

Target: see 00-INDEX.md

**When to take it:** when its row in the index is READY and D4 has merged (the base check in §2 proves that). All 15 files of this pack are **new**; it edits no file of D1, D2, D3a, D3b or D6, so it cannot collide with them. Making the demo chapter on staging and generating the sales deck there are **human steps for the review team** (see the end of this file); you do none of them.

Do everything below in order. Everything you need is in this file. If something here does not match what you see in the code, follow **"If you get stuck"** at the end; don't guess.

## What this pack does, in one paragraph
A sales deck must come from a chapter that holds nothing real. D4 already makes a deck with clearly fake role holders ("Sample Holder 1"). This pack adds (1) a **repeatable demo chapter**: a Super Admin page `/admin/demo-chapter` with one button that creates one chapter called "Demo Chapter" (through the same chapter creation service as every real chapter), then adds 24 invented members and the 23 role holders they hold, and that can be pressed again and again without ever creating a second chapter or a second row; (2) a **"Clean For Sales" check** that says whether anything else (another member, a visitor, a saved slide, a user, an upload table row) has got into that chapter; and (3) a **deck scan**, a small Python tool that reads a finished `.pptx` and fails on anything that is not roster data of the plan: e-mail addresses, phone numbers, web addresses, links, pictures, comments, document properties and text nobody has reviewed. Everything is proven here on your machine: unit tests, and a throwaway local PostgreSQL for the database tests. Creating the demo chapter on staging, making the sales deck and running the scan on it are human steps.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup and base check | §2 |
| 2 | Write all the test files; run them on the unchanged code (red receipts) | §5, §6a |
| 3 | Add the source files | §4 |
| 4 | Rerun: everything green, regression set green; lint, tsc, build | §6b, §6c, §6d |
| 5 | Local PostgreSQL suite (throwaway container) | §6e |
| 6 | Commit locally, run the mutation proofs, push, MR with the card | §6f, §7, §8 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json` nor `ppt-service/requirements.txt`. The Python tool uses only the standard library; its tests use `python-pptx` 1.0.2, which `ppt-service/requirements.txt` already pins. If you ever need to install, it is `npm ci`, never `npm install`.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` (don't run a separate install in the worktree). Remove the worktree after the MR merges.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- No SQL, no seed script and no data change against staging or production. No production logins. The only database this pack touches is a throwaway PostgreSQL container on your own machine (§6e), removed when you are done. **Nothing in this pack creates the demo chapter anywhere but in that container**: the app code you write is switched off on every server until someone sets `DEMO_CHAPTER_ENABLED=true`, and that is a human step on staging only.
- Don't run the whole unit suite locally (host capacity rule). The MR pipeline's `unit-tests` and `ppt-service-pytest` jobs run everything.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts, never push to `main` or `next`.
- Title Case for every visible button and message text, exactly as given. Never truncate data in PPT output. Member names are never matched by similarity: the demo members are found by their exact e-mail address.
- No existing file is edited. If you think one has to be, stop and use "If you get stuck".

## 1. Why, and what the user gets
The owner wants a sample deck to show to other chapters. The deck must carry no real member or roster data of any real chapter. D4 (merged before this pack) lets the generator fill every empty role with fake holders and writes nothing. What was missing: a chapter that can be created on demand, again and again, with a believable but invented roster, and a way to **check**, not claim, that the resulting file contains nothing real.

| Where | What changes |
|---|---|
| `/admin/demo-chapter` (Super Admin only) | New page. It says whether the demo chapter exists, how many of the 24 demo members and 23 role holders are in it, whether it is "Clean For Sales" (with every reason when it is not), and has the button **Create Or Refresh Demo Chapter**. Where the server variable is off it only says "The Demo Chapter Is Not Enabled On This Server. It Is Meant For Staging Only." and shows no button. |
| `GET` and `POST /api/admin/demo-chapter` | New route behind the live Super Admin check (`chapters.read` for the status, `chapters.create` for the run) and the server variable. |
| The demo chapter | Name "Demo Chapter", address `demo-chapter`, 24 members named like "Asha Demo" with companies like "Demo Accounting Services" and generic trade categories, e-mail addresses `member01@demo.invalid` to `member24@demo.invalid`, no phone, no photo, no profile, no logo, no BNI Connect data, no login user. 23 role holders over 14 roles. Roles come from the active role-defaults version, like any new chapter. |
| `ppt-service/scripts/deck_redaction_scan.py` | New tool: scans a `.pptx` and exits 0 only when every text line, alt text, link, picture and document property it reads is roster data of the plan, reviewed template wording or an explicitly accepted picture. It does not read XML parts that hold no slide text (shape names, presentation section names, tags, SmartArt drawings, revision data); our renderer writes none of them, so a pass covers the file exactly as the app produced it and nothing edited or re-saved afterwards. |
| `docs/runbooks/demo-chapter-sales-deck.md` | New runbook: how the review team makes and checks the sales deck, repeatably. |

Rules the tests pin:
- **Repeatable.** The chapter is found by a marker in its settings (`demoChapter.key = sales-demo`), not by name. A run that finds it creates no chapter, adds only the members and holders that are missing, and with nothing missing **writes nothing at all**. It never updates, removes or replaces a row, so a hand edit survives a re-run. A run by a second Super Admin finds the same chapter (the creation receipt is per administrator, so the fixed request id alone would not be enough; see Plan gaps).
- **Refuses instead of guessing**, writing nothing: a second demo chapter, a switched-off demo chapter, or another chapter that already owns the address `demo-chapter`.
- **No role defaults, no chapter.** While no role-defaults version is active, creation answers 503 with "Role Defaults Are Not Set Up Yet. Finish The First-Time Defaults Setup In Global Settings, Then Try Again. Nothing Was Changed." and nothing is written (chapter creation runs in one transaction that rolls back). This pack does not create the defaults (D1 does); it relies only on the existing 503 behaviour.
- **Switched off by default.** The route and page create nothing unless the server variable `DEMO_CHAPTER_ENABLED` is exactly the text `true`. Production never has it.
- **Redacted, in three independent layers.** (1) *The data in*: the only person data that can be in the demo chapter is the plan in `demo-chapter-plan.mjs` (tests on its content, on what the service writes, and on the database rows); the "Clean For Sales" check reports anything else. (2) *Isolation*: a database test plants a decoy chapter with real-looking member, profile, photo, logo, visitor and role data, runs the real deck data builder on the demo chapter and proves none of it appears. (3) *The file*: the deck scan, with the plan's strings as the only data it accepts.
- **The plan has no calendar date.** `joinDate` is the day of the run, passed in by the caller.

What this pack does not do: it does not change the renderer or any theme, it does not make a deck, it does not add a menu entry (open the page by its address), it does not add any reset or cleanup control (the project rule: no manual cleanup controls unprompted), and it does not touch D4's files.

**Verified at the base while writing (by running the renderer, not by reading):** every deck the renderer makes, for **any** chapter, is built on `kronos_theme.pptx` (`theme.resolve_theme_path` returns that file whatever the chapter), and every slide uses its layout 11, which carries the LT19 footer mark and the "BNI Kronos" header wordmark; the package also keeps a thumbnail picture of that header, and the welcome slide draws the BNI logo. The deck scan therefore **fails on a deck made at the floor**, and says exactly which pictures. Removing or accepting those marks is an owner decision and a separate change (Plan gaps 2 and 3); this pack gives the tool that shows it.

## 2. Branch and base
We wrote and checked this pack against `gitlab/next` = `1b3256ce0d8094854913e7c574745ebf913ffa6f` (the **floor**) **plus the merged D4 MR** (branch `feat/sample-deck-placeholders`). D4 must be merged first: D5 imports its placeholder strings and its test calls its builder option. Other packs merge into `next` too, so `next` may be ahead; that is fine **as long as none of the files this pack depends on has changed since D4 merged**. Check all of it, in git-bash, from the main checkout:
```bash
git fetch gitlab
git merge-base --is-ancestor 1b3256ce0d8094854913e7c574745ebf913ffa6f gitlab/next && echo FLOOR-OK
for f in src/lib/ppt/generators/sample-placeholders.mjs \
         tests/unit/sample-placeholders.test.mjs \
         src/lib/ppt/generators/__tests__/designation-sample.test.ts \
         src/lib/ppt/__tests__/build-chapter-generated-slides-sample.test.ts \
         src/app/api/ppt/auto-generate/__tests__/route-sample.test.ts; do
  git cat-file -e "gitlab/next:$f" && echo "D4-PRESENT $f"
done
D4_MERGE=$(git log --merges --first-parent -1 --format=%H --grep="Merge branch 'feat/sample-deck-placeholders' into" gitlab/next)
echo "D4 merge: $D4_MERGE"
test -n "$D4_MERGE" && git merge-base --is-ancestor "$D4_MERGE" gitlab/next && echo D4-MERGED
test -n "$D4_MERGE" && git diff --stat "$D4_MERGE" gitlab/next -- \
  src/lib/ppt/generators/sample-placeholders.mjs \
  src/lib/ppt/build-chapter-generated-slides.ts \
  src/lib/ppt/designation-slide-count.mjs \
  src/lib/roles/chapter-designation-reconcile.ts \
  src/lib/roles/chapter-provisioning-contract.ts \
  src/lib/validations/chapter.ts \
  src/lib/validations/member-bands.ts \
  src/lib/utils.ts \
  src/lib/chapter-access.ts \
  src/app/admin/layout.tsx \
  prisma/schema.prisma \
  src/lib/roles/__tests__/fixtures/canonical-kronos-role-metadata.json \
  src/lib/roles/__tests__/fixtures/canonical-kronos-role-mapping-metadata.json \
  vitest.config.ts \
  scripts/tests/run-node-unit-tests.mjs \
  ppt-service/static/assets/bni_logo.png \
  ppt-service/static/assets/lt19_logo.png \
  ppt-service/static/assets/theme_background.jpeg \
  ppt-service/static/assets/kronos_theme.pptx \
  && echo ANCHORS-OK
```
Then the five symbol checks (files other packs may legitimately change; only the names this pack uses must still be there):
```bash
git grep -n -E "export (async )?function provisionChapterOnce|export class ChapterProvisioningError" gitlab/next -- src/lib/roles/chapter-provisioning.ts | wc -l
git grep -n -E "export class RoleDefaultError|export async function bootstrapCanonicalRoleDefaults" gitlab/next -- src/lib/roles/role-default-versions.ts | wc -l
git grep -n -E '"chapters\.(create|read)"' gitlab/next -- src/lib/authorization/chapter-action.ts | wc -l
git grep -n "samplePlaceholders" gitlab/next -- src/lib/ppt/build-chapter-generated-slides.ts | wc -l
git show gitlab/next:src/lib/ppt/generators/sample-placeholders.mjs | grep -c "^export"
```
- Must print, in this order: `FLOOR-OK`; five `D4-PRESENT <path>` lines; a non-empty `D4 merge: <sha>` and `D4-MERGED`; then **nothing** from `git diff --stat` before `ANCHORS-OK`; then the five numbers **2, 2, 4, at least 2 (the D4 pack gives 3), 9**. Paste all of it in card line 1.
- If anything differs (a missing line, a non-empty diff, a different number, an empty D4 merge SHA): **stop**. Follow "If you get stuck" (base moved). Don't adapt the code yourself.
- If it all matches, branch from the current tip:
```bash
git worktree add -b feat/demo-chapter-sales-deck .worktrees/demo-chapter-sales-deck gitlab/next
cd .worktrees/demo-chapter-sales-deck
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
```
- Run every later command inside that worktree. Share the main checkout's `node_modules` as you do for your other worktrees.
- **What this pack relies on from D4 (and nothing else of D4):** the file `src/lib/ppt/generators/sample-placeholders.mjs` and its exports `SAMPLE_COMPANY`, `SAMPLE_CATEGORY` and `samplePlaceholderMembers` (the demo allow-list is built from them, so the strings can never drift); and the fourth argument `{ samplePlaceholders: true }` of `buildChapterGeneratedSlides` (used once, in the database test). The human steps use D4's button text "Sample Deck (Placeholder Names)" and its file-name prefix `Sample_`.
- **What it relies on from the existing app (read, never edited):** `provisionChapterOnce`, `parseChapterProvisioningCommand`, `applyChapterDesignationReconciliation`, `lockAndReadChapterDesignationScope`, `RoleDefaultError`, `bootstrapCanonicalRoleDefaults`, `authorizePlatformAction` with the actions `chapters.read` and `chapters.create` (Super Admin only), the admin layout that redirects everyone but a Super Admin, and the two frozen Kronos role fixtures (used by one test to prove the picked role slugs exist).

## 3. Files you may change (only these 15, all new)
| # | File | What |
|---|---|---|
| 1 | `src/lib/demo/demo-chapter-plan.mjs` | The whole content of the demo chapter, pure (§4a) |
| 2 | `src/lib/demo/demo-chapter-logic.mjs` | The pure decisions: find or create, what to add, clean or not (§4b) |
| 3 | `src/lib/demo/demo-chapter-service.ts` | The database side: create or complete, and read the status (§4c) |
| 4 | `src/app/api/admin/demo-chapter/route.ts` | `GET` status and `POST` run, Super Admin only (§4d) |
| 5 | `src/app/admin/demo-chapter/page.tsx` | The page (§4e) |
| 6 | `ppt-service/scripts/deck_redaction_scan.py` | The deck scan (§4f) |
| 7 | `ppt-service/scripts/demo_roster_allowlist.json` | The strings a demo deck may show from data; generated from #1 (§4g) |
| 8 | `docs/runbooks/demo-chapter-sales-deck.md` | The runbook (§4h) |
| 9 | `tests/unit/demo-chapter-plan.test.mjs` | node:test for the plan and the allow-list file (§5a) |
| 10 | `tests/unit/demo-chapter-logic.test.mjs` | node:test for the decisions (§5b) |
| 11 | `src/lib/demo/__tests__/demo-chapter-service.test.ts` | vitest (node project): the service against a write-recording Prisma stand-in (§5c) |
| 12 | `src/app/api/admin/demo-chapter/__tests__/route.test.ts` | vitest (node project): the route with the real live platform guard (§5d) |
| 13 | `src/app/admin/demo-chapter/page.test.tsx` | vitest (dom project): the page (§5e) |
| 14 | `src/lib/demo/__tests__/demo-chapter-service.pg.test.ts` | vitest (db project): the real thing on a local PostgreSQL (§5f) |
| 15 | `ppt-service/tests/test_deck_redaction_scan.py` | pytest for the deck scan (§5g) |

Don't touch anything else. In particular: no edit to `chapter-action.ts` (the existing `chapters.read` and `chapters.create` Super Admin actions are reused, so no new permission), `global-settings/page.tsx`, `RoleDefaultsEditor.tsx`, any role-defaults file, `vitest.config.ts`, `package.json`, `package-lock.json`, `prisma/`, `.gitlab-ci.yml`, or any renderer file under `ppt-service/` other than the three new ones above.

## 4. The exact code
Create each file exactly as shown. They were run as described in §5 and §6.

### 4a. New file `src/lib/demo/demo-chapter-plan.mjs`
```js
// Pure, DB-free plan for the sales demo chapter (pack D5).
//
// Everything a demo chapter contains is written down in this file and nowhere else: one chapter
// name, 24 invented members and the roles they hold. Nothing here reads the database, the
// environment or a file, and nothing is copied from a real chapter. The members have no phone,
// no photo, no logo and no BNI Connect data; their e-mail addresses end in ".invalid", a reserved
// top-level domain that can never be delivered.
//
// Name convention: a plain first name, the last name "Demo", a company that starts with "Demo" and
// a generic trade category. All Title Case. The proof that nothing real is in a deck is the
// provenance (every string comes from this file or from the sample-deck placeholders), not that
// the names are unlikely to exist: see demoRosterAllowList() and ppt-service/scripts/deck_redaction_scan.py.

import {
  SAMPLE_CATEGORY,
  SAMPLE_COMPANY,
  samplePlaceholderMembers,
} from "../ppt/generators/sample-placeholders.mjs";

export const DEMO_PLAN_VERSION = 1;
export const DEMO_CHAPTER_NAME = "Demo Chapter";
/** slugify("Demo Chapter"). The service refuses to run when a non-demo chapter already owns it. */
export const DEMO_CHAPTER_SLUG = "demo-chapter";
/** Stored as settings.demoChapter.key on the demo chapter; this is how a re-run finds it. */
export const DEMO_CHAPTER_KEY = "sales-demo";
/** Fixed retry key for the receipt-backed chapter creation (a valid version 4 UUID). */
export const DEMO_CREATION_REQUEST_ID = "7c0e5b52-4d1a-4f3e-9b6a-2d8f1e0a3c57";
/** Recorded on the role-assignment events of the demo holders. */
export const DEMO_ASSIGNMENT_REQUEST_ID = "demo-chapter-ensure";
export const DEMO_EMAIL_DOMAIN = "demo.invalid";
export const DEMO_LAST_NAME = "Demo";

// [first name, company, category]. 24 rows, all different.
const ROWS = [
  ["Asha", "Demo Accounting Services", "Accountant"],
  ["Bhavin", "Demo Architecture Studio", "Architect"],
  ["Chirag", "Demo Dental Care", "Dentist"],
  ["Dipti", "Demo Electrical Works", "Electrician"],
  ["Esha", "Demo Financial Planning", "Financial Planner"],
  ["Falguni", "Demo Design Lab", "Graphic Designer"],
  ["Gaurav", "Demo Insurance Advisors", "Insurance Advisor"],
  ["Hetal", "Demo Interiors", "Interior Designer"],
  ["Ishan", "Demo Legal Associates", "Lawyer"],
  ["Jinal", "Demo Logistics", "Logistics Provider"],
  ["Kunal", "Demo Mortgage Partners", "Mortgage Advisor"],
  ["Lopa", "Demo Photography", "Photographer"],
  ["Manan", "Demo Physio Clinic", "Physiotherapist"],
  ["Nidhi", "Demo Print House", "Printing Services"],
  ["Omkar", "Demo Realty", "Real Estate Agent"],
  ["Parth", "Demo Software Labs", "Software Developer"],
  ["Rina", "Demo Travel Desk", "Travel Agent"],
  ["Sagar", "Demo Weddings", "Wedding Planner"],
  ["Tanvi", "Demo Yoga Studio", "Yoga Instructor"],
  ["Uday", "Demo Events", "Event Manager"],
  ["Vivek", "Demo Packaging", "Packaging Supplier"],
  ["Yash", "Demo Textiles", "Textile Trader"],
  ["Zara", "Demo Web Works", "Web Designer"],
  ["Aarav", "Demo Catering", "Caterer"],
];

export const DEMO_MEMBERS = Object.freeze(
  ROWS.map(([firstName, company, category], index) =>
    Object.freeze({
      key: `m${String(index + 1).padStart(2, "0")}`,
      firstName,
      lastName: DEMO_LAST_NAME,
      company,
      category,
    }),
  ),
);

// Role slug -> member keys, in display order (the first one is the primary holder).
// Every slug exists in the frozen Kronos role source and in the static default catalog.
/** @type {ReadonlyArray<readonly [string, ReadonlyArray<string>]>} */
const HOLDERS = [
  ["president", ["m01"]],
  ["vice-president", ["m02"]],
  ["secretary-treasurer", ["m03"]],
  ["membership-committee", ["m04", "m05", "m06"]],
  ["mentor-coordinator", ["m07", "m08"]],
  ["mentor", ["m09", "m10"]],
  ["education-coordinator", ["m11"]],
  ["visitor-host", ["m12", "m13"]],
  ["extended-lt", ["m14", "m15", "m16"]],
  ["title-sponsor", ["m17"]],
  ["gold-sponsor", ["m18"]],
  ["silver-sponsor-1", ["m19"]],
  ["chapter-partners", ["m20", "m21", "m22"]],
  ["visitor-gifting-partners", ["m23"]],
];

export const DEMO_DESIGNATIONS = Object.freeze(
  HOLDERS.flatMap(([roleSlug, memberKeys]) =>
    memberKeys.map((memberKey, order) =>
      Object.freeze({ roleSlug, memberKey, order, isPrimary: order === 0 }),
    ),
  ),
);

export const DEMO_ROLE_SLUGS = Object.freeze([...new Set(DEMO_DESIGNATIONS.map((d) => d.roleSlug))]);

/** @param {string} key */
export function demoMemberEmail(key) {
  return `member${key.slice(1)}@${DEMO_EMAIL_DOMAIN}`;
}

/** The exact input of the chapter creation command (same shape as the admin "create chapter" route). */
export function demoChapterInput() {
  return {
    name: DEMO_CHAPTER_NAME,
    membershipFee: 0,
    currency: "INR",
    timezone: "Asia/Kolkata",
    meetingDay: "WEDNESDAY",
    memberBandId: "under-30",
    settings: {
      requireProfileOtp: true,
      demoChapter: { key: DEMO_CHAPTER_KEY, planVersion: DEMO_PLAN_VERSION },
    },
  };
}

/**
 * Member rows to insert (without chapterId). joinDate is the date the demo is created, passed in so
 * the plan holds no calendar date. status and every other column keep the database default.
 * @param {Date} now
 */
export function demoMemberRows(now) {
  return DEMO_MEMBERS.map((member) => ({
    firstName: member.firstName,
    lastName: member.lastName,
    email: demoMemberEmail(member.key),
    company: member.company,
    category: member.category,
    joinDate: now,
  }));
}

/**
 * Every string a demo deck may show that comes from data: the plan itself (names, companies, categories,
 * e-mail addresses) plus the sample-deck placeholders of pack D4 (Sample Holder 1 to 9, Sample Company,
 * Sample Category). The deck scan
 * reads this list from ppt-service/scripts/demo_roster_allowlist.json, and a test keeps the file equal
 * to this function.
 */
export function demoRosterAllowList() {
  const allowed = new Set([DEMO_CHAPTER_NAME, DEMO_LAST_NAME, SAMPLE_COMPANY, SAMPLE_CATEGORY]);
  for (const member of DEMO_MEMBERS) {
    allowed.add(`${member.firstName} ${member.lastName}`);
    allowed.add(member.firstName);
    allowed.add(member.company);
    allowed.add(member.category);
    allowed.add(demoMemberEmail(member.key));
  }
  for (const holder of samplePlaceholderMembers(9)) allowed.add(`${holder.firstName} ${holder.lastName}`);
  return { version: DEMO_PLAN_VERSION, allowed: [...allowed].sort() };
}
```

### 4b. New file `src/lib/demo/demo-chapter-logic.mjs`
```js
// Pure decisions for the demo chapter service (pack D5). No database, no environment, no imports
// except the plan: every function takes plain rows and returns plain values, so the rules that make
// a re-run safe ("find it, never duplicate it, only add what is missing, never remove anything")
// are proven by node:test without a database.

import {
  DEMO_CHAPTER_SLUG,
  DEMO_DESIGNATIONS,
  DEMO_MEMBERS,
  DEMO_ROLE_SLUGS,
  demoMemberEmail,
  demoMemberRows,
} from "./demo-chapter-plan.mjs";

/**
 * What a run does with the chapters it can see. Nothing is written for a REFUSE.
 * @param {ReadonlyArray<{ id: string; slug: string; status: string }>} markedChapters chapters that carry the demo marker
 * @param {{ id: string; slug: string; status: string } | null} slugOwner the chapter that owns the slug "demo-chapter", if any
 * @returns {{ kind: "CREATE" } | { kind: "USE"; chapter: { id: string; slug: string; status: string } } | { kind: "REFUSE"; status: 409; code: string; message: string }}
 */
export function decideDemoChapterAction(markedChapters, slugOwner) {
  const marked = markedChapters ?? [];
  if (marked.length > 1) {
    return {
      kind: "REFUSE",
      status: 409,
      code: "DUPLICATE_DEMO",
      message: "More Than One Demo Chapter Exists. Nothing Was Changed. Ask The Review Team To Remove The Extra One.",
    };
  }
  if (marked.length === 1) {
    const chapter = marked[0];
    if (chapter.status !== "ACTIVE") {
      return {
        kind: "REFUSE",
        status: 409,
        code: "DEMO_INACTIVE",
        message: "The Demo Chapter Is Switched Off. Nothing Was Changed. Ask The Review Team To Switch It On.",
      };
    }
    return { kind: "USE", chapter };
  }
  if (slugOwner) {
    return {
      kind: "REFUSE",
      status: 409,
      code: "SLUG_TAKEN",
      message: `Another Chapter Already Uses The Address ${DEMO_CHAPTER_SLUG}. Nothing Was Changed.`,
    };
  }
  return { kind: "CREATE" };
}

/**
 * Members to add: every plan member whose e-mail is not in the chapter yet. Existing rows are never
 * updated. `extra` lists chapter members that are not part of the plan (they make the chapter unsafe
 * for sales; they are reported, never removed).
 * @param {ReadonlyArray<{ email: string }>} existingMembers
 * @param {Date} now
 */
export function planMemberInserts(existingMembers, now) {
  const existing = new Set(existingMembers.map((member) => member.email.toLowerCase()));
  const planned = new Set(DEMO_MEMBERS.map((member) => demoMemberEmail(member.key)));
  const toCreate = demoMemberRows(now).filter((row) => !existing.has(row.email));
  const extra = existingMembers.filter((member) => !planned.has(member.email.toLowerCase()));
  return { toCreate, present: DEMO_MEMBERS.length - toCreate.length, extra };
}

/**
 * Holders to add. A plan holder counts as present when ANY row already links that member to that role
 * (whatever its title, primary flag or order), so a hand edit is never fought. `desired` is the whole
 * current state of the chapter (every existing row, with its id) plus the new rows, which is what the
 * designation reconciler needs to add without removing anything. Roles missing from the chapter, or
 * inactive, are listed in `missingRoleSlugs` and skipped.
 * @param {{
 *   roles: ReadonlyArray<{ id: string; slug: string; isActive: boolean }>;
 *   members: ReadonlyArray<{ id: string; email: string }>;
 *   existing: ReadonlyArray<{ id: string; memberId: string; roleDefinitionId: string; title: string | null; isPrimary: boolean; order: number }>;
 * }} input
 */
export function planDesignationInserts({ roles, members, existing }) {
  const roleBySlug = new Map(roles.filter((role) => role.isActive).map((role) => [role.slug, role]));
  const memberByEmail = new Map(members.map((member) => [member.email.toLowerCase(), member]));
  const held = new Set(existing.map((row) => `${row.memberId}\u0000${row.roleDefinitionId}`));
  const creates = [];
  const missing = new Set();
  let present = 0;
  for (const planned of DEMO_DESIGNATIONS) {
    const role = roleBySlug.get(planned.roleSlug);
    const member = memberByEmail.get(demoMemberEmail(planned.memberKey));
    if (!role) {
      missing.add(planned.roleSlug);
      continue;
    }
    if (!member) continue;
    if (held.has(`${member.id}\u0000${role.id}`)) {
      present += 1;
      continue;
    }
    creates.push({
      memberId: member.id,
      roleDefinitionId: role.id,
      title: null,
      isPrimary: planned.isPrimary,
      order: planned.order,
    });
  }
  const retained = existing.map((row) => ({
    id: row.id,
    memberId: row.memberId,
    roleDefinitionId: row.roleDefinitionId,
    title: row.title,
    isPrimary: row.isPrimary,
    order: row.order,
  }));
  return { creates, desired: [...retained, ...creates], present, missingRoleSlugs: [...missing].sort() };
}

/**
 * Read-only summary of the chapter against the plan.
 * @param {{ memberEmails: ReadonlyArray<string>; roleSlugs: ReadonlyArray<string>; holders: ReadonlyArray<{ memberEmail: string; roleSlug: string }> }} input
 */
export function summarizePlanState({ memberEmails, roleSlugs, holders }) {
  const emails = new Set(memberEmails.map((email) => email.toLowerCase()));
  const planned = new Set(DEMO_MEMBERS.map((member) => demoMemberEmail(member.key)));
  const roles = new Set(roleSlugs);
  const held = new Set(holders.map((holder) => `${holder.memberEmail.toLowerCase()}\u0000${holder.roleSlug}`));
  return {
    members: {
      expected: DEMO_MEMBERS.length,
      present: [...planned].filter((email) => emails.has(email)).length,
      extra: [...emails].filter((email) => !planned.has(email)).length,
    },
    designations: {
      expected: DEMO_DESIGNATIONS.length,
      present: DEMO_DESIGNATIONS.filter((d) => held.has(`${demoMemberEmail(d.memberKey)}\u0000${d.roleSlug}`)).length,
    },
    missingRoleSlugs: DEMO_ROLE_SLUGS.filter((slug) => !roles.has(slug)).sort(),
  };
}

/**
 * "Clean For Sales" means no data of a real chapter can be in a deck made from this chapter: only the
 * plan members, nothing in the tables that carry people or uploads, and no saved content on an enabled
 * slide. Anything else is a reason; there is no override.
 * @param {{
 *   extraMembers: number;
 *   rowCounts: Readonly<Record<string, number>>;
 *   enabledSlidesWithContent: ReadonlyArray<string>;
 * }} input
 */
export function buildCleanReport({ extraMembers, rowCounts, enabledSlidesWithContent }) {
  const reasons = [];
  if (extraMembers > 0) reasons.push(`${extraMembers} Member(s) Are Not Part Of The Demo`);
  for (const [label, count] of Object.entries(rowCounts)) {
    if (count > 0) reasons.push(`${label}: ${count} Row(s)`);
  }
  if (enabledSlidesWithContent.length > 0) {
    reasons.push(`Saved Content On Enabled Slides: ${[...enabledSlidesWithContent].sort().join(", ")}`);
  }
  return { clean: reasons.length === 0, reasons };
}

/** @param {unknown} config */
export function hasSavedSlideContent(config) {
  return typeof config === "object" && config !== null && !Array.isArray(config) && Object.keys(config).length > 0;
}
```

### 4c. New file `src/lib/demo/demo-chapter-service.ts`
```ts
import type { Prisma, PrismaClient } from "@prisma/client";
import { ChapterProvisioningError, provisionChapterOnce } from "@/lib/roles/chapter-provisioning";
import { parseChapterProvisioningCommand } from "@/lib/roles/chapter-provisioning-contract";
import { applyChapterDesignationReconciliation, lockAndReadChapterDesignationScope } from "@/lib/roles/chapter-designation-reconcile";
import { RoleDefaultError } from "@/lib/roles/role-default-versions";
import {
  DEMO_ASSIGNMENT_REQUEST_ID,
  DEMO_CHAPTER_KEY,
  DEMO_CHAPTER_SLUG,
  DEMO_CREATION_REQUEST_ID,
  DEMO_DESIGNATIONS,
  DEMO_MEMBERS,
  DEMO_ROLE_SLUGS,
  demoChapterInput,
} from "./demo-chapter-plan.mjs";
import {
  buildCleanReport,
  decideDemoChapterAction,
  hasSavedSlideContent,
  planDesignationInserts,
  planMemberInserts,
  summarizePlanState,
} from "./demo-chapter-logic.mjs";

/**
 * Creates, completes and reports the sales demo chapter (pack D5). It goes through the same receipt-backed
 * provisioning service as every real chapter, then adds only the invented members and holders of
 * demo-chapter-plan.mjs. It adds what is missing and never updates, removes or replaces anything, so a
 * re-run is safe. It reads no other chapter.
 */

type Db = PrismaClient | Prisma.TransactionClient;

export type DemoChapterRef = { id: string; slug: string; name: string; status: string };

export type DemoChapterStatus = {
  state: "ABSENT" | "PRESENT" | "DUPLICATE";
  chapter: DemoChapterRef | null;
  members: { expected: number; present: number; extra: number };
  designations: { expected: number; present: number };
  missingRoleSlugs: string[];
  clean: boolean;
  reasons: string[];
  /** Counts that are shown but never judged (a starter theme may legitimately own layout assets). */
  info: Record<string, number>;
};

export type DemoChapterRunResult = DemoChapterStatus & {
  outcome: "CREATED" | "EXISTING";
  membersCreated: number;
  designationsCreated: number;
};

export class DemoChapterError extends Error {
  constructor(message: string, readonly status: 403 | 409 | 503, readonly code: string) {
    super(message);
    this.name = "DemoChapterError";
  }
}

/** The demo chapter exists only where the server is switched on for it (never set in production). */
export function isDemoChapterEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.DEMO_CHAPTER_ENABLED === "true";
}

const CHAPTER_SELECT = { id: true, slug: true, name: true, status: true } as const;

async function findDemoChapters(db: Db) {
  const marked = await db.chapter.findMany({
    where: { settings: { path: ["demoChapter", "key"], equals: DEMO_CHAPTER_KEY } },
    select: CHAPTER_SELECT,
    orderBy: { createdAt: "asc" },
  });
  const slugOwner = await db.chapter.findUnique({ where: { slug: DEMO_CHAPTER_SLUG }, select: CHAPTER_SELECT });
  return { marked, slugOwner };
}

function emptyStatus(state: DemoChapterStatus["state"], reasons: string[]): DemoChapterStatus {
  return {
    state,
    chapter: null,
    members: { expected: DEMO_MEMBERS.length, present: 0, extra: 0 },
    designations: { expected: DEMO_DESIGNATIONS.length, present: 0 },
    missingRoleSlugs: [...DEMO_ROLE_SLUGS],
    clean: false,
    reasons,
    info: {},
  };
}

async function reportOn(db: Db, chapter: DemoChapterRef): Promise<DemoChapterStatus> {
  const chapterId = chapter.id;
  const [
    members, roles, holders, slides,
    visitors, attendance, activity, scores, registrations, imports, audio, credentials, users, access,
    seatingRows, seatingOrders, profiles, layoutAssets, themes,
  ] = await Promise.all([
    db.member.findMany({ where: { chapterId }, select: { email: true } }),
    db.roleDefinition.findMany({ where: { chapterId }, select: { slug: true } }),
    db.chapterDesignation.findMany({
      where: { chapterId },
      select: { member: { select: { email: true } }, roleDefinition: { select: { slug: true } } },
    }),
    db.slideDefinition.findMany({ where: { chapterId, isEnabled: true, isArchived: false }, select: { slideKey: true, config: true } }),
    db.visitor.count({ where: { chapterId } }),
    db.attendanceRecord.count({ where: { chapterId } }),
    db.rawActivityData.count({ where: { chapterId } }),
    db.monthlyScore.count({ where: { chapterId } }),
    db.meetingRegistration.count({ where: { chapterId } }),
    db.importBatch.count({ where: { chapterId } }),
    db.chapterAudioTrack.count({ where: { chapterId } }),
    db.bniCredential.count({ where: { chapterId } }),
    db.user.count({ where: { chapterId } }),
    db.userChapterAccess.count({ where: { chapterId } }),
    db.seatingArrangement.count({ where: { chapterId } }),
    db.seatingOrder.count({ where: { chapterId } }),
    db.memberProfile.count({ where: { member: { chapterId } } }),
    db.layoutAsset.count({ where: { chapterId } }),
    db.chapterTheme.count({ where: { chapterId } }),
  ]);
  const state = summarizePlanState({
    memberEmails: members.map((member) => member.email),
    roleSlugs: roles.map((role) => role.slug),
    holders: holders.map((holder) => ({ memberEmail: holder.member.email, roleSlug: holder.roleDefinition.slug })),
  });
  const report = buildCleanReport({
    extraMembers: state.members.extra,
    rowCounts: {
      "Visitors": visitors,
      "Attendance Records": attendance,
      "Raw Activity Rows": activity,
      "Monthly Scores": scores,
      "Meeting Registrations": registrations,
      "Import Batches": imports,
      "Audio Tracks": audio,
      "BNI Credentials": credentials,
      "Users": users,
      "User Chapter Access": access,
      "Seating Rows": seatingRows,
      "Seating Orders": seatingOrders,
      "Member Profiles": profiles,
    },
    enabledSlidesWithContent: slides.filter((slide) => hasSavedSlideContent(slide.config)).map((slide) => slide.slideKey),
  });
  return {
    state: "PRESENT",
    chapter,
    members: state.members,
    designations: state.designations,
    missingRoleSlugs: state.missingRoleSlugs,
    clean: report.clean,
    reasons: report.reasons,
    info: { "Layout Assets": layoutAssets, "Chapter Themes": themes },
  };
}

/** Read only. */
export async function readDemoChapterStatus(db: PrismaClient): Promise<DemoChapterStatus> {
  const { marked } = await findDemoChapters(db);
  if (marked.length === 0) return emptyStatus("ABSENT", ["The Demo Chapter Does Not Exist Yet"]);
  if (marked.length > 1) return emptyStatus("DUPLICATE", ["More Than One Demo Chapter Exists"]);
  return reportOn(db, marked[0]);
}

function asDemoError(error: unknown): unknown {
  if (error instanceof RoleDefaultError && error.status === 503) {
    return new DemoChapterError(
      "Role Defaults Are Not Set Up Yet. Finish The First-Time Defaults Setup In Global Settings, Then Try Again. Nothing Was Changed.",
      503,
      "NO_ROLE_DEFAULTS",
    );
  }
  if (error instanceof RoleDefaultError || error instanceof ChapterProvisioningError) {
    if (error.status === 403) {
      return new DemoChapterError("Only An Active Super Admin Can Create The Demo Chapter. Nothing Was Changed.", 403, "FORBIDDEN");
    }
    if (error.status === 503) {
      return new DemoChapterError("The Chapter Could Not Be Created Right Now. Nothing Was Changed. Try Again Later.", 503, "UNAVAILABLE");
    }
    return new DemoChapterError(error.message, 409, "PROVISIONING_REFUSED");
  }
  return error;
}

/**
 * Finds the demo chapter or creates it, then adds the missing demo members and holders. Safe to run
 * again and again: with nothing missing it writes nothing. Throws DemoChapterError (and writes
 * nothing) when the situation is not clear: a second demo chapter, a switched-off demo chapter, or
 * another chapter that already owns the address.
 */
export async function ensureDemoChapter(
  db: PrismaClient,
  input: { actorUserId: string; now?: Date },
): Promise<DemoChapterRunResult> {
  const now = input.now ?? new Date();
  const found = await findDemoChapters(db);
  const decision = decideDemoChapterAction(found.marked, found.slugOwner);
  if (decision.kind === "REFUSE") throw new DemoChapterError(decision.message, decision.status, decision.code);

  let chapterId: string;
  let outcome: "CREATED" | "EXISTING";
  if (decision.kind === "USE") {
    chapterId = decision.chapter.id;
    outcome = "EXISTING";
  } else {
    try {
      const command = parseChapterProvisioningCommand({ creationRequestId: DEMO_CREATION_REQUEST_ID, input: demoChapterInput() });
      const created = await provisionChapterOnce({ prisma: db, command, authority: { kind: "ADMIN_USER", userId: input.actorUserId } });
      chapterId = created.result.chapterId;
      outcome = created.state === "CREATED" ? "CREATED" : "EXISTING";
    } catch (error) {
      throw asDemoError(error);
    }
    // Two administrators clicking at the same moment could each create one. Stop before filling either.
    const after = await findDemoChapters(db);
    const again = decideDemoChapterAction(after.marked, null);
    if (again.kind === "REFUSE") throw new DemoChapterError(again.message, again.status, again.code);
  }

  const populated = await db.$transaction(async (tx) => {
    const scope = { kind: "CHAPTER" as const, chapterId };
    const roles = await tx.roleDefinition.findMany({
      where: { chapterId, slug: { in: [...DEMO_ROLE_SLUGS] } },
      select: { id: true, slug: true, isActive: true },
    });
    const existingMembers = await tx.member.findMany({ where: { chapterId }, select: { id: true, email: true } });
    const memberPlan = planMemberInserts(existingMembers, now);
    if (memberPlan.toCreate.length > 0) {
      await tx.member.createMany({ data: memberPlan.toCreate.map((row) => ({ ...row, chapterId })), skipDuplicates: true });
    }
    const members = await tx.member.findMany({ where: { chapterId }, select: { id: true, email: true } });
    const existing = await lockAndReadChapterDesignationScope(tx, scope);
    const designationPlan = planDesignationInserts({ roles, members, existing });
    if (designationPlan.creates.length > 0) {
      await applyChapterDesignationReconciliation(tx, {
        scope,
        desired: designationPlan.desired,
        actorUserId: input.actorUserId,
        requestId: DEMO_ASSIGNMENT_REQUEST_ID,
      });
    }
    return { membersCreated: memberPlan.toCreate.length, designationsCreated: designationPlan.creates.length };
  }, { maxWait: 10000, timeout: 30000 });

  const chapter = await db.chapter.findUnique({ where: { id: chapterId }, select: CHAPTER_SELECT });
  if (!chapter) {
    throw new DemoChapterError("The Demo Chapter Could Not Be Found After The Run. Nothing Further Was Changed.", 409, "MISSING");
  }
  return { ...(await reportOn(db, chapter)), outcome, ...populated };
}
```
Notes: the chapter is looked up **before** anything is created, by the settings marker and by the address; creation goes through `provisionChapterOnce` exactly like `POST /api/chapters` does (same command shape, same `requireProfileOtp: true` default); the members and holders are written in one transaction, members with `skipDuplicates`, holders through the existing locked reconciler with the chapter's current rows included, so nothing can be removed. The service never touches another chapter.

### 4d. New file `src/app/api/admin/demo-chapter/route.ts`
```ts
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import {
  DemoChapterError,
  ensureDemoChapter,
  isDemoChapterEnabled,
  readDemoChapterStatus,
} from "@/lib/demo/demo-chapter-service";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const NOT_ENABLED = "The Demo Chapter Is Not Enabled On This Server.";

// One run at a time per server process. A second request while one is running is refused, not queued.
let running = false;

/** Super Admin only. Read only: says whether the demo chapter exists and whether it is clean for sales. */
export async function GET() {
  const access = await authorizePlatformAction(await auth(), "chapters.read");
  if (!access.ok) return access.response;
  if (!isDemoChapterEnabled()) return NextResponse.json({ enabled: false }, { headers: NO_STORE });
  try {
    return NextResponse.json({ enabled: true, data: await readDemoChapterStatus(prisma) }, { headers: NO_STORE });
  } catch (error) {
    console.error("Demo chapter status failed", error);
    return NextResponse.json({ error: "The Demo Chapter Status Could Not Be Loaded. Try Again." }, { status: 500 });
  }
}

/** Super Admin only, and only where the server is switched on for it. Creates or completes the demo chapter. */
export async function POST() {
  const access = await authorizePlatformAction(await auth(), "chapters.create");
  if (!access.ok) return access.response;
  if (!isDemoChapterEnabled()) return NextResponse.json({ error: NOT_ENABLED }, { status: 403 });
  if (running) {
    return NextResponse.json({ error: "A Demo Chapter Run Is Already In Progress. Wait For It To Finish." }, { status: 409 });
  }
  running = true;
  try {
    const data = await ensureDemoChapter(prisma, { actorUserId: access.actor.userId });
    return NextResponse.json({ data }, { status: data.outcome === "CREATED" ? 201 : 200, headers: NO_STORE });
  } catch (error) {
    if (error instanceof DemoChapterError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error("Demo chapter run failed", error);
    return NextResponse.json(
      { error: "The Demo Chapter Run Failed. Check The Status On This Page. Running It Again Is Safe." },
      { status: 500 },
    );
  } finally {
    running = false;
  }
}
```

### 4e. New file `src/app/admin/demo-chapter/page.tsx`
```tsx
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DemoChapterRunResult, DemoChapterStatus } from "@/lib/demo/demo-chapter-service";

const ENDPOINT = "/api/admin/demo-chapter";

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const STATE_TEXT: Record<DemoChapterStatus["state"], string> = {
  ABSENT: "Not Created Yet",
  PRESENT: "Created",
  DUPLICATE: "Needs Attention: More Than One Demo Chapter",
};

export default function DemoChapterPage() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [status, setStatus] = useState<DemoChapterStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const busy = useRef(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch(ENDPOINT, { cache: "no-store" });
      const body = await readJson(response);
      if (!response.ok) {
        setError(String(body.error ?? "The Demo Chapter Status Could Not Be Loaded."));
        return;
      }
      setEnabled(body.enabled === true);
      setStatus(body.enabled === true ? (body.data as DemoChapterStatus) : null);
    } catch {
      setError("The Demo Chapter Status Could Not Be Loaded.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    setRunning(true);
    setError(null);
    try {
      const response = await fetch(ENDPOINT, { method: "POST" });
      const body = await readJson(response);
      if (!response.ok) {
        setError(String(body.error ?? "The Demo Chapter Run Failed."));
        return;
      }
      const data = body.data as DemoChapterRunResult;
      setStatus(data);
      toast.success(data.outcome === "CREATED" ? "Demo Chapter Created" : "Demo Chapter Checked And Completed");
    } catch {
      setError("The Demo Chapter Run Failed. Check The Status On This Page. Running It Again Is Safe.");
    } finally {
      busy.current = false;
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <Link href="/admin">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
            Back
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Demo Chapter For Sales</h1>
          <p className="text-muted-foreground">One invented chapter for sample decks. It holds no real member, e-mail, phone, photo or logo.</p>
        </div>
      </div>

      {error && <p role="alert" className="text-destructive">{error}</p>}
      {enabled === null && !error && <p role="status" className="text-muted-foreground">Loading The Demo Chapter Status</p>}

      {enabled === false && (
        <Card>
          <CardContent className="py-6">
            <p data-testid="demo-disabled">The Demo Chapter Is Not Enabled On This Server. It Is Meant For Staging Only.</p>
          </CardContent>
        </Card>
      )}

      {enabled === true && status && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-4">
              <div>
                <CardTitle>{status.chapter ? status.chapter.name : "Demo Chapter"}</CardTitle>
                <CardDescription>Status: {STATE_TEXT[status.state]}</CardDescription>
              </div>
              <Badge variant={status.clean ? "default" : "destructive"} data-testid="demo-clean">
                {status.clean ? "Clean For Sales" : "Not Clean For Sales"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="text-sm space-y-1">
              <li data-testid="demo-members">
                {status.members.present} Of {status.members.expected} Demo Members
                {status.members.extra > 0 ? `, ${status.members.extra} Other Member(s)` : ""}
              </li>
              <li data-testid="demo-holders">{status.designations.present} Of {status.designations.expected} Role Holders</li>
              {status.missingRoleSlugs.length > 0 && status.state === "PRESENT" && (
                <li data-testid="demo-missing">Roles Missing From This Chapter: {status.missingRoleSlugs.join(", ")}</li>
              )}
              {Object.entries(status.info).map(([label, count]) => (
                <li key={label}>{label}: {count} (Shown For Review, Not Judged)</li>
              ))}
            </ul>
            {status.reasons.length > 0 && (
              <ul className="text-sm text-destructive list-disc pl-5" data-testid="demo-reasons">
                {status.reasons.map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={run} disabled={running || status.state === "DUPLICATE"}>
                {running && <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />}
                {running ? "Working" : "Create Or Refresh Demo Chapter"}
              </Button>
              {status.chapter && (
                <Link href={`/${status.chapter.slug}/slide-manager`} className="text-sm underline">Open Slide Manager</Link>
              )}
            </div>
            <ol className="text-sm text-muted-foreground list-decimal pl-5 space-y-1">
              <li>Click Create Or Refresh Demo Chapter. Running It Again Only Adds What Is Missing.</li>
              <li>Open The Slide Manager Of The Demo Chapter And Click Sample Deck (Placeholder Names).</li>
              <li>The Review Team Runs The Deck Scan On The Downloaded File Before Anyone Sends It.</li>
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
```

### 4f. New file `ppt-service/scripts/deck_redaction_scan.py`
```python
#!/usr/bin/env python3
"""Redaction scan for a generated BNI deck (.pptx). Standard library only.

Question it answers: can this file go to a prospect without showing anything that belongs to a real
chapter or a real person? It reads the finished file, not the database, so it also catches what the
renderer adds by itself (base theme pictures, document properties, the package thumbnail).

Usage (from the repository root, on a deck made by our own staging):
    python -I ppt-service/scripts/deck_redaction_scan.py DECK.pptx \
        --roster ppt-service/scripts/demo_roster_allowlist.json \
        [--static-text REVIEWED_TEMPLATE_TEXT.txt] \
        [--accept-media SHA256 ...] [--allow-host HOST ...] \
        [--allow-unlisted] [--show-template-text]

Exit code: 0 = no FAIL finding, 1 = at least one FAIL finding, 2 = unusable input or arguments.

What fails (always, whatever the lists say):
  EMAIL           an e-mail address whose domain is not an allowed host (default: demo.invalid)
  PHONE           a run of digits that looks like a phone number
  URL             a web address whose host is not an allowed host (default: demo.invalid)
  EXTERNAL_LINK   a link to a target outside the file
  MEDIA           any picture, video, font, thumbnail or other binary part whose SHA-256 was not
                  accepted with --accept-media (known marks are named in the message)
  COMMENTS        comment parts
  CUSTOM_XML      custom XML parts
  CORE_PROPERTY   author, last editor, title, subject, keywords, comments or category that is not a
                  known generic value
  APP_PROPERTY    Company, Manager or HyperlinkBase set in docProps/app.xml
  UNLISTED_TEXT   slide, notes, chart or alt text that is neither roster data (--roster), nor reviewed
                  template text (--static-text). With --allow-unlisted it is a WARN instead.
Layout and master text is only checked for e-mail, phone and web addresses; it is listed as INFO.
Not read: XML parts that carry no slide text (shape names, presentation sections, tags, SmartArt drawings, revision data). A pass applies only to the exact file that was scanned.

--static-text file: one entry per line; blank lines and lines starting with # are ignored; an entry is
matched against a whole text line, ignoring case; an entry starting with re: is a regular expression
that must match the whole line.
"""

import argparse
import hashlib
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

A_NS = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
C_NS = "{http://schemas.openxmlformats.org/drawingml/2006/chart}"
DC_NS = "{http://purl.org/dc/elements/1.1/}"
CP_NS = "{http://schemas.openxmlformats.org/package/2006/metadata/core-properties}"
REL_NS = "{http://schemas.openxmlformats.org/package/2006/relationships}"

DEFAULT_ALLOWED_HOSTS = {"demo.invalid"}
# Values the base theme and the library put in the document properties by themselves (no person).
GENERIC_CORE_VALUES = {"", "powerpoint presentation", "administrator", "python-pptx"}
MAX_XML_BYTES = 50 * 1024 * 1024

# Marks that the renderer's own files carry. Naming them is for the reader; accepting one is always an
# explicit --accept-media decision. The test file pins every hash against the real asset files.
KNOWN_MEDIA = {
    "741afddeb324ada5af72cd9dd9c2b1283377b29fa4669ea1468c1d66ff465d3c":
        "LT19 footer mark (a real leadership team), baked into layout 11 of the base theme",
    "d825decc5bfedf8c6978be854617463d98829721a57110f35cd4e5edf0a6c09a":
        "BNI Kronos header wordmark (a real chapter), baked into layout 11 of the base theme",
    "9784c12fb839ddca0379a240e3445f0cf552e145e96013fcc59e866fb35caa2b":
        "sunburst background (no mark), baked into layout 11 of the base theme",
    "726fae3b0850249ff1830baefe8f2a5342344a72943f23635a67d9a084cba872":
        "BNI logo (bni_logo.png), drawn by the welcome slide",
    "d6999225749804cccbd050aa65a89c73ccf419ad6cdb3abce7b56df86031d54e":
        "LT19 logo file (lt19_logo.png)",
    "fb6d26f6f9b8bb09c55e21ce77d9121797c5d80402db6b774034413ee3d1e956":
        "package thumbnail (a picture of the Kronos header), docProps/thumbnail.jpeg",
}

EMAIL_RX = re.compile(r"[A-Za-z0-9._%+\-]+@([A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+)")
URL_RX = re.compile(
    r"(?i)\b(?:https?://|www\.)[^\s<>\"']+"
    r"|\b[a-z0-9][a-z0-9\-]*(?:\.[a-z0-9\-]+)*\.(?:com|in|org|net|io|co|app|dev|me|info|biz|invalid)\b(?:/[^\s<>\"']*)?"
)
PHONE_RX = re.compile(r"(?<![\w.])\+?\(?\d[\d\s().\-]{6,}\d(?![\w])")
DATE_LIKE_RX = re.compile(
    r"\d{1,3}(?:\.\d{1,3}){3}"  # an IPv4 address (reported as a URL when it is one)
    r"|\d{4}-\d{2}-\d{2}"
    r"|(?:19|20)\d{2}\s*[-/ ]\s*(?:19|20)?\d{2}"
    r"|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}"
)

SLIDE_RX = re.compile(r"^ppt/slides/slide\d+\.xml$")
LAYOUT_RX = re.compile(r"^ppt/(?:slideLayouts/slideLayout|slideMasters/slideMaster)\d+\.xml$")
NOTES_RX = re.compile(r"^ppt/notesSlides/notesSlide\d+\.xml$")
OTHER_TEMPLATE_RX = re.compile(r"^ppt/(?:notesMasters/notesMaster|handoutMasters/handoutMaster)\d+\.xml$")
CHART_RX = re.compile(r"^ppt/(?:charts/chart|diagrams/data)\d+\.xml$")


class Finding:
    def __init__(self, level, kind, where, detail):
        self.level, self.kind, self.where, self.detail = level, kind, where, detail

    def line(self):
        return f"{self.level} {self.kind} {self.where}: {self.detail}"


class StaticRules:
    def __init__(self, lines=()):
        self.exact = set()
        self.regexes = []
        for raw in lines:
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("re:"):
                self.regexes.append(re.compile(line[3:]))
            else:
                self.exact.add(" ".join(line.split()).casefold())

    def matches(self, text):
        if not text:
            return False
        if text.casefold() in self.exact:
            return True
        return any(rx.fullmatch(text) for rx in self.regexes)


def load_roster(path):
    with open(path, encoding="utf-8") as handle:
        data = json.load(handle)
    allowed = data.get("allowed") if isinstance(data, dict) else None
    if not isinstance(allowed, list) or not allowed or not all(isinstance(item, str) and item for item in allowed):
        raise ValueError("the roster file must be a JSON object with a non-empty list of strings in 'allowed'")
    items = sorted(set(allowed), key=lambda item: (-len(item), item))
    return re.compile(r"(?<!\w)(?:" + "|".join(re.escape(item) for item in items) + r")(?!\w)", re.IGNORECASE)


def find_emails(text):
    return [(match.group(0), match.group(1).lower()) for match in EMAIL_RX.finditer(text)]


def find_urls(text):
    """Web addresses in text, ignoring the domain part of e-mail addresses. Returns (match, host)."""
    without_emails = EMAIL_RX.sub(" ", text)
    found = []
    for match in URL_RX.finditer(without_emails):
        raw = match.group(0)
        host = re.sub(r"(?i)^https?://", "", raw)
        host = host.split("/")[0].split("?")[0].split("#")[0].split(":")[0].lower()
        if host.startswith("www."):
            host = host[4:]
        found.append((raw, host))
    return found


def find_phones(text):
    hits = []
    for match in PHONE_RX.finditer(text):
        raw = match.group(0).strip()
        digits = re.sub(r"\D", "", raw)
        formatted = len(digits) != len(raw.replace("+", ""))
        if len(digits) < (8 if formatted else 10):
            continue
        if DATE_LIKE_RX.fullmatch(raw):
            continue
        hits.append(raw)
    return hits


def host_allowed(host, allowed_hosts):
    return any(host == allowed or host.endswith("." + allowed) for allowed in allowed_hosts)


def hard_pattern_findings(text, where, allowed_hosts):
    findings = []
    for address, domain in find_emails(text):
        if not host_allowed(domain, allowed_hosts):
            findings.append(Finding("FAIL", "EMAIL", where, address))
    for address, host in find_urls(text):
        if not host_allowed(host, allowed_hosts):
            findings.append(Finding("FAIL", "URL", where, address))
    for number in find_phones(text):
        findings.append(Finding("FAIL", "PHONE", where, number))
    return findings


def text_units(root):
    """Yield every text line of a DrawingML or chart part, in document order."""
    for paragraph in root.iter(A_NS + "p"):
        parts = []
        for element in paragraph.iter():
            if element.tag == A_NS + "t":
                parts.append(element.text or "")
            elif element.tag == A_NS + "br":
                parts.append("\n")
        for line in "".join(parts).split("\n"):
            if line.strip():
                yield line
    for element in root.iter(C_NS + "v"):
        if (element.text or "").strip():
            yield element.text


def alt_text_units(root):
    for element in root.iter():
        if element.tag.endswith("}cNvPr"):
            for key in ("descr", "title"):
                value = element.attrib.get(key, "")
                if value.strip():
                    yield value


def classify(text, roster_rx, static):
    """Returns (kind, normalised text, remainder). Kinds: ROSTER, STATIC, NO_LETTERS, UNLISTED."""
    norm = " ".join(text.split())
    if not re.search(r"[^\W\d_]", norm):
        return "NO_LETTERS", norm, norm
    stripped = roster_rx.sub("\x00", norm)
    residue = re.sub(r"[\x00\W\d_]+", "", stripped)
    if "\x00" in stripped and not residue:
        return "ROSTER", norm, ""
    remainder = " ".join(stripped.replace("\x00", " ").split())
    if static.matches(norm) or static.matches(remainder):
        return "STATIC", norm, remainder
    return "UNLISTED", norm, remainder


def parse_xml(archive, name, findings):
    info = archive.getinfo(name)
    if info.file_size > MAX_XML_BYTES:
        findings.append(Finding("FAIL", "PART_TOO_LARGE", name, f"{info.file_size} bytes; not scanned"))
        return None
    try:
        return ET.fromstring(archive.read(name))
    except ET.ParseError as error:
        findings.append(Finding("FAIL", "BAD_XML", name, str(error)))
        return None


def scan_deck(path, roster_rx, static, accept_media=(), allowed_hosts=None, allow_unlisted=False):
    """Scan one deck. Returns (findings, unlisted, template_text, stats)."""
    allowed_hosts = set(DEFAULT_ALLOWED_HOSTS) | set(allowed_hosts or ())
    accepted = {value.lower() for value in accept_media}
    findings = []
    unlisted = {}
    template_text = set()
    stats = {"slides": 0, "parts": 0}
    try:
        archive = zipfile.ZipFile(path)
    except (zipfile.BadZipFile, OSError) as error:
        return [Finding("FAIL", "BAD_ZIP", str(path), str(error))], unlisted, template_text, stats
    with archive:
        for name in sorted(archive.namelist()):
            if name.endswith("/"):
                continue
            stats["parts"] += 1
            lower = name.lower()
            if lower.startswith("ppt/comments/") or lower in ("ppt/commentauthors.xml", "ppt/authors.xml"):
                findings.append(Finding("FAIL", "COMMENTS", name, "comment part present"))
            if lower.startswith("customxml/") or lower == "docprops/custom.xml":
                findings.append(Finding("FAIL", "CUSTOM_XML", name, "custom XML part present"))
            if not (lower.endswith(".xml") or lower.endswith(".rels")):
                data = archive.read(name)
                digest = hashlib.sha256(data).hexdigest()
                if digest not in accepted:
                    label = KNOWN_MEDIA.get(digest, "not a known mark")
                    findings.append(Finding("FAIL", "MEDIA", name, f"sha256={digest} size={len(data)} ({label})"))
                continue
            if lower.endswith(".rels"):
                root = parse_xml(archive, name, findings)
                if root is None:
                    continue
                for relationship in root.iter(REL_NS + "Relationship"):
                    if relationship.attrib.get("TargetMode") == "External":
                        findings.append(Finding("FAIL", "EXTERNAL_LINK", name, relationship.attrib.get("Target", "")))
                continue
            if name == "docProps/core.xml":
                root = parse_xml(archive, name, findings)
                if root is not None:
                    for tag in (DC_NS + "title", DC_NS + "subject", DC_NS + "creator", CP_NS + "keywords",
                                DC_NS + "description", CP_NS + "lastModifiedBy", CP_NS + "category"):
                        for element in root.iter(tag):
                            value = (element.text or "").strip()
                            if value.casefold() not in GENERIC_CORE_VALUES:
                                findings.append(Finding("FAIL", "CORE_PROPERTY", name, f"{tag.split('}')[1]} = {value!r}"))
                            findings.extend(hard_pattern_findings(value, name, allowed_hosts))
                continue
            if name == "docProps/app.xml":
                root = parse_xml(archive, name, findings)
                if root is not None:
                    for element in root.iter():
                        local = element.tag.split("}")[-1]
                        if local in ("Company", "Manager", "HyperlinkBase") and (element.text or "").strip():
                            findings.append(Finding("FAIL", "APP_PROPERTY", name, f"{local} = {(element.text or '').strip()!r}"))
                continue
            is_slide = bool(SLIDE_RX.match(name))
            is_notes = bool(NOTES_RX.match(name))
            is_chart = bool(CHART_RX.match(name))
            is_template = bool(LAYOUT_RX.match(name) or OTHER_TEMPLATE_RX.match(name))
            if not (is_slide or is_notes or is_chart or is_template):
                continue
            root = parse_xml(archive, name, findings)
            if root is None:
                continue
            if is_slide:
                stats["slides"] += 1
                if root.attrib.get("show") == "0":
                    findings.append(Finding("WARN", "HIDDEN_SLIDE", name, "slide is hidden but still in the file"))
            units = list(text_units(root))
            alt_units = [] if is_template else list(alt_text_units(root))
            for text in units + alt_units:
                findings.extend(hard_pattern_findings(text, name, allowed_hosts))
            if is_template:
                template_text.update(" ".join(text.split()) for text in units)
                continue
            for text in units + alt_units:
                kind, norm, remainder = classify(text, roster_rx, static)
                if kind == "UNLISTED":
                    entry = unlisted.setdefault(norm, {"remainder": remainder, "parts": set()})
                    entry["parts"].add(name.rsplit("/", 1)[-1])
    level = "WARN" if allow_unlisted else "FAIL"
    for text, entry in sorted(unlisted.items()):
        findings.append(Finding(level, "UNLISTED_TEXT", ",".join(sorted(entry["parts"])), repr(text)
                                + ("" if entry["remainder"] == text else f" (remainder {entry['remainder']!r})")))
    return findings, unlisted, template_text, stats


def main(argv=None):
    parser = argparse.ArgumentParser(description="Redaction scan for a generated BNI deck (.pptx)")
    parser.add_argument("deck")
    parser.add_argument("--roster", required=True, help="JSON file {'allowed': [...]} of data strings the deck may show")
    parser.add_argument("--static-text", help="reviewed template text, one entry per line")
    parser.add_argument("--accept-media", nargs="*", default=[], metavar="SHA256", help="explicitly accepted media parts")
    parser.add_argument("--allow-host", action="append", default=[], metavar="HOST")
    parser.add_argument("--allow-unlisted", action="store_true", help="report unlisted text as WARN (first review round only)")
    parser.add_argument("--show-template-text", action="store_true", help="print the text of layouts and masters")
    try:
        args = parser.parse_args(argv)
    except SystemExit as exit_request:
        return 2 if exit_request.code else 0
    for digest in args.accept_media:
        if not re.fullmatch(r"[0-9a-fA-F]{64}", digest):
            print(f"ERROR --accept-media needs a full 64-character SHA-256, got {digest!r}", file=sys.stderr)
            return 2
    try:
        roster_rx = load_roster(args.roster)
        static_lines = []
        if args.static_text:
            with open(args.static_text, encoding="utf-8") as handle:
                static_lines = handle.read().splitlines()
        static = StaticRules(static_lines)
    except (OSError, ValueError, re.error) as error:
        print(f"ERROR {error}", file=sys.stderr)
        return 2
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    try:
        with open(args.deck, "rb"):
            pass
    except OSError as error:
        print(f"ERROR {error}", file=sys.stderr)
        return 2
    findings, unlisted, template_text, stats = scan_deck(
        args.deck, roster_rx, static, args.accept_media, args.allow_host, args.allow_unlisted)
    for finding in findings:
        print(finding.line())
    if args.show_template_text:
        for text in sorted(template_text):
            print(f"INFO TEMPLATE_TEXT {text!r}")
    fails = sum(1 for finding in findings if finding.level == "FAIL")
    warns = sum(1 for finding in findings if finding.level == "WARN")
    print(f"SCAN {stats['slides']} slides, {stats['parts']} parts, {len(template_text)} template text lines, "
          f"{fails} FAIL, {warns} WARN -> {'FAIL' if fails else 'PASS'}")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
```

### 4g. New file `ppt-service/scripts/demo_roster_allowlist.json` (generated, not typed)
Create it from the plan, from the repository root in git-bash, with exactly this command:
```bash
node -e "import('./src/lib/demo/demo-chapter-plan.mjs').then(m=>process.stdout.write(JSON.stringify(m.demoRosterAllowList(),null,2)+'\n'))" > ppt-service/scripts/demo_roster_allowlist.json
```
Check: `wc -l ppt-service/scripts/demo_roster_allowlist.json` prints **138**, `sha256sum ppt-service/scripts/demo_roster_allowlist.json` starts with `8088bc382d63b458`, and the file starts with these lines and ends with `  ]` and `}`:
```
{
  "version": 1,
  "allowed": [
    "Aarav",
    "Aarav Demo",
    "Accountant",
```
It holds 133 strings: 24 full names, 24 first names, 24 companies, 24 categories, 24 e-mail addresses, "Demo", "Demo Chapter", "Sample Company", "Sample Category" and "Sample Holder 1" to "Sample Holder 9". The file must end with a single line feed. If your checkout turns line feeds into CRLF the hash will differ; then compare with `git diff --stat` showing no whitespace-only change and tell us under BLOCKED. The plan test (§5a) fails whenever the file and the plan disagree.

### 4h. New file `docs/runbooks/demo-chapter-sales-deck.md`
````markdown
# Demo chapter and redacted sales deck

A sample deck for a prospect must come from a chapter that holds no real member, e-mail, phone, photo or logo.
The demo chapter is one invented chapter that the app can create and complete by itself, as often as needed, and the
deck scan checks the finished file before it is sent.

## What exists

| Piece | Where | What it does |
|---|---|---|
| Plan | `src/lib/demo/demo-chapter-plan.mjs` | The whole content of the demo chapter: its name, 24 invented members (last name "Demo", companies that start with "Demo", e-mail addresses ending in `@demo.invalid`, no phone, no photo) and the roles they hold. Nothing else is ever written. |
| Service | `src/lib/demo/demo-chapter-service.ts` | Finds the demo chapter or creates it through the normal chapter creation service, then adds only the missing demo members and holders. It never updates, removes or replaces anything. |
| Page | `/admin/demo-chapter` (Super Admin) | Shows what exists and whether it is "Clean For Sales", and has the one button "Create Or Refresh Demo Chapter". |
| Server switch | environment variable `DEMO_CHAPTER_ENABLED=true` | The page and the API refuse to create anything unless this is exactly `true` on the server. Set it on staging only, never in production. |
| Deck scan | `ppt-service/scripts/deck_redaction_scan.py` | Reads a finished `.pptx` and fails on anything that is not roster data of the plan: e-mails, phone numbers, web addresses, links, pictures, comments, document properties, unreviewed text. |
| Allow-list | `ppt-service/scripts/demo_roster_allowlist.json` | The strings the deck may show from data. A test keeps it equal to the plan. |

## Create or refresh the demo chapter (staging, Super Admin)
1. The role defaults must be active (Global Settings, "Role defaults for future chapters", shows a version). If not,
   the page answers "Role Defaults Are Not Set Up Yet" and nothing is changed.
2. Open `/admin/demo-chapter`. Click "Create Or Refresh Demo Chapter".
3. Expect "24 Of 24 Demo Members", "23 Of 23 Role Holders" (fewer holders only when the active defaults lack a role; the
   page names it) and the badge "Clean For Sales". Clicking again changes nothing.
4. If the badge says "Not Clean For Sales", read the reasons. Do not make a sales deck from that chapter.

## Make and check the sales deck
1. Open the Slide Manager of the demo chapter and click "Sample Deck (Placeholder Names)". The file name starts with
   `Sample_`. Roles that have a demo holder show that holder; every other role shows "Sample Holder 1" and so on.
2. On a review machine run the scan on that file (round 1 lists what it does not know):
   ```bash
   python -I ppt-service/scripts/deck_redaction_scan.py <deck>.pptx \
     --roster ppt-service/scripts/demo_roster_allowlist.json --allow-unlisted --show-template-text
   ```
3. Read every line. `FAIL MEDIA` names each picture, thumbnail or other binary part with its SHA-256 and says whether it is
   a known mark (the LT19 footer, the Kronos header wordmark, the BNI logo). Each `UNLISTED_TEXT` line is a text the scan
   has not seen: if it is plain template wording ("Welcome To", a date) write it, one per line, in a reviewed file (a line
   starting with `re:` is a regular expression for a whole line). If it could be a person, a company or a place, stop.
4. Round 2 must pass without `--allow-unlisted`:
   ```bash
   python -I ppt-service/scripts/deck_redaction_scan.py <deck>.pptx \
     --roster ppt-service/scripts/demo_roster_allowlist.json --static-text <reviewed file>
   ```
   A picture is accepted only on purpose, with `--accept-media <full sha256>`; write the decision down with the deck.
5. Never use a deck of a real chapter as the sample.

## After changing the plan
Regenerate the allow-list from the repository root and commit it with the plan change:
```bash
node -e "import('./src/lib/demo/demo-chapter-plan.mjs').then(m=>process.stdout.write(JSON.stringify(m.demoRosterAllowList(),null,2)+'\n'))" > ppt-service/scripts/demo_roster_allowlist.json
```
`node --test tests/unit/demo-chapter-plan.test.mjs` fails until the file matches.

## What the scan cannot tell you
It reads text, links, pictures and properties. It does not look at what a picture shows beyond its fingerprint, and it
does not judge layout. Template wording is accepted only because a person read it. It does not open every XML part: shape names, presentation section names, tags, SmartArt drawings and revision information are not read. Our renderer writes no chapter data there, so the scan is valid only for the exact file it ran on. Write down the file's SHA-256 (`sha256sum <deck>.pptx`) with the decision in step 4, send that exact file, and scan again after any edit, re-save or conversion. The download is a ZIP: unzip it and scan `main.pptx` and every `.pptx` under `presentations/`.
````

## 5. The exact tests
Name every test with the exact prefix shown. Where a count is not given, **record the real number**; the rule is stated.

### 5a. `tests/unit/demo-chapter-plan.test.mjs` (node:test; CI runs it with `npm run test:node`)
```js
// Unit tests for the demo chapter plan (pure, DB-free). Run with:
//   node --test tests/unit/demo-chapter-plan.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  DEMO_ASSIGNMENT_REQUEST_ID,
  DEMO_CHAPTER_KEY,
  DEMO_CHAPTER_NAME,
  DEMO_CHAPTER_SLUG,
  DEMO_CREATION_REQUEST_ID,
  DEMO_DESIGNATIONS,
  DEMO_EMAIL_DOMAIN,
  DEMO_MEMBERS,
  DEMO_PLAN_VERSION,
  DEMO_ROLE_SLUGS,
  demoChapterInput,
  demoMemberEmail,
  demoMemberRows,
  demoRosterAllowList,
} from "../../src/lib/demo/demo-chapter-plan.mjs";
import {
  SAMPLE_CATEGORY,
  SAMPLE_COMPANY,
  samplePlaceholderMembers,
} from "../../src/lib/ppt/generators/sample-placeholders.mjs";

const readText = (relative) => readFileSync(new URL(`../../${relative}`, import.meta.url), "utf8");
const unique = (values) => new Set(values).size === values.length;
const TITLE_CASE_WORDS = /^[A-Z][a-z]*( [A-Z][a-z]*)*$/;

test("DEMO-PLAN 24 members and 23 holders; keys, e-mails, names, companies and categories are all different", () => {
  assert.equal(DEMO_MEMBERS.length, 24);
  assert.equal(DEMO_DESIGNATIONS.length, 23);
  assert.equal(DEMO_ROLE_SLUGS.length, 14);
  assert.ok(unique(DEMO_MEMBERS.map((m) => m.key)));
  assert.ok(unique(DEMO_MEMBERS.map((m) => demoMemberEmail(m.key))));
  assert.ok(unique(DEMO_MEMBERS.map((m) => `${m.firstName} ${m.lastName}`)));
  assert.ok(unique(DEMO_MEMBERS.map((m) => m.firstName)));
  assert.ok(unique(DEMO_MEMBERS.map((m) => m.company)));
  assert.ok(unique(DEMO_MEMBERS.map((m) => m.category)));
});

test("DEMO-PLAN every name, company and category is Title Case letters only and marked as a demo", () => {
  for (const member of DEMO_MEMBERS) {
    for (const text of [member.firstName, member.lastName, member.company, member.category]) {
      assert.match(text, TITLE_CASE_WORDS, text);
    }
    assert.equal(member.lastName, "Demo");
    assert.ok(member.company.startsWith("Demo "), member.company);
  }
  assert.match(DEMO_CHAPTER_NAME, TITLE_CASE_WORDS);
});

test("DEMO-PLAN every e-mail is lowercase and ends in @demo.invalid; a member row has no phone, photo or BNI Connect field", () => {
  assert.equal(DEMO_EMAIL_DOMAIN, "demo.invalid");
  const now = new Date(0);
  const rows = demoMemberRows(now);
  assert.equal(rows.length, 24);
  for (const row of rows) {
    assert.match(row.email, /^member\d{2}@demo\.invalid$/);
    assert.deepEqual(Object.keys(row).sort(), ["category", "company", "email", "firstName", "joinDate", "lastName"]);
    assert.equal(row.joinDate, now);
  }
  assert.equal(demoMemberEmail("m07"), "member07@demo.invalid");
});

test("DEMO-PLAN the chapter input uses only create-chapter fields, carries the marker and keeps the OTP default", () => {
  const input = demoChapterInput();
  assert.deepEqual(Object.keys(input).sort(), ["currency", "meetingDay", "memberBandId", "membershipFee", "name", "settings", "timezone"]);
  assert.equal(input.name, DEMO_CHAPTER_NAME);
  assert.deepEqual(input.settings, { requireProfileOtp: true, demoChapter: { key: DEMO_CHAPTER_KEY, planVersion: DEMO_PLAN_VERSION } });
  assert.equal(Object.hasOwn(input.settings, "publicPin"), false);
  assert.ok(["TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"].includes(input.meetingDay));
  assert.equal(input.memberBandId, "under-30");
  assert.ok(DEMO_MEMBERS.length <= 30, "the demo roster must fit its member band");
  assert.deepEqual(demoChapterInput(), input);
});

test("DEMO-PLAN the creation request id is a fixed version 4 UUID and the retry label is fixed", () => {
  assert.match(DEMO_CREATION_REQUEST_ID, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(DEMO_ASSIGNMENT_REQUEST_ID, "demo-chapter-ensure");
});

test("DEMO-PLAN the slug is what the app derives from the name (copy of slugify in src/lib/utils.ts)", () => {
  const slugify = (text) => text.toLowerCase().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
  assert.equal(slugify(DEMO_CHAPTER_NAME), DEMO_CHAPTER_SLUG);
  assert.equal(DEMO_CHAPTER_SLUG, "demo-chapter");
});

test("DEMO-PLAN holders: a plan member each, one role per member, first holder primary, orders 0..n-1", () => {
  const keys = new Set(DEMO_MEMBERS.map((m) => m.key));
  for (const holder of DEMO_DESIGNATIONS) assert.ok(keys.has(holder.memberKey), holder.memberKey);
  assert.ok(unique(DEMO_DESIGNATIONS.map((d) => d.memberKey)));
  for (const slug of DEMO_ROLE_SLUGS) {
    const rows = DEMO_DESIGNATIONS.filter((d) => d.roleSlug === slug);
    assert.deepEqual(rows.map((d) => d.order), rows.map((_, index) => index), slug);
    assert.deepEqual(rows.map((d) => d.isPrimary), rows.map((_, index) => index === 0), slug);
  }
});

test("DEMO-PLAN every picked role slug exists in the frozen Kronos role source", () => {
  const source = JSON.parse(readText("src/lib/roles/__tests__/fixtures/canonical-kronos-role-metadata.json"));
  const slugs = new Set(source.roles.map((role) => role.slug));
  assert.equal(source.roles.length, 67);
  for (const slug of DEMO_ROLE_SLUGS) assert.ok(slugs.has(slug), slug);
});

test("DEMO-PLAN the roster allow-list holds the plan strings and the D4 placeholders, and the committed JSON file equals it", () => {
  const list = demoRosterAllowList();
  assert.equal(list.version, DEMO_PLAN_VERSION);
  assert.equal(list.allowed.length, 133);
  assert.ok(unique(list.allowed));
  assert.deepEqual(list.allowed, [...list.allowed].sort());
  const allowed = new Set(list.allowed);
  for (const member of DEMO_MEMBERS) {
    for (const text of [`${member.firstName} ${member.lastName}`, member.firstName, member.company, member.category, demoMemberEmail(member.key)]) assert.ok(allowed.has(text), text);
  }
  for (const text of [DEMO_CHAPTER_NAME, "Demo", SAMPLE_COMPANY, SAMPLE_CATEGORY]) assert.ok(allowed.has(text), text);
  for (const holder of samplePlaceholderMembers(9)) assert.ok(allowed.has(`${holder.firstName} ${holder.lastName}`));
  assert.ok(allowed.has("Sample Holder 1") && allowed.has("Sample Holder 9") && !allowed.has("Sample Holder 10"));
  assert.equal(readText("ppt-service/scripts/demo_roster_allowlist.json"), `${JSON.stringify(list, null, 2)}\n`);
});

test("DEMO-PLAN the plan modules touch no database, environment or file", () => {
  for (const file of ["src/lib/demo/demo-chapter-plan.mjs", "src/lib/demo/demo-chapter-logic.mjs"]) {
    const code = readText(file)
      .split("\n")
      .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*") && !line.trim().startsWith("/**"))
      .join("\n");
    assert.doesNotMatch(code, /prisma|process\.env|node:fs|fetch\(|Date\.now|new Date\(\)|Math\.random|randomUUID/, file);
    assert.doesNotMatch(code, /\b(19|20)\d{2}-\d{2}-\d{2}\b/, file);
  }
  const planImports = [...readText("src/lib/demo/demo-chapter-plan.mjs").matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(planImports, ["../ppt/generators/sample-placeholders.mjs"]);
  const logicImports = [...readText("src/lib/demo/demo-chapter-logic.mjs").matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(logicImports, ["./demo-chapter-plan.mjs"]);
});
```
Count: **10 tests**.

### 5b. `tests/unit/demo-chapter-logic.test.mjs` (node:test)
```js
// Unit tests for the demo chapter decisions (pure, DB-free). Run with:
//   node --test tests/unit/demo-chapter-logic.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DEMO_DESIGNATIONS,
  DEMO_MEMBERS,
  DEMO_ROLE_SLUGS,
  demoMemberEmail,
} from "../../src/lib/demo/demo-chapter-plan.mjs";
import {
  buildCleanReport,
  decideDemoChapterAction,
  hasSavedSlideContent,
  planDesignationInserts,
  planMemberInserts,
  summarizePlanState,
} from "../../src/lib/demo/demo-chapter-logic.mjs";

const NOW = new Date(0);
const chapter = (over = {}) => ({ id: "c1", slug: "demo-chapter", status: "ACTIVE", ...over });
const roles = (over = () => ({})) => DEMO_ROLE_SLUGS.map((slug, index) => ({ id: `role-${slug}`, slug, isActive: true, ...over(slug, index) }));
const members = (emails = DEMO_MEMBERS.map((m) => demoMemberEmail(m.key))) => emails.map((email, index) => ({ id: `mem-${index}-${email}`, email }));

/** A tiny in-memory chapter that applies a run exactly like the service does: add what is missing, remove nothing. */
function run(store) {
  const memberPlan = planMemberInserts(store.members, NOW);
  for (const row of memberPlan.toCreate) store.members.push({ id: `mem-${store.members.length}`, email: row.email });
  const designationPlan = planDesignationInserts({ roles: store.roles, members: store.members, existing: store.designations });
  const before = store.designations.map((row) => row.id);
  const kept = designationPlan.desired.filter((row) => row.id);
  assert.deepEqual(kept.map((row) => row.id), before, "every existing designation stays in the desired state");
  for (const row of designationPlan.creates) store.designations.push({ id: `des-${store.designations.length}`, ...row });
  return { membersCreated: memberPlan.toCreate.length, designationsCreated: designationPlan.creates.length, plan: designationPlan };
}

test("DEMO-LOGIC the run decision: create, use, or refuse without writing", () => {
  assert.deepEqual(decideDemoChapterAction([], null), { kind: "CREATE" });
  assert.deepEqual(decideDemoChapterAction([chapter()], chapter()), { kind: "USE", chapter: chapter() });
  assert.deepEqual(decideDemoChapterAction([chapter()], chapter({ id: "other" })), { kind: "USE", chapter: chapter() });
  const duplicate = decideDemoChapterAction([chapter(), chapter({ id: "c2" })], null);
  assert.deepEqual([duplicate.kind, duplicate.status, duplicate.code], ["REFUSE", 409, "DUPLICATE_DEMO"]);
  const inactive = decideDemoChapterAction([chapter({ status: "INACTIVE" })], null);
  assert.deepEqual([inactive.kind, inactive.status, inactive.code], ["REFUSE", 409, "DEMO_INACTIVE"]);
  const taken = decideDemoChapterAction([], chapter({ id: "real-chapter" }));
  assert.deepEqual([taken.kind, taken.status, taken.code], ["REFUSE", 409, "SLUG_TAKEN"]);
  assert.match(taken.message, /demo-chapter/);
  assert.deepEqual(decideDemoChapterAction(undefined, null), { kind: "CREATE" });
});

test("DEMO-LOGIC members: all 24 for an empty chapter, only the missing ones later, extras reported and never created", () => {
  const empty = planMemberInserts([], NOW);
  assert.equal(empty.toCreate.length, 24);
  assert.equal(empty.present, 0);
  assert.deepEqual(empty.extra, []);
  assert.ok(empty.toCreate.every((row) => row.joinDate === NOW));

  const full = planMemberInserts(members(), NOW);
  assert.deepEqual([full.toCreate.length, full.present, full.extra.length], [0, 24, 0]);

  const partial = planMemberInserts(members(DEMO_MEMBERS.slice(0, 3).map((m) => demoMemberEmail(m.key).toUpperCase())), NOW);
  assert.deepEqual([partial.toCreate.length, partial.present], [21, 3]);

  const withExtra = planMemberInserts([...members(), { id: "x", email: "someone@example.com" }], NOW);
  assert.equal(withExtra.toCreate.length, 0);
  assert.deepEqual(withExtra.extra.map((m) => m.email), ["someone@example.com"]);
});

test("DEMO-LOGIC holders: 23 new rows for a fresh chapter, none for a chapter that already has them", () => {
  const fresh = planDesignationInserts({ roles: roles(), members: members(), existing: [] });
  assert.equal(fresh.creates.length, 23);
  assert.equal(fresh.present, 0);
  assert.deepEqual(fresh.missingRoleSlugs, []);
  assert.equal(fresh.desired.length, 23);
  assert.ok(fresh.desired.every((row) => !("id" in row) && row.title === null));
  const president = fresh.creates.find((row) => row.roleDefinitionId === "role-president");
  assert.deepEqual([president.isPrimary, president.order], [true, 0]);

  const existing = fresh.creates.map((row, index) => ({ id: `d${index}`, ...row }));
  const again = planDesignationInserts({ roles: roles(), members: members(), existing });
  assert.deepEqual([again.creates.length, again.present, again.desired.length], [0, 23, 23]);
  assert.deepEqual(again.desired.map((row) => row.id), existing.map((row) => row.id));
});

test("DEMO-LOGIC holders: a hand-edited row is left alone and never duplicated; unrelated rows are kept", () => {
  const all = planDesignationInserts({ roles: roles(), members: members(), existing: [] }).creates;
  const existing = all.map((row, index) => ({ id: `d${index}`, ...row }));
  existing[0] = { ...existing[0], title: "Edited By Hand", isPrimary: false, order: 5 };
  existing.push({ id: "unrelated", memberId: "mem-zzz", roleDefinitionId: "role-other", title: null, isPrimary: false, order: 0 });
  const plan = planDesignationInserts({ roles: roles(), members: members(), existing });
  assert.equal(plan.creates.length, 0);
  assert.deepEqual(plan.desired.find((row) => row.id === "d0"), existing[0]);
  assert.ok(plan.desired.some((row) => row.id === "unrelated"));
  assert.equal(plan.desired.length, existing.length);
});

test("DEMO-LOGIC holders: a role that already has one plan holder still gets the others, and a member who holds another role still gets the plan role", () => {
  const all = planDesignationInserts({ roles: roles(), members: members(), existing: [] }).creates;
  const committee = all.filter((row) => row.roleDefinitionId === "role-membership-committee");
  assert.equal(committee.length, 3);
  const oneHolder = planDesignationInserts({ roles: roles(), members: members(), existing: [{ id: "d0", ...committee[0] }] });
  const added = oneHolder.creates.filter((row) => row.roleDefinitionId === "role-membership-committee");
  assert.deepEqual(added.map((row) => row.memberId), committee.slice(1).map((row) => row.memberId));
  assert.deepEqual([oneHolder.creates.length, oneHolder.present], [22, 1]);

  const otherRole = { id: "x", memberId: committee[0].memberId, roleDefinitionId: "role-other", title: null, isPrimary: false, order: 0 };
  const elsewhere = planDesignationInserts({ roles: roles(), members: members(), existing: [otherRole] });
  assert.equal(elsewhere.creates.length, 23);
  assert.equal(elsewhere.present, 0);
});

test("DEMO-LOGIC holders: a role that is missing or inactive is skipped and named; a missing member is skipped", () => {
  const withoutMentor = roles().filter((role) => role.slug !== "mentor");
  const missing = planDesignationInserts({ roles: withoutMentor, members: members(), existing: [] });
  assert.deepEqual(missing.missingRoleSlugs, ["mentor"]);
  assert.equal(missing.creates.length, 21);

  const inactive = planDesignationInserts({ roles: roles((slug) => ({ isActive: slug !== "president" })), members: members(), existing: [] });
  assert.deepEqual(inactive.missingRoleSlugs, ["president"]);
  assert.equal(inactive.creates.length, 22);

  const noRoles = planDesignationInserts({ roles: [], members: members(), existing: [] });
  assert.equal(noRoles.creates.length, 0);
  assert.equal(noRoles.missingRoleSlugs.length, 14);

  const noMembers = planDesignationInserts({ roles: roles(), members: [], existing: [] });
  assert.equal(noMembers.creates.length, 0);
});

test("DEMO-LOGIC repeatable: three runs in a row leave exactly 24 members and 23 holders, and runs 2 and 3 create nothing", () => {
  const store = { members: [], roles: roles(), designations: [] };
  const first = run(store);
  assert.deepEqual([first.membersCreated, first.designationsCreated], [24, 23]);
  const snapshot = JSON.stringify(store);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const again = run(store);
    assert.deepEqual([again.membersCreated, again.designationsCreated], [0, 0]);
  }
  assert.equal(JSON.stringify(store), snapshot);
  assert.deepEqual([store.members.length, store.designations.length], [24, 23]);
});

test("DEMO-LOGIC repeatable: a later run restores only what is missing and still removes nothing", () => {
  const store = { members: [], roles: roles(), designations: [] };
  run(store);
  store.members.splice(0, 2);
  store.designations.splice(0, 4);
  store.designations.push({ id: "hand-added", memberId: "m", roleDefinitionId: "role-president", title: "Acting", isPrimary: false, order: 3 });
  const again = run(store);
  assert.equal(again.membersCreated, 2);
  assert.equal(again.designationsCreated, 4);
  assert.ok(store.designations.some((row) => row.id === "hand-added"));
});

test("DEMO-LOGIC the state summary counts plan members, extras, holders and missing roles", () => {
  const state = summarizePlanState({
    memberEmails: [...DEMO_MEMBERS.map((m) => demoMemberEmail(m.key)).slice(0, 20), "someone@example.com"],
    roleSlugs: DEMO_ROLE_SLUGS.filter((slug) => slug !== "mentor"),
    holders: DEMO_DESIGNATIONS.slice(0, 5).map((d) => ({ memberEmail: demoMemberEmail(d.memberKey), roleSlug: d.roleSlug })),
  });
  assert.deepEqual(state, {
    members: { expected: 24, present: 20, extra: 1 },
    designations: { expected: 23, present: 5 },
    missingRoleSlugs: ["mentor"],
  });
});

test("DEMO-LOGIC clean for sales only when nothing else is in the chapter", () => {
  assert.deepEqual(buildCleanReport({ extraMembers: 0, rowCounts: { Visitors: 0, "Attendance Records": 0 }, enabledSlidesWithContent: [] }), { clean: true, reasons: [] });
  const dirty = buildCleanReport({
    extraMembers: 2,
    rowCounts: { Visitors: 3, "Attendance Records": 0, "Users": 1 },
    enabledSlidesWithContent: ["slide_b", "slide_a"],
  });
  assert.equal(dirty.clean, false);
  assert.deepEqual(dirty.reasons, [
    "2 Member(s) Are Not Part Of The Demo",
    "Visitors: 3 Row(s)",
    "Users: 1 Row(s)",
    "Saved Content On Enabled Slides: slide_a, slide_b",
  ]);
  assert.equal(buildCleanReport({ extraMembers: 0, rowCounts: {}, enabledSlidesWithContent: ["slide_a"] }).clean, false);
});

test("DEMO-LOGIC saved slide content: only a non-empty object counts", () => {
  for (const [value, expected] of [[{}, false], [null, false], [undefined, false], [[], false], [["x"], false], ["x", false], [0, false], [{ a: 1 }, true], [{ title: "" }, true]]) {
    assert.equal(hasSavedSlideContent(value), expected, JSON.stringify(value));
  }
});
```
Count: **11 tests** (21 with 5a: `tests 21`).

### 5c. `src/lib/demo/__tests__/demo-chapter-service.test.ts` (vitest, node project)
It runs the real service against a Prisma stand-in that records every write method of every model; the tests assert the list of writes. The creation service, the role-defaults module and the reconciler are replaced by mocks; the chapter-creation command parser is the real one, so the plan's chapter input is validated against the real create-chapter schema.
```ts
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

const mocks = vi.hoisted(() => ({ provision: vi.fn(), apply: vi.fn(), lockAndRead: vi.fn() }));
vi.mock("@/lib/roles/chapter-provisioning", () => {
  class ChapterProvisioningError extends Error {
    constructor(message: string, readonly status: number) {
      super(message);
    }
  }
  return { ChapterProvisioningError, provisionChapterOnce: mocks.provision };
});
vi.mock("@/lib/roles/role-default-versions", () => {
  class RoleDefaultError extends Error {
    constructor(message: string, readonly status: number) {
      super(message);
    }
  }
  return { RoleDefaultError };
});
vi.mock("@/lib/roles/chapter-designation-reconcile", () => ({
  applyChapterDesignationReconciliation: mocks.apply,
  lockAndReadChapterDesignationScope: mocks.lockAndRead,
}));

import { ChapterProvisioningError } from "@/lib/roles/chapter-provisioning";
import { RoleDefaultError } from "@/lib/roles/role-default-versions";
import { DemoChapterError, ensureDemoChapter, isDemoChapterEnabled, readDemoChapterStatus } from "../demo-chapter-service";
import {
  DEMO_CREATION_REQUEST_ID,
  DEMO_DESIGNATIONS,
  DEMO_MEMBERS,
  DEMO_ROLE_SLUGS,
  demoMemberEmail,
} from "../demo-chapter-plan.mjs";

const NOW = new Date(0);
const CHAPTER = { id: "c1", slug: "demo-chapter", name: "Demo Chapter", status: "ACTIVE" };
const WRITE_METHODS = ["create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany"];
const COUNT_MODELS = [
  "visitor", "attendanceRecord", "rawActivityData", "monthlyScore", "meetingRegistration", "importBatch", "chapterAudioTrack",
  "bniCredential", "user", "userChapterAccess", "seatingArrangement", "seatingOrder", "memberProfile", "layoutAsset", "chapterTheme",
];

type Row = Record<string, unknown>;
type State = {
  marked: Row[];
  slugOwner: Row | null;
  members: Array<{ id: string; email: string }>;
  roles: Array<{ id: string; slug: string; isActive: boolean }>;
  existing: Row[];
  reportHolders: Row[];
  slides: Row[];
  counts: Record<string, number>;
  writes: string[];
  createManyCalls: Row[];
};

function newState(over: Partial<State> = {}): State {
  return {
    marked: [],
    slugOwner: null,
    members: [],
    roles: DEMO_ROLE_SLUGS.map((slug) => ({ id: `r-${slug}`, slug, isActive: true })),
    existing: [],
    reportHolders: [],
    slides: [],
    counts: {},
    writes: [],
    createManyCalls: [],
    ...over,
  };
}

/** A Prisma stand-in that records every write method of every model it is asked about. */
function makeDb(state: State): PrismaClient {
  const writes = (model: string, skip: string[] = []) => Object.fromEntries(
    WRITE_METHODS.filter((method) => !skip.includes(method)).map((method) => [method, async () => { state.writes.push(`${model}.${method}`); return null; }]),
  );
  const db: Row = {
    chapter: {
      ...writes("chapter"),
      findMany: async () => state.marked,
      findUnique: async (args: { where: { slug?: string; id?: string } }) => (args.where.slug ? state.slugOwner : CHAPTER),
    },
    member: {
      ...writes("member", ["createMany"]),
      findMany: async () => state.members,
      createMany: async (args: { data: Array<{ email: string }> }) => {
        state.writes.push("member.createMany");
        state.createManyCalls.push(args as unknown as Row);
        for (const row of args.data) state.members.push({ id: `m-${state.members.length}`, email: row.email });
        return { count: args.data.length };
      },
    },
    roleDefinition: { ...writes("roleDefinition"), findMany: async () => state.roles },
    chapterDesignation: { ...writes("chapterDesignation"), findMany: async () => state.reportHolders },
    slideDefinition: { ...writes("slideDefinition"), findMany: async () => state.slides },
    $transaction: async (callback: (tx: Row) => unknown) => callback(db),
  };
  for (const model of COUNT_MODELS) db[model] = { ...writes(model), count: async () => state.counts[model] ?? 0 };
  return db as unknown as PrismaClient;
}

/** A chapter that already holds the whole plan. */
function complete(state: State) {
  state.marked = [CHAPTER];
  state.members = DEMO_MEMBERS.map((member) => ({ id: `m-${member.key}`, email: demoMemberEmail(member.key) }));
  state.existing = DEMO_DESIGNATIONS.map((holder, index) => ({
    id: `d-${index}`, chapterId: "c1", memberId: `m-${holder.memberKey}`, roleDefinitionId: `r-${holder.roleSlug}`,
    title: null, isPrimary: holder.isPrimary, order: holder.order,
  }));
  state.reportHolders = DEMO_DESIGNATIONS.map((holder) => ({
    member: { email: demoMemberEmail(holder.memberKey) }, roleDefinition: { slug: holder.roleSlug },
  }));
}

const created = { state: "CREATED", result: { chapterId: "c1", slug: "demo-chapter", roleDefaultVersionId: "v1", roleCount: 67, mappingCount: 52 } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.apply.mockResolvedValue({});
  mocks.lockAndRead.mockResolvedValue([]);
});

describe("SDEMO demo chapter service", () => {
  it.each([
    ["a second demo chapter", { marked: [CHAPTER, { ...CHAPTER, id: "c2" }] }, 409, "DUPLICATE_DEMO"],
    ["a switched-off demo chapter", { marked: [{ ...CHAPTER, status: "INACTIVE" }] }, 409, "DEMO_INACTIVE"],
    ["another chapter that owns the address", { slugOwner: { ...CHAPTER, id: "real", name: "Real Chapter" } }, 409, "SLUG_TAKEN"],
  ])("SDEMO refuses %s and writes nothing", async (_label, over, httpStatus, code) => {
    const state = newState(over as Partial<State>);
    await expect(ensureDemoChapter(makeDb(state), { actorUserId: "sa", now: NOW })).rejects.toMatchObject({ status: httpStatus, code });
    expect(mocks.provision).not.toHaveBeenCalled();
    expect(mocks.apply).not.toHaveBeenCalled();
    expect(state.writes).toEqual([]);
  });

  it("SDEMO creates the chapter with the fixed request id, then adds exactly the plan members and holders", async () => {
    const state = newState();
    mocks.provision.mockImplementation(async () => { state.marked = [CHAPTER]; return created; });
    const result = await ensureDemoChapter(makeDb(state), { actorUserId: "sa", now: NOW });

    expect(mocks.provision).toHaveBeenCalledTimes(1);
    const call = mocks.provision.mock.calls[0][0];
    expect(call.authority).toEqual({ kind: "ADMIN_USER", userId: "sa" });
    expect(call.command.creationRequestId).toBe(DEMO_CREATION_REQUEST_ID);
    expect(call.command.input).toMatchObject({ name: "Demo Chapter", memberBandId: "under-30", settings: { requireProfileOtp: true, demoChapter: { key: "sales-demo", planVersion: 1 } } });

    expect(state.writes).toEqual(["member.createMany"]);
    const createMany = state.createManyCalls[0] as { data: Array<Row>; skipDuplicates: boolean };
    expect(createMany.skipDuplicates).toBe(true);
    expect(createMany.data).toHaveLength(24);
    for (const row of createMany.data) {
      expect(row.chapterId).toBe("c1");
      expect(row.joinDate).toBe(NOW);
      expect(String(row.email)).toMatch(/^member\d{2}@demo\.invalid$/);
      expect(Object.keys(row).sort()).toEqual(["category", "chapterId", "company", "email", "firstName", "joinDate", "lastName"]);
    }

    expect(mocks.apply).toHaveBeenCalledTimes(1);
    const reconcile = mocks.apply.mock.calls[0][1];
    expect(reconcile.scope).toEqual({ kind: "CHAPTER", chapterId: "c1" });
    expect(reconcile.actorUserId).toBe("sa");
    expect(reconcile.requestId).toBe("demo-chapter-ensure");
    expect(reconcile.desired).toHaveLength(23);
    expect(reconcile.desired.every((row: Row) => !("id" in row) && row.title === null)).toBe(true);

    expect(result).toMatchObject({ outcome: "CREATED", membersCreated: 24, designationsCreated: 23, state: "PRESENT" });
  });

  it("SDEMO a second run finds the chapter, creates nothing and writes nothing", async () => {
    const state = newState();
    complete(state);
    mocks.lockAndRead.mockResolvedValue(state.existing);
    const result = await ensureDemoChapter(makeDb(state), { actorUserId: "other-sa", now: NOW });
    expect(mocks.provision).not.toHaveBeenCalled();
    expect(mocks.apply).not.toHaveBeenCalled();
    expect(state.writes).toEqual([]);
    expect(result).toMatchObject({
      outcome: "EXISTING", membersCreated: 0, designationsCreated: 0,
      members: { expected: 24, present: 24, extra: 0 }, designations: { expected: 23, present: 23 }, clean: true,
    });
  });

  it("SDEMO a run that finds part of the plan adds only the rest, and keeps every row it found", async () => {
    const state = newState();
    complete(state);
    state.members = state.members.slice(0, 22);
    mocks.lockAndRead.mockResolvedValue(state.existing.slice(0, 20));
    await ensureDemoChapter(makeDb(state), { actorUserId: "sa", now: NOW });
    const added = (state.createManyCalls[0] as { data: Array<{ email: string }> }).data;
    expect(added.map((row) => row.email)).toEqual(["member23@demo.invalid", "member24@demo.invalid"]);
    const reconcile = mocks.apply.mock.calls[0][1];
    expect(reconcile.desired.filter((row: Row) => row.id)).toHaveLength(20);
    expect(reconcile.desired.filter((row: Row) => !row.id)).toHaveLength(3);
    expect(state.writes).toEqual(["member.createMany"]);
  });

  it("SDEMO missing role defaults answer 503 with nothing written; other refusals keep a clear status; unknown errors pass through", async () => {
    const state = newState();
    mocks.provision.mockRejectedValueOnce(new RoleDefaultError("Role defaults have not been configured.", 503));
    await expect(ensureDemoChapter(makeDb(state), { actorUserId: "sa", now: NOW })).rejects.toMatchObject({ status: 503, code: "NO_ROLE_DEFAULTS" });
    mocks.provision.mockRejectedValueOnce(new ChapterProvisioningError("Active platform administrator authority is required.", 403));
    await expect(ensureDemoChapter(makeDb(state), { actorUserId: "sa", now: NOW })).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    mocks.provision.mockRejectedValueOnce(new ChapterProvisioningError("Chapter creation request changed. Start a new request.", 409));
    await expect(ensureDemoChapter(makeDb(state), { actorUserId: "sa", now: NOW })).rejects.toMatchObject({ status: 409, code: "PROVISIONING_REFUSED" });
    const boom = new Error("boom");
    mocks.provision.mockRejectedValueOnce(boom);
    await expect(ensureDemoChapter(makeDb(state), { actorUserId: "sa", now: NOW })).rejects.toBe(boom);
    expect(state.writes).toEqual([]);
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it("SDEMO stops before filling anything when a second demo chapter shows up during creation", async () => {
    const state = newState();
    mocks.provision.mockImplementation(async () => { state.marked = [CHAPTER, { ...CHAPTER, id: "c2" }]; return created; });
    await expect(ensureDemoChapter(makeDb(state), { actorUserId: "sa", now: NOW })).rejects.toMatchObject({ code: "DUPLICATE_DEMO" });
    expect(state.writes).toEqual([]);
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it("SDEMO a role that is not in the chapter is skipped and named, and the rest is still added", async () => {
    const state = newState();
    state.roles = state.roles.filter((role) => role.slug !== "mentor");
    mocks.provision.mockImplementation(async () => { state.marked = [CHAPTER]; return created; });
    const result = await ensureDemoChapter(makeDb(state), { actorUserId: "sa", now: NOW });
    expect(mocks.apply.mock.calls[0][1].desired).toHaveLength(21);
    expect(result.designationsCreated).toBe(21);
    expect(result.missingRoleSlugs).toEqual(["mentor"]);
  });

  it("SDEMO the status read is read only: absent, duplicate, clean and not clean", async () => {
    const absent = await readDemoChapterStatus(makeDb(newState()));
    expect(absent).toMatchObject({ state: "ABSENT", chapter: null, clean: false, reasons: ["The Demo Chapter Does Not Exist Yet"] });
    const duplicate = await readDemoChapterStatus(makeDb(newState({ marked: [CHAPTER, { ...CHAPTER, id: "c2" }] })));
    expect(duplicate).toMatchObject({ state: "DUPLICATE", clean: false });

    const state = newState();
    complete(state);
    const clean = await readDemoChapterStatus(makeDb(state));
    expect(clean).toMatchObject({ state: "PRESENT", clean: true, reasons: [], info: { "Layout Assets": 0, "Chapter Themes": 0 } });

    state.members.push({ id: "x", email: "someone@example.com" });
    state.counts.visitor = 2;
    state.counts.user = 1;
    state.counts.layoutAsset = 4;
    state.slides = [{ slideKey: "slide_b", config: { title: "Real Chapter" } }, { slideKey: "slide_a", config: {} }, { slideKey: "slide_c", config: { x: 1 } }];
    const dirty = await readDemoChapterStatus(makeDb(state));
    expect(dirty.clean).toBe(false);
    expect(dirty.members).toEqual({ expected: 24, present: 24, extra: 1 });
    expect(dirty.reasons).toEqual([
      "1 Member(s) Are Not Part Of The Demo",
      "Visitors: 2 Row(s)",
      "Users: 1 Row(s)",
      "Saved Content On Enabled Slides: slide_b, slide_c",
    ]);
    expect(dirty.info["Layout Assets"]).toBe(4);
    expect(state.writes).toEqual([]);
  });

  it("SDEMO the server switch is on only for the exact text true", () => {
    expect(isDemoChapterEnabled({ DEMO_CHAPTER_ENABLED: "true" })).toBe(true);
    for (const value of [undefined, "", "false", "TRUE", "True", "1", "yes", " true"]) {
      expect(isDemoChapterEnabled({ DEMO_CHAPTER_ENABLED: value })).toBe(false);
    }
    expect(isDemoChapterEnabled({})).toBe(false);
  });

  it("SDEMO a refusal is a DemoChapterError with a status and a code", () => {
    const error = new DemoChapterError("Message", 409, "CODE");
    expect([error.name, error.status, error.code, error instanceof Error]).toEqual(["DemoChapterError", 409, "CODE", true]);
  });
});
```
Count: `it.each` 3 + 9 single tests = **12 cases** (prefix `SDEMO`).

### 5d. `src/app/api/admin/demo-chapter/__tests__/route.test.ts` (vitest, node project)
```ts
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn(), read: vi.fn(), ensure: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.user } } }));
vi.mock("@/lib/demo/demo-chapter-service", () => {
  class DemoChapterError extends Error {
    constructor(message: string, readonly status: number, readonly code: string) {
      super(message);
    }
  }
  return {
    DemoChapterError,
    isDemoChapterEnabled: () => process.env.DEMO_CHAPTER_ENABLED === "true",
    readDemoChapterStatus: mocks.read,
    ensureDemoChapter: mocks.ensure,
  };
});
import { DemoChapterError } from "@/lib/demo/demo-chapter-service";
import { GET, POST } from "../route";

const status = { state: "PRESENT", clean: true, reasons: [] };
const ran = (outcome: "CREATED" | "EXISTING") => ({ ...status, outcome, membersCreated: 0, designationsCreated: 0 });

beforeEach(() => {
  vi.clearAllMocks();
  process.env.DEMO_CHAPTER_ENABLED = "true";
  mocks.auth.mockResolvedValue({ user: { id: "fixture-sa", role: "SUPER_ADMIN" } });
  mocks.user.mockResolvedValue({ id: "fixture-sa", role: "SUPER_ADMIN", status: "ACTIVE", activationPending: false, memberId: null, updatedAt: new Date(0) });
  mocks.read.mockResolvedValue(status);
  mocks.ensure.mockResolvedValue(ran("CREATED"));
});
afterEach(() => {
  delete process.env.DEMO_CHAPTER_ENABLED;
});

describe("RDEMO demo chapter route with the real live platform guard", () => {
  it("RDEMO denies anonymous callers before any read or write", async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect((await POST()).status).toBe(401);
    expect(mocks.user).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.ensure).not.toHaveBeenCalled();
  });

  it.each(["CHAPTER_ADMIN", "LT_MEMBER"])("RDEMO denies a live %s despite an elevated session claim", async (role) => {
    mocks.user.mockResolvedValue({ id: "fixture-sa", role, status: "ACTIVE", activationPending: false });
    expect((await GET()).status).toBe(403);
    expect((await POST()).status).toBe(403);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.ensure).not.toHaveBeenCalled();
  });

  it("RDEMO denies an inactive or activation-pending Super Admin", async () => {
    mocks.user.mockResolvedValueOnce({ id: "fixture-sa", role: "SUPER_ADMIN", status: "INACTIVE" })
      .mockResolvedValueOnce({ id: "fixture-sa", role: "SUPER_ADMIN", status: "ACTIVE", activationPending: true });
    expect((await GET()).status).toBe(403);
    expect((await POST()).status).toBe(403);
    expect(mocks.ensure).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "false", "TRUE", "1", "yes"])("RDEMO is off unless the variable is exactly true (%j): status says so and the run is refused", async (value) => {
    if (value === undefined) delete process.env.DEMO_CHAPTER_ENABLED;
    else process.env.DEMO_CHAPTER_ENABLED = value;
    const read = await GET();
    expect(read.status).toBe(200);
    expect(await read.json()).toEqual({ enabled: false });
    const run = await POST();
    expect(run.status).toBe(403);
    expect((await run.json()).error).toBe("The Demo Chapter Is Not Enabled On This Server.");
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.ensure).not.toHaveBeenCalled();
  });

  it("RDEMO the status read is private, not cached, and read only", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ enabled: true, data: status });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.ensure).not.toHaveBeenCalled();
  });

  it("RDEMO a run answers 201 when it created the chapter and 200 when it only completed it, with the live actor", async () => {
    const created = await POST();
    expect(created.status).toBe(201);
    expect((await created.json()).data.outcome).toBe("CREATED");
    mocks.ensure.mockResolvedValue(ran("EXISTING"));
    expect((await POST()).status).toBe(200);
    expect(mocks.ensure).toHaveBeenCalledTimes(2);
    expect(mocks.ensure.mock.calls[0][1]).toEqual({ actorUserId: "fixture-sa" });
  });

  it("RDEMO a refusal keeps its status and code; any other failure is a plain 500 that leaks nothing", async () => {
    mocks.ensure.mockRejectedValueOnce(new DemoChapterError("Role Defaults Are Not Set Up Yet.", 503, "NO_ROLE_DEFAULTS"));
    const refused = await POST();
    expect(refused.status).toBe(503);
    expect(await refused.json()).toEqual({ error: "Role Defaults Are Not Set Up Yet.", code: "NO_ROLE_DEFAULTS" });
    mocks.ensure.mockRejectedValueOnce(new DemoChapterError("Another Chapter Already Uses The Address demo-chapter.", 409, "SLUG_TAKEN"));
    expect((await POST()).status).toBe(409);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.ensure.mockRejectedValueOnce(new Error("connection string postgres://secret"));
    const failed = await POST();
    expect(failed.status).toBe(500);
    expect(JSON.stringify(await failed.json())).not.toContain("secret");
    consoleError.mockRestore();
  });

  it("RDEMO a second run while one is in progress is refused with 409 and runs nothing", async () => {
    let finish: (value: unknown) => void = () => undefined;
    mocks.ensure.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const first = POST();
    await vi.waitFor(() => expect(mocks.ensure).toHaveBeenCalledTimes(1));
    const second = await POST();
    expect(second.status).toBe(409);
    expect(mocks.ensure).toHaveBeenCalledTimes(1);
    finish(ran("CREATED"));
    expect((await first).status).toBe(201);
    mocks.ensure.mockResolvedValue(ran("EXISTING"));
    expect((await POST()).status).toBe(200);
  });
});
```
Count: 1 + 2 + 1 + 6 + 1 + 1 + 1 + 1 = **14 cases** (prefix `RDEMO`).

### 5e. `src/app/admin/demo-chapter/page.test.tsx` (vitest, dom project)
```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const toastMocks = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMocks }));

import DemoChapterPage from "./page";

const present = {
  state: "PRESENT",
  chapter: { id: "c1", slug: "demo-chapter", name: "Demo Chapter", status: "ACTIVE" },
  members: { expected: 24, present: 24, extra: 0 },
  designations: { expected: 23, present: 23 },
  missingRoleSlugs: [],
  clean: true,
  reasons: [],
  info: { "Layout Assets": 0, "Chapter Themes": 0 },
};
const absent = {
  state: "ABSENT",
  chapter: null,
  members: { expected: 24, present: 0, extra: 0 },
  designations: { expected: 23, present: 0 },
  missingRoleSlugs: [],
  clean: false,
  reasons: ["The Demo Chapter Does Not Exist Yet"],
  info: {},
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const CREATE = "Create Or Refresh Demo Chapter";

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("PDEMO demo chapter page", () => {
  it("PDEMO says the chapter is not enabled and offers no create button when the server is off", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ enabled: false }));
    render(<DemoChapterPage />);
    expect(await screen.findByTestId("demo-disabled")).toHaveTextContent("The Demo Chapter Is Not Enabled On This Server.");
    expect(screen.queryByRole("button", { name: CREATE })).not.toBeInTheDocument();
  });

  it("PDEMO shows the counts, the clean badge and a link to the Slide Manager of a finished chapter", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ enabled: true, data: present }));
    render(<DemoChapterPage />);
    expect(await screen.findByTestId("demo-members")).toHaveTextContent("24 Of 24 Demo Members");
    expect(screen.getByTestId("demo-holders")).toHaveTextContent("23 Of 23 Role Holders");
    expect(screen.getByTestId("demo-clean")).toHaveTextContent("Clean For Sales");
    expect(screen.queryByTestId("demo-reasons")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Slide Manager" })).toHaveAttribute("href", "/demo-chapter/slide-manager");
  });

  it("PDEMO lists every reason when the chapter is not clean and names missing roles", async () => {
    const dirty = { ...present, clean: false, reasons: ["2 Member(s) Are Not Part Of The Demo", "Visitors: 3 Row(s)"], members: { expected: 24, present: 24, extra: 2 }, missingRoleSlugs: ["mentor"] };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ enabled: true, data: dirty }));
    render(<DemoChapterPage />);
    expect(await screen.findByTestId("demo-clean")).toHaveTextContent("Not Clean For Sales");
    expect(screen.getByTestId("demo-reasons")).toHaveTextContent("2 Member(s) Are Not Part Of The Demo");
    expect(screen.getByTestId("demo-reasons")).toHaveTextContent("Visitors: 3 Row(s)");
    expect(screen.getByTestId("demo-members")).toHaveTextContent("2 Other Member(s)");
    expect(screen.getByTestId("demo-missing")).toHaveTextContent("mentor");
  });

  it("PDEMO one click sends exactly one POST even if clicked twice, shows the result and reports success", async () => {
    let finish: (response: Response) => void = () => undefined;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      if (init?.method === "POST") return new Promise<Response>((resolve) => { finish = resolve; });
      return json({ enabled: true, data: absent });
    });
    render(<DemoChapterPage />);
    const button = await screen.findByRole("button", { name: CREATE });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole("button", { name: "Working" })).toBeDisabled());
    expect(fetchSpy.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    finish(json({ data: { ...present, outcome: "CREATED", membersCreated: 24, designationsCreated: 23 } }, 201));
    await waitFor(() => expect(screen.getByTestId("demo-clean")).toHaveTextContent("Clean For Sales"));
    expect(toastMocks.success).toHaveBeenCalledWith("Demo Chapter Created");
    expect(screen.getByRole("button", { name: CREATE })).toBeEnabled();
  });

  it("PDEMO shows the server's message when a run is refused and lets the user try again", async () => {
    const message = "Role Defaults Are Not Set Up Yet. Finish The First-Time Defaults Setup In Global Settings, Then Try Again. Nothing Was Changed.";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => (
      init?.method === "POST" ? json({ error: message, code: "NO_ROLE_DEFAULTS" }, 503) : json({ enabled: true, data: absent })
    ));
    render(<DemoChapterPage />);
    fireEvent.click(await screen.findByRole("button", { name: CREATE }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: CREATE })).toBeEnabled();
    expect(toastMocks.success).not.toHaveBeenCalled();
  });

  it("PDEMO blocks the button while more than one demo chapter exists", async () => {
    const duplicate = { ...absent, state: "DUPLICATE", reasons: ["More Than One Demo Chapter Exists"] };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ enabled: true, data: duplicate }));
    render(<DemoChapterPage />);
    expect(await screen.findByRole("button", { name: CREATE })).toBeDisabled();
    expect(screen.getByTestId("demo-reasons")).toHaveTextContent("More Than One Demo Chapter Exists");
  });
});
```
Count: **6 cases** (prefix `PDEMO`).

### 5f. `src/lib/demo/__tests__/demo-chapter-service.pg.test.ts` (vitest, db project; local PostgreSQL only)
It skips unless `BNI_DEMO_CHAPTER_TEST_DATABASE_URL` is set, and it **refuses to run** against anything but `127.0.0.1:55461/bni_demo_fixture`. The cases run in order and depend on each other (the first two run before any role defaults exist).
```ts
// @vitest-environment node
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it, vi } from "vitest";

// Runs only against the throwaway local fixture database named in pack D5; it skips everywhere else.
const testUrl = process.env.BNI_DEMO_CHAPTER_TEST_DATABASE_URL;
const fixture = testUrl ? new URL(testUrl) : null;
if (fixture && (fixture.hostname !== "127.0.0.1" || fixture.port !== "55461" || fixture.pathname !== "/bni_demo_fixture")) {
  throw new Error("Demo chapter PG tests require the explicit isolated demo fixture");
}
const db = new PrismaClient({ datasources: { db: { url: testUrl ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
vi.mock("@/lib/prisma", () => ({ prisma: db }));
// Loaded after the mock above is set up (the same pattern as the designations route PG test).
const { bootstrapCanonicalRoleDefaults } = await import("@/lib/roles/role-default-versions");
const { buildChapterGeneratedSlides } = await import("@/lib/ppt/build-chapter-generated-slides");
const { ensureDemoChapter, readDemoChapterStatus } = await import("../demo-chapter-service");

const canonicalSource = {
  roleJson: readFileSync(new URL("../../roles/__tests__/fixtures/canonical-kronos-role-metadata.json", import.meta.url), "utf8"),
  mappingJson: readFileSync(new URL("../../roles/__tests__/fixtures/canonical-kronos-role-mapping-metadata.json", import.meta.url), "utf8"),
};
const suite = testUrl ? describe : describe.skip;
const markerWhere = { settings: { path: ["demoChapter", "key"], equals: "sales-demo" } };

async function superAdmin(label: string) {
  return db.user.create({
    data: { email: `demo-${label}-${randomUUID()}@fixture.invalid`, passwordHash: "fixture-only", role: "SUPER_ADMIN", firstName: "Demo", lastName: label },
  });
}

function stringLeaves(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((entry) => stringLeaves(entry, out));
  else if (value && typeof value === "object") Object.values(value).forEach((entry) => stringLeaves(entry, out));
  return out;
}

suite.sequential("demo chapter against isolated PostgreSQL", () => {
  afterAll(async () => { await db.$disconnect(); });

  it("DPG answers 503 and writes nothing while no role defaults are active", async () => {
    const admin = await superAdmin("nodefaults");
    await expect(ensureDemoChapter(db, { actorUserId: admin.id })).rejects.toMatchObject({ status: 503, code: "NO_ROLE_DEFAULTS" });
    expect(await db.chapter.count({ where: { slug: "demo-chapter" } })).toBe(0);
    expect(await db.chapter.count({ where: markerWhere })).toBe(0);
    expect(await db.member.count({ where: { email: { endsWith: "@demo.invalid" } } })).toBe(0);
    expect(await db.chapterProvisioningReceipt.count({ where: { scopeKind: "ADMIN_USER", scopeId: admin.id } })).toBe(0);
    expect(await readDemoChapterStatus(db)).toMatchObject({ state: "ABSENT", clean: false });
  });

  it("DPG refuses, and writes nothing, when another chapter already owns the address demo-chapter", async () => {
    const admin = await superAdmin("slugtaken");
    const real = await db.chapter.create({ data: { name: "Not A Demo", slug: "demo-chapter" } });
    await expect(ensureDemoChapter(db, { actorUserId: admin.id })).rejects.toMatchObject({ status: 409, code: "SLUG_TAKEN" });
    expect(await db.chapter.count({ where: markerWhere })).toBe(0);
    expect(await db.member.count({ where: { chapterId: real.id } })).toBe(0);
    await db.chapter.delete({ where: { id: real.id } });
  });

  it("DPG the first run creates the chapter, 24 members and 23 holders from the plan, and the chapter is clean", async () => {
    const admin = await superAdmin("first");
    await bootstrapCanonicalRoleDefaults(canonicalSource, admin.id, db);
    const result = await ensureDemoChapter(db, { actorUserId: admin.id });
    expect(result).toMatchObject({
      outcome: "CREATED", membersCreated: 24, designationsCreated: 23, missingRoleSlugs: [], clean: true, reasons: [],
      members: { expected: 24, present: 24, extra: 0 }, designations: { expected: 23, present: 23 },
    });
    const chapter = await db.chapter.findUniqueOrThrow({ where: { id: result.chapter!.id } });
    expect(chapter).toMatchObject({ name: "Demo Chapter", slug: "demo-chapter", isReferenceChapter: false, status: "ACTIVE" });
    expect(chapter.settings).toMatchObject({ requireProfileOtp: true, demoChapter: { key: "sales-demo", planVersion: 1 } });
    expect(chapter.roleDefaultVersionId).not.toBeNull();

    const members = await db.member.findMany({ where: { chapterId: chapter.id } });
    expect(members).toHaveLength(24);
    for (const member of members) {
      expect(member.email).toMatch(/^member\d{2}@demo\.invalid$/);
      expect(member).toMatchObject({ lastName: "Demo", phone: null, bniConnectId: null, status: "ACTIVE" });
      expect(member.company.startsWith("Demo ")).toBe(true);
    }
    expect(await db.memberProfile.count({ where: { member: { chapterId: chapter.id } } })).toBe(0);
    expect(await db.chapterDesignation.count({ where: { chapterId: chapter.id } })).toBe(23);
    expect(await db.chapterModuleSubscription.count({ where: { chapterId: chapter.id } })).toBe(0);
    for (const count of [
      db.bniCredential.count({ where: { chapterId: chapter.id } }), db.user.count({ where: { chapterId: chapter.id } }),
      db.visitor.count({ where: { chapterId: chapter.id } }), db.rawActivityData.count({ where: { chapterId: chapter.id } }),
      db.attendanceRecord.count({ where: { chapterId: chapter.id } }), db.layoutAsset.count({ where: { chapterId: chapter.id } }),
    ]) expect(await count).toBe(0);
    expect(await db.chapterProvisioningReceipt.count({ where: { chapterId: chapter.id } })).toBe(1);
    expect(await db.chapterProvisioningNotification.count({ where: { receipt: { chapterId: chapter.id } } })).toBe(1);
    expect(await db.roleAssignmentEvent.count({ where: { chapterId: chapter.id } })).toBe(23);
  });

  it("DPG a second run, and a run by another Super Admin, create nothing and change nothing", async () => {
    const before = await db.chapter.findFirstOrThrow({ where: markerWhere });
    const snapshot = async () => JSON.stringify({
      members: await db.member.findMany({ where: { chapterId: before.id }, orderBy: { email: "asc" }, select: { id: true, email: true, updatedAt: true } }),
      holders: await db.chapterDesignation.findMany({ where: { chapterId: before.id }, orderBy: { id: "asc" }, select: { id: true, updatedAt: true } }),
      events: await db.roleAssignmentEvent.count({ where: { chapterId: before.id } }),
      chapters: await db.chapter.count(),
      receipts: await db.chapterProvisioningReceipt.count(),
      outbox: await db.chapterProvisioningNotification.count(),
    });
    const first = await snapshot();
    const again = await ensureDemoChapter(db, { actorUserId: (await db.user.findFirstOrThrow({ where: { email: { startsWith: "demo-first-" } } })).id });
    expect(again).toMatchObject({ outcome: "EXISTING", membersCreated: 0, designationsCreated: 0, clean: true });
    expect(await snapshot()).toBe(first);
    const other = await superAdmin("other");
    expect(await ensureDemoChapter(db, { actorUserId: other.id })).toMatchObject({ outcome: "EXISTING", membersCreated: 0, designationsCreated: 0 });
    expect(await snapshot()).toBe(first);
    expect(await db.chapter.count({ where: markerWhere })).toBe(1);
  });

  it("DPG a member, a visitor and a saved slide that are not part of the plan make the chapter not clean, and a run removes nothing", async () => {
    const chapter = await db.chapter.findFirstOrThrow({ where: markerWhere });
    const extra = await db.member.create({
      data: { chapterId: chapter.id, firstName: "Someone", lastName: "Real", email: `someone-${randomUUID()}@example.com`, company: "Real Company", category: "Real Category", joinDate: new Date() },
    });
    const visitor = await db.visitor.create({ data: { chapterId: chapter.id, visitDate: new Date(), name: "Real Visitor" } });
    const slide = await db.slideDefinition.findFirstOrThrow({ where: { chapterId: chapter.id, isEnabled: true, isArchived: false } });
    await db.slideDefinition.update({ where: { id: slide.id }, data: { config: { title: "Saved By Hand" } } });
    const status = await readDemoChapterStatus(db);
    expect(status.clean).toBe(false);
    expect(status.reasons).toEqual([
      "1 Member(s) Are Not Part Of The Demo",
      "Visitors: 1 Row(s)",
      `Saved Content On Enabled Slides: ${slide.slideKey}`,
    ]);
    const run = await ensureDemoChapter(db, { actorUserId: (await superAdmin("dirty")).id });
    expect(run).toMatchObject({ membersCreated: 0, designationsCreated: 0, clean: false });
    expect(await db.member.count({ where: { chapterId: chapter.id } })).toBe(25);
    expect(await db.visitor.count({ where: { chapterId: chapter.id } })).toBe(1);
    await db.slideDefinition.update({ where: { id: slide.id }, data: { config: {} } });
    await db.visitor.delete({ where: { id: visitor.id } });
    await db.member.delete({ where: { id: extra.id } });
    expect((await readDemoChapterStatus(db)).clean).toBe(true);
  });

  it("DPG nothing of another chapter reaches the generated slides of the demo chapter (canary chapter, real generator, sample fill on)", async () => {
    const canary = await db.chapter.create({ data: { name: "Canary Chapter", slug: `canary-${randomUUID()}` } });
    const member = await db.member.create({
      data: {
        chapterId: canary.id, firstName: "Zorblax", lastName: "Canaryson", email: "zorblax.canaryson@canary-real.example", phone: "+91 90000 11111",
        company: "Canary Industries Private Limited", category: "Canary Category", joinDate: new Date(),
      },
    });
    await db.memberProfile.create({
      data: {
        memberId: member.id, displayFirstName: "Zorblax", displayLastName: "Canaryson", companyName: "Canary Industries Private Limited",
        memberPhotoUrl: "/uploads/canary-photo.jpg", companyLogoUrl: "/uploads/canary-logo.png", email: "zorblax.canaryson@canary-real.example", phoneNumber: "+91 90000 11111",
      },
    });
    await db.visitor.create({ data: { chapterId: canary.id, visitDate: new Date(), name: "Canary Visitor", contactInfo: "canary-visitor@canary-real.example" } });
    const role = await db.roleDefinition.create({ data: { chapterId: canary.id, name: "President", slug: "president" } });
    await db.chapterDesignation.create({ data: { chapterId: canary.id, memberId: member.id, roleDefinitionId: role.id, isPrimary: true, order: 0 } });

    const demo = await db.chapter.findFirstOrThrow({ where: markerWhere });
    const { slides } = await buildChapterGeneratedSlides(demo.id, {}, undefined, { samplePlaceholders: true });
    const text = JSON.stringify(slides);
    for (const token of ["Zorblax", "Canaryson", "Canary", "canary", "90000", "11111", "canary-real", "canary-photo", "canary-logo"]) {
      expect(text, token).not.toContain(token);
    }
    const leaves = stringLeaves(slides);
    expect(leaves.filter((leaf) => /@/.test(leaf) && !/@demo\.invalid$/.test(leaf))).toEqual([]);
    expect(leaves.filter((leaf) => /^[\d\s().+-]+$/.test(leaf) && leaf.replace(/\D/g, "").length >= 8)).toEqual([]);
    expect(leaves.filter((leaf) => leaf.includes("/uploads/"))).toEqual([]);
    // The plan holders and the sample fill are what the deck is made of.
    expect(text).toContain("Asha Demo");
    expect(text).toContain("Sample Holder 1");
  });
});
```
Count: **6 cases** (prefix `DPG`). The last case calls D4's builder option; if that does not type-check or the builder fails for a reason that has nothing to do with the demo chapter (for example a missing table), that is BLOCKED, not a reason to change the test.

### 5g. `ppt-service/tests/test_deck_redaction_scan.py` (pytest; CI job `ppt-service-pytest` runs it)
```python
"""Tests for scripts/deck_redaction_scan.py (pack D5): the scan that decides whether a generated deck
may go to a prospect. Every failure kind has a hostile case here; the passing case is a deck made only
of demo roster strings. Decks are built with python-pptx and rewritten at zip level where a part has to
be injected."""
import hashlib
import io
import struct
import subprocess
import sys
import zipfile
import zlib
from pathlib import Path

import pytest
from pptx import Presentation
from pptx.util import Inches

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
ASSETS = ROOT / "static" / "assets"
SCANNER = SCRIPTS / "deck_redaction_scan.py"
ROSTER = SCRIPTS / "demo_roster_allowlist.json"
sys.path.insert(0, str(SCRIPTS))
import deck_redaction_scan as scan  # noqa: E402

DROP_BY_DEFAULT = ("docProps/thumbnail.jpeg", "ppt/printerSettings/printerSettings1.bin")


def tiny_png(color=(200, 10, 10)):
    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)
    raw = b"\x00" + bytes(color)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def rewrite(data, drop=(), replace=None, add=None):
    """Zip-level edit of a deck: drop parts, replace bytes inside a part, add parts."""
    replace = replace or {}
    add = add or {}
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as source, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as target:
        for info in source.infolist():
            if info.filename in drop:
                continue
            content = source.read(info.filename)
            for old, new in replace.get(info.filename, ()):
                assert old in content, (info.filename, old)
                content = content.replace(old, new)
            target.writestr(info.filename, content)
        for name, content in add.items():
            target.writestr(name, content)
    return out.getvalue()


def make_deck(tmp_path, lines=(), notes=None, descr=None, link=None, author="Administrator", title="PowerPoint Presentation",
              picture=None, drop=DROP_BY_DEFAULT, replace=None, add=None, name="deck.pptx"):
    prs = Presentation()
    prs.core_properties.author = author
    prs.core_properties.last_modified_by = author
    prs.core_properties.title = title
    prs.core_properties.comments = ""  # python-pptx writes "generated using python-pptx" here by default
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    box = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(6), Inches(3))
    frame = box.text_frame
    for index, line in enumerate(lines):
        paragraph = frame.paragraphs[0] if index == 0 else frame.add_paragraph()
        run = paragraph.add_run()
        run.text = line
        if link and index == 0:
            run.hyperlink.address = link
    if descr:
        box._element.nvSpPr.cNvPr.set("descr", descr)
    if notes:
        slide.notes_slide.notes_text_frame.text = notes
    if picture:
        slide.shapes.add_picture(io.BytesIO(picture), Inches(1), Inches(5), Inches(1))
    buffer = io.BytesIO()
    prs.save(buffer)
    path = tmp_path / name
    path.write_bytes(rewrite(buffer.getvalue(), drop=drop, replace=replace, add=add))
    return path


@pytest.fixture(scope="module")
def roster_rx():
    return scan.load_roster(ROSTER)


def run_scan(path, roster_rx, static_lines=(), **kwargs):
    findings, unlisted, template, stats = scan.scan_deck(path, roster_rx, scan.StaticRules(static_lines), **kwargs)
    return findings, unlisted, template, stats


def kinds(findings, level="FAIL"):
    return sorted(f.kind for f in findings if f.level == level)


def test_a_deck_of_roster_strings_and_reviewed_template_text_passes(tmp_path, roster_rx):
    path = make_deck(tmp_path, [
        "Asha Demo", "ASHA DEMO", "Demo Accounting Services", "Accountant",
        "Asha Demo - Demo Accounting Services", "Sample Holder 2", "Sample Company", "Sample Category",
        "Demo Chapter", "President", "12", "member01@demo.invalid", "Asha Demo: member01@demo.invalid",
    ])
    findings, unlisted, _, stats = run_scan(path, roster_rx, ["President"])
    assert kinds(findings) == [] and kinds(findings, "WARN") == [], [f.line() for f in findings]
    assert unlisted == {} and stats["slides"] == 1


def test_a_name_outside_the_roster_fails_even_inside_a_line_of_roster_names(tmp_path, roster_rx):
    path = make_deck(tmp_path, ["Rohit Sharma", "Asha Demo and Rohit Sharma", "Demonstration"])
    findings, unlisted, _, _ = run_scan(path, roster_rx)
    assert kinds(findings) == ["UNLISTED_TEXT"] * 3
    assert set(unlisted) == {"Rohit Sharma", "Asha Demo and Rohit Sharma", "Demonstration"}
    assert unlisted["Asha Demo and Rohit Sharma"]["remainder"] == "and Rohit Sharma"


@pytest.mark.parametrize("text,expected", [
    ("Asha Demo", "ROSTER"), ("ASHA DEMO", "ROSTER"), ("asha demo", "ROSTER"),
    ("Asha Demo - Demo Accounting Services", "ROSTER"), ("Sample Holder 3", "ROSTER"),
    ("Sample Holder 10", "UNLISTED"), ("Rohit Sharma", "UNLISTED"), ("Demonstration", "UNLISTED"),
    ("12", "NO_LETTERS"), ("", "NO_LETTERS"), ("- 3 -", "NO_LETTERS"), ("Asha", "ROSTER"),
])
def test_classify_roster_and_unlisted_examples(roster_rx, text, expected):
    assert scan.classify(text, roster_rx, scan.StaticRules())[0] == expected


def test_allow_unlisted_downgrades_only_unlisted_text(tmp_path, roster_rx):
    path = make_deck(tmp_path, ["Rohit Sharma", "write to someone@example.com"])
    findings, _, _, _ = run_scan(path, roster_rx, allow_unlisted=True)
    assert kinds(findings, "WARN") == ["UNLISTED_TEXT", "UNLISTED_TEXT"]
    assert kinds(findings) == ["EMAIL"]


@pytest.mark.parametrize("text", [
    "write to someone@example.com", "SOMEONE@Example.COM", "a.b+c@sub.example.co.in", "x@demo.invalid.example.com",
])
def test_an_email_outside_the_allowed_host_is_found(text):
    assert [f.kind for f in scan.hard_pattern_findings(text, "x", {"demo.invalid"})].count("EMAIL") == 1


def test_a_demo_invalid_address_is_allowed_and_is_not_also_reported_as_a_url():
    assert scan.hard_pattern_findings("member01@demo.invalid and https://demo.invalid/x and demo.invalid", "x", {"demo.invalid"}) == []


@pytest.mark.parametrize("text", [
    "+91 98765 43210", "98765-43210", "9876543210", "(079) 2658 1234", "098 7654 3210", "+1 (415) 555-0132",
    "98 76 54 32 10", "2658 1234", "call 98765 43210 now",
])
def test_phone_like_numbers_are_found(text):
    assert scan.find_phones(text), text


@pytest.mark.parametrize("text", [
    "3 - February - 2001", "2001-02-03", "03-02-2001", "FY 2001-2002", "2001 2002", "Sample Holder 3", "24 Members",
    "10:30", "Slide 12 of 130", "5,00,000", "1,234", "Version 1.2.3", "Week 12",
])
def test_dates_counts_and_amounts_are_not_phone_numbers(text):
    assert scan.find_phones(text) == [], text


@pytest.mark.parametrize("text", [
    "see https://example.com/page", "www.example.org", "visit example.com", "bni.in", "http://192.168.0.1/x",
    "HTTPS://EXAMPLE.COM",
])
def test_web_addresses_outside_the_allowed_host_are_found(text):
    assert [f.kind for f in scan.hard_pattern_findings(text, "x", {"demo.invalid"})] == ["URL"], text


@pytest.mark.parametrize("text", ["Mr. Demo", "e.g. this", "U.S. teams", "Demo.Textiles", "Asha Demo"])
def test_plain_text_with_dots_is_not_a_web_address(text):
    assert scan.hard_pattern_findings(text, "x", {"demo.invalid"}) == [], text


def test_an_external_hyperlink_fails_with_its_target(tmp_path, roster_rx):
    path = make_deck(tmp_path, ["Asha Demo"], link="https://example.com/profile")
    findings, _, _, _ = run_scan(path, roster_rx)
    links = [f for f in findings if f.kind == "EXTERNAL_LINK"]
    assert len(links) == 1 and links[0].detail == "https://example.com/profile"


def test_alt_text_and_notes_are_scanned_like_slide_text(tmp_path, roster_rx):
    path = make_deck(tmp_path, ["Asha Demo"], descr="photo of Rohit Sharma", notes="call 98765 43210")
    findings, unlisted, _, _ = run_scan(path, roster_rx)
    assert "photo of Rohit Sharma" in unlisted
    phone = [f for f in findings if f.kind == "PHONE"]
    assert len(phone) == 1 and phone[0].where.startswith("ppt/notesSlides/")


def test_document_properties_must_be_generic(tmp_path, roster_rx):
    default_author = make_deck(tmp_path, ["Asha Demo"], author="Steve Canny", name="a.pptx")
    findings, _, _, _ = run_scan(default_author, roster_rx)
    assert [f.detail for f in findings if f.kind == "CORE_PROPERTY"] == ["creator = 'Steve Canny'", "lastModifiedBy = 'Steve Canny'"]
    titled = make_deck(tmp_path, ["Asha Demo"], title="Plan Of A Real Chapter", name="b.pptx")
    assert kinds(run_scan(titled, roster_rx)[0]) == ["CORE_PROPERTY"]
    generic = make_deck(tmp_path, ["Asha Demo"], name="c.pptx")
    assert kinds(run_scan(generic, roster_rx)[0]) == []
    company = make_deck(tmp_path, ["Asha Demo"], name="d.pptx", add={"docProps/app.xml": (
        b'<?xml version="1.0"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
        b"<Company>Real Chapter Ltd</Company></Properties>")}, drop=DROP_BY_DEFAULT + ("docProps/app.xml",))
    assert [f.kind for f in run_scan(company, roster_rx)[0] if f.level == "FAIL"] == ["APP_PROPERTY"]


def test_media_fails_until_its_hash_is_accepted_explicitly(tmp_path, roster_rx):
    png = tiny_png()
    digest = hashlib.sha256(png).hexdigest()
    path = make_deck(tmp_path, ["Asha Demo"], picture=png)
    # python-pptx names the alt text of a picture "image.png"; it is reviewed template text here
    findings, _, _, _ = run_scan(path, roster_rx, ["image.png"])
    media = [f for f in findings if f.kind == "MEDIA"]
    assert len(media) == 1 and digest in media[0].detail and "not a known mark" in media[0].detail
    assert kinds(run_scan(path, roster_rx, ["image.png"], accept_media=[digest.upper()])[0]) == []
    assert kinds(run_scan(path, roster_rx, ["image.png"], accept_media=["0" * 64])[0]) == ["MEDIA"]


def test_the_package_thumbnail_and_printer_settings_are_media_too(tmp_path, roster_rx):
    path = make_deck(tmp_path, ["Asha Demo"], drop=())
    media = sorted(f.where for f in run_scan(path, roster_rx)[0] if f.kind == "MEDIA")
    assert media == ["docProps/thumbnail.jpeg", "ppt/printerSettings/printerSettings1.bin"]


def test_known_media_hashes_are_the_real_asset_files():
    expected = {}
    for name in ("bni_logo.png", "lt19_logo.png", "theme_background.jpeg"):
        expected[hashlib.sha256((ASSETS / name).read_bytes()).hexdigest()] = name
    with zipfile.ZipFile(ASSETS / "kronos_theme.pptx") as theme:
        for name in ("ppt/media/image1.png", "ppt/media/image2.png", "ppt/media/image3.jpg", "docProps/thumbnail.jpeg"):
            expected[hashlib.sha256(theme.read(name)).hexdigest()] = name
    # theme_background.jpeg is the same picture as the theme's third media file
    assert set(scan.KNOWN_MEDIA) == set(expected)
    assert len(scan.KNOWN_MEDIA) == 6 and len(expected) == 6


def test_a_deck_built_on_the_kronos_base_theme_shows_the_real_chapter_marks(tmp_path, roster_rx):
    prs = Presentation(ASSETS / "kronos_theme.pptx")
    prs.slides.add_slide(prs.slide_layouts[11])
    buffer = io.BytesIO()
    prs.save(buffer)
    path = tmp_path / "themed.pptx"
    path.write_bytes(buffer.getvalue())
    findings, _, _, _ = run_scan(path, roster_rx)
    details = " | ".join(f.detail for f in findings if f.kind == "MEDIA")
    assert "LT19 footer mark" in details and "BNI Kronos header wordmark" in details and "package thumbnail" in details
    accept = list(scan.KNOWN_MEDIA)
    assert [f.kind for f in run_scan(path, roster_rx, accept_media=accept)[0] if f.kind == "MEDIA"] == []


def test_comment_and_custom_xml_parts_fail(tmp_path, roster_rx):
    path = make_deck(tmp_path, ["Asha Demo"], add={
        "ppt/comments/comment1.xml": b"<cmLst/>", "ppt/commentAuthors.xml": b"<cmAuthorLst/>",
        "customXml/item1.xml": b"<x/>", "docProps/custom.xml": b"<Properties/>",
    })
    assert kinds(run_scan(path, roster_rx)[0]) == ["COMMENTS", "COMMENTS", "CUSTOM_XML", "CUSTOM_XML"]


def test_layout_and_master_text_is_listed_not_judged_but_a_phone_number_there_fails(tmp_path, roster_rx):
    path = make_deck(tmp_path, ["Asha Demo"], replace={"ppt/slideMasters/slideMaster1.xml": [
        (b"Click to edit Master title style", b"Call 98765 43210")]})
    findings, unlisted, template, _ = run_scan(path, roster_rx)
    assert unlisted == {}
    assert "Call 98765 43210" in template and "Click to edit Master text styles" in template
    assert [(f.kind, f.where) for f in findings if f.level == "FAIL"] == [("PHONE", "ppt/slideMasters/slideMaster1.xml")]


def test_a_hidden_slide_is_a_warning(tmp_path, roster_rx):
    path = make_deck(tmp_path, ["Asha Demo"], replace={"ppt/slides/slide1.xml": [(b"<p:sld ", b'<p:sld show="0" ')]})
    findings, _, _, _ = run_scan(path, roster_rx)
    assert kinds(findings) == [] and kinds(findings, "WARN") == ["HIDDEN_SLIDE"]


def test_reviewed_template_text_rules_are_exact_ignoring_case_or_a_full_match(tmp_path, roster_rx):
    rules = scan.StaticRules(["# a comment", "", "  Welcome To  ", r"re:\d{1,2} - [A-Za-z]+ - \d{4}"])
    assert rules.matches("welcome to") and rules.matches("3 - February - 2001")
    assert not rules.matches("Welcome") and not rules.matches("on 3 - February - 2001") and not rules.matches("")
    path = make_deck(tmp_path, ["WELCOME TO", "3 - February - 2001", "Asha Demo"])
    findings, _, _, _ = run_scan(path, roster_rx, ["Welcome To", r"re:\d{1,2} - [A-Za-z]+ - \d{4}"])
    assert kinds(findings) == []


def test_the_roster_file_must_be_a_non_empty_list_of_strings(tmp_path):
    for bad in ('{"allowed": []}', '{"allowed": "x"}', '{"names": ["x"]}', '["x"]', '{"allowed": ["x", 3]}', '{"allowed": [""]}'):
        path = tmp_path / "bad.json"
        path.write_text(bad, encoding="utf-8")
        with pytest.raises(ValueError):
            scan.load_roster(path)
    data = scan.json.loads(ROSTER.read_text(encoding="utf-8"))
    assert data["version"] == 1 and len(data["allowed"]) == 133 and "Demo Chapter" in data["allowed"]


def test_command_line_exit_codes(tmp_path):
    good = make_deck(tmp_path, ["Asha Demo", "Sample Holder 1"], name="good.pptx")
    bad = make_deck(tmp_path, ["Rohit Sharma"], name="bad.pptx")
    broken = tmp_path / "broken.pptx"
    broken.write_bytes(b"not a zip file")
    base = [sys.executable, "-I", str(SCANNER)]

    def code(*args):
        return subprocess.run([*base, *args], capture_output=True, text=True, encoding="utf-8")

    passed = code(str(good), "--roster", str(ROSTER))
    assert passed.returncode == 0 and passed.stdout.strip().endswith("-> PASS"), passed.stdout
    failed = code(str(bad), "--roster", str(ROSTER))
    assert failed.returncode == 1 and "FAIL UNLISTED_TEXT" in failed.stdout and failed.stdout.strip().endswith("-> FAIL")
    assert code(str(bad), "--roster", str(ROSTER), "--allow-unlisted").returncode == 0
    assert code(str(broken), "--roster", str(ROSTER)).returncode == 1
    assert code(str(tmp_path / "missing.pptx"), "--roster", str(ROSTER)).returncode == 2
    assert code(str(good), "--roster", str(tmp_path / "missing.json")).returncode == 2
    assert code(str(good), "--roster", str(ROSTER), "--accept-media", "abc").returncode == 2
    assert code(str(good)).returncode == 2
    listed = code(str(good), "--roster", str(ROSTER), "--show-template-text")
    assert "INFO TEMPLATE_TEXT" in listed.stdout and listed.returncode == 0
```
Count: **66 cases** collected (`pytest --collect-only -q` prints that number); write the real number you get, it must equal it.

## 6. Commands
All in git-bash inside the worktree. Vitest 4.1.4 treats each word after `--` as a **case-insensitive substring of the test file path** (not a glob, not a test name). A word that matches nothing does not fail a command whose other words match, so always check the **file count** in the summary line, not just "0 failed". "No test files found" is a failure. `demo-chapter` selects exactly three files in the node and dom projects: `src/lib/demo/__tests__/demo-chapter-service.test.ts`, `src/app/api/admin/demo-chapter/__tests__/route.test.ts` and `src/app/admin/demo-chapter/page.test.tsx` (the database file is in the db project and is not collected by `npm run test:unit`).

### 6a. Red receipts (BEFORE you create any file of §4; create the seven test files of §5 first)
```bash
node --test tests/unit/demo-chapter-plan.test.mjs tests/unit/demo-chapter-logic.test.mjs
npm run test:unit -- demo-chapter
(cd ppt-service && python -m pytest tests/test_deck_redaction_scan.py -q)
```
Every file under test is new, so "red" means "cannot load". Expected on the unchanged code (copy all three outputs into the card):
- node:test: both files fail to load (`ERR_MODULE_NOT_FOUND`); no `DEMO-PLAN` or `DEMO-LOGIC` test runs.
- vitest: `Test Files 3 failed (3)`; each failure is an import that cannot be resolved (`../demo-chapter-service`, `../route`, `./page`). Any assertion failure, or any other file in the list, means stop and report BLOCKED.
- pytest: one collection error, `ModuleNotFoundError: No module named 'deck_redaction_scan'`.
- If Python or `python-pptx` is not installed on your machine, say so in the card for this line and for §6b: the MR pipeline job `ppt-service-pytest` runs `tests/test_deck_redaction_scan.py` on the head SHA; paste that job's line for the file instead. Don't install anything globally for it.
Don't commit the old code with the new tests. The commit has both together.

### 6b. Green (after §4)
```bash
node --test tests/unit/demo-chapter-plan.test.mjs tests/unit/demo-chapter-logic.test.mjs
npm run test:unit -- demo-chapter --reporter=verbose
(cd ppt-service && python -m pytest tests/test_deck_redaction_scan.py -q)
```
Expected: node:test `tests 21`, `pass 21`, `fail 0`. Vitest: `Test Files 3 passed (3)`, 0 failed, 0 skipped; the cases are RDEMO 14, SDEMO 12, PDEMO 6 = **32** (counted from the code in this file; record the real total, which must be 32, with every listed name in the output). pytest: **66 passed**, 0 failed. Keep `--reporter=verbose`: without it a run in an agent prints only the two total lines and the 32 case names cannot be pasted.

### 6c. Regression set (existing suites that load the modules this pack imports)
```bash
node --test tests/unit/sample-placeholders.test.mjs tests/unit/designation-core.test.mjs
npm run test:unit -- --reporter=default chapter-provisioning-contract chapter-designation-reconcile.test api/admin/role-defaults
```
Expected: 0 failed in both. Existing suites stay unchanged (don't edit them). Paste the collected-file list of the second command ("No test files found" is a failure); name any suite that skipped or was not collected, it gives no passing receipt. The MR pipeline's jobs run everything; their green result on the head SHA is the full regression proof. Keep `--reporter=default`: without it the per-file lines cannot be pasted. Expected: 3 files.

### 6d. Gate (each must exit 0)
```bash
npm run lint
npx tsc --noEmit
npm run build
```
If `tsc` complains about the types of the `.mjs` helpers imported by `demo-chapter-service.ts` (they are plain JavaScript with JSDoc types), compare with how `designation-core.mjs` is imported in `src/lib/ppt/generators/designation.ts`; don't add `any` and don't change the design. Report BLOCKED with the tsc output.

### 6e. The PostgreSQL suite (local only; CI never runs the db project)
Run in git-bash from the worktree. The container is throwaway (`--rm`), bound to your machine's loopback only:
```bash
docker run --rm -d --name d5-pg -e POSTGRES_USER=fixture -e POSTGRES_HOST_AUTH_METHOD=trust \
  -e POSTGRES_DB=bni_demo_fixture -p 127.0.0.1:55461:5432 postgres:15-alpine
until docker exec d5-pg pg_isready -U fixture -d bni_demo_fixture; do sleep 1; done
DATABASE_URL=postgresql://fixture@127.0.0.1:55461/bni_demo_fixture npx prisma db push --skip-generate
BNI_DEMO_CHAPTER_TEST_DATABASE_URL=postgresql://fixture@127.0.0.1:55461/bni_demo_fixture \
  npx vitest run --project db demo-chapter-service.pg
docker stop d5-pg
docker ps -a --filter name=d5-pg   # must list no container
```
- `prisma db push` builds the empty database from `prisma/schema.prisma` (the same way the existing database-test packs do; don't create or edit migrations). The URL points at **your machine's** loopback, never at staging or production; the test file also refuses any other address.
- Expected: `Tests  6 passed (6)`, 0 skipped. **A skipped run is not proof.** Paste the whole vitest output and the empty container list.
- Run it red as well if you like: before §4 it fails to load. If `db push` fails, or the first two cases fail for a reason that is not about this pack, that is BLOCKED with the output.

### 6f. Commit locally, then the mutation proofs
Make the one commit **now, before pushing** (message in §7). Then, for each mutation: make exactly the edit, run the command shown, check the result, then restore **only that file** with `git checkout -- <file>` and check `git status --short` prints nothing.

Node tests (run `node --test tests/unit/demo-chapter-plan.test.mjs tests/unit/demo-chapter-logic.test.mjs`; the results are the ones we got):
| # | File | Edit | Must fail |
|---|---|---|---|
| N1 | `demo-chapter-plan.mjs` | `DEMO_EMAIL_DOMAIN` becomes `"demo.example"` | `DEMO-PLAN every e-mail is lowercase and ends in @demo.invalid...` and `DEMO-PLAN the roster allow-list holds the plan strings...` (2 failed of 21) |
| N2 | `demo-chapter-plan.mjs` | delete the line `requireProfileOtp: true,` | `DEMO-PLAN the chapter input uses only create-chapter fields...` (1) |
| N3 | `demo-chapter-plan.mjs` | delete the line `allowed.add(demoMemberEmail(member.key));` | `DEMO-PLAN the roster allow-list holds the plan strings...` (1) |
| N4 | `demo-chapter-logic.mjs` | replace `if (marked.length > 1) {` by `if (false) {` | `DEMO-LOGIC the run decision...` (1) |
| N5 | `demo-chapter-logic.mjs` | in `planDesignationInserts` delete `.filter((role) => role.isActive)` | `DEMO-LOGIC holders: a role that is missing or inactive is skipped and named...` (1) |
| N6 | `demo-chapter-logic.mjs` | replace `desired: [...retained, ...creates]` by `desired: [...creates]` | `DEMO-LOGIC holders: 23 new rows...`, `holders: a hand-edited row...`, `repeatable: a later run restores only what is missing...`, `repeatable: three runs in a row...` (4) |
| N7 | `demo-chapter-logic.mjs` | replace `if (extraMembers > 0) reasons.push` by `if (false) reasons.push` | `DEMO-LOGIC clean for sales only when nothing else is in the chapter` (1) |
| N8 | `demo-chapter-logic.mjs` | in `planMemberInserts` delete `.toLowerCase()` from the first line (the `existing` set) | `DEMO-LOGIC members: all 24 for an empty chapter...` (1) |

Service and route tests (run `npm run test:unit -- demo-chapter`). We could not run vitest against this base: these were derived by running the same test code and the same source through a small stand-in for vitest in our scratch tree (26 of 26 cases passed unmutated; each mutation below failed exactly the named cases there). **Paste the real failing names and the summary line for each**; if one fails nothing, that test is weaker than this pack says: stop and report BLOCKED with the output.
| # | File | Edit | Must fail |
|---|---|---|---|
| S1 | `demo-chapter-service.ts` | delete the line `if (decision.kind === "REFUSE") throw new DemoChapterError(decision.message, decision.status, decision.code);` (the first one, with two spaces of indent) | the 3 `SDEMO refuses %s and writes nothing` cases |
| S2 | `demo-chapter-service.ts` | delete `, skipDuplicates: true` | `SDEMO creates the chapter with the fixed request id...` |
| S3 | `demo-chapter-service.ts` | replace `if (decision.kind === "USE") {` by `if (false) {` | `SDEMO a second run finds the chapter, creates nothing and writes nothing` |
| S4 | `demo-chapter-service.ts` | replace `desired: designationPlan.desired,` by `desired: designationPlan.creates,` | `SDEMO a run that finds part of the plan adds only the rest...` |
| S5 | `demo-chapter-service.ts` | delete the line `if (again.kind === "REFUSE") throw new DemoChapterError(again.message, again.status, again.code);` | `SDEMO stops before filling anything when a second demo chapter shows up during creation` |
| S6 | `demo-chapter-service.ts` | in `asDemoError` replace `error instanceof RoleDefaultError && error.status === 503` by `false` | `SDEMO missing role defaults answer 503...` |
| S7 | `demo-chapter-service.ts` | in `isDemoChapterEnabled` replace `env.DEMO_CHAPTER_ENABLED === "true"` by `Boolean(env.DEMO_CHAPTER_ENABLED)` | `SDEMO the server switch is on only for the exact text true` |
| S8 | `route.ts` | replace `if (running) {` by `if (false) {` | `RDEMO a second run while one is in progress is refused...` |
| S9 | `route.ts` | delete the line `if (!isDemoChapterEnabled()) return NextResponse.json({ error: NOT_ENABLED }, { status: 403 });` | the 6 `RDEMO is off unless the variable is exactly true` cases |

Deck scan tests (run `(cd ppt-service && python -m pytest tests/test_deck_redaction_scan.py -q)`; real results, Python 3.14 on our side):
| # | File | Edit | Must fail |
|---|---|---|---|
| P1 | `deck_redaction_scan.py` | in `GENERIC_CORE_VALUES` add `"steve canny", ` before `"", ` | `test_document_properties_must_be_generic` |
| P2 | `deck_redaction_scan.py` | replace `if digest not in accepted:` by `if False:` | `test_a_deck_built_on_the_kronos_base_theme_shows_the_real_chapter_marks`, `test_media_fails_until_its_hash_is_accepted_explicitly`, `test_the_package_thumbnail_and_printer_settings_are_media_too` |
| P3 | `deck_redaction_scan.py` | in `classify` replace `if "\x00" in stripped and not residue:` by `if "\x00" in stripped:` | `test_a_name_outside_the_roster_fails_even_inside_a_line_of_roster_names` |
| P4 | `deck_redaction_scan.py` | replace `alt_units = [] if is_template else list(alt_text_units(root))` by `alt_units = []` | `test_alt_text_and_notes_are_scanned_like_slide_text` |
| P5 | `deck_redaction_scan.py` | make the body of `host_allowed` `return True` | `test_allow_unlisted_downgrades_only_unlisted_text`, `test_an_email_outside_the_allowed_host_is_found`, `test_web_addresses_outside_the_allowed_host_are_found` |
| P6 | `deck_redaction_scan.py` | replace `if relationship.attrib.get("TargetMode") == "External":` by `if False:` | `test_an_external_hyperlink_fails_with_its_target` |
| P7 | `deck_redaction_scan.py` | replace `if lower.startswith("ppt/comments/")` by `if False and lower.startswith("ppt/comments/")` | `test_comment_and_custom_xml_parts_fail` |
| P8 | `deck_redaction_scan.py` | delete the two lines `if DATE_LIKE_RX.fullmatch(raw):` and `continue` in `find_phones` | `test_dates_counts_and_amounts_are_not_phone_numbers` and `test_web_addresses_outside_the_allowed_host_are_found` (5 cases) |
| P9 | `deck_redaction_scan.py` | in `load_roster` delete `(?<!\w)` and `(?!\w)` from the pattern | `test_classify_roster_and_unlisted_examples` |

## 7. Commit, push, MR
- One commit: `feat(demo): repeatable demo chapter and deck redaction scan for sales decks` (add the trailer lines your tooling normally adds).
- `git push gitlab feat/demo-chapter-sales-deck`
- Open an MR to `next` with the same title. Description: the acceptance card (§8), then the merge-rules checklist (§8b), then this "Notes for reviewers" block, copied as is:
  ```
  Notes for reviewers
  - All 15 files are new; no existing file, permission, schema or dependency changes. The route reuses the existing
    Super Admin platform actions chapters.read and chapters.create.
  - Nothing is created unless DEMO_CHAPTER_ENABLED is exactly "true" on the server (staging only, set by a person).
  - A re-run finds the chapter by its settings marker, adds only what is missing and removes or updates nothing. The
    chapter creation receipt is per administrator, so the fixed request id alone would not stop a second Super Admin
    from creating a second chapter; the marker lookup does.
  - Without active role defaults creation answers 503 and writes nothing (it rolls back); D1 is what creates the first
    version, this MR relies only on that existing behaviour.
  - Redaction is three layers (plan data, a database isolation test with a decoy chapter, and the deck scan on the final
    file). At the base every deck of every chapter carries the Kronos and LT19 marks from kronos_theme.pptx; the scan
    reports them and this MR does not change the renderer.
  - The service and route tests were checked by the writers through a stand-in for vitest and by mutation; the database
    test was not run by the writers.
  ```
- With glab, if you use it: `glab mr create --source-branch feat/demo-chapter-sales-deck --target-branch next --title "<the commit title>" --draft`, then `glab mr update <MR id> --ready --label status::ready-to-merge` once every card line 1-10 is complete.

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA**;
2. the acceptance card (§8), lines 1-10, is in the MR description with every line filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR **after** lines 1-10 are complete (card line 11 belongs to the review job after the merge);
4. the merge-rules checklist (§8b) is in the MR description with your lines ticked.

You don't need to ask anyone for a review or an approval. Our review job picks the MR up, reviews your exact head SHA and, if it passes our merge gate, merges it into `next` in the next window. If we need changes, we post them as MR comments tied to a card line; fix them and push. A new push means we review the new head again. **Do not merge, do not set auto-merge, do not rebase after review starts.** If `next` moves before review starts, remove the label, redo the §2 checks, rebase onto `gitlab/next`, repeat every receipt and gate, and push; after review starts, write `BLOCKED: target advanced` on the MR and wait for our instructions.

## 8. Acceptance card (copy into the MR description and fill in every line)
```
PACK D5 (demo chapter and sample deck for sales) acceptance card
Branched from (gitlab/next SHA): ________
Head SHA: ________   Pipeline: #____ success on this head: yes/no
[ ] 1. Base check (pack §2): paste the whole output: FLOOR-OK, the five D4-PRESENT lines, the D4 merge SHA and D4-MERGED, the empty git diff --stat then ANCHORS-OK, and the five numbers (2, 2, 4, at least 2, 9)
[ ] 2. `git diff --stat gitlab/next...HEAD` pasted: exactly the 15 files of pack §3, all new (0 edited, 0 deleted)
[ ] 3. Red receipts (pack §6a): the three outputs on the old code; they match the pack (load errors only)
[ ] 4. Green (pack §6b): node:test `tests 21 / pass 21 / fail 0`; vitest `Test Files 3 passed (3)`, 0 failed, 0 skipped, the 32 case names listed (RDEMO 14, SDEMO 12, PDEMO 6); pytest all passed with its real count (or the CI job line, as §6a allows)
[ ] 5. Regression (pack §6c): both commands 0 failed; the collected-file list of the second; any suite that did not run is named
[ ] 6. lint, tsc, build: exit 0 for each (paste the last line of each and its exit code)
[ ] 7. Local PostgreSQL (pack §6e): the whole vitest output with `Tests 6 passed (6)` and 0 skipped, and the empty `docker ps -a --filter name=d5-pg` listing
[ ] 8. Mutation proofs N1-N8, S1-S9, P1-P9 (pack §6f): failing test names, summary lines, and the empty `git status --short` after each restore
[ ] 9. `git diff --stat gitlab/next...HEAD -- package.json package-lock.json ppt-service/requirements.txt prisma` prints nothing; `git diff --name-only gitlab/next...HEAD` shows no file outside pack §3
[ ] 10. The "Notes for reviewers" block (pack §7) is in this description
[ ] 11. (we do this) independent review on the head SHA; merge into next in the next window; the human steps H0-H7 below, only after we allow it
```
Complete card lines 1-10 before adding `status::ready-to-merge`. Review agents independently review the exact head, perform the merge gate, merge using a merge commit, and record deployment and human-check results separately. Khushi never merges.

### 8b. Merge-rules checklist (copy it under the card)
Our review agents (not Sasha) review and merge through these gates; the lines marked "(us)" are ours, not yours.
```
[ ] Pipeline green on head <sha>
[ ] (us) Review by another agent posted: <link>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-10 above
[ ] status::ready-to-merge label
[ ] Branch up to date with next (`git merge-base --is-ancestor gitlab/next HEAD` -> exit 0)
[ ] (us) Gate decision to merge <sha>
[ ] (us) Merged head SHA: ________; staging health shows that SHA before another merge.
```

## 9. What "done" means
All of these are true:
- the MR is open from `feat/demo-chapter-sales-deck` to `next`;
- its pipeline is green on the head SHA;
- card lines 1-10 are filled with pasted evidence and the checklist lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- no file outside §3 is changed and every file of §3 is new.
Anything less is **not done** and not ready to merge; the review job marks it CHANGES NEEDED.

The owner's definition of done for the feature is: a **repeatable** demo chapter and a **redacted** sales deck built on D4's placeholder deck, with no real member or roster data from any real chapter. Your MR delivers the repeatable creation, its proofs, and the tool that checks the redaction. The sales deck itself is made on staging by the review team after the merge (human steps below), because that needs staging; whether it passes the scan depends on the owner's decision on the Kronos marks (Plan gaps 2 and 3).

# Human steps (for the review team, not for Khushi)
These need staging, a Super Admin login and PowerPoint or a review machine with Python. **Only after we allow it.** Khushi does none of them and the MR does not wait on her for them. Whoever does a step writes the result (pass or fail, with the screenshot or the pasted output) on the MR. Never use Kronos as the source of anything here, and never use the untracked real Kronos deck in `artifacts/` as a sample or as a scan baseline. Screen labels below come from code only: **NOT VERIFIED on screen** until someone looks.
- **H0 (staging owner, after the merge): switch it on for staging only.** Set the server variable `DEMO_CHAPTER_ENABLED` to the exact text `true` for the staging app server, the way other staging variables are set (NOT VERIFIED which environment file or deploy step carries it), and restart as that process requires. Do **not** set it on production. Pass: on staging `/admin/demo-chapter` shows the page, not "Not Enabled". Also confirm that staging has an active role-defaults version (Global Settings, "Role defaults for future chapters" shows a "Version N" badge); without it H1 must end with the 503 message and a changed-nothing result, which is also a pass for that case.
- **H1 (a reviewer with a Super Admin login, staging): create the demo chapter.**
  1. Open `https://staging.letsdoitsmartly.com/admin/demo-chapter`. Note what the page says before anything (screenshot). It must show "Not Created Yet".
  2. Click "Create Or Refresh Demo Chapter". Wait for the toast "Demo Chapter Created".
  3. Pass: the page shows "24 Of 24 Demo Members", "23 Of 23 Role Holders" (fewer holders only if it names missing roles, which then is a note, not a fail), the badge "Clean For Sales", no reasons. Paste a screenshot. Note: chapter creation also writes a pending notification for the acting Super Admin; whether an e-mail is sent depends on a worker that is NOT VERIFIED on staging. Tell the acting Super Admin to expect one at most.
- **H2 (same reviewer): repeat it, and look at the data.**
  1. Click the button again. Pass: toast "Demo Chapter Checked And Completed", the same counts, still "Clean For Sales". Open the chapter selector in the left menu: there is exactly one "Demo Chapter". Paste a screenshot of the list.
  2. Switch to "Demo Chapter". Open "Members": exactly 24 rows, every e-mail ends in `@demo.invalid`, no photo, no phone. Open "Assignments": the holders are the demo members. Paste screenshots. Anything real here is a fail and stops the sales use.
  3. Optional, and only on a scratch run: a second Super Admin presses the button; Pass: still one chapter.
- **H3 (same reviewer): make the sales deck.** Open the Slide Manager of "Demo Chapter" and click "Sample Deck (Placeholder Names)" (D4). Wait for "Download Deck (ZIP)". The file name starts with `Sample_`. Download it and unzip it. Open the deck in PowerPoint: role slides with a demo holder show that holder; the other role slides show "Sample Holder N" with the grey "No Photo" box. Record the slide count and attach the slide sorter. Also record how it looks (the base look is described in Plan gap 2).
- **H4 (a reviewer on a review machine with Python, from the repository after the merge): scan it.** Run round 1 and round 2 of `docs/runbooks/demo-chapter-sales-deck.md` on the downloaded deck and paste both outputs. Expected at the floor, from our own run of the renderer: `FAIL MEDIA` for the LT19 footer mark, the "BNI Kronos" header wordmark, the BNI logo, the sunburst background and the package thumbnail (each with its SHA-256), and `UNLISTED_TEXT` lines for plain template wording ("No Photo", "WELCOME TO", a date, a role title). The text lines are reviewed one by one and written to the reviewed file; the pictures need H5. Pass for the file: round 2 exits 0 with only explicitly accepted pictures, each named on the MR.
- **H5 (the owner decides): the Kronos marks.** At the floor every deck carries the "BNI Kronos" header and the LT19 footer (Plan gap 2). The owner chooses, once: (a) accept them for sales (then H4 round 2 passes with `--accept-media` for those hashes, written on the MR), or (b) require a neutral base (a renderer or theme change: a separate pack; D2's starter layouts may already change it, so re-run H3 and H4 after D2 is on staging). The BNI logo and the sunburst background are a separate, smaller decision. Until the owner decides, the deck is **not** approved for sending.
- **H6 (the review job, after H4 passes): keep the evidence.** The approved deck (with its SHA-256; the deck that is sent is that exact file), the reviewed text file, the scan output and the decision of H5 are saved together under the sales folder the owner names; the demo chapter status screenshot is added. If the plan, the renderer or the theme changes, the deck is made and scanned again.
- **H7 (the review job): D6 note.** Tell the D6 writer that D5 is merged, with the merge SHA, and that the demo chapter is the natural scratch target for D6's staging proof (instead of reserving a real chapter).

## If you get stuck
- **A line number or a hunk does not match:** search for the quoted code text instead and carry on. The code text is the source of truth, not the line number.
- **Base moved (the §2 check does not print every expected line, or `git diff --stat` prints anything, or a number differs):** don't adapt the code. Return `BLOCKED: pack D5 - base moved` in your task handoff with the printed output. No MR, no empty commit. We update the pack.
- **A test in the selected set fails with the pack's code in place, or a count differs:** don't edit the test, the code or the counts to make it pass. Put `BLOCKED` at the top of the MR description (open it as a draft) with the exact failing test name, its full output and what you tried, and keep diagnosing. BLOCKED is not done and never merges; don't add `status::ready-to-merge`.
- **A vitest file in §5c to §5f fails to load or fails for a reason that looks like the test's own setup, or the database suite fails inside `chapter-provisioning.ts`, `role-default-versions.ts` or the reconciler:** same as above: BLOCKED with the output. We could not run vitest or the database suite against this base; the node:test files, the Python tests and the logic of the service and route tests we did run.
- **`tsc` complains about the types of the `.mjs` helpers or of the Prisma calls in `demo-chapter-service.ts`:** BLOCKED with the output; don't add `any` and don't change the design. We could not run `tsc` here.
- **A mutation proof does not produce the failures listed:** BLOCKED with the output.
- **`lint` or `build` fails:** paste the full output as BLOCKED.
- **A test outside the new files fails in the MR pipeline:** paste the job output in the MR as BLOCKED; don't edit that test.
- **The allow-list file differs from the plan (the plan test names it):** regenerate it with the command in §4g and say so in the card; never hand-edit it.
- Don't change the design (the plan content, the marker, the refusal rules, the server variable, the texts, the three layers of redaction) to make a test pass.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Checked read-only against local `0e8fca44`, which equals the floor `1b3256ce` except seven bni-fetch and worker files (none is used here); `ppt-service` is identical. Cites in `PACK-D3-D6-FACTS.md` were for `b50071e3`; every cite used here was re-read at `0e8fca44`. D4's pack was still under review when this was written: this pack builds on its public seam only (listed in §2), and the base check proves the seam is present after D4 merges.

1. **Create by app code behind a Super Admin route, not by a script.** The plan item says "repeatable demo chapter script"; the standing rule is that Khushi never runs scripts or SQL against staging. Chosen: an authorised route and a page (the same service as `POST /api/chapters`), proven locally with unit tests and a throwaway database, and a server variable that keeps it off everywhere except where a person switches it on. Rejected: the facts file's `scripts/demo/create-demo-chapter.ts` with the database target guard (a script on the VM is a human-run script with a connection string; the route needs none and leaves an audit trail through the creation receipt and the role-assignment events). The route reuses `chapters.read` and `chapters.create` (Super Admin only) instead of adding a platform action, so `chapter-action.ts` (which D6 edits) is untouched. The variable is read per request; which file carries it on staging is NOT VERIFIED (`docker-compose.prod.yml` gives the app container an `env_file`, so a line in that file should reach it).
2. **Correction of the facts file: every deck carries Kronos chrome at the floor.** `PACK-D3-D6-FACTS.md` D5.3 item 8 says non-Kronos chapters use the blank theme. At the floor `ppt-service/theme.py` `resolve_theme_path()` returns `kronos_theme.pptx` for every chapter (its docstring says so), `blank_theme.pptx` carries the same pictures, and every template builds on layout 11. We ran the renderer (`build_full_presentation` with a chapter id that is not the Kronos id) and listed the package: media `image1.png` (LT19 footer mark, SHA-256 `741afddeb324...`), `image2.png` (the "#growbeyond" and "BNI Kronos" header wordmark, `d825decc5bfe...`), `image3.jpg` (sunburst background, `9784c12fb839...`), `image4.png` (the BNI logo drawn by the welcome slide, `726fae3b0850...`), `docProps/thumbnail.jpeg` (a picture of the Kronos header, `fb6d26f6f9b8...`); core properties creator and last editor "Administrator" (the theme author's machine account, accepted as generic). The scanner names them. This pack does not change the renderer (a Python change with its own tests, and D2's starter layouts may already replace the chrome). Whether the chrome stays is the owner's decision (human step H5).
3. **What "redacted" means, and its limits.** Layer 1 (data in), layer 2 (isolation) and layer 3 (the file) are independent so that one failing is caught by another. Not proven by any layer: what a picture shows beyond its SHA-256; platform-level numbers on stats slides (central stats are not chapter data; they show up as text the reviewer reads); role names (they come from the defaults version and are policy, not people). The scan's allow-list is **exact strings from the plan plus D4's placeholders**; everything else in slide, notes, chart and alt text must be in a reviewed list, so "template wording" is accepted only because a person read it (round 1 and round 2 in the runbook). Alternatives rejected: a deny-list of real names (it would put real names in the repository); a baseline deck of an empty chapter (needs a renderer run on every change). Also not covered: XML parts the scan has no rule for (hostile decks with a real name in a shape name, a presentation section name, a SmartArt drawing, a tag part, `core.xml` `contentStatus`, `app.xml` `Template` and `revisionInfo.xml` all exit 0); the renderer writes none of them (checked on a rendered welcome slide), so the control is that the scanned file is the file that is sent.
4. **Scan design choices.** Standard library only (so it runs anywhere with `python -I`); it reads the zip and XML, not python-pptx; layout and master text is listed (INFO) and only checked for e-mail, phone and web addresses, because the base theme's placeholder prompts would drown the report; alt text is scanned (the renderer writes the picture's file name there, for example `bni_logo.png`); a hidden slide is a warning; a binary part of any kind (picture, video, font, thumbnail, printer settings) fails until its full SHA-256 is accepted on the command line, so acceptance is always a recorded decision. "Administrator" and "PowerPoint Presentation" are accepted as generic document properties; the library's default editor "Steve Canny" is not (a test pins it). The table of known marks is pinned to the real files by a test, so a changed asset fails the test instead of silently losing its label. The tool lives under `ppt-service/` so that CI's `ppt-service-pytest` job (which runs when `ppt-service/**` changes) runs its tests; it ends up in the renderer image, which is harmless (no secrets, not imported by the service).
5. **Repeatable: the marker, not the request id.** The facts file says a deterministic `creationRequestId` makes a re-run a replay. True only per administrator: the receipt scope is `(ADMIN_USER, user id, request id)` (`chapter-provisioning-contract.ts`). A second Super Admin would create a second chapter, and a changed plan input would give a 409 for the same id. So the run looks the chapter up first by `settings.demoChapter.key`. The fixed id still makes a double click by the same administrator a replay (and the provisioning advisory lock serialises it). Two different Super Admins pressing at the same moment can each create a chapter; prevention is only per server process (the route refuses a second run while one runs), and after creation the service re-reads and stops with `DUPLICATE_DEMO` before filling either. Fully preventing it would need a schema change or a database lock around the creation transaction, which is not worth it for two people. If a settings save ever replaced the JSON and dropped the marker, the address check (`SLUG_TAKEN`) still refuses to create a second chapter.
6. **Add-only, no reset.** A run never updates, removes or replaces a row, so a hand edit survives and "Clean For Sales" is the only alarm. A holder counts as present when any row links that member to that role, whatever its title or order. There is deliberately no reset or cleanup control (project rule: don't propose manual cleanup controls unprompted); starting over means the review team removes the chapter in a separate task.
7. **503 behaviour and dependencies.** With no active role-defaults version, `copyActiveRoleDefaults` throws a `RoleDefaultError` with status 503 inside the creation transaction, which rolls back (chapter, receipt, outbox row). The service maps it to `NO_ROLE_DEFAULTS` (503) with a Title Case message and writes nothing; a database test proves it (before any version exists). This pack relies on that existing behaviour and on `bootstrapCanonicalRoleDefaults` for its own database test (the same call the existing provisioning test makes); it does not create the first version (D1 does) and does not wait for D1 or D2 to merge. If D1 or D2 change `role-default-versions.ts` or `chapter-provisioning.ts`, those files are checked only by symbol (they are in the second tier of §2), so a behaviour change shows as a failing service or database test, which is BLOCKED.
8. **Side effects of creation.** Provisioning writes a pending `CHAPTER_PROVISIONED_SETUP` outbox row for the acting Super Admin; a processor exists, so one e-mail to that administrator is possible. No module subscription is created (the Super Admin is exempt from the module check, so only a Super Admin can open the demo chapter's PPT pages; that is intended). No BNI credential or schedule is created, and the worker's reconcile loop only looks at chapters with credentials, so the demo chapter is untouched by BNI automation (code read; not run). `profilePreservationRequired` stays false.
9. **The plan content.** 24 members (first names unique, last name "Demo", companies that start with "Demo", unique generic categories, e-mails `memberNN@demo.invalid`); 23 holders over 14 roles chosen from slugs that are in both the frozen Kronos role source (67 roles) and the static default catalog on `next` (34 roles). Ten of the 14 are also in the 27-role static list of `main` (the owner's Q6 list); `title-sponsor`, `gold-sponsor`, `chapter-partners` and `visitor-gifting-partners` are not, so if the owner later publishes a 27-role version those four holders are skipped and named on the page, which is not an error (D4 fills those slides with placeholders). In the frozen source 10 of the 14 have a slide link and 4 do not (`vice-president`, `education-coordinator`, `visitor-host`, `silver-sponsor-1`; computed from the role mapping fixture); those four still appear on the Assignments page. A role missing from the live version is skipped and named on the page, not an error. Names are plausible first names plus "Demo" so the sample reads like a roster but can never be taken for a person; the proof of "nothing real" is provenance (everything comes from the plan or D4), not unlikelihood. `joinDate` is the day of the run (passed in), so no date is stored in the plan.
10. **What a deck from the demo chapter contains.** Only role slides are filled (D4 fills the roles the demo does not hold); roster-driven slides (weekly presenter, referrals, birthdays, champions from PALMS, stats) stay empty because the demo has no seating, no dates of birth and no activity data. No photo or logo exists, so every card shows the renderer's grey "No Photo" box. A sales deck without pictures looks sparse; a bundled silhouette needs an environment change (D4 gap 9) and is out of scope.
11. **No menu entry.** The page is opened by its address. A link on `/admin` or in Global Settings would edit files that D1 and D3a change; the review team has the address in the runbook.
12. **"Clean For Sales" definition.** Fails on: any member whose e-mail is not in the plan; any row in visitors, attendance, raw activity, monthly scores, meeting registrations, import batches, audio tracks, BNI credentials, users, user chapter access, seating rows, seating orders or member profiles; saved content on an enabled slide. Layout assets and chapter themes are shown, not judged (a starter theme from D2 may legitimately own them); a real logo would be caught by the deck scan's picture check. The list is a choice; a table not on it (for example saved decks) is not judged.
13. **The facts file's other proposals not taken.** `scripts/demo/demo-chapter-plan.mjs` became `src/lib/demo/` (the app needs it at runtime); `settings.demo = true` became `settings.demoChapter.key` (a key that cannot be confused with other settings); the database target guard is not used because nothing here is a script.
14. **Tests not run by the writer.** Run for real: the 21 node:test cases (10 plan, 11 logic), the 66 pytest cases on Python 3.14 (CI uses 3.12; no 3.13-only feature is used), and every mutation of §6f: N1-N8 and P1-P9 with the real runners, S1-S9 through the stand-in described next. Not run by the writers: `next build`; `tsc` was run on the new files after the `HOLDERS` annotation and exited 0; and the database suite (no Docker run on the writer's machine: it holds the production VM). The logic of the service and route test files and their source was run through a small stand-in for vitest (26 of 26 cases passed, and nine mutations S1-S9 each failed the named cases); the stand-in replaces the live platform guard with a copy of its Super Admin rule, so the real guard is exercised only by CI. The page test and the database suite were written from the existing tests' own harnesses and read, not run. Their counts (6 and 6) were counted from the code. The database suite's last case (real deck data builder on the demo chapter) is NOT VERIFIED to run on a schema made by `prisma db push`.
15. **Overlap.** None of the 15 files exists at the base, so there is nothing to conflict with D1, D2, D3a, D3b or D6. The second-tier files (`role-default-versions.ts`, `chapter-provisioning.ts`, `chapter-action.ts`) are the ones D1, D2 and D6 may change; the first tier is the set whose exact text or behaviour this pack depends on and that those packs should not touch.
16. **Pre-existing, not touched.** `src/app/demo/` is the existing public demo viewer and has nothing to do with this pack (the new paths contain `demo-chapter`, so the test filter does not collect it). Unpinned versions already in `package.json` (`pdf-parse`, `xlsx`) conflict with the pinning rule and are left for a separate pin pass.
17. **D4 dependency (D4 was still under review).** Relied on, and nothing else of D4: the file `src/lib/ppt/generators/sample-placeholders.mjs` with its exports `SAMPLE_COMPANY`, `SAMPLE_CATEGORY` and `samplePlaceholderMembers` (imported by `demo-chapter-plan.mjs`, by `demo-chapter-plan.test.mjs` and, through the plan, by the logic tests); the fourth argument `{ samplePlaceholders: true }` of `buildChapterGeneratedSlides` in `src/lib/ppt/build-chapter-generated-slides.ts` (the last database case only); and, in the human steps only, the button text "Sample Deck (Placeholder Names)", the file-name prefix `Sample_` and the placeholder strings "Sample Holder 1" to "Sample Holder 9" with "Sample Company" and "Sample Category" (the allow-list takes them from the helper, never typed). D4's own warning is honoured: no demo member name starts with "Sample Holder". If D4's final text changes any of these, the base check in §2 (the export count of 9, the `samplePlaceholders` lines, an unchanged diff against D4's merge) or the plan test fails loudly, which is BLOCKED and a pack update, not an edit.
18. **Date-like strings in this file are code, not schedule.** The only four-digit years are XML namespace addresses in the scanner and synthetic date-shaped inputs in its tests (they prove a date is not mistaken for a phone number); the only weekday names are the meeting-day value in the plan and enum names in tests. No part of the text sets a date, a duration or a deadline.
