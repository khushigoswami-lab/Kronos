// K1.4 supersedes the R11 hard-delete cascade: role mappings and assets
// belong to the recoverable before-image and must survive archive and Undo.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";

vi.mock("@/lib/prisma", () => {
  const tx = {
    slideDefinition: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    roleSlideMapping: {
      deleteMany: vi.fn(),
    },
    $queryRaw: vi.fn(),
  };
  return { prisma: { ...tx, $transaction: vi.fn(async action => action(tx)) } };
});

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async (session, chapterId, capability) => ({
    ok: true,
    actor: { userId: session.user.id, chapterId, capabilities: [capability] },
  })),
}));
vi.mock("@/lib/auth/get-session-user", () => ({
  getSessionUser: vi.fn().mockResolvedValue({ id: "user-1" }),
}));

// Block real fs in case the asset cleanup path runs.
const fsMocks = vi.hoisted(() => ({
  unlink: vi.fn().mockResolvedValue(undefined),
  rmdir: vi.fn().mockResolvedValue(undefined),
  stat: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("node:fs/promises", () => ({
  unlink: fsMocks.unlink,
  rmdir: fsMocks.rmdir,
  stat: fsMocks.stat,
  default: { unlink: fsMocks.unlink, rmdir: fsMocks.rmdir, stat: fsMocks.stat },
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { DELETE } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SLIDE_ID = "11111111-1111-4111-8111-111111111111";
const SLIDE_KEY = "slide_99_custom__clone_123";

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

function makeDELETE(): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${CHAPTER_ID}/slide-definitions/${SLIDE_ID}`,
    { method: "DELETE" },
  );
}

function customSlide(overrides: Record<string, unknown> = {}) {
  return {
    id: SLIDE_ID,
    chapterId: CHAPTER_ID,
    slideKey: SLIDE_KEY,
    label: "My Custom (Copy)",
    slideType: "DESIGNATION",
    section: "Custom",
    templateKey: "single_person",
    isEnabled: true,
    isCustom: true,
    displayOrder: 99,
    config: {},
    masterLayoutId: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(auth as any).mockResolvedValue(adminSession());
  vi.mocked(prisma.slideDefinition.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.slideDefinition.delete).mockResolvedValue({} as never);
  vi.mocked(prisma.roleSlideMapping.deleteMany).mockResolvedValue({ count: 0 } as never);
});

describe("K1.4 preserves mappings during recoverable delete", () => {
  for (const isCustom of [true, false]) {
    it(`archives ${isCustom ? 'custom' : 'catalog'} rows without deleting role mappings or assets`, async () => {
      vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(null).mockResolvedValueOnce(customSlide({ isCustom }) as never);
      const response = await DELETE(makeDELETE(), { params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SLIDE_ID }) });
      expect(response.status).toBe(200);
      expect(prisma.roleSlideMapping.deleteMany).not.toHaveBeenCalled();
      expect(prisma.slideDefinition.delete).not.toHaveBeenCalled();
      expect(fsMocks.unlink).not.toHaveBeenCalled();
      expect(prisma.slideDefinition.updateMany).toHaveBeenCalledWith({
        where: { chapterId: CHAPTER_ID, id: { in: [SLIDE_ID] }, isArchived: false },
        data: { isArchived: true, archiveBatchId: expect.any(String), archivedAt: expect.any(Date), updatedBy: 'user-1' },
      });
    });
  }
});
