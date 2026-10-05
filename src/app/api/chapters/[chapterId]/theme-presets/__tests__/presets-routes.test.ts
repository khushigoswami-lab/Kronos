import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/prisma", async () => {
  const { fakeThemeDb } = await import("@/lib/ppt/__tests__/fake-theme-db");
  return { prisma: fakeThemeDb.client };
});

import { fakeThemeDb } from "@/lib/ppt/__tests__/fake-theme-db";
import { GET as listPresets, POST as createPreset } from "../route";
import { GET as getPreset, PATCH as patchPreset, DELETE as deletePreset } from "../[presetId]/route";
import { POST as activatePreset } from "../[presetId]/activate/route";
import { PUT as putTheme } from "../../theme/route";

const chapterId = "chapter-a";
const otherChapterId = "chapter-b";
const actor = { userId: "actor-a", chapterId, capabilities: ["ppt.read", "ppt.edit"], permissionRevision: "rev" };

function json(method: string, url: string, body?: unknown) {
  return new NextRequest(`http://fixture.test${url}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const base = `/api/chapters/${chapterId}/theme-presets`;
const listParams = () => ({ params: Promise.resolve({ chapterId }) });
const itemParams = (presetId: string, chapter = chapterId) => ({ params: Promise.resolve({ chapterId: chapter, presetId }) });
const stampOf = (row: Record<string, unknown>) => (row.updatedAt as Date).toISOString();

async function create(name: string, extra: Record<string, unknown> = {}) {
  const response = await createPreset(json("POST", base, { name, ...extra }), listParams());
  return { response, body: await response.json() };
}

beforeEach(() => {
  vi.clearAllMocks();
  fakeThemeDb.reset();
  mocks.auth.mockResolvedValue({ user: { id: actor.userId } });
  mocks.authorize.mockResolvedValue({ ok: true, actor });
});

describe("GET /theme-presets", () => {
  it("lists the active preset first, then by name, with ISO timestamps and no brand", async () => {
    fakeThemeDb.addPreset({ chapterId, name: "Zeta" });
    fakeThemeDb.addPreset({ chapterId, name: "Alpha" });
    fakeThemeDb.addPreset({ chapterId, name: "Middle", isActive: true });
    fakeThemeDb.addPreset({ chapterId: otherChapterId, name: "Foreign" });

    const response = await listPresets(json("GET", base), listParams());

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.map((p: { name: string }) => p.name)).toEqual(["Middle", "Alpha", "Zeta"]);
    expect(body.data[0]).toEqual({
      id: expect.any(String),
      name: "Middle",
      isActive: true,
      updatedAt: expect.stringMatching(/^2026-10-05T/),
    });
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.read");
  });

  it("returns the authorization response untouched when ppt.read is denied", async () => {
    mocks.authorize.mockResolvedValueOnce({ ok: false, response: new Response("{}", { status: 403 }) });
    const response = await listPresets(json("GET", base), listParams());
    expect(response.status).toBe(403);
  });
});

describe("POST /theme-presets", () => {
  it("copies the current ChapterTheme row as a brand, never activates, and requires ppt.edit", async () => {
    fakeThemeDb.theme = {
      id: "theme-1",
      chapterId,
      colorPrimary: "#3B48AE",
      timerShape: "circle",
      headerEnabled: false,
      logoAssetId: null,
      logos: null,
      settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial" },
      updatedAt: new Date(),
      updatedBy: "someone",
    };

    const { response, body } = await create("  From Current  ");

    expect(response.status).toBe(201);
    expect(body.data.name).toBe("From Current");
    expect(body.data.isActive).toBe(false);
    expect(body.data.brand).toMatchObject({
      colorPrimary: "#3B48AE",
      timerShape: "circle",
      headerEnabled: false,
      settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial", pageNumber: null, replaceBackgroundAssetIds: [], layoutOverrides: {}, photoShape: null, keepOutZones: [] },
    });
    expect(body.data.brand).not.toHaveProperty("id");
    expect(body.data.brand).not.toHaveProperty("chapterId");
    expect(body.data.brand).not.toHaveProperty("updatedBy");
    expect(fakeThemeDb.presets.every((p) => p.isActive === false)).toBe(true);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
  });

  it("copies another preset's brand when fromPresetId is given", async () => {
    const source = fakeThemeDb.addPreset({ chapterId, name: "Source", brand: { colorPrimary: "#112233", settings: { chromeMode: "BASE_LAYOUT" } } });
    fakeThemeDb.theme = { id: "t", chapterId, colorPrimary: "#FFFFFF", settings: null };

    const { response, body } = await create("Copy", { fromPresetId: source.id });

    expect(response.status).toBe(201);
    expect(body.data.brand.colorPrimary).toBe("#112233");
    expect(body.data.brand.settings.chromeMode).toBe("BASE_LAYOUT");
  });

  it("starts from defaults (LEGACY settings) when there is no row and no source preset", async () => {
    const { response, body } = await create("Blank");

    expect(response.status).toBe(201);
    expect(body.data.brand.settings).toEqual({
      chromeMode: "LEGACY",
      fontFamily: null,
      pageNumber: null,
      replaceBackgroundAssetIds: [],
      layoutOverrides: {},
      photoShape: null,
      keepOutZones: [],
    });
  });

  it("a preset made from the current theme keeps photoShape and keepOutZones", async () => {
    const zones = [{ xIn: 0.2, yIn: 0.1, widthIn: 4.4, heightIn: 1.3 }];
    fakeThemeDb.theme = {
      id: "t",
      chapterId,
      colorPrimary: "#3B48AE",
      headerEnabled: false,
      logoAssetId: null,
      logos: null,
      settings: { chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: zones },
      updatedAt: new Date(),
      updatedBy: "someone",
    };

    const { response, body } = await create("With Zones");

    expect(response.status).toBe(201);
    expect(body.data.brand.settings).toMatchObject({ photoShape: "rect", keepOutZones: zones });
  });

  it("404s a fromPresetId that belongs to another chapter", async () => {
    const foreign = fakeThemeDb.addPreset({ chapterId: otherChapterId, name: "Foreign" });
    const { response } = await create("Copy", { fromPresetId: foreign.id });
    expect(response.status).toBe(404);
    expect(fakeThemeDb.presets).toHaveLength(1);
  });

  it("rejects an empty, blank or over-long name with 400 and a duplicate name with 409", async () => {
    expect((await create("")).response.status).toBe(400);
    expect((await create("   ")).response.status).toBe(400);
    expect((await create("x".repeat(61))).response.status).toBe(400);
    expect((await create("x".repeat(60))).response.status).toBe(201);
    expect((await create("Dup")).response.status).toBe(201);
    expect((await create("Dup")).response.status).toBe(409);
    expect((await create(" Dup ")).response.status).toBe(409);
  });
});

describe("/theme-presets/[presetId]", () => {
  it("GET returns the detail with the brand and 404s a preset of another chapter", async () => {
    const own = fakeThemeDb.addPreset({ chapterId, name: "Own", brand: { colorPrimary: "#112233" } });
    const foreign = fakeThemeDb.addPreset({ chapterId: otherChapterId, name: "Foreign" });

    const ok = await getPreset(json("GET", `${base}/${own.id}`), itemParams(own.id as string));
    expect(ok.status).toBe(200);
    expect((await ok.json()).data.brand.colorPrimary).toBe("#112233");

    const missing = await getPreset(json("GET", `${base}/${foreign.id}`), itemParams(foreign.id as string));
    expect(missing.status).toBe(404);
  });

  it("PATCH renames, replaces the brand, and 409s on a stale expectedUpdatedAt", async () => {
    const preset = fakeThemeDb.addPreset({ chapterId, name: "Old", brand: { colorPrimary: "#111111" } });
    const stamp = stampOf(preset);

    const renamed = await patchPreset(
      json("PATCH", `${base}/${preset.id}`, { name: "New", brand: { colorPrimary: "#222222" }, expectedUpdatedAt: stamp }),
      itemParams(preset.id as string),
    );
    expect(renamed.status).toBe(200);
    const detail = (await renamed.json()).data;
    expect(detail.name).toBe("New");
    expect(detail.brand.colorPrimary).toBe("#222222");
    expect(detail.updatedAt).not.toBe(stamp);

    const stale = await patchPreset(
      json("PATCH", `${base}/${preset.id}`, { name: "Newer", expectedUpdatedAt: stamp }),
      itemParams(preset.id as string),
    );
    expect(stale.status).toBe(409);
    expect(fakeThemeDb.presets[0].name).toBe("New");
  });

  it("PATCH rejects a rename to an existing name with 409", async () => {
    fakeThemeDb.addPreset({ chapterId, name: "Taken" });
    const preset = fakeThemeDb.addPreset({ chapterId, name: "Mine" });

    const response = await patchPreset(
      json("PATCH", `${base}/${preset.id}`, { name: "Taken", expectedUpdatedAt: stampOf(preset) }),
      itemParams(preset.id as string),
    );
    expect(response.status).toBe(409);
  });

  it("PATCH keeps the stored settings when the incoming brand omits them", async () => {
    const preset = fakeThemeDb.addPreset({
      chapterId,
      name: "P",
      brand: { settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial", pageNumber: null, replaceBackgroundAssetIds: [], layoutOverrides: {} } },
    });
    const response = await patchPreset(
      json("PATCH", `${base}/${preset.id}`, { brand: { colorPrimary: "#445566" }, expectedUpdatedAt: stampOf(preset) }),
      itemParams(preset.id as string),
    );
    expect(response.status).toBe(200);
    const detail = (await response.json()).data;
    expect(detail.brand.colorPrimary).toBe("#445566");
    expect(detail.brand.settings.chromeMode).toBe("BASE_LAYOUT");
  });

  it("PATCH saves photoShape and keepOutZones on the preset and, when active, on the ChapterTheme row", async () => {
    const zones = [{ xIn: 0.2, yIn: 0.1, widthIn: 4.4, heightIn: 1.3 }];
    const preset = fakeThemeDb.addPreset({
      chapterId,
      name: "P",
      isActive: true,
      brand: { settings: { chromeMode: "BASE_LAYOUT" } },
    });
    const response = await patchPreset(
      json("PATCH", `${base}/${preset.id}`, {
        brand: { settings: { chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: zones } },
        expectedUpdatedAt: stampOf(preset),
      }),
      itemParams(preset.id as string),
    );
    expect(response.status).toBe(200);
    const detail = (await response.json()).data;
    expect(detail.brand.settings).toMatchObject({ photoShape: "rect", keepOutZones: zones });
    expect(fakeThemeDb.theme?.settings).toMatchObject({ photoShape: "rect", keepOutZones: zones });

    // a later brand that omits settings keeps them
    const again = await patchPreset(
      json("PATCH", `${base}/${preset.id}`, {
        brand: { colorPrimary: "#445566" },
        expectedUpdatedAt: stampOf(fakeThemeDb.presets.find((p) => p.id === preset.id) as Record<string, unknown>),
      }),
      itemParams(preset.id as string),
    );
    expect(again.status).toBe(200);
    expect((await again.json()).data.brand.settings).toMatchObject({ photoShape: "rect", keepOutZones: zones });
  });

  it("PATCH rejects an invalid keep-out zone with 400", async () => {
    const preset = fakeThemeDb.addPreset({ chapterId, name: "P", brand: {} });
    const response = await patchPreset(
      json("PATCH", `${base}/${preset.id}`, {
        brand: { settings: { keepOutZones: [{ xIn: 12, yIn: 0, widthIn: 3, heightIn: 1 }] } },
        expectedUpdatedAt: stampOf(preset),
      }),
      itemParams(preset.id as string),
    );
    expect(response.status).toBe(400);
  });

  it("activating a preset copies photoShape and keepOutZones onto the ChapterTheme row", async () => {
    const zones = [{ xIn: 0.2, yIn: 0.1, widthIn: 4.4, heightIn: 1.3 }];
    const preset = fakeThemeDb.addPreset({
      chapterId,
      name: "LT20",
      brand: { settings: { chromeMode: "BASE_LAYOUT", photoShape: "rect", keepOutZones: zones } },
    });
    fakeThemeDb.theme = { id: "t", chapterId, settings: null };
    const response = await activatePreset(json("POST", `${base}/${preset.id}/activate`), itemParams(preset.id as string));
    expect(response.status).toBe(200);
    expect(fakeThemeDb.theme?.settings).toMatchObject({ photoShape: "rect", keepOutZones: zones });
  });

  it("PATCH on the active preset also writes the brand to the ChapterTheme row", async () => {
    fakeThemeDb.addAsset("logo-1", chapterId);
    const preset = fakeThemeDb.addPreset({ chapterId, name: "Active", isActive: true, brand: { colorPrimary: "#111111" } });
    fakeThemeDb.theme = { id: "t", chapterId, colorPrimary: "#111111", colorAccent: "#999999" };

    const response = await patchPreset(
      json("PATCH", `${base}/${preset.id}`, {
        brand: { colorPrimary: "#3B48AE", logos: [{ assetId: "logo-1", xIn: 1, yIn: 1, widthIn: 1, opacity: null }] },
        expectedUpdatedAt: stampOf(preset),
      }),
      itemParams(preset.id as string),
    );

    expect(response.status).toBe(200);
    expect(fakeThemeDb.theme?.colorPrimary).toBe("#3B48AE");
    // A brand is a full snapshot: a field it does not mention is reset, not kept from the previous theme.
    expect(fakeThemeDb.theme?.colorAccent).toBeNull();
    expect(fakeThemeDb.theme?.logoAssetId).toBe("logo-1");
    expect(fakeThemeDb.assets[0].publishingScope).toBe("PUBLIC_CHAPTER_BRANDING");
  });

  it("PATCH on an inactive preset leaves the ChapterTheme row alone", async () => {
    const preset = fakeThemeDb.addPreset({ chapterId, name: "Idle" });
    fakeThemeDb.theme = { id: "t", chapterId, colorPrimary: "#111111" };
    await patchPreset(
      json("PATCH", `${base}/${preset.id}`, { brand: { colorPrimary: "#3B48AE" }, expectedUpdatedAt: stampOf(preset) }),
      itemParams(preset.id as string),
    );
    expect(fakeThemeDb.theme?.colorPrimary).toBe("#111111");
  });

  it("PATCH checks asset ownership, including the page-number icon and replaced backgrounds (404, nothing written)", async () => {
    const preset = fakeThemeDb.addPreset({ chapterId, name: "P", isActive: true, brand: { colorPrimary: "#111111" } });
    const expectedUpdatedAt = stampOf(preset);
    fakeThemeDb.addAsset("foreign-icon", otherChapterId);
    const pageNumber = {
      xIn: 12, yIn: 7, widthIn: 1, heightIn: 0.4, fontSizePt: 12, color: "#112233",
      iconAssetId: "foreign-icon", iconXIn: 11, iconYIn: 7, iconWidthIn: 0.4, iconHeightIn: 0.4,
    };

    const icon = await patchPreset(
      json("PATCH", `${base}/${preset.id}`, { brand: { settings: { pageNumber } }, expectedUpdatedAt }),
      itemParams(preset.id as string),
    );
    expect(icon.status).toBe(404);

    const background = await patchPreset(
      json("PATCH", `${base}/${preset.id}`, { brand: { settings: { replaceBackgroundAssetIds: ["foreign-bg"] } }, expectedUpdatedAt }),
      itemParams(preset.id as string),
    );
    expect(background.status).toBe(404);
    expect(fakeThemeDb.presets[0].updatedAt).toEqual(preset.updatedAt);
  });

  it("PATCH rejects layoutOverrides pointing at another chapter's, an archived or an unknown master (400)", async () => {
    const preset = fakeThemeDb.addPreset({ chapterId, name: "P" });
    const expectedUpdatedAt = stampOf(preset);
    const from = "11111111-1111-4111-8111-111111111111";
    const foreignMaster = "22222222-2222-4222-8222-222222222222";
    const archivedMaster = "33333333-3333-4333-8333-333333333333";
    const ownMaster = "44444444-4444-4444-8444-444444444444";
    fakeThemeDb.addMaster(foreignMaster, otherChapterId);
    fakeThemeDb.addMaster(archivedMaster, chapterId, true);
    fakeThemeDb.addMaster(ownMaster, chapterId);

    for (const target of [foreignMaster, archivedMaster, "55555555-5555-4555-8555-555555555555"]) {
      const response = await patchPreset(
        json("PATCH", `${base}/${preset.id}`, { brand: { settings: { layoutOverrides: { [from]: target } } }, expectedUpdatedAt }),
        itemParams(preset.id as string),
      );
      expect(response.status).toBe(400);
    }

    const ok = await patchPreset(
      json("PATCH", `${base}/${preset.id}`, { brand: { settings: { layoutOverrides: { [from]: ownMaster } } }, expectedUpdatedAt }),
      itemParams(preset.id as string),
    );
    expect(ok.status).toBe(200);
  });

  it("PATCH 404s a preset of another chapter", async () => {
    const foreign = fakeThemeDb.addPreset({ chapterId: otherChapterId, name: "Foreign" });
    const response = await patchPreset(
      json("PATCH", `${base}/${foreign.id}`, { name: "X", expectedUpdatedAt: stampOf(foreign) }),
      itemParams(foreign.id as string),
    );
    expect(response.status).toBe(404);
  });

  it("DELETE refuses the active preset (409), removes an inactive one (204) and 404s a foreign one", async () => {
    const active = fakeThemeDb.addPreset({ chapterId, name: "Active", isActive: true });
    const idle = fakeThemeDb.addPreset({ chapterId, name: "Idle" });
    const foreign = fakeThemeDb.addPreset({ chapterId: otherChapterId, name: "Foreign" });

    expect((await deletePreset(json("DELETE", `${base}/${active.id}`), itemParams(active.id as string))).status).toBe(409);
    expect((await deletePreset(json("DELETE", `${base}/${foreign.id}`), itemParams(foreign.id as string))).status).toBe(404);
    expect((await deletePreset(json("DELETE", `${base}/${idle.id}`), itemParams(idle.id as string))).status).toBe(204);
    expect(fakeThemeDb.presets.map((p) => p.name).sort()).toEqual(["Active", "Foreign"]);
  });
});

describe("POST /theme-presets/[presetId]/activate", () => {
  it("flips isActive to this preset only and materialises its brand into the ChapterTheme row", async () => {
    fakeThemeDb.addAsset("bg-1", chapterId);
    const lt19 = fakeThemeDb.addPreset({ chapterId, name: "LT19", isActive: true, brand: { colorPrimary: "#C8102E" } });
    const lt20 = fakeThemeDb.addPreset({
      chapterId,
      name: "LT20",
      brand: {
        colorPrimary: "#3B48AE",
        bgAssetId: "bg-1",
        bgEnabled: true,
        bgFit: "fill",
        timerShape: "snip-top-left",
        settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial", pageNumber: null, replaceBackgroundAssetIds: [], layoutOverrides: {} },
      },
    });
    fakeThemeDb.theme = { id: "t", chapterId, colorPrimary: "#C8102E", colorAccent: "#AAAAAA", headerEnabled: false, settings: null };

    const response = await activatePreset(json("POST", `${base}/${lt20.id}/activate`), itemParams(lt20.id as string));

    expect(response.status).toBe(200);
    const detail = (await response.json()).data;
    expect(detail).toMatchObject({ id: lt20.id, name: "LT20", isActive: true });
    expect(fakeThemeDb.presets.find((p) => p.id === lt19.id)?.isActive).toBe(false);
    expect(fakeThemeDb.presets.find((p) => p.id === lt20.id)?.isActive).toBe(true);
    expect(fakeThemeDb.theme).toMatchObject({
      colorPrimary: "#3B48AE",
      bgAssetId: "bg-1",
      bgEnabled: true,
      timerShape: "snip-top-left",
      colorAccent: null,
      headerEnabled: true, // brand does not say otherwise -> the column default, not the old row's false
      settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial" },
      updatedBy: actor.userId,
    });
  });

  it("resets settings to the defaults when the activated brand has none (switching back to a LEGACY theme)", async () => {
    const legacy = fakeThemeDb.addPreset({ chapterId, name: "LT19", brand: { colorPrimary: "#C8102E" } });
    fakeThemeDb.theme = { id: "t", chapterId, settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial" } };

    await activatePreset(json("POST", `${base}/${legacy.id}/activate`), itemParams(legacy.id as string));

    expect((fakeThemeDb.theme?.settings as { chromeMode: string }).chromeMode).toBe("LEGACY");
    expect((fakeThemeDb.theme?.settings as { fontFamily: string | null }).fontFamily).toBeNull();
  });

  it("creates the ChapterTheme row when the chapter has none, promoting the logo like PUT /theme", async () => {
    fakeThemeDb.addAsset("logo-1", chapterId);
    const preset = fakeThemeDb.addPreset({
      chapterId,
      name: "P",
      brand: { logos: [{ assetId: "logo-1", xIn: 1, yIn: 1, widthIn: 1, opacity: null }] },
    });

    const response = await activatePreset(json("POST", `${base}/${preset.id}/activate`), itemParams(preset.id as string));

    expect(response.status).toBe(200);
    expect(fakeThemeDb.theme).toMatchObject({ chapterId, logoAssetId: "logo-1" });
    expect(fakeThemeDb.assets[0].publishingScope).toBe("PUBLIC_CHAPTER_BRANDING");
  });

  it("404s a foreign preset and changes nothing; a missing asset rolls the flip back", async () => {
    const foreign = fakeThemeDb.addPreset({ chapterId: otherChapterId, name: "Foreign" });
    const current = fakeThemeDb.addPreset({ chapterId, name: "Current", isActive: true });
    const broken = fakeThemeDb.addPreset({ chapterId, name: "Broken", brand: { bgAssetId: "deleted-asset" } });

    expect((await activatePreset(json("POST", "/x"), itemParams(foreign.id as string))).status).toBe(404);
    expect((await activatePreset(json("POST", "/x"), itemParams(broken.id as string))).status).toBe(404);
    expect(fakeThemeDb.presets.find((p) => p.id === current.id)?.isActive).toBe(true);
    expect(fakeThemeDb.presets.find((p) => p.id === broken.id)?.isActive).toBe(false);
    expect(fakeThemeDb.theme).toBeNull();
  });
});

describe("PUT /theme write-through", () => {
  it("also updates the active preset's brand in the same write", async () => {
    const active = fakeThemeDb.addPreset({ chapterId, name: "Active", isActive: true, brand: { colorPrimary: "#111111" } });
    const idle = fakeThemeDb.addPreset({ chapterId, name: "Idle", brand: { colorPrimary: "#222222" } });

    const response = await putTheme(
      json("PUT", `/api/chapters/${chapterId}/theme`, { colorPrimary: "#3B48AE", settings: { chromeMode: "BASE_LAYOUT" } }),
      listParams(),
    );

    expect(response.status).toBe(200);
    const stored = fakeThemeDb.presets.find((p) => p.id === active.id)!;
    expect(stored.brand).toMatchObject({ colorPrimary: "#3B48AE", settings: { chromeMode: "BASE_LAYOUT" } });
    expect(stored.updatedBy).toBe(actor.userId);
    expect(fakeThemeDb.presets.find((p) => p.id === idle.id)?.brand).toEqual({ colorPrimary: "#222222" });
  });

  it("writes nothing to presets when there is no active preset", async () => {
    const idle = fakeThemeDb.addPreset({ chapterId, name: "Idle", brand: { colorPrimary: "#222222" } });
    await putTheme(json("PUT", `/api/chapters/${chapterId}/theme`, { colorPrimary: "#3B48AE" }), listParams());
    expect(fakeThemeDb.presets.find((p) => p.id === idle.id)?.brand).toEqual({ colorPrimary: "#222222" });
  });

  it("rejects settings.layoutOverrides to another chapter's master with 400 and writes nothing", async () => {
    const foreignMaster = "22222222-2222-4222-8222-222222222222";
    fakeThemeDb.addMaster(foreignMaster, otherChapterId);

    const response = await putTheme(
      json("PUT", `/api/chapters/${chapterId}/theme`, {
        settings: { layoutOverrides: { "11111111-1111-4111-8111-111111111111": foreignMaster } },
      }),
      listParams(),
    );

    expect(response.status).toBe(400);
    expect(fakeThemeDb.theme).toBeNull();
  });
});
