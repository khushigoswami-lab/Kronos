// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const memberId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const protectedId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ordinaryId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const designationId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const inactiveMemberId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const fixture = vi.hoisted(() => ({ role: "LT_MEMBER", slug: "showrunner", rows: [] as Record<string, unknown>[], protectedSlug: "president", liveRole: null as string | null, liveShowrunner: true, writes: vi.fn(), raw: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "actor", role: "LT_MEMBER" } }) }));
vi.mock("@/lib/authorization/chapter-module-action", () => ({ enforceChapterModulePolicy: async (actor: unknown) => ({ ok: true, actor }) }));
vi.mock("@/lib/prisma", () => {
  const roles = () => [ { id: protectedId, chapterId, name: "Protected", slug: fixture.protectedSlug, isActive: true }, { id: ordinaryId, chapterId, name: "Presenter", slug: "presenter", isActive: true } ];
  const tx = {
    user: { findUnique: async () => ({ id: "actor", role: fixture.liveRole ?? fixture.role, status: "ACTIVE", activationPending: false, chapterId, memberId, allowedPages: [] }) },
    member: { findFirst: async () => ({ id: memberId }) },
    $queryRaw: async (strings: TemplateStringsArray) => {
      const query = strings.join("?"); fixture.raw(query);
      if (query.includes('FROM "ChapterDesignation"')) return fixture.rows;
      if (query.includes('FROM "RoleDefinition"')) return roles();
      if (query.includes('FROM "Member"')) return [{ id: memberId, status: "ACTIVE" }, { id: inactiveMemberId, status: "INACTIVE" }];
      return [{ id: chapterId, status: "ACTIVE" }];
    },
    chapterDesignation: {
      count: async () => fixture.liveShowrunner ? 1 : 0,
      create: async () => { fixture.writes("create"); return { id: "created" }; },
      update: async () => { fixture.writes("update"); },
      delete: async () => { fixture.writes("delete"); },
      findFirst: async () => ({ memberId }), findUnique: async () => null,
    },
    roleAssignmentEvent: { createMany: async () => undefined },
  };
  return { prisma: {
    user: { findUnique: async () => ({ id: "actor", role: fixture.role, status: "ACTIVE", chapterId, memberId, allowedPages: [], updatedAt: new Date("2026-10-16") }) },
    chapter: { findUnique: async () => ({ id: chapterId, status: "ACTIVE", settings: {} }) },
    member: { findFirst: async () => ({ id: memberId, chapterId, status: "ACTIVE" }) },
    chapterDesignation: { findMany: async (query: { select?: { roleDefinition?: unknown } }) => query.select?.roleDefinition ? [{ updatedAt: new Date("2026-10-16"), roleDefinition: { slug: fixture.slug, isActive: true, updatedAt: new Date("2026-10-16") } }] : fixture.rows, findUniqueOrThrow: async () => ({ id: designationId }) },
    $transaction: async (callback: (db: typeof tx) => unknown) => callback(tx),
  } };
});
import { POST, DELETE } from "../route";
import { POST as createUser } from "../../lt-users/route";
import { PATCH as editUser, DELETE as deleteUser } from "../../lt-users/[userId]/route";
import { POST as resetPassword } from "../../lt-users/[userId]/reset-password/route";
const params = { params: Promise.resolve({ chapterId, userId: "some-user" }) };
const request = (body: unknown) => new NextRequest("http://fixture/designations", { method: "POST", body: JSON.stringify(body) });
const saved = () => ({ id: designationId, chapterId, memberId, roleDefinitionId: protectedId, title: null, isPrimary: false, order: 0 });
const desired = (roleDefinitionId = ordinaryId) => ({ memberId, roleDefinitionId, title: null, isPrimary: false, order: 0 });
beforeEach(() => { fixture.role = "LT_MEMBER"; fixture.liveRole = null; fixture.liveShowrunner = true; fixture.slug = "showrunner"; fixture.protectedSlug = "president"; fixture.rows = []; vi.clearAllMocks(); });

describe("Showrunner assignment routes and protected holders", () => {
  it("saves an ordinary assignment through the live assignments capability", async () => {
    expect((await POST(request({ assignments: [desired()] }), params)).status).toBe(200);
    expect(fixture.writes).toHaveBeenCalledWith("create");
  });
  it.each(["showrunner", "president", "vp", "vice-president"])("denies adding protected %s holder via bulk and legacy single routes", async slug => {
    fixture.protectedSlug = slug;
    for (const body of [{ assignments: [desired(protectedId)] }, desired(protectedId)]) {
      expect((await POST(request(body), params)).status).toBe(403);
      expect(fixture.writes).not.toHaveBeenCalled();
    }
  });
  it("denies removing an omitted protected holder from a replacement save", async () => {
    fixture.rows = [saved()];
    expect((await POST(request({ assignments: [desired()] }), params)).status).toBe(403);
    expect(fixture.writes).not.toHaveBeenCalled();
  });
  it("denies the explicit protected-holder delete variant", async () => {
    fixture.rows = [saved()];
    expect((await DELETE(request({ designationId }), params)).status).toBe(403);
    expect(fixture.writes).not.toHaveBeenCalled();
  });
  it("denies repurposing a protected designation ID for an ordinary role", async () => {
    fixture.rows = [saved()];
    expect((await POST(request({ assignments: [{ ...desired(), id: designationId }] }), params)).status).toBe(403);
    expect(fixture.writes).not.toHaveBeenCalled();
  });
  it("retains protected holders during unrelated assignment saves", async () => {
    fixture.rows = [saved()];
    expect((await POST(request({ assignments: [{ ...desired(protectedId), id: designationId }, desired()] }), params)).status).toBe(200);
    expect(fixture.writes.mock.calls).toEqual([["create"]]);
  });
  it("retains legacy id-less protected holders during unrelated saves", async () => {
    fixture.rows = [saved()];
    expect((await POST(request({ assignments: [desired(protectedId), desired()] }), params)).status).toBe(200);
    expect(fixture.writes.mock.calls).toEqual([["create"]]);
  });
  it("keeps protected holder edits available to Chapter Admin", async () => {
    fixture.role = "CHAPTER_ADMIN"; fixture.rows = [saved()];
    expect((await POST(request({ assignments: [] }), params)).status).toBe(200);
    expect(fixture.writes).toHaveBeenCalledWith("delete");
  });
  it.each([createUser, editUser, deleteUser, resetPassword])("keeps LT-user mutation and password reset admin-only", async handler => {
    expect((await handler(request({}), params)).status).toBe(403);
    expect(fixture.raw).not.toHaveBeenCalled();
  });
});


describe("designation transaction authority races", () => {
  it("rejects a revoked Showrunner grant after route authorization", async () => {
    fixture.liveShowrunner = false;
    expect((await POST(request({ assignments: [desired()] }), params)).status).toBe(403);
    expect(fixture.writes).not.toHaveBeenCalled();
  });
  it("does not trust an old admin proof for protected holder removal", async () => {
    fixture.role = "CHAPTER_ADMIN"; fixture.liveRole = "LT_MEMBER"; fixture.rows = [saved()];
    expect((await POST(request({ assignments: [] }), params)).status).toBe(403);
    expect(fixture.writes).not.toHaveBeenCalled();
  });
});

describe("next K3.1 and K3.6 composition", () => {
  it("retains inactive ordinary and protected holders while saving an unrelated active assignment", async () => {
    const protectedHolder = { ...desired(protectedId), id: designationId, memberId: inactiveMemberId };
    const ordinaryHolder = { ...desired(), id: "11111111-1111-4111-8111-111111111111", memberId: inactiveMemberId, title: "Retained" };
    fixture.rows = [protectedHolder, ordinaryHolder].map(row => ({ ...row, chapterId }));
    expect((await POST(request({ assignments: [protectedHolder, ordinaryHolder, desired()] }), params)).status).toBe(200);
    expect(fixture.writes.mock.calls).toEqual([["create"]]);
  });
  it("still rejects omission of an inactive protected holder", async () => {
    fixture.rows = [{ ...saved(), memberId: inactiveMemberId }];
    expect((await POST(request({ assignments: [desired()] }), params)).status).toBe(403);
    expect(fixture.writes).not.toHaveBeenCalled();
  });
  it("does not permit a new inactive ordinary holder", async () => {
    expect((await POST(request({ assignments: [{ ...desired(), memberId: inactiveMemberId }] }), params)).status).toBe(409);
    expect(fixture.writes).not.toHaveBeenCalled();
  });
});
