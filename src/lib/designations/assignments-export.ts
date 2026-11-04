import { toCsv } from "@/lib/export/csv-text";
import { fileNameSlug, utcDateStamp } from "@/lib/export/export-file-name";
import { SLIDE_LABEL_MAP } from "@/lib/ppt-slides";

/**
 * Chapter assignments export model: one row per role, shared by the CSV file and (later) the print view.
 * Pure. The caller passes SAVED data only (the page disables export while edits are unsaved).
 */

export interface AssignmentsExportRole {
  id: string;
  name: string;
  frequency: "WEEKLY" | "MONTHLY" | "TENURE";
  displayOrder: number;
  isActive: boolean;
  allowMultiple: boolean;
  /** `slideId` holds the slide KEY (for example `slide_04_president_announcement_1`). */
  slideMappings: ReadonlyArray<{ slideId: string; displayOrder: number }>;
}

export interface AssignmentsExportHolder {
  roleDefinitionId: string;
  memberName: string;
  /** True when the member is no longer ACTIVE in BNI; the deck ignores such holders. */
  memberInactive?: boolean;
  /** Sub-role title, for example "Co-Host". */
  title?: string | null;
  isPrimary: boolean;
  order: number;
}

export interface AssignmentsExportSlide {
  slideKey: string;
  label: string;
  isEnabled: boolean;
  isArchived?: boolean;
}

export interface AssignmentsExportInput {
  roles: ReadonlyArray<AssignmentsExportRole>;
  holders: ReadonlyArray<AssignmentsExportHolder>;
  slides: ReadonlyArray<AssignmentsExportSlide>;
}

export interface AssignmentsExportRow {
  roleName: string;
  /** Weekly, Monthly or Tenure. */
  frequency: string;
  roleStatus: "Active" | "Inactive";
  allowsSeveral: "Yes" | "No";
  /** One text per holder, primary first; exactly ["Unassigned"] when the role has no holder. */
  holders: string[];
  holderCount: number;
  /** Holders whose member is not inactive in BNI. */
  activeHolders: number;
  /** One label per non-archived linked slide; a disabled slide ends with " [Disabled]". */
  linkedSlides: string[];
}

export interface AssignmentsExportModel {
  rows: AssignmentsExportRow[];
}

export const UNASSIGNED_TEXT = "Unassigned";
export const INACTIVE_HOLDER_MARKER = "[Inactive in BNI - Not on Slides]";
export const DISABLED_SLIDE_MARKER = "[Disabled]";

export const ASSIGNMENTS_CSV_HEADERS = [
  "Role",
  "Frequency",
  "Role Status",
  "Allows Several Holders",
  "Holders",
  "Holder Count",
  "Active Holders",
  "Linked Slides",
  "Linked Slide Count",
] as const;

const FREQUENCY_RANK: Record<string, number> = { WEEKLY: 0, MONTHLY: 1, TENURE: 2 };
const FREQUENCY_LABEL: Record<string, string> = { WEEKLY: "Weekly", MONTHLY: "Monthly", TENURE: "Tenure" };
const compareText = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

function holderText(holder: AssignmentsExportHolder): string {
  const name = holder.memberName;
  const title = holder.title?.trim();
  return `${name}${title ? ` (${title})` : ""}${holder.memberInactive ? ` ${INACTIVE_HOLDER_MARKER}` : ""}`;
}

export function buildAssignmentsExportModel(input: AssignmentsExportInput): AssignmentsExportModel {
  const slideByKey = new Map(input.slides.map((slide) => [slide.slideKey, slide]));
  const holdersByRole = new Map<string, AssignmentsExportHolder[]>();
  for (const holder of input.holders) {
    const list = holdersByRole.get(holder.roleDefinitionId) ?? [];
    list.push(holder);
    holdersByRole.set(holder.roleDefinitionId, list);
  }

  const orderedRoles = [...input.roles].sort((a, b) =>
    Number(!a.isActive) - Number(!b.isActive)
    || (FREQUENCY_RANK[a.frequency] ?? 9) - (FREQUENCY_RANK[b.frequency] ?? 9)
    || a.displayOrder - b.displayOrder
    || compareText(a.name, b.name));

  const rows = orderedRoles.map((role): AssignmentsExportRow => {
    const holders = [...(holdersByRole.get(role.id) ?? [])].sort((a, b) =>
      Number(b.isPrimary) - Number(a.isPrimary)
      || a.order - b.order
      || compareText(a.memberName, b.memberName));

    const linkedSlides = [...role.slideMappings]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .flatMap((mapping) => {
        const slide = slideByKey.get(mapping.slideId);
        if (slide?.isArchived) return [];
        const label = slide?.label.trim() || SLIDE_LABEL_MAP.get(mapping.slideId) || mapping.slideId;
        return [slide && !slide.isEnabled ? `${label} ${DISABLED_SLIDE_MARKER}` : label];
      });

    return {
      roleName: role.name,
      frequency: FREQUENCY_LABEL[role.frequency] ?? role.frequency,
      roleStatus: role.isActive ? "Active" : "Inactive",
      allowsSeveral: role.allowMultiple ? "Yes" : "No",
      holders: holders.length > 0 ? holders.map(holderText) : [UNASSIGNED_TEXT],
      holderCount: holders.length,
      activeHolders: holders.filter((holder) => !holder.memberInactive).length,
      linkedSlides,
    };
  });
  return { rows };
}

export function assignmentsCsvRows(model: AssignmentsExportModel): string[][] {
  return [
    [...ASSIGNMENTS_CSV_HEADERS],
    ...model.rows.map((row) => [
      row.roleName,
      row.frequency,
      row.roleStatus,
      row.allowsSeveral,
      row.holders.join("; "),
      String(row.holderCount),
      String(row.activeHolders),
      row.linkedSlides.join("; "),
      String(row.linkedSlides.length),
    ]),
  ];
}

export function buildAssignmentsCsv(input: AssignmentsExportInput): string {
  return toCsv(assignmentsCsvRows(buildAssignmentsExportModel(input)));
}

export function assignmentsCsvFileName(chapterSlug: string | null | undefined, date: Date): string {
  return `assignments-${fileNameSlug(chapterSlug)}-${utcDateStamp(date)}.csv`;
}
