// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  rawActivityData: { findMany: vi.fn(), count: vi.fn(), upsert: vi.fn(), findUnique: vi.fn() },
  member: { findFirst: vi.fn() },
  monthlyScore: { findUnique: vi.fn() },
  calculateMemberScore: vi.fn(),
  storeMonthlyScore: vi.fn(),
  storeNoDataScore: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/prisma", () => ({ prisma: { rawActivityData: mocks.rawActivityData, member: mocks.member, monthlyScore: mocks.monthlyScore } }));
vi.mock("@/lib/scoring/calculator", () => ({
  calculateMemberScore: mocks.calculateMemberScore,
  storeMonthlyScore: mocks.storeMonthlyScore,
  storeNoDataScore: mocks.storeNoDataScore,
}));

import { GET, POST } from "./route";

const chapterId = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ chapterId }) };
const getRequest = () => new NextRequest(`https://fixture.invalid/api/chapters/${chapterId}/activity-data`);
const malformedPost = () => new NextRequest(`https://fixture.invalid/api/chapters/${chapterId}/activity-data`, { method: "POST", body: "not-json" });

describe("activity-data live authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "stale-lt-cookie", role: "LT_MEMBER" } });
    mocks.authorize.mockResolvedValue({ ok: true, actor: { userId: "live-ca", chapterId, capabilities: ["traffic-lights.read", "traffic-lights.edit"] } });
    mocks.rawActivityData.findMany.mockResolvedValue([]);
    mocks.rawActivityData.count.mockResolvedValue(0);
  });

  it("uses paid traffic-lights.read before querying activity data", async () => {
    expect((await GET(getRequest(), params)).status).toBe(200);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "traffic-lights.read");
  });

  it("denies stale or foreign traffic-light editors before parsing or mutating", async () => {
    mocks.authorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });

    const response = await POST(malformedPost(), params);

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "traffic-lights.edit");
    expect(mocks.member.findFirst).not.toHaveBeenCalled();
    expect(mocks.rawActivityData.upsert).not.toHaveBeenCalled();
    expect(mocks.calculateMemberScore).not.toHaveBeenCalled();
  });
});
