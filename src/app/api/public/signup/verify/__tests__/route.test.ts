import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ find: vi.fn(), actor: vi.fn(), inspect: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { pendingCheckout: { findUnique: m.find } } }));
vi.mock("@/lib/billing/purchase-actor", () => ({ purchaseActor: m.actor, purchaseErrorResponse: (e: { status: number; message: string }) => NextResponse.json({ error: e.message }, { status: e.status ?? 500 }) }));
vi.mock("@/lib/billing/zoho-settlement", () => ({ inspectAndSettle: m.inspect }));
import { POST } from "../route";
const req = (body: unknown) => new NextRequest("https://app.test/api/public/signup/verify", { method: "POST", body: JSON.stringify(body) });
describe("payment verification route", () => {
 beforeEach(() => vi.clearAllMocks());
 it("rejects forged zero/bypass before any lookup or settlement", async () => { expect((await POST(req({ reference_id: "r", bypassPayment: true }))).status).toBe(400); expect(m.find).not.toHaveBeenCalled(); expect(m.inspect).not.toHaveBeenCalled(); });
 it("does not grant a login or fetch provider facts to a return-URL holder", async () => { m.find.mockResolvedValue({ referenceId: "r", chapterId: "c", quote: null }); m.actor.mockRejectedValue({ status: 401, message: "Missing identity" }); expect((await POST(req({ reference_id: "r" }))).status).toBe(401); expect(m.inspect).not.toHaveBeenCalled(); });
 it("reports pending without claiming success", async () => { m.find.mockResolvedValue({ referenceId: "r", chapterId: "c", quote: null }); m.actor.mockResolvedValue({ chapterId: "c" }); m.inspect.mockResolvedValue({ state: "PENDING" }); const r=await POST(req({ reference_id: "r" })); expect((await r.json()).success).toBe(false); });
});
