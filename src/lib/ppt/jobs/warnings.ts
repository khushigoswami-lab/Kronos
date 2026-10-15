import type { PptJobWarning, PptSlideWarning, PptSlideWarningCode } from "./types";

export const MEMBERSHIP_TENURE_COLLISION_REASON = "The membership tenure could not be shown because its area is occupied.";
export const MEMBERSHIP_TENURE_MISMATCH_REASON = "The existing membership tenure does not match the current member tenure.";

export function membershipTenureWarningReason(warning: PptJobWarning): string | null {
  if (warning.code !== "MEMBERSHIP_TENURE_BLOCKED") return null;
  return "reason" in warning && warning.reason === MEMBERSHIP_TENURE_MISMATCH_REASON
    ? MEMBERSHIP_TENURE_MISMATCH_REASON : MEMBERSHIP_TENURE_COLLISION_REASON;
}

export function publicWarningText(value: unknown, fallback: string): string {
  if (typeof value !== "string" || /(?:Traceback|[A-Za-z]:[\\/]|(?:^|\s)\/\S+|\\\\)/i.test(value)) return fallback;
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim() || fallback;
}

/** Public warning text comes from definitions and fixed reasons, never exceptions. */
export function slideWarning(
  code: PptSlideWarningCode, slideKey: string, label: unknown, reason: string,
): PptSlideWarning {
  return { code, slideKey, label: publicWarningText(label, slideKey), reason };
}
