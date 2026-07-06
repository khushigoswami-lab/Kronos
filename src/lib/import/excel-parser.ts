/**
 * Excel Parser for BNI Connect Reports
 *
 * Parses PALMS Report, Slips Audit Report, and Sponsor Report
 * from XLS/XLSX files exported from BNI Connect.
 */

import * as XLSX from "xlsx";
import type {
  ParsedReportData,
  PalmsReportData,
  PalmsReportRow,
  SlipsAuditData,
  SlipsAuditRow,
  SlipsAuditAggregated,
  SponsorReportData,
  SponsorReportRow,
  SponsorAggregated,
  BniReportType,
} from "@/types/import";
import {
  detectReportType,
  PALMS_COLUMNS,
  SLIPS_COLUMNS,
  SPONSOR_COLUMNS,
  parseDateToMonth,
} from "./report-types";

export type FileFormat = "xls" | "xlsx" | "xml-spreadsheet" | "html" | "csv" | "unknown";

/**
 * Detect actual file format from magic bytes (first bytes of file)
 * This handles BNI Connect exports that use .xls extension but contain XML/SpreadsheetML
 */
export function detectFileFormat(buffer: ArrayBuffer): FileFormat {
  const bytes = new Uint8Array(buffer.slice(0, 100));
  const header = new TextDecoder().decode(bytes).toLowerCase();

  // Check for XML/SpreadsheetML (BNI Connect exports)
  if (header.startsWith("<?xml")) {
    return "xml-spreadsheet";
  }

  // Check for HTML
  if (
    header.includes("<html") ||
    header.includes("<!doctype html") ||
    header.includes("<table")
  ) {
    return "html";
  }

  // Check for XLSX (ZIP signature: PK)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return "xlsx";
  }

  // Check for XLS (OLE2/BIFF signature: D0 CF 11 E0)
  if (
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    return "xls";
  }

  return "unknown";
}

export interface ParseOptions {
  sheetName?: string;
  forceType?: BniReportType;
  dateFilter?: {
    from: string; // YYYY-MM format
    to: string;
  };
}

export interface ParseResult {
  success: boolean;
  data?: ParsedReportData;
  error?: string;
  warnings: string[];
}

/**
 * Parse an Excel file buffer and return structured data
 */
export function parseExcelBuffer(
  buffer: ArrayBuffer,
  options: ParseOptions = {}
): ParseResult {
  const warnings: string[] = [];
  const format = detectFileFormat(buffer);

  // Log detected format for debugging (useful for BNI Connect exports)
  if (format === "xml-spreadsheet") {
    warnings.push(
      "Detected XML SpreadsheetML format (common with BNI Connect exports)"
    );
  }

  try {
    // Parse with options appropriate for various formats
    // codepage 65001 = UTF-8, helps with XML-based files
    const workbook = XLSX.read(buffer, {
      type: "array",
      codepage: 65001,
      cellDates: true,
    });

    // Get the target sheet
    const sheetName = options.sheetName || workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];

    if (!sheet) {
      return {
        success: false,
        error: `Sheet "${sheetName}" not found. Available: ${workbook.SheetNames.join(", ")}`,
        warnings,
      };
    }

    // Convert sheet to 2D array
    const sheetData = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });

    // Detect report type
    const detection = detectReportType(sheetData);
    const reportType = options.forceType || detection.type;

    if (!reportType) {
      return {
        success: false,
        error: "Could not detect report type. Please ensure this is a valid BNI Connect export.",
        warnings,
      };
    }

    if (detection.confidence === "medium") {
      warnings.push("Report type detected with medium confidence. Please verify the data.");
    }

    // Parse based on detected type
    switch (reportType) {
      case "PALMS":
        return parsePalmsReport(sheetData, detection, warnings);
      case "SLIPS_AUDIT":
        return parseSlipsAuditReport(sheetData, detection, options.dateFilter, warnings);
      case "SPONSOR":
        return parseSponsorReport(sheetData, detection, options.dateFilter, warnings);
      default:
        return {
          success: false,
          error: `Unknown report type: ${reportType}`,
          warnings,
        };
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Unknown error";

    // Provide helpful error messages based on detected format
    let userMessage = `Failed to parse Excel file: ${errorMsg}`;
    if (format === "xml-spreadsheet") {
      userMessage = `Unable to parse XML-based Excel file. The file may be corrupted or in an unsupported XML format. Error: ${errorMsg}`;
    } else if (format === "html") {
      userMessage = `File appears to be HTML saved as Excel. This format may not be fully supported. Error: ${errorMsg}`;
    } else if (format === "unknown") {
      userMessage = `Unrecognized file format. Please ensure this is a valid Excel file exported from BNI Connect. Error: ${errorMsg}`;
    }

    return {
      success: false,
      error: userMessage,
      warnings,
    };
  }
}

/**
 * Parse PALMS Report
 */
function parsePalmsReport(
  sheetData: unknown[][],
  detection: ReturnType<typeof detectReportType>,
  warnings: string[]
): ParseResult {
  const headerRow = detection.headerRow;
  const dataStartRow = detection.dataStartRow;
  const members: PalmsReportRow[] = [];

  // Validate header row exists
  const headers = sheetData[headerRow];
  if (!headers) {
    return {
      success: false,
      error: `Header row ${headerRow} not found in PALMS report`,
      warnings,
    };
  }

  // Build column index map from headers (more flexible than fixed indexes)
  const columnMap = buildColumnMap(headers);

  // Parse data rows
  for (let i = dataStartRow; i < sheetData.length; i++) {
    const row = sheetData[i];
    if (!row || !row[0]) continue; // Skip empty rows

    const firstName = String(row[columnMap.firstName ?? 0] ?? "").trim();
    const lastName = String(row[columnMap.lastName ?? 1] ?? "").trim();

    // Skip if no name
    if (!firstName && !lastName) continue;

    const member: PalmsReportRow = {
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`.trim(),
      presentCount: parseNumber(row[columnMap.present ?? 2]),
      absentCount: parseNumber(row[columnMap.absent ?? 3]),
      lateCount: parseNumber(row[columnMap.late ?? 4]),
      medicalCount: parseNumber(row[columnMap.medical ?? 5]),
      substituteCount: parseNumber(row[columnMap.substitute ?? 6]),
      referralsGivenInside: parseNumber(row[columnMap.referralsGivenInside ?? 7]),
      referralsGivenOutside: parseNumber(row[columnMap.referralsGivenOutside ?? 8]),
      referralsReceivedInside: parseNumber(row[columnMap.referralsReceivedInside ?? 9]),
      referralsReceivedOutside: parseNumber(row[columnMap.referralsReceivedOutside ?? 10]),
      visitors: parseNumber(row[columnMap.visitors ?? 11]),
      oneToOnes: parseNumber(row[columnMap.oneToOnes ?? 12]),
      tyfcbValue: parseCurrency(row[columnMap.tyfcb ?? 13]),
      ceus: parseNumber(row[columnMap.ceu ?? 14]),
      rawRow: rowToObject(headers, row),
    };

    members.push(member);
  }

  if (members.length === 0) {
    warnings.push("No member data found in PALMS report");
  }

  const data: PalmsReportData = {
    type: "PALMS",
    metadata: {
      chapterName: detection.metadata?.chapterName || "",
      dateFrom: detection.metadata?.dateFrom || "",
      dateTo: detection.metadata?.dateTo || "",
      headerRow,
    },
    members,
    totalRows: members.length,
  };

  return { success: true, data, warnings };
}

/**
 * Parse Slips Audit Report
 */
function parseSlipsAuditReport(
  sheetData: unknown[][],
  detection: ReturnType<typeof detectReportType>,
  dateFilter: ParseOptions["dateFilter"],
  warnings: string[]
): ParseResult {
  const headerRow = detection.headerRow;
  const dataStartRow = detection.dataStartRow;
  const transactions: SlipsAuditRow[] = [];

  const headers = sheetData[headerRow];
  if (!headers) {
    return {
      success: false,
      error: `Header row ${headerRow} not found in Slips Audit report`,
      warnings,
    };
  }

  // Parse transactions
  for (let i = dataStartRow; i < sheetData.length; i++) {
    const row = sheetData[i];
    if (!row || !row[0]) continue;

    const fromName = String(row[SLIPS_COLUMNS.from.index] ?? "").trim();
    const toName = String(row[SLIPS_COLUMNS.to.index] ?? "").trim();
    const dateSubmitted = String(row[SLIPS_COLUMNS.dateSubmitted.index] ?? "");
    const slipType = String(row[SLIPS_COLUMNS.slipType.index] ?? "");

    // Skip if no from name
    if (!fromName) continue;

    // Apply date filter if provided
    if (dateFilter) {
      const month = parseDateToMonth(dateSubmitted);
      if (month && (month < dateFilter.from || month > dateFilter.to)) {
        continue;
      }
    }

    const transaction: SlipsAuditRow = {
      fromName,
      toName,
      dateSubmitted,
      slipType,
      businessName: String(row[SLIPS_COLUMNS.businessName.index] ?? "").trim(),
      insideOutside: String(row[SLIPS_COLUMNS.insideOutside.index] ?? "").trim(),
      tyfcbAmount: parseCurrency(row[SLIPS_COLUMNS.tyfcbAmount.index]),
      tyfcbCurrency: String(row[SLIPS_COLUMNS.tyfcbCurrency.index] ?? "USD").trim(),
      ceuCredits: parseNumber(row[SLIPS_COLUMNS.ceuCredits.index]),
      rawRow: rowToObject(headers, row),
    };

    transactions.push(transaction);
  }

  // Aggregate by member
  const aggregatedByMember = aggregateSlipsData(transactions);

  if (transactions.length === 0) {
    warnings.push("No transaction data found in Slips Audit report");
  }

  const data: SlipsAuditData = {
    type: "SLIPS_AUDIT",
    metadata: {
      chapterName: detection.metadata?.chapterName || "",
      dateFrom: detection.metadata?.dateFrom || "",
      dateTo: detection.metadata?.dateTo || "",
      headerRow,
    },
    transactions,
    aggregatedByMember,
    totalRows: transactions.length,
  };

  return { success: true, data, warnings };
}

/**
 * Parse Sponsor Report
 */
function parseSponsorReport(
  sheetData: unknown[][],
  detection: ReturnType<typeof detectReportType>,
  dateFilter: ParseOptions["dateFilter"],
  warnings: string[]
): ParseResult {
  const headerRow = detection.headerRow;
  const dataStartRow = detection.dataStartRow;
  const records: SponsorReportRow[] = [];

  const headers = sheetData[headerRow];
  if (!headers) {
    return {
      success: false,
      error: `Header row ${headerRow} not found in Sponsor report`,
      warnings,
    };
  }

  // Parse records
  for (let i = dataStartRow; i < sheetData.length; i++) {
    const row = sheetData[i];
    if (!row || !row[0]) continue;

    const sponsorFirstName = String(row[SPONSOR_COLUMNS.sponsorFirstName.index] ?? "").trim();
    const sponsorLastName = String(row[SPONSOR_COLUMNS.sponsorLastName.index] ?? "").trim();
    const applicationDateStr = String(row[SPONSOR_COLUMNS.applicationDate.index] ?? "");

    if (!sponsorFirstName && !sponsorLastName) continue;

    // Apply date filter if provided
    if (dateFilter) {
      const month = parseDateToMonth(applicationDateStr);
      if (month && (month < dateFilter.from || month > dateFilter.to)) {
        continue;
      }
    }

    const memberedFirstName = String(row[SPONSOR_COLUMNS.memberedFirstName.index] ?? "").trim();
    const memberedLastName = String(row[SPONSOR_COLUMNS.memberedLastName.index] ?? "").trim();

    const record: SponsorReportRow = {
      sponsorName: `${sponsorFirstName} ${sponsorLastName}`.trim(),
      sponsorFirstName,
      sponsorLastName,
      sponsoredName: `${memberedFirstName} ${memberedLastName}`.trim(),
      sponsoredFirstName: memberedFirstName,
      sponsoredLastName: memberedLastName,
      applicationDate: applicationDateStr,
      totalMembersSponsored: parseNumber(row[SPONSOR_COLUMNS.totalMembersSponsored.index]),
      rawRow: rowToObject(headers, row),
    };

    records.push(record);
  }

  // Aggregate by sponsor
  const aggregatedByMember = aggregateSponsorData(records);

  if (records.length === 0) {
    warnings.push("No sponsorship data found in Sponsor report");
  }

  const data: SponsorReportData = {
    type: "SPONSOR",
    metadata: {
      chapterName: detection.metadata?.chapterName || "",
      headerRow,
    },
    records,
    aggregatedByMember,
    totalRows: records.length,
  };

  return { success: true, data, warnings };
}

/**
 * Aggregate Slips Audit transactions by member
 */
function aggregateSlipsData(transactions: SlipsAuditRow[]): SlipsAuditAggregated[] {
  const memberMap = new Map<string, SlipsAuditAggregated>();

  for (const tx of transactions) {
    const fromName = tx.fromName.toLowerCase();

    // Initialize member record
    if (!memberMap.has(fromName)) {
      memberMap.set(fromName, {
        memberName: tx.fromName,
        referralsGiven: 0,
        referralsGivenInside: 0,
        referralsGivenOutside: 0,
        oneToOnes: 0,
        ceus: 0,
        tyfcbReceived: 0,
      });
    }

    const member = memberMap.get(fromName)!;

    // Count by slip type
    if (tx.slipType === "Referral") {
      member.referralsGiven++;
      if (tx.insideOutside.toLowerCase().includes("inside")) {
        member.referralsGivenInside++;
      } else {
        member.referralsGivenOutside++;
      }
    } else if (tx.slipType === "One-to-One") {
      member.oneToOnes++;
    } else if (tx.slipType === "CEU") {
      member.ceus += tx.ceuCredits || 1;
    }

    // TYFCB goes to the "to" person (receiver)
    if (tx.tyfcbAmount > 0 && tx.toName) {
      const toName = tx.toName.toLowerCase();
      if (!memberMap.has(toName)) {
        memberMap.set(toName, {
          memberName: tx.toName,
          referralsGiven: 0,
          referralsGivenInside: 0,
          referralsGivenOutside: 0,
          oneToOnes: 0,
          ceus: 0,
          tyfcbReceived: 0,
        });
      }
      memberMap.get(toName)!.tyfcbReceived += tx.tyfcbAmount;
    }
  }

  return Array.from(memberMap.values());
}

/**
 * Aggregate Sponsor records by sponsor
 */
function aggregateSponsorData(records: SponsorReportRow[]): SponsorAggregated[] {
  const sponsorMap = new Map<string, SponsorAggregated>();

  for (const record of records) {
    const sponsorKey = record.sponsorName.toLowerCase();

    if (!sponsorMap.has(sponsorKey)) {
      sponsorMap.set(sponsorKey, {
        sponsorName: record.sponsorName,
        totalSponsored: 0,
        sponsorshipsInPeriod: 0,
      });
    }

    const agg = sponsorMap.get(sponsorKey)!;
    agg.totalSponsored++;
    agg.sponsorshipsInPeriod++;
  }

  return Array.from(sponsorMap.values());
}

/**
 * Build column index map from header row
 */
function buildColumnMap(headers: unknown[]): Record<string, number> {
  const map: Record<string, number> = {};
  const headerStrings = headers.map((h) => String(h ?? "").toLowerCase().trim());

  // Map PALMS column names to indexes
  const mappings: Record<string, string[]> = {
    firstName: ["first name", "firstname"],
    lastName: ["last name", "lastname"],
    present: ["p", "present"],
    absent: ["a", "absent"],
    late: ["l", "late"],
    medical: ["m", "medical"],
    substitute: ["s", "substitute"],
    referralsGivenInside: ["rgi", "referrals given inside"],
    referralsGivenOutside: ["rgo", "referrals given outside"],
    referralsReceivedInside: ["rri", "referrals received inside"],
    referralsReceivedOutside: ["rro", "referrals received outside"],
    visitors: ["v", "visitors"],
    oneToOnes: ["1-2-1", "one-to-one", "one to one", "121"],
    tyfcb: ["tyfcb", "thank you for closed business"],
    ceu: ["ceu", "ceus"],
  };

  for (const [key, aliases] of Object.entries(mappings)) {
    const index = headerStrings.findIndex((h) => aliases.includes(h));
    if (index !== -1) {
      map[key] = index;
    }
  }

  return map;
}

/**
 * Convert row array to object with header keys
 */
function rowToObject(headers: unknown[], row: unknown[]): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (let i = 0; i < headers.length; i++) {
    const key = String(headers[i] ?? `col_${i}`);
    obj[key] = row[i];
  }
  return obj;
}

/**
 * Parse a value as number, defaulting to 0
 */
function parseNumber(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const num = parseFloat(String(value).replace(/[^0-9.-]/g, ""));
  return isNaN(num) ? 0 : num;
}

/**
 * Parse a currency value, handling various formats
 */
function parseCurrency(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  // Remove currency symbols and parse
  const cleaned = String(value).replace(/[^0-9.-]/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

/**
 * Export additional utilities
 */
export { detectReportType, parseDateToMonth } from "./report-types";
