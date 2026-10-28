# SEC-1 group 1 proof (SEC1-T1..T5)

- Branch: sec1/p1-rule-transport, branched from gitlab/hotfix/sec1 at ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85
- Base check: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD` -> BASE-OK
- Checkpoint SHA (the code commit every command below ran on): 276825e4826ffbbab21028b753589e0d9bf4f069
- Machine: Linux dev-03 6.8.0-147-generic #147-Ubuntu SMP PREEMPT_DYNAMIC Thu Sep 24 11:33:16 UTC 2026 x86_64 x86_64 x86_64 GNU/Linux; `node -v`: v22.23.1

## Gate exits at the checkpoint SHA
| Command | Exit | Last line of output |
|---|---|---|
| npm run lint | 0 | `✖ 508 problems (0 errors, 508 warnings)` / `0 errors and 18 warnings potentially fixable with the --fix option.` |
| npx tsc --noEmit | 0 | `` (clean, no output) |
| npm run test:unit -- src/lib/member-access/ src/lib/__tests__/profile-otp-policy.test.ts src/lib/__tests__/email.test.ts otp/send/route.test.ts otp/verify/route.test.ts "members/[memberId]/profile/route.test.ts" "[memberId]/ProfileForm.test.tsx" upload/s4-3-svg.test.ts s4-3-upload-svg.test.ts otp-boundary.test.ts | 0 | `Test Files  12 passed (12)` / `Tests  398 passed (398)`; no skipped required cases |
| npm run build | 0 | `ƒ  (Dynamic)  server-rendered on demand` |

## Named SEC1 cases (verbose -t SEC1 run)
| Test name | File | Result |
|---|---|---|
| SEC1 rejects literal PLACEHOLDER and fabricated addresses | src/lib/member-access/recipient.test.ts | passed |
| SEC1 policy and adapter agree | src/lib/member-access/sec1-regression.test.ts | passed |
| SEC1 transport parses comma strings and filters each recipient | src/lib/member-access/sec1-transport.test.ts | passed |
| SEC1 reserved recipients stay suppressed with mocked transport | src/lib/__tests__/email.test.ts | passed |
Name-filtered run: exactly 4 SEC1 cases passed, 0 failed; the other tests were excluded by `-t` (expected).
Unfiltered run: 12 test files passed; email.test.ts 11 tests; no skipped required cases.

```
 ✓ |node| src/lib/member-access/sec1-regression.test.ts > SEC-1 policy and adapter regression > SEC1 policy and adapter agree 5ms
 ✓ |node| src/lib/member-access/recipient.test.ts > SEC-1 recipient rule > SEC1 rejects literal PLACEHOLDER and fabricated addresses 6ms
 ✓ |node| src/lib/__tests__/email.test.ts > SEC1 transport filter with the mocked transport > SEC1 reserved recipients stay suppressed with mocked transport 11ms
 ✓ |node| src/lib/member-access/sec1-transport.test.ts > SEC-1 transport recipient filter (production environment, non-mock transport) > SEC1 transport parses comma strings and filters each recipient 94ms

 Test Files  4 passed | 8 skipped (12)
      Tests  4 passed | 394 skipped (398)
```

## Fixture inventory
- Failing tests after T2a, before the fixture repairs (pasted):
```
 Test Files  6 failed | 1 passed (7)
      Tests  151 failed | 222 passed (373)

 FAIL  |node| src/app/api/public/[token]/otp/send/route.test.ts > POST /api/public/:token/otp/send > uses only the active member's trusted persisted email
 FAIL  |node| src/app/api/public/[token]/otp/send/route.test.ts > POST /api/public/:token/otp/send > preserves rate-limit errors
 FAIL  |node| src/app/api/public/[token]/otp/verify/route.test.ts > POST /api/public/:token/otp/verify > consumes a valid OTP once and sends only an opaque HttpOnly grant cookie
 FAIL  |node| src/app/api/public/[token]/otp/verify/route.test.ts > POST /api/public/:token/otp/verify > does not accept a global bypass or an invalid OTP
 FAIL  |node| src/app/api/public/[token]/members/[memberId]/profile/route.test.ts > profile submission preservation adapter > consumes an ON-policy grant with the exact request and canonical payload hash
 FAIL  |node| src/app/api/public/[token]/members/[memberId]/profile/route.test.ts > profile submission preservation adapter > routes valid OTP-off and OTP-on submits through the same canonical submission service
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > ordinary legacy profile uses real member-bound OTP and transactional consumption > rejects a validly signed grant owned by a different member (0)
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > ordinary legacy profile uses real member-bound OTP and transactional consumption > rejects a validly signed grant owned by a different member (1)
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > ordinary legacy profile uses real member-bound OTP and transactional consumption > accepts a bound GET without consuming its submission grant
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > ordinary legacy profile uses real member-bound OTP and transactional consumption > never serializes chapter authorization settings in an authorized GET
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > ordinary legacy profile uses real member-bound OTP and transactional consumption > consumes in the submission transaction, allows exact replay, and rejects changed replay
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive chapter > returns 200 with chapter PIN and bound OTP, redacts metadata and never consumes or writes
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive member > returns 200 with chapter PIN and bound OTP, redacts metadata and never consumes or writes
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive chapter and member > returns 200 with chapter PIN and bound OTP, redacts metadata and never consumes or writes
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive chapter > denies foreign member with 403 despite valid chapter PIN
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive chapter > denies foreign chapter with 403 despite valid chapter PIN
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive chapter > denies wrong nonce with 403 despite valid chapter PIN
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive member > denies foreign member with 403 despite valid chapter PIN
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive member > denies foreign chapter with 403 despite valid chapter PIN
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive member > denies wrong nonce with 403 despite valid chapter PIN
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive chapter and member > denies foreign member with 403 despite valid chapter PIN
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive chapter and member > denies foreign chapter with 403 despite valid chapter PIN
 FAIL  |node| src/app/api/profile/[token]/otp-boundary.test.ts > secured legacy historical read: inactive chapter and member > denies wrong nonce with 403 despite valid chapter PIN
 FAIL  |node| src/app/api/profile/upload/s4-3-svg.test.ts > S4.3 legacy company-logo upload (32 parameterized cases)
 FAIL  |node| src/app/api/profile/upload/s4-3-svg.test.ts > S4.3 legacy member-photo upload (32 parameterized cases)
 FAIL  |node| src/lib/__tests__/s4-3-upload-svg.test.ts > S4.3 public logo upload (32 parameterized cases)
 FAIL  |node| src/lib/__tests__/s4-3-upload-svg.test.ts > S4.3 public photo upload (32 parameterized cases)
```
- Files whose success fixtures changed (file, lines, old -> new):
  - `src/app/api/public/[token]/otp/send/route.test.ts`:
    - line 30: `"Real@Example.com"` -> `"Real@Company.co.in"`
    - line 47: `"real@example.com"` -> `"real@company.co.in"`
  - `src/app/api/public/[token]/otp/verify/route.test.ts`:
    - line 37: `"Real@Example.com"` -> `"Real@Company.co.in"`
    - line 51: `"real@example.com"` -> `"real@company.co.in"`
    - line 57: `"real@example.com"` -> `"real@company.co.in"`
  - `src/app/api/public/[token]/members/[memberId]/profile/route.test.ts`:
    - line 59: `"sasha@example.com"` -> `"sasha@company.co.in"`
    - line 87: `"sasha@example.com"` -> `"sasha@company.co.in"`
  - `src/app/profile/[token]/[memberId]/ProfileForm.test.tsx`:
    - line 90: `"sasha@example.com"` -> `"sasha@company.co.in"`
    - lines 151, 809: `"sa****@example.com"` -> `"sa****@company.co.in"`
    - lines 221, 307, 366: `"sa**@example.com"` -> `"sa**@company.co.in"`
  - `src/app/api/profile/upload/s4-3-svg.test.ts`:
    - line 36: `"fixture@example.test"` -> `"fixture@company.co.in"`
  - `src/lib/__tests__/s4-3-upload-svg.test.ts`:
    - line 39: `"fixture@example.test"` -> `"fixture@company.co.in"`
  - `src/test/svg-encoding-fixture.ts`:
    - line 50: `"fixture@example.test"` -> `"fixture@company.co.in"`
  - `src/app/api/profile/[token]/otp-boundary.test.ts`:
    - line 71: `"sasha@example.com"` -> `"sasha@company.co.in"`
    - line 117: `"sasha@example.com"` -> `"sasha@company.co.in"`
- Files outside the pack list repaired under the fixture rule: none

## T4 receipts
1. Normal run:
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts -t SEC1

 ✓ |node| src/lib/member-access/sec1-transport.test.ts (2 tests | 1 skipped) 74ms
 ✓ |node| src/lib/__tests__/email.test.ts (11 tests | 10 skipped) 12ms

 Test Files  2 passed (2)
      Tests  2 passed | 11 skipped (13)
```
2. Mutated run (filter line commented out):
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts -t SEC1

 FAIL  |node| src/lib/__tests__/email.test.ts > SEC1 transport filter with the mocked transport > SEC1 reserved recipients stay suppressed with mocked transport
AssertionError: expected "vi.fn()" to not be called at all, but actually been called 4 times

 FAIL  |node| src/lib/member-access/sec1-transport.test.ts > SEC-1 transport recipient filter (production environment, non-mock transport) > SEC1 transport parses comma strings and filters each recipient
AssertionError: reserved-only recipients must never reach the transport: expected [ { …(2) }, { …(2) }, …(2) ] to have a length of +0 but got 4

 Test Files  2 failed (2)
      Tests  2 failed | 11 skipped (13)
```
3. Restored run (`git status --short` empty, then):
```
status: 
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts -t SEC1

 ✓ |node| src/lib/member-access/sec1-transport.test.ts (2 tests | 1 skipped) 121ms
 ✓ |node| src/lib/__tests__/email.test.ts (11 tests | 10 skipped) 12ms

 Test Files  2 passed (2)
      Tests  2 passed | 11 skipped (13)
```
