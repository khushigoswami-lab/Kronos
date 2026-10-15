/**
 * HTML Parser for BNI Connect Reports
 *
 * Parses PALMS Report, Slips Audit, and Sponsor Reports from HTML
 * scraped from BNI Connect "View on screen" mode.
 * This handles the iframe content from the report viewer.
 */

import { load } from "cheerio";
import { format, parse } from "date-fns";

import type {
  PalmsReportData,
  PalmsReportRow,
  SponsorReportData,
  SponsorReportRow,
  SponsorAggregated,
  VisitorReportData,
  VisitorReportRow,
} from "@/types/import";

export interface HtmlParseResult {
  success: boolean;
  data?: PalmsReportData;
  error?: string;
  warnings: string[];
}

export interface SponsorHtmlParseResult {
  success: boolean;
  data?: SponsorReportData;
  error?: string;
  warnings: string[];
}

export interface VisitorHtmlParseResult {
  success: boolean;
  data?: VisitorReportData;
  error?: string;
  warnings: string[];
}

/**

 * Parse HTML content from scraped PALMS report
 */
export function parseHtmlPalmsReport(htmlContent: string): HtmlParseResult {
  const warnings: string[] = [];

  try {
    // Extract all table rows
    const rows = extractTableRows(htmlContent);

    if (rows.length === 0) {
      return {
        success: false,
        error: "No table rows found in HTML content",
        warnings,
      };
    }

    // Find the header row (contains column names like "First Name", "Last Name", "P", "A", etc.)
    const { headerRow, headerIndex } = findHeaderRow(rows);

    if (headerIndex === -1) {
      return {
        success: false,
        error: "Could not find header row in PALMS report",
        warnings,
      };
    }

    // Build column index map from headers
    const columnMap = buildColumnMap(headerRow);

    // Extract metadata from the HTML (chapter name, date range)
    const metadata = extractMetadata(htmlContent);

    // Parse member data rows
    const members: PalmsReportRow[] = [];
    for (let i = headerIndex + 1; i < rows.length; i++) {
      const row = rows[i];
      const member = parseDataRow(row, columnMap, headerRow);
      if (member) {
        members.push(member);
      }
    }

    if (members.length === 0) {
      warnings.push("No member data found in PALMS report");
    }

    const data: PalmsReportData = {
      type: "PALMS",
      metadata: {
        chapterName: metadata.chapterName || "",
        dateFrom: metadata.dateFrom || "",
        dateTo: metadata.dateTo || "",
        headerRow: headerIndex,
        status: metadata.status,
      },
      members,
      totalRows: members.length,
    };

    return { success: true, data, warnings };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Unknown error";
    return {
      success: false,
      error: `Failed to parse HTML PALMS report: ${errorMsg}`,
      warnings,
    };
  }
}

/**
 * Extract all table rows from HTML content
 */
function extractTableRows(html: string): string[][] {
  const rows: string[][] = [];

  // Match all <tr> elements
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch;

  while ((trMatch = trRegex.exec(html)) !== null) {
    const rowHtml = trMatch[1];
    const cells: string[] = [];

    // Match all <td> and <th> elements with their attributes
    const cellRegex = /<(?:td|th)([^>]*)>([\s\S]*?)<\/(?:td|th)>/gi;
    let cellMatch;

    while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
      const attrs = cellMatch[1];
      const content = cellMatch[2];

      // Extract colspan value if present
      const colspanMatch = attrs.match(/colspan\s*=\s*["']?(\d+)["']?/i);
      const colspan = colspanMatch ? parseInt(colspanMatch[1], 10) : 1;

      // Clean cell content: remove HTML tags, decode entities, trim
      let cellText = content
        .replace(/<[^>]+>/g, "") // Remove nested HTML tags
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code)))
        .trim();

      // Add the cell (and duplicate for colspan > 1 for first cell only to maintain column alignment)
      cells.push(cellText);

      // For colspan > 1, add empty cells to maintain column alignment
      // (except for the name column where we want to keep the name in first slot)
      for (let i = 1; i < colspan; i++) {
        cells.push("");
      }
    }

    if (cells.length > 0) {
      rows.push(cells);
    }
  }

  return rows;
}

/**
 * Find the header row by looking for known column names
 */
function findHeaderRow(rows: string[][]): { headerRow: string[]; headerIndex: number } {
  const headerPatterns = [
    /member\s*name/i,
    /first\s*name/i,
    /last\s*name/i,
    /\bpalms\b/i, // Slips Audit uses single PALMS column
    /\bp\b/i, // Present (PALMS monthly report)
    /\ba\b/i, // Absent (PALMS monthly report)
    /\brgi\b/i, // Referrals Given Inside
  ];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowText = row.join(" ").toLowerCase();

    // Check if this row contains header-like text
    const matchCount = headerPatterns.filter((pattern) =>
      pattern.test(rowText)
    ).length;

    // If at least 3 patterns match, this is likely the header row
    if (matchCount >= 3) {
      return { headerRow: row, headerIndex: i };
    }
  }

  // Fallback: assume first row with enough cells is the header
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length >= 10) {
      return { headerRow: rows[i], headerIndex: i };
    }
  }

  return { headerRow: [], headerIndex: -1 };
}

/**
 * Build column index map from header row
 */
function buildColumnMap(headers: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  const headerLower = headers.map((h) => h.toLowerCase().trim());

  const mappings: Record<string, string[]> = {
    memberName: ["member name", "membername"],
    firstName: ["first name", "firstname", "first", "sort first"],
    lastName: ["last name", "lastname", "last", "sort last"],
    // Slips Audit has a single "PALMS" column with P/A/L/M/S attendance status
    palmsStatus: ["palms"],
    // PALMS monthly report has separate columns for each attendance type (numeric)
    present: ["p", "present", "pres"],
    absent: ["a", "absent", "abs"],
    late: ["l", "late"],
    medical: ["m", "medical", "med"],
    substitute: ["s", "substitute", "sub"],
    referralsGivenInside: ["rgi", "referrals given inside", "ref given inside"],
    referralsGivenOutside: ["rgo", "referrals given outside", "ref given outside"],
    referralsReceivedInside: ["rri", "referrals received inside", "ref rec inside"],
    referralsReceivedOutside: ["rro", "referrals received outside", "ref rec outside"],
    visitors: ["v", "visitors", "vis"],
    oneToOnes: ["1-2-1", "one-to-one", "one to one", "121", "1to1"],
    tyfcb: ["tyfcb", "thank you for closed business", "ty"],
    ceu: ["ceu", "ceus"],
    testimonials: ["t", "testimonials", "test"],
  };

  for (const [key, aliases] of Object.entries(mappings)) {
    const index = headerLower.findIndex((h) =>
      aliases.some((alias) => {
        if (alias.length <= 1) return h === alias; // Single-char aliases: exact match only
        return h === alias || h.includes(alias);
      })
    );
    if (index !== -1) {
      map[key] = index;
    }
  }

  return map;
}

// Rows to exclude from member data (non-member aggregates)
// "visitor" (singular) is used in Slips Audit, "visitors" in PALMS
const EXCLUDED_ROW_NAMES = ["visitor", "visitors", "bni", "total", "sort first", "sort last"];

/**
 * Parse a data row into a PalmsReportRow
 */
function parseDataRow(
  row: string[],
  columnMap: Record<string, number>,
  headerRow: string[]
): PalmsReportRow | null {
  let firstName = "";
  let lastName = "";
  let fullName = "";

  // Check if we have a combined memberName column or separate first/last name
  if (columnMap.memberName !== undefined) {
    fullName = getString(row, columnMap.memberName);
    // Split full name into first and last (assume format: "FirstName LastName")
    const nameParts = fullName.split(/\s+/);
    if (nameParts.length >= 2) {
      firstName = nameParts[0];
      lastName = nameParts.slice(1).join(" ");
    } else {
      firstName = fullName;
      lastName = "";
    }
  } else {
    firstName = getString(row, columnMap.firstName);
    lastName = getString(row, columnMap.lastName);
    fullName = `${firstName} ${lastName}`.trim();
  }

  // Skip rows without names (likely totals or empty rows)
  if (!fullName) {
    return null;
  }

  // Skip excluded rows (Visitors, BNI, Total, etc.)
  const nameLower = fullName.toLowerCase().trim();
  if (EXCLUDED_ROW_NAMES.includes(nameLower)) {
    return null;
  }

  // Handle attendance - either from separate P/A/L/M/S columns (PALMS report)
  // or from single PALMS status column (Slips Audit)
  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let medicalCount = 0;
  let substituteCount = 0;

  if (columnMap.palmsStatus !== undefined) {
    // Slips Audit format: single PALMS column with letter code
    const palmsStatus = getString(row, columnMap.palmsStatus).toUpperCase();
    switch (palmsStatus) {
      case "P": presentCount = 1; break;
      case "A": absentCount = 1; break;
      case "L": lateCount = 1; break;
      case "M": medicalCount = 1; break;
      case "S": substituteCount = 1; break;
    }
  } else {
    // PALMS monthly report: separate numeric columns
    presentCount = getNumber(row, columnMap.present);
    absentCount = getNumber(row, columnMap.absent);
    lateCount = getNumber(row, columnMap.late);
    medicalCount = getNumber(row, columnMap.medical);
    substituteCount = getNumber(row, columnMap.substitute);
  }

  return {
    firstName,
    lastName,
    fullName,
    presentCount,
    absentCount,
    lateCount,
    medicalCount,
    substituteCount,
    referralsGivenInside: getNumber(row, columnMap.referralsGivenInside),
    referralsGivenOutside: getNumber(row, columnMap.referralsGivenOutside),
    referralsReceivedInside: getNumber(row, columnMap.referralsReceivedInside),
    referralsReceivedOutside: getNumber(row, columnMap.referralsReceivedOutside),
    visitors: getNumber(row, columnMap.visitors),
    oneToOnes: getNumber(row, columnMap.oneToOnes),
    tyfcbValue: getCurrency(row, columnMap.tyfcb),
    ceus: getNumber(row, columnMap.ceu),
    rawRow: rowToObject(headerRow, row),
  };
}

function isPlausibleExtractedChapterName(value: string): boolean {
  const cleaned = value.replace(/^[:\-–—\s]+/, "").trim();
  if (cleaned.length < 2) return false;
  if (/^[:\-–—|/\\.,;]+$/.test(cleaned)) return false;
  if (/^chapter:?$/i.test(cleaned)) return false;
  if (/^(from|to|parameters|country|region|running user|run at):?$/i.test(cleaned)) {
    return false;
  }
  if (/summary|sponsor report|palms report|audit report/i.test(cleaned)) {
    return false;
  }
  return true;
}

/** HTML comment the worker stamps after UI chapter verification. */
const VERIFIED_CHAPTER_RE =
  /<!--\s*BNI_CONNECT_ACTIVE_CHAPTER\s*=\s*([^-\s][^>]*?)\s*-->/i;

/**
 * Extract chapter name from scraped BNI report HTML/SpreadsheetML.
 * Prefers "Chapter:" parameter table cells; rejects title crumbs and punctuation.
 * Handles sparse BNI layouts where empty filler cells sit between the label and value.
 * Falls back to worker-stamped verified chapter when the report body omits it.
 */
export function extractChapterNameFromHtml(html: string): string {
  const candidates: string[] = [];
  const verifiedStamp = html.match(VERIFIED_CHAPTER_RE)?.[1]?.trim() || "";

  // SpreadsheetML: <Data>Chapter:</Data> … </Cell><Cell…><Data>Poseidon</Data>
  const spreadsheetPairs = html.matchAll(
    /<Data[^>]*>\s*Chapter:?\s*<\/Data>[\s\S]{0,600}?<Data[^>]*>\s*([^<]+?)\s*<\/Data>/gi
  );
  for (const match of spreadsheetPairs) {
    const value = (match[1] || "").trim();
    if (value) candidates.push(value);
  }

  // Adjacent HTML/XML cells: <td>Chapter:</td><td>Name</td>
  const tablePairs = html.matchAll(
    /<(?:td|th|Data)[^>]*>\s*Chapter:?\s*<\/(?:td|th|Data)>\s*<(?:td|th|Data)[^>]*>\s*(?:<[^>]+>\s*)*([^<]+)/gi
  );
  for (const match of tablePairs) {
    const value = (match[1] || "").trim();
    if (value) candidates.push(value);
  }

  // Sparse HTML tables: Chapter: label then N empty <td>s then the chapter name
  try {
    const $ = load(html);
    $("tr").each((_, row) => {
      const cells = $(row)
        .find("td, th")
        .toArray()
        .map((el) =>
          $(el)
            .text()
            .replace(/\u200b/g, "")
            .trim()
        );
      for (let i = 0; i < cells.length; i++) {
        const label = cells[i] ?? "";
        if (!/^chapter:?$/i.test(label) && label.toLowerCase() !== "chapter:") {
          continue;
        }
        for (let j = i + 1; j < cells.length; j++) {
          const value = cells[j] ?? "";
          if (isPlausibleExtractedChapterName(value)) {
            candidates.push(value);
            return false;
          }
        }
      }
    });
  } catch {
    // Cheerio parse failures fall through to regex candidates
  }

  // Plain text "Chapter: Name" (not "Chapter ► Report Title")
  const plain = html.match(/Chapter:\s*([^\n<►]+)/i);
  if (plain?.[1]) {
    candidates.push(plain[1].trim());
  }

  for (const candidate of candidates) {
    const cleaned = candidate.replace(/^[:\-–—\s]+/, "").trim();
    if (isPlausibleExtractedChapterName(cleaned)) {
      return cleaned;
    }
  }

  // Report body had no chapter label — trust UI-verified stamp from the worker
  if (isPlausibleExtractedChapterName(verifiedStamp)) {
    return verifiedStamp;
  }

  return "";
}

/**
 * Extract metadata from HTML content
 */
function extractMetadata(html: string): {
  chapterName?: string;
  dateFrom?: string;
  dateTo?: string;
  meetingDate?: string;
  status?: string;
  reportType?: string;
} {
  const metadata: {
    chapterName?: string;
    dateFrom?: string;
    dateTo?: string;
    meetingDate?: string;
    status?: string;
    reportType?: string;
  } = {};

  // Check for Slips Audit report type (from HTML comments)
  if (html.includes("SLIPS AUDIT REPORT")) {
    metadata.reportType = "SLIPS_AUDIT";

    // Extract meeting date from comment: <!-- Meeting Date: 2026-01-06 -->
    const meetingDateMatch = html.match(/Meeting Date:\s*(\d{4}-\d{2}-\d{2})/);
    if (meetingDateMatch) {
      metadata.meetingDate = meetingDateMatch[1];
      // For single meeting, dateFrom and dateTo are the same
      metadata.dateFrom = meetingDateMatch[1];
      metadata.dateTo = meetingDateMatch[1];
    }

    // Extract status from comment: <!-- Status: Draft -->
    const statusMatch = html.match(/Status:\s*(Draft|Complete)/i);
    if (statusMatch) {
      metadata.status = statusMatch[1];
    }
  } else {
    metadata.reportType = "PALMS";
  }

  metadata.chapterName = extractChapterNameFromHtml(html);

  // Try to extract date range (PALMS monthly report)
  const dateRangeMatch = html.match(/(\d{1,2}\/\d{1,2}\/\d{4})\s*(?:to|-)\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
  if (dateRangeMatch) {
    metadata.dateFrom = dateRangeMatch[1];
    metadata.dateTo = dateRangeMatch[2];
  }

  return metadata;
}

/**
 * Get string value from row by column index
 */
function getString(row: string[], index: number | undefined): string {
  if (index === undefined || index < 0 || index >= row.length) {
    return "";
  }
  return row[index]?.trim() || "";
}

/**
 * Get number value from row by column index
 */
function getNumber(row: string[], index: number | undefined): number {
  const str = getString(row, index);
  if (!str) return 0;
  const num = parseFloat(str.replace(/[^0-9.-]/g, ""));
  return isNaN(num) ? 0 : num;
}

/**
 * Get currency value from row by column index
 */
function getCurrency(row: string[], index: number | undefined): number {
  const str = getString(row, index);
  if (!str) return 0;
  // Remove currency symbols and commas
  const cleaned = str.replace(/[^0-9.-]/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

/**
 * Convert row array to object with header keys
 */
function rowToObject(headers: string[], row: string[]): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (let i = 0; i < headers.length; i++) {
    const key = headers[i] || `col_${i}`;
    obj[key] = row[i];
  }
  return obj;
}

/**
 * Check if a buffer contains HTML content
 */
export function isHtmlContent(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer.slice(0, 200));
  const header = new TextDecoder().decode(bytes).toLowerCase();
  return (
    header.includes("<html") ||
    header.includes("<!doctype html") ||
    header.includes("<table") ||
    header.includes("<tr") ||
    header.includes("<td")
  );
}

/**
 * Parse HTML content from scraped Sponsor Report
 * The sponsor report has a hierarchical structure:
 * - Sponsor row (with __TOC_X id): Contains sponsor name and total count
 * - Sponsored member rows: Contains sponsored person's details
 */
export function parseHtmlSponsorReport(htmlContent: string): SponsorHtmlParseResult {
  const warnings: string[] = [];

  try {
    // Check if this is a Sponsor Report
    if (!htmlContent.includes("SPONSOR REPORT") && !htmlContent.includes("Sponsor Name")) {
      return {
        success: false,
        error: "Content does not appear to be a Sponsor Report",
        warnings,
      };
    }

    // Extract metadata
    const metadata = extractSponsorMetadata(htmlContent);

    // Parse the sponsor data from the bookmark table
    // Find the data table (id="__bookmark_1")
    const bookmarkTableMatch = htmlContent.match(/<table[^>]*id="__bookmark_1"[^>]*>([\s\S]*?)<\/table>/i);

    if (!bookmarkTableMatch) {
      // Try to find any table with sponsor data
      const anyTableMatch = htmlContent.match(/<table[^>]*>([\s\S]*?)<\/table>/gi);
      if (!anyTableMatch || anyTableMatch.length === 0) {
        return {
          success: false,
          error: "Could not find sponsor data table",
          warnings,
        };
      }
      // Use the largest table (likely the data table)
      const largestTable = anyTableMatch.reduce((a, b) => a.length > b.length ? a : b);
      return parseSponsorTable(largestTable, metadata, warnings);
    }

    return parseSponsorTable(bookmarkTableMatch[0], metadata, warnings);
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Unknown error";
    return {
      success: false,
      error: `Failed to parse Sponsor Report: ${errorMsg}`,
      warnings,
    };
  }
}

/**
 * Extract metadata from Sponsor Report HTML
 */
function extractSponsorMetadata(html: string): {
  chapterName: string;
  dateFrom: string;
  dateTo: string;
} {
  const metadata = {
    chapterName: "",
    dateFrom: "",
    dateTo: "",
  };

  metadata.chapterName = extractChapterNameFromHtml(html);

  // Extract date range (From/To)
  const fromMatch = html.match(/From[:\s]*<\/\w+>\s*<\w+[^>]*>\s*<div>(\d{1,2}\/\d{1,2}\/\d{2,4})<\/div>/i);
  if (fromMatch) {
    metadata.dateFrom = fromMatch[1];
  } else {
    const altFromMatch = html.match(/From:\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
    if (altFromMatch) {
      metadata.dateFrom = altFromMatch[1];
    }
  }

  const toMatch = html.match(/To[:\s]*<\/\w+>\s*<\w+[^>]*>\s*<div>(\d{1,2}\/\d{1,2}\/\d{2,4})<\/div>/i);
  if (toMatch) {
    metadata.dateTo = toMatch[1];
  } else {
    const altToMatch = html.match(/To:\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
    if (altToMatch) {
      metadata.dateTo = altToMatch[1];
    }
  }

  return metadata;
}

/**
 * Parse the sponsor data table
 */
function parseSponsorTable(
  tableHtml: string,
  metadata: { chapterName: string; dateFrom: string; dateTo: string },
  warnings: string[]
): SponsorHtmlParseResult {
  const records: SponsorReportRow[] = [];
  const aggregatedMap = new Map<string, number>();
  const ambiguousSponsors = new Set<string>();

  // Extract all rows
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch;
  const allRows: Array<{ html: string; cells: string[]; isSponsorRow: boolean }> = [];

  while ((rowMatch = rowRegex.exec(tableHtml)) !== null) {
    const rowHtml = rowMatch[0];
    const rowContent = rowMatch[1];

    // Check if this is a sponsor row (has __TOC_ id)
    const isSponsorRow = /__TOC_\d+/.test(rowHtml);

    // Extract cells
    const cells: string[] = [];
    const cellRegex = /<(?:td|th)([^>]*)>([\s\S]*?)<\/(?:td|th)>/gi;
    let cellMatch;

    while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
      const attrs = cellMatch[1];
      const content = cellMatch[2];

      // Extract colspan
      const colspanMatch = attrs.match(/colspan\s*=\s*["']?(\d+)["']?/i);
      const colspan = colspanMatch ? parseInt(colspanMatch[1], 10) : 1;

      // Clean cell content
      let cellText = content
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/visibility:\s*hidden/gi, "")
        .trim();

      cells.push(cellText);

      // Add empty cells for colspan
      for (let i = 1; i < colspan; i++) {
        cells.push("");
      }
    }

    if (cells.length > 0) {
      allRows.push({ html: rowHtml, cells, isSponsorRow });
    }
  }

  // Skip header rows (first 2 rows typically)
  let currentSponsorName = "";
  let currentTotalSponsored = 0;
  let headerSkipped = 0;

  for (let i = 0; i < allRows.length; i++) {
    const row = allRows[i];

    // Skip header rows (containing "Sponsor Name", "Sort First", etc.)
    if (row.cells.some(c => /sponsor\s*name|sort\s*first|sort\s*last|total\s*members/i.test(c))) {
      headerSkipped++;
      continue;
    }

    if (row.isSponsorRow) {
      // This is a sponsor row
      // First cell(s) contain sponsor name, third cell contains total count
      currentSponsorName = row.cells[0]?.trim() || "";
      // If first cell is empty, try combining with second
      if (!currentSponsorName && row.cells[1]) {
        currentSponsorName = row.cells[1].trim();
      }

      // Read the displayed total after the name's colspan. Never coerce an
      // absent, negative or fractional value to a plausible zero.
      const displayedTotal = row.cells.slice(1).find((cell) => cell.trim() !== "") ?? "";
      currentTotalSponsored = Number(displayedTotal);
      if (!/^\d+$/.test(displayedTotal) || !Number.isSafeInteger(currentTotalSponsored)) {
        return { success: false, error: "Invalid displayed sponsor total", warnings };
      }

      if (currentSponsorName) {
        const previous = aggregatedMap.get(currentSponsorName);
        if (previous !== undefined && previous !== currentTotalSponsored) {
          ambiguousSponsors.add(currentSponsorName);
        }
        aggregatedMap.set(currentSponsorName, currentTotalSponsored);
      }
    } else if (currentSponsorName) {
      // This is a sponsored member row
      // Look for the sponsored member details
      const sponsoredName = findNonEmptyCell(row.cells, 3, 5);
      const sponsoredRegion = findNonEmptyCell(row.cells, 5, 7);
      const sponsoredChapter = findNonEmptyCell(row.cells, 6, 8);
      const applicationDate = findDateCell(row.cells);

      if (sponsoredName) {
        records.push({
          sponsorName: currentSponsorName,
          sponsoredName,
          sponsoredRegion: sponsoredRegion || "",
          sponsoredChapter: sponsoredChapter || "",
          applicationDate: applicationDate || "",
          rawRow: Object.fromEntries(row.cells.map((c, i) => [`col_${i}`, c])),
        });
      }
    }
  }

  for (const name of ambiguousSponsors) {
    aggregatedMap.delete(name);
    warnings.push(`Ambiguous sponsor total: ${name}`);
  }

  // Convert aggregated map to array
  const aggregated: SponsorAggregated[] = Array.from(aggregatedMap.entries()).map(
    ([sponsorName, totalSponsored]) => ({
      sponsorName,
      totalSponsored,
      sponsorshipsInPeriod: totalSponsored, // Alias for processor compatibility
    })
  );

  if (records.length === 0) {
    warnings.push("No sponsor records found in the report");
  }

  // An empty extraction is not authoritative evidence that sponsorships are zero.
  // Keep the prior imported facts until a supported report can be verified.
  if (aggregated.length === 0) {
    return { success: false, error: "No recognized sponsor groups in the report", warnings };
  }

  const data: SponsorReportData = {
    type: "SPONSOR",
    metadata: {
      chapterName: metadata.chapterName,
      dateFrom: metadata.dateFrom,
      dateTo: metadata.dateTo,
      headerRow: headerSkipped,
    },
    records,
    aggregatedByMember: aggregated,
    totalRows: records.length,
  };

  return { success: true, data, warnings };
}

/**
 * Find first non-empty cell in a range
 */
function findNonEmptyCell(cells: string[], startIdx: number, endIdx: number): string | null {
  for (let i = startIdx; i <= endIdx && i < cells.length; i++) {
    const cell = cells[i]?.trim();
    if (cell && cell.length > 0) {
      return cell;
    }
  }
  return null;
}

/**
 * Find a cell that looks like a date (DD/MM/YY)
 */
function findDateCell(cells: string[]): string | null {
  for (const cell of cells) {
    const trimmed = cell?.trim();
    if (trimmed && /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(trimmed)) {
      return trimmed;
    }
  }
  return null;
}

/**
 * Parse HTML content from scraped Visitor report
 */
export function parseHtmlVisitorReport(htmlContent: string): VisitorHtmlParseResult {
  try {
    const $ = load(htmlContent);
    const warnings: string[] = [];

    // Parse the parameter table (metadata)
    let chapterName = "Unknown";
    let dateFrom = "";
    let dateTo = "";

    const paramTable = $("table").first();
    if (paramTable.length > 0) {
      const text = paramTable.text();
      const chapterMatch = text.match(/Chapter:\s*([A-Za-z0-9\s&+-]+)/i);
      if (chapterMatch) chapterName = chapterMatch[1].trim();

      const dateMatch = text.match(/Date:\s*([0-9/]+)\s*to\s*([0-9/]+)/i);
      if (dateMatch) {
        dateFrom = dateMatch[1].trim();
        dateTo = dateMatch[2].trim();
      }
    }

    // Parse the data table
    const dataTable = $("table.ReportList").first();
    if (dataTable.length === 0) {
      return {
        success: false,
        error: "Could not find Visitor Report data table (table.ReportList)",
        warnings: [],
      };
    }

    const visitors: VisitorReportRow[] = [];
    let headerRowFound = false;
    let headerRowIdx = 0;

    // We need to map columns since the exact column names might vary
    let visitDateIdx = -1;
    let visitorNameIdx = -1;
    let professionIdx = -1;
    let invitedByIdx = -1;
    let emailIdx = -1;
    let phoneIdx = -1;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    dataTable.find("tr").each((idx: number, row: any) => {
      const $row = $(row);
      const rowClass = $row.attr("class") || "";

      // Look for the header row
      if (rowClass.includes("Heading3")) {
        headerRowFound = true;
        headerRowIdx = idx;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        $row.find("td, th").each((cIdx: number, cell: any) => {
          const text = $(cell).text().trim().toLowerCase();
          if (text.includes("visit date")) visitDateIdx = cIdx;
          else if (text.includes("visitor name") || text === "name") visitorNameIdx = cIdx;
          else if (text.includes("profession")) professionIdx = cIdx;
          else if (text.includes("invited by")) invitedByIdx = cIdx;
          else if (text.includes("email")) emailIdx = cIdx;
          else if (text.includes("phone")) phoneIdx = cIdx;
        });
        return;
      }

      if (!headerRowFound) return;
      if (rowClass.includes("Heading3")) return;

      const cells = $row.find("td");
      if (cells.length < 3) return; // Skip empty/sub-header rows

      // Ensure we have the minimum required columns found
      if (visitDateIdx === -1) visitDateIdx = 0;
      if (visitorNameIdx === -1) visitorNameIdx = 1;

      const visitDate = $(cells[visitDateIdx]).text().trim();
      const visitorNameRaw = $(cells[visitorNameIdx]).text().trim();
      let profession = professionIdx >= 0 ? $(cells[professionIdx]).text().trim() : undefined;
      const invitedBy = invitedByIdx >= 0 ? $(cells[invitedByIdx]).text().trim() : undefined;
      
      const email = emailIdx >= 0 ? $(cells[emailIdx]).text().trim() : "";
      const phone = phoneIdx >= 0 ? $(cells[phoneIdx]).text().trim() : "";
      const contactInfo = [email, phone].filter(Boolean).join(" | ") || undefined;

      // Clean up the BNI Connect concatenated string format:
      // "Ms Nidhi Shukla - Category- Doctor/Physician - from Ananta Hospital"
      let visitorName = visitorNameRaw;
      const parseRegex = /^(.*?)(?:\s*-\s*Category-\s*(.*?))?(?:\s*-\s*from\s*(.*))?$/i;
      const match = visitorNameRaw.match(parseRegex);
      
      if (match) {
        if (match[1]) visitorName = match[1].trim().replace(/-$/, '').trim();
        const extractedProfession = match[2] ? match[2].trim().replace(/-$/, '').trim() : undefined;
        const extractedCompany = match[3] ? match[3].trim().replace(/-$/, '').trim() : undefined;

        // If the BNI table didn't have a dedicated profession column, use the extracted info
        if (!profession && (extractedProfession || extractedCompany)) {
          profession = [extractedProfession, extractedCompany].filter(Boolean).join(" at ");
        }
      }

      if (visitDate && visitorName) {
        visitors.push({
          visitDate,
          visitorName,
          profession,
          invitedBy,
          contactInfo,
          rawRow: {},
        });
      }
    });

    return {
      success: true,
      data: {
        type: "VISITOR",
        metadata: {
          chapterName,
          dateFrom,
          dateTo,
          headerRow: headerRowIdx,
        },
        records: visitors,
        totalRows: visitors.length,
      },
      warnings,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error parsing Visitor HTML",
      warnings: [],
    };
  }
}
