import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { seedMissingDefaultRoles } from "@/lib/seedRoleDefaults";

type RouteParams = { params: Promise<{ chapterId: string }> };

export async function POST(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 },
      );
    }
    if (
      session.user.role === "CHAPTER_ADMIN" &&
      !(await userMayAccessChapterRoute(session.user, chapterId))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const result = await seedMissingDefaultRoles(prisma, chapterId);
    return NextResponse.json({ data: result });
  } catch (error) {
    console.error("[POST seed-missing default roles] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
