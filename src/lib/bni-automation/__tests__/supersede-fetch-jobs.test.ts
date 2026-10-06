// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import {
  RT_LOCK_TRIGGER_TYPE,
  supersedeActiveChapterFetchJobs,
} from "../supersede-fetch-jobs";

function fakeDb(count = 3) {
  const updateMany = vi.fn(async (...args: unknown[]) => {
    void args;
    return { count };
  });
  return { db: { bniFetchJob: { updateMany } }, updateMany };
}

describe("supersedeActiveChapterFetchJobs (scripts/queue-bni-chapter-fetch.ts --failStale)", () => {
  it("fails the chapter's PENDING and PROCESSING jobs and reports how many", async () => {
    const { db, updateMany } = fakeDb(3);

    const count = await supersedeActiveChapterFetchJobs(db, "chapter-1", "kronos");

    expect(count).toBe(3);
    const args = updateMany.mock.calls[0][0] as { where: Record<string, unknown>; data: Record<string, unknown> };
    expect(args.where).toMatchObject({ chapterId: "chapter-1", status: { in: ["PENDING", "PROCESSING"] } });
    expect(args.data).toMatchObject({
      status: "FAILED",
      lastError: "Superseded by queue-bni-chapter-fetch for kronos",
      lockedAt: null,
      lockedBy: null,
    });
    expect(args.data.completedAt).toBeInstanceOf(Date);
  });

  it("never supersedes the R&T lock job: it is owned by the worker and must run at the cutoff", async () => {
    const { db, updateMany } = fakeDb();

    await supersedeActiveChapterFetchJobs(db, "chapter-1", "kronos");

    const args = updateMany.mock.calls[0][0] as { where: { triggerType?: unknown } };
    expect(RT_LOCK_TRIGGER_TYPE).toBe("RT_LOCK");
    expect(args.where.triggerType).toEqual({ not: "RT_LOCK" });
  });
});
