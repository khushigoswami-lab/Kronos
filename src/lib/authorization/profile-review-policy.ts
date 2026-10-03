export type ProfileReviewApprovalRole = "vp" | "showrunner";

const DEFAULT_PROFILE_REVIEW_APPROVAL_ROLES: readonly ProfileReviewApprovalRole[] = ["vp"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function configuredRoles(settings: unknown): unknown {
  if (!isRecord(settings)) return undefined;

  // The canonical top-level policy wins whenever it is explicitly present.
  // Keep the old nested value as a read-only fallback while older chapters
  // still have it, rather than mutating unrelated settings JSON on read.
  if (Array.isArray(settings.profileReviewApprovalRoles)) {
    return settings.profileReviewApprovalRoles;
  }
  const permissions = isRecord(settings.permissions) ? settings.permissions : undefined;
  if (Array.isArray(permissions?.profileApprovalRoles)) {
    return permissions.profileApprovalRoles;
  }
  return undefined;
}

function normalizeRole(value: unknown): ProfileReviewApprovalRole | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "vp" || normalized === "vice-president") return "vp";
  if (normalized === "showrunner") return "showrunner";
  return null;
}

/**
 * Reads only the persisted chapter policy. An absent policy keeps the reviewed
 * VP default; an explicit array, including [], is the administrator's policy.
 */
export function resolveProfileReviewApprovalRoles(
  settings: unknown,
): readonly ProfileReviewApprovalRole[] {
  const configured = configuredRoles(settings);
  if (!Array.isArray(configured)) return DEFAULT_PROFILE_REVIEW_APPROVAL_ROLES;

  return [...new Set(configured.map(normalizeRole).filter((role): role is ProfileReviewApprovalRole => role !== null))];
}

export function designationCanApproveProfile(
  settings: unknown,
  designationSlugs: readonly string[],
): boolean {
  const approvalRoles = resolveProfileReviewApprovalRoles(settings);
  const currentRoles = new Set(designationSlugs.map(normalizeRole).filter((role): role is ProfileReviewApprovalRole => role !== null));
  return approvalRoles.some((role) => currentRoles.has(role));
}
