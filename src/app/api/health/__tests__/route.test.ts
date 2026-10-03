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

  it("returns provider diagnostic state without provider error text for an authorized operator", async () => {
    mockAuth.mockResolvedValue({ user: { id: "super-admin", role: "SUPER_ADMIN" } });
    mockAuthorize.mockResolvedValue({ ok: true, actor: { userId: "super-admin" } });
    mockPrisma.$queryRaw.mockResolvedValue([]);
    mockPrisma.member.count.mockResolvedValue(12);
    mockPrisma.bniFetchJob.findMany.mockResolvedValue([
      { id: "job-a", status: "FAILED", lastError: "upstream provider account blocked" },
    ]);
    mockPrisma.bniFetchHistory.findMany.mockResolvedValue([
      { reportType: "members", success: false, errorMessage: "provider rejected cookie" },
    ]);
    mockPrisma.chapter.findMany.mockResolvedValue([
      {
        id: "chapter-a",
        name: "Chapter A",
        slug: "chapter-a",
        bniCredential: {
          isValidated: false,
          validationStatus: "FAILED",
          validationError: "credential response body",
        },
      },
    ]);

    const response = await GET(new Request("http://localhost/api/health?detail=true"));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(JSON.stringify(payload)).not.toContain("upstream provider account blocked");
    expect(JSON.stringify(payload)).not.toContain("provider rejected cookie");
    expect(JSON.stringify(payload)).not.toContain("credential response body");
    expect(payload.activeJobs[0]).toMatchObject({ hasLastError: true });
    expect(payload.recentHistory[0]).toMatchObject({ hasError: true });
    expect(payload.chapters[0].bniCredential).toMatchObject({ hasValidationError: true });
  });
});
