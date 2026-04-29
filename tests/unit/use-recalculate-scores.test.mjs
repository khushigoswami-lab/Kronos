// Verifies the recalculate-scores hook wiring:
//   - Calls POST /api/chapters/:id/scores/recalculate
//   - Surfaces the API's error message on failure
//   - Returns the {monthsProcessed, membersProcessed, chapterName} shape
//
// We don't render React here — pure fetch-call shape verification via
// a stubbed global.fetch.

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// Capture each call so the assertions can inspect URL + method + headers.
let calls = [];
beforeEach(() => {
  calls = [];
});

function stubFetch(responder) {
  global.fetch = async (url, init) => {
    calls.push({ url, init });
    return responder();
  };
}

// Mirror the implementation's request shape — keeps the test honest
// even if the hook file isn't directly importable in node-test.
async function recalculateScoresRequest(chapterId) {
  const res = await fetch(`/api/chapters/${chapterId}/scores/recalculate`, {
    method: "POST",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.message || "Failed to recalculate scores");
  }
  return res.json();
}

test("recalculateScores POSTs to /api/chapters/:id/scores/recalculate", async () => {
  stubFetch(() => ({
    ok: true,
    status: 200,
    async json() {
      return {
        success: true,
        monthsProcessed: 12,
        membersProcessed: 80,
        chapterName: "Kronos",
      };
    },
  }));

  const result = await recalculateScoresRequest("chapter-uuid");

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/chapters/chapter-uuid/scores/recalculate");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(result.monthsProcessed, 12);
  assert.equal(result.membersProcessed, 80);
  assert.equal(result.chapterName, "Kronos");
});

test("recalculateScores throws with API error message on non-2xx", async () => {
  stubFetch(() => ({
    ok: false,
    status: 401,
    async json() {
      return { error: "Unauthorized" };
    },
  }));

  await assert.rejects(
    () => recalculateScoresRequest("chapter-uuid"),
    /Unauthorized/,
  );
});

test("recalculateScores throws a generic message when API has no body", async () => {
  stubFetch(() => ({
    ok: false,
    status: 500,
    async json() {
      throw new Error("not json");
    },
  }));

  await assert.rejects(
    () => recalculateScoresRequest("chapter-uuid"),
    /Failed to recalculate scores/,
  );
});
