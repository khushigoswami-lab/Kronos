import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  activeFetchJobWhere,
  failStaleChapterFetchJobs,
  BNI_FETCH_STALE_MS,
} from "@/lib/bni-fetch-job-cleanup";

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

    await prisma.bniFetchSchedule
      .upsert({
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
      })
      .catch(() => {});

    await failStaleChapterFetchJobs(chapterId).catch(() => {});

    let validationError = credential.validationError;

    // If not validated, queue one validation job — never recreate forever after failure.
    if (!credential.isValidated) {
      const activeJob = await prisma.bniFetchJob.findFirst({
        where: activeFetchJobWhere(chapterId),
      });

      if (!activeJob) {
        const recentFailedValidation = await prisma.bniFetchJob.findFirst({
          where: {
            chapterId,
            triggerType: "VALIDATION",
            status: "FAILED",
            createdAt: { gte: new Date(Date.now() - BNI_FETCH_STALE_MS) },
          },
          orderBy: { createdAt: "desc" },
          select: { lastError: true },
        });

        if (recentFailedValidation) {
          validationError =
            recentFailedValidation.lastError ||
            validationError ||
            "BNI credential validation failed. Update credentials and retry.";
          if (validationError !== credential.validationError) {
            await prisma.bniCredential
              .update({
                where: { chapterId },
                data: {
                  validationError,
                  validationStatus: "FAILED",
                  isValidated: false,
                },
              })
              .catch(() => {});
          }
        } else {
          await prisma.bniFetchJob
            .deleteMany({
              where: {
                chapterId,
                triggerType: "VALIDATION",
                status: "FAILED",
              },
            })
            .catch(() => {});

          await prisma.bniFetchJob
            .create({
              data: {
                chapterId,
                reportTypes: ["SPONSOR"],
                status: "PENDING",
                priority: 100,
                triggeredBy: session.user.id || "SYSTEM",
                triggerType: "VALIDATION",
              },
            })
            .catch(() => {});
        }
      }
    }

    return NextResponse.json({
      hasCredentials: true,
      validationStatus: credential.validationStatus,
      isValidated: credential.isValidated,
      error: validationError,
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
