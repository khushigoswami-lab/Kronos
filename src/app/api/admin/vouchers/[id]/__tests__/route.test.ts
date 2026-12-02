import { afterEach, describe, expect, test, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePlatformAction: vi.fn(),
  findUnique: vi.fn(),
  saveVoucherRule: vi.fn(),
  serializeVoucherRule: vi.fn((row) => ({ ...row, serialized: true })),
  purchaseErrorResponse: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    voucher: {
      findUnique: mocks.findUnique,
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

import { DELETE, GET, PATCH } from "../route";

describe("/api/admin/vouchers/[id]", () => {
  afterEach(() => vi.clearAllMocks());

  test("GET returns 404 when voucher does not exist", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "admin-1" } });
    mocks.authorizePlatformAction.mockResolvedValue({ ok: true, actor: { userId: "admin-1" } });
    mocks.findUnique.mockResolvedValue(null);

    const response = await GET(new NextRequest("http://localhost/api/admin/vouchers/v-missing"), {
      params: Promise.resolve({ id: "v-missing" }),
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Voucher not found" });
  });

  test("GET returns serialized voucher when found", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "admin-1" } });
    mocks.authorizePlatformAction.mockResolvedValue({ ok: true, actor: { userId: "admin-1" } });
    mocks.findUnique.mockResolvedValue({ id: "v-1", code: "BNI10" });

    const response = await GET(new NextRequest("http://localhost/api/admin/vouchers/v-1"), {
      params: Promise.resolve({ id: "v-1" }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      data: { id: "v-1", code: "BNI10", serialized: true },
    });
  });

  test("PATCH updates voucher rule for id", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "admin-1" } });
    mocks.authorizePlatformAction.mockResolvedValue({ ok: true, actor: { userId: "admin-1" } });
    mocks.saveVoucherRule.mockResolvedValue({ id: "v-1", discountPercent: 30 });

    const response = await PATCH(
      new NextRequest("http://localhost/api/admin/vouchers/v-1", {
        method: "PATCH",
        body: JSON.stringify({ discountPercent: 30 }),
        headers: { "content-type": "application/json" },
      }),
      { params: Promise.resolve({ id: "v-1" }) },
    );

    expect(response.status).toBe(200);
    expect(mocks.saveVoucherRule).toHaveBeenCalledWith(
      expect.anything(),
      "v-1",
      { discountPercent: 30 },
      "admin-1",
    );
    expect(await response.json()).toEqual({
      success: true,
      data: { id: "v-1", discountPercent: 30, serialized: true },
    });
  });

  test("DELETE disables voucher via saveVoucherRule without deleting history", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "admin-1" } });
    mocks.authorizePlatformAction.mockResolvedValue({ ok: true, actor: { userId: "admin-1" } });
    mocks.saveVoucherRule.mockResolvedValue({ id: "v-1", isActive: false });

    const response = await DELETE(new NextRequest("http://localhost/api/admin/vouchers/v-1", { method: "DELETE" }), {
      params: Promise.resolve({ id: "v-1" }),
    });

    expect(response.status).toBe(200);
    expect(mocks.saveVoucherRule).toHaveBeenCalledWith(
      expect.anything(),
      "v-1",
      { isActive: false },
      "admin-1",
    );
    expect(await response.json()).toEqual({
      success: true,
      message: "Voucher disabled; purchase history retained",
    });
  });

  test("PATCH returns auth denial without calling saveVoucherRule", async () => {
    mocks.auth.mockResolvedValue(null);
    mocks.authorizePlatformAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });

    const response = await PATCH(
      new NextRequest("http://localhost/api/admin/vouchers/v-1", {
        method: "PATCH",
        body: JSON.stringify({ isActive: false }),
      }),
      { params: Promise.resolve({ id: "v-1" }) },
    );

    expect(response.status).toBe(401);
    expect(mocks.saveVoucherRule).not.toHaveBeenCalled();
  });
});
