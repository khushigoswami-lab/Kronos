import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { interludeRevision } from "@/lib/ppt/presentation-interludes";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  findChapter: vi.fn(),
  findSlides: vi.fn(),
  txFindChapter: vi.fn(),
  txFindSlides: vi.fn(),
  updateChapter: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorize,
  pptAuthErrorResponse: (authorization: { status: number; error: string }) =>
    NextResponse.json({ error: authorization.error }, { status: authorization.status }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: mocks.findChapter, update: mocks.updateChapter },
    slideDefinition: { findMany: mocks.findSlides },
    $transaction: mocks.transaction,
  },
}));

import { GET, PUT } from "../route";

const chapterId = "chapter-a";
const params = { params: Promise.resolve({ chapterId }) };
const staticId = "11111111-1111-4111-8111-111111111111";
const foreignStaticId = "22222222-2222-4222-8222-222222222222";

function request(body: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/presentation-interludes`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function staticDefinition(overrides: Record<string, unknown> = {}) {
  return {
    id: staticId,
    slideKey: "slide_custom_break",
    label: "Chapter break",
    slideType: "STATIC",
    templateKey: "image_slide",
    isEnabled: true,
    isArchived: false,
    config: { image: `${process.cwd()}/public/images/bni-logo.png` },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "stale-admin", role: "SUPER_ADMIN" } });
  mocks.authorize.mockResolvedValue({
    ok: true,
    chapterId,
    actor: { userId: "live-editor", chapterId, capabilities: ["ppt.read", "ppt.edit"] },
  });
  mocks.findChapter.mockResolvedValue({ settings: {} });
  mocks.findSlides.mockResolvedValue([]);
  mocks.txFindChapter.mockResolvedValue({ settings: {} });
  mocks.txFindSlides.mockResolvedValue([]);
  mocks.updateChapter.mockImplementation(async ({ data }: { data: { settings: unknown } }) => ({ settings: data.settings }));
  mocks.transaction.mockImplementation(async (callback: (tx: {
    chapter: { findUnique: typeof mocks.txFindChapter; update: typeof mocks.updateChapter };
    slideDefinition: { findMany: typeof mocks.txFindSlides };
  }) => Promise<unknown>) =>
    callback({
      chapter: { findUnique: mocks.txFindChapter, update: mocks.updateChapter },
      slideDefinition: { findMany: mocks.txFindSlides },
    }),
  );
});

describe("presentation interludes chapter API", () => {
  it("uses ppt.read before reading configuration or choices", async () => {
    mocks.authorize.mockResolvedValueOnce({ ok: false, status: 403, error: "Forbidden" });

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${chapterId}/presentation-interludes`),
      params,
    );

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.read");
    expect(mocks.findChapter).not.toHaveBeenCalled();
    expect(mocks.findSlides).not.toHaveBeenCalled();
  });

  it("returns legacy defaults, a raw-field revision, lane-scoped builtins, and eligible static choices", async () => {
    mocks.findChapter.mockResolvedValueOnce({ settings: { unrelated: { retained: true } } });
    mocks.findSlides.mockResolvedValueOnce([
      staticDefinition(),
      staticDefinition({ id: foreignStaticId, config: {}, label: "Missing media" }),
      staticDefinition({ id: "33333333-3333-4333-8333-333333333333", slideType: "DATA_DRIVEN" }),
    ]);

    const response = await GET(
      new NextRequest(`http://localhost/api/chapters/${chapterId}/presentation-interludes`),
      params,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      configuration: { version: 1 },
      revision: interludeRevision({ unrelated: { retained: true } }),
      choices: [
        { source: { kind: "power_slots" }, label: "Power Slots", lanes: ["weekly"] },
        { source: { kind: "fastest_finger_first" }, label: "Fastest Finger First", lanes: ["rnt"] },
        {
          source: { kind: "static_slide", slideDefinitionId: staticId },
          label: "Chapter break",
          lanes: ["weekly", "rnt"],
        },
      ],
    });
    expect(mocks.findSlides).toHaveBeenCalledWith({
      where: {
        chapterId,
        slideType: "STATIC",
        isEnabled: true,
        isArchived: false,
        templateKey: { in: ["image_slide", "video"] },
      },
      select: {
        id: true,
        slideKey: true,
        label: true,
        slideType: true,
        templateKey: true,
        isEnabled: true,
        isArchived: true,
        config: true,
      },
      orderBy: [{ displayOrder: "asc" }, { id: "asc" }],
    });
  });

  it("requires ppt.edit before parsing or beginning a save transaction", async () => {
    mocks.authorize.mockResolvedValueOnce({ ok: false, status: 403, error: "Forbidden" });

    const response = await PUT(request({ configuration: { version: 1 }, ifMatch: "0".repeat(64) }), params);

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects a builtin source in the wrong presentation lane before transaction work", async () => {
    const response = await PUT(request({
      configuration: { version: 1, rnt: [{ kind: "power_slots" }] },
      ifMatch: "0".repeat(64),
    }), params);

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("hides a cross-chapter static source and leaves settings unchanged", async () => {
    const settings = { unrelated: "keep" };
    mocks.txFindChapter.mockResolvedValueOnce({ settings });
    mocks.txFindSlides.mockResolvedValueOnce([]);

    const response = await PUT(request({
      configuration: { version: 1, weekly: [{ kind: "static_slide", slideDefinitionId: foreignStaticId }] },
      ifMatch: interludeRevision(settings),
    }), params);

    expect(response.status).toBe(404);
    expect(mocks.txFindSlides).toHaveBeenCalledWith({
      where: { chapterId, id: { in: [foreignStaticId] } },
      select: {
        id: true,
        slideKey: true,
        label: true,
        slideType: true,
        templateKey: true,
        isEnabled: true,
        isArchived: true,
        config: true,
      },
    });
    expect(mocks.updateChapter).not.toHaveBeenCalled();
  });

  it("rejects a chapter-owned static choice when it no longer has required media", async () => {
    const settings = { unrelated: "keep" };
    mocks.txFindChapter.mockResolvedValueOnce({ settings });
    mocks.txFindSlides.mockResolvedValueOnce([staticDefinition({ config: {} })]);

    const response = await PUT(request({
      configuration: { version: 1, weekly: [{ kind: "static_slide", slideDefinitionId: staticId }] },
      ifMatch: interludeRevision(settings),
    }), params);

    expect(response.status).toBe(400);
    expect(mocks.updateChapter).not.toHaveBeenCalled();
  });

  it('omits a missing physical upload and refuses saving it without touching settings', async () => {
    const definition = staticDefinition({config:{image:'/uploads/slide-content/owned-nonexistent-interlude-test.png'}});
    mocks.findSlides.mockResolvedValueOnce([definition]);
    const get = await GET(new NextRequest(`http://localhost/api/chapters/${chapterId}/presentation-interludes`),params);
    expect((await get.json()).choices).toHaveLength(2);
    mocks.txFindSlides.mockResolvedValueOnce([definition]);
    const put = await PUT(request({configuration:{version:1,weekly:[{kind:'static_slide',slideDefinitionId:staticId}]},ifMatch:interludeRevision({})}),params);
    expect(put.status).toBe(400);
    expect(mocks.updateChapter).not.toHaveBeenCalled();
  });

  it("returns conflict for a stale presentationInterludes revision without updating settings", async () => {
    const settings = { presentationInterludes: { version: 1, weekly: [] }, unrelated: "keep" };
    const stale = interludeRevision({ presentationInterludes: { version: 1 }, unrelated: "keep" });
    mocks.txFindChapter.mockResolvedValueOnce({ settings });

    const response = await PUT(request({ configuration: { version: 1, rnt: [] }, ifMatch: stale }), params);

    expect(response.status).toBe(409);
    expect(mocks.txFindSlides).not.toHaveBeenCalled();
    expect(mocks.updateChapter).not.toHaveBeenCalled();
  });

  it("deletes only the canonical legacy field and preserves all unrelated settings", async () => {
    const settings = {
      unrelated: { nested: true },
      settingsTabVisibility: { presentations: false },
      presentationInterludes: { version: 1, weekly: [] },
    };
    mocks.txFindChapter.mockResolvedValueOnce({ settings });

    const response = await PUT(request({
      configuration: { version: 1 },
      ifMatch: interludeRevision(settings),
    }), params);

    expect(response.status).toBe(200);
    expect(mocks.updateChapter).toHaveBeenCalledWith({
      where: { id: chapterId },
      data: {
        settings: {
          unrelated: { nested: true },
          settingsTabVisibility: { presentations: false },
        },
      },
      select: { settings: true },
    });
    await expect(response.json()).resolves.toEqual({
      configuration: { version: 1 },
      revision: interludeRevision({
        unrelated: { nested: true },
        settingsTabVisibility: { presentations: false },
      }),
    });
  });

  it("retries one serializable P2034 conflict and keeps the guarded save result", async () => {
    const settings = { unrelated: "keep" };
    mocks.txFindChapter.mockResolvedValue({ settings });
    mocks.transaction.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError(
      "serialization conflict",
      { code: "P2034", clientVersion: "test" },
    ));

    const response = await PUT(request({
      configuration: { version: 1, weekly: [] },
      ifMatch: interludeRevision(settings),
    }), params);

    expect(response.status).toBe(200);
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
    expect(mocks.updateChapter).toHaveBeenCalledWith({
      where: { id: chapterId },
      data: { settings: { unrelated: "keep", presentationInterludes: { version: 1, weekly: [] } } },
      select: { settings: true },
    });
  });
});
