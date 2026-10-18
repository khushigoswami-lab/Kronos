import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
const mockAuthorize = vi.hoisted(() => vi.fn());
const mockSlideCount = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mockAuthorize,
  pptAuthErrorResponse: (authorization: { status: number; error: string }) =>
    NextResponse.json({ error: authorization.error }, { status: authorization.status }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    slideDefinition: {
      count: mockSlideCount,
      updateMany: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn((args) => args),
    },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}));

import { GET, POST, PATCH, DELETE } from "../route";
import { computeLayoutRevision } from "@/lib/slide-manager/layout-revision";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

let fixtureRevision = () => "";
function makeReq(method: string, body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/chapters/ch-1/slide-sections", {
    method,
    body: body ? JSON.stringify({ expectedRevision: fixtureRevision(), ...body as object }) : undefined,
    headers: { "Content-Type": "application/json" },
  });
}

function setChapter(chapter: unknown) {
  const sections = (chapter as { settings: { slideSections?: string[] } }).settings.slideSections ?? [];
  fixtureRevision = () => computeLayoutRevision(fixtureRows, sections.map((name, order) => ({ id: name, name, order })));
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue(chapter as never);
}
let fixtureRows: Array<{ id: string; section: string; displayOrder: number; isEnabled: boolean }> = [];
function params(chapterId = "ch-1") {
  return { params: Promise.resolve({ chapterId }) };
}

describe("API /api/chapters/[chapterId]/slide-sections", () => {
  beforeEach(() => {
    fixtureRows = [];
    vi.mocked(prisma.slideDefinition.findMany).mockResolvedValue([]);
    fixtureRevision = () => computeLayoutRevision([], [{ id: "Opening", name: "Opening", order: 0 }]);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([]);
    vi.mocked(prisma.$transaction).mockImplementation((async (callback: (tx: typeof prisma) => unknown) => callback(prisma)) as never);
    mockAuthorize.mockResolvedValue({
      ok: true,
      chapterId: "ch-1",
      actor: { userId: "live-editor", chapterId: "ch-1", capabilities: ["ppt.read", "ppt.edit"] },
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it('allows deletion of a section that contains only archived slides', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: 'SUPER_ADMIN' } } as never);
    setChapter({ id: 'ch-1', settings: { slideSections: ['Opening', 'Deleted section'] } } as never);
    mockSlideCount.mockImplementation(async ({ where }) => where.isArchived === false ? 0 : 1);
    vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);
    const response = await DELETE(makeReq('DELETE', { name: 'Deleted section' }), params());
    expect(response.status).toBe(200);
    expect((await response.json()).sections).toEqual(['Opening']);
  });

  it.each([
    ["POST", POST, { name: "New" }],
    ["PATCH rename", PATCH, { action: "rename", oldName: "One", newName: "First" }],
    ["PATCH reorder", PATCH, { action: "reorder", orderedSections: ["Two", "One"] }],
    ["DELETE", DELETE, { name: "Empty" }],
  ] as const)("%s requires a revision before writes", async (label, handler, body) => {
    setChapter({ id: "ch-1", settings: { slideSections: ["One", "Two"] } });
    const response = await handler(makeReq(label.split(" ")[0], { ...body, expectedRevision: undefined }), params());
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "EXPECTED_REVISION_REQUIRED" });
    expect(prisma.chapter.update).not.toHaveBeenCalled();
    expect(prisma.slideDefinition.update).not.toHaveBeenCalled();
    expect(prisma.slideDefinition.updateMany).not.toHaveBeenCalled();
  });

  it("GET returns default sections when none configured", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    setChapter({ id: "ch-1", settings: {} } as never);

    const res = await GET(makeReq("GET"), params());
    expect(res.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), "ch-1", "ppt.read");
    const body = await res.json();
    expect(body.sections).toContain("Opening");
    expect(body.sections).toContain("Leadership Team");
  });

  it("POST adds a new section", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN", chapterId: "ch-1" } } as never);
    setChapter({
      id: "ch-1",
      settings: { slideSections: ["Opening", "Closing"] },
    } as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);

    const res = await POST(
      makeReq("POST", { name: "Featured Speaker", insertAfter: "Opening" }),
      params()
    );
    expect(res.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), "ch-1", "ppt.edit");
    const body = await res.json();
    expect(body.sections).toEqual(["Opening", "Featured Speaker", "Closing"]);
  });

  it("POST rejects duplicate section name", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN", chapterId: "ch-1" } } as never);
    setChapter({
      id: "ch-1",
      settings: { slideSections: ["Opening", "Closing"] },
    } as never);

    const res = await POST(makeReq("POST", { name: "opening" }), params());
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/already exists/i);
  });

  it("PATCH renames section and updates slide definitions", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN", chapterId: "ch-1" } } as never);
    setChapter({
      id: "ch-1",
      settings: { slideSections: ["Opening", "Networking", "Closing"] },
    } as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);
    vi.mocked(prisma.slideDefinition.updateMany).mockResolvedValue({ count: 4 } as never);

    const res = await PATCH(
      makeReq("PATCH", { action: "rename", oldName: "Networking", newName: "Open Networking" }),
      params()
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sections).toEqual(["Opening", "Open Networking", "Closing"]);
    expect(prisma.slideDefinition.updateMany).toHaveBeenCalledWith({
      where: { chapterId: "ch-1", section: "Networking" },
      data: { section: "Open Networking" },
    });
  });

  describe("PATCH reorder (K1.1 SC4)", () => {
    const rows = [
      { id: "s1", isEnabled: true, section: "Opening", displayOrder: 1 },
      { id: "s2", isEnabled: true, section: "Opening", displayOrder: 2 },
      { id: "s3", isEnabled: true, section: "Networking", displayOrder: 3 },
      { id: "s4", isEnabled: true, section: "Closing", displayOrder: 4 },
    ];

    beforeEach(() => {
      vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN", chapterId: "ch-1" } } as never);
      setChapter({
        id: "ch-1",
        settings: { slideSections: ["Opening", "Networking", "Closing"] },
      } as never);
      vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);
      fixtureRows = rows;
      vi.mocked(prisma.slideDefinition.findMany).mockResolvedValue(rows as never);
      vi.mocked(prisma.slideDefinition.update).mockImplementation(((args: unknown) => args) as never);
    });

    it("renumbers slide displayOrder so the moved section's slides follow the new section order", async () => {
      const res = await PATCH(
        makeReq("PATCH", { action: "reorder", orderedSections: ["Closing", "Opening", "Networking"] }),
        params()
      );

      expect(res.status).toBe(200);
      expect((await res.json()).sections).toEqual(["Closing", "Opening", "Networking"]);
      expect(prisma.slideDefinition.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { chapterId: "ch-1", isArchived: false },
        orderBy: { displayOrder: "asc" },
      }));
      const updates = vi.mocked(prisma.slideDefinition.update).mock.calls.map(([args]) => args);
      expect(updates).toEqual([
        { where: { id: "s4" }, data: { displayOrder: 1 } },
        { where: { id: "s1" }, data: { displayOrder: 2 } },
        { where: { id: "s2" }, data: { displayOrder: 3 } },
        { where: { id: "s3" }, data: { displayOrder: 4 } },
      ]);
      expect(prisma.chapter.update).toHaveBeenCalledWith({
        where: { id: "ch-1" },
        data: { settings: { slideSections: ["Closing", "Opening", "Networking"] } },
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it.each([["Opening", "Opening", "Closing"], [" Opening ", "oPeNiNg", "Closing"]])("rejects duplicate section names %j before all writes", async (...orderedSections) => {
      const res = await PATCH(makeReq("PATCH", { action: "reorder", orderedSections }), params());
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/duplicate.*opening/i);
      expect(prisma.chapter.update).not.toHaveBeenCalled();
      expect(prisma.slideDefinition.update).not.toHaveBeenCalled();
      expect(prisma.slideDefinition.updateMany).not.toHaveBeenCalled();
    });

    it("refuses a stale baseOrder without changing settings or positions", async () => {
      const res = await PATCH(makeReq("PATCH", {
        action: "reorder", orderedSections: ["Closing", "Opening", "Networking"],
        baseOrder: ["s2", "s1", "s3", "s4"],
      }), params());
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ code: "STALE_LAYOUT" });
      expect(prisma.chapter.update).not.toHaveBeenCalled();
      expect(prisma.slideDefinition.update).not.toHaveBeenCalled();
    });

    it("writes no slide rows when the section order already matches displayOrder", async () => {
      const res = await PATCH(
        makeReq("PATCH", { action: "reorder", orderedSections: ["Opening", "Networking", "Closing"] }),
        params()
      );

      expect(res.status).toBe(200);
      expect(prisma.slideDefinition.update).not.toHaveBeenCalled();
      expect(prisma.chapter.update).toHaveBeenCalled();
    });
  });

  it("DELETE blocks deleting section if slides exist", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN", chapterId: "ch-1" } } as never);
    setChapter({
      id: "ch-1",
      settings: { slideSections: ["Opening", "Speakers", "Closing"] },
    } as never);
    // 3 slides in Speakers!
    vi.mocked(prisma.slideDefinition.count).mockResolvedValue(3);

    const res = await DELETE(makeReq("DELETE", { name: "Speakers" }), params());
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("contains 3 slides");
    expect(body.error).toContain("move the slides");
    expect(prisma.chapter.update).not.toHaveBeenCalled();
  });

  it("DELETE allows deleting section when slide count is 0", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN", chapterId: "ch-1" } } as never);
    setChapter({
      id: "ch-1",
      settings: { slideSections: ["Opening", "Empty Awards", "Closing"] },
    } as never);
    // 0 slides in Empty Awards!
    vi.mocked(prisma.slideDefinition.count).mockResolvedValue(0);
    vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);

    const res = await DELETE(makeReq("DELETE", { name: "Empty Awards" }), params());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sections).toEqual(["Opening", "Closing"]);
    expect(prisma.chapter.update).toHaveBeenCalled();
  });

  it("denies a revoked session before it can read chapter settings", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "stale", role: "SUPER_ADMIN" } } as never);
    mockAuthorize.mockResolvedValueOnce({ ok: false, status: 403, error: "Forbidden" });

    const res = await GET(makeReq("GET"), params());

    expect(res.status).toBe(403);
    expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("denies a foreign LT write before it updates sections", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "lt-foreign", role: "LT_MEMBER" } } as never);
    mockAuthorize.mockResolvedValueOnce({ ok: false, status: 403, error: "Forbidden" });

    const res = await POST(makeReq("POST", { name: "Foreign write" }), params());

    expect(res.status).toBe(403);
    expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(prisma.chapter.update).not.toHaveBeenCalled();
  });
});
