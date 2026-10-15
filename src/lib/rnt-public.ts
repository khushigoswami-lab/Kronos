/**
 * Shared logic for the Public R&T Swap page, validation, and stats gathering.
 */

import { prisma } from "@/lib/prisma";
import { inflateRawSync } from "node:zlib";
import { getRtLockCycle, getRtLockCycleForMeeting, type RtLockMeetingDay, type RtLockChapter } from "@/lib/bni-automation/rt-lock-time";
import { findEffectiveRtLock } from "@/lib/bni-automation/rt-lock";
import { z } from "zod";

export const RNT_MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
export const RNT_MIN_PPTX_BYTES = 6 * 1024; // 6 KB
export class RntLockedMetricsError extends Error {}
const lockedMetricsSchema = z.object({
  oneToOnes: z.number().finite().min(0).max(1000000),
  referralsGiven: z.number().finite().min(0).max(1000000),
  ceus: z.number().finite().min(0).max(1000000),
});

export async function loadPublicRntLock(chapter: RtLockChapter & { id: string }, now = new Date(), db = prisma) {
  const cycle = getRtLockCycle(now, chapter);
  const { scheduledIso, formatted } = computeScheduledLockTime(cycle.meetingDate, chapter);
  const candidate = await findEffectiveRtLock(db, chapter.id, cycle.meetingDate);
  const scheduled = Date.parse(scheduledIso);
  const completed = candidate?.completedAt.getTime();
  const lock = candidate && completed !== undefined && completed >= scheduled && completed <= now.getTime() && now.getTime() >= scheduled ? candidate : null;
  return { meetingDate: cycle.meetingDate, lock, scheduledIso, formatted };
}

export class RntBodyTooLarge extends Error {}
export async function readRntBody(stream: ReadableStream<Uint8Array> | null, limit: number): Promise<Buffer> {
  if (!stream) return Buffer.alloc(0);
  const reader = stream.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new RntBodyTooLarge(); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks, size);
}

const names = z.array(z.string().min(1).max(200)).max(5000);
export const rntSwapSummarySchema = z.object({
  swapped: names, notFound: names, unchanged: names, duplicates: names,
  slidesSkipped: z.array(z.object({ slideIndex: z.number().int().nonnegative(), reason: z.string().max(200) })).max(10000),
});

const ZIP_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const PDF_HEADER = Buffer.from([0x25, 0x50, 0x44, 0x46]); // %PDF

const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const b of data) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Conservative security scan, in addition to the renderer's hardened XML
// parser. XML entity references in attribute values must not hide OPC types.
function inspectPackageXml(bytes: Buffer): string {
  if (bytes.length > 8 * 1024 * 1024) throw new Error("XML entry limit exceeded");
  const xml = bytes.toString("utf8");
  if (xml.includes("\ufffd") || xml.includes("\0") || /<!DOCTYPE|<!ENTITY/i.test(xml) || !xml.trim().startsWith("<")) {
    throw new Error("Invalid package XML");
  }
  if (/<(?:[^\s<>/:]+:)?(?:oleObj|control|controls|ocx|script)(?=[\s/>])/iu.test(xml)) {
    throw new Error("Active presentation content");
  }
  for (const match of xml.matchAll(/\b(?:ContentType|Type|action)\s*=\s*(["'])([\s\S]*?)\1/gi)) {
    const value = decodeXmlAttribute(match[2]).toLowerCase();
    if (/oleobject|activex|vbaproject|vbadata|macroenabled/.test(value) ||
        /\/(?:control|attachedtemplate)$/.test(value) || /^ppaction:\/\/(?:program|ole)/.test(value)) {
      throw new Error("Active package content");
    }
  }
  return xml;
}

function decodeXmlAttribute(value: string): string {
  return value.replace(/&#(x[0-9a-f]+|[0-9]+);/gi, (_, code: string) => {
    const point = code[0].toLowerCase() === "x" ? parseInt(code.slice(1), 16) : parseInt(code, 10);
    if (point > 0x10ffff || point === 0 || (point >= 0xd800 && point <= 0xdfff)) throw new Error("Invalid XML character");
    return String.fromCodePoint(point);
  }).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

/** Bounded ZIP reader: no extraction; reject ambiguous archives before parsing any XML. */
function validatePptxPackage(buf: Buffer): void {
  const bad = () => { throw new Error("Invalid package"); };
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50 && i + 22 + buf.readUInt16LE(i + 20) === buf.length) { end = i; break; }
  }
  if (end < 0 || buf.readUInt16LE(end + 4) || buf.readUInt16LE(end + 6)) bad();
  const count = buf.readUInt16LE(end + 10);
  const centralSize = buf.readUInt32LE(end + 12);
  const centralStart = buf.readUInt32LE(end + 16);
  if (!count || count > 10000 || count !== buf.readUInt16LE(end + 8) || centralStart + centralSize !== end) bad();
  let cursor = centralStart, total = 0;
  const names = new Set<string>();
  const ranges: [number, number][] = [];
  const required = new Map<string, string>();
  const parts = new Map<string, { compressed: Buffer; method: number; size: number }>();
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || buf.readUInt32LE(cursor) !== 0x02014b50) bad();
    const flags = buf.readUInt16LE(cursor + 8), method = buf.readUInt16LE(cursor + 10);
    const crc = buf.readUInt32LE(cursor + 16), packed = buf.readUInt32LE(cursor + 20), size = buf.readUInt32LE(cursor + 24);
    const nameSize = buf.readUInt16LE(cursor + 28), extra = buf.readUInt16LE(cursor + 30), comment = buf.readUInt16LE(cursor + 32);
    const offset = buf.readUInt32LE(cursor + 42);
    if (cursor + 46 + nameSize + extra + comment > end) bad();
    const nameBytes = buf.subarray(cursor + 46, cursor + 46 + nameSize);
    const name = nameBytes.toString("utf8");
    if (!name || name.includes("\ufffd") || /[\\\x00-\x1f:]/.test(name) || name.startsWith("/") ||
        name.split("/").some(p => p === ".." || p === ".") || names.has(name.toLowerCase())) bad();
    names.add(name.toLowerCase());
    if (flags & ~0x808 || (method !== 0 && method !== 8) || buf.readUInt16LE(cursor + 34) ||
        ((buf.readUInt32LE(cursor + 38) >>> 16) & 0xf000) === 0xa000 ||
        size > 128 * 1024 * 1024 || size / Math.max(1, packed) > 200) bad();
    total += size;
    if (total > 512 * 1024 * 1024 || offset + 30 > centralStart || buf.readUInt32LE(offset) !== 0x04034b50 ||
        buf.readUInt16LE(offset + 6) !== flags || buf.readUInt16LE(offset + 8) !== method) bad();
    if (!(flags & 8) && (buf.readUInt32LE(offset + 14) !== crc || buf.readUInt32LE(offset + 18) !== packed || buf.readUInt32LE(offset + 22) !== size)) bad();
    const localNameSize = buf.readUInt16LE(offset + 26), localExtra = buf.readUInt16LE(offset + 28);
    if (localNameSize !== nameSize || !buf.subarray(offset + 30, offset + 30 + localNameSize).equals(nameBytes)) bad();
    const start = offset + 30 + localNameSize + localExtra;
    if (start + packed > centralStart) bad();
    ranges.push([offset, start + packed]);
    const compressed = buf.subarray(start, start + packed);
    parts.set(name, { compressed, method, size });
    const bytes = method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: Math.max(1, size) });
    if (bytes.length !== size || crc32(bytes) !== crc) bad();
    if (/\.(xml|rels)$/i.test(name) || name === "[Content_Types].xml") {
      const xml = inspectPackageXml(bytes);
      if (name.endsWith(".rels") && /Target\s*=\s*["'](?:file:|\\|\/\/)/i.test(xml)) bad();
      if (["[Content_Types].xml", "_rels/.rels", "ppt/presentation.xml"].includes(name)) required.set(name, xml);
    }
    if (/vbaProject|\.exe$|\.dll$|\.js$|\.vbs$/i.test(name)) bad();
    cursor += 46 + nameSize + extra + comment;
  }
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++) if (ranges[i][0] < ranges[i - 1][1]) bad();
  if (cursor !== end || !required.get("[Content_Types].xml")?.includes("application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml") ||
      !required.get("_rels/.rels")?.includes("relationships/officeDocument") ||
      !required.get("ppt/presentation.xml")?.includes("http://schemas.openxmlformats.org/presentationml/2006/main")) bad();
  // XML parts can have any extension. Follow both Override and Default content
  // declarations rather than trusting directory names or suffixes.
  const xmlNames = new Set<string>(), xmlExtensions = new Set<string>();
  for (const tag of required.get("[Content_Types].xml")!.matchAll(/<(?:[^\s<>/:]+:)?(Override|Default)\b([^<>]*)\/?\s*>/giu)) {
    const attributes = new Map<string, string>();
    for (const attr of tag[2].matchAll(/([^\s=]+)\s*=\s*(["'])([\s\S]*?)\2/g)) attributes.set(attr[1], decodeXmlAttribute(attr[3]));
    if (!/(?:\+xml|\/xml)$/i.test(attributes.get("ContentType") || "")) continue;
    if (tag[1].toLowerCase() === "override") xmlNames.add((attributes.get("PartName") || "").replace(/^\//, ""));
    else xmlExtensions.add((attributes.get("Extension") || "").toLowerCase());
  }
  for (const [name, part] of parts) {
    if (/\.(xml|rels)$/i.test(name) || (!xmlNames.has(name) && !xmlExtensions.has(name.split(".").pop()!.toLowerCase()))) continue;
    if (part.size > 8 * 1024 * 1024) bad();
    inspectPackageXml(part.method === 0 ? part.compressed : inflateRawSync(part.compressed, { maxOutputLength: Math.max(1, part.size) }));
  }
}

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

  try {
    validatePptxPackage(Buffer.from(buf));
  } catch {
    return { ok: false, error: "Invalid or unsafe PowerPoint (.pptx) ZIP package." };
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meetingDateYmd) ||
      new Date(`${meetingDateYmd}T00:00:00Z`).toISOString().slice(0, 10) !== meetingDateYmd) {
    throw new Error("Invalid meeting date");
  }
  const tz = chapter.timezone ?? "Asia/Kolkata";
  const offset = chapter.slipCutoffDayOffset ?? -1;
  const time = chapter.slipCutoffTimeOfDay ?? "21:30";
  if (!Number.isInteger(offset) || offset > 0 || offset < -7 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error("Invalid chapter cutoff");
  }
  const targetDate = getRtLockCycleForMeeting(meetingDateYmd, {
    meetingDay: "WEDNESDAY" as RtLockMeetingDay, timezone: tz,
    slipCutoffDayOffset: offset, slipCutoffTimeOfDay: time,
  }).cutoffAt;
  const scheduledIso = targetDate.toISOString();
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: tz, weekday: "long", year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short",
  }).format(targetDate);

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
    const slipsDraft = rawData?.slipsDraft;
    if (slipsDraft === undefined || slipsDraft === null) continue;
    const metrics = lockedMetricsSchema.safeParse(slipsDraft);
    if (!metrics.success) throw new RntLockedMetricsError("Locked report contains incomplete or invalid slipsDraft metrics");
    const exactName = `${row.member.firstName} ${row.member.lastName}`.trim();
    if (!exactName) continue;
    if (Object.hasOwn(stats, exactName)) throw new Error("Locked report has ambiguous exact names");

    stats[exactName] = {
      oneToOnes: metrics.data.oneToOnes,
      referrals: metrics.data.referralsGiven,
      ceus: metrics.data.ceus,
    };
  }

  return stats;
}
