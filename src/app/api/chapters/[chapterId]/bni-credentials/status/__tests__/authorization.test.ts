import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockAuth, mockAuthorize, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorize: vi.fn(),
  mockPrisma: {
    bniCredential: { findUnique: vi.fn() },
    bniFetchSchedule: { upsert: vi.fn() },
    bniFetchJob: { findFirst: vi.fn(), deleteMany: vi.fn(), create: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));
vi.mock("@/lib/bni-fetch-job-cleanup", () => ({
  activeFetchJobWhere: vi.fn(),
  failStaleChapterFetchJobs: vi.fn(),
  BNI_FETCH_STALE_MS: 60_000,
}));

import { GET } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("GET /api/chapters/:chapterId/bni-credentials/status", () => {
  it("denies a revoked actor before reading credentials or scheduling work", async () => {
    mockAuth.mockResolvedValue({ user: { id: "old-session", role: "CHAPTER_ADMIN" } });
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: Response.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/bni-credentials/status`),
      { params: Promise.resolve({ chapterId: CHAPTER_ID }) },
    );

    expect(response.status).toBe(403);
    expect(mockPrisma.bniCredential.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.bniFetchJob.create).not.toHaveBeenCalled();
  });
});
