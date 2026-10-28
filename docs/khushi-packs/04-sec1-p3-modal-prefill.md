# Task pack 04: SEC-1 phase 3: the OTP modal only advances on a confirmed reply, the form follows "OTP is off", and the profile prefill drops unusable emails (SEC1-T8a..T10)

For: Khushi. Written by the Kronos review session (Opus). Risk: High (the member's verification screen, the parent form
state that holds their unsaved work, and the profile GET every member loads). Our review job merges your MR into
`hotfix/sec1` in the next window after review, not into `next` or `main`.

Target: see 00-INDEX.md.

**Start rule:** don't start until our message says **pack 03's MR is merged into `hotfix/sec1`** and names the
`hotfix/sec1` SHA to branch from. Until then, read this pack but don't create branches or push anything.

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see in the
code, follow **"If you get stuck"** at the end; don't guess.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup and pack-03 check | §2 |
| 2 | Repair the 26 FORM_TEST fixtures; the 29 old tests stay green on the unchanged code | §5a |
| 3 | Write the new tests (MODAL_TEST, four FORM_TEST journeys, PROFILE_TEST); run them red | §5b, §5c, §5d, §5e |
| 4 | SEC1-T8a: `OtpModal.tsx` | §4a |
| 5 | SEC1-T8b: `ProfileForm.tsx` (do 4 and 5 before you run `tsc` or commit) | §4b |
| 6 | SEC1-T9a: profile `route.ts` | §4c |
| 7 | Rerun: everything green | §5e |
| 8 | Commit 1 (the checkpoint), then the two mutation proofs | §7, §5f |
| 9 | SEC1-T10: the gate (four commands) + PROOF section, commit 2, MR | §6, §7 |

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
After packs 02 and 03 the server never sends a code to an unusable address and answers with exact, error-only bodies.
The member's screen does not yet match:
1. **The modal advances on anything.** `OtpModal.tsx:52-56` treats every `200` as "code sent": it stores
   `data.maskedEmail` (even `undefined`) and shows the code-entry screen. A reply of `{ otpRequired: false }` (OTP is off
   for the chapter) shows "Enter the 6-digit code sent to" an empty mask. `handleVerify` (`:80-83`) calls `onVerified()`
   on any `200`. The modal also invents a masked address from the `email` prop (`:30-37`) before the server has said
   anything, and shows words that promise things the server has not confirmed.
2. **"OTP is off" never reaches the parent.** `ProfileForm.tsx` has one handler, `handleOtpVerified` (`:589-626`), and
   it sets `otpRequiredNow` to **true**. There is no way to tell the parent "no code is needed". After OTP-off, the
   member's next update would open the modal again, and the OFF effect (`:536-542`) would reload the profile over any
   unsaved values.
3. **The profile GET prefills placeholders.** `profile/route.ts` blanks only `pending-` (`:93`, `:153`); it returns
   `profile.email` untouched (`:107`) and overlays pending submission data (`:160-162`) with no check. A fabricated
   `x.y@kronos.bni` or `PLACEHOLDER` reaches the read-only email field and is posted back in the next submission.

This pack: (T8a) makes the modal act only on a confirmed reply and use the approved words; (T8b) gives the parent a
second handler for "OTP is off" that neither sets OTP back to on nor reloads over the member's work; (T8c) tests the
composed journey with the real modal inside the real form; (T9a/T9b) blanks unusable emails in the GET result; (T10)
gates it all.

The four approved D2 strings this pack uses (copy them **exactly**, including the full stops):
- Before sending: `Request a verification code using the email address set up for your verification.`
- Address fallback: `Email address set up for your verification`
- Code entry: `Enter the 6-digit code for {maskedEmail}. Check your inbox and spam folder.`
- Unexpected body: `Unable to confirm verification status. Please try again.`

The 400 and 503 strings of pack 03 are shown by the modal as the server sends them (the modal doesn't copy them). The
submitted-screen string and the alternate-address error are not part of this pack: don't touch the submitted screen
(`ProfileForm.tsx:1009-1012`; it belongs to the next pack).

Decisions already made for you (don't reopen them):
- **Send is strict.** Only `{ otpRequired: true, maskedEmail: <non-blank string> }` enters verification, and only
  `{ otpRequired: false }` means OTP is off. Any other `200` body shows the unexpected-body string.
- **Verify is strict too.** Only `{ verified: true, otpRequired: true }` calls `onVerified`; only
  `{ verified: true, otpRequired: false }` calls the new `onOtpNotRequired`. Any other `200` body shows the
  unexpected-body string. These are exactly the two bodies the real verify route sends (`verify/route.ts:60` and `:94`).
  This is why §5a repairs 13 send and 13 verify fixtures.
- **Server error text is shown as sent.** If an error reply has no `error` string (or isn't JSON), the old fallbacks stay:
  `Failed to send OTP` and `Verification failed`. They are not D2 strings and don't change.
- The modal no longer takes an `email` prop and the parent drops its `memberEmail` state: the browser never shows an
  address the server didn't send.

## 2. Branch
```bash
HOTFIX_SHA=<the full SHA named in our start message>
git fetch gitlab
git rev-parse gitlab/hotfix/sec1                       # Must print $HOTFIX_SHA exactly. If the remote has advanced, obtain a replacement start message naming the approved SHA before branching.
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 gitlab/hotfix/sec1 && echo BASE-OK
git log --oneline ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85..gitlab/hotfix/sec1   # only packs 02 and 03's commits and our merges of them
git ls-tree --name-only gitlab/hotfix/sec1 src/lib/member-access/ src/test/ docs/sec1/
git grep -n "export function isEmailSendingDisabled" gitlab/hotfix/sec1 -- src/lib/email.ts && echo PACK03-OK
git grep -n "SEC-1 group 2 proof" gitlab/hotfix/sec1 -- docs/sec1/SEC-1-PROOF.md
```
The `ls-tree` must list `src/lib/member-access/recipient.ts`, `recipient.test.ts`, `sec1-regression.test.ts`,
`sec1-transport.test.ts`, `src/test/sec1-recipient-cases.ts` and `docs/sec1/SEC-1-PROOF.md`; the last `git grep` must
print one line. If any check fails, stop (see "If you get stuck").

Then create your work branch from it:
```bash
git worktree add .worktrees/sec1-p3-modal-prefill -b sec1/p3-modal-prefill gitlab/hotfix/sec1
cd .worktrees/sec1-p3-modal-prefill
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK
```
- Run every later command inside that worktree.
- **Never** branch from `next` or `main`, and never merge or cherry-pick anything from `next` into this branch.
- If pack 03's worktree (`.worktrees/sec1-p2-otp-route`) is still there and its MR is merged, remove it now:
  `git worktree remove .worktrees/sec1-p2-otp-route` (from the main checkout).

## 3. Files you may change (only these 7)
Line numbers are at `ac3ac9f5`. Packs 02 and 03 didn't touch files 1-5 except as the table says; no line in them moved.

| # | File | Lines at `ac3ac9f5` | What |
|---|---|---|---|
| 1 | `src/app/profile/[token]/[memberId]/OtpModal.tsx` | whole file (227 lines) | §4a: you replace the whole file |
| 2 | `src/app/profile/[token]/[memberId]/OtpModal.sec1.test.tsx` | new | §5b |
| 3 | `src/app/profile/[token]/[memberId]/ProfileForm.tsx` | 174, 213, 356, 536-542, 550, 589-626, 2102-2106 | §4b |
| 4 | `src/app/profile/[token]/[memberId]/ProfileForm.test.tsx` | 26 fixture lines (pack 02 changed only strings on lines 90, 151, 221, 307, 366, 809) + new describe at the end (after line 1452) | §5a, §5c |
| 5 | `src/app/api/public/[token]/members/[memberId]/profile/route.ts` | 14 (import), 27 (helper), 93, 107, 153, 160-162 | §4c |
| 6 | `src/app/api/public/[token]/members/[memberId]/profile/route.test.ts` | 5 (prisma mock), end of file | §5d (pack 02 changed only strings on lines 55, 143, 156, 227) |
| 7 | `docs/sec1/SEC-1-PROOF.md` | pack 03's file | append a group-3 section (§6) |

Don't touch: the send and verify routes (and their tests), `src/lib/otp.ts`, `src/lib/email.ts`,
`src/lib/member-access/*`, `src/lib/profile-otp-policy.ts`, `src/test/sec1-recipient-cases.ts`, the submitted screen
(`ProfileForm.tsx:999-1051`), draft restoration (`ProfileForm.tsx:629-644`), the draft routes, `profilePayload.ts`,
`vitest.config.ts`, `package.json`, Prisma. The five Playwright files `tests/maps-picker-visual.spec.ts`,
`tests/photo-positioner-badge-zoom.spec.ts`, `tests/photo-positioner-symptoms.spec.ts`,
`tests/photo-positioner-visual.spec.ts` and `tests/photo-positioner-zoom-only.spec.ts` mock the old send/verify bodies;
they are manual local specs that no CI job or `test:unit` runs. Leave them alone (a separate follow-up handles them; see "Plan gaps").

New test names must be exactly as written below (the acceptance card searches for them).

## 4. The exact code

### 4a. `OtpModal.tsx` (SEC1-T8a): replace the whole file with this
Rules this code must keep (the review checks each one):
- No `email` prop and no client-side masking. The only address text on screen is `serverMaskedEmail`.
- `onOtpNotRequired: () => void` is a **required** prop.
- Send enters verification only for `otpRequired === true` plus a non-blank string mask; `otpRequired === false` calls
  `onOtpNotRequired` and nothing else; every other `200` body throws the unexpected-body string.
- Verify calls `onVerified` only for `verified === true && otpRequired === true`, `onOtpNotRequired` only for
  `verified === true && otpRequired === false`; anything else on `200` throws the unexpected-body string.
- A non-`ok` reply shows the server's `error` string if it is a non-empty string, else the old fallback. A body that
  isn't JSON is treated as empty (never shows a parse error to the member).
- Markup, class names, headings, button labels (`Send Verification Code`, `Verify & Submit`, `Send again`), the `------`
  placeholder and the request bodies (`{ memberId }` and `{ memberId, code }`) are unchanged.

```tsx
"use client";

import { useState } from "react";
import { Mail, X, Loader2, ShieldCheck } from "lucide-react";

// SEC-1 / owner decision D2: approved member-facing copy. Exact text.
const UNEXPECTED_BODY_ERROR = "Unable to confirm verification status. Please try again.";
const BEFORE_SENDING_COPY = "Request a verification code using the email address set up for your verification.";
const ADDRESS_FALLBACK = "Email address set up for your verification";

interface OtpModalProps {
  open: boolean;
  onClose: () => void;
  /** The verified grant is HttpOnly; no OTP code leaves this component. */
  onVerified: () => void;
  /** The server confirmed that this chapter needs no code (from the send or the verify reply). */
  onOtpNotRequired: () => void;
  token: string;
  memberId: string;
}

/** A reply body as a plain object. Anything else (non-JSON, null, array, scalar) counts as empty. */
function bodyOf(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function errorTextOf(body: Record<string, unknown>, fallback: string): string {
  return typeof body.error === "string" && body.error.length > 0 ? body.error : fallback;
}

export function OtpModal({
  open,
  onClose,
  onVerified,
  onOtpNotRequired,
  token,
  memberId,
}: OtpModalProps) {
  const [step, setStep] = useState<"send" | "verify">("send");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // The ONLY address text this modal ever shows: what the server sent after a confirmed send.
  const [serverMaskedEmail, setServerMaskedEmail] = useState("");

  if (!open) return null;

  async function handleSend() {
    setError("");
    setLoading(true);

    try {
      const res = await fetch(`/api/public/${token}/otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId }),
      });

      const data = bodyOf(await res.json().catch(() => null));
      if (!res.ok) throw new Error(errorTextOf(data, "Failed to send OTP"));

      if (data.otpRequired === false) {
        onOtpNotRequired();
        return;
      }
      if (
        data.otpRequired === true &&
        typeof data.maskedEmail === "string" &&
        data.maskedEmail.trim().length > 0
      ) {
        setServerMaskedEmail(data.maskedEmail);
        setStep("verify");
        return;
      }
      throw new Error(UNEXPECTED_BODY_ERROR);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send OTP");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify() {
    if (code.length !== 6) {
      setError("Please enter the 6-digit code");
      return;
    }

    setError("");
    setLoading(true);

    try {
      const res = await fetch(`/api/public/${token}/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId, code }),
      });

      const data = bodyOf(await res.json().catch(() => null));
      if (!res.ok) throw new Error(errorTextOf(data, "Verification failed"));

      if (data.verified === true && data.otpRequired === true) {
        onVerified();
        return;
      }
      if (data.verified === true && data.otpRequired === false) {
        onOtpNotRequired();
        return;
      }
      throw new Error(UNEXPECTED_BODY_ERROR);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  }

  function handleResend() {
    setStep("send");
    setCode("");
    setError("");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-card rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-full bg-primary/10">
              <ShieldCheck className="w-5 h-5 text-primary" />
            </div>
            <h3 className="text-lg font-semibold text-foreground">
              Email Verification
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-accent transition-colors"
          >
            <X className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>

        <div className="px-6 pb-6 pt-2">
          {step === "send" ? (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">{BEFORE_SENDING_COPY}</p>

              <div className="flex items-center gap-3 p-3 rounded-lg bg-muted border border-border">
                <Mail className="w-5 h-5 text-muted-foreground shrink-0" />
                <span className="text-sm font-medium text-foreground">
                  {serverMaskedEmail || ADDRESS_FALLBACK}
                </span>
              </div>

              {/*
                The client never knows the address: the send endpoint alone
                decides whether a usable one exists (400 with its own message
                when not) and this modal shows that message through `setError`.
              */}

              {error && (
                <p className="text-sm text-status-error-text bg-status-error rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="button"
                onClick={handleSend}
                disabled={loading}
                className="w-full py-3 rounded-xl bg-primary hover:bg-primary/85 text-primary-foreground font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Mail className="w-4 h-4" />
                )}
                {loading ? "Sending..." : "Send Verification Code"}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Enter the 6-digit code for{" "}
                <span className="font-medium text-foreground">{serverMaskedEmail}</span>
                {". Check your inbox and spam folder."}
              </p>

              <div>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                    setCode(v);
                  }}
                  className="w-full text-center text-3xl font-mono tracking-[0.5em] py-4 rounded-lg border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary/50 transition-all"
                  placeholder="------"
                  maxLength={6}
                  autoFocus
                />
              </div>

              {error && (
                <p className="text-sm text-status-error-text bg-status-error rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="button"
                onClick={handleVerify}
                disabled={loading || code.length !== 6}
                className="w-full py-3 rounded-xl bg-primary hover:bg-primary/85 text-primary-foreground font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                {loading ? "Verifying..." : "Verify & Submit"}
              </button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={handleResend}
                  className="text-sm text-primary hover:underline"
                >
                  Send again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
```

### 4b. `ProfileForm.tsx` (SEC1-T8b): five edits
Do this together with §4a, before you run `tsc` (until both are done the two files disagree about the modal's props).

**Edit 1: remove the client email state.** Delete line 174 `const [memberEmail, setMemberEmail] = useState("");` and
line 356 `setMemberEmail(hydrated.email || "");`. After this, `git grep -n "memberEmail" -- "src/app/profile"` prints nothing.

**Edit 2: the skip ref.** Directly below line 213 (`const otpReverifyForConflictRef = useRef(false);`) add:
```ts
  // SEC-1: set when the server confirms OTP is off, so the OFF effect below skips
  // the one bundle reload that would otherwise overwrite the member's in-memory values.
  const skipNextOtpOffBundleRef = useRef(false);
```
In `handleSelectMember`, directly below `otpReverifyForConflictRef.current = false;`, add `skipNextOtpOffBundleRef.current = false;`.

**Edit 3: the OFF effect.** Replace the effect at lines 536-542 (comment included) with:
```ts
  // OFF chapters load directly. An ON transition makes the next protected
  // request re-open verification while preserving in-memory form state.
  // SEC-1: when the modal itself learned that OTP is off, handleOtpNotRequired
  // owns the load or the continuation, so this effect skips exactly once.
  useEffect(() => {
    if (otpRequiredNow) return;
    if (!selectedMemberId) return;
    if (skipNextOtpOffBundleRef.current) {
      skipNextOtpOffBundleRef.current = false;
      return;
    }
    fetchProfileBundle(selectedMemberId);
  }, [otpRequiredNow, selectedMemberId, fetchProfileBundle]);
```

**Edit 4: one continuation, two handlers.** Replace lines 589-626 (from the comment `// ── OTP-first: verify success ...`
through the closing `}` of `handleOtpVerified`) with:
```ts
  // ── OTP gate passed: the code was verified, or the server said none is needed ─
  // One continuation for both outcomes so they cannot drift apart.
  async function continueAfterOtpGate() {
    // Two flows:
    //   1. Initial verification on session entry → load the profile bundle.
    //   2. Re-verification triggered by 401 mid-submit → retry the submit.
    if (otpReverifyForSubmitRef.current) {
      otpReverifyForSubmitRef.current = false;
      await submitProfile();
      return;
    }

    if (otpReverifyForAutosaveRef.current) {
      otpReverifyForAutosaveRef.current = false;
      setSessionStatus("formReady");
      // Preserve the member's edited fields and draft revision. Changing this
      // nonce schedules the same logical draft request after the fresh grant.
      setAutosaveRetryNonce((nonce) => nonce + 1);
      return;
    }

    if (otpReverifyForConflictRef.current) {
      otpReverifyForConflictRef.current = false;
      // The 409 has not been correlated to this browser's submitted draft.
      // Keep the local form and leave the guarded reload decision to the user.
      setSessionStatus("formReady");
      return;
    }

    setSessionStatus("otpVerified");
    if (selectedMemberId) {
      await fetchProfileBundle(selectedMemberId);
      setSessionStatus("formReady");
    }
  }

  // ── OTP-first: verify success → close modal + continue ──────────────────
  async function handleOtpVerified() {
    setVerifiedOtp(true);
    setOtpRequiredNow(true);
    setOtpModalOpen(false);
    await continueAfterOtpGate();
  }

  // SEC-1: the server confirmed this chapter needs no code. Never set
  // otpRequiredNow to true here, and never let the OFF effect reload the bundle
  // over the member's work (the continuation above loads it when it must).
  async function handleOtpNotRequired() {
    if (otpRequiredNow) skipNextOtpOffBundleRef.current = true;
    setVerifiedOtp(true);
    setOtpRequiredNow(false);
    setOtpModalOpen(false);
    await continueAfterOtpGate();
  }
```
Everything inside `continueAfterOtpGate` is the old body of `handleOtpVerified` below its three setters, character for
character. `handleOtpVerified`'s behaviour doesn't change.

**Edit 5: the modal element** (lines 2091-2106). Replace the `<OtpModal ... />` element with the same element where the
`email=` line is gone and one line is added:
```tsx
          onVerified={handleOtpVerified}
          onOtpNotRequired={handleOtpNotRequired}
          token={token}
          memberId={selectedMemberId}
        />
```
(`key`, `open` and the whole `onClose` stay as they are; the last line before `/>` was `email={form.email || memberEmail}`.)

Rules this code must keep (the review checks each one):
- `handleOtpNotRequired` never calls `setOtpRequiredNow(true)` and never calls `fetchProfileBundle` itself except through
  the shared initial-path branch.
- The skip ref is set only when `otpRequiredNow` is currently true, and the OFF effect clears it when it consumes it.
- Nothing else in the file changes: `handleSelectMember` gains only the skip-ref reset; not the 401 branches (`:342-349`,
  `:462-472`, `:738-748`, `:895-908`), not `startProfileUpdate`, not the submitted screen, not draft restoration, not
  request IDs or draft revisions.

### 4c. `profile/route.ts` (SEC1-T9a): five edits
**Edit 1: import.** Below line 14 (`import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";`) add:
```ts
import { isUnusableMemberEmail } from "@/lib/member-access/recipient";
```
**Edit 2: helper.** Directly below line 27 (`type RouteParams = ...`) add a blank line and:
```ts
/**
 * SEC-1 / owner decision D3: a prefill email is the stored string exactly as
 * written when it is usable, and "" when it is not (non-string, blank, pending-*,
 * .bni, PLACEHOLDER, reserved or malformed). Spelling is preserved on purpose, so
 * do NOT use codeEmailFor here (it lower-cases). Draft restoration is not covered.
 */
function prefillEmail(value: unknown): string {
  return typeof value === "string" && !isUnusableMemberEmail(value) ? value : "";
}
```
**Edit 3: the three sites.** Line 93 and line 153 (both read `email: member.email?.startsWith("pending-") ? "" : member.email,`)
become `email: prefillEmail(member.email),`. Line 107 (`email: profile.email,`) becomes `email: prefillEmail(profile.email),`.

**Edit 4: the final overlay.** Replace lines 160-162:
```ts
  const data = pending
    ? { ...baseFromProfile, ...(pending.submittedData as Record<string, unknown>) }
    : baseFromProfile;
```
with:
```ts
  const overlaid = pending
    ? { ...baseFromProfile, ...(pending.submittedData as Record<string, unknown>) }
    : baseFromProfile;
  // SEC-1 / D3: sanitised whichever layer supplied the email (pending data wins first, then the check).
  const data = { ...overlaid, email: prefillEmail(overlaid.email) };
```
Rules this code must keep: usable spellings come back byte for byte (no trim, no lower-case); precedence is unchanged
(pending over profile over member default); an unusable pending email does **not** fall back to the profile's email (it
becomes `""`); the GET performs no write; nothing below line 168 changes; no other file is imported.



## 5. The exact tests

### 5a. T2b leftover: repair 26 FORM_TEST fixtures first (this is a no-op on the unchanged code)
Pack 02 deliberately left `ProfileForm.test.tsx`'s OTP mocks alone. The strict modal needs the real reply bodies, so
repair them now, **before** any code change. In `src/app/profile/[token]/[memberId]/ProfileForm.test.tsx`:
- **13 send mocks** (`/otp/send`): change `({ maskedEmail: ... })` to `({ otpRequired: true, maskedEmail: ... })`. Lines
  151, 221, 307, 366, 420, 460, 521, 553, 669, 740, 809, 1264, 1308. Keep each mask string as pack 02 left it.
- **13 verify mocks** (`/otp/verify`): change the body to `({ verified: true, otpRequired: true })`. Lines 154, 224,
  310 (now `({ ok: true })`) and 369, 421, 461, 522, 554, 670, 742, 810, 1265, 1309 (now `({})`).
- Do **not** touch any other `({})` (for example lines 1219, 1276, 1320) and not the throw at line 1216.

Optional shortcut (from the worktree root; check the result with the greps below, not by eye):
```bash
F="src/app/profile/[token]/[memberId]/ProfileForm.test.tsx"
sed -i -E 's/json: async \(\) => \(\{ maskedEmail:/json: async () => ({ otpRequired: true, maskedEmail:/' "$F"
for n in 154 224 310; do sed -i -E "${n}s/json: async \(\) => \(\{ ok: true \}\)/json: async () => ({ verified: true, otpRequired: true })/" "$F"; done
for n in 369 421 461 522 554 670 742 810 1265 1309; do sed -i -E "${n}s/json: async \(\) => \(\{\}\)/json: async () => ({ verified: true, otpRequired: true })/" "$F"; done
grep -c "otpRequired: true, maskedEmail" "$F"        # 13
grep -c "verified: true, otpRequired: true" "$F"      # 13
git diff --shortstat -- "$F"                          # 26 insertions(+), 26 deletions(-)
```
Then run, on the **unchanged** code (receipt for card line 8):
```bash
npm run test:unit -- "[memberId]/ProfileForm.test.tsx"
```
Expected: 1 file, **29 passed**. The repaired fixtures work with both the old and the new modal; if any of the 29 fails,
you edited a wrong line: fix the fixture, never the test logic.

### 5b. T8a: NEW `src/app/profile/[token]/[memberId]/OtpModal.sec1.test.tsx` (dom project)
Create the file with exactly this content. 24 tests: 7 groups, 3 of them `it.each` tables (5, 8 and 7 rows).

```tsx
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OtpModal } from "./OtpModal";

const TOKEN = "tok-abcdef1234567890";
const MEMBER_ID = "member-1";
const MASK = "re**@company.co.in";
const UNUSABLE_RECIPIENT_ERROR = "No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help.";
const SENDING_DISABLED_ERROR = "Verification email is temporarily unavailable. Please try again later or contact your chapter administrator.";
const UNEXPECTED_BODY_ERROR = "Unable to confirm verification status. Please try again.";
const BEFORE_SENDING = "Request a verification code using the email address set up for your verification.";
const ADDRESS_FALLBACK = "Email address set up for your verification";
const codeEntry = (mask: string) => `Enter the 6-digit code for ${mask}. Check your inbox and spam folder.`;

type Reply = { status?: number; body?: unknown; jsonThrows?: boolean };

/** Replaces fetch only. Returns every POST the modal made. */
function stubFetch(replies: { send?: Reply; verify?: Reply }) {
  const posts: Array<{ url: string; body: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    posts.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const reply = (url.endsWith("/otp/send") ? replies.send : replies.verify) ?? { body: {} };
    const status = reply.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        if (reply.jsonThrows) throw new SyntaxError("Unexpected token < in JSON");
        return reply.body;
      },
    } as unknown as Response;
  }));
  return posts;
}

function mount() {
  const onClose = vi.fn();
  const onVerified = vi.fn();
  const onOtpNotRequired = vi.fn();
  render(
    <OtpModal open onClose={onClose} onVerified={onVerified} onOtpNotRequired={onOtpNotRequired} token={TOKEN} memberId={MEMBER_ID} />,
  );
  return { onClose, onVerified, onOtpNotRequired };
}

const sendButton = () => screen.getByRole("button", { name: /Send Verification Code/i });
/** The <p> whose whole text is exactly `text` (null if none). */
function paragraph(text: string) {
  return screen.queryByText((_content, element) => element?.tagName === "P" && element.textContent === text);
}
async function reachVerifyStep() {
  fireEvent.click(sendButton());
  await waitFor(() => expect(screen.getByPlaceholderText("------")).toBeInTheDocument());
}
function enterCodeAndVerify() {
  fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
}
/** The sending screen is still shown, with `errorText`, and nothing claims a code was sent. */
async function expectStillSending(errorText: string) {
  await waitFor(() => expect(screen.getByText(errorText)).toBeInTheDocument());
  expect(paragraph(BEFORE_SENDING)).not.toBeNull();
  expect(screen.getByText(ADDRESS_FALLBACK)).toBeInTheDocument();
  expect(sendButton()).toBeEnabled();
  expect(screen.queryByPlaceholderText("------")).toBeNull();
  expect(screen.queryByText(/Enter the 6-digit code/i)).toBeNull();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("OtpModal SEC-1 outcomes", () => {
  it("SEC1 modal send step shows approved copy and ignores any client email", () => {
    stubFetch({});
    // A stale caller that still passes `email` must not leak it onto the screen.
    const legacy = { email: "leaky.member@company.co.in" } as object;
    render(
      <OtpModal open onClose={vi.fn()} onVerified={vi.fn()} onOtpNotRequired={vi.fn()} token={TOKEN} memberId={MEMBER_ID} {...legacy} />,
    );
    expect(paragraph(BEFORE_SENDING)).not.toBeNull();
    expect(screen.getByText(ADDRESS_FALLBACK)).toBeInTheDocument();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/leak/i);
    expect(text).not.toMatch(/le\*+@company/i);
    expect(text).not.toContain("registered email");
    expect(text).not.toContain("We'll send");
  });

  it("SEC1 modal confirmed send posts only the member ID and enters verification with the server mask", async () => {
    const posts = stubFetch({ send: { body: { otpRequired: true, maskedEmail: MASK } } });
    const { onVerified, onOtpNotRequired } = mount();
    await reachVerifyStep();
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe(`/api/public/${TOKEN}/otp/send`);
    expect(posts[0].body).toEqual({ memberId: MEMBER_ID });
    expect(paragraph(codeEntry(MASK))).not.toBeNull();
    expect(onVerified).not.toHaveBeenCalled();
    expect(onOtpNotRequired).not.toHaveBeenCalled();
  });

  it("SEC1 modal OTP-off send invokes the OTP-off callback only", async () => {
    const posts = stubFetch({ send: { body: { otpRequired: false } } });
    const { onVerified, onOtpNotRequired } = mount();
    fireEvent.click(sendButton());
    await waitFor(() => expect(onOtpNotRequired).toHaveBeenCalledTimes(1));
    expect(onVerified).not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText("------")).toBeNull();
    expect(screen.queryByText(/Enter the 6-digit code/i)).toBeNull();
    expect(posts).toHaveLength(1);
  });

  const REJECTED_SENDS = [
    { label: "400 unusable recipient", status: 400, body: { error: UNUSABLE_RECIPIENT_ERROR }, shown: UNUSABLE_RECIPIENT_ERROR },
    { label: "503 sending disabled", status: 503, body: { error: SENDING_DISABLED_ERROR }, shown: SENDING_DISABLED_ERROR },
    { label: "400 recipient managed by the chapter", status: 400, body: { error: "OTP recipient is managed by the chapter" }, shown: "OTP recipient is managed by the chapter" },
    { label: "429 rate limit", status: 429, body: { error: "Too many verification codes requested. Please try again later." }, shown: "Too many verification codes requested. Please try again later." },
    { label: "500 without an error message", status: 500, body: {}, shown: "Failed to send OTP" },
  ];
  it.each(REJECTED_SENDS)("SEC1 modal rejected send $label keeps the sending state", async ({ status, body, shown }) => {
    stubFetch({ send: { status, body } });
    const { onVerified, onOtpNotRequired } = mount();
    fireEvent.click(sendButton());
    await expectStillSending(shown);
    expect(onVerified).not.toHaveBeenCalled();
    expect(onOtpNotRequired).not.toHaveBeenCalled();
  });

  const UNEXPECTED_SEND_BODIES = [
    { label: "empty object", body: {} },
    { label: "old shape without otpRequired", body: { maskedEmail: MASK } },
    { label: "otpRequired true without a mask", body: { otpRequired: true } },
    { label: "otpRequired true with an empty mask", body: { otpRequired: true, maskedEmail: "" } },
    { label: "otpRequired true with a blank mask", body: { otpRequired: true, maskedEmail: "   " } },
    { label: "otpRequired as a string", body: { otpRequired: "true", maskedEmail: MASK } },
    { label: "JSON null", body: null },
    { label: "a non-JSON body", body: undefined, jsonThrows: true },
  ];
  it.each(UNEXPECTED_SEND_BODIES)("SEC1 modal unexpected send body ($label) shows the approved error", async ({ body, jsonThrows }) => {
    stubFetch({ send: { body, jsonThrows } });
    const { onVerified, onOtpNotRequired } = mount();
    fireEvent.click(sendButton());
    await expectStillSending(UNEXPECTED_BODY_ERROR);
    expect(onVerified).not.toHaveBeenCalled();
    expect(onOtpNotRequired).not.toHaveBeenCalled();
  });

  it("SEC1 modal verify routes ON and OFF replies to the right callback", async () => {
    // ON: { verified: true, otpRequired: true } -> onVerified only.
    const posts = stubFetch({
      send: { body: { otpRequired: true, maskedEmail: MASK } },
      verify: { body: { verified: true, otpRequired: true } },
    });
    const on = mount();
    await reachVerifyStep();
    enterCodeAndVerify();
    await waitFor(() => expect(on.onVerified).toHaveBeenCalledTimes(1));
    expect(on.onOtpNotRequired).not.toHaveBeenCalled();
    expect(posts[1]).toEqual({ url: `/api/public/${TOKEN}/otp/verify`, body: { memberId: MEMBER_ID, code: "123456" } });
    cleanup();

    // OFF: { verified: true, otpRequired: false } -> onOtpNotRequired only.
    stubFetch({
      send: { body: { otpRequired: true, maskedEmail: MASK } },
      verify: { body: { verified: true, otpRequired: false } },
    });
    const off = mount();
    await reachVerifyStep();
    enterCodeAndVerify();
    await waitFor(() => expect(off.onOtpNotRequired).toHaveBeenCalledTimes(1));
    expect(off.onVerified).not.toHaveBeenCalled();
  });

  const BAD_VERIFY_REPLIES = [
    { label: "200 empty object", status: 200, body: {}, shown: UNEXPECTED_BODY_ERROR },
    { label: "200 { ok: true }", status: 200, body: { ok: true }, shown: UNEXPECTED_BODY_ERROR },
    { label: "200 { verified: true } only", status: 200, body: { verified: true }, shown: UNEXPECTED_BODY_ERROR },
    { label: "200 verified false", status: 200, body: { verified: false, otpRequired: true }, shown: UNEXPECTED_BODY_ERROR },
    { label: "200 otpRequired as a string", status: 200, body: { verified: true, otpRequired: "true" }, shown: UNEXPECTED_BODY_ERROR },
    { label: "401 invalid or expired", status: 401, body: { error: "Invalid or expired OTP" }, shown: "Invalid or expired OTP" },
    { label: "503 verification unavailable", status: 503, body: { error: "Profile verification is temporarily unavailable" }, shown: "Profile verification is temporarily unavailable" },
  ];
  it.each(BAD_VERIFY_REPLIES)("SEC1 modal failed or unexpected verify reply ($label) calls no callback", async ({ status, body, shown }) => {
    stubFetch({
      send: { body: { otpRequired: true, maskedEmail: MASK } },
      verify: { status, body },
    });
    const { onVerified, onOtpNotRequired } = mount();
    await reachVerifyStep();
    enterCodeAndVerify();
    await waitFor(() => expect(screen.getByText(shown)).toBeInTheDocument());
    expect(screen.getByPlaceholderText("------")).toBeInTheDocument(); // still on the code screen
    expect(onVerified).not.toHaveBeenCalled();
    expect(onOtpNotRequired).not.toHaveBeenCalled();
  });
});
```

### 5c. T8b + T8c: add a describe at the very end of `ProfileForm.test.tsx` (after line 1452)
Four tests that mount the **real** `ProfileForm` with the **real** `OtpModal`; only `fetch` is replaced. Callback spies
alone can't pass: each test checks what the member sees and how many times the profile bundle was fetched. The
labelled `expect(..., "profile bundle loads once")` calls are what the §5f mutation proof looks for: keep the labels.
The file's existing imports (`render`, `screen`, `fireEvent`, `act`, `waitFor`, `vi`, `describe`, `it`, `expect`,
`ProfileForm`) and constants (`TOKEN`, `MEMBER_ID`, `membersBody`, `baseProfileBody`) are all you need. No fake timers:
the autosave debounce runs in real time, so the waits that depend on it pass the explicit `{ timeout: 3000 }` option shown.

```tsx
// ---------------------------------------------------------------------------
// SEC-1 (T8b/T8c): the parent follows "OTP is off". Real ProfileForm + real OtpModal; only fetch is replaced.
// ---------------------------------------------------------------------------
describe("ProfileForm: SEC1 OTP-off transition", () => {
  const PROFILE = `/members/${MEMBER_ID}/profile`;
  const MASKED = { otpRequired: true, maskedEmail: "sa**@company.co.in" };
  const reply = (status: number, body: unknown) =>
    ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  const clickSend = () => fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));

  function stubJourney(handlers: {
    send: (n: number) => Response;
    verify?: (n: number) => Response;
    profilePost?: (n: number) => Response;
    draftPut?: (n: number) => Response;
  }) {
    const calls: string[] = [];
    const posts: Array<Record<string, unknown>> = [];
    const draftPuts: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      const path = url.replace(`/api/public/${TOKEN}`, "");
      calls.push(`${method} ${path}`);
      const n = calls.filter((c) => c === `${method} ${path}`).length;
      if (path === "/members") return reply(200, membersBody);
      if (path === "/otp/send") return handlers.send(n);
      if (path === "/otp/verify") {
        if (!handlers.verify) throw new Error("verify must not be called when OTP is off");
        return handlers.verify(n);
      }
      if (path === PROFILE && method === "GET") return reply(200, baseProfileBody);
      if (path === PROFILE && method === "POST") {
        posts.push(JSON.parse(String(init?.body)));
        return handlers.profilePost ? handlers.profilePost(n) : reply(200, { data: { id: "submission-1" } });
      }
      if (path === `${PROFILE}/draft` && method === "GET") {
        return reply(200, { data: null, updatedAt: null, draftId: "draft-1", revision: 7 });
      }
      if (path === `${PROFILE}/draft` && method === "PUT") {
        draftPuts.push(JSON.parse(String(init?.body)));
        return handlers.draftPut ? handlers.draftPut(n) : reply(200, { data: { id: "draft-1", revision: 8 } });
      }
      if (path === `${PROFILE}/status`) return reply(200, { pendingSubmission: null, lastApprovedAt: null });
      return reply(404, {});
    }));
    const count = (method: string, path: string) => calls.filter((c) => c === `${method} ${path}`).length;
    return { count, posts, draftPuts };
  }

  it("SEC1 OTP-off send reply opens the form once, then submit and Update profile need no code", async () => {
    const { count } = stubJourney({ send: () => reply(200, { otpRequired: false }) });
    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} />);
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    clickSend();
    await waitFor(() => screen.getByPlaceholderText("First name"));
    await settle();

    expect(screen.queryByText(/Email Verification/i)).toBeNull();
    expect(screen.queryByPlaceholderText("------")).toBeNull();
    expect(count("GET", PROFILE), "profile bundle loads once").toBe(1);
    expect(count("GET", `${PROFILE}/draft`), "draft loads once").toBe(1);
    expect(count("GET", `${PROFILE}/status`), "status loads once").toBe(1);
    expect(count("POST", "/otp/send"), "one send").toBe(1);
    expect(count("POST", "/otp/verify"), "no verify").toBe(0);

    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i }));
    await waitFor(() => expect(screen.getByText(/Profile Submitted!/i)).toBeInTheDocument());
    expect(count("POST", PROFILE), "one submission").toBe(1);

    fireEvent.click(screen.getByRole("button", { name: /Update profile/i }));
    await waitFor(() => expect(count("GET", PROFILE), "Update profile reloads the bundle once").toBe(2));
    await waitFor(() => screen.getByPlaceholderText("First name"));
    await settle();
    expect(screen.queryByText(/Email Verification/i), "no modal after Update profile").toBeNull();
    expect(screen.queryByPlaceholderText("------")).toBeNull();
    expect(count("POST", "/otp/send"), "still one send").toBe(1);
    expect(count("POST", "/otp/verify"), "still no verify").toBe(0);
    expect(count("GET", PROFILE), "no further reload").toBe(2);
  });

  it("SEC1 OTP-off verify reply after a code was sent also opens the form without another modal", async () => {
    const { count } = stubJourney({
      send: () => reply(200, MASKED),
      verify: () => reply(200, { verified: true, otpRequired: false }),
    });
    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} />);
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    clickSend();
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
    await waitFor(() => screen.getByPlaceholderText("First name"));
    await settle();

    expect(screen.queryByText(/Email Verification/i)).toBeNull();
    expect(count("GET", PROFILE), "profile bundle loads once").toBe(1);
    expect(count("POST", "/otp/verify"), "one verify").toBe(1);

    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i }));
    await waitFor(() => expect(screen.getByText(/Profile Submitted!/i)).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Update profile/i }));
    await waitFor(() => expect(count("GET", PROFILE), "Update profile reloads the bundle once").toBe(2));
    await waitFor(() => screen.getByPlaceholderText("First name"));
    await settle();
    expect(screen.queryByText(/Email Verification/i), "no modal after Update profile").toBeNull();
    expect(count("POST", "/otp/send"), "still one send").toBe(1);
    expect(count("POST", "/otp/verify"), "still one verify").toBe(1);
  });

  it("SEC1 OTP-off keeps dirty values, draft revision and request ID when an autosave re-verification finds OTP off", async () => {
    const { count, draftPuts } = stubJourney({
      send: () => reply(200, { otpRequired: false }),
      draftPut: (n) => (n === 1
        ? reply(401, { error: "Profile verification is required" })
        : reply(200, { data: { id: "draft-1", revision: 8 } })),
    });
    // Mounted OFF (requireProfileOtp={false}); the first draft save then answers 401, which re-opens the modal.
    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} requireProfileOtp={false} />);
    await waitFor(() => screen.getByPlaceholderText("First name"));
    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Still dirty" } });
    await waitFor(() => expect(draftPuts).toHaveLength(1), { timeout: 3000 });
    await waitFor(() => expect(screen.getByText(/Email Verification/i)).toBeInTheDocument());
    expect(screen.getByPlaceholderText("First name")).toHaveValue("Still dirty");

    clickSend(); // the server now says OTP is off
    await waitFor(() => expect(screen.queryByText(/Email Verification/i)).toBeNull());
    await settle();
    expect(count("GET", PROFILE), "profile bundle loads once").toBe(1);
    expect(screen.getByPlaceholderText("First name"), "dirty value survives").toHaveValue("Still dirty");
    expect(count("POST", "/otp/verify"), "no verify").toBe(0);

    await waitFor(() => expect(draftPuts).toHaveLength(2), { timeout: 3000 });
    expect(draftPuts[1].requestId, "same request ID").toBe(draftPuts[0].requestId);
    expect(draftPuts[1].draftId).toBe("draft-1");
    expect(draftPuts[1].expectedRevision).toBe(7);
    expect(draftPuts[1].draftData).toEqual(
      expect.objectContaining({ form: expect.objectContaining({ displayFirstName: "Still dirty" }) }),
    );
  });

  it("SEC1 OTP-off keeps dirty values and the request ID when a submit re-verification finds OTP off", async () => {
    const { count, posts } = stubJourney({
      send: (n) => (n === 1 ? reply(200, MASKED) : reply(200, { otpRequired: false })),
      verify: () => reply(200, { verified: true, otpRequired: true }),
      profilePost: (n) => (n === 1 ? reply(401, { error: "expired" }) : reply(200, { data: { id: "submission-2" } })),
    });
    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} />);
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    clickSend();
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
    await waitFor(() => screen.getByPlaceholderText("First name"));
    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Dirty submit" } });

    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i })); // POST 1 answers 401
    await waitFor(() => expect(posts).toHaveLength(1));
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    clickSend(); // the second send answers { otpRequired: false }: the submit is retried
    await waitFor(() => expect(screen.getByText(/Profile Submitted!/i)).toBeInTheDocument());

    expect(posts).toHaveLength(2);
    expect(posts[1].requestId, "same request ID").toBe(posts[0].requestId);
    expect(posts[1].draftId).toBe("draft-1");
    expect(posts[1].expectedDraftRevision).toBe(7);
    expect(posts[1].displayFirstName).toBe("Dirty submit");
    expect(count("GET", PROFILE), "profile bundle loads once").toBe(1);
    expect(count("POST", "/otp/send"), "two sends").toBe(2);
    expect(count("POST", "/otp/verify"), "only the first verification").toBe(1);
  });
});
```

### 5d. T9b: `profile/route.test.ts`
1. **Extend the prisma mock** (line 5). Replace
   `vi.mock("@/lib/prisma", () => ({ prisma: { member: { findFirst: vi.fn() }, $transaction: vi.fn() } }));` with:
   ```ts
   vi.mock("@/lib/prisma", () => ({
     prisma: {
       member: { findFirst: vi.fn() },
       memberProfile: { findUnique: vi.fn() },
       profileSubmission: { findFirst: vi.fn() },
       $transaction: vi.fn(),
     },
   }));
   ```
   The mock has **no** create/update/upsert/delete on purpose: a write attempt would throw.
2. **Import.** Below line 34 (`import { GET, POST } from "./route";`) add:
   ```ts
   import { SEC1_UNUSABLE_EMAILS, SEC1_USABLE_EMAILS } from "@/test/sec1-recipient-cases";
   ```
3. **The test.** Append at the very end of the file (it reuses `params`, `AuthorizedNextRequest` and the file's `beforeEach`):

```ts
describe("SEC1 profile prefill (GET)", () => {
  // D3 scope: the GET defaults and the final profile/pending overlay ONLY. Draft restoration
  // (ProfileForm handleRestoreDraft) is NOT sanitised and can still bring a placeholder back;
  // nothing in this test claims otherwise.
  type Layers = { member: unknown; profile?: { email: unknown }; pending?: Record<string, unknown> };

  async function prefill({ member, profile, pending }: Layers): Promise<unknown> {
    vi.mocked(prisma.member.findFirst).mockResolvedValue({
      id: "member-1", chapterId: "chapter-1", firstName: "Sasha", lastName: "Patel", company: "TechnoDoc",
      category: "IT Consultants", email: member, joinDate: null, status: "ACTIVE",
    } as never);
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(
      (profile ? { displayFirstName: "Sasha", displayLastName: "Patel", email: profile.email } : null) as never,
    );
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue((pending ? { submittedData: pending } : null) as never);
    const response = await GET(new AuthorizedNextRequest("http://localhost/profile"), params);
    expect(response.status).toBe(200);
    return ((await response.json()) as { data: Record<string, unknown> }).data.email;
  }

  it("SEC1 prefill defaults and final overlay", async () => {
    const MEMBER = "member@company.co.in";
    const PROFILE = "profile@company.co.in";
    const PENDING = "pending.person@company.co.in";

    for (const bad of SEC1_UNUSABLE_EMAILS) {
      const label = JSON.stringify(bad) ?? String(bad);
      expect(await prefill({ member: bad }), `no profile, no pending: member default ${label}`).toBe("");
      expect(await prefill({ member: MEMBER, profile: { email: bad } }), `profile only ${label}`).toBe("");
      expect(await prefill({ member: MEMBER, pending: { email: bad } }), `pending only ${label}`).toBe("");
      expect(await prefill({ member: MEMBER, profile: { email: PROFILE }, pending: { email: bad } }),
        `unusable pending ${label} over a usable profile email (no fallback)`).toBe("");
      expect(await prefill({ member: MEMBER, profile: { email: bad }, pending: { email: PENDING } }),
        `usable pending over unusable profile ${label}`).toBe(PENDING);
      expect(await prefill({ member: bad, pending: { displayFirstName: "Only Name" } }),
        `pending without an email key over unusable member default ${label}`).toBe("");
      expect(await prefill({ member: bad, profile: { email: bad }, pending: { email: bad } }), `all layers unusable ${label}`).toBe("");
    }

    for (const [raw] of SEC1_USABLE_EMAILS) {
      // The exact spelling comes back: never trimmed, never lower-cased.
      expect(await prefill({ member: raw }), `member default ${raw}`).toBe(raw);
      expect(await prefill({ member: MEMBER, profile: { email: raw } }), `profile only ${raw}`).toBe(raw);
      expect(await prefill({ member: MEMBER, pending: { email: raw } }), `pending only ${raw}`).toBe(raw);
      expect(await prefill({ member: MEMBER, profile: { email: PROFILE }, pending: { email: raw } }), `pending wins ${raw}`).toBe(raw);
    }

    expect(await prefill({ member: MEMBER, profile: { email: PROFILE } }), "profile beats member default").toBe(PROFILE);
    expect(await prefill({ member: MEMBER, profile: { email: PROFILE }, pending: { displayFirstName: "Only Name" } }),
      "pending without an email key keeps the profile email").toBe(PROFILE);
    expect(await prefill({ member: MEMBER, pending: { displayFirstName: "Only Name" } }),
      "pending without an email key keeps the member default").toBe(MEMBER);

    // Reads only: nothing was written or sent.
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(submitProfileRevision).not.toHaveBeenCalled();
    expect(appendProfileRevision).not.toHaveBeenCalled();
    expect(prisma.memberProfile.findUnique).toHaveBeenCalledWith({ where: { memberId: "member-1" } });
    expect(prisma.profileSubmission.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { memberId: "member-1", status: "PENDING" } }),
    );
  }, 30_000);
});
```

### 5e. TDD order and the red receipts
1. Do §5a and run its command (29 passed on the unchanged code).
2. Write §5b, §5c and §5d **before** you change `OtpModal.tsx`, `ProfileForm.tsx` or `route.ts`.
3. Run, on the unchanged code (receipt "red"):
   ```bash
   npm run test:unit -- OtpModal.sec1.test.tsx "[memberId]/ProfileForm.test.tsx" "members/[memberId]/profile/route.test.ts" -t SEC1
   ```
   What we expect (from reading the code, not from a run): 29 cases selected, **27 fail, 2 pass**.
   - MODAL (24 cases, 22 fail): the approved-copy test, the confirmed-send test, the OTP-off test, all 5 rejected-send
     rows (the old sending screen has the old words), all 8 unexpected-send-body rows, the verify ON/OFF test (the OFF
     half calls `onVerified`), and verify rows 1-5. The two that **pass** on the old modal: verify rows `401` and `503`
     (they pin behaviour that already worked).
   - FORM (4 cases, all fail): A times out waiting for the form, C waiting for the modal to close, D waiting for
     `Profile Submitted!` (the old modal goes to the code screen on `{ otpRequired: false }`); B fails at
     `Update profile reloads the bundle once` (the old parent re-opens the modal).
   - PROFILE (1 case, fails): the first loop iteration, `no profile, no pending: member default undefined`.
   If something else fails, or one of these doesn't, write that down too; it's useful, not wrong. Copy the output.
4. Implement §4a, §4b, §4c (do 4a and 4b before running `tsc`). Rerun the same command: **29 passed**. Then the three
   files without `-t`:
   ```bash
   npm run test:unit -- OtpModal.sec1.test.tsx "[memberId]/ProfileForm.test.tsx" "members/[memberId]/profile/route.test.ts"
   ```
   Expected: 3 files, **78 tests** (MODAL 24, FORM 29 + 4 = 33, PROFILE 20 + 1 = 21), all passed.
   Also `git grep -n "memberEmail" -- "src/app/profile"` must print nothing.

### 5f. The two mutation proofs (do these **after commit 1**, §7; each is mutated, then restored)
**M1 (T8c): the skip ref is what keeps the form from reloading.**
1. **Normal (receipt 1):** `npm run test:unit -- "[memberId]/ProfileForm.test.tsx" -t "SEC1 OTP-off"`: 4 passed.
2. **Mutate:** in `ProfileForm.tsx`, comment out only these four lines of the OFF effect:
   ```ts
       // if (skipNextOtpOffBundleRef.current) {
       //   skipNextOtpOffBundleRef.current = false;
       //   return;
       // }
   ```
3. **Mutated (receipt 2):** the same command must FAIL. Tests A, B and D fail with the message
   `profile bundle loads once: expected 2 to be 1`; test C fails on `profile bundle loads once` or on `dirty value
   survives` (the reload puts `Sasha` back over `Still dirty`). Any other failure (a timeout without one of these labels,
   a TypeError) is not the intended reason: stop and report it (see "If you get stuck").
4. **Restore:** `git checkout -- "src/app/profile/[token]/[memberId]/ProfileForm.tsx"`; `git status --short` prints nothing.
5. **Restored (receipt 3):** the same command: 4 passed.

**M2 (T9b): the final overlay check is what stops a pending placeholder.**
1. **Normal (receipt 1):** `npm run test:unit -- "members/[memberId]/profile/route.test.ts" -t "SEC1 prefill"`: 1 passed.
2. **Mutate:** in the profile `route.ts`, replace only the line
   `const data = { ...overlaid, email: prefillEmail(overlaid.email) };` with `const data = overlaid;`.
3. **Mutated (receipt 2):** FAILS with a message starting `pending only undefined` (the first bad value; the other
   layers are still sanitised, so the failure comes from the overlay alone).
4. **Restore:** `git checkout -- "src/app/api/public/[token]/members/[memberId]/profile/route.ts"`; `git status --short`
   prints nothing.
5. **Restored (receipt 3):** the same command: 1 passed.

Copy all six outputs. Never commit a mutated file.

## 6. Commands: the SEC1-T10 gate (run all four at the checkpoint SHA; each must exit 0)
First confirm both mutations are gone:
```bash
git status --short                                                                       # prints nothing
git grep -n -F "if (skipNextOtpOffBundleRef.current) {" -- "src/app/profile/[token]/[memberId]/ProfileForm.tsx"   # 1 hit, not commented
git grep -n -F "const data = { ...overlaid, email: prefillEmail(overlaid.email) };" -- "src/app/api/public/[token]/members/[memberId]/profile/route.ts"   # 1 hit
```
Then run each command on its own and write down its exit code (`echo $?` right after it):
```bash
npm run lint
npx tsc --noEmit
npm run test:unit -- OtpModal.sec1.test.tsx "[memberId]/ProfileForm.test.tsx" "members/[memberId]/profile/route.test.ts"
npm run build
```
- The unfiltered test run must report **3 passed test files** (`Test Files 3 passed (3)`) and **78 tests**
  (`OtpModal.sec1.test.tsx` 24, `ProfileForm.test.tsx` 33, `profile/route.test.ts` 21), no skipped required cases. (These
  counts are from reading the files at `ac3ac9f5` and this pack. If packs 02/03 as merged left different counts, write
  the real numbers and why.)
- Then add `-t SEC1 --reporter=verbose` to the same test command. It must pass **exactly 29** SEC1 cases (Vitest lists
  the tests excluded by `-t` as skipped; that's expected):

  | # | Test name (the `it.each` rows add their label) | File | Cases |
  |---|---|---|---|
  | 1 | `SEC1 modal send step shows approved copy and ignores any client email` | `OtpModal.sec1.test.tsx` | 1 |
  | 2 | `SEC1 modal confirmed send posts only the member ID and enters verification with the server mask` | same | 1 |
  | 3 | `SEC1 modal OTP-off send invokes the OTP-off callback only` | same | 1 |
  | 4 | `SEC1 modal rejected send $label keeps the sending state` | same | 5 |
  | 5 | `SEC1 modal unexpected send body ($label) shows the approved error` | same | 8 |
  | 6 | `SEC1 modal verify routes ON and OFF replies to the right callback` | same | 1 |
  | 7 | `SEC1 modal failed or unexpected verify reply ($label) calls no callback` | same | 7 |
  | 8 | `SEC1 OTP-off send reply opens the form once, then submit and Update profile need no code` | `ProfileForm.test.tsx` | 1 |
  | 9 | `SEC1 OTP-off verify reply after a code was sent also opens the form without another modal` | same | 1 |
  | 10 | `SEC1 OTP-off keeps dirty values, draft revision and request ID when an autosave re-verification finds OTP off` | same | 1 |
  | 11 | `SEC1 OTP-off keeps dirty values and the request ID when a submit re-verification finds OTP off` | same | 1 |
  | 12 | `SEC1 prefill defaults and final overlay` | `profile/route.test.ts` | 1 |

- Don't edit, skip or loosen any test to make the gate pass.

### The PROOF section: append to `docs/sec1/SEC-1-PROOF.md` (commit 2)
Don't change the group-1 or group-2 sections. Add this at the end, filled in (paste real output; don't summarise it):

```markdown
# SEC-1 group 3 proof (SEC1-T8a..T10)

- Branch: sec1/p3-modal-prefill, branched from gitlab/hotfix/sec1 at <SHA> (contains pack 03's merge)
- Base check: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD` -> BASE-OK
- Checkpoint SHA (the code commit every command below ran on): <full 40-char SHA>
- Machine: <...>; `node -v`: <...>

## Gate exits at the checkpoint SHA
| Command | Exit | Last line of output |
|---|---|---|
| npm run lint | 0 | ... |
| npx tsc --noEmit | 0 | ... |
| npm run test:unit -- <the 3 filters from pack 04 §6> | 0 | Test Files 3 passed (3) / Tests 78 passed (78); no skipped required cases |
| npm run build | 0 | ... |

## Named SEC1 cases (verbose -t SEC1 run)
<the twelve-row table from pack 04 §6, each "passed">
Name-filtered run: exactly 29 SEC1 cases passed, 0 failed; the other tests were excluded by `-t` (expected).

## What this proves (and what it doesn't)
The modal advances only on a confirmed send or verify reply and shows only server-provided address text. The real
ProfileForm with the real OtpModal follows "OTP is off" without a second code, without reopening the modal on the next
update, without a duplicate profile reload and without losing dirty values, request IDs or draft revisions. The profile
GET returns "" for an unusable email in the member default, the profile, and the final pending overlay, and returns a
usable email with its spelling unchanged.
D3 is IN for GET defaults and the final overlay only. Old draft restoration (`handleRestoreDraft`,
`handleRestorePreviousChapterDraft`) is NOT sanitised and can still reintroduce a placeholder email. These are unit
tests with a stubbed fetch and a mocked database. Human staging acceptance follows SEC-1-HOTFIX-TASKS.v6.md §7 and §8,
including cards B, C and E and their required technical receipts. It occurs after the later SEC-1 phases and is
separate from this pack's MR acceptance card.

## Fixture repair (FORM_TEST)
13 send mocks and 13 verify mocks changed (lines in pack 04 §5a); the 29 existing tests passed on the unchanged code
after the repair: <pasted output of pack 04 §5a>

## Red receipts (before the code change)
<pasted output of pack 04 §5e step 3>

## M1 receipts (skip ref removed)
1. Normal: <pasted>  2. Mutated: <pasted FAILING, showing "profile bundle loads once">  3. Restored (`git status --short` empty, then): <pasted>

## M2 receipts (final overlay check removed)
1. Normal: <pasted>  2. Mutated: <pasted FAILING, showing "pending only undefined">  3. Restored (`git status --short` empty, then): <pasted>

## Both mutations restored
<pasted output of the three commands at the top of pack 04 §6>
```

## 7. Commit, push, MR
Two commits, because the PROOF has to name the SHA of the code it proves:
1. **Commit 1 (the checkpoint):** files 1-6 of §3.
   Message: `feat(sec1): modal acts only on confirmed replies, form follows OTP-off, prefill blanks unusable emails (SEC1-T8a..T9b)`.
   Then do §5f and §6 on this commit.
2. **Commit 2:** only `docs/sec1/SEC-1-PROOF.md`.
   Message: `docs(sec1): SEC-1 group 3 proof at <checkpoint short SHA>`.
   Check `git diff --stat <checkpoint SHA>..HEAD` shows only that one file.

If the gate fails and you fix code, make a new code commit, then redo §5f and §6 on it. The checkpoint is always the
last code commit.

Push: `git push gitlab sec1/p3-modal-prefill`.

Open the MR:
- **Source** `sec1/p3-modal-prefill`, **target `hotfix/sec1`**. The GitLab form defaults to another target branch;
  change it. **Never** `main`, **never** `next`.
- Title: `SEC-1 phase 3: modal, parent OTP-off state and prefill sanitising (SEC1-T8a..T10)`.
- Description: the acceptance card (§8) filled in, then the merge-rules checklist (§8b).
- With glab, if you use it:
  `glab mr create --source-branch sec1/p3-modal-prefill --target-branch hotfix/sec1 --title "SEC-1 phase 3: modal, parent OTP-off state and prefill sanitising (SEC1-T8a..T10)" --draft`,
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
PACK 04 (SEC-1 phase 3: modal, parent OTP-off state, prefill) acceptance card
Start message seen (pack 03 merged into hotfix/sec1): yes/no, link ________
HOTFIX_SHA from the start message: ________   `git rev-parse gitlab/hotfix/sec1` before branching: ________
PACK03-OK printed: yes/no   `git ls-tree --name-only gitlab/hotfix/sec1 src/lib/member-access/ src/test/ docs/sec1/` (paste): ________
`git log --oneline ac3ac9f5..gitlab/hotfix/sec1` (paste; only packs 02 and 03 and their merges): ________
Branched from (gitlab/hotfix/sec1 SHA): ________
Checkpoint SHA (code commit): ________   Head SHA (PROOF commit): ________
Pipeline: #____ success on head: yes/no
[ ] 1. Base: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD && echo BASE-OK` prints BASE-OK (paste)
[ ] 2. MR target is hotfix/sec1 (paste the MR's "into" line); not main, not next
[ ] 3. `git diff --stat gitlab/hotfix/sec1...HEAD` pasted: exactly the 7 files of pack §3
[ ] 4. OtpModal.tsx: paste `git diff gitlab/hotfix/sec1...HEAD -- "src/app/profile/[token]/[memberId]/OtpModal.tsx"`.
       No `email` prop, no client masking, `onOtpNotRequired` required, strict send and verify branches, markup unchanged
[ ] 5. ProfileForm.tsx: paste its diff. `memberEmail` gone (`git grep -n memberEmail -- src/app/profile` prints nothing);
       skip ref set only when otpRequiredNow is true and cleared by the effect; one `continueAfterOtpGate` used by both
       handlers; `handleOtpNotRequired` never sets otpRequiredNow true; `handleSelectMember` gains only the skip-ref reset;
       nothing else changed
[ ] 6. profile route.ts: paste its diff. `prefillEmail` at the three sites and the final overlay; no `codeEmailFor`; no write
[ ] 7. D2 text exact (paste each output):
       git grep -n -F "Request a verification code using the email address set up for your verification." -- "src/app/profile/[token]/[memberId]/OtpModal.tsx"
       git grep -n -F "Email address set up for your verification" -- "src/app/profile/[token]/[memberId]/OtpModal.tsx"
       git grep -n -F "Unable to confirm verification status. Please try again." -- "src/app/profile/[token]/[memberId]/OtpModal.tsx"
       git grep -n -F -e "Enter the 6-digit code for" -e ". Check your inbox and spam folder." -- "src/app/profile/[token]/[memberId]/OtpModal.tsx"
       (each prints at least one line; the code-entry sentence is split around the mask, and the MODAL test pins the rendered sentence)
       git grep -n -F -e "registered email" -e "Enter the 6-digit code sent to" -- "src/app/profile/[token]/[memberId]/OtpModal.tsx"   # prints nothing
       Also paste the passing modal tests that assert the rendered before-send paragraph, address fallback, complete
       code-entry paragraph and unexpected-body error. Negative assertions in tests are permitted.
[ ] 8. Fixture repair (pack §5a): the two grep counts (13 and 13), `git diff --shortstat` of FORM_TEST at that step, and the
       29-passed run on the unchanged code (paste)
[ ] 9. Red receipt (pack §5e step 3): the run on the unchanged code, with the failing and passing cases named (paste)
[ ] 10. Green after the change: the same command 29 passed, and the three files without -t: 78 passed (paste both)
[ ] 11. M1 receipts: (1) normal PASS, (2) mutated FAIL showing "profile bundle loads once", (3) `git status --short` empty +
        restored PASS (paste all three)
[ ] 12. M2 receipts: (1) normal PASS, (2) mutated FAIL showing "pending only undefined", (3) `git status --short` empty +
        restored PASS (paste all three)
[ ] 13. Both mutations restored: the three commands at the top of pack §6 (paste)
[ ] 14. Gate at the checkpoint SHA: lint, tsc, test:unit (Test Files 3 passed (3), 78 tests or the explained real number,
        no skipped required cases), build: all exit 0 (paste the last line of each and its exit code)
[ ] 15. Verbose -t SEC1 run: exactly the 29 SEC1 cases of pack §6 passed, 0 failed (paste)
[ ] 16. Files outside pack §3 changed: "none" (anything else is BLOCKED, not fixed)
[ ] 17. docs/sec1/SEC-1-PROOF.md has the group-3 section naming the checkpoint SHA, groups 1 and 2 unchanged, and
        `git diff --stat <checkpoint>..HEAD` shows only that file (paste)
[ ] 18. MR pipeline `unit-tests` (whole suite), `lint-and-typecheck` and `build-verify` green on the head SHA
[ ] 19. (we do this) our checks PASS and Sol PASS on the head SHA, MR mergeable; merged into hotfix/sec1 in the next
        window; hotfix/sec1 pipeline green afterward. Human staging acceptance follows SEC-1-HOTFIX-TASKS.v6.md §7 and §8,
        including cards B, C and E and their required technical receipts. It occurs after the later SEC-1 phases and is
        separate from this pack's MR acceptance card.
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
- the MR is open from `sec1/p3-modal-prefill` to `hotfix/sec1`;
- its pipeline is green on the head SHA;
- card lines 1-18 are filled with pasted evidence, and the §8b checklist lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- `docs/sec1/SEC-1-PROOF.md` has the group-3 section and names the checkpoint SHA;
- no file outside §3 is changed.

Anything less is **not done** and not ready to merge: the review job marks it CHANGES NEEDED.

## If you get stuck
- **If a line number in this pack doesn't match the file:** search for the quoted code text instead, then carry on. Line
  numbers can drift; the code text is the source of truth. (Edits 1-4 of §4b move later lines; use the text, not the numbers.)
- **If `hotfix/sec1` doesn't contain pack 03** (PACK03-OK not printed, files missing from `ls-tree`, or `git rev-parse`
  doesn't match our start message): stop. Don't branch from anything else. Post the outputs of the §2 commands to us.
- **If a vitest file filter selects 0 files** (the bracketed `"[memberId]/ProfileForm.test.tsx"` and
  `"members/[memberId]/profile/route.test.ts"` are plain substrings of the path): run `npx vitest run --project dom
  "src/app/profile/[token]/[memberId]/ProfileForm.test.tsx"` (or `--project node` for the route test) once, and note on
  the card which spelling worked. Never widen the run to the whole suite.
- **If the number of fixture sites in §5a is not 13 and 13**: don't guess. List every `/otp/send` and `/otp/verify` mock
  line you see (`grep -n "otp/send\|otp/verify" <file>`), apply the rule to exactly those, and put the list on the card.
- **If a FORM_TEST test times out because the form doesn't unlock** after §4a/§4b: a mock still has the old body shape
  (`maskedEmail` without `otpRequired`, or a `{}` / `{ ok: true }` verify). Fix the fixture, never the modal's strictness.
- **If TypeScript rejects a test render** (for example a missing `onOtpNotRequired` or the `{...legacy}` spread in the first
  modal test): keep the `as object` cast on `legacy` exactly as written; add `as never` at that call site only if needed.
  Don't loosen `tsconfig` and don't add `any`.
- **If the M1 mutated run fails for a different reason** than the labels in §5f: don't change the tests' order or labels.
  Paste the output and mark BLOCKED.
- **If a test outside the gate files fails in the MR pipeline:** at `ac3ac9f5` only `ProfileForm.test.tsx` and
  `OtpModal.sec1.test.tsx` render the form or the modal, and `page.test.tsx` / `retired-source.test.tsx` mock `ProfileForm`.
  If one fails, don't edit it: BLOCKED with the job log.
- **If a required check fails after a real attempt** (a test, lint, tsc, build or the pipeline):
  Diagnose and fix failures within the seven permitted files, then repeat the required receipts at the new checkpoint. If
  an external prerequisite or necessary out-of-scope change prevents completion, push a Draft MR titled `BLOCKED:`,
  include the exact failure and diagnosis, and identify the missing prerequisite. This is an incomplete escalation,
  never a completed handoff.

  Do not start pack 05 or apply `status::ready-to-merge` while it's BLOCKED. BLOCKED is incomplete and never merges.
  We answer on the MR.
- Don't change the design to make a test pass: not the four D2 texts, not the strict send/verify bodies, not the skip-ref
  rule, not the "no fallback to the profile email" overlay rule, not the test names, not the labels the mutation proofs use.
- Don't touch the submitted screen, draft restoration, the Playwright specs under `tests/`, or any other D2 message; they are
  other packs or other decisions.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Checked read-only at `ac3ac9f5` (`git show` / `git grep`) and against packs 02 and 03 as written; nothing was run. Counts
(29 SEC1 cases, 78 tests) and the "27 fail, 2 pass" red expectation are derived from reading, not from a run.

1. **Resolved: verify remains strict.** Require `verified === true` and `otpRequired === true` for `onVerified`, or
   `verified === true` and `otpRequired === false` for `onOtpNotRequired`. These match the real route's success bodies.
   Every other successful HTTP response shows the approved unexpected-body error. Repair all 13 verify fixtures as
   specified; do not implement the lenient alternative.
2. **Five manual Playwright specs mock the old bodies** (`tests/maps-picker-visual.spec.ts`,
   `tests/photo-positioner-badge-zoom.spec.ts`, `tests/photo-positioner-symptoms.spec.ts`,
   `tests/photo-positioner-visual.spec.ts`, `tests/photo-positioner-zoom-only.spec.ts`): send `{ ok: true, maskedEmail }`
   and verify `{ ok: true, valid: true }`. Under v6's strict send they can no longer pass the modal. No CI job or npm
   script runs them (`vitest` excludes `tests/**`), and they are outside v6's file lists, so this pack leaves them. Pack 04
   leaves all five Playwright specs unchanged. Their modal journeys remain incompatible until a separate follow-up
   updates both send and verify replies in each file. This does not block this pack's unit gate.
3. **T8a/T8b boundary (facts A1).** Removing the modal's `email` prop breaks `ProfileForm.tsx` until the parent drops
   `email=` and `memberEmail`; both are therefore in one checkpoint commit. v6 names the prop removal only implicitly
   ("remove client-email masking fallback").
4. **Conflict continuation is preserved but not separately exercised.** Both callbacks use the unchanged conflict
   continuation. These tests exercise initial completion, autosave retry and submit retry; they do not prove the
   composed 409 → draft-GET 401 → OTP-off conflict journey. No conflict-path runtime coverage is claimed.
5. **Overlay precedence (T9a "preserve usable spelling/precedence").** Read literally: pending over profile, and an
   unusable pending email blanks the field rather than falling back to the profile's usable email. Pinned by a test
   case (`no fallback`). If the owner wants the fallback, that is a design change, not a bug fix.
6. **D3 limits stay visible.** Draft restoration can reintroduce a placeholder (v6 §1, D3), and the read-only email field
   still reads "Auto-filled from BNI Connect. To change, contact VP." even when it is now blank. The PROOF section and the
   test comment say so; no copy change is made (not an approved D2 string).
7. **Skip-ref guard.** The ref is set only when `otpRequiredNow` is true (facts A6). The modal renders only while it is
   true, so this always holds when the handler runs from a click; the guard prevents a stale flag if it ever isn't.
8. **Gate filters are exactly v6's three** (MODAL_TEST, FORM_TEST, PROFILE_TEST). Packs 02 and 03's suites aren't rerun
   here because none of their files changed; the MR pipeline runs the whole suite.
9. **Blank email passes payload validation.** The schema accepts an empty or omitted email, and the payload mapper omits a
   blank field. Submission still requires normal server access checks: an ON chapter requires a usable stored
   Member.email and a valid grant. Blanking prefill provides no recovery bypass.
10. **Verify route text.** `verify/route.ts:69` still returns `400 "No trusted email address is available"`; the modal shows
    it as sent. The verify route's existing "No trusted email address is available" error remains unchanged and is
    displayed verbatim; this pack authorizes no verify-route copy change.
11. **Mutation proofs M1/M2 are additions.** v6 asks for no mutation in group 3; T8c's "callback spies alone cannot pass"
    is proven here by M1, and M2 gives T9b the same teeth. Drop them if the review prefers v6's literal scope.
