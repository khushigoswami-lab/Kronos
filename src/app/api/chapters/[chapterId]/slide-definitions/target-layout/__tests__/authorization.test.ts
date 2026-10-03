import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), authorize: vi.fn(), findLayout: vi.fn(), countSlides: vi.fn(), transaction: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  masterLayout: { findFirst: mocks.findLayout },
  slideDefinition: { count: mocks.countSlides },
  $transaction: mocks.transaction,
} }));
import { POST } from "../route";

const chapterId = "chapter-a";
const params = { params: Promise.resolve({ chapterId }) };
const body = { masterLayoutId: "foreign-layout", scope: "CUSTOM", selectedSlideKeys: ["foreign-slide"] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "stale", role: "SUPER_ADMIN" } });
  mocks.authorize.mockResolvedValue({ ok: true, actor: { userId: "live", chapterId, capabilities: ["ppt.edit"], permissionRevision: "r" } });
  mocks.findLayout.mockResolvedValue(null);
});

describe("target layout nested ownership", () => {
  it("requires live ppt.edit and hides a foreign layout before a slide mutation", async () => {
    const response = await POST(new NextRequest(`http://localhost/api/chapters/${chapterId}/slide-definitions/target-layout`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }), params);

    expect(response.status).toBe(404);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
    expect(mocks.findLayout).toHaveBeenCalledWith({ where: { id: "foreign-layout", chapterId, isArchived: false } });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
