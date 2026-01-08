/**
 * Import API Endpoint
 * POST /api/chapters/:chapterId/import
 *
 * Processes Excel file uploads and imports member activity data.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { processImport } from "@/lib/import/processor";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const formSchema = z.object({
  reportMonth: z.string().regex(/^\d{4}-\d{2}$/, "Invalid month format (YYYY-MM)"),
  weeksInPeriod: z.coerce.number().int().min(1).max(5),
});

// POST /api/chapters/:chapterId/import
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Chapter admins can only import to their own chapter
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      session.user.chapterId !== chapterId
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

    // Validate required fields
    const reportMonth = formData.get("reportMonth") as string;
    const weeksInPeriod = formData.get("weeksInPeriod") as string;

    const validatedFields = formSchema.parse({
      reportMonth,
      weeksInPeriod: parseInt(weeksInPeriod, 10),
    });

    // Get files
    const palmsFile = formData.get("palmsFile") as File | null;
    const slipsFile = formData.get("slipsFile") as File | null;
    const sponsorFile = formData.get("sponsorFile") as File | null;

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

    // Convert files to ArrayBuffers
    const palmsBuffer = await palmsFile.arrayBuffer();
    const slipsBuffer = slipsFile ? await slipsFile.arrayBuffer() : undefined;
    const sponsorBuffer = sponsorFile ? await sponsorFile.arrayBuffer() : undefined;

    // Process the import
    const result = await processImport({
      chapterId,
      reportMonth: validatedFields.reportMonth,
      weeksInPeriod: validatedFields.weeksInPeriod,
      userId: session.user.id,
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
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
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
