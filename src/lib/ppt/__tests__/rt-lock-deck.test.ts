// @vitest-environment node
//
// T2 end to end on the deck: real `resolveDeckCutoff` + real `buildRulesBasedSlides`.
//
// The two R&T-driven reads in the generator (slide 66 "Referrals & Testimonials" cards
// and slides 83-86 "this week" totals) both filter `importedAt < cutoff`. The R&T lock
// job runs after the computed cutoff (Tue 21:30 IST = 16:00Z) and inserts rows with
// importedAt of about 16:05Z, so under the computed cutoff the deck would hide exactly
// the data the lock was run to capture. With an effective lock the cutoff is the lock's
// completedAt: the lock's own rows are inside, rows written after it are outside.
//
// RawActivityData is an in-memory table that honours the where-shape the generator sends
// (equality, `in`, `lt`, orderBy importedAt desc, distinct memberId). Writes made by the
// slip import code never set importedAt on update (schema: @default(now()), no @updatedAt;
// submit route never mentions it), so only first-time inserts carry a new importedAt.
import { describe, it, expect, vi, beforeEach } from "vitest";

const store = vi.hoisted(() => ({ rows: [] as any[], activeMemberIds: [] as string[] }));

function match(row: any, where: any): boolean {
  for (const [k, v] of Object.entries<any>(where ?? {})) {
    if (k === "member") continue; // every fixture member is ACTIVE
    if (v && typeof v === "object" && !(v instanceof Date)) {
      if ("in" in v) {
        if (!v.in.includes(row[k])) return false;
        continue;
      }
      if ("lt" in v) {
        if (!(row[k] < v.lt)) return false;
        continue;
      }
    }
    if (row[k] !== v) return false;
  }
  return true;
}

function query(args: any): any[] {
  let rows = store.rows.filter((r) => match(r, args.where));
  if (args.orderBy?.importedAt === "desc") rows = [...rows].sort((a, b) => b.importedAt.getTime() - a.importedAt.getTime());
  if (args.orderBy?.reportMonth === "desc") rows = [...rows].sort((a, b) => (a.reportMonth < b.reportMonth ? 1 : -1));
  if (args.distinct?.[0] === "memberId") {
    const seen = new Set<string>();
    rows = rows.filter((r) => (seen.has(r.memberId) ? false : (seen.add(r.memberId), true)));
  }
  return rows;
}

vi.mock("@/lib/prisma", () => {
  const known: any = {
    rawActivityData: {
      findFirst: vi.fn(async (args: any) => query(args)[0] ?? null),
      findMany: vi.fn(async (args: any) =>
        query(args).map((r) => ({
          ...r,
          member: { firstName: "T", lastName: r.memberId, company: "", category: "", profile: null },
        })),
      ),
    },
    monthlyScore: { findFirst: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]) },
    slideDefinition: { findUnique: vi.fn().mockResolvedValue(null) },
    chapterAudioTrack: { findUnique: vi.fn().mockResolvedValue(null) },
    chapterDesignation: { findMany: vi.fn().mockResolvedValue([]) },
    member: { findMany: vi.fn(async () => store.activeMemberIds.map((id) => ({ id }))) },
    chapter: {
      findUnique: vi.fn().mockResolvedValue({
        meetingDay: "WEDNESDAY",
        timezone: "Asia/Kolkata",
        slipCutoffTimeOfDay: "21:30",
      }),
    },
  };
  // Any model not listed above reads as empty.
  const empty = { findFirst: async () => null, findUnique: async () => null, findMany: async () => [], count: async () => 0 };
  return { prisma: new Proxy(known, { get: (t, k: string) => (k in t ? t[k] : empty) }) };
});
vi.mock("@/lib/ppt/seating-members", async (orig) => ({
  ...(await orig<typeof import("@/lib/ppt/seating-members")>()),
  loadPublishedSeatingMembers: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/ppt/resolve-category-subtitle", () => ({ resolveCategorySubtitle: vi.fn().mockReturnValue("") }));
vi.mock("@/lib/ppt/rules/consecutive-green-members", () => ({ filterConsecutiveGreenMembers: vi.fn().mockReturnValue([]) }));
vi.mock("@/lib/ppt/rules/top-by-metric", () => ({ topByMetric: vi.fn().mockReturnValue([]) }));
vi.mock("@/lib/ppt/rules/photo-ring-color", () => ({
  colorStatusToHex: vi.fn().mockReturnValue(null),
  prevMonthKeyFromMeetingDate: vi.fn().mockReturnValue("2026-09"),
}));
vi.mock("@/lib/ppt/interleave-positions.mjs", () => ({ computeInterleavedPositions: vi.fn().mockReturnValue([]) }));
vi.mock("@/lib/ppt/generators/birthdays.mjs", () => ({ generateBirthdaySlides: vi.fn().mockResolvedValue(null) }));

import { buildRulesBasedSlides } from "@/lib/ppt/generators/rules-based";
import { resolveDeckCutoff } from "@/app/api/ppt/auto-generate/cutoff";

const CH = "289a3115-e6a5-4836-af88-f85cf1afc58e";
const M = "2026-10-07";
const KRONOS = {
  id: CH,
  meetingDay: "WEDNESDAY" as const,
  timezone: "Asia/Kolkata",
  slipCutoffDayOffset: -1,
  slipCutoffTimeOfDay: "21:30",
};
// What usePptAutoGenerate sends (en-GB long date).
const BODY = { meetingDate: "07 October 2026", weeklyMembers: [] as string[] };
const members = ["m-anna", "m-bala", "m-chen"].map((id) => ({
  id,
  firstName: "T",
  lastName: id,
  company: "",
  category: "",
  status: "ACTIVE",
  profile: null,
})) as any[];

const ok = { v: 1, payloadHash: "h", result: { success: true } };
const bad = { v: 1, payloadHash: "h", result: { success: false } };

// Timeline (UTC): cutoff 16:00; lock imports at 16:05-16:10; lock completes 16:11;
// a hypothetical write lands on Wednesday 08:00 IST = 02:30Z.
const T_ANNA_FIRST_IMPORT = "2026-10-02T09:16:00Z";
const T_LOCK_IMPORT = "2026-10-06T16:05:00Z";
const T_LOCK_SLIPS_SNAPSHOT = "2026-10-06T16:08:00Z";
const T_LOCK_COMPLETED = "2026-10-06T16:11:00Z";
const T_AFTER_LOCK = "2026-10-07T02:30:00Z";

function monthlyRow(memberId: string, importedAt: string, draft: { referralsGiven: number; oneToOnes: number; ceus: number }) {
  return {
    id: `raw-monthly-${memberId}`,
    chapterId: CH,
    memberId,
    reportMonth: "2026-10",
    reportType: "MONTHLY",
    importedAt: new Date(importedAt),
    referralsGiven: 0,
    rawRowData: { palmsBase: {}, slipsDraft: { meetingDate: M, ...draft } },
  };
}

function slipsSnapshot(memberId: string, importedAt: string, referralsGiven: number, oneToOnes: number) {
  return {
    id: `raw-slips-${memberId}-${importedAt}`,
    chapterId: CH,
    memberId,
    reportMonth: "2026-10",
    reportType: "SLIPS_AUDIT",
    importedAt: new Date(importedAt),
    referralsGiven,
    oneToOnes,
    visitorsInvited: 0,
    tyfcbValue: 0,
    rawRowData: {},
  };
}

function jobsDb(jobs: any[]) {
  return {
    bniFetchJob: {
      findMany: vi.fn(async (args: any) =>
        jobs
          .filter((j) => j.chapterId === args.where.chapterId && j.status === args.where.status && j.completedAt !== null)
          .filter((j) => j.resultData?.rtLock?.meetingDate === args.where.resultData.equals)
          .sort((a: any, b: any) => a.completedAt.getTime() - b.completedAt.getTime())
          .slice(0, args.take),
      ),
    },
  } as never;
}

function lockJob(overrides: Record<string, unknown> = {}) {
  return {
    id: "lock-1",
    chapterId: CH,
    status: "COMPLETED",
    triggerType: "RT_LOCK",
    completedAt: new Date(T_LOCK_COMPLETED),
    resultData: {
      rtLock: { v: 1, meetingDate: M, role: "LOCK", seq: 1, slipsMeetingDate: M, slipsOutcome: "IMPORTED" },
      bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
    },
    ...overrides,
  };
}

async function buildDeck(jobs: any[]) {
  const deckCutoff = await resolveDeckCutoff(BODY, KRONOS, jobsDb(jobs));
  const slides: Record<string, any> = {};
  await buildRulesBasedSlides(slides, CH, members, BODY, members, deckCutoff.cutoff);
  const cards = (slides["slide_66_referrals_testimonials"]._cards as any[]).map((c) => ({
    member: c.member_id,
    referrals: c.referrals,
    one_to_ones: c.one_to_ones,
    ceus: c.ceus,
  }));
  return { deckCutoff, cards, slides };
}

const DASH = "—";

beforeEach(() => {
  // anna: row created by an earlier fetch (before the cutoff). bala: first seen by the lock
  // (row inserted at 16:05Z). chen: first seen after the lock (02:30Z Wednesday).
  store.activeMemberIds = ["m-anna", "m-bala", "m-chen"];
  store.rows = [
    monthlyRow("m-anna", T_ANNA_FIRST_IMPORT, { referralsGiven: 2, oneToOnes: 1, ceus: 0 }),
    monthlyRow("m-bala", T_LOCK_IMPORT, { referralsGiven: 3, oneToOnes: 2, ceus: 1 }),
    monthlyRow("m-chen", T_AFTER_LOCK, { referralsGiven: 9, oneToOnes: 9, ceus: 9 }),
    slipsSnapshot("m-anna", "2026-10-05T06:00:00Z", 2, 1),
    slipsSnapshot("m-anna", T_LOCK_SLIPS_SNAPSHOT, 5, 4),
    slipsSnapshot("m-bala", T_LOCK_SLIPS_SNAPSHOT, 3, 2),
    slipsSnapshot("m-chen", T_AFTER_LOCK, 9, 9),
  ];
});

describe("T2 deck cutoff with the real generator", () => {
  it("no lock yet: the computed 21:30 cutoff hides everything the lock imported at 16:05Z", async () => {
    const { deckCutoff, cards, slides } = await buildDeck([]);
    expect(deckCutoff.source).toBe("COMPUTED");
    expect(deckCutoff.cutoff?.toISOString()).toBe("2026-10-06T16:00:00.000Z");
    expect(cards).toEqual([
      { member: "m-anna", referrals: "2", one_to_ones: "1", ceus: "0" },
      { member: "m-bala", referrals: DASH, one_to_ones: DASH, ceus: DASH },
      { member: "m-chen", referrals: DASH, one_to_ones: DASH, ceus: DASH },
    ]);
    // Slides 83-86: only anna's 5 Oct snapshot is older than the cutoff.
    expect(slides["slide_84_referrals_this_week"].value).toBe("2");
    expect(slides["slide_83_121_this_week"].value).toBe("1");
  });

  it("effective lock completed 16:11Z: the lock's rows are in, a row written after it is out", async () => {
    const { deckCutoff, cards, slides } = await buildDeck([lockJob()]);
    expect(deckCutoff.source).toBe("RT_LOCK");
    expect(deckCutoff.cutoff?.toISOString()).toBe("2026-10-06T16:11:00.000Z");
    expect(cards).toEqual([
      { member: "m-anna", referrals: "2", one_to_ones: "1", ceus: "0" },
      { member: "m-bala", referrals: "3", one_to_ones: "2", ceus: "1" }, // inserted by the lock at 16:05Z
      { member: "m-chen", referrals: DASH, one_to_ones: DASH, ceus: DASH }, // inserted Wed 02:30Z, after the lock
    ]);
    // Slides 83-86: anna's 16:08Z snapshot (5 / 4) and bala's (3 / 2); chen's 02:30Z snapshot is excluded.
    expect(slides["slide_84_referrals_this_week"].value).toBe("8");
    expect(slides["slide_83_121_this_week"].value).toBe("6");
  });

  it("the deck for the lock's data is the same whether it is built right after the lock or on the meeting day", async () => {
    const first = await buildDeck([lockJob()]);
    // Not vacuous: the lock's own row (inserted 16:05Z, after the computed cutoff) is in the deck.
    expect(first.cards[1]).toEqual({ member: "m-bala", referrals: "3", one_to_ones: "2", ceus: "1" });
    // Wednesday 08:00 IST: another importer inserts a snapshot for anna and a brand-new member row.
    store.rows.push(slipsSnapshot("m-anna", "2026-10-07T03:00:00Z", 7, 7));
    store.rows.push(monthlyRow("m-new", "2026-10-07T03:00:00Z", { referralsGiven: 1, oneToOnes: 1, ceus: 1 }));
    const later = await buildDeck([lockJob()]);
    expect(later.cards).toEqual(first.cards);
    expect(later.slides["slide_84_referrals_this_week"]).toEqual(first.slides["slide_84_referrals_this_week"]);
    expect(later.slides["slide_83_121_this_week"]).toEqual(first.slides["slide_83_121_this_week"]);
  });

  it("a COMPLETED lock job without proof of the Slips Audit import is not a lock: back to the computed cutoff", async () => {
    const notEffective = lockJob({
      resultData: {
        rtLock: { v: 1, meetingDate: M, slipsMeetingDate: M },
        bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: bad },
      },
    });
    const { deckCutoff, cards } = await buildDeck([notEffective]);
    expect(deckCutoff.source).toBe("COMPUTED");
    expect(cards[1]).toEqual({ member: "m-bala", referrals: DASH, one_to_ones: DASH, ceus: DASH });
  });

  it("a lock for next week's meeting does not move this week's deck", async () => {
    const nextWeek = lockJob({
      completedAt: new Date("2026-10-13T16:11:00Z"),
      resultData: {
        rtLock: { v: 1, meetingDate: "2026-10-14", slipsMeetingDate: "2026-10-14" },
        bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
      },
    });
    const { deckCutoff } = await buildDeck([nextWeek]);
    expect(deckCutoff.source).toBe("COMPUTED");
    expect(deckCutoff.cutoff?.toISOString()).toBe("2026-10-06T16:00:00.000Z");
  });

  it("the cutoff is exactly the lock's completedAt: importedAt 1 ms before is in, importedAt equal to it is out", async () => {
    store.rows.push(monthlyRow("m-before", "2026-10-06T16:10:59.999Z", { referralsGiven: 4, oneToOnes: 4, ceus: 4 }));
    store.rows.push(monthlyRow("m-edge", T_LOCK_COMPLETED, { referralsGiven: 6, oneToOnes: 6, ceus: 6 }));
    const extra = ["m-before", "m-edge"].map((id) => ({
      id,
      firstName: "T",
      lastName: id,
      company: "",
      category: "",
      status: "ACTIVE",
      profile: null,
    })) as any[];
    const deckCutoff = await resolveDeckCutoff(BODY, KRONOS, jobsDb([lockJob()]));
    const slides: Record<string, any> = {};
    await buildRulesBasedSlides(slides, CH, [...members, ...extra], BODY, [...members, ...extra], deckCutoff.cutoff);
    const cards = slides["slide_66_referrals_testimonials"]._cards as any[];
    expect(cards.find((c) => c.member_id === "m-before").referrals).toBe("4");
    expect(cards.find((c) => c.member_id === "m-edge").referrals).toBe(DASH);
  });
});
