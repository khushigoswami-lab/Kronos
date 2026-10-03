import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), authorize: vi.fn(), count: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/prisma", () => ({ prisma: { slideDefinition: { count: mocks.count } } }));

import { PUT } from "../route";

const chapterId = "chapter-a";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "stale-user", role: "CHAPTER_ADMIN" } });
  mocks.authorize.mockResolvedValue({ ok: false, response: new Response(null, { status: 403 }) });
});

describe("reorder slide definitions live authorization", () => {
  it("requires ppt.edit before validating IDs or starting the transaction", async () => {
    const response = await PUT(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/slide-definitions/reorder`, {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderedIds: ["foreign-slide"] }),
    }), { params: Promise.resolve({ chapterId }) });

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
    expect(mocks.count).not.toHaveBeenCalled();
  });
});
