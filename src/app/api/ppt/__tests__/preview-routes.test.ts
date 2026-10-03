import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePptChapterAction: vi.fn(),
  existsSync: vi.fn(),
  readFile: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorizePptChapterAction,
  chapterIdFromLayoutsSrc: (src: string) => {
    const segments = src.replace(/\\/g, "/").split("/");
    if (
      segments.length < 5 ||
      segments[0] !== "" ||
      segments[1] !== "uploads" ||
      segments[2] !== "layouts" ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(segments[3]) ||
      segments.slice(4).some((segment) => !segment || segment === "." || segment === "..")
    ) {
      return null;
    }
    return segments[3];
  },
}));
vi.mock("fs", () => ({
  default: {
    existsSync: mocks.existsSync,
    promises: { readFile: mocks.readFile },
  },
}));

import { GET } from "../preview-pptx-file/route";

function request(src: string) {
  return new NextRequest(`http://localhost/api/ppt/preview-pptx-file?src=${encodeURIComponent(src)}`);
}

describe("GET /api/ppt/preview-pptx-file live actor boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "user-a", role: "SUPER_ADMIN" } });
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: "chapter-a" });
    mocks.existsSync.mockReturnValue(true);
    mocks.readFile.mockResolvedValue(Buffer.from("pptx"));
  });

  it("rejects a legacy unscoped layout path before authorization or filesystem access", async () => {
    const response = await GET(request("/uploads/layouts/deck.pptx"));

    expect(response.status).toBe(400);
    expect(mocks.authorizePptChapterAction).not.toHaveBeenCalled();
    expect(mocks.existsSync).not.toHaveBeenCalled();
    expect(mocks.readFile).not.toHaveBeenCalled();
  });

  it("rejects traversal before authorization or filesystem access", async () => {
    const response = await GET(request("/uploads/layouts/chapter-a/../chapter-b/deck.pptx"));

    expect(response.status).toBe(400);
    expect(mocks.authorizePptChapterAction).not.toHaveBeenCalled();
    expect(mocks.existsSync).not.toHaveBeenCalled();
    expect(mocks.readFile).not.toHaveBeenCalled();
  });

  it("denies a foreign chapter before filesystem or renderer access", async () => {
    mocks.authorizePptChapterAction.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: "Forbidden",
    });
    const render = vi.fn();
    vi.stubGlobal("fetch", render);

    const response = await GET(request("/uploads/layouts/chapter-b/deck.pptx"));

    expect(response.status).toBe(403);
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ id: "user-a" }) }),
      "chapter-b",
      "ppt.read",
    );
    expect(mocks.existsSync).not.toHaveBeenCalled();
    expect(mocks.readFile).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  it("renders only an authorized canonical chapter layout", async () => {
    const render = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    vi.stubGlobal("fetch", render);

    const response = await GET(request("/uploads/layouts/chapter-a/deck.pptx"));

    expect(response.status).toBe(200);
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(
      expect.anything(),
      "chapter-a",
      "ppt.read",
    );
    expect(mocks.existsSync).toHaveBeenCalledOnce();
    expect(mocks.readFile).toHaveBeenCalledOnce();
    expect(render).toHaveBeenCalledOnce();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Cookie");
  });
});
