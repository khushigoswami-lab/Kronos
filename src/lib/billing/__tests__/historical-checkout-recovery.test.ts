import { describe, expect, it } from "vitest";
import { allocateHistoricalPaise, assessHistoricalRecoveryManifest, historicalRecoveryHash, sumHistoricalAcceptedPaise } from "../historical-checkout-recovery";
describe("historical accepted recovery contract", () => {
    it("keeps the accepted quote total exact when valid line weights sum beyond Number precision", () => {
        const allocations = allocateHistoricalPaise([{ key: "ppt", unitPriceInr: "90071992547409.91", seats: 1 }, { key: "traffic-lights", unitPriceInr: "0.02", seats: 1 }], 100);
        expect(allocations.every(row => Number.isSafeInteger(row.preVoucherPaise))).toBe(true);
        expect(sumHistoricalAcceptedPaise(allocations)).toBe(BigInt("9007199254740993"));
    });
    it("allocates exactly the collected rupee from accepted weights, including deterministic residual paise", () => {
        expect(allocateHistoricalPaise([{ key: "ppt", unitPriceInr: "150", seats: 90 }], 100)).toEqual([{ key: "ppt", preVoucherPaise: 1350000, paidPaise: 100 }]);
        expect(allocateHistoricalPaise([{ key: "traffic-lights", unitPriceInr: "72", seats: 100 }, { key: "ppt", unitPriceInr: "150", seats: 100 }], 100)).toEqual([{ key: "ppt", preVoucherPaise: 1500000, paidPaise: 68 }, { key: "traffic-lights", preVoucherPaise: 720000, paidPaise: 32 }]);
        expect(allocateHistoricalPaise([{ key: "c", unitPriceInr: "1", seats: 1 }, { key: "b", unitPriceInr: "1", seats: 1 }, { key: "a", unitPriceInr: "1", seats: 1 }], 100).map(x => x.paidPaise)).toEqual([34, 33, 33]);
    });
    it("rejects imprecise amounts, duplicate keys and invalid accepted quantities", () => {
        for (const lines of [[{ key: "ppt", unitPriceInr: "1.001", seats: 1 }], [{ key: "ppt", unitPriceInr: "150", seats: 0 }], [{ key: "ppt", unitPriceInr: "1", seats: 1 }, { key: "ppt", unitPriceInr: "1", seats: 1 }]])
            expect(() => allocateHistoricalPaise(lines, 100)).toThrow();
    });
    it("hashes JSON canonically across PostgreSQL JSONB key ordering", () => { expect(historicalRecoveryHash({ b: 1, a: { d: 2, c: 3 } })).toBe(historicalRecoveryHash({ a: { c: 3, d: 2 }, b: 1 })); });
    it("holds incomplete policy/provider inputs and mismatched reviewed hashes without guessing", () => {
        expect(assessHistoricalRecoveryManifest({}, "0".repeat(64))).toMatchObject({ state: "HOLD" });
        expect(assessHistoricalRecoveryManifest({ orders: [{ referenceId: "ORD-6F3D5CCD3EFB7D2B", trialTenureMonths: null, voucherCode: "TEST1RS" }] }, "0".repeat(64))).toMatchObject({ state: "HOLD" });
    });
});
