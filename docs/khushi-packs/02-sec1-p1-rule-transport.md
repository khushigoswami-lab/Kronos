# Task pack 02: SEC-1 phase 1: one shared "unusable email" rule and a per-recipient mail filter (SEC1-T1..T5)

For: Khushi. Written by the Kronos review session (Opus). Risk: Medium-High (every OTP-protected profile route and
every outgoing email goes through the code you change). Our review job merges your MR into `hotfix/sec1`, not into
`next` or `main`.

**Start rule (owner's rule):** don't start until our message says **!497 and !499 are merged into `next`**. Until then,
read this pack but don't create branches or push anything. Start only when our start message names the approved base
SHA; `git rev-parse gitlab/hotfix/sec1` must equal it (or be its descendant through merged SEC-1 MRs).

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see in the
code, follow **"If you get stuck"** at the end; don't guess.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup | §2 |
| 2 | SEC1-T1: write the failing classifier test, then the classifier | §5a, §4a |
| 3 | SEC1-T2a: adapter, delegation, regression file, policy fixture | §4b, §5b |
| 4 | SEC1-T2b: see what breaks, then repair success fixtures | §5c, §5d |
| 5 | SEC1-T3a: transport parse + filter; transport test | §4c, §5e |
| 6 | SEC1-T3b: `email.test.ts` fixtures + mocked-transport test | §5f |
| 7 | Commit 1 (the checkpoint), then SEC1-T4 mutation proofs | §7, §5g, §5h |
| 8 | SEC1-T5: the gate (four commands) + PROOF file, commit 2, MR | §6, §7 |

## 1. Why
Today two different pieces of code decide "is this email address safe to send to", and they disagree:
1. `src/lib/profile-otp-policy.ts` (`resolveTrustedProfileOtpRecipient`, used by 10 profile/OTP routes) rejects only
   non-strings, blanks, `pending-*` and bad syntax. It **accepts** fabricated BNI addresses like
   `sasha.shah@kronos.bni` (the BNI fetch creates these at `src/app/api/internal/bni-fetch/submit/route.ts:411` and
   `:1024`), seating placeholders and reserved test domains.
2. `src/lib/email.ts` (`isDummyEmail`) knows the reserved test domains, but:
   - it checks the whole `to` value at once, so a comma string like `"bad@foo.test,ok@company.co.in"` slips through,
     and one bad address in an array blocks every good one;
   - with a mocked transport the filter is skipped completely (`email.ts:49`, `&& !isMock`), so no test has ever
     proved it works.

SEC-1 phase 1 makes **one** rule (`src/lib/member-access/recipient.ts`), makes the OTP policy use it, and makes the mail
transport apply it to **each** recipient, always. Phase 2 (the next pack) uses it in the OTP send route.

Side effect you must handle: the 10 routes now reject reserved test domains too, so tests whose **successful**
member uses `@example.com` / `@example.test` will fail. §5c-§5d lists every one and the exact fix.

## 2. Branch
```bash
APPROVED_BASE_SHA=<the full SHA named in our start message>   # expected ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 unless the message says otherwise
git fetch gitlab
git ls-remote gitlab refs/heads/hotfix/sec1
```
- **If that prints nothing**, create the SEC-1 integration branch, once, at the approved base:
  ```bash
  git push gitlab "$APPROVED_BASE_SHA:refs/heads/hotfix/sec1"
  git fetch gitlab
  ```
  This push starts a `hotfix/*` pipeline (it builds SHA-tagged images; it does not deploy). That's expected; don't
  cancel it.
- **If it prints a line**, the branch exists already; don't push it again.
- **Either way, check the lineage before you go on.** `git rev-parse gitlab/hotfix/sec1` must equal
  `$APPROVED_BASE_SHA`, or be its descendant through SEC-1 MRs we merged:
  ```bash
  git rev-parse gitlab/hotfix/sec1
  git merge-base --is-ancestor "$APPROVED_BASE_SHA" gitlab/hotfix/sec1 && echo LINEAGE-OK
  git log --oneline "$APPROVED_BASE_SHA"..gitlab/hotfix/sec1   # empty, or only merges of SEC-1 MRs
  ```
  The `ac3ac9f5` BASE-OK check below is also required, but it isn't enough on its own.

Then create your work branch from it:
```bash
git worktree add .worktrees/sec1-p1-rule-transport -b sec1/p1-rule-transport gitlab/hotfix/sec1
cd .worktrees/sec1-p1-rule-transport
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK
```
- Use the worktree; it shares the main `node_modules` (owner rule). Don't run `npm install`.
- **Never** branch from `next` or `main`, and never merge or cherry-pick anything from `next` into this branch.
- Your MR goes to `hotfix/sec1` (§7). You never merge it yourself.

## 3. Files you may change (only these 18)
| # | File | New? | What |
|---|---|---|---|
| 1 | `src/lib/member-access/recipient.ts` | new | The classifier (§4a). |
| 2 | `src/lib/member-access/recipient.test.ts` | new | T1 test (§5a). |
| 3 | `src/lib/member-access/sec1-regression.test.ts` | new | T2a test, permanent regression file (§5b). |
| 4 | `src/lib/member-access/sec1-transport.test.ts` | new | T3a/T4 test (§5e). |
| 5 | `src/test/sec1-recipient-cases.ts` | new | Shared case table for files 2 and 3 (§5a). |
| 6 | `docs/sec1/SEC-1-PROOF.md` | new | The gate proof (§6). |
| 7 | `src/lib/profile-otp-policy.ts` | | Wrapper becomes one line (§4b). |
| 8 | `src/lib/__tests__/profile-otp-policy.test.ts` | | Line 30 fixture (§5b). |
| 9 | `src/lib/email.ts` | | Lines 1-61 replaced (§4c) + four admin-notification guard edits (§4d). |
| 10 | `src/lib/__tests__/email.test.ts` | | Fixtures + one new test (§5f). |
| 11 | `src/app/api/public/[token]/otp/send/route.test.ts` | | Fixtures (§5c). |
| 12 | `src/app/api/public/[token]/otp/verify/route.test.ts` | | Fixtures (§5c). |
| 13 | `src/app/api/public/[token]/members/[memberId]/profile/route.test.ts` | | Fixtures (§5c). |
| 14 | `src/app/profile/[token]/[memberId]/ProfileForm.test.tsx` | | Fixtures, tidy-up only (§5c). |
| 15 | `src/app/api/profile/upload/s4-3-svg.test.ts` | | Fixtures (§5d). |
| 16 | `src/lib/__tests__/s4-3-upload-svg.test.ts` | | Fixture (§5d). |
| 17 | `src/test/svg-encoding-fixture.ts` | | One fixture string (§5d). |
| 18 | `src/app/api/profile/[token]/otp-boundary.test.ts` | | One fixture (§5d). |

Don't touch: `src/app/api/public/[token]/otp/send/route.ts`, `src/lib/otp.ts`, `OtpModal.tsx`, `ProfileForm.tsx`, any part of
`email.ts` below `function formatChapterDisplay` other than the four §4d guards, any email template text, SMTP settings, Prisma, the BNI fetch code, seating code, `vitest.config.ts`, `package.json`. The
seven member-facing D2 messages belong to later packs; don't add any of them here.

New test files must be named exactly as above. A test file name containing `integration`, `.pg.` or `.postgres.`
moves to the DB project and is silently skipped by `npm run test:unit`.

## 4. The exact code

### 4a. NEW `src/lib/member-access/recipient.ts` (SEC1-T1)
Write the test in §5a first and see it fail (receipt for card line 7). Then create this file exactly:

```ts
/**
 * SEC-1: the ONE decision about whether a stored member email may receive mail
 * (verification codes or anything else). Pure: no Prisma, no environment, no
 * transport, no network. A usable-looking address proves neither ownership nor
 * delivery; this only removes known-unusable destinations.
 *
 * Exports exactly two functions. Do not add a second syntax check anywhere else.
 */

/**
 * The only syntax check. It accepts exactly one mailbox: ordinary mailbox characters (ASCII letters, digits and the
 * usual punctuation), an "@", and a dotted domain of ASCII letters, digits and inner hyphens. Nothing else: no
 * brackets, no whitespace, no list delimiters ("," or ";"), no trailing dot, no empty labels.
 */
const MAILBOX_SYNTAX = /^[A-Z0-9.!#$%&'*+/=?^_\x60{|}~-]+@(?:[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?\.)+[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?$/i;

function normalizeMailbox(email: string): string {
  return email.trim().toLowerCase();
}

/** Reserved / RFC test destinations, moved unchanged from email.ts isDummyEmail (ac3ac9f5 lines 20-23). */
function isReservedTestDestination(normalized: string): boolean {
  return (
    /@(.*\.)?(example\.(com|org|net)|test\.(com|org|net)|localhost)$/i.test(normalized) ||
    /\.(test|example|invalid|localhost)$/i.test(normalized) ||
    normalized.includes("@example.") ||
    normalized.endsWith("@test.com")
  );
}

export function isUnusableMemberEmail(email: unknown): boolean {
  if (typeof email !== "string") return true; // non-string
  const normalized = normalizeMailbox(email);
  if (normalized.length === 0) return true; // blank or whitespace-only
  if (normalized === "placeholder") return true; // literal PLACEHOLDER, any case
  if (normalized.startsWith("pending-")) return true; // pending imports
  if (!MAILBOX_SYNTAX.test(normalized)) return true; // malformed
  const domain = normalized.slice(normalized.lastIndexOf("@") + 1);
  if (domain === "bni" || domain.endsWith(".bni")) return true; // fabricated <first>.<last>@kronos.bni
  if (domain === "seating.placeholder" || domain.endsWith(".seating.placeholder")) return true;
  return isReservedTestDestination(normalized);
}

/** The address a code may be sent to: a trimmed, lower-case mailbox, or null. */
export function codeEmailFor(member: { email: unknown }): string | null {
  const { email } = member;
  if (typeof email !== "string" || isUnusableMemberEmail(email)) return null;
  return normalizeMailbox(email);
}
```

Rules this code must keep (the review checks each one):
- Exactly two exports: `isUnusableMemberEmail` and `codeEmailFor`. The helpers stay private.
- No imports at all (pure).
- The reserved-domain patterns are copied **character for character** from `email.ts:20-23`, including the broad
  `includes("@example.")`. Don't "improve" them.
- It never throws, whatever it is given.
- The single syntax check rejects recipient-list delimiters (`,` and `;`) inside one stored value, so
  `a@x.in,b.in` is unusable instead of turning into `a@x.in` at send time. This is the malformed-address rule, not a
  second validator.
- Copy the `MAILBOX_SYNTAX` line character for character (`\x60` is a backtick written as an escape; leave it). It also
  rejects wrapped and dotted forms: `<bad@foo.test>`, `<sasha.shah@kronos.bni>`, `<seat1@seating.placeholder>` and
  `bad@foo.test.` are unusable, because a looser pattern lets them reach the mail transport. Unicode/IDN addresses
  are classified unusable by this stricter syntax; that is accepted for SEC-1.

### 4b. `src/lib/profile-otp-policy.ts` (SEC1-T2a)
Add this as the new first line of the file (above the `/** Persisted per-chapter policy key...` comment):
```ts
import { codeEmailFor } from "@/lib/member-access/recipient";
```
Replace the whole `resolveTrustedProfileOtpRecipient` function (lines 27-42, comment included) with:
```ts
/**
 * The recipient is always derived from the active member record. Pending
 * imports deliberately do not qualify, and callers cannot supply an address.
 * SEC-1: delegates to the shared classifier. Do not add checks here.
 */
export function resolveTrustedProfileOtpRecipient(email: unknown): string | null {
  return codeEmailFor({ email });
}
```
Keep the name and signature exactly; the 10 routes that call it don't change. Lines 1-25 (`PROFILE_OTP_SETTING_KEY`,
`getProfileOtpPolicy`, `requireProfileOtpSettingPatch`) stay exactly as they are.

### 4c. `src/lib/email.ts` lines 1-61 (SEC1-T3a, T3b)
Replace lines 1-61 (from `import nodemailer` down to the closing `}` of `safeSendMail`, just above
`function formatChapterDisplay`) with the block below. Below `function formatChapterDisplay` the only changes allowed
are the four recipient-selection guard edits in §4d (two admin notification functions). Everything else there,
including the 9 callers of `safeSendMail`, stays exactly as it is.

```ts
import nodemailer from "nodemailer";
import type { PostMeetingReport } from "@/lib/reports/post-meeting-report";
import { isUnusableMemberEmail } from "@/lib/member-access/recipient";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: Number(process.env.SMTP_PORT) || 587,
  secure: process.env.SMTP_SECURE === "true",
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

/**
 * SEC-1: split a `to` value into trimmed, non-empty entries. Strings and array
 * entries are both split on commas. Non-string entries are dropped.
 */
function parseRecipients(to: unknown): string[] {
  const raw: unknown[] = Array.isArray(to) ? to : [to];
  return raw
    .flatMap((entry) => (typeof entry === "string" ? entry.split(",") : []))
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/** True when ANY parsed entry is unusable (unchanged `some` meaning; the rule now lives in member-access/recipient). */
export function isDummyEmail(to: string | string[]): boolean {
  return parseRecipients(to).some((addr) => isUnusableMemberEmail(addr));
}

/** SEC-1: true when at least one parsed entry is usable. Used by the admin notification guards (§4d). */
function hasUsableRecipients(to: unknown): boolean {
  return parseRecipients(to).some((addr) => !isUnusableMemberEmail(addr));
}

function isMockTransport(): boolean {
  const fn = transporter.sendMail as unknown as { _isMockFunction?: boolean; mock?: unknown };
  return Boolean(fn && (fn._isMockFunction || typeof fn.mock === "object"));
}

export async function safeSendMail(options: {
  from?: string;
  to: string | string[];
  subject: string;
  html: string;
}): Promise<void> {
  const isTest = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
  const isMock = isMockTransport();

  // If in a test environment without an in-memory mock transport, skip real SMTP network calls
  if (isTest && !isMock) {
    console.log(`[EMAIL] Test mode detected; skipping real SMTP dispatch: "${options.subject}" to ${JSON.stringify(options.to)}`);
    return;
  }

  // SEC-1: classify every recipient on its own and keep only the usable ones.
  // This runs for real AND mocked transports, so tests see production behaviour.
  const entries = parseRecipients(options.to);
  const survivors = entries
    .filter((addr) => !isUnusableMemberEmail(addr)) // SEC1 recipient filter
    .map((addr) => addr.toLowerCase());
  if (survivors.length < entries.length) {
    console.log(`[EMAIL] Skipping ${entries.length - survivors.length} unusable recipient(s) for "${options.subject}"`);
  }
  if (survivors.length === 0) {
    return;
  }

  // Global manual kill switch if needed
  if (process.env.DISABLE_EMAILS === "true") {
    console.log(`[EMAIL] Email dispatch disabled via DISABLE_EMAILS`);
    return;
  }

  // An array stays an array (even with one survivor); a single string stays a string.
  const to = Array.isArray(options.to) || survivors.length > 1 ? survivors : survivors[0];
  await transporter.sendMail({ ...options, to });
}
```

Rules this code must keep (the review checks each one):
- `safeSendMail` is now `export`ed with the **same** parameter and return types.
- The order is unchanged: (1) test-mode early return, (2) recipient filter, (3) `DISABLE_EMAILS` kill switch,
  (4) send. Blocks 1 and 3 are character-for-character the old code.
- The recipient filter has **no** `isMock` condition any more. That is the point of T3b.
- One send at most per call; no throw when nothing survives (it just returns).
- `isDummyEmail` keeps its name, its `(to: string | string[]): boolean` signature and its "any entry" meaning, so
  `isDummyEmail(["real@technodoc.in", "admin@example.com"])` is still `true`.
- No reserved-domain regex is left in `email.ts`; the only copy is in `recipient.ts`.
- Display names (`"Name" <a@b.in>`) are not supported, as before. Don't add support.
- `hasUsableRecipients` stays private (not exported).

### 4d. The two admin notification guards in `src/lib/email.ts` (SEC1-T3a)
Why: these guards test a whole value with `isDummyEmail` ("is ANY entry bad?") before the transport sees it. So
`PROFILE_SUBMISSION_NOTIFY_EMAIL="owner@company.co.in,bad@foo.test"` sends nothing at all, and the settings email has
the same problem. They change to "is at least ONE entry usable?"; the transport (§4c) then drops the bad entries.

Make exactly these four edits (line numbers at `ac3ac9f5`; after §4c they move down, so search for the text):

| # | Function | Line at `ac3ac9f5` | Before | After |
|---|---|---|---|---|
| 1 | `sendProfileSubmissionAdminNotificationEmail` | 526 | `... \|\| PROFILE_SUBMISSION_NOTIFY_EMAIL === "disabled" \|\| isDummyEmail(PROFILE_SUBMISSION_NOTIFY_EMAIL)) {` | `... \|\| PROFILE_SUBMISSION_NOTIFY_EMAIL === "disabled" \|\| !hasUsableRecipients(PROFILE_SUBMISSION_NOTIFY_EMAIL)) {` |
| 2 | `sendChapterSettingsChangeEmail` | 735 | `if (params.changedByEmail && !isDummyEmail(params.changedByEmail)) {` | `if (params.changedByEmail && hasUsableRecipients(params.changedByEmail)) {` |
| 3 | same | 741 | `!isDummyEmail(CHAPTER_SETTINGS_NOTIFY_EMAIL)` | `hasUsableRecipients(CHAPTER_SETTINGS_NOTIFY_EMAIL)` |
| 4 | same | 746 | `if (extra && !isDummyEmail(extra)) recipients.add(extra.trim().toLowerCase());` | `if (extra && hasUsableRecipients(extra)) recipients.add(extra.trim().toLowerCase());` |

Keep every other guard exactly: the test-env early returns (`:523`, `:726`), `!PROFILE_SUBMISSION_NOTIFY_EMAIL`,
`=== "disabled"`, `!params.changes.length`, `CHAPTER_SETTINGS_NOTIFY_EMAIL &&`, `!== "disabled"`,
`recipients.size === 0`, and the `.trim().toLowerCase()` calls. After these edits `isDummyEmail` is no longer called
inside `email.ts`. Keep it exported with its `some` contract: `email.test.ts` and the transport test use it.

## 5. The exact tests

### 5a. T1: NEW `src/test/sec1-recipient-cases.ts` and NEW `src/lib/member-access/recipient.test.ts`
The shared table (a plain module, not a test file, so both tests can import it):

```ts
/**
 * SEC-1 shared recipient cases, used by src/lib/member-access/recipient.test.ts
 * and src/lib/member-access/sec1-regression.test.ts. Later SEC packs extend it.
 */
export const SEC1_UNUSABLE_EMAILS: readonly unknown[] = [
  // not a string
  undefined, null, 42, true, {}, [], ["owner@company.co.in"],
  // blank or whitespace-only
  "", "   ", "\t\n ",
  // literal PLACEHOLDER, any case, trimmed
  "PLACEHOLDER", "placeholder", "  Placeholder  ",
  // pending imports
  "pending-member@company.co.in", "PENDING-abc@gmail.com",
  // fabricated BNI addresses: domain ends in .bni, any case
  "sasha.shah@kronos.bni", "Sasha.Shah@KRONOS.BNI", "unknown.unknown@chapter.Bni",
  // seating placeholders and their subdomains
  "seat1.chapter@seating.placeholder", "Legacy@Seating.Placeholder", "x@abcd.seating.placeholder",
  // reserved domains and their subdomains (old email.ts:20)
  "admin-12345@example.com", "test@example.org", "user@example.net", "a@mail.example.com",
  "john@test.com", "x@test.org", "x@test.net", "dev@localhost",
  // reserved endings (old email.ts:21)
  "anyone@domain.test", "mock@subdomain.invalid", "x@foo.example", "x@foo.localhost", "admin@chapter.example.test",
  // broad "@example." match (old email.ts:22)
  "a@example.co.in", "x@Example.In",
  // syntax: the one validator
  "not-an-email", "a@", "@company.co.in", "a b@company.co.in", "a@company", "a@@company.co.in", "a@company .co.in",
  // recipient-list delimiters inside one stored value
  "a@x.in,b.in", "a@x.in;b.in",
  // address-parser wrappers and a trailing dot: they hide the reserved prefix or suffix from the checks above
  "<bad@foo.test>", "<sasha.shah@kronos.bni>",
  "<seat1@seating.placeholder>", "<pending-member@company.co.in>",
  "bad@foo.test.",
];

/** [input, expected normalized output]. These must survive: the rule is not "reject everything". */
export const SEC1_USABLE_EMAILS: readonly (readonly [string, string])[] = [
  ["owner@company.co.in", "owner@company.co.in"],
  ["  Owner@Company.co.in ", "owner@company.co.in"],
  ["member@gmail.com", "member@gmail.com"],
  ["developer02@technodoc.in", "developer02@technodoc.in"],
  ["president@bnikronos.in", "president@bnikronos.in"],
  ["x@bni.in", "x@bni.in"], // ".bni" only matters as the last label
  ["placeholder@company.co.in", "placeholder@company.co.in"], // PLACEHOLDER only as the whole value
  ["pending@company.co.in", "pending@company.co.in"], // only the "pending-" prefix
  ["x@notexample.com", "x@notexample.com"], // reserved match is not a loose substring
  ["Member+tag@Sub.Company.CO.IN", "member+tag@sub.company.co.in"], // plus tag, subdomain and upper case survive together
];
```

The test file:

```ts
import { describe, expect, it } from "vitest";
import { codeEmailFor, isUnusableMemberEmail } from "@/lib/member-access/recipient";
import { SEC1_UNUSABLE_EMAILS, SEC1_USABLE_EMAILS } from "@/test/sec1-recipient-cases";

describe("SEC-1 member email classifier", () => {
  it("SEC1 rejects literal PLACEHOLDER and fabricated addresses", () => {
    for (const email of SEC1_UNUSABLE_EMAILS) {
      expect(() => isUnusableMemberEmail(email)).not.toThrow();
      expect(() => codeEmailFor({ email })).not.toThrow();
      expect(isUnusableMemberEmail(email), `should reject ${String(email)}`).toBe(true);
      expect(codeEmailFor({ email }), `should reject ${String(email)}`).toBeNull();
    }
    // Usable controls in the same case, so this test can't pass with a reject-everything rule.
    for (const [email, normalized] of SEC1_USABLE_EMAILS) {
      expect(isUnusableMemberEmail(email), `should keep ${email}`).toBe(false);
      expect(codeEmailFor({ email }), `should keep ${email}`).toBe(normalized);
    }
  });
});
```

TDD order:
1. Create the two files above (not `recipient.ts` yet).
2. Run `npm run test:unit -- src/lib/member-access/recipient.test.ts -t SEC1`. It must FAIL (cannot resolve
   `@/lib/member-access/recipient`). Copy that output (card line 7).
3. Create `recipient.ts` (§4a). Rerun: 1 passed.

The test name must be exactly `SEC1 rejects literal PLACEHOLDER and fabricated addresses` (later packs search for it).
Don't use `it.each` here: it would change the name.

### 5b. T2a: NEW `src/lib/member-access/sec1-regression.test.ts` and the policy fixture
```ts
import { describe, expect, it } from "vitest";
import { codeEmailFor, isUnusableMemberEmail } from "@/lib/member-access/recipient";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import { SEC1_UNUSABLE_EMAILS, SEC1_USABLE_EMAILS } from "@/test/sec1-recipient-cases";

// Permanent SEC-1 regression file. Later SEC packs ADD cases here; never delete one.
describe("SEC-1 regression", () => {
  it("SEC1 policy and adapter agree", () => {
    for (const email of SEC1_UNUSABLE_EMAILS) {
      expect(isUnusableMemberEmail(email), String(email)).toBe(true);
      expect(codeEmailFor({ email }), String(email)).toBeNull();
      expect(resolveTrustedProfileOtpRecipient(email), String(email)).toBeNull();
    }
    for (const [email, normalized] of SEC1_USABLE_EMAILS) {
      expect(isUnusableMemberEmail(email), email).toBe(false);
      expect(codeEmailFor({ email }), email).toBe(normalized);
      expect(resolveTrustedProfileOtpRecipient(email), email).toBe(normalized);
    }
  });
});
```

In `src/lib/__tests__/profile-otp-policy.test.ts` change **line 30 only**:
```ts
// before
    expect(resolveTrustedProfileOtpRecipient("  Owner@Example.test ")).toBe("owner@example.test");
// after
    expect(resolveTrustedProfileOtpRecipient("  Owner@company.co.in ")).toBe("owner@company.co.in");
```
Keep line 33 (`"pending-member@example.test"` and the other rejection cases) exactly as it is.

Run: `npm run test:unit -- src/lib/member-access/ src/lib/__tests__/profile-otp-policy.test.ts`. All green.

### 5c. T2b: see what breaks, then repair the four journey test files
**First, before you change any fixture**, run this and copy the list of FAILING test names (card line 8, and it goes
into PROOF as the "fixture inventory"):
```bash
npm run test:unit -- otp/send/route.test.ts otp/verify/route.test.ts "members/[memberId]/profile/route.test.ts" "[memberId]/ProfileForm.test.tsx" upload/s4-3-svg.test.ts s4-3-upload-svg.test.ts otp-boundary.test.ts
```
What we expect (from reading the code, not from a run):
- `otp/send`: "uses only the active member's trusted persisted email" fails (400 instead of 200).
- `otp/verify`: "consumes a valid OTP once and sends only an opaque HttpOnly grant cookie" fails (400).
- public profile route: "consumes an ON-policy grant with the exact request and canonical payload hash" fails
  (`recipient` is now `null`).
- `s4-3-svg` and `s4-3-upload-svg`: the OTP-ON cases fail (401 "Profile verification is unavailable" instead of
  400/200/403). Note: the "requires real OTP access ..." cases still PASS, but for the wrong reason, until the fixture
  is fixed.
- `otp-boundary`: several cases fail (401 instead of 200/403).
- `ProfileForm.test.tsx`: nothing fails (its addresses are only fake server replies). It is still tidied below,
  because v6 lists it.

If something **else** fails, or one of these does NOT fail, write that down too; it's useful, not wrong.

**The fixture rule** (applies to §5c, §5d and any file you find later):
- Change only the **email string** of a **successful** member/recipient, and the same string where an expectation
  repeats it. Use `company.co.in` mailboxes, keeping the local part (`sasha@example.com` becomes `sasha@company.co.in`).
- Never change a matcher, a status code, a test name, a mock or any logic.
- **Rejection cases keep their reserved domains** (`attacker@example.test`, `pending-member@example.test`,
  `foreign@example.test`, ...). They prove rejection still works.

Exact edits (line numbers at `ac3ac9f5`; if they drift, search for the quoted text):

| File | Line | Before | After |
|---|---|---|---|
| `src/app/api/public/[token]/otp/send/route.test.ts` | 30 | `email: "Real@Example.com",` | `email: "Real@Company.co.in",` |
| same | 47 | `"real@example.com"` | `"real@company.co.in"` |
| same | 52, 59 | `attacker@example.test`, `pending-member@example.test` | **keep** (rejection cases) |
| `src/app/api/public/[token]/otp/verify/route.test.ts` | 37 | `email: "Real@Example.com"` | `email: "Real@Company.co.in"` |
| same | 51 | `recipient: "real@example.com"` | `recipient: "real@company.co.in"` |
| same | 57 | `.not.toContain("real@example.com")` | `.not.toContain("real@company.co.in")` (string only; it must name the real recipient or the check proves nothing) |
| `src/app/api/public/[token]/members/[memberId]/profile/route.test.ts` | 55, 143, 156, 227 | `sasha@example.com` (4 times) | `sasha@company.co.in` |
| same | 40 | `companyName: "Example"` | **keep** (not an email) |
| `src/app/profile/[token]/[memberId]/ProfileForm.test.tsx` | 90 | `email: "sasha@example.com",` | `email: "sasha@company.co.in",` |
| same | 151, 809 | `maskedEmail: "sa****@example.com"` | `maskedEmail: "sa****@company.co.in"` |
| same | 221, 307, 366 | `maskedEmail: "sa**@example.com"` | `maskedEmail: "sa**@company.co.in"` |

About v6's line "add `otpRequired:true` to successful send fixtures": the send test already marks the chapter ON with
`settings: { requireProfileOtp: true }` (line 36) and already asserts `otpRequired: true` (line 48). **Add nothing**;
just check that both lines are still there.

### 5d. The other test files the stricter rule breaks (found by `git grep` at `ac3ac9f5`, confirmed by reading)
Same fixture rule as §5c.

| File | Line(s) | Before | After | Why it breaks |
|---|---|---|---|---|
| `src/app/api/profile/upload/s4-3-svg.test.ts` | 24, 44, 57, 69, 80 | `email: "fixture@example.test"` | `email: "fixture@company.co.in"` | Real `requireProfileAccess` with OTP ON; a null recipient gives 401. |
| `src/lib/__tests__/s4-3-upload-svg.test.ts` | 39 | `email: "fixture@example.test"` | `email: "fixture@company.co.in"` | Same, for the public upload route. |
| `src/test/svg-encoding-fixture.ts` | 50 | `hashProfileAccessGrantRecipient("fixture@example.test")` | `hashProfileAccessGrantRecipient("fixture@company.co.in")` | The shared grant (used only by the two files above) must hash the same address as the member. |
| `src/app/api/profile/[token]/otp-boundary.test.ts` | 24 | `const recipient = "synthetic@example.test";` | `const recipient = "synthetic@company.co.in";` | Real `requireProfileAccess` with OTP ON. |
| same | 174 | `hashProfileAccessGrantRecipient("foreign@example.test")` | **keep** | The "foreign recipient" rejection case. |

Checked and **left alone** (they use reserved addresses but can't break; don't edit them):
- `src/app/api/profile/[token]/route.test.ts` (line 37) and
  `src/app/api/public/[token]/members/[memberId]/profile/draft/route.test.ts` (lines 64, 378, 423): they mock
  `requireProfileAccess` and never check the recipient.
- `src/lib/__tests__/profile-access.test.ts`, `src/lib/__tests__/profile-access-grant-service.test.ts`,
  `src/lib/__tests__/public-pin-optional-routes.test.ts`: they pass `recipient` straight into the library and never
  call the wrapper.
- `src/app/api/profile/upload/retirement-policy.test.ts`: it mocks `@/lib/profile-otp-policy`.
- `src/lib/__tests__/profile-otp-policy.integration.test.ts`: DB project, not run by `test:unit`, and it doesn't call
  the wrapper.
- Only `src/lib/__tests__/email.test.ts` checks the nodemailer mock, so no other test can see the transport change.

**If a file NOT in §3 breaks** (locally or in the MR pipeline's `unit-tests` job, which runs the whole suite):
- if it fails because a **successful** fixture uses a reserved/unusable address, apply the same fixture rule and list
  it on card line 12 as file, line, old, new;
- if it fails for any other reason, don't change it: that's BLOCKED with evidence (see "If you get stuck").

After the edits, rerun the command at the top of §5c: all green, no skipped required cases.

### 5e. T3a: NEW `src/lib/member-access/sec1-transport.test.ts` (this is also the T4 harness)
This test loads the **real** `email.ts` with a transport that is **not** a mock (a plain async function, not `vi.fn`)
in a **production** environment. That's the only way to prove the filter runs where it matters: in the `node` test
project `nodemailer` is globally replaced by a `vi.fn` mock (`vitest.setup.node.ts:17-29`), and a test that only uses
that mock can show "zero sends" for the wrong reason. The pattern (`vi.resetModules` + `vi.doMock` + dynamic import,
cleanup with `vi.doUnmock`) copies `src/lib/ppt/__tests__/managed-layout-publication.test.ts:138-182`.

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Sent = { to: unknown; subject: string };
const sent: Sent[] = [];

async function loadEmailWithCapture() {
  vi.resetModules();
  vi.doMock("nodemailer", () => {
    const transport = {
      // A PLAIN async function on purpose (not vi.fn): email.ts must see a real, non-mock transport.
      sendMail: async (options: { to: unknown; subject: string }) => {
        sent.push({ to: options.to, subject: options.subject });
        return { messageId: "sec1-capture" };
      },
    };
    return { default: { createTransport: () => transport }, createTransport: () => transport };
  });
  return import("@/lib/email");
}

beforeEach(() => {
  sent.length = 0;
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VITEST", undefined);
  vi.stubEnv("DISABLE_EMAILS", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("nodemailer");
  vi.resetModules();
});

describe("SEC-1 transport recipient filter (production environment, non-mock transport)", () => {
  it("SEC1 transport parses comma strings and filters each recipient", async () => {
    const { safeSendMail, isDummyEmail } = await loadEmailWithCapture();
    const mail = (to: string | string[]) => safeSendMail({ to, subject: "SEC1", html: "<p>SEC1</p>" });

    // A. Reserved-only inputs: no send at all, and no throw.
    await mail("admin@chapter.example.test");
    await mail("bad@foo.test,pending-x@company.co.in");
    await mail(["PLACEHOLDER", " ", "user@example.net"]);
    await mail("sasha.shah@kronos.bni");
    await mail("");
    expect(sent, "reserved-only recipients must never reach the transport").toHaveLength(0);

    // B. Usable and mixed inputs: one send each, only the usable entries, normalized.
    await mail("  Owner@Company.co.in ");
    await mail("a@company.co.in, sasha.shah@kronos.bni ,b@gmail.com,,PLACEHOLDER");
    await mail(["real@technodoc.in", "admin@example.com"]);
    await mail(["x@company.co.in,seat1.chapter@seating.placeholder"]);
    expect(sent.map((s) => s.to)).toEqual([
      "owner@company.co.in",
      ["a@company.co.in", "b@gmail.com"],
      ["real@technodoc.in"],
      ["x@company.co.in"],
    ]);

    // C. The kill switch is still there.
    vi.stubEnv("DISABLE_EMAILS", "true");
    await mail("owner@company.co.in");
    expect(sent).toHaveLength(4);

    // D. The test-network guard is still there (test env + non-mock transport = no send).
    vi.stubEnv("DISABLE_EMAILS", undefined);
    vi.stubEnv("VITEST", "true");
    await mail("owner@company.co.in");
    expect(sent).toHaveLength(4);

    // E. isDummyEmail keeps its "any entry" meaning, now over parsed entries.
    expect(isDummyEmail(["real@technodoc.in", "admin@example.com"])).toBe(true);
    expect(isDummyEmail("ok@company.co.in,bad@foo.test")).toBe(true);
    expect(isDummyEmail("bad@foo.test,ok@company.co.in")).toBe(true);
    expect(isDummyEmail("ok@company.co.in")).toBe(false);
    expect(isDummyEmail("")).toBe(false);
  });

  // Deliberately no "SEC1" in this name, so the -t SEC1 run still selects exactly four cases.
  it("admin notifications keep usable recipients from mixed lists (SEC-1)", async () => {
    // These notify addresses are read when email.ts is imported, so stub them BEFORE loading it.
    vi.stubEnv("PROFILE_SUBMISSION_NOTIFY_EMAIL", "owner@company.co.in,bad@foo.test");
    vi.stubEnv("CHAPTER_SETTINGS_NOTIFY_EMAIL", "ops@company.co.in, sasha.shah@kronos.bni");
    const mixed = await loadEmailWithCapture();

    await mixed.sendProfileSubmissionAdminNotificationEmail("Kronos", "Sasha Shah", "sasha@company.co.in", { displayFirstName: "Sasha" });
    await mixed.sendChapterSettingsChangeEmail({
      chapterName: "Kronos",
      changedByName: "Asha Admin",
      changedByEmail: "asha@company.co.in,admin@example.com",
      changes: [{ field: "Meeting Day", from: "Tuesday", to: "Wednesday" }],
      extraRecipients: ["lt@company.co.in", "PLACEHOLDER"],
    });
    expect(sent.map((s) => s.to)).toEqual([
      "owner@company.co.in",
      ["asha@company.co.in", "ops@company.co.in", "lt@company.co.in"],
    ]);

    // Lists with no usable entry still send nothing.
    sent.length = 0;
    vi.stubEnv("PROFILE_SUBMISSION_NOTIFY_EMAIL", "bad@foo.test,pending-x@company.co.in");
    vi.stubEnv("CHAPTER_SETTINGS_NOTIFY_EMAIL", "x@kronos.bni");
    const strict = await loadEmailWithCapture();
    await strict.sendProfileSubmissionAdminNotificationEmail("Kronos", "Sasha Shah", "sasha@company.co.in", { displayFirstName: "Sasha" });
    await strict.sendChapterSettingsChangeEmail({
      chapterName: "Kronos",
      changedByName: "Asha Admin",
      changedByEmail: "admin@example.com",
      changes: [{ field: "Meeting Day", from: "Tuesday", to: "Wednesday" }],
      extraRecipients: ["PLACEHOLDER"],
    });
    expect(sent, "admin lists with no usable entry must not reach the transport").toHaveLength(0);
  });
});
```

Before §4d, the first `toEqual` above gets **zero** sends: that's the bug §4d fixes. If TypeScript rejects the
`changes` item shape, copy the field names from the `ChapterSettingsChange` type just above
`sendChapterSettingsChangeEmail` in `email.ts`. Change only the property names, not what the test checks.

Part B is what makes part A meaningful: if the capture were not really used (or the test-mode return fired), B fails.

Run: `npm run test:unit -- src/lib/member-access/sec1-transport.test.ts`. 2 passed. With `-t SEC1` added, only the
first test matches; the admin test is excluded by `-t`, and that's expected.

### 5f. T3b: `src/lib/__tests__/email.test.ts`
1. Line 15: add `safeSendMail` and `sendOtpEmail` to the import:
   ```ts
   import { formatSubmittedFields, safeSendMail, sendChapterProvisionedSetupEmail, sendOtpEmail, sendPostMeetingReportEmail, isDummyEmail } from "../email";
   ```
2. Fixtures (the fixture rule from §5c):

   | Line | Before | After |
   |---|---|---|
   | 93 | `to: ["president@example.com", "admin@example.com"],` | `to: ["president@company.co.in", "admin@company.co.in"],` |
   | 127 | `to: ["president@example.com", "admin@example.com"],` | `to: ["president@company.co.in", "admin@company.co.in"],` |
   | 153 | `to: "admin@chapter.example.test",` | `to: "admin@company.co.in",` |
   | 159 | `to: "admin@chapter.example.test",` | `to: "admin@company.co.in",` |
   | 19-36 | the `isDummyEmail` cases | **keep, unchanged** (they must still pass) |

3. Add this `describe` at the end of the file:
   ```ts
   describe("SEC1 transport filter with the mocked transport", () => {
     beforeEach(() => {
       vi.clearAllMocks();
     });

     it("SEC1 reserved recipients stay suppressed with mocked transport", async () => {
       // mockSendMail is a vi.fn mock. Before SEC-1 every one of these reached it.
       await sendChapterProvisionedSetupEmail({ to: "admin@chapter.example.test", recipientName: "Asha Admin", chapterName: "New Chapter" });
       await sendOtpEmail("sasha.shah@kronos.bni", "123456", "Sasha Shah");
       await sendOtpEmail("PLACEHOLDER", "123456", "Sasha Shah");
       await safeSendMail({ to: ["president@example.com", "admin@example.com"], subject: "SEC1 reserved", html: "<p>SEC1</p>" });
       // A parser-wrapped reserved address is unusable too.
       await sendOtpEmail("<bad@foo.test>", "123456", "Synthetic Member");
       expect(mockSendMail).not.toHaveBeenCalled();

       // Controls: usable recipients still go out, once each, with the reserved entries removed.
       await safeSendMail({ to: ["real@company.co.in", "admin@example.com"], subject: "SEC1 mixed", html: "<p>SEC1</p>" });
       await sendChapterProvisionedSetupEmail({ to: "owner@company.co.in, seat1.chapter@seating.placeholder", recipientName: "Asha Admin", chapterName: "New Chapter" });
       expect(mockSendMail).toHaveBeenCalledTimes(2);
       expect(mockSendMail.mock.calls[0][0].to).toEqual(["real@company.co.in"]);
       expect(mockSendMail.mock.calls[1][0].to).toBe("owner@company.co.in");

       // A plus-tagged, mixed-case address on a subdomain still goes out, normalized.
       await sendOtpEmail("Member+tag@Sub.Company.CO.IN", "123456", "Synthetic Member");
       expect(mockSendMail).toHaveBeenLastCalledWith(
         expect.objectContaining({ to: "member+tag@sub.company.co.in" }),
       );
     });
   });
   ```

   The two `sendOtpEmail` additions are lines inside the existing test, not new tests: the test counts below don't change.

Run: `npm run test:unit -- src/lib/__tests__/email.test.ts src/lib/member-access/sec1-transport.test.ts`. All green
(`email.test.ts`: 11 tests; `sec1-transport.test.ts`: 2 tests).

### 5g. T4: prove the tests catch a missing filter (do this, then undo it)
Do this **after commit 1** (§7), so `git checkout` can restore the file safely.
1. **Normal run (receipt 1):**
   `npm run test:unit -- src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts -t SEC1`.
   Both SEC1 tests pass. Copy the output.
2. **Mutate:** in `src/lib/email.ts`, comment out **only** the filter line:
   ```ts
     const survivors = entries
       // .filter((addr) => !isUnusableMemberEmail(addr)) // SEC1 recipient filter
       .map((addr) => addr.toLowerCase());
   ```
3. **Mutated run (receipt 2):** the same command. It must FAIL:
   - `sec1-transport.test.ts` fails at the message `reserved-only recipients must never reach the transport`;
   - `SEC1 reserved recipients stay suppressed with mocked transport` fails at `expect(mockSendMail).not.toHaveBeenCalled()`.
   Copy that output.
4. **Restore:** `git checkout -- src/lib/email.ts`, then `git status --short` must print nothing.
5. **Restored run (receipt 3):** the same command; both pass again. Copy the output.
6. Never commit the mutated version.

### 5h. T4b: prove the tests catch the old, loose syntax check (do this, then undo it)
Same rhythm as §5g: do this **after commit 1** (§7), so `git checkout` can restore the file safely. It shows that the
bracket and trailing-dot cases in §5a and the transport assertion in §5f are not decoration.
1. **Put the old syntax check back:** in `src/lib/member-access/recipient.ts`, replace the `MAILBOX_SYNTAX` line with the
   old one and change nothing else:
   ```ts
   const MAILBOX_SYNTAX = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
   ```
2. **Old-syntax run (receipt 4):**
   `npm run test:unit -- src/lib/member-access/ src/lib/__tests__/email.test.ts -t SEC1 --reporter=verbose`.
   It must FAIL. Record the real number of failing tests; it must be greater than 0, and every one of these must be
   among the failing ones:
   - `SEC1 rejects literal PLACEHOLDER and fabricated addresses` (message `should reject <bad@foo.test>`);
   - `SEC1 policy and adapter agree` (the first unusable case it names is `<bad@foo.test>`);
   - `SEC1 reserved recipients stay suppressed with mocked transport`, at `expect(mockSendMail).not.toHaveBeenCalled()`
     (the `sendOtpEmail("<bad@foo.test>", ...)` line reached the transport).

   Copy that output. (`SEC1 transport parses comma strings and filters each recipient` doesn't use the new cases, so
   it is expected to pass; write down what you really see.)
3. **Restore:** `git checkout -- src/lib/member-access/recipient.ts`, then `git status --short` must print nothing.
4. **Restored run (receipt 5):** the same command; all four SEC1 cases pass. Copy the output.
5. Never commit the old line.

## 6. Commands: the SEC1-T5 gate (run all four at the checkpoint SHA; each must exit 0)
Run each one on its own and write down its exit code (`echo $?` right after it):
```bash
npm run lint
npx tsc --noEmit
npm run test:unit -- src/lib/member-access/ src/lib/__tests__/profile-otp-policy.test.ts src/lib/__tests__/email.test.ts otp/send/route.test.ts otp/verify/route.test.ts "members/[memberId]/profile/route.test.ts" "[memberId]/ProfileForm.test.tsx" upload/s4-3-svg.test.ts s4-3-upload-svg.test.ts otp-boundary.test.ts
npm run build
```
- The unfiltered gate must report **12 passed test files** (`Test Files 12 passed (12)`: the 3 new member-access
  files + the 9 other listed files) and **no skipped required cases**. A skipped required case is not PASS.
  `email.test.ts` contains 11 tests.
- Then add `-t SEC1 --reporter=verbose` to the same test command. The verbose name-filtered run must pass **exactly
  four** matching SEC1 cases; tests excluded by `-t` are expected (Vitest lists them as skipped). The four:
  - `SEC1 rejects literal PLACEHOLDER and fabricated addresses`
  - `SEC1 policy and adapter agree`
  - `SEC1 transport parses comma strings and filters each recipient`
  - `SEC1 reserved recipients stay suppressed with mocked transport`
- Don't run the whole unit suite locally (this host's capacity rule). The MR pipeline's `unit-tests` job runs the whole
  suite; its result is card line 14.
- Don't edit, skip or loosen any test to make the gate pass.

### The PROOF file: NEW `docs/sec1/SEC-1-PROOF.md` (commit 2)
Write it after the gate passes, with this content filled in (paste real output; don't summarise it):

```markdown
# SEC-1 group 1 proof (SEC1-T1..T5)

- Branch: sec1/p1-rule-transport, branched from gitlab/hotfix/sec1 at <SHA>
- Base check: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD` -> BASE-OK
- Checkpoint SHA (the code commit every command below ran on): <full 40-char SHA>
- Machine: <...>; `node -v`: <...>

## Gate exits at the checkpoint SHA
| Command | Exit | Last line of output |
|---|---|---|
| npm run lint | 0 | ... |
| npx tsc --noEmit | 0 | ... |
| npm run test:unit -- <the 10 filters from pack §6> | 0 | Test Files 12 passed (12) / Tests N passed (N); no skipped required cases |
| npm run build | 0 | ... |

## Named SEC1 cases (verbose -t SEC1 run)
| Test name | File | Result |
|---|---|---|
| SEC1 rejects literal PLACEHOLDER and fabricated addresses | src/lib/member-access/recipient.test.ts | passed |
| SEC1 policy and adapter agree | src/lib/member-access/sec1-regression.test.ts | passed |
| SEC1 transport parses comma strings and filters each recipient | src/lib/member-access/sec1-transport.test.ts | passed |
| SEC1 reserved recipients stay suppressed with mocked transport | src/lib/__tests__/email.test.ts | passed |
Name-filtered run: exactly 4 SEC1 cases passed, 0 failed; the other tests were excluded by `-t` (expected).
Unfiltered run: 12 test files passed; email.test.ts 11 tests; no skipped required cases.

## Fixture inventory
- Failing tests after T2a, before the fixture repairs (pasted): ...
- Files whose success fixtures changed (file, lines, old -> new): ...
- Files outside the pack list repaired under the fixture rule: none / ...

## T4 receipts
1. Normal run: <pasted output>
2. Mutated run (filter line commented out): <pasted FAILING output>
3. Restored run (`git status --short` empty, then): <pasted output>
4. Old-syntax run (`MAILBOX_SYNTAX` put back to the old line, pack §5h): <pasted FAILING output, with the real count of failing tests>
5. Restored run (`git status --short` empty, then): <pasted output>
```

## 7. Commit, push, MR
Two commits, because the PROOF file has to name the SHA of the code it proves:
1. **Commit 1 (the checkpoint):** every file in §3 except the PROOF.
   Message: `fix(sec1): shared unusable-recipient rule and per-recipient mail filter (SEC1-T1..T4)`.
   Then do §5g and §5h (mutations) and §6 (gate) on this commit.
2. **Commit 2:** only `docs/sec1/SEC-1-PROOF.md`.
   Message: `docs(sec1): SEC-1 group 1 proof at <checkpoint short SHA>`.
   Check `git diff --stat <checkpoint SHA>..HEAD` shows only that one file.

If the gate fails and you fix code, make a new code commit, then redo §5g, §5h and §6 on it. The checkpoint is always the
last code commit.

Push: `git push gitlab sec1/p1-rule-transport`.

Open the MR:
- **Source** `sec1/p1-rule-transport`, **target `hotfix/sec1`**. The GitLab form defaults to another target branch;
  change it. **Never** `main`, **never** `next`.
- Title: `SEC-1 phase 1: shared unusable-recipient rule and per-recipient mail filter (SEC1-T1..T5)`.
- Label: apply `status::ready-to-merge` after acceptance card lines 1-15 are complete. Item 16 is completed by the review job
  after merge. No additional lane label is required. Leave the label off (and add it later) if any of lines 1-15 is still open.
- With glab, if you use it:
  `glab mr create --source-branch sec1/p1-rule-transport --target-branch hotfix/sec1 --title "SEC-1 phase 1: shared unusable-recipient rule and per-recipient mail filter (SEC1-T1..T5)" --draft`, then `glab mr update <MR id> --ready --label status::ready-to-merge` only once card lines 1-15 are complete
- **Do not merge, do not set auto-merge, do not rebase after review starts.** Our review job picks the MR up, checks
  it, reviews it and merges it into `hotfix/sec1`. If we need changes, we post them as MR comments; fix them and push.

## 8. Acceptance card (copy into the MR description; complete lines 1-15; line 16 is for the review job after merge)
```
PACK 02 (SEC-1 phase 1: rule + transport) acceptance card
Start message seen (!497 and !499 merged into next): yes/no, link ________
hotfix/sec1: `git ls-remote gitlab refs/heads/hotfix/sec1` output before I started: ________  created by me: yes/no
Branched from (gitlab/hotfix/sec1 SHA): ________
Approved base SHA (from the start message): ________   `git rev-parse gitlab/hotfix/sec1` before branching: ________
LINEAGE-OK printed: yes/no   `git log --oneline <approved>..gitlab/hotfix/sec1` (paste; empty or merged SEC-1 MRs only): ________
Checkpoint SHA (code commit): ________   Head SHA (PROOF commit): ________
Pipeline: #____ success on head: yes/no
[ ] 1. Base: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK` prints BASE-OK (paste)
[ ] 2. MR target is hotfix/sec1 (paste the MR's "into" line); not main, not next
[ ] 3. `git diff --stat gitlab/hotfix/sec1...HEAD` pasted; every file is in pack §3 or on line 12
[ ] 4. recipient.ts exports exactly two functions: paste `git grep -n "^export" -- src/lib/member-access/recipient.ts` (2 lines)
[ ] 5. One rule only: paste `sed -n '/export function resolveTrustedProfileOtpRecipient/,/^}/p' src/lib/profile-otp-policy.ts`
       (body is `return codeEmailFor({ email });`), and `git grep -n -F 'includes("@example.")' -- src/lib` (1 hit: recipient.ts)
[ ] 6. email.ts: paste `git diff gitlab/hotfix/sec1...HEAD -- src/lib/email.ts`; safeSendMail exported, no `isMock` in the
       filter, test-mode return and DISABLE_EMAILS blocks unchanged and in the same order, private hasUsableRecipients,
       and below formatChapterDisplay only the four §4d guard edits
[ ] 7. T1 red: the first recipient.test.ts run FAILING before recipient.ts existed (paste)
[ ] 8. T2a red list: the failing test names from pack §5c, before the fixture repairs (paste)
[ ] 9. All four SEC1 names present and passing: the verbose `-t SEC1` run passes exactly these 4 cases, 0 failed;
       the other tests are excluded by -t, as expected (paste)
[ ] 10. T4 receipts: (1) normal PASS, (2) mutated FAIL showing "reserved-only recipients must never reach the transport"
        and the email.test.ts SEC1 failure, (3) `git status --short` empty + restored PASS (paste all three)
[ ] 11. Gate at the checkpoint SHA: lint, tsc, test:unit (Test Files 12 passed (12), no skipped required cases,
        email.test.ts 11 tests, sec1-transport.test.ts 2 tests), build all exit 0
        (paste the last line of each and its exit code)
[ ] 12. Files outside pack §3 repaired under the fixture rule: "none", or file + line + old -> new for each
[ ] 13. docs/sec1/SEC-1-PROOF.md is in the branch, names the checkpoint SHA, and `git diff --stat <checkpoint>..HEAD`
        shows only that file (paste)
[ ] 14. MR pipeline `unit-tests` (whole suite), `lint-and-typecheck` and `build-verify` green on the head SHA
[ ] 15. T4b receipts (pack §5h): (4) with the OLD `MAILBOX_SYNTAX` line the verbose `-t SEC1` run FAILS: paste it with the
        real number of failing tests (more than 0), the three named cases among them (incl. `should reject <bad@foo.test>`
        and the email.test.ts `not.toHaveBeenCalled` failure); (5) `git status --short` empty + restored PASS, all four
        SEC1 cases (paste both)
[ ] 16. (we do this) after our merge into hotfix/sec1: the hotfix/sec1 pipeline is green; staging proof happens after
        later SEC-1 phases, not for this pack alone
```

## 9. What "done" means
All of these are true:
- the MR is open from `sec1/p1-rule-transport` to `hotfix/sec1`;
- its pipeline is green on the head SHA;
- card lines 1-15 are filled with pasted evidence;
- `docs/sec1/SEC-1-PROOF.md` is committed and names the checkpoint SHA;
- no file outside §3 is changed (except ones listed on card line 12 under the fixture rule).

A half-done MR, or an MR without the pasted evidence, is not done: the review job marks it CHANGES NEEDED.

## If you get stuck
- **If a line number in this pack doesn't match the file:** search for the quoted code text instead, then carry on. Line
  numbers can drift; the code text is the source of truth.
- **If `git push gitlab ac3ac9f5...:refs/heads/hotfix/sec1` is rejected** (permissions or a protected branch): stop.
  Don't create any other branch, and don't branch from `main` or `next` instead. Post the exact error to us.
- **If `hotfix/sec1` already exists but the lineage check or the BASE-OK check fails:** stop and post the
  `git ls-remote`, `git rev-parse` and `git log` output to us. If our start message names no approved base SHA, don't
  start; ask for it.
- **If `sec1-transport.test.ts` part B fails because `sent` stays empty** (the global nodemailer mock wasn't
  replaced), add `vi.doUnmock("nodemailer");` as the first line inside `loadEmailWithCapture`, just before
  `vi.resetModules()`, and rerun. Note it on the card.
- **If TypeScript rejects `vi.stubEnv("VITEST", undefined)`** (or the `DISABLE_EMAILS` ones): use `""` instead of
  `undefined`. `Boolean("")` is false and `"" !== "true"`, so the behaviour is the same. Note it on the card.
- **If a required check fails after a real attempt** (a test, lint, tsc, build or the pipeline):
  - commit and push what you have, and mark the MR BLOCKED (put `BLOCKED:` at the start of the title and keep it Draft);
  - in the MR description, paste the failure (exact test or command and its full error output) and your attempted
    diagnosis;
  - keep diagnosing within this pack's scope.

  Do not advance to a dependent pack or apply `status::ready-to-merge`. BLOCKED is incomplete and must never merge.
  We answer on the MR.
- Don't change the design to make a test pass: not the rejection set, not the two export names, not the four test
  names, not the order in `safeSendMail`, not the fixture rule.
- Don't touch the OTP send route, `otp.ts` or the member-facing messages; they are the next pack.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Checked read-only at `ac3ac9f5` (`git show` / `git grep`); nothing was run. Revised after Sol's review.

1. **Reserved-domain exclusions in the shared rule.** Moving reserved-domain exclusions into the shared rule is
   expressly required by v6; its OTP effects are intended. (At `ac3ac9f5` the patterns lived only in `email.ts:20-23`,
   which is why the fixture repairs in §5c-§5d exist.)
2. **Admin notification recipients.** §4d now keeps the usable entries of mixed lists (the old `isDummyEmail` guards
   sent nothing for `PROFILE_SUBMISSION_NOTIFY_EMAIL="owner@company.co.in,bad@foo.test"`; the settings email had the
   same problem). One thing remains for release: an env value in display-name form (`"Ops" <ops@x.in>`) is unusable
   under the single syntax check and is dropped. Check the prod and staging values of `PROFILE_SUBMISSION_NOTIFY_EMAIL`,
   `CHAPTER_SETTINGS_NOTIFY_EMAIL` and `FETCH_FAILURE_ALERT_EMAIL` before release. (`FETCH_ALERT_RECIPIENT` has no
   precheck; only the transport filters it.)
3. **The T2b file list is incomplete.** Files that also break, beyond the four T2b files:
   `src/app/api/profile/upload/s4-3-svg.test.ts`, `src/lib/__tests__/s4-3-upload-svg.test.ts` (not in the FACTS file),
   `src/app/api/profile/[token]/otp-boundary.test.ts`, and the non-test helper `src/test/svg-encoding-fixture.ts:50`
   (its grant hashes `fixture@example.test`). Two FACTS candidates do **not** break and are left alone:
   `src/app/api/profile/[token]/route.test.ts` and the draft `route.test.ts` (both mock `requireProfileAccess` and never
   check the recipient). `profile-access.test.ts` and `profile-access-grant-service.test.ts` never call the wrapper.
   `FORM_TEST` changes are tidy-up only (fake server payloads). Sol confirmed the inventory is complete.
4. **T2b "add `otpRequired:true` to successful send fixtures" has no target.** ON is
   `settings: { requireProfileOtp: true }` (send test :36), and :48 already asserts `otpRequired: true`. The pack adds
   nothing.
5. **Repeated fixture strings in expectations.** Updating repeated fixture strings in expectations is already
   permitted by §5c (for example `verify/route.test.ts:57`).
6. **T4 has no v6 test name.** The T3a test (`SEC1 transport parses comma strings and filters each recipient`) is the
   T4 production harness, and the mutation proof runs it together with the T3b test. `TRANSPORT_TEST` holds two tests:
   that one, plus the §4d admin mixed-list test. The admin test's name deliberately has no `SEC1` in it, so the
   `-t SEC1` run selects exactly four cases.
7. **PROOF location and who commits: an intentional override of v6 §5's controller wording.** v6 puts PROOF in the
   planning folder (`detailed/SEC-1-PROOF.md`) and says "the controller owns checkouts, commits and merges". This
   pack keeps PROOF at `docs/sec1/SEC-1-PROOF.md` in the branch, because Khushi can't write to the planning folder, and
   has Khushi create the worktree, commit and push, because that is the owner's current workflow. Review agents review
   and merge. The PROOF can't contain its own SHA, so there are two commits: the code checkpoint, then PROOF only.
   Reconcile v6's wording when v6 is next revised.
8. **Lower-casing in the transport.** Lower-casing follows the chosen normalization contract (v6 T3a "normalize
   survivors"; the same as `codeEmailFor` and the existing prechecks at `email.ts:736`, `:743`).
9. **The 503 / disabled-sending seam that group 2 (SEC1-T6a) needs doesn't exist.**
   - At `ac3ac9f5` nothing exports a kill-switch predicate: `DISABLE_EMAILS` is read only inside `safeSendMail`
     (`email.ts:55`; still true after this pack).
   - `safeSendMail` returns `void` the same way for "sent", "filtered to zero", "kill switch" and "test mode", so the
     route can't tell them apart.
   - `sendOtp` counts the allowance (`otp.ts:24`) and creates the code row (`otp.ts:41`) before mailing (`otp.ts:50`).
     So with `DISABLE_EMAILS=true`, a member uses up an allowance and gets a code row, but no mail.
   - Options for pack 03:
     - (a) a pure `export function isEmailSendingDisabled(): boolean` in `email.ts`, also used by `safeSendMail`, which
       the send route checks before `sendOtp` (after the supplied-email and recipient checks, per v6 T6a), returning 503
       with the D2 string;
     - (b) a result-returning `safeSendMail`. Changing its return type would not inherently require changing the nine
       callers that merely await it.
   - Either way the check must come before `sendOtp`'s accounting. Group 1 keeps the kill-switch block byte-identical.
10. **Pushing `hotfix/sec1` starts a `hotfix/*` pipeline.** `build-hotfix` (`.gitlab-ci.yml:332-368`) builds and
    pushes SHA-tagged images (for `ac3ac9f5` that is an already-released SHA), and it fails closed if the
    `NEXT_PUBLIC_ZOHO_*` CI variables are missing. That's harmless but uses the runner. Every review-job merge into
    `hotfix/sec1` also builds candidate images (intended). The MR pipelines also run `npm run test:node`, which no v6
    gate covers.
11. **Base revalidation is a reviewer duty, not Khushi's.** Before issuing the start message, review agents must
    record the approved base SHA and revalidate source, migration inventory and authorization dependencies against the
    post-release base (v6 §2). Reissue the affected proof whenever the base changes. Khushi's §2 steps only verify that
    `hotfix/sec1` has the approved lineage; BASE-OK alone is not enough.
12. **BLOCKED convention.** The pack tells Khushi to mark a blocked MR with a `BLOCKED:` title prefix, keep it Draft,
    and never apply `status::ready-to-merge`. The review job should treat any of those as "never merge, don't start a
    dependent pack".
13. **The syntax check is strict and ASCII-only.** The first version of `MAILBOX_SYNTAX` accepted any run of characters
    that are not whitespace, "@", "," or ";" on each side of the "@" and a dot. Code review showed that wrapped and dotted
    forms (`<bad@foo.test>`, `<sasha.shah@kronos.bni>`, `<seat1@seating.placeholder>`, `bad@foo.test.`) were classified
    as usable and reached the mail transport: the brackets hide the domain suffix from the classifier while still naming a
    mailbox to the mail library, and the trailing dot hides it from the suffix checks. The check now accepts one mailbox
    with ordinary characters and a dotted domain of ASCII letters, digits and inner hyphens, and nothing else (§4a; the
    new cases are in §5a and §5f; the red check is §5h). Unicode/IDN addresses are classified unusable by the stricter
    syntax; accepted for SEC-1. (An internationalized domain written in its ASCII "xn--" form passes, as it is plain
    letters, digits and hyphens.) Still accepted, unchanged from the old rule and outside the copied reserved list: numeric
    domains including loopback (`a@127.0.0.1`), `localhost.localdomain`, `.local`, `.internal`, `home.arpa`, and local parts
    with a leading, trailing or doubled dot (`.a@x.in`, `a..b@x.in`). No parser mismatch: Nodemailer addresses exactly the
    classified string. SMTP acceptance and delivery depend on the configured relay. Candidate for a later SEC pack (for example, reject an all-digit last label).
