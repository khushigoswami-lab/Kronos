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

  if (!chapter.meetingDay) {
    throw new Error("Invalid meeting date for chapter meetingDay");
  }

  return computeCutoffTimestamp(parsed, {
    meetingDay: chapter.meetingDay,
    timezone: chapter.timezone,
    slipCutoffDayOffset: chapter.slipCutoffDayOffset,
    slipCutoffTimeOfDay: chapter.slipCutoffTimeOfDay,
  });
}

/**
 * Builds a deterministic, timestamped filename for downloaded PPTX files.
 * Format: `BNI_Kronos_Meeting_<YYYY-MM-DD_HH-MM-SS>.pptx`
 */
export function buildDownloadFilename(now: Date = new Date()): string {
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
  return `BNI_Kronos_Meeting_${get("year")}-${get("month")}-${get("day")}_${hour}-${get("minute")}-${get("second")}.pptx`;
}
