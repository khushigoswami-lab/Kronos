// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as preview } from "../preview/route";
import { POST as apply } from "../apply/route";
import { POST as undo } from "../[receiptId]/undo/route";
import { RoleSlideLinkError } from "@/lib/ppt/role-slide-link-preview";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn(), chapter: vi.fn(), platformSettings: vi.fn(), grant: vi.fn(), member: vi.fn(), designations: vi.fn(), preview: vi.fn(), apply: vi.fn(), undo: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.user }, chapter: { findUnique: mocks.chapter }, platformSettings: { findUnique: mocks.platformSettings }, userChapterAccess: { findUnique: mocks.grant }, member: { findFirst: mocks.member }, chapterDesignation: { findMany: mocks.designations } } }));
vi.mock("@/lib/ppt/role-slide-mapping-service", () => ({ previewRoleSlideLinks: mocks.preview, applyRoleSlideLinks: mocks.apply, undoRoleSlideLinks: mocks.undo }));
const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"; const roleId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; const receiptId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const params = { params: Promise.resolve({ chapterId, receiptId }) };
const input = { idempotencyKey: receiptId, previewToken: "signed", confirmedRoleIds: [], operations: [{ roleId, expectedMappingRevision: 0, mode: "add-if-unmapped", mappings: [{ slideId: "custom_fixture", templateKey: "sponsor_card", displayOrder: 0, displayMode: "ROLE_TITLE" }] }] };
const req = (body: unknown) => new NextRequest("http://localhost/api/chapters/fixture/role-definitions/slide-link-suggestions", { method: "POST", body: JSON.stringify(body) });
beforeEach(() => {
  vi.clearAllMocks(); mocks.auth.mockResolvedValue({ user: { id: "actor", role: "SUPER_ADMIN" } });
  mocks.user.mockResolvedValue({ id: "actor", role: "SUPER_ADMIN", status: "ACTIVE", chapterId: null, memberId: null, allowedPages: [], updatedAt: new Date("2026-10-03") });
  mocks.chapter.mockResolvedValue({ id: chapterId, status: "ACTIVE", settings: {}, updatedAt: new Date("2026-10-03") }); mocks.grant.mockResolvedValue(null); mocks.designations.mockResolvedValue([]);
  mocks.platformSettings.mockResolvedValue({ gracePeriodDays: 0 });
  mocks.preview.mockResolvedValue({ roles: [] }); mocks.apply.mockResolvedValue({ receiptId }); mocks.undo.mockResolvedValue({ receiptId });
});
describe("bulk role slide routes consume the real live typed chapter guard", () => {
  it.each([preview, apply, undo])("denies anonymous requests before domain lookup", async (handler) => {
    mocks.auth.mockResolvedValue(null); expect((await handler(req(input), params)).status).toBe(401); expect(mocks.user).not.toHaveBeenCalled(); expect(mocks.preview).not.toHaveBeenCalled(); expect(mocks.apply).not.toHaveBeenCalled(); expect(mocks.undo).not.toHaveBeenCalled();
  });
  it.each(["inactive", "deleted", "LT_MEMBER", "showrunner", "foreign-admin"])("rejects %s despite elevated session claims before mutation", async (kind) => {
    if (kind === "deleted") mocks.user.mockResolvedValue(null);
    else mocks.user.mockResolvedValue({ id: "actor", role: kind === "inactive" ? "SUPER_ADMIN" : kind === "foreign-admin" ? "CHAPTER_ADMIN" : "LT_MEMBER", status: kind === "inactive" ? "INACTIVE" : "ACTIVE", chapterId: kind === "foreign-admin" ? "foreign" : chapterId, memberId: null, allowedPages: kind === "showrunner" ? ["/showrunner"] : [], updatedAt: new Date("2026-10-03") });
    expect((await apply(req(input), params)).status).toBe(403); expect(mocks.apply).not.toHaveBeenCalled();
  });
  it("requires an explicit active chapter and uses the requested chapter for SA", async () => {
    expect((await preview(req({ intent: "manual" }), { params: Promise.resolve({ chapterId: "" }) })).status).toBe(400); expect(mocks.chapter).not.toHaveBeenCalled();
    mocks.chapter.mockResolvedValueOnce(null); expect((await apply(req(input), params)).status).toBe(404); expect(mocks.apply).not.toHaveBeenCalled();
    const response = await preview(req({ intent: "manual", roleIds: [] }), params); expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toContain("no-store"); expect(mocks.preview).toHaveBeenCalledWith(chapterId, expect.objectContaining({ userId: "actor", chapterId, capabilities: expect.arrayContaining(["roles.manage", "ppt.edit"]) }), { intent: "manual", roleIds: [] });
  });
  it("authorizes an active own Chapter Admin without trusting the session role", async () => {
    mocks.user.mockResolvedValue({ id: "actor", role: "CHAPTER_ADMIN", status: "ACTIVE", chapterId, memberId: null, allowedPages: [], updatedAt: new Date("2026-10-03") }); mocks.auth.mockResolvedValue({ user: { id: "actor", role: "LT_MEMBER" } });
    mocks.chapter.mockResolvedValue({ id: chapterId, status: "ACTIVE", settings: {}, updatedAt: new Date("2026-10-03"), isReferenceChapter: false, servicePurchases: [], moduleSubscriptions: [{ status: "ACTIVE", currentPeriodStart: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), module: { key: "ppt", billingModel: "PER_MEMBER_PER_TENURE" }, entitlementAudits: [{ provenance: "PAYMENT" }] }] });
    expect((await apply(req(input), params)).status).toBe(200); expect(mocks.apply).toHaveBeenCalledWith(chapterId, expect.objectContaining({ role: "CHAPTER_ADMIN" }), input);
  });
  it.each([{ ...input, actorUserId: "foreign" }, { ...input, operations: [input.operations[0], input.operations[0]] }, { ...input, operations: [{ ...input.operations[0], expectedMappingRevision: -1 }] }])("rejects bounded invalid requests before the writer", async (body) => {
    expect((await apply(req(body), params)).status).toBe(400); expect(mocks.apply).not.toHaveBeenCalled();
  });
  it("rejects malformed JSON and client-provided undo preimages", async () => {
    expect((await apply(new NextRequest("http://localhost/", { method: "POST", body: "{" }), params)).status).toBe(400);
    expect((await undo(req({ idempotencyKey: receiptId, beforeMappings: [] }), params)).status).toBe(400); expect(mocks.apply).not.toHaveBeenCalled(); expect(mocks.undo).not.toHaveBeenCalled();
  });
  it.each([400, 404, 409])("surfaces a structured%s without weakening live authorization", async (status) => {
    mocks.apply.mockRejectedValue(new RoleSlideLinkError("Refresh the review", status, { ownerName: "President" })); const response = await apply(req(input), params); expect(response.status).toBe(status); expect(await response.json()).toEqual({ error: "Refresh the review", details: { ownerName: "President" } });
  });
  it("rechecks live status before a retained receipt can be replayed", async () => {
    expect((await apply(req(input), params)).status).toBe(200); mocks.user.mockResolvedValue({ id: "actor", role: "SUPER_ADMIN", status: "INACTIVE" }); expect((await apply(req(input), params)).status).toBe(403); expect(mocks.apply).toHaveBeenCalledTimes(1);
  });
});
