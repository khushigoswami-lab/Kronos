import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), authorize: vi.fn(), findSlide: vi.fn(), findLayout: vi.fn(), updateSlide: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  slideDefinition: { findFirst: mocks.findSlide, update: mocks.updateSlide },
  masterLayout: { findFirst: mocks.findLayout },
} }));

import { DELETE, GET, PUT } from "../route";

const chapterId = "chapter-a";
const slideId = "slide-a";
const params = { params: Promise.resolve({ chapterId, slideId }) };
const denied = { ok: false, response: new Response(null, { status: 403 }) };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "stale-user", role: "CHAPTER_ADMIN" } });
  mocks.authorize.mockResolvedValue(denied);
});

describe("slide definition item live authorization", () => {
  it("uses ppt.read for GET and returns before looking up a slide", async () => {
    const response = await GET(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/slide-definitions/${slideId}`), params);

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.read");
    expect(mocks.findSlide).not.toHaveBeenCalled();
  });

  it("uses ppt.edit for PUT and returns before lookup or mutation", async () => {
    const response = await PUT(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/slide-definitions/${slideId}`, {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ label: "Changed" }),
    }), params);

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
    expect(mocks.findSlide).not.toHaveBeenCalled();
  });

  it("uses ppt.edit for DELETE and returns before lookup or mutation", async () => {
    const response = await DELETE(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/slide-definitions/${slideId}`, { method: "DELETE" }), params);

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
    expect(mocks.findSlide).not.toHaveBeenCalled();
  });

  it("captures the selected master document when a slide changes its master binding", async () => {
    const document = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#0F766E" },
      elements: [],
      slots: [],
    };
    mocks.authorize.mockResolvedValueOnce({ ok: true, actor: { userId: "live-user", chapterId } });
    mocks.findSlide.mockResolvedValueOnce({ id: slideId, chapterId, config: {}, templateKey: "title_only" });
    mocks.findLayout.mockResolvedValueOnce({ id: "layout-a", document });
    mocks.updateSlide.mockResolvedValueOnce({ id: slideId });

    const response = await PUT(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/slide-definitions/${slideId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ masterLayoutId: "layout-a" }),
    }), params);

    expect(response.status).toBe(200);
    expect(mocks.updateSlide).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        masterLayoutId: "layout-a",
        appliedLayoutSnapshot: document,
      }),
    }));
  });

  it("rejects a layout whose template cannot render this slide", async () => {
    mocks.authorize.mockResolvedValueOnce({ ok: true, actor: { userId: "live-user", chapterId } });
    mocks.findSlide.mockResolvedValueOnce({ id: slideId, chapterId, config: {}, templateKey: "external_pptx" });
    mocks.findLayout.mockResolvedValueOnce({
      id: "layout-a",
      document: { version: 1, size: { w: 13.333, h: 7.5, unit: "in" }, background: { type: "theme" }, elements: [], slots: [], templateKey: "title_only" },
    });

    const response = await PUT(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/slide-definitions/${slideId}`, {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ masterLayoutId: "layout-a" }),
    }), params);

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({ error: "external_pptx slides require an external_pptx-compatible layout" });
    expect(mocks.updateSlide).not.toHaveBeenCalled();
  });
});
