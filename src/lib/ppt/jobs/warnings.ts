import type { PptSlideWarning, PptSlideWarningCode } from "./types";

export function publicWarningText(value: unknown, fallback: string): string {
  if (typeof value !== "string" || /(?:Traceback|[A-Za-z]:[\\/]|(?:^|\s)\/\S+|\\\\)/i.test(value)) return fallback;
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim() || fallback;
}

/** Public warning text comes from definitions and fixed reasons, never exceptions. */
export function slideWarning(
  code: PptSlideWarningCode, slideKey: string, label: unknown, reason: string, cutoffDate?: string,
): PptSlideWarning {
  return {
    code,
    slideKey,
    label: publicWarningText(label, slideKey),
    reason,
    ...(cutoffDate ? { cutoffDate } : {}),
  };
}
