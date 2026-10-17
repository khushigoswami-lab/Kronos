import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockAuth = vi.fn();
const mockAuthorizePlatformAction = vi.fn();
const mockGetAuditLogs = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
}));

vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizePlatformAction: (...args: unknown[]) => mockAuthorizePlatformAction(...args),
}));

vi.mock("@/lib/audit/audit-logger", () => ({
  getAuditLogs: (...args: unknown[]) => mockGetAuditLogs(...args),
}));

import { GET } from "../route";

describe("GET /api/admin/audit-logs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("denies unauthenticated requests with 401", async () => {
    mockAuth.mockResolvedValue(null);
    mockAuthorizePlatformAction.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
    });

    const req = new NextRequest("http://localhost:3000/api/admin/audit-logs");
    const res = await GET(req);

    expect(res.status).toBe(401);
  });

  it("denies non-superadmin requests with 403", async () => {
    mockAuth.mockResolvedValue({ user: { id: "user-1", role: "CHAPTER_ADMIN" } });
    mockAuthorizePlatformAction.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    });

    const req = new NextRequest("http://localhost:3000/api/admin/audit-logs");
    const res = await GET(req);

    expect(res.status).toBe(403);
  });

  it("allows super admin and returns audit log query results", async () => {
    mockAuth.mockResolvedValue({ user: { id: "admin-1", role: "SUPER_ADMIN" } });
    mockAuthorizePlatformAction.mockResolvedValue({
      ok: true,
      actor: { userId: "admin-1", role: "SUPER_ADMIN" },
    });
    mockGetAuditLogs.mockResolvedValue({
      data: [{ id: "log-1", action: "MEMBER_CREATE" }],
      total: 1,
      page: 1,
      limit: 25,
      totalPages: 1,
    });

    const req = new NextRequest(
      "http://localhost:3000/api/admin/audit-logs?entityType=MEMBER&page=1&limit=25"
    );
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toHaveLength(1);
    expect(json.total).toBe(1);
    expect(mockGetAuditLogs).toHaveBeenCalledWith({
      chapterId: undefined,
      entityType: "MEMBER",
      action: undefined,
      actorUserId: undefined,
      page: 1,
      limit: 25,
    });
  });
});
