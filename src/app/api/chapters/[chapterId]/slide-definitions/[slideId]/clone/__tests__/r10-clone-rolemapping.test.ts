// R10 / M30 â€” RoleSlideMapping replication regression test.
//
// The clone route MUST replicate every RoleSlideMapping row of the source
// slide for the clone, with `slideId` set to the clone's slideKey (NOT id â€”
// RoleSlideMapping.slideId stores slideKey strings; see schema.prisma and
// generators/designation.ts). Without this, a cloned DESIGNATION slide
// falls through to the generic single_person template ("Announcement" /
// "No Photo") and is dropped by slide-numbering since no role drives it.
//
// The Round 5 N2 fix added this replication to the route. This test pins
// the contract so it can never silently regress.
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
      findMany: vi.fn(),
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

// Block the real fs from being touched even when assetPlan is empty (it
// shouldn't be reached, but defense-in-depth).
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
const ROLE_ID_A = "aaaa1111-1111-4111-8111-aaaaaaaaaaaa";
const ROLE_ID_B = "bbbb2222-2222-4222-8222-bbbbbbbbbbbb";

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
    slideKey: "slide_04_president_announcement_1",
    label: "President Announcement",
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
    slideKey: "ignored-route-computes-it",
    displayOrder: 11,
  } as never);
  vi.mocked(prisma.slideDefinition.update).mockResolvedValue({} as never);
  vi.mocked(prisma.roleSlideMapping.createMany).mockResolvedValue({ count: 0 } as never);
});

describe("R10 M30 â€” clone route replicates RoleSlideMapping rows", () => {
  it("creates one mapping per source mapping using the clone's slideKey", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(srcSlide() as never);
    vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([
      {
        id: "m1",
        roleDefinitionId: ROLE_ID_A,
        slideId: "slide_04_president_announcement_1",
        templateKey: "single_person",
        displayMode: "COMPANY_INFO",
        displayOrder: 0,
      },
      {
        id: "m2",
        roleDefinitionId: ROLE_ID_B,
        slideId: "slide_04_president_announcement_1",
        templateKey: "blank",
        displayMode: "MEMBER",
        displayOrder: 1,
      },
    ] as never);

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });
    expect(res.status).toBe(201);

    // The lookup key for the source's mappings is its slideKey, scoped to
    // the same chapter.
    expect(prisma.roleSlideMapping.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          slideId: "slide_04_president_announcement_1",
          chapterId: CHAPTER_ID,
        }),
      }),
    );

    // createMany must be called once with two rows, both pointing at the
    // CLONE's slideKey (a fresh, time-suffixed key â€” not the source's key).
    expect(prisma.roleSlideMapping.createMany).toHaveBeenCalledTimes(1);
    const callArg = vi.mocked(prisma.roleSlideMapping.createMany).mock.calls[0][0] as {
      data: Array<{
        roleDefinitionId: string;
        slideId: string;
        templateKey: string | null;
        displayMode: string;
        displayOrder: number;
      }>;
    };
    expect(callArg.data).toHaveLength(2);

    // Each row preserves roleDefinitionId / templateKey / displayMode /
    // displayOrder from the source mapping.
    const byRole = Object.fromEntries(
      callArg.data.map((row) => [row.roleDefinitionId, row]),
    );
    expect(byRole[ROLE_ID_A]).toEqual(
      expect.objectContaining({
        templateKey: "single_person",
        displayMode: "COMPANY_INFO",
        displayOrder: 0,
      }),
    );
    expect(byRole[ROLE_ID_B]).toEqual(
      expect.objectContaining({
        templateKey: "blank",
        displayMode: "MEMBER",
        displayOrder: 1,
      }),
    );

    // Critical: the slideId on each new row points at the CLONE's slideKey
    // (which embeds "__clone_" â€” see route's cloneSlideKey computation).
    for (const row of callArg.data) {
      expect(row.slideId).toMatch(
        /^slide_04_president_announcement_1__clone_\d+$/,
      );
    }
  });

  it("creates no mappings when source has no RoleSlideMappings", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(srcSlide() as never);
    vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([] as never);

    const res = await POST(makePOST(), {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SRC_ID }),
    });
    expect(res.status).toBe(201);

    expect(prisma.roleSlideMapping.createMany).not.toHaveBeenCalled();
  });
});
