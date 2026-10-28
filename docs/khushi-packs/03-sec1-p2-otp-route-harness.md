# Task pack 03: SEC-1 phase 2: the OTP send route rejects before any accounting, plus the real-route harness (SEC1-T6a..T7G)

For: Khushi. Written by the Kronos review session (Opus). Risk: High (the public OTP send endpoint, and the proof
that a bad address never costs a member an allowance or creates a code row). Our review job merges your MR into
`hotfix/sec1` in the next window after review, not into `next` or `main`.

Target: see 00-INDEX.md.

**Start rule:** don't start until our message says **pack 02's MR is merged into `hotfix/sec1`** and names the
`hotfix/sec1` SHA to branch from. Until then, read this pack but don't create branches or push anything.

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see in the
code, follow **"If you get stuck"** at the end; don't guess.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup and pack-02 check | §2 |
| 2 | Write the SEND_TEST tests (T6a, T6b) and the harness (T7a, T7b, T7c); run them on the unchanged route (red receipts) | §5a, §5b, §5c |
| 3 | SEC1-T6a: `isEmailSendingDisabled` in `email.ts`, then the route change | §4a, §4b |
| 4 | Rerun: everything green | §5d |
| 5 | Commit 1 (the checkpoint), then SEC1-T7d route mutation proof and the T4 transport re-proof | §7, §5e, §5f |
| 6 | SEC1-T7G: the gate (four commands) + PROOF section, commit 2, MR | §6, §7 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json`.
  If you ever need to install, it is `npm ci`, never `npm install`.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` the way you do for
  your other worktrees. Don't run a separate install in the worktree. Remove the worktree after the MR merges.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- No SQL, no seed script and no data change against staging or production. No production logins. This pack needs
  neither staging nor production: everything is unit tests on your machine plus the MR pipeline.
- Don't run the whole unit suite locally (this host's capacity rule). The MR pipeline's `unit-tests` job runs it.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts.

## 1. Why
After pack 02, every email goes through one rule (`src/lib/member-access/recipient.ts`) and the mail transport drops
unusable recipients. But the OTP send route still has three problems:
1. **A disabled mailer still costs the member.** With `DISABLE_EMAILS=true`, `sendOtp` counts the allowance
   (`src/lib/otp.ts:24`) and creates a code row (`otp.ts:41`) before the mail call (`otp.ts:50`), and only then does
   `safeSendMail` silently skip sending. The member uses up one of their 3 codes, gets a "code sent" screen, and no mail.
   Nothing in the route can see that sending is off: the kill switch is read privately inside `safeSendMail`.
2. **A supplied email on an OFF chapter gets `200`.** The "OTP recipient is managed by the chapter" check
   (`send/route.ts:57-59`) sits **after** the OFF return (`:51-53`), so an OFF chapter answers `{ otpRequired: false }`
   to a request that tried to pick its own recipient. v6 wants that rejected everywhere.
3. **The member-facing text for an unusable address is not the approved one** (owner decision D2), and no test has
   ever run the **real** route, policy and `sendOtp` together to prove a rejected request touches nothing.

This pack fixes the route (T6a), pins every existing response so nothing else changes (T6b), and builds a permanent
harness in the SEC-1 regression file that runs the real route, the real policy, the real `sendOtp` and the real
`email.ts` against an in-memory database seam (T7a-T7c). Then it proves the harness catches a missing route check by
mutating it (T7d), and gates it all (T7G).

The two approved D2 strings this pack uses (copy them **exactly**, including the full stops):
- Unusable recipient, `400`: `No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help.`
- Sending disabled, `503`: `Verification email is temporarily unavailable. Please try again later or contact your chapter administrator.`

The alternate-address error stays exactly `OTP recipient is managed by the chapter`. The other five D2 strings belong
to the next pack (modal and form); don't add any of them here.

## 2. Branch
```bash
HOTFIX_SHA=<the full SHA named in our start message>
git fetch gitlab
git rev-parse gitlab/hotfix/sec1                       # Must print $HOTFIX_SHA exactly. If the remote has advanced, obtain a replacement start message naming the approved SHA before branching.
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 gitlab/hotfix/sec1 && echo BASE-OK
git log --oneline ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85..gitlab/hotfix/sec1   # only pack 02's commits and our merge of it
git ls-tree --name-only gitlab/hotfix/sec1 src/lib/member-access/ docs/sec1/
git grep -n "export async function safeSendMail" gitlab/hotfix/sec1 -- src/lib/email.ts && echo PACK02-OK
```
The `ls-tree` must list `src/lib/member-access/recipient.ts`, `recipient.test.ts`, `sec1-regression.test.ts`,
`sec1-transport.test.ts` and `docs/sec1/SEC-1-PROOF.md`. If any check fails, stop (see "If you get stuck").

Then create your work branch from it:
```bash
git worktree add .worktrees/sec1-p2-otp-route -b sec1/p2-otp-route gitlab/hotfix/sec1
cd .worktrees/sec1-p2-otp-route
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK
```
- Run every later command inside that worktree.
- **Never** branch from `next` or `main`, and never merge or cherry-pick anything from `next` into this branch.
- If pack 02's worktree (`.worktrees/sec1-p1-rule-transport`) is still there and its MR is merged, remove it now:
  `git worktree remove .worktrees/sec1-p1-rule-transport` (from the main checkout).

## 3. Files you may change (only these 5)
Line numbers are at `ac3ac9f5`. Pack 02 changed only some of them; the "after pack 02" column says what moved.

| # | File | Lines at `ac3ac9f5` | After pack 02 | What |
|---|---|---|---|---|
| 1 | `src/app/api/public/[token]/otp/send/route.ts` | 1-9 (imports), 51-66 (OFF / supplied / recipient) | not touched by pack 02, same lines | §4b |
| 2 | `src/lib/email.ts` | 54-58 (kill-switch block in `safeSendMail`) | pack 02 replaced lines 1-61; the kill-switch block is now about lines 70-74, `safeSendMail` starts about line 42. Search for the text. | §4a |
| 3 | `src/app/api/public/[token]/otp/send/route.test.ts` | 1-2 (imports), 32 (end of `member`), 102 (end of `describe`) | pack 02 changed the strings on lines 30 and 47 only; no line moved | §5a |
| 4 | `src/lib/member-access/sec1-regression.test.ts` | new in pack 02 (does not exist at `ac3ac9f5`) | pack 02's file is the one `describe("SEC-1 regression")` | §5b, §5c: you replace the whole file; pack 02's test stays word for word |
| 5 | `docs/sec1/SEC-1-PROOF.md` | new in pack 02 | pack 02's group-1 proof | append a group-2 section (§6) |

Don't touch: `src/lib/otp.ts`, `src/lib/member-access/recipient.ts`, `src/lib/profile-otp-policy.ts`,
`src/test/sec1-recipient-cases.ts`, `src/app/api/public/[token]/otp/verify/route.ts` (and its test), `OtpModal.tsx`,
`ProfileForm.tsx`, any email template text, any other part of `email.ts`, Prisma, `vitest.config.ts`, `package.json`.
Don't change the OTP limits, the code algorithm or the 429/500 texts.

New test names must be exactly as written below (later packs and the acceptance card search for them).

## 4. The exact code

### 4a. `src/lib/email.ts`: one exported kill-switch predicate (SEC1-T6a)
Add this function **directly above** `export async function safeSendMail(`:

```ts
/**
 * SEC-1: the one reading of the DISABLE_EMAILS kill switch. Read at call time,
 * not at import. The OTP send route checks it before sendOtp, so a disabled
 * mailer never uses up an allowance or creates a code row.
 */
export function isEmailSendingDisabled(): boolean {
  return process.env.DISABLE_EMAILS === "true";
}
```

Then, inside `safeSendMail`, change exactly one line:
```ts
// before
  if (process.env.DISABLE_EMAILS === "true") {
// after
  if (isEmailSendingDisabled()) {
```

Rules this code must keep (the review checks each one):
- `safeSendMail` keeps its exact signature and its `Promise<void>` return type. Don't make it return a result.
- The order inside `safeSendMail` is unchanged: (1) test-mode early return, (2) recipient filter, (3) kill switch,
  (4) send. The log line `[EMAIL] Email dispatch disabled via DISABLE_EMAILS` stays.
- Only exact `"true"` disables (same meaning as before; T6b pins it).
- After this, `process.env.DISABLE_EMAILS` appears exactly once in `src` outside tests: inside `isEmailSendingDisabled`.
- Nothing else in `email.ts` changes.

### 4b. `src/app/api/public/[token]/otp/send/route.ts` (SEC1-T6a)
**1. Imports.** Below line 6 (`import { resolvePublicProfileAliasForScopedMember } ...`) add:
```ts
import { isEmailSendingDisabled } from "@/lib/email";
```
Then, below line 8 (`import { requirePublicPin } from "@/lib/public-pin";`), add a blank line and:
```ts
// SEC-1 / owner decision D2: approved member-facing copy. Not exported:
// a Next.js route file may export only its handlers.
const UNUSABLE_RECIPIENT_ERROR =
  "No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help.";
const SENDING_DISABLED_ERROR =
  "Verification email is temporarily unavailable. Please try again later or contact your chapter administrator.";
```

**2. The checks.** Replace lines 51-66 (from `if (!getProfileOtpPolicy(chapter.settings).required) {` down to the
closing `}` of the `if (!recipient) { ... }` block, just above the blank line before `try {`) with:

```ts
  // The server is the only recipient authority. Supplying an address is not
  // an alternate recovery path and must never change who receives the code.
  // SEC-1: rejected for ON and OFF chapters alike, so it runs before the OFF return.
  if (body?.email !== undefined) {
    return NextResponse.json({ error: "OTP recipient is managed by the chapter" }, { status: 400 });
  }

  if (!getProfileOtpPolicy(chapter.settings).required) {
    return NextResponse.json({ otpRequired: false });
  }

  // SEC-1: both rejections below happen before sendOtp, so they use up no
  // allowance, create no code row and send no mail.
  const recipient = resolveTrustedProfileOtpRecipient(member.email);
  if (!recipient) {
    return NextResponse.json({ error: UNUSABLE_RECIPIENT_ERROR }, { status: 400 });
  }
  if (isEmailSendingDisabled()) {
    return NextResponse.json({ error: SENDING_DISABLED_ERROR }, { status: 503 });
  }
```

Everything else in the file stays exactly as it is: lines 1-49 (token 404, PIN 401, memberId 400, member 404, alias
409 **before** the status 404, status 404), the `try { await sendOtp(...) } catch` block with its 429 and 500, and the
mask and the final `{ otpRequired: true, maskedEmail }`.

Rules this code must keep (the review checks each one):
- Final order: token, PIN, memberId, member, alias, status, **supplied email**, **OFF return**, **unusable recipient
  400**, **sending disabled 503**, `sendOtp`, 429/500, success.
- Both new responses are **error-only**: `{ error }` and nothing else (no `otpRequired`, no `maskedEmail`).
- The recipient still comes from `resolveTrustedProfileOtpRecipient(member.email)` (after pack 02 it delegates to
  `codeEmailFor`). Don't add a second check, and don't read `body.email` anywhere else.
- The two D2 constants are **not** exported (an extra export from a route file fails `npm run build`).
- `sendOtp`, its arguments and its error handling are unchanged.

## 5. The exact tests

### 5a. T6a + T6b: `src/app/api/public/[token]/otp/send/route.test.ts`
1. **Import.** Below line 1 add:
   ```ts
   import { SEC1_UNUSABLE_EMAILS } from "@/test/sec1-recipient-cases";
   ```
2. **Constants.** Directly below the `const member = { ... };` block (ends on line 32 at `ac3ac9f5`; 33 after step 1)
   add:
   ```ts
   const UNUSABLE_RECIPIENT_ERROR = "No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help.";
   const SENDING_DISABLED_ERROR = "Verification email is temporarily unavailable. Please try again later or contact your chapter administrator.";
   ```
3. **The existing `beforeEach`.** Immediately after `vi.clearAllMocks()` in the existing `beforeEach`, add:
   ```ts
   vi.mocked(sendOtp).mockReset().mockResolvedValue(undefined);
   vi.stubEnv("DISABLE_EMAILS", "");
   ```
   Keep the seven existing test bodies unchanged.
4. **Two new tests.** Add both inside `describe("POST /api/public/:token/otp/send", ...)`, just above its closing
   `});` (the last line of the file). Leave the seven existing tests exactly as pack 02 left them.

```ts
  it("SEC1 route rejects before sendOtp", async () => {
    // A. Every unusable stored email: the approved 400, an error-only body, and sendOtp is never called.
    for (const email of SEC1_UNUSABLE_EMAILS) {
      vi.mocked(sendOtp).mockClear();
      vi.mocked(prisma.member.findFirst).mockResolvedValue({ ...member, email } as never);
      const res = await POST(makeRequest({ memberId: MEMBER_ID }), params);
      const label = `stored email ${String(JSON.stringify(email))}`;
      expect(res.status, label).toBe(400);
      expect(await res.json(), label).toEqual({ error: UNUSABLE_RECIPIENT_ERROR });
      expect(sendOtp, label).not.toHaveBeenCalled();
    }

    // B. Sending disabled, usable stored email, ON: the approved 503, error-only, no sendOtp.
    vi.mocked(sendOtp).mockClear();
    vi.mocked(prisma.member.findFirst).mockResolvedValue(member as never);
    vi.stubEnv("DISABLE_EMAILS", "true");
    const disabled = await POST(makeRequest({ memberId: MEMBER_ID }), params);
    expect(disabled.status).toBe(503);
    expect(await disabled.json()).toEqual({ error: SENDING_DISABLED_ERROR });
    expect(sendOtp).not.toHaveBeenCalled();

    // C. The unusable-recipient check runs before the kill switch.
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ ...member, email: "sasha.shah@kronos.bni" } as never);
    const both = await POST(makeRequest({ memberId: MEMBER_ID }), params);
    expect(both.status).toBe(400);
    expect(await both.json()).toEqual({ error: UNUSABLE_RECIPIENT_ERROR });
    expect(sendOtp).not.toHaveBeenCalled();

    // D. A supplied email is rejected before the OFF return (before SEC-1 it got 200 { otpRequired: false }).
    vi.stubEnv("DISABLE_EMAILS", "");
    vi.mocked(prisma.member.findFirst).mockResolvedValue(member as never);
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: CHAPTER_ID, name: "Kronos", settings: {} } as never));
    const offSupplied = await POST(makeRequest({ memberId: MEMBER_ID, email: "owner@company.co.in" }), params);
    expect(offSupplied.status).toBe(400);
    expect(await offSupplied.json()).toEqual({ error: "OTP recipient is managed by the chapter" });
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("SEC1 route preserves valid send and failure responses", async () => {
    const ON = withTestPublicPin({ id: CHAPTER_ID, name: "Kronos", settings: { requireProfileOtp: true } } as never);
    const send = (body: Record<string, unknown> = { memberId: MEMBER_ID }) => POST(makeRequest(body), params);

    // 1. ON success: the stored email is trimmed and lower-cased before sendOtp; the mask is made by the server.
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ ...member, email: "  Real@Company.co.in " } as never);
    const ok = await send();
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ otpRequired: true, maskedEmail: "re**@company.co.in" });
    expect(sendOtp).toHaveBeenCalledTimes(1);
    expect(sendOtp).toHaveBeenCalledWith(MEMBER_ID, "real@company.co.in", "Sasha Goyal");

    // 2. Only the exact value "true" disables sending (unchanged DISABLE_EMAILS meaning).
    for (const value of ["false", "TRUE", "1", ""]) {
      vi.mocked(sendOtp).mockClear();
      vi.stubEnv("DISABLE_EMAILS", value);
      const res = await send();
      expect(res.status, `DISABLE_EMAILS=${value}`).toBe(200);
      expect(sendOtp, `DISABLE_EMAILS=${value}`).toHaveBeenCalledTimes(1);
    }
    vi.stubEnv("DISABLE_EMAILS", "");

    // 3. OFF (missing key, and explicit false): no code, no send.
    for (const settings of [{}, { requireProfileOtp: false }]) {
      vi.mocked(sendOtp).mockClear();
      vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: CHAPTER_ID, name: "Kronos", settings } as never));
      const res = await send();
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ otpRequired: false });
      expect(sendOtp).not.toHaveBeenCalled();
    }

    // 4. A supplied email on ON and on OFF: the unchanged alternate-address error, no send.
    for (const settings of [{ requireProfileOtp: true }, {}]) {
      vi.mocked(sendOtp).mockClear();
      vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({ id: CHAPTER_ID, name: "Kronos", settings } as never));
      const res = await send({ memberId: MEMBER_ID, email: "owner@company.co.in" });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "OTP recipient is managed by the chapter" });
      expect(sendOtp).not.toHaveBeenCalled();
    }
    vi.mocked(resolveChapterByToken).mockResolvedValue(ON);

    // 5. Sending disabled on ON: 503, no send.
    vi.mocked(sendOtp).mockClear();
    vi.stubEnv("DISABLE_EMAILS", "true");
    const disabled = await send();
    expect(disabled.status).toBe(503);
    expect(await disabled.json()).toEqual({ error: SENDING_DISABLED_ERROR });
    expect(sendOtp).not.toHaveBeenCalled();
    vi.stubEnv("DISABLE_EMAILS", "");

    // 6. Rate limit thrown by sendOtp: 429 with sendOtp's own message (accounting stays inside sendOtp).
    vi.mocked(sendOtp).mockClear();
    vi.mocked(sendOtp).mockRejectedValueOnce(new Error("Too many verification codes requested. Please try again later."));
    const limited = await send();
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: "Too many verification codes requested. Please try again later." });
    expect(sendOtp).toHaveBeenCalledTimes(1);

    // 7. Any other sender failure (SMTP): the unchanged 500 text.
    vi.mocked(sendOtp).mockClear();
    vi.mocked(sendOtp).mockRejectedValueOnce(new Error("SMTP connection refused"));
    const failed = await send();
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: "Failed to send verification email. Please check your email configuration or try again." });
    expect(sendOtp).toHaveBeenCalledTimes(1);
  });
```

Notes:
- **Never call `vi.unstubAllEnvs()` inside a test.** It also removes the `APP_SECRET` the PIN fixture stubs, and every
  later request in that test gets `401`. Set `DISABLE_EMAILS` back with `vi.stubEnv("DISABLE_EMAILS", "")` as above.
- The `500` case prints `Failed to send OTP email:` to the console. That is expected.
- Why `"re**@company.co.in"`: the route's mask keeps the first two characters and stars the rest of the local part
  (up to 5 stars). `real` gives `re` + `**`.

### 5b. T7a: the real-route harness, in `src/lib/member-access/sec1-regression.test.ts`
Replace the **whole** file with the content of §5b + §5c below, in that order, as one file. Pack 02's
`describe("SEC-1 regression")` test is in it **word for word** (only its import line gains `beforeEach` and `vi`).
Never delete a case from this file (it is the permanent SEC-1 regression file).

What is real and what is replaced:
- **Real:** the send route, `profile-otp-policy.ts`, `member-access/recipient.ts`, `public-pin.ts` (through the same
  signed-cookie fixture SEND_TEST uses), `otp.ts` (`sendOtp`, `generateOtp`, `hashOtp`) and `email.ts`
  (`sendOtpEmail`, `safeSendMail`, the recipient filter, `isEmailSendingDisabled`).
- **Replaced, explicitly:** `@/lib/prisma` (an in-memory seam whose `profileOtp.count` / `profileOtp.create` calls are
  counted), `@/lib/public-token` (returns the test chapter), `@/lib/profile-consolidation-route-adapter` (returns the
  test alias decision), and `nodemailer` (a capture).
- `otp.ts` imports prisma as the **default** export and the route as the **named** `prisma`: the seam provides both,
  pointing at one object.
- The capture's `sendMail` is a `vi.fn` **on purpose**. Under Vitest a non-mock transport makes `safeSendMail` return
  early (its test-mode guard), and then every "zero mail" check would pass for the wrong reason. Pack 02's
  `sec1-transport.test.ts` already proves the production (non-mock) path. Here the usable control proves that the
  capture really receives mail.

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { codeEmailFor, isUnusableMemberEmail } from "@/lib/member-access/recipient";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import { SEC1_UNUSABLE_EMAILS, SEC1_USABLE_EMAILS } from "@/test/sec1-recipient-cases";
import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
import { createSignedPublicPinCookie, getPublicPinCookieName } from "@/lib/public-pin";
import { hashOtp } from "@/lib/otp";
import { POST } from "@/app/api/public/[token]/otp/send/route";

// ---------------------------------------------------------------------------
// SEC1-T7a seams. Everything not replaced here is the real implementation.
// ---------------------------------------------------------------------------

/** In-memory Prisma seam. Plain functions (not vi.fn): `calls` is the observable accounting record. */
const seam = vi.hoisted(() => {
  type OtpRow = { id: string; memberId: string; codeHash: string; expiresAt: Date; email: unknown; createdAt: Date };
  const state = { members: [] as Record<string, unknown>[], otpRows: [] as OtpRow[] };
  const calls = { count: 0, create: 0 };
  const db = {
    member: {
      // Honours the route's where-shape { id, chapterId }.
      findFirst: async ({ where }: { where: { id: string; chapterId: string } }) =>
        state.members.find((m) => m.id === where.id && m.chapterId === where.chapterId) ?? null,
    },
    profileOtp: {
      // Honours sendOtp's where-shape { memberId, createdAt: { gte } }.
      count: async ({ where }: { where: { memberId: string; createdAt: { gte: Date } } }) => {
        calls.count += 1;
        return state.otpRows.filter((r) => r.memberId === where.memberId && r.createdAt >= where.createdAt.gte).length;
      },
      create: async ({ data }: { data: { memberId: string; codeHash: string; expiresAt: Date; email: unknown } }) => {
        calls.create += 1;
        const row: OtpRow = { ...data, id: `otp-${state.otpRows.length + 1}`, createdAt: new Date() };
        state.otpRows.push(row);
        return row;
      },
    },
  };
  function reset() {
    state.members.length = 0;
    state.otpRows.length = 0;
    calls.count = 0;
    calls.create = 0;
  }
  return { state, calls, db, reset };
});
// otp.ts uses the DEFAULT export, the route the NAMED one: both are the same seam object.
vi.mock("@/lib/prisma", () => ({ prisma: seam.db, default: seam.db }));

/** Explicit stand-ins for the chapter lookup and the alias decision. */
const ext = vi.hoisted(() => ({
  chapter: null as Record<string, unknown> | null,
  alias: { kind: "RETAIN_SOURCE" } as Record<string, unknown>,
  aliasCalls: 0,
}));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: async () => ext.chapter }));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({
  resolvePublicProfileAliasForScopedMember: async () => {
    ext.aliasCalls += 1;
    return ext.alias;
  },
}));

/** Transport capture. vi.fn ON PURPOSE (see the pack): a non-mock transport hits the test-mode return under Vitest. */
const mail = vi.hoisted(() => ({ sent: [] as { to: unknown; subject: string; html: string }[] }));
vi.mock("nodemailer", () => {
  const transport = {
    sendMail: vi.fn(async (options: { to: unknown; subject: string; html: string }) => {
      mail.sent.push({ to: options.to, subject: options.subject, html: options.html });
      return { messageId: "sec1-route-harness" };
    }),
  };
  return { default: { createTransport: () => transport }, createTransport: () => transport };
});

// ---------------------------------------------------------------------------
// Pack 02 (SEC1-T2a). Later SEC packs ADD cases to this file; never delete one.
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// SEC1-T7a..T7c: the real OTP send route.
// ---------------------------------------------------------------------------
const TOKEN = "kronos";
const CHAPTER_ID = "chapter-sec1";
const OTHER_CHAPTER_ID = "chapter-other";
const MEMBER_ID = "member-sec1";
const FOREIGN_MEMBER_ID = "member-foreign";
const SEND_URL = `http://localhost/api/public/${TOKEN}/otp/send`;

const UNUSABLE_RECIPIENT_ERROR = "No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help.";
const SENDING_DISABLED_ERROR = "Verification email is temporarily unavailable. Please try again later or contact your chapter administrator.";
const MANAGED = { error: "OTP recipient is managed by the chapter" };
const NOT_FOUND = { error: "Member not found" };
const PIN_REQUIRED = { error: "PIN authentication required" };
const CANONICAL = { kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member", sourceProfileId: "source-profile" };
const CANONICAL_BODY = {
  error: "This profile has moved to its canonical member record",
  canonicalUrl: "/profile/canonical/member",
  requiresCanonicalOtpReverification: true,
};

const baseMember = {
  id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE", email: "owner@company.co.in",
  firstName: "Sasha", lastName: "Goyal",
};

// Real PIN check: requests carry a cookie signed by the real public-pin code (same fixture as SEND_TEST).
const AuthorizedNextRequest = publicPinTestRequest(CHAPTER_ID);

function requestInit(body: unknown) {
  return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}
function sendRequest(body: unknown = { memberId: MEMBER_ID }): NextRequest {
  return new AuthorizedNextRequest(SEND_URL, requestInit(body));
}
function noPinRequest(body: unknown = { memberId: MEMBER_ID }): NextRequest {
  return new NextRequest(SEND_URL, requestInit(body));
}
function otherChapterPinRequest(body: unknown = { memberId: MEMBER_ID }): NextRequest {
  const request = new NextRequest(SEND_URL, requestInit(body));
  request.cookies.set(getPublicPinCookieName(CHAPTER_ID), createSignedPublicPinCookie(OTHER_CHAPTER_ID));
  return request;
}
function setChapter(settings: Record<string, unknown>) {
  ext.chapter = withTestPublicPin({ id: CHAPTER_ID, name: "Kronos", settings });
}
/** The scoped member (with overrides) plus a real row in ANOTHER chapter, so "foreign" is not just "absent". */
function seed(overrides: Record<string, unknown> = {}) {
  seam.state.members.length = 0;
  seam.state.members.push(
    { ...baseMember, ...overrides },
    { ...baseMember, id: FOREIGN_MEMBER_ID, chapterId: OTHER_CHAPTER_ID },
  );
}
/** A clean case: empty seam and capture, ON chapter, usable member, alias retained, sending enabled. */
function fresh() {
  seam.reset();
  mail.sent.length = 0;
  ext.alias = { kind: "RETAIN_SOURCE" };
  ext.aliasCalls = 0;
  setChapter({ requireProfileOtp: true });
  seed();
  vi.stubEnv("DISABLE_EMAILS", "");
}
/** Runs the real route. A crash is returned, not thrown, so accounting assertions still run first (T7d). */
async function runSend(request: NextRequest = sendRequest()) {
  try {
    const response = await POST(request, { params: Promise.resolve({ token: TOKEN }) });
    return { status: response.status, body: (await response.json()) as unknown, thrown: undefined as unknown };
  } catch (thrown) {
    return { status: -1, body: undefined as unknown, thrown };
  }
}

describe("SEC-1 route harness (real send route, policy, sendOtp and email.ts)", () => {
  beforeEach(fresh);

  it("SEC1 route harness sends one code to a usable stored email", async () => {
    seed({ email: "  Real@Company.co.in " });
    const result = await runSend();

    expect(result.thrown).toBeUndefined();
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ otpRequired: true, maskedEmail: "re**@company.co.in" });
    // One simulated creation, through the real sendOtp.
    expect(seam.calls).toEqual({ count: 1, create: 1 });
    expect(seam.state.otpRows).toHaveLength(1);
    expect(seam.state.otpRows[0]).toMatchObject({ memberId: MEMBER_ID, email: "real@company.co.in" });
    // One message, to the normalized stored address only.
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({ to: "real@company.co.in", subject: "Your Profile Verification Code" });
    // The code in the message is the one whose hash was stored (real generateOtp + hashOtp).
    const code = />\s*(\d{6})\s*<\/span>/.exec(mail.sent[0].html)?.[1];
    expect(code).toMatch(/^\d{6}$/);
    expect(hashOtp(code as string)).toBe(seam.state.otpRows[0].codeHash);
  });
```
(The file continues in §5c. Don't close this `describe` yet.)

### 5c. T7b + T7c: the rest of the same file
```ts
  it("SEC1 route with real sendOtp creates zero rows for unusable email", async () => {
    for (const email of SEC1_UNUSABLE_EMAILS) {
      fresh();
      seed({ email });
      const result = await runSend();
      const label = `stored email ${String(JSON.stringify(email))}`;
      // Order matters (T7d): the mail check passes first, proving the transport suppressed the send,
      // and then the accounting checks catch a route that let the request through.
      expect(mail.sent, `${label}: no OTP mail`).toHaveLength(0);
      expect(seam.calls.count, `${label}: unusable recipient must not reach OTP accounting`).toBe(0);
      expect(seam.calls.create, `${label}: unusable recipient must not create an OTP row`).toBe(0);
      expect(result.thrown, label).toBeUndefined();
      expect(result.status, label).toBe(400);
      expect(result.body, label).toEqual({ error: UNUSABLE_RECIPIENT_ERROR });
    }

    // Usable control in the same test, so it can't pass with a route that rejects everything.
    fresh();
    const control = await runSend();
    expect(control.status).toBe(200);
    expect(seam.calls).toEqual({ count: 1, create: 1 });
    expect(mail.sent).toHaveLength(1);
  });

  it("SEC1 route authorization matrix", async () => {
    type MatrixCase = {
      name: string;
      arrange?: () => void;
      request?: () => NextRequest;
      status: number;
      body: unknown;
    };
    const cases: MatrixCase[] = [
      // PIN (real public-pin code)
      { name: "no PIN cookie", request: () => noPinRequest(), status: 401, body: PIN_REQUIRED },
      { name: "PIN cookie signed for another chapter", request: () => otherChapterPinRequest(), status: 401, body: PIN_REQUIRED },
      { name: "wrong PIN is checked before the member", request: () => noPinRequest({ memberId: FOREIGN_MEMBER_ID }), status: 401, body: PIN_REQUIRED },
      // chapter, memberId, member scope, status
      { name: "unknown chapter token", arrange: () => { ext.chapter = null; }, status: 404, body: { error: "Invalid token" } },
      { name: "missing memberId", request: () => sendRequest({}), status: 400, body: { error: "memberId is required" } },
      { name: "foreign member (row exists in another chapter)", request: () => sendRequest({ memberId: FOREIGN_MEMBER_ID }), status: 404, body: NOT_FOUND },
      { name: "inactive member", arrange: () => seed({ status: "INACTIVE" }), status: 404, body: NOT_FOUND },
      // alias (409 comes before the status check, unchanged)
      { name: "canonical alias", arrange: () => { ext.alias = CANONICAL; }, status: 409, body: CANONICAL_BODY },
      { name: "canonical alias is checked before inactive status", arrange: () => { ext.alias = CANONICAL; seed({ status: "INACTIVE" }); }, status: 409, body: CANONICAL_BODY },
      // OFF
      { name: "OFF chapter (no key)", arrange: () => setChapter({}), status: 200, body: { otpRequired: false } },
      { name: "OFF chapter (explicit false)", arrange: () => setChapter({ requireProfileOtp: false }), status: 200, body: { otpRequired: false } },
      { name: "OFF chapter with sending disabled", arrange: () => { setChapter({}); vi.stubEnv("DISABLE_EMAILS", "true"); }, status: 200, body: { otpRequired: false } },
      // supplied email
      { name: "supplied email, ON", request: () => sendRequest({ memberId: MEMBER_ID, email: "owner@company.co.in" }), status: 400, body: MANAGED },
      { name: "supplied email, OFF (new in SEC-1)", arrange: () => setChapter({}), request: () => sendRequest({ memberId: MEMBER_ID, email: "owner@company.co.in" }), status: 400, body: MANAGED },
      { name: "inactive status is checked before a supplied email", arrange: () => seed({ status: "INACTIVE" }), request: () => sendRequest({ memberId: MEMBER_ID, email: "owner@company.co.in" }), status: 404, body: NOT_FOUND },
      { name: "supplied email is checked before an unusable stored email", arrange: () => seed({ email: "sasha.shah@kronos.bni" }), request: () => sendRequest({ memberId: MEMBER_ID, email: "owner@company.co.in" }), status: 400, body: MANAGED },
      // disabled sending (new in SEC-1)
      { name: "sending disabled, ON (new in SEC-1)", arrange: () => vi.stubEnv("DISABLE_EMAILS", "true"), status: 503, body: { error: SENDING_DISABLED_ERROR } },
      { name: "unusable stored email is checked before sending disabled", arrange: () => { seed({ email: "sasha.shah@kronos.bni" }); vi.stubEnv("DISABLE_EMAILS", "true"); }, status: 400, body: { error: UNUSABLE_RECIPIENT_ERROR } },
    ];

    for (const c of cases) {
      fresh();
      c.arrange?.();
      const result = await runSend(c.request ? c.request() : sendRequest());
      expect(result.thrown, c.name).toBeUndefined();
      expect(result.status, c.name).toBe(c.status);
      expect(result.body, c.name).toEqual(c.body);
      expect(seam.calls, `${c.name}: no OTP accounting`).toEqual({ count: 0, create: 0 });
      expect(mail.sent, `${c.name}: no mail`).toHaveLength(0);
      if (c.name.startsWith("foreign member")) {
        expect(ext.aliasCalls, `${c.name}: no alias lookup before the scope check`).toBe(0);
      }
    }

    // Usable control: the same harness still sends when nothing rejects.
    fresh();
    const control = await runSend();
    expect(control.status).toBe(200);
    expect(seam.calls).toEqual({ count: 1, create: 1 });
    expect(mail.sent).toHaveLength(1);
  });
});
```

Notes:
- `fresh()` runs at the start of every case (and `beforeEach` runs it once more per test). Every case starts from an
  empty seam and an empty capture, so one case's rows can never hit the 3-code limit in the next case.
- The file is a `.ts` test under `src/lib/`, so it runs in the `node` project. Don't rename it.
- `-t 'SEC1 route harness'` selects only the T7a test; `-t 'SEC1 route'` selects T7a, T7b and T7c (and, in a run that
  includes SEND_TEST, the two T6 tests too). That is expected.

### 5d. TDD order and the red receipts (cards lines 7 and 8)
1. Write §5a, §5b and §5c **before** you change `email.ts` or `route.ts`.
2. Run, on the unchanged route (receipt "red"):
   ```bash
   npm run test:unit -- otp/send/route.test.ts src/lib/member-access/sec1-regression.test.ts -t SEC1
   ```
   What we expect (from reading the code, not from a run):
   - `SEC1 route rejects before sendOtp` FAILS in part A: the body is still the old text
     `No trusted email address is available. Please contact your chapter administrator.`
   - `SEC1 route preserves valid send and failure responses` FAILS in step 4 (supplied email on OFF gets `200`).
   - `SEC1 route harness sends one code to a usable stored email` PASSES (the harness works on the old route; that's
     its job).
   - `SEC1 route with real sendOtp creates zero rows for unusable email` FAILS on the body text (status `400` and zero
     accounting already hold for an unusable address; the text is new).
   - `SEC1 route authorization matrix` FAILS at the first new case it reaches (`supplied email, OFF` gets `200`; or
     `sending disabled, ON` gets `200` **with one count and one create**: that's bug 1 from §1, caught).
   - `SEC1 policy and adapter agree` PASSES.

   If something else fails, or one of these doesn't, write that down too; it's useful, not wrong. Copy the output.
3. Make the §4a and §4b changes. Rerun the same command: all 6 pass. Then run both files without `-t`:
   ```bash
   npm run test:unit -- otp/send/route.test.ts src/lib/member-access/sec1-regression.test.ts
   ```
   Expected: 2 files, 13 tests (SEND_TEST 9: 7 old + 2 new; REG 4: 1 from pack 02 + 3 new), all passed.

### 5e. T7d: prove the harness catches a missing route check (do this, then undo it)
Do this **after commit 1** (§7), so `git checkout` can restore the file safely.
1. **Normal run (receipt 1):**
   `npm run test:unit -- src/lib/member-access/sec1-regression.test.ts -t "SEC1 route with real sendOtp"`.
   1 passed. Copy the output.
2. **Mutate:** in `src/app/api/public/[token]/otp/send/route.ts`, comment out **only** the unusable-recipient return:
   ```ts
     // if (!recipient) {
     //   return NextResponse.json({ error: UNUSABLE_RECIPIENT_ERROR }, { status: 400 });
     // }
   ```
3. **Mutated run (receipt 2):** the same command. It must FAIL with the message
   `unusable recipient must not reach OTP accounting` (expected `1` to be `0`). This shows the intended reason: the
   `no OTP mail` check just above it **passed** (the pack-02 transport filter suppressed the send), but the request
   still reached `sendOtp`'s count and create. Copy that output.
   - If it fails with any **other** message (for example a TypeError, or `no OTP mail`), that's not the intended
     reason: stop and report it (see "If you get stuck").
   - Under the mutation, `SEC1 route rejects before sendOtp` in SEND_TEST would also fail. You don't need to run it.
4. **Restore:** `git checkout -- "src/app/api/public/[token]/otp/send/route.ts"`, then `git status --short` must print
   nothing.
5. **Restored run (receipt 3):** the same command; 1 passed again. Copy the output.
6. Never commit the mutated version.

### 5f. T4 re-proof: the transport mutation still works on this pack's `email.ts`
This pack changed one line inside `safeSendMail`, so redo pack 02's §5g on your checkpoint (also after commit 1):
1. **Normal (receipt 1):**
   `npm run test:unit -- src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts -t SEC1`.
   Both SEC1 tests pass.
2. **Mutate:** in `src/lib/email.ts`, comment out only the line
   `.filter((addr) => !isUnusableMemberEmail(addr)) // SEC1 recipient filter`.
3. **Mutated (receipt 2):** the same command FAILS at `reserved-only recipients must never reach the transport`, and
   `SEC1 reserved recipients stay suppressed with mocked transport` fails at `expect(mockSendMail).not.toHaveBeenCalled()`.
4. **Restore:** `git checkout -- src/lib/email.ts`; `git status --short` prints nothing.
5. **Restored (receipt 3):** the same command passes again.

Copy all three outputs.

## 6. Commands: the SEC1-T7G gate (run all four at the checkpoint SHA; each must exit 0)
First confirm both mutations are gone (card line 11):
```bash
git status --short                                                    # prints nothing
git grep -n -F ".filter((addr) => !isUnusableMemberEmail(addr)) // SEC1 recipient filter" -- src/lib/email.ts   # 1 hit, not commented
git grep -n -A2 -F "if (!recipient) {" -- "src/app/api/public/[token]/otp/send/route.ts"                        # the live 400 return
```

Then run each command on its own and write down its exit code (`echo $?` right after it):
```bash
npm run lint
npx tsc --noEmit
npm run test:unit -- src/lib/member-access/ src/lib/__tests__/email.test.ts otp/send/route.test.ts otp/verify/route.test.ts
npm run build
```
- The unfiltered test run must report **6 passed test files** (`Test Files 6 passed (6)`):
  `recipient.test.ts` (1 test), `sec1-regression.test.ts` (4), `sec1-transport.test.ts` (2), `email.test.ts` (11),
  `otp/send/route.test.ts` (9), `otp/verify/route.test.ts` (6): 33 tests, no skipped required cases. (These counts are
  from reading pack 02 and this pack. If pack 02 as merged had different counts, write the real numbers and why.)
- Then add `-t SEC1 --reporter=verbose` to the same test command. It must pass **exactly nine** SEC1 cases (Vitest
  lists the tests excluded by `-t` as skipped; that's expected):

  | # | Test name | File |
  |---|---|---|
  | 1 | `SEC1 rejects literal PLACEHOLDER and fabricated addresses` | `src/lib/member-access/recipient.test.ts` |
  | 2 | `SEC1 policy and adapter agree` | `src/lib/member-access/sec1-regression.test.ts` |
  | 3 | `SEC1 route harness sends one code to a usable stored email` | same |
  | 4 | `SEC1 route with real sendOtp creates zero rows for unusable email` | same |
  | 5 | `SEC1 route authorization matrix` | same |
  | 6 | `SEC1 transport parses comma strings and filters each recipient` | `src/lib/member-access/sec1-transport.test.ts` |
  | 7 | `SEC1 reserved recipients stay suppressed with mocked transport` | `src/lib/__tests__/email.test.ts` |
  | 8 | `SEC1 route rejects before sendOtp` | `src/app/api/public/[token]/otp/send/route.test.ts` |
  | 9 | `SEC1 route preserves valid send and failure responses` | same |

- Don't edit, skip or loosen any test to make the gate pass.

### The PROOF section: append to `docs/sec1/SEC-1-PROOF.md` (commit 2)
Don't change pack 02's group-1 section. Add this at the end, filled in (paste real output; don't summarise it):

```markdown
# SEC-1 group 2 proof (SEC1-T6a..T7G)

- Branch: sec1/p2-otp-route, branched from gitlab/hotfix/sec1 at <SHA> (contains pack 02's merge)
- Base check: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD` -> BASE-OK
- Checkpoint SHA (the code commit every command below ran on): <full 40-char SHA>
- Machine: <...>; `node -v`: <...>

## Gate exits at the checkpoint SHA
| Command | Exit | Last line of output |
|---|---|---|
| npm run lint | 0 | ... |
| npx tsc --noEmit | 0 | ... |
| npm run test:unit -- <the 4 filters from pack 03 §6> | 0 | Test Files 6 passed (6) / Tests N passed (N); no skipped required cases |
| npm run build | 0 | ... |

## Named SEC1 cases (verbose -t SEC1 run)
<the nine-row table from pack 03 §6, each "passed">
Name-filtered run: exactly 9 SEC1 cases passed, 0 failed; the other tests were excluded by `-t` (expected).

## What the harness proves (and what it doesn't)
The real send route, profile-otp-policy, recipient rule, public-pin, sendOtp and email.ts ran against an in-memory
Prisma seam. Unusable and rejected requests made zero `profileOtp.count` and zero `profileOtp.create` calls and
zero transport dispatches; the usable control made one of each. These are seam calls, not committed database rows:
row counts on staging are acceptance-card checks 2-4, done by a human.

## Red receipts (before the route change)
<pasted output of pack 03 §5d step 2>

## T7d receipts (route mutation)
1. Normal run: <pasted>
2. Mutated run (unusable-recipient return commented out): <pasted FAILING output showing "unusable recipient must not reach OTP accounting">
3. Restored run (`git status --short` empty, then): <pasted>

## T4 re-proof receipts (transport mutation on this pack's email.ts)
1. Normal: <pasted>  2. Mutated: <pasted FAILING>  3. Restored: <pasted>

## Both mutations restored
<pasted output of the three commands at the top of pack 03 §6>
```

## 7. Commit, push, MR
Two commits, because the PROOF has to name the SHA of the code it proves:
1. **Commit 1 (the checkpoint):** files 1-4 of §3.
   Message: `fix(sec1): reject unusable or mail-disabled OTP requests before sendOtp; real-route harness (SEC1-T6a..T7d)`.
   Then do §5e, §5f and §6 on this commit.
2. **Commit 2:** only `docs/sec1/SEC-1-PROOF.md`.
   Message: `docs(sec1): SEC-1 group 2 proof at <checkpoint short SHA>`.
   Check `git diff --stat <checkpoint SHA>..HEAD` shows only that one file.

If the gate fails and you fix code, make a new code commit, then redo §5e, §5f and §6 on it. The checkpoint is always
the last code commit.

Push: `git push gitlab sec1/p2-otp-route`.

Open the MR:
- **Source** `sec1/p2-otp-route`, **target `hotfix/sec1`**. The GitLab form defaults to another target branch;
  change it. **Never** `main`, **never** `next`.
- Title: `SEC-1 phase 2: OTP send route rejects before accounting, real-route harness (SEC1-T6a..T7G)`.
- Description: the acceptance card (§8) filled in, then the merge-rules checklist (§8b).
- With glab, if you use it:
  `glab mr create --source-branch sec1/p2-otp-route --target-branch hotfix/sec1 --title "SEC-1 phase 2: OTP send route rejects before accounting, real-route harness (SEC1-T6a..T7G)" --draft`,
  then `glab mr update <MR id> --ready --label status::ready-to-merge` only once every card line you own is complete.

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA** (the PROOF commit);
2. the acceptance card (§8) is in the MR description with every line you own filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR;
4. the merge-rules checklist (§8b) is in the MR description with your lines ticked.

You don't need to ask anyone for a review or an approval. Our review job picks the MR up, runs the independent and
the security review on your exact head SHA, and merges it into `hotfix/sec1` in the next window. If we need changes, we
post them as MR comments tied to a card line; fix them and push. A new push means we review the new head again.
**Do not merge, do not set auto-merge, do not rebase after review starts.**

## 8. Acceptance card (copy into the MR description and fill in every line)
```
PACK 03 (SEC-1 phase 2: OTP route + harness) acceptance card
Start message seen (pack 02 merged into hotfix/sec1): yes/no, link ________
HOTFIX_SHA from the start message: ________   `git rev-parse gitlab/hotfix/sec1` before branching: ________
PACK02-OK printed: yes/no   `git ls-tree --name-only gitlab/hotfix/sec1 src/lib/member-access/ docs/sec1/` (paste): ________
`git log --oneline ac3ac9f5..gitlab/hotfix/sec1` (paste; only pack 02 and its merge): ________
Branched from (gitlab/hotfix/sec1 SHA): ________
Checkpoint SHA (code commit): ________   Head SHA (PROOF commit): ________
Pipeline: #____ success on head: yes/no
[ ] 1. Base: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK` prints BASE-OK (paste)
[ ] 2. MR target is hotfix/sec1 (paste the MR's "into" line); not main, not next
[ ] 3. `git diff --stat gitlab/hotfix/sec1...HEAD` pasted: exactly the 5 files of pack §3
[ ] 4. route.ts: paste `git diff gitlab/hotfix/sec1...HEAD -- "src/app/api/public/[token]/otp/send/route.ts"`.
       Order: supplied email, OFF return, unusable 400, disabled 503, then sendOtp; both new bodies error-only;
       the two D2 constants not exported; nothing else changed
[ ] 5. email.ts: paste `git diff gitlab/hotfix/sec1...HEAD -- src/lib/email.ts` (only the new predicate and the one
       kill-switch line) and `git grep -n -F "process.env.DISABLE_EMAILS" -- src` (exactly 1 hit, in isEmailSendingDisabled)
[ ] 6. D2 text exact: paste `git grep -n -F "No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help." -- src`
       and the same for "Verification email is temporarily unavailable. Please try again later or contact your chapter administrator."
       (each: route.ts, otp/send/route.test.ts, sec1-regression.test.ts)
[ ] 7. Red receipt (pack §5d step 2): the run on the unchanged route, with the failing tests named (paste)
[ ] 8. Green after the change: both files without -t, 13 tests passed (paste)
[ ] 9. T7d receipts: (1) normal PASS, (2) mutated FAIL at "unusable recipient must not reach OTP accounting",
       (3) `git status --short` empty + restored PASS (paste all three)
[ ] 10. T4 re-proof receipts on this checkpoint: normal PASS, mutated FAIL (both SEC1 transport/email messages),
        restored PASS (paste all three)
[ ] 11. Both mutations restored: the three commands at the top of pack §6 (paste)
[ ] 12. Gate at the checkpoint SHA: lint, tsc, test:unit (Test Files 6 passed (6), 33 tests or the explained real
        number, no skipped required cases), build: all exit 0 (paste the last line of each and its exit code)
[ ] 13. Verbose -t SEC1 run: exactly the 9 named cases of pack §6 passed, 0 failed (paste)
[ ] 14. Files outside pack §3 changed: "none" (anything else is BLOCKED, not fixed)
[ ] 15. docs/sec1/SEC-1-PROOF.md has the group-2 section naming the checkpoint SHA, group 1 unchanged, and
        `git diff --stat <checkpoint>..HEAD` shows only that file (paste)
[ ] 16. MR pipeline `unit-tests` (whole suite), `lint-and-typecheck` and `build-verify` green on the head SHA
[ ] 17. (we do this) our checks PASS and Sol PASS on the head SHA, MR mergeable; merged into hotfix/sec1 in the next
        window; hotfix/sec1 pipeline green afterward. Staging proof (acceptance-card checks 2-4) happens after the
        later SEC-1 phases, by a human.
```

### 8b. Merge-rules checklist (from KHUSHI-MERGE-RULES; copy it under the card)
For `hotfix/sec1` the lines marked "(us)" are ours, not yours. Review agents review and merge. For both `next` and
`hotfix/sec1`, these gates replace the per-SHA Sasha approval requirement: pipeline green on the exact head SHA, our
checks PASS, Sol PASS, mergeable, and next window. Every changed head requires fresh review. The requirement to be up to
date with `next` does not apply to `hotfix/sec1`.
```
[ ] Pipeline green on head <sha>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-16 above (tests on my machine + MR pipeline; no staging for this pack)
[ ] status::ready-to-merge label
[ ] (us) Our checks PASS on head <sha>: <links>
[ ] (us) Sol PASS on head <sha>: <link>
[ ] (us) MR mergeable
[ ] (us) Merged in the next window; hotfix/sec1 pipeline green afterward
```

## 9. What "done" means
All of these are true:
- the MR is open from `sec1/p2-otp-route` to `hotfix/sec1`;
- its pipeline is green on the head SHA;
- card lines 1-16 are filled with pasted evidence, and the §8b checklist lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- `docs/sec1/SEC-1-PROOF.md` has the group-2 section and names the checkpoint SHA;
- no file outside §3 is changed.

Anything less is **not done** and not ready to merge: the review job marks it CHANGES NEEDED.

## If you get stuck
- **If a line number in this pack doesn't match the file:** search for the quoted code text instead, then carry on. Line
  numbers can drift; the code text is the source of truth.
- **If `hotfix/sec1` doesn't contain pack 02** (PACK02-OK not printed, files missing from `ls-tree`, or `git rev-parse`
  doesn't match our start message): stop. Don't branch from anything else. Post the outputs of the §2 commands to us.
- **If the harness's usable control sees `count: 1, create: 1` but `mail.sent` stays empty:** first check
  `DISABLE_EMAILS` is stubbed to `""` in `fresh()`, and that the capture's `sendMail` is a `vi.fn` (not a plain
  function). If both are right, the file-level `vi.mock("nodemailer")` isn't replacing the global one: that's BLOCKED
  with the output. Don't switch to a different capture design on your own.
- **If the code regex in T7a finds nothing** (`code` is `undefined`): print `mail.sent[0].html`, find the six-digit
  code inside the `<span>` and adjust only that regex so it captures it. Never change the email template. Note it on
  the card.
- **If TypeScript rejects a seam or fixture type** (for example `withTestPublicPin(...)` in `setChapter`, or the
  `ext.alias` value): add an `as never` cast at that call site only, the way the existing tests do. Don't loosen
  `tsconfig` and don't add `any`.
- **If the T7d mutated run fails for a different reason** than `unusable recipient must not reach OTP accounting`:
  don't change the test order or messages. Paste the output and mark BLOCKED.
- **If a test outside the gate files fails in the MR pipeline:** at `ac3ac9f5` only `otp/send/route.test.ts` imports
  the send route, so we expect none. If one does, don't edit it: BLOCKED with the job log.
- **If a required check fails after a real attempt** (a test, lint, tsc, build or the pipeline):
  Diagnose and fix failures within the five permitted files, then repeat the required receipts at the new checkpoint. If
  an external prerequisite or necessary out-of-scope change prevents completion, push a Draft MR titled `BLOCKED:`,
  include the exact failure and diagnosis, and identify the missing prerequisite. This is an incomplete escalation,
  never a completed handoff.

  Do not start pack 04 or apply `status::ready-to-merge` while it's BLOCKED. BLOCKED is incomplete and never merges.
  We answer on the MR.
- Don't change the design to make a test pass: not the D2 texts, not the check order, not `safeSendMail`'s return
  type, not the five test names, not the seam (what is real and what is replaced).
- Don't touch `OtpModal.tsx`, `ProfileForm.tsx` or the other five D2 messages; they are the next pack.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Checked read-only at `ac3ac9f5` (`git show` / `git grep`) and against pack 02 as written; nothing was run.

1. **Gap numbering.** The brief's "gap 10" (the 503 seam) is **gap 9** in pack 02's current text (gap 10 there is
   the `hotfix/*` pipeline note). Pack 03 implements option (a): exported `isEmailSendingDisabled()` in `email.ts`,
   used by `safeSendMail` and checked in the route after the recipient check and before `sendOtp`.
   `safeSendMail`'s return type is unchanged. This edits one line of the kill-switch block pack 02 kept byte-identical;
   that is intentional.
2. **"Reject null adapter output" (T6a).** The route keeps calling `resolveTrustedProfileOtpRecipient(member.email)`,
   which after pack 02 is a one-line delegate to `codeEmailFor`. Calling `codeEmailFor` directly would be equivalent;
   keeping the wrapper leaves one recipient call site and lets the harness exercise the policy module too.
3. **Supplied email on OFF changes from 200 to 400.** v6 requires it. Verified that the only in-app caller,
   `OtpModal.tsx:46-49`, posts `{ memberId }` only, so no app journey changes; an external client that posts `email`
   to an OFF chapter now gets 400.
4. **The verify route keeps its old text.** `verify/route.ts:69` still returns `400 "No trusted email address is
   available"` on a null recipient. v6 group 2 lists VERIFY_TEST only as a gate file, and D2 names no verify string,
   so it stays. A member normally can't reach verify without a successful send, but the owner may want the D2 text
   there too in a later pack.
5. **Kill-switch scope.** The 503 applies only on the ON path after the recipient check: OFF with
   `DISABLE_EMAILS=true` still returns `{ otpRequired: false }` (no mail involved), and an unusable address gets 400,
   not 503 (v6 order). An SMTP outage is still the old allowance-consuming 500, per v6 T6b "Don't touch SMTP-failure
   allowance accounting".
6. **T7a clarification:** this pack retains real `requirePublicPin` through signed-cookie fixtures; chapter lookup and
   alias decisions are replaced. This intentionally differs from v6's PIN-replacement wording. Implement the supplied
   real-PIN harness without substituting another design.
7. **T7a "isolate transport capture" needs a mock-marked transport.** Under Vitest a non-mock transport hits
   `safeSendMail`'s test-mode return, which would make every zero-mail assertion vacuous. The three route-harness tests
   each contain a usable control observing exactly one dispatch. The policy-and-adapter test checks usable
   normalization without dispatching. The file-level mock-marked capture overrides the global nodemailer mock and
   avoids the test-mode early return.
8. **T7d mutant crashes after `sendOtp`.** With the return commented out, the route calls `sendOtp(..., null, ...)`
   (count, create, then recipient parsing drops the null recipient before dispatch) and then throws on `recipient.replace`. `runSend`
   returns crashes instead of throwing, and the assertions run mail, then count, then create, so the mutant fails at
   `unusable recipient must not reach OTP accounting` (the v6 intended reason) with the mail check visibly passing
   first ("despite transport suppression").
9. **"Confirm both mutations restored" (T7G).** v6 doesn't say whether T4 is re-run. Pack 03 re-runs the T4 receipts
   because it edits `safeSendMail`, and adds grep evidence that both guarded lines are live.
10. **Gate filters are wider than v6 T7G.** v6 lists REG, SEND_TEST and VERIFY_TEST. Pack 03 also runs
    `recipient.test.ts` (through the `src/lib/member-access/` folder filter), `sec1-transport.test.ts` and
    `email.test.ts`, because `email.ts` changes. The expected totals (6 files, 33 tests, 9 SEC1 names) are derived from
    reading pack 02 and this pack, not from a run, and they shift if pack 02 changed in review.
11. **Merge rules vs `hotfix/sec1`.** Review agents review and merge. For both `next` and `hotfix/sec1`, these gates
    replace the per-SHA Sasha approval requirement: pipeline green on the exact head SHA, our checks PASS, Sol PASS,
    mergeable, and next window. Every changed head requires fresh review. The requirement to be up to date with `next`
    does not apply to `hotfix/sec1`.
12. **Mock counts are not SQL proof** (v6 T7b). The PROOF wording says "seam calls, not committed rows". Committed-row
    counts remain the human staging checks 2-4 of `sec1-acceptance-card.md`, whose check-4 commands match this pack's
    file and test names.
13. **PROOF location.** Same intentional override of v6 §5 as pack 02 gap 7: the group-2 proof is appended to
    `docs/sec1/SEC-1-PROOF.md` in the branch, with Khushi committing and our review job merging.
14. **Guard order around alias and status.** v6 says "retain PIN/member/status/alias checks". At `ac3ac9f5` the alias 409 comes
    **before** the inactive-status 404 (`send/route.ts:40-49`); the pack keeps that and pins it in the matrix
    (`canonical alias is checked before inactive status`). If anyone expected status first, that is a separate design
    question, not SEC-1.

