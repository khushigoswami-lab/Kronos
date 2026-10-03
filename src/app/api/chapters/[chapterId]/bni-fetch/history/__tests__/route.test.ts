import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth, mockAuthorizeChapterAction, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorizeChapterAction: vi.fn(),
  mockPrisma: {
    bniFetchHistory: { count: vi.fn(), findMany: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorizeChapterAction,
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "../route";

const CHAPTER_ID = "chapter-1";
const params = { params: Promise.resolve({ chapterId: CHAPTER_ID }) };

describe("GET /api/chapters/:chapterId/bni-fetch/history", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "sa-1", role: "SUPER_ADMIN" } });
    mockAuthorizeChapterAction.mockResolvedValue({
      ok: true,
      actor: { userId: "sa-1" },
    });
    mockPrisma.bniFetchHistory.count.mockResolvedValue(1);
  });

  it("preserves failed history state without returning a stored provider marker", async () => {
    const marker = "secret-provider-token-should-never-reach-browser";
    mockPrisma.bniFetchHistory.findMany.mockResolvedValue([
      {
        id: "history-1",
        reportType: "PALMS",
        reportMonth: "2026-10",
        success: false,
        errorMessage: marker,
        fileSize: null,
        startedAt: new Date("2026-10-03T00:00:00.000Z"),
        completedAt: new Date("2026-10-03T00:01:00.000Z"),
        durationMs: 1000,
        importBatchId: null,
        importBatch: null,
      },
    ]);

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/bni-fetch/history`),
      params,
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(JSON.stringify(json)).not.toContain(marker);
    expect(json).toMatchObject({
      history: [{
        id: "history-1",
        success: false,
        error: {
          hasError: true,
          errorCode: "FETCH_FAILED",
          operatorDescription: expect.any(String),
        },
      }],
      pagination: { total: 1, limit: 20, offset: 0, hasMore: false },
    });
    expect(json.history[0]).not.toHaveProperty("errorMessage");
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(
      { user: { id: "sa-1", role: "SUPER_ADMIN" } },
      CHAPTER_ID,
      "credentials.read",
    );
  });
});
