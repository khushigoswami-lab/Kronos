import { computeCutoffTimestamp } from "@/lib/ppt/cutoff-timestamp";
import { findEffectiveRtLock } from "@/lib/bni-automation/rt-lock";
import { chapterLocalYmd } from "@/lib/bni-automation/rt-lock-time";
import type { MeetingDay, Prisma } from "@prisma/client";

export interface ChapterWithCutoffFields {
  meetingDay: MeetingDay | null;
  timezone: string;
  slipCutoffDayOffset: number;
  slipCutoffTimeOfDay: string;
}

/** The meeting date a deck request carries, or undefined when it carries none. Throws if unparseable. */
function parseRequestedMeetingDate(body: { meetingDate?: unknown }): Date | undefined {
  const raw = typeof body.meetingDate === "string" ? body.meetingDate.trim() : "";
  if (!raw) return undefined;

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid meeting date");
  }
  return parsed;
}

export function computeCutoffForRequest(
  body: { meetingDate?: unknown },
  chapter: ChapterWithCutoffFields,
): Date | undefined {
  const parsed = parseRequestedMeetingDate(body);
  if (!parsed) return undefined;

  return computeCutoffTimestamp(parsed, {
    meetingDay: chapter.meetingDay || "WEDNESDAY",
    timezone: chapter.timezone || "Asia/Kolkata",
    slipCutoffDayOffset: chapter.slipCutoffDayOffset ?? -1,
    slipCutoffTimeOfDay: chapter.slipCutoffTimeOfDay || "21:30",
  });
}

/** The request itself is wrong (unparseable meeting date): the route answers 400. */
export class DeckCutoffInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeckCutoffInputError";
  }
}

/**
 * The cutoff the deck filters its rows by (`importedAt < cutoff`), and where it came from.
 *  - NONE:     the request has no meetingDate; nothing is filtered (legacy callers).
 *  - COMPUTED: no effective R&T lock for the meeting yet; the chapter's slip cutoff
 *              (meeting + slipCutoffDayOffset days at slipCutoffTimeOfDay, chapter timezone).
 *  - RT_LOCK:  an effective lock exists; the cutoff is the moment the lock completed, so every row
 *              the lock imported is inside the deck and anything written afterwards is outside.
 */
export type DeckCutoff =
  | { source: "NONE"; cutoff: undefined }
  | { source: "COMPUTED"; cutoff: Date; meetingDate: string }
  | { source: "RT_LOCK"; cutoff: Date; meetingDate: string; lockJobId: string; computedCutoff: Date };

/**
 * Resolves the deck cutoff for a request. The computed cutoff is always derived first, so an invalid
 * meeting date is rejected exactly as before (DeckCutoffInputError -> 400) and without a database read.
 * A failure of the lock lookup itself is NOT caught: a transient database error must surface as a
 * retriable 500, never as a deck silently built on the other cutoff.
 */
export async function resolveDeckCutoff(
  body: { meetingDate?: unknown },
  chapter: ChapterWithCutoffFields & { id: string },
  db: Pick<Prisma.TransactionClient, "bniFetchJob">,
): Promise<DeckCutoff> {
  let requested: Date | undefined;
  let computed: Date | undefined;
  try {
    requested = parseRequestedMeetingDate(body);
    computed = computeCutoffForRequest(body, chapter);
  } catch (err) {
    throw new DeckCutoffInputError(err instanceof Error ? err.message : "Invalid meeting date for cutoff");
  }
  if (!requested || !computed) return { source: "NONE", cutoff: undefined };

  // The meeting on the chapter's own calendar: the same key the worker stamps on the lock job.
  const meetingDate = chapterLocalYmd(requested, chapter.timezone || "Asia/Kolkata");
  const lock = await findEffectiveRtLock(db, chapter.id, meetingDate);
  if (!lock) return { source: "COMPUTED", cutoff: computed, meetingDate };

  return {
    source: "RT_LOCK",
    cutoff: lock.completedAt,
    meetingDate,
    lockJobId: lock.id,
    computedCutoff: computed,
  };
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
    chapterName = null;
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
