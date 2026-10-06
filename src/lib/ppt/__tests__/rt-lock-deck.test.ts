// @vitest-environment node
//
// T2 end to end on the deck: real `resolveDeckCutoff` + real `buildRulesBasedSlides`.
//
// The two R&T-driven reads in the generator (slide 66 "Referrals & Testimonials" cards
// and slides 83-86 "this week" totals) both filter `importedAt < cutoff`. The R&T lock
// job runs after the computed cutoff (Tue 21:30 IST = 16:00Z). With an effective lock the
// deck cutoff is the lock's completedAt instead of 16:00Z.
//
// What that changes, exactly: RawActivityData has @@unique([memberId, reportMonth,
// reportType]) (schema.prisma:258), so there is ONE row per (member, month, type). The
// submit route upserts it in place (memberId_reportMonth_reportType) and `importedAt` is
// `@default(now())` only: it is set when the row is FIRST inserted and never bumped on
// update. So moving the cutoff from 16:00Z to the lock's completedAt only matters for rows
// FIRST inserted between the computed cutoff and the lock's completion (for example a
// member's first SLIPS_AUDIT or MONTHLY row of the month). A row that already existed keeps
// its old importedAt and carries whatever was last written into it, by the lock or by anyone
// after it. That last part was the leak (defect #5). T3 closes it at the source: after the lock no
// PALMS / SLIPS_AUDIT write is accepted until the meeting day ends (worker claim filter, creation
// filter and the submit-route guard). The deck read itself has no defence of its own, so the test
// "the in-place write that used to leak ... is refused" runs the REAL submit guard in front of the
// write and shows the deck cannot move; the control test beside it shows it does move without the guard.
//
// RawActivityData below is an in-memory table that honours the where-shape the generator
// sends (equality, `in`, `lt`, orderBy importedAt desc, distinct memberId). Every row
// insert goes through `pushRow`, which refuses a second row for the same unique key, so a
// fixture can never describe a table state production cannot reach.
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
import { assertRtLockAllowsImport } from "@/lib/bni-automation/rt-lock-guard";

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

// Timeline (UTC): cutoff 16:00; the lock first inserts bala's rows at 16:05-16:08 and updates
// anna's existing rows in place; the lock completes 16:11; chen's rows are first inserted on
// Wednesday 08:00 IST = 02:30Z.
const T_ANNA_MONTHLY_FIRST_INSERT = "2026-10-02T09:16:00Z";
const T_ANNA_SLIPS_FIRST_INSERT = "2026-10-05T06:00:00Z";
const T_LOCK_MONTHLY_INSERT = "2026-10-06T16:05:00Z";
const T_LOCK_SLIPS_INSERT = "2026-10-06T16:08:00Z";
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

function slipsRow(memberId: string, importedAt: string, referralsGiven: number, oneToOnes: number) {
  return {
    id: `raw-slips-${memberId}`,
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

const uniqueKey = (r: any) => `${r.memberId}|${r.reportMonth}|${r.reportType}`;

/** Table invariant from the schema: @@unique([memberId, reportMonth, reportType]). */
function duplicateKeys(rows: any[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const r of rows) (seen.has(uniqueKey(r)) ? dup : seen).add(uniqueKey(r));
  return [...dup];
}

/** First-time insert: the only write that sets importedAt. Refuses a second row for the key. */
function pushRow(row: any) {
  if (store.rows.some((r) => uniqueKey(r) === uniqueKey(row))) {
    throw new Error(`fixture violates @@unique([memberId, reportMonth, reportType]): ${uniqueKey(row)}`);
  }
  store.rows.push(row);
}

/**
 * What the submit route's upsert does to an existing row: new values, same row, importedAt
 * untouched (it is `@default(now())` with no @updatedAt, and the route never writes it).
 */
function updateInPlace(memberId: string, reportType: "MONTHLY" | "SLIPS_AUDIT", values: Record<string, any>) {
  const matches = store.rows.filter((r) => r.memberId === memberId && r.reportMonth === "2026-10" && r.reportType === reportType);
  if (matches.length !== 1) throw new Error(`expected exactly one ${reportType} row for ${memberId}, found ${matches.length}`);
  const row = matches[0];
  const { rawRowData, ...scalars } = values;
  Object.assign(row, scalars);
  if (rawRowData) row.rawRowData = { ...row.rawRowData, ...rawRowData };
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
  // Table state after the lock, one row per (member, month, type):
  //  - anna: both rows existed before the cutoff (first inserted 2 Oct / 5 Oct). The lock
  //    updated them IN PLACE (slips 2/1 -> 5/4, in step in the MONTHLY slipsDraft), so
  //    importedAt is still the early one.
  //  - bala: first seen by the lock, so both rows were FIRST inserted at 16:05Z / 16:08Z.
  //  - chen: first seen after the lock (02:30Z Wednesday).
  store.activeMemberIds = ["m-anna", "m-bala", "m-chen"];
  store.rows = [];
  pushRow(monthlyRow("m-anna", T_ANNA_MONTHLY_FIRST_INSERT, { referralsGiven: 5, oneToOnes: 4, ceus: 0 }));
  pushRow(slipsRow("m-anna", T_ANNA_SLIPS_FIRST_INSERT, 5, 4));
  pushRow(monthlyRow("m-bala", T_LOCK_MONTHLY_INSERT, { referralsGiven: 3, oneToOnes: 2, ceus: 1 }));
  pushRow(slipsRow("m-bala", T_LOCK_SLIPS_INSERT, 3, 2));
  pushRow(monthlyRow("m-chen", T_AFTER_LOCK, { referralsGiven: 9, oneToOnes: 9, ceus: 9 }));
  pushRow(slipsRow("m-chen", T_AFTER_LOCK, 9, 9));
});

describe("fixture honours the real table", () => {
  it("one row per (member, month, type), and an in-place update keeps importedAt", () => {
    expect(duplicateKeys(store.rows)).toEqual([]);
    expect(() => pushRow(slipsRow("m-anna", "2026-10-06T16:08:00Z", 1, 1))).toThrow(/@@unique/);

    const before = store.rows.find((r) => r.memberId === "m-anna" && r.reportType === "SLIPS_AUDIT").importedAt.toISOString();
    updateInPlace("m-anna", "SLIPS_AUDIT", { referralsGiven: 7, oneToOnes: 7 });
    expect(duplicateKeys(store.rows)).toEqual([]);
    const after = store.rows.filter((r) => r.memberId === "m-anna" && r.reportType === "SLIPS_AUDIT");
    expect(after).toHaveLength(1);
    expect(after[0].importedAt.toISOString()).toBe(before);
    expect(after[0].referralsGiven).toBe(7);
  });
});

describe("T2 deck cutoff with the real generator", () => {
  it("no effective lock: the computed 21:30 cutoff shows existing rows as they are now and hides rows first inserted after it", async () => {
    const { deckCutoff, cards, slides } = await buildDeck([]);
    expect(deckCutoff.source).toBe("COMPUTED");
    expect(deckCutoff.cutoff?.toISOString()).toBe("2026-10-06T16:00:00.000Z");
    expect(cards).toEqual([
      // anna's rows existed before the cutoff, so her in-place values (5/4) are already visible.
      { member: "m-anna", referrals: "5", one_to_ones: "4", ceus: "0" },
      // bala's rows were first inserted by the lock at 16:05Z: after 16:00Z, hidden.
      { member: "m-bala", referrals: DASH, one_to_ones: DASH, ceus: DASH },
      { member: "m-chen", referrals: DASH, one_to_ones: DASH, ceus: DASH },
    ]);
    // Slides 83-86: only anna's row is older than the cutoff.
    expect(slides["slide_84_referrals_this_week"].value).toBe("5");
    expect(slides["slide_83_121_this_week"].value).toBe("4");
  });

  it("effective lock completed 16:11Z: rows the lock first inserted are in, rows first inserted after it are out", async () => {
    const { deckCutoff, cards, slides } = await buildDeck([lockJob()]);
    expect(deckCutoff.source).toBe("RT_LOCK");
    expect(deckCutoff.cutoff?.toISOString()).toBe("2026-10-06T16:11:00.000Z");
    expect(cards).toEqual([
      { member: "m-anna", referrals: "5", one_to_ones: "4", ceus: "0" }, // existing row: same as without the lock
      { member: "m-bala", referrals: "3", one_to_ones: "2", ceus: "1" }, // first inserted by the lock at 16:05Z: the T2 change
      { member: "m-chen", referrals: DASH, one_to_ones: DASH, ceus: DASH }, // first inserted Wed 02:30Z, after the lock
    ]);
    // Slides 83-86: anna's row (5 / 4) plus bala's (3 / 2); chen's 02:30Z row is excluded.
    expect(slides["slide_84_referrals_this_week"].value).toBe("8");
    expect(slides["slide_83_121_this_week"].value).toBe("6");
  });

  it("rows first inserted after the lock stay out: the deck built right after the lock equals the deck built on the meeting day", async () => {
    const full = [...store.rows];
    // Table as it was when the lock finished: chen's rows (first inserted 02:30Z Wednesday) do not exist yet.
    store.rows = full.filter((r) => r.importedAt.getTime() < new Date(T_LOCK_COMPLETED).getTime());
    const first = await buildDeck([lockJob()]);
    // Not vacuous: the lock's own first inserts (bala, 16:05Z, after the computed cutoff) are in the deck.
    expect(first.cards[1]).toEqual({ member: "m-bala", referrals: "3", one_to_ones: "2", ceus: "1" });

    // Wednesday 08:00 IST: chen's rows are now in the table.
    store.rows = full;
    const later = await buildDeck([lockJob()]);
    expect(later.cards).toEqual(first.cards);
    expect(later.slides["slide_84_referrals_this_week"]).toEqual(first.slides["slide_84_referrals_this_week"]);
    expect(later.slides["slide_83_121_this_week"]).toEqual(first.slides["slide_83_121_this_week"]);

    // Not vacuous either: without a cutoff the same table does change the deck, so the filter is what holds it.
    const unfiltered: Record<string, any> = {};
    await buildRulesBasedSlides(unfiltered, CH, members, BODY, members, undefined);
    expect(unfiltered["slide_66_referrals_testimonials"]._cards.find((c: any) => c.member_id === "m-chen").referrals).toBe("9");
    expect(unfiltered["slide_84_referrals_this_week"].value).toBe("17");
  });

  // The leak (defect #5): the deck cutoff only filters on importedAt, and importedAt is set once, at the
  // first insert. A re-import after the lock that updates a member's EXISTING row in place keeps the old
  // importedAt, so the row stays inside the cutoff and the deck changes. T3 stops that write at the source.
  // `reimportAfterLock` is what the submit route does for a job that reached it: the guard first, and only
  // if it lets the import through, the upsert (modelled by updateInPlace).
  const reimportAfterLock = async (reportType: "SLIPS_AUDIT" | "PALMS", guarded: boolean) => {
    if (guarded) {
      await assertRtLockAllowsImport(jobsDb([lockJob()]), { job: { id: "later-job", chapterId: CH }, chapter: KRONOS }, reportType, new Date(T_AFTER_LOCK));
    }
    // Wednesday 08:00 IST re-import: the upsert updates anna's rows in place; importedAt stays at the first insert.
    updateInPlace("m-anna", "SLIPS_AUDIT", { referralsGiven: 7, oneToOnes: 7 });
    updateInPlace("m-anna", "MONTHLY", { rawRowData: { slipsDraft: { meetingDate: M, referralsGiven: 7, oneToOnes: 7, ceus: 1 } } });
  };

  it("the in-place write that used to leak (defect #5) is refused by the submit guard after the lock, so the deck does not change", async () => {
    const first = await buildDeck([lockJob()]);

    for (const reportType of ["SLIPS_AUDIT", "PALMS"] as const) {
      await expect(reimportAfterLock(reportType, true)).rejects.toMatchObject({ status: 409 });
    }
    const later = await buildDeck([lockJob()]);

    expect(later.cards).toEqual(first.cards);
    expect(later.slides["slide_84_referrals_this_week"]).toEqual(first.slides["slide_84_referrals_this_week"]);
    expect(later.slides["slide_83_121_this_week"]).toEqual(first.slides["slide_83_121_this_week"]);
  });

  it("control: without the guard the same in-place write DOES change the deck, so the guard is what holds it", async () => {
    const first = await buildDeck([lockJob()]);

    await reimportAfterLock("SLIPS_AUDIT", false);
    const later = await buildDeck([lockJob()]);

    expect(later.cards).not.toEqual(first.cards);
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
    pushRow(monthlyRow("m-before", "2026-10-06T16:10:59.999Z", { referralsGiven: 4, oneToOnes: 4, ceus: 4 }));
    pushRow(monthlyRow("m-edge", T_LOCK_COMPLETED, { referralsGiven: 6, oneToOnes: 6, ceus: 6 }));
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
