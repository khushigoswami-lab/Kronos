import { afterEach, describe, expect, test, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePlatformAction: vi.fn(),
  findMany: vi.fn(),
  saveVoucherRule: vi.fn(),
  serializeVoucherRule: vi.fn((row) => ({ ...row, serialized: true })),
  purchaseErrorResponse: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    voucher: {
      findMany: mocks.findMany,
    },
  },
}));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizePlatformAction: mocks.authorizePlatformAction,
}));
vi.mock("@/lib/billing/voucher-rule-snapshot", () => ({
  saveVoucherRule: mocks.saveVoucherRule,
  serializeVoucherRule: mocks.serializeVoucherRule,
}));
vi.mock("@/lib/billing/purchase-actor", () => ({
  purchaseErrorResponse: mocks.purchaseErrorResponse,
}));

import { GET, POST } from "../route";

describe("/api/admin/vouchers", () => {
  afterEach(() => vi.clearAllMocks());

  test("GET returns authorization response when caller is unauthorized", async () => {
    mocks.auth.mockResolvedValue(null);
    mocks.authorizePlatformAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(new NextRequest("http://localhost/api/admin/vouchers"));

    expect(response.status).toBe(403);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  test("GET filters by search and active status and serializes rows", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "admin-1" } });
    mocks.authorizePlatformAction.mockResolvedValue({
      ok: true,
      actor: { userId: "admin-1" },
    });
    const rows = [{ id: "v-1", code: "BNI50", isActive: true }];
    mocks.findMany.mockResolvedValue(rows);

    const response = await GET(
      new NextRequest("http://localhost/api/admin/vouchers?search=BNI&status=active"),
    );

    expect(response.status).toBe(200);
    expect(mocks.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { code: { contains: "BNI", mode: "insensitive" } },
          { description: { contains: "BNI", mode: "insensitive" } },
        ],
        isActive: true,
      },
      orderBy: { createdAt: "desc" },
    });
    expect(await response.json()).toEqual({
      success: true,
      data: [{ id: "v-1", code: "BNI50", isActive: true, serialized: true }],
    });
  });

  test("GET supports inactive status filter without search", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "admin-1" } });
    mocks.authorizePlatformAction.mockResolvedValue({
      ok: true,
      actor: { userId: "admin-1" },
    });
    mocks.findMany.mockResolvedValue([]);

    const response = await GET(
      new NextRequest("http://localhost/api/admin/vouchers?status=inactive"),
    );

    expect(response.status).toBe(200);
    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { isActive: false },
      orderBy: { createdAt: "desc" },
    });
  });

  test("POST creates a voucher rule and returns 201", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "admin-1" } });
    mocks.authorizePlatformAction.mockResolvedValue({
      ok: true,
      actor: { userId: "admin-1" },
    });
    const saved = { id: "v-2", code: "SAVE20" };
    mocks.saveVoucherRule.mockResolvedValue(saved);

    const response = await POST(
      new NextRequest("http://localhost/api/admin/vouchers", {
        method: "POST",
        body: JSON.stringify({ code: "SAVE20", discountPercent: 20 }),
        headers: { "content-type": "application/json" },
      }),
    );

    expect(response.status).toBe(201);
    expect(mocks.saveVoucherRule).toHaveBeenCalledWith(
      expect.anything(),
      null,
      { code: "SAVE20", discountPercent: 20 },
      "admin-1",
    );
    expect(await response.json()).toEqual({
      success: true,
      data: { id: "v-2", code: "SAVE20", serialized: true },
    });
  });

  test("POST delegates saveVoucherRule errors to purchaseErrorResponse", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "admin-1" } });
    mocks.authorizePlatformAction.mockResolvedValue({
      ok: true,
      actor: { userId: "admin-1" },
    });
    mocks.saveVoucherRule.mockRejectedValue({ status: 409, message: "Duplicate voucher code" });
    mocks.purchaseErrorResponse.mockImplementation((error) =>
      NextResponse.json({ error: error.message }, { status: error.status }),
    );

    const response = await POST(
      new NextRequest("http://localhost/api/admin/vouchers", {
        method: "POST",
        body: JSON.stringify({ code: "DUP" }),
        headers: { "content-type": "application/json" },
      }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Duplicate voucher code" });
  });
});
