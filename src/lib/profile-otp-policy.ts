/** Persisted per-chapter policy key. A missing key is deliberately OFF for
 * existing chapters until the coordinated backfill has recorded that choice. */
export const PROFILE_OTP_SETTING_KEY = "requireProfileOtp";

export type ProfileOtpPolicy = {
  required: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Read only the persisted chapter value. Environment and client-controlled
 * switches are intentionally not part of this decision.
 */
export function getProfileOtpPolicy(settings: unknown): ProfileOtpPolicy {
  if (!isRecord(settings)) return { required: false };
  return { required: settings[PROFILE_OTP_SETTING_KEY] === true };
}

/** A narrow patch for the settings merge service; it must not replace JSON. */
export function requireProfileOtpSettingPatch(required: boolean): Record<typeof PROFILE_OTP_SETTING_KEY, boolean> {
  return { [PROFILE_OTP_SETTING_KEY]: required };
}

/**
 * The recipient is always derived from the active member record. Pending
 * imports deliberately do not qualify, and callers cannot supply an address.
 */
export function resolveTrustedProfileOtpRecipient(email: unknown): string | null {
  if (typeof email !== "string") return null;
  const normalized = email.trim().toLowerCase();
  if (
    normalized.length === 0 ||
    normalized.startsWith("pending-") ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
  ) {
    return null;
  }
  return normalized;
}
