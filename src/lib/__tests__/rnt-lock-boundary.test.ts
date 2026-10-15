import { expect, it, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { loadPublicRntLock, readRntBody, RntBodyTooLarge } from "../rnt-public";
const chapter = { id: "synthetic", meetingDay: "WEDNESDAY" as const, timezone: "Asia/Kolkata", slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30" };
const receipt = { rtLock: { meetingDate: "2026-10-14", slipsMeetingDate: "2026-10-14" }, bniWorkerSubmissionReceipts: { PALMS: { result: { success: true } }, SLIPS_AUDIT: { result: { success: true } } } };
it.each([
  ["2026-10-13T15:59:59.999Z", false],
  ["2026-10-13T16:00:00.000Z", true],
  ["2026-10-13T16:00:00.001Z", true],
])("uses Tuesday 21:30 Kolkata and a proven next-meeting lock at %s", async (now, allowed) => {
  const db = { bniFetchJob: { findMany: vi.fn(async (_args: { where: { chapterId: string } }) => [{ id: "synthetic-lock", completedAt: new Date("2026-10-13T16:00:00Z"), triggerType: "RT_LOCK", resultData: receipt }]) } };
  const result = await loadPublicRntLock(chapter, new Date(now), db as never);
  expect(result.meetingDate).toBe("2026-10-14");
  expect(result.scheduledIso).toBe("2026-10-13T16:00:00.000Z");
  expect(Boolean(result.lock)).toBe(allowed);
  expect(db.bniFetchJob.findMany.mock.calls[0][0].where.chapterId).toBe(chapter.id);
});
it("completed job without import proof cannot open R&T", async () => {
  const db = { bniFetchJob: { findMany: async () => [{ id: "unproven", completedAt: new Date("2026-10-13T16:00:00Z"), triggerType: "RT_LOCK", resultData: {} }] } };
  expect((await loadPublicRntLock(chapter, new Date("2026-10-13T16:05:00Z"), db as never)).lock).toBeNull();
});
it("chapter calendar advances at Kolkata midnight, independent of host date", async () => {
  const db = { bniFetchJob: { findMany: async () => [] } };
  expect((await loadPublicRntLock(chapter, new Date("2026-10-14T18:29:59.999Z"), db as never)).meetingDate).toBe("2026-10-14");
  expect((await loadPublicRntLock(chapter, new Date("2026-10-14T18:30:00Z"), db as never)).meetingDate).toBe("2026-10-21");
});
it("bounded stream reader cancels before collecting more than its cap", async () => {
  let cancelled = false;
  const stream = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(5)); c.enqueue(new Uint8Array(6)); }, cancel() { cancelled = true; } });
  await expect(readRntBody(stream, 10)).rejects.toBeInstanceOf(RntBodyTooLarge);
  expect(cancelled).toBe(true);
  const exact = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(10)); c.close(); } });
  expect((await readRntBody(exact, 10)).length).toBe(10);
});
