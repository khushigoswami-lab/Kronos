// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it, vi } from "vitest";
import { processPendingChapterProvisioningNotifications } from "../chapter-provisioning-notification-processor";

const testUrl = process.env.BNI_CHAPTER_PROVISIONING_NOTIFICATION_TEST_DATABASE_URL;
const fixture = testUrl ? new URL(testUrl) : null;
if (fixture && (fixture.hostname !== "127.0.0.1" || fixture.port !== "55457" || fixture.pathname !== "/bni_o_notification_processor")) {
  throw new Error("Chapter-provisioning notification tests require the explicit isolated notification fixture");
}
const db = new PrismaClient({ datasources: { db: { url: testUrl ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
let nextVersion = 0;

async function nextDefaultVersion() {
  const latest = await db.roleDefaultVersion.aggregate({ _max: { versionNumber: true } });
  nextVersion = Math.max(nextVersion, latest._max.versionNumber ?? 0) + 1;
  return nextVersion;
}

async function notificationFixture(label: string, status: "PENDING" | "DELIVERING" = "PENDING") {
  const suffix = `${label}-${randomUUID()}`;
  const chapter = await db.chapter.create({ data: { name: `O notification ${suffix}`, slug: `o-notification-${suffix}` } });
  const recipient = await db.user.create({
    data: {
      email: `o-notification-${suffix}@fixture.invalid`, passwordHash: "fixture-only", role: "CHAPTER_ADMIN", chapterId: chapter.id,
      firstName: "Notification", lastName: "Recipient", status: "INACTIVE", activationPending: true,
    },
  });
  const defaults = await db.roleDefaultVersion.create({
    data: {
      versionNumber: await nextDefaultVersion(), createdBy: recipient.id, sourceKind: "fixture", sourceReference: null,
      sourceManifestHash: "a".repeat(64), manifestHash: "b".repeat(64),
    },
  });
  const receipt = await db.chapterProvisioningReceipt.create({
    data: {
      scopeKind: "ADMIN_USER", scopeId: recipient.id, requestId: randomUUID(), requestHash: "c".repeat(64),
      chapterId: chapter.id, defaultVersionId: defaults.id, resultJson: { chapterId: chapter.id, fixture: true },
    },
  });
  const notification = await db.chapterProvisioningNotification.create({
    data: {
      receiptId: receipt.id, recipientUserId: recipient.id, template: "CHAPTER_PROVISIONED_SETUP",
      deliveryKey: `fixture:${suffix}`, status,
      ...(status === "DELIVERING" ? { attempts: 1, leaseExpiresAt: new Date(Date.now() - 1_000) } : {}),
    },
  });
  return { chapter, recipient, notification };
}

describe.skipIf(!testUrl).sequential("chapter provisioning notification processor against isolated PostgreSQL", () => {
  afterAll(async () => { await db.$disconnect(); });

  it("claims a pending notification exactly once across concurrent processors and sends safe metadata only", async () => {
    const fixture = await notificationFixture("race");
    let release: (() => void) | undefined;
    const releaseDelivery = new Promise<void>((resolve) => { release = resolve; });
    const deliveryStarted = Promise.withResolvers<void>();
    const deliver = vi.fn(async (input: { deliveryKey: string; recipientEmail: string; recipientName: string; chapterName: string }) => {
      deliveryStarted.resolve();
      await releaseDelivery;
      return input;
    });

    const first = processPendingChapterProvisioningNotifications({ prisma: db, deliver, limit: 1, leaseMs: 60_000 });
    await deliveryStarted.promise;
    const second = await processPendingChapterProvisioningNotifications({ prisma: db, deliver, limit: 1, leaseMs: 60_000 });
    release!();
    const firstResult = await first;

    expect(firstResult).toMatchObject({ claimed: 1, sent: 1, movedToReview: 0 });
    expect(second).toMatchObject({ claimed: 0, sent: 0 });
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(deliver).toHaveBeenCalledWith({
      deliveryKey: fixture.notification.deliveryKey,
      recipientEmail: fixture.recipient.email,
      recipientName: "Notification Recipient",
      chapterName: fixture.chapter.name,
    });
    expect(await db.chapterProvisioningNotification.findUniqueOrThrow({ where: { id: fixture.notification.id } })).toMatchObject({
      status: "SENT", attempts: 1,
    });
  });

  it("moves a failed provider handoff to DELIVERY_REVIEW and never blindly sends it again", async () => {
    const fixture = await notificationFixture("failure");
    const deliver = vi.fn(async () => { throw new Error("fixture provider ambiguity"); });

    const first = await processPendingChapterProvisioningNotifications({ prisma: db, deliver, limit: 1 });
    const second = await processPendingChapterProvisioningNotifications({ prisma: db, deliver, limit: 1 });

    expect(first).toMatchObject({ claimed: 1, sent: 0, movedToReview: 1 });
    expect(second).toMatchObject({ claimed: 0, sent: 0, movedToReview: 0 });
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(await db.chapterProvisioningNotification.findUniqueOrThrow({ where: { id: fixture.notification.id } })).toMatchObject({
      status: "DELIVERY_REVIEW", attempts: 1, sentAt: null,
    });
  });

  it("moves an expired in-flight claim to DELIVERY_REVIEW without sending it", async () => {
    const fixture = await notificationFixture("stale", "DELIVERING");
    const deliver = vi.fn();

    const result = await processPendingChapterProvisioningNotifications({ prisma: db, deliver, limit: 1 });

    expect(result).toMatchObject({ claimed: 0, sent: 0, movedToReview: 1 });
    expect(deliver).not.toHaveBeenCalled();
    expect(await db.chapterProvisioningNotification.findUniqueOrThrow({ where: { id: fixture.notification.id } })).toMatchObject({
      status: "DELIVERY_REVIEW", attempts: 1,
    });
  });
});

