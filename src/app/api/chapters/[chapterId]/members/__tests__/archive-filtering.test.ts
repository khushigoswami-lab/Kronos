import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../route";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn(), count: vi.fn() },
  },
}));

const CHAPTER_ID = "ch-test-123";

function makeRequest(url: string) {
  return new NextRequest(url, { headers: { host: "localhost" } });
}

describe("GET /api/chapters/:chapterId/members — S7.1 archival filtering", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "u1", role: "CHAPTER_ADMIN" } } as any);
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: true,
      actor: { userId: "u1", role: "CHAPTER_ADMIN" } as any,
    });
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: CHAPTER_ID } as any);
    vi.mocked(prisma.member.findMany).mockResolvedValue([]);
    vi.mocked(prisma.member.count).mockResolvedValue(0);
  });

  it("SC1: default query hides inactive and archived members (filters status=ACTIVE, isArchived=false)", async () => {
    const req = makeRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members`);
    await GET(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(prisma.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            { chapterId: CHAPTER_ID },
            { status: "ACTIVE", isArchived: false },
          ]),
        }),
      })
    );
  });

  it("SC1: status=RECENTLY_REMOVED filters for INACTIVE members dropped within 30 days", async () => {
    const req = makeRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members?status=RECENTLY_REMOVED`);
    await GET(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(prisma.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            { chapterId: CHAPTER_ID },
            expect.objectContaining({
              status: "INACTIVE",
              isArchived: false,
              droppedAt: expect.any(Object),
            }),
          ]),
        }),
      })
    );
  });

  it("SC2: status=ARCHIVED filters for archived members (isArchived=true or dropped > 30d without waiting)", async () => {
    const req = makeRequest(`http://localhost/api/chapters/${CHAPTER_ID}/members?status=ARCHIVED`);
    await GET(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(prisma.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            { chapterId: CHAPTER_ID },
            expect.objectContaining({
              OR: expect.arrayContaining([
                { isArchived: true },
                expect.objectContaining({
                  status: "INACTIVE",
                  waitingForBni: false,
                }),
              ]),
            }),
          ]),
        }),
      })
    );
  });
});
