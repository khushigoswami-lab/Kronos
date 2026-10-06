import { BniReportType } from "@prisma/client";

export const HISTORICAL_PALMS_BACKFILL_TRIGGER = "HISTORICAL_PALMS_BACKFILL" as const;
export const HISTORICAL_PALMS_BACKFILL_MONTHS = ["2026-02", "2026-03", "2026-04"] as const;

export function isHistoricalPalmsBackfillMonth(month: string): month is (typeof HISTORICAL_PALMS_BACKFILL_MONTHS)[number] {
  return (HISTORICAL_PALMS_BACKFILL_MONTHS as readonly string[]).includes(month);
}

export function isHistoricalPalmsBackfillJob(job: { triggerType: string; reportTypes: readonly BniReportType[] | readonly string[]; reportMonth: string | null }): boolean {
  return job.triggerType === HISTORICAL_PALMS_BACKFILL_TRIGGER
    && job.reportTypes.length === 1
    && job.reportTypes[0] === "PALMS"
    && job.reportMonth !== null
    && isHistoricalPalmsBackfillMonth(job.reportMonth);
}
