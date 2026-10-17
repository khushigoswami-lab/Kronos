import { parseHtmlSponsorReport, type SponsorHtmlParseResult } from "./html-parser";
import { sponsorDateLabel } from "./sponsor-calendar";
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


/** Exact groups in the canonical parse that can authorize downward correction. */
export function completeLifetimeSponsorGroups(parsed: SponsorHtmlParseResult, reportMonth: string, now = new Date()): Map<string, number> {
  const authority = parsed.authority;
  const today = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
  if (!parsed.success || !parsed.data || !authority ||
      reportMonth !== `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}` ||
      authority.dateFrom !== "01/01/2000" || sponsorDateLabel(authority.dateTo) !== today) return new Map();
  return new Map(authority.groups.filter(group => group.complete && parsed.data!.aggregatedByMember.some(
    aggregate => aggregate.sponsorName === group.sponsorName && aggregate.totalSponsored === group.total,
  )).map(group => [group.sponsorName, group.total]));
}

/** Compatibility boolean; import code consumes exact canonical groups, never this flag. */
export function isCompleteLifetimeSponsorHtml(html: string, reportMonth: string, now = new Date()): boolean {
  const parsed = parseHtmlSponsorReport(html);
  const complete = completeLifetimeSponsorGroups(parsed, reportMonth, now);
  return Boolean(parsed.data?.aggregatedByMember.length && complete.size === parsed.data.aggregatedByMember.length && !parsed.warnings.some(warning => warning.startsWith("Ambiguous")));
}
