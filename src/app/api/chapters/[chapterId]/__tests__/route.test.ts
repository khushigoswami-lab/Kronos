import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { chapter: { findUnique: vi.fn() }, $transaction: vi.fn() },
}));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(),
}));
vi.mock("@/lib/chapter-api-access", () => ({
  assertChapterRouteAccess: vi.fn(),
  resolveChapterFromRouteParam: vi.fn(),
}));
vi.mock("@/lib/chapter-access", () => ({ archivedSlugForSoftDelete: vi.fn() }));
vi.mock("@/lib/scoring/calculator", () => ({ recalculateAllScores: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendChapterSettingsChangeEmail: vi.fn() }));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { DELETE, PUT } from "../route";

const chapterId = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ chapterId }) };

function denied() {
  return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
}

describe("chapter mutation live authorization", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "stale-admin", role: "SUPER_ADMIN" } } as never);
    vi.mocked(authorizeChapterAction).mockResolvedValue(denied() as never);
  });

  it("denies a stale super-admin PUT before parsing its body or reading the chapter", async () => {
    const request = new NextRequest(`http://localhost/api/chapters/${chapterId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Denied" }),
    });
    const readBody = vi.spyOn(request, "json");

    const response = await PUT(request, params);

    expect(response.status).toBe(403);
    expect(authorizeChapterAction).toHaveBeenCalledWith(expect.anything(), chapterId, "chapter.manage");
    expect(readBody).not.toHaveBeenCalled();
    expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("denies a stale super-admin DELETE before reading or changing chapter history", async () => {
    const request = new NextRequest(`http://localhost/api/chapters/${chapterId}`, { method: "DELETE" });

    const response = await DELETE(request, params);

    expect(response.status).toBe(403);
    expect(authorizeChapterAction).toHaveBeenCalledWith(expect.anything(), chapterId, "chapter.manage");
    expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
