# SEC-1 group 1 proof (SEC1-T1..T5)

- Branch: sec1/p1-rule-transport, branched from gitlab/hotfix/sec1 at ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85
- Base check: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD` -> BASE-OK
- Checkpoint SHA (the code commit every command below ran on): eb9ca564d78c33d24652eca4d60a3327b206671c
- Machine: Linux dev-03 6.8.0-147-generic #147-Ubuntu SMP PREEMPT_DYNAMIC Thu Sep 24 11:33:16 UTC 2026 x86_64 x86_64 x86_64 GNU/Linux; `node -v`: v22.23.1

## Gate exits at the checkpoint SHA
| Command | Exit | Last line of output |
|---|---|---|
| npm run lint | 0 | `✖ 508 problems (0 errors, 508 warnings)` / `0 errors and 18 warnings potentially fixable with the --fix option.` |
| npx tsc --noEmit | 0 | `` (clean, no output) |
| npm run test:unit -- src/lib/member-access/ src/lib/__tests__/profile-otp-policy.test.ts src/lib/__tests__/email.test.ts otp/send/route.test.ts otp/verify/route.test.ts "members/[memberId]/profile/route.test.ts" "[memberId]/ProfileForm.test.tsx" upload/s4-3-svg.test.ts s4-3-upload-svg.test.ts otp-boundary.test.ts | 0 | `Test Files  12 passed (12)` / `Tests  398 passed (398)`; no skipped required cases |
| npm run build | 0 | `ƒ  (Dynamic)  server-rendered on demand` |

Per-file test counts from the gate unit test command:
```
 ✓ |node| src/lib/member-access/sec1-transport.test.ts (2 tests) 502ms
 ✓ |node| src/lib/member-access/recipient.test.ts (1 test) 67ms
 ✓ |node| src/app/api/public/[token]/otp/send/route.test.ts (7 tests) 230ms
 ✓ |node| src/lib/member-access/sec1-regression.test.ts (1 test) 59ms
 ✓ |node| src/lib/__tests__/email.test.ts (11 tests) 149ms
 ✓ |node| src/lib/__tests__/profile-otp-policy.test.ts (10 tests) 46ms
 ✓ |node| src/app/api/public/[token]/members/[memberId]/profile/route.test.ts (20 tests) 817ms
 ✓ |node| src/app/api/public/[token]/otp/verify/route.test.ts (6 tests) 156ms
 ✓ |node| src/app/api/profile/[token]/otp-boundary.test.ts (56 tests) 465ms
 ✓ |node| src/app/api/profile/upload/s4-3-svg.test.ts (91 tests) 867ms
 ✓ |node| src/lib/__tests__/s4-3-upload-svg.test.ts (164 tests) 1082ms
 ✓ |dom| src/app/profile/[token]/[memberId]/ProfileForm.test.tsx (29 tests) 24581ms

 Test Files  12 passed (12)
      Tests  398 passed (398)
```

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
 ✓ |node| src/lib/member-access/sec1-transport.test.ts > SEC-1 transport recipient filter (production environment, non-mock transport) > SEC1 transport parses comma strings and filters each recipient 285ms
 ✓ |node| src/lib/__tests__/email.test.ts > SEC1 transport filter with the mocked transport > SEC1 reserved recipients stay suppressed with mocked transport 37ms
 ✓ |node| src/lib/member-access/recipient.test.ts > SEC-1 member email classifier > SEC1 rejects literal PLACEHOLDER and fabricated addresses 93ms
 ✓ |node| src/lib/member-access/sec1-regression.test.ts > SEC-1 regression > SEC1 policy and adapter agree 25ms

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
- Files whose success fixtures changed (file, lines, old -> new, generated from `git diff ac3ac9f5..eb9ca564`):
  - `src/app/api/public/[token]/otp/send/route.test.ts`:
    - line 30: `id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE", email: "Real@Example.com",` -> `id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE", email: "Real@Company.co.in",`
    - line 47: `expect(sendOtp).toHaveBeenCalledWith(MEMBER_ID, "real@example.com", "Sasha Goyal");` -> `expect(sendOtp).toHaveBeenCalledWith(MEMBER_ID, "real@company.co.in", "Sasha Goyal");`
  - `src/app/api/public/[token]/otp/verify/route.test.ts`:
    - line 37: `vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: MEMBER_ID, email: "Real@Example.com", status: "ACTIVE" } as never);` -> `vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: MEMBER_ID, email: "Real@Company.co.in", status: "ACTIVE" } as never);`
    - line 51: `chapterId: CHAPTER_ID, memberId: MEMBER_ID, recipient: "real@example.com", otpCode: "123456",` -> `chapterId: CHAPTER_ID, memberId: MEMBER_ID, recipient: "real@company.co.in", otpCode: "123456",`
    - line 57: `expect(cookie).not.toContain("real@example.com");` -> `expect(cookie).not.toContain("real@company.co.in");`
  - `src/app/api/public/[token]/members/[memberId]/profile/route.test.ts`:
    - line 55: `id: "member-1", chapterId: "chapter-1", firstName: "Sasha", lastName: "Patel", email: "sasha@example.com",` -> `id: "member-1", chapterId: "chapter-1", firstName: "Sasha", lastName: "Patel", email: "sasha@company.co.in",`
    - line 143: `recipient: "sasha@example.com", payloadHash: expect.any(String),` -> `recipient: "sasha@company.co.in", payloadHash: expect.any(String),`
    - line 156: `id: "member-1", chapterId: "chapter-1", firstName: "Sasha", lastName: "Patel", email: "sasha@example.com", status: "ACTIVE",` -> `id: "member-1", chapterId: "chapter-1", firstName: "Sasha", lastName: "Patel", email: "sasha@company.co.in", status: "ACTIVE",`
    - line 227: `id: MEMBER, chapterId: CHAPTER, firstName: "Sasha", lastName: "Patel", email: "sasha@example.com", status: "ACTIVE",` -> `id: MEMBER, chapterId: CHAPTER, firstName: "Sasha", lastName: "Patel", email: "sasha@company.co.in", status: "ACTIVE",`
  - `src/app/profile/[token]/[memberId]/ProfileForm.test.tsx`:
    - line 90: `email: "sasha@example.com",` -> `email: "sasha@company.co.in",`
    - line 151: `return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa****@example.com" }) } as Response;` -> `return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa****@company.co.in" }) } as Response;`
    - line 221: `return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa**@example.com" }) } as Response;` -> `return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa**@company.co.in" }) } as Response;`
    - line 307: `return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa**@example.com" }) } as Response;` -> `return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa**@company.co.in" }) } as Response;`
    - line 366: `return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa**@example.com" }) } as Response;` -> `return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa**@company.co.in" }) } as Response;`
    - line 809: `if (url.endsWith("/otp/send") && method === "POST") return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa****@example.com" }) } as Response;` -> `if (url.endsWith("/otp/send") && method === "POST") return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa****@company.co.in" }) } as Response;`
  - `src/app/api/profile/upload/s4-3-svg.test.ts`:
    - line 24: `id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@example.test", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: {} }) },` -> `id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@company.co.in", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: {} }) },`
    - line 44: `id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@example.test", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },` -> `id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@company.co.in", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },`
    - line 57: `id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@example.test", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },` -> `id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@company.co.in", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },`
    - line 69: `id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@example.test", status: reason === "inactive-member" ? "INACTIVE" : "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },` -> `id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@company.co.in", status: reason === "inactive-member" ? "INACTIVE" : "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },`
    - line 80: `id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@example.test", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },` -> `id: "s4-3-profile", member: { id: "s4-3-member", chapterId: "s4-3-chapter", email: "fixture@company.co.in", status: "ACTIVE", chapter: withTestPublicPin({ id: "s4-3-chapter", status: "ACTIVE", settings: { requireProfileOtp: true } }) },`
  - `src/lib/__tests__/s4-3-upload-svg.test.ts`:
    - line 39: `vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: "s4-3-member", email: "fixture@example.test", status: "ACTIVE" } as never);` -> `vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: "s4-3-member", email: "fixture@company.co.in", status: "ACTIVE" } as never);`
  - `src/test/svg-encoding-fixture.ts`:
    - line 50: `nonceHash: hashProfileAccessGrantNonce(nonce), recipientHash: hashProfileAccessGrantRecipient("fixture@example.test"),` -> `nonceHash: hashProfileAccessGrantNonce(nonce), recipientHash: hashProfileAccessGrantRecipient("fixture@company.co.in"),`
  - `src/app/api/profile/[token]/otp-boundary.test.ts`:
    - line 24: `const recipient = "synthetic@example.test";` -> `const recipient = "synthetic@company.co.in";`
- Files outside the pack list repaired under the fixture rule: none

## T4 receipts
1. Normal run:
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts -t SEC1

 ✓ |node| src/lib/member-access/sec1-transport.test.ts (2 tests | 1 skipped) 372ms
 ✓ |node| src/lib/__tests__/email.test.ts (11 tests | 10 skipped) 59ms

 Test Files  2 passed (2)
      Tests  2 passed | 11 skipped (13)
```
2. Mutated run (filter line commented out):
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts -t SEC1

 FAIL  |node| src/lib/__tests__/email.test.ts > SEC1 transport filter with the mocked transport > SEC1 reserved recipients stay suppressed with mocked transport
AssertionError: expected "vi.fn()" to not be called at all, but actually been called 5 times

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

 ✓ |node| src/lib/member-access/sec1-transport.test.ts (2 tests | 1 skipped) 293ms
 ✓ |node| src/lib/__tests__/email.test.ts (11 tests | 10 skipped) 50ms

 Test Files  2 passed (2)
      Tests  2 passed | 11 skipped (13)
```
4. Old-syntax run (`MAILBOX_SYNTAX` put back to the old line, pack §5h):
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/ src/lib/__tests__/email.test.ts -t SEC1 --reporter=verbose

 ✓ |node| src/lib/member-access/sec1-transport.test.ts > SEC-1 transport recipient filter (production environment, non-mock transport) > SEC1 transport parses comma strings and filters each recipient 265ms
 FAIL  |node| src/lib/__tests__/email.test.ts > SEC1 transport filter with the mocked transport > SEC1 reserved recipients stay suppressed with mocked transport
AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times

 FAIL  |node| src/lib/member-access/recipient.test.ts > SEC-1 member email classifier > SEC1 rejects literal PLACEHOLDER and fabricated addresses
AssertionError: should reject <bad@foo.test>: expected false to be true // Object.is equality

 FAIL  |node| src/lib/member-access/sec1-regression.test.ts > SEC-1 regression > SEC1 policy and adapter agree
AssertionError: <bad@foo.test>: expected false to be true // Object.is equality

 Test Files  3 failed | 1 passed (4)
      Tests  3 failed | 1 passed | 11 skipped (15)
```
5. Restored run (`git status --short` empty, then):
```
status: 
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/ src/lib/__tests__/email.test.ts -t SEC1 --reporter=verbose

 ✓ |node| src/lib/member-access/sec1-transport.test.ts > SEC-1 transport recipient filter (production environment, non-mock transport) > SEC1 transport parses comma strings and filters each recipient 199ms
 ✓ |node| src/lib/__tests__/email.test.ts > SEC1 transport filter with the mocked transport > SEC1 reserved recipients stay suppressed with mocked transport 28ms
 ✓ |node| src/lib/member-access/sec1-regression.test.ts > SEC-1 regression > SEC1 policy and adapter agree 49ms
 ✓ |node| src/lib/member-access/recipient.test.ts > SEC-1 member email classifier > SEC1 rejects literal PLACEHOLDER and fabricated addresses 85ms

 Test Files  4 passed (4)
      Tests  4 passed | 11 skipped (15)
```


# SEC-1 group 2 proof (SEC1-T6a..T7G)

- Branch: sec1/p2-otp-route, branched from gitlab/hotfix/sec1 at 26257d826c95be3610c4c895c9b31af58eeeb4c6 (contains pack 02's merge)
- Base check: `git merge-base --is-ancestor ac3ac9f5fd36c0e0938c5cca749b81d9884c0c85 HEAD` -> BASE-OK
- Checkpoint SHA (the code commit every command below ran on): bd3ad820d917d39997b41a77d5cd4b1432389d7c
- Machine: Linux dev-03 6.8.0-147-generic #147-Ubuntu SMP PREEMPT_DYNAMIC Thu Sep 24 11:33:16 UTC 2026 x86_64 x86_64 x86_64 GNU/Linux; `node -v`: v22.23.1

## Gate exits at the checkpoint SHA
| Command | Exit | Last line of output |
|---|---|---|
| npm run lint | 0 | `✖ 508 problems (0 errors, 508 warnings)` / `0 errors and 18 warnings potentially fixable with the --fix option.` |
| npx tsc --noEmit | 0 | `` (clean, no output) |
| npm run test:unit -- src/lib/member-access/ src/lib/__tests__/email.test.ts otp/send/route.test.ts otp/verify/route.test.ts | 0 | `Test Files  6 passed (6)` / `Tests  33 passed (33)`; no skipped required cases |
| npm run build | 0 | `ƒ  (Dynamic)  server-rendered on demand` |

Per-file test counts from the gate unit test command:
```
 ✓ |node| src/lib/member-access/sec1-transport.test.ts (2 tests) 231ms
 ✓ |node| src/lib/member-access/recipient.test.ts (1 test) 92ms
 ✓ |node| src/lib/__tests__/email.test.ts (11 tests) 174ms
 ✓ |node| src/app/api/public/[token]/otp/send/route.test.ts (9 tests) 194ms
 ✓ |node| src/lib/member-access/sec1-regression.test.ts (4 tests) 268ms
 ✓ |node| src/app/api/public/[token]/otp/verify/route.test.ts (6 tests) 57ms

 Test Files  6 passed (6)
      Tests  33 passed (33)
   Start at  10:20:39
   Duration  1.91s (transform 1.87s, setup 380ms, import 2.76s, tests 1.02s, environment 2ms)
```

## Named SEC1 cases (verbose -t SEC1 run)
| # | Test name | File | Result |
|---|---|---|---|
| 1 | `SEC1 rejects literal PLACEHOLDER and fabricated addresses` | `src/lib/member-access/recipient.test.ts` | passed |
| 2 | `SEC1 policy and adapter agree` | `src/lib/member-access/sec1-regression.test.ts` | passed |
| 3 | `SEC1 route harness sends one code to a usable stored email` | `src/lib/member-access/sec1-regression.test.ts` | passed |
| 4 | `SEC1 route with real sendOtp creates zero rows for unusable email` | `src/lib/member-access/sec1-regression.test.ts` | passed |
| 5 | `SEC1 route authorization matrix` | `src/lib/member-access/sec1-regression.test.ts` | passed |
| 6 | `SEC1 transport parses comma strings and filters each recipient` | `src/lib/member-access/sec1-transport.test.ts` | passed |
| 7 | `SEC1 reserved recipients stay suppressed with mocked transport` | `src/lib/__tests__/email.test.ts` | passed |
| 8 | `SEC1 route rejects before sendOtp` | `src/app/api/public/[token]/otp/send/route.test.ts` | passed |
| 9 | `SEC1 route preserves valid send and failure responses` | `src/app/api/public/[token]/otp/send/route.test.ts` | passed |
Name-filtered run: exactly 9 SEC1 cases passed, 0 failed; the other tests were excluded by `-t` (expected).

```
 ✓ |node| src/lib/member-access/sec1-transport.test.ts > SEC-1 transport recipient filter (production environment, non-mock transport) > SEC1 transport parses comma strings and filters each recipient 160ms
 ✓ |node| src/lib/__tests__/email.test.ts > SEC1 transport filter with the mocked transport > SEC1 reserved recipients stay suppressed with mocked transport 38ms
 ✓ |node| src/lib/member-access/recipient.test.ts > SEC-1 member email classifier > SEC1 rejects literal PLACEHOLDER and fabricated addresses 55ms
 ✓ |node| src/lib/member-access/sec1-regression.test.ts > SEC-1 regression > SEC1 policy and adapter agree 25ms
 ✓ |node| src/lib/member-access/sec1-regression.test.ts > SEC-1 route harness (real send route, policy, sendOtp and email.ts) > SEC1 route harness sends one code to a usable stored email 25ms
 ✓ |node| src/lib/member-access/sec1-regression.test.ts > SEC-1 route harness (real send route, policy, sendOtp and email.ts) > SEC1 route with real sendOtp creates zero rows for unusable email 111ms
 ✓ |node| src/lib/member-access/sec1-regression.test.ts > SEC-1 route harness (real send route, policy, sendOtp and email.ts) > SEC1 route authorization matrix 44ms
 ✓ |node| src/app/api/public/[token]/otp/send/route.test.ts > POST /api/public/:token/otp/send > SEC1 route rejects before sendOtp 167ms
 ✓ |node| src/app/api/public/[token]/otp/send/route.test.ts > POST /api/public/:token/otp/send > SEC1 route preserves valid send and failure responses 39ms

 Test Files  5 passed | 1 skipped (6)
      Tests  9 passed | 24 skipped (33)
   Start at  10:20:43
   Duration  1.75s (transform 1.83s, setup 467ms, import 2.44s, tests 694ms, environment 2ms)
```

## What the harness proves (and what it doesn't)
The real send route, profile-otp-policy, recipient rule, public-pin, sendOtp and email.ts ran against an in-memory
Prisma seam. Unusable and rejected requests made zero `profileOtp.count` and zero `profileOtp.create` calls and
zero transport dispatches; the usable control made one of each. These are seam calls, not committed database rows:
row counts on staging are acceptance-card checks 2-4, done by a human.

## Red receipts (before the route change)
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom otp/send/route.test.ts src/lib/member-access/sec1-regression.test.ts -t SEC1

 ❯ |node| src/app/api/public/[token]/otp/send/route.test.ts (9 tests | 2 failed | 7 skipped) 120ms
     ↓ uses only the active member's trusted persisted email
     ↓ rejects an attacker supplied recipient without sending email
     ↓ fails closed when an ON-policy member has no trusted recipient
     ↓ keeps missing or explicit OFF chapters compatible and ignores global bypass
     ↓ preserves rate-limit errors
     ↓ returns a canonical conflict for a mapped source member without sending an OTP
     ↓ returns 404 for an unscoped foreign member before an alias or email send
     × SEC1 route rejects before sendOtp 72ms
     × SEC1 route preserves valid send and failure responses 44ms
 ❯ |node| src/lib/member-access/sec1-regression.test.ts (4 tests | 2 failed) 168ms
     ✓ SEC1 policy and adapter agree 31ms
     ✓ SEC1 route harness sends one code to a usable stored email 42ms
     × SEC1 route with real sendOtp creates zero rows for unusable email 44ms
     × SEC1 route authorization matrix 44ms

 FAIL  |node| src/lib/member-access/sec1-regression.test.ts > SEC-1 route harness (real send route, policy, sendOtp and email.ts) > SEC1 route with real sendOtp creates zero rows for unusable email
AssertionError: stored email undefined: expected { Object (error) } to deeply equal { Object (error) }
-   "error": "No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help.",
+   "error": "No trusted email address is available. Please contact your chapter administrator.",

 FAIL  |node| src/lib/member-access/sec1-regression.test.ts > SEC-1 route harness (real send route, policy, sendOtp and email.ts) > SEC1 route authorization matrix
AssertionError: supplied email, OFF (new in SEC-1): expected 200 to be 400 // Object.is equality

 FAIL  |node| src/app/api/public/[token]/otp/send/route.test.ts > POST /api/public/:token/otp/send > SEC1 route rejects before sendOtp
AssertionError: stored email undefined: expected { Object (error) } to deeply equal { Object (error) }
-   "error": "No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help.",
+   "error": "No trusted email address is available. Please contact your chapter administrator.",

 FAIL  |node| src/app/api/public/[token]/otp/send/route.test.ts > POST /api/public/:token/otp/send > SEC1 route preserves valid send and failure responses
AssertionError: expected 200 to be 400 // Object.is equality

 Test Files  2 failed (2)
      Tests  4 failed | 2 passed | 7 skipped (13)
   Start at  10:06:20
   Duration  2.66s (transform 1.66s, setup 372ms, import 2.50s, tests 288ms, environment 1ms)
```

## T7d receipts (route mutation)
1. Normal run:
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/sec1-regression.test.ts -t SEC1 route with real sendOtp

 ✓ |node| src/lib/member-access/sec1-regression.test.ts (4 tests | 3 skipped) 126ms
   ↓ SEC-1 regression (1)
     ↓ SEC1 policy and adapter agree
   ✓ SEC-1 route harness (real send route, policy, sendOtp and email.ts) (3)
     ↓ SEC1 route harness sends one code to a usable stored email
     ✓ SEC1 route with real sendOtp creates zero rows for unusable email 120ms
     ↓ SEC1 route authorization matrix

 Test Files  1 passed (1)
      Tests  1 passed | 3 skipped (4)
   Start at  10:08:10
   Duration  1.56s (transform 639ms, setup 128ms, import 837ms, tests 126ms, environment 0ms)
```
2. Mutated run (unusable-recipient return commented out):
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/sec1-regression.test.ts -t SEC1 route with real sendOtp

 ❯ |node| src/lib/member-access/sec1-regression.test.ts (4 tests | 1 failed | 3 skipped) 50ms
   ↓ SEC-1 regression (1)
     ↓ SEC1 policy and adapter agree
   ❯ SEC-1 route harness (real send route, policy, sendOtp and email.ts) (3)
     ↓ SEC1 route harness sends one code to a usable stored email
     × SEC1 route with real sendOtp creates zero rows for unusable email 45ms
     ↓ SEC1 route authorization matrix

 FAIL  |node| src/lib/member-access/sec1-regression.test.ts > SEC-1 route harness (real send route, policy, sendOtp and email.ts) > SEC1 route with real sendOtp creates zero rows for unusable email
AssertionError: stored email undefined: unusable recipient must not reach OTP accounting: expected 1 to be +0 // Object.is equality

- Expected
+ Received

- 0
+ 1

 ❯ src/lib/member-access/sec1-regression.test.ts:202:94
    200|       // and then the accounting checks catch a route that let the req…
    201|       expect(mail.sent, `${label}: no OTP mail`).toHaveLength(0);
    202|       expect(seam.calls.count, `${label}: unusable recipient must not …
       |                                                                                              ^
    203|       expect(seam.calls.create, `${label}: unusable recipient must not…
    204|       expect(result.thrown, label).toBeUndefined();

 Test Files  1 failed (1)
      Tests  1 failed | 3 skipped (4)
   Start at  10:08:14
   Duration  1.38s (transform 487ms, setup 120ms, import 662ms, tests 50ms, environment 0ms)
```
3. Restored run (`git status --short` empty, then):
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/sec1-regression.test.ts -t SEC1 route with real sendOtp

 ✓ |node| src/lib/member-access/sec1-regression.test.ts (4 tests | 3 skipped) 370ms
   ↓ SEC-1 regression (1)
     ↓ SEC1 policy and adapter agree
   ✓ SEC-1 route harness (real send route, policy, sendOtp and email.ts) (3)
     ↓ SEC1 route harness sends one code to a usable stored email
     ✓ SEC1 route with real sendOtp creates zero rows for unusable email  349ms
     ↓ SEC1 route authorization matrix

 Test Files  1 passed (1)
      Tests  1 passed | 3 skipped (4)
   Start at  10:08:19
   Duration  2.40s (transform 822ms, setup 183ms, import 1.09s, tests 370ms, environment 0ms)
```

## T4 re-proof receipts (transport mutation on this pack's email.ts)
1. Normal:
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts -t SEC1

 ✓ |node| src/lib/member-access/sec1-transport.test.ts (2 tests | 1 skipped) 320ms
     ✓ SEC1 transport parses comma strings and filters each recipient  304ms
 ✓ |node| src/lib/__tests__/email.test.ts (11 tests | 10 skipped) 22ms

 Test Files  2 passed (2)
      Tests  2 passed | 11 skipped (13)
   Start at  10:08:24
   Duration  1.59s (transform 1.21s, setup 407ms, import 976ms, tests 342ms, environment 1ms)
```
2. Mutated:
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts -t SEC1

 FAIL  |node| src/lib/__tests__/email.test.ts > SEC1 transport filter with the mocked transport > SEC1 reserved recipients stay suppressed with mocked transport
AssertionError: expected "vi.fn()" to not be called at all, but actually been called 5 times

 FAIL  |node| src/lib/member-access/sec1-transport.test.ts > SEC-1 transport recipient filter (production environment, non-mock transport) > SEC1 transport parses comma strings and filters each recipient
AssertionError: reserved-only recipients must never reach the transport: expected [ { …(2) }, { …(2) }, …(2) ] to have a length of +0 but got 4

 Test Files  2 failed (2)
      Tests  2 failed | 11 skipped (13)
   Start at  10:08:28
   Duration  1.10s (transform 696ms, setup 253ms, import 710ms, tests 244ms, environment 1ms)
```
3. Restored (`git status --short` empty, then):
```
> bni-tlr-tracker@0.1.0 test:unit
> vitest run --project node --project dom src/lib/member-access/sec1-transport.test.ts src/lib/__tests__/email.test.ts -t SEC1

 ✓ |node| src/lib/member-access/sec1-transport.test.ts (2 tests | 1 skipped) 189ms
 ✓ |node| src/lib/__tests__/email.test.ts (11 tests | 10 skipped) 29ms

 Test Files  2 passed (2)
      Tests  2 passed | 11 skipped (13)
   Start at  10:08:31
   Duration  978ms (transform 422ms, setup 210ms, import 360ms, tests 218ms, environment 1ms)
```


## Both mutations restored
```
$ git status --short
$ git grep -n -F ".filter((addr) => !isUnusableMemberEmail(addr)) // SEC1 recipient filter" -- src/lib/email.ts
src/lib/email.ts:70:    .filter((addr) => !isUnusableMemberEmail(addr)) // SEC1 recipient filter
$ git grep -n -A2 -F "if (!recipient) {" -- "src/app/api/public/[token]/otp/send/route.ts"
src/app/api/public/[token]/otp/send/route.ts:73:  if (!recipient) {
src/app/api/public/[token]/otp/send/route.ts-74-    return NextResponse.json({ error: UNUSABLE_RECIPIENT_ERROR }, { status: 400 });
src/app/api/public/[token]/otp/send/route.ts-75-  }
```
