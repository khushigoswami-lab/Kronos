import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockAuthorizePlatformAction, mockPrisma, mockTx } = vi.hoisted(() => {
  const tx = {
    scoringRule: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  };
  return {
    mockAuth: vi.fn(),
    mockAuthorizePlatformAction: vi.fn(),
    mockPrisma: {
      scoringRule: { findMany: vi.fn() },
      $transaction: vi.fn(),
    },
    mockTx: tx,
  };
});

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizePlatformAction: mockAuthorizePlatformAction,
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET, PUT } from "./route";

const staleSuperAdminSession = { user: { id: "actor-stale", role: "SUPER_ADMIN" } };
const activeSuperAdminSession = { user: { id: "actor-sa", role: "SUPER_ADMIN" } };
const activeChapterAdminSession = { user: { id: "actor-ca", role: "CHAPTER_ADMIN" } };
const activeLtSession = { user: { id: "actor-lt", role: "LT_MEMBER" } };
const allowed = { ok: true, actor: { userId: "actor" } };

const validRule = {
  metricName: "attendance",
  thresholds: [{ minValue: 0, maxValue: null, score: 0, color: "#000000" }],
  maxScore: 0,
  measurementPeriod: "weekly",
  isActive: true,
};

function putRequest(json = vi.fn().mockResolvedValue({ rules: [validRule] })) {
  return { json } as unknown as Request;
}

describe("/api/scoring-rules live platform authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(activeSuperAdminSession);
    mockAuthorizePlatformAction.mockResolvedValue(allowed);
    mockPrisma.scoringRule.findMany.mockResolvedValue([]);
    mockPrisma.$transaction.mockImplementation(async (callback: (tx: typeof mockTx) => unknown) => callback(mockTx));
    mockTx.scoringRule.findFirst.mockResolvedValue(null);
    mockTx.scoringRule.create.mockResolvedValue({ id: "rule-1", ...validRule });
  });

  it("denies a stale, inactive global-reader session before fetching the global rules", async () => {
    mockAuth.mockResolvedValue(staleSuperAdminSession);
    mockAuthorizePlatformAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET();

    expect(response.status).toBe(403);
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(staleSuperAdminSession, "scoring-rules.read");
    expect(mockPrisma.scoringRule.findMany).not.toHaveBeenCalled();
  });

  it.each([activeSuperAdminSession, activeChapterAdminSession, activeLtSession])(
    "reads global defaults only after the current active authorized reader is resolved",
    async (session) => {
      mockAuth.mockResolvedValue(session);

      const response = await GET();

      expect(response.status).toBe(200);
      expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(session, "scoring-rules.read");
      await expect(response.json()).resolves.toMatchObject({ data: { isDefault: true } });
      expect(mockPrisma.scoringRule.findMany).toHaveBeenCalledWith({
        where: { chapterId: null },
        orderBy: { metricName: "asc" },
      });
    },
  );

  it("denies a stale super-admin manager before parsing a body, opening a transaction, or re-reading rules", async () => {
    mockAuth.mockResolvedValue(staleSuperAdminSession);
    mockAuthorizePlatformAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    const json = vi.fn().mockResolvedValue({ rules: [validRule] });

    const response = await PUT(putRequest(json) as never);

    expect(response.status).toBe(403);
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(staleSuperAdminSession, "scoring-rules.manage");
    expect(json).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.scoringRule.findMany).not.toHaveBeenCalled();
  });

  it("updates global rules only after the current active super-admin manager is authorized", async () => {
    const response = await PUT(putRequest() as never);

    expect(response.status).toBe(200);
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(activeSuperAdminSession, "scoring-rules.manage");
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockTx.scoringRule.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ chapterId: null, metricName: "attendance" }),
    });
    expect(mockPrisma.scoringRule.findMany).toHaveBeenCalledWith({
      where: { chapterId: null },
      orderBy: { metricName: "asc" },
    });
  });
});
