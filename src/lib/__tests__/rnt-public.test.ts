import { readFileSync } from "node:fs";
import { describe, test, expect, vi } from "vitest";
import {
  validatePptxUploadBytes,
  computeScheduledLockTime,
  loadLockedMemberStats,
  RNT_MAX_UPLOAD_BYTES,
  RNT_MIN_PPTX_BYTES,
} from "../rnt-public";

describe("validatePptxUploadBytes", () => {
  test.each(["relocated-ole", "ole-content-type", "activex-content-type", "macro-content-type",
    "ole-relationship", "control-relationship", "vba-relationship", "ole-element", "control-element",
    "encoded-ole-type", "relocated-xml", "relocated-relationship-xml"])(
    "rejects inert active semantics regardless of part name: %s", (signal) => {
      expect(validatePptxUploadBytes(readFileSync(`tests/fixtures/k4/${signal}.pptx`), "deck.pptx").ok).toBe(false);
    });
  test("retains legitimate generic package parts", () => {
    expect(validatePptxUploadBytes(readFileSync("tests/fixtures/k4/legitimate-package.pptx"), "deck.pptx").ok).toBe(true);
  });
  test("accepts an actual synthetic PPTX package", () => {
    const buf = readFileSync("tests/fixtures/k4/valid.pptx");
    const res = validatePptxUploadBytes(buf, "deck.pptx");
    expect(res.ok).toBe(true);
    expect(res.error).toBeUndefined();
  });

  test("rejects file exceeding 100 MB", () => {
    const buf = Buffer.alloc(RNT_MAX_UPLOAD_BYTES + 1);
    const res = validatePptxUploadBytes(buf, "huge.pptx");
    expect(res.ok).toBe(false);
    expect(res.error).toContain("File too large");
  });

  test("rejects file below minimum safe size (< 6 KB)", () => {
    const buf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]);
    const res = validatePptxUploadBytes(buf, "tiny.pptx");
    expect(res.ok).toBe(false);
    expect(res.error).toContain("too small");
  });

  test("rejects file without .pptx extension", () => {
    const buf = Buffer.alloc(RNT_MIN_PPTX_BYTES + 10);
    const res = validatePptxUploadBytes(buf, "deck.pdf");
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Please upload a PowerPoint (.pptx) presentation");
  });

  test("SC3: rejects PDF renamed to .pptx with explicit clear message", () => {
    const pdfMagic = Buffer.from("%PDF-1.4\n", "ascii");
    const buf = Buffer.concat([pdfMagic, Buffer.alloc(RNT_MIN_PPTX_BYTES)]);
    const res = validatePptxUploadBytes(buf, "sneaky_presentation.pptx");
    expect(res.ok).toBe(false);
    expect(res.error).toBe(
      "This is a PDF file renamed to .pptx, not a real PowerPoint presentation.",
    );
  });

  test("rejects corrupted file without ZIP header", () => {
    const fakeHeader = Buffer.from([0x00, 0x01, 0x02, 0x03]);
    const buf = Buffer.concat([fakeHeader, Buffer.alloc(RNT_MIN_PPTX_BYTES)]);
    const res = validatePptxUploadBytes(buf, "corrupt.pptx");
    expect(res.ok).toBe(false);
    expect(res.error).toContain("ZIP archive header missing");
  });
});

describe("computeScheduledLockTime", () => {
  test("computes opening time using chapter cutoff day offset and time of day", () => {
    const meetingDate = "2026-10-14";
    const chapter = {
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
      timezone: "Asia/Kolkata",
    };

    const { scheduledIso, formatted } = computeScheduledLockTime(meetingDate, chapter);

    expect(scheduledIso).toBe("2026-10-13T16:00:00.000Z");
    expect(formatted).toContain("Oct");
    expect(formatted).toContain("2026");
  });
});

describe("loadLockedMemberStats", () => {
  test.each([
    { ceus: 2 },
    { oneToOnes: 1, referralsGiven: 2 },
    { oneToOnes: null, referralsGiven: 2, ceus: 3 },
    { oneToOnes: "1", referralsGiven: 2, ceus: 3 },
    { oneToOnes: true, referralsGiven: 2, ceus: 3 },
    { oneToOnes: -1, referralsGiven: 2, ceus: 3 },
    { oneToOnes: Number.NaN, referralsGiven: 2, ceus: 3 },
    { oneToOnes: Infinity, referralsGiven: 2, ceus: 3 },
    { oneToOnes: 1000001, referralsGiven: 2, ceus: 3 },
    { oneToOnes: 1, referralsGiven: -1, ceus: 3 },
    { oneToOnes: 1, referralsGiven: 2, ceus: "2" },
    [],
    "invalid",
  ])("reports incomplete or invalid locked metrics without mapping fabricated zeros (%#)", async (slipsDraft) => {
    const db = { rawActivityData: { findFirst: async () => ({ reportMonth: "2026-10" }), findMany: async () => [
      { member: { firstName: "Synthetic", lastName: "Member" }, rawRowData: { slipsDraft } },
    ] } };
    await expect(loadLockedMemberStats("synthetic", new Date("2026-10-13T16:05:00Z"), db as never))
      .rejects.toThrow(/incomplete or invalid.*metrics/i);
  });
  test("retains explicit zeros, finite fractions and the renderer upper bound", async () => {
    const db = { rawActivityData: { findFirst: async () => ({ reportMonth: "2026-10" }), findMany: async () => [
      { member: { firstName: "Synthetic", lastName: "Member" }, rawRowData: { slipsDraft: { oneToOnes: 0, referralsGiven: 1000000, ceus: 0.5 } } },
    ] } };
    expect(await loadLockedMemberStats("synthetic", new Date("2026-10-13T16:05:00Z"), db as never))
      .toEqual({ "Synthetic Member": { oneToOnes: 0, referrals: 1000000, ceus: 0.5 } });
  });
  test("does not invent zero stats when the locked report has no slipsDraft", async () => {
    const db = { rawActivityData: { findFirst: async () => ({ reportMonth: "2026-10" }), findMany: async () => [{ member: { firstName: "Synthetic", lastName: "Member" }, rawRowData: {} }] } };
    expect(await loadLockedMemberStats("synthetic", new Date("2026-10-13T16:05:00Z"), db as never)).toEqual({});
  });
  test("refuses ambiguous duplicate report names instead of silently overwriting their stats", async () => {
    const row = { member: { firstName: "Synthetic", lastName: "Member" }, rawRowData: { slipsDraft: { ceus: 1 } } };
    const db = { rawActivityData: { findFirst: async () => ({ reportMonth: "2026-10" }), findMany: async () => [row, row] } };
    await expect(loadLockedMemberStats("synthetic", new Date("2026-10-13T16:05:00Z"), db as never)).rejects.toThrow();
  });
  test("SC5: queries only records strictly before the lock cutoff date", async () => {
    const cutoff = new Date("2026-10-13T16:00:00.000Z");
    const chapterId = "ch-test-1";

    const mockFindFirst = vi.fn().mockResolvedValue({ reportMonth: "2026-09" });
    const mockFindMany = vi.fn().mockResolvedValue([
      {
        member: { firstName: "Rahul", lastName: "Sharma" },
        rawRowData: {
          slipsDraft: {
            oneToOnes: 4,
            referralsGiven: 6,
            ceus: 2,
          },
        },
      },
      {
        member: { firstName: "Priya", lastName: "Patel" },
        rawRowData: {
          slipsDraft: {
            oneToOnes: 1,
            referralsGiven: 3,
            ceus: 0,
          },
        },
      },
    ]);

    const mockDb = {
      rawActivityData: {
        findFirst: mockFindFirst,
        findMany: mockFindMany,
      },
    } as any;

    const stats = await loadLockedMemberStats(chapterId, cutoff, mockDb);

    expect(mockFindFirst).toHaveBeenCalledWith({
      where: {
        chapterId,
        reportType: "MONTHLY",
        importedAt: { lt: cutoff },
      },
      orderBy: { reportMonth: "desc" },
      select: { reportMonth: true },
    });

    expect(mockFindMany).toHaveBeenCalledWith({
      where: {
        chapterId,
        reportType: "MONTHLY",
        reportMonth: "2026-09",
        importedAt: { lt: cutoff },
      },
      include: { member: true },
    });

    expect(stats).toEqual({
      "Rahul Sharma": { oneToOnes: 4, referrals: 6, ceus: 2 },
      "Priya Patel": { oneToOnes: 1, referrals: 3, ceus: 0 },
    });
  });
});
