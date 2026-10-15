import { describe, expect, it, vi, beforeEach } from "vitest";
import { generateSponsorPreview, processSponsorImport } from "../processor";
import * as XLSX from "xlsx";
import { parseExcelBuffer } from "../excel-parser";

const { mockRecalculate, mockPrisma } = vi.hoisted(() => ({
  mockRecalculate: vi.fn(),
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn() },
    importBatch: { create: vi.fn(), update: vi.fn() },
    rawActivityData: { findFirst: vi.fn(), update: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/scoring/calculator", () => ({
  recalculateAllScores: mockRecalculate,
}));

describe("Sponsor import and preview processing (F07)", () => {
  const chapterId = "chapter-123";
  const reportMonth = "2026-10";
  const userId = "user-123";

  beforeEach(() => {
    vi.clearAllMocks();
    mockRecalculate.mockResolvedValue({ monthsProcessed: 6, membersProcessed: 25 });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      id: chapterId,
      name: "Kronos",
      bniCredential: { bniConnectChapterName: "Kronos" },
    });
    mockPrisma.member.findMany.mockResolvedValue([
      { id: "member-1", firstName: "Fixture", lastName: "Sponsor" },
      { id: "member-2", firstName: "Other", lastName: "Member" },
    ]);
    mockPrisma.importBatch.create.mockResolvedValue({ id: "batch-1" });
    mockPrisma.importBatch.update.mockResolvedValue({ id: "batch-1" });
    mockPrisma.rawActivityData.findFirst.mockResolvedValue(null);
    mockPrisma.rawActivityData.create.mockResolvedValue({ id: "raw-1" });
    mockPrisma.rawActivityData.update.mockResolvedValue({ id: "raw-1" });
    mockPrisma.rawActivityData.updateMany.mockResolvedValue({ count: 1 });
  });

  const validHtml = `
    <!-- SPONSOR REPORT -->
    <table id="parameter_table"><tr><td>Chapter:</td><td>Kronos</td></tr></table>
    <table id="__bookmark_1">
      <tr><th>Sponsor Name</th><th>Count</th></tr>
      <tr id="__TOC_1"><td>Fixture Sponsor</td><td>7</td></tr>
      <tr><td></td><td></td><td></td><td>New Recruit</td><td>Region</td><td>Kronos</td><td>01/10/2026</td></tr>
    </table>
  `;

  const malformedHtml = `
    <html><body><div>Not a sponsor report</div></body></html>
  `;

  const emptySponsorHtml = `
    <!-- SPONSOR REPORT -->
    <table id="parameter_table"><tr><td>Chapter:</td><td>Kronos</td></tr></table>
    <table id="__bookmark_1"><tr><td>No records</td></tr></table>
  `;

  const mismatchChapterHtml = `
    <!-- SPONSOR REPORT -->
    <table id="parameter_table"><tr><td>Chapter:</td><td>Different Chapter</td></tr></table>
    <table id="__bookmark_1">
      <tr><th>Sponsor Name</th><th>Count</th></tr>
      <tr id="__TOC_1"><td>Fixture Sponsor</td><td>7</td></tr>
      <tr><td></td><td></td><td></td><td>New Recruit</td><td>Region</td><td>Different Chapter</td><td>01/10/2026</td></tr>
    </table>
  `;

  // Three dated recruit rows cannot establish the sponsor's all-time total.
  // The October upload must not turn an existing lifetime 7 into October's 1.
  function sponsorWorkbook() {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
      ["Sponsor First Name", "Sponsor Last Name", "Membered First Name", "Membered Last Name", "Application Date", "Total Members Sponsored"],
      ["Fixture", "Sponsor", "Test", "August", "01/08/2026", 7],
      ["Fixture", "Sponsor", "Test", "September", "01/09/2026", 7],
      ["Fixture", "Sponsor", "Test", "October", "01/10/2026", 7],
    ]), "Sponsors");
    return XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  }

  it("preserves lifetime 7 when an August/September/October workbook imports October's one sponsorship", async () => {
    const buffer = sponsorWorkbook();
    const parsed = parseExcelBuffer(buffer, { dateFilter: { from: reportMonth, to: reportMonth } });
    expect(parsed.data?.type).toBe("SPONSOR");
    if (parsed.data?.type !== "SPONSOR") throw new Error("Wrong fixture type");
    expect(parsed.data.records).toHaveLength(1);
    expect(parsed.data.aggregatedByMember[0].sponsorshipsInPeriod).toBe(1);
    const row = { id: "raw-1", sponsorships: 0, rawRowData: { lifetimeSponsorships: 7, palmsBase: { present: 4 } } };
    mockPrisma.rawActivityData.findFirst.mockImplementation(async () => structuredClone(row));
    mockPrisma.rawActivityData.update.mockImplementation(async ({ data }) => Object.assign(row, data));
    const result = await processSponsorImport({ chapterId, reportMonth, userId, sponsorBuffer: buffer });
    expect(result.success).toBe(true);
    expect(row.sponsorships).toBe(1);
    expect(row.rawRowData).toEqual({ lifetimeSponsorships: 7, palmsBase: { present: 4 } });
  });

  it("does not invent lifetime totals when an Excel upload creates a missing monthly row", async () => {
    await processSponsorImport({ chapterId, reportMonth, userId, sponsorBuffer: sponsorWorkbook() });
    const created = mockPrisma.rawActivityData.create.mock.calls.map(([args]) => args.data);
    expect(created.length).toBeGreaterThan(0);
    expect(created.every((row) => !Object.hasOwn(row.rawRowData, "lifetimeSponsorships"))).toBe(true);
    expect(created[0].sponsorships).toBe(1);
  });

  it("warns in the Excel preview that lifetime totals are preserved", async () => {
    const preview = await generateSponsorPreview({ chapterId, reportMonth, sponsorBuffer: sponsorWorkbook() });
    expect(preview.isValid).toBe(true);
    expect(preview.validationWarnings.join(" ")).toMatch(/lifetime.*preserv/i);
  });

  it("does not lower an existing lifetime total from a smaller HTML total", async () => {
    const row = { id: "raw-1", sponsorships: 0, rawRowData: { lifetimeSponsorships: 9 } };
    mockPrisma.rawActivityData.findFirst.mockImplementation(async () => structuredClone(row));
    mockPrisma.rawActivityData.update.mockImplementation(async ({ data }) => Object.assign(row, data));
    const result = await processSponsorImport({ chapterId, reportMonth, userId, sponsorBuffer: new TextEncoder().encode(validHtml).buffer });
    expect(result.success).toBe(true);
    expect(row.rawRowData.lifetimeSponsorships).toBe(9);
  });

  describe("generateSponsorPreview", () => {
    it("returns specific error for malformed sponsor report content", async () => {
      const buffer = new TextEncoder().encode(malformedHtml).buffer;
      const preview = await generateSponsorPreview({
        chapterId,
        reportMonth,
        sponsorBuffer: buffer,
      });

      expect(preview.isValid).toBe(false);
      expect(preview.validationErrors.length).toBeGreaterThan(0);
      expect(preview.validationErrors[0]).toMatch(/does not appear to be a sponsor report/i);
    });

    it("returns specific error for empty sponsor report", async () => {
      const buffer = new TextEncoder().encode(emptySponsorHtml).buffer;
      const preview = await generateSponsorPreview({
        chapterId,
        reportMonth,
        sponsorBuffer: buffer,
      });

      expect(preview.isValid).toBe(false);
      expect(preview.validationErrors[0]).toMatch(/no recognized sponsor groups/i);
    });

    it("returns specific error for chapter name mismatch", async () => {
      const buffer = new TextEncoder().encode(mismatchChapterHtml).buffer;
      const preview = await generateSponsorPreview({
        chapterId,
        reportMonth,
        sponsorBuffer: buffer,
      });

      expect(preview.isValid).toBe(false);
      expect(preview.validationErrors[0]).toMatch(/does not match expected chapter/i);
    });

    it("returns valid preview for well-formed sponsor report", async () => {
      const buffer = new TextEncoder().encode(validHtml).buffer;
      const preview = await generateSponsorPreview({
        chapterId,
        reportMonth,
        sponsorBuffer: buffer,
      });

      expect(preview.isValid).toBe(true);
      expect(preview.reportType).toBe("SPONSOR");
      expect(preview.fileInfo.sponsorRecordCount).toBe(1);
      expect(preview.memberMatches.matched).toHaveLength(1);
      expect(preview.memberMatches.matched[0].memberName).toBe("Fixture Sponsor");
    });
  });

  describe("processSponsorImport", () => {
    it("returns specific error on malformed sponsor report", async () => {
      const buffer = new TextEncoder().encode(malformedHtml).buffer;
      const result = await processSponsorImport({
        chapterId,
        reportMonth,
        userId,
        sponsorBuffer: buffer,
      });

      expect(result.success).toBe(false);
      expect(result.errors[0]).toMatch(/does not appear to be a sponsor report/i);
      expect(mockRecalculate).not.toHaveBeenCalled();
    });

    it("returns specific error on chapter name mismatch", async () => {
      const buffer = new TextEncoder().encode(mismatchChapterHtml).buffer;
      const result = await processSponsorImport({
        chapterId,
        reportMonth,
        userId,
        sponsorBuffer: buffer,
      });

      expect(result.success).toBe(false);
      expect(result.errors[0]).toMatch(/does not match expected chapter/i);
      expect(mockRecalculate).not.toHaveBeenCalled();
    });

    it("successfully imports valid sponsor report and triggers score recalculation", async () => {
      const buffer = new TextEncoder().encode(validHtml).buffer;
      const result = await processSponsorImport({
        chapterId,
        reportMonth,
        userId,
        sponsorBuffer: buffer,
      });

      expect(result.success).toBe(true);
      expect(result.membersProcessed).toBe(1);
      expect(result.membersMatched).toBe(1);
      expect(result.dataImported.sponsorsUpdated).toBe(1);

      // Verify rawActivityData was created or updated with lifetime count and monthly count
      expect(mockPrisma.rawActivityData.create).toHaveBeenCalled();
      const createCalls = mockPrisma.rawActivityData.create.mock.calls;
      const matchingCall = createCalls.find(
        (call: any) => call[0].data.memberId === "member-1"
      );
      expect(matchingCall).toBeDefined();

      // Verify score recalculation was triggered
      expect(mockRecalculate).toHaveBeenCalledWith(chapterId);
      expect(result.scoresRecalculated).toBe(25);
    });
  });
});
