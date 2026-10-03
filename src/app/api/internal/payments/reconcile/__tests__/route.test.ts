import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
const fetchOrders = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { pendingCheckout: { findMany: fetchOrders } } }));
vi.mock("@/lib/billing/zoho-settlement", () => ({ inspectAndSettle: vi.fn() }));
import { POST } from "../route";
describe("reconciliation authentication", () => {
 it("rejects missing or wrong secrets before reading orders", async () => { vi.stubEnv("PAYMENTS_RECONCILE_SECRET", "fixture-secret"); for(const authorization of ["", "Bearer wrong"]) { const response=await POST(new NextRequest("https://app.test/api/internal/payments/reconcile", {method:"POST",headers:{authorization}})); expect(response.status).toBe(401); } expect(fetchOrders).not.toHaveBeenCalled(); });
});
