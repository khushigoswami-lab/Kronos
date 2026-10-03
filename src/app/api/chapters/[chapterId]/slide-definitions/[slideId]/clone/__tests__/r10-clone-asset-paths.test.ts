// R10 / M30 â€” clone route asset-path bug regression test.
//
// Background: uploads write to /uploads/slide-content/<chapterId>/<slide.id>/
// (the [slideId] dynamic param resolves to SlideDefinition.id, the UUID).
// The clone route was previously calling planSlideAssetCopy with the source's
// `slideKey` as the dir segment â€” which never matched stored paths, so
// assetPlan.copies was always [] and the physical copy loop never ran. The
// clone's config retained the source's UUID-keyed paths, sharing files with
// the source. Editing/deleting source assets blanked the clone.
//
// Fix: pass src.id and clone.id (UUIDs) as the dir segments. After the fix,
// (a) the asset planner produces a non-empty copy plan and (b) fs.copyFile is
// called with the source UUID dir â†’ clone UUID dir.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    slideDefinition: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    roleSlideMapping: {
      findMany: vi.fn().mockResolvedValue([]),
      createMany: vi.fn(),
    },
    masterLayout: { findFirst: vi.fn().mockResolvedValue({ id: "layout-1" }) },
  },
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async (session, chapterId, capability) => ({
    ok: true,
    actor: { userId: session.user.id, chapterId, capabilities: [capability] },
  })),
}));

// Mock fs/promises so the route never touches disk. Use vi.hoisted so the
// fn instances are visible both inside the hoisted vi.mock factory and in
// test body for assertions. Both named and default exports populated to
// cover any code path that does `import fs from "node:fs/promises"`.
const fsMocks = vi.hoisted(() => ({
  copyFile: vi.fn().mockResolvedValue(undefined),
  mkdir: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("node:fs/promises", () => ({
  copyFile: fsMocks.copyFile,
  mkdir: fsMocks.mkdir,
  default: { copyFile: fsMocks.copyFile, mkdir: fsMocks.mkdir },
}));

const { copyFile, mkdir } = fsMocks;
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { POST } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SRC_ID = "11111111-1111-4111-8111-111111111111";
const CLONE_ID = "22222222-2222-4222-8222-222222222222";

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

function makePOST(): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${CHAPTER_ID}/slide-definitions/${SRC_ID}/clone`,
    { method: "POST" },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(auth as any).mockResolvedValue(adminSession());
  vi.mocked(prisma.slideDefinition.updateMany).mockResolvedValue({ count: 0 } as never);
  vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([] as never);
});

describe("R10 M30 â€” clone route asset paths use SlideDefinition.id (UUID)", () => {
  it("plans + copies assets keyed by src.id â†’ clone.id, NOT slideKey", async () => {
    // Source has an image stored under its UUID-keyed dir (this matches what
    // the upload route actually writes to disk).
    const srcImage = `/uploads/slide-content/${CHAPTER_ID}/${SRC_ID}/photo.png`;
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue({
      id: SRC_ID,
      chapterId: CHAPTER_ID,
      slideKey: "slide_04_president_announcement_1",
      label: "President Announcement",
      slideType: "STATIC",
      section: "Announcements",
      templateKey: "single_person",
      isEnabled: true,
      isCustom: false,
      displayOrder: 10,
      config: { image: srcImage, title: "Welcome" },
      masterLayoutId: null,
    } as never);

    // After Prisma create, the clone has its own UUID. The route is
    // expected to pass THAT UUID (not slideKey) to planSlideAssetCopy and
    // to use it for the destination directory on disk.
    vi.mocked(prisma.slideDefinition.create).mockResolvedValue({
      id: CLONE_ID,
      chapterId: CHAPTER_ID,
      slideKey: "ignored-route-computes-it",
      displayOrder: 11,
    } as never);

    let updatedConfig: unknown = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.slideDefinition.update as any).mockImplementation(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      async (args: any) => {
        updatedConfig = args?.data?.config;
        return {};
      },
    );

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });
    expect(res.status).toBe(201);

    // copyFile must have been called exactly once with absolute paths whose
    // URL form is the SRC_ID dir â†’ CLONE_ID dir (UUID-keyed both ends).
    expect(copyFile).toHaveBeenCalledTimes(1);
    const [fromAbs, toAbs] = vi.mocked(copyFile).mock.calls[0] as [string, string];
    // fromAbs ends with /<SRC_ID>/photo.png on any OS (forward or back slashes)
    expect(fromAbs.replace(/\\/g, "/")).toContain(
      `uploads/slide-content/${CHAPTER_ID}/${SRC_ID}/photo.png`,
    );
    // toAbs is under the CLONE_ID dir, NOT the source's slideKey nor the
    // computed clone slideKey ("__clone_<ts>").
    expect(toAbs.replace(/\\/g, "/")).toContain(
      `uploads/slide-content/${CHAPTER_ID}/${CLONE_ID}/`,
    );
    expect(toAbs.replace(/\\/g, "/")).not.toContain("__clone_");

    // mkdir must create the CLONE_ID directory.
    const mkdirArg = vi.mocked(mkdir).mock.calls[0]?.[0] as string;
    expect(mkdirArg.replace(/\\/g, "/")).toContain(
      `uploads/slide-content/${CHAPTER_ID}/${CLONE_ID}`,
    );

    // After the copy succeeds, the clone's config must be UPDATED with the
    // rewritten path pointing at the new UUID dir.
    expect(prisma.slideDefinition.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: CLONE_ID } }),
    );
    const cfg = updatedConfig as { image: string; title?: string };
    expect(cfg.image).toMatch(
      new RegExp(
        `^/uploads/slide-content/${CHAPTER_ID}/${CLONE_ID}/[^/]+\\.png$`,
      ),
    );
  });

  it("does NOT call copyFile when source has no asset paths", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue({
      id: SRC_ID,
      chapterId: CHAPTER_ID,
      slideKey: "slide_01_welcome",
      label: "Welcome",
      slideType: "STATIC",
      section: "Opening",
      templateKey: "welcome",
      isEnabled: true,
      isCustom: false,
      displayOrder: 1,
      config: { title: "Welcome" }, // no asset paths
      masterLayoutId: null,
    } as never);
    vi.mocked(prisma.slideDefinition.create).mockResolvedValue({
      id: CLONE_ID,
      chapterId: CHAPTER_ID,
      slideKey: "ignored",
      displayOrder: 2,
    } as never);

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });
    expect(res.status).toBe(201);

    expect(copyFile).not.toHaveBeenCalled();
    // No update is needed when nothing changed in the config.
    expect(prisma.slideDefinition.update).not.toHaveBeenCalled();
  });
});
