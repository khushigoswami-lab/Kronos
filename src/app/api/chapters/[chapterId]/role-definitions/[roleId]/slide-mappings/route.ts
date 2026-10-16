import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { replaceRoleSlideMappings, replaceRoleMappingsSchema } from "@/lib/roles/role-definition-mutations";
import { RoleSlideLinkError } from "@/lib/ppt/role-slide-link-preview";
interface RouteParams { params: Promise<{ chapterId: string; roleId: string }> }
const headers = { "Cache-Control": "private, no-store" };
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, roleId } = await params; const access = await authorizeChapterAction(await auth(), chapterId, "ppt.read"); if (!access.ok) return access.response;
    const role = await prisma.roleDefinition.findFirst({ where: { id: roleId, chapterId } }); if (!role) throw new RoleSlideLinkError("Role not found", 404);
    const mappings = await prisma.roleSlideMapping.findMany({ where: { roleDefinitionId: roleId }, orderBy: { displayOrder: "asc" } });
    if (mappings.some((row) => row.chapterId !== chapterId || row.roleDefinitionId !== roleId)) throw new RoleSlideLinkError("Role mappings require an ownership integrity review.", 503);
    return NextResponse.json({ data: mappings }, { headers });
  } catch (error) { return failed(error); }
}
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, roleId } = await params; const session = await auth(); const access = await authorizeChapterAction(session, chapterId, "assignments.manage"); if (!access.ok) return access.response;
    const ppt = await authorizeChapterAction(session, chapterId, "ppt.edit"); if (!ppt.ok) return ppt.response;
    if (!roleId) throw new RoleSlideLinkError("Role not found", 404);
    let body: unknown; try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON request" }, { status: 400, headers }); }
    const parsed = replaceRoleMappingsSchema.safeParse(body); if (!parsed.success) return NextResponse.json({ error: "Invalid role request", details: parsed.error.issues }, { status: 400, headers });
    const mappings = await replaceRoleSlideMappings(chapterId, roleId, ppt.actor, parsed.data); return NextResponse.json({ success: true, data: mappings }, { headers });
  } catch (error) { return failed(error); }
}
function failed(error: unknown) {
  if (error instanceof RoleSlideLinkError) return NextResponse.json({ error: error.message, ...(error.details !== undefined ? { details: error.details } : {}) }, { status: error.status, headers });
  console.error("Role slide mapping request failed", error); return NextResponse.json({ error: "Internal server error" }, { status: 500, headers });
}