import { describe, test, expect, vi, afterEach, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../route";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    module: {
      findMany: vi.fn(),
    },
    chapterModuleSubscription: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    chapter: {
      update: vi.fn(),
    },
  },
}));
vi.mock("@/lib/billing-settings", () => ({
  getPlatformSettings: vi.fn(),
}));
import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";

function makeRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/public/signup/activate", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

const FIXTURE_ADMIN = {
  id: "admin-1",
  chapterId: "chapter-1",
  role: "CHAPTER_ADMIN",
  status: "INACTIVE",
};

const FIXTURE_MODULE = {
  id: "mod-1",
  key: "traffic-lights",
  status: "ACTIVE",
};

describe("POST /api/public/signup/activate", () => {
  afterEach(() => vi.restoreAllMocks());
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("computes the module subscription periodEnd from getPlatformSettings' tenureMonths, not a hardcoded value", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(FIXTURE_ADMIN as never);
    vi.mocked(prisma.user.update).mockResolvedValue({ ...FIXTURE_ADMIN, status: "ACTIVE" } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([
      { id: "mod-1", key: "traffic-lights", status: "ACTIVE" },
    ] as never);
    vi.mocked(prisma.chapterModuleSubscription.upsert).mockResolvedValue({} as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);
    vi.mocked(getPlatformSettings).mockResolvedValue({
      id: "singleton",
      tenureMonths: 3,
      gracePeriodDays: 2,
      updatedAt: new Date(),
      updatedBy: null,
    } as never);

    const before = new Date();
    const response = await POST(
      makeRequest({ chapterId: "chapter-1", moduleKeys: ["traffic-lights"] })
    );
    expect(response.status).toBe(200);

    expect(getPlatformSettings).toHaveBeenCalled();

    const upsertCall = vi.mocked(prisma.chapterModuleSubscription.upsert).mock.calls[0][0] as {
      create: { currentPeriodStart: Date; currentPeriodEnd: Date };
    };
    const { currentPeriodStart, currentPeriodEnd } = upsertCall.create;

    const expectedEnd = new Date(currentPeriodStart);
    expectedEnd.setMonth(expectedEnd.getMonth() + 3);
    expect(currentPeriodEnd.getTime()).toBe(expectedEnd.getTime());

    // Sanity check it reflects ~3 months, not the old hardcoded 6.
    const sixMonthsOut = new Date(before);
    sixMonthsOut.setMonth(sixMonthsOut.getMonth() + 6);
    expect(currentPeriodEnd.getTime()).toBeLessThan(sixMonthsOut.getTime());
  });

  test("activates signup modules only; Presentation stays inactive until purchased", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(FIXTURE_ADMIN as never);
    vi.mocked(prisma.user.update).mockResolvedValue({ ...FIXTURE_ADMIN, status: "ACTIVE" } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([
      { id: "mod-1", key: "traffic-lights", status: "ACTIVE", purchasableAtSignup: true },
      { id: "mod-2", key: "ppt", status: "ACTIVE", purchasableAtSignup: false },
    ] as never);
    vi.mocked(prisma.chapterModuleSubscription.upsert).mockResolvedValue({} as never);
    vi.mocked(prisma.chapterModuleSubscription.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.chapterModuleSubscription.create).mockResolvedValue({} as never);
    vi.mocked(prisma.chapter.update).mockResolvedValue({} as never);
    vi.mocked(getPlatformSettings).mockResolvedValue({
      id: "singleton",
      tenureMonths: 6,
      gracePeriodDays: 2,
      updatedAt: new Date(),
      updatedBy: null,
    } as never);

    const response = await POST(
      makeRequest({ chapterId: "chapter-1", moduleKeys: ["traffic-lights"] }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.subscribedModules).toEqual(["traffic-lights"]);
    expect(prisma.module.findMany).toHaveBeenCalledWith({
      where: { status: "ACTIVE" },
      select: { id: true, key: true, purchasableAtSignup: true },
    });
    expect(prisma.chapterModuleSubscription.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.chapterModuleSubscription.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ moduleId: "mod-2", status: "EXPIRED" }),
      }),
    );
  });
});
