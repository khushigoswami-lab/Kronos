import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), authorize: vi.fn(), findMapping: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/prisma", () => ({ prisma: { roleSlideMapping: { findFirst: mocks.findMapping } } }));

import { GET } from "../route";

const chapterId = "chapter-a";
const slideId = "slide-a";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "stale-user", role: "CHAPTER_ADMIN" } });
  mocks.authorize.mockResolvedValue({ ok: false, response: new Response(null, { status: 403 }) });
});

describe("slide sponsors live authorization", () => {
  it("requires ppt.read before querying the role mapping or member identities", async () => {
    const response = await GET(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/slide-definitions/${slideId}/sponsors`), {
      params: Promise.resolve({ chapterId, slideId }),
    });

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.read");
    expect(mocks.findMapping).not.toHaveBeenCalled();
  });
});
