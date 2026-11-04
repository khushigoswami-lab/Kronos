import { toCsv } from "@/lib/export/csv-text";
import { utcDateStamp } from "@/lib/export/export-file-name";
import { SLIDE_LABEL_MAP } from "@/lib/ppt-slides";
import { DESIGNATION_TEMPLATES, designationDisplayModeLabel } from "@/lib/ppt/designation-template-registry";
import type { RoleDefaultSnapshot } from "@/lib/roles/default-version-contract";

/**
 * Export of the PUBLISHED platform role defaults (the baseline snapshot, never an unpublished draft).
 * One row per role. Defaults carry policy only, so there are no member or holder columns.
 */

export const ROLE_DEFAULTS_CSV_HEADERS = [
  "Version",
  "Role",
  "Role Key",
  "Enabled for Future Chapters",
  "Frequency",
  "Display Mode",
  "Allows Several Holders",
  "Members per Slide",
  "Page Limit",
  "Order",
  "Linked Slides",
] as const;

const FREQUENCY_LABEL: Record<string, string> = { WEEKLY: "Weekly", MONTHLY: "Monthly", TENURE: "Tenure" };
const templateLabel = (key: string) =>
  DESIGNATION_TEMPLATES.find((template) => template.key === key)?.label
  ?? (key === "title_only" ? "Report Title (Existing)" : key);

export type RoleDefaultsExportSource = Pick<RoleDefaultSnapshot, "versionNumber" | "templates" | "blueprints">;

export function roleDefaultsCsvRows(snapshot: RoleDefaultsExportSource): string[][] {
  const blueprintName = new Map(snapshot.blueprints.map((blueprint) => [blueprint.slideKey, blueprint.name]));
  const slideLabel = (key: string) => SLIDE_LABEL_MAP.get(key) ?? blueprintName.get(key) ?? key;
  const templates = [...snapshot.templates].sort((a, b) =>
    a.displayOrder - b.displayOrder
    || a.name.localeCompare(b.name, "en", { sensitivity: "base" })
    || a.slug.localeCompare(b.slug, "en"));

  return [
    [...ROLE_DEFAULTS_CSV_HEADERS],
    ...templates.map((role) => [
      String(snapshot.versionNumber),
      role.name,
      role.slug,
      role.isEnabled ? "Yes" : "No",
      FREQUENCY_LABEL[role.frequency] ?? role.frequency,
      designationDisplayModeLabel(role.displayMode),
      role.allowMultiple ? "Yes" : "No",
      String(role.maxPerSlide),
      role.maxSlidePages === null ? "Default" : String(role.maxSlidePages),
      String(role.displayOrder),
      [...role.mappings]
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((mapping) => `${slideLabel(mapping.slideKey)} - ${templateLabel(mapping.templateKey)} - ${designationDisplayModeLabel(mapping.displayMode)}`)
        .join("; "),
    ]),
  ];
}

export function buildRoleDefaultsCsv(snapshot: RoleDefaultsExportSource): string {
  return toCsv(roleDefaultsCsvRows(snapshot));
}

export function roleDefaultsCsvFileName(versionNumber: number, date: Date): string {
  const version = Number.isFinite(versionNumber) ? Math.max(0, Math.trunc(versionNumber)) : 0;
  return `role-defaults-v${version}-${utcDateStamp(date)}.csv`;
}
