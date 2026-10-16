import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockModulePolicy } = vi.hoisted(() => ({
  mockModulePolicy: vi.fn(),
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    userChapterAccess: { findUnique: vi.fn() },
    member: { findFirst: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("../chapter-module-action", () => ({ enforceChapterModulePolicy: mockModulePolicy }));

import { authorizeChapterAction, authorizePlatformAction } from "../chapter-action";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CHAPTER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const activeChapter = { id: CHAPTER_A, status: "ACTIVE" };
const activeAdmin = {
  id: "actor-1",
  role: "CHAPTER_ADMIN",
  status: "ACTIVE",
  chapterId: CHAPTER_A,
  memberId: null,
  allowedPages: [],
  updatedAt: new Date("2026-10-03T00:00:00.000Z"),
};

function session(role = "CHAPTER_ADMIN") {
  return { user: { id: "actor-1", role, chapterId: CHAPTER_A } } as never;
}

describe("authorizeChapterAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockModulePolicy.mockImplementation(async (actor) => ({ ok: true, actor }));
    mockPrisma.chapter.findUnique.mockResolvedValue(activeChapter);
    mockPrisma.user.findUnique.mockResolvedValue(activeAdmin);
    mockPrisma.userChapterAccess.findUnique.mockResolvedValue(null);
    mockPrisma.member.findFirst.mockResolvedValue(null);
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([]);
  });

  it("returns 401 before any database lookup when there is no session", async () => {
    const result = await authorizeChapterAction(null, CHAPTER_A, "roles.manage");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("denies an inactive actor from an old session before chapter data is read", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      status: "INACTIVE",
    });

    const result = await authorizeChapterAction(session(), CHAPTER_A, "seating.edit");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("denies an activation-pending active actor before reading chapter data", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, activationPending: true });
    const result = await authorizeChapterAction(session(), CHAPTER_A, "ppt.edit");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("denies activation-pending platform authority despite an old super-admin session", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role: "SUPER_ADMIN", activationPending: true });
    const result = await authorizePlatformAction(session("SUPER_ADMIN"), "role-defaults.manage");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("allows an active own-chapter admin to manage a chapter", async () => {
    const result = await authorizeChapterAction(session(), CHAPTER_A, "chapter.manage");

    expect(result).toMatchObject({
      ok: true,
      actor: { capabilities: expect.arrayContaining(["chapter.manage"]) },
    });
  });

  it("retains Super Admin management of an inactive chapter without granting ordinary access", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({ ...activeChapter, status: "INACTIVE" });
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role: "SUPER_ADMIN" });
    expect((await authorizeChapterAction(session("SUPER_ADMIN"), CHAPTER_A, "chapter.manage")).ok).toBe(true);
    expect((await authorizeChapterAction(session("SUPER_ADMIN"), CHAPTER_A, "member.read")).ok).toBe(false);
    mockPrisma.user.findUnique.mockResolvedValue(activeAdmin);
    expect((await authorizeChapterAction(session(), CHAPTER_A, "chapter.manage")).ok).toBe(false);
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role: "SUPER_ADMIN" });
    mockPrisma.chapter.findUnique.mockResolvedValue(null);
    expect((await authorizeChapterAction(session("SUPER_ADMIN"), CHAPTER_A, "chapter.manage")).ok).toBe(false);
  });

  it("exposes distinct traffic-light read and edit authority to a current admin", async () => {
    for (const action of ["traffic-lights.read", "traffic-lights.edit"] as const) {
      const result = await authorizeChapterAction(session(), CHAPTER_A, action as never);
      expect(result.ok).toBe(true);
    }
  });

  it("keeps chapter readers separate from traffic-light editors", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role: "LT_MEMBER" });
    expect((await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "traffic-lights.read" as never)).ok).toBe(true);
    const edit = await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "traffic-lights.edit" as never);
    expect(edit.ok).toBe(false);
    if (!edit.ok) expect(edit.response.status).toBe(403);
  });

  it("enforces current module denial after current chapter capability succeeds", async () => {
    mockModulePolicy.mockResolvedValueOnce({ ok: false, response: { status: 403 } });
    const result = await authorizeChapterAction(session(), CHAPTER_A, "ppt.edit");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockModulePolicy).toHaveBeenCalledWith(expect.objectContaining({ chapterId: CHAPTER_A, userId: activeAdmin.id }), "ppt.edit");
  });

  it("never queries module authority for an inactive or activation-pending actor", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, activationPending: true });
    expect((await authorizeChapterAction(session(), CHAPTER_A, "ppt.edit")).ok).toBe(false);
    expect(mockModulePolicy).not.toHaveBeenCalled();
  });

  it("denies a foreign LT account from chapter management even with a live supporting grant", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: null,
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_B, status: "ACTIVE" });
    mockPrisma.userChapterAccess.findUnique.mockResolvedValue({
      updatedAt: new Date("2026-10-03T00:02:00.000Z"),
    });

    const result = await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_B, "chapter.manage");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("denies an inactive chapter admin old cookie from chapter management", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, status: "INACTIVE" });

    const result = await authorizeChapterAction(session(), CHAPTER_A, "chapter.manage");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("requires an explicit path chapter for super-admin chapter management", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "SUPER_ADMIN",
      chapterId: null,
    });

    const result = await authorizeChapterAction(session("SUPER_ADMIN"), null, "chapter.manage");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(400);
  });

  it("uses the current database role rather than an old chapter-admin JWT", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "showrunner",
          isActive: true,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(session(), CHAPTER_A, "roles.manage");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("allows an active current showrunner to edit seating in the owning chapter", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "showrunner",
          isActive: true,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "seating.edit");

    expect(result).toMatchObject({
      ok: true,
      actor: {
        userId: "actor-1",
        chapterId: CHAPTER_A,
        memberId: "member-a",
        capabilities: expect.arrayContaining(["seating.edit"]),
      },
    });
  });

  it("allows an active primary LT account without a linked member to read members", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: null,
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "member.read",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: { capabilities: expect.arrayContaining(["member.read"]) },
    });
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
  });

  it("denies the same unlinked LT account when a live supporting grant is absent", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: null,
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_B,
      status: "ACTIVE",
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_B,
      "member.read",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
  });

  it("allows an active unlinked LT account to read meeting registrations through a live supporting grant", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: null,
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_B,
      status: "ACTIVE",
    });
    mockPrisma.userChapterAccess.findUnique.mockResolvedValue({
      updatedAt: new Date("2026-10-03T00:02:00.000Z"),
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_B,
      "meeting.registration.read",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: { capabilities: expect.arrayContaining(["meeting.registration.read"]) },
    });
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
  });

  it.each(["LT_MEMBER", "CHAPTER_ADMIN"])(
    "allows an active same-primary unlinked %s operator to edit meeting builds",
    async (role) => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role,
      memberId: null,
    });

    const result = await authorizeChapterAction(
      session(role),
      CHAPTER_A,
      "meeting.build.edit",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: {
        memberId: null,
        capabilities: expect.arrayContaining(["meeting.build.read", "meeting.build.edit"]),
        isPresident: false,
      },
    });
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
    },
  );

  it("allows an active same-primary showrunner to edit meeting builds through an active designation", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "showrunner",
          isActive: true,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.build.edit",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: {
        memberId: "member-a",
        capabilities: expect.arrayContaining(["meeting.build.read", "meeting.build.edit"]),
        isPresident: false,
      },
    });
    expect(mockPrisma.chapterDesignation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          chapterId: CHAPTER_A,
          memberId: "member-a",
          roleDefinition: { chapterId: CHAPTER_A, isActive: true },
        }),
      }),
    );
  });

  it("keeps an active same-primary president read-only for meeting builds", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "president",
          isActive: true,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const read = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.build.read",
    );
    const edit = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.build.edit",
    );

    expect(read).toMatchObject({
      ok: true,
      actor: {
        capabilities: expect.arrayContaining(["meeting.build.read"]),
        isPresident: true,
      },
    });
    expect(edit.ok).toBe(false);
    if (!edit.ok) expect(edit.response.status).toBe(403);
  });

  it("keeps an active same-primary plain member read-only for meeting builds", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });

    const read = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.build.read",
    );
    const edit = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.build.edit",
    );

    expect(read).toMatchObject({
      ok: true,
      actor: {
        capabilities: ["meeting.build.read"],
        isPresident: false,
      },
    });
    expect(edit.ok).toBe(false);
    if (!edit.ok) expect(edit.response.status).toBe(403);
  });

  it("does not honor an inactive showrunner role definition for meeting-build edits", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "showrunner",
          isActive: false,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.build.edit",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("allows an active super admin to edit meeting builds only with explicit path context", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "SUPER_ADMIN",
      chapterId: null,
    });

    const result = await authorizeChapterAction(
      session("SUPER_ADMIN"),
      CHAPTER_A,
      "meeting.build.edit",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: {
        chapterId: CHAPTER_A,
        capabilities: expect.arrayContaining(["meeting.build.edit"]),
      },
    });
  });

  it("does not turn a supporting grant into meeting-build authority", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: null,
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_B, status: "ACTIVE" });
    mockPrisma.userChapterAccess.findUnique.mockResolvedValue({
      updatedAt: new Date("2026-10-03T00:02:00.000Z"),
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_B,
      "meeting.build.read",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.userChapterAccess.findUnique).not.toHaveBeenCalled();
  });

  it.each(["foreign", "inactive"])(
    "does not grant meeting-build edits to a linked %s member",
    async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        role: "LT_MEMBER",
        memberId: "member-a",
      });
      mockPrisma.member.findFirst.mockResolvedValue(null);

      const result = await authorizeChapterAction(
        session("LT_MEMBER"),
        CHAPTER_A,
        "meeting.build.edit",
      );

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(403);
      expect(mockPrisma.chapterDesignation.findMany).not.toHaveBeenCalled();
    },
  );

  it("does not treat a deleted user as an unlinked meeting-build operator", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.build.edit",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
  });

  it("keeps a linked plain chapter admin audience-limited for meeting reports", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });

    const result = await authorizeChapterAction(session(), CHAPTER_A, "meeting.report.read");

    expect(result).toMatchObject({
      ok: true,
      actor: {
        memberId: "member-a",
        capabilities: ["meeting.report.read"],
        reportCanManage: false,
        reportCanViewRoleHolders: false,
      },
    });
  });

  it("allows an active own-chapter designation holder to see the full meeting report", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "vice-president",
          isActive: true,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.report.read",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: {
        capabilities: ["meeting.report.read"],
        reportCanManage: true,
        reportCanViewRoleHolders: true,
      },
    });
    expect(mockPrisma.chapterDesignation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          chapterId: CHAPTER_A,
          memberId: "member-a",
          roleDefinition: { chapterId: CHAPTER_A, isActive: true },
        }),
      }),
    );
  });

  it("does not turn a supporting grant into meeting-report authority", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: null,
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_B, status: "ACTIVE" });
    mockPrisma.userChapterAccess.findUnique.mockResolvedValue({
      updatedAt: new Date("2026-10-03T00:02:00.000Z"),
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_B,
      "meeting.report.read",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.userChapterAccess.findUnique).not.toHaveBeenCalled();
  });

  it("denies an inactive old session before meeting-report data is read", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, status: "INACTIVE" });

    const result = await authorizeChapterAction(session(), CHAPTER_A, "meeting.report.read");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it.each(["CHAPTER_ADMIN", "LT_MEMBER"])(
    "allows an active same-primary unlinked %s operator to see the full meeting report",
    async (role) => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        role,
        memberId: null,
      });

      const result = await authorizeChapterAction(
        session(role),
        CHAPTER_A,
        "meeting.report.read",
      );

      expect(result).toMatchObject({
        ok: true,
        actor: {
          memberId: null,
          capabilities: ["meeting.report.read"],
          reportCanManage: true,
          reportCanViewRoleHolders: true,
        },
      });
      expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
    },
  );

  it("allows an active super admin to see the full meeting report only with a path chapter", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "SUPER_ADMIN",
      chapterId: null,
    });

    const result = await authorizeChapterAction(
      session("SUPER_ADMIN"),
      CHAPTER_A,
      "meeting.report.read",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: {
        chapterId: CHAPTER_A,
        reportCanManage: true,
        reportCanViewRoleHolders: true,
      },
    });
  });

  it("does not let an active foreign role definition widen a meeting report", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockImplementation(async ({ where }) => {
      if (where.roleDefinition?.chapterId === CHAPTER_A) return [];
      return [
        {
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
          roleDefinition: {
            slug: "president",
            isActive: true,
            updatedAt: new Date("2026-10-03T00:01:00.000Z"),
          },
        },
      ];
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.report.read",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: { reportCanManage: false, reportCanViewRoleHolders: false },
    });
  });

  it.each(["foreign", "inactive"])(
    "denies a linked %s member before meeting-report data is read",
    async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        role: "LT_MEMBER",
        memberId: "member-a",
      });
      mockPrisma.member.findFirst.mockResolvedValue(null);

      const result = await authorizeChapterAction(
        session("LT_MEMBER"),
        CHAPTER_A,
        "meeting.report.read",
      );

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(403);
      expect(mockPrisma.chapterDesignation.findMany).not.toHaveBeenCalled();
    },
  );

  it("allows an active same-primary unlinked LT operator to manage meeting scripts", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: null,
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.script.manage",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: { capabilities: expect.arrayContaining(["meeting.script.manage"]) },
    });
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
  });

  it("allows an active same-primary LT role holder to manage meeting scripts", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "vice-president",
          isActive: true,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.script.manage",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: { capabilities: expect.arrayContaining(["meeting.script.manage"]) },
    });
    expect(mockPrisma.chapterDesignation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          chapterId: CHAPTER_A,
          memberId: "member-a",
          roleDefinition: { chapterId: CHAPTER_A, isActive: true },
        }),
      }),
    );
  });

  it("preserves same-primary chapter-admin meeting-script management", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "CHAPTER_ADMIN",
      memberId: "member-a",
    });

    const result = await authorizeChapterAction(session(), CHAPTER_A, "meeting.script.manage");

    expect(result).toMatchObject({
      ok: true,
      actor: { capabilities: expect.arrayContaining(["meeting.script.manage"]) },
    });
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
  });

  it("denies an active same-primary plain LT member from meeting scripts", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.script.manage",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("does not grant supporting-chapter meeting-script management", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: null,
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_B, status: "ACTIVE" });
    mockPrisma.userChapterAccess.findUnique.mockResolvedValue({
      updatedAt: new Date("2026-10-03T00:02:00.000Z"),
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_B,
      "meeting.script.manage",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.userChapterAccess.findUnique).not.toHaveBeenCalled();
  });

  it.each(["foreign", "inactive"])(
    "denies a linked %s LT member from meeting-script management",
    async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        role: "LT_MEMBER",
        memberId: "member-a",
      });
      mockPrisma.member.findFirst.mockResolvedValue(null);

      const result = await authorizeChapterAction(
        session("LT_MEMBER"),
        CHAPTER_A,
        "meeting.script.manage",
      );

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(403);
      expect(mockPrisma.chapterDesignation.findMany).not.toHaveBeenCalled();
    },
  );

  it("does not honor an inactive role definition for meeting-script management", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "president",
          isActive: false,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "meeting.script.manage",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("allows a super admin to manage meeting scripts only with explicit path context", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "SUPER_ADMIN",
      chapterId: null,
    });

    const result = await authorizeChapterAction(
      session("SUPER_ADMIN"),
      CHAPTER_A,
      "meeting.script.manage",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: { capabilities: expect.arrayContaining(["meeting.script.manage"]) },
    });
  });

  it("allows an active current VP to edit attendance in the owning chapter", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "vice-president",
          isActive: true,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "attendance.edit",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: { capabilities: expect.arrayContaining(["attendance.edit"]) },
    });
  });

  it("denies a current showrunner attendance edits without an attendance or VP designation", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "showrunner",
          isActive: true,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "attendance.edit",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("denies a current VP when the chapter explicitly disables VP profile approval", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
      allowedPages: ["/profile-reviews"],
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      ...activeChapter,
      settings: { permissions: { profileApprovalRoles: [] } },
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "vp",
          isActive: true,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "profile.review.approve");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("does not let a profile-reviews page grant profile approval without a designated policy role", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
      allowedPages: ["/profile-reviews"],
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });

    const result = await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "profile.review.approve");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("allows a current showrunner only when chapter policy explicitly enables showrunner approval", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
      allowedPages: [],
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      ...activeChapter,
      settings: { permissions: { profileApprovalRoles: ["showrunner"] } },
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "showrunner",
          isActive: true,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "profile.review.approve");

    expect(result).toMatchObject({
      ok: true,
      actor: { capabilities: expect.arrayContaining(["profile.review.approve"]) },
    });
  });

  it("denies a foreign top-level chapter before designation lookups", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_B,
      status: "ACTIVE",
    });

    const result = await authorizeChapterAction(session(), CHAPTER_B, "seating.edit");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.chapterDesignation.findMany).not.toHaveBeenCalled();
  });

  it("requires explicit chapter context for a current super admin", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "SUPER_ADMIN",
      chapterId: null,
    });

    const result = await authorizeChapterAction(session("SUPER_ADMIN"), null, "settings.manage");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(400);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("allows health diagnostics only for the current active super admin", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "SUPER_ADMIN",
      chapterId: null,
    });

    const result = await authorizePlatformAction(session("SUPER_ADMIN"), "health.diagnostics");

    expect(result).toMatchObject({ ok: true, actor: { userId: "actor-1" } });
  });

  it.each(["chapters.read", "chapters.create", "users.read", "users.manage"] as const)(
    "accepts a live active super admin without a chapter for %s",
    async (capability) => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        role: "SUPER_ADMIN",
        chapterId: null,
      });

      const result = await authorizePlatformAction(
        session("CHAPTER_ADMIN"),
        capability as never,
      );

      expect(result).toMatchObject({
        ok: true,
        actor: { userId: "actor-1", role: "SUPER_ADMIN", chapterId: null },
      });
    },
  );

  it.each(["page-plan-map.read", "page-plan-map.manage"] as const)(
    "accepts a current active super admin without chapter context for %s",
    async (capability) => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        role: "SUPER_ADMIN",
        chapterId: null,
      });

      const result = await authorizePlatformAction(session("CHAPTER_ADMIN"), capability);

      expect(result).toMatchObject({
        ok: true,
        actor: { userId: "actor-1", role: "SUPER_ADMIN", chapterId: null },
      });
    },
  );

  it.each(["page-plan-map.read", "page-plan-map.manage"] as const)(
    "denies stale, inactive, revoked, and non-super-admin state for %s",
    async (capability) => {
      const deniedUsers = [
        { ...activeAdmin, role: "CHAPTER_ADMIN" },
        { ...activeAdmin, role: "SUPER_ADMIN", status: "INACTIVE" },
        null,
      ];

      for (const user of deniedUsers) {
        mockPrisma.user.findUnique.mockResolvedValue(user);
        const result = await authorizePlatformAction(session("SUPER_ADMIN"), capability);
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.response.status).toBe(403);
      }
    },
  );

  it("requires an identified session before analytics authority reads live state", async () => {
    const result = await authorizePlatformAction(null, "analytics.read");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("denies analytics when a super-admin JWT is stale against a current non-super-admin role", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "CHAPTER_ADMIN",
    });

    const result = await authorizePlatformAction(session("SUPER_ADMIN"), "analytics.read");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("denies analytics for an inactive current super admin", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "SUPER_ADMIN",
      status: "INACTIVE",
    });

    const result = await authorizePlatformAction(session("SUPER_ADMIN"), "analytics.read");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("denies analytics when the current user record has been revoked", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);

    const result = await authorizePlatformAction(session("SUPER_ADMIN"), "analytics.read");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("denies analytics to a current active chapter admin", async () => {
    const result = await authorizePlatformAction(session("CHAPTER_ADMIN"), "analytics.read");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("allows analytics for a current active super admin without chapter context", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "SUPER_ADMIN",
      chapterId: null,
    });

    const result = await authorizePlatformAction(session("SUPER_ADMIN"), "analytics.read");

    expect(result).toMatchObject({
      ok: true,
      actor: { userId: "actor-1", role: "SUPER_ADMIN", chapterId: null },
    });
  });

  it("uses the current active role for chapter-access directory operations", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "CHAPTER_ADMIN",
    });

    const result = await authorizePlatformAction(
      session("LT_MEMBER"),
      "chapter-access.list",
    );

    expect(result).toMatchObject({ ok: true, actor: { userId: "actor-1" } });
  });

  it("denies an inactive old session for chapter-access directory operations", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      status: "INACTIVE",
    });

    const result = await authorizePlatformAction(
      session("CHAPTER_ADMIN"),
      "chapter-access.list",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("allows an active same-primary linked LT member to read only all-member President todos", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "president.todo.read",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: { capabilities: ["president.todo.read"] },
    });
  });

  it("allows an active same-primary unlinked LT operator to read and manage President todos", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: null,
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "president.todo.manage",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: {
        capabilities: expect.arrayContaining(["president.todo.read", "president.todo.manage"]),
      },
    });
  });

  it("allows an active same-primary LT designation holder to manage President todos", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "president",
          isActive: true,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "president.todo.manage",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: {
        capabilities: expect.arrayContaining(["president.todo.read", "president.todo.manage"]),
      },
    });
    expect(mockPrisma.chapterDesignation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          chapterId: CHAPTER_A,
          memberId: "member-a",
          roleDefinition: { chapterId: CHAPTER_A, isActive: true },
        }),
      }),
    );
  });

  it("keeps an active same-primary chapter admin as a President-todo manager", async () => {
    const result = await authorizeChapterAction(session(), CHAPTER_A, "president.todo.manage");

    expect(result).toMatchObject({
      ok: true,
      actor: {
        capabilities: expect.arrayContaining(["president.todo.read", "president.todo.manage"]),
      },
    });
    expect(mockPrisma.member.findFirst).not.toHaveBeenCalled();
  });

  it("does not turn a supporting grant into President-todo authority", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: null,
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_B, status: "ACTIVE" });
    mockPrisma.userChapterAccess.findUnique.mockResolvedValue({
      updatedAt: new Date("2026-10-03T00:02:00.000Z"),
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_B,
      "president.todo.read",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.userChapterAccess.findUnique).not.toHaveBeenCalled();
  });

  it.each(["foreign", "inactive"])(
    "denies a linked %s LT identity before President-todo reads",
    async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        role: "LT_MEMBER",
        memberId: "member-a",
      });
      mockPrisma.member.findFirst.mockResolvedValue(null);

      const result = await authorizeChapterAction(
        session("LT_MEMBER"),
        CHAPTER_A,
        "president.todo.read",
      );

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(403);
      expect(mockPrisma.chapterDesignation.findMany).not.toHaveBeenCalled();
    },
  );

  it("does not let an inactive role definition grant President-todo management", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      chapterId: CHAPTER_A,
      status: "ACTIVE",
    });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        roleDefinition: {
          slug: "president",
          isActive: false,
          updatedAt: new Date("2026-10-03T00:01:00.000Z"),
        },
      },
    ]);

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_A,
      "president.todo.manage",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("denies an unknown current role from President-todo reads", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "SYSTEM_OPERATOR",
    });

    const result = await authorizeChapterAction(
      session("SYSTEM_OPERATOR"),
      CHAPTER_A,
      "president.todo.read",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it.each([
    ["meeting build", "meeting.build.edit", "showrunner"],
    ["meeting script", "meeting.script.manage", "president"],
    ["President Todo", "president.todo.manage", "president"],
    ["Showrunner", "seating.edit", "showrunner"],
    ["attendance", "attendance.edit", "vp"],
    ["profile approval", "profile.review.approve", "vp"],
  ] as const)(
    "does not let a foreign role definition grant %s authority",
    async (_policy, capability, slug) => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        role: "LT_MEMBER",
        memberId: "member-a",
      });
      mockPrisma.member.findFirst.mockResolvedValue({
        id: "member-a",
        chapterId: CHAPTER_A,
        status: "ACTIVE",
      });
      mockPrisma.chapterDesignation.findMany.mockImplementation(async ({ where }) => {
        if (where.roleDefinition?.chapterId === CHAPTER_A) return [];
        return [
          {
            updatedAt: new Date("2026-10-03T00:01:00.000Z"),
            roleDefinition: {
              slug,
              isActive: true,
              updatedAt: new Date("2026-10-03T00:01:00.000Z"),
            },
          },
        ];
      });

      const result = await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, capability);

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(403);
      expect(mockPrisma.chapterDesignation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            chapterId: CHAPTER_A,
            memberId: "member-a",
            roleDefinition: { isActive: true, chapterId: CHAPTER_A },
          }),
        }),
      );
    },
  );

  it.each([
    ["meeting build", "meeting.build.edit", "showrunner"],
    ["meeting script", "meeting.script.manage", "president"],
    ["President Todo", "president.todo.manage", "president"],
    ["Showrunner", "seating.edit", "showrunner"],
    ["attendance", "attendance.edit", "vp"],
    ["profile approval", "profile.review.approve", "vp"],
  ] as const)(
    "keeps an active own-chapter role definition positive for %s authority",
    async (_policy, capability, slug) => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        role: "LT_MEMBER",
        memberId: "member-a",
      });
      mockPrisma.member.findFirst.mockResolvedValue({
        id: "member-a",
        chapterId: CHAPTER_A,
        status: "ACTIVE",
      });
      mockPrisma.chapterDesignation.findMany.mockImplementation(async ({ where }) => {
        if (where.roleDefinition?.chapterId !== CHAPTER_A) return [];
        return [
          {
            updatedAt: new Date("2026-10-03T00:01:00.000Z"),
            roleDefinition: {
              slug,
              isActive: true,
              updatedAt: new Date("2026-10-03T00:01:00.000Z"),
            },
          },
        ];
      });

      const result = await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, capability);

      expect(result).toMatchObject({
        ok: true,
        actor: { capabilities: expect.arrayContaining([capability]) },
      });
    },
  );

  it.each(["CHAPTER_ADMIN", "LT_MEMBER"])(
    "allows an active current primary %s to read and acknowledge notifications",
    async (role) => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...activeAdmin,
        role,
        memberId: null,
      });

      const read = await authorizeChapterAction(session(role), CHAPTER_A, "notification.read");
      const acknowledge = await authorizeChapterAction(
        session(role),
        CHAPTER_A,
        "notification.acknowledge",
      );

      expect(read).toMatchObject({
        ok: true,
        actor: { capabilities: expect.arrayContaining(["notification.read"]) },
      });
      expect(acknowledge).toMatchObject({
        ok: true,
        actor: { capabilities: expect.arrayContaining(["notification.acknowledge"]) },
      });
    },
  );

  it("allows an active super admin to acknowledge notifications with an explicit path chapter", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "SUPER_ADMIN",
      chapterId: null,
    });

    const result = await authorizeChapterAction(
      session("SUPER_ADMIN"),
      CHAPTER_A,
      "notification.acknowledge",
    );

    expect(result).toMatchObject({
      ok: true,
      actor: { chapterId: CHAPTER_A, capabilities: expect.arrayContaining(["notification.acknowledge"]) },
    });
  });

  it("denies a supporting grant before notification authority", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      ...activeAdmin,
      role: "LT_MEMBER",
      memberId: null,
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_B, status: "ACTIVE" });
    mockPrisma.userChapterAccess.findUnique.mockResolvedValue({
      updatedAt: new Date("2026-10-03T00:02:00.000Z"),
    });

    const result = await authorizeChapterAction(
      session("LT_MEMBER"),
      CHAPTER_B,
      "notification.read",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.userChapterAccess.findUnique).not.toHaveBeenCalled();
  });

  it("denies an inactive old cookie and an unknown current role from notification actions", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, status: "INACTIVE" });

    const inactive = await authorizeChapterAction(session(), CHAPTER_A, "notification.read");

    expect(inactive.ok).toBe(false);
    if (!inactive.ok) expect(inactive.response.status).toBe(403);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();

    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role: "SYSTEM_OPERATOR" });
    const unknown = await authorizeChapterAction(
      session("SYSTEM_OPERATOR"),
      CHAPTER_A,
      "notification.acknowledge",
    );

    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.response.status).toBe(403);
  });
});

describe("global role-default publication authority", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows only the currently active super admin", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role: "SUPER_ADMIN", chapterId: null });
    const result = await authorizePlatformAction(session("SUPER_ADMIN"), "role-defaults.manage");
    expect(result.ok).toBe(true);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    null,
    { ...activeAdmin, role: "SUPER_ADMIN", status: "INACTIVE" },
    { ...activeAdmin, role: "CHAPTER_ADMIN" },
    { ...activeAdmin, role: "LT_MEMBER" },
  ])("rejects a stale super-admin claim against current state %j", async (user) => {
    mockPrisma.user.findUnique.mockResolvedValue(user);
    const result = await authorizePlatformAction(session("SUPER_ADMIN"), "role-defaults.manage");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("rejects anonymous callers without a lookup", async () => {
    const result = await authorizePlatformAction(null, "role-defaults.manage");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
  });
});

describe("live global scoring-rule authority", () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it.each(["SUPER_ADMIN", "CHAPTER_ADMIN", "LT_MEMBER"])("allows current ACTIVE %s read without chapter inference", async (role) => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role, chapterId: null });
    const result = await authorizePlatformAction(session("SUPER_ADMIN"), "scoring-rules.read" as Parameters<typeof authorizePlatformAction>[1]);
    expect(result.ok).toBe(true);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });
  it.each([null, { ...activeAdmin, role: "MEMBER" }, { ...activeAdmin, role: "SUPER_ADMIN", status: "INACTIVE" }, { ...activeAdmin, role: "SUPER_ADMIN", activationPending: true }])("denies stale read claim against current state %j", async (user) => {
    mockPrisma.user.findUnique.mockResolvedValue(user);
    const result = await authorizePlatformAction(session("SUPER_ADMIN"), "scoring-rules.read" as Parameters<typeof authorizePlatformAction>[1]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });
  it("allows only current non-pending ACTIVE SUPER_ADMIN to manage", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role: "SUPER_ADMIN" });
    expect((await authorizePlatformAction(session(), "scoring-rules.manage" as Parameters<typeof authorizePlatformAction>[1])).ok).toBe(true);
    for (const role of ["CHAPTER_ADMIN", "LT_MEMBER", "MEMBER"]) {
      mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role });
      const result = await authorizePlatformAction(session("SUPER_ADMIN"), "scoring-rules.manage" as Parameters<typeof authorizePlatformAction>[1]);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(403);
    }
  });
});

describe("live platform billing and module administration", () => {
  beforeEach(() => vi.clearAllMocks());
  it.each(["billing-settings.read", "billing-settings.manage", "modules.manage"] as const)("allows %s only to current active, non-pending Super Admin", async (action) => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role: "SUPER_ADMIN", activationPending: false });
    expect((await authorizePlatformAction(session(), action as Parameters<typeof authorizePlatformAction>[1])).ok).toBe(true);
    for (const facts of [
      { role: "CHAPTER_ADMIN", status: "ACTIVE", activationPending: false },
      { role: "LT_MEMBER", status: "ACTIVE", activationPending: false },
      { role: "SUPER_ADMIN", status: "INACTIVE", activationPending: false },
      { role: "SUPER_ADMIN", status: "ACTIVE", activationPending: true },
    ]) {
      mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, ...facts });
      const result = await authorizePlatformAction(session("SUPER_ADMIN"), action as Parameters<typeof authorizePlatformAction>[1]);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.response.status).toBe(403);
    }
  });
});

describe("live President meeting completion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role: "LT_MEMBER", memberId: "member-a" });
    mockPrisma.chapter.findUnique.mockResolvedValue(activeChapter);
    mockPrisma.member.findFirst.mockResolvedValue({ id: "member-a", chapterId: CHAPTER_A, status: "ACTIVE" });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([{ updatedAt: new Date("2026-10-03T00:00:00Z"), roleDefinition: { slug: "president", isActive: true, updatedAt: new Date("2026-10-03T00:00:00Z") } }]);
    mockModulePolicy.mockImplementation(async (actor) => ({ ok: true, actor }));
  });
  it("allows the current owned President without requiring Showrunner", async () => {
    expect((await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "meeting.complete" as Parameters<typeof authorizeChapterAction>[2])).ok).toBe(true);
  });
  it("denies Showrunner-only or unlinked LT completion", async () => {
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([{ updatedAt: new Date(), roleDefinition: { slug: "showrunner", isActive: true, updatedAt: new Date() } }]);
    expect((await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "meeting.complete" as Parameters<typeof authorizeChapterAction>[2])).ok).toBe(false);
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role: "LT_MEMBER", memberId: null });
    expect((await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "meeting.complete" as Parameters<typeof authorizeChapterAction>[2])).ok).toBe(false);
  });
  it("retains linked current Chapter Admin completion but denies supporting context", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, memberId: "member-a" });
    expect((await authorizeChapterAction(session(), CHAPTER_A, "meeting.complete" as Parameters<typeof authorizeChapterAction>[2])).ok).toBe(true);
    mockPrisma.chapter.findUnique.mockResolvedValue({ ...activeChapter, id: CHAPTER_B });
    expect((await authorizeChapterAction(session(), CHAPTER_B, "meeting.complete" as Parameters<typeof authorizeChapterAction>[2])).ok).toBe(false);
  });
});

describe("Showrunner assignment capability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockModulePolicy.mockImplementation(async actor => ({ ok: true, actor }));
    mockPrisma.chapter.findUnique.mockResolvedValue(activeChapter);
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeAdmin, role: "LT_MEMBER", memberId: "member-a" });
    mockPrisma.member.findFirst.mockResolvedValue({ id: "member-a", chapterId: CHAPTER_A, status: "ACTIVE" });
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([{ updatedAt: new Date("2026-10-03"), roleDefinition: { slug: "showrunner", isActive: true, updatedAt: new Date("2026-10-03") } }]);
  });
  it("grants assignment management without granting LT-user administration", async () => {
    expect((await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "assignments.manage" as never)).ok).toBe(true);
    const denied = await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "roles.manage");
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.response.status).toBe(403);
  });
  it("does not grant assignment management to an ordinary LT member", async () => {
    mockPrisma.chapterDesignation.findMany.mockResolvedValue([]);
    expect((await authorizeChapterAction(session("LT_MEMBER"), CHAPTER_A, "assignments.manage" as never)).ok).toBe(false);
  });
});
