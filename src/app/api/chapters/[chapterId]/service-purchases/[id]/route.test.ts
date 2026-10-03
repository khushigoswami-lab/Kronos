import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ actor: vi.fn(), lock: vi.fn(), update: vi.fn(), audit: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: m.transaction } }));
vi.mock("@/lib/billing/purchase-actor", () => ({ billingActor: m.actor, purchaseErrorResponse: (e: { status?: number; message: string }) => NextResponse.json({ error: e.message }, { status: e.status ?? 503 }) }));
import { PATCH } from "./route";
const request = (body = { status: "FULFILLED", note: "Delivery confirmed" }) => new NextRequest("https://app.test/api/chapters/ch/service-purchases/service", { method: "PATCH", body: JSON.stringify(body) });
const context = { params: Promise.resolve({ chapterId: "ch", id: "service" }) };
describe("service fulfillment boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks(); m.actor.mockResolvedValue({ actorUserId: "admin" }); m.lock.mockResolvedValue([{ id: "service" }]);
    m.update.mockResolvedValue({ id: "service", fulfillmentStatus: "FULFILLED", fulfilledAt: new Date() }); m.audit.mockResolvedValue({});
    m.transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn({ $queryRaw: m.lock, chapterServicePurchase: { update: m.update }, chapterServiceFulfillmentAudit: { create: m.audit } }));
  });
  it("denies unauthorized actors before accessing service records", async () => { m.actor.mockRejectedValue({ status: 403, message: "Denied" }); expect((await PATCH(request(), context)).status).toBe(403); expect(m.transaction).not.toHaveBeenCalled(); });
  it("requires nested chapter ownership before a status change", async () => { m.lock.mockResolvedValue([]); expect((await PATCH(request(), context)).status).toBe(404); expect(m.update).not.toHaveBeenCalled(); expect(m.audit).not.toHaveBeenCalled(); });
  it("records delivery and evidence in the same transaction without changing paid facts", async () => {
    expect((await PATCH(request(), context)).status).toBe(200);
    expect(m.update).toHaveBeenCalledWith({ where: { id: "service" }, data: { fulfillmentStatus: "FULFILLED", fulfilledAt: expect.any(Date) } });
    expect(m.audit).toHaveBeenCalledWith({ data: { servicePurchaseId: "service", actorUserId: "admin", status: "FULFILLED", note: "Delivery confirmed" } });
    expect(m.transaction).toHaveBeenCalledTimes(1);
  });
  it("rejects absent delivery evidence", async () => { expect((await PATCH(request({ status: "FULFILLED", note: " " }), context)).status).toBe(400); expect(m.transaction).not.toHaveBeenCalled(); });
});
