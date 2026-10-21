/**
 * BNI Connect Report Type Detection and Constants
 */

import type { BniReportType, ReportDetectionResult } from "@/types/import";

/**
 * Report signature patterns for detection
 */
export const REPORT_SIGNATURES = {
  PALMS: {
    patterns: ["Chapter ► Summary PALMS", "Chapter ? Summary PALMS", "PALMS Report"],
    headerRow: 8,
    dataStartRow: 9,
  },
  SLIPS_AUDIT: {
    patterns: ["Slips Audit Report", "Slips Audit"],
    headerRow: 3,
    dataStartRow: 4,
  },
  SPONSOR: {
    patterns: ["Chapter ► Sponsor Report", "Chapter ? Sponsor Report", "Sponsor Report"],
    headerRow: 7,
    dataStartRow: 8,
  },
  CHAPTER_ROSTER: {
    patterns: ["Chapter Roster Report", "Chapter ► Member Details", "Chapter ? Member Details", "Chapter Roster"],
    headerRow: 1,
    dataStartRow: 2,
  },
  MEMBER_TRAINING: {
    patterns: ["Member Training Report", "Chapter ► Member Training Details", "Member Training", "Length of Membership"],
    headerRow: 1,
    dataStartRow: 2,
  },
} as const;

/**
 * Column mappings for PALMS Report
 * Based on actual BNI Connect export structure
 */
export const PALMS_COLUMNS = {
  firstName: { index: 0, header: "First Name" },
  lastName: { index: 1, header: "Last Name" },
  present: { index: 2, header: "P" },
  absent: { index: 3, header: "A" },
  late: { index: 4, header: "L" },
  medical: { index: 5, header: "M" },
  substitute: { index: 6, header: "S" },
  referralsGivenInside: { index: 7, header: "RGI" },
  referralsGivenOutside: { index: 8, header: "RGO" },
  referralsReceivedInside: { index: 9, header: "RRI" },
  referralsReceivedOutside: { index: 10, header: "RRO" },
  visitors: { index: 11, header: "V" },
  oneToOnes: { index: 12, header: "1-2-1" },
  tyfcb: { index: 13, header: "TYFCB" },
  ceu: { index: 14, header: "CEU" },
} as const;

/**
 * Column mappings for Slips Audit Report
 */
export const SLIPS_COLUMNS = {
  from: { index: 0, header: "From" },
  to: { index: 1, header: "To" },
  dateSubmitted: { index: 2, header: "Date Submitted" },
  slipType: { index: 3, header: "Slip Type" },
  businessName: { index: 4, header: "Business Name" },
  insideOutside: { index: 5, header: "Inside / Outside" },
  tyfcbAmount: { index: 6, header: "TYFCB Amount" },
  tyfcbCurrency: { index: 7, header: "TYFCB Currency" },
  ceuCredits: { index: 8, header: "CEU Credits" },
} as const;

/**
 * Column mappings for Sponsor Report
 */
export const SPONSOR_COLUMNS = {
  sponsorFirstName: { index: 0, header: "Sponsor First Name" },
  sponsorLastName: { index: 1, header: "Sponsor Last Name" },
  memberedFirstName: { index: 2, header: "Membered First Name" },
  memberedLastName: { index: 3, header: "Membered Last Name" },
  applicationDate: { index: 4, header: "Application Date" },
  totalMembersSponsored: { index: 5, header: "Total Members Sponsored" },
} as const;

/**
 * Detect report type from Excel sheet data
 */
export function detectReportType(
  sheetData: unknown[][]
): ReportDetectionResult {
  if (!sheetData || sheetData.length === 0) {
    return { type: null, confidence: "low", headerRow: 0, dataStartRow: 0 };
  }

  // Check first 10 rows for report signature
  for (let i = 0; i < Math.min(10, sheetData.length); i++) {
    const row = sheetData[i];
    if (!row) continue;

    const rowText = row
      .filter((cell) => cell != null)
      .map((cell) => String(cell))
      .join(" ");

    // Check PALMS patterns
    if (REPORT_SIGNATURES.PALMS.patterns.some((p) => rowText.includes(p))) {
      return {
        type: "PALMS",
        confidence: "high",
        headerRow: REPORT_SIGNATURES.PALMS.headerRow,
        dataStartRow: REPORT_SIGNATURES.PALMS.dataStartRow,
        metadata: extractPalmsMetadata(sheetData),
      };
    }

    // Check Slips Audit patterns
    if (REPORT_SIGNATURES.SLIPS_AUDIT.patterns.some((p) => rowText.includes(p))) {
      return {
        type: "SLIPS_AUDIT",
        confidence: "high",
        headerRow: REPORT_SIGNATURES.SLIPS_AUDIT.headerRow,
        dataStartRow: REPORT_SIGNATURES.SLIPS_AUDIT.dataStartRow,
        metadata: extractSlipsMetadata(sheetData),
      };
    }

    // Check Sponsor patterns
    if (REPORT_SIGNATURES.SPONSOR.patterns.some((p) => rowText.includes(p))) {
      return {
        type: "SPONSOR",
        confidence: "high",
        headerRow: REPORT_SIGNATURES.SPONSOR.headerRow,
        dataStartRow: REPORT_SIGNATURES.SPONSOR.dataStartRow,
        metadata: extractSponsorMetadata(sheetData),
      };
    }
  }

  // Fallback: try to detect by header content
  const fallback = detectByHeaders(sheetData);
  if (fallback.type) {
    return { ...fallback, confidence: "medium" };
  }

  return { type: null, confidence: "low", headerRow: 0, dataStartRow: 0 };
}

/**
 * Fallback detection by analyzing header row content
 */
function detectByHeaders(sheetData: unknown[][]): ReportDetectionResult {
  for (let i = 0; i < Math.min(15, sheetData.length); i++) {
    const row = sheetData[i];
    if (!row) continue;

    const headers = row.map((cell) => String(cell ?? "").toLowerCase());

    // PALMS has First Name, Last Name, P, A columns
    if (
      headers.includes("first name") &&
      headers.includes("last name") &&
      (headers.includes("p") || headers.includes("rgi"))
    ) {
      return {
        type: "PALMS",
        confidence: "medium",
        headerRow: i,
        dataStartRow: i + 1,
      };
    }

    // Slips has From, To, Slip Type
    if (
      headers.includes("from") &&
      headers.includes("to") &&
      headers.includes("slip type")
    ) {
      return {
        type: "SLIPS_AUDIT",
        confidence: "medium",
        headerRow: i,
        dataStartRow: i + 1,
      };
    }

    // Sponsor has Sponsor First Name, Application Date
    if (
      headers.some((h) => h.includes("sponsor")) &&
      headers.some((h) => h.includes("application"))
    ) {
      return {
        type: "SPONSOR",
        confidence: "medium",
        headerRow: i,
        dataStartRow: i + 1,
      };
    }

    // Member Training / Tenure has First Name, Last Name, and Cumulative Length / Length of Membership
    if (
      (headers.includes("first name") || headers.some((h) => h.includes("first"))) &&
      (headers.includes("last name") || headers.some((h) => h.includes("last"))) &&
      (headers.some((h) => h.includes("cumulative") || h.includes("length") || h.includes("tenure") || h.includes("training")))
    ) {
      return {
        type: "MEMBER_TRAINING",
        confidence: "medium",
        headerRow: i,
        dataStartRow: i + 1,
      };
    }

    // Chapter Roster has Classification, Company Name, Phone
    if (
      headers.some((h) => h.includes("classification")) &&
      headers.some((h) => h.includes("company"))
    ) {
      return {
        type: "CHAPTER_ROSTER",
        confidence: "medium",
        headerRow: i,
        dataStartRow: i + 1,
      };
    }
  }

  return { type: null, confidence: "low", headerRow: 0, dataStartRow: 0 };
}

/**
 * True when a cell looks like a chapter name (not punctuation / field labels).
 */
function isPlausibleChapterCell(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 2) return false;
  if (/^[:\-–—|/\\.,;]+$/.test(trimmed)) return false;
  if (/^chapter:?$/i.test(trimmed)) return false;
  if (/^(from|to|parameters|country|region|running user|run at):?$/i.test(trimmed)) {
    return false;
  }
  return true;
}

/**
 * Extract chapter name from BNI report parameter / header rows.
 * Handles "Chapter:" + value, or "Chapter" | ":" | "Name" split cells.
 */
export function extractChapterNameFromLabeledRows(
  sheetData: unknown[][]
): string {
  let fromParameters = "";
  let fromHeader = "";

  for (let i = 0; i < Math.min(sheetData.length, 12); i++) {
    const row = sheetData[i];
    if (!row) continue;

    const cell0 = String(row[0] ?? "").trim();
    const lower0 = cell0.toLowerCase();

    // Parameters row: Chapter: / Chapter | : | Name
    if (/^chapter:?$/i.test(cell0) || lower0 === "chapter:") {
      for (let j = 1; j < row.length; j++) {
        const value = String(row[j] ?? "").trim();
        if (isPlausibleChapterCell(value)) {
          fromParameters = value;
          break;
        }
      }
      if (fromParameters) continue;
    }

    // Header triad: Running User … Chapter
    if (lower0 === "running user" || lower0.includes("running user")) {
      const headers = row.map((c) => String(c ?? "").toLowerCase().trim());
      const chapterIdx = headers.indexOf("chapter");
      if (chapterIdx >= 0 && sheetData[i + 1]) {
        const value = String(sheetData[i + 1][chapterIdx] ?? "").trim();
        if (isPlausibleChapterCell(value)) {
          fromHeader = value;
        }
      }
    }
  }

  // Prefer explicit Parameters "Chapter:" value over toolbar header column
  return fromParameters || fromHeader;
}

/**
 * Extract metadata from PALMS report
 *
 * PALMS report structure:
 * Row 0: "Chapter ► Summary PALMS Report"
 * Row 1: Headers: ['Running User', 'Run At', 'Country', 'Region', 'Chapter']
 * Row 2: Values: ['User Name', 'datetime', 'Country', 'Region', 'ChapterName']
 * Row 3: 'Parameters'
 * Row 4: ['Chapter:', 'ChapterName']
 * Row 5: ['From:', 'date']
 * Row 6: ['To:', 'date']
 */
function extractPalmsMetadata(
  sheetData: unknown[][]
): ReportDetectionResult["metadata"] {
  let chapterName = extractChapterNameFromLabeledRows(sheetData);
  let dateFrom = "";
  let dateTo = "";

  // Date range - look for From:/To: labels
  for (let i = 3; i < 10; i++) {
    const row = sheetData[i];
    if (!row) continue;

    const cell0 = String(row[0] ?? "").trim().toLowerCase();

    // Find the first non-empty value in the row (XML exports may have empty columns)
    const findFirstValue = (r: unknown[]): string => {
      for (let j = 1; j < r.length; j++) {
        const val = r[j];
        if (val !== null && val !== undefined && val !== "") {
          // Handle Date objects (from cellDates: true option)
          if (val instanceof Date) {
            // Format as DD-MM-YY
            const d = val.getDate().toString().padStart(2, "0");
            const m = (val.getMonth() + 1).toString().padStart(2, "0");
            const y = val.getFullYear().toString().slice(-2);
            return `${d}-${m}-${y}`;
          }
          // Handle Excel serial date numbers (number between 40000-60000 is likely a date)
          if (typeof val === "number" && val > 40000 && val < 60000) {
            // Excel serial date: days since 1899-12-30
            const excelEpoch = new Date(1899, 11, 30);
            const date = new Date(excelEpoch.getTime() + val * 24 * 60 * 60 * 1000);
            const d = date.getDate().toString().padStart(2, "0");
            const m = (date.getMonth() + 1).toString().padStart(2, "0");
            const y = date.getFullYear().toString().slice(-2);
            return `${d}-${m}-${y}`;
          }
          return String(val).trim();
        }
      }
      return "";
    };

    if (cell0 === "from:" || cell0.startsWith("from")) {
      // Value might be in any column (XML exports have empty columns)
      const value = findFirstValue(row);
      if (value) {
        dateFrom = value;
      } else {
        const match = cell0.match(/from[:\s]*(.+)/i);
        if (match) dateFrom = match[1].trim();
      }
    }

    if (cell0 === "to:" || cell0.startsWith("to")) {
      const value = findFirstValue(row);
      if (value) {
        dateTo = value;
      } else {
        const match = cell0.match(/to[:\s]*(.+)/i);
        if (match) dateTo = match[1].trim();
      }
    }
  }

  return { chapterName, dateFrom, dateTo };
}

/**
 * Extract metadata from Slips Audit report
 *
 * Slips Audit report structure:
 * Row 0: "Slips Audit Report for DD/MM/YYYY"
 * Row 1: Headers: ['Running User', 'Run At', 'Country', 'Region', 'Chapter']
 * Row 2: Values: ['User Name', 'datetime', 'Country', 'Region', 'ChapterName']
 * Row 3: Data headers: ['From', 'To', 'Slip Type', ...]
 */
function extractSlipsMetadata(
  sheetData: unknown[][]
): ReportDetectionResult["metadata"] {
  let chapterName = extractChapterNameFromLabeledRows(sheetData);
  let dateFrom = "";
  let dateTo = "";

  // Extract date from report title (Row 0: "Slips Audit Report for DD/MM/YYYY")
  const titleRow = sheetData[0];
  if (titleRow) {
    const title = String(titleRow[0] ?? "");
    const dateMatch = title.match(/(\d{1,2}\/\d{1,2}\/\d{4})/);
    if (dateMatch) {
      dateFrom = dateTo = dateMatch[1];
    }
  }

  return { chapterName, dateFrom, dateTo };
}

/**
 * Extract metadata from Sponsor report
 *
 * Sponsor report structure (same as PALMS):
 * Row 0: "Chapter ► Sponsor Report"
 * Row 1: Headers: ['Running User', 'Run At', 'Country', 'Region', 'Chapter']
 * Row 2: Values: ['User Name', 'datetime', 'Country', 'Region', 'ChapterName']
 * Row 3: 'Parameters'
 * Row 4: ['Chapter:', 'ChapterName']
 */
function extractSponsorMetadata(
  sheetData: unknown[][]
): ReportDetectionResult["metadata"] {
  return { chapterName: extractChapterNameFromLabeledRows(sheetData) };
}

/**
 * Convert Excel serial date to YYYY-MM format
 */
export function excelDateToMonth(serialDate: number): string {
  // Excel serial date: days since 1900-01-01 (with 1900 incorrectly as leap year)
  const date = new Date((serialDate - 25569) * 86400 * 1000);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

/**
 * Convert Excel serial date to ISO date string
 */
export function excelDateToIso(serialDate: number): string {
  const date = new Date((serialDate - 25569) * 86400 * 1000);
  return date.toISOString().split("T")[0];
}

/**
 * Parse date string in various formats to YYYY-MM
 */
export function parseDateToMonth(dateStr: string): string | null {
  if (!dateStr) return null;

  // Handle Excel serial number
  const num = parseFloat(dateStr);
  if (!isNaN(num) && num > 1000 && num < 100000) {
    return excelDateToMonth(num);
  }

  const monthNames: Record<string, string> = {
    jan: "01", feb: "02", mar: "03", apr: "04",
    may: "05", jun: "06", jul: "07", aug: "08",
    sep: "09", oct: "10", nov: "11", dec: "12",
  };

  // DD-MM-YY format (e.g., "01-01-26" or "31-01-26")
  const ddmmyyMatch = dateStr.match(/^(\d{1,2})-(\d{1,2})-(\d{2})$/);
  if (ddmmyyMatch) {
    const year = parseInt(ddmmyyMatch[3], 10);
    const fullYear = year < 50 ? 2000 + year : 1900 + year;
    const month = ddmmyyMatch[2].padStart(2, "0");
    return `${fullYear}-${month}`;
  }

  // DD/MM/YY format (e.g., "01/01/26")
  const ddmmyySlashMatch = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
  if (ddmmyySlashMatch) {
    const year = parseInt(ddmmyySlashMatch[3], 10);
    const fullYear = year < 50 ? 2000 + year : 1900 + year;
    const month = ddmmyySlashMatch[2].padStart(2, "0");
    return `${fullYear}-${month}`;
  }

  // DD-MMM-YYYY (e.g., "31-Dec-2025")
  const ddmmmyyyyMatch = dateStr.match(/(\d{1,2})-([A-Za-z]{3})-(\d{4})/);
  if (ddmmmyyyyMatch) {
    const monthNum = monthNames[ddmmmyyyyMatch[2].toLowerCase()];
    if (monthNum) {
      return `${ddmmmyyyyMatch[3]}-${monthNum}`;
    }
  }

  // YYYY-MM-DD
  const yyyymmddMatch = dateStr.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (yyyymmddMatch) {
    return `${yyyymmddMatch[1]}-${yyyymmddMatch[2]}`;
  }

  // DD/MM/YYYY format
  const ddmmyyyySlashMatch = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (ddmmyyyySlashMatch) {
    const month = ddmmyyyySlashMatch[2].padStart(2, "0");
    return `${ddmmyyyySlashMatch[3]}-${month}`;
  }

  // Try parsing as Date object
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
  }

  return null;
}
