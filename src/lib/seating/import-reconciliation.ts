import { isNonMemberLabel, isSeatingMember, normalizeSeatingName } from "./member-eligibility";
import type { SeatAssignmentType } from "@/types/seating";
import type { SittingArrangementPair } from "./parse-sitting-arrangement";

export type ImportMember = { id: string; firstName: string; lastName: string; email: string | null };
export type ImportResolution = { memberId: string | null; exclude?: true };
export type ImportResolutions = Record<string, ImportResolution>;
export type ImportAssignment = { seatNumber: number; memberId: string | null; assignmentType: SeatAssignmentType; roleDefinitionId: string | null; isVisitorAnchor: boolean };
export type ImportIssue = { row: number; rowId?: string; message: string };
export type ImportPreviewRow = SittingArrangementPair & {
  rowId: string; memberId: string | null; candidates: string[]; suggestions: string[];
  status: "resolved" | "unresolved" | "excluded"; excludedReason: "label" | "blank" | "duplicate" | null;
  issues: string[]; explicit: boolean;
};
export type ImportReconciliation = {
  rows: ImportPreviewRow[]; roster: ImportMember[]; issues: ImportIssue[];
  excluded: { labels: number; blanks: number; duplicates: number };
  assignments: ImportAssignment[]; locks: ImportAssignment[]; canApply: boolean;
};
type ReconciliationInput = { rows: SittingArrangementPair[]; roster: ImportMember[]; totalSeats: number;
  resolutions?: ImportResolutions; currentAssignments?: ImportAssignment[]; initialIssues?: ImportIssue[] };

export function reconcileSeatingImport(input: ReconciliationInput): ImportReconciliation {
  const roster = input.roster.filter(isSeatingMember).sort((a, b) =>
    `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id));
  const eligible = new Map(roster.map((member) => [member.id, member]));
  const resolutions = input.resolutions ?? {};
  const issues = [...(input.initialIssues ?? [])];
  const excluded = { labels: 0, blanks: 0, duplicates: 0 };
  const names = new Map<string, string[]>();
  roster.forEach((member) => {
    const key = normalizeSeatingName(`${member.firstName} ${member.lastName}`);
    names.set(key, [...(names.get(key) ?? []), member.id]);
  });
  const rows: ImportPreviewRow[] = input.rows.map((row) => {
    const rowId = `${row.source.seatCell}:${row.source.nameCell}`;
    const resolution = resolutions[rowId];
    const key = normalizeSeatingName(row.memberName);
    const candidates = names.get(key) ?? [];
    const excludedReason = !row.memberName.trim() ? "blank" : isNonMemberLabel(row.memberName) ? "label" : null;
    if (excludedReason === "blank") excluded.blanks++;
    if (excludedReason === "label") excluded.labels++;
    const memberId = resolution ? resolution.memberId : candidates.length === 1 ? candidates[0] : null;
    const tokens = key.split(/\s+/).filter(Boolean);
    return { ...row, rowId, candidates, memberId: excludedReason ? null : memberId,
      suggestions: excludedReason ? [] : roster.filter((member) => tokens.some((token) =>
        normalizeSeatingName(`${member.firstName} ${member.lastName}`).split(/\s+/).includes(token))).map((member) => member.id),
      status: excludedReason ? "excluded" : "resolved", excludedReason, issues: [], explicit: !!resolution };
  });
  const addIssue = (row: ImportPreviewRow, message: string) => {
    row.issues.push(message); row.status = "unresolved";
    issues.push({ row: row.rowIndex, rowId: row.rowId, message });
  };
  const rowIds = new Set(rows.map((row) => row.rowId));
  Object.keys(resolutions).forEach((rowId) => {
    if (!rowIds.has(rowId)) issues.push({ row: 0, rowId, message: "A resolution refers to a source row that is no longer in this file." });
  });
  const members = rows.filter((row) => !row.excludedReason);
  const resolvedIdentities = new Map(members.map((row) => [row.rowId, row.memberId]));
  const duplicates = (row: ImportPreviewRow) => members.filter((other) => other.rowId !== row.rowId &&
    (other.seat === row.seat || normalizeSeatingName(other.memberName) === normalizeSeatingName(row.memberName) ||
      (!!row.memberId && (resolvedIdentities.get(other.rowId) === row.memberId || other.candidates.includes(row.memberId)))));

  members.forEach((row) => {
    const resolution = resolutions[row.rowId];
    if (resolution?.exclude) {
      if (!duplicates(row).length) addIssue(row, "Only a duplicate occurrence can be excluded. Select an existing chapter member for this row.");
      else { row.status = "excluded"; row.excludedReason = "duplicate"; row.memberId = null; excluded.duplicates++; }
      return;
    }
    if (!Number.isInteger(row.seat) || row.seat < 1 || row.seat > input.totalSeats) {
      addIssue(row, `Seat ${row.seat} is outside the layout (1–${input.totalSeats}).`);
    }
    if (!row.memberId) addIssue(row, row.candidates.length > 1 ? "More than one member has this name. Select the correct identity." : "No exact eligible member match. Select an existing chapter member.");
    else if (!eligible.has(row.memberId)) addIssue(row, "Selected member is not an eligible active chapter member.");
  });
  const retained = members.filter((row) => row.excludedReason !== "duplicate");
  retained.forEach((row) => {
    if (retained.some((other) => other.rowId !== row.rowId && other.seat === row.seat)) addIssue(row, `Duplicate seat ${row.seat}. Explicitly retain one occurrence.`);
    if (row.memberId && retained.some((other) => other.rowId !== row.rowId && other.memberId === row.memberId)) addIssue(row, "Member occurs at multiple seats. Explicitly retain one occurrence.");
    else if (!row.memberId && retained.some((other) => other.rowId !== row.rowId &&
      normalizeSeatingName(other.memberName) === normalizeSeatingName(row.memberName))) {
      addIssue(row, "Workbook name occurs at multiple seats. Select its identity and explicitly retain one occurrence.");
    }
    else if (members.some((other) => other !== row && other.excludedReason === "duplicate" &&
      (normalizeSeatingName(other.memberName) === normalizeSeatingName(row.memberName) || other.candidates.includes(row.memberId ?? "") ||
        (!!row.memberId && resolvedIdentities.get(other.rowId) === row.memberId))) && !row.explicit) {
      addIssue(row, "Confirm this retained seat for the repeated member.");
    }
  });
  // Excluding every occurrence of a repeated name is not a valid retained choice.
  members.filter((row) => row.excludedReason === "duplicate").forEach((row) => {
    const alternatives = retained.filter((other) => other.seat === row.seat ||
      normalizeSeatingName(other.memberName) === normalizeSeatingName(row.memberName) ||
      (!!other.memberId && (row.candidates.includes(other.memberId) || resolvedIdentities.get(row.rowId) === other.memberId)));
    if (!alternatives.length) addIssue(row, "Choose one retained occurrence before excluding this duplicate.");
  });
  const assignments: ImportAssignment[] = retained.filter((row) => row.status === "resolved" && !!row.memberId).map((row) => ({
    seatNumber: row.seat, memberId: row.memberId, assignmentType: "FREE", roleDefinitionId: null, isVisitorAnchor: false,
  }));
  const locks = (input.currentAssignments ?? []).filter((assignment) =>
    (assignment.assignmentType === "PERSON_LOCKED" && !!assignment.memberId) || assignment.assignmentType === "ROLE_LOCKED");
  locks.forEach((lock) => {
    const assignment = assignments.find((item) => item.seatNumber === lock.seatNumber && item.memberId === lock.memberId);
    if (!lock.memberId || !eligible.has(lock.memberId) || !assignment || (lock.assignmentType === "ROLE_LOCKED" && !lock.roleDefinitionId)) {
      issues.push({ row: 0, message: `Explicit lock at seat ${lock.seatNumber} conflicts with this import. Resolve or unlock that seat before importing.` });
    } else Object.assign(assignment, lock, { isVisitorAnchor: false });
  });
  if (!assignments.length && !issues.length) issues.push({ row: 0, message: "The file has no member assignments to import." });
  return { rows, roster, issues, excluded, assignments, locks, canApply: issues.length === 0 && assignments.length > 0 };
}
