import { describe, expect, it } from "vitest";
import {
  HISTORICAL_PALMS_BACKFILL_MONTHS,
  isHistoricalPalmsBackfillJob,
  isHistoricalPalmsBackfillMonth,
} from "../historical-palms-backfill";

describe("historical PALMS backfill contract", () => {
  it("admits only the approved three historical months", () => {
    expect(HISTORICAL_PALMS_BACKFILL_MONTHS).toEqual(["2026-02", "2026-03", "2026-04"]);
    expect(isHistoricalPalmsBackfillMonth("2026-04")).toBe(true);
    expect(isHistoricalPalmsBackfillMonth("2026-05")).toBe(false);
  });

  it("recognizes only the dedicated PALMS-only job marker", () => {
    expect(isHistoricalPalmsBackfillJob({ triggerType: "HISTORICAL_PALMS_BACKFILL", reportTypes: ["PALMS"], reportMonth: "2026-02" })).toBe(true);
    expect(isHistoricalPalmsBackfillJob({ triggerType: "MANUAL", reportTypes: ["PALMS"], reportMonth: "2026-02" })).toBe(false);
    expect(isHistoricalPalmsBackfillJob({ triggerType: "HISTORICAL_PALMS_BACKFILL", reportTypes: ["PALMS", "SPONSOR"], reportMonth: "2026-02" })).toBe(false);
  });
});
