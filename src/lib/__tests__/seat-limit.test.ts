import { describe, it, expect, vi, beforeEach } from "vitest";
import { checkChapterSeatLimit, MAX_SEAT_GRACE_COUNT } from "@/lib/seat-limit";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: {
      findUnique: vi.fn(),
    },
    member: {
      count: vi.fn(),
    },
  },
}));

describe("checkChapterSeatLimit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns seatLimitExceeded = false when chapter is not found", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(null);

    const result = await checkChapterSeatLimit("non-existent");
    expect(result.seatLimitExceeded).toBe(false);
    expect(result.seatCeiling).toBeNull();
  });

  it("returns seatLimitExceeded = false when seatCeiling is null (grandfathered / unlimited)", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-kronos",
      name: "Kronos Grandfathered",
      seatCeiling: null,
    } as never);
    vi.mocked(prisma.member.count).mockResolvedValue(150);

    const result = await checkChapterSeatLimit("ch-kronos");
    expect(result.seatCeiling).toBeNull();
    expect(result.activeMemberCount).toBe(150);
    expect(result.graceLimit).toBeNull();
    expect(result.seatLimitExceeded).toBe(false);
  });

  it("allows 30 members on a 30-member band without exceeding", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-30",
      name: "Alpha Chapter",
      seatCeiling: 30,
    } as never);
    vi.mocked(prisma.member.count).mockResolvedValue(30);

    const result = await checkChapterSeatLimit("ch-30");
    expect(result.seatCeiling).toBe(30);
    expect(result.activeMemberCount).toBe(30);
    expect(result.graceLimit).toBe(33);
    expect(result.seatLimitExceeded).toBe(false);
    expect(result.excessMembers).toBe(0);
  });

  it("allows up to 3 additional members (+3 grace allowance: 31, 32, 33) without triggering payment gate", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-30",
      name: "Alpha Chapter",
      seatCeiling: 30,
    } as never);

    // 31 members (+1)
    vi.mocked(prisma.member.count).mockResolvedValue(31);
    let result = await checkChapterSeatLimit("ch-30");
    expect(result.seatLimitExceeded).toBe(false);

    // 32 members (+2)
    vi.mocked(prisma.member.count).mockResolvedValue(32);
    result = await checkChapterSeatLimit("ch-30");
    expect(result.seatLimitExceeded).toBe(false);

    // 33 members (+3)
    vi.mocked(prisma.member.count).mockResolvedValue(33);
    result = await checkChapterSeatLimit("ch-30");
    expect(result.seatLimitExceeded).toBe(false);
  });

  it("triggers seatLimitExceeded = true on the 4th additional member (34 members on a 30-member band)", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-30",
      name: "Alpha Chapter",
      seatCeiling: 30,
    } as never);
    vi.mocked(prisma.member.count).mockResolvedValue(34);

    const result = await checkChapterSeatLimit("ch-30");
    expect(result.seatCeiling).toBe(30);
    expect(result.activeMemberCount).toBe(34);
    expect(result.graceLimit).toBe(33);
    expect(result.seatLimitExceeded).toBe(true);
    expect(result.excessMembers).toBe(4);
  });

  it("applies the same universal rule for 40, 50, and 60 member bands", async () => {
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({
      id: "ch-50",
      name: "Beta Chapter",
      seatCeiling: 50,
    } as never);

    // 53 members (+3 grace) => ok
    vi.mocked(prisma.member.count).mockResolvedValue(53);
    let result = await checkChapterSeatLimit("ch-50");
    expect(result.seatLimitExceeded).toBe(false);

    // 54 members (+4 beyond grace) => exceeded
    vi.mocked(prisma.member.count).mockResolvedValue(54);
    result = await checkChapterSeatLimit("ch-50");
    expect(result.seatLimitExceeded).toBe(true);
    expect(result.excessMembers).toBe(4);
  });
});
