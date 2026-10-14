import { z } from "zod";
import type { PptSlideWarning, PptSlideWarningCode } from "./types";

const reportCutoffSchema = z.iso.datetime({ offset: true });

/** Only an explicitly supplied effective report cutoff is warning context. */
export function reportCutoffFromPayload(payload: Record<string, unknown>): string | undefined {
  const parsed = reportCutoffSchema.safeParse(payload.report_cutoff);
  return parsed.success ? parsed.data : undefined;
}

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
