import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ find: vi.fn(), actor: vi.fn(), accept: vi.fn(), issue: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { checkoutQuote: { findUnique: m.find } } }));
vi.mock("@/lib/billing/purchase-actor", async () => ({ purchaseActor: m.actor, purchaseErrorResponse: (e: { status: number; message: string }) => NextResponse.json({ error: e.message }, { status: e.status ?? 500 }) }));
vi.mock("@/lib/billing/purchase-service", async original => ({ ...await original<object>(), acceptPurchaseQuote: m.accept }));
vi.mock("@/lib/billing/zoho-settlement", () => ({ configuredProvider: () => ({}), issueProviderSession: m.issue }));
import { POST } from "../route";
const req = (body: unknown) => new NextRequest("https://app.test/api/public/signup/create-order", { method: "POST", body: JSON.stringify(body) });
describe("quote acceptance route", () => {
  beforeEach(() => vi.clearAllMocks());
  it("rejects unbound legacy selection without provider or order writes", async () => { expect((await POST(req({ chapterId: "x", moduleKeys: ["ppt"], bypassPayment: true }))).status).toBe(400); expect(m.accept).not.toHaveBeenCalled(); expect(m.issue).not.toHaveBeenCalled(); });
  it("denies a foreign actor before accepting or creating a session", async () => { m.find.mockResolvedValue({ chapterId: "foreign", totalPaise: BigInt(100) }); m.actor.mockRejectedValue({ status: 403, message: "Denied" }); expect((await POST(req({ quoteId: "q", idempotencyKey: "fixture-key-123456" }))).status).toBe(403); expect(m.accept).not.toHaveBeenCalled(); expect(m.issue).not.toHaveBeenCalled(); });
});
