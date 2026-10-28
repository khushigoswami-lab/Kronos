# Task pack 05: SEC-1 phase 4: submitted screen, member confirmation gate and notification recipient tests (SEC1-T11..T12G)

For: Khushi. Written by the Kronos review session (Opus). Risk: Medium (the public profile submission route; the code
change only decides whether one mail call is made, the write path and the transaction are untouched). Our review job
merges your MR into `hotfix/sec1` in the next window after review, not into `next` or `main`.

Target: see 00-INDEX.md

**Start rule:** don't start until our message says **pack 04's MR is merged into `hotfix/sec1`** and names the
`hotfix/sec1` SHA to branch from. Until then, read this pack but don't create branches or push anything.

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see in the
code, follow **"If you get stuck"** at the end; don't guess.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch, base check, baseline test counts | §2 |
| 2 | Write all the tests (T11, T12a, T12b, T12c, T12d); run them on the unchanged screen and route (red receipts) | §5a, §5b, §5c, §5d |
| 3 | SEC1-T11: the submitted-screen text, then SEC1-T12a: the confirmation gate in the route | §4a, §4b |
| 4 | Rerun: everything green, ten new tests | §5d |
| 5 | Commit 1 (the checkpoint), then the SEC1-T12c and SEC1-T12d mutation proofs | §7, §5e, §5f |
| 6 | SEC1-T12G: the gate (four commands), the outcome table and the PROOF section, commit 2, MR | §6, §7 |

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
After packs 02 and 03, one rule (`src/lib/member-access/recipient.ts`) decides which stored addresses are usable, the
mail transport (`safeSendMail`) drops unusable recipients one by one, and the OTP send route rejects before any
accounting. This pack finishes the other two mail paths of a profile submission and the words the member reads:

1. **The submitted screen still makes a promise nothing keeps (T11).** After a successful submit the member reads
   "You'll be notified once it's approved." No code path sends an approval notice: the mail senders have exactly six
   non-test callers (OTP, the profile submit route, chapter settings, fetch alerts, the post-meeting report and chapter
   provisioning, see the table below) and none of them is an approval or review route. The profile submit route sends a
   *submission* confirmation, not an approval, and for a member whose stored address is a placeholder even that
   confirmation cannot be delivered. Owner decision D2 replaces the sentence with one that promises review only.
2. **The route asks for a confirmation to an address the rule rejects (T12a).** In
   `src/app/api/public/[token]/members/[memberId]/profile/route.ts` the confirmation is sent to the raw
   `member.email`, and only the transport (pack 02) stops it. The route already computes the trusted address
   (`const recipient = resolveTrustedProfileOtpRecipient(member.email);`, `recipient` is the trimmed, lower-case address
   or `null`). The decision "no usable address, no confirmation" belongs in the route as well, and the administrator
   notice must not depend on it: the administrator's address is judged on its own, and the member's stored email is
   only text inside that notice.
3. **Nothing pins what happens after the transaction (T12b).** The submission is committed before any mail is tried,
   and each mail is in its own `try`. No test proves that a failing mail cannot undo the success, cannot cause a second
   write, and that a pending update or a replay sends no duplicate notice.
4. **The administrator-list repair has no named SEC1 tests (T12c).** Pack 02 section 4d already changed the four
   precheck guards in `email.ts` from "is ANY entry bad?" to "is at least ONE entry usable?" (so
   `PROFILE_SUBMISSION_NOTIFY_EMAIL="owner@company.co.in,bad@foo.test"` sends to the first address instead of nothing).
   Its one test is deliberately named without `SEC1`, so v6's proof filter `-t 'SEC1 admin'` selects nothing. This pack
   adds the `SEC1 admin ...` tests (missing / default / `disabled` settings, production-shaped comma lists, member email
   as content) and proves them with a mutation. **The `email.ts` code for T12c is pack 02's; this pack does not change
   `email.ts`.**
5. **The member / administrator combinations are not pinned (T12d).** This pack covers valid or invalid member against
   valid or invalid administrator, member-only and administrator-only, mixed comma and array lists and all-invalid
   lists, with exact survivors.

What this pack does **not** do: it changes no mail template text, no sender signature, no transaction code, no outbox or
delivery behaviour, and it adds no approval notice (the promise is removed, not made true).

Every mail sender at `ac3ac9f5`, and what protects it after packs 02 and 03 (for the outcome table in §6; only the
profile route's two calls are edited here):

| Sender (`email.ts`) | Only non-test caller | Protection after packs 02 and 03 | This pack |
|---|---|---|---|
| `sendOtpEmail` | `src/lib/otp.ts` (`sendOtp`) | route rejects unusable address (400) and disabled sending (503) before `sendOtp`; transport filter | none (group 2) |
| `sendProfileSubmissionConfirmationEmail` | profile `route.ts` | transport filter | **route gate (T12a)** |
| `sendProfileSubmissionAdminNotificationEmail` | profile `route.ts` | precheck guard (pack 02 4d) + transport filter | tests only |
| `sendChapterSettingsChangeEmail` | `src/app/api/chapters/[chapterId]/route.ts` (fire and forget) | three precheck guards (pack 02 4d) + transport filter | tests only |
| `sendFetchFailureAlertEmail`, `sendFetchRecoveryAlertEmail`, `sendPostMeetingReportEmail`, `sendChapterProvisionedSetupEmail`, `sendAdminWelcomeEmail` | bni-fetch-alerts, post-meeting distribution, provisioning route, none | transport filter | none |

The approved D2 string this pack uses (copy it **exactly**, including both full stops and the capital letters):
- Submitted screen: `Your profile has been submitted for review. Contact your chapter administrator if you need help.`

## 2. Branch
```bash
HOTFIX_SHA=<the full SHA named in our start message>
git fetch gitlab
git rev-parse gitlab/hotfix/sec1                       # Must print $HOTFIX_SHA exactly. If the remote has advanced, obtain a replacement start message naming the approved SHA before branching.
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 gitlab/hotfix/sec1 && echo BASE-OK
git log --oneline ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85..gitlab/hotfix/sec1   # only packs 02, 03 and 04 and our merges of them
git ls-tree --name-only gitlab/hotfix/sec1 src/lib/member-access/ docs/sec1/
git ls-tree --name-only gitlab/hotfix/sec1 "src/app/profile/[token]/[memberId]/"
git grep -n "export async function safeSendMail" gitlab/hotfix/sec1 -- src/lib/email.ts && echo PACK02-OK
git grep -n "export function isEmailSendingDisabled" gitlab/hotfix/sec1 -- src/lib/email.ts && echo PACK03-OK
git grep -n -F "!hasUsableRecipients(PROFILE_SUBMISSION_NOTIFY_EMAIL)" gitlab/hotfix/sec1 -- src/lib/email.ts && echo ADMIN-GUARD-OK
git grep -n -F "hasUsableRecipients(CHAPTER_SETTINGS_NOTIFY_EMAIL)" gitlab/hotfix/sec1 -- src/lib/email.ts && echo SETTINGS-GUARD-OK
git grep -n "SEC-1 group 3 proof" gitlab/hotfix/sec1 -- docs/sec1/SEC-1-PROOF.md && echo PACK04-OK
```
The first `ls-tree` must list `src/lib/member-access/recipient.ts`, `recipient.test.ts`, `sec1-regression.test.ts`,
`sec1-transport.test.ts` and `docs/sec1/SEC-1-PROOF.md`. The second must list `OtpModal.sec1.test.tsx` (pack 04's new
file). All five `-OK` words must print. If any check fails, stop (see "If you get stuck").

Then check the four text anchors: the first three are in lines this pack edits, the fourth is the test import that pack
04 already added (this pack must not add it again). Each must print a count of exactly `1`:
```bash
git grep -c -F "const recipient = resolveTrustedProfileOtpRecipient(member.email);" gitlab/hotfix/sec1 -- "src/app/api/public/[token]/members/[memberId]/profile/route.ts"
git grep -c -F "if (isCreated) {" gitlab/hotfix/sec1 -- "src/app/api/public/[token]/members/[memberId]/profile/route.ts"
git grep -c -F "You&apos;ll be notified" gitlab/hotfix/sec1 -- "src/app/profile/[token]/[memberId]/ProfileForm.tsx"
git grep -c -F 'from "@/test/sec1-recipient-cases"' gitlab/hotfix/sec1 -- "src/app/api/public/[token]/members/[memberId]/profile/route.test.ts"
```

Then create your work branch from it:
```bash
git worktree add .worktrees/sec1-p4-notifications -b sec1/p4-notifications gitlab/hotfix/sec1
cd .worktrees/sec1-p4-notifications
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK
```
- Run every later command inside that worktree.
- **Never** branch from `next` or `main`, and never merge or cherry-pick anything from `next` into this branch.
- If pack 04's worktree (`.worktrees/sec1-p3-modal-prefill`) is still there and its MR is merged, remove it now:
  `git worktree remove .worktrees/sec1-p3-modal-prefill` (from the main checkout).

**Baseline counts (do this before you edit anything).** Run the four gate files once on the clean branch. They must all
pass; this is also how you find a broken base before you start:
```bash
npm run test:unit -- src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts "[memberId]/ProfileForm.test.tsx" "members/[memberId]/profile/route.test.ts"
```
It must report `Test Files 4 passed (4)`. Each file line ends with `(N tests)`: write down the four N values and the total
(card line 7). Expected baseline if pack 04 merged as written: `sec1-transport.test.ts` 2, `email.test.ts` 11,
`ProfileForm.test.tsx` 33, `profile/route.test.ts` 21 (total 67). Write the real numbers; if they differ, say why. This
pack adds 10 (expected total 77), and everything below is still checked as the **difference** from your measured
baseline. If the baseline is not green, stop: that is BLOCKED (see "If you get stuck").

## 3. Files you may change (only these 6)
Line numbers are at `ac3ac9f5`. Packs 02 and 04 changed some of these files; the "after packs 02-04" column says what
moved. **Search for the quoted text; don't trust a line number.**

| # | File | Lines at `ac3ac9f5` | After packs 02-04 | What |
|---|---|---|---|---|
| 1 | `src/app/profile/[token]/[memberId]/ProfileForm.tsx` | 1009-1012 (the submitted paragraph) | pack 04 edits other parts of this file (modal wiring, OTP state); the paragraph is untouched but its line moved | §4a |
| 2 | `src/app/api/public/[token]/members/[memberId]/profile/route.ts` | 339-362 (the `if (isCreated)` block); `recipient` at 230 | pack 04 adds one import and one helper near the top and edits the GET handler (everything above the `// POST submit profile` comment); the POST handler is untouched but its lines moved | §4b |
| 3 | `src/app/profile/[token]/[memberId]/ProfileForm.test.tsx` | new `describe` after the last line (1452) | pack 02 changed strings on lines 90, 151, 221, 307, 366, 809; pack 04 repairs 26 fixture lines and appends its own `describe` at the end; you only append after it | §5a |
| 4 | `src/app/api/public/[token]/members/[memberId]/profile/route.test.ts` | new `describe` after the last line (298) | pack 02 changed strings on lines 55, 143, 156, 227; pack 04 extends the prisma mock (line 5) and appends its tests at the end; pack 04 also added the `sec1-recipient-cases` import; you only append after its tests | §5b |
| 5 | `src/lib/member-access/sec1-transport.test.ts` | new in pack 02 (does not exist at `ac3ac9f5`) | pack 02's two tests stay word for word; you append a second `describe` | §5c |
| 6 | `docs/sec1/SEC-1-PROOF.md` | new in pack 02 | groups 1-3 sections stay unchanged; append a group-4 section | §6 |

Don't touch: `src/lib/email.ts` (no change in this pack; §5e and §5f edit it temporarily and restore it),
`src/lib/member-access/recipient.ts`, `src/lib/profile-otp-policy.ts`, `src/test/sec1-recipient-cases.ts`,
`src/app/api/public/[token]/otp/**`, `OtpModal.tsx`, any other part of `ProfileForm.tsx` (handlers, state, other texts,
the two buttons), the GET handler and the transaction code of the profile route, `src/lib/profile-preservation.ts`, the
legacy `src/app/api/profile/[token]/route.ts`, any email template text, `docs/ux/**`, Prisma, `vitest.config.ts`,
`package.json`.

New test names must be exactly as written below (the acceptance card and later packs search for them).

## 4. The exact code

### 4a. `ProfileForm.tsx`: the submitted screen (SEC1-T11)
In the `if (sessionStatus === "submitted") {` block, change the paragraph under `Profile Submitted!`.
```tsx
// before
          <p className="text-sm text-muted-foreground mb-6">
            Your profile has been submitted for review. You&apos;ll be notified
            once it&apos;s approved.
          </p>
// after
          <p className="text-sm text-muted-foreground mb-6">
            Your profile has been submitted for review. Contact your chapter
            administrator if you need help.
          </p>
```
Rules this change must keep (the review checks each one):
- Only the two text lines change. The `<p>` tag and its classes, the heading `Profile Submitted!`, the `Update profile`
  button (`onClick={startProfileUpdate}`) and the `Back to Members` button (`router.push(\`/profile/${token}\`)`) are
  untouched.
- The JSX line break is fine: JSX turns the line break into one space, so the rendered sentence is exactly
  `Your profile has been submitted for review. Contact your chapter administrator if you need help.`
- No apostrophe, so no `&apos;`. No other text on the submitted screen changes.

### 4b. `profile/route.ts`: the confirmation gate (SEC1-T12a)
Replace the whole block that starts at the comment `// Only trigger emails when a submission is newly created` and
ends with the closing `}` of `if (isCreated) { ... }` (lines 339-362 at `ac3ac9f5`; just above the comment
`// Wipe any in-progress draft now that the member has submitted.`) with:

```ts
  // Only trigger emails when a submission is newly created (stop pushing emails on updates/resubmissions)
  if (isCreated) {
    // SEC-1: the member confirmation goes only to the address the shared rule accepts.
    // `recipient` (computed above from member.email) is that address, trimmed and
    // lower-case, or null; null means nobody gets a confirmation. This must NOT stop the
    // administrator notice below: that address is judged on its own in email.ts, and the
    // member's stored email is only text inside the notice.
    if (recipient) {
      try {
        await sendProfileSubmissionConfirmationEmail(
          recipient,
          `${member.firstName} ${member.lastName}`,
          chapter.name,
          parsed.data
        );
      } catch (err) {
        console.error("Failed to send profile submission confirmation email:", err);
      }
    }

    try {
      await sendProfileSubmissionAdminNotificationEmail(
        chapter.name,
        `${member.firstName} ${member.lastName}`,
        member.email,
        parsed.data
      );
    } catch (err) {
      console.error("Failed to send profile submission admin notification email:", err);
    }
  }
```
Rules this code must keep (the review checks each one):
- The confirmation call is the **only** thing inside `if (recipient) { ... }`. The administrator call is outside it
  and still passes `member.email` (the stored value, as written) as its third argument.
- The confirmation's first argument is now `recipient`, not `member.email`.
- Both `try`/`catch` blocks and both `console.error` messages stay exactly as they are (tests read the messages).
- `if (isCreated)` stays: a pending update or a replay (`write.created` false) sends nothing.
- Nothing above this block changes: the transaction, the foreign-media guard, the `recipient` line and the access
  checks stay exactly as they are. The final `return NextResponse.json({ data: submission, message: ... })` stays.
- No new import. The route does not import anything from `email.ts` except the two senders it already imports.

## 5. The exact tests

### 5a. T11: `ProfileForm.test.tsx`
Append this `describe` after the last line of the file (the closing `});` of the last `describe`). Don't insert it
into an existing `describe`. It uses `TOKEN`, `MEMBER_ID`, `membersBody`, `baseProfileBody` and `routerMock`, which
are defined at the top of the file.

```tsx
describe("SEC-1 submitted screen", () => {
  it("SEC1 submitted screen promises review without notification", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") {
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      }
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "POST") {
        // A PLAIN success on purpose: a 400 body that carries `fields` would show the foreign-media sentence instead.
        return { ok: true, status: 200, json: async () => ({ data: { id: "submission-1" } }) } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "GET") {
        return { ok: true, status: 200, json: async () => ({ data: null, updatedAt: null, draftId: null, revision: null }) } as Response;
      }
      if (url.endsWith("/profile/status")) {
        return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} requireProfileOtp={false} />);
    await waitFor(() => screen.getByPlaceholderText("First name"));
    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i }));
    await waitFor(() => expect(screen.getByText("Profile Submitted!")).toBeInTheDocument());

    // The approved D2 sentence, exactly: review only, no promise of a message.
    expect(
      screen.getByText("Your profile has been submitted for review. Contact your chapter administrator if you need help."),
    ).toBeInTheDocument();
    const card = screen.getByText("Profile Submitted!").parentElement as HTMLElement;
    expect(card.textContent, "the submitted card must not promise any notification").not.toMatch(/notif|approv|e-?mail|confirmation/i);

    // Navigation is unchanged: both buttons are there and "Back to Members" still goes to the member list.
    expect(screen.getByRole("button", { name: "Update profile" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to Members" }));
    expect(routerMock.push).toHaveBeenCalledWith(`/profile/${TOKEN}`);

    // Exactly one submission was posted.
    const posts = fetchMock.mock.calls.filter(
      ([url, init]) => url.endsWith(`/${MEMBER_ID}/profile`) && (init?.method ?? "GET").toUpperCase() === "POST",
    );
    expect(posts).toHaveLength(1);
  });
});
```
Notes:
- The mocked submit answer is a plain `200` on purpose (v6 builder note): in this file a `400` body with `fields` is
  shown as the foreign-media sentence, which would hide what this test checks.
- `requireProfileOtp={false}` is the same set-up the existing test "starts a guarded fresh draft when a member updates
  after submitting" uses, so no OTP modal is involved.

### 5b. T12a, T12b, T12d (route level): `profile/route.test.ts`
1. **Import (already there).** Pack 04 added `import { SEC1_UNUSABLE_EMAILS, SEC1_USABLE_EMAILS } from "@/test/sec1-recipient-cases";`
   below `import { GET, POST } from "./route";`. Don't add it again. Check: `git grep -c -F 'from "@/test/sec1-recipient-cases"' -- "src/app/api/public/[token]/members/[memberId]/profile/route.test.ts"` prints a count of exactly `1`.
2. **Four tests.** Append this `describe` after the last line of the file. It relies on the file's top-level
   `beforeEach` (OFF chapter `settings: {}`, `requireProfileAccess` returning `{ ok: true, required: false }`, the
   alias retained, `submitProfileRevision` returning `write` with `created: true`, and `$transaction` running its
   callback) and on `payload`, `request`, `params` and `write`, which are defined near the top. Don't add media to any
   payload: the foreign-media 400 would fire before the transaction and hide what these tests check.

```ts
describe("SEC-1 profile submission notifications", () => {
  const sendConfirmation = vi.mocked(sendProfileSubmissionConfirmationEmail);
  const sendAdmin = vi.mocked(sendProfileSubmissionAdminNotificationEmail);
  const memberWith = (email: unknown) => ({
    id: "member-1", chapterId: "chapter-1", firstName: "Sasha", lastName: "Patel", email, status: "ACTIVE",
  } as never);
  const submit = (body: Record<string, unknown> = payload) => POST(request(body), params);

  beforeEach(() => {
    // Both senders start as plain successes; the outer beforeEach already cleared their calls.
    sendConfirmation.mockReset().mockResolvedValue(undefined);
    sendAdmin.mockReset().mockResolvedValue(undefined);
  });

  it("SEC1 confirmation skips an unusable member email and keeps the administrator notice", async () => {
    // A. OFF chapter, every unusable stored email: the submission still succeeds, no member confirmation,
    //    and ONE administrator notice that carries the stored value as content.
    for (const email of SEC1_UNUSABLE_EMAILS) {
      sendConfirmation.mockClear();
      sendAdmin.mockClear();
      vi.mocked(submitProfileRevision).mockClear();
      vi.mocked(prisma.member.findFirst).mockResolvedValue(memberWith(email));
      const label = `stored email ${String(JSON.stringify(email))}`;
      const res = await submit();
      expect(res.status, label).toBe(200);
      expect(submitProfileRevision, `${label}: the submission is still written`).toHaveBeenCalledTimes(1);
      expect(sendConfirmation, `${label}: no member confirmation`).not.toHaveBeenCalled();
      expect(sendAdmin, `${label}: the administrator notice is independent`).toHaveBeenCalledTimes(1);
      expect(sendAdmin.mock.calls[0][2], `${label}: the stored value is only content`).toBe(email);
    }

    // B. ON policy with an unusable stored email: there is no recipient, so the existing denial applies.
    //    Nothing is written and nothing is sent.
    sendConfirmation.mockClear();
    sendAdmin.mockClear();
    vi.mocked(submitProfileRevision).mockClear();
    vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: true, grant: { id: "grant-1" }, nonce: "nonce-1" } as never);
    vi.mocked(prisma.member.findFirst).mockResolvedValue(memberWith("sasha.shah@kronos.bni"));
    const denied = await submit();
    expect(denied.status).toBe(401);
    expect(await denied.json()).toEqual({ error: "Profile verification is required" });
    expect(consumeProfileAccessGrantForSubmission).not.toHaveBeenCalled();
    expect(submitProfileRevision).not.toHaveBeenCalled();
    expect(sendConfirmation).not.toHaveBeenCalled();
    expect(sendAdmin).not.toHaveBeenCalled();
    vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false } as never);

    // C. Usable stored emails (control in the same test, so a route that never sends cannot pass):
    //    one confirmation to the NORMALIZED address, one administrator notice with the value as stored.
    for (const [email, normalized] of SEC1_USABLE_EMAILS) {
      sendConfirmation.mockClear();
      sendAdmin.mockClear();
      vi.mocked(prisma.member.findFirst).mockResolvedValue(memberWith(email));
      const res = await submit();
      expect(res.status, email).toBe(200);
      expect(sendConfirmation, email).toHaveBeenCalledTimes(1);
      expect(sendConfirmation.mock.calls[0][0], email).toBe(normalized);
      expect(sendConfirmation.mock.calls[0][1], email).toBe("Sasha Patel");
      expect(sendAdmin, email).toHaveBeenCalledTimes(1);
      expect(sendAdmin.mock.calls[0][2], email).toBe(email);
    }
  });

  it("SEC1 notification failures happen after the transaction and cannot undo the submission", async () => {
    const order: string[] = [];
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => {
      const result = await callback({});
      order.push("transaction");
      return result;
    });
    // Each attempt arms the two senders: they record their position, and either may fail.
    const attempt = async (failConfirmation: boolean, failAdmin: boolean) => {
      order.length = 0;
      consoleError.mockClear();
      vi.mocked(prisma.$transaction).mockClear();
      vi.mocked(submitProfileRevision).mockClear();
      sendConfirmation.mockReset().mockImplementation(async () => {
        order.push("confirmation");
        if (failConfirmation) throw new Error("SMTP refused the member confirmation");
      });
      sendAdmin.mockReset().mockImplementation(async () => {
        order.push("administrator");
        if (failAdmin) throw new Error("SMTP refused the administrator notice");
      });
      const res = await submit();
      return { res, body: await res.json() };
    };
    try {
      for (const [failConfirmation, failAdmin, logged] of [
        [false, false, []],
        [true, false, ["Failed to send profile submission confirmation email:"]],
        [false, true, ["Failed to send profile submission admin notification email:"]],
        [true, true, [
          "Failed to send profile submission confirmation email:",
          "Failed to send profile submission admin notification email:",
        ]],
      ] as const) {
        const label = `confirmation fails=${failConfirmation}, administrator fails=${failAdmin}`;
        const { res, body } = await attempt(failConfirmation, failAdmin);
        // The success answer is unchanged whatever happens to the mail.
        expect(res.status, label).toBe(200);
        expect(body, label).toEqual({ data: write.submission, message: "Profile submitted for review" });
        // The transaction finished BEFORE either notice, and a failure of one does not stop the other.
        expect(order, label).toEqual(["transaction", "confirmation", "administrator"]);
        // One transaction and one write: a failed notice never causes a retry or a second write.
        expect(prisma.$transaction, `${label}: one transaction`).toHaveBeenCalledTimes(1);
        expect(submitProfileRevision, `${label}: one write`).toHaveBeenCalledTimes(1);
        expect(consoleError.mock.calls.map((call) => call[0]), `${label}: failures are logged, not thrown`).toEqual(logged);
      }
    } finally {
      consoleError.mockRestore();
    }
  });

  it("SEC1 notification pending updates and replays send no duplicate notices", async () => {
    // 1. A newly created submission sends one confirmation and one administrator notice.
    const created = await submit();
    expect(created.status).toBe(200);
    expect(sendConfirmation).toHaveBeenCalledTimes(1);
    expect(sendAdmin).toHaveBeenCalledTimes(1);

    // 2. The same member updating a still-PENDING submission (created: false) sends nothing more.
    vi.mocked(submitProfileRevision).mockResolvedValue({ ...write, created: false });
    const update = await submit({ ...payload, requestId: "submit-2" });
    expect(update.status).toBe(200);
    expect(sendConfirmation).toHaveBeenCalledTimes(1);
    expect(sendAdmin).toHaveBeenCalledTimes(1);

    // 3. A lost-response replay of an accepted request (replayed: true, created: false) sends nothing either.
    vi.mocked(submitProfileRevision).mockResolvedValue({ ...write, created: false, replayed: true });
    const replay = await submit({ ...payload, requestId: "submit-1" });
    expect(replay.status).toBe(200);
    expect(sendConfirmation).toHaveBeenCalledTimes(1);
    expect(sendAdmin).toHaveBeenCalledTimes(1);
    expect(submitProfileRevision).toHaveBeenCalledTimes(3);
  });

  it("SEC1 recipients route matrix: member email decides only the confirmation", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const cases = [
        { name: "usable member, administrator notice succeeds", email: "sasha@company.co.in", adminFails: false, confirmations: 1 },
        { name: "usable member, administrator notice fails", email: "sasha@company.co.in", adminFails: true, confirmations: 1 },
        { name: "unusable member, administrator notice succeeds", email: "sasha.shah@kronos.bni", adminFails: false, confirmations: 0 },
        { name: "unusable member, administrator notice fails", email: "sasha.shah@kronos.bni", adminFails: true, confirmations: 0 },
      ];
      for (const c of cases) {
        sendConfirmation.mockClear();
        sendAdmin.mockReset().mockImplementation(async () => {
          if (c.adminFails) throw new Error("SMTP refused the administrator notice");
        });
        vi.mocked(submitProfileRevision).mockClear();
        vi.mocked(prisma.member.findFirst).mockResolvedValue(memberWith(c.email));
        const res = await submit();
        expect(res.status, c.name).toBe(200);
        expect(submitProfileRevision, `${c.name}: one write`).toHaveBeenCalledTimes(1);
        expect(sendConfirmation, `${c.name}: member confirmation count`).toHaveBeenCalledTimes(c.confirmations);
        // The administrator notice is attempted exactly once whatever the member's address is.
        expect(sendAdmin, `${c.name}: administrator notice attempted once`).toHaveBeenCalledTimes(1);
        expect(sendAdmin.mock.calls[0][2], `${c.name}: the stored value is only content`).toBe(c.email);
      }
    } finally {
      consoleError.mockRestore();
    }
  });
});
```
Notes:
- `write` is `{ ok: true, created: true, replayed: false, submission: { id: "sub-1", revision: 1 } }`, defined near the
  top of the file. The `{ ...write, created: false, replayed: true }` shape is the one the existing replay test uses.
- If `tsc` rejects the `memberWith` cast or a `mockImplementation` signature, add `as never` at that call site only,
  the way the existing tests do. Don't use `any` anywhere new except the `(callback: any)` that the existing
  `$transaction` mock in this file already uses.
- These tests prove the **order and the decisions** with the two senders mocked. They do not prove that mail reaches
  an inbox, and they do not prove a committed row: that is the human staging check 5 of `sec1-acceptance-card.md`.

### 5c. T12c and T12d (transport level): `src/lib/member-access/sec1-transport.test.ts`
Append the block below after the last line of the file. Pack 02's two tests, its `sent` array, its
`loadEmailWithCapture` and its file-level `beforeEach`/`afterEach` stay word for word; the file-level hooks (production
environment, `VITEST` and `DISABLE_EMAILS` unset, mocks removed after each test) also apply to every test below.

Why a second loader: the new tests must also read the **html** (to prove the member's email is only content), and
pack 02's `sent` records only `to` and `subject`. The new loader is the same pattern: a **plain async function** as the
transport on purpose (not `vi.fn`), so `email.ts` sees a real non-mock transport in a production environment.

The notify addresses (`PROFILE_SUBMISSION_NOTIFY_EMAIL`, `CHAPTER_SETTINGS_NOTIFY_EMAIL`, `FETCH_FAILURE_ALERT_EMAIL`)
are read when `email.ts` is imported, so every case stubs them **first** and loads the module **second**.

```ts
// ---------------------------------------------------------------------------
// Pack 05 (SEC1-T12c, SEC1-T12d): the notification senders against a production-like
// environment and a non-mock transport. Pack 02's tests above stay word for word.
// ---------------------------------------------------------------------------
type Outbox = { to: unknown; subject: string; html: string };
const outbox: Outbox[] = [];

/** Same pattern as loadEmailWithCapture, but the capture also keeps the html. */
async function loadEmailWithOutbox() {
  vi.resetModules();
  vi.doMock("nodemailer", () => {
    const transport = {
      // A PLAIN async function on purpose (not vi.fn): email.ts must see a real, non-mock transport.
      sendMail: async (options: { to: unknown; subject: string; html: string }) => {
        outbox.push({ to: options.to, subject: options.subject, html: options.html });
        return { messageId: "sec1-outbox" };
      },
    };
    return { default: { createTransport: () => transport }, createTransport: () => transport };
  });
  return import("@/lib/email");
}

/** Set (or unset) the three notify addresses. Call this BEFORE loadEmailWithOutbox(). */
function notifyEnv(values: { submission?: string; settings?: string; fetchAlert?: string }) {
  vi.stubEnv("PROFILE_SUBMISSION_NOTIFY_EMAIL", values.submission);
  vi.stubEnv("CHAPTER_SETTINGS_NOTIFY_EMAIL", values.settings);
  vi.stubEnv("FETCH_FAILURE_ALERT_EMAIL", values.fetchAlert);
}

const DATA = { displayFirstName: "Sasha", displayLastName: "Patel" };
const PLACEHOLDER_MEMBER = "sasha.shah@kronos.bni";
const kindOf = (subject: string) =>
  subject.startsWith("Profile Update Submitted") ? "member"
    : subject.includes("New profile submission") ? "administrator"
      : "other";

describe("SEC-1 notification senders (production environment, non-mock transport)", () => {
  beforeEach(() => {
    outbox.length = 0;
    notifyEnv({}); // nothing set: each test sets what it needs BEFORE loading email.ts
  });

  it("SEC1 admin submission precheck: missing, empty and disabled settings", async () => {
    const notify = async (memberEmail: string) => {
      const email = await loadEmailWithOutbox(); // loads with whatever notify env is stubbed right now
      await email.sendProfileSubmissionAdminNotificationEmail("Kronos", "Sasha Patel", memberEmail, DATA);
    };

    // A. Missing: the unchanged default address gets the notice. A placeholder member is only content.
    await notify(PLACEHOLDER_MEMBER);
    expect(outbox, "missing setting: the default address gets one notice").toHaveLength(1);
    expect(outbox[0].to).toBe("developer02@technodoc.in");
    expect(outbox[0].subject).toContain("New profile submission");
    expect(outbox[0].subject).toContain("(Sasha Patel)");
    expect(outbox[0].html, "the member's stored email is shown as content").toContain(PLACEHOLDER_MEMBER);

    // B. An empty string counts as missing (the default applies).
    outbox.length = 0;
    notifyEnv({ submission: "" });
    await notify("sasha@company.co.in");
    expect(outbox.map((m) => m.to), "empty setting: the default address").toEqual(["developer02@technodoc.in"]);

    // C. The literal "disabled" sends nothing, whoever the member is.
    outbox.length = 0;
    notifyEnv({ submission: "disabled" });
    await notify("sasha@company.co.in");
    await notify(PLACEHOLDER_MEMBER);
    expect(outbox, "disabled setting: no notice").toHaveLength(0);

    // D. Control: a normal address still gets exactly one notice (so C is not a harness that never sends).
    notifyEnv({ submission: "ops@company.co.in" });
    await notify("sasha@company.co.in");
    expect(outbox.map((m) => m.to), "control: a normal address gets one notice").toEqual(["ops@company.co.in"]);
  });

  it("SEC1 admin submission precheck: usable entries survive mixed and production-shaped lists", async () => {
    const run = async (submission: string, memberEmail = "sasha@company.co.in") => {
      outbox.length = 0;
      notifyEnv({ submission });
      const email = await loadEmailWithOutbox();
      const result = await email.sendProfileSubmissionAdminNotificationEmail("Kronos", "Sasha Patel", memberEmail, DATA);
      expect(result, "the sender returns normally").toBeUndefined();
      return outbox.map((m) => m.to);
    };

    // Production-shaped positive control: two real addresses, comma plus a space, one message to both.
    expect(await run("ops@technodoc.in, admin@company.co.in"), "production-shaped list: both usable entries").toEqual([
      ["ops@technodoc.in", "admin@company.co.in"],
    ]);
    // Mixed: the usable entry survives, in either position.
    expect(await run("owner@company.co.in,bad@foo.test"), "mixed list: usable entry must survive").toEqual(["owner@company.co.in"]);
    expect(await run("bad@foo.test, owner@company.co.in"), "mixed list, usable entry second: must survive").toEqual(["owner@company.co.in"]);
    expect(
      await run("owner@company.co.in,sasha.shah@kronos.bni,PLACEHOLDER,pending-x@company.co.in,Ops@Company.co.in"),
      "five entries, two usable: exactly the two survivors, lower-cased",
    ).toEqual([["owner@company.co.in", "ops@company.co.in"]]);

    // The member's email is only content: a placeholder or reserved member never suppresses a usable administrator.
    expect(await run("ops@company.co.in", PLACEHOLDER_MEMBER), "placeholder member, usable administrator").toEqual(["ops@company.co.in"]);
    expect(outbox[0].html, "the placeholder is shown as content").toContain(PLACEHOLDER_MEMBER);
    expect(await run("ops@company.co.in", "x@example.com"), "reserved-domain member, usable administrator").toEqual(["ops@company.co.in"]);

    // No usable entry: nothing is sent and the call still returns normally (checked inside run()).
    expect(await run("bad@foo.test,pending-x@company.co.in"), "all-invalid list").toEqual([]);
    expect(await run("x@kronos.bni"), "single fabricated address").toEqual([]);
    expect(await run("bad@foo.test", "sasha@company.co.in"), "single reserved address, usable member").toEqual([]);
  });

  it("SEC1 admin settings-change precheck: defaults, disabled and mixed lists", async () => {
    const change = [{ field: "Tagline", from: "Old tagline", to: "New tagline" }];
    const run = async (
      env: { settings?: string; fetchAlert?: string },
      params: { changedByEmail: string; extraRecipients?: string[] },
    ) => {
      outbox.length = 0;
      notifyEnv(env);
      const email = await loadEmailWithOutbox();
      const result = await email.sendChapterSettingsChangeEmail({
        chapterName: "Kronos", changedByName: "Asha Admin", changes: change, ...params,
      });
      expect(result, "the sender returns normally").toBeUndefined();
      return outbox.map((m) => m.to);
    };

    // Missing setting: the default address still gets the notice, even when the person who changed it is unusable.
    expect(await run({}, { changedByEmail: "PLACEHOLDER" }), "missing settings address: the default").toEqual([["developer02@technodoc.in"]]);
    // The older fallback variable is still honoured.
    expect(await run({ fetchAlert: "alerts@company.co.in" }, { changedByEmail: "PLACEHOLDER" }), "fallback variable").toEqual([["alerts@company.co.in"]]);
    // "disabled": only the usable people on the change itself are notified; unusable extras are dropped.
    expect(
      await run({ settings: "disabled" }, { changedByEmail: "Asha@Company.co.in", extraRecipients: ["lt@company.co.in", "x@kronos.bni"] }),
      "disabled settings address: only usable changer and extras",
    ).toEqual([["asha@company.co.in", "lt@company.co.in"]]);
    // "disabled" and nobody usable: nothing is sent and the call returns normally.
    expect(
      await run({ settings: "disabled" }, { changedByEmail: "admin@example.com", extraRecipients: ["PLACEHOLDER"] }),
      "disabled and nobody usable: nothing",
    ).toEqual([]);
    // Mixed values: the usable entries survive (comma lists in the changer field and in the settings address).
    expect(
      await run({ settings: "ops@technodoc.in, sasha.shah@kronos.bni" }, { changedByEmail: "asha@company.co.in,admin@example.com" }),
      "settings notify list: usable entry survives a mixed value",
    ).toEqual([["asha@company.co.in", "ops@technodoc.in"]]);
  });

  it("SEC1 recipients transport matrix: member and administrator mail are independent", async () => {
    const matrix: { name: string; member: string; admin: string; expected: [string, string][] }[] = [
      { name: "usable member / usable administrator", member: "Sasha@Company.co.in", admin: "ops@company.co.in", expected: [["member", "sasha@company.co.in"], ["administrator", "ops@company.co.in"]] },
      { name: "usable member / unusable administrator", member: "Sasha@Company.co.in", admin: "bad@foo.test", expected: [["member", "sasha@company.co.in"]] },
      { name: "unusable member / usable administrator", member: PLACEHOLDER_MEMBER, admin: "ops@company.co.in", expected: [["administrator", "ops@company.co.in"]] },
      { name: "unusable member / unusable administrator", member: PLACEHOLDER_MEMBER, admin: "bad@foo.test", expected: [] },
    ];
    for (const c of matrix) {
      outbox.length = 0;
      notifyEnv({ submission: c.admin });
      const email = await loadEmailWithOutbox();
      // The route's order: the confirmation first, then the administrator notice, each decided on its own.
      await email.sendProfileSubmissionConfirmationEmail(c.member, "Sasha Patel", "Kronos", DATA);
      await email.sendProfileSubmissionAdminNotificationEmail("Kronos", "Sasha Patel", c.member, DATA);
      expect(outbox.map((m) => [kindOf(m.subject), m.to]), c.name).toEqual(c.expected);
      // Wherever the administrator notice was sent it carries the member's email as written, as content.
      for (const notice of outbox.filter((msg) => kindOf(msg.subject) === "administrator")) {
        expect(notice.html, `${c.name}: the member's email is content`).toContain(c.member);
      }
    }
  });

  it("SEC1 recipients transport lists: comma and array entries keep exact survivors", async () => {
    notifyEnv({ submission: "ops@company.co.in" });
    const email = await loadEmailWithOutbox();
    const send = (to: string | string[]) => email.safeSendMail({ to, subject: "SEC1 lists", html: "<p>SEC1</p>" });

    // [name, input, exact `to` the transport sees (undefined = nothing is sent)].
    // A string input with one survivor stays a string; an array input stays an array, even with one survivor;
    // more than one survivor is an array.
    const cases: [string, string | string[], string | string[] | undefined][] = [
      ["comma, one survivor", "a@company.co.in, sasha.shah@kronos.bni", "a@company.co.in"],
      ["comma, two survivors, lower-cased", "a@company.co.in,B@Company.co.in", ["a@company.co.in", "b@company.co.in"]],
      ["array, one survivor", ["a@company.co.in", "x@foo.test"], ["a@company.co.in"]],
      ["array with a comma entry", ["a@company.co.in", "PLACEHOLDER", "b@company.co.in,x@foo.test"], ["a@company.co.in", "b@company.co.in"]],
      ["comma, all unusable", "bad@foo.test, pending-x@company.co.in", undefined],
      ["array, all unusable", ["PLACEHOLDER", " ", "x@example.com"], undefined],
      ["empty string", "", undefined],
    ];
    for (const [name, input, expected] of cases) {
      outbox.length = 0;
      expect(await send(input), `${name}: returns normally`).toBeUndefined();
      if (expected === undefined) expect(outbox, `${name}: nothing sent`).toHaveLength(0);
      else expect(outbox.map((m) => m.to), name).toEqual([expected]);
    }

    // The member confirmation sender hands its whole value to the same filter.
    outbox.length = 0;
    await email.sendProfileSubmissionConfirmationEmail("sasha@company.co.in, sasha.shah@kronos.bni", "Sasha Patel", "Kronos", DATA);
    expect(outbox.map((m) => m.to), "confirmation to a mixed comma value").toEqual(["sasha@company.co.in"]);

    // All-invalid member and all-invalid administrator: both senders return normally and send nothing.
    notifyEnv({ submission: "bad@foo.test,pending-x@company.co.in" });
    const strict = await loadEmailWithOutbox();
    outbox.length = 0;
    expect(await strict.sendProfileSubmissionConfirmationEmail("PLACEHOLDER", "Sasha Patel", "Kronos", DATA)).toBeUndefined();
    expect(await strict.sendProfileSubmissionAdminNotificationEmail("Kronos", "Sasha Patel", "PLACEHOLDER", DATA)).toBeUndefined();
    expect(outbox, "all-invalid member and all-invalid administrator: nothing sent").toHaveLength(0);
  });
});
```
Notes:
- The `[EMAIL] Skipping ... unusable recipient(s)` lines printed during these tests are expected (they come from
  `safeSendMail`).
- If TypeScript rejects `notifyEnv`'s `undefined` values, the file's own `vi.stubEnv("VITEST", undefined)` (pack 02)
  already uses the same call; copy that form. If `tsc` still rejects it, see "If you get stuck". Don't change `tsconfig`.
- The test names inside this `describe` are what `-t 'SEC1 admin'` and `-t 'SEC1 recipients'` select. The `describe`
  title says `SEC-1` (with a hyphen) on purpose, so it never matches a `-t SEC1` filter by itself.

### 5d. TDD order and the red receipts (cards lines 8 and 9)
1. Write §5a, §5b and §5c **before** you change `ProfileForm.tsx` or `route.ts`.
2. Run, on the unchanged screen and route (receipt "red"):
   ```bash
   npm run test:unit -- src/lib/member-access/sec1-transport.test.ts "members/[memberId]/profile/route.test.ts" "[memberId]/ProfileForm.test.tsx" -t SEC1
   ```
   What we expect (from reading the code, not from a run):
   - `SEC1 submitted screen promises review without notification` FAILS: it cannot find the element with the text
     `Your profile has been submitted for review. Contact your chapter administrator if you need help.`
   - `SEC1 confirmation skips an unusable member email and keeps the administrator notice` FAILS in part A at the label
     `stored email undefined: no member confirmation` (the unchanged route still calls the confirmation).
   - `SEC1 recipients route matrix: member email decides only the confirmation` FAILS at
     `unusable member, administrator notice succeeds: member confirmation count` (called 1 time, expected 0).
   - `SEC1 notification failures happen after the transaction and cannot undo the submission` PASSES, and
     `SEC1 notification pending updates and replays send no duplicate notices` PASSES. They pin behaviour that is
     already correct at the base (each notice is in its own `try`, after the transaction). Passing here is expected and
     is not a defect.
   - The five new `sec1-transport.test.ts` tests PASS: pack 02 already repaired the guards and the filter they
     exercise. Their causation is proved by the mutations in §5e and §5f, not by this red run.
   - Earlier packs' `SEC1` tests in these files (pack 02's `SEC1 transport parses comma strings and filters each
     recipient`, pack 04's `SEC1` cases in the form and route tests) PASS.

   If something else fails, or one of these doesn't, write that down too; it's useful, not wrong. **Exception:** if a
   test that is supposed to pass at the base (the two `SEC1 notification` tests, or any transport test) fails, stop:
   see "If you get stuck". Copy the output.
3. Make the §4a and §4b changes. Rerun the same command: all the `SEC1` cases pass. Then run the four gate files
   without `-t`:
   ```bash
   npm run test:unit -- src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts "[memberId]/ProfileForm.test.tsx" "members/[memberId]/profile/route.test.ts"
   ```
   Expected: `Test Files 4 passed (4)`, and the total is your §2 baseline total **plus 10**, per file:
   `sec1-transport.test.ts` +5, `profile/route.test.ts` +4, `ProfileForm.test.tsx` +1, `email.test.ts` +0.
4. The per-task proof commands (v6's filters). Run each and copy the result:

   | Task | Command | Expected |
   |---|---|---|
   | T11 | `npm run test:unit -- "[memberId]/ProfileForm.test.tsx" -t 'SEC1 submitted'` | 1 passed |
   | T12a | `npm run test:unit -- "members/[memberId]/profile/route.test.ts" -t SEC1` | 5 passed (your 4 plus pack 04's `SEC1 prefill defaults and final overlay`) |
   | T12b | `npm run test:unit -- "members/[memberId]/profile/route.test.ts" -t 'SEC1 notification'` | 2 passed |
   | T12c | `npm run test:unit -- src/lib/member-access/sec1-transport.test.ts -t 'SEC1 admin'` | 3 passed |
   | T12d | `npm run test:unit -- src/lib/member-access/sec1-transport.test.ts "members/[memberId]/profile/route.test.ts" -t SEC1` | 11 passed (transport 6, route 5), including the 3 `SEC1 recipients` tests (1 route, 2 transport) |

### 5e. T12c: prove the admin tests catch the old aggregate rejection (do this, then undo it)
Do this **after commit 1** (§7), so `git checkout` can restore the file safely. This puts back two of the old guards of
pack 02 section 4d (the ones that rejected a whole list when any entry was bad).
1. **Normal run (receipt 1):**
   `npm run test:unit -- src/lib/member-access/sec1-transport.test.ts -t 'SEC1 admin'`. 3 passed. Copy the output.
2. **Mutate** `src/lib/email.ts`, two places:
   ```ts
   // in sendProfileSubmissionAdminNotificationEmail
   // before: ... || !hasUsableRecipients(PROFILE_SUBMISSION_NOTIFY_EMAIL)) {
   // after:  ... || isDummyEmail(PROFILE_SUBMISSION_NOTIFY_EMAIL)) {

   // in sendChapterSettingsChangeEmail
   // before: hasUsableRecipients(CHAPTER_SETTINGS_NOTIFY_EMAIL)
   // after:  !isDummyEmail(CHAPTER_SETTINGS_NOTIFY_EMAIL)
   ```
3. **Mutated run (receipt 2):** the same command. It must FAIL: exactly two tests fail and the third still passes:
   - `SEC1 admin submission precheck: usable entries survive mixed and production-shaped lists` fails at the
     assertion labelled `mixed list: usable entry must survive` (received `[]`, expected `["owner@company.co.in"]`);
   - `SEC1 admin settings-change precheck: defaults, disabled and mixed lists` fails at the assertion labelled
     `settings notify list: usable entry survives a mixed value`;
   - `SEC1 admin submission precheck: missing, empty and disabled settings` still PASSES.

   Copy that output. If it fails any other way (a TypeError, a different label, a different count), that's not the
   intended reason: stop and report it (see "If you get stuck").
4. **Restore:** `git checkout -- src/lib/email.ts`, then `git status --short` must print nothing.
5. **Restored run (receipt 3):** the same command; 3 passed again. Copy the output.
6. Never commit the mutated version.

### 5f. T12d: prove the matrix tests catch a missing transport filter (do this, then undo it)
This is pack 02's transport mutation, re-run on this checkpoint with this pack's new tests in the filter. Do it **after
commit 1**.
1. **Normal run (receipt 1):**
   `npm run test:unit -- src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts -t SEC1`.
   All pass (the transport file's 6 `SEC1` cases, 1 in `email.test.ts`). Copy the output.
2. **Mutate:** in `src/lib/email.ts`, comment out only the line
   `.filter((addr) => !isUnusableMemberEmail(addr)) // SEC1 recipient filter`.
3. **Mutated run (receipt 2):** the same command FAILS. Expected failures: pack 02's two (at
   `reserved-only recipients must never reach the transport`, and `expect(mockSendMail).not.toHaveBeenCalled()`), and
   this pack's `SEC1 recipients transport matrix: member and administrator mail are independent` and
   `SEC1 recipients transport lists: comma and array entries keep exact survivors`. The two mixed-list admin tests
   (`SEC1 admin submission precheck: usable entries survive ...` and `SEC1 admin settings-change precheck: ...`) are
   expected to fail too, and `SEC1 admin submission precheck: missing, empty and disabled settings` to pass. Copy the
   output and write down which tests failed. If the two `SEC1 recipients` tests do **not** fail, the matrix is not
   proving anything: stop and report it.
4. **Restore:** `git checkout -- src/lib/email.ts`; `git status --short` prints nothing.
5. **Restored run (receipt 3):** the same command passes again. Copy the output.
6. Never commit the mutated version.

## 6. Commands: the SEC1-T12G gate (run all four at the checkpoint SHA; each must exit 0)
Run the seven checks and rerun §5d step 4 on commit 1, before you start editing `SEC-1-PROOF.md`.

First confirm the mutations are gone and the guards are live (card line 12):
```bash
git status --short                                                    # prints nothing
git grep -n -F "!hasUsableRecipients(PROFILE_SUBMISSION_NOTIFY_EMAIL)" -- src/lib/email.ts   # 1 hit
git grep -n -F "hasUsableRecipients(CHAPTER_SETTINGS_NOTIFY_EMAIL)" -- src/lib/email.ts       # 1 hit
git grep -n -F ".filter((addr) => !isUnusableMemberEmail(addr)) // SEC1 recipient filter" -- src/lib/email.ts   # 1 hit, not commented
git grep -n -F "isDummyEmail(" -- src/lib/email.ts                    # 1 hit: the exported definition only, no call
git grep -n -F "if (recipient) {" -- "src/app/api/public/[token]/members/[memberId]/profile/route.ts"   # 1 hit: the live gate
git diff --name-only gitlab/hotfix/sec1...HEAD                        # the 5 files of pack §3 rows 1-5
```

Then run each command on its own and write down its exit code (`echo $?` right after it):
```bash
npm run lint
npx tsc --noEmit
npm run test:unit -- src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts "[memberId]/ProfileForm.test.tsx" "members/[memberId]/profile/route.test.ts"
npm run build
```
- The unfiltered test run must report **4 passed test files** (`Test Files 4 passed (4)`), no failed and no skipped
  required cases. The total is your §2 baseline total **plus 10** (transport +5, profile route +4, form +1, email +0).
  Expected values: `sec1-transport.test.ts` 7, `email.test.ts` 11, `ProfileForm.test.tsx` 34 and `profile/route.test.ts`
  25 (total 77 if your baseline was the expected 67); write the real numbers next to the baseline numbers.
- Then add `-t SEC1 --reporter=verbose` to the same test command. It must list these **ten** new cases as passed,
  each exactly once, and 0 failed. It also lists the inherited `SEC1` cases that live in these four files (pack 02's
  two, and pack 04's, named in its PROOF section) as passed; Vitest lists the tests excluded by `-t` as skipped, which
  is expected. Expected: 17 passed: the 10 new, pack 02's 2, pack 04's 5 (4 in `ProfileForm: SEC1 OTP-off transition`,
  1 prefill).

  | # | Test name | File |
  |---|---|---|
  | 1 | `SEC1 submitted screen promises review without notification` | `src/app/profile/[token]/[memberId]/ProfileForm.test.tsx` |
  | 2 | `SEC1 confirmation skips an unusable member email and keeps the administrator notice` | `src/app/api/public/[token]/members/[memberId]/profile/route.test.ts` |
  | 3 | `SEC1 notification failures happen after the transaction and cannot undo the submission` | same |
  | 4 | `SEC1 notification pending updates and replays send no duplicate notices` | same |
  | 5 | `SEC1 recipients route matrix: member email decides only the confirmation` | same |
  | 6 | `SEC1 admin submission precheck: missing, empty and disabled settings` | `src/lib/member-access/sec1-transport.test.ts` |
  | 7 | `SEC1 admin submission precheck: usable entries survive mixed and production-shaped lists` | same |
  | 8 | `SEC1 admin settings-change precheck: defaults, disabled and mixed lists` | same |
  | 9 | `SEC1 recipients transport matrix: member and administrator mail are independent` | same |
  | 10 | `SEC1 recipients transport lists: comma and array entries keep exact survivors` | same |

- Don't edit, skip or loosen any test to make the gate pass.

### The PROOF section: append to `docs/sec1/SEC-1-PROOF.md` (commit 2)
Don't change the group 1, 2 or 3 sections. Add this at the end, filled in (paste real output; don't summarise it):

```markdown
# SEC-1 group 4 proof (SEC1-T11..T12G)

- Branch: sec1/p4-notifications, branched from gitlab/hotfix/sec1 at <SHA> (contains pack 04's merge)
- Base check: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD` -> BASE-OK
- Checkpoint SHA (the code commit the gate, the mutation receipts and the seven checks ran on; the red receipts ran on the unchanged tree): <full 40-char SHA>
- Machine: <...>; `node -v`: <...>

## Gate exits at the checkpoint SHA
| Command | Exit | Last line of output |
|---|---|---|
| npm run lint | 0 | ... |
| npx tsc --noEmit | 0 | ... |
| npm run test:unit -- <the 4 filters from pack 05 §6> | 0 | Test Files 4 passed (4) / Tests N passed (N); no skipped required cases |
| npm run build | 0 | ... |

## Baseline and counts
Per file, before my change / after: sec1-transport.test.ts <n> / <n+5>; email.test.ts <n> / <n>; ProfileForm.test.tsx <n> / <n+1>; profile route.test.ts <n> / <n+4>. Total before <N> / after <N+10>.

## Named SEC1 cases (verbose -t SEC1 run)
<the ten-row table from pack 05 §6, each "passed">
Inherited SEC1 cases in these four files (pack 02's two, pack 04's): <names, each "passed">
Name-filtered run: the ten new cases passed, 0 failed; the other tests were excluded by `-t` (expected).

## Per-task proof commands
<the five-row table of pack 05 §5d step 4, each with its pasted result line>

## Outcome table: OTP mail, member confirmation, administrator mail
Notification columns describe a successfully created submission. Rows 1 and 4 require OTP OFF. With OTP ON and an unusable member email, profile submission returns 401 and neither notification is attempted. OTP-send outcomes are separate: OFF returns 200 with `otpRequired: false` and sends nothing; ON with an unusable recipient returns 400; successful ON sends dispatch one code.

| # | Situation | OTP mail | Member confirmation | Administrator notice | Evidence |
|---|---|---|---|---|---|
| 1 | Member email unusable, administrator address usable | OFF: none; ON: 400, none. | not called by the route; dropped by the transport if it were called | one notice to the administrator; the stored value is shown as content | tests 2, 5, 9; `SEC1 reserved recipients stay suppressed with mocked transport` |
| 2 | Member email usable, administrator address usable | Successful ON send: one code; OFF: none. | one, to the normalized address | one | tests 2, 9 |
| 3 | Member email usable, administrator address unusable or `disabled` | as row 2 | one | none, and no error | tests 6, 9 |
| 4 | Both unusable | OFF: none; ON: 400, none. | none | none; the submission still succeeds (200) | tests 5, 9 |
| 5 | Administrator list mixed (usable and unusable entries) | n/a | n/a | one message, to the usable entries only | tests 7, 8, 10 |
| 6 | Pending update or replay (no new submission) | n/a | none | none | test 4 |
| 7 | A notice fails after the commit | n/a | failure logged, answer still 200, no second write | same; the other notice is still attempted | test 3 |

## What these tests prove (and what they don't)
The route tests prove which mail calls the route makes and in what order, with the two senders mocked. The transport
tests run the real senders and the real `safeSendMail` in a production-like environment against a capture that is not a
mock. Neither proves delivery to a real inbox, SMTP or relay failure behaviour, or a committed database row: those are
acceptance-card check 5, done by a human on staging after the later SEC-1 phases. The OTP column cites group 2's proof
(`sec1-regression.test.ts` is not part of this gate).

## Red receipts (before the screen and route change)
<pasted output of pack 05 §5d step 2>

## T12c mutation receipts (admin precheck guards put back)
1. Normal: <pasted>  2. Mutated: <pasted FAILING output naming the two labels>  3. Restored: <pasted>

## T12d mutation receipts (transport filter commented out)
1. Normal: <pasted>  2. Mutated: <pasted FAILING; list which tests failed>  3. Restored: <pasted>

## Mutations restored
<pasted output of the seven commands at the top of pack 05 §6>
```

## 7. Commit, push, MR
Two commits, because the PROOF has to name the SHA of the code it proves:
1. **Commit 1 (the checkpoint):** files 1-5 of §3.
   Message: `fix(sec1): submitted screen promises review only; skip unusable member confirmation; notification recipient tests (SEC1-T11..T12d)`.
   Then do §5e, §5f and §6 on this commit.
2. **Commit 2:** only `docs/sec1/SEC-1-PROOF.md`.
   Message: `docs(sec1): SEC-1 group 4 proof at <checkpoint short SHA>`.
   Check `git diff --stat <checkpoint SHA>..HEAD` shows only that one file.

If the gate fails and you fix code, make a new code commit, then redo §5e, §5f and §6 on it. The checkpoint is always
the last code commit.

Push: `git push gitlab sec1/p4-notifications`.

Open the MR:
- **Source** `sec1/p4-notifications`, **target `hotfix/sec1`**. The GitLab form defaults to another target branch;
  change it. **Never** `main`, **never** `next`.
- Title: `SEC-1 phase 4: submitted screen, member confirmation gate, notification recipient tests (SEC1-T11..T12G)`.
- Description: the acceptance card (§8) filled in, then the merge-rules checklist (§8b).
- With glab, if you use it:
  `glab mr create --source-branch sec1/p4-notifications --target-branch hotfix/sec1 --title "SEC-1 phase 4: submitted screen, member confirmation gate, notification recipient tests (SEC1-T11..T12G)" --draft`,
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
PACK 05 (SEC-1 phase 4: submitted screen, confirmation gate, notification tests) acceptance card
Start message seen (pack 04 merged into hotfix/sec1): yes/no, link ________
HOTFIX_SHA from the start message: ________   `git rev-parse gitlab/hotfix/sec1` before branching: ________
PACK02-OK, PACK03-OK, ADMIN-GUARD-OK, SETTINGS-GUARD-OK, PACK04-OK printed: yes/no   (paste the §2 base-check output, including both `git ls-tree` listings and the four `git grep -c` counts of 1): ________
`git log --oneline ac3ac9f5..gitlab/hotfix/sec1` (paste; only packs 02, 03, 04 and our merges): ________
Branched from (gitlab/hotfix/sec1 SHA): ________
Checkpoint SHA (code commit): ________   Head SHA (PROOF commit): ________
Pipeline: #____ success on head: yes/no
[ ] 1. Base: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK` prints BASE-OK (paste)
[ ] 2. MR target is hotfix/sec1 (paste the MR's "into" line); not main, not next
[ ] 3. `git diff --stat gitlab/hotfix/sec1...HEAD` pasted: exactly the 6 files of pack §3
[ ] 4. route.ts: paste `git diff gitlab/hotfix/sec1...HEAD -- "src/app/api/public/[token]/members/[memberId]/profile/route.ts"`.
       Only the `if (isCreated)` block changed; the confirmation is the only call inside `if (recipient) {` and receives
       `recipient`; the administrator call is outside it and still receives `member.email`; both try/catch blocks and
       both console.error messages unchanged; no new import
[ ] 5. ProfileForm.tsx: paste `git diff gitlab/hotfix/sec1...HEAD -- "src/app/profile/[token]/[memberId]/ProfileForm.tsx"`
       (only the two text lines of the submitted paragraph) and
       `git grep -n -F "Contact your chapter administrator if you need help" -- "src/app/profile/[token]/[memberId]/ProfileForm.test.tsx"`
       (the exact D2 sentence is in the test); `git grep -n -F "notified" -- "src/app/profile/[token]/[memberId]/ProfileForm.tsx"` prints nothing
[ ] 6. email.ts unchanged: `git diff gitlab/hotfix/sec1...HEAD -- src/lib/email.ts` prints nothing; the pack §6 guard greps pasted
[ ] 7. Baseline before editing (pack §2): `Test Files 4 passed (4)` and the four per-file test counts (paste)
[ ] 8. Red receipt (pack §5d step 2): the run on the unchanged screen and route, with the failing and passing tests named (paste)
[ ] 9. Green after the change: the four files without -t, `Test Files 4 passed (4)`, total = baseline + 10, per file +5 / +4 / +1 / +0 (paste), and the five per-task proof commands of §5d step 4 (paste)
[ ] 10. T12c mutation receipts: (1) normal PASS, (2) mutated FAIL naming the two labels, (3) `git status --short` empty + restored PASS (paste all three)
[ ] 11. T12d mutation receipts (transport filter): normal PASS, mutated FAIL with the failing tests listed, restored PASS (paste all three)
[ ] 12. Mutations gone: the seven commands at the top of pack §6 (paste)
[ ] 13. Gate at the checkpoint SHA: lint, tsc, test:unit (Test Files 4 passed (4), baseline + 10 tests, no skipped
        required cases), build: all exit 0 (paste the last line of each and its exit code)
[ ] 14. Verbose -t SEC1 run: the 10 named cases of pack §6 passed, 0 failed, plus the inherited SEC1 cases (paste)
[ ] 15. PROOF has the outcome table (OTP / member confirmation / administrator mail): the 7-row outcome table copied as written, with each Evidence cell followed by the pass line of each cited test from the verbose run
[ ] 16. Files outside pack §3 changed: "none" (anything else is BLOCKED, not fixed)
[ ] 17. docs/sec1/SEC-1-PROOF.md has the group-4 section naming the checkpoint SHA, groups 1-3 unchanged, and
        `git diff --stat <checkpoint>..HEAD` shows only that file (paste)
[ ] 18. MR pipeline `unit-tests` (whole suite), `lint-and-typecheck` and `build-verify` green on the head SHA
[ ] 19. (we do this) our checks PASS and Sol PASS on the head SHA, MR mergeable; merged into hotfix/sec1 in the next
        window; hotfix/sec1 pipeline green afterward. Staging proof (acceptance-card check 5: durable submission and
        independent notifications, including the relay-failure controls) happens after the later SEC-1 phases, by a human.
```

### 8b. Merge-rules checklist (from KHUSHI-MERGE-RULES; copy it under the card)
For `hotfix/sec1` the lines marked "(us)" are ours, not yours. Review agents review and merge. For both `next` and
`hotfix/sec1`, these gates replace the per-SHA Sasha approval requirement: pipeline green on the exact head SHA, our
checks PASS, Sol PASS, mergeable, and next window. Every changed head requires fresh review. The requirement to be up to
date with `next` does not apply to `hotfix/sec1`.
```
[ ] Pipeline green on head <sha>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-18 above (tests on my machine + MR pipeline; no staging for this pack)
[ ] status::ready-to-merge label
[ ] (us) Our checks PASS on head <sha>: <links>
[ ] (us) Sol PASS on head <sha>: <link>
[ ] (us) MR mergeable
[ ] (us) Merged in the next window; hotfix/sec1 pipeline green afterward
```

## 9. What "done" means
All of these are true:
- the MR is open from `sec1/p4-notifications` to `hotfix/sec1`;
- its pipeline is green on the head SHA;
- card lines 1-18 are filled with pasted evidence, and the §8b checklist lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- `docs/sec1/SEC-1-PROOF.md` has the group-4 section, with the outcome table, and names the checkpoint SHA;
- no file outside §3 is changed (and `src/lib/email.ts` is not in the diff at all).

Anything less is **not done** and not ready to merge: the review job marks it CHANGES NEEDED.

## If you get stuck
- **If a line number in this pack doesn't match the file:** search for the quoted code text instead, then carry on. Line
  numbers can drift; the code text is the source of truth.
- **If `hotfix/sec1` doesn't contain pack 02, 03 or 04** (a `-OK` word is not printed, a file is missing from
  `ls-tree`, a `git grep -c` anchor is not `1`, or `git rev-parse` doesn't match our start message): stop. Don't branch
  from anything else. Post the outputs of the §2 commands to us. If only `PACK04-OK` is missing but our start message
  says pack 04 is merged, post the output and wait; don't guess.
- **If the §2 baseline run is not green:** stop. Don't fix files outside §3. Push a Draft MR titled `BLOCKED:` with the
  failing test names and output (see the last bullet).
- **If a test that should pass at the base fails in the red run** (either `SEC1 notification` test, or any of the five
  transport tests): the base differs from what this pack was written against. For a transport test, print
  `outbox` and compare with pack 02 sections 4c and 4d (the guards and the filter); for a route test, print the order
  array. Don't edit `email.ts`, the transaction code or the test to get it to pass. BLOCKED with the output.
- **If the form test cannot find the new sentence after §4a:** print `screen.debug()`. The most likely cause is
  that the paragraph text was split by extra markup; don't restructure the DOM and don't loosen the assertion. BLOCKED
  with the output.
- **If TypeScript rejects a fixture or mock type** (`memberWith`, a `mockImplementation`, the `notifyEnv` calls): add an
  `as never` cast at that call site only, the way the existing tests do. Don't loosen `tsconfig` and don't add `any`
  beyond the `(callback: any)` the file already has.
- **If `tsc --noEmit` rejects `undefined` in `notifyEnv`'s `vi.stubEnv` calls:** pass `values.<field> ?? ""` instead of
  `undefined` (the same fix pack 02 uses for `vi.stubEnv("VITEST", undefined)`). `email.ts` reads these three variables
  with `||`, so an empty string behaves exactly like an unset one. Note it on the card.
- **If a T12c or T12d mutated run fails for a different reason** than the ones named in §5e and §5f: don't change the
  test order or messages. Paste the output and mark BLOCKED.
- **If a test outside the gate files fails in the MR pipeline:** at `ac3ac9f5` the only tests that touch the two profile
  senders or the submitted-screen text are the profile route test and the form test (the two other files that mention
  the senders, `retired-profile-endpoints.test.ts` and the database-only `profile-preservation.integration.test.ts`,
  mock the email module and assert at most `not.toHaveBeenCalled`). If one fails, don't edit it: BLOCKED with the job log.
- **If a required check fails after a real attempt** (a test, lint, tsc, build or the pipeline):
  Diagnose and fix failures within the files of §3 (not `email.ts`), then repeat the required receipts at the new
  checkpoint. If an external prerequisite or necessary out-of-scope change prevents completion, push a Draft MR titled
  `BLOCKED:`, include the exact failure and diagnosis, and identify the missing prerequisite. This is an incomplete
  escalation, never a completed handoff.

  Do not start pack 06 or apply `status::ready-to-merge` while it's BLOCKED. BLOCKED is incomplete and never merges.
  We answer on the MR.
- Don't change the design to make a test pass: not the D2 sentence, not what is inside `if (recipient) {`, not the test
  names, not the real-senders-plus-capture design of the transport tests.
- Don't add an approval notice, don't edit the email templates, and don't touch the modal, the OTP routes or `email.ts`:
  they belong to other packs.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Checked read-only at `ac3ac9f5` (`git show` / `git grep`) and against packs 02, 03 and 04 as written; nothing was run.

1. **Reliance on pack 04 (group 3).** Pack 04 as written preserves the POST handler, submitted paragraph and shared test helpers; extends the Prisma mock; imports both recipient fixtures (see §5b); adds four form tests, one route test and `OtpModal.sec1.test.tsx`; and appends `SEC-1 group 3 proof`. The route file retains its top-level `beforeEach`; the form file has file-level `afterEach`, not `beforeEach`. Expected baseline counts are transport 2, email 11, form 33 and route 21: total 67. This pack adds 10, producing 77. Retain the measured baseline checks. One assumption is kept from before: the OFF set-up `requireProfileOtp={false}` still goes straight to the form after pack 04's T8b (it is the existing test's set-up; pack 04's `continueAfterOtpGate` keeps the old body).
2. **T12c is pack 02's code.** Pack 02 section 4d already made the four `email.ts` guard edits; v6 lists `email.ts` for
   T12c, but this pack changes no `email.ts` line. Its T12c deliverable is the named `SEC1 admin` tests plus a
   two-guard mutation (§5e) that temporarily edits `email.ts` and restores it. Pack 02's own admin test is deliberately
   not renamed (A12 of the facts), so both coexist. v6 asks for no mutation for T12c; it is added because without it
   the new tests have no failing-first proof (pack 02 already fixed the code).
3. **`-t SEC1` counts in `sec1-transport.test.ts` grow from 1 to 6, and the group-2 gate text is now historical.**
   Transport counts grow from 1 to 6 under `-t SEC1`, and from 2 to 7 unfiltered. Re-running pack 03's six-file command therefore changes its expected counts from 9 to 14 filtered and from 33 to 38 unfiltered. Its recorded checkpoint receipts remain historical. This pack's four-file gate expects 77 unfiltered tests and 17 selected by `-t SEC1`. Later gates (T14G, T15G, T16b, T17 and the acceptance card's check 4 line `sec1-transport.test.ts -t SEC1`) must re-derive their expected counts.
4. **The confirmation `to` changes from raw `member.email` to the normalized `recipient`.** v6 says "derive
   confirmation recipient through adapter". Before this pack a stored `Real@Company.co.in` was passed as written (and
   lower-cased only by pack 02's transport); now the route passes `real@company.co.in`. Same SMTP result for a single address. A stored comma list (for example `a@x.in,b.in`) used to get a confirmation sent to its usable entry; it now gets none (test 2, part A).
5. **The administrator notice still shows the placeholder.** v6 says to keep the member email as content, so an
   administrator reads `sasha.shah@kronos.bni` in the notice for a placeholder member. That is arguably useful to the
   reviewer, but the owner may prefer a "no usable email" marker later. Not done here.
6. **Route-level tests cannot judge the administrator's address.** The profile route test mocks the whole email module,
   so the 2x2 member/administrator matrix of T12d is split: the route matrix varies the member address and whether the
   administrator sender fails (decisions and order), and the transport matrix varies both addresses with the real senders
   (dispatches). An array form for the confirmation sender is not possible (`to: string`); array lists are covered
   through `safeSendMail` directly and through the settings-change sender, which builds an array itself.
7. **T12b proves ordering, not durability.** `write.created` is a mocked value: whether the real
   `submitProfileRevision` returns `created: false` for a pending update is the canonical submission service's job
   (untouched, and covered only by the database-only `profile-preservation.integration.test.ts`, which `test:unit` does
   not run). v6 says actual durability remains staging acceptance; the PROOF wording says so.
8. **T11 negative assertion is wording-sensitive.** The card text must not match `/notif|approv|e-?mail|confirmation/i`.
   That is stricter than "the old sentence is gone"; if the owner ever changes the approved sentence to include one of
   those stems, the regex needs revisiting. The old text also lives in `docs/ux/workflows/W8-profile-submission.md`
   (lines 22, 70, 178) as workflow documentation; it is outside this pack and untouched.
9. **Bracketed vitest filters are literal.** Vitest 4.1.4 matches positional file filters using substring inclusion, so quoted brackets are literal. Keep the four-file baseline check to detect missing files or configuration differences.
10. **Staging mail isolation conflicts with check 5 and belongs to pack 07.** The swap plan locks staging down
    (`DISABLE_EMAILS=true`, blank SMTP credentials, the three notify addresses set to `disabled`, an outbound mail-port
    firewall rule), while acceptance-card check 5 needs the real notice paths and a capture relay. Not a pack 05
    concern, but pack 05's PROOF says check 5 is human and later. Also: the pack 02 gap about display-name forms
    (`"Ops" <ops@x.in>`) in `PROFILE_SUBMISSION_NOTIFY_EMAIL` or `CHAPTER_SETTINGS_NOTIFY_EMAIL` still applies; the
    production-shaped control here is a plain comma list. Check the real values before release. Semicolon-separated values (`a@x.in;b@y.in`) are also one malformed entry and send nothing; check the real notify values for `;` as well as display names.
11. **The OTP column of the outcome table cites group 2.** v6 T12G asks for a table separating OTP, confirmation and
    administrator mail, but its gate does not include `sec1-regression.test.ts`. The table therefore cites group 2's
    proof for OTP rows and this gate's `email.test.ts` test for the transport-level OTP suppression.
12. **The settings-change precheck is covered beyond v6's wording.** v6 T12c names the administrator-list precheck; the
    three guards in `sendChapterSettingsChangeEmail` are the same family and were edited by pack 02, so test 8 and the
    second half of the mutation cover them. The settings-change sender has one non-test caller (chapter detail PUT);
    its route is not touched or tested here.
13. **PROOF location and merge rules.** Same intentional override of v6 section 5 as pack 02 gap 7 and pack 03 gap 13:
    the group-4 proof is appended to `docs/sec1/SEC-1-PROOF.md`, committed by Khushi and merged by our review job.
    Review agents review and merge. For both `next` and `hotfix/sec1`, these gates replace the per-SHA Sasha approval
    requirement: pipeline green on the exact head SHA, our checks PASS, Sol PASS, mergeable, and next window. Every
    changed head requires fresh review. The requirement to be up to date with `next` does not apply to `hotfix/sec1`.

