import { beforeEach, expect, it, vi } from "vitest";
import { canGeneratePpt } from "../ppt-generate-access";

const db = vi.hoisted(() => ({
  chapter: { findUnique: vi.fn() }, user: { findUnique: vi.fn() },
  userChapterAccess: { findUnique: vi.fn() }, member: { findFirst: vi.fn() },
  chapterDesignation: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("../chapter-module-action", () => ({ enforceChapterModulePolicy: async (actor: unknown) => ({ ok: true, actor }) }));
import { authorizeChapterAction } from "../chapter-action";

const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
beforeEach(() => vi.clearAllMocks());
it.each([
  { role: "CHAPTER_ADMIN", active: false, grant: "none", expected: true },
  { role: "SUPER_ADMIN", active: false, grant: "none", expected: true },
  { role: "LT_MEMBER", active: true, grant: "designation", expected: true },
  { role: "LT_MEMBER", active: true, grant: "/showrunner", expected: true },
  { role: "LT_MEMBER", active: true, grant: " showrunner/ ", expected: true },
  { role: "LT_MEMBER", active: false, grant: "/showrunner", expected: false },
  { role: "LT_MEMBER", active: false, grant: "designation", expected: false },
  { role: "LT_MEMBER", active: true, grant: "/showrunner/decks", expected: false },
  { role: "LT_MEMBER", active: true, grant: "none", expected: false },
])("header predicate and live generation authorization agree: %j", async ({ role, active, grant, expected }) => {
  const allowedPages = grant.startsWith("/") || grant.includes("showrunner/") ? [grant] : [];
  const designations = grant === "designation" ? ["showrunner"] : [];
  db.user.findUnique.mockResolvedValue({ id: "user", role, status: "ACTIVE", chapterId,
    memberId: "member", allowedPages, updatedAt: new Date(0) });
  db.chapter.findUnique.mockResolvedValue({ id: chapterId, status: "ACTIVE" });
  db.member.findFirst.mockResolvedValue(active ? { id: "member", chapterId, status: "ACTIVE" } : null);
  db.chapterDesignation.findMany.mockResolvedValue(designations.map(slug => ({
    updatedAt: new Date(0), roleDefinition: { slug, isActive: true, updatedAt: new Date(0) },
  })));
  const result = await authorizeChapterAction({ user: { id: "user", role, chapterId } } as never, chapterId, "ppt.generate");
  expect(result.ok).toBe(expected);
  expect(canGeneratePpt({ role, memberId: "member", pptMemberActive: active, allowedPages, designations })).toBe(expected);
  if (role === "LT_MEMBER") expect(db.member.findFirst).toHaveBeenCalledWith({
    where: { id: "member", chapterId, status: "ACTIVE" }, select: { id: true, chapterId: true, status: true },
  });
});
