// Helpers for the ProfileForm draft autosave (Section 4 of
// docs/plans/2026-04-27-profile-page-refresh.md).
//
// Wire shape stored in ProfileDraft.draftData:
//
//   { form: ProfileFormData, hasChildren: boolean, hasParents: boolean }
//
// We intentionally mirror the in-memory state instead of reusing
// `buildProfileSubmissionPayload` — drafts are partial, schema-loose by
// design, and we want round-trip equality with the form state so the
// "Restore" prompt re-creates exactly what the user had typed.

import { EMPTY_PROFILE_FORM, type ProfileFormData } from "./profilePayload";

/** Data stored in a ProfileDraft row's `draftData` JSON column. */
export interface ProfileDraftPayload {
  form: ProfileFormData;
  hasChildren: boolean;
}

export type ProfileDraftMergeResult =
  | { kind: "MERGED"; payload: ProfileDraftPayload }
  | { kind: "CONFLICT"; fields: string[] };

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function setProfileField(
  target: ProfileFormData,
  field: keyof ProfileFormData,
  value: ProfileFormData[keyof ProfileFormData],
): void {
  Object.assign(target, { [field]: value });
}

/**
 * Merges only independently changed top-level form fields. Nested profile
 * values are atomic here: a simultaneous edit to (for example) two address
 * properties remains a visible conflict instead of guessing a hybrid address.
 */
export function mergeProfileDraftPayload(
  base: ProfileDraftPayload,
  local: ProfileDraftPayload,
  remote: ProfileDraftPayload,
): ProfileDraftMergeResult {
  const merged = { ...base.form } as ProfileFormData;
  const conflicts: string[] = [];

  for (const field of Object.keys(EMPTY_PROFILE_FORM) as Array<keyof ProfileFormData>) {
    const localChanged = !sameValue(local.form[field], base.form[field]);
    const remoteChanged = !sameValue(remote.form[field], base.form[field]);
    if (localChanged && remoteChanged && !sameValue(local.form[field], remote.form[field])) {
      conflicts.push(field);
      continue;
    }
    setProfileField(merged, field, remoteChanged ? remote.form[field] : local.form[field]);
  }

  const localChildrenChanged = local.hasChildren !== base.hasChildren;
  const remoteChildrenChanged = remote.hasChildren !== base.hasChildren;
  if (localChildrenChanged && remoteChildrenChanged && local.hasChildren !== remote.hasChildren) {
    conflicts.push("hasChildren");
  }
  if (conflicts.length > 0) return { kind: "CONFLICT", fields: conflicts };

  return {
    kind: "MERGED",
    payload: {
      form: merged,
      hasChildren: remoteChildrenChanged ? remote.hasChildren : local.hasChildren,
    },
  };
}

/** Resolves only the fields that the caller has explicitly chosen after a conflict. */
export function resolveProfileDraftConflict(
  base: ProfileDraftPayload,
  local: ProfileDraftPayload,
  remote: ProfileDraftPayload,
  preference: "LOCAL" | "REMOTE",
): ProfileDraftPayload {
  const resolved = { ...base.form } as ProfileFormData;
  for (const field of Object.keys(EMPTY_PROFILE_FORM) as Array<keyof ProfileFormData>) {
    const localChanged = !sameValue(local.form[field], base.form[field]);
    const remoteChanged = !sameValue(remote.form[field], base.form[field]);
    const overlap = localChanged && remoteChanged && !sameValue(local.form[field], remote.form[field]);
    setProfileField(
      resolved,
      field,
      overlap
        ? preference === "LOCAL" ? local.form[field] : remote.form[field]
        : remoteChanged ? remote.form[field] : local.form[field],
    );
  }

  const localChildrenChanged = local.hasChildren !== base.hasChildren;
  const remoteChildrenChanged = remote.hasChildren !== base.hasChildren;
  const childrenOverlap = localChildrenChanged && remoteChildrenChanged && local.hasChildren !== remote.hasChildren;
  return {
    form: resolved,
    hasChildren: childrenOverlap
      ? preference === "LOCAL" ? local.hasChildren : remote.hasChildren
      : remoteChildrenChanged ? remote.hasChildren : local.hasChildren,
  };
}

/** Serialize the editable form state into a draft payload. */
export function serializeFormToDraftData(
  form: ProfileFormData,
  hasChildren: boolean,
): ProfileDraftPayload {
  return { form, hasChildren };
}

/**
 * Runtime-validating inverse of `serializeFormToDraftData`. Returns `null` if
 * the JSON shape isn't recognisable (e.g. legacy / hand-edited data) so the
 * caller can fall back to the saved profile instead of restoring garbage.
 *
 * The check is deliberately shallow — drafts are partial, so individual fields
 * being missing is fine; we only fail if the top-level structure is wrong.
 */
export function parseDraftDataToFormData(
  raw: unknown,
): ProfileDraftPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!r.form || typeof r.form !== "object" || Array.isArray(r.form)) {
    return null;
  }
  const form = { ...EMPTY_PROFILE_FORM, ...(r.form as Partial<ProfileFormData>) };
  return {
    form,
    hasChildren: Boolean(r.hasChildren),
  };
}

/**
 * Format an ISO timestamp as a human-readable relative phrase.
 * Examples: "just now", "5 minutes ago", "2 hours ago", "yesterday",
 * "3 days ago", "on Mar 12, 2026".
 *
 * Kept tiny and dependency-free per the plan ("Don't add date-fns").
 */
export function formatRelativeTime(
  iso: string | null | undefined,
  now: Date = new Date(),
): string {
  if (!iso) return "";
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "";

  const diffMs = now.getTime() - then.getTime();
  const diffSec = Math.round(diffMs / 1000);
  const diffMin = Math.round(diffSec / 60);
  const diffHr = Math.round(diffMin / 60);
  // Day-bucketed delta — compare midnights so "11pm vs 1am next day" reads
  // as "yesterday", not "2 hours ago".
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfThen = new Date(
    then.getFullYear(),
    then.getMonth(),
    then.getDate(),
  );
  const diffDays = Math.round(
    (startOfNow.getTime() - startOfThen.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (diffSec < 45) return "just now";
  if (diffMin < 60) return `${diffMin} minute${diffMin === 1 ? "" : "s"} ago`;
  if (diffDays === 0) return `${diffHr} hour${diffHr === 1 ? "" : "s"} ago`;
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  // Fall back to absolute date for anything older than a week.
  return `on ${then.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })}`;
}
