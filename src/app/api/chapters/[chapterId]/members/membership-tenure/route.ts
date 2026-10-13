import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { importMembershipTenure, tenureImportBodySchema, TenureImportConflict } from "@/lib/membership-tenure/import";

export async function POST(request: NextRequest, context: { params: Promise<{ chapterId: string }> }) {
  try {
    const { chapterId } = await context.params;
    const access = await authorizeChapterAction(await auth(), chapterId, "chapter.manage");
    if (!access.ok) return access.response;
    if (access.actor.role !== "CHAPTER_ADMIN" && access.actor.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (access.actor.role === "CHAPTER_ADMIN") {
      // The shared live helper permits supporting grants. This import is primary-chapter only.
      const currentUser = await prisma.user.findUnique({
        where: { id: access.actor.userId },
        select: { role: true, status: true, activationPending: true, chapterId: true },
      });
      if (!currentUser || currentUser.role !== "CHAPTER_ADMIN" || currentUser.status !== "ACTIVE" ||
          currentUser.activationPending || currentUser.chapterId !== chapterId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
    let json: unknown;
    try { json = await request.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
    const body = tenureImportBodySchema.safeParse(json);
    if (!body.success) {
      return NextResponse.json({ error: "Invalid import request", issues: body.error.issues }, { status: 400 });
    }
    return NextResponse.json(await importMembershipTenure(prisma, chapterId, body.data));
  } catch (error) {
    if (error instanceof TenureImportConflict || (error as { code?: string })?.code === "P2034") {
      return NextResponse.json({ error: "Import conflict; run dryRun and review the manifest again" }, { status: 409 });
    }
    // Never log request rows, contact details or database connection errors.
    return NextResponse.json({ error: "Membership tenure import failed" }, { status: 500 });
  }
}
