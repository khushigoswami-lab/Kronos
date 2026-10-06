import { beforeEach, describe, expect, it, vi } from "vitest";
const { prisma, authorize } = vi.hoisted(() => ({ prisma: { member: { findMany: vi.fn() }, rawActivityData: { findMany: vi.fn() }, monthlyScore: { findMany: vi.fn() }, importBatch: { findMany: vi.fn() }, bniFetchJob: { findMany: vi.fn() }, bniFetchHistory: { findMany: vi.fn() } }, authorize: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() })); vi.mock("@/lib/prisma", () => ({ prisma })); vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: authorize }));
import { GET } from "../route";
describe("historical PALMS audit", () => {
  beforeEach(() => { vi.clearAllMocks(); authorize.mockResolvedValue({ ok: true }); for (const model of Object.values(prisma)) model.findMany.mockResolvedValue([]); });
  it("returns inactive-member scores, raw receipt fields, projected scores, and all queued jobs", async () => {
    prisma.bniFetchJob.findMany.mockResolvedValue([{ id: "pending", status: "PENDING" }]); prisma.monthlyScore.findMany.mockResolvedValueOnce([{ memberId: "inactive-member", month: "2026-02", scoringRulesVersion: "1.0" }]).mockResolvedValueOnce([{ memberId: "any", month: "2026-10", scoringRulesVersion: "projected" }]);
    const response = await GET(new Request("http://localhost") as never, { params: Promise.resolve({ chapterId: "chapter-1" }) }); const json = await response.json();
    expect(response.status).toBe(200); expect(json.monthlyScores[0].memberId).toBe("inactive-member"); expect(json.projectedScores[0].scoringRulesVersion).toBe("projected"); expect(json.queuedOrProcessing.count).toBe(1);
    expect(prisma.rawActivityData.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ reportMonth: { in: ["2026-02", "2026-03", "2026-04"] } }) }));
  });
});
