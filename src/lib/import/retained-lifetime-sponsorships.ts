import { load } from "cheerio";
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


/** Conservative evidence for correcting a previously higher lifetime total.
 * Auth/chapter verification remains the submit route's responsibility.
 * Missing detail rows, dates or duplicate groups cannot establish completeness.
 */
export function isCompleteLifetimeSponsorHtml(html: string, reportMonth: string, now = new Date()): boolean {
  const $ = load(html);
  const date = (value: string) => {
    const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/);
    return match ? `${match[1]}/${match[2]}/${match[3].length === 2 ? "20" + match[3] : match[3]}` : "";
  };
  const today = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
  if (reportMonth !== `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`) return false;
  const params = $("table[id='parameter_table']");
  let from = "", to = "";
  params.find("td").each((_, cell) => {
    const label = $(cell).text().trim();
    if (/^From:$/i.test(label)) from = date($(cell).next("td").text());
    if (/^To:$/i.test(label)) to = date($(cell).next("td").text());
  });
  if (from !== "01/01/2000" || to !== today) return false;
  const table = $("table[id='__bookmark_1']");
  const labels = table.find("tr").first().children("td,th").toArray().map((cell) => $(cell).text().trim());
  if (!labels.includes("Sponsor Name") || !labels.includes("Total Members Sponsored")) return false;
  const names = new Set<string>();
  let total: number | null = null, rows = 0, valid = true;
  table.find("tr").each((_, row) => {
    const cells = $(row).children("td,th");
    if (/^__TOC_\d+$/.test($(row).attr("id") || "")) {
      if (total !== null && total !== rows) valid = false;
      const name = cells.eq(0).text().trim();
      const value = cells.eq(1).text().trim();
      if (!name || names.has(name) || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) valid = false;
      names.add(name); total = Number(value); rows = 0;
    } else if (total !== null && cells.toArray().some((cell) => $(cell).text().trim())) {
      rows++;
      if (!cells.toArray().some((cell) => Boolean(date($(cell).text())))) valid = false;
    }
  });
  return valid && names.size > 0 && total === rows;
}
