import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => {
  const model = () => ({ findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), create: vi.fn(), update: vi.fn(), upsert: vi.fn() });
  return { auth: vi.fn(), moduleState: "ACTIVE", fetch: vi.fn(), readFile: vi.fn(), writeFile: vi.fn(), mkdir: vi.fn(),
    db: { user: model(), chapter: model(), member: model(), chapterDesignation: model(), userChapterAccess: model(),
      chapterPptDraft: model(), layoutAsset: model(), meetingBuild: model() } };
});
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.db }));
vi.mock("@/lib/billing/module-entitlements", () => ({ loadChapterModuleEntitlements: vi.fn(async () => ({ modules: [{
  key: "ppt", state: mocks.moduleState, provenance: "k62-fixture", currentPeriodStart: new Date("2026-10-01"), currentPeriodEnd: new Date("2026-11-01"),
}] })) }));
// Simulate only renderer/storage I/O, retaining real route, auth and ownership logic.
vi.mock("node:fs/promises", () => ({ readFile: mocks.readFile, writeFile: mocks.writeFile, mkdir: mocks.mkdir }));
vi.mock("@/lib/ppt/private-layout-assets", () => ({
  ensurePrivateLayoutAssetCopy: async () => ({ destinationPath: "/synthetic-k62/source.mp4" }),
  privateLayoutAssetUrl: (chapterId: string, id: string) => `/api/chapters/${chapterId}/ppt-assets/${id}`,
  privateLayoutAssetRoot: () => "/synthetic-k62",
  resolvePrivateLayoutAssetPath: (_paths: unknown, _chapterId: string, filename: string) => `/synthetic-k62/${filename}`,
}));

import { GET as getDraft, PUT as putDraft } from "../chapters/[chapterId]/ppt-draft/route";
import { POST as countdown } from "../chapters/[chapterId]/countdown-video/route";
import { GET as getScheduling, PATCH as patchScheduling } from "../chapters/[chapterId]/scheduling/route";
import { GET as getChapter } from "../chapters/[chapterId]/route";
import { POST as startBuild } from "../chapters/[chapterId]/meeting-builds/route";
import { PATCH as patchBuild } from "../chapters/[chapterId]/meeting-builds/[buildId]/route";

const chapterId = "11111111-1111-4111-8111-111111111111";
const foreignId = "22222222-2222-4222-8222-222222222222";
const assetId = "33333333-3333-4333-8333-333333333333";
const stamp = new Date("2026-10-18T00:00:00Z");
const actors = [
  { name: "showrunner", role: "LT_MEMBER", slugs: ["showrunner"] },
  { name: "showrunner+extended-lt", role: "LT_MEMBER", slugs: ["showrunner", "extended-lt"] },
  { name: "restricted-grant LT", role: "LT_MEMBER", slugs: [], pages: ["/showrunner"] },
  { name: "Chapter Admin", role: "CHAPTER_ADMIN", slugs: [] },
  { name: "Super Admin", role: "SUPER_ADMIN", slugs: [] },
] as const;
function setup(actor: typeof actors[number]) {
  mocks.auth.mockResolvedValue({ user: { id: "k62-actor", role: actor.role, chapterId } });
  mocks.db.user.findUnique.mockResolvedValue({ id: "k62-actor", role: actor.role, chapterId,
    memberId: actor.role === "LT_MEMBER" ? "k62-member" : null, status: "ACTIVE", activationPending: false,
    allowedPages: "pages" in actor ? actor.pages : [], updatedAt: stamp });
  mocks.db.chapterDesignation.findMany.mockResolvedValue(actor.slugs.map(slug => ({ updatedAt: stamp, roleDefinition: { slug, isActive: true, updatedAt: stamp } })));
}
function context(target = chapterId) { return { params: Promise.resolve({ chapterId: target, buildId: "k62-build" }) }; }
function request(path: string, method: string, body?: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/${path}`, { method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
}
const validCountdown = { assetId, duration: 30, timerStyle: "countdown", timerPosition: "bottom-right", timerSize: "large", timerBar: true, timerShape: "rectangle" };
function record(actor: string, method: string, path: string, status: number, variant: string) {
  console.info("K62_ROUTE_RESULT " + JSON.stringify({ actor, method, path: `/api/chapters/[chapterId]${path ? `/${path}` : ""}`, status, variant, test: `${actor}: ${variant}` }));
}

// These tests catch removal of tenant/asset/revision/module checks after the
// newly widened presentation permission. External renderer output is synthetic.
describe("K62 changed routes: positive responses and secondary guards", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.moduleState = "ACTIVE";
    const chapter = { id: chapterId, status: "ACTIVE", settings: {}, updatedAt: stamp, activeMasterLayoutId: "k62-layout", activeLayoutSnapshot: { version: 1 }, slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30" };
    mocks.db.chapter.findUnique.mockResolvedValue(chapter);
    mocks.db.chapter.findFirst.mockResolvedValue(chapter);
    mocks.db.member.findFirst.mockResolvedValue({ id: "k62-member", chapterId, status: "ACTIVE" });
    mocks.db.userChapterAccess.findUnique.mockResolvedValue(null);
    mocks.db.chapterPptDraft.findUnique.mockResolvedValue(null);
    mocks.db.chapterPptDraft.updateMany.mockResolvedValue({ count: 1 });
    mocks.db.layoutAsset.findMany.mockResolvedValue([{ id: assetId }]);
    mocks.db.layoutAsset.findFirst.mockImplementation(async ({ where }) => where.chapterId === chapterId && where.id === assetId
      ? { id: assetId, chapterId, filename: "source.mp4", originalName: "source.mp4", mimeType: "video/mp4", sha256: "a".repeat(64) } : null);
    mocks.db.layoutAsset.findUnique.mockResolvedValue(null);
    mocks.db.layoutAsset.create.mockImplementation(async ({ data }) => ({ id: "k62-output", ...data }));
    mocks.readFile.mockResolvedValue(Buffer.from("synthetic source bytes"));
    mocks.mkdir.mockResolvedValue(undefined);
    mocks.writeFile.mockResolvedValue(undefined);
    mocks.fetch.mockImplementation(async (url: string) => url.endsWith("/countdown-video")
      ? Response.json({ filename: "countdown_1234abcd.mp4" }) : new Response(Buffer.from("synthetic rendered bytes")));
    vi.stubGlobal("fetch", mocks.fetch);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  for (const actor of actors) {
    it(`${actor.name}: countdown returns a private asset with simulated renderer I/O`, async () => {
      setup(actor);
      const response = await countdown(request("countdown-video", "POST", validCountdown), context());
      expect(response.status).toBe(201);
      const { asset } = await response.json();
      expect(asset).toMatchObject({ chapterId, createdBy: "k62-actor", url: `/api/chapters/${chapterId}/ppt-assets/k62-output` });
      expect(mocks.db.layoutAsset.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: assetId, chapterId } }));
      expect(mocks.writeFile.mock.calls[0][1]).toEqual(Buffer.from("synthetic rendered bytes"));
      record(actor.name, "POST", "countdown-video", response.status, "positive handler with simulated renderer I/O");
    });
    it(`${actor.name}: countdown refuses another chapter's asset before rendering`, async () => {
      setup(actor);
      const response = await countdown(request("countdown-video", "POST", { ...validCountdown, assetId: foreignId }), context());
      expect(response.status).toBe(404);
      expect(mocks.fetch).not.toHaveBeenCalled();
      expect(mocks.db.layoutAsset.create).not.toHaveBeenCalled();
    });
    it(`${actor.name}: countdown refuses untrusted renderer filenames before persistence`, async () => {
      setup(actor);
      mocks.fetch.mockResolvedValueOnce(Response.json({ filename: "../untrusted.mp4" }));
      expect((await countdown(request("countdown-video", "POST", validCountdown), context())).status).toBe(502);
      expect(mocks.writeFile).not.toHaveBeenCalled();
      expect(mocks.db.layoutAsset.create).not.toHaveBeenCalled();
    });
    it(`${actor.name}: draft persists owned assets with actor attribution`, async () => {
      setup(actor);
      const payload = { slides: { welcome: { image: `/api/chapters/${chapterId}/ppt-assets/${assetId}` } }, enabled: { welcome: true } };
      const response = await putDraft(request("ppt-draft", "PUT", { revision: 2, payload }), context());
      expect(response.status).toBe(200);
      // K6.1 adds top-level warnings; payload and every other response key stay exact.
      const draft = await response.json();
      expect(draft).toEqual({ revision: 3, payload, ...("warnings" in draft ? { warnings: draft.warnings } : {}) });
      expect(mocks.db.layoutAsset.findMany).toHaveBeenCalledWith({ where: { chapterId, id: { in: [assetId] } }, select: { id: true } });
      expect(mocks.db.chapterPptDraft.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { chapterId, revision: 2 }, data: expect.objectContaining({ updatedByUserId: "k62-actor", payloadJson: payload }) }));
      record(actor.name, "PUT", "ppt-draft", response.status, "owned-asset positive");
    });
    for (const invalid of ["foreign asset", "missing asset", "revision conflict"] as const) {
      it(`${actor.name}: draft rejects ${invalid} without overwriting`, async () => {
        setup(actor);
        const payload = { slides: { welcome: { image: `/api/chapters/${invalid === "foreign asset" ? foreignId : chapterId}/ppt-assets/${assetId}` } }, enabled: {} };
        if (invalid === "missing asset") mocks.db.layoutAsset.findMany.mockResolvedValue([]);
        if (invalid === "revision conflict") mocks.db.chapterPptDraft.updateMany.mockResolvedValue({ count: 0 });
        const response = await putDraft(request("ppt-draft", "PUT", { revision: 2, payload }), context());
        expect(response.status).toBe(invalid === "revision conflict" ? 409 : 400);
        if (invalid !== "revision conflict") expect(mocks.db.chapterPptDraft.updateMany).not.toHaveBeenCalled();
        expect(mocks.db.chapterPptDraft.create).not.toHaveBeenCalled();
      });
    }
  }

  for (const actor of actors.slice(0, 3)) {
    it(`${actor.name}: grace PPT permits draft read and private countdown response`, async () => {
      setup(actor);
      mocks.moduleState = "GRACE";
      expect((await getDraft(request("ppt-draft", "GET"), context())).status).toBe(200);
      expect((await countdown(request("countdown-video", "POST", validCountdown), context())).status).toBe(201);
    });
    for (const endpoint of ["draft read", "draft write", "countdown"] as const) {
      it(`${actor.name}: ${endpoint} denies expired PPT despite stale presentation session`, async () => {
        setup(actor);
        mocks.moduleState = "EXPIRED";
        const response = endpoint === "draft read" ? await getDraft(request("ppt-draft", "GET"), context())
          : endpoint === "draft write" ? await putDraft(request("ppt-draft", "PUT", { revision: 0, payload: { slides: {}, enabled: {} } }), context())
          : await countdown(request("countdown-video", "POST", validCountdown), context());
        expect(response.status).toBe(403);
        expect(await response.json()).toMatchObject({ code: "MODULE_REQUIRED" });
        expect(mocks.db.chapterPptDraft.findUnique).not.toHaveBeenCalled();
        expect(mocks.db.chapterPptDraft.updateMany).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
      });
    }
  }
  for (const actor of actors.slice(3)) {
    it(`${actor.name}: original manager draft/countdown access survives absent PPT subscription`, async () => {
      setup(actor);
      mocks.moduleState = "EXPIRED";
      expect((await getDraft(request("ppt-draft", "GET"), context())).status).toBe(200);
      expect((await countdown(request("countdown-video", "POST", validCountdown), context())).status).toBe(201);
    });
    it(`${actor.name}: scheduling update retains manager authority and response`, async () => {
      setup(actor);
      mocks.db.chapter.update.mockResolvedValue({ slipCutoffDayOffset: -2, slipCutoffTimeOfDay: "20:30" });
      const response = await patchScheduling(request("scheduling", "PATCH", { slipCutoffDayOffset: -2, slipCutoffTimeOfDay: "20:30" }), context());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ data: { slipCutoffDayOffset: -2, slipCutoffTimeOfDay: "20:30" } });
      expect(mocks.db.chapter.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: chapterId }, data: { slipCutoffDayOffset: -2, slipCutoffTimeOfDay: "20:30" } }));
      record(actor.name, "PATCH", "scheduling", response.status, "manager scheduling write");
    });
  }

  for (const actor of actors.slice(0, 3)) {
  for (const failure of ["foreign chapter", "inactive user", "activation pending", "inactive chapter"] as const) {
    for (const endpoint of ["draft read", "draft write", "countdown", "chapter metadata", "scheduling read", "scheduling write", "build start", "build transition"] as const) {
      it(`${actor.name}: ${endpoint} refuses ${failure} before protected action`, async () => {
        setup(actor);
        const live = await mocks.db.user.findUnique();
        mocks.db.user.findUnique.mockResolvedValue({ ...live, ...(failure === "foreign chapter" ? { chapterId: foreignId }
          : failure === "inactive user" ? { status: "INACTIVE" } : failure === "activation pending" ? { activationPending: true } : {}) });
        if (failure === "inactive chapter") mocks.db.chapter.findUnique.mockResolvedValue({ id: chapterId, status: "INACTIVE", settings: {}, updatedAt: stamp });
        const response = endpoint === "draft read" ? await getDraft(request("ppt-draft", "GET"), context())
          : endpoint === "draft write" ? await putDraft(request("ppt-draft", "PUT", { revision: 0, payload: { slides: {}, enabled: {} } }), context())
          : endpoint === "countdown" ? await countdown(request("countdown-video", "POST", validCountdown), context())
          : endpoint === "chapter metadata" ? await getChapter(request("", "GET"), context())
          : endpoint === "scheduling read" ? await getScheduling(request("scheduling", "GET"), context())
          : endpoint === "scheduling write" ? await patchScheduling(request("scheduling", "PATCH", { slipCutoffDayOffset: -2 }), context())
          : endpoint === "build start" ? await startBuild(request("meeting-builds", "POST", { meetingDate: "2026-10-21" }), context())
          : await patchBuild(request("meeting-builds/k62-build", "PATCH", { status: "READY" }), context());
        expect(response.status).toBe(failure === "inactive chapter" ? 404 : 403);
        expect(mocks.db.chapterPptDraft.updateMany).not.toHaveBeenCalled();
        expect(mocks.db.chapter.update).not.toHaveBeenCalled();
        expect(mocks.db.meetingBuild.upsert).not.toHaveBeenCalled();
        expect(mocks.db.meetingBuild.update).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
      });
    }
  }
  }
  for (const actor of actors.slice(0, 3)) {
    for (const failure of ["inactive member", "revoked grant"] as const) {
      it(`${actor.name}: presentation fallback denies ${failure} despite stale cookie`, async () => {
        setup(actor);
        mocks.auth.mockResolvedValue({ user: { id: "k62-actor", role: "SUPER_ADMIN", allowedPages: ["/showrunner"], designations: ["showrunner", "extended-lt"] } });
        if (failure === "inactive member") mocks.db.member.findFirst.mockResolvedValue(null);
        else {
          const live = await mocks.db.user.findUnique();
          mocks.db.user.findUnique.mockResolvedValue({ ...live, allowedPages: [] });
          mocks.db.chapterDesignation.findMany.mockResolvedValue([]);
        }
        expect((await getDraft(request("ppt-draft", "GET"), context())).status).toBe(403);
        expect((await putDraft(request("ppt-draft", "PUT", { revision: 0, payload: { slides: {}, enabled: {} } }), context())).status).toBe(403);
        expect((await countdown(request("countdown-video", "POST", validCountdown), context())).status).toBe(403);
        expect((await patchBuild(request("meeting-builds/k62-build", "PATCH", { status: "READY" }), context())).status).toBe(403);
        expect(mocks.db.chapterPptDraft.updateMany).not.toHaveBeenCalled();
        expect(mocks.db.meetingBuild.update).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
      });
    }
  }
  for (const actor of actors.slice(0, 3)) {
    it(`${actor.name}: build transition refuses foreign build ID`, async () => {
      setup(actor);
      mocks.db.meetingBuild.findFirst.mockResolvedValue(null);
      const response = await patchBuild(request("meeting-builds/k62-build", "PATCH", { status: "READY" }), context());
      expect(response.status).toBe(404);
      expect(mocks.db.meetingBuild.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { chapterId, id: "k62-build" } }));
      expect(mocks.db.meetingBuild.update).not.toHaveBeenCalled();
    });
  }
});
