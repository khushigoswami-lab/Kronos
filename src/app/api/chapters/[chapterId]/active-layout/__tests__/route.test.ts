import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  mayAccess: vi.fn(),
  findLayout: vi.fn(),
  updateChapter: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/chapter-api-access", () => ({
  userMayAccessChapterRoute: mocks.mayAccess,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    masterLayout: { findUnique: mocks.findLayout },
    chapter: { update: mocks.updateChapter },
  },
}));

import { PATCH } from "../route";

const document = {
  version: 1,
  size: { w: 13.333, h: 7.5, unit: "in" },
  background: { type: "color", value: "#ABCDEF" },
  elements: [],
  slots: [],
};

const params = { params: Promise.resolve({ chapterId: "chapter-a" }) };

function request(body: unknown) {
  return new Request("http://x", { method: "PATCH", body: JSON.stringify(body) }) as any;
}

describe("PATCH /api/chapters/[chapterId]/active-layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-a", planKeys: ["ppt"] },
    });
    mocks.mayAccess.mockResolvedValue(true);
    mocks.findLayout.mockResolvedValue({ id: "layout-b", chapterId: "chapter-a", document });
    mocks.updateChapter.mockResolvedValue({
      id: "chapter-a",
      activeMasterLayoutId: "layout-b",
      activeLayoutSnapshot: document,
      pptLayoutOption: "CUSTOM",
    });
  });

  it("updates the layout ID, snapshot, apply time and CUSTOM option in one write", async () => {
    const response = await PATCH(request({ masterLayoutId: "layout-b", activateCustom: true }), params);

    expect(response.status).toBe(200);
    expect(mocks.updateChapter).toHaveBeenCalledTimes(1);
    expect(mocks.updateChapter).toHaveBeenCalledWith({
      where: { id: "chapter-a" },
      data: {
        activeMasterLayoutId: "layout-b",
        activeLayoutSnapshot: document,
        activeLayoutAppliedAt: expect.any(Date),
        pptLayoutOption: "CUSTOM",
      },
    });
  });

  it("does not make a follow-up state write when atomic CUSTOM activation fails", async () => {
    mocks.updateChapter.mockRejectedValueOnce(new Error("write failed"));

    const response = await PATCH(request({ masterLayoutId: "layout-b", activateCustom: true }), params);

    expect(response.status).toBe(500);
    expect(mocks.updateChapter).toHaveBeenCalledTimes(1);
  });

  it("rejects a layout from another chapter before it can update the chapter", async () => {
    mocks.findLayout.mockResolvedValueOnce({ id: "layout-b", chapterId: "chapter-b", document });

    const response = await PATCH(request({ masterLayoutId: "layout-b", activateCustom: true }), params);

    expect(response.status).toBe(403);
    expect(mocks.updateChapter).not.toHaveBeenCalled();
  });
});
