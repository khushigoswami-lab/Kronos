import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { createOnboardingAccessGrant } from "../onboarding-access-grant";
import { createOnboardingCapability } from "../onboarding-capability";
import { ONBOARDING_ACCESS_GRANT_COOKIE, onboardingActor } from "../onboarding-session";

const url = process.env.K_COMMERCE_TEST_DATABASE_URL;
const db = new PrismaClient({ datasources: { db: { url: url ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
const suite = url ? describe : describe.skip;

function request(id: string, secret: string) {
  return new NextRequest("https://fixture.test/api/public/signup/resume", {
    headers: { cookie: `${ONBOARDING_ACCESS_GRANT_COOKIE}=${id}.${secret}` },
  });
}

suite("onboarding access grant session", () => {
  afterAll(() => db.$disconnect());

  it("requires the grant proof and denies completed readback after its live admin is revoked", async () => {
    const now = new Date();
    const id = randomUUID();
    const chapter = await db.chapter.create({ data: { name: "Session fixture", slug: `session-${id}`, seatCeiling: 1 } });
    const admin = await db.user.create({ data: { email: `${id}@example.test`, passwordHash: "fixture", firstName: "Session", lastName: "Fixture", role: "CHAPTER_ADMIN", chapterId: chapter.id, status: "INACTIVE", activationPending: true } });
    const capability = createOnboardingCapability({ id: randomUUID(), chapterId: chapter.id, customerEmail: admin.email, acceptedPlanHash: "d".repeat(64), purpose: "INITIAL_PURCHASE", now });
    const pending = await db.pendingOnboarding.create({ data: { ...capability.record, adminUserId: admin.id } });
    const issued = createOnboardingAccessGrant({ pendingOnboardingId: pending.id, userId: admin.id, pendingExpiresAt: pending.expiresAt, now });
    const grant = await db.onboardingAccessGrant.create({ data: issued.record });
    await db.pendingOnboarding.update({ where: { id: pending.id }, data: { status: "COMPLETED" } });
    await db.user.update({ where: { id: admin.id }, data: { status: "ACTIVE", activationPending: false } });
    await db.onboardingAccessGrant.update({ where: { id: grant.id }, data: { revokedAt: new Date(), revocationReason: "COMPLETED" } });

    await expect(onboardingActor(request(grant.id, "wrong-proof"), true)).rejects.toMatchObject({ status: 401 });
    await expect(onboardingActor(request(grant.id, issued.secret), true)).resolves.toMatchObject({ chapterId: chapter.id, pendingOnboardingId: pending.id });

    await db.user.update({ where: { id: admin.id }, data: { status: "INACTIVE", activationPending: false } });
    await expect(onboardingActor(request(grant.id, issued.secret), true)).rejects.toMatchObject({ status: 403 });
  });
});
