// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { prisma, authorizeChapterAction } = vi.hoisted(() => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    bniFetchJob: { findFirst: vi.fn(), create: vi.fn() },
  },
  authorizeChapterAction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction }));
vi.mock("@/lib/bni-fetch-job-cleanup", () => ({
  BNI_FETCH_STALE_MS: 60_000,
  failStaleChapterFetchJobs: vi.fn(),
}));

import { auth } from "@/lib/auth";
import { POST } from "../route";

describe("POST /api/chapters/:chapterId/bni-fetch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "stale-session-admin" } } as never);
  });

  test("checks the typed chapter.manage capability before looking up or queuing work", async () => {
    authorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await POST(
      new NextRequest("http://localhost/api/chapters/chapter-1/bni-fetch", {
        method: "POST",
        body: JSON.stringify({ reportTypes: ["PALMS"] }),
      }),
      { params: Promise.resolve({ chapterId: "chapter-1" }) },
    );

    expect(response.status).toBe(403);
    expect(authorizeChapterAction).toHaveBeenCalledWith(expect.anything(), "chapter-1", "chapter.manage");
    expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });
});
