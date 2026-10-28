# Task pack 01: !491 follow-up: signup "empty body" check (bounded read and restored test assertions)

For: Khushi. Written by the Kronos review session (Opus). Risk: Medium (a public signup endpoint).
Merge: the next window after review.

Do everything below in order. Everything you need is in this file. If something here doesn't match what you see in the
code, follow **"If you get stuck"** at the end; don't guess.

## 1. Why
!491 (`b35d09e6`) changed `rejectUnsafeRequest` in the signup-attempt route so it reads the **whole** request body with
`request.text()`. That causes three problems:
1. A large body is buffered into memory before it is rejected.
2. A whitespace-only body is accepted.
3. A read error is treated as "empty" (`.catch(() => "")`), so it fails open.

The same commit also deleted `expect(db.create).not.toHaveBeenCalled()` from the rejection test. And the test helper
`req()` drops `""` bodies (`...(body ? { body } : {})`), so the "empty stream" case never actually sends a body: the
test proves nothing.

## 2. Branch
From the main checkout:
```bash
git fetch gitlab
git worktree add -b fix/signup-attempt-bounded-empty-body .worktrees/signup-attempt-bounded-empty-body gitlab/next
cd .worktrees/signup-attempt-bounded-empty-body
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
```
- Run every later command inside that worktree.
- Share the main checkout's existing `node_modules` (owner rule) the way you do for your other worktrees; don't run
  `npm install`.
- The reverts merging today (!497, !498, !499) don't touch these files, so branching any time today is fine.

## 3. Files you may change (only these 2)
| File | What |
|---|---|
| `src/app/api/public/signup/attempt/route.ts` | Replace the body check (lines 4-13 today). |
| `src/app/api/public/signup/attempt/route.test.ts` | Fix `req()` (lines 12-14), split the test at lines 58-64, add the new tests. |

Don't touch `SignupWizard.tsx` (the password-eye part of !491 stays as it is) or any other file.

## 4. The exact change in `route.ts`
Replace the whole `rejectUnsafeRequest` function (lines 4-13) with the code below. POST (line 17) and DELETE (line 30)
already `await` it; leave them as they are.

```ts
const EMPTY_BODY_ERROR = "Bootstrap and restart require an empty body";
const MAX_EMPTY_READS = 16;
const READ_DEADLINE_MS = 1_000;

function emptyBodyRequired() {
  return NextResponse.json({ error: EMPTY_BODY_ERROR }, { status: 400 });
}

/**
 * True only when the body is provably empty: no body, or a stream that ends with zero bytes.
 * Never buffers or decodes. Fails closed on errors, too many reads, or a stalled stream.
 */
async function bodyIsProvablyEmpty(request: NextRequest): Promise<boolean> {
  if (request.bodyUsed) return false; // already (partly) read elsewhere: can't prove it was empty
  const body = request.body;
  if (body === null) return true;
  let reader: ReadableStreamDefaultReader<Uint8Array>;
  try {
    reader = body.getReader();
  } catch {
    return false; // locked or already read
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), READ_DEADLINE_MS);
  });
  try {
    for (let reads = 0; reads < MAX_EMPTY_READS; reads++) {
      const read = reader.read();
      read.catch(() => {}); // a read still pending after the deadline must not become an unhandled rejection
      const result = await Promise.race([read, deadline]);
      if (result === "timeout") return false;
      if (result.done) return true;
      if (result.value && result.value.byteLength > 0) return false;
    }
    return false; // 16 empty chunks and still no end: can't prove it's empty
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    reader.cancel().catch(() => {}); // deliberately NOT awaited: a cancel can hang
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
}

async function rejectUnsafeRequest(request: NextRequest): Promise<NextResponse | undefined> {
  const expectedOrigin = process.env.NEXTAUTH_URL ? new URL(process.env.NEXTAUTH_URL).origin : request.nextUrl.origin;
  if (request.headers.get("origin") !== expectedOrigin || (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin")) return NextResponse.json({ error: "Same-origin request required" }, { status: 403 });
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && !/^0+$/.test(contentLength.trim())) return emptyBodyRequired(); // positive or malformed; "0", "00" pass
  if (!(await bodyIsProvablyEmpty(request))) return emptyBodyRequired();
}
```

Rules this code must keep (the review checks each one):
- The origin/fetch-site check runs **before** anything touches the body.
- A positive or malformed `Content-Length` is rejected **without reading** the body. Absent, `0`, `00` and `000`
  are allowed through to the stream check.
- A body that was already used (`request.bodyUsed`) is rejected.
- `request.text()` and `request.json()` are not called anywhere in this file.
- Every rejection happens before `bootstrapOnboardingAttempt` (POST) or `setOnboardingAttemptCookie` (DELETE).
- The error text and status codes are unchanged: `403 "Same-origin request required"`, and `400 "Bootstrap and
  restart require an empty body"`.

## 5. The exact change in `route.test.ts`

### 5a. Fix `req()` (lines 12-14)
Change `...(body ? { body } : {})` to `...(body !== undefined ? { body } : {})`. Then `req(..., "")` really sends an
empty body.

### 5b. Add a stream helper and a read counter (just below `req()`)
```ts
type Chunk = Uint8Array | "error" | "stall";
function streamReq(
  method: string,
  chunks: Chunk[],
  extra: Record<string, string> = {},
  cancelImpl?: () => Promise<void>,
) {
  const pulls = { count: 0 };
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks[pulls.count++];
      if (next === undefined) { controller.close(); return; }
      if (next === "error") { controller.error(new Error("boom")); return; }
      if (next === "stall") return new Promise<void>(() => {}); // never resolves
      controller.enqueue(next);
    },
    cancel() { cancelled = true; return cancelImpl?.(); },
  }, { highWaterMark: 0 }); // REQUIRED: without it the stream pre-fetches and the counts are wrong
  const getReader = vi.spyOn(stream, "getReader");
  const request = new NextRequest(url, {
    method, headers: { origin: "https://app.test", ...extra }, body: stream,
    duplex: "half", // Node needs this for a stream body
  } as RequestInit & { duplex: "half" });
  return { request, stream, getReader, wasCancelled: () => cancelled };
}
```
Then, in the new describe (5d), count real reader calls:
```ts
let readSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => { readSpy = vi.spyOn(ReadableStreamDefaultReader.prototype, "read"); });
afterEach(() => { readSpy.mockRestore(); vi.useRealTimers(); });
```
- Add `afterEach` to the vitest import on line 3.
- If TypeScript complains about the `NextRequest` init type, keep the `as` cast; don't change `tsconfig`.
- We checked on Node 24 with `highWaterMark: 0`: one nonempty chunk gives exactly 1 read, 20 empty chunks give exactly
  16 reads, and an empty stream gives 1 read.

### 5c. Split the test at lines 58-64
Replace the test `"rejects cross-origin requests and client-selected identity before reading/writing"` with two tests:

```ts
it("rejects cross-origin requests and client-selected identity before reading/writing", async () => {
  for (const response of [
    await POST(req(undefined, { origin: "https://foreign.test" })),
    await POST(req(undefined, { "sec-fetch-site": "cross-site" })),
  ]) {
    expect(response.status).toBe(403);
    expect(response.headers.get("set-cookie")).toBeNull();
  }
  const json = await POST(req(undefined, {}, "POST", '{"email":"scope@example.test"}'));
  expect(json.status).toBe(400);
  expect(json.headers.get("set-cookie")).toBeNull();
  expect(db.findUnique).not.toHaveBeenCalled();
  expect(db.create).not.toHaveBeenCalled();
});

it("accepts a real zero-byte body exactly like no body", async () => {
  const request = req(undefined, {}, "POST", "");
  expect(request.body).not.toBeNull(); // proves this case really sends a (zero-byte) body
  const response = await POST(request);
  expect(response.status).toBe(201);
  expect(db.create).toHaveBeenCalledTimes(1);
});
```

### 5d. Add these tests in a new `describe("SIGNUP-EMPTY-BODY bounded inspection", ...)`
- Use the same `beforeEach` as the first describe (copy it), plus the read counter from 5b.
- Each group below is one `it` or `it.each`, named with the exact prefix shown, and each case builds a fresh request.
- **"No effects"** means all three of: `db.findUnique` not called, `db.create` not called, and
  `response.headers.get("set-cookie")` is `null`.
- Where it says "both methods", use `it.each(["POST", "DELETE"] as const)` and call `POST` or `DELETE` to match.

1. **`SIGNUP-EMPTY-BODY nonempty`** (both methods). The bodies are:
   - `'{"a":1}'`, `"x"`, `"   "` (whitespace);
   - a `streamReq` with one chunk `new Uint8Array([32])` and no Content-Length;
   - `req(..., "x")` with header `content-length: "0"`.

   Each gives `400` and "no effects".
2. **`SIGNUP-EMPTY-BODY first chunk`** (POST). Use `streamReq("POST", [new Uint8Array([1]), "stall"])`.
   - Install `vi.spyOn(request, "text")` and `vi.spyOn(request, "json")` BEFORE calling POST.
   - Expect `400`, `readSpy` called exactly 1 time, `wasCancelled() === true`, and neither `text` nor `json` called.
3. **`SIGNUP-EMPTY-BODY stream error`** (both methods). `streamReq(method, ["error"], { cookie: "bni_signup_attempt=old.cookie" })`
   gives `400` and "no effects" (for DELETE this means the cookie is not cleared).
4. **`SIGNUP-EMPTY-BODY unreadable`** (both methods), two cases each:
   - **locked:** build a `streamReq`, call `request.body!.getReader()` yourself first, then call the route;
   - **already consumed:** build `streamReq(method, [new Uint8Array([1])])`, then
     `const r = request.body!.getReader(); await r.read(); r.releaseLock();`, then call the route.

   Both give `400` and "no effects".
5. **`SIGNUP-EMPTY-BODY read limit`** (both methods). `streamReq(method, Array(20).fill(new Uint8Array(0)))` gives
   `400`, "no effects", and `readSpy` called exactly 16 times.
6. **`SIGNUP-EMPTY-BODY deadline`** (both methods). Use this exact shape, then also assert "no effects":
   ```ts
   vi.useFakeTimers();
   try {
     const { request } = streamReq(method, ["stall"]);
     let settled = false;
     const p = (method === "POST" ? POST(request) : DELETE(request)).then((r) => { settled = true; return r; });
     await vi.advanceTimersByTimeAsync(999);
     expect(settled).toBe(false);
     await vi.advanceTimersByTimeAsync(1);
     const response = await p;
     expect(response.status).toBe(400);
     expect(vi.getTimerCount()).toBe(0); // our timer was cleared; check BEFORE restoring real timers
   } finally {
     vi.useRealTimers();
   }
   ```
7. **`SIGNUP-EMPTY-BODY timer cleanup`** (POST). With fake timers on (same `try/finally` shape), run three requests:
   - a nonempty first chunk;
   - `["error"]`;
   - an empty stream `[]`.

   After each one, `vi.getTimerCount()` is `0`.
8. **`SIGNUP-EMPTY-BODY content-length`** (POST).
   - For `content-length` values `"5"` and `"abc"`: build a `streamReq` with that header and expect `400`, with
     `getReader` not called.
   - For `"0"` and `"00"` with an empty stream `[]`: expect `201`.
   - A cross-origin `streamReq` (`{ origin: "https://foreign.test" }`) gives `403`, with `getReader` not called.
9. **`SIGNUP-EMPTY-BODY cancel never blocks`** (POST), with real timers. The route must not wait for `cancel()`.
   Use chunks `[new Uint8Array([1])]` and two `cancelImpl` values:
   - `() => new Promise(() => {})` (never settles);
   - `() => Promise.reject(new Error("x"))`.

   Both give `400` within 500 ms. Wrap the call in
   `await Promise.race([call, new Promise((_, rej) => setTimeout(() => rej(new Error("hung")), 500))])`. Vitest must
   report no unhandled rejection.
10. **`SIGNUP-EMPTY-BODY restart`** (DELETE). A null-body DELETE (`req("old.cookie", {}, "DELETE")`) and a
    streamed-empty DELETE (`streamReq("DELETE", [], { cookie: "bni_signup_attempt=old.cookie" })`) both give `200`
    with the cookie cleared (`value === ""`). A nonempty DELETE gives `400` and "no effects".
11. **`SIGNUP-EMPTY-BODY reader released`** (both methods). Cover these streamed cases: stream error, read limit,
    deadline (fake timers, same `try/finally` shape) and streamed-empty success.
    - Before each one:
      `const cancelSpy = vi.spyOn(ReadableStreamDefaultReader.prototype, "cancel");`
      `const releaseSpy = vi.spyOn(ReadableStreamDefaultReader.prototype, "releaseLock");`
    - After the response, assert that both spies were called and that `request.body!.locked === false`.
    - Spy on the reader methods: a stream's own `cancel` callback doesn't run once the stream is closed or errored, so
      `wasCancelled()` can't prove this.
    - `mockRestore()` both spies after each case.

### 5e. Prove the tests catch the bug
1. **Before** you change `route.ts`, write all the tests from 5c and 5d. Run
   `npm run test:unit -- src/app/api/public/signup/attempt/route.test.ts -t "SIGNUP-EMPTY-BODY (nonempty|first chunk|stream error)"`
   on the unchanged (`b35d09e6`) route.
   - Groups 1 and 3 must FAIL.
   - Group 2 is expected to fail by **timing out**, because the old `.text()` waits for the stalled stream. That's
     fine and counts as a failure.
   - Copy that output.
2. Now make the §4 change and run the same command: all pass. Then run the whole file: all pass. Copy both outputs.
3. Don't commit the old route with the new tests. The commit has both changes together.

## 6. Commands (run all four; each must exit 0)
```bash
npm run test:unit -- src/app/api/public/signup/attempt/route.test.ts
npm run lint
npx tsc --noEmit
npm run build
```
The `describe.skipIf(...)` PostgreSQL block (line 75) is skipped locally. That's expected; don't remove it.

## 7. Commit, push, MR
- One commit: `fix(signup): bound empty-body inspection and restore rejection assertions (!491 follow-up)`.
- Push the branch. Open an MR to `next` titled the same as the commit, with the label `status::ready-to-merge`.
- **Do not merge, do not set auto-merge, do not rebase after review starts.** The owner's rule is that our
  review agents do the checks, the independent and security reviews on your exact head SHA, and the merge (in the
  next merge window). You don't need to ask anyone for a review or an approval. If we need changes, we post them
  as MR comments tied to a card line; fix them and push. A new push means we review the new head again.

## 8. Acceptance card (copy into the MR description and fill in every line)
```
PACK 01 (!491 follow-up) acceptance card
Branched from (gitlab/next SHA): ________
Head SHA: ________   Pipeline: #____ success on this head: yes/no
[ ] 1. Only route.ts and route.test.ts changed (git diff --stat gitlab/next...HEAD pasted below)
[ ] 2. route.ts: no request.text() / request.json(); origin check first; Content-Length check before reading; bodyUsed check
[ ] 3. req() uses `body !== undefined`; the zero-byte test asserts request.body is not null and gets 201 + 1 create
[ ] 4. The rejection test has both db.findUnique and db.create not.toHaveBeenCalled() again, plus no set-cookie
[ ] 5. All 11 SIGNUP-EMPTY-BODY groups exist with the exact names in 5d and pass
       (paste the vitest summary for the file: N passed, 0 failed, 0 skipped outside the PostgreSQL describe)
[ ] 6. Mutation proof (5e): paste the FAILING output on the old route, then the passing outputs
[ ] 7. lint, tsc, build: exit 0 (paste the last line of each)
[ ] 8. (We do this after merge) the signup wizard's first step still starts a signup on staging
```

## 9. What "done" means
All of these are true:
- the MR is open to `next`;
- its pipeline is green on the head SHA;
- card lines 1-7 are filled with pasted evidence;
- no file outside the two listed is changed.

Anything less is **not done** and not ready to merge.

## If you get stuck
- **If a line number in this pack doesn't match the file:** search for the quoted code text instead, then carry on. Line
  numbers can drift; the code text is the source of truth.
- **If a test can't pass with the §4 code after a real attempt:**
  - push what you have;
  - put `BLOCKED` at the top of the MR description, with the exact failing test name, its full error output, and what
    you tried;
  - keep diagnosing. We answer on the MR.

  BLOCKED is not done and is never merged.
- Don't change the design (limits, error texts, which files) to make a test pass.
