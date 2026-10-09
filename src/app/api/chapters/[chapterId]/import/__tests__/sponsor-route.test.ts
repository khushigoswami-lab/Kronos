// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockAuth,
  mockAuthorizeChapterAction,
  mockPrisma,
  mockProcessSponsorImport,
  mockGenerateSponsorPreview,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorizeChapterAction: vi.fn(),
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
  },
  mockProcessSponsorImport: vi.fn(),
  mockGenerateSponsorPreview: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorizeChapterAction,
}));
vi.mock("@/lib/chapter-api-access", () => ({
  userMayAccessChapterRoute: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/import/processor", () => ({
  processImport: vi.fn(),
  processPdfImport: vi.fn(),
  processSponsorImport: mockProcessSponsorImport,
  generateImportPreview: vi.fn(),
  generateSponsorPreview: mockGenerateSponsorPreview,
}));

import { POST as importPost } from "@/app/api/chapters/[chapterId]/import/route";
import { POST as previewPost } from "@/app/api/chapters/[chapterId]/import/preview/route";

const CHAPTER_ID = "11111111-2222-3333-4444-555555555555";
const routeParams = { params: Promise.resolve({ chapterId: CHAPTER_ID }) };

describe("Sponsor Import and Preview Route Endpoints (F07)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "user-1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID } });
    mockAuthorizeChapterAction.mockResolvedValue({
      ok: true,
      actor: { userId: "user-1", chapterId: CHAPTER_ID, memberId: null, capabilities: [], permissionRevision: "test" },
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_ID,
      name: "Kronos",
      bniConnectChapterName: "Kronos",
    });
  });

  describe("POST /api/chapters/[chapterId]/import (Smart upload SPONSOR)", () => {
    it("returns 200 with recalculated scores on successful sponsor upload", async () => {
      mockProcessSponsorImport.mockResolvedValue({
        success: true,
        importBatchId: "batch-1",
        reportMonth: "2026-10",
        membersProcessed: 5,
        membersMatched: 5,
        membersUnmatched: 0,
        unmatchedNames: [],
        dataImported: { fromPalms: 0, fromSlips: 0, sponsorsUpdated: 5 },
        scoresRecalculated: 25,
        errors: [],
      });

      const formData = new FormData();
      const file = new File(["dummy content"], "sponsor.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      formData.append("file", file);
      formData.append("reportType", "SPONSOR");

      const request = new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/import`, {
        method: "POST",
        body: formData,
      });

      const response = await importPost(request, routeParams);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.scoresRecalculated).toBe(25);
      expect(mockProcessSponsorImport).toHaveBeenCalledWith(
        expect.objectContaining({
          chapterId: CHAPTER_ID,
          userId: "user-1",
          fileName: "sponsor.xlsx",
        })
      );
    });

    it("returns 400 with specific error reason on failed sponsor upload", async () => {
      mockProcessSponsorImport.mockResolvedValue({
        success: false,
        importBatchId: "",
        reportMonth: "2026-10",
        membersProcessed: 0,
        membersMatched: 0,
        membersUnmatched: 0,
        unmatchedNames: [],
        dataImported: { fromPalms: 0, fromSlips: 0, sponsorsUpdated: 0 },
        scoresRecalculated: 0,
        errors: ["Content does not appear to be a Sponsor Report"],
      });

      const formData = new FormData();
      const file = new File(["corrupted content"], "bad_sponsor.xlsx");
      formData.append("file", file);
      formData.append("reportType", "SPONSOR");

      const request = new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/import`, {
        method: "POST",
        body: formData,
      });

      const response = await importPost(request, routeParams);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error).toBe("Content does not appear to be a Sponsor Report");
    });
  });

  describe("POST /api/chapters/[chapterId]/import/preview (SPONSOR)", () => {
    it("returns 200 with preview data on valid sponsor file", async () => {
      mockGenerateSponsorPreview.mockResolvedValue({
        reportType: "SPONSOR",
        reportMonth: "2026-10",
        weeksInPeriod: 4,
        memberMatches: { matched: [], unmatched: [], matchRate: 100 },
        validationWarnings: [],
        validationErrors: [],
        isValid: true,
        fileInfo: { sponsorRecordCount: 3 },
        sampleData: [],
        expectedChanges: { newRecords: 0, updatedRecords: 3 },
      });

      const formData = new FormData();
      const file = new File(["valid content"], "sponsor.xlsx");
      formData.append("file", file);
      formData.append("reportType", "SPONSOR");

      const request = new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/import/preview`, {
        method: "POST",
        body: formData,
      });

      const response = await previewPost(request, routeParams);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.reportType).toBe("SPONSOR");
      expect(mockGenerateSponsorPreview).toHaveBeenCalledWith(
        expect.objectContaining({
          chapterId: CHAPTER_ID,
        })
      );
    });

    it("returns 400 with specific error message on invalid sponsor preview", async () => {
      mockGenerateSponsorPreview.mockResolvedValue({
        reportType: "SPONSOR",
        reportMonth: "2026-10",
        weeksInPeriod: 4,
        memberMatches: { matched: [], unmatched: [], matchRate: 0 },
        validationWarnings: [],
        validationErrors: ["Chapter name mismatch in sponsor report: expected Kronos, got Apollo"],
        isValid: false,
        fileInfo: {},
        sampleData: [],
        expectedChanges: { newRecords: 0, updatedRecords: 0 },
      });

      const formData = new FormData();
      const file = new File(["mismatched content"], "sponsor.xlsx");
      formData.append("file", file);
      formData.append("reportType", "SPONSOR");

      const request = new NextRequest(`http://localhost/api/chapters/${CHAPTER_ID}/import/preview`, {
        method: "POST",
        body: formData,
      });

      const response = await previewPost(request, routeParams);
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe("Chapter name mismatch in sponsor report: expected Kronos, got Apollo");
    });
  });
});
