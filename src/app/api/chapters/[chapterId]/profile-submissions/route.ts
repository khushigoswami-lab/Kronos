import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> }
) {
  const session = await auth();
  const { chapterId } = await params;

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") as "PENDING" | "APPROVED" | "REJECTED" | null;

  try {
    const submissions = await prisma.profileSubmission.findMany({
      where: {
        member: { chapterId },
        ...(status && { status }),
      },
      include: {
        member: { select: { id: true, firstName: true, lastName: true, company: true } },
        reviewer: { select: { firstName: true, lastName: true } },
      },
      orderBy: { submittedAt: "desc" },
    });

    const pendingCount = await prisma.profileSubmission.count({
      where: { member: { chapterId }, status: "PENDING" },
    });

    const mappedSubmissions = submissions.map((sub) => {
      const dateVal = sub.submittedAt || sub.reviewedAt || new Date();
      const isoStr = dateVal instanceof Date ? dateVal.toISOString() : new Date(dateVal).toISOString();
      return {
        ...sub,
        submittedAt: isoStr,
        createdAt: isoStr,
      };
    });

    return NextResponse.json({ data: mappedSubmissions, pendingCount });
  } catch (error) {
    console.error("Error fetching profile submissions:", error);
    return NextResponse.json(
      { error: "Internal server error", details: String(error) },
      { status: 500 }
    );
  }
}
