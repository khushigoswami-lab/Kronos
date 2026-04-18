import { test } from "node:test";
import assert from "node:assert/strict";
import { createSchemasCache } from "../../src/lib/ppt/slide-schemas-cache.mjs";

const okResponse = (body) => ({ ok: true, status: 200, json: async () => body });
const errResponse = (status = 500) => ({ ok: false, status, json: async () => ({}) });

test("cache miss → calls fetcher and returns data", async () => {
  let calls = 0;
  const data = { schemas: [{ id: "slide_06_gold_sponsor" }] };
  const cache = createSchemasCache({
    fetcher: async () => {
      calls += 1;
      return okResponse(data);
    },
    ttlMs: 1000,
  });
  const result = await cache.get();
  assert.equal(calls, 1);
  assert.deepEqual(result, data);
});

test("cache hit within TTL → does NOT call fetcher again", async () => {
  let calls = 0;
  const data = { schemas: ["a"] };
  const cache = createSchemasCache({
    fetcher: async () => {
      calls += 1;
      return okResponse(data);
    },
    ttlMs: 60_000,
  });
  await cache.get();
  await cache.get();
  await cache.get();
  assert.equal(calls, 1);
});

test("cache miss after TTL expiry → calls fetcher again", async () => {
  let calls = 0;
  let now = 1_000_000;
  const cache = createSchemasCache({
    fetcher: async () => {
      calls += 1;
      return okResponse({ tick: calls });
    },
    ttlMs: 500,
    now: () => now,
  });
  await cache.get();
  assert.equal(calls, 1);
  now += 499;
  await cache.get();
  assert.equal(calls, 1, "still within TTL");
  now += 2;
  await cache.get();
  assert.equal(calls, 2, "TTL expired, refetch");
});

test("upstream non-OK → throws Error('upstream_error') and does NOT cache", async () => {
  let calls = 0;
  let mode = "fail";
  const cache = createSchemasCache({
    fetcher: async () => {
      calls += 1;
      return mode === "fail" ? errResponse(500) : okResponse({ schemas: ["good"] });
    },
    ttlMs: 60_000,
  });
  await assert.rejects(() => cache.get(), (err) => err instanceof Error && err.message === "upstream_error");
  assert.equal(calls, 1);
  // No cache: next call must hit fetcher again.
  mode = "ok";
  const data = await cache.get();
  assert.equal(calls, 2);
  assert.deepEqual(data, { schemas: ["good"] });
});

test("fetcher rejection → throws Error('upstream_unreachable') and does NOT cache", async () => {
  let calls = 0;
  let mode = "throw";
  const cache = createSchemasCache({
    fetcher: async () => {
      calls += 1;
      if (mode === "throw") throw new Error("ECONNREFUSED");
      return okResponse({ schemas: ["good"] });
    },
    ttlMs: 60_000,
  });
  await assert.rejects(() => cache.get(), (err) => err instanceof Error && err.message === "upstream_unreachable");
  assert.equal(calls, 1);
  // No cache: next call must hit fetcher again.
  mode = "ok";
  const data = await cache.get();
  assert.equal(calls, 2);
  assert.deepEqual(data, { schemas: ["good"] });
});

test("reset() forces next call to refetch even within TTL", async () => {
  let calls = 0;
  const cache = createSchemasCache({
    fetcher: async () => {
      calls += 1;
      return okResponse({ tick: calls });
    },
    ttlMs: 60_000,
  });
  await cache.get();
  await cache.get();
  assert.equal(calls, 1);
  cache.reset();
  await cache.get();
  assert.equal(calls, 2);
});
