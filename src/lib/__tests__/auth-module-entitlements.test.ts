// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

const m = vi.hoisted(() => ({ user: vi.fn(), update: vi.fn(), chapter: vi.fn(), references: vi.fn(), statusOnly: vi.fn(), settings: vi.fn(), access: vi.fn(), seat: vi.fn(), auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: m.user, update: m.update }, chapter: { findUnique: m.chapter, findFirst: vi.fn(), findMany: m.references }, chapterModuleSubscription: { findMany: m.statusOnly }, platformSettings: { findUnique: m.settings }, chapterDesignation: { findMany: vi.fn().mockResolvedValue([]) }, userChapterAccess: { findUnique: vi.fn() } } }));
vi.mock("@/lib/auth-utils", () => ({ requireNextAuthSecret: vi.fn(), verifyPassword: vi.fn().mockResolvedValue(true), verifyAutoLoginToken: vi.fn().mockReturnValue(true) }));
vi.mock("@/lib/chapter-access", () => ({ userCanAccessChapter: m.access }));
vi.mock("@/lib/seat-limit", () => ({ checkChapterSeatLimit: m.seat }));
vi.mock("@/lib/page-plan-map", () => ({ getPagePlanMap: vi.fn().mockResolvedValue({}) }));
vi.mock("@/lib/billing-settings", () => ({ getPlatformSettings: vi.fn().mockResolvedValue({ gracePeriodDays: 0 }) }));
let config: any;
vi.mock("next-auth", () => ({ default: (value: any) => { config = value; return { auth: m.auth, handlers: {}, signIn: vi.fn(), signOut: vi.fn() }; } }));
vi.mock("next-auth/providers/credentials", () => ({ default: (value: any) => value }));

const now = new Date("2026-10-03T12:00:00Z");
const activeUser = { id: "user-a", role: "CHAPTER_ADMIN", status: "ACTIVE", activationPending: false, chapterId: "chapter-a", memberId: null, firstName: "A", lastName: "B", allowedPages: [], updatedAt: now };
function subscription(key: string, end: number, provenance?: string, billingModel = "PER_MEMBER_PER_TENURE") {
  return { status: "ACTIVE", currentPeriodStart: new Date(now.getTime() - 86400000), currentPeriodEnd: new Date(now.getTime() + end), module: { key, billingModel }, entitlementAudits: provenance ? [{ provenance }] : [] };
}
let chapter: any;
beforeEach(async () => {
  vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(now);
  chapter = { id: "chapter-a", slug: "chapter-a", updatedAt: now, pptSetupCompletedAt: now, renewalPaymentFailedAt: new Date(0), isReferenceChapter: false, moduleSubscriptions: [subscription("ppt", -1000), subscription("traffic-lights", 86400000, "ADMIN_GRANT"), subscription("ppt-setup", 86400000, "PAYMENT", "ONE_TIME_PER_CHAPTER")], servicePurchases: [{ id: "service-a", module: { key: "ppt-setup" }, fulfillmentStatus: "REQUESTED" }] };
  m.user.mockResolvedValue(activeUser); m.chapter.mockImplementation(async () => chapter); m.statusOnly.mockImplementation(async () => chapter.moduleSubscriptions); m.settings.mockResolvedValue({ gracePeriodDays: 0 }); m.access.mockResolvedValue(true);
  m.references.mockResolvedValue([{ slug: "explicit-reference" }]);
  m.seat.mockResolvedValue({ seatLimitExceeded: false, seatWarningActive: false, daysRemaining: null, graceLimit: 3, activeMemberCount: 5, seatCeiling: 100 });
  await import("../auth");
});

describe.skipIf(!process.env.AUTH_ENTITLEMENTS_TEST_DATABASE_URL)("auth entitlement reads on owned PostgreSQL", () => {
  let pg: PrismaClient;
  beforeEach(() => {
    vi.useRealTimers();
    const address = new URL(process.env.AUTH_ENTITLEMENTS_TEST_DATABASE_URL!);
    if (address.hostname !== "127.0.0.1" || address.pathname !== "/attempt_fixture") throw new Error("Owned loopback fixture required");
    pg ??= new PrismaClient({ datasources: { db: { url: address.toString() } } });
    m.user.mockImplementation(args => pg.user.findUnique(args)); m.chapter.mockImplementation(args => pg.chapter.findUnique(args)); m.settings.mockImplementation(args => pg.platformSettings.findUnique(args));
  });
  afterAll(async () => { await pg?.$disconnect(); });
  async function fixture(reference = false) {
    const marker = randomUUID(); const at = new Date();
    const ownedChapter = await pg.chapter.create({ data: { name: `Auth fixture ${marker}`, slug: `auth-fixture-${marker}`, isReferenceChapter: reference, pptSetupCompletedAt: at } });
    const user = await pg.user.create({ data: { chapterId: ownedChapter.id, email: `auth-${marker}@fixture.invalid`, passwordHash: "unusable-fixture-hash", firstName: "Fixture", lastName: "Only", role: "CHAPTER_ADMIN" } });
    const modules = await Promise.all(["expired", "grant", "legacy", "setup"].map(key => pg.module.create({ data: { key: `auth-${key}-${marker}`, name: `Auth synthetic ${key}`, billingModel: key === "setup" ? "ONE_TIME_PER_CHAPTER" : "PER_MEMBER_PER_TENURE" } })));
    const subscriptions = await Promise.all(modules.map((module, index) => pg.chapterModuleSubscription.create({ data: { chapterId: ownedChapter.id, moduleId: module.id, status: "ACTIVE", currentPeriodStart: new Date(at.getTime() - 86400000), currentPeriodEnd: new Date(at.getTime() + (index === 0 ? -1000 : 86400000)) } })));
    await pg.subscriptionEntitlementAudit.create({ data: { subscriptionId: subscriptions[1].id, chapterId: ownedChapter.id, moduleId: modules[1].id, provenance: "ADMIN_GRANT", state: "ACTIVE", evidenceHash: "a".repeat(64), sourceReference: "synthetic-auth-fixture" } });
    return { ownedChapter, user, modules, subscriptions };
  }
  it("reads real period/grant/legacy facts without inferring nonpayment or changing subscription rows", async () => {
    const f = await fixture();
    const token = await config.callbacks.jwt({ token: { id: f.user.id, chapterId: f.ownedChapter.id, seatStatusCheckedAt: Date.now() } });
    expect(token.planKeys.sort()).toEqual([f.modules[1].key, f.modules[2].key].sort());
    expect(token.moduleEntitlements.find((entry: { key: string }) => entry.key === f.modules[0].key)).toMatchObject({ state: "EXPIRED", provenance: "LEGACY_APPROVED" });
    expect(token.moduleEntitlements.find((entry: { key: string }) => entry.key === f.modules[1].key)).toMatchObject({ state: "ACTIVE", provenance: "ADMIN_GRANT" });
    for (const row of f.subscriptions) expect(await pg.chapterModuleSubscription.findUnique({ where: { id: row.id } })).toEqual(row);
    expect(await pg.subscriptionPayment.count({ where: { subscriptionId: { in: f.subscriptions.map(row => row.id) } } })).toBe(0);
    expect(m.update).not.toHaveBeenCalled();
  });
  it("preserves real explicit reference grants and refuses a persisted activation-pending account", async () => {
    const f = await fixture(true);
    const reference = await config.callbacks.jwt({ token: { id: f.user.id, chapterId: f.ownedChapter.id, seatStatusCheckedAt: Date.now() } });
    expect(reference.planKeys).toContain(f.modules[0].key); expect(reference.moduleEntitlements.every((entry: { provenance: string }) => entry.provenance === "REFERENCE")).toBe(true);
    const pending = await pg.user.create({ data: { chapterId: f.ownedChapter.id, email: `pending-${randomUUID()}@fixture.invalid`, passwordHash: "unusable-fixture-hash", firstName: "Fixture", lastName: "Pending", role: "CHAPTER_ADMIN", activationPending: true } });
    expect((await config.callbacks.jwt({ token: { id: pending.id, chapterId: f.ownedChapter.id } })).isActive).toBe(false);
    expect(await config.providers[0].authorize({ email: pending.email, password: "synthetic" })).toBeNull();
    expect(await pg.user.findUnique({ where: { id: pending.id } })).toEqual(pending); expect(m.update).not.toHaveBeenCalled();
  });
});
afterEach(() => vi.useRealTimers());

describe("live per-module auth entitlements", () => {
  it("preserves explicit SA reference previews from live DB flags without trusting update payloads", async () => {
    m.user.mockResolvedValue({ ...activeUser, role: "SUPER_ADMIN", chapterId: null });
    const token = await config.callbacks.jwt({ token: { id: activeUser.id }, trigger: "update", session: { referenceChapterSlugs: ["forged"], chapterId: "forged" } });
    expect(token.referenceChapterSlugs).toEqual(["explicit-reference"]); expect(token.chapterId).toBeNull();
    expect(m.references).toHaveBeenCalledWith({ where: { isReferenceChapter: true }, select: { slug: true } });
    m.references.mockResolvedValue([]);
    const revised = await config.callbacks.jwt({ token: { ...token } });
    expect(revised.permissionRevision).not.toBe(token.permissionRevision);
    m.user.mockResolvedValue(activeUser);
    const downgraded = await config.callbacks.jwt({ token }); expect(downgraded.referenceChapterSlugs).toEqual([]);
  });
  it("excludes expired modules and one-time setup while preserving granted active modules and metadata", async () => {
    const token = await config.callbacks.jwt({ token: { id: activeUser.id, chapterId: "chapter-a", planKeys: ["ppt", "ppt-setup"] }, user: activeUser });
    expect(token.planKeys).toEqual(["traffic-lights"]); expect(token.renewalLockoutAt).toBeNull();
    expect(token.moduleEntitlements).toEqual(expect.arrayContaining([expect.objectContaining({ key: "ppt", state: "EXPIRED", provenance: "LEGACY_APPROVED" }), expect.objectContaining({ key: "traffic-lights", state: "ACTIVE", provenance: "ADMIN_GRANT", currentPeriodEnd: "2026-10-04T12:00:00.000Z" })]));
    expect(token.serviceKeys).toEqual(["ppt-setup"]); expect(token.services).toEqual([{ id: "service-a", key: "ppt-setup", fulfillmentStatus: "REQUESTED" }]); expect(token.renewalDate).toBe("2026-10-04T12:00:00.000Z");
    const session = await config.callbacks.session({ session: { user: {} }, token }); expect(session.user.moduleEntitlements).toEqual(token.moduleEntitlements); expect(session.user.serviceKeys).toEqual(token.serviceKeys);
    expect(m.statusOnly).not.toHaveBeenCalled(); expect(m.update).not.toHaveBeenCalled();
  });
  it("refreshes entitlement expiry on every callback even inside the seat-state cache window", async () => {
    const token = { id: activeUser.id, chapterId: "chapter-a", planKeys: ["ppt"], seatStatusCheckedAt: now.getTime() };
    chapter.moduleSubscriptions = [subscription("ppt", -1000)];
    const result = await config.callbacks.jwt({ token }); expect(result.planKeys).toEqual([]); expect(m.seat).not.toHaveBeenCalled(); expect(result.renewalLockoutAt).toBeNull();
  });
  it("preserves explicit reference and legacy-approved subscriptions without payment inference or writes", async () => {
    chapter.isReferenceChapter = true; chapter.moduleSubscriptions = [subscription("ppt", -1000)];
    const reference = await config.callbacks.jwt({ token: { id: activeUser.id, chapterId: "chapter-a" } });
    expect(reference.planKeys).toEqual(["ppt"]); expect(reference.moduleEntitlements[0].provenance).toBe("REFERENCE"); expect(reference.renewalDate).toBeNull();
    chapter.isReferenceChapter = false; chapter.moduleSubscriptions = [subscription("ppt", 86400000)];
    const legacy = await config.callbacks.jwt({ token: reference }); expect(legacy.planKeys).toEqual(["ppt"]); expect(legacy.moduleEntitlements[0].provenance).toBe("LEGACY_APPROVED"); expect(m.update).not.toHaveBeenCalled();
  });
  it("keeps activation-pending accounts inactive for JWT, password and auto-login", async () => {
    m.user.mockResolvedValue({ ...activeUser, activationPending: true });
    expect((await config.callbacks.jwt({ token: { id: activeUser.id, chapterId: "chapter-a" } })).isActive).toBe(false);
    expect(await config.providers[0].authorize({ email: "a@example.test", password: "fixture" })).toBeNull();
    expect(await config.providers[0].authorize({ email: "a@example.test", autoLoginToken: "fixture" })).toBeNull(); expect(m.update).not.toHaveBeenCalled();
  });
  it("requirePlan checks the requested chapter's live access and module instead of a stale session key", async () => {
    const { requirePlan } = await import("../auth");
    m.auth.mockResolvedValue({ user: { ...activeUser, planKeys: ["ppt"] } });
    m.access.mockResolvedValue(false);
    await expect(requirePlan("foreign-chapter", "ppt")).rejects.toMatchObject({ status: 403 });
    m.access.mockResolvedValue(true);
    await expect(requirePlan("chapter-a", "ppt")).rejects.toMatchObject({ status: 403 });
    chapter.moduleSubscriptions = [subscription("ppt", 86400000, "VERIFIED_ZERO")];
    expect((await requirePlan("chapter-a", "ppt")).id).toBe(activeUser.id);
    expect(m.update).not.toHaveBeenCalled();
  });
});
