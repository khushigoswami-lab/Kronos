/**
 * Excel Import Validator
 *
 * Validates Excel files before import to catch issues early:
 * - Date range matches selected report month
 * - Chapter name matches target chapter
 * - Required headers are present
 * - Data rows exist and have required values
 */

import type {
  PalmsReportData,
  SlipsAuditData,
  SponsorReportData,
  ParsedReportData,
} from "@/types/import";
import { parseDateToMonth } from "./report-types";

export interface ValidationError {
  field: string;
  message: string;
  severity: "error" | "warning";
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationError[];
}

/**
 * Validate PALMS Report
 */
export function validatePalmsReport(
  data: PalmsReportData,
  expectedMonth: string,
  expectedChapterName?: string
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];

  // 1. Validate date range matches expected month
  const dateValidation = validatePalmsDateRange(data, expectedMonth);
  errors.push(...dateValidation.errors);
  warnings.push(...dateValidation.warnings);

  // 2. Validate chapter name if provided
  if (expectedChapterName) {
    const chapterValidation = validateChapterName(
      data.metadata.chapterName,
      expectedChapterName
    );
    errors.push(...chapterValidation.errors);
    warnings.push(...chapterValidation.warnings);
  }

  // 3. Validate we have member data
  if (data.members.length === 0) {
    errors.push({
      field: "members",
      message: "No member data found in PALMS report",
      severity: "error",
    });
  }

  // 4. Validate required columns have data
  const columnValidation = validatePalmsColumns(data);
  errors.push(...columnValidation.errors);
  warnings.push(...columnValidation.warnings);

  // 5. Validate member names are present
  const membersWithoutNames = data.members.filter(
    (m) => !m.firstName && !m.lastName
  );
  if (membersWithoutNames.length > 0) {
    warnings.push({
      field: "members",
      message: `${membersWithoutNames.length} rows found without member names`,
      severity: "warning",
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Validate PALMS date range matches expected month
 */
function validatePalmsDateRange(
  data: PalmsReportData,
  expectedMonth: string
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];

  const { dateFrom, dateTo } = data.metadata;

  if (!dateFrom || !dateTo) {
    errors.push({
      field: "dateRange",
      message: "Could not extract date range from PALMS report. Please verify this is the correct file.",
      severity: "error",
    });
    return { isValid: false, errors, warnings };
  }

  // Parse dates from the report
  const fromMonth = parseDateToMonth(dateFrom);
  const toMonth = parseDateToMonth(dateTo);

  if (!fromMonth || !toMonth) {
    warnings.push({
      field: "dateRange",
      message: `Could not parse date range: "${dateFrom}" to "${dateTo}". Please verify dates manually.`,
      severity: "warning",
    });
    return { isValid: true, errors, warnings };
  }

  // Extract year and month from expected
  const [expectedYear, expectedMo] = expectedMonth.split("-").map(Number);

  // Parse from/to months
  const [fromYear, fromMo] = fromMonth.split("-").map(Number);
  const [toYear, toMo] = toMonth.split("-").map(Number);

  // Check if the report covers the expected month
  // The report should end in the expected month (or the month before for historical)
  if (toMonth !== expectedMonth) {
    // Allow the report to be from the previous month (historical data)
    const prevMonth = expectedMo === 1
      ? `${expectedYear - 1}-12`
      : `${expectedYear}-${String(expectedMo - 1).padStart(2, "0")}`;

    if (toMonth !== prevMonth) {
      errors.push({
        field: "dateRange",
        message: `Report date range (${dateFrom} to ${dateTo}) does not match selected month (${expectedMonth}). Expected report ending in ${expectedMonth} or ${prevMonth}.`,
        severity: "error",
      });
    } else {
      warnings.push({
        field: "dateRange",
        message: `Report ends in ${toMonth}, which is the month before the selected period (${expectedMonth}). This appears to be historical data.`,
        severity: "warning",
      });
    }
  }

  // Validate it covers approximately a full month (or multiple months)
  const monthsCovered = (toYear - fromYear) * 12 + (toMo - fromMo) + 1;
  if (monthsCovered < 1) {
    warnings.push({
      field: "dateRange",
      message: `Report covers less than 1 month (${dateFrom} to ${dateTo}). Please verify this is correct.`,
      severity: "warning",
    });
  }

  // Check if From date is start of month (day 1)
  const fromDayMatch = dateFrom.match(/^(\d{1,2})/);
  if (fromDayMatch && fromDayMatch[1] !== "1" && fromDayMatch[1] !== "01") {
    warnings.push({
      field: "dateFrom",
      message: `Report start date (${dateFrom}) is not the first of the month. Data may be incomplete.`,
      severity: "warning",
    });
  }

  // Check if To date is end of month
  const toDayMatch = dateTo.match(/^(\d{1,2})/);
  if (toDayMatch) {
    const toDay = parseInt(toDayMatch[1], 10);
    const lastDayOfMonth = new Date(toYear, toMo, 0).getDate();
    if (toDay !== lastDayOfMonth && toDay < 28) {
      warnings.push({
        field: "dateTo",
        message: `Report end date (${dateTo}) is not the end of the month. Data may be incomplete.`,
        severity: "warning",
      });
    }
  }

  return { isValid: errors.length === 0, errors, warnings };
}

/** Strip optional "BNI " prefix for chapter comparisons. */
function normalizeChapterLabel(name: string): string {
  return name.trim().replace(/^BNI\s+/i, "").toLowerCase();
}

/**
 * True when a parsed report cell looks like a real chapter name (not a label/punctuation leftover).
 */
export function isPlausibleReportChapterName(
  name: string | null | undefined
): boolean {
  if (!name) return false;
  const trimmed = name.trim();
  if (trimmed.length < 2) return false;
  if (/^[:\-–—|/\\.,;]+$/.test(trimmed)) return false;
  if (/^chapter:?$/i.test(trimmed)) return false;
  if (/^(from|to|parameters|country|region):?$/i.test(trimmed)) return false;
  return true;
}

/**
 * Validate chapter name matches the job's requested chapter.
 * Missing/junk/mismatched names are hard errors — never import wrong-chapter data.
 */
export function validateChapterName(
  reportChapterName: string,
  expectedChapterName: string
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];

  if (!isPlausibleReportChapterName(reportChapterName)) {
    errors.push({
      field: "chapterName",
      message: reportChapterName
        ? `Chapter name in report ("${reportChapterName}") does not match expected chapter ("${expectedChapterName}"). This may be the wrong file.`
        : `Could not extract chapter name from report (expected "${expectedChapterName}"). Refusing to import without chapter verification.`,
      severity: "error",
    });
    return { isValid: false, errors, warnings };
  }

  const normalizedReport = normalizeChapterLabel(reportChapterName);
  const normalizedExpected = normalizeChapterLabel(expectedChapterName);

  if (normalizedReport === normalizedExpected) {
    return { isValid: true, errors, warnings };
  }

  // Allow "BNI X" / containment only when one label fully contains the other
  if (
    normalizedReport.includes(normalizedExpected) ||
    normalizedExpected.includes(normalizedReport)
  ) {
    return { isValid: true, errors, warnings };
  }

  errors.push({
    field: "chapterName",
    message: `Chapter name in report ("${reportChapterName}") does not match expected chapter ("${expectedChapterName}"). This may be the wrong file.`,
    severity: "error",
  });

  return { isValid: false, errors, warnings };
}

/**
 * Validate PALMS report has required columns with data
 */
function validatePalmsColumns(data: PalmsReportData): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];

  if (data.members.length === 0) {
    return { isValid: true, errors, warnings };
  }

  // Check first few members for data presence
  const sampleSize = Math.min(5, data.members.length);
  const sample = data.members.slice(0, sampleSize);

  // Required: First Name, Last Name
  const missingNames = sample.filter((m) => !m.firstName || !m.lastName);
  if (missingNames.length === sampleSize) {
    errors.push({
      field: "names",
      message: "No member names found. The file may have incorrect column mapping or be corrupted.",
      severity: "error",
    });
  }

  // Check attendance columns (P, A)
  const hasAttendance = sample.some(
    (m) => m.presentCount > 0 || m.absentCount > 0
  );
  if (!hasAttendance) {
    warnings.push({
      field: "attendance",
      message: "No attendance data found (P/A columns). This may indicate incorrect column mapping.",
      severity: "warning",
    });
  }

  // Check if all numeric values are 0 (suspicious)
  const allZeros = sample.every(
    (m) =>
      m.presentCount === 0 &&
      m.absentCount === 0 &&
      m.referralsGivenInside === 0 &&
      m.referralsGivenOutside === 0 &&
      m.oneToOnes === 0
  );
  if (allZeros && sample.length > 0) {
    warnings.push({
      field: "data",
      message: "All activity values are zero. This may indicate a data issue or the file may not contain the expected data.",
      severity: "warning",
    });
  }

  return { isValid: errors.length === 0, errors, warnings };
}

/**
 * Validate Slips Audit Report
 */
export function validateSlipsReport(
  data: SlipsAuditData,
  expectedMonth: string,
  expectedChapterName?: string
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];

  // 1. Validate date range
  const dateValidation = validateSlipsDateRange(data, expectedMonth);
  errors.push(...dateValidation.errors);
  warnings.push(...dateValidation.warnings);

  // 2. Validate chapter name if provided
  if (expectedChapterName && data.metadata.chapterName) {
    const chapterValidation = validateChapterName(
      data.metadata.chapterName,
      expectedChapterName
    );
    errors.push(...chapterValidation.errors);
    warnings.push(...chapterValidation.warnings);
  }

  // 3. Validate we have transaction data
  if (data.transactions.length === 0) {
    warnings.push({
      field: "transactions",
      message: "No transaction data found in Slips Audit report. This may be normal if there are no recent transactions.",
      severity: "warning",
    });
  }

  // 4. Validate slip types are recognized
  const validSlipTypes = ["Referral", "One-to-One", "CEU"];
  const unknownTypes = data.transactions
    .map((t) => t.slipType)
    .filter((type) => !validSlipTypes.includes(type));

  if (unknownTypes.length > 0) {
    const uniqueUnknown = [...new Set(unknownTypes)];
    warnings.push({
      field: "slipTypes",
      message: `Found ${unknownTypes.length} transactions with unrecognized slip types: ${uniqueUnknown.slice(0, 3).join(", ")}${uniqueUnknown.length > 3 ? "..." : ""}`,
      severity: "warning",
    });
  }

  // 5. Validate transactions have required fields
  const missingFrom = data.transactions.filter((t) => !t.fromName);
  if (missingFrom.length > 0) {
    warnings.push({
      field: "fromName",
      message: `${missingFrom.length} transactions are missing the "From" name`,
      severity: "warning",
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Validate Slips date range
 */
function validateSlipsDateRange(
  data: SlipsAuditData,
  expectedMonth: string
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];

  if (data.transactions.length === 0) {
    return { isValid: true, errors, warnings };
  }

  // Check that transactions fall within the expected month
  const transactionMonths = data.transactions
    .map((t) => parseDateToMonth(t.dateSubmitted))
    .filter(Boolean) as string[];

  if (transactionMonths.length === 0) {
    warnings.push({
      field: "transactionDates",
      message: "Could not parse transaction dates. Please verify the data manually.",
      severity: "warning",
    });
    return { isValid: true, errors, warnings };
  }

  const uniqueMonths = [...new Set(transactionMonths)];
  const outOfRangeMonths = uniqueMonths.filter((m) => m !== expectedMonth);

  if (outOfRangeMonths.length > 0 && !uniqueMonths.includes(expectedMonth)) {
    errors.push({
      field: "transactionDates",
      message: `No transactions found for the selected month (${expectedMonth}). Transactions are from: ${uniqueMonths.join(", ")}`,
      severity: "error",
    });
  } else if (outOfRangeMonths.length > 0) {
    warnings.push({
      field: "transactionDates",
      message: `Some transactions are from other months: ${outOfRangeMonths.join(", ")}. Only transactions from ${expectedMonth} will be imported.`,
      severity: "warning",
    });
  }

  return { isValid: errors.length === 0, errors, warnings };
}

/**
 * Validate Sponsor Report
 */
export function validateSponsorReport(
  data: SponsorReportData,
  expectedMonth: string,
  expectedChapterName?: string
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];

  // 1. Validate chapter name if provided
  if (expectedChapterName && data.metadata.chapterName) {
    const chapterValidation = validateChapterName(
      data.metadata.chapterName,
      expectedChapterName
    );
    errors.push(...chapterValidation.errors);
    warnings.push(...chapterValidation.warnings);
  }

  // 2. Validate we have sponsorship records
  if (data.records.length === 0) {
    warnings.push({
      field: "records",
      message: "No sponsorship records found in Sponsor report.",
      severity: "warning",
    });
  }

  // 3. Validate records have required fields
  const missingSponsorNames = data.records.filter(
    (r) => !r.sponsorFirstName && !r.sponsorLastName
  );
  if (missingSponsorNames.length > 0) {
    warnings.push({
      field: "sponsorName",
      message: `${missingSponsorNames.length} records are missing sponsor names`,
      severity: "warning",
    });
  }

  // 4. Check application dates fall within expected period
  const recordsInMonth = data.records.filter((r) => {
    const month = parseDateToMonth(r.applicationDate);
    return month === expectedMonth;
  });

  if (data.records.length > 0 && recordsInMonth.length === 0) {
    warnings.push({
      field: "applicationDates",
      message: `No sponsorship records found for the selected month (${expectedMonth}). Records may be from other periods.`,
      severity: "warning",
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Validate all reports together
 */
export function validateImportFiles(
  palmsData: PalmsReportData,
  slipsData: SlipsAuditData | null,
  sponsorData: SponsorReportData | null,
  expectedMonth: string,
  expectedChapterName?: string
): ValidationResult {
  const allErrors: ValidationError[] = [];
  const allWarnings: ValidationError[] = [];

  // Validate PALMS (required)
  const palmsValidation = validatePalmsReport(
    palmsData,
    expectedMonth,
    expectedChapterName
  );
  allErrors.push(
    ...palmsValidation.errors.map((e) => ({
      ...e,
      field: `PALMS: ${e.field}`,
    }))
  );
  allWarnings.push(
    ...palmsValidation.warnings.map((w) => ({
      ...w,
      field: `PALMS: ${w.field}`,
    }))
  );

  // Validate Slips if provided
  if (slipsData) {
    const slipsValidation = validateSlipsReport(
      slipsData,
      expectedMonth,
      expectedChapterName
    );
    allErrors.push(
      ...slipsValidation.errors.map((e) => ({
        ...e,
        field: `Slips: ${e.field}`,
      }))
    );
    allWarnings.push(
      ...slipsValidation.warnings.map((w) => ({
        ...w,
        field: `Slips: ${w.field}`,
      }))
    );
  }

  // Validate Sponsor if provided
  if (sponsorData) {
    const sponsorValidation = validateSponsorReport(
      sponsorData,
      expectedMonth,
      expectedChapterName
    );
    allErrors.push(
      ...sponsorValidation.errors.map((e) => ({
        ...e,
        field: `Sponsor: ${e.field}`,
      }))
    );
    allWarnings.push(
      ...sponsorValidation.warnings.map((w) => ({
        ...w,
        field: `Sponsor: ${w.field}`,
      }))
    );
  }

  return {
    isValid: allErrors.length === 0,
    errors: allErrors,
    warnings: allWarnings,
  };
}

/**
 * Simple string similarity calculation (Dice coefficient)
 */
function calculateSimilarity(s1: string, s2: string): number {
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return 0;

  const bigrams1 = new Set<string>();
  for (let i = 0; i < s1.length - 1; i++) {
    bigrams1.add(s1.substring(i, i + 2));
  }

  let matches = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bigram = s2.substring(i, i + 2);
    if (bigrams1.has(bigram)) {
      matches++;
    }
  }

  return (2 * matches) / (s1.length - 1 + s2.length - 1);
}
