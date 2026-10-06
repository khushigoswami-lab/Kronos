import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { createRoleDefinition, createRoleDefinitionSchema } from "@/lib/roles/role-definition-mutations";
import { RoleSlideLinkError } from "@/lib/ppt/role-slide-link-preview";
interface RouteParams { params: Promise<{ chapterId: string }> }
const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params; const access = await authorizeChapterAction(await auth(), chapterId, "member.read"); if (!access.ok) return access.response;
    const includeInactive = new URL(request.url).searchParams.get("includeInactive") === "true";
    const roles = await prisma.roleDefinition.findMany({ where: { chapterId, ...(!includeInactive ? { isActive: true } : {}) }, include: { _count: { select: { designations: true } }, designations: { select: { updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 1 }, slideMappings: { orderBy: { displayOrder: "asc" } } }, orderBy: { displayOrder: "asc" } });
    if (roles.some((role) => role.slideMappings.some((row) => row.chapterId !== chapterId || row.roleDefinitionId !== role.id))) throw new RoleSlideLinkError("Role mappings require an ownership integrity review.", 503);
    const slideKeys = [...new Set(roles.flatMap((role) => role.slideMappings.map((mapping) => mapping.slideId)))];
    const definitions = slideKeys.length
      ? await prisma.slideDefinition.findMany({ where: { chapterId, slideKey: { in: slideKeys } }, select: { slideKey: true, label: true } })
      : [];
    const labelBySlideKey = new Map(definitions.map((definition) => [definition.slideKey, definition.label]));
    return NextResponse.json({ data: roles.map(({ _count, designations, ...role }) => ({ ...role, slideMappings: role.slideMappings.map((mapping) => ({ ...mapping, slideLabel: labelBySlideKey.get(mapping.slideId) ?? null })), assigneeCount: _count.designations, lastUpdated: designations[0]?.updatedAt ?? null })) }, { headers });
  } catch (error) { return failed(error); }
}
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params; const session = await auth(); const access = await authorizeChapterAction(session, chapterId, "roles.manage"); if (!access.ok) return access.response;
    let body: unknown; try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON request" }, { status: 400, headers }); }
    const parsed = createRoleDefinitionSchema.safeParse(body); if (!parsed.success) return NextResponse.json({ error: "Invalid role request", details: parsed.error.issues }, { status: 400, headers });
    let actor = access.actor; if (parsed.data.mappings !== undefined) { const ppt = await authorizeChapterAction(session, chapterId, "ppt.edit"); if (!ppt.ok) return ppt.response; actor = ppt.actor; }
    return NextResponse.json({ data: await createRoleDefinition(chapterId, actor, parsed.data) }, { status: 201, headers });
  } catch (error) { return failed(error); }
}
function failed(error: unknown) {
  if (error instanceof RoleSlideLinkError) return NextResponse.json({ error: error.message, ...(error.details !== undefined ? { details: error.details } : {}) }, { status: error.status, headers });
  console.error("Role definition request failed", error); return NextResponse.json({ error: "Internal server error" }, { status: 500, headers });
}
