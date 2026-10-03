// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockAuth, mockAuthorizeChapterAction, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorizeChapterAction: vi.fn(),
  mockPrisma: {
    bniFetchHistory: { count: vi.fn(), findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
    importBatch: { count: vi.fn(), findMany: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorizeChapterAction,
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/import/processor", () => ({
  processImport: vi.fn(),
  processPdfImport: vi.fn(),
}));

import { GET as fetchHistory } from "@/app/api/chapters/[chapterId]/bni-fetch/history/route";
import { GET as importHistory } from "@/app/api/chapters/[chapterId]/import/history/route";
import { POST as importPost } from "@/app/api/chapters/[chapterId]/import/route";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CHAPTER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const params = (chapterId: string) => ({ params: Promise.resolve({ chapterId }) });
const denied = () => ({
  ok: false as const,
  response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
});
const permitted = () => ({
  ok: true as const,
  actor: { userId: "current-admin", chapterId: CHAPTER_A, memberId: null, capabilities: [], permissionRevision: "fixture" },
});

function importRequest() {
  const body = new FormData();
  body.append("reportMonth", "2026-10");
  body.append("weeksInPeriod", "4");
  return new NextRequest(`http://localhost/api/chapters/${CHAPTER_A}/import`, { method: "POST", body });
}

describe("history and import route action boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "lt-from-a", role: "LT_MEMBER", chapterId: CHAPTER_A } });
    mockAuthorizeChapterAction.mockResolvedValue(denied());
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_B });
    mockPrisma.bniFetchHistory.count.mockResolvedValue(0);
    mockPrisma.bniFetchHistory.findMany.mockResolvedValue([]);
    mockPrisma.importBatch.count.mockResolvedValue(0);
    mockPrisma.importBatch.findMany.mockResolvedValue([]);
  });

  it("denies foreign BNI fetch history with credentials.read before fetch-history queries", async () => {
    const response = await fetchHistory(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_B}/bni-fetch/history?limit=wat`),
      params(CHAPTER_B),
    );

    expect(response.status).toBe(403);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(
      expect.anything(), CHAPTER_B, "credentials.read",
    );
    expect(mockPrisma.bniFetchHistory.count).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchHistory.findMany).not.toHaveBeenCalled();
  });

  it("denies foreign import history with member.read before chapter and import-batch queries", async () => {
    const response = await importHistory(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_B}/import/history?page=nan`),
      params(CHAPTER_B),
    );

    expect(response.status).toBe(403);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(
      expect.anything(), CHAPTER_B, "member.read",
    );
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.importBatch.count).not.toHaveBeenCalled();
    expect(mockPrisma.importBatch.findMany).not.toHaveBeenCalled();
  });

  it("denies a read-only LT before parsing an import body or looking up a chapter", async () => {
    const response = await importPost(importRequest(), params(CHAPTER_A));

    expect(response.status).toBe(403);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(
      expect.anything(), CHAPTER_A, "chapter.manage",
    );
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("keeps each authorized path on its reviewed action without changing downstream validation", async () => {
    mockAuth.mockResolvedValue({ user: { id: "current-admin", role: "CHAPTER_ADMIN", chapterId: CHAPTER_A } });
    mockAuthorizeChapterAction.mockResolvedValue(permitted());
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_A });

    expect((await fetchHistory(new NextRequest(`http://localhost/api/chapters/${CHAPTER_A}/bni-fetch/history`), params(CHAPTER_A))).status).toBe(200);
    expect((await importHistory(new NextRequest(`http://localhost/api/chapters/${CHAPTER_A}/import/history`), params(CHAPTER_A))).status).toBe(200);
    expect((await importPost(importRequest(), params(CHAPTER_A))).status).toBe(400);
    expect(mockAuthorizeChapterAction).toHaveBeenNthCalledWith(1, expect.anything(), CHAPTER_A, "credentials.read");
    expect(mockAuthorizeChapterAction).toHaveBeenNthCalledWith(2, expect.anything(), CHAPTER_A, "member.read");
    expect(mockAuthorizeChapterAction).toHaveBeenNthCalledWith(3, expect.anything(), CHAPTER_A, "chapter.manage");
  });
});
