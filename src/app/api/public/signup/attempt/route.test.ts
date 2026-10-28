// @vitest-environment node
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createOnboardingAttemptCapability } from "@/lib/billing/onboarding-attempt";
const db = vi.hoisted(() => ({ create: vi.fn(), findUnique: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { onboardingAttempt: db } }));
import { POST, DELETE } from "./route";
import { readOnboardingAttemptAuthority } from "@/lib/billing/onboarding-attempt-session";

const url = "https://app.test/api/public/signup/attempt";
function req(cookie?: string, extra: Record<string, string> = {}, method = "POST", body?: string) {
  return new NextRequest(url, { method, headers: { origin: "https://app.test", ...(cookie ? { cookie: `bni_signup_attempt=${cookie}` } : {}), ...extra }, ...(body !== undefined ? { body } : {}) });
}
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
  } as ConstructorParameters<typeof NextRequest>[1]);
  return { request, stream, getReader, wasCancelled: () => cancelled };
}
describe("pre-chapter attempt bootstrap and browser restart", () => {
  beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("NEXTAUTH_URL", "https://app.test"); db.create.mockImplementation(async ({ data }) => data); });
  it("persists only the capability hash and issues a restricted cookie before any chapter exists", async () => {
    const response = await POST(req());
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(Object.keys(body.data).sort()).toEqual(["attemptId", "expiresAt"]);
    const row = db.create.mock.calls[0][0].data;
    const cookie = response.cookies.get("bni_signup_attempt");
    expect(cookie?.value.split(".")[0]).toBe(row.id);
    expect(JSON.stringify(row)).not.toContain(cookie?.value.split(".")[1]);
    expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/);
    expect(response.headers.get("set-cookie")).toMatch(/Secure/);
    expect(response.headers.get("set-cookie")).toMatch(/SameSite=lax/i);
    expect(response.headers.get("set-cookie")).toContain("Path=/api/public/signup");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("reuses valid persisted authority without rotating or writing", async () => {
    const issued = createOnboardingAttemptCapability(); db.findUnique.mockResolvedValue(issued.record);
    const request = req(`${issued.record.id}.${issued.secret}`, { "x-onboarding-attempt-id": issued.record.id });
    const response = await POST(request);
    expect(response.status).toBe(200);
    expect((await response.json()).data.attemptId).toBe(issued.record.id);
    expect(response.cookies.get("bni_signup_attempt")).toBeUndefined();
    expect(db.create).not.toHaveBeenCalled();
    expect(await readOnboardingAttemptAuthority(request)).toEqual({ kind: "ONBOARDING_ATTEMPT", attemptId: issued.record.id, capabilitySecret: issued.secret });
  });
  it("fails closed for forged, missing remembered, mismatched, expired and revoked attempts", async () => {
    const issued = createOnboardingAttemptCapability();
    const cases = [
      { record: issued.record, request: req(`${issued.record.id}.${createOnboardingAttemptCapability().secret}`), code: "ATTEMPT_INVALID" },
      { record: issued.record, request: req(undefined, { "x-onboarding-attempt-id": issued.record.id }), code: "ATTEMPT_INVALID" },
      { record: issued.record, request: req(`${issued.record.id}.${issued.secret}`, { "x-onboarding-attempt-id": "different" }), code: "ATTEMPT_INVALID" },
      { record: { ...issued.record, expiresAt: new Date(0) }, request: req(`${issued.record.id}.${issued.secret}`), code: "ATTEMPT_EXPIRED" },
      { record: { ...issued.record, revokedAt: new Date() }, request: req(`${issued.record.id}.${issued.secret}`), code: "ATTEMPT_REVOKED" },
    ];
    for (const item of cases) {
      db.findUnique.mockResolvedValue(item.record);
      const response = await POST(item.request);
      expect(response.status).toBe(401); expect((await response.json()).code).toBe(item.code);
    }
    expect(db.create).not.toHaveBeenCalled();
  });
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
  it("explicit restart clears only the browser cookie and rejects cross-origin deletion", async () => {
    const response = await DELETE(req("old.cookie", {}, "DELETE"));
    expect(response.status).toBe(200);
    expect(response.cookies.get("bni_signup_attempt")?.value).toBe("");
    expect(response.headers.get("set-cookie")).toContain("Path=/api/public/signup");
    expect((await DELETE(req(undefined, { origin: "https://foreign.test" }, "DELETE"))).status).toBe(403);
    expect(db.findUnique).not.toHaveBeenCalled(); expect(db.create).not.toHaveBeenCalled();
  });
});

describe("SIGNUP-EMPTY-BODY bounded inspection", () => {
  let readSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXTAUTH_URL", "https://app.test");
    db.create.mockImplementation(async ({ data }) => data);
    readSpy = vi.spyOn(ReadableStreamDefaultReader.prototype, "read");
  });
  afterEach(() => {
    readSpy.mockRestore();
    vi.useRealTimers();
  });

  function expectNoEffects(response: Response) {
    expect(db.findUnique).not.toHaveBeenCalled();
    expect(db.create).not.toHaveBeenCalled();
    expect(response.headers.get("set-cookie")).toBeNull();
  }

  it.each(["POST", "DELETE"] as const)("SIGNUP-EMPTY-BODY nonempty (%s)", async (method) => {
    const call = method === "POST" ? POST : DELETE;
    for (const r of [
      req(undefined, {}, method, '{"a":1}'),
      req(undefined, {}, method, "x"),
      req(undefined, {}, method, "   "),
      streamReq(method, [new Uint8Array([32])]).request,
      req(undefined, { "content-length": "0" }, method, "x"),
    ]) {
      const response = await call(r);
      expect(response.status).toBe(400);
      expectNoEffects(response);
    }
  });

  it("SIGNUP-EMPTY-BODY first chunk", async () => {
    const { request, wasCancelled } = streamReq("POST", [new Uint8Array([1]), "stall"]);
    const textSpy = vi.spyOn(request, "text");
    const jsonSpy = vi.spyOn(request, "json");
    const response = await POST(request);
    expect(response.status).toBe(400);
    expect(readSpy).toHaveBeenCalledTimes(1);
    expect(wasCancelled()).toBe(true);
    expect(textSpy).not.toHaveBeenCalled();
    expect(jsonSpy).not.toHaveBeenCalled();
  });

  it.each(["POST", "DELETE"] as const)("SIGNUP-EMPTY-BODY stream error (%s)", async (method) => {
    const call = method === "POST" ? POST : DELETE;
    const { request } = streamReq(method, ["error"], { cookie: "bni_signup_attempt=old.cookie" });
    const response = await call(request);
    expect(response.status).toBe(400);
    expectNoEffects(response);
  });

  it.each(["POST", "DELETE"] as const)("SIGNUP-EMPTY-BODY unreadable (%s)", async (method) => {
    const call = method === "POST" ? POST : DELETE;
    const locked = streamReq(method, [new Uint8Array([1])]).request;
    locked.body!.getReader();
    const res1 = await call(locked);
    expect(res1.status).toBe(400);
    expectNoEffects(res1);

    const consumed = streamReq(method, [new Uint8Array([1])]).request;
    const r = consumed.body!.getReader();
    await r.read();
    r.releaseLock();
    const res2 = await call(consumed);
    expect(res2.status).toBe(400);
    expectNoEffects(res2);
  });

  it.each(["POST", "DELETE"] as const)("SIGNUP-EMPTY-BODY read limit (%s)", async (method) => {
    const call = method === "POST" ? POST : DELETE;
    const { request } = streamReq(method, Array(20).fill(new Uint8Array(0)));
    const response = await call(request);
    expect(response.status).toBe(400);
    expectNoEffects(response);
    expect(readSpy).toHaveBeenCalledTimes(16);
  });

  it.each(["POST", "DELETE"] as const)("SIGNUP-EMPTY-BODY deadline (%s)", async (method) => {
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
      expectNoEffects(response);
    } finally {
      vi.useRealTimers();
    }
  });

  it("SIGNUP-EMPTY-BODY timer cleanup", async () => {
    vi.useFakeTimers();
    try {
      for (const chunks of [[new Uint8Array([1])], ["error"] as Chunk[], [] as Chunk[]]) {
        const { request } = streamReq("POST", chunks);
        await POST(request);
        expect(vi.getTimerCount()).toBe(0);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("SIGNUP-EMPTY-BODY content-length", async () => {
    for (const cl of ["5", "abc"]) {
      const { request, getReader } = streamReq("POST", [], { "content-length": cl });
      const response = await POST(request);
      expect(response.status).toBe(400);
      expect(getReader).not.toHaveBeenCalled();
    }
    for (const cl of ["0", "00"]) {
      const { request } = streamReq("POST", [], { "content-length": cl });
      const response = await POST(request);
      expect(response.status).toBe(201);
    }
    const { request: cross, getReader: crossReader } = streamReq("POST", [], { origin: "https://foreign.test" });
    const crossRes = await POST(cross);
    expect(crossRes.status).toBe(403);
    expect(crossReader).not.toHaveBeenCalled();
  });

  it("SIGNUP-EMPTY-BODY cancel never blocks", async () => {
    for (const cancelImpl of [
      () => new Promise<void>(() => {}),
      () => Promise.reject(new Error("x")),
    ]) {
      const { request } = streamReq("POST", [new Uint8Array([1])], {}, cancelImpl);
      const call = POST(request);
      const response = await Promise.race([
        call,
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error("hung")), 500)),
      ]);
      expect(response.status).toBe(400);
    }
  });

  it("SIGNUP-EMPTY-BODY restart", async () => {
    const res1 = await DELETE(req("old.cookie", {}, "DELETE"));
    expect(res1.status).toBe(200);
    expect(res1.cookies.get("bni_signup_attempt")?.value).toBe("");

    const { request: streamEmpty } = streamReq("DELETE", [], { cookie: "bni_signup_attempt=old.cookie" });
    const res2 = await DELETE(streamEmpty);
    expect(res2.status).toBe(200);
    expect(res2.cookies.get("bni_signup_attempt")?.value).toBe("");

    const res3 = await DELETE(req("old.cookie", {}, "DELETE", "x"));
    expect(res3.status).toBe(400);
    expectNoEffects(res3);
  });

  it.each(["POST", "DELETE"] as const)("SIGNUP-EMPTY-BODY reader released (%s)", async (method) => {
    const call = method === "POST" ? POST : DELETE;
    for (const kind of ["error", "limit", "deadline", "empty"] as const) {
      const cancelSpy = vi.spyOn(ReadableStreamDefaultReader.prototype, "cancel");
      const releaseSpy = vi.spyOn(ReadableStreamDefaultReader.prototype, "releaseLock");
      try {
        if (kind === "deadline") {
          vi.useFakeTimers();
          try {
            const { request } = streamReq(method, ["stall"]);
            const p = call(request);
            await vi.advanceTimersByTimeAsync(1000);
            await p;
            expect(cancelSpy).toHaveBeenCalled();
            expect(releaseSpy).toHaveBeenCalled();
            expect(request.body!.locked).toBe(false);
          } finally {
            vi.useRealTimers();
          }
        } else {
          const chunks: Chunk[] =
            kind === "error" ? ["error"] :
            kind === "limit" ? Array(20).fill(new Uint8Array(0)) :
            [];
          const { request } = streamReq(method, chunks);
          await call(request);
          expect(cancelSpy).toHaveBeenCalled();
          expect(releaseSpy).toHaveBeenCalled();
          expect(request.body!.locked).toBe(false);
        }
      } finally {
        cancelSpy.mockRestore();
        releaseSpy.mockRestore();
      }
    }
  });
});

describe.skipIf(!process.env.ONBOARDING_ATTEMPT_TEST_DATABASE_URL)("attempt endpoint on isolated PostgreSQL", () => {
  let pg: PrismaClient;
  beforeEach(() => {
    const address = new URL(process.env.ONBOARDING_ATTEMPT_TEST_DATABASE_URL!);
    if (address.hostname !== "127.0.0.1" || address.pathname !== "/attempt_fixture") throw new Error("Isolated loopback fixture required");
    pg ??= new PrismaClient({ datasources: { db: { url: address.toString() } } });
    vi.clearAllMocks(); vi.stubEnv("NEXTAUTH_URL", "https://app.test");
    db.create.mockImplementation(args => pg.onboardingAttempt.create(args));
    db.findUnique.mockImplementation(args => pg.onboardingAttempt.findUnique(args));
  });
  afterAll(async () => { await pg?.$disconnect(); });
  it("persists bootstrap then concurrently reuses its exact authority without more rows", async () => {
    const response = await POST(req()); expect(response.status).toBe(201);
    const data = (await response.json()).data;
    const cookie = response.cookies.get("bni_signup_attempt")!.value;
    const row = await pg.onboardingAttempt.findUniqueOrThrow({ where: { id: data.attemptId } });
    expect(JSON.stringify(row)).not.toContain(cookie.split(".")[1]);
    const before = await pg.onboardingAttempt.count();
    const retries = await Promise.all(Array.from({ length: 8 }, () => POST(req(cookie, { "x-onboarding-attempt-id": row.id }))));
    expect(retries.map(result => result.status)).toEqual(Array(8).fill(200));
    expect(await pg.onboardingAttempt.count()).toBe(before);
    expect(await readOnboardingAttemptAuthority(req(cookie))).toMatchObject({ attemptId: row.id });
    expect(await pg.chapter.count()).toBe(0); expect(await pg.user.count()).toBe(0);
  });
  it("denies expired and revoked persisted authority and retains rows through browser restart", async () => {
    const expired = createOnboardingAttemptCapability(new Date(Date.now() - 25 * 3600000));
    const revoked = createOnboardingAttemptCapability(); revoked.record.revokedAt = new Date();
    for (const [issued, code] of [[expired, "ATTEMPT_EXPIRED"], [revoked, "ATTEMPT_REVOKED"]] as const) {
      await pg.onboardingAttempt.create({ data: issued.record });
      const cookie = `${issued.record.id}.${issued.secret}`;
      const response = await POST(req(cookie)); expect(response.status).toBe(401); expect((await response.json()).code).toBe(code);
      expect((await DELETE(req(cookie, {}, "DELETE"))).status).toBe(200);
      expect(await pg.onboardingAttempt.findUnique({ where: { id: issued.record.id } })).toEqual(issued.record);
      await expect(pg.onboardingAttempt.delete({ where: { id: issued.record.id } })).rejects.toThrow();
    }
  });
});
