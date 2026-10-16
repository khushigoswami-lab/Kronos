import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined })) }));
vi.mock("@/lib/prisma", () => ({ prisma: { monthlyScore: { findFirst: vi.fn() }, member: { findMany: vi.fn() } } }));
vi.mock("@/lib/chapter-public-logo", () => ({ resolveChapterPublicLogoUrl: vi.fn(), resolveChapterProfileLogoUrl: vi.fn() }));
vi.mock("@/lib/profile-chapter-alias", () => ({ resolvePublicProfileChapterAlias: vi.fn(async () => ({ kind: "RETAIN_SOURCE" })) }));
vi.mock("@/lib/scoring/projected-calculator", () => ({ ensureProjectedScores: vi.fn() }));
vi.mock("@/lib/rnt-public", () => ({ loadPublicRntLock: vi.fn() }));
import { resolveChapterByToken } from "@/lib/public-token";
import { prisma } from "@/lib/prisma";
import { loadPublicRntLock } from "@/lib/rnt-public";
import Scoreboard from "./[token]/page";
import Profile from "../profile/[token]/page";
import Rnt from "./[token]/rnt/page";
const chapter = { id: "synthetic", name: "Synthetic", slug: "synthetic", matchedBy: "slug", settings: {}, meetingDay: "WEDNESDAY", timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "21:30" };
beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv("APP_SECRET", "synthetic-k41-only-0123456789abcdef0123456789");
  vi.mocked(resolveChapterByToken).mockResolvedValue(chapter as never);
  vi.mocked(prisma.monthlyScore.findFirst).mockResolvedValue(null);
  vi.mocked(prisma.member.findMany).mockResolvedValue([]);
});
afterEach(() => vi.unstubAllEnvs());
const props = () => ({ params: Promise.resolve({ token: "synthetic" }), searchParams: Promise.resolve({}) });
it("no-PIN scoreboard and profile selector render without PIN cookies", async () => {
  expect(await Scoreboard(props())).not.toBeNull();
  const profile = await Profile(props());
  expect(profile.props).toMatchObject({ chapterName: "Synthetic", members: [] });
  expect(prisma.monthlyScore.findFirst).toHaveBeenCalledOnce();
  expect(prisma.member.findMany).toHaveBeenCalledOnce();
});
it("PIN-configured legacy server pages still stop before score/member queries", async () => {
  vi.mocked(resolveChapterByToken).mockResolvedValue({ ...chapter, settings: { publicPin: "1234" } } as never);
  expect(await Scoreboard(props())).toBeNull();
  expect((await Profile(props())).props).toMatchObject({ pinRequired: true, children: null });
  expect(prisma.monthlyScore.findFirst).not.toHaveBeenCalled();
  expect(prisma.member.findMany).not.toHaveBeenCalled();
});
it("the R&T page refuses a no-PIN chapter before its lock/data query", async () => {
  expect(await Rnt(props())).toBeNull();
  expect(loadPublicRntLock).not.toHaveBeenCalled();
});
