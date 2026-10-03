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

    expect(prisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.deleteMany).not.toHaveBeenCalled();
  });

  it("does not create a schedule or validation job for a never-configured chapter", async () => {
    vi.mocked(prisma.chapter.findMany).mockResolvedValue([
      {
        id: "ch-1",
        timezone: "Asia/Kolkata",
        bniCredential: { isValidated: false },
        bniFetchSchedule: null,
      },
    ] as never);

    await reconcileChaptersWithCredentials();

    expect(prisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.findFirst).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.deleteMany).not.toHaveBeenCalled();
  });

  it("preserves an explicit manual disable after worker reconciliation", async () => {
    vi.mocked(prisma.chapter.findMany).mockResolvedValue([
      {
        id: "ch-2",
        timezone: "Asia/Kolkata",
        bniCredential: { isValidated: true },
        bniFetchSchedule: { isEnabled: false },
      },
    ] as never);

    await reconcileChaptersWithCredentials();

    expect(prisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.findFirst).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.deleteMany).not.toHaveBeenCalled();
  });

  it("does not queue initial or backfill work for an enabled schedule on restart", async () => {
    vi.mocked(prisma.chapter.findMany).mockResolvedValue([
      {
        id: "ch-4",
        timezone: "Asia/Kolkata",
        bniCredential: { isValidated: true },
        bniFetchSchedule: { isEnabled: true },
      },
    ] as never);

    await reconcileChaptersWithCredentials();

    expect(prisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.findFirst).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.deleteMany).not.toHaveBeenCalled();
  });

  it("does not touch queued work while observing credential-bearing chapters", async () => {
    vi.mocked(prisma.chapter.findMany).mockResolvedValue([
      {
        id: "ch-3",
        timezone: "Asia/Kolkata",
        bniCredential: { isValidated: false },
        bniFetchSchedule: { isEnabled: true },
      },
    ] as never);

    await reconcileChaptersWithCredentials();

    expect(prisma.bniFetchSchedule.upsert).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.findFirst).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.deleteMany).not.toHaveBeenCalled();
  });
});
