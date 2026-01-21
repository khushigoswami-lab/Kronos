/**
 * BNI Credentials API Endpoint
 * GET /api/chapters/:chapterId/bni-credentials - Get credential status
 * POST /api/chapters/:chapterId/bni-credentials - Save credentials
 * DELETE /api/chapters/:chapterId/bni-credentials - Remove credentials
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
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
      session.user.chapterId !== chapterId
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const credential = await prisma.bniCredential.findUnique({
      where: { chapterId },
      select: {
        id: true,
        isValidated: true,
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
        createdBy: session.user.id,
      },
      update: {
        encryptedUsername: encrypted.encryptedUsername,
        encryptedPassword: encrypted.encryptedPassword,
        iv: encrypted.iv,
        isValidated: false,
        validationError: null,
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

    // Poll for validation result (up to 45 seconds)
    const startTime = Date.now();
    const timeout = 45000; // 45 seconds
    const pollInterval = 1000; // 1 second

    while (Date.now() - startTime < timeout) {
      // Wait before polling
      await new Promise((resolve) => setTimeout(resolve, pollInterval));

      // Check job status
      const job = await prisma.bniFetchJob.findUnique({
        where: { id: validationJob.id },
      });

      if (job?.status === "COMPLETED" || job?.status === "FAILED") {
        // Validation completed, get updated credential status
        const updatedCredential = await prisma.bniCredential.findUnique({
          where: { chapterId },
        });

        if (updatedCredential?.isValidated) {
          return NextResponse.json({
            success: true,
            validated: true,
            message: "Credentials validated successfully",
          });
        } else {
          return NextResponse.json(
            {
              success: false,
              validated: false,
              error: updatedCredential?.validationError || "Credential validation failed",
            },
            { status: 400 }
          );
        }
      }
    }

    // Timeout - validation is taking too long
    return NextResponse.json({
      success: true,
      validated: false,
      message: "Credentials saved, validation in progress",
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
      session.user.chapterId !== chapterId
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
