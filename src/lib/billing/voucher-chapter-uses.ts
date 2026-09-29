import { prisma } from "@/lib/prisma";
import { ONE_RUPEE_VOUCHERS } from "@/lib/billing/one-rupee-vouchers";

/** Count completed checkouts for this chapter that applied the given voucher. */
export async function countChapterVoucherUses(
  chapterId: string,
  voucherCode: string
): Promise<number> {
  const code = voucherCode.trim().toUpperCase();
  const rows = await prisma.pendingCheckout.findMany({
    where: {
      chapterId,
      status: "completed",
    },
    select: { payload: true },
  });
  return rows.filter((row) => {
    const payload = row.payload as { appliedVoucher?: string | null } | null;
    return String(payload?.appliedVoucher ?? "").toUpperCase() === code;
  }).length;
}

export async function assertVoucherAvailableForChapter(opts: {
  chapterId: string;
  code: string;
  maxUsesPerChapter: number | null | undefined;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const code = opts.code.trim().toUpperCase();
  const limit = opts.maxUsesPerChapter;
  if (limit === null || limit === undefined) {
    // Hardcoded ₹1 codes are always one-use per chapter.
    if (!ONE_RUPEE_VOUCHERS.has(code)) return { ok: true };
  }
  const effectiveLimit =
    limit === null || limit === undefined
      ? ONE_RUPEE_VOUCHERS.has(code)
        ? 1
        : null
      : limit;
  if (effectiveLimit === null) return { ok: true };

  const used = await countChapterVoucherUses(opts.chapterId, code);
  if (used >= effectiveLimit) {
    return {
      ok: false,
      error: `Voucher "${code}" has already been used for this chapter`,
    };
  }
  return { ok: true };
}
