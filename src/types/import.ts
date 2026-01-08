/**
 * Import Types for BNI Connect Excel Report Parsing
 */

export type BniReportType = "PALMS" | "SLIPS_AUDIT" | "SPONSOR";

export interface ReportDetectionResult {
  type: BniReportType | null;
  confidence: "high" | "medium" | "low";
  headerRow: number;
  dataStartRow: number;
  metadata?: {
    chapterName?: string;
    dateFrom?: string;
    dateTo?: string;
  };
}

/**
 * PALMS Report parsed data (monthly aggregate)
 */
export interface PalmsReportRow {
  firstName: string;
  lastName: string;
  fullName: string; // Combined for matching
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
  rawRow: Record<string, unknown>;
}

export interface PalmsReportData {
  type: "PALMS";
  metadata: {
    chapterName: string;
    dateFrom: string;
    dateTo: string;
    headerRow: number;
  };
  members: PalmsReportRow[];
  totalRows: number;
}

/**
 * Slips Audit Report parsed data (transaction-level)
 */
export interface SlipsAuditRow {
  fromName: string;
  toName: string;
  dateSubmitted: string;
  slipType: "Referral" | "One-to-One" | "CEU" | string;
  businessName?: string;
  insideOutside: "Inside" | "Outside" | string;
  tyfcbAmount: number;
  tyfcbCurrency: string;
  ceuCredits: number;
  rawRow: Record<string, unknown>;
}

export interface SlipsAuditAggregated {
  memberName: string;
  referralsGiven: number;
  referralsGivenInside: number;
  referralsGivenOutside: number;
  oneToOnes: number;
  ceus: number;
  tyfcbReceived: number;
}

export interface SlipsAuditData {
  type: "SLIPS_AUDIT";
  metadata: {
    chapterName: string;
    dateFrom: string;
    dateTo: string;
    headerRow: number;
  };
  transactions: SlipsAuditRow[];
  aggregatedByMember: SlipsAuditAggregated[];
  totalRows: number;
}

/**
 * Sponsor Report parsed data
 */
export interface SponsorReportRow {
  sponsorFirstName: string;
  sponsorLastName: string;
  sponsorFullName: string;
  memberedFirstName: string;
  memberedLastName: string;
  memberedFullName: string;
  applicationDate: string;
  totalMembersSponsored: number;
  rawRow: Record<string, unknown>;
}

export interface SponsorAggregated {
  sponsorName: string;
  sponsorshipsInPeriod: number;
}

export interface SponsorReportData {
  type: "SPONSOR";
  metadata: {
    chapterName: string;
    headerRow: number;
  };
  records: SponsorReportRow[];
  aggregatedByMember: SponsorAggregated[];
  totalRows: number;
}

export type ParsedReportData = PalmsReportData | SlipsAuditData | SponsorReportData;

/**
 * Member matching types
 */
export type MatchConfidence = "exact" | "fuzzy" | "no_match";

export interface MemberMatch {
  inputName: string;
  memberId: string | null;
  memberName: string | null;
  confidence: MatchConfidence;
  score: number; // 0-100 similarity score
  suggestions?: Array<{
    memberId: string;
    memberName: string;
    score: number;
  }>;
}

export interface MatchResult {
  matched: MemberMatch[];
  unmatched: MemberMatch[];
  matchRate: number;
}

/**
 * Import processing types
 */
export interface ImportPreviewResult {
  reportType: BniReportType;
  reportMonth: string;
  weeksInPeriod: number;
  memberMatches: MatchResult;
  validationWarnings: string[];
  validationErrors: string[];
  isValid: boolean; // true if no validation errors
  fileInfo: {
    palmsChapterName?: string;
    palmsDateRange?: string;
    slipsTransactionCount?: number;
    sponsorRecordCount?: number;
  };
  sampleData: Array<Record<string, unknown>>;
  expectedChanges: {
    newRecords: number;
    updatedRecords: number;
  };
}

export interface ImportResult {
  success: boolean;
  importBatchId: string;
  reportMonth: string;
  membersProcessed: number;
  membersMatched: number;
  membersUnmatched: number;
  unmatchedNames: string[];
  dataImported: {
    fromPalms: number;
    fromSlips: number;
    sponsorsUpdated: number;
  };
  scoresRecalculated: number;
  errors: string[];
}

/**
 * Import request types
 */
export interface ImportRequest {
  palmsFile: File;
  slipsFile?: File;
  sponsorFile?: File;
  reportMonth: string; // "2024-12" format
  weeksInPeriod: number;
}
