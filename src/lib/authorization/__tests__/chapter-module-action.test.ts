// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChapterActionActor } from "../chapter-action";
import { enforceChapterModulePolicy } from "../chapter-module-action";
const mocks = vi.hoisted(() => ({ settings: vi.fn(), entitlements: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { platformSettings: { findUnique: mocks.settings } } }));
vi.mock("@/lib/billing/module-entitlements", () => ({ loadChapterModuleEntitlements: mocks.entitlements }));
const actor: ChapterActionActor = { userId: "actor", role: "CHAPTER_ADMIN", chapterId: "requested-chapter", memberId: null, capabilities: ["member.read", "ppt.edit", "billing.manage"], permissionRevision: "live-revision" };
const entitlementRow = (key = "ppt", state = "ACTIVE", provenance = "LEGACY_APPROVED") => ({ key, state, provenance, currentPeriodStart: new Date("2026-04-01Z"), currentPeriodEnd: new Date("2026-10-01Z") });
beforeEach(() => { vi.clearAllMocks(); mocks.settings.mockResolvedValue({ pagePlanMap: {} }); mocks.entitlements.mockResolvedValue({ planKeys: [], modules: [], serviceKeys: ["ppt-setup"], services: [] }); });
describe("live explicit-chapter module policy after chapter authorization", () => {
  it.each(["ppt.read", "ppt.edit", "ppt.generate", "seating.edit", "profile.review.approve"] as const)("denies %s without an active/grace recurring module, even with setup service", async capability => {
    const result = await enforceChapterModulePolicy(actor, capability);
    expect(result.ok).toBe(false);
    if (!result.ok) { expect(result.response.status).toBe(403); expect(await result.response.json()).toMatchObject({ code: "MODULE_REQUIRED", moduleKey: "ppt" }); }
    expect(mocks.entitlements).toHaveBeenCalledWith(expect.anything(), "requested-chapter");
  });
  it.each(["ACTIVE", "GRACE"])("preserves legitimate legacy/reference module %s and adds live evidence to revision", async state => {
    mocks.entitlements.mockResolvedValue({ modules: [entitlementRow("ppt", state, "REFERENCE")], planKeys: ["ppt"], serviceKeys: [] });
    const result = await enforceChapterModulePolicy(actor, "ppt.edit");
    expect(result.ok).toBe(true); if (result.ok) {
      expect(result.actor.permissionRevision).toBe(actor.permissionRevision);
      expect(result.actor.moduleEntitlementRevision).toMatch(/^[a-f0-9]{64}$/);
    }
  });
  it("never trusts planKeys without matching live module state", async () => {
    mocks.entitlements.mockResolvedValue({ modules: [entitlementRow("ppt", "EXPIRED")], planKeys: ["ppt"], serviceKeys: [] });
    expect((await enforceChapterModulePolicy(actor, "ppt.edit")).ok).toBe(false);
  });
  it.each(["billing.manage", "member.read", "settings.manage", "chapter.manage", "roles.manage", "notification.read"] as const)("keeps %s core with zero module/settings queries", async capability => {
    expect(await enforceChapterModulePolicy(actor, capability)).toEqual({ ok: true, actor });
    expect(mocks.entitlements).not.toHaveBeenCalled(); expect(mocks.settings).not.toHaveBeenCalled();
  });
  it("requires explicit resolved chapter before the existing SA exemption", async () => {
    const missing = await enforceChapterModulePolicy({ ...actor, role: "SUPER_ADMIN", chapterId: null }, "ppt.edit");
    expect(missing.ok).toBe(false); if (!missing.ok) expect(missing.response.status).toBe(400);
    expect(await enforceChapterModulePolicy({ ...actor, role: "SUPER_ADMIN" }, "ppt.edit")).toEqual({ ok: true, actor: { ...actor, role: "SUPER_ADMIN" } });
    expect(mocks.entitlements).not.toHaveBeenCalled();
  });
  it("uses readonly current traffic-page mapping rather than a session/default module", async () => {
    mocks.settings.mockResolvedValue({ pagePlanMap: { "/traffic-lights": "reports" } });
    mocks.entitlements.mockResolvedValue({ modules: [entitlementRow("traffic-lights")], planKeys: ["traffic-lights"] });
    expect((await enforceChapterModulePolicy(actor, "traffic-lights.read")).ok).toBe(false);
    mocks.entitlements.mockResolvedValue({ modules: [entitlementRow("reports")], planKeys: ["reports"] });
    expect((await enforceChapterModulePolicy(actor, "traffic-lights.read")).ok).toBe(true);
  });
  it("honors explicit core and Off traffic page policies without entitlement reads", async () => {
    mocks.settings.mockResolvedValue({ pagePlanMap: { "/traffic-lights": null } });
    expect((await enforceChapterModulePolicy(actor, "traffic-lights.edit")).ok).toBe(true);
    mocks.settings.mockResolvedValue({ pagePlanMap: { "/traffic-lights": "off" } });
    const denied = await enforceChapterModulePolicy(actor, "traffic-lights.read"); expect(denied.ok).toBe(false);
    if (!denied.ok) expect(await denied.response.json()).toMatchObject({ code: "PAGE_DISABLED" });
    expect(mocks.entitlements).not.toHaveBeenCalled();
  });
  it.each(["/summary", "/evolution"] as const)("keeps %s core unless current server map requires a module", async page => {
    expect((await enforceChapterModulePolicy(actor, "member.read", page)).ok).toBe(true);
    expect(mocks.entitlements).not.toHaveBeenCalled();
    mocks.settings.mockResolvedValue({ pagePlanMap: { [page]: "traffic-lights" } });
    expect((await enforceChapterModulePolicy(actor, "member.read", page)).ok).toBe(false);
  });
  it("changes only the module revision when provenance or dates change with the same role and module status", async () => {
    mocks.entitlements.mockResolvedValue({ modules: [entitlementRow()], planKeys: ["ppt"] });
    const first = await enforceChapterModulePolicy(actor, "ppt.edit");
    mocks.entitlements.mockResolvedValue({ modules: [{ ...entitlementRow(), provenance: "ADMIN_GRANT", currentPeriodEnd: new Date("2027-04-01Z") }], planKeys: ["ppt"] });
    const later = await enforceChapterModulePolicy(actor, "ppt.edit");
    expect(first.ok && later.ok && first.actor.moduleEntitlementRevision !== later.actor.moduleEntitlementRevision).toBe(true);
    expect(first.ok && later.ok && first.actor.permissionRevision === later.actor.permissionRevision).toBe(true);
  });
  it("keeps a paid Chapter Admin dual-guard proof identity consistent and still denies expired PPT on the next call", async () => {
    mocks.entitlements.mockResolvedValue({ modules: [entitlementRow()], planKeys: ["ppt"] });
    const roles = await enforceChapterModulePolicy(actor, "roles.manage");
    const ppt = await enforceChapterModulePolicy(actor, "ppt.edit");
    expect(roles.ok && ppt.ok && roles.actor.permissionRevision === ppt.actor.permissionRevision).toBe(true);
    expect(ppt.ok && ppt.actor.moduleEntitlementRevision).toMatch(/^[a-f0-9]{64}$/);
    mocks.entitlements.mockResolvedValue({ modules: [entitlementRow("ppt", "EXPIRED")], planKeys: [] });
    expect((await enforceChapterModulePolicy(actor, "ppt.edit")).ok).toBe(false);
  });
});
