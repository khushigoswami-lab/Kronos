import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { checkChapterSeatLimit, MAX_SEAT_GRACE_COUNT, isSeatLimitBypassEnabled } from "@/lib/seat-limit";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    member: {
      count: vi.fn(),
    },
  },
}));

describe("checkChapterSeatLimit", () => {
  const originalBypass = process.env.BYPASS_SEAT_LIMIT;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BYPASS_SEAT_LIMIT;
    vi.stubEnv("NODE_ENV", "test");
  });

  afterEach(() => {
    if (originalBypass === undefined) delete process.env.BYPASS_SEAT_LIMIT;
    else process.env.BYPASS_SEAT_LIMIT = originalBypass;
    vi.stubEnv("NODE_ENV", originalNodeEnv ?? "test");
    vi.unstubAllEnvs();
  });

  it("bypasses lockout when BYPASS_SEAT_LIMIT=true in non-production", async () => {
    process.env.BYPASS_SEAT_LIMIT = "true";
    vi.stubEnv("NODE_ENV", "development");
    expect(isSeatLimitBypassEnabled()).toBe(true);

    const result = await checkChapterSeatLimit("ch-any");
    expect(result.seatLimitExceeded).toBe(false);
    expect(result.seatWarningActive).toBe(false);
    expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("ignores BYPASS_SEAT_LIMIT in production", async () => {
    process.env.BYPASS_SEAT_LIMIT = "true";
    vi.stubEnv("NODE_ENV", "production");
    expect(isSeatLimitBypassEnabled()).toBe(false);

    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-30",
      name: "Alpha Chapter",
      seatCeiling: 30,
      seatOverflowWarningStartedAt: null,
    } as never);
    vi.mocked(prisma.member.count).mockResolvedValue(34);

    const result = await checkChapterSeatLimit("ch-30");
    expect(result.seatLimitExceeded).toBe(true);
  });

  it("returns seatLimitExceeded = false when chapter is not found", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(null);

    const result = await checkChapterSeatLimit("non-existent");
    expect(result.seatLimitExceeded).toBe(false);
    expect(result.seatWarningActive).toBe(false);
    expect(result.seatCeiling).toBeNull();
  });

  it("returns seatLimitExceeded = false when seatCeiling is null (grandfathered / unlimited)", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-kronos",
      name: "Kronos Grandfathered",
      seatCeiling: null,
      seatOverflowWarningStartedAt: null,
    } as never);
    vi.mocked(prisma.member.count).mockResolvedValue(150);

    const result = await checkChapterSeatLimit("ch-kronos");
    expect(result.seatCeiling).toBeNull();
    expect(result.activeMemberCount).toBe(150);
    expect(result.graceLimit).toBeNull();
    expect(result.seatWarningActive).toBe(false);
    expect(result.seatLimitExceeded).toBe(false);
  });

  it("allows 30 members on a 30-member band without triggering any warning", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-30",
      name: "Alpha Chapter",
      seatCeiling: 30,
      seatOverflowWarningStartedAt: null,
    } as never);
    vi.mocked(prisma.member.count).mockResolvedValue(30);

    const result = await checkChapterSeatLimit("ch-30");
    expect(result.seatCeiling).toBe(30);
    expect(result.activeMemberCount).toBe(30);
    expect(result.graceLimit).toBe(33);
    expect(result.seatWarningActive).toBe(false);
    expect(result.seatLimitExceeded).toBe(false);
    expect(result.excessMembers).toBe(0);
  });

  it("soft-warns (pay CTA) for 1–3 over ceiling without hard lockout", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-30",
      name: "Alpha Chapter",
      seatCeiling: 30,
      seatOverflowWarningStartedAt: null,
    } as never);

    for (const count of [31, 32, 33] as const) {
      vi.mocked(prisma.member.count).mockResolvedValue(count);
      const result = await checkChapterSeatLimit("ch-30");
      expect(result.seatWarningActive).toBe(true);
      expect(result.seatLimitExceeded).toBe(false);
      expect(result.daysRemaining).toBeNull();
      expect(result.excessMembers).toBe(count - 30);
    }
  });

  it("soft-warns for 101 members on a 100-seat band (within +3 grace)", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-100",
      name: "Ganicus",
      seatCeiling: 100,
      seatOverflowWarningStartedAt: null,
    } as never);
    vi.mocked(prisma.member.count).mockResolvedValue(101);

    const result = await checkChapterSeatLimit("ch-100");
    expect(result.graceLimit).toBe(100 + MAX_SEAT_GRACE_COUNT);
    expect(result.seatWarningActive).toBe(true);
    expect(result.seatLimitExceeded).toBe(false);
    expect(result.daysRemaining).toBeNull();
    expect(result.excessMembers).toBe(1);
  });

  it("locks to payment immediately on the 4th additional member (past grace)", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-30",
      name: "Alpha Chapter",
      seatCeiling: 30,
      seatOverflowWarningStartedAt: null,
    } as never);
    vi.mocked(prisma.member.count).mockResolvedValue(34);

    const result = await checkChapterSeatLimit("ch-30");
    expect(result.seatCeiling).toBe(30);
    expect(result.activeMemberCount).toBe(34);
    expect(result.graceLimit).toBe(33);
    expect(result.seatWarningActive).toBe(false);
    expect(result.seatLimitExceeded).toBe(true);
    expect(result.daysRemaining).toBe(0);
    expect(result.excessMembers).toBe(4);
    expect(prisma.chapter.update).toHaveBeenCalledWith({
      where: { id: "ch-30" },
      data: { seatOverflowWarningStartedAt: expect.any(Date) },
    });
  });

  it("clears the overflow timestamp if member count drops back within the purchased ceiling", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-30",
      name: "Alpha Chapter",
      seatCeiling: 30,
      seatOverflowWarningStartedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
    } as never);
    vi.mocked(prisma.member.count).mockResolvedValue(30);

    const result = await checkChapterSeatLimit("ch-30");
    expect(result.seatWarningActive).toBe(false);
    expect(result.seatLimitExceeded).toBe(false);
    expect(prisma.chapter.update).toHaveBeenCalledWith({
      where: { id: "ch-30" },
      data: { seatOverflowWarningStartedAt: null },
    });
  });
});
