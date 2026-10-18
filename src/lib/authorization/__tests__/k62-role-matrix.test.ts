import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  chapter: { findUnique: vi.fn() },
  member: { findFirst: vi.fn() },
  chapterDesignation: { findMany: vi.fn() },
  userChapterAccess: { findUnique: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/billing/module-entitlements", () => ({
  loadChapterModuleEntitlements: vi.fn(async () => ({ modules: [{
    key: "ppt", state: "ACTIVE", provenance: "k62-fixture",
    currentPeriodStart: new Date("2026-10-01"), currentPeriodEnd: new Date("2026-11-01"),
  }] })),
}));

import { authorizeChapterAction, authorizePlatformAction, type ChapterAction, type PlatformAction } from "../chapter-action";

const chapterId = "11111111-1111-4111-8111-111111111111";
const stamp = new Date("2026-10-18T00:00:00Z");
const cases = [
  { name: "showrunner", slugs: ["showrunner"], role: "LT_MEMBER", write: true },
  { name: "showrunner+extended-lt", slugs: ["showrunner", "extended-lt"], role: "LT_MEMBER", write: true },
  { name: "restricted-grant LT", slugs: [], role: "LT_MEMBER", pages: ["/showrunner"], write: true },
  { name: "plain LT", slugs: [], role: "LT_MEMBER", write: false },
  { name: "Chapter Admin", slugs: [], role: "CHAPTER_ADMIN", write: true },
  { name: "Super Admin", slugs: [], role: "SUPER_ADMIN", write: true },
  { name: "anonymous", slugs: [], role: "LT_MEMBER", write: false },
  { name: "inactive user", slugs: ["showrunner"], role: "LT_MEMBER", write: false },
  { name: "inactive member", slugs: ["showrunner"], role: "LT_MEMBER", write: false },
  { name: "revoked designation", slugs: [], role: "LT_MEMBER", write: false },
  { name: "inactive designation", slugs: ["showrunner"], role: "LT_MEMBER", write: false },
  { name: "revoked page grant", slugs: [], role: "LT_MEMBER", write: false },
  { name: "activation pending", slugs: ["showrunner"], role: "LT_MEMBER", write: false },
] as const;

function setup(actor: typeof cases[number]) {
  db.user.findUnique.mockResolvedValue({
    id: "k62-actor", role: actor.role, chapterId,
    memberId: actor.role === "LT_MEMBER" ? "k62-member" : null,
    status: actor.name === "inactive user" ? "INACTIVE" : "ACTIVE",
    activationPending: actor.name === "activation pending",
    allowedPages: "pages" in actor ? actor.pages : [], updatedAt: stamp,
  });
  db.member.findFirst.mockResolvedValue(actor.name === "inactive member" ? null : {
    id: "k62-member", chapterId, status: "ACTIVE",
  });
  db.chapterDesignation.findMany.mockResolvedValue(actor.slugs.map(slug => ({
    updatedAt: stamp, roleDefinition: { slug, isActive: actor.name !== "inactive designation", updatedAt: stamp },
  })));
  // Stale JWT deliberately claims broader access. Live DB facts must win.
  return actor.name === "anonymous" ? null : { user: {
    id: "k62-actor", role: "SUPER_ADMIN", allowedPages: ["/showrunner", "/settings"], designations: ["showrunner"],
  } };
}

async function status(result: Awaited<ReturnType<typeof authorizeChapterAction>>) {
  return result.ok ? 200 : result.response.status;
}

describe("K62 live role matrix", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.chapter.findUnique.mockResolvedValue({ id: chapterId, status: "ACTIVE", settings: {}, updatedAt: stamp });
    db.userChapterAccess.findUnique.mockResolvedValue(null);
  });

  for (const actor of cases) {
    describe(actor.name, () => {
      it.each<ChapterAction>(["roles.manage", "settings.manage", "billing.manage", "credentials.read", "chapter.manage"])("denies privileged %s unless live admin", async action => {
        const session = setup(actor);
        const admin = actor.role === "CHAPTER_ADMIN" || actor.role === "SUPER_ADMIN";
        expect(await status(await authorizeChapterAction(session, chapterId, action)))
          .toBe(actor.name === "anonymous" ? 401 : admin ? 200 : 403);
      });

      it.each<ChapterAction>(["ppt.generate", "ppt.read", "ppt.edit", "seating.edit", "assignments.manage"])("presentation %s follows live Showrunner grant", async action => {
        expect(await status(await authorizeChapterAction(setup(actor), chapterId, action)))
          .toBe(actor.name === "anonymous" ? 401 : actor.write ? 200 : 403);
      });

      it("meeting.build.edit follows live Showrunner grant", async () => {
        expect(await status(await authorizeChapterAction(setup(actor), chapterId, "meeting.build.edit")))
          .toBe(actor.name === "anonymous" ? 401 : actor.write ? 200 : 403);
      });

      it("profile approval retains default VP policy", async () => {
        const admin = actor.role === "CHAPTER_ADMIN" || actor.role === "SUPER_ADMIN";
        expect(await status(await authorizeChapterAction(setup(actor), chapterId, "profile.review.approve")))
          .toBe(actor.name === "anonymous" ? 401 : admin ? 200 : 403);
      });

      it("profile approval honors explicit Showrunner designation policy", async () => {
        db.chapter.findUnique.mockResolvedValue({ id: chapterId, status: "ACTIVE", settings: { profileReviewApprovalRoles: ["showrunner"] }, updatedAt: stamp });
        const admin = actor.role === "CHAPTER_ADMIN" || actor.role === "SUPER_ADMIN";
        const designated = actor.name === "showrunner" || actor.name === "showrunner+extended-lt";
        expect(await status(await authorizeChapterAction(setup(actor), chapterId, "profile.review.approve")))
          .toBe(actor.name === "anonymous" ? 401 : admin || designated ? 200 : 403);
      });

      it.each<PlatformAction>(["users.read", "users.manage", "role-defaults.manage", "billing-settings.read", "billing-settings.manage", "modules.manage", "page-plan-map.manage"])("platform %s requires live Super Admin", async action => {
        expect(await status(await authorizePlatformAction(setup(actor), action)))
          .toBe(actor.name === "anonymous" ? 401 : actor.role === "SUPER_ADMIN" ? 200 : 403);
      });
    });
  }

  it("a revoked supporting chapter grant denies presentation despite stale session", async () => {
    const session = setup(cases[0]);
    db.user.findUnique.mockResolvedValue({ id: "k62-actor", role: "LT_MEMBER", chapterId: "foreign-chapter", memberId: "k62-member", status: "ACTIVE", activationPending: false, allowedPages: ["/showrunner"], updatedAt: stamp });
    expect(await status(await authorizeChapterAction(session, chapterId, "ppt.edit"))).toBe(403);
  });

  it("an independent /showrunner page grant without a designation permits meeting.build.edit but never settings.manage", async () => {
    const session = setup(cases[2]);
    expect(await status(await authorizeChapterAction(session, chapterId, "meeting.build.edit"))).toBe(200);
    expect(await status(await authorizeChapterAction(session, chapterId, "settings.manage"))).toBe(403);
  });
});
