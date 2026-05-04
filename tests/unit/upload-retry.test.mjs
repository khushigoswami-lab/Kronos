/**
 * Tests for upload.ts retry wrapper (C21 upload resilience).
 *
 * Because upload.ts is TypeScript and uses XHR (browser APIs), we test
 * the retry logic in isolation by re-implementing the pure-logic surface
 * (isRetryableError, the retry loop) in JS here so we can unit-test the
 * behaviour without a DOM.
 *
 * The integration between the retry wrapper and the real XHR is
 * verified by the build (TypeScript types) + manual smoke test.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

// ──────────────────────────────────────────────────────────────
// Reference implementation of the retry logic under test.
// Must stay in sync with src/app/(dashboard)/slide-manager/fields/upload.ts
// ──────────────────────────────────────────────────────────────

function isRetryableError(err) {
  if (err && err.name === "NetworkError") return true;
  if (err && typeof err.status === "number" && [502, 503, 504].includes(err.status)) return true;
  return false;
}

const MAX_RETRIES = 3;
const BACKOFF_MS = [1000, 2000, 4000];

/**
 * Retry wrapper — mirrors the production uploadFileWithProgress wrapper.
 * Takes an `innerFn` (represents uploadFileWithProgressInner) and
 * an optional `sleepFn` for test overrides (defaults to real setTimeout).
 */
async function uploadWithRetry(innerFn, opts = {}, sleepFn = null) {
  const sleep = sleepFn ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  let lastErr;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      opts.onRetry?.({ attempt, max: MAX_RETRIES });
      await sleep(BACKOFF_MS[attempt - 1]);
      opts.onProgress?.(0);
    }
    try {
      return await innerFn();
    } catch (err) {
      lastErr = err;
      if (!isRetryableError(err)) throw err; // non-retryable: bail immediately
    }
  }
  throw lastErr;
}

// ──────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────

function networkError() {
  const e = new Error("Network error");
  e.name = "NetworkError";
  return e;
}

function httpError(status) {
  const e = new Error(`HTTP ${status}`);
  e.status = status;
  return e;
}

// Fast sleep: resolves immediately so tests don't take seconds.
const fastSleep = () => Promise.resolve();

// ──────────────────────────────────────────────────────────────
// Tests
// ──────────────────────────────────────────────────────────────

describe("upload retry logic", () => {
  test("Test 1: NetworkError once → succeeds after 1 retry", async () => {
    let callCount = 0;
    const inner = async () => {
      callCount++;
      if (callCount === 1) throw networkError();
      return { fileUrl: "/ok" };
    };

    let retryCalled = false;
    const result = await uploadWithRetry(
      inner,
      {
        onRetry: ({ attempt, max }) => {
          retryCalled = true;
          assert.equal(attempt, 1, "retry attempt should be 1");
          assert.equal(max, MAX_RETRIES, "max should equal MAX_RETRIES");
        },
        onProgress: () => {},
      },
      fastSleep,
    );

    assert.equal(result.fileUrl, "/ok", "should resolve on 2nd call");
    assert.equal(callCount, 2, "inner should be called twice (1 fail + 1 success)");
    assert.equal(retryCalled, true, "onRetry should have been called");
  });

  test("Test 2: NetworkError 4 times → fails after max retries (3)", async () => {
    let callCount = 0;
    const inner = async () => {
      callCount++;
      throw networkError();
    };

    await assert.rejects(
      () => uploadWithRetry(inner, { onRetry: () => {}, onProgress: () => {} }, fastSleep),
      (err) => {
        assert.equal(err.name, "NetworkError", "should re-throw NetworkError");
        return true;
      },
    );

    // 1 initial attempt + 3 retries = 4 total
    assert.equal(callCount, 4, "inner should be called 4 times total (1 + 3 retries)");
  });

  test("Test 3: HTTP 502 → retry; HTTP 400 → fail immediately (not retryable)", async () => {
    // 3a: 502 should retry (eventually exhaust and throw)
    let count502 = 0;
    await assert.rejects(
      () =>
        uploadWithRetry(
          async () => {
            count502++;
            throw httpError(502);
          },
          { onRetry: () => {}, onProgress: () => {} },
          fastSleep,
        ),
      (err) => {
        assert.equal(err.status, 502);
        return true;
      },
    );
    assert.equal(count502, 4, "502 should retry to exhaustion (4 calls)");

    // 3b: 400 should NOT retry — bail immediately
    let count400 = 0;
    await assert.rejects(
      () =>
        uploadWithRetry(
          async () => {
            count400++;
            throw httpError(400);
          },
          { onRetry: () => {}, onProgress: () => {} },
          fastSleep,
        ),
      (err) => {
        assert.equal(err.status, 400);
        return true;
      },
    );
    assert.equal(count400, 1, "400 should not retry — fail on first attempt");
  });

  test("Test 4: onRetry callback fires with correct {attempt, max} payload", async () => {
    const retryCalls = [];
    let callCount = 0;

    // Fail twice, succeed on 3rd call
    const inner = async () => {
      callCount++;
      if (callCount < 3) throw networkError();
      return { fileUrl: "/ok" };
    };

    await uploadWithRetry(
      inner,
      {
        onRetry: (info) => retryCalls.push({ ...info }),
        onProgress: () => {},
      },
      fastSleep,
    );

    assert.equal(retryCalls.length, 2, "onRetry fires once per retry (2 retries for 2 failures)");
    assert.deepEqual(retryCalls[0], { attempt: 1, max: 3 });
    assert.deepEqual(retryCalls[1], { attempt: 2, max: 3 });
  });

  test("Test 5: onProgress(0) is called between retries", async () => {
    const progressValues = [];
    let callCount = 0;

    const inner = async () => {
      callCount++;
      if (callCount < 3) throw networkError();
      return { fileUrl: "/ok" };
    };

    await uploadWithRetry(
      inner,
      {
        onRetry: () => {},
        onProgress: (pct) => progressValues.push(pct),
      },
      fastSleep,
    );

    // onProgress(0) should have been called once per retry (2 retries)
    assert.equal(progressValues.length, 2, "onProgress(0) fires once per retry");
    assert.ok(
      progressValues.every((v) => v === 0),
      "all progress resets should be 0",
    );
  });
});
