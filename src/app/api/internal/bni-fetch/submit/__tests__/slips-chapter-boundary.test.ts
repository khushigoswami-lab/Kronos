import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { tx, alert } = vi.hoisted(() => ({
  tx: {
    $executeRaw: vi.fn().mockResolvedValue(1),
    bniFetchJob: { findUnique: vi.fn(), findMany: vi.fn().mockResolvedValue([]), update: vi.fn() },
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    bniFetchHistory: { create: vi.fn() },
    importBatch: { create: vi.fn() },
    rawActivityData: { create: vi.fn() },
  },
  alert: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: async (apply: (client: typeof tx) => unknown) => apply(tx) } }));
vi.mock("@/lib/bni-fetch-alerts", () => ({ checkFetchTransitionAndAlert: alert }));
vi.mock("@/lib/scoring/calculator", () => ({ recalculateAllScores: vi.fn(), getRolling6Months: vi.fn() }));
let POST: typeof import("../route").POST;
const jobId = "11111111-1111-4111-8111-111111111111";

describe("Slips chapter boundary with actual parser and claim wrapper", () => {
  beforeAll(async () => {
    process.env.WORKER_API_KEY = "synthetic-slips-boundary-key";
    ({ POST } = await import("../route"));
  });
  beforeEach(() => {
    vi.clearAllMocks();
    tx.bniFetchJob.findUnique.mockResolvedValue({ id: jobId, chapterId: "fixture-chapter", status: "PROCESSING",
      lockedBy: "fixture-worker", lockedAt: new Date(), reportTypes: ["SLIPS_AUDIT"],
      reportMonth: "2026-10", triggeredBy: "BNI_WORKER", resultData: null });
    // Any roster access is a regression, including before a later rollback.
    tx.member.findMany.mockRejectedValue(new Error("ROSTER_READ_BEFORE_CHAPTER_REJECTION"));
  });
  it.each([
    ["BNI Kronos East", "Kronos"], ["BNI East Kronos", "Kronos"],
    ["BNI Kronos", "Kronos East"], ["BNI Kronos", "East Kronos"],
    ["KronosEast", "Kronos"], ["BNIKronos", "Kronos"],
    ["Test_Kronos", "Kronos"], ["Other Chapter", "Kronos"], ["", "Kronos"],
  ])("rejects report %j for configured %j before roster reads or writes", async (reportChapter, expected) => {
    tx.chapter.findUnique.mockResolvedValue({ id: "fixture-chapter", name: "Test_Kronos", timezone: "Asia/Kolkata",
      meetingDay: "WEDNESDAY", slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30",
      bniCredential: { bniConnectChapterName: expected } });
    const html = `<!-- SLIPS AUDIT REPORT --><!-- Meeting Date: 2026-10-07 --><!-- Status: Draft -->
      <table><tr><td>Chapter:</td><td>${reportChapter}</td></tr>
      <tr><th>Member Name</th><th>PALMS</th><th>RGI</th><th>RGO</th><th>RRI</th><th>RRO</th><th>V</th><th>1-2-1</th><th>TYFCB</th><th>CEU</th></tr>
      <tr><td>Foreign Joiner</td><td>P</td><td>1</td><td>0</td><td>1</td><td>0</td><td>0</td><td>1</td><td>100</td><td>1</td></tr></table>`;
    const response = await POST(new NextRequest("http://localhost/api/internal/bni-fetch/submit", {
      method: "POST", headers: { "x-api-key": "synthetic-slips-boundary-key", "content-type": "application/json" },
      body: JSON.stringify({ jobId, workerId: "fixture-worker", reportType: "SLIPS_AUDIT", reportMonth: "2026-10", htmlContent: html }),
    }));
    const body = await response.json();
    expect(response.status, JSON.stringify(body)).toBe(409);
    expect(body.error).toMatch(/chapter/i);
    expect(tx.member.findMany).not.toHaveBeenCalled();
    for (const write of [tx.member.create, tx.member.update, tx.member.updateMany, tx.bniFetchJob.update,
      tx.bniFetchHistory.create, tx.importBatch.create, tx.rawActivityData.create, alert]) expect(write).not.toHaveBeenCalled();
  });
});
