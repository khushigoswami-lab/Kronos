/**
 * BNI Credentials API Endpoint
 * GET /api/chapters/:chapterId/bni-credentials - Get credential status
 * POST /api/chapters/:chapterId/bni-credentials - Save credentials
 * DELETE /api/chapters/:chapterId/bni-credentials - Remove credentials
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { encryptCredentials } from "@/lib/crypto/credentials";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

const credentialSchema = z.object({
  username: z.string().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

// GET /api/chapters/:chapterId/bni-credentials
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check authorization
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const credential = await prisma.bniCredential.findUnique({
      where: { chapterId },
      select: {
        id: true,
        isValidated: true,
        validationStatus: true,
        lastValidatedAt: true,
        validationError: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      hasCredentials: !!credential,
      ...(credential && {
        isValidated: credential.isValidated,
        validationStatus: credential.validationStatus,
        lastValidatedAt: credential.lastValidatedAt,
        validationError: credential.validationError,
        createdAt: credential.createdAt,
        updatedAt: credential.updatedAt,
      }),
    });
  } catch (error) {
    console.error("Error fetching credentials:", error);
    return NextResponse.json(
      { error: "Failed to fetch credential status" },
      { status: 500 }
    );
  }
}

// POST /api/chapters/:chapterId/bni-credentials
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check authorization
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

    // Parse and validate request body
    const body = await request.json();
    const result = credentialSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { username, password } = result.data;

    // Encrypt credentials
    const encrypted = encryptCredentials({ username, password });

    // Upsert credential
    await prisma.bniCredential.upsert({
      where: { chapterId },
      create: {
        chapterId,
        encryptedUsername: encrypted.encryptedUsername,
        encryptedPassword: encrypted.encryptedPassword,
        iv: encrypted.iv,
        isValidated: false,
        validationStatus: "INITIALIZING",
        createdBy: session.user.id,
      },
      update: {
        encryptedUsername: encrypted.encryptedUsername,
        encryptedPassword: encrypted.encryptedPassword,
        iv: encrypted.iv,
        isValidated: false,
        validationStatus: "INITIALIZING",
        validationError: null,
      },
    });

    // Cancel any existing pending validation jobs to prevent duplicate execution
    await prisma.bniFetchJob.updateMany({
      where: {
        chapterId,
        triggerType: "VALIDATION",
        status: "PENDING",
      },
      data: {
        status: "FAILED",
        lastError: "Superseded by new credentials submission",
      },
    });

    // Auto-enable or upsert bniFetchSchedule
    await prisma.bniFetchSchedule.upsert({
      where: { chapterId },
      create: {
        chapterId,
        isEnabled: true,
      },
      update: {
        isEnabled: true,
      },
    });

    // Create a validation job to test credentials immediately
    const validationJob = await prisma.bniFetchJob.create({
      data: {
        chapterId,
        reportTypes: ["SPONSOR"], // Use fastest report type as placeholder
        reportMonth: null,
        priority: 100, // Highest priority for immediate validation
        status: "PENDING",
        triggeredBy: session.user.id,
        triggerType: "VALIDATION",
      },
    });

    // Return immediately - don't wait for validation
    return NextResponse.json({
      success: true,
      jobId: validationJob.id,
      message: "Credentials saved, validation started",
    });
  } catch (error) {
    console.error("Error saving credentials:", error);
    return NextResponse.json(
      { error: "Failed to save credentials" },
      { status: 500 }
    );
  }
}

// DELETE /api/chapters/:chapterId/bni-credentials
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check authorization
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Delete credential
    await prisma.bniCredential.deleteMany({
      where: { chapterId },
    });

    // Also disable any scheduled fetches
    await prisma.bniFetchSchedule.updateMany({
      where: { chapterId },
      data: { isEnabled: false },
    });

    return NextResponse.json({
      success: true,
      message: "Credentials removed successfully",
    });
  } catch (error) {
    console.error("Error deleting credentials:", error);
    return NextResponse.json(
      { error: "Failed to delete credentials" },
      { status: 500 }
    );
  }
}
