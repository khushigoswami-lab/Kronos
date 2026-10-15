/** SYNTHETIC-QA-20261015: local clock + in-memory rows only; never staging authority. */
import { afterEach, expect, it, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { loadLockedMemberStats, loadPublicRntLock } from "../rnt-public";

const label = "SYNTHETIC-QA-20261015";
const chapter = { id: "synthetic-qa-only", meetingDay: "WEDNESDAY" as const,
  timezone: "Asia/Kolkata", slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30" };
const completedAt = new Date("2026-10-13T16:01:00.000Z");
const job = { id: "synthetic-qa-lock", completedAt, triggerType: label, resultData: {
  sourceLabel: label,
  rtLock: { sourceLabel: label, meetingDate: "2026-10-14", slipsMeetingDate: "2026-10-14" },
  bniWorkerSubmissionReceipts: { PALMS: { sourceLabel: label, result: { success: true } },
    SLIPS_AUDIT: { sourceLabel: label, result: { success: true } } },
} };
const rows = Array.from({ length: 20 }, (_, i) => ({
  id: `synthetic-row-${i + 1}`, chapterId: chapter.id, reportType: "MONTHLY",
  reportMonth: "2026-10", importedAt: new Date("2026-10-13T16:00:30.000Z"),
  member: { id: `synthetic-member-${i + 1}`, firstName: "QA Synthetic", lastName: String(i + 1).padStart(2, "0") },
  rawRowData: { sourceLabel: label, slipsDraft: { oneToOnes: i, referralsGiven: i + 20, ceus: i + 40 } },
}));

function database() {
  return {
    bniFetchJob: { findMany: vi.fn(async (args) =>
      args.where.chapterId === chapter.id && args.where.resultData.equals === job.resultData.rtLock.meetingDate ? [job] : []) },
    rawActivityData: {
      findFirst: vi.fn(async () => ({ reportMonth: "2026-10" })),
      findMany: vi.fn(async (args) => rows.filter(row => row.chapterId === args.where.chapterId && row.importedAt < args.where.importedAt.lt)),
    },
  };
}
afterEach(() => vi.useRealTimers());

it("SYNTHETIC: past completion in the current cycle opens only after cutoff; all 60 fake metrics come from slipsDraft", async () => {
  const db = database();
  vi.useFakeTimers().setSystemTime(new Date("2026-10-13T15:59:59.999Z"));
  expect((await loadPublicRntLock(chapter, undefined, db as never)).lock).toBeNull();
  vi.setSystemTime(new Date("2026-10-13T16:02:00.000Z"));
  const result = await loadPublicRntLock(chapter, undefined, db as never);
  expect(result.meetingDate).toBe("2026-10-14");
  expect(result.lock).toEqual({ id: job.id, completedAt, triggerType: label });
  const stats = await loadLockedMemberStats(chapter.id, result.lock!.completedAt, db as never);
  expect(Object.keys(stats)).toHaveLength(20);
  for (const [i, row] of rows.entries()) {
    expect(stats[`${row.member.firstName} ${row.member.lastName}`]).toEqual({ oneToOnes: i, referrals: i + 20, ceus: i + 40 });
  }
  expect(db.rawActivityData.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: { chapterId: chapter.id, reportType: "MONTHLY", importedAt: { lt: completedAt } },
    orderBy: { reportMonth: "desc" },
  }));
  expect(db.rawActivityData.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { chapterId: chapter.id, reportType: "MONTHLY", reportMonth: "2026-10", importedAt: { lt: completedAt } },
  }));
});

it("SYNTHETIC: previous-cycle lock cannot open the current public cycle after meeting midnight", async () => {
  vi.useFakeTimers().setSystemTime(new Date("2026-10-14T18:30:00.000Z"));
  const db = database();
  const result = await loadPublicRntLock(chapter, undefined, db as never);
  expect(result.meetingDate).toBe("2026-10-21");
  expect(result.scheduledIso).toBe("2026-10-20T16:00:00.000Z");
  expect(result.lock).toBeNull();
  expect(db.bniFetchJob.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
    chapterId: chapter.id, resultData: { path: ["rtLock", "meetingDate"], equals: "2026-10-21" },
  }) }));
});
