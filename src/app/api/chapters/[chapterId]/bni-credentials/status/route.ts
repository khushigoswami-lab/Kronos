import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string }> };

export async function GET(
  request: NextRequest,
  { params }: RouteParams
): Promise<NextResponse> {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { chapterId } = await params;

    // Get credential status
    const credential = await prisma.bniCredential.findUnique({
      where: { chapterId },
      select: {
        validationStatus: true,
        isValidated: true,
        validationError: true,
        lastValidatedAt: true,
      },
    });

    if (!credential) {
      return NextResponse.json(
        { error: "No credentials found for this chapter", hasCredentials: false },
        { status: 404 }
      );
    }

    // Auto-heal: ensure schedule is enabled
    await prisma.bniFetchSchedule.upsert({
      where: { chapterId },
      create: {
        chapterId,
        isEnabled: true,
        useMeetingDayScheduling: true,
        autoFetchPalms: true,
        autoFetchSponsor: true,
        autoFetchSlipsAudit: true,
        autoImportReports: true,
        timezone: "Asia/Kolkata",
      },
      update: {
        isEnabled: true,
      },
    }).catch(() => {});

    // Auto-heal: If credentials are not validated, ensure a validation job is active
    if (!credential.isValidated) {
      const activeJob = await prisma.bniFetchJob.findFirst({
        where: {
          chapterId,
          status: { in: ["PENDING", "PROCESSING"] },
        },
      });

      if (!activeJob) {
        // Clear old failed validation jobs
        await prisma.bniFetchJob.deleteMany({
          where: {
            chapterId,
            triggerType: "VALIDATION",
            status: "FAILED",
          },
        }).catch(() => {});

        // Queue immediate validation job
        await prisma.bniFetchJob.create({
          data: {
            chapterId,
            reportTypes: ["SPONSOR"],
            status: "PENDING",
            priority: 100,
            triggeredBy: session.user.id || "SYSTEM",
            triggerType: "VALIDATION",
          },
        }).catch(() => {});
      }
    }

    return NextResponse.json({
      hasCredentials: true,
      validationStatus: credential.validationStatus,
      isValidated: credential.isValidated,
      error: credential.validationError,
      lastValidatedAt: credential.lastValidatedAt,
    });
  } catch (error) {
    console.error("Error fetching credential status:", error);
    return NextResponse.json(
      { error: "Failed to fetch credential status" },
      { status: 500 }
    );
  }
}
