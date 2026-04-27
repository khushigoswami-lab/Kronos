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
  hasParents: boolean;
}

/** Serialize the editable form state into a draft payload. */
export function serializeFormToDraftData(
  form: ProfileFormData,
  hasChildren: boolean,
  hasParents: boolean,
): ProfileDraftPayload {
  return { form, hasChildren, hasParents };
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
    hasParents: Boolean(r.hasParents),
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
