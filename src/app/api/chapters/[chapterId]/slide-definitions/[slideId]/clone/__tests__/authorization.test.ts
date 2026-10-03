import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), authorize: vi.fn(), findSlide: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/prisma", () => ({ prisma: { slideDefinition: { findFirst: mocks.findSlide } } }));

import { POST } from "../route";

const chapterId = "chapter-a";
const slideId = "slide-a";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "stale-user", role: "CHAPTER_ADMIN" } });
  mocks.authorize.mockResolvedValue({ ok: false, response: new Response(null, { status: 403 }) });
});

describe("clone slide live authorization", () => {
  it("requires ppt.edit before finding or copying the source slide", async () => {
    const response = await POST(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/slide-definitions/${slideId}/clone`, { method: "POST" }), {
      params: Promise.resolve({ chapterId, slideId }),
    });

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
    expect(mocks.findSlide).not.toHaveBeenCalled();
  });
});
