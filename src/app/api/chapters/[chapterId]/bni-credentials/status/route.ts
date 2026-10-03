import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ chapterId: string }> };

/**
 * Read-only credential status. Validation, schedule enablement, stale-job
 * repair and fetch queuing are explicit operations; a status poll never
 * changes them.
 */
export async function GET(
  _request: NextRequest,
  { params }: RouteParams,
): Promise<NextResponse> {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(
      session,
      chapterId,
      "credentials.read",
    );
    if (!authorization.ok) return authorization.response;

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
        { status: 404 },
      );
    }

    return NextResponse.json({
      hasCredentials: true,
      validationStatus: credential.validationStatus,
      isValidated: credential.isValidated,
      hasValidationError: Boolean(credential.validationError),
      lastValidatedAt: credential.lastValidatedAt,
    });
  } catch (error) {
    console.error("Error fetching credential status:", error);
    return NextResponse.json(
      { error: "Failed to fetch credential status" },
      { status: 500 },
    );
  }
}
