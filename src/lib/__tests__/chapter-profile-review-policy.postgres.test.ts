// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { updateProfileReviewApprovalPolicy } from "@/lib/chapter-profile-review-policy";

const fixtureUrl = process.env.BNI_SHOWRUNNER_REVIEW_POLICY_TEST_DATABASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const fixtureEnabled = process.env.BNI_SHOWRUNNER_REVIEW_POLICY_PG === "1";

function isLoopbackFixture(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "postgresql:" && ["127.0.0.1", "localhost", "::1"].includes(parsed.hostname) && parsed.port === "55442";
  } catch {
    return false;
  }
}

if (fixtureEnabled && (!isLoopbackFixture(fixtureUrl) || fixtureUrl !== databaseUrl)) {
  throw new Error("Review-policy PostgreSQL tests require the dedicated 127.0.0.1:55442 fixture URL.");
}

const pgDescribe = fixtureEnabled ? describe : describe.skip;

let chapterId = "";
let actorUserId = "";
let showrunnerUserId = "";

async function createFixture() {
  const nonce = randomUUID();
  const chapter = await prisma.chapter.create({
    data: {
      name: `Review policy fixture ${nonce}`,
      slug: `review-policy-${nonce}`,
      settings: {
        unrelatedSetting: "retained",
        permissions: { profileApprovalRoles: ["vp"], retainLegacyValue: true },
        profileReviewApprovalRoles: ["showrunner"],
      },
    },
  });
  chapterId = chapter.id;

  const actor = await prisma.user.create({
    data: {
      email: `review-policy-admin-${nonce}@fixture.test`,
      passwordHash: "fixture-only",
      role: "CHAPTER_ADMIN",
      chapterId,
      firstName: "Fixture",
      lastName: "Admin",
    },
  });
  actorUserId = actor.id;

  const member = await prisma.member.create({
    data: {
      chapterId,
      firstName: "Fixture",
      lastName: "Showrunner",
      email: `review-policy-showrunner-${nonce}@fixture.test`,
      company: "Fixture Company",
      category: "Fixture Category",
      joinDate: new Date("2026-01-01T00:00:00.000Z"),
      status: "ACTIVE",
    },
  });
  const showrunner = await prisma.user.create({
    data: {
      email: `review-policy-showrunner-login-${nonce}@fixture.test`,
      passwordHash: "fixture-only",
      role: "LT_MEMBER",
      chapterId,
      memberId: member.id,
      firstName: "Fixture",
      lastName: "Showrunner",
      allowedPages: [],
    },
  });
  showrunnerUserId = showrunner.id;
  const role = await prisma.roleDefinition.create({
    data: {
      chapterId,
      name: "Showrunner",
      slug: "showrunner",
      allowMultiple: false,
      frequency: "TENURE",
    },
  });
  await prisma.chapterDesignation.create({
    data: { chapterId, memberId: member.id, roleDefinitionId: role.id, isPrimary: true },
  });
}

async function removeFixture() {
  if (!chapterId) return;
  await prisma.chapterPermissionAudit.deleteMany({ where: { chapterId } });
  await prisma.chapterDesignation.deleteMany({ where: { chapterId } });
  await prisma.roleDefinition.deleteMany({ where: { chapterId } });
  await prisma.user.deleteMany({ where: { chapterId } });
  await prisma.member.deleteMany({ where: { chapterId } });
  await prisma.chapter.deleteMany({ where: { id: chapterId } });
  chapterId = "";
  actorUserId = "";
  showrunnerUserId = "";
}

pgDescribe("review-policy writer — isolated PostgreSQL", () => {
  beforeEach(createFixture);
  afterEach(removeFixture);
  afterAll(async () => prisma.$disconnect());

  it("serializes concurrent policy changes without losing unrelated settings or audit rows", async () => {
    await Promise.all([
      updateProfileReviewApprovalPolicy({ chapterId, actorUserId, profileReviewApprovalRoles: ["vp"] }),
      updateProfileReviewApprovalPolicy({ chapterId, actorUserId, profileReviewApprovalRoles: ["vp", "showrunner"] }),
    ]);

    const chapter = await prisma.chapter.findUniqueOrThrow({ where: { id: chapterId } });
    const settings = chapter.settings as Record<string, unknown>;
    const auditRows = await prisma.chapterPermissionAudit.findMany({
      where: { chapterId },
      orderBy: { createdAt: "asc" },
    });

    expect(settings.unrelatedSetting).toBe("retained");
    expect(settings.permissions).toEqual({ profileApprovalRoles: ["vp"], retainLegacyValue: true });
    expect([["vp"], ["vp", "showrunner"]]).toContainEqual(settings.profileReviewApprovalRoles);
    expect(auditRows).toHaveLength(2);
    expect(auditRows.map((row) => row.permissionKey)).toEqual([
      "profile.review.approve",
      "profile.review.approve",
    ]);
  });

  it("rolls the settings patch back when the audit actor cannot be recorded", async () => {
    await expect(updateProfileReviewApprovalPolicy({
      chapterId,
      actorUserId: `missing-${randomUUID()}`,
      profileReviewApprovalRoles: ["vp"],
    })).rejects.toMatchObject({ code: "P2003" });

    const chapter = await prisma.chapter.findUniqueOrThrow({ where: { id: chapterId } });
    expect(chapter.settings).toEqual({
      unrelatedSetting: "retained",
      permissions: { profileApprovalRoles: ["vp"], retainLegacyValue: true },
      profileReviewApprovalRoles: ["showrunner"],
    });
    await expect(prisma.chapterPermissionAudit.count({ where: { chapterId } })).resolves.toBe(0);
  });

  it("revokes a cached Showrunner review action as soon as the persisted policy changes", async () => {
    const session = { user: { id: showrunnerUserId, role: "LT_MEMBER" } };
    expect(await authorizeChapterAction(session, chapterId, "profile.review.approve")).toMatchObject({ ok: true });

    await updateProfileReviewApprovalPolicy({
      chapterId,
      actorUserId,
      profileReviewApprovalRoles: ["vp"],
    });

    expect(await authorizeChapterAction(session, chapterId, "profile.review.approve")).toMatchObject({ ok: false });
  });
});
