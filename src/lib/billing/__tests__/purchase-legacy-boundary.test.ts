import { beforeEach, describe, expect, it, vi } from "vitest";
import { commerceHash, settlePurchase } from "../purchase-service";

const tx = {
  $queryRaw: vi.fn(),
  pendingCheckout: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
  checkoutQuote: { findUniqueOrThrow: vi.fn() },
  checkoutEvent: { create: vi.fn() },
};
const db = { $transaction: async (callback: (client: typeof tx) => unknown) => callback(tx) };

function fixture(purchaseContext: string, tenurePolicy: string) {
  const payload = { chapterId: "chapter-1", currency: "INR", totalPaise: 100, lines: [] };
  const hash = commerceHash(payload);
  const quote = { id: "quote-1", chapterId: "chapter-1", currency: "INR", totalPaise: BigInt(100), purchaseContext, tenurePolicy, status: "ACCEPTED", acceptedCheckoutReferenceId: "order-1", immutablePayloadHash: hash, immutablePayload: { ...payload, immutablePayloadHash: hash } };
  tx.$queryRaw.mockResolvedValue([{ referenceId: "order-1" }]);
  tx.pendingCheckout.findUniqueOrThrow.mockResolvedValue({ referenceId: "order-1", status: "pending", quote });
  tx.checkoutQuote.findUniqueOrThrow.mockResolvedValue(quote);
}

describe("modern settlement excludes historical recovery snapshots", () => {
  beforeEach(() => vi.clearAllMocks());
  it.each([
    ["LEGACY_RECOVERY", "FIXED_HALF_YEAR_ACTUAL_DAYS"],
    ["ADDON", "LEGACY_ACCEPTED_TERMS"],
  ])("rejects %s/%s under the accepted quote lock before effects", async (context, policy) => {
    fixture(context, policy);
    await expect(settlePurchase(db as never, "order-1")).rejects.toMatchObject({ status: 409 });
    expect(tx.checkoutQuote.findUniqueOrThrow).toHaveBeenCalledOnce();
    expect(tx.pendingCheckout.update).not.toHaveBeenCalled();
    expect(tx.checkoutEvent.create).not.toHaveBeenCalled();
  });
  it("retains ordinary accepted quote settlement integrity checks", async () => {
    fixture("ADDON", "FIXED_HALF_YEAR_ACTUAL_DAYS");
    await expect(settlePurchase(db as never, "order-1")).resolves.toEqual({ state: "PAID_REVIEW" });
    expect(tx.pendingCheckout.update).toHaveBeenCalledOnce();
  });
});
