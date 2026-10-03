// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { prisma, authorizeChapterAction } = vi.hoisted(() => ({
  prisma: {
    bniFetchSchedule: { findUnique: vi.fn(), upsert: vi.fn() },
    bniCredential: { findUnique: vi.fn() },
  },
  authorizeChapterAction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction }));

import { auth } from "@/lib/auth";
import { GET, PUT } from "../route";

const params = { params: Promise.resolve({ chapterId: "chapter-1" }) };
const config = {
  isEnabled: true,
  earlyMonthCron: "0 6 1-7 * *",
  midMonthCron: "0 6 8-24 * *",
  lateMonthCron: "0 6,18 25-31 * *",
  autoFetchPalms: true,
  autoFetchSponsor: true,
  autoFetchSlipsAudit: true,
  autoImportReports: true,
  timezone: "Asia/Kolkata",
};

describe("BNI schedule configuration authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "admin-1" } } as never);
    authorizeChapterAction.mockResolvedValue({
      ok: true,
      actor: { userId: "admin-1", role: "CHAPTER_ADMIN", chapterId: "chapter-1" },
    });
  });

  test("guards configuration reads with the typed chapter.manage action before querying", async () => {
    authorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(new NextRequest("http://localhost/api/chapters/chapter-1/bni-schedule"), params);

    expect(response.status).toBe(403);
    expect(authorizeChapterAction).toHaveBeenCalledWith(expect.anything(), "chapter-1", "chapter.manage");
    expect(prisma.bniFetchSchedule.findUnique).not.toHaveBeenCalled();
  });

  test("does not enable a schedule when validated credentials are absent", async () => {
    prisma.bniCredential.findUnique.mockResolvedValue({ id: "credential-1", isValidated: false });

    const response = await PUT(
      new NextRequest("http://localhost/api/chapters/chapter-1/bni-schedule", {
        method: "PUT",
        body: JSON.stringify(config),
      }),
      params,
    );

    expect(response.status).toBe(400);
    expect(prisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
  });
});
