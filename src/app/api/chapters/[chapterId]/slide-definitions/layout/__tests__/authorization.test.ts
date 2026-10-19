// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ guard: vi.fn(), transaction: vi.fn(), session: { user: { id: "actor", role: "MEMBER" } } }));
vi.mock("@/lib/auth", () => ({ auth: async () => fixture.session }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: fixture.guard }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: fixture.transaction } }));
import { GET, POST } from "../route";
import { PUT as reorder } from "../../reorder/route";

beforeEach(() => vi.clearAllMocks());
describe("02E delegates authorization unchanged to the existing chapter guard", () => {
  it.each([
    ["ANONYMOUS", 401], ["MEMBER", 403], ["LT_MEMBER", 403],
    ["CHAPTER_ADMIN", 403], ["SUPER_ADMIN", 403],
  ])("returns the guard's denial for %s identically to reorder", async (role, status) => {
    fixture.session.user.role = String(role);
    // Role alone must never bypass a live guard denial (revocation/module policy).
    fixture.guard.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "guard denial" }, { status: Number(status) }) });
    const params = { params: Promise.resolve({ chapterId: "chapter" }) };
    const request = () => new NextRequest("http://localhost/layout", { method: "POST", body: "{}" });
    for (const handler of [POST, reorder]) {
      const response = await handler(request(), params);
      expect(response.status).toBe(status);
      expect(fixture.guard).toHaveBeenLastCalledWith(fixture.session, "chapter", "ppt.edit");
    }
    expect(fixture.transaction).not.toHaveBeenCalled();
  });
  it("uses ppt.read for the revision read and returns the guard response before DB access", async () => {
    fixture.guard.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "denied" }, { status: 403 }) });
    const response = await GET(new NextRequest("http://localhost/layout"), { params: Promise.resolve({ chapterId: "chapter" }) });
    expect(response.status).toBe(403);
    expect(fixture.guard).toHaveBeenCalledWith(fixture.session, "chapter", "ppt.read");
    expect(fixture.transaction).not.toHaveBeenCalled();
  });
});
