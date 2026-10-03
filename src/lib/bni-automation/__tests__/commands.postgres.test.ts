// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import {
  AutomationCommandConflictError,
  executeBniAutomationCommand,
} from "../commands";
import { reconcileChaptersWithCredentials } from "../../../../worker/src/queue/reconcile";

function isolatedDatabaseUrl(): string | null {
  const databaseUrl = process.env.BNI_AUTOMATION_TEST_DATABASE_URL;
  if (!databaseUrl) return null;

  const parsed = new URL(databaseUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    throw new Error("BNI_AUTOMATION_TEST_DATABASE_URL must point to a loopback PostgreSQL fixture.");
  }
  if (process.env.DATABASE_URL !== databaseUrl) {
    throw new Error("DATABASE_URL must exactly match BNI_AUTOMATION_TEST_DATABASE_URL for this fixture.");
  }
  return databaseUrl;
}

const databaseUrl = isolatedDatabaseUrl();
const postgresTest = databaseUrl ? it : it.skip;
const prisma = databaseUrl ? new PrismaClient({ datasources: { db: { url: databaseUrl } } }) : null;
const SLUG_PREFIX = `bni-command-fixture-${process.pid}`;
const CHAPTER_ID = "5f2bf20a-6b1d-4b7d-8c6e-000000000001";
const EMPTY_CHAPTER_ID = "5f2bf20a-6b1d-4b7d-8c6e-000000000002";

describe("BNI automation commands PostgreSQL fixture", () => {
  beforeAll(async () => {
    if (!prisma) return;
    await prisma.chapter.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
    await prisma.chapter.create({
      data: { id: CHAPTER_ID, name: "Synthetic BNI Command Fixture", slug: `${SLUG_PREFIX}-ready` },
    });
    await prisma.bniCredential.create({
      data: {
        chapterId: CHAPTER_ID,
        encryptedUsername: "fixture-user",
        encryptedPassword: "fixture-password",
        iv: "fixture-iv",
        isValidated: true,
        validationStatus: "COMPLETED",
        createdBy: "fixture-super-admin",
      },
    });
    await prisma.bniFetchSchedule.create({
      data: { chapterId: CHAPTER_ID, isEnabled: false, timezone: "Asia/Kolkata" },
    });
    await prisma.chapter.create({
      data: { id: EMPTY_CHAPTER_ID, name: "Synthetic Empty Fixture", slug: `${SLUG_PREFIX}-empty` },
    });
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.chapter.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
    await prisma.$disconnect();
  });

  postgresTest("serializes repeated commands, persists the receipt, and preserves a manual stop through reconciliation", async () => {
    await executeBniAutomationCommand({
      chapterId: CHAPTER_ID,
      actorId: "fixture-super-admin",
      action: "ENABLE_SCHEDULE",
      idempotencyKey: "fixture-enable-schedule",
    });

    const requests = Array.from({ length: 6 }, () =>
      executeBniAutomationCommand({
        chapterId: CHAPTER_ID,
        actorId: "fixture-super-admin",
        action: "START_INITIAL_SYNC",
        idempotencyKey: "fixture-initial-sync",
        now: new Date("2026-10-03T00:00:00.000Z"),
      }),
    );
    const results = await Promise.all(requests);

    expect(results.filter((result) => !result.replayed)).toHaveLength(1);
    expect(results.filter((result) => result.replayed)).toHaveLength(5);
    await expect(
      executeBniAutomationCommand({
        chapterId: CHAPTER_ID,
        actorId: "fixture-super-admin",
        action: "DISABLE_SCHEDULE",
        idempotencyKey: "fixture-initial-sync",
      }),
    ).rejects.toBeInstanceOf(AutomationCommandConflictError);

    expect(
      await prisma!.bniFetchJob.count({
        where: { chapterId: CHAPTER_ID, triggerType: { in: ["CONNECT_INITIAL_FETCH", "CONNECT_BACKFILL"] } },
      }),
    ).toBe(6);
    expect(
      await prisma!.bniFetchJob.count({
        where: { chapterId: CHAPTER_ID, triggerType: "AUTOMATION_COMMAND_RECEIPT" },
      }),
    ).toBe(2);

    await executeBniAutomationCommand({
      chapterId: CHAPTER_ID,
      actorId: "fixture-super-admin",
      action: "DISABLE_SCHEDULE",
      idempotencyKey: "fixture-disable-schedule",
    });
    await reconcileChaptersWithCredentials();

    await expect(
      prisma!.bniFetchSchedule.findUnique({
        where: { chapterId: CHAPTER_ID },
        select: { isEnabled: true },
      }),
    ).resolves.toEqual({ isEnabled: false });
  });

  postgresTest("rejects enable without credentials before creating a schedule, job, or receipt", async () => {
    await expect(
      executeBniAutomationCommand({
        chapterId: EMPTY_CHAPTER_ID,
        actorId: "fixture-super-admin",
        action: "ENABLE_SCHEDULE",
        idempotencyKey: "fixture-missing-credentials",
      }),
    ).rejects.toThrow(/credentials/i);

    await expect(prisma!.bniFetchSchedule.findUnique({ where: { chapterId: EMPTY_CHAPTER_ID } })).resolves.toBeNull();
    await expect(prisma!.bniFetchJob.count({ where: { chapterId: EMPTY_CHAPTER_ID } })).resolves.toBe(0);
  });
});
