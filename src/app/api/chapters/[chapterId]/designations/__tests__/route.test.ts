import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/auth/get-session-user", () => ({
  getSessionUser: vi.fn(),
}));

vi.mock("@/lib/chapter-api-access", () => ({
  userMayAccessChapterRoute: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapterDesignation: { findMany: vi.fn() },
  },
}));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { GET } from "../route";

function buildRequest(): NextRequest {
  return new NextRequest("http://localhost/api/chapters/chapter-1/designations");
}

beforeEach(() => {
  vi.clearAllMocks();
  (userMayAccessChapterRoute as ReturnType<typeof vi.fn>).mockResolvedValue(true);
  (prisma.chapterDesignation.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
});

describe("GET /api/chapters/:chapterId/designations — ppt plan gate", () => {
  it("returns 403 when the chapter's CHAPTER_ADMIN session lacks the ppt plan", async () => {
    (auth as ReturnType<typeof vi.fn>).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-1", planKeys: ["traffic-lights"] },
    });

    const response = await GET(buildRequest(), {
      params: Promise.resolve({ chapterId: "chapter-1" }),
    });

    expect(response.status).toBe(403);
  });

  it("succeeds when the session has the ppt plan", async () => {
    (auth as ReturnType<typeof vi.fn>).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-1", planKeys: ["ppt"] },
    });

    const response = await GET(buildRequest(), {
      params: Promise.resolve({ chapterId: "chapter-1" }),
    });

    expect(response.status).toBe(200);
  });

  it("SUPER_ADMIN succeeds without needing the ppt plan", async () => {
    (auth as ReturnType<typeof vi.fn>).mockResolvedValue({
      user: { role: "SUPER_ADMIN", chapterId: null, planKeys: [] },
    });

    const response = await GET(buildRequest(), {
      params: Promise.resolve({ chapterId: "chapter-1" }),
    });

    expect(response.status).toBe(200);
  });
});
