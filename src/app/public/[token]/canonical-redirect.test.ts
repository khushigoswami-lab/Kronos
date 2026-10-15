import { installPublicPinFixture, publicPinTestCookies, withTestPublicPin } from "@/test/public-pin-fixture";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PublicScoreBoardPage from "./page";
import PublicMemberScorePage from "./[memberId]/page";

const mocks = vi.hoisted(() => ({
  resolveChapterByToken: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

vi.mock("next/headers", () => ({ cookies: async () => publicPinTestCookies() }));
vi.mock("@/lib/public-token", () => ({
  resolveChapterByToken: mocks.resolveChapterByToken,
}));

const KRONOS = {
  id: "chapter-kronos",
  name: "BNI Kronos",
  slug: "kronos",
  isReferenceChapter: false,
  matchedBy: "token" as const,
  meetingDay: "WEDNESDAY" as const,
  membershipFee: 0,
  currency: "INR",
  timezone: "Asia/Kolkata",
  slipCutoffTimeOfDay: "21:30",
};

describe("public canonical redirects", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin(KRONOS));
  });

  it("keeps the selected period when an opaque scoreboard URL is canonicalized", async () => {
    await expect(
      PublicScoreBoardPage({
        params: Promise.resolve({ token: "opaque-kronos-token" }),
        searchParams: Promise.resolve({ period: "2026-09" }),
      }),
    ).rejects.toThrow("redirect:/public/kronos?period=2026-09");
  });

  it("keeps the selected period and member identity when an opaque member URL is canonicalized", async () => {
    await expect(
      PublicMemberScorePage({
        params: Promise.resolve({ token: "opaque-kronos-token", memberId: "member-a" }),
        searchParams: Promise.resolve({ period: "2026-09" }),
      }),
    ).rejects.toThrow("redirect:/public/kronos/member-a?period=2026-09");
  });
});

installPublicPinFixture();
