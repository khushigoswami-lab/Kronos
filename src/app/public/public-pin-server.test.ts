import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined })) }));
vi.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get() { throw new Error("UNAUTHORIZED DATA QUERY"); } }) }));
vi.mock("@/lib/chapter-public-logo", () => ({ resolveChapterPublicLogoUrl: vi.fn() }));
vi.mock("@/lib/scoring/projected-calculator", () => ({ ensureProjectedScores: vi.fn() }));
import { resolveChapterByToken } from "@/lib/public-token";
import Scoreboard from "./[token]/page";
import MemberPage, { generateMetadata } from "./[token]/[memberId]/page";
import RntPage from "./[token]/rnt/page";
import Meeting from "../meeting/[token]/page";
import Rsvp from "../meeting/[token]/[memberId]/page";
import Confirmed from "../meeting/[token]/[memberId]/confirmed/page";
import Profile from "../profile/[token]/page";
import ProfileMember from "../profile/[token]/[memberId]/page";
import ProfileStatus from "../profile/[token]/status/page";

beforeEach(() => {
  vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
  vi.mocked(resolveChapterByToken).mockResolvedValue({ id: "synthetic", name: "Synthetic", slug: "synthetic", matchedBy: "slug", settings: { publicPin: "1234" } } as never);
});
afterEach(() => vi.unstubAllEnvs());
it("scoreboard loader returns no member payload and performs no data query before PIN", async () => {
  expect(await Scoreboard({ params: Promise.resolve({ token: "synthetic" }), searchParams: Promise.resolve({}) })).toBeNull();
});
it("member loader returns no member payload and performs no data query before PIN", async () => {
  expect(await MemberPage({ params: Promise.resolve({ token: "synthetic", memberId: "synthetic-member" }), searchParams: Promise.resolve({}) })).toBeNull();
});
it("member metadata does not fetch or reveal member names before PIN", async () => {
  expect(await generateMetadata({ params: Promise.resolve({ token: "synthetic", memberId: "synthetic-member" }) })).toEqual({ title: "Member Scorecard", robots: "noindex, nofollow" });
});
it("R&T loader does not query locks before PIN", async () => {
  expect(await RntPage({ params: Promise.resolve({ token: "synthetic" }) })).toBeNull();
});
it.each([Meeting, Rsvp, Confirmed, Profile, ProfileMember, ProfileStatus])("additional public loader gates before member queries (%#)", async (page) => {
  const result = await page({ params: Promise.resolve({ token: "synthetic", memberId: "synthetic-member" }), searchParams: Promise.resolve({}) });
  expect(result?.props).toMatchObject({ pinRequired: true, children: null });
});
