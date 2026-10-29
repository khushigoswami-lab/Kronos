import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const m = vi.hoisted(() => {
  const log: string[] = [];
  const tx = {
    $queryRaw: vi.fn(async (strings: unknown) => {
      const text = Array.isArray(strings) ? strings.join("?") : String(strings);
      log.push(/FROM "Chapter"/.test(text) ? "lock:Chapter" : /FROM "SlideDefinition"/.test(text) ? "lock:SlideDefinition" : `sql:${text}`);
      return [];
    }),
    slideDefinition: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  };
  return {
    log, tx,
    prisma: { slideDefinition: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() }, $transaction: vi.fn() },
    auth: vi.fn(), authorize: vi.fn(), updateChapterStats: vi.fn(),
    assets: { deleteAssetFiles: vi.fn(async () => ({ failed: [] })), diffAssetPaths: vi.fn(() => []), filterUnreferencedPaths: vi.fn(() => []) },
  };
});
vi.mock("@/lib/prisma", () => ({ prisma: m.prisma }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: m.authorize, authorizeChapterStatsRead: vi.fn() }));
vi.mock("@/lib/stats-change-history", () => ({ updateChapterStats: m.updateChapterStats, updateChapterStatsArchive: vi.fn() }));
vi.mock("@/lib/slide-content-assets", () => m.assets);
import { PUT } from "../route";

const CHAPTER = "chapter-1", SLIDE = "slide-1", ACTOR = "actor-1";
const row = (over: Record<string, unknown> = {}) => ({ id: SLIDE, chapterId: CHAPTER, slideKey: "custom_note", label: "Note slide",
  templateKey: "image_slide", isArchived: false, copyOfSlideId: null, config: {}, ...over });
const allowed = (userId = ACTOR) => ({ ok: true, actor: { userId, chapterId: CHAPTER } });
const put = (body: unknown) => PUT(new NextRequest(`http://localhost/api/chapters/${CHAPTER}/slide-definitions/${SLIDE}`, {
  method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
}), { params: Promise.resolve({ chapterId: CHAPTER, slideId: SLIDE }) });
const FRESH = { image: "/uploads/fresh.png", title: "Fresh" };

beforeEach(() => {
  vi.resetAllMocks();
  m.log.length = 0;
  m.tx.$queryRaw.mockImplementation(async (strings: unknown) => {
    const text = Array.isArray(strings) ? strings.join("?") : String(strings);
    m.log.push(/FROM "Chapter"/.test(text) ? "lock:Chapter" : /FROM "SlideDefinition"/.test(text) ? "lock:SlideDefinition" : `sql:${text}`);
    return [];
  });
  m.assets.deleteAssetFiles.mockImplementation(async () => ({ failed: [] }));
  m.assets.diffAssetPaths.mockImplementation(() => []);
  m.assets.filterUnreferencedPaths.mockImplementation(() => []);
  m.auth.mockResolvedValue({ user: { id: ACTOR } });
  m.authorize.mockImplementation(async () => { m.log.push("authorize"); return allowed(); });
  m.prisma.$transaction.mockImplementation(async (cb: (t: typeof m.tx) => unknown) => cb(m.tx));
  // The unlocked first read (route.ts:93) is deliberately STALE; the locked re-read is fresh.
  m.prisma.slideDefinition.findFirst.mockResolvedValue(row({ config: { image: "/uploads/stale.png" } }));
  m.tx.slideDefinition.findFirst.mockImplementation(async () => { m.log.push("findFirst"); return row({ config: { ...FRESH } }); });
  m.tx.slideDefinition.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => { m.log.push("update"); return { ...row(), ...data }; });
  m.updateChapterStats.mockImplementation(async (_tx: unknown, args: { data: Record<string, unknown> }) => ({ ...row({ slideKey: "slide_28_global_stats" }), ...args.data }));
});

function expectNoWrite() {
  expect(m.tx.slideDefinition.update).not.toHaveBeenCalled();
  expect(m.prisma.slideDefinition.update).not.toHaveBeenCalled();
  expect(m.updateChapterStats).not.toHaveBeenCalled();
}

describe("NOTE-API description-only slide writes", () => {
  it("NOTE-API adds a trimmed note to the fresh locked row", async () => {
    const res = await put({ description: "  VP  " });
    expect(res.status).toBe(200);
    expect((await res.json()).data.config).toEqual({ ...FRESH, description: "VP" });
    expect(m.tx.slideDefinition.update).toHaveBeenCalledTimes(1);
    expect(m.tx.slideDefinition.update).toHaveBeenCalledWith({
      where: { id: SLIDE, chapterId: CHAPTER, isArchived: false, copyOfSlideId: null },
      data: { config: { ...FRESH, description: "VP" }, updatedBy: ACTOR },
    });
    expect(m.tx.slideDefinition.findFirst).toHaveBeenCalledWith({ where: { id: SLIDE, chapterId: CHAPTER } });
    expect(m.prisma.slideDefinition.update).not.toHaveBeenCalled();
    expect(m.prisma.slideDefinition.findMany).not.toHaveBeenCalled();
    expect(m.assets.diffAssetPaths).not.toHaveBeenCalled();
    expect(m.assets.filterUnreferencedPaths).not.toHaveBeenCalled();
    expect(m.assets.deleteAssetFiles).not.toHaveBeenCalled();
  });

  it.each([
    ["new", { ...FRESH, description: "new" }],
    [null, { ...FRESH }],
    ["", { ...FRESH }],
    ["   ", { ...FRESH }],
  ] as const)("NOTE-API replaces or removes only the note (%j)", async (description, expected) => {
    m.tx.slideDefinition.findFirst.mockImplementation(async () => {
      m.log.push("findFirst");
      return row({ config: { ...FRESH, description: "old" } });
    });
    const res = await put({ description });
    expect(res.status).toBe(200);
    const written = (await res.json()).data.config;
    expect(written).toEqual(expected);
    if (description !== "new") {
      expect(Object.hasOwn(written, "description")).toBe(false);
    }
  });

  it.each([
    ["max-2000", "a".repeat(2000), 200],
    ["max-2000-padded", "a".repeat(2000) + "   ", 200],
    ["over-2001", "a".repeat(2001), 400],
  ] as const)("NOTE-API length limit (%s)", async (kind, description, status) => {
    const res = await put({ description });
    expect(res.status).toBe(status);
    const body = await res.json();
    if (status === 200) {
      expect(body.data.config.description).toHaveLength(2000);
    } else {
      expect(body.error).toBe("Validation error");
      expect(m.prisma.$transaction).not.toHaveBeenCalled();
      expectNoWrite();
    }
  });

  it.each([
    ["number", { description: 123 }],
    ["boolean", { description: true }],
    ["object", { description: {} }],
    ["array", { description: [] }],
    ["with-config", { description: "VP", config: { a: 1 } }],
    ["with-label", { description: "VP", label: "X" }],
    ["with-isEnabled", { description: "VP", isEnabled: false }],
    ["with-section", { description: "VP", section: "S" }],
    ["with-templateKey", { description: "VP", templateKey: "t" }],
    ["with-slideType", { description: "VP", slideType: "STATIC" }],
    ["with-masterLayoutId", { description: "VP", masterLayoutId: null }],
    ["with-isArchived", { description: "VP", isArchived: true }],
    ["with-expectedRevision", { description: "VP", expectedRevision: 0 }],
  ] as const)("NOTE-API rejects bad payloads before any transaction (%s)", async (_label, payload) => {
    const res = await put(payload);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Validation error");
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
    expectNoWrite();
  });

  it("NOTE-API denies before database work", async () => {
    m.auth.mockResolvedValueOnce(null);
    m.authorize.mockResolvedValueOnce({ ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) });
    const res1 = await put({ description: "VP" });
    expect(res1.status).toBe(401);
    expect(m.prisma.slideDefinition.findFirst).not.toHaveBeenCalled();
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
    expect(m.authorize).toHaveBeenCalledWith(null, CHAPTER, "ppt.edit");

    m.authorize.mockResolvedValueOnce({ ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) });
    const res2 = await put({ description: "VP" });
    expect(res2.status).toBe(403);
    expect(m.prisma.slideDefinition.findFirst).not.toHaveBeenCalled();
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
    expect(m.authorize).toHaveBeenLastCalledWith(expect.anything(), CHAPTER, "ppt.edit");
  });

  it.each([
    ["not-found", null, 404, { error: "Slide definition not found" }],
    ["archived", row({ isArchived: true }), 409, { code: "SLIDE_ARCHIVED" }],
    ["copy", row({ copyOfSlideId: "root" }), 409, { code: "COPY_FOLLOWS_ORIGINAL", originalId: "root" }],
    ["config-array", row({ config: ["x"] }), 409, { code: "SLIDE_CONFIG_UNEDITABLE" }],
    ["config-string", row({ config: "text" }), 409, { code: "SLIDE_CONFIG_UNEDITABLE" }],
    ["config-number", row({ config: 5 }), 409, { code: "SLIDE_CONFIG_UNEDITABLE" }],
  ] as const)("NOTE-API refuses on the fresh locked row (%s)", async (kind, freshRow, status, expectedBody) => {
    m.tx.slideDefinition.findFirst.mockResolvedValueOnce(freshRow);
    if (kind === "copy") {
      m.tx.slideDefinition.findMany.mockResolvedValueOnce([row({ id: "root", slideKey: "root_key", label: "Root" }), row({ copyOfSlideId: "root" })]);
    }
    const res = await put({ description: "VP" });
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject(expectedBody);
    expectNoWrite();
  });

  it("NOTE-API stored JSON null counts as an empty config", async () => {
    m.tx.slideDefinition.findFirst.mockResolvedValueOnce(row({ config: null }));
    const res = await put({ description: "x" });
    expect(res.status).toBe(200);
    expect((await res.json()).data.config).toEqual({ description: "x" });
  });

  it.each([
    ["happy-path"],
    ["actor-changed"],
    ["access-lost"],
  ] as const)("NOTE-API locks Chapter, then the slide, rechecks the actor, then re-reads (%s)", async (mode) => {
    if (mode === "actor-changed") {
      m.authorize
        .mockImplementationOnce(async () => { m.log.push("authorize"); return allowed(); })
        .mockImplementationOnce(async () => { m.log.push("authorize"); return allowed("someone-else"); });
    } else if (mode === "access-lost") {
      m.authorize
        .mockImplementationOnce(async () => { m.log.push("authorize"); return allowed(); })
        .mockImplementationOnce(async () => { m.log.push("authorize"); return { ok: false, response: Response.json({}, { status: 403 }) }; });
    }
    const res = await put({ description: "VP" });
    if (mode === "happy-path") {
      expect(res.status).toBe(200);
      expect(m.log).toEqual(["authorize", "lock:Chapter", "lock:SlideDefinition", "authorize", "findFirst", "update"]);
    } else {
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("FORBIDDEN");
      expectNoWrite();
      expect(m.tx.slideDefinition.findFirst).not.toHaveBeenCalled();
    }
  });

  it.each([
    ["valid-stats"],
    ["null-stats-config"],
  ] as const)("NOTE-API stats slides go through updateChapterStats in the same transaction (%s)", async (mode) => {
    const statsRow = row({
      slideKey: "slide_28_global_stats",
      config: { hasOverride: true, title: "T", stats: [{ value: "1", label: "Chapters" }] },
    });
    m.prisma.slideDefinition.findFirst.mockResolvedValueOnce(statsRow);
    m.tx.slideDefinition.findFirst.mockResolvedValueOnce(
      mode === "valid-stats" ? statsRow : row({ slideKey: "slide_28_global_stats", config: null }),
    );
    const res = await put({ description: "VP" });
    if (mode === "valid-stats") {
      expect(res.status).toBe(200);
      expect(m.updateChapterStats).toHaveBeenCalledTimes(1);
      expect(m.updateChapterStats.mock.calls[0][0]).toBe(m.tx);
      expect(m.updateChapterStats.mock.calls[0][1]).toMatchObject({
        id: SLIDE,
        chapterId: CHAPTER,
        expectedRevision: undefined,
        actorRef: ACTOR,
        data: {
          config: { hasOverride: true, title: "T", stats: [{ value: "1", label: "Chapters" }], description: "VP" },
          updatedBy: ACTOR,
        },
      });
      expect(m.tx.slideDefinition.update).not.toHaveBeenCalled();
    } else {
      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe("SLIDE_CONFIG_UNEDITABLE");
      expect(m.updateChapterStats).not.toHaveBeenCalled();
    }
  });

  it("NOTE-API general PUT is unchanged", async () => {
    m.prisma.slideDefinition.update.mockResolvedValueOnce(row({ config: { image: "/uploads/b.png" } }));
    const res = await put({ config: { image: "/uploads/b.png" } });
    expect(res.status).toBe(200);
    expect(m.prisma.$transaction).not.toHaveBeenCalled();
    expect(m.prisma.slideDefinition.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ config: { image: "/uploads/b.png" }, updatedBy: ACTOR }),
    }));
    expect(m.assets.diffAssetPaths).toHaveBeenCalledWith({ image: "/uploads/stale.png" }, { image: "/uploads/b.png" });
  });
});
