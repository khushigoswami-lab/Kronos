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
import { NextRequest, NextResponse } from "next/server";
import type { Session } from "next-auth";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    slideDefinition: {
      findFirst: vi.fn(),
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

vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(),
}));

vi.mock("@/lib/roles/role-definition-mutations", () => ({
  replaceRoleMappingsSchema: { safeParse: vi.fn((input) => ({ success: true, data: input })) },
  replaceRoleSlideMappings: vi.fn(),
}));

vi.mock("@/lib/authorization", () => ({
  isChapterOperator: vi.fn(),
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
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { replaceRoleSlideMappings } from "@/lib/roles/role-definition-mutations";
import { isChapterOperator } from "@/lib/authorization";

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
  vi.mocked(auth).mockResolvedValue(adminSession() as never);
  vi.mocked(authorizeChapterAction).mockImplementation(async (session) => {
    if (!session?.user) {
      return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as never;
    }
    return {
      ok: true,
      actor: {
        userId: ACTOR_ID,
        chapterId: CHAPTER_ID,
        memberId: null,
        role: "CHAPTER_ADMIN",
        capabilities: ["ppt.edit", "roles.manage"],
        permissionRevision: "fixture-revision",
      },
    } as never;
  });
  vi.mocked(replaceRoleSlideMappings).mockResolvedValue([] as never);
  vi.mocked(isChapterOperator).mockResolvedValue(true);
});

describe("R11 M34 — slide-definition PUT writes updatedBy", () => {
  it("stamps the session user id on the prisma payload", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: ACTOR_ID, name: "Sasha" });
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue({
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

  it("denies an unauthenticated edit before slide lookup or mutation", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);

    const { PUT } = await import("../route");
    const req = new NextRequest(
      `http://localhost/api/chapters/${CHAPTER_ID}/slide-definitions/${SLIDE_ID}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Renamed" }),
      },
    );
    const response = await PUT(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, slideId: SLIDE_ID }),
    });

    expect(response.status).toBe(401);
    expect(prisma.slideDefinition.findFirst).not.toHaveBeenCalled();
    expect(prisma.slideDefinition.update).not.toHaveBeenCalled();
  });
});

describe("R11 M34 — role-slide-mapping PUT writes updatedBy", () => {
  it("stamps updatedBy on every replicated mapping row", async () => {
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
    expect(replaceRoleSlideMappings).toHaveBeenCalledWith(
      CHAPTER_ID,
      ROLE_ID,
      expect.objectContaining({ userId: ACTOR_ID, capabilities: expect.arrayContaining(["roles.manage", "ppt.edit"]) }),
      expect.objectContaining({ mappings: [expect.objectContaining({ slideId: "slide_04_president_announcement_1" })] }),
    );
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
