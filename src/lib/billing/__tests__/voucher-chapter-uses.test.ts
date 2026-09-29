import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    pendingCheckout: { findMany: vi.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import { assertVoucherAvailableForChapter } from "../voucher-chapter-uses";

describe("assertVoucherAvailableForChapter", () => {
  beforeEach(() => {
    vi.mocked(prisma.pendingCheckout.findMany).mockReset();
  });

  it("blocks a second use when maxUsesPerChapter is 1", async () => {
    vi.mocked(prisma.pendingCheckout.findMany).mockResolvedValue([
      { payload: { appliedVoucher: "1RS" } },
    ] as never);

    const result = await assertVoucherAvailableForChapter({
      chapterId: "ch-1",
      code: "1RS",
      maxUsesPerChapter: 1,
    });
    expect(result).toEqual({
      ok: false,
      error: 'Voucher "1RS" has already been used for this chapter',
    });
  });

  it("allows first use", async () => {
    vi.mocked(prisma.pendingCheckout.findMany).mockResolvedValue([] as never);
    const result = await assertVoucherAvailableForChapter({
      chapterId: "ch-1",
      code: "1RS",
      maxUsesPerChapter: 1,
    });
    expect(result).toEqual({ ok: true });
  });
});
