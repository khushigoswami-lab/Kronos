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

const credentialSchema = z
  .object({
    username: z.string().min(1).optional(),
    password: z.string().min(1).optional(),
    bniConnectChapterName: z
      .string()
      .trim()
      .max(120, "BNI Connect chapter name is too long")
      .nullable()
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasUser = Boolean(data.username?.trim());
    const hasPass = Boolean(data.password?.trim());
    if (hasUser !== hasPass) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Username and password must both be provided",
        path: hasUser ? ["password"] : ["username"],
      });
    }
    if (!hasUser && data.bniConnectChapterName === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide credentials and/or a BNI Connect chapter name",
        path: ["bniConnectChapterName"],
      });
    }
  });

// GET /api/chapters/:chapterId/bni-credentials
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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
        bniConnectChapterName: true,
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
        bniConnectChapterName: credential.bniConnectChapterName,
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

    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const body = await request.json();
    const result = credentialSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { username, password, bniConnectChapterName } = result.data;
    const normalizedBniChapter =
      bniConnectChapterName === undefined
        ? undefined
        : bniConnectChapterName && bniConnectChapterName.length > 0
          ? bniConnectChapterName
          : null;

    const existing = await prisma.bniCredential.findUnique({
      where: { chapterId },
      select: { id: true },
    });

    // Chapter-name-only update (credentials already saved)
    if (!username?.trim() || !password?.trim()) {
      if (!existing) {
        return NextResponse.json(
          { error: "Save BNI Connect credentials before setting the chapter name" },
          { status: 400 }
        );
      }

      await prisma.bniCredential.update({
        where: { chapterId },
        data: {
          ...(normalizedBniChapter !== undefined
            ? { bniConnectChapterName: normalizedBniChapter }
            : {}),
        },
      });

      return NextResponse.json({
        success: true,
        message: "BNI Connect chapter name saved",
      });
    }

    const encrypted = encryptCredentials({ username, password });

    await prisma.bniCredential.upsert({
      where: { chapterId },
      create: {
        chapterId,
        encryptedUsername: encrypted.encryptedUsername,
        encryptedPassword: encrypted.encryptedPassword,
        iv: encrypted.iv,
        bniConnectChapterName: normalizedBniChapter ?? null,
        isValidated: false,
        validationStatus: "INITIALIZING",
        createdBy: session.user.id,
      },
      update: {
        encryptedUsername: encrypted.encryptedUsername,
        encryptedPassword: encrypted.encryptedPassword,
        iv: encrypted.iv,
        ...(normalizedBniChapter !== undefined
          ? { bniConnectChapterName: normalizedBniChapter }
          : {}),
        isValidated: false,
        validationStatus: "INITIALIZING",
        validationError: null,
      },
    });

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

    const validationJob = await prisma.bniFetchJob.create({
      data: {
        chapterId,
        reportTypes: ["SPONSOR"],
        reportMonth: null,
        priority: 100,
        status: "PENDING",
        triggeredBy: session.user.id,
        triggerType: "VALIDATION",
      },
    });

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

    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.bniCredential.deleteMany({
      where: { chapterId },
    });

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
