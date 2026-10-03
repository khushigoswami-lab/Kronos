import { PrismaClient } from "@prisma/client";

export const CHAPTER_PROVISIONING_NOTIFICATION_TEMPLATE = "CHAPTER_PROVISIONED_SETUP" as const;
const DEFAULT_BATCH_LIMIT = 10;
const MAX_BATCH_LIMIT = 25;
const DEFAULT_LEASE_MS = 2 * 60_000;

type ProvisioningNotificationPrisma = Pick<PrismaClient, "$transaction" | "chapterProvisioningNotification">;

type ClaimedNotification = Readonly<{
  id: string;
  template: string;
  deliveryKey: string;
  recipient: Readonly<{ email: string; firstName: string; lastName: string }>;
  receipt: Readonly<{ chapter: Readonly<{ name: string }> }>;
}>;

export type ChapterProvisioningNotificationDelivery = (input: Readonly<{
  deliveryKey: string;
  recipientEmail: string;
  recipientName: string;
  chapterName: string;
}>) => Promise<void>;

export type ChapterProvisioningNotificationProcessResult = Readonly<{
  claimed: number;
  sent: number;
  movedToReview: number;
}>;

function validateLimit(limit: number | undefined): number {
  const result = limit ?? DEFAULT_BATCH_LIMIT;
  if (!Number.isInteger(result) || result < 1 || result > MAX_BATCH_LIMIT) {
    throw new Error(`Notification batch limit must be an integer from 1 to ${MAX_BATCH_LIMIT}.`);
  }
  return result;
}

function validateLeaseMs(leaseMs: number | undefined): number {
  const result = leaseMs ?? DEFAULT_LEASE_MS;
  if (!Number.isInteger(result) || result < 1 || result > 15 * 60_000) {
    throw new Error("Notification lease must be a positive bounded duration.");
  }
  return result;
}

async function moveExpiredClaimsToReview(prisma: ProvisioningNotificationPrisma, now: Date): Promise<number> {
  const moved = await prisma.chapterProvisioningNotification.updateMany({
    where: { status: "DELIVERING", leaseExpiresAt: { lt: now } },
    data: { status: "DELIVERY_REVIEW", leaseExpiresAt: null, nextAttemptAt: null },
  });
  return moved.count;
}

async function claimOnePendingNotification(
  prisma: ProvisioningNotificationPrisma,
  now: Date,
  leaseExpiresAt: Date,
): Promise<ClaimedNotification | null> {
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.$queryRaw<{ id: string }[]>`
      UPDATE "ChapterProvisioningNotification"
      SET
        "status" = 'DELIVERING'::"ChapterProvisioningNotificationStatus",
        "attempts" = "attempts" + 1,
        "leaseExpiresAt" = ${leaseExpiresAt},
        "nextAttemptAt" = NULL,
        "updatedAt" = ${now}
      WHERE "id" = (
        SELECT "id"
        FROM "ChapterProvisioningNotification"
        WHERE "status" = 'PENDING'::"ChapterProvisioningNotificationStatus"
          AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= ${now})
        ORDER BY "createdAt" ASC, "id" ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING "id"
    `;
    if (claimed.length !== 1) return null;
    return tx.chapterProvisioningNotification.findUnique({
      where: { id: claimed[0].id },
      select: {
        id: true,
        template: true,
        deliveryKey: true,
        recipient: { select: { email: true, firstName: true, lastName: true } },
        receipt: { select: { chapter: { select: { name: true } } } },
      },
    });
  });
}

async function moveClaimToReview(prisma: ProvisioningNotificationPrisma, notificationId: string): Promise<boolean> {
  const updated = await prisma.chapterProvisioningNotification.updateMany({
    where: { id: notificationId, status: "DELIVERING" },
    data: { status: "DELIVERY_REVIEW", leaseExpiresAt: null, nextAttemptAt: null },
  });
  return updated.count === 1;
}

/**
 * Claims and sends durable chapter-provisioning setup notices. SMTP does not
 * offer a provider-side idempotency key, so every ambiguous or failed handoff
 * ends in DELIVERY_REVIEW and is never automatically retried.
 */
export async function processPendingChapterProvisioningNotifications(input: Readonly<{
  prisma: ProvisioningNotificationPrisma;
  deliver: ChapterProvisioningNotificationDelivery;
  now?: Date;
  limit?: number;
  leaseMs?: number;
}>): Promise<ChapterProvisioningNotificationProcessResult> {
  const limit = validateLimit(input.limit);
  const leaseMs = validateLeaseMs(input.leaseMs);
  const now = input.now ?? new Date();
  let claimed = 0;
  let sent = 0;
  let movedToReview = await moveExpiredClaimsToReview(input.prisma, now);

  for (let index = 0; index < limit; index += 1) {
    const notification = await claimOnePendingNotification(input.prisma, now, new Date(now.getTime() + leaseMs));
    if (!notification) break;
    claimed += 1;

    if (notification.template !== CHAPTER_PROVISIONING_NOTIFICATION_TEMPLATE) {
      if (await moveClaimToReview(input.prisma, notification.id)) movedToReview += 1;
      continue;
    }

    try {
      await input.deliver({
        deliveryKey: notification.deliveryKey,
        recipientEmail: notification.recipient.email,
        recipientName: `${notification.recipient.firstName} ${notification.recipient.lastName}`.trim(),
        chapterName: notification.receipt.chapter.name,
      });
    } catch {
      if (await moveClaimToReview(input.prisma, notification.id)) movedToReview += 1;
      continue;
    }

    const completed = await input.prisma.chapterProvisioningNotification.updateMany({
      where: { id: notification.id, status: "DELIVERING" },
      data: { status: "SENT", sentAt: now, leaseExpiresAt: null, nextAttemptAt: null },
    });
    if (completed.count === 1) sent += 1;
  }

  return { claimed, sent, movedToReview };
}

