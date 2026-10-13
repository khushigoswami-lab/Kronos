import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), authorize: vi.fn(), run: vi.fn(), user: vi.fn(), chapter: vi.fn(), grant: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.user }, chapter: { findUnique: mocks.chapter }, userChapterAccess: { findUnique: mocks.grant } } }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/membership-tenure/import", async original => ({
  ...await original<typeof import("@/lib/membership-tenure/import")>(), importMembershipTenure: mocks.run,
}));
import { POST } from "../route";
import { TenureImportConflict } from "@/lib/membership-tenure/import";
const rows = [{ firstName: "Test", lastName: "Tenure", cumulativeLength: "2 years" }];
const context = { params: Promise.resolve({ chapterId: "chapter-a" }) };
const request = (body: unknown) => new NextRequest("http://localhost/api/chapters/chapter-a/members/membership-tenure", {
  method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
});
describe("membership tenure admin route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "admin" } });
    mocks.authorize.mockResolvedValue({ ok: true, actor: { userId: "admin", role: "CHAPTER_ADMIN" } });
    mocks.user.mockResolvedValue({ id: "admin", role: "CHAPTER_ADMIN", chapterId: "chapter-a", status: "ACTIVE", activationPending: false, memberId: null, allowedPages: [], updatedAt: new Date("2026-10-01Z") });
    mocks.chapter.mockResolvedValue({ id: "chapter-a", status: "ACTIVE", settings: {}, updatedAt: new Date("2026-10-01Z") });
    mocks.grant.mockResolvedValue({ updatedAt: new Date("2026-10-01Z") });
    mocks.run.mockResolvedValue({ manifest: [], appliedCount: 0 });
  });
  it.each([401, 403, 404])("preserves live authorization denial %s and never imports", async status => {
    mocks.authorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "denied" }, { status }) });
    expect((await POST(request({ mode: "dryRun", rows }), context)).status).toBe(status);
    expect(mocks.run).not.toHaveBeenCalled();
  });
  it("requires live chapter.manage and rejects non-admin actors", async () => {
    mocks.authorize.mockResolvedValue({ ok: true, actor: { role: "LT_MEMBER" } });
    expect((await POST(request({ mode: "dryRun", rows }), context)).status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith({ user: { id: "admin" } }, "chapter-a", "chapter.manage");
    expect(mocks.run).not.toHaveBeenCalled();
  });
  it.each(["CHAPTER_ADMIN", "SUPER_ADMIN"])("allows %s dryRun", async role => {
    mocks.authorize.mockResolvedValue({ ok: true, actor: { userId: "admin", role } });
    expect((await POST(request({ mode: "dryRun", rows }), context)).status).toBe(200);
  });
  it.each(["dryRun", "apply"])("denies supporting-grant foreign primary admin for %s using actual live helper", async mode => {
    const real = await vi.importActual<typeof import("@/lib/authorization/chapter-action")>("@/lib/authorization/chapter-action");
    mocks.authorize.mockImplementation(real.authorizeChapterAction);
    mocks.auth.mockResolvedValue({ user: { id: "admin", role: "SUPER_ADMIN", chapterId: "chapter-a" } });
    mocks.user.mockResolvedValue({ id: "admin", role: "CHAPTER_ADMIN", chapterId: "chapter-b", status: "ACTIVE", activationPending: false, memberId: null, allowedPages: [], updatedAt: new Date("2026-10-01Z") });
    expect((await POST(request({ mode, rows, ...(mode === "apply" ? { reviewedManifest: [] } : {}) }), context)).status).toBe(403);
    expect(mocks.run).not.toHaveBeenCalled();
  });
  it.each(["dryRun", "apply"])("keeps live super admin scope with foreign session chapter for %s", async mode => {
    const real = await vi.importActual<typeof import("@/lib/authorization/chapter-action")>("@/lib/authorization/chapter-action");
    mocks.authorize.mockImplementation(real.authorizeChapterAction);
    mocks.user.mockResolvedValue({ id: "admin", role: "SUPER_ADMIN", chapterId: "chapter-b", status: "ACTIVE", activationPending: false, memberId: null, allowedPages: [], updatedAt: new Date("2026-10-01Z") });
    expect((await POST(request({ mode, rows, ...(mode === "apply" ? { reviewedManifest: [] } : {}) }), context)).status).toBe(200);
  });
  it("uses the current primary chapter when stale session claims another chapter", async () => {
    const real = await vi.importActual<typeof import("@/lib/authorization/chapter-action")>("@/lib/authorization/chapter-action");
    mocks.authorize.mockImplementation(real.authorizeChapterAction);
    mocks.auth.mockResolvedValue({ user: { id: "admin", role: "LT_MEMBER", chapterId: "chapter-b" } });
    expect((await POST(request({ mode: "dryRun", rows }), context)).status).toBe(200);
  });
  it("refuses apply without reviewed manifest or extra mapping rules", async () => {
    expect((await POST(request({ mode: "apply", rows }), context)).status).toBe(400);
    expect((await POST(request({ mode: "dryRun", rows, aliases: {} }), context)).status).toBe(400);
    expect(mocks.run).not.toHaveBeenCalled();
  });
  it("returns conflict without exposing row or database details", async () => {
    mocks.run.mockRejectedValue(new TenureImportConflict("private detail"));
    const response = await POST(request({ mode: "apply", rows, reviewedManifest: [] }), context);
    expect(response.status).toBe(409);
    expect(JSON.stringify(await response.json())).not.toContain("private detail");
  });
  it("returns 409 for serialization conflict", async () => {
    mocks.run.mockRejectedValue({ code: "P2034" });
    expect((await POST(request({ mode: "apply", rows, reviewedManifest: [] }), context)).status).toBe(409);
  });
  it("does not log or disclose unexpected database errors", async () => {
    mocks.run.mockRejectedValue(new Error("private connection"));
    const response = await POST(request({ mode: "dryRun", rows }), context);
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("private connection");
  });
});
