// @vitest-environment node
import { randomUUID } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { createServer as createHttpServer } from "node:http";
import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createServer, request as httpsRequest, type Server } from "node:https";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { acceptPurchaseQuote, createPurchaseQuote } from "@/lib/billing/purchase-service";

// Only OAuth credential acquisition is replaced. The real Zoho GET client,
// internal handler, quote validation and settlement transaction execute.
vi.mock("@/lib/zoho/token", () => ({ getZohoAccessToken: async () => "synthetic-loopback-oauth" }));
const url = process.env.BNI_RECONCILE_TEST_DATABASE_URL;
if (url && (new URL(url).hostname !== "127.0.0.1" || new URL(url).pathname !== "/bni_reconcile_review" || process.env.DATABASE_URL !== url)) throw new Error("Only the owned loopback reconciliation database may run these tests");
const secret = "synthetic-reconciliation-secret";
const observations: { method: string; path: string }[] = [];
const sessions = new Map<string, Record<string, unknown>>();
const payments = new Map<string, Record<string, unknown>>();
let provider: Server;
let apiBase: string;
let handler: typeof import("./route").POST;
let unavailable = false;
let restoreFetch: (() => void) | undefined;
const request = (authorization = secret, body?: unknown) => new NextRequest("http://localhost/api/internal/payments/reconcile", { method: "POST", headers: { authorization: `Bearer ${authorization}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

async function fixture(withSession = true) {
  const id = randomUUID(); const now = new Date();
  const chapter = await prisma.chapter.create({ data: { name: "Owned reconciliation fixture", slug: `reconcile-${id}`, seatCeiling: 1 } });
  const user = await prisma.user.create({ data: { email: `${id}@fixture.invalid`, passwordHash: "login-blocked-fixture", firstName: "Fixture", lastName: "Only", role: "CHAPTER_ADMIN", chapterId: chapter.id } });
  const catalog = await prisma.module.create({ data: { key: `reconcile-${id}`, name: "Fixture module", pricePerMemberPerTenure: 15000 } });
  const actor = { chapterId: chapter.id, customerEmail: user.email, actorUserId: user.id };
  const quote = await createPurchaseQuote(prisma, actor, { moduleKeys: [catalog.key], purchaseContext: "addon" }, now);
  const order = await acceptPurchaseQuote(prisma, actor, { quoteId: quote.id, idempotencyKey: randomUUID() }, now, { provider: "zoho", environment: "sandbox", accountId: "fixture-merchant", apiBase });
  const sessionId = `fixture-session-${id}`; const paymentId = `fixture-payment-${id}`;
  await prisma.pendingCheckout.update({ where: { referenceId: order.referenceId }, data: { status: withSession ? "pending" : "creating_session", ...(withSession ? { paymentsSessionId: sessionId } : {}) } });
  sessions.set(sessionId, { payments_session_id: sessionId, reference_number: order.referenceId, status: "active", amount: Number(order.totalAmount), currency: "INR", configurations: { hosted_checkout_parameters: { udf2: chapter.id, email: user.email } }, payments: [{ payment_id: paymentId }] });
  payments.set(paymentId, { payment_id: paymentId, payments_session_id: sessionId, status: "succeeded", amount: Number(order.totalAmount), currency: "INR", date: Date.now() });
  return { chapter, order, sessionId, paymentId };
}

describe.skipIf(!url).sequential("scheduled reconciliation with real HTTPS loopback provider reads and PostgreSQL", () => {
  beforeAll(async () => {
    const certificateDir = mkdtempSync(join(process.cwd(), ".tmp-reconcile-tls-"));
    const keyPath = join(certificateDir, "fixture.key"); const certPath = join(certificateDir, "fixture.crt");
    execFileSync(process.platform === "win32" ? "C:/Program Files/Git/usr/bin/openssl.exe" : "openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyPath, "-out", certPath, "-subj", "/CN=127.0.0.1", "-days", "1", "-addext", "subjectAltName=IP:127.0.0.1"], { stdio: "ignore", windowsHide: true });
    const certificate = readFileSync(certPath);
    provider = createServer({ key: readFileSync(keyPath), cert: certificate }, (incoming, response) => {
      const path = new URL(incoming.url!, "https://fixture.invalid").pathname;
      observations.push({ method: incoming.method!, path });
      if (incoming.method !== "GET") { response.writeHead(405); response.end(); return; }
      if (unavailable) { response.writeHead(503); response.end(); return; }
      const id = decodeURIComponent(path.split("/").at(-1)!);
      const data = path.includes("/paymentsessions/") ? { payments_session: sessions.get(id) } : { payment: payments.get(id) };
      response.writeHead(200, { "content-type": "application/json" }); response.end(JSON.stringify(data));
    });
    await new Promise<void>(resolve => provider.listen(0, "127.0.0.1", resolve));
    const address = provider.address(); if (!address || typeof address === "string") throw new Error("No loopback port");
    apiBase = `https://127.0.0.1:${address.port}/api/v1`;
    vi.stubEnv("ZOHO_API_BASE", apiBase); vi.stubEnv("ZOHO_ACCOUNT_ID", "fixture-merchant"); vi.stubEnv("ZOHO_ENVIRONMENT", "sandbox"); vi.stubEnv("PAYMENTS_RECONCILE_SECRET", secret);
    // Trust only this owned fixture certificate, and refuse every external URL.
    // No NODE_TLS_REJECT_UNAUTHORIZED override or production transport change.
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const target = String(input);
      if (!target.startsWith(`${apiBase}/`) || init?.method !== "GET") throw new Error("External or mutating provider request blocked by fixture");
      return new Promise<Response>((resolve, reject) => {
        const outgoing = httpsRequest(target, { method: "GET", ca: certificate, headers: init.headers as Record<string, string>, signal: init.signal ?? undefined }, incoming => {
          const buffers: Buffer[] = []; incoming.on("data", chunk => buffers.push(Buffer.from(chunk)));
          incoming.on("end", () => resolve(new Response(Buffer.concat(buffers), { status: incoming.statusCode ?? 500 })));
        }); outgoing.on("error", reject); outgoing.end();
      });
    });
    restoreFetch = () => fetchSpy.mockRestore();
    handler = (await import("./route")).POST;
  }, 20_000);
  afterAll(async () => { restoreFetch?.(); vi.unstubAllEnvs(); if (provider) await new Promise<void>(resolve => provider.close(() => resolve())); await prisma.$disconnect(); });

  it("rejects a wrong internal secret with no provider request or order mutation", async () => {
    const f = await fixture(); const before = await prisma.pendingCheckout.findUniqueOrThrow({ where: { referenceId: f.order.referenceId } }); const calls = observations.length;
    expect((await handler(request("wrong"))).status).toBe(401); expect(observations.length).toBe(calls);
    expect(await prisma.pendingCheckout.findUniqueOrThrow({ where: { referenceId: f.order.referenceId } })).toEqual(before);
  });
  it("settles a closed-browser synthetic order and concurrent repeated sweeps apply exactly once", async () => {
    const f = await fixture(); await Promise.all([handler(request()), handler(request())]); await handler(request());
    expect(await prisma.pendingCheckout.findUniqueOrThrow({ where: { referenceId: f.order.referenceId } })).toMatchObject({ status: "completed", paymentId: f.paymentId });
    expect(await prisma.chapterModuleSubscription.count({ where: { chapterId: f.chapter.id } })).toBe(1);
    expect(observations.length).toBeGreaterThan(0); expect(observations.every(row => row.method === "GET")).toBe(true);
  });
  it("runs the exact Bash scheduler through local HTTP, the real handler and HTTPS provider reads", async () => {
    const f = await fixture(); let requests = 0;
    const bridge = createHttpServer(async (incoming, response) => {
      requests += 1;
      const result = await handler(new NextRequest("http://localhost/api/internal/payments/reconcile", { method: incoming.method, headers: { authorization: incoming.headers.authorization ?? "" } }));
      response.writeHead(result.status, { "content-type": "application/json" }); response.end(await result.text());
    });
    await new Promise<void>(resolve => bridge.listen(0, "127.0.0.1", resolve));
    try {
      const address = bridge.address(); if (!address || typeof address === "string") throw new Error("No internal loopback port");
      const script = join(process.cwd(), "scripts/billing/reconcile-checkouts.sh").replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, drive: string) => `/${drive.toLowerCase()}`);
      const output = await new Promise<{ code: number | null; text: string }>((resolve, reject) => {
        const child = spawn(process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "/bin/bash", [script], { windowsHide: true, env: { NODE_ENV: "test", PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, PAYMENTS_INTERNAL_ORIGIN: `http://127.0.0.1:${address.port}`, PAYMENTS_RECONCILE_SECRET: secret } });
        let text = ""; child.stdout.on("data", value => text += value); child.stderr.on("data", value => text += value);
        child.on("error", reject); child.on("close", code => resolve({ code, text }));
      });
      expect(output.code).toBe(0); expect(output.text).not.toContain(secret); expect(requests).toBe(1);
      expect((await prisma.pendingCheckout.findUniqueOrThrow({ where: { referenceId: f.order.referenceId } })).status).toBe("completed");
      expect(await prisma.chapterModuleSubscription.count({ where: { chapterId: f.chapter.id } })).toBe(1);
    } finally { await new Promise<void>(resolve => bridge.close(() => resolve())); }
  });
  it("retains unknown creation as actionable SESSION_REVIEW without a second session request", async () => {
    const f = await fixture(false); const calls = observations.length; await handler(request());
    expect(await prisma.pendingCheckout.findUniqueOrThrow({ where: { referenceId: f.order.referenceId } })).toMatchObject({ status: "session_review", paymentsSessionId: null, payload: expect.objectContaining({ providerSessionAttempt: expect.objectContaining({ recovery: "MANUAL_RECONCILIATION_REQUIRED" }) }) });
    const newReads = observations.slice(calls);
    expect(newReads.every(row => row.method === "GET" && !row.path.includes(f.sessionId))).toBe(true);
    expect(await prisma.chapterModuleSubscription.count({ where: { chapterId: f.chapter.id } })).toBe(0);
  });
  it("provider outage and failed attempt retain the order until later authoritative success", async () => {
    const f = await fixture(); unavailable = true; await handler(request()); unavailable = false;
    expect(await prisma.chapterModuleSubscription.count({ where: { chapterId: f.chapter.id } })).toBe(0);
    payments.get(f.paymentId)!.status = "failed"; await handler(request());
    expect((await prisma.pendingCheckout.findUniqueOrThrow({ where: { referenceId: f.order.referenceId } })).status).not.toBe("completed");
    payments.get(f.paymentId)!.status = "succeeded"; await handler(request());
    expect((await prisma.pendingCheckout.findUniqueOrThrow({ where: { referenceId: f.order.referenceId } })).status).toBe("completed");
    expect(await prisma.chapterModuleSubscription.count({ where: { chapterId: f.chapter.id } })).toBe(1);
  });
  it("mismatched collected facts remain sticky across later matching reads and session recovery", async () => {
    const f = await fixture(); const original = payments.get(f.paymentId)!.amount;
    payments.get(f.paymentId)!.amount = Number(original) + 1; await handler(request());
    expect((await prisma.pendingCheckout.findUniqueOrThrow({ where: { referenceId: f.order.referenceId } })).status).toBe("paid_review");
    payments.get(f.paymentId)!.amount = original; await Promise.all([handler(request()), handler(request())]);
    expect((await handler(request(secret, { referenceId: f.order.referenceId, providerSessionId: f.sessionId }))).status).toBe(409);
    expect((await prisma.pendingCheckout.findUniqueOrThrow({ where: { referenceId: f.order.referenceId } })).status).toBe("paid_review");
    expect(await prisma.chapterModuleSubscription.count({ where: { chapterId: f.chapter.id } })).toBe(0);
    expect(observations.every(row => row.method === "GET")).toBe(true);
  });
});
