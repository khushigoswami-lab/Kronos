import { describe, expect, it, vi } from "vitest";

const { mockAuth, mockAuthorize, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    $queryRaw: vi.fn(),
    member: { count: vi.fn() },
    bniFetchJob: { findMany: vi.fn() },
    bniFetchHistory: { findMany: vi.fn() },
    chapter: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizePlatformAction: mockAuthorize,
}));

import { GET } from "../route";

describe("GET /api/health?detail=true", () => {
  it("returns 401 before diagnostic or health database calls for an anonymous request", async () => {
    mockAuth.mockResolvedValue(null);
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: Response.json({ error: "Unauthorized" }, { status: 401 }),
    });

    const response = await GET(new Request("http://localhost/api/health?detail=true"));

    expect(response.status).toBe(401);
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
    expect(mockPrisma.member.count).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchJob.findMany).not.toHaveBeenCalled();
  });
});
