// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), authorize: vi.fn(), chapter: vi.fn(), rules: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { chapter: { findUnique: mocks.chapter }, scoringRule: { findMany: mocks.rules } } }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
import { GET, PUT } from "../route";
const params = { params: Promise.resolve({ chapterId: "explicit-chapter" }) };
const request = () => new NextRequest("http://localhost/", { method: "PUT", body: "{}" });
beforeEach(() => { vi.clearAllMocks(); mocks.auth.mockResolvedValue({ user: { id: "actor", role: "SUPER_ADMIN" } }); mocks.authorize.mockResolvedValue({ ok: true, actor: { userId: "actor", role: "CHAPTER_ADMIN", chapterId: "explicit-chapter" } }); mocks.chapter.mockResolvedValue(null); });
it.each([GET, PUT])("denies stale actor before scoring lookups/writes", async handler => {
  mocks.authorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
  expect((await handler(request(), params)).status).toBe(403); expect(mocks.chapter).not.toHaveBeenCalled(); expect(mocks.rules).not.toHaveBeenCalled();
});
it("keeps shared Settings/PPT scoring reads under core member.read", async () => {
  await GET(request(), params); expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), "explicit-chapter", "member.read");
});
it("requires live settings.manage for edits instead of a cached administrator session", async () => {
  await PUT(request(), params); expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), "explicit-chapter", "settings.manage");
});
