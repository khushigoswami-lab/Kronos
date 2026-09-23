import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { detectReportType } from "@/lib/import/excel-parser";
import { isPdfBuffer, parsePdfBuffer } from "@/lib/import/pdf-parser";
import * as XLSX from "xlsx";
import type { BniReportType } from "@/types/import";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> }
) {
  try {
    const user = await requireAuth();
    const { chapterId } = await params;

    // Verify access to chapter
    if (
      user.role !== "SUPER_ADMIN" &&
      !(await userMayAccessChapterRoute(user, chapterId))
    ) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File;
    const forceType = formData.get("forceType") as BniReportType | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // Read file buffer
    const buffer = await file.arrayBuffer();

    // Check if it's a PDF file
    if (isPdfBuffer(buffer)) {
      const pdfResult = await parsePdfBuffer(buffer);

      if (!pdfResult.success) {
        return NextResponse.json(
          { error: pdfResult.error || "Failed to parse PDF" },
          { status: 400 }
        );
      }

      // PDF parsing successful - return detection result
      return NextResponse.json({
        type: pdfResult.data!.type,
        confidence: "high",
        metadata: pdfResult.data!.metadata,
        rowCount: pdfResult.data!.rows.length,
        isPdf: true,
        warnings: pdfResult.warnings,
      });
    }

    // Handle Excel files
    const workbook = XLSX.read(buffer, { type: "array" });

    // Get first sheet
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];

    if (!sheet) {
      return NextResponse.json(
        { error: "No data found in file" },
        { status: 400 }
      );
    }

    // Convert to 2D array and detect type
    const sheetData = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
    const detection = detectReportType(sheetData);

    // If forceType provided, validate it matches (or override)
    if (forceType) {
      if (detection.type && detection.type !== forceType) {
        return NextResponse.json({
          type: forceType,
          confidence: "low",
          headerRow: detection.headerRow,
          dataStartRow: detection.dataStartRow,
          metadata: detection.metadata,
          warning: `File appears to be ${detection.type}, but processing as ${forceType}`,
        });
      }

      return NextResponse.json({
        type: forceType,
        confidence: detection.type === forceType ? detection.confidence : "low",
        headerRow: detection.headerRow,
        dataStartRow: detection.dataStartRow,
        metadata: detection.metadata,
      });
    }

    return NextResponse.json(detection);
  } catch (error) {
    console.error("Detection error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Detection failed" },
      { status: 500 }
    );
  }
}
