/**
 * R11 / M34 — every mutation handler that writes to one of the four
 * affected models (SlideDefinition, RoleDefinition, RoleSlideMapping,
 * ChapterDesignation) MUST stamp `updatedBy` from the current session
 * user — and gracefully fall back to `null` when no session is present
 * (cron / scheduled / unauthenticated paths).
 *
 * This pins three representative routes:
 *   1. SlideDefinition PUT — direct content edit on a slide row.
 *   2. Role-slide mapping PUT — bulk RoleSlideMapping replace.
 *   3. ChapterDesignation single POST — sub-role assignment.
 *
 * Tests mock prisma + the auth helper. We don't exercise the real DB.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    slideDefinition: {
      findUnique: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
    roleDefinition: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    roleSlideMapping: {
      findFirst: vi.fn(),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    chapterDesignation: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/auth/get-session-user", () => ({
  getSessionUser: vi.fn(),
}));

vi.mock("@/lib/slide-content-assets", () => ({
  collectAssetPaths: vi.fn(() => []),
  deleteAssetFiles: vi.fn(async () => ({ failed: [] })),
  diffAssetPaths: vi.fn(() => []),
  filterUnreferencedPaths: vi.fn(() => []),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getSessionUser } from "@/lib/auth/get-session-user";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SLIDE_ID = "11111111-1111-4111-8111-111111111111";
const ROLE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACTOR_ID = "ccccc111-1111-4111-8111-cccccccccccc";

function adminSession(): Session {
  return {
    user: {
      id: ACTOR_ID,
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
      email: "test@test.com",
      planKeys: ["ppt"],
    },
    expires: "2099-01-01",
  } as unknown as Session;
}

beforeEach(() => {
  vi.clearAllMocks();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(auth as any).mockResolvedValue(adminSession());
});

describe("R11 M34 — slide-definition PUT writes updatedBy", () => {
  it("stamps the session user id on the prisma payload", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: ACTOR_ID, name: "Sasha" });
    vi.mocked(prisma.slideDefinition.findUnique).mockResolvedValue({
      id: SLIDE_ID,
      chapterId: CHAPTER_ID,
      config: {},
    } as never);
    vi.mocked(prisma.slideDefinition.update).mockResolvedValue({} as never);

    const { PUT } = await import("../route");
    const req = new NextRequest(
      `http://localhost/api/chapters/${CHAPTER_ID}/slide-definitions/${SLIDE_ID}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Renamed" }),
      },
    );
    const res = await PUT(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SLIDE_ID }),
    });
    expect(res.status).toBe(200);

    const updateCall = vi.mocked(prisma.slideDefinition.update).mock.calls[0][0] as {
      data: Record<string, unknown>;
    };
    expect(updateCall.data).toMatchObject({
      label: "Renamed",
      updatedBy: ACTOR_ID,
    });
  });

  it("falls back to null updatedBy when there is no session", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null);
    vi.mocked(prisma.slideDefinition.findUnique).mockResolvedValue({
      id: SLIDE_ID,
      chapterId: CHAPTER_ID,
      config: {},
    } as never);
    vi.mocked(prisma.slideDefinition.update).mockResolvedValue({} as never);

    const { PUT } = await import("../route");
    const req = new NextRequest(
      `http://localhost/api/chapters/${CHAPTER_ID}/slide-definitions/${SLIDE_ID}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Renamed" }),
      },
    );
    await PUT(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SLIDE_ID }),
    });

    const updateCall = vi.mocked(prisma.slideDefinition.update).mock.calls[0][0] as {
      data: Record<string, unknown>;
    };
    expect(updateCall.data).toMatchObject({ updatedBy: null });
  });
});

describe("R11 M34 — role-slide-mapping PUT writes updatedBy", () => {
  it("stamps updatedBy on every replicated mapping row", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: ACTOR_ID, name: "Sasha" });
    vi.mocked(prisma.roleDefinition.findFirst).mockResolvedValue({
      id: ROLE_ID,
      chapterId: CHAPTER_ID,
    } as never);
    // R12-followup: route now pre-fetches chapter SlideDefinitions so it
    // can validate custom DESIGNATION slides (those not in SLIDE_CATALOG).
    // Empty result here means the validator falls back to SLIDE_SPEC_MAP
    // for the catalog-known slide_04_president_announcement_1 fixture.
    vi.mocked(prisma.slideDefinition.findMany).mockResolvedValue([] as never);

    // Capture the createMany call from inside the $transaction callback.
    const txCreateMany = vi.fn().mockResolvedValue({ count: 0 });
    const txDeleteMany = vi.fn().mockResolvedValue({ count: 0 });
    const txFindFirst = vi.fn().mockResolvedValue(null);
    const txRoleFindUnique = vi.fn().mockResolvedValue(null);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction as any).mockImplementation(
      async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          roleSlideMapping: {
            findFirst: txFindFirst,
            deleteMany: txDeleteMany,
            createMany: txCreateMany,
          },
          roleDefinition: { findUnique: txRoleFindUnique },
        }),
    );

    const { PUT } = await import(
      "../../../role-definitions/[roleId]/slide-mappings/route"
    );
    const req = new NextRequest(
      `http://localhost/api/chapters/${CHAPTER_ID}/role-definitions/${ROLE_ID}/slide-mappings`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mappings: [
            // Use a known DESIGNATION slide key so the canRoleLinkToSlide
            // validation passes.
            {
              slideId: "slide_04_president_announcement_1",
              displayOrder: 0,
              displayMode: "COMPANY_INFO",
              templateKey: "single_person",
            },
          ],
        }),
      },
    );
    const res = await PUT(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, roleId: ROLE_ID }),
    });
    expect(res.status).toBe(200);

    expect(txCreateMany).toHaveBeenCalledTimes(1);
    const callArg = txCreateMany.mock.calls[0][0] as {
      data: Array<Record<string, unknown>>;
    };
    expect(callArg.data[0]).toMatchObject({ updatedBy: ACTOR_ID });
  });
});

describe("R11 M34 — designation single POST writes updatedBy", () => {
  it("stamps updatedBy on a fresh chapterDesignation create", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: ACTOR_ID, name: "Sasha" });
    vi.mocked(prisma.chapterDesignation.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.chapterDesignation.create).mockResolvedValue({} as never);

    const { POST } = await import("../../../designations/route");
    const memberId = "ddddd111-1111-4111-8111-dddddddddddd";
    const req = new NextRequest(
      `http://localhost/api/chapters/${CHAPTER_ID}/designations`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId,
          roleDefinitionId: ROLE_ID,
          isPrimary: false,
        }),
      },
    );
    const res = await POST(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(200);

    const createCall = vi.mocked(prisma.chapterDesignation.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    };
    expect(createCall.data).toMatchObject({
      memberId,
      roleDefinitionId: ROLE_ID,
      updatedBy: ACTOR_ID,
    });
  });

  it("uses null updatedBy when session helper returns null", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null);
    vi.mocked(prisma.chapterDesignation.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.chapterDesignation.create).mockResolvedValue({} as never);

    const { POST } = await import("../../../designations/route");
    const req = new NextRequest(
      `http://localhost/api/chapters/${CHAPTER_ID}/designations`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: "ddddd111-1111-4111-8111-dddddddddddd",
          roleDefinitionId: ROLE_ID,
          isPrimary: false,
        }),
      },
    );
    await POST(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    const createCall = vi.mocked(prisma.chapterDesignation.create).mock.calls[0][0] as {
      data: Record<string, unknown>;
    };
    expect(createCall.data).toMatchObject({ updatedBy: null });
  });
});
