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
        { error: "No credentials found for this chapter" },
        { status: 404 }
      );
    }

    return NextResponse.json({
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
