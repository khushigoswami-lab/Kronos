import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  findTheme: vi.fn(),
  upsertTheme: vi.fn(),
  findAssets: vi.fn(),
  updateAssets: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mocks.authorize,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: mocks.transaction,
    chapterTheme: { findUnique: mocks.findTheme, upsert: mocks.upsertTheme },
    layoutAsset: { findMany: mocks.findAssets, updateMany: mocks.updateAssets },
  },
}));

import { GET, PUT } from "../route";

const chapterId = "theme-route-fixture";
const actor = {
  userId: "theme-route-actor",
  chapterId,
  capabilities: ["ppt.read", "ppt.edit"],
  permissionRevision: "fixture-revision",
};

let storedTheme: Record<string, unknown> | null;

function params() {
  return { params: Promise.resolve({ chapterId }) };
}

function put(body: unknown) {
  return new NextRequest(`http://fixture.test/api/chapters/${chapterId}/theme`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  storedTheme = null;
  mocks.auth.mockResolvedValue({ user: { id: actor.userId } });
  mocks.authorize.mockResolvedValue({ ok: true, actor });
  mocks.findTheme.mockImplementation(async () => storedTheme);
  mocks.findAssets.mockImplementation(async ({ where }: { where: { id: { in: string[] } } }) =>
    where.id.in.map((id) => ({
      id,
      chapterId,
      filename: `${id}.png`,
      sha256: `${id}-hash`,
      publishingScope: "PRIVATE_PPT" as const,
    })),
  );
  mocks.updateAssets.mockResolvedValue({ count: 1 });
  mocks.upsertTheme.mockImplementation(async ({ create, update }: { create: Record<string, unknown>; update: Record<string, unknown> }) => {
    storedTheme = { id: "theme-fixture", ...(storedTheme ?? create), ...(storedTheme ? update : {}) };
    return storedTheme;
  });
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({
    chapterTheme: { findUnique: mocks.findTheme, upsert: mocks.upsertTheme },
    layoutAsset: { findMany: mocks.findAssets, updateMany: mocks.updateAssets },
    // No active named preset in these fixtures (write-through is covered by the theme-presets tests).
    chapterThemePreset: { findFirst: async () => null },
  }));
});

describe("PUT /api/chapters/[chapterId]/theme", () => {
  it("round-trips two owned logos through the live ppt edit/read route contract", async () => {
    const body = {
      logos: [
        { assetId: "asset-1", xIn: 0.5, yIn: 6, widthIn: 1.5, opacity: null },
        { assetId: "asset-2", xIn: 2.5, yIn: 6, widthIn: 1.5, opacity: 0.8 },
      ],
    };

    const putResponse = await PUT(put(body), params());

    expect(putResponse.status).toBe(200);
    expect((await putResponse.json()).data.logos).toHaveLength(2);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
    expect(mocks.updateAssets).toHaveBeenCalledWith({
      where: { id: "asset-1", chapterId, publishingScope: "PRIVATE_PPT" },
      data: { publishingScope: "PUBLIC_CHAPTER_BRANDING" },
    });

    const getResponse = await GET(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/theme`), params());

    expect(getResponse.status).toBe(200);
    expect((await getResponse.json()).data.logos).toHaveLength(2);
    expect(mocks.authorize).toHaveBeenLastCalledWith(expect.anything(), chapterId, "ppt.read");
  });

  it("round-trips timerFontFamily without a database or cached-session dependency", async () => {
    const putResponse = await PUT(put({ timerFontFamily: "Poppins" }), params());

    expect(putResponse.status).toBe(200);
    expect((await putResponse.json()).data.timerFontFamily).toBe("Poppins");

    const getResponse = await GET(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/theme`), params());

    expect(getResponse.status).toBe(200);
    expect((await getResponse.json()).data.timerFontFamily).toBe("Poppins");
    expect(mocks.findAssets).not.toHaveBeenCalled();
  });
});

describe("PUT /api/chapters/[chapterId]/theme settings", () => {
  const getRequest = () => new NextRequest(`http://fixture.test/api/chapters/${chapterId}/theme`);

  it("stores validated settings (defaults filled) and GET returns them", async () => {
    const putResponse = await PUT(put({ settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial" } }), params());

    expect(putResponse.status).toBe(200);
    const expected = {
      chromeMode: "BASE_LAYOUT",
      fontFamily: "Arial",
      pageNumber: null,
      replaceBackgroundAssetIds: [],
      layoutOverrides: {},
      photoShape: null,
      keepOutZones: [],
    };
    expect((await putResponse.json()).data.settings).toEqual(expected);
    expect(mocks.upsertTheme).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ settings: expected }),
      update: expect.objectContaining({ settings: expected }),
    }));

    const getResponse = await GET(getRequest(), params());
    expect((await getResponse.json()).data.settings).toEqual(expected);
  });

  it("does not touch the stored settings when the body omits them", async () => {
    const response = await PUT(put({ timerFontFamily: "Poppins" }), params());

    expect(response.status).toBe(200);
    const args = mocks.upsertTheme.mock.calls[0][0] as { create: Record<string, unknown>; update: Record<string, unknown> };
    expect("settings" in args.create).toBe(false);
    expect("settings" in args.update).toBe(false);
  });

  it("accepts the GET row shape of an unmigrated theme (settings: null) and leaves settings out of the write", async () => {
    // Every pre-existing ChapterTheme row has settings = null, and the editor PUTs the GET row back.
    storedTheme = {
      id: "theme-fixture",
      chapterId,
      colorPrimary: "#3B48AE",
      settings: null,
      updatedAt: "2026-10-01T00:00:00.000Z",
      updatedBy: "someone",
    };
    const row = (await (await GET(getRequest(), params())).json()).data;
    expect(row.settings).toBeNull();

    const response = await PUT(put({ ...row, colorPrimary: "#112233" }), params());

    expect(response.status).toBe(200);
    const args = mocks.upsertTheme.mock.calls[0][0] as { create: Record<string, unknown>; update: Record<string, unknown> };
    expect("settings" in args.create).toBe(false);
    expect("settings" in args.update).toBe(false);
    expect(args.update.colorPrimary).toBe("#112233");
  });

  it("checks the page-number icon and replaced background assets belong to the chapter", async () => {
    mocks.findAssets.mockResolvedValue([]);
    const iconAssetId = "icon-from-another-chapter";
    const missingIcon = await PUT(put({
      settings: {
        pageNumber: {
          xIn: 12, yIn: 7, widthIn: 1, heightIn: 0.4, fontSizePt: 12, color: "#112233",
          iconAssetId, iconXIn: 11, iconYIn: 7, iconWidthIn: 0.4, iconHeightIn: 0.4,
        },
      },
    }), params());
    expect(missingIcon.status).toBe(404);

    const missingBackground = await PUT(put({
      settings: { replaceBackgroundAssetIds: ["background-from-another-chapter"] },
    }), params());
    expect(missingBackground.status).toBe(404);
    expect(mocks.upsertTheme).not.toHaveBeenCalled();
  });

  it("does not look up seed asset ids in the chapter's own assets", async () => {
    const response = await PUT(put({
      settings: { replaceBackgroundAssetIds: ["_seed/kronos-bg"] },
    }), params());

    expect(response.status).toBe(200);
    expect(mocks.findAssets).not.toHaveBeenCalled();
  });

  it("treats settings as replace-only (documented): omitted keys fall back to defaults", async () => {
    storedTheme = { id: "theme-fixture", chapterId, settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial" } };

    const response = await PUT(put({ settings: { fontFamily: "Poppins" } }), params());

    expect(response.status).toBe(200);
    expect((await response.json()).data.settings).toEqual({
      chromeMode: "LEGACY",
      fontFamily: "Poppins",
      pageNumber: null,
      replaceBackgroundAssetIds: [],
      layoutOverrides: {},
      photoShape: null,
      keepOutZones: [],
    });
  });

  it("round-trips photoShape and keepOutZones through PUT and GET", async () => {
    const zones = [
      { xIn: 0.2, yIn: 0.1, widthIn: 4.4, heightIn: 1.3 },
      { xIn: 9.1, yIn: 0.1, widthIn: 4.1, heightIn: 1.1 },
    ];
    const putResponse = await PUT(
      put({ settings: { chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: zones } }),
      params(),
    );

    expect(putResponse.status).toBe(200);
    expect(mocks.upsertTheme).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ settings: expect.objectContaining({ photoShape: "rect", keepOutZones: zones }) }),
      update: expect.objectContaining({ settings: expect.objectContaining({ photoShape: "rect", keepOutZones: zones }) }),
    }));
    expect((await putResponse.json()).data.settings).toMatchObject({ photoShape: "rect", keepOutZones: zones });
    const getResponse = await GET(getRequest(), params());
    expect((await getResponse.json()).data.settings).toMatchObject({ photoShape: "rect", keepOutZones: zones });
  });

  it("rejects a keep-out zone outside the slide, a bad photoShape or more than 10 zones with 400 before any write", async () => {
    mocks.upsertTheme.mockClear();
    const zone = { xIn: 0.2, yIn: 0.1, widthIn: 4, heightIn: 1 };
    const bodies = [
      { keepOutZones: [{ ...zone, xIn: 12, widthIn: 3 }] },
      { keepOutZones: [{ ...zone, heightIn: 0 }] },
      { keepOutZones: Array.from({ length: 11 }, () => zone) },
      { photoShape: "circle" },
    ];
    for (const settings of bodies) {
      const response = await PUT(put({ settings }), params());
      expect(response.status).toBe(400);
    }
    expect(mocks.upsertTheme).not.toHaveBeenCalled();
  });

  it("rejects invalid settings with 400 before any write", async () => {
    const response = await PUT(put({ settings: { chromeMode: "FANCY" } }), params());

    expect(response.status).toBe(400);
    expect(mocks.upsertTheme).not.toHaveBeenCalled();
  });

  it("accepts the new timer shapes and keeps rect and circle valid", async () => {
    for (const timerShape of ["rect", "circle", "rounded", "snip-top-left"]) {
      const response = await PUT(put({ timerShape }), params());
      expect(response.status).toBe(200);
    }
    expect((await PUT(put({ timerShape: "triangle" }), params())).status).toBe(400);
  });
});
