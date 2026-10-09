// R11 / M33 — SlideDefinition DELETE cascades to RoleSlideMapping rows.
//
// Pre-R11 the DELETE handler just deleted the SlideDefinition row. Because
// RoleSlideMapping.slideId stores slideKey strings (not Prisma FKs — see
// schema.prisma + generators/designation.ts), the mappings are NOT cascaded
// by the database. Result: every clone-then-delete leaves orphan mappings
// that pollute /numbering and /slide-health queries.
//
// R11 contract: inside the same Prisma transaction, deleteMany the
// RoleSlideMapping rows BEFORE deleting the SlideDefinition.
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

describe("R11 M33 — DELETE cascades RoleSlideMapping rows", () => {
  it("deletes RoleSlideMapping rows for the slide's slideKey BEFORE deleting the SlideDefinition", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(null).mockResolvedValueOnce(
      customSlide() as never,
    );
    vi.mocked(prisma.roleSlideMapping.deleteMany).mockResolvedValue({
      count: 2,
    } as never);

    // Track call order so we can assert mappings → slide.
    const callOrder: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.roleSlideMapping.deleteMany as any).mockImplementationOnce(
      async () => {
        callOrder.push("roleSlideMapping.deleteMany");
        return { count: 2 };
      },
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.slideDefinition.delete as any).mockImplementationOnce(
      async () => {
        callOrder.push("slideDefinition.delete");
        return {};
      },
    );

    const res = await DELETE(makeDELETE(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SLIDE_ID }),
    });
    expect(res.status).toBe(200);

    expect(prisma.roleSlideMapping.deleteMany).toHaveBeenCalledWith({
      where: { chapterId: CHAPTER_ID, slideId: SLIDE_KEY },
    });
    expect(prisma.slideDefinition.delete).toHaveBeenCalledWith({
      where: { id: SLIDE_ID, chapterId: CHAPTER_ID },
    });

    // The mappings MUST be deleted before the SlideDefinition row, so a
    // mid-transaction failure can never orphan the mappings.
    expect(callOrder).toEqual([
      "roleSlideMapping.deleteMany",
      "slideDefinition.delete",
    ]);
  });

  it("still deletes the SlideDefinition when there are zero mappings to cascade", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(null).mockResolvedValueOnce(
      customSlide() as never,
    );
    vi.mocked(prisma.roleSlideMapping.deleteMany).mockResolvedValue({
      count: 0,
    } as never);

    const res = await DELETE(makeDELETE(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SLIDE_ID }),
    });
    expect(res.status).toBe(200);
    expect(prisma.roleSlideMapping.deleteMany).toHaveBeenCalledTimes(1);
    expect(prisma.slideDefinition.delete).toHaveBeenCalledTimes(1);
  });

  it("archives catalog slides instead of cascading a hard delete", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(null).mockResolvedValueOnce(
      customSlide({ isCustom: false }) as never,
    );
    vi.mocked(prisma.slideDefinition.update).mockResolvedValue({
      id: SLIDE_ID,
      isArchived: true,
    } as never);

    const res = await DELETE(makeDELETE(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SLIDE_ID }),
    });
    expect(res.status).toBe(200);
    expect(prisma.roleSlideMapping.deleteMany).not.toHaveBeenCalled();
    expect(prisma.slideDefinition.delete).not.toHaveBeenCalled();
    expect(prisma.slideDefinition.update).toHaveBeenCalled();
  });
});
