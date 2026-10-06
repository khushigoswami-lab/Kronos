import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    bniFetchJob: {
      updateMany: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/prisma";
import {
  failStaleChapterFetchJobs,
  BNI_FETCH_STALE_MS,
  BNI_FETCH_STALE_LOCK_MS,
} from "../bni-fetch-job-cleanup";

describe("failStaleChapterFetchJobs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.bniFetchJob.updateMany).mockResolvedValue({ count: 2 } as never);
  });

  it("marks aged and lock-stale jobs FAILED", async () => {
    const count = await failStaleChapterFetchJobs("ch-1");
    expect(count).toBe(2);
    expect(prisma.bniFetchJob.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ chapterId: "ch-1" }),
        data: expect.objectContaining({
          status: "FAILED",
          lockedAt: null,
          lockedBy: null,
        }),
      }),
    );
    expect(BNI_FETCH_STALE_MS).toBe(15 * 60 * 1000);
    expect(BNI_FETCH_STALE_LOCK_MS).toBe(10 * 60 * 1000);
  });

  it("never fails an R&T lock job: the worker owns it and a stale-looking lock must still run at the cutoff", async () => {
    await failStaleChapterFetchJobs("ch-1");

    const where = vi.mocked(prisma.bniFetchJob.updateMany).mock.calls[0][0]?.where as {
      triggerType?: unknown;
      OR?: unknown[];
    };
    // A top-level condition that applies to every OR branch (PENDING too old, PROCESSING without
    // a fresh lock, attempts exhausted, ...), not just one of them.
    expect(where.triggerType).toEqual({ not: "RT_LOCK" });
    expect(Array.isArray(where.OR)).toBe(true);
  });
});
