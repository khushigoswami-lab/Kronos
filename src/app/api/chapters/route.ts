import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createChapterSchema, chapterQuerySchema } from "@/lib/validations/chapter";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { parseChapterProvisioningCommand } from "@/lib/roles/chapter-provisioning-contract";
import { ChapterProvisioningError, provisionChapterOnce } from "@/lib/roles/chapter-provisioning";
import { RoleDefaultError } from "@/lib/roles/role-default-versions";

export async function GET(request: NextRequest) {
  try {
    const session = await auth(); const authorization = await authorizePlatformAction(session, "chapters.read"); if (!authorization.ok) return authorization.response;
    const { searchParams } = new URL(request.url); const query = chapterQuerySchema.parse({ status: searchParams.get("status") || undefined, search: searchParams.get("search") || undefined, page: searchParams.get("page") || 1, limit: searchParams.get("limit") || 20 }); const where: Record<string, unknown> = {};
    if (query.status) where.status = query.status; if (query.search) where.OR = [{ name: { contains: query.search, mode: "insensitive" } }, { slug: { contains: query.search, mode: "insensitive" } }];
    const [chapters, total] = await Promise.all([prisma.chapter.findMany({ where, include: { _count: { select: { members: true, users: true } } }, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.limit, take: query.limit }), prisma.chapter.count({ where })]);
    return NextResponse.json({ data: chapters, pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } });
  } catch (error) { console.error("Error fetching chapters:", error); return NextResponse.json({ error: "Internal server error" }, { status: 500 }); }
}

/** Creates a chapter through the locked, receipt-backed default-role provisioning service. */
export async function POST(request: NextRequest) {
  try {
    const session = await auth(); const authorization = await authorizePlatformAction(session, "chapters.create"); if (!authorization.ok) return authorization.response;
    const body = await request.json(); const data = createChapterSchema.parse(body);
    if (Object.hasOwn(data.settings, "publicPin")) return NextResponse.json({ error: "Set the public PIN through chapter settings after creating the chapter" }, { status: 400 });
    const creationRequestId = typeof body?.creationRequestId === "string" ? body.creationRequestId : randomUUID();
    const command = parseChapterProvisioningCommand({ creationRequestId, input: { ...data, settings: { ...(data.settings ?? {}), requireProfileOtp: true } } });
    const outcome = await provisionChapterOnce({ prisma, command, authority: { kind: "ADMIN_USER", userId: authorization.actor.userId } });
    const chapter = await prisma.chapter.findUnique({ where: { id: outcome.result.chapterId }, include: { _count: { select: { members: true, users: true } } } });
    if (!chapter) throw new ChapterProvisioningError("Provisioned chapter is unavailable.", 503);
    return NextResponse.json({ data: chapter }, { status: outcome.state === "CREATED" ? 201 : 200 });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") return NextResponse.json({ error: "Validation error", details: error }, { status: 400 });
    if (error instanceof ChapterProvisioningError || error instanceof RoleDefaultError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Error creating chapter:", error); return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
