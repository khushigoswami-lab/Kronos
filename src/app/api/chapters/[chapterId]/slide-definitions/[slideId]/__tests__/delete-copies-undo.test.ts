import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";

vi.mock("@/lib/prisma", () => {
  const tx = {
    slideDefinition: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    $queryRaw: vi.fn(),
  };
  return { prisma: { ...tx, $transaction: vi.fn(async (action) => action(tx)) } };
});

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async (session, chapterId, capability) => ({
    ok: true,
    actor: { userId: session.user.id, chapterId, capabilities: [capability] },
  })),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { DELETE } from "../route";
import { POST as restorePOST } from "../../restore/route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ROOT_ID = "11111111-1111-4111-8111-111111111111";
const COPY_1_ID = "22222222-2222-4222-8222-222222222222";
const COPY_2_ID = "33333333-3333-4333-8333-333333333333";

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

describe("K1.4: Slide copies delete all with Undo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue(adminSession() as never);
  });

  it("SC4: single delete without deleteAllCopies still returns 409 HAS_COPIES when copies exist", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValueOnce({
      id: ROOT_ID,
      chapterId: CHAPTER_ID,
      slideKey: "custom_original",
      label: "Custom Original",
      isCustom: true,
      isEnabled: true,
      config: {},
    } as never);
    // guardCopyDependencies checks cross-chapter then local copies:
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValueOnce(null as never);
    vi.mocked(prisma.slideDefinition.findMany).mockResolvedValueOnce([
      { id: COPY_1_ID, label: "Copy 1", section: "Weekly", displayOrder: 5 },
      { id: COPY_2_ID, label: "Copy 2", section: "Weekly", displayOrder: 9 },
    ] as never);

    const res = await DELETE(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/slide-definitions/${ROOT_ID}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: ROOT_ID }) },
    );

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe("HAS_COPIES");
    expect(body.copies).toHaveLength(2);
    expect(prisma.slideDefinition.updateMany).not.toHaveBeenCalled();
  });

  it("SC1 & SC3: deleteAllCopies=true archives original and all copies without hard-deleting", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValueOnce({
      id: ROOT_ID,
      chapterId: CHAPTER_ID,
      slideKey: "custom_original",
      label: "Custom Original",
      isCustom: true,
      isEnabled: true,
      config: {},
    } as never);
    // check cross-chapter corruption:
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValueOnce(null as never);
    // find local copies to archive:
    vi.mocked(prisma.slideDefinition.findMany).mockResolvedValueOnce([
      { id: COPY_1_ID, label: "Copy 1" },
      { id: COPY_2_ID, label: "Copy 2" },
    ] as never);
    vi.mocked(prisma.slideDefinition.updateMany).mockResolvedValueOnce({ count: 3 } as never);

    const res = await DELETE(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/slide-definitions/${ROOT_ID}?deleteAllCopies=true`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: ROOT_ID }) },
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.archived).toBe(true);
    expect(body.deletedSlideIds).toEqual([ROOT_ID, COPY_1_ID, COPY_2_ID]);

    expect(prisma.slideDefinition.updateMany).toHaveBeenCalledWith({
      where: { chapterId: CHAPTER_ID, id: { in: [ROOT_ID, COPY_1_ID, COPY_2_ID] }, isArchived: false },
      data: {
        isArchived: true,
        archiveBatchId: expect.any(String),
        archivedAt: expect.any(Date),
        updatedBy: "user-1",
      },
    });
  });

  it("SC2: POST /restore restores all archived slides with their original settings", async () => {
    vi.mocked(prisma.slideDefinition.findMany).mockResolvedValue([
      { id: ROOT_ID, chapterId: CHAPTER_ID, slideKey: 'custom_original', displayOrder: 4, isArchived: true, label: "Custom Original" },
      { id: COPY_1_ID, chapterId: CHAPTER_ID, slideKey: 'copy_1', copyOfSlideId: ROOT_ID, displayOrder: 5, isArchived: true, label: "Copy 1" },
      { id: COPY_2_ID, chapterId: CHAPTER_ID, slideKey: 'copy_2', copyOfSlideId: ROOT_ID, displayOrder: 9, isArchived: true, label: "Copy 2" },
    ] as never);
    vi.mocked(prisma.slideDefinition.updateMany).mockResolvedValueOnce({ count: 3 } as never);

    const res = await restorePOST(
      new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/slide-definitions/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slideIds: [ROOT_ID, COPY_1_ID, COPY_2_ID] }),
      }),
      { params: Promise.resolve({ chapterId: CHAPTER_ID }) },
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.restoredSlideIds).toEqual([ROOT_ID, COPY_1_ID, COPY_2_ID]);
    expect(body.count).toBe(3);

    expect(prisma.slideDefinition.updateMany).toHaveBeenCalledWith({
      where: { chapterId: CHAPTER_ID, id: { in: [ROOT_ID, COPY_1_ID, COPY_2_ID] }, isArchived: true },
      data: {
        isArchived: false,
        archiveBatchId: null,
        archivedAt: null,
        updatedBy: "user-1",
      },
    });
  });
});
