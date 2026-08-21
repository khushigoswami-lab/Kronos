/**
 * VP Form Monitoring — aggregates profile-form completion metrics for the
 * Data Monitoring Dashboard (VP Validation System spec).
 */

export const REQUIRED_PROFILE_FIELDS = [
  "displayFirstName",
  "displayLastName",
  "companyName",
  "presentingCategory",
] as const;

export type RequiredProfileField = (typeof REQUIRED_PROFILE_FIELDS)[number];

export interface MemberProfileRow {
  memberId: string;
  memberName: string;
  company: string;
  bniFirstName: string;
  bniLastName: string;
  hasProfileLink: boolean;
  displayFirstName: string | null;
  displayLastName: string | null;
  companyName: string | null;
  presentingCategory: string | null;
  latestSubmissionStatus: "PENDING" | "APPROVED" | "REJECTED" | null;
}

export interface FormMonitoringMetrics {
  totalFormsSent: number;
  totalFormsCompleted: number;
  pendingForms: number;
  missingDataRecords: number;
  submissionCompletionPercent: number;
  nameMismatchCount: number;
}

export interface MissingDataMember {
  memberId: string;
  name: string;
  company: string;
  missingFields: RequiredProfileField[];
}

export interface NameMismatchMember {
  memberId: string;
  name: string;
  company: string;
  bniName: string;
  displayName: string;
}

function isNonEmpty(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function getMissingFields(profile: Pick<
  MemberProfileRow,
  "displayFirstName" | "displayLastName" | "companyName" | "presentingCategory"
>): RequiredProfileField[] {
  const missing: RequiredProfileField[] = [];
  if (!isNonEmpty(profile.displayFirstName)) missing.push("displayFirstName");
  if (!isNonEmpty(profile.displayLastName)) missing.push("displayLastName");
  if (!isNonEmpty(profile.companyName)) missing.push("companyName");
  if (!isNonEmpty(profile.presentingCategory)) missing.push("presentingCategory");
  return missing;
}

export function isProfileComplete(profile: Pick<
  MemberProfileRow,
  "displayFirstName" | "displayLastName" | "companyName" | "presentingCategory"
>): boolean {
  return getMissingFields(profile).length === 0;
}

/** Case-insensitive exact match against the BNI roster name. */
export function namesMatchBniDatabase(
  bniFirstName: string,
  bniLastName: string,
  displayFirstName: string | null,
  displayLastName: string | null,
): boolean {
  if (!isNonEmpty(displayFirstName) || !isNonEmpty(displayLastName)) return true;
  const norm = (s: string) => s.trim().toLowerCase();
  return (
    norm(bniFirstName) === norm(displayFirstName!) &&
    norm(bniLastName) === norm(displayLastName!)
  );
}

export function computeFormMonitoring(rows: MemberProfileRow[]): {
  metrics: FormMonitoringMetrics;
  missingDataMembers: MissingDataMember[];
  nameMismatchMembers: NameMismatchMember[];
} {
  const activeRows = rows.filter((r) => r.hasProfileLink);
  const totalFormsSent = activeRows.length;

  let totalFormsCompleted = 0;
  let pendingForms = 0;
  let missingDataRecords = 0;
  let nameMismatchCount = 0;
  const missingDataMembers: MissingDataMember[] = [];
  const nameMismatchMembers: NameMismatchMember[] = [];

  for (const row of activeRows) {
    const complete = isProfileComplete(row);
    const approved = row.latestSubmissionStatus === "APPROVED";
    const pending = row.latestSubmissionStatus === "PENDING";

    if (approved || (complete && !pending)) {
      totalFormsCompleted += 1;
    }
    if (pending) {
      pendingForms += 1;
    }
    if (!approved && !complete) {
      missingDataRecords += 1;
      missingDataMembers.push({
        memberId: row.memberId,
        name: row.memberName,
        company: row.company,
        missingFields: getMissingFields(row),
      });
    }

    if (
      isNonEmpty(row.displayFirstName) &&
      isNonEmpty(row.displayLastName) &&
      !namesMatchBniDatabase(
        row.bniFirstName,
        row.bniLastName,
        row.displayFirstName,
        row.displayLastName,
      )
    ) {
      nameMismatchCount += 1;
      nameMismatchMembers.push({
        memberId: row.memberId,
        name: row.memberName,
        company: row.company,
        bniName: `${row.bniFirstName} ${row.bniLastName}`.trim(),
        displayName: `${row.displayFirstName} ${row.displayLastName}`.trim(),
      });
    }
  }

  const submissionCompletionPercent =
    totalFormsSent > 0
      ? Math.round((totalFormsCompleted / totalFormsSent) * 1000) / 10
      : 0;

  return {
    metrics: {
      totalFormsSent,
      totalFormsCompleted,
      pendingForms,
      missingDataRecords,
      submissionCompletionPercent,
      nameMismatchCount,
    },
    missingDataMembers: missingDataMembers.slice(0, 50),
    nameMismatchMembers: nameMismatchMembers.slice(0, 50),
  };
}
