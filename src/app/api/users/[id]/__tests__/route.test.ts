import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockAuthorizePlatformAction, mockPrisma, mockHashPassword, mockGenerateRandomPassword } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorizePlatformAction: vi.fn(),
  mockPrisma: { user: { findUnique: vi.fn(), update: vi.fn() } },
  mockHashPassword: vi.fn(),
  mockGenerateRandomPassword: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizePlatformAction: mockAuthorizePlatformAction }));
vi.mock("@/lib/auth-utils", () => ({ hashPassword: mockHashPassword, generateRandomPassword: mockGenerateRandomPassword }));

import { DELETE, GET, PUT } from "../route";

const oldSaSession = { user: { id: "sa-1", role: "SUPER_ADMIN" } };
const allowed = { ok: true, actor: { userId: "sa-1" } };
const params = { params: Promise.resolve({ id: "user-2" }) };

describe("/api/users/[id] platform authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(oldSaSession);
    mockAuthorizePlatformAction.mockResolvedValue(allowed);
    mockPrisma.user.findUnique.mockResolvedValue({ id: "user-2", email: "inactive@example.test", status: "INACTIVE" });
    mockPrisma.user.update.mockResolvedValue({ id: "user-2", email: "inactive@example.test", status: "INACTIVE" });
    mockGenerateRandomPassword.mockReturnValue("temporary-password");
    mockHashPassword.mockResolvedValue("hashed-temporary-password");
  });

  it.each([
    ["GET", () => GET(new NextRequest("http://localhost/api/users/user-2"), params), "users.read"],
    ["PUT", () => PUT(new NextRequest("http://localhost/api/users/user-2", { method: "PUT", body: JSON.stringify({ firstName: "Updated" }) }), params), "users.manage"],
    ["DELETE", () => DELETE(new NextRequest("http://localhost/api/users/user-2", { method: "DELETE" }), params), "users.manage"],
  ])("returns a live guard denial before %s reads or mutates the target user", async (_verb, invoke, capability) => {
    mockAuthorizePlatformAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await invoke();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(oldSaSession, capability);
    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it("resets an inactive administrator password without reactivating the account", async () => {
    const response = await PUT(new NextRequest("http://localhost/api/users/user-2", {
      method: "PUT",
      body: JSON.stringify({ resetPassword: true }),
    }), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { id: "user-2", status: "INACTIVE" }, newPassword: "temporary-password" });
    expect(mockPrisma.user.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({ status: "ACTIVE" }),
    }));
  });
});
