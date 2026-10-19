/// <reference types="vite/client" />
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => {
  const model = () => ({ findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), findFirst: vi.fn(), findMany: vi.fn<(query?: { select?: unknown }) => Promise<unknown[]>>().mockResolvedValue([]),
    count: vi.fn(async () => 0), aggregate: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), upsert: vi.fn() });
  return { auth: vi.fn(), db: {
    user: model(), chapter: model(), member: model(), chapterDesignation: model(), userChapterAccess: model(),
    chapterPptDraft: model(), meetingBuild: model(), profileSubmission: model(), roleDefinition: model(),
    presentation: model(), chapterTheme: model(), chapterThemePreset: model(), slideDefinition: model(), pptSequence: model(),
    roleAssignmentEvent: model(), $queryRaw: vi.fn(), $transaction: vi.fn(),
  } };
});
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.db }));
vi.mock("@/lib/billing/module-entitlements", () => ({
  loadChapterModuleEntitlements: vi.fn(async () => ({ modules: [{ key: "ppt", state: "ACTIVE", provenance: "k62-fixture", currentPeriodStart: new Date("2026-10-01"), currentPeriodEnd: new Date("2026-11-01") }] })),
}));

const chapterId = "11111111-1111-4111-8111-111111111111";
const stamp = new Date("2026-10-18T00:00:00Z");
const prefix = "chapters/[chapterId]/";
const endpoints = [
  { file: `${prefix}ppt-draft`, method: "GET", success: 200 },
  { file: `${prefix}ppt-draft`, method: "PUT", success: 200, body: { revision: 0, payload: { slides: {}, enabled: {} } } },
  { file: `${prefix}countdown-video`, method: "POST", success: 400, body: {}, gateOnly: true },
  { file: `${prefix}meeting-builds`, method: "POST", success: 201, body: { meetingDate: "2026-10-21" } },
  { file: `${prefix}meeting-builds/[buildId]`, method: "PATCH", success: 200, body: { status: "READY" } },
  { file: `${prefix}role-definitions`, method: "GET", success: 200, ltRead: true },
  { file: `${prefix}designations`, method: "GET", success: 200, ltRead: true },
  { file: `${prefix}designations`, method: "POST", success: 400, body: {}, gateOnly: true },
  { file: `${prefix}role-definitions`, method: "POST", success: 400, body: {}, gateOnly: true },
  { file: `${prefix}role-definitions`, method: "POST", success: 201, body: { name: "K62 Speaker", allowMultiple: true, frequency: "WEEKLY" }, validRole: true },
  { file: `${prefix}role-definitions`, method: "POST", success: 201, body: { name: "Showrunner", allowMultiple: false, frequency: "TENURE" }, protectedRole: true },
  { file: `${prefix}role-definitions/[roleId]`, method: "PUT", success: 400, body: { name: 0 }, gateOnly: true },
  { file: `${prefix}profile-submissions`, method: "GET", success: 200, ltRead: true },
  { file: `${prefix}profile-submissions/[id]`, method: "PUT", success: 200, body: { action: "reject", rejectReason: "K62 synthetic fixture" }, profilePolicy: true },
  { file: `${prefix}theme`, method: "GET", success: 200 },
  { file: `${prefix}ppt-layout-option`, method: "GET", success: 200 },
  { file: `${prefix}ppt-setup`, method: "GET", success: 200 },
  { file: `${prefix}slide-sections`, method: "GET", success: 200 },
  { file: "presentations", method: "GET", success: 200 },
  { file: "presentations", method: "POST", success: 201, body: { name: "K62 fixture" } },
  { file: "ppt/auto-generate", method: "POST", success: 404, body: { chapterId, meetingDate: "2026-10-21", themePresetId: "22222222-2222-4222-8222-222222222222" }, gateOnly: true },
] as const;
const actors = [
  { name: "showrunner", role: "LT_MEMBER", slugs: ["showrunner"], permitted: true },
  { name: "showrunner+extended-lt", role: "LT_MEMBER", slugs: ["showrunner", "extended-lt"], permitted: true },
  { name: "restricted-grant LT", role: "LT_MEMBER", slugs: [], permitted: true, pages: ["/showrunner"] },
  { name: "plain LT", role: "LT_MEMBER", slugs: [], permitted: false },
  { name: "Chapter Admin", role: "CHAPTER_ADMIN", slugs: [], permitted: true },
  { name: "Super Admin", role: "SUPER_ADMIN", slugs: [], permitted: true },
  { name: "anonymous", role: "LT_MEMBER", slugs: [], permitted: false },
  { name: "inactive user", role: "LT_MEMBER", slugs: ["showrunner"], permitted: false },
  { name: "revoked designation", role: "LT_MEMBER", slugs: [], permitted: false },
] as const;
type Handler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
const loaders = import.meta.glob<Record<string, Handler>>(["../**/route.ts", "!../**/stats/**", "!../**/central-stats/**", "!../internal/**", "!../public/**"]);
const routes: Record<string, Record<string, Handler>> = {};

describe("K62 presentation server routes", () => {
  beforeAll(async () => {
    for (const { file } of endpoints) if (!routes[file]) routes[file] = await loaders[`../${file}/route.ts`]();
  }, 120_000);
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.db.chapter.findUnique.mockResolvedValue({ id: chapterId, status: "ACTIVE", settings: { profileReviewApprovalRoles: ["showrunner"] }, updatedAt: stamp });
    mocks.db.chapter.findUniqueOrThrow.mockResolvedValue({ id: chapterId, settings: {} });
    mocks.db.userChapterAccess.findUnique.mockResolvedValue(null);
    mocks.db.chapterPptDraft.findUnique.mockResolvedValue(null);
    mocks.db.chapterPptDraft.updateMany.mockResolvedValue({ count: 1 });
    mocks.db.chapterTheme.findUnique.mockResolvedValue(null);
    mocks.db.chapterThemePreset.findFirst.mockResolvedValue(null);
    const build = { id: "k62-build", chapterId, meetingDate: stamp, status: "READY", startedAt: stamp, readyAt: stamp, reviewedAt: null, createdAt: stamp, updatedAt: stamp };
    mocks.db.meetingBuild.findUnique.mockResolvedValue(null);
    mocks.db.meetingBuild.findFirst.mockResolvedValue({ id: "k62-build", status: "BUILDING" });
    mocks.db.meetingBuild.upsert.mockResolvedValue({ ...build, status: "BUILDING" });
    mocks.db.meetingBuild.update.mockResolvedValue(build);
    mocks.db.profileSubmission.findFirst.mockResolvedValue({ id: "k62-submission", memberProfile: { memberId: "k62-member" } });
    mocks.db.profileSubmission.update.mockResolvedValue({ id: "k62-submission", status: "REJECTED" });
    mocks.db.presentation.create.mockImplementation(async ({ data }) => ({ id: "k62-presentation", ...data }));
    mocks.db.$transaction.mockImplementation(async callback => callback(mocks.db));
    mocks.db.$queryRaw.mockResolvedValue([{ id: chapterId, status: "ACTIVE" }]);
    mocks.db.roleDefinition.aggregate.mockResolvedValue({ _max: { displayOrder: 0 } });
    let storedRole: Record<string, unknown> = {};
    mocks.db.roleDefinition.create.mockImplementation(async ({ data }) => {
      storedRole = { id: "k62-role", ...data, slideMappings: [] };
      return storedRole;
    });
    mocks.db.roleDefinition.findUniqueOrThrow.mockImplementation(async () => storedRole);
    mocks.db.roleAssignmentEvent.create.mockResolvedValue({ id: "k62-event" });
  });

  for (const actor of actors) {
    for (const endpoint of endpoints) {
      const detail = "protectedRole" in endpoint ? "protects authority-bearing roles" : "validRole" in endpoint ? "creates presentation role" : "gateOnly" in endpoint ? "checks authorization before validation" : "returns permitted presentation response";
      it(`${actor.name}: ${endpoint.method} /api/${endpoint.file} ${detail}`, async () => {
        const pages = "pages" in actor ? actor.pages : [];
        mocks.auth.mockResolvedValue(actor.name === "anonymous" ? null : { user: { id: "k62-actor", role: actor.role, chapterId, memberId: actor.role === "LT_MEMBER" ? "k62-member" : null, allowedPages: pages, designations: actor.slugs, planKeys: ["ppt"] } });
        mocks.db.user.findUnique.mockResolvedValue({ id: "k62-actor", role: actor.role, chapterId, memberId: actor.role === "LT_MEMBER" ? "k62-member" : null, allowedPages: pages, status: actor.name === "inactive user" ? "INACTIVE" : "ACTIVE", activationPending: false, updatedAt: stamp });
        mocks.db.member.findFirst.mockResolvedValue({ id: "k62-member", chapterId, status: "ACTIVE" });
        mocks.db.chapterDesignation.findMany.mockImplementation(async query => query?.select ? actor.slugs.map(slug => ({ updatedAt: stamp, roleDefinition: { slug, isActive: true, updatedAt: stamp } })) : []);
        mocks.db.chapterDesignation.count.mockResolvedValue(actor.slugs.some(slug => slug === "showrunner") ? 1 : 0);
        const body = "body" in endpoint ? endpoint.body : undefined;
        const request = new NextRequest(`http://localhost/api/${endpoint.file.replace("[chapterId]", chapterId)}?chapterId=${chapterId}`, { method: endpoint.method, ...(body ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}) });
        let permitted = actor.permitted;
        if ("ltRead" in endpoint && actor.name !== "anonymous" && actor.name !== "inactive user") permitted = true;
        if ("profilePolicy" in endpoint && actor.name === "restricted-grant LT") permitted = false;
        if ("protectedRole" in endpoint) permitted = actor.role === "CHAPTER_ADMIN" || actor.role === "SUPER_ADMIN";
        const response = await routes[endpoint.file][endpoint.method](request, { params: Promise.resolve({ chapterId, id: "k62-submission", buildId: "k62-build", roleId: "k62-role" }) });
        expect(response.status).toBe(actor.name === "anonymous" ? 401 : permitted ? endpoint.success : 403);
        if (!permitted) {
          if (!("protectedRole" in endpoint && actor.permitted)) expect(mocks.db.$transaction).not.toHaveBeenCalled();
          expect(mocks.db.roleDefinition.create).not.toHaveBeenCalled();
          expect(mocks.db.chapterPptDraft.updateMany).not.toHaveBeenCalled();
          expect(mocks.db.meetingBuild.upsert).not.toHaveBeenCalled();
          expect(mocks.db.profileSubmission.update).not.toHaveBeenCalled();
        }
        if ("validRole" in endpoint && permitted) expect(await response.clone().json()).toMatchObject({ data: { name: "K62 Speaker", slug: "k62-speaker", chapterId } });
        console.info("K62_ROUTE_RESULT " + JSON.stringify({ actor: actor.name, method: endpoint.method, path: `/api/${endpoint.file}`, status: response.status, gateOnly: "gateOnly" in endpoint && permitted, variant: "protectedRole" in endpoint ? "protected authority role" : "validRole" in endpoint ? "presentation role" : "default", test: `${actor.name}: ${endpoint.method} /api/${endpoint.file} ${detail}` }));
      });
    }
  }
});
