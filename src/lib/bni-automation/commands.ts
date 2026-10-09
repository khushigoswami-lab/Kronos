import { createHash } from "node:crypto";
import { format, subMonths } from "date-fns";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const RECEIPT_TRIGGER_TYPE = "AUTOMATION_COMMAND_RECEIPT";
const RECEIPT_VERSION = 1;
const BACKFILL_MONTHS = 5;

export const BNI_AUTOMATION_ACTIONS = [
  "VALIDATE",
  "ENABLE_SCHEDULE",
  "DISABLE_SCHEDULE",
  "START_INITIAL_SYNC",
  "RECONNECT",
] as const;

export type BniAutomationAction = (typeof BNI_AUTOMATION_ACTIONS)[number];

export type BniAutomationCommand = {
  chapterId: string;
  actorId: string;
  action: BniAutomationAction;
  idempotencyKey: string;
  now?: Date;
};

export type BniAutomationCommandResult = {
  action: BniAutomationAction;
  scheduleState: "ENABLED" | "DISABLED" | "NEVER_CONFIGURED";
  queuedJobIds: string[];
  replayed: boolean;
};

type StoredReceipt = {
  bniAutomationCommandReceipt?: {
    v?: number;
    idempotencyKey?: string;
    payloadHash?: string;
    result?: Omit<BniAutomationCommandResult, "replayed">;
  };
};

export class AutomationCommandConflictError extends Error {}
export class AutomationCommandValidationError extends Error {}

function canonicalPayloadHash(action: BniAutomationAction): string {
  return createHash("sha256")
    .update(JSON.stringify({ v: RECEIPT_VERSION, action }))
    .digest("hex");
}

function requireCredential(
  credential: { id: string; isValidated: boolean } | null,
): asserts credential is { id: string; isValidated: boolean } {
  if (!credential) {
    throw new AutomationCommandValidationError(
      "BNI credentials must be configured before this automation command can run.",
    );
  }
}

function requireValidatedCredential(
  credential: { id: string; isValidated: boolean } | null,
): asserts credential is { id: string; isValidated: true } {
  requireCredential(credential);
  if (!credential.isValidated) {
    throw new AutomationCommandValidationError(
      "Validate BNI credentials before enabling scheduled fetches or starting the initial sync.",
    );
  }
}

async function enableSchedule(
  tx: Prisma.TransactionClient,
  chapterId: string,
) {
  return tx.bniFetchSchedule.upsert({
    where: { chapterId },
    create: {
      chapterId,
      isEnabled: true,
      useMeetingDayScheduling: true,
      autoFetchPalms: true,
      autoFetchSponsor: true,
      autoFetchSlipsAudit: true,
      autoImportReports: true,
      timezone: "Asia/Kolkata",
    },
    update: {
      isEnabled: true,
      useMeetingDayScheduling: true,
      nextScheduledAt: null,
    },
    select: { id: true, isEnabled: true },
  });
}

async function disableSchedule(
  tx: Prisma.TransactionClient,
  chapterId: string,
) {
  return tx.bniFetchSchedule.upsert({
    where: { chapterId },
    create: {
      chapterId,
      isEnabled: false,
      useMeetingDayScheduling: true,
    },
    update: {
      isEnabled: false,
    },
    select: { id: true, isEnabled: true },
  });
}

async function queueValidationIfNeeded(
  tx: Prisma.TransactionClient,
  chapterId: string,
  actorId: string,
): Promise<string[]> {
  const active = await tx.bniFetchJob.findFirst({
    where: {
      chapterId,
      triggerType: "VALIDATION",
      status: { in: ["PENDING", "PROCESSING"] },
    },
    select: { id: true },
  });
  if (active) return [active.id];

  await tx.bniCredential.update({
    where: { chapterId },
    data: {
      isValidated: false,
      validationStatus: "INITIALIZING",
      validationError: null,
    },
  });

  const job = await tx.bniFetchJob.create({
    data: {
      chapterId,
      reportTypes: ["SPONSOR"],
      status: "PENDING",
      priority: 100,
      triggeredBy: actorId,
      triggerType: "VALIDATION",
    },
    select: { id: true },
  });
  return [job.id];
}

async function queueInitialSyncIfNeeded(
  tx: Prisma.TransactionClient,
  chapterId: string,
  actorId: string,
  now: Date,
): Promise<string[]> {
  const active = await tx.bniFetchJob.findFirst({
    where: {
      chapterId,
      triggerType: { in: ["CONNECT_INITIAL_FETCH", "CONNECT_BACKFILL"] },
      status: { in: ["PENDING", "PROCESSING"] },
    },
    select: { id: true },
  });
  if (active) return [active.id];

  const initial = await tx.bniFetchJob.create({
    data: {
      chapterId,
      reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING", "PALMS", "SPONSOR", "SLIPS_AUDIT"],
      status: "PENDING",
      priority: 100,
      triggeredBy: actorId,
      triggerType: "CONNECT_INITIAL_FETCH",
    },
    select: { id: true },
  });
  const jobIds = [initial.id];
  for (let monthOffset = 1; monthOffset <= BACKFILL_MONTHS; monthOffset += 1) {
    const backfill = await tx.bniFetchJob.create({
      data: {
        chapterId,
        reportTypes: ["PALMS", "SPONSOR"],
        reportMonth: format(subMonths(now, monthOffset), "yyyy-MM"),
        status: "PENDING",
        priority: 90,
        triggeredBy: actorId,
        triggerType: "CONNECT_BACKFILL",
      },
      select: { id: true },
    });
    jobIds.push(backfill.id);
  }
  return jobIds;
}

function receiptResult(
  stored: StoredReceipt,
  action: BniAutomationAction,
  idempotencyKey: string,
  payloadHash: string,
): BniAutomationCommandResult | null {
  const receipt = stored.bniAutomationCommandReceipt;
  if (!receipt || receipt.v !== RECEIPT_VERSION || receipt.idempotencyKey !== idempotencyKey) {
    return null;
  }
  if (receipt.payloadHash !== payloadHash) {
    throw new AutomationCommandConflictError(
      "This idempotency key was already accepted for a different automation command.",
    );
  }
  if (!receipt.result || receipt.result.action !== action) {
    throw new AutomationCommandConflictError(
      "This idempotency key does not contain a valid automation command receipt.",
    );
  }
  return { ...receipt.result, replayed: true };
}

async function persistReceipt(
  tx: Prisma.TransactionClient,
  command: Required<Pick<BniAutomationCommand, "chapterId" | "actorId" | "action" | "idempotencyKey">>,
  payloadHash: string,
  result: Omit<BniAutomationCommandResult, "replayed">,
  now: Date,
): Promise<void> {
  await tx.bniFetchJob.create({
    data: {
      chapterId: command.chapterId,
      reportTypes: [],
      status: "COMPLETED",
      priority: -100,
      triggeredBy: command.actorId,
      triggerType: RECEIPT_TRIGGER_TYPE,
      completedAt: now,
      resultData: {
        bniAutomationCommandReceipt: {
          v: RECEIPT_VERSION,
          idempotencyKey: command.idempotencyKey,
          payloadHash,
          result,
        },
      } as Prisma.InputJsonValue,
    },
  });
}

/**
 * Runs an operator-requested BNI automation command. The PostgreSQL advisory
 * lock serializes all chapter commands, including separate app processes,
 * while the completed receipt makes a retried request replay-safe after its
 * jobs have started or completed.
 */
export async function executeBniAutomationCommand(
  input: BniAutomationCommand,
): Promise<BniAutomationCommandResult> {
  const idempotencyKey = input.idempotencyKey.trim();
  if (!idempotencyKey) {
    throw new AutomationCommandValidationError("An idempotency key is required.");
  }
  const command = { ...input, idempotencyKey };
  const now = input.now ?? new Date();
  const payloadHash = canonicalPayloadHash(command.action);

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bni-automation:v${RECEIPT_VERSION}:${command.chapterId}`}))`;

    const previous = await tx.bniFetchJob.findFirst({
      where: {
        chapterId: command.chapterId,
        triggerType: RECEIPT_TRIGGER_TYPE,
        resultData: {
          path: ["bniAutomationCommandReceipt", "idempotencyKey"],
          equals: command.idempotencyKey,
        },
      },
      select: { resultData: true },
    });
    const replay = previous
      ? receiptResult(previous.resultData as StoredReceipt, command.action, command.idempotencyKey, payloadHash)
      : null;
    if (replay) return replay;

    const credential = await tx.bniCredential.findUnique({
      where: { chapterId: command.chapterId },
      select: { id: true, isValidated: true },
    });
    let result: Omit<BniAutomationCommandResult, "replayed">;

    switch (command.action) {
      case "VALIDATE": {
        requireCredential(credential);
        result = {
          action: command.action,
          scheduleState: "NEVER_CONFIGURED",
          queuedJobIds: await queueValidationIfNeeded(tx, command.chapterId, command.actorId),
        };
        const schedule = await tx.bniFetchSchedule.findUnique({
          where: { chapterId: command.chapterId },
          select: { isEnabled: true },
        });
        result.scheduleState = !schedule ? "NEVER_CONFIGURED" : schedule.isEnabled ? "ENABLED" : "DISABLED";
        break;
      }
      case "ENABLE_SCHEDULE": {
        requireValidatedCredential(credential);
        await enableSchedule(tx, command.chapterId);
        result = { action: command.action, scheduleState: "ENABLED", queuedJobIds: [] };
        break;
      }
      case "DISABLE_SCHEDULE": {
        await disableSchedule(tx, command.chapterId);
        result = { action: command.action, scheduleState: "DISABLED", queuedJobIds: [] };
        break;
      }
      case "START_INITIAL_SYNC": {
        requireValidatedCredential(credential);
        const schedule = await tx.bniFetchSchedule.findUnique({
          where: { chapterId: command.chapterId },
          select: { isEnabled: true },
        });
        if (!schedule?.isEnabled) {
          throw new AutomationCommandValidationError(
            "Enable scheduled fetches before starting the initial sync.",
          );
        }
        result = {
          action: command.action,
          scheduleState: "ENABLED",
          queuedJobIds: await queueInitialSyncIfNeeded(tx, command.chapterId, command.actorId, now),
        };
        break;
      }
      case "RECONNECT": {
        requireCredential(credential);
        await enableSchedule(tx, command.chapterId);
        result = {
          action: command.action,
          scheduleState: "ENABLED",
          queuedJobIds: await queueValidationIfNeeded(tx, command.chapterId, command.actorId),
        };
        break;
      }
    }

    await persistReceipt(tx, command, payloadHash, result, now);
    return { ...result, replayed: false };
  });
}
