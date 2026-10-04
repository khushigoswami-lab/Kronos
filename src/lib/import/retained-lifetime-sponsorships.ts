import { ReportType, type Prisma } from "@prisma/client";

export type RetainedLifetimeSponsorshipsInput = {
  chapterId: string;
  memberId: string;
  reportMonth: string;
};

export type RetainedLifetimeInput = RetainedLifetimeSponsorshipsInput;

export type RetainedLifetimeSponsorships =
  | { lifetimeSponsorships: number }
  | Record<string, never>;

export type RetainedLifetimeResult = RetainedLifetimeSponsorships;

export type RetainedLifetimeSponsorshipsClient =
  | Prisma.TransactionClient
  | {
      rawActivityData: {
        findMany: (...args: any[]) => Promise<any>;
      };
    };

export type RetainedLifetimeTxClient = RetainedLifetimeSponsorshipsClient;

/**
 * Validates and extracts an explicit, finite, safe, nonnegative integer
 * lifetimeSponsorships value from rawRowData, preserving legitimate 0.
 */
export function parseRetainedLifetimeSponsorship(rawRowData: unknown): number | null {
  if (
    rawRowData === null ||
    rawRowData === undefined ||
    typeof rawRowData !== "object" ||
    Array.isArray(rawRowData)
  ) {
    return null;
  }

  const record = rawRowData as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(record, "lifetimeSponsorships")) {
    return null;
  }

  const val = record.lifetimeSponsorships;
  if (typeof val === "number" && Number.isSafeInteger(val) && val >= 0) {
    return Object.is(val, -0) ? 0 : val;
  }

  return null;
}

/**
 * Reads retained lifetime sponsorships for a member in a chapter for prior months
 * strictly preceding `reportMonth`.
 */
export async function readRetainedLifetimeSponsorships(
  tx: RetainedLifetimeSponsorshipsClient,
  input: RetainedLifetimeSponsorshipsInput,
): Promise<RetainedLifetimeSponsorships> {
  const rows = await tx.rawActivityData.findMany({
    where: {
      chapterId: input.chapterId,
      memberId: input.memberId,
      reportType: ReportType.MONTHLY,
      reportMonth: {
        lt: input.reportMonth,
      },
    },
    orderBy: {
      reportMonth: "desc",
    },
    select: {
      rawRowData: true,
    },
  });

  for (const row of rows) {
    const lifetime = parseRetainedLifetimeSponsorship(row?.rawRowData);
    if (lifetime !== null) {
      return { lifetimeSponsorships: lifetime };
    }
  }

  return {};
}
