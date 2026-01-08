/**
 * Import Preview API Endpoint
 * POST /api/chapters/:chapterId/import/preview
 *
 * Validates and previews import without committing changes.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { generateImportPreview } from "@/lib/import/processor";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const formSchema = z.object({
  reportMonth: z.string().regex(/^\d{4}-\d{2}$/, "Invalid month format (YYYY-MM)"),
  weeksInPeriod: z.coerce.number().int().min(1).max(5),
});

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

    // Convert files to ArrayBuffers
    const palmsBuffer = await palmsFile.arrayBuffer();
    const slipsBuffer = slipsFile ? await slipsFile.arrayBuffer() : undefined;
    const sponsorBuffer = sponsorFile ? await sponsorFile.arrayBuffer() : undefined;

    // Generate preview
    const preview = await generateImportPreview({
      chapterId,
      reportMonth: validatedFields.reportMonth,
      weeksInPeriod: validatedFields.weeksInPeriod,
      palmsBuffer,
      slipsBuffer,
      sponsorBuffer,
    });

    return NextResponse.json({
      success: true,
      data: preview,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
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
