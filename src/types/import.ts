/**
 * Import Types for BNI Connect Excel Report Parsing
 */

export type BniReportType =
  | "PALMS"
  | "SLIPS_AUDIT"
  | "SPONSOR"
  | "VISITOR"
  | "CHAPTER_ROSTER"
  | "MEMBER_TRAINING";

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
    // Slips Audit reports include a status (Draft / Complete) parsed from
    // the `<!-- Status: ... -->` HTML comment. Used to decide whether the
    // slip is in-progress (cache as slipsDraft) or finalized (PALMS owns it).
    status?: string;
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
 * Each record represents a sponsor -> sponsored member relationship
 */
export interface SponsorReportRow {
  // Sponsor info (use sponsorName for display, firstName/lastName if available)
  sponsorName: string;           // Full name of the sponsor
  sponsorFirstName?: string;     // Optional: first name (Excel parser)
  sponsorLastName?: string;      // Optional: last name (Excel parser)

  // Sponsored member info (use sponsoredName for display, firstName/lastName if available)
  sponsoredName: string;         // Full name of the sponsored member
  sponsoredFirstName?: string;   // Optional: first name (Excel parser)
  sponsoredLastName?: string;    // Optional: last name (Excel parser)

  // Sponsorship details
  sponsoredRegion?: string;      // Region where sponsored member joined
  sponsoredChapter?: string;     // Chapter where sponsored member joined
  applicationDate: string;       // Date sponsored member applied (DD/MM/YY)
  totalMembersSponsored?: number; // Total members sponsored (from Excel)

  rawRow: Record<string, unknown>;
}

export interface SponsorAggregated {
  sponsorName: string;
  totalSponsored: number;        // Total members sponsored in period
  sponsorshipsInPeriod: number;  // Alias for totalSponsored (for processor compatibility)
}

export interface SponsorReportData {
  type: "SPONSOR";
  metadata: {
    chapterName: string;
    dateFrom?: string;
    dateTo?: string;
    headerRow: number;
  };
  records: SponsorReportRow[];
  aggregatedByMember: SponsorAggregated[];
  totalRows: number;
}

export type ParsedReportData = PalmsReportData | SlipsAuditData | SponsorReportData | VisitorReportData;

/**
 * Visitor Report parsed data
 */
export interface VisitorReportRow {
  visitDate: string;
  visitorName: string;
  profession?: string;
  invitedBy?: string;
  contactInfo?: string;
  rawRow: Record<string, unknown>;
}

export interface VisitorReportData {
  type: "VISITOR";
  metadata: {
    chapterName: string;
    dateFrom?: string;
    dateTo?: string;
    headerRow: number;
  };
  records: VisitorReportRow[];
  totalRows: number;
}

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
