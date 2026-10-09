/**
 * Import Preview API Endpoint
 * POST /api/chapters/:chapterId/import/preview
 *
 * Validates and previews import without committing changes.
 * Supports two modes:
 * 1. Smart upload: file + reportType (auto-derives month from metadata)
 * 2. Legacy upload: palmsFile + reportMonth + weeksInPeriod
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { generateImportPreview, generateSponsorPreview } from "@/lib/import/processor";
import { detectReportType, parseDateToMonth } from "@/lib/import/report-types";
import { isPdfBuffer, parsePdfBuffer } from "@/lib/import/pdf-parser";
import type { BniReportType } from "@/types/import";
import * as XLSX from "xlsx";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// Legacy form schema (when reportMonth is provided)
const legacyFormSchema = z.object({
  reportMonth: z.string().regex(/^\d{4}-\d{2}$/, "Invalid month format (YYYY-MM)"),
  weeksInPeriod: z.coerce.number().int().min(1).max(5),
});

// Smart upload schema (when reportType is provided)
const smartUploadSchema = z.object({
  reportType: z.enum(["PALMS", "SLIPS_AUDIT", "SPONSOR"]),
});

/**
 * Parse date string in various formats to YYYY-MM
 * Handles: DD-MM-YY, DD-MM-YYYY, YYYY-MM-DD, etc.
 */
function parseDateStringToMonth(dateStr: string): string | null {
  if (!dateStr) return null;

  // Try DD-MM-YY format (e.g., "01-01-26")
  const ddmmyyMatch = dateStr.match(/^(\d{1,2})-(\d{1,2})-(\d{2})$/);
  if (ddmmyyMatch) {
    const year = parseInt(ddmmyyMatch[3], 10);
    const fullYear = year < 50 ? 2000 + year : 1900 + year;
    const month = ddmmyyMatch[2].padStart(2, "0");
    return `${fullYear}-${month}`;
  }

  // Try DD-MM-YYYY format
  const ddmmyyyyMatch = dateStr.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (ddmmyyyyMatch) {
    const month = ddmmyyyyMatch[2].padStart(2, "0");
    return `${ddmmyyyyMatch[3]}-${month}`;
  }

  // Fall back to parseDateToMonth
  return parseDateToMonth(dateStr);
}

// POST /api/chapters/:chapterId/import/preview
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Chapter admins can only access their own chapter
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    // Parse multipart form data
    const formData = await request.formData();

    // Check if this is smart upload mode (file + reportType) or legacy mode
    const genericFile = formData.get("file") as File | null;
    const reportType = formData.get("reportType") as string | null;
    const isSmartUpload = genericFile && reportType;

    let palmsBuffer: ArrayBuffer | undefined;
    let slipsBuffer: ArrayBuffer | undefined;
    let sponsorBuffer: ArrayBuffer | undefined;
    let reportMonth: string;
    let weeksInPeriod: number;

    if (isSmartUpload) {
      // Smart upload mode: auto-derive reportMonth from file metadata
      const validated = smartUploadSchema.parse({ reportType });
      const fileBuffer = await genericFile.arrayBuffer();

      // Check if it's a PDF file
      if (isPdfBuffer(fileBuffer)) {
        const pdfResult = await parsePdfBuffer(fileBuffer);

        if (!pdfResult.success) {
          return NextResponse.json(
            { error: pdfResult.error || "Failed to parse PDF" },
            { status: 400 }
          );
        }

        // Extract month from PDF metadata
        let derivedMonth: string | null = null;
        if (pdfResult.data?.metadata.dateFrom) {
          derivedMonth = parseDateStringToMonth(pdfResult.data.metadata.dateFrom);
        } else if (pdfResult.data?.metadata.dateTo) {
          derivedMonth = parseDateStringToMonth(pdfResult.data.metadata.dateTo);
        }

        if (!derivedMonth) {
          const now = new Date();
          derivedMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
        }

        // For PDF PALMS reports, generate preview from parsed data
        if (validated.reportType === "PALMS" && pdfResult.data) {
          const pdfRows = pdfResult.data.rows;
          return NextResponse.json({
            success: true,
            data: {
              reportMonth: derivedMonth,
              weeksInPeriod: 4,
              fileInfo: {
                palmsChapterName: pdfResult.data.metadata.chapterName,
                palmsDateRange: `${pdfResult.data.metadata.dateFrom} to ${pdfResult.data.metadata.dateTo}`,
                isPdf: true,
              },
              memberMatches: {
                matched: pdfRows.length,
                unmatched: 0,
                total: pdfRows.length,
                details: pdfRows.map((row: { firstName: string; lastName: string }) => ({
                  importName: `${row.firstName} ${row.lastName}`,
                  matchedMember: null,
                  confidence: 0,
                })),
              },
              expectedChanges: {
                newRecords: pdfRows.length,
                updatedRecords: 0,
              },
              validationErrors: [],
              validationWarnings: pdfResult.warnings,
            },
          });
        }

        return NextResponse.json(
          { error: "PDF parsing only supported for PALMS reports" },
          { status: 400 }
        );
      }

      // Parse the file as Excel to get metadata using XLSX directly
      let sheetData: unknown[][];
      try {
        const workbook = XLSX.read(fileBuffer, {
          type: "array",
          codepage: 65001,
          cellDates: true,
        });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        sheetData = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
      } catch {
        return NextResponse.json(
          { error: "Failed to parse Excel file" },
          { status: 400 }
        );
      }

      const detection = detectReportType(sheetData);

      // Extract reportMonth from metadata
      const metadata = detection.metadata;
      let derivedMonth: string | null = null;

      if (metadata?.dateFrom) {
        derivedMonth = parseDateStringToMonth(metadata.dateFrom);
      } else if (metadata?.dateTo) {
        derivedMonth = parseDateStringToMonth(metadata.dateTo);
      }

      if (!derivedMonth) {
        // Default to current month if no date found
        const now = new Date();
        derivedMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      }

      reportMonth = derivedMonth;
      weeksInPeriod = 4; // Default to 4 weeks

      // Assign buffer based on report type
      // Note: generateImportPreview requires palmsBuffer, so for now
      // smart upload only fully supports PALMS reports
      switch (validated.reportType as BniReportType) {
        case "PALMS":
          palmsBuffer = fileBuffer;
          break;
        case "SLIPS_AUDIT":
          slipsBuffer = fileBuffer;
          // For slips-only preview, we need a dummy PALMS buffer
          // Return error for now until multi-report preview is supported
          return NextResponse.json(
            { error: "Smart upload for Slips Audit not yet supported. Please use the full upload form." },
            { status: 400 }
          );
        case "SPONSOR": {
          const preview = await generateSponsorPreview({
            chapterId,
            reportMonth,
            sponsorBuffer: fileBuffer,
          });

          if (!preview.isValid) {
            return NextResponse.json(
              {
                error: preview.validationErrors[0] || "Failed to parse or validate Sponsor report",
                details: preview.validationErrors,
              },
              { status: 400 }
            );
          }

          return NextResponse.json({
            success: true,
            data: preview,
          });
        }
      }
    } else {
      // Legacy mode: require reportMonth and weeksInPeriod
      const reportMonthField = formData.get("reportMonth") as string;
      const weeksInPeriodField = formData.get("weeksInPeriod") as string;

      const validatedFields = legacyFormSchema.parse({
        reportMonth: reportMonthField,
        weeksInPeriod: parseInt(weeksInPeriodField, 10),
      });

      reportMonth = validatedFields.reportMonth;
      weeksInPeriod = validatedFields.weeksInPeriod;

      // Get files
      const palmsFile = formData.get("palmsFile") as File | null;
      const slipsFile = formData.get("slipsFile") as File | null;
      const sponsorFile = formData.get("sponsorFile") as File | null;

      if (!palmsFile && sponsorFile) {
        const validExtensions = [".xls", ".xlsx"];
        const getExtension = (filename: string) =>
          filename.slice(filename.lastIndexOf(".")).toLowerCase();

        if (!validExtensions.includes(getExtension(sponsorFile.name))) {
          return NextResponse.json(
            { error: "Sponsor Report must be an Excel file (.xls or .xlsx)" },
            { status: 400 }
          );
        }

        const sponsorBuffer = await sponsorFile.arrayBuffer();
        const preview = await generateSponsorPreview({
          chapterId,
          reportMonth,
          sponsorBuffer,
        });

        if (!preview.isValid) {
          return NextResponse.json(
            {
              error: preview.validationErrors[0] || "Failed to parse or validate Sponsor report",
              details: preview.validationErrors,
            },
            { status: 400 }
          );
        }

        return NextResponse.json({
          success: true,
          data: preview,
        });
      }

      if (!palmsFile) {
        return NextResponse.json(
          { error: "PALMS Report file is required" },
          { status: 400 }
        );
      }

      // Validate file types
      const validExtensions = [".xls", ".xlsx"];
      const getExtension = (filename: string) =>
        filename.slice(filename.lastIndexOf(".")).toLowerCase();

      if (!validExtensions.includes(getExtension(palmsFile.name))) {
        return NextResponse.json(
          { error: "PALMS Report must be an Excel file (.xls or .xlsx)" },
          { status: 400 }
        );
      }

      palmsBuffer = await palmsFile.arrayBuffer();
      slipsBuffer = slipsFile ? await slipsFile.arrayBuffer() : undefined;
      sponsorBuffer = sponsorFile ? await sponsorFile.arrayBuffer() : undefined;
    }

    // Validate that palmsBuffer is set (required for preview)
    if (!palmsBuffer) {
      return NextResponse.json(
        { error: "PALMS Report is required for preview" },
        { status: 400 }
      );
    }

    // Generate preview
    const preview = await generateImportPreview({
      chapterId,
      reportMonth,
      weeksInPeriod,
      palmsBuffer,
      slipsBuffer,
      sponsorBuffer,
    });

    return NextResponse.json({
      success: true,
      data: preview,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.issues },
        { status: 400 }
      );
    }

    console.error("Preview error:", error);
    return NextResponse.json(
      {
        error: "Preview failed",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
