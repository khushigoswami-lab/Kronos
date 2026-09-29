import { describe, test, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: { findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
    member: { count: vi.fn() },
  },
}));
vi.mock("@/lib/billing-settings", () => ({
  getPlatformSettings: vi.fn().mockResolvedValue({ tenureMonths: 6, gracePeriodDays: 2 }),
}));
import { prisma } from "@/lib/prisma";
import { GET } from "./route";

function makeRequest(url: string) {
  return new Request(url) as unknown as Parameters<typeof GET>[0];
}

describe("GET /api/public/modules", () => {
  test("returns active modules with their active sub-feature names flattened to strings, and null seat ceiling with no chapterId", async () => {
    vi.mocked(prisma.module.findMany).mockResolvedValue([
      {
        key: "traffic-lights",
        name: "Traffic Light",
        description: null,
        pricePerMemberPerTenure: 20,
        currency: "INR",
        purchasableAtSignup: true,
        subFeatures: [{ name: "Evolution" }, { name: "Scoring System" }],
      },
    ] as never);

    const response = await GET(makeRequest("https://x.test/api/public/modules"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toEqual([
      {
        key: "traffic-lights",
        name: "Traffic Light",
        description: null,
        pricePerMemberPerTenure: 20,
        currency: "INR",
        purchasableAtSignup: true,
        subFeatures: ["Evolution", "Scoring System"],
      },
    ]);
    expect(body.activeModuleKeys).toEqual([]);
    expect(body.chapterSeatCeiling).toBeNull();
    expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  test("returns the chapter's seat ceiling when chapterId is given and resolves", async () => {
    vi.mocked(prisma.module.findMany).mockResolvedValue([]);
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "chapter-1",
      seatCeiling: 60,
      subscriptionRenewalDate: null,
      moduleSubscriptions: [],
    } as never);
    vi.mocked(prisma.member.count).mockResolvedValue(40);

    const response = await GET(
      makeRequest("https://x.test/api/public/modules?chapterId=chapter-1")
    );
    const body = await response.json();
    expect(body.chapterSeatCeiling).toBe(60);
    expect(body.seatUpgrade).toBeNull();
    expect(prisma.chapter.findUnique).toHaveBeenCalled();
  });

  test("returns null seat ceiling when chapterId doesn't resolve to a chapter", async () => {
    vi.mocked(prisma.module.findMany).mockResolvedValue([]);
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.member.count).mockResolvedValue(0);

    const response = await GET(
      makeRequest("https://x.test/api/public/modules?chapterId=missing")
    );
    const body = await response.json();
    expect(body.chapterSeatCeiling).toBeNull();
  });
});
