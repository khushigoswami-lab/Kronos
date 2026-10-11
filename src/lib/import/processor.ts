/**
 * Import Processor
 *
 * Orchestrates the complete import flow:
 * 1. Parse Excel files
 * 2. Match members to database
 * 3. Calculate derived values
 * 4. Upsert raw_activity_data
 * 5. Trigger score recalculation
 */

import { prisma } from "@/lib/prisma";
import { ReportType, ImportSource, Prisma } from "@prisma/client";
import type {
  ImportResult,
  ImportPreviewResult,
  PalmsReportData,
  SlipsAuditData,
  SponsorReportData,
  MatchResult,
} from "@/types/import";
import { parseExcelBuffer } from "./excel-parser";
import { parsePdfBuffer, type PdfPalmsRow } from "./pdf-parser";
import { parseHtmlPalmsReport, parseHtmlSponsorReport, isHtmlContent } from "./html-parser";
import { MemberMatcher } from "./member-matcher";
import { normalizeName } from "./fuzzy-match";
import { validateImportFiles, validateChapterName, type ValidationError } from "./validator";
import { parseDateToMonth } from "./report-types";
import { recalculateAllScores } from "@/lib/scoring/calculator";
import { resolveBniConnectChapterName } from "@/lib/bni-connect-chapter-name";

export interface ProcessorInput {
  chapterId: string;
  reportMonth: string; // "2024-12" format
  weeksInPeriod: number;
  userId: string;
  palmsBuffer: ArrayBuffer;
  slipsBuffer?: ArrayBuffer;
  sponsorBuffer?: ArrayBuffer;
}

export type PreviewInput = Omit<ProcessorInput, "userId">;

/**
 * Generate a preview of import results without committing
 */
export async function generateImportPreview(
  input: PreviewInput
): Promise<ImportPreviewResult> {
  const warnings: string[] = [];
  const errors: string[] = [];

  // Parse PALMS report (required) - check if HTML or Excel format
  let palmsData: PalmsReportData;

  if (isHtmlContent(input.palmsBuffer)) {
    // HTML content from BNI automation "View on screen" mode
    const htmlContent = new TextDecoder().decode(input.palmsBuffer);
    const htmlResult = parseHtmlPalmsReport(htmlContent);
    if (!htmlResult.success || !htmlResult.data) {
      throw new Error(htmlResult.error || "Failed to parse HTML PALMS report");
    }
    warnings.push(...htmlResult.warnings);
    palmsData = htmlResult.data;
  } else {
    // Excel format
    const palmsResult = parseExcelBuffer(input.palmsBuffer);
    if (!palmsResult.success || !palmsResult.data) {
      throw new Error(palmsResult.error || "Failed to parse PALMS report");
    }

    if (palmsResult.data.type !== "PALMS") {
      throw new Error("Expected PALMS report but got: " + palmsResult.data.type);
    }
    warnings.push(...palmsResult.warnings);
    palmsData = palmsResult.data as PalmsReportData;
  }

  // Parse Slips Audit if provided
  // Note: HTML Slips Audit from BNI automation contains single-meeting attendance data
  // (not transaction-level). It uses parseHtmlPalmsReport since the format is similar.
  let slipsData: SlipsAuditData | null = null;
  if (input.slipsBuffer) {
    if (isHtmlContent(input.slipsBuffer)) {
      // HTML Slips Audit contains attendance for a single meeting
      // For now, skip HTML slips audit processing - it's weekly data not monthly aggregates
      warnings.push("HTML Slips Audit processing not yet implemented - use Excel format for slips data");
    } else {
      // Excel format (transaction-level data)
      const slipsResult = parseExcelBuffer(input.slipsBuffer);
      if (slipsResult.success && slipsResult.data?.type === "SLIPS_AUDIT") {
        slipsData = slipsResult.data as SlipsAuditData;
        warnings.push(...slipsResult.warnings);
      } else {
        warnings.push("Failed to parse Slips Audit report: " + slipsResult.error);
      }
    }
  }

  // Parse Sponsor report if provided
  let sponsorData: SponsorReportData | null = null;
  if (input.sponsorBuffer) {
    if (isHtmlContent(input.sponsorBuffer)) {
      // HTML content from BNI automation "View on screen" mode
      const htmlContent = new TextDecoder().decode(input.sponsorBuffer);
      const htmlResult = parseHtmlSponsorReport(htmlContent);
      if (htmlResult.success && htmlResult.data) {
        sponsorData = htmlResult.data;
        warnings.push(...htmlResult.warnings);
      } else {
        warnings.push("Failed to parse HTML Sponsor report: " + htmlResult.error);
      }
    } else {
      // Excel format
      const sponsorResult = parseExcelBuffer(input.sponsorBuffer);
      if (sponsorResult.success && sponsorResult.data?.type === "SPONSOR") {
        sponsorData = sponsorResult.data as SponsorReportData;
        warnings.push(...sponsorResult.warnings);
      } else {
        warnings.push("Failed to parse Sponsor report: " + sponsorResult.error);
      }
    }
  }

  // Get chapter info for validation
  const chapter = await prisma.chapter.findUnique({
    where: { id: input.chapterId },
    select: { name: true },
  });

  // Validate all files
  const validation = validateImportFiles(
    palmsData,
    slipsData,
    sponsorData,
    input.reportMonth,
    chapter?.name
  );

  // Add validation errors and warnings
  errors.push(...validation.errors.map((e) => `${e.field}: ${e.message}`));
  warnings.push(...validation.warnings.map((w) => `${w.field}: ${w.message}`));

  // Get chapter members for matching
  const members = await prisma.member.findMany({
    where: { chapterId: input.chapterId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });

  const matcher = new MemberMatcher(members);

  // Match PALMS members
  const palmsMatch = matcher.matchFromPalms(palmsData.members);

  // Check for existing data
  const existingData = await prisma.rawActivityData.findMany({
    where: {
      chapterId: input.chapterId,
      reportMonth: input.reportMonth,
    },
    select: { memberId: true },
  });
  const existingMemberIds = new Set(existingData.map((d) => d.memberId));

  let newRecords = 0;
  let updatedRecords = 0;
  for (const match of palmsMatch.matched) {
    if (match.memberId) {
      if (existingMemberIds.has(match.memberId)) {
        updatedRecords++;
      } else {
        newRecords++;
      }
    }
  }

  // Sample data for preview
  const sampleData = palmsData.members.slice(0, 5).map((m) => ({
    name: m.fullName,
    attendance: `${m.presentCount}/${m.presentCount + m.absentCount}`,
    referrals: m.referralsGivenInside + m.referralsGivenOutside,
    oneToOnes: m.oneToOnes,
    tyfcb: m.tyfcbValue,
  }));

  // Build file info for display
  const fileInfo: ImportPreviewResult["fileInfo"] = {
    palmsChapterName: palmsData.metadata.chapterName || undefined,
    palmsDateRange: palmsData.metadata.dateFrom && palmsData.metadata.dateTo
      ? `${palmsData.metadata.dateFrom} to ${palmsData.metadata.dateTo}`
      : undefined,
    slipsTransactionCount: slipsData?.transactions.length,
    sponsorRecordCount: sponsorData?.records.length,
  };

  return {
    reportType: "PALMS",
    reportMonth: input.reportMonth,
    weeksInPeriod: input.weeksInPeriod,
    memberMatches: palmsMatch,
    validationWarnings: warnings,
    validationErrors: errors,
    isValid: validation.isValid,
    fileInfo,
    sampleData,
    expectedChanges: {
      newRecords,
      updatedRecords,
    },
  };
}

/**
 * Process and commit import data
 */
export async function processImport(input: ProcessorInput): Promise<ImportResult> {
  const errors: string[] = [];
  let scoresRecalculated = 0;

  // Parse PALMS report (required) - check if HTML or Excel format
  let palmsData: PalmsReportData;

  if (isHtmlContent(input.palmsBuffer)) {
    // HTML content from BNI automation "View on screen" mode
    const htmlContent = new TextDecoder().decode(input.palmsBuffer);
    const htmlResult = parseHtmlPalmsReport(htmlContent);
    if (!htmlResult.success || !htmlResult.data) {
      return {
        success: false,
        importBatchId: "",
        reportMonth: input.reportMonth,
        membersProcessed: 0,
        membersMatched: 0,
        membersUnmatched: 0,
        unmatchedNames: [],
        dataImported: { fromPalms: 0, fromSlips: 0, sponsorsUpdated: 0 },
        scoresRecalculated: 0,
        errors: [htmlResult.error || "Failed to parse HTML PALMS report"],
      };
    }
    palmsData = htmlResult.data;
  } else {
    // Excel format
    const palmsResult = parseExcelBuffer(input.palmsBuffer);
    if (!palmsResult.success || !palmsResult.data) {
      return {
        success: false,
        importBatchId: "",
        reportMonth: input.reportMonth,
        membersProcessed: 0,
        membersMatched: 0,
        membersUnmatched: 0,
        unmatchedNames: [],
        dataImported: { fromPalms: 0, fromSlips: 0, sponsorsUpdated: 0 },
        scoresRecalculated: 0,
        errors: [palmsResult.error || "Failed to parse PALMS report"],
      };
    }
    palmsData = palmsResult.data as PalmsReportData;
  }

  // Parse optional reports
  let slipsData: SlipsAuditData | null = null;
  if (input.slipsBuffer) {
    if (isHtmlContent(input.slipsBuffer)) {
      // HTML Slips Audit contains attendance for a single meeting only
      // Skip for now - use Excel format for full slips data
    } else {
      // Excel format (transaction-level data)
      const slipsResult = parseExcelBuffer(input.slipsBuffer);
      if (slipsResult.success && slipsResult.data?.type === "SLIPS_AUDIT") {
        slipsData = slipsResult.data as SlipsAuditData;
      }
    }
  }

  let sponsorData: SponsorReportData | null = null;
  if (input.sponsorBuffer) {
    if (isHtmlContent(input.sponsorBuffer)) {
      // HTML content from BNI automation "View on screen" mode
      const htmlContent = new TextDecoder().decode(input.sponsorBuffer);
      const htmlResult = parseHtmlSponsorReport(htmlContent);
      if (htmlResult.success && htmlResult.data) {
        sponsorData = htmlResult.data;
      }
    } else {
      // Excel format
      const sponsorResult = parseExcelBuffer(input.sponsorBuffer, {
        dateFilter: {
          from: input.reportMonth,
          to: input.reportMonth,
        },
      });
      if (sponsorResult.success && sponsorResult.data?.type === "SPONSOR") {
        sponsorData = sponsorResult.data as SponsorReportData;
      }
    }
  }

  // Get chapter info for validation
  const chapter = await prisma.chapter.findUnique({
    where: { id: input.chapterId },
    select: { name: true, membershipFee: true },
  });

  // Validate all files before proceeding
  const validation = validateImportFiles(
    palmsData,
    slipsData,
    sponsorData,
    input.reportMonth,
    chapter?.name
  );

  // Block import if there are validation errors
  if (!validation.isValid) {
    return {
      success: false,
      importBatchId: "",
      reportMonth: input.reportMonth,
      membersProcessed: 0,
      membersMatched: 0,
      membersUnmatched: 0,
      unmatchedNames: [],
      dataImported: { fromPalms: 0, fromSlips: 0, sponsorsUpdated: 0 },
      scoresRecalculated: 0,
      errors: validation.errors.map((e) => `${e.field}: ${e.message}`),
    };
  }

  // Get chapter members for matching
  const members = await prisma.member.findMany({
    where: { chapterId: input.chapterId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });

  const matcher = new MemberMatcher(members);

  // Match all members
  const palmsMatch = matcher.matchFromPalms(palmsData.members);
  const slipsMatch = slipsData
    ? matcher.matchFromSlips(slipsData.aggregatedByMember)
    : null;
  const sponsorMatch = sponsorData
    ? matcher.matchFromSponsors(sponsorData.aggregatedByMember)
    : null;

  // Create import batch
  const importBatch = await prisma.importBatch.create({
    data: {
      chapterId: input.chapterId,
      reportType: ReportType.MONTHLY,
      reportMonth: input.reportMonth,
      fileName: "PALMS_Report.xls",
      rowsTotal: palmsData.members.length,
      rowsSuccessful: palmsMatch.matched.length,
      rowsFailed: palmsMatch.unmatched.length,
      errors: palmsMatch.unmatched.length > 0
        ? palmsMatch.unmatched.map(m => ({ name: m.inputName, suggestions: m.suggestions }))
        : undefined,
      importedBy: input.userId,
    },
  });

  // Build slips lookup map (normalized name -> aggregated data)
  const slipsLookup = new Map<string, SlipsAuditData["aggregatedByMember"][0]>();
  if (slipsData) {
    for (const agg of slipsData.aggregatedByMember) {
      slipsLookup.set(normalizeName(agg.memberName), agg);
    }
  }

  // Build sponsor lookup map
  const sponsorLookup = new Map<string, number>();
  if (sponsorData) {
    for (const agg of sponsorData.aggregatedByMember) {
      sponsorLookup.set(normalizeName(agg.sponsorName), agg.sponsorshipsInPeriod);
    }
  }

  const membershipFee = Number(chapter?.membershipFee || 0);

  // Process each matched member
  let fromPalms = 0;
  let fromSlips = 0;
  let sponsorsUpdated = 0;

  for (const match of palmsMatch.matched) {
    if (!match.memberId) continue;

    // Find the PALMS row for this member
    const palmsRow = palmsData.members.find(
      (m) => normalizeName(m.fullName) === normalizeName(match.inputName)
    );
    if (!palmsRow) continue;

    // Get slips data if available
    const slipsRow = slipsLookup.get(normalizeName(match.inputName));

    // Get sponsor count
    const sponsorCount = sponsorLookup.get(normalizeName(match.inputName)) || 0;

    // Calculate total meetings
    const totalMeetings =
      palmsRow.presentCount +
      palmsRow.absentCount +
      palmsRow.lateCount +
      palmsRow.medicalCount +
      palmsRow.substituteCount;

    // Calculate attendance rate
    const attendedMeetings =
      palmsRow.presentCount + palmsRow.lateCount + palmsRow.substituteCount;
    const attendanceRate =
      totalMeetings > 0 ? (attendedMeetings / totalMeetings) * 100 : 0;

    // Combine referrals from PALMS and Slips
    let referralsGiven =
      palmsRow.referralsGivenInside + palmsRow.referralsGivenOutside;
    let oneToOnes = palmsRow.oneToOnes;
    let ceus = palmsRow.ceus;
    let tyfcbValue = palmsRow.tyfcbValue;

    if (slipsRow) {
      // Add slips data (current week not yet in PALMS)
      referralsGiven += slipsRow.referralsGiven;
      oneToOnes += slipsRow.oneToOnes;
      ceus += slipsRow.ceus;
      tyfcbValue += slipsRow.tyfcbReceived;
      fromSlips++;
    }

    // Upsert raw activity data
    await prisma.rawActivityData.upsert({
      where: {
        memberId_reportMonth_reportType: {
          memberId: match.memberId,
          reportMonth: input.reportMonth,
          reportType: ReportType.MONTHLY,
        },
      },
      create: {
        memberId: match.memberId,
        chapterId: input.chapterId,
        reportMonth: input.reportMonth,
        reportType: ReportType.MONTHLY,
        attendanceRate: new Prisma.Decimal(attendanceRate),
        attendanceCount: attendedMeetings,
        totalMeetings,
        referralsGiven,
        referralsReceived:
          palmsRow.referralsReceivedInside + palmsRow.referralsReceivedOutside,
        oneToOnes,
        weeksInPeriod: input.weeksInPeriod,
        ceus: new Prisma.Decimal(ceus),
        visitorsInvited: palmsRow.visitors,
        tyfcbValue: new Prisma.Decimal(tyfcbValue),
        sponsorships: sponsorCount,
        source: ImportSource.CSV_UPLOAD,
        importBatchId: importBatch.id,
        importedBy: input.userId,
        rawRowData: palmsRow.rawRow as Prisma.InputJsonValue,
      },
      update: {
        attendanceRate: new Prisma.Decimal(attendanceRate),
        attendanceCount: attendedMeetings,
        totalMeetings,
        referralsGiven,
        referralsReceived:
          palmsRow.referralsReceivedInside + palmsRow.referralsReceivedOutside,
        oneToOnes,
        weeksInPeriod: input.weeksInPeriod,
        ceus: new Prisma.Decimal(ceus),
        visitorsInvited: palmsRow.visitors,
        tyfcbValue: new Prisma.Decimal(tyfcbValue),
        sponsorships: sponsorCount,
        source: ImportSource.CSV_UPLOAD,
        importBatchId: importBatch.id,
        importedBy: input.userId,
        rawRowData: palmsRow.rawRow as Prisma.InputJsonValue,
      },
    });

    // Persist SLIPS_AUDIT row separately (raw weekly slip values, not merged
    // with PALMS). slide_83/84/85/86 read these; rules-based-counts mirrors them.
    // Upsert keyed by (memberId, reportMonth, SLIPS_AUDIT) — weekly re-imports
    // within the same month overwrite; month rollover creates a new row.
    if (slipsRow) {
      await prisma.rawActivityData.upsert({
        where: {
          memberId_reportMonth_reportType: {
            memberId: match.memberId,
            reportMonth: input.reportMonth,
            reportType: ReportType.SLIPS_AUDIT,
          },
        },
        create: {
          memberId: match.memberId,
          chapterId: input.chapterId,
          reportMonth: input.reportMonth,
          reportType: ReportType.SLIPS_AUDIT,
          attendanceRate: new Prisma.Decimal(0),
          attendanceCount: 0,
          totalMeetings: 0,
          referralsGiven: slipsRow.referralsGiven,
          referralsReceived: 0,
          oneToOnes: slipsRow.oneToOnes,
          weeksInPeriod: 1,
          ceus: new Prisma.Decimal(slipsRow.ceus),
          visitorsInvited: 0,
          tyfcbValue: new Prisma.Decimal(slipsRow.tyfcbReceived),
          sponsorships: 0,
          source: ImportSource.CSV_UPLOAD,
          importBatchId: importBatch.id,
          importedBy: input.userId,
          rawRowData: {
            slipsDateRange: slipsData?.metadata
              ? { dateFrom: slipsData.metadata.dateFrom, dateTo: slipsData.metadata.dateTo }
              : undefined,
          } as Prisma.InputJsonValue,
        },
        update: {
          referralsGiven: slipsRow.referralsGiven,
          oneToOnes: slipsRow.oneToOnes,
          ceus: new Prisma.Decimal(slipsRow.ceus),
          tyfcbValue: new Prisma.Decimal(slipsRow.tyfcbReceived),
          source: ImportSource.CSV_UPLOAD,
          importBatchId: importBatch.id,
          importedBy: input.userId,
          rawRowData: {
            slipsDateRange: slipsData?.metadata
              ? { dateFrom: slipsData.metadata.dateFrom, dateTo: slipsData.metadata.dateTo }
              : undefined,
          } as Prisma.InputJsonValue,
        },
      });
    }

    fromPalms++;
    if (sponsorCount > 0) sponsorsUpdated++;
  }

  // Trigger score recalculation for affected members
  try {
    const recalc = await recalculateAllScores(input.chapterId);
    scoresRecalculated = recalc.membersProcessed;
  } catch (error) {
    console.error("Score recalculation failed after import:", error);
    errors.push("Score recalculation failed after import");
  }

  return {
    success: true,
    importBatchId: importBatch.id,
    reportMonth: input.reportMonth,
    membersProcessed: palmsData.members.length,
    membersMatched: palmsMatch.matched.length,
    membersUnmatched: palmsMatch.unmatched.length,
    unmatchedNames: palmsMatch.unmatched.map((m) => m.inputName),
    dataImported: {
      fromPalms,
      fromSlips,
      sponsorsUpdated,
    },
    scoresRecalculated,
    errors,
  };
}

export interface PdfProcessorInput {
  chapterId: string;
  reportMonth: string;
  weeksInPeriod: number;
  userId: string;
  pdfBuffer: ArrayBuffer;
}

/**
 * Process PDF PALMS report and commit import data
 */
export async function processPdfImport(input: PdfProcessorInput): Promise<ImportResult> {
  const errors: string[] = [];

  // Parse PDF
  const pdfResult = await parsePdfBuffer(input.pdfBuffer);
  if (!pdfResult.success || !pdfResult.data) {
    return {
      success: false,
      importBatchId: "",
      reportMonth: input.reportMonth,
      membersProcessed: 0,
      membersMatched: 0,
      membersUnmatched: 0,
      unmatchedNames: [],
      dataImported: { fromPalms: 0, fromSlips: 0, sponsorsUpdated: 0 },
      scoresRecalculated: 0,
      errors: [pdfResult.error || "Failed to parse PDF"],
    };
  }

  const pdfRows = pdfResult.data.rows;

  // Convert PDF rows to PALMS format for matching
  const palmsMemberData = pdfRows.map((row: PdfPalmsRow) => ({
    fullName: `${row.firstName} ${row.lastName}`,
    presentCount: row.presentCount,
    absentCount: row.absentCount,
    lateCount: row.lateCount,
    medicalCount: row.medicalCount,
    substituteCount: row.substituteCount,
    referralsGivenInside: row.referralsGivenInside,
    referralsGivenOutside: row.referralsGivenOutside,
    referralsReceivedInside: row.referralsReceivedInside,
    referralsReceivedOutside: row.referralsReceivedOutside,
    visitors: row.visitors,
    oneToOnes: row.oneToOnes,
    tyfcbValue: row.tyfcbValue,
    ceus: row.ceus,
    rawRow: row as unknown as Record<string, unknown>,
  }));

  // Get chapter members for matching
  const members = await prisma.member.findMany({
    where: { chapterId: input.chapterId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });

  const matcher = new MemberMatcher(members);
  const palmsMatch = matcher.matchFromPalms(palmsMemberData);

  // Create import batch
  const importBatch = await prisma.importBatch.create({
    data: {
      chapterId: input.chapterId,
      reportType: ReportType.MONTHLY,
      reportMonth: input.reportMonth,
      fileName: "PALMS_Report.pdf",
      rowsTotal: pdfRows.length,
      rowsSuccessful: palmsMatch.matched.length,
      rowsFailed: palmsMatch.unmatched.length,
      errors: palmsMatch.unmatched.length > 0
        ? palmsMatch.unmatched.map(m => ({ name: m.inputName, suggestions: m.suggestions }))
        : undefined,
      importedBy: input.userId,
    },
  });

  let fromPalms = 0;

  // Process each matched member
  for (const match of palmsMatch.matched) {
    if (!match.memberId) continue;

    // Find the PDF row for this member
    const pdfRow = palmsMemberData.find(
      (m) => normalizeName(m.fullName) === normalizeName(match.inputName)
    );
    if (!pdfRow) continue;

    // Calculate total meetings
    const totalMeetings =
      pdfRow.presentCount +
      pdfRow.absentCount +
      pdfRow.lateCount +
      pdfRow.medicalCount +
      pdfRow.substituteCount;

    // Calculate attendance rate
    const attendedMeetings =
      pdfRow.presentCount + pdfRow.lateCount + pdfRow.substituteCount;
    const attendanceRate =
      totalMeetings > 0 ? (attendedMeetings / totalMeetings) * 100 : 0;

    // Upsert raw activity data
    await prisma.rawActivityData.upsert({
      where: {
        memberId_reportMonth_reportType: {
          memberId: match.memberId,
          reportMonth: input.reportMonth,
          reportType: ReportType.MONTHLY,
        },
      },
      create: {
        memberId: match.memberId,
        chapterId: input.chapterId,
        reportMonth: input.reportMonth,
        reportType: ReportType.MONTHLY,
        attendanceRate: new Prisma.Decimal(attendanceRate),
        attendanceCount: attendedMeetings,
        totalMeetings,
        referralsGiven: pdfRow.referralsGivenInside + pdfRow.referralsGivenOutside,
        referralsReceived: pdfRow.referralsReceivedInside + pdfRow.referralsReceivedOutside,
        oneToOnes: pdfRow.oneToOnes,
        weeksInPeriod: input.weeksInPeriod,
        ceus: new Prisma.Decimal(pdfRow.ceus),
        visitorsInvited: pdfRow.visitors,
        tyfcbValue: new Prisma.Decimal(pdfRow.tyfcbValue),
        sponsorships: 0,
        source: ImportSource.PDF_UPLOAD,
        importBatchId: importBatch.id,
        importedBy: input.userId,
        rawRowData: pdfRow.rawRow as unknown as Prisma.InputJsonValue,
      },
      update: {
        attendanceRate: new Prisma.Decimal(attendanceRate),
        attendanceCount: attendedMeetings,
        totalMeetings,
        referralsGiven: pdfRow.referralsGivenInside + pdfRow.referralsGivenOutside,
        referralsReceived: pdfRow.referralsReceivedInside + pdfRow.referralsReceivedOutside,
        oneToOnes: pdfRow.oneToOnes,
        weeksInPeriod: input.weeksInPeriod,
        ceus: new Prisma.Decimal(pdfRow.ceus),
        visitorsInvited: pdfRow.visitors,
        tyfcbValue: new Prisma.Decimal(pdfRow.tyfcbValue),
        source: ImportSource.PDF_UPLOAD,
        importBatchId: importBatch.id,
        importedBy: input.userId,
        rawRowData: pdfRow.rawRow as unknown as Prisma.InputJsonValue,
      },
    });

    fromPalms++;
  }

  let scoresRecalculated = fromPalms;
  try {
    const recalc = await recalculateAllScores(input.chapterId);
    scoresRecalculated = recalc.membersProcessed;
  } catch (error) {
    console.error("Score recalculation failed after PDF import:", error);
    errors.push("Score recalculation failed after PDF import");
  }

  return {
    success: true,
    importBatchId: importBatch.id,
    reportMonth: input.reportMonth,
    membersProcessed: pdfRows.length,
    membersMatched: palmsMatch.matched.length,
    membersUnmatched: palmsMatch.unmatched.length,
    unmatchedNames: palmsMatch.unmatched.map((m) => m.inputName),
    dataImported: {
      fromPalms,
      fromSlips: 0,
      sponsorsUpdated: 0,
    },
    scoresRecalculated,
    errors,
  };
}

export interface SponsorPreviewInput {
  chapterId: string;
  reportMonth: string;
  sponsorBuffer: ArrayBuffer;
}

/**
 * Generate preview for standalone Sponsor report upload
 */
export async function generateSponsorPreview(
  input: SponsorPreviewInput
): Promise<ImportPreviewResult> {
  const warnings: string[] = [];
  const errors: string[] = [];

  if (!isHtmlContent(input.sponsorBuffer)) {
    warnings.push("Excel sponsor reports may contain only a period's recruits. Lifetime sponsorship totals are preserved; only monthly sponsorships are imported.");
  }

  let sponsorData: SponsorReportData | null = null;
  if (isHtmlContent(input.sponsorBuffer)) {
    const htmlContent = new TextDecoder().decode(input.sponsorBuffer);
    const htmlResult = parseHtmlSponsorReport(htmlContent);
    if (!htmlResult.success || !htmlResult.data) {
      return {
        reportType: "SPONSOR",
        reportMonth: input.reportMonth,
        weeksInPeriod: 4,
        memberMatches: { matched: [], unmatched: [], matchRate: 0 },
        validationWarnings: warnings,
        validationErrors: [htmlResult.error || "Failed to parse HTML Sponsor report"],
        isValid: false,
        fileInfo: {},
        sampleData: [],
        expectedChanges: { newRecords: 0, updatedRecords: 0 },
      };
    }
    sponsorData = htmlResult.data;
    warnings.push(...htmlResult.warnings);
  } else {
    const sponsorResult = parseExcelBuffer(input.sponsorBuffer, {
      dateFilter: { from: input.reportMonth, to: input.reportMonth },
    });
    if (!sponsorResult.success || !sponsorResult.data || sponsorResult.data.type !== "SPONSOR") {
      return {
        reportType: "SPONSOR",
        reportMonth: input.reportMonth,
        weeksInPeriod: 4,
        memberMatches: { matched: [], unmatched: [], matchRate: 0 },
        validationWarnings: warnings,
        validationErrors: [sponsorResult.error || "Failed to parse Sponsor report"],
        isValid: false,
        fileInfo: {},
        sampleData: [],
        expectedChanges: { newRecords: 0, updatedRecords: 0 },
      };
    }
    sponsorData = sponsorResult.data as SponsorReportData;
    warnings.push(...sponsorResult.warnings);
  }

  const chapter = await prisma.chapter.findUnique({
    where: { id: input.chapterId },
    select: {
      name: true,
      bniCredential: { select: { bniConnectChapterName: true } },
    },
  });

  if (sponsorData.metadata.chapterName && chapter?.name) {
    const expectedChapterName = resolveBniConnectChapterName(
      chapter.name,
      chapter.bniCredential?.bniConnectChapterName
    );
    const validation = validateChapterName(
      sponsorData.metadata.chapterName,
      expectedChapterName
    );
    if (!validation.isValid) {
      const errMsgs = validation.errors.map((e) => e.message);
      errors.push(...(errMsgs.length > 0 ? errMsgs : ["Chapter name mismatch in sponsor report"]));
    }
  }

  if (sponsorData.aggregatedByMember.length === 0) {
    errors.push("No recognized sponsor groups in the report");
  }

  const members = await prisma.member.findMany({
    where: { chapterId: input.chapterId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });

  const matcher = new MemberMatcher(members);
  const sponsorMatch = matcher.matchFromSponsors(sponsorData.aggregatedByMember);

  return {
    reportType: "SPONSOR",
    reportMonth: input.reportMonth,
    weeksInPeriod: 4,
    memberMatches: sponsorMatch,
    validationWarnings: warnings,
    validationErrors: errors,
    isValid: errors.length === 0,
    fileInfo: {
      sponsorRecordCount: sponsorData.records.length,
    },
    sampleData: sponsorData.records.slice(0, 10).map((r) => ({
      sponsorName: r.sponsorName,
      sponsoredName: r.sponsoredName,
      applicationDate: r.applicationDate,
      sponsoredChapter: r.sponsoredChapter,
    })),
    expectedChanges: {
      newRecords: 0,
      updatedRecords: sponsorMatch.matched.length,
    },
  };
}

export interface SponsorProcessorInput {
  chapterId: string;
  reportMonth: string;
  userId: string;
  sponsorBuffer: ArrayBuffer;
  fileName?: string;
}

/**
 * Process standalone Sponsor report upload and update activity data and scores
 */
export async function processSponsorImport(
  input: SponsorProcessorInput
): Promise<ImportResult & { warnings?: string[] }> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const hasLifetimeTotals = isHtmlContent(input.sponsorBuffer);
  if (!hasLifetimeTotals) {
    warnings.push("Excel sponsor reports may contain only a period's recruits. Lifetime sponsorship totals are preserved; only monthly sponsorships are imported.");
  }

  let sponsorData: SponsorReportData | null = null;
  if (isHtmlContent(input.sponsorBuffer)) {
    const htmlContent = new TextDecoder().decode(input.sponsorBuffer);
    const htmlResult = parseHtmlSponsorReport(htmlContent);
    if (!htmlResult.success || !htmlResult.data) {
      return {
        success: false,
        importBatchId: "",
        reportMonth: input.reportMonth,
        membersProcessed: 0,
        membersMatched: 0,
        membersUnmatched: 0,
        unmatchedNames: [],
        dataImported: { fromPalms: 0, fromSlips: 0, sponsorsUpdated: 0 },
        scoresRecalculated: 0,
        errors: [htmlResult.error || "Failed to parse HTML Sponsor report"],
      };
    }
    sponsorData = htmlResult.data;
    warnings.push(...htmlResult.warnings);
  } else {
    const sponsorResult = parseExcelBuffer(input.sponsorBuffer, {
      dateFilter: { from: input.reportMonth, to: input.reportMonth },
    });
    if (!sponsorResult.success || !sponsorResult.data || sponsorResult.data.type !== "SPONSOR") {
      return {
        success: false,
        importBatchId: "",
        reportMonth: input.reportMonth,
        membersProcessed: 0,
        membersMatched: 0,
        membersUnmatched: 0,
        unmatchedNames: [],
        dataImported: { fromPalms: 0, fromSlips: 0, sponsorsUpdated: 0 },
        scoresRecalculated: 0,
        errors: [sponsorResult.error || "Failed to parse Sponsor report"],
      };
    }
    sponsorData = sponsorResult.data as SponsorReportData;
    warnings.push(...sponsorResult.warnings);
  }

  const chapter = await prisma.chapter.findUnique({
    where: { id: input.chapterId },
    select: {
      name: true,
      bniCredential: { select: { bniConnectChapterName: true } },
    },
  });

  if (!chapter) {
    return {
      success: false,
      importBatchId: "",
      reportMonth: input.reportMonth,
      membersProcessed: 0,
      membersMatched: 0,
      membersUnmatched: 0,
      unmatchedNames: [],
      dataImported: { fromPalms: 0, fromSlips: 0, sponsorsUpdated: 0 },
      scoresRecalculated: 0,
      errors: ["Chapter not found"],
    };
  }

  if (sponsorData.metadata.chapterName && chapter.name) {
    const expectedChapterName = resolveBniConnectChapterName(
      chapter.name,
      chapter.bniCredential?.bniConnectChapterName
    );
    const validation = validateChapterName(
      sponsorData.metadata.chapterName,
      expectedChapterName
    );
    if (!validation.isValid) {
      const errMsgs = validation.errors.map((e) => e.message);
      return {
        success: false,
        importBatchId: "",
        reportMonth: input.reportMonth,
        membersProcessed: 0,
        membersMatched: 0,
        membersUnmatched: 0,
        unmatchedNames: [],
        dataImported: { fromPalms: 0, fromSlips: 0, sponsorsUpdated: 0 },
        scoresRecalculated: 0,
        errors: errMsgs.length > 0 ? errMsgs : ["Chapter name mismatch in sponsor report"],
      };
    }
  }

  if (sponsorData.aggregatedByMember.length === 0) {
    return {
      success: false,
      importBatchId: "",
      reportMonth: input.reportMonth,
      membersProcessed: 0,
      membersMatched: 0,
      membersUnmatched: 0,
      unmatchedNames: [],
      dataImported: { fromPalms: 0, fromSlips: 0, sponsorsUpdated: 0 },
      scoresRecalculated: 0,
      errors: ["No recognized sponsor groups in the report"],
    };
  }

  const members = await prisma.member.findMany({
    where: { chapterId: input.chapterId, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true },
  });

  const matcher = new MemberMatcher(members);
  const sponsorPerMonth = new Map<string, Map<string, number>>();
  const sponsorLifetime = new Map<string, number>();

  for (const record of sponsorData.records) {
    const normalizedName = normalizeName(record.sponsorName);
    const month = record.applicationDate
      ? (parseDateToMonth(record.applicationDate) || record.applicationDate.substring(0, 7))
      : input.reportMonth;

    if (!sponsorPerMonth.has(normalizedName)) {
      sponsorPerMonth.set(normalizedName, new Map());
    }
    const monthMap = sponsorPerMonth.get(normalizedName)!;
    monthMap.set(month, (monthMap.get(month) || 0) + 1);
  }

  for (const agg of sponsorData.aggregatedByMember) {
    const normalizedName = normalizeName(agg.sponsorName);
    sponsorLifetime.set(normalizedName, agg.sponsorshipsInPeriod);
  }

  let membersUpdated = 0;
  const unmatchedSponsors: string[] = [];

  const importBatch = await prisma.importBatch.create({
    data: {
      chapterId: input.chapterId,
      reportType: ReportType.MONTHLY,
      reportMonth: input.reportMonth,
      fileName: input.fileName || "Sponsor_Report.xlsx",
      rowsTotal: sponsorData.records.length,
      rowsSuccessful: 0,
      rowsFailed: 0,
      importedBy: input.userId,
    },
  });

  for (const [normalizedName, lifetimeCount] of sponsorLifetime.entries()) {
    const sponsorName =
      sponsorData.aggregatedByMember.find(
        (a) => normalizeName(a.sponsorName) === normalizedName
      )?.sponsorName || normalizedName;

    const matchResult = matcher.matchName(sponsorName);

    if (!matchResult.memberId) {
      unmatchedSponsors.push(sponsorName);
      continue;
    }

    const monthCounts = sponsorPerMonth.get(normalizedName);
    if (monthCounts) {
      for (const [month, count] of monthCounts.entries()) {
        const existingMonthRow = await prisma.rawActivityData.findFirst({
          where: {
            memberId: matchResult.memberId,
            reportMonth: month,
            reportType: ReportType.MONTHLY,
          },
          select: { id: true },
        });

        if (existingMonthRow) {
          await prisma.rawActivityData.update({
            where: { id: existingMonthRow.id },
            data: { sponsorships: count },
          });
        } else {
          await prisma.rawActivityData.create({
            data: {
              memberId: matchResult.memberId,
              chapterId: input.chapterId,
              reportMonth: month,
              reportType: ReportType.MONTHLY,
              attendanceRate: new Prisma.Decimal(0),
              attendanceCount: 0,
              totalMeetings: 0,
              referralsGiven: 0,
              referralsReceived: 0,
              oneToOnes: 0,
              weeksInPeriod: 4,
              ceus: new Prisma.Decimal(0),
              visitorsInvited: 0,
              tyfcbValue: new Prisma.Decimal(0),
              sponsorships: count,
              source: ImportSource.MANUAL,
              importBatchId: importBatch.id,
              importedBy: input.userId,
              rawRowData: hasLifetimeTotals && month === input.reportMonth ? { lifetimeSponsorships: lifetimeCount } : {},
            },
          });
        }
      }
    }

    if (!hasLifetimeTotals) {
      membersUpdated++;
      continue;
    }

    const existing = await prisma.rawActivityData.findFirst({
      where: { memberId: matchResult.memberId, reportMonth: input.reportMonth, reportType: ReportType.MONTHLY },
      select: { id: true, rawRowData: true },
    });

    if (existing) {
      const currentRaw = (existing.rawRowData as Record<string, unknown>) || {};
      const retained = currentRaw.lifetimeSponsorships;
      const retainedCount = typeof retained === "number" || (typeof retained === "string" && retained.trim() !== "")
        ? Number(retained)
        : null;
      if (retained !== null && retained !== undefined &&
          (retainedCount === null || !Number.isSafeInteger(retainedCount) || retainedCount < 0)) {
        warnings.push(`Unexpected lifetime sponsorship data for ${sponsorName}; the stored data is preserved.`);
      } else if (retainedCount !== null && retainedCount > lifetimeCount) {
        warnings.push(`Lifetime sponsorship total preserved for ${sponsorName}: the report total is lower than the stored total.`);
      } else {
        const lifetimeUpdate = await prisma.rawActivityData.updateMany({
          where: {
            id: existing.id,
            rawRowData: { equals: existing.rawRowData === null ? Prisma.AnyNull : existing.rawRowData },
          },
          data: {
            rawRowData: { ...currentRaw, lifetimeSponsorships: lifetimeCount },
          },
        });
        if (lifetimeUpdate.count === 0) {
          warnings.push(`Lifetime sponsorship data changed during import for ${sponsorName}; the newer data is preserved.`);
        }
      }
    } else {
      await prisma.rawActivityData.create({
        data: {
          memberId: matchResult.memberId,
          chapterId: input.chapterId,
          reportMonth: input.reportMonth,
          reportType: ReportType.MONTHLY,
          attendanceRate: new Prisma.Decimal(0),
          attendanceCount: 0,
          totalMeetings: 0,
          referralsGiven: 0,
          referralsReceived: 0,
          oneToOnes: 0,
          weeksInPeriod: 4,
          ceus: new Prisma.Decimal(0),
          visitorsInvited: 0,
          tyfcbValue: new Prisma.Decimal(0),
          sponsorships: monthCounts?.get(input.reportMonth) ?? 0,
          source: ImportSource.MANUAL,
          importBatchId: importBatch.id,
          importedBy: input.userId,
          rawRowData: { lifetimeSponsorships: lifetimeCount },
        },
      });
    }

    membersUpdated++;
  }

  await prisma.importBatch.update({
    where: { id: importBatch.id },
    data: {
      rowsSuccessful: membersUpdated,
      rowsFailed: unmatchedSponsors.length,
      errors: unmatchedSponsors.length > 0
        ? unmatchedSponsors.map((name) => ({ name, error: "Member not matched" }))
        : undefined,
    },
  });

  let scoresRecalculated = 0;
  try {
    const recalcResult = await recalculateAllScores(input.chapterId);
    scoresRecalculated = recalcResult.membersProcessed;
  } catch (error) {
    console.error("Score recalculation failed after sponsor import:", error);
    errors.push("Failed to recalculate scores after sponsor import");
  }

  return {
    success: true,
    importBatchId: importBatch.id,
    reportMonth: input.reportMonth,
    membersProcessed: sponsorData.aggregatedByMember.length,
    membersMatched: membersUpdated,
    membersUnmatched: unmatchedSponsors.length,
    unmatchedNames: unmatchedSponsors,
    dataImported: {
      fromPalms: 0,
      fromSlips: 0,
      sponsorsUpdated: membersUpdated,
    },
    scoresRecalculated,
    errors,
    warnings,
  };
}

