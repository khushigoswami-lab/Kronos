import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockTx } = vi.hoisted(() => {
  const mockTx = {
    $executeRaw: vi.fn(),
    bniCredential: { findUnique: vi.fn(), update: vi.fn() },
    bniFetchSchedule: { findUnique: vi.fn(), upsert: vi.fn() },
    bniFetchJob: { findFirst: vi.fn(), create: vi.fn() },
  };
  return {
    mockTx,
    mockPrisma: {
      $transaction: vi.fn(async (callback: (tx: typeof mockTx) => unknown) => callback(mockTx)),
    },
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import {
  AutomationCommandConflictError,
  executeBniAutomationCommand,
} from "../commands";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACTOR_ID = "admin-a";

type Receipt = { id: string; resultData: Record<string, unknown> } | null;

function commandReceipt(result: Record<string, unknown>, action = "START_INITIAL_SYNC") {
  return {
    id: "receipt-1",
    resultData: {
      bniAutomationCommandReceipt: {
        v: 1,
        idempotencyKey: "same-request-key",
        payloadHash: action === "START_INITIAL_SYNC" ? "unused-in-test" : "different-action-hash",
        result,
      },
    },
  };
}

describe("executeBniAutomationCommand", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTx.$executeRaw.mockResolvedValue(1);
    mockTx.bniCredential.findUnique.mockResolvedValue({ id: "credential-1", isValidated: true });
    mockTx.bniFetchSchedule.findUnique.mockResolvedValue({ id: "schedule-1", isEnabled: true });
    mockTx.bniFetchSchedule.upsert.mockResolvedValue({ id: "schedule-1", isEnabled: true });
  });

  it("stores one initial-sync receipt and returns it after the jobs no longer remain pending", async () => {
    let receipt: Receipt = null;
    let jobIndex = 0;
    mockTx.bniFetchJob.findFirst.mockImplementation(async (args: { where?: { triggerType?: string } }) => {
      if (args.where?.triggerType === "AUTOMATION_COMMAND_RECEIPT") return receipt;
      return null;
    });
    mockTx.bniFetchJob.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
      if (data.triggerType === "AUTOMATION_COMMAND_RECEIPT") {
        receipt = { id: "receipt-1", resultData: data.resultData as Record<string, unknown> };
        return receipt;
      }
      jobIndex += 1;
      return { id: `job-${jobIndex}` };
    });

    const first = await executeBniAutomationCommand({
      chapterId: CHAPTER_ID,
      actorId: ACTOR_ID,
      action: "START_INITIAL_SYNC",
      idempotencyKey: "same-request-key",
      now: new Date("2026-10-03T00:00:00.000Z"),
    });
    const second = await executeBniAutomationCommand({
      chapterId: CHAPTER_ID,
      actorId: ACTOR_ID,
      action: "START_INITIAL_SYNC",
      idempotencyKey: "same-request-key",
      now: new Date("2026-10-03T00:00:00.000Z"),
    });

    expect(jobIndex).toBe(6);
    expect(mockTx.bniFetchJob.create).toHaveBeenCalledTimes(7);
    expect(second).toMatchObject({ ...first, replayed: true });
    expect(mockTx.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it("rejects a changed command body that reuses an accepted idempotency key", async () => {
    const receipt = commandReceipt({ action: "START_INITIAL_SYNC", queuedJobIds: ["job-1"] });
    mockTx.bniFetchJob.findFirst.mockResolvedValue(receipt);

    await expect(
      executeBniAutomationCommand({
        chapterId: CHAPTER_ID,
        actorId: ACTOR_ID,
        action: "DISABLE_SCHEDULE",
        idempotencyKey: "same-request-key",
      }),
    ).rejects.toBeInstanceOf(AutomationCommandConflictError);

    expect(mockTx.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(mockTx.bniFetchJob.create).not.toHaveBeenCalled();
  });

  it("does not create a schedule or command job when enable lacks credentials", async () => {
    mockTx.bniFetchJob.findFirst.mockResolvedValue(null);
    mockTx.bniCredential.findUnique.mockResolvedValue(null);

    await expect(
      executeBniAutomationCommand({
        chapterId: CHAPTER_ID,
        actorId: ACTOR_ID,
        action: "ENABLE_SCHEDULE",
        idempotencyKey: "missing-credential-key",
      }),
    ).rejects.toThrow(/credentials/i);

    expect(mockTx.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(mockTx.bniFetchJob.create).not.toHaveBeenCalled();
  });

  it("queues validation explicitly and marks the credential as awaiting validation", async () => {
    mockTx.bniFetchJob.findFirst.mockResolvedValue(null);
    mockTx.bniFetchJob.create.mockResolvedValue({ id: "validation-1" });

    await expect(
      executeBniAutomationCommand({
        chapterId: CHAPTER_ID,
        actorId: ACTOR_ID,
        action: "VALIDATE",
        idempotencyKey: "validate-request-key",
      }),
    ).resolves.toMatchObject({ action: "VALIDATE", queuedJobIds: ["validation-1"] });

    expect(mockTx.bniCredential.update).toHaveBeenCalledWith({
      where: { chapterId: CHAPTER_ID },
      data: { isValidated: false, validationStatus: "INITIALIZING", validationError: null },
    });
  });

  it("re-enabling an existing schedule sets useMeetingDayScheduling to true and clears nextScheduledAt", async () => {
    mockTx.bniFetchJob.findFirst.mockResolvedValue(null);
    mockTx.bniFetchJob.create.mockResolvedValue({ id: "validation-1" });

    await executeBniAutomationCommand({
      chapterId: CHAPTER_ID,
      actorId: ACTOR_ID,
      action: "ENABLE_SCHEDULE",
      idempotencyKey: "enable-ramp-key",
    });

    expect(mockTx.bniFetchSchedule.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { chapterId: CHAPTER_ID },
        update: {
          isEnabled: true,
          useMeetingDayScheduling: true,
          nextScheduledAt: null,
        },
      }),
    );
  });

  it("disable schedule creates row with useMeetingDayScheduling true", async () => {
    mockTx.bniFetchJob.findFirst.mockResolvedValue(null);

    await executeBniAutomationCommand({
      chapterId: CHAPTER_ID,
      actorId: ACTOR_ID,
      action: "DISABLE_SCHEDULE",
      idempotencyKey: "disable-ramp-key",
    });

    expect(mockTx.bniFetchSchedule.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { chapterId: CHAPTER_ID },
        create: {
          chapterId: CHAPTER_ID,
          isEnabled: false,
          useMeetingDayScheduling: true,
        },
      }),
    );
  });
});
