// @vitest-environment node
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createOnboardingAttemptCapability } from "@/lib/billing/onboarding-attempt";
const db = vi.hoisted(() => ({ create: vi.fn(), findUnique: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { onboardingAttempt: db } }));
import { POST, DELETE } from "./route";
import { readOnboardingAttemptAuthority } from "@/lib/billing/onboarding-attempt-session";

const url = "https://app.test/api/public/signup/attempt";
function req(cookie?: string, extra: Record<string, string> = {}, method = "POST", body?: string) {
  return new NextRequest(url, { method, headers: { origin: "https://app.test", ...(cookie ? { cookie: `bni_signup_attempt=${cookie}` } : {}), ...extra }, ...(body ? { body } : {}) });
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
    expect((await POST(req(undefined, { origin: "https://foreign.test" }))).status).toBe(403);
    expect((await POST(req(undefined, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect((await POST(req(undefined, {}, "POST", '{"email":"scope@example.test"}'))).status).toBe(400);
    expect((await POST(req(undefined, {}, "POST", ""))).status).toBe(201);
    expect(db.findUnique).not.toHaveBeenCalled();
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
