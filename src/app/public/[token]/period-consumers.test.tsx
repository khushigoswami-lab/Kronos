import { installPublicPinFixture, publicPinTestCookies, withTestPublicPin } from "@/test/public-pin-fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockRedirect } = vi.hoisted(() => ({
  mockPrisma: {
    monthlyScore: { findFirst: vi.fn(), findMany: vi.fn() },
    member: { findFirst: vi.fn() },
  },
  mockRedirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("next/headers", () => ({ cookies: async () => publicPinTestCookies() }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("@/lib/chapter-public-logo", () => ({ resolveChapterPublicLogoUrl: vi.fn() }));
vi.mock("@/lib/scoring/projected-calculator", () => ({ ensureProjectedScores: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: mockRedirect,
  notFound: vi.fn(),
  useRouter: vi.fn(),
  useSearchParams: vi.fn(),
}));

import { resolveChapterByToken } from "@/lib/public-token";
import { resolveChapterPublicLogoUrl } from "@/lib/chapter-public-logo";
import PublicScoreBoardPage from "./page";
import PublicMemberScorePage from "./[memberId]/page";

const chapter = {
  id: "chapter-a",
  name: "BNI Alpha",
  slug: "alpha",
  matchedBy: "slug",
  meetingDay: "TUESDAY",
  timezone: "UTC",
  slipCutoffTimeOfDay: "09:00",
  membershipFee: null,
  currency: "INR",
  isReferenceChapter: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-01T12:00:00Z"));
  vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin(chapter as never));
  vi.mocked(resolveChapterPublicLogoUrl).mockResolvedValue(null);
  mockPrisma.monthlyScore.findMany.mockResolvedValue([]);
});

afterEach(() => vi.useRealTimers());

describe("public traffic period consumers", () => {
  it("preserves an explicit period when a legacy public token redirects to the canonical slug", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(withTestPublicPin({
      ...chapter,
      matchedBy: "token",
    } as never));

    await expect(PublicScoreBoardPage({
      params: Promise.resolve({ token: "legacy-token" }),
      searchParams: Promise.resolve({ period: "2026-09" }),
    })).rejects.toThrow("redirect:/public/alpha?period=2026-09");

    expect(mockRedirect).toHaveBeenCalledWith("/public/alpha?period=2026-09");
  });

  it("uses Chapter A's current October window even when it only has older data", async () => {
    mockPrisma.monthlyScore.findFirst
      .mockResolvedValueOnce({ id: "historical-a" })
      .mockResolvedValueOnce({ id: "past-a" })
      .mockResolvedValueOnce({ month: "2026-09" });

    await PublicScoreBoardPage({
      params: Promise.resolve({ token: "alpha" }),
      searchParams: Promise.resolve({}),
    });

    expect(mockPrisma.monthlyScore.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ chapterId: "chapter-a", month: "2026-10" }),
    }));
    expect(mockPrisma.monthlyScore.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ chapterId: "chapter-a", month: { lt: "2026-10" } }),
    }));
  });

  it("keeps a member's missing current score empty instead of falling back to a latest score", async () => {
    mockPrisma.member.findFirst.mockResolvedValue({
      id: "member-a",
      firstName: "Ada",
      lastName: "Member",
    });
    mockPrisma.monthlyScore.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    await PublicMemberScorePage({
      params: Promise.resolve({ token: "alpha", memberId: "member-a" }),
      searchParams: Promise.resolve({}),
    });

    expect(mockPrisma.monthlyScore.findFirst).toHaveBeenCalledWith({
      where: { chapterId: "chapter-a", memberId: "member-a", month: "2026-10" },
    });
    expect(mockPrisma.monthlyScore.findFirst).not.toHaveBeenCalledWith(expect.objectContaining({
      orderBy: { month: "desc" },
    }));
  });
});

installPublicPinFixture();
