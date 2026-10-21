/**
 * Import API Endpoint
 * POST /api/chapters/:chapterId/import
 *
 * Processes Excel file uploads and imports member activity data.
 * Supports two modes:
 * 1. Smart upload: file + reportType (auto-derives month from metadata)
 * 2. Legacy upload: palmsFile + reportMonth + weeksInPeriod
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { processImport, processPdfImport, processSponsorImport } from "@/lib/import/processor";
import { detectReportType, parseDateToMonth } from "@/lib/import/report-types";
import { isPdfBuffer, parsePdfBuffer } from "@/lib/import/pdf-parser";
import { planMembershipTenureImport, importMembershipTenure } from "@/lib/membership-tenure/import";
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
  reportType: z.enum([
    "PALMS",
    "SLIPS_AUDIT",
    "SPONSOR",
    "CHAPTER_ROSTER",
    "MEMBER_TRAINING",
  ]),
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

// POST /api/chapters/:chapterId/import
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(
      await auth(),
      chapterId,
      "chapter.manage",
    );
    if (!authorization.ok) return authorization.response;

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

        // Process PDF import
        if (validated.reportType === "PALMS") {
          const result = await processPdfImport({
            chapterId,
            reportMonth: derivedMonth,
            weeksInPeriod: 4,
            userId: authorization.actor.userId,
            pdfBuffer: fileBuffer,
          });

          if (!result.success) {
            return NextResponse.json(
              {
                success: false,
                error: "Import failed",
                details: result.errors,
              },
              { status: 400 }
            );
          }

          return NextResponse.json({
            success: true,
            data: result,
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
      // Note: processImport requires palmsBuffer, so for now
      // smart upload only fully supports PALMS reports
      switch (validated.reportType as BniReportType) {
        case "PALMS":
          palmsBuffer = fileBuffer;
          break;
        case "SLIPS_AUDIT":
          slipsBuffer = fileBuffer;
          return NextResponse.json(
            { error: "Smart upload for Slips Audit not yet supported. Please use the full upload form." },
            { status: 400 }
          );
        case "SPONSOR": {
          const result = await processSponsorImport({
            chapterId,
            reportMonth,
            userId: authorization.actor.userId,
            sponsorBuffer: fileBuffer,
            fileName: genericFile.name,
          });

          if (!result.success) {
            return NextResponse.json(
              {
                success: false,
                error: result.errors[0] || "Import failed",
                details: result.errors,
              },
              { status: 400 }
            );
          }

          return NextResponse.json({
            success: true,
            data: result,
          });
        }
        case "MEMBER_TRAINING":
        case "CHAPTER_ROSTER": {
          const rows: Array<{ firstName: string; lastName: string; cumulativeLength: string }> = [];
          if (sheetData && sheetData.length > 1) {
            const headerRow = (sheetData[0] as unknown[]) || [];
            const fnIdx = headerRow.findIndex((h) => String(h || "").toLowerCase().includes("first"));
            const lnIdx = headerRow.findIndex((h) => String(h || "").toLowerCase().includes("last"));
            const lenIdx = headerRow.findIndex((h) => {
              const str = String(h || "").toLowerCase();
              return str.includes("cumulative") || str.includes("length") || str.includes("tenure");
            });

            if (fnIdx !== -1 && lnIdx !== -1 && lenIdx !== -1) {
              for (let i = 1; i < sheetData.length; i++) {
                const row = sheetData[i] as unknown[];
                if (!row || row.length < 2) continue;
                const firstName = String(row[fnIdx] ?? "").trim();
                const lastName = String(row[lnIdx] ?? "").trim();
                const cumulativeLength = String(row[lenIdx] ?? "").trim();
                if (firstName && lastName && cumulativeLength) {
                  rows.push({ firstName, lastName, cumulativeLength });
                }
              }
            }
          }

          if (rows.length > 0) {
            const members = await prisma.member.findMany({
              where: { chapterId, status: "ACTIVE" },
              select: {
                id: true,
                chapterId: true,
                status: true,
                firstName: true,
                lastName: true,
                bniTotalMonths: true,
                updatedAt: true,
              },
            });
            const planned = planMembershipTenureImport(chapterId, rows, members);
            const applied = await importMembershipTenure(prisma, chapterId, {
              mode: "apply",
              rows,
              reviewedManifest: planned,
            });
            return NextResponse.json({
              success: true,
              data: {
                reportType: validated.reportType,
                importedCount: applied.appliedCount,
                manifest: applied.manifest,
              },
            });
          }

          return NextResponse.json({
            success: true,
            data: {
              reportType: validated.reportType,
              message: "Report uploaded successfully.",
            },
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
        const result = await processSponsorImport({
          chapterId,
          reportMonth,
          userId: authorization.actor.userId,
          sponsorBuffer,
          fileName: sponsorFile.name,
        });

        if (!result.success) {
          return NextResponse.json(
            {
              success: false,
              error: result.errors[0] || "Import failed",
              details: result.errors,
            },
            { status: 400 }
          );
        }

        return NextResponse.json({
          success: true,
          data: result,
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

      if (slipsFile && !validExtensions.includes(getExtension(slipsFile.name))) {
        return NextResponse.json(
          { error: "Slips Audit must be an Excel file (.xls or .xlsx)" },
          { status: 400 }
        );
      }

      if (sponsorFile && !validExtensions.includes(getExtension(sponsorFile.name))) {
        return NextResponse.json(
          { error: "Sponsor Report must be an Excel file (.xls or .xlsx)" },
          { status: 400 }
        );
      }

      palmsBuffer = await palmsFile.arrayBuffer();
      slipsBuffer = slipsFile ? await slipsFile.arrayBuffer() : undefined;
      sponsorBuffer = sponsorFile ? await sponsorFile.arrayBuffer() : undefined;
    }

    // Validate that palmsBuffer is set (required for import)
    if (!palmsBuffer) {
      return NextResponse.json(
        { error: "PALMS Report is required for import" },
        { status: 400 }
      );
    }

    // Process the import
    const result = await processImport({
      chapterId,
      reportMonth,
      weeksInPeriod,
      userId: authorization.actor.userId,
      palmsBuffer,
      slipsBuffer,
      sponsorBuffer,
    });

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Import failed",
          details: result.errors,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.issues },
        { status: 400 }
      );
    }

    console.error("Import error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
