// @vitest-environment node
import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("../db/prisma", () => ({
  prisma: {
    chapter: {
      findMany: vi.fn(),
    },
    bniFetchSchedule: {
      upsert: vi.fn(),
    },
    bniFetchJob: {
      findFirst: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    bniFetchHistory: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("../utils/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { prisma } from "../db/prisma";
import { reconcileChaptersWithCredentials } from "../queue/reconcile";

describe("reconcileChaptersWithCredentials", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does nothing when no chapters have credentials", async () => {
    vi.mocked(prisma.chapter.findMany).mockResolvedValue([] as never);
    await reconcileChaptersWithCredentials();
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });

  it("auto-enables schedule and creates validation job for unvalidated chapter", async () => {
    vi.mocked(prisma.chapter.findMany).mockResolvedValue([
      {
        id: "ch-1",
        timezone: "Asia/Kolkata",
        bniCredential: { isValidated: false },
        bniFetchSchedule: null,
      },
    ] as never);
    vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue(null);

    await reconcileChaptersWithCredentials();

    expect(prisma.bniFetchSchedule.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { chapterId: "ch-1" },
        create: expect.objectContaining({ isEnabled: true }),
      })
    );

    expect(prisma.bniFetchJob.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          chapterId: "ch-1",
          triggerType: "VALIDATION",
          priority: 100,
        }),
      })
    );
  });

  it("queues initial fetch and backfills when credentials validated but never fetched", async () => {
    vi.mocked(prisma.chapter.findMany).mockResolvedValue([
      {
        id: "ch-2",
        timezone: "Asia/Kolkata",
        bniCredential: { isValidated: true },
        bniFetchSchedule: { isEnabled: true },
      },
    ] as never);
    // 1st: no active job; 2nd: no recent connect attempt
    vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.bniFetchHistory.findFirst).mockResolvedValue(null); // Never fetched PALMS

    await reconcileChaptersWithCredentials();

    const createCalls = vi.mocked(prisma.bniFetchJob.create).mock.calls;
    // 1 initial fetch + 5 backfill months = 6 jobs
    expect(createCalls.length).toBe(6);
    expect(createCalls[0][0].data.triggerType).toBe("CONNECT_INITIAL_FETCH");
    expect(createCalls[1][0].data.triggerType).toBe("CONNECT_BACKFILL");
  });

  it("skips re-queue when a connect fetch was attempted in the last hour", async () => {
    vi.mocked(prisma.chapter.findMany).mockResolvedValue([
      {
        id: "ch-4",
        timezone: "Asia/Kolkata",
        bniCredential: { isValidated: true },
        bniFetchSchedule: { isEnabled: true },
      },
    ] as never);
    vi.mocked(prisma.bniFetchJob.findFirst)
      .mockResolvedValueOnce(null) // no active job
      .mockResolvedValueOnce({ id: "recent-job" } as never); // recent connect attempt
    vi.mocked(prisma.bniFetchHistory.findFirst).mockResolvedValue(null);

    await reconcileChaptersWithCredentials();

    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });

  it("skips job creation when an active job is already running", async () => {
    vi.mocked(prisma.chapter.findMany).mockResolvedValue([
      {
        id: "ch-3",
        timezone: "Asia/Kolkata",
        bniCredential: { isValidated: false },
        bniFetchSchedule: { isEnabled: true },
      },
    ] as never);
    vi.mocked(prisma.bniFetchJob.findFirst).mockResolvedValue({ id: "job-1" } as never);

    await reconcileChaptersWithCredentials();

    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });
});
