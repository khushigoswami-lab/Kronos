import { computeCutoffTimestamp } from "@/lib/ppt/cutoff-timestamp";
import type { MeetingDay } from "@prisma/client";

export interface ChapterWithCutoffFields {
  meetingDay: MeetingDay | null;
  timezone: string;
  slipCutoffDayOffset: number;
  slipCutoffTimeOfDay: string;
}

export function computeCutoffForRequest(
  body: { meetingDate?: unknown },
  chapter: ChapterWithCutoffFields,
): Date | undefined {
  const raw = typeof body.meetingDate === "string" ? body.meetingDate.trim() : "";
  if (!raw) return undefined;

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid meeting date");
  }

  return computeCutoffTimestamp(parsed, {
    meetingDay: chapter.meetingDay || "WEDNESDAY",
    timezone: chapter.timezone || "Asia/Kolkata",
    slipCutoffDayOffset: chapter.slipCutoffDayOffset ?? -1,
    slipCutoffTimeOfDay: chapter.slipCutoffTimeOfDay || "21:30",
  });
}

/**
 * Normalizes a chapter name into a safe filename prefix (e.g. "Titans" -> "BNI_Titans").
 */
export function formatChapterFilenamePrefix(chapterName?: string | null): string {
  if (!chapterName || !chapterName.trim()) return "BNI";
  const cleaned = chapterName.trim().replace(/^BNI\s+/i, "");
  const sanitized = cleaned.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  return sanitized ? `BNI_${sanitized}` : "BNI";
}

/**
 * Builds a deterministic, timestamped filename for downloaded PPTX files.
 * Format: `<prefix>_Meeting_<YYYY-MM-DD_HH-MM-SS>.pptx`
 *
 * Supports signatures:
 *   buildDownloadFilename(chapterName?: string | null, now?: Date)
 *   buildDownloadFilename(now?: Date) -- for backward compatibility
 */
export function buildDownloadFilename(
  chapterNameOrDate?: string | Date | null,
  maybeDate?: Date,
): string {
  let chapterName: string | null = null;
  let now: Date = new Date();

  if (chapterNameOrDate instanceof Date) {
    now = chapterNameOrDate;
    chapterName = "Kronos";
  } else {
    chapterName = chapterNameOrDate ?? null;
    if (maybeDate instanceof Date) {
      now = maybeDate;
    }
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  const prefix = formatChapterFilenamePrefix(chapterName);
  return `${prefix}_Meeting_${get("year")}-${get("month")}-${get("day")}_${hour}-${get("minute")}-${get("second")}.pptx`;
}

/**
 * Builds a deterministic, timestamped filename for downloaded ZIP bundles.
 * Format: `<prefix>_Meeting_<YYYY-MM-DD_HH-MM-SS>.zip`
 */
export function buildZipDownloadFilename(
  chapterName?: string | null,
  now: Date = new Date(),
): string {
  return buildDownloadFilename(chapterName, now).replace(/\.pptx$/, ".zip");
}
