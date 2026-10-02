import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  chapter: { findUnique: vi.fn() },
  meetingCompletion: { count: vi.fn() },
  monthlyScore: { findFirst: vi.fn(), findMany: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { buildDataDrivenSlides } from "../generators/data-driven";
import { TRAFFIC_LIGHT_SLIDE_KEY } from "@/lib/ppt-slides";

describe("buildDataDrivenSlides welcome metadata", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.chapter.findUnique.mockResolvedValue({
      name: "BNI Kronos",
      tagline: "Givers Gain",
      meetingDay: "TUESDAY",
      timezone: "UTC",
      slipCutoffTimeOfDay: "09:00",
    });
    mockPrisma.meetingCompletion.count.mockResolvedValue(4);
    mockPrisma.monthlyScore.findMany.mockResolvedValue([]);
  });

  afterEach(() => vi.useRealTimers());

  it("injects chapter name, tagline, meeting number, and date into welcome", async () => {
    const slides: Record<string, Record<string, unknown>> = {};
    await buildDataDrivenSlides(
      slides,
      [],
      { meetingDate: "19 - August - 2026" },
      "ch-1",
    );
    expect(slides.slide_01_welcome).toEqual({
      date: "19 - August - 2026",
      chapter_name: "BNI Kronos",
      tagline: "Givers Gain",
      meeting_number: 5,
    });
  });

  it("uses empty tagline when the chapter has none", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({
      name: "BNI Kronos",
      tagline: null,
      meetingDay: "TUESDAY",
      timezone: "UTC",
      slipCutoffTimeOfDay: "09:00",
    });
    const slides: Record<string, Record<string, unknown>> = {};
    await buildDataDrivenSlides(slides, [], { meetingDate: "1 - January - 2026" }, "ch-1");
    expect(slides.slide_01_welcome).toMatchObject({
      tagline: "",
      meeting_number: 5,
    });
  });
});

describe("buildDataDrivenSlides traffic lights board", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.chapter.findUnique.mockResolvedValue({
      name: "BNI Kronos",
      tagline: null,
      meetingDay: "TUESDAY",
      timezone: "UTC",
      slipCutoffTimeOfDay: "09:00",
    });
    mockPrisma.meetingCompletion.count.mockResolvedValue(0);
    mockPrisma.monthlyScore.findMany.mockResolvedValue([
      { colorStatus: "GREEN", totalScore: 90, referralsPerWeek: 1, tyfcbRatio: 1, visitorCount: 0, sponsorCount: 0, member: { firstName: "Ada", lastName: "Lovelace", status: "ACTIVE" } },
      { colorStatus: "AMBER", totalScore: 50, referralsPerWeek: 0, tyfcbRatio: 0, visitorCount: 0, sponsorCount: 0, member: { firstName: "Alan", lastName: "Turing", status: "ACTIVE" } },
      { colorStatus: "RED", totalScore: 10, referralsPerWeek: 0, tyfcbRatio: 0, visitorCount: 0, sponsorCount: 0, member: { firstName: "Grace", lastName: "Hopper", status: "ACTIVE" } },
      { colorStatus: "GREEN", totalScore: 80, referralsPerWeek: 0, tyfcbRatio: 0, visitorCount: 0, sponsorCount: 0, member: { firstName: "Gone", lastName: "Member", status: "INACTIVE" } },
    ]);
  });

  it("counts only ACTIVE members by colorStatus", async () => {
    const slides: Record<string, Record<string, unknown>> = {};
    await buildDataDrivenSlides(slides, [], {}, "ch-1");
    expect(slides[TRAFFIC_LIGHT_SLIDE_KEY]).toMatchObject({
      green: 1,
      yellow: 1,
      red: 1,
    });
    const members = slides[TRAFFIC_LIGHT_SLIDE_KEY].members as { name: string }[];
    expect(members.map((m) => m.name)).toEqual(["Ada Lovelace", "Alan Turing", "Grace Hopper"]);
  });

  it("uses the chapter current traffic month without reading a newer chapter score", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-01T12:00:00Z"));
    const slides: Record<string, Record<string, unknown>> = {};

    await buildDataDrivenSlides(slides, [], {}, "ch-1");

    expect(mockPrisma.monthlyScore.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.monthlyScore.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId: "ch-1", month: "2026-10" },
    }));
  });
});
