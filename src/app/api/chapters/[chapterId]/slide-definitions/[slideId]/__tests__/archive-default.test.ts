import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";

vi.mock("@/lib/prisma", () => {
  const tx = {
    slideDefinition: {
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    $queryRaw: vi.fn(),
  };
  return { prisma: { ...tx, $transaction: vi.fn(async action => action(tx)) } };
});

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async (session, chapterId, capability) => ({
    ok: true,
    actor: { userId: session.user.id, chapterId, capabilities: [capability] },
  })),
}));
vi.mock("@/lib/auth/get-session-user", () => ({
  getSessionUser: vi.fn().mockResolvedValue({ id: "user-1" }),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { DELETE } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SLIDE_ID = "11111111-1111-4111-8111-111111111111";

function adminSession(): Session {
  return {
    user: {
      id: "user-1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
      email: "test@test.com",
      planKeys: ["ppt"],
    },
    expires: "2099-01-01",
  } as unknown as Session;
}

describe("DELETE default slide archives instead of hard-delete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue(adminSession() as never);
  });

  it("sets isArchived on catalog slides and does not delete the row", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(null).mockResolvedValueOnce({
      id: SLIDE_ID,
      chapterId: CHAPTER_ID,
      slideKey: "slide_01_welcome",
      isCustom: false,
      isEnabled: true,
      config: {},
    } as never);
    vi.mocked(prisma.slideDefinition.update).mockResolvedValue({
      id: SLIDE_ID,
      isArchived: true,
      isEnabled: false,
    } as never);

    const res = await DELETE(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/slide-definitions/${SLIDE_ID}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SLIDE_ID }) },
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.archived).toBe(true);
    expect(prisma.slideDefinition.updateMany).toHaveBeenCalledWith({
      where: { id: { in: [SLIDE_ID] }, chapterId: CHAPTER_ID, isArchived: false },
      data: expect.objectContaining({ isArchived: true, archiveBatchId: expect.any(String), archivedAt: expect.any(Date) }),
    });
  });
});
