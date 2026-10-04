// R10 / M30 â€” clone title fallback regression test.
//
// Belt-and-suspenders: when the source slide has no `config.title`, the
// clone's config.title must be filled in from the source's label, with the
// trailing " (Copy)" suffix stripped. The PPT auto-generate route already
// derives a title via deriveCloneTitle(slide.label) elsewhere â€” we mirror
// that contract here at clone time so the persisted config is enough on
// its own (no dependency on the auto-generate path doing the right thing).
//
// Also pins:
//   â€¢ Source's existing config.title is preserved as-is (no rewriting).
//   â€¢ The clone's label still has " (Copy)" appended (UI distinguishes it
//     from the source).
//   â€¢ Source's masterLayoutId is copied to the clone.
//   â€¢ clone.slideKey embeds "__clone_<ts>" suffix (uniqueness).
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

const fsMocks = vi.hoisted(() => ({
  copyFile: vi.fn().mockResolvedValue(undefined),
  mkdir: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("node:fs/promises", () => ({
  copyFile: fsMocks.copyFile,
  mkdir: fsMocks.mkdir,
  default: { copyFile: fsMocks.copyFile, mkdir: fsMocks.mkdir },
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { POST } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SRC_ID = "11111111-1111-4111-8111-111111111111";
const CLONE_ID = "22222222-2222-4222-8222-222222222222";
const MASTER_LAYOUT_ID = "33333333-3333-4333-8333-333333333333";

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

function srcSlide(overrides: Record<string, unknown> = {}) {
  return {
    id: SRC_ID,
    chapterId: CHAPTER_ID,
    slideKey: "slide_04_president_announcement_5",
    label: "President Announcement #5",
    slideType: "STATIC",
    section: "Announcements",
    templateKey: "single_person",
    isEnabled: true,
    isCustom: false,
    displayOrder: 10,
    config: {},
    masterLayoutId: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(auth as any).mockResolvedValue(adminSession());
  vi.mocked(prisma.slideDefinition.updateMany).mockResolvedValue({ count: 0 } as never);
  vi.mocked(prisma.slideDefinition.create).mockResolvedValue({
    id: CLONE_ID,
    chapterId: CHAPTER_ID,
    slideKey: "ignored",
    displayOrder: 11,
  } as never);
  vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue({ id: "layout-1" } as never);
});

describe("R10 M30 â€” clone route title + masterLayoutId fallback", () => {
  it("preserves source config.title when set", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(
      srcSlide({ config: { title: "Test Title" } }) as never,
    );

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });
    expect(res.status).toBe(201);

    const createCall = vi.mocked(prisma.slideDefinition.create).mock.calls[0][0] as {
      data: { config: { title?: string }; label: string; slideKey: string };
    };
    expect(createCall.data.config.title).toBe("Test Title");
    // Label has the " (Copy)" suffix appended (UI marker).
    expect(createCall.data.label).toBe("President Announcement #5 (Copy)");
    // slideKey has the time-suffix that guarantees uniqueness.
    expect(createCall.data.slideKey).toMatch(
      /^slide_04_president_announcement_5__clone_\d+$/,
    );
  });

  it("derives title from label when source has no config.title", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(
      srcSlide({ label: "President Announcement #5", config: {} }) as never,
    );

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });
    expect(res.status).toBe(201);

    const createCall = vi.mocked(prisma.slideDefinition.create).mock.calls[0][0] as {
      data: { config: { title?: string } };
    };
    expect(createCall.data.config.title).toBe("President Announcement #5");
  });

  it("strips a single trailing ' (Copy)' from the source label when deriving title (cloning a clone)", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(
      srcSlide({
        label: "President Announcement #5 (Copy)",
        config: {},
      }) as never,
    );

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });
    expect(res.status).toBe(201);

    const createCall = vi.mocked(prisma.slideDefinition.create).mock.calls[0][0] as {
      data: { config: { title?: string }; label: string };
    };
    // Title is the deriveCloneTitle output: one (Copy) suffix stripped.
    expect(createCall.data.config.title).toBe("President Announcement #5");
    // Label DOES still get a (Copy) appended on top of the existing one
    // (so multiple clone-of-clone steps are visible in the deck UI).
    expect(createCall.data.label).toBe("President Announcement #5 (Copy) (Copy)");
  });

  it("copies masterLayoutId from source to clone", async () => {
    const appliedDocument = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#0F766E" },
      elements: [],
      slots: [],
    };
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(
      srcSlide({
        config: { title: "X" },
        masterLayoutId: MASTER_LAYOUT_ID,
        appliedLayoutSnapshot: appliedDocument,
      }) as never,
    );

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });
    expect(res.status).toBe(201);

    const createCall = vi.mocked(prisma.slideDefinition.create).mock.calls[0][0] as {
      data: { masterLayoutId: string | null; appliedLayoutSnapshot: unknown };
    };
    expect(createCall.data.masterLayoutId).toBe(MASTER_LAYOUT_ID);
    expect(createCall.data.appliedLayoutSnapshot).toEqual(appliedDocument);
  });

  it("copies masterLayoutId = null when source has none", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(
      srcSlide({ masterLayoutId: null, config: { title: "X" } }) as never,
    );

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });
    expect(res.status).toBe(201);

    const createCall = vi.mocked(prisma.slideDefinition.create).mock.calls[0][0] as {
      data: { masterLayoutId: string | null };
    };
    expect(createCall.data.masterLayoutId).toBeNull();
  });

  it("does NOT overwrite an empty-string config.title (only fills when missing)", async () => {
    // Subtle â€” an empty string title is a non-default explicit choice. The
    // helper should only fall back when the title is actually missing /
    // null / undefined, not when the user typed "".
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(
      srcSlide({ label: "Should Not Appear", config: { title: "" } }) as never,
    );

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });
    expect(res.status).toBe(201);

    const createCall = vi.mocked(prisma.slideDefinition.create).mock.calls[0][0] as {
      data: { config: { title?: string } };
    };
    expect(createCall.data.config.title).toBe("");
  });

  it("copies exact snapshot and masterLayoutId without looking up master when source already has snapshot even if linked master is archived", async () => {
    const exactSnapshot = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#123456" },
      elements: [{ id: "adv-text", type: "text" }],
      slots: [],
    };
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(
      srcSlide({
        config: { title: "Adversarial Snapshot Slide" },
        masterLayoutId: MASTER_LAYOUT_ID,
        appliedLayoutSnapshot: exactSnapshot,
      }) as never,
    );
    // Linked master lookup returns null (archived or unavailable)
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(null as never);

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });

    expect(res.status).toBe(201);
    expect(prisma.masterLayout.findFirst).not.toHaveBeenCalled();

    const createCall = vi.mocked(prisma.slideDefinition.create).mock.calls[0][0] as {
      data: { masterLayoutId: string | null; appliedLayoutSnapshot: unknown };
    };
    expect(createCall.data.masterLayoutId).toBe(MASTER_LAYOUT_ID);
    expect(createCall.data.appliedLayoutSnapshot).toEqual(exactSnapshot);
  });

  it("looks up active owned master for null-snapshot legacy clone and rejects 404 before writes if unavailable", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(
      srcSlide({
        config: { title: "Legacy Slide" },
        masterLayoutId: MASTER_LAYOUT_ID,
        appliedLayoutSnapshot: null,
      }) as never,
    );
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(null as never);

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });

    expect(res.status).toBe(404);
    expect(prisma.masterLayout.findFirst).toHaveBeenCalledWith({
      where: { id: MASTER_LAYOUT_ID, chapterId: CHAPTER_ID, isArchived: false },
      select: { id: true, document: true },
    });
    expect(prisma.slideDefinition.updateMany).not.toHaveBeenCalled();
    expect(prisma.slideDefinition.create).not.toHaveBeenCalled();
    expect(prisma.roleSlideMapping.createMany).not.toHaveBeenCalled();
  });

  it("looks up active owned master for null-snapshot legacy clone and adopts its document when available", async () => {
    const activeMasterDocument = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#0F766E" },
      elements: [{ id: "active-master-el", type: "text" }],
      slots: [],
    };
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(
      srcSlide({
        config: { title: "Legacy Slide" },
        masterLayoutId: MASTER_LAYOUT_ID,
        appliedLayoutSnapshot: null,
      }) as never,
    );
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue({
      id: MASTER_LAYOUT_ID,
      document: activeMasterDocument,
    } as never);

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });

    expect(res.status).toBe(201);
    expect(prisma.masterLayout.findFirst).toHaveBeenCalledWith({
      where: { id: MASTER_LAYOUT_ID, chapterId: CHAPTER_ID, isArchived: false },
      select: { id: true, document: true },
    });

    const createCall = vi.mocked(prisma.slideDefinition.create).mock.calls[0][0] as {
      data: { masterLayoutId: string | null; appliedLayoutSnapshot: unknown };
    };
    expect(createCall.data.masterLayoutId).toBe(MASTER_LAYOUT_ID);
    expect(createCall.data.appliedLayoutSnapshot).toEqual(activeMasterDocument);
  });
});
