// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { enforceChapterModulePolicy } from "../chapter-module-action";
import { authorizeChapterAction, type ChapterActionActor } from "../chapter-action";
import { signSlideLinkPreview, verifySlideLinkPreview } from "@/lib/ppt/role-slide-link-preview";

const url = process.env.BNI_MODULE_POLICY_TEST_DATABASE_URL;
if (url) {
  const target = new URL(url);
  if (target.hostname !== "127.0.0.1" || target.pathname !== "/bni_module_review" || process.env.DATABASE_URL !== url) {
    throw new Error("Module-policy tests require an explicit isolated loopback datasource");
  }
}
const actor = (chapterId: string): ChapterActionActor => ({ userId: "already-live-authorized-fixture", role: "CHAPTER_ADMIN", chapterId, memberId: null, capabilities: ["ppt.edit", "member.read", "billing.manage"], permissionRevision: "live-fixture" });
const day = 86_400_000;
const chapter = () => prisma.chapter.create({ data: { name: "Owned module policy fixture", slug: `module-policy-${randomUUID()}` } });

describe.skipIf(!url).sequential("module policy against owned PostgreSQL", () => {
  let pptId: string;
  let trafficId: string;
  beforeAll(async () => {
    pptId = (await prisma.module.upsert({ where: { key: "ppt" }, create: { key: "ppt", name: "Fixture PPT" }, update: {} })).id;
    trafficId = (await prisma.module.upsert({ where: { key: "traffic-lights" }, create: { key: "traffic-lights", name: "Fixture Traffic" }, update: {} })).id;
    await prisma.platformSettings.upsert({ where: { id: "singleton" }, create: { id: "singleton", gracePeriodDays: 2, pagePlanMap: {} }, update: { gracePeriodDays: 2, pagePlanMap: {} } });
  });
  afterAll(() => prisma.$disconnect());

  it("blocks only expired PPT while billing/core and a separate active module remain effective without writes", async () => {
    const owned = await chapter(); const now = Date.now();
    await prisma.chapterModuleSubscription.createMany({ data: [
      { chapterId: owned.id, moduleId: pptId, currentPeriodStart: new Date(now - 30 * day), currentPeriodEnd: new Date(now - 3 * day) },
      { chapterId: owned.id, moduleId: trafficId, currentPeriodStart: new Date(now - day), currentPeriodEnd: new Date(now + 30 * day) },
    ] });
    const before = await prisma.chapterModuleSubscription.findMany({ where: { chapterId: owned.id }, orderBy: { id: "asc" } });
    expect((await enforceChapterModulePolicy(actor(owned.id), "ppt.edit")).ok).toBe(false);
    expect((await enforceChapterModulePolicy(actor(owned.id), "traffic-lights.read")).ok).toBe(true);
    expect((await enforceChapterModulePolicy(actor(owned.id), "billing.manage")).ok).toBe(true);
    expect((await enforceChapterModulePolicy(actor(owned.id), "member.read", "/evolution")).ok).toBe(true);
    expect(await prisma.chapterModuleSubscription.findMany({ where: { chapterId: owned.id }, orderBy: { id: "asc" } })).toEqual(before);
  });

  it("retains legacy grace/reference entitlement and cannot borrow another chapter's module", async () => {
    const owned = await chapter(); const foreign = await chapter(); const now = Date.now();
    const subscription = await prisma.chapterModuleSubscription.create({ data: { chapterId: owned.id, moduleId: pptId, currentPeriodStart: new Date(now - 30 * day), currentPeriodEnd: new Date(now - day) } });
    const grace = await enforceChapterModulePolicy(actor(owned.id), "ppt.edit"); expect(grace.ok).toBe(true);
    expect((await enforceChapterModulePolicy(actor(foreign.id), "ppt.edit")).ok).toBe(false);
    await prisma.chapterModuleSubscription.update({ where: { id: subscription.id }, data: { currentPeriodEnd: new Date(now - 10 * day) } });
    expect((await enforceChapterModulePolicy(actor(owned.id), "ppt.edit")).ok).toBe(false);
    await prisma.chapter.update({ where: { id: owned.id }, data: { isReferenceChapter: true } });
    const reference = await enforceChapterModulePolicy(actor(owned.id), "ppt.edit"); expect(reference.ok).toBe(true);
    expect(grace.ok && reference.ok && grace.actor.permissionRevision === reference.actor.permissionRevision).toBe(true);
    expect(grace.ok && reference.ok && grace.actor.moduleEntitlementRevision !== reference.actor.moduleEntitlementRevision).toBe(true);
    expect(await prisma.subscriptionEntitlementAudit.count({ where: { subscriptionId: subscription.id } })).toBe(0);
  });

  it("reads changed Core/Off/paid mappings immediately without relying on session plan claims", async () => {
    const owned = await chapter();
    try {
      await prisma.platformSettings.update({ where: { id: "singleton" }, data: { pagePlanMap: { "/traffic-lights": null, "/summary": null } } });
      expect((await enforceChapterModulePolicy(actor(owned.id), "traffic-lights.read")).ok).toBe(true);
      await prisma.platformSettings.update({ where: { id: "singleton" }, data: { pagePlanMap: { "/traffic-lights": "off", "/summary": "ppt" } } });
      expect((await enforceChapterModulePolicy(actor(owned.id), "traffic-lights.read")).ok).toBe(false);
      expect((await enforceChapterModulePolicy(actor(owned.id), "member.read", "/summary")).ok).toBe(false);
    } finally {
      await prisma.platformSettings.update({ where: { id: "singleton" }, data: { pagePlanMap: {} } });
    }
  });

  it("keeps real paid CA dual-guard signed proof compatible, then denies that actor after module expiry", async () => {
    const owned = await chapter(); const now = Date.now();
    const user = await prisma.user.create({ data: { email: `${randomUUID()}@fixture.invalid`, passwordHash: "login-blocked-fixture", firstName: "Paid", lastName: "Admin", role: "CHAPTER_ADMIN", chapterId: owned.id } });
    const subscription = await prisma.chapterModuleSubscription.create({ data: { chapterId: owned.id, moduleId: pptId, currentPeriodStart: new Date(now - day), currentPeriodEnd: new Date(now + day) } });
    const session = { user: { id: user.id, role: "CHAPTER_ADMIN" } };
    const roles = await authorizeChapterAction(session, owned.id, "roles.manage");
    const ppt = await authorizeChapterAction(session, owned.id, "ppt.edit");
    if (!roles.ok || !ppt.ok) throw new Error("Paid fixture must pass both live guards");
    expect(roles.actor.permissionRevision).toBe(ppt.actor.permissionRevision);
    expect(ppt.actor.moduleEntitlementRevision).toMatch(/^[a-f0-9]{64}$/);
    const fixtureKey = "synthetic-proof-key";
    const claims = { actorUserId: user.id, chapterId: owned.id, permissionRevision: roles.actor.permissionRevision, consumedVersionId: null, activeFallbackVersionId: null, roles: [{ roleId: randomUUID(), mappingRevision: 0, updatedAt: new Date(now).toISOString() }], operationHash: "a".repeat(64), expiresAt: now + 60_000 };
    const proof = signSlideLinkPreview(claims, fixtureKey);
    expect(verifySlideLinkPreview(proof, { actorUserId: user.id, chapterId: owned.id, permissionRevision: ppt.actor.permissionRevision }, fixtureKey, now)).toEqual(claims);
    await prisma.chapterModuleSubscription.update({ where: { id: subscription.id }, data: { currentPeriodEnd: new Date(now - 3 * day) } });
    const expired = await authorizeChapterAction(session, owned.id, "ppt.edit");
    expect(expired.ok).toBe(false); if (!expired.ok) expect(expired.response.status).toBe(403);
    expect((await authorizeChapterAction(session, owned.id, "roles.manage")).ok).toBe(true);
  });
});
