/**
 * Shared logic for the Public R&T Swap page, validation, and stats gathering.
 */

import { prisma } from "@/lib/prisma";

export const RNT_MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
export const RNT_MIN_PPTX_BYTES = 6 * 1024; // 6 KB

const ZIP_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const PDF_HEADER = Buffer.from([0x25, 0x50, 0x44, 0x46]); // %PDF

export interface PptxValidationResult {
  ok: boolean;
  error?: string;
}

/**
 * Validates uploaded file bytes to ensure it is a real PPTX presentation
 * and not an empty file, oversized file, or renamed PDF.
 */
export function validatePptxUploadBytes(
  buf: Buffer | Uint8Array,
  fileName: string,
): PptxValidationResult {
  if (buf.length > RNT_MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: "File too large. Maximum size for presentation upload is 100 MB.",
    };
  }

  if (buf.length < RNT_MIN_PPTX_BYTES) {
    return {
      ok: false,
      error: "File is too small to be a valid PowerPoint (.pptx) presentation.",
    };
  }

  if (!fileName.toLowerCase().endsWith(".pptx")) {
    return {
      ok: false,
      error: "Please upload a PowerPoint (.pptx) presentation.",
    };
  }

  const slice = Buffer.isBuffer(buf) ? buf.subarray(0, 4) : Buffer.from(buf.slice(0, 4));

  if (slice.equals(PDF_HEADER)) {
    return {
      ok: false,
      error:
        "This is a PDF file renamed to .pptx, not a real PowerPoint presentation.",
    };
  }

  if (!slice.equals(ZIP_HEADER)) {
    return {
      ok: false,
      error:
        "This is not a valid PowerPoint (.pptx) file (ZIP archive header missing).",
    };
  }

  return { ok: true };
}

/**
 * Calculate scheduled lock opening time for a chapter's meeting.
 */
export function computeScheduledLockTime(
  meetingDateYmd: string,
  chapter: {
    slipCutoffDayOffset?: number | null;
    slipCutoffTimeOfDay?: string | null;
    timezone?: string | null;
  },
): { scheduledIso: string; formatted: string } {
  const [year, month, day] = meetingDateYmd.split("-").map(Number);
  const offset = chapter.slipCutoffDayOffset ?? -1;
  const timeOfDay = chapter.slipCutoffTimeOfDay || "21:30";
  const [hours, minutes] = timeOfDay.split(":").map(Number);
  const tz = chapter.timezone || "Asia/Kolkata";

  const targetDate = new Date(Date.UTC(year, month - 1, day + offset, hours, minutes));
  const scheduledIso = targetDate.toISOString();

  let formatted: string;
  try {
    formatted = new Intl.DateTimeFormat("en-IN", {
      timeZone: tz,
      weekday: "long",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(targetDate);
  } catch {
    formatted = targetDate.toUTCString();
  }

  return { scheduledIso, formatted };
}

/**
 * Loads member stats (1-2-1s, Referrals, CEUs) strictly from the locked report
 * before `cutoffDate`.
 */
export async function loadLockedMemberStats(
  chapterId: string,
  cutoffDate: Date,
  db = prisma,
): Promise<Record<string, { oneToOnes: number; referrals: number; ceus: number }>> {
  const latestRaw = await db.rawActivityData.findFirst({
    where: {
      chapterId,
      reportType: "MONTHLY",
      importedAt: { lt: cutoffDate },
    },
    orderBy: { reportMonth: "desc" },
    select: { reportMonth: true },
  });

  const stats: Record<string, { oneToOnes: number; referrals: number; ceus: number }> = {};
  if (!latestRaw) return stats;

  const rows = await db.rawActivityData.findMany({
    where: {
      chapterId,
      reportType: "MONTHLY",
      reportMonth: latestRaw.reportMonth,
      importedAt: { lt: cutoffDate },
    },
    include: { member: true },
  });

  for (const row of rows) {
    if (!row.member) continue;
    const rawData = row.rawRowData as Record<string, unknown> | null;
    const slipsDraft = rawData?.slipsDraft as Record<string, number> | undefined;
    const exactName = `${row.member.firstName} ${row.member.lastName}`.trim();
    if (!exactName) continue;

    stats[exactName] = {
      oneToOnes: slipsDraft?.oneToOnes ?? 0,
      referrals: slipsDraft?.referralsGiven ?? 0,
      ceus: slipsDraft?.ceus ?? 0,
    };
  }

  return stats;
}
