import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { DEFAULT_SCORING_RULES } from "@/lib/validations/scoring-rules";
import { SYNTHETIC_AUTH_SECRET, SYNTHETIC_PIN_SETTINGS, syntheticPinCookie } from "@/test/synthetic-public-auth";

const ch = { id: "c1", status: "ACTIVE", settings: SYNTHETIC_PIN_SETTINGS, meetingDay: "TUESDAY", timezone: "UTC", slipCutoffTimeOfDay: "09:00", currency: "INR" };
const mockPrisma = vi.hoisted(() => ({
  chapter: { findUnique: vi.fn() },
  monthlyScore: { findMany: vi.fn(), count: vi.fn(), groupBy: vi.fn(), aggregate: vi.fn() },
  rawActivityData: { findMany: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: {} }) }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: async () => ({ ok: true }) }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: async () => ch }));
vi.mock("@/lib/scoring/calculator", () => ({ getScoringRules: async () => DEFAULT_SCORING_RULES }));
vi.mock("@/lib/scoring/projected-calculator", () => ({ ensureProjectedScores: async () => {} }));

import { GET as privGET } from "@/app/api/chapters/[chapterId]/scores/traffic-lights/route";
import { GET as pubGET } from "@/app/api/public/[token]/scores/route";

const privP = { params: Promise.resolve({ chapterId: "c1" }) };
const pubP = { params: Promise.resolve({ token: "c1" }) };
const pG = async (q: string) => {
  const response = await privGET(new NextRequest(`http://a${q}`), privP);
  expect(response.status).toBe(200);
  return response.json();
};
const uG = async (q: string) => {
  const response = await pubGET(new NextRequest(`http://a${q}`, { headers: { cookie: syntheticPinCookie("c1") } }), pubP);
  expect(response.status).toBe(200);
  return response.json();
};

const d = { attendanceRate: 100, oneToOnePerWeek: 1, ceuPerWeek: 1, referralsPerWeek: 1, tyfcbRatio: 1, visitorCount: 1, sponsorCount: 0, oneToOneScore: 20, ceuScore: 10, referralScore: 10, tyfcbScore: 10, visitorScore: 10, sponsorScore: 0, meetingsInPeriod: 24, colorStatus: "GREEN" };
const makeScore = (id: string, totalScore = 70, attendanceScore = 10) => ({
  id, memberId: id, chapterId: "c1", month: "2026-10", attendanceScore, totalScore, ...d,
  member: { id, firstName: "F", lastName: id, company: "C" },
});

function mockPrismaStore(ds: any[]) {
  const ms = mockPrisma.monthlyScore;
  ms.count.mockResolvedValue(ds.length);
  ms.groupBy.mockResolvedValue([]);
  ms.aggregate.mockResolvedValue({ _avg: {} });
  ms.findMany.mockImplementation((a: any) => {
    const sorted = [...(a?.take === 100 ? ds : [...ds].reverse())].sort((x: any, y: any) => {
      for (const cl of [a?.orderBy ?? []].flat()) {
        for (const [k, dir] of Object.entries(cl)) {
          if (x[k] !== y[k]) return (x[k] < y[k] ? -1 : 1) * (dir === "desc" ? -1 : 1);
        }
      }
      return 0;
    });
    const s = a?.skip ?? 0;
    return sorted.slice(s, s + (a?.take ?? sorted.length));
  });
}

describe("traffic-lights ordering and pagination", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("APP_SECRET", SYNTHETIC_AUTH_SECRET);
    vi.useFakeTimers().setSystemTime(new Date("2026-10-01T12:00:00Z"));
    mockPrisma.chapter.findUnique.mockResolvedValue(ch);
    mockPrisma.rawActivityData.findMany.mockResolvedValue([]);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it("page 1 is prefix of full list, page 2 has remaining IDs, and APIs agree", async () => {
    mockPrismaStore(Array.from({ length: 30 }, (_, i) => makeScore(`m-${String(i + 1).padStart(2, "0")}`)));

    const [f, p1, p2, pf, u1, u2] = await Promise.all([
      pG("?limit=100"), pG("?limit=25"), pG("?page=2&limit=25"),
      uG("?limit=100"), uG("?limit=25"), uG("?page=2&limit=25"),
    ]);

    const id = (r: any) => r.data.members.map((m: any) => m.memberId);
    const rk = (r: any) => r.data.members.map((m: any) => m.rank);
    expect(id(p1)).toEqual(id(f).slice(0, 25));
    expect(id(p2)).toEqual(id(f).slice(25));
    expect([...id(p1), ...id(p2)]).toEqual(id(f));
    expect(rk(p1)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(rk(p2)).toEqual(Array.from({ length: 5 }, (_, i) => i + 26));
    expect(id(pf)).toEqual(id(f));
    expect(id(u1)).toEqual(id(p1));
    expect(id(u2)).toEqual(id(p2));
    expect(rk(u1)).toEqual(rk(p1));
    expect(rk(u2)).toEqual(rk(p2));
  });

  it("preserves non-total metric direction and totalScore secondary with memberId tiebreaker", async () => {
    mockPrismaStore([makeScore("m-01", 80, 5), makeScore("m-02", 60, 10), makeScore("m-04", 90, 10), makeScore("m-03", 90, 10)]);

    const [privRes, pubRes] = await Promise.all([
      pG("?sortBy=attendance&sortOrder=asc&limit=100"),
      uG("?sortBy=attendance&sortOrder=asc&limit=100"),
    ]);

    expect(mockPrisma.monthlyScore.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ attendanceScore: "asc" }, { totalScore: "desc" }, { memberId: "asc" }] })
    );

    const exp = ["m-01", "m-03", "m-04", "m-02"];
    expect(privRes.data.members.map((m: any) => m.memberId)).toEqual(exp);
    expect(pubRes.data.members.map((m: any) => m.memberId)).toEqual(exp);
  });
});
