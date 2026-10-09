// @vitest-environment node
// Root-only disposable DB regression. Apply this checkout's schema to an owned
// localhost database named f10_fixture, then set F10_TEST_DATABASE_URL explicitly.
// This test never reads DATABASE_URL or imports the ambient Prisma singleton.
// F10_WRITE_FIXTURE=1 also saves a fictional renderer payload in .scratch/f10.
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { MemberStatus, PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const url = process.env.F10_TEST_DATABASE_URL;
  if (url) {
    let target: URL;
    try { target = new URL(url); }
    catch { throw new Error("F10 requires an explicit owned localhost PostgreSQL f10_fixture URL"); }
    if (
      !["postgres:", "postgresql:"].includes(target.protocol) ||
      !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
      target.pathname !== "/f10_fixture" || target.search || target.hash
    ) {
      throw new Error("F10 requires an explicit owned localhost PostgreSQL f10_fixture URL");
    }
  }
  return { url, db: null as PrismaClient | null };
});

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  fixture.db = new PrismaClient({
    datasources: {
      db: { url: fixture.url ?? "postgresql://unused:unused@127.0.0.1:1/f10_fixture" },
    },
  });
  return { prisma: fixture.db };
});

import { buildRulesBasedSlides } from "../generators/rules-based";
import { loadRulesBasedCounts } from "../rules-based-counts";
import { RULES_BASED_MAP } from "../slide-health.mjs";
import type { SlideData } from "../types";

const db = () => fixture.db!;
const PRIOR_THREE = ["2026-09", "2026-08", "2026-07"];
const PRIOR_FIVE = ["2026-09", "2026-08", "2026-07", "2026-06", "2026-05"];
let chapterIds: string[] = [];

async function chapter() {
  const row = await db().chapter.create({
    data: {
      name: "Fictional F10 Fixture", slug: `f10-fixture-${randomUUID()}`,
      timezone: "Asia/Kolkata", meetingDay: "WEDNESDAY", slipCutoffTimeOfDay: "21:30",
    },
  });
  chapterIds.push(row.id);
  return row.id;
}

async function addMember(
  chapterId: string, firstName: string, status: MemberStatus, months: string[],
  scores: number[] = [], greyMonth?: string,
) {
  const row = await db().member.create({
    data: {
      chapterId, firstName, lastName: "Fixture", status,
      email: `${randomUUID()}@fixture.invalid`, company: `${firstName} Fictional Company`,
      category: "Fictional Category", joinDate: new Date("2025-01-01T00:00:00Z"),
    },
  });
  await db().monthlyScore.createMany({
    data: months.map((month, index) => ({
      memberId: row.id, chapterId, month, colorStatus: month === greyMonth ? "GREY" : "GREEN",
      totalScore: scores[index] ?? 90, scoringRulesVersion: "f10-fictional-fixture",
      attendanceScore: 0, attendanceRate: 0, oneToOneScore: 0, oneToOnePerWeek: 0,
      ceuScore: 0, ceuPerWeek: 0, referralScore: 0, referralsPerWeek: 0,
      tyfcbScore: 0, tyfcbRatio: 0, visitorScore: 0, visitorCount: 0, sponsorScore: 0, sponsorCount: 0,
    })),
  });
  return row;
}

async function generateAndCount(chapterId: string) {
  const slides: Record<string, SlideData> = {};
  await buildRulesBasedSlides(slides, chapterId, [], { meetingDate: "2026-10-14" }, []);
  const counts = await loadRulesBasedCounts(chapterId);
  const people = (slides.slide_21_green_smiley?.people ?? []) as Array<{ name: string }>;
  expect(counts.greenSmiley).toBe(people.length);
  expect(RULES_BASED_MAP.slide_21_green_smiley(counts).count).toBe(people.length);
  return { slides, people, counts };
}

describe.skipIf(!fixture.url).sequential("F10 against an owned disposable PostgreSQL fixture", () => {
  beforeEach(() => {
    chapterIds = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-09T06:00:00Z"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    // Delete only the chapters this test created; schema cascades their fixture rows.
    for (const id of chapterIds.reverse()) await db().chapter.delete({ where: { id } });
  });

  afterAll(async () => { await db().$disconnect(); });

  it("matches an independent SQL oracle and emits only complete active streaks", async () => {
    const chapterId = await chapter();
    await addMember(chapterId, "Alex", "ACTIVE", [...PRIOR_THREE, "2026-10"], [80, 85, 90, 100]);
    await addMember(chapterId, "Bella", "ACTIVE", PRIOR_THREE, [95, 90, 90]);
    await addMember(chapterId, "Departed", "INACTIVE", PRIOR_THREE, [100, 100, 100]);
    await addMember(chapterId, "Incomplete", "ACTIVE", ["2026-09", "2026-07", "2026-06"]);
    await addMember(chapterId, "Grey", "ACTIVE", PRIOR_THREE, [], "2026-08");
    const oracle = await db().$queryRaw<Array<{ firstName: string }>>`
      SELECT m."firstName" FROM "MonthlyScore" s JOIN "Member" m ON m.id = s."memberId"
      WHERE s."chapterId" = ${chapterId}
        AND s.month IN ('2026-09', '2026-08', '2026-07')
        AND s."colorStatus" = 'GREEN' AND m.status = 'ACTIVE'
      GROUP BY m.id HAVING count(DISTINCT s.month) = 3
      ORDER BY max(s."totalScore") DESC, m."firstName", m.id
    `;
    expect(oracle.map((row) => row.firstName)).toEqual(["Bella", "Alex"]);
    const { people, counts, slides } = await generateAndCount(chapterId);
    expect(people.map((person) => person.name)).toEqual(["Bella Fixture", "Alex Fixture"]);
    expect(counts.greenSmiley).toBe(oracle.length);
    expect(counts.fiveConsecutiveGreen).toBe(0);
    expect(console.warn).not.toHaveBeenCalled();
    if (process.env.F10_WRITE_FIXTURE === "1") {
      const output = path.join(process.cwd(), ".scratch", "f10");
      await mkdir(output, { recursive: true });
      await writeFile(path.join(output, "complete-fixture.json"), JSON.stringify({
        slides: { slide_21_green_smiley: slides.slide_21_green_smiley },
        enabled: { slide_21_green_smiley: true }, slide_order: ["slide_21_green_smiley"],
      }, null, 2));
    }
  });

  it("skips missing August despite older June and another chapter's August", async () => {
    const chapterId = await chapter();
    await addMember(chapterId, "Gap", "ACTIVE", ["2026-09", "2026-07", "2026-06"]);
    const otherChapterId = await chapter();
    await addMember(otherChapterId, "Foreign", "ACTIVE", ["2026-08"]);
    const { slides, counts } = await generateAndCount(chapterId);
    expect(slides.slide_21_green_smiley).toBeUndefined();
    expect(counts.greenSmiley).toBe(0);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith("[ppt] green smiley skipped: no scores for 2026-08");
  });

  it("excludes inactive members from five-month counts and responds to later departures", async () => {
    const chapterId = await chapter();
    const five = await addMember(chapterId, "Five", "ACTIVE", PRIOR_FIVE);
    await addMember(chapterId, "Three", "ACTIVE", PRIOR_THREE);
    await addMember(chapterId, "DepartedFive", "INACTIVE", PRIOR_FIVE);
    let result = await generateAndCount(chapterId);
    expect(result.people.map((person) => person.name)).toEqual(["Five Fixture", "Three Fixture"]);
    expect(result.counts.greenSmiley).toBe(2);
    expect(result.counts.fiveConsecutiveGreen).toBe(1);
    await db().member.update({ where: { id: five.id }, data: { status: "INACTIVE" } });
    result = await generateAndCount(chapterId);
    expect(result.people.map((person) => person.name)).toEqual(["Three Fixture"]);
    expect(result.counts.greenSmiley).toBe(1);
    expect(result.counts.fiveConsecutiveGreen).toBe(0);
  });

  it("does not substitute April for missing May in the five-month count", async () => {
    const chapterId = await chapter();
    await addMember(chapterId, "FiveGap", "ACTIVE", ["2026-09", "2026-08", "2026-07", "2026-06", "2026-04"]);
    const { people, counts } = await generateAndCount(chapterId);
    expect(people.map((person) => person.name)).toEqual(["FiveGap Fixture"]);
    expect(counts.greenSmiley).toBe(1);
    expect(counts.fiveConsecutiveGreen).toBe(0);
  });

  it("uses the previous year for a January period", async () => {
    vi.setSystemTime(new Date("2026-01-09T06:00:00Z"));
    const chapterId = await chapter();
    await addMember(chapterId, "Year", "ACTIVE", ["2025-12", "2025-11", "2025-10", "2025-09", "2025-08"]);
    const { people, counts } = await generateAndCount(chapterId);
    expect(people.map((person) => person.name)).toEqual(["Year Fixture"]);
    expect(counts.latestMonth).toBe("2026-01");
    expect(counts.greenSmiley).toBe(1);
    expect(counts.fiveConsecutiveGreen).toBe(1);
  });
});
