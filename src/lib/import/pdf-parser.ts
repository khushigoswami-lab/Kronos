/**
 * PDF Parser for BNI Connect PALMS Reports
 *
 * Parses PALMS Report PDFs exported from BNI Connect.
 * The PDF has a consistent structure with header metadata and tabular data.
 */

import type { BniReportType } from "@/types/import";

// PDF-specific row type (different from Excel parser)
export interface PdfPalmsRow {
  firstName: string;
  lastName: string;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  medicalCount: number;
  substituteCount: number;
  referralsGivenInside: number;
  referralsGivenOutside: number;
  referralsReceivedInside: number;
  referralsReceivedOutside: number;
  visitors: number;
  oneToOnes: number;
  tyfcbValue: number;
  ceus: number;
}

export interface PdfParseResult {
  success: boolean;
  data?: {
    type: BniReportType;
    metadata: {
      chapterName: string;
      dateFrom: string;
      dateTo: string;
      runningUser?: string;
      runAt?: string;
    };
    rows: PdfPalmsRow[];
  };
  error?: string;
  warnings: string[];
}

/**
 * Parse a PDF buffer containing a PALMS report
 */
export async function parsePdfBuffer(buffer: ArrayBuffer): Promise<PdfParseResult> {
  const warnings: string[] = [];

  try {
    // Excel routes also import the PDF signature check. Load the Node PDF
    // runtime only when parsing a PDF, inside the existing error boundary.
    const { PDFParse } = await import("pdf-parse");
    // PDF.js can transfer its input to a worker. Keep the caller's buffer intact
    // because the import route may parse the same PDF again in the processor.
    const parser = new PDFParse({ data: new Uint8Array(buffer.slice(0)) });
    let text: string;
    try {
      text = (await parser.getText()).text;
    } finally {
      await parser.destroy();
    }
    const lines = text.split("\n").map((l: string) => l.trim()).filter((l: string) => l.length > 0);

    // Detect if this is a PALMS report
    const isPalms = lines.some((line: string) =>
      line.includes("PALMS Report") || line.includes("Summary PALMS")
    );

    if (!isPalms) {
      return {
        success: false,
        error: "This PDF does not appear to be a PALMS report",
        warnings,
      };
    }

    // Extract metadata
    const metadata = extractPdfMetadata(lines);
    if (!metadata.chapterName) {
      warnings.push("Could not extract chapter name from PDF");
    }
    if (!metadata.dateFrom || !metadata.dateTo) {
      warnings.push("Could not extract date range from PDF");
    }

    // Parse data rows
    const rows = extractPdfDataRows(lines);
    if (rows.length === 0) {
      return {
        success: false,
        error: "No member data found in PDF",
        warnings,
      };
    }

    return {
      success: true,
      data: {
        type: "PALMS",
        metadata,
        rows,
      },
      warnings,
    };
  } catch (err) {
    return {
      success: false,
      error: `Failed to parse PDF: ${err instanceof Error ? err.message : "Unknown error"}`,
      warnings,
    };
  }
}

/**
 * Extract metadata from PDF lines
 */
function extractPdfMetadata(lines: string[]): {
  chapterName: string;
  dateFrom: string;
  dateTo: string;
  runningUser?: string;
  runAt?: string;
} {
  let chapterName = "";
  let dateFrom = "";
  let dateTo = "";
  let runningUser = "";
  let runAt = "";

  for (let i = 0; i < Math.min(30, lines.length); i++) {
    const line = lines[i];
    const lowerLine = line.toLowerCase();

    // Chapter name - look for "Chapter:" or "Chapter" followed by value
    if (lowerLine.startsWith("chapter:") || lowerLine === "chapter:") {
      // Value might be on same line or next line
      const afterColon = line.split(":")[1]?.trim();
      if (afterColon && afterColon.length > 0) {
        chapterName = afterColon;
      } else if (i + 1 < lines.length) {
        chapterName = lines[i + 1].trim();
      }
    }

    // From date
    if (lowerLine.startsWith("from:") || lowerLine === "from:") {
      const afterColon = line.split(":")[1]?.trim();
      if (afterColon && afterColon.length > 0) {
        dateFrom = afterColon;
      } else if (i + 1 < lines.length) {
        dateFrom = lines[i + 1].trim();
      }
    }

    // To date
    if (lowerLine.startsWith("to:") || lowerLine === "to:") {
      const afterColon = line.split(":")[1]?.trim();
      if (afterColon && afterColon.length > 0) {
        dateTo = afterColon;
      } else if (i + 1 < lines.length) {
        dateTo = lines[i + 1].trim();
      }
    }

    // Running User
    if (lowerLine.includes("running user")) {
      if (i + 1 < lines.length) {
        runningUser = lines[i + 1].trim();
      }
    }

    // Run At
    if (lowerLine.includes("run at")) {
      if (i + 1 < lines.length) {
        runAt = lines[i + 1].trim();
      }
    }
  }

  return { chapterName, dateFrom, dateTo, runningUser, runAt };
}

/**
 * Extract data rows from PDF lines
 * The PDF table has columns: First Name, Last Name, P, A, L, M, S, RGI, RGO, RRI, RRO, V, 1-2-1, TYFCB, CEU, T
 */
function extractPdfDataRows(lines: string[]): PdfPalmsRow[] {
  const rows: PdfPalmsRow[] = [];

  // Find the header row to determine where data starts
  let dataStartIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].toLowerCase();
    // Look for header pattern
    if (
      (line.includes("first name") && line.includes("last name")) ||
      (line.includes("p") && line.includes("a") && line.includes("rgi") && line.includes("rgo"))
    ) {
      dataStartIndex = i + 1;
      break;
    }
  }

  if (dataStartIndex === -1) {
    // Try alternative: look for lines that match data pattern
    dataStartIndex = findDataStartByPattern(lines);
  }

  if (dataStartIndex === -1) {
    return rows;
  }

  // Process lines after header
  for (let i = dataStartIndex; i < lines.length; i++) {
    const line = lines[i];

    // Skip header rows that might repeat on new pages
    if (
      line.toLowerCase().includes("first name") ||
      line.toLowerCase().includes("palms") ||
      line.toLowerCase() === "parameters" ||
      line.toLowerCase().startsWith("chapter:")
    ) {
      continue;
    }

    // Skip totals row
    if (line.toLowerCase().startsWith("total")) {
      continue;
    }

    // Skip special rows
    if (line.toLowerCase() === "visitors" || line.toLowerCase() === "bni") {
      continue;
    }

    // Try to parse as a data row
    const row = parsePdfDataRow(line);
    if (row) {
      rows.push(row);
    }
  }

  return rows;
}

/**
 * Find where data starts by looking for lines that match data pattern
 */
function findDataStartByPattern(lines: string[]): number {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Data rows typically start with a name and have numbers
    const parts = line.split(/\s+/);
    if (parts.length >= 10) {
      // Check if most parts after the first two are numbers
      const numericCount = parts.slice(2).filter((p) => /^\d+(\.\d+)?$/.test(p)).length;
      if (numericCount >= 5) {
        return i;
      }
    }
  }
  return -1;
}

/**
 * Parse a single data row from PDF text
 * Expected format: FirstName LastName P A L M S RGI RGO RRI RRO V 1-2-1 TYFCB CEU T
 */
function parsePdfDataRow(line: string): PdfPalmsRow | null {
  // Split by whitespace
  const parts = line.split(/\s+/).filter((p) => p.length > 0);

  if (parts.length < 10) {
    return null;
  }

  // Try to find where numeric data starts
  let numericStartIdx = -1;
  for (let i = 0; i < parts.length; i++) {
    if (/^\d+$/.test(parts[i]) && i > 0) {
      numericStartIdx = i;
      break;
    }
  }

  if (numericStartIdx === -1 || numericStartIdx < 1) {
    return null;
  }

  // Everything before numeric data is the name
  const nameParts = parts.slice(0, numericStartIdx);
  const numericParts = parts.slice(numericStartIdx);

  // Need at least the main columns (P, A, L, M, S, RGI, RGO, RRI, RRO, V, 1-2-1, TYFCB, CEU)
  if (numericParts.length < 13) {
    return null;
  }

  // Handle names - first part is first name, rest is last name
  // But sometimes names have multiple parts
  const firstName = nameParts[0];
  let lastName = nameParts.slice(1).join(" ");

  // If last name is empty, try alternative parsing
  if (!lastName && nameParts.length === 1) {
    // Might be combined or single name
    lastName = "";
  }

  const parseNum = (val: string): number => {
    const num = parseFloat(val.replace(/,/g, ""));
    return isNaN(num) ? 0 : num;
  };

  try {
    return {
      firstName,
      lastName,
      presentCount: parseNum(numericParts[0]),
      absentCount: parseNum(numericParts[1]),
      lateCount: parseNum(numericParts[2]),
      medicalCount: parseNum(numericParts[3]),
      substituteCount: parseNum(numericParts[4]),
      referralsGivenInside: parseNum(numericParts[5]),
      referralsGivenOutside: parseNum(numericParts[6]),
      referralsReceivedInside: parseNum(numericParts[7]),
      referralsReceivedOutside: parseNum(numericParts[8]),
      visitors: parseNum(numericParts[9]),
      oneToOnes: parseNum(numericParts[10]),
      tyfcbValue: parseNum(numericParts[11]),
      ceus: parseNum(numericParts[12]),
    };
  } catch {
    return null;
  }
}

/**
 * Check if a buffer is a PDF file
 */
export function isPdfBuffer(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer.slice(0, 5));
  // PDF magic bytes: %PDF-
  return (
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d    // -
  );
}
