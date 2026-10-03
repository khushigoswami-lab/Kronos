// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), authorize: vi.fn(), module: vi.fn(), chapter: vi.fn(), recalculate: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { chapter: { findUnique: mocks.chapter } } }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/authorization/chapter-module-action", () => ({ enforceChapterModulePolicy: mocks.module }));
vi.mock("@/lib/scoring/calculator", () => ({ getScoringRules: vi.fn(), recalculateAllScores: mocks.recalculate }));
vi.mock("@/lib/scoring/projected-calculator", () => ({ ensureProjectedScores: vi.fn() }));
import { GET as traffic } from "../traffic-lights/route";
import { GET as summary } from "../summary/route";
import { GET as evolution } from "../evolution/route";
import { POST as recalculate } from "../recalculate/route";
const params = { params: Promise.resolve({ chapterId: "requested-chapter" }) };
const actor = { userId: "actor", role: "SUPER_ADMIN", chapterId: "requested-chapter", memberId: null, capabilities: [], permissionRevision: "live" };
const request = () => new NextRequest("http://localhost/api/chapters/requested-chapter/scores", { method: "POST" });
beforeEach(() => { vi.clearAllMocks(); mocks.auth.mockResolvedValue({ user: { id: "actor", role: "SUPER_ADMIN" } }); mocks.authorize.mockResolvedValue({ ok: true, actor }); mocks.module.mockResolvedValue({ ok: true, actor }); mocks.chapter.mockResolvedValue(null); });
describe("score routes resolve live explicit chapter authority before data/module lookup", () => {
  it.each([traffic, summary, evolution, recalculate])("returns the live authorization denial without chapter/module/provider work", async handler => {
    mocks.authorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    expect((await handler(request(), params)).status).toBe(403);
    expect(mocks.chapter).not.toHaveBeenCalled(); expect(mocks.module).not.toHaveBeenCalled(); expect(mocks.recalculate).not.toHaveBeenCalled();
  });
  it("uses the typed paid traffic action with the requested chapter", async () => {
    await traffic(request(), params);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), "requested-chapter", "traffic-lights.read");
  });
  it.each([[summary, "/summary"], [evolution, "/evolution"]] as const)("uses core read then the server canonical page policy", async (handler, page) => {
    mocks.module.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Module required" }, { status: 403 }) });
    expect((await handler(request(), params)).status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), "requested-chapter", "member.read");
    expect(mocks.module).toHaveBeenCalledWith(actor, "member.read", page);
    expect(mocks.chapter).not.toHaveBeenCalled();
  });
  it("retains the SA-only recalculation boundary using the live actor instead of stale session role", async () => {
    mocks.authorize.mockResolvedValue({ ok: true, actor: { ...actor, role: "CHAPTER_ADMIN" } });
    expect((await recalculate(request(), params)).status).toBe(403);
    expect(mocks.recalculate).not.toHaveBeenCalled(); expect(mocks.chapter).not.toHaveBeenCalled();
  });
});
