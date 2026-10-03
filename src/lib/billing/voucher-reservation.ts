import type { Prisma, PrismaClient } from "@prisma/client";

type Transaction = Prisma.TransactionClient;

export class VoucherCapacityConflict extends Error {
  constructor(message = "voucher capacity is unavailable") {
    super(message);
    this.name = "VoucherCapacityConflict";
  }
}

export type ReserveVoucherCapacityInput = {
  prisma: PrismaClient;
  voucherId: string;
  voucherRuleVersionId: string;
  chapterId: string;
  quoteId?: string;
  pendingCheckoutReferenceId: string;
  globalLimit?: number | null;
  perChapterLimit?: number | null;
  now: Date;
  expiresAt: Date;
};

export type VoucherReservationResult = {
  reservationId: string;
  replayed: boolean;
};

function assertLimit(value: number | null | undefined, name: string): void {
  if (value !== null && value !== undefined && (!Number.isSafeInteger(value) || value < 0)) {
    throw new TypeError(`${name} must be a non-negative integer or null`);
  }
}

async function lockVoucher(tx: Transaction, voucherId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Voucher" WHERE "id" = ${voucherId} FOR UPDATE
  `;
  if (rows.length !== 1) throw new TypeError("voucher does not exist");
}

function activeReservationWhere(voucherId: string, now: Date, chapterId?: string) {
  return {
    voucherId,
    ...(chapterId ? { chapterId } : {}),
    OR: [
      { status: "REDEEMED" as const },
      { status: "RESERVED" as const, expiresAt: { gt: now } },
    ],
  };
}

/**
 * Atomically reserves capacity after a quote was accepted. Preview paths do not
 * call this function. The Voucher row lock makes global/per-chapter counts and
 * the reservation insertion one critical section.
 */
export async function reserveVoucherCapacity(input: ReserveVoucherCapacityInput): Promise<VoucherReservationResult> {
  assertLimit(input.globalLimit, "globalLimit");
  assertLimit(input.perChapterLimit, "perChapterLimit");
  if (!Number.isFinite(input.now.getTime()) || !Number.isFinite(input.expiresAt.getTime()) || input.expiresAt.getTime() <= input.now.getTime()) throw new TypeError("reservation expiry must be after now");

  return input.prisma.$transaction(async (tx) => {
    await lockVoucher(tx, input.voucherId);
    const rule = await tx.voucherRuleVersion.findUnique({
      where: { id: input.voucherRuleVersionId },
      select: { voucherId: true },
    });
    if (!rule || rule.voucherId !== input.voucherId) throw new TypeError("voucher rule version does not belong to voucher");
    const checkout = await tx.pendingCheckout.findUnique({ where: { referenceId: input.pendingCheckoutReferenceId }, include: { quote: true } });
    if (!checkout || checkout.chapterId !== input.chapterId || !checkout.quote || checkout.quote.status !== "ACCEPTED" || checkout.quote.acceptedCheckoutReferenceId !== checkout.referenceId || (input.quoteId && input.quoteId !== checkout.quoteId)) throw new TypeError("reservation requires the matching accepted checkout quote");
    if (checkout.quote.voucherRuleVersion !== input.voucherRuleVersionId) throw new TypeError("reservation rule does not match the immutable quote");

    const existing = await tx.voucherReservation.findUnique({
      where: { pendingCheckoutReferenceId: input.pendingCheckoutReferenceId },
    });
    if (existing && (existing.status === "REDEEMED" || (existing.status === "RESERVED" && existing.expiresAt > input.now))) {
      if (existing.voucherId !== input.voucherId || existing.voucherRuleVersionId !== input.voucherRuleVersionId || existing.chapterId !== input.chapterId || existing.quoteId !== (input.quoteId ?? null)) throw new VoucherCapacityConflict("reservation is already bound to different purchase inputs");
      return { reservationId: existing.id, replayed: true };
    }

    const [globalUsed, chapterUsed] = await Promise.all([
      tx.voucherReservation.count({ where: activeReservationWhere(input.voucherId, input.now) }),
      tx.voucherReservation.count({ where: activeReservationWhere(input.voucherId, input.now, input.chapterId) }),
    ]);
    if (input.globalLimit !== null && input.globalLimit !== undefined && globalUsed >= input.globalLimit) {
      throw new VoucherCapacityConflict("voucher global capacity is unavailable");
    }
    if (input.perChapterLimit !== null && input.perChapterLimit !== undefined && chapterUsed >= input.perChapterLimit) {
      throw new VoucherCapacityConflict("voucher chapter capacity is unavailable");
    }

    const reservation = existing
      ? await tx.voucherReservation.update({
          where: { id: existing.id },
          data: {
            voucherId: input.voucherId,
            voucherRuleVersionId: input.voucherRuleVersionId,
            chapterId: input.chapterId,
            quoteId: input.quoteId,
            status: "RESERVED",
            expiresAt: input.expiresAt,
            redeemedAt: null,
            releasedAt: null,
          },
        })
      : await tx.voucherReservation.create({
          data: {
            voucherId: input.voucherId,
            voucherRuleVersionId: input.voucherRuleVersionId,
            chapterId: input.chapterId,
            quoteId: input.quoteId,
            pendingCheckoutReferenceId: input.pendingCheckoutReferenceId,
            expiresAt: input.expiresAt,
          },
        });

    await tx.checkoutEvent.create({
      data: {
        checkoutReferenceId: input.pendingCheckoutReferenceId,
        type: "RESERVATION_CREATED",
        details: { voucherId: input.voucherId, voucherRuleVersionId: input.voucherRuleVersionId },
      },
    });
    return { reservationId: reservation.id, replayed: false };
  });
}
