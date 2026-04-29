import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RouteParams = { params: Promise<{ id: string }> };

// GET /api/master-layout/[id] — full MasterLayout including the JSON document.
// Read-only in Phase A1; PATCH/DELETE land in Phase A2.
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const layout = await prisma.masterLayout.findUnique({ where: { id } });
    if (!layout) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

    if (
      session.user.role !== "SUPER_ADMIN" &&
      session.user.chapterId !== layout.chapterId
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json({ layout });
  } catch (err) {
    console.error("[GET /api/master-layout/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
