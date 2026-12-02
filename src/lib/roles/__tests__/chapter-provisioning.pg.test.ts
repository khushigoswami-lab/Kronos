// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bindChapterProvisioningAuthority, parseChapterProvisioningCommand } from "../chapter-provisioning-contract";
import { provisionChapterOnce, type ChapterProvisioningInitializerContext } from "../chapter-provisioning";
import { bootstrapCanonicalRoleDefaults } from "../role-default-versions";
import { createOnboardingAttemptCapability, derivePendingOnboardingSecret } from "@/lib/billing/onboarding-attempt";
import { DEFAULT_STARTER_SLIDE_KEYS, SLIDE_CATALOG } from "@/lib/ppt-slides";
import { createManagedLayoutDocument } from "@/lib/ppt/managed-layout-catalog";

const testUrl = process.env.BNI_CHAPTER_PROVISIONING_TEST_DATABASE_URL;
const fixture = testUrl ? new URL(testUrl) : null;
if (fixture && (fixture.hostname !== "127.0.0.1" || fixture.port !== "55457" || fixture.pathname !== "/bni_o_provisioning")) {
  throw new Error("Chapter-provisioning PG tests require the explicit isolated O fixture");
}
const db = new PrismaClient({ datasources: { db: { url: testUrl ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
const canonicalSource = {
  roleJson: readFileSync(new URL("./fixtures/canonical-kronos-role-metadata.json", import.meta.url), "utf8"),
  mappingJson: readFileSync(new URL("./fixtures/canonical-kronos-role-mapping-metadata.json", import.meta.url), "utf8"),
};

function directCommand(label: string, creationRequestId: string = randomUUID()) {
  return parseChapterProvisioningCommand({
    creationRequestId,
    input: { name: `O Provision ${label}`, memberBandId: "31-40" },
  });
}

describe.skipIf(!testUrl).sequential("chapter provisioning against isolated PostgreSQL", () => {
  let defaultActorId: string;

  beforeAll(async () => {
    const actor = await db.user.create({ data: { email: `o-default-${randomUUID()}@fixture.invalid`, passwordHash: "fixture-only", role: "SUPER_ADMIN", firstName: "Defaults", lastName: "Actor" } });
    defaultActorId = actor.id;
    await bootstrapCanonicalRoleDefaults(canonicalSource, defaultActorId, db);
  });
  afterAll(async () => { await db.$disconnect(); });

  it("creates a new chapter once from published defaults and replays the exact SA request without another chapter or outbox row", async () => {
    const actor = await db.user.create({ data: { email: `o-sa-${randomUUID()}@fixture.invalid`, passwordHash: "fixture-only", role: "SUPER_ADMIN", firstName: "SA", lastName: "Actor" } });
    const command = directCommand(randomUUID());
    const authority = { kind: "ADMIN_USER" as const, userId: actor.id };
    const expectedRequest = bindChapterProvisioningAuthority(command, authority);

    const first = await provisionChapterOnce({ prisma: db, command, authority });
    const replay = await provisionChapterOnce({ prisma: db, command, authority });

    expect(first.state).toBe("CREATED");
    expect(replay).toEqual({ state: "REPLAY", result: first.result });
    expect(first.result.pendingOnboardingId).toBeUndefined();
    const chapter = await db.chapter.findUniqueOrThrow({ where: { id: first.result.chapterId } });
    expect(chapter.roleDefaultVersionId).toBe(first.result.roleDefaultVersionId);
    expect(await db.roleDefinition.count({ where: { chapterId: chapter.id } })).toBe(first.result.roleCount);
    expect(await db.roleSlideMapping.count({ where: { chapterId: chapter.id } })).toBe(first.result.mappingCount);
    expect(await db.chapterModuleSubscription.count({ where: { chapterId: chapter.id } })).toBe(0);
    expect(await db.chapterProvisioningReceipt.count({ where: { scopeKind: "ADMIN_USER", scopeId: actor.id, requestId: command.creationRequestId, requestHash: expectedRequest.requestHash } })).toBe(1);
    expect(await db.chapterProvisioningNotification.count({ where: { recipientUserId: actor.id } })).toBe(1);

    const changed = directCommand(randomUUID(), command.creationRequestId);
    await expect(provisionChapterOnce({ prisma: db, command: changed, authority })).rejects.toMatchObject({ status: 409 });
    expect(await db.chapterProvisioningReceipt.count({ where: { scopeKind: "ADMIN_USER", scopeId: actor.id, requestId: command.creationRequestId } })).toBe(1);
  });

  it("seeds curated starter slides, theme-inheriting MasterLayouts, and active role defaults on provisionChapterOnce", async () => {
    const actor = await db.user.create({ data: { email: `o-defaults-${randomUUID()}@fixture.invalid`, passwordHash: "fixture-only", role: "SUPER_ADMIN", firstName: "Defaults", lastName: "Verify" } });
    const command = directCommand(randomUUID());
    const authority = { kind: "ADMIN_USER" as const, userId: actor.id };

    const result = await provisionChapterOnce({ prisma: db, command, authority });
    const chapterId = result.result.chapterId;

    const slides = await db.slideDefinition.findMany({ where: { chapterId } });
    expect(slides).toHaveLength(SLIDE_CATALOG.length);
    expect(slides.filter((s) => s.isEnabled).map((s) => s.slideKey).sort()).toEqual([...DEFAULT_STARTER_SLIDE_KEYS].sort());

    const welcome = slides.find((s) => s.slideKey === "slide_01_welcome");
    expect(welcome?.masterLayoutId).toBeTruthy();
    const expectedWelcomeDoc = createManagedLayoutDocument("bni-welcome-standard");
    expect(expectedWelcomeDoc.background).toEqual({ type: "theme" });
    expect(welcome?.appliedLayoutSnapshot).toEqual(expectedWelcomeDoc);

    const masterLayout = await db.masterLayout.findUniqueOrThrow({ where: { id: welcome!.masterLayoutId! } });
    expect(masterLayout.chapterId).toBe(chapterId);
    expect(masterLayout.document).toEqual(expectedWelcomeDoc);

    const showrunner = await db.roleDefinition.findUniqueOrThrow({ where: { chapterId_slug: { chapterId, slug: "showrunner" } } });
    expect(showrunner.displayOrder).toBe(4);
    expect(showrunner.allowMultiple).toBe(false);

    for (const [slug, slideId] of [
      ["title-sponsor", "slide_05_title_sponsor"],
      ["gold-sponsor", "slide_06_gold_sponsor"],
      ["chapter-partners", "slide_08_chapter_partners"],
      ["visitor-gifting-partners", "slide_09_visitor_gifting_partners"],
      ["networking-education", "slide_35_networking_education"],
      ["feature-presentation", "slide_62_feature_presentor_1"],
      ["training-announcement", "slide_76_training_announcement"],
    ] as const) {
      const role = await db.roleDefinition.findUniqueOrThrow({
        where: { chapterId_slug: { chapterId, slug } },
        include: { slideMappings: true },
      });
      expect(role.isActive).toBe(true);
      expect(role.slideMappings.some((m) => m.slideId === slideId)).toBe(true);
    }
  });

  it("serializes concurrent same-key SA requests before receipt lookup and slug reservation", async () => {
    const actor = await db.user.create({ data: { email: `o-race-${randomUUID()}@fixture.invalid`, passwordHash: "fixture-only", role: "SUPER_ADMIN", firstName: "Race", lastName: "Actor" } });
    const command = directCommand(randomUUID());
    const authority = { kind: "ADMIN_USER" as const, userId: actor.id };
    const outcomes = await Promise.all([
      provisionChapterOnce({ prisma: db, command, authority }),
      provisionChapterOnce({ prisma: db, command, authority }),
    ]);

    expect(outcomes.map((outcome) => outcome.state).sort()).toEqual(["CREATED", "REPLAY"]);
    const chapterId = outcomes[0].result.chapterId;
    expect(outcomes[1].result.chapterId).toBe(chapterId);
    expect(await db.chapterProvisioningReceipt.count({ where: { scopeKind: "ADMIN_USER", scopeId: actor.id, requestId: command.creationRequestId } })).toBe(1);
    expect(await db.chapterProvisioningNotification.count({ where: { receipt: { scopeKind: "ADMIN_USER", scopeId: actor.id, requestId: command.creationRequestId } } })).toBe(1);
  });

  it("rejects an activation-pending SUPER_ADMIN before it can create a receipt or chapter", async () => {
    const actor = await db.user.create({
      data: {
        email: `o-pending-sa-${randomUUID()}@fixture.invalid`, passwordHash: "fixture-only", role: "SUPER_ADMIN",
        firstName: "Pending", lastName: "SA", status: "ACTIVE", activationPending: true,
      },
    });
    const command = directCommand(randomUUID());

    await expect(provisionChapterOnce({ prisma: db, command, authority: { kind: "ADMIN_USER", userId: actor.id } }))
      .rejects.toMatchObject({ status: 403 });
    expect(await db.chapter.count({ where: { name: command.input.name } })).toBe(0);
    expect(await db.chapterProvisioningReceipt.count({ where: { scopeKind: "ADMIN_USER", scopeId: actor.id, requestId: command.creationRequestId } })).toBe(0);
  });

  it("locks and binds a verified onboarding attempt, then skips initializer and credential work on replay", async () => {
    const issued = createOnboardingAttemptCapability(new Date());
    await db.onboardingAttempt.create({ data: issued.record });
    const authority = { kind: "ONBOARDING_ATTEMPT" as const, attemptId: issued.record.id, capabilitySecret: issued.secret };
    const unique = randomUUID();
    const command = parseChapterProvisioningCommand({
      creationRequestId: randomUUID(),
      input: { name: `O Onboarding ${unique}`, memberBandId: "31-40" },
      signup: {
        memberBandId: "31-40", chapterName: `O Onboarding ${unique}`, adminEmail: `o-onboarding-${unique}@fixture.invalid`, meetingDay: "WEDNESDAY",
        skipLtSetup: false, ltRoleCount: 3, adminFirstName: "Pending", adminLastName: "Admin", password: "candidate-password", confirmPassword: "candidate-password",
      },
    });
    let initializations = 0;
    const initializer = async ({ tx, chapterId, onboardingAttemptExpiresAt }: ChapterProvisioningInitializerContext) => {
      initializations += 1;
      const pendingId = randomUUID();
      const secret = derivePendingOnboardingSecret(authority, pendingId);
      const admin = await tx.user.create({
        data: {
          email: command.signup!.adminEmail, passwordHash: "generated-only-inside-callback", role: "CHAPTER_ADMIN", chapterId,
          firstName: command.signup!.adminFirstName, lastName: command.signup!.adminLastName, status: "INACTIVE", activationPending: true,
          chapterAccesses: { create: { chapterId, kind: "PRIMARY" } },
        },
      });
      await tx.pendingOnboarding.create({
        data: {
          id: pendingId, chapterId, adminUserId: admin.id, customerEmail: command.signup!.adminEmail,
          acceptedPlanHash: command.requestHash, capabilityHash: createHash("sha256").update(secret).digest("hex"),
          expiresAt: onboardingAttemptExpiresAt,
        },
      });
      return { kind: "ONBOARDING_ADMIN" as const, recipientUserId: admin.id };
    };

    const first = await provisionChapterOnce({ prisma: db, command, authority, initializer });
    const replay = await provisionChapterOnce({ prisma: db, command, authority, initializer });

    expect(first.state).toBe("CREATED");
    expect(replay).toEqual({ state: "REPLAY", result: first.result });
    expect(initializations).toBe(1);
    expect(first.result.pendingOnboardingId).toMatch(/^[a-f\d-]{36}$/i);
    const pending = await db.pendingOnboarding.findUniqueOrThrow({ where: { id: first.result.pendingOnboardingId } });
    expect(pending).toMatchObject({ chapterId: first.result.chapterId, status: "PENDING", acceptedPlanHash: command.requestHash });
    const attempt = await db.onboardingAttempt.findUniqueOrThrow({ where: { id: authority.attemptId } });
    expect(attempt).toMatchObject({ creationRequestId: command.creationRequestId, acceptedRequestHash: command.requestHash });
    expect(await db.chapterProvisioningNotification.count({ where: { receipt: { scopeKind: "ONBOARDING_ATTEMPT", scopeId: authority.attemptId } } })).toBe(1);

    const changed = parseChapterProvisioningCommand({
      creationRequestId: command.creationRequestId,
      input: { name: `O Onboarding Changed ${unique}`, memberBandId: "31-40" },
      signup: {
        memberBandId: "31-40", chapterName: `O Onboarding Changed ${unique}`, adminEmail: command.signup!.adminEmail, meetingDay: "WEDNESDAY",
        skipLtSetup: false, ltRoleCount: 3, adminFirstName: "Pending", adminLastName: "Admin", password: "different-password", confirmPassword: "different-password",
      },
    });
    await expect(provisionChapterOnce({ prisma: db, command: changed, authority, initializer })).rejects.toMatchObject({ status: 409 });
    expect(initializations).toBe(1);
  });

  it("rolls back the fresh chapter/default copy when the trusted onboarding initializer fails", async () => {
    const issued = createOnboardingAttemptCapability(new Date());
    await db.onboardingAttempt.create({ data: issued.record });
    const unique = randomUUID();
    const command = parseChapterProvisioningCommand({
      creationRequestId: randomUUID(),
      input: { name: `O Rollback ${unique}`, memberBandId: "31-40" },
      signup: {
        memberBandId: "31-40", chapterName: `O Rollback ${unique}`, adminEmail: `o-rollback-${unique}@fixture.invalid`, meetingDay: "WEDNESDAY",
        skipLtSetup: true, adminFirstName: "Rollback", adminLastName: "Admin", password: "candidate-password", confirmPassword: "candidate-password",
      },
    });
    const authority = { kind: "ONBOARDING_ATTEMPT" as const, attemptId: issued.record.id, capabilitySecret: issued.secret };
    await expect(provisionChapterOnce({
      prisma: db, command, authority,
      initializer: async () => { throw new Error("fixture initializer failure"); },
    })).rejects.toThrow("fixture initializer failure");

    expect(await db.chapter.count({ where: { name: command.input.name } })).toBe(0);
    expect(await db.chapterProvisioningReceipt.count({ where: { scopeKind: "ONBOARDING_ATTEMPT", scopeId: authority.attemptId } })).toBe(0);
    expect(await db.onboardingAttempt.findUniqueOrThrow({ where: { id: authority.attemptId } })).toMatchObject({ creationRequestId: null, acceptedRequestHash: null });
  });

  it("rolls back chapter, receipt, and notification when active-default copying fails", async () => {
    const actor = await db.user.create({ data: { email: `o-copy-failure-${randomUUID()}@fixture.invalid`, passwordHash: "fixture-only", role: "SUPER_ADMIN", firstName: "Copy", lastName: "Failure" } });
    const command = directCommand(randomUUID());
    const settings = await db.platformSettings.findUniqueOrThrow({ where: { id: "singleton" }, select: { activeRoleDefaultVersionId: true } });
    await db.platformSettings.update({ where: { id: "singleton" }, data: { activeRoleDefaultVersionId: null } });
    try {
      await expect(provisionChapterOnce({ prisma: db, command, authority: { kind: "ADMIN_USER", userId: actor.id } })).rejects.toMatchObject({ status: 503 });
      expect(await db.chapter.count({ where: { name: command.input.name } })).toBe(0);
      expect(await db.chapterProvisioningReceipt.count({ where: { scopeKind: "ADMIN_USER", scopeId: actor.id, requestId: command.creationRequestId } })).toBe(0);
      expect(await db.chapterProvisioningNotification.count({ where: { recipientUserId: actor.id } })).toBe(0);
    } finally {
      await db.platformSettings.update({ where: { id: "singleton" }, data: { activeRoleDefaultVersionId: settings.activeRoleDefaultVersionId } });
    }
  });
});
