import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { updateRoleDefinition, deleteRoleDefinition, updateRoleDefinitionSchema, updateRoleFieldsUnderPhoto, updateRoleFieldsUnderPhotoSchema } from "@/lib/roles/role-definition-mutations";
import { RoleSlideLinkError } from "@/lib/ppt/role-slide-link-preview";
interface RouteParams { params: Promise<{ chapterId: string; roleId: string }> }
const headers = { "Cache-Control": "private, no-store" };
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, roleId } = await params; const access = await authorizeChapterAction(await auth(), chapterId, "member.read"); if (!access.ok) return access.response;
    const role = await prisma.roleDefinition.findFirst({ where: { id: roleId, chapterId }, include: { designations: { include: { member: { select: { id: true, chapterId: true, firstName: true, lastName: true, company: true, category: true } } }, orderBy: { order: "asc" } }, slideMappings: { orderBy: { displayOrder: "asc" } } } });
    if (!role) throw new RoleSlideLinkError("Role definition not found", 404);
    if (role.slideMappings.some((row) => row.chapterId !== chapterId || row.roleDefinitionId !== role.id) || role.designations.some((row) => row.chapterId !== chapterId || row.member.chapterId !== chapterId)) throw new RoleSlideLinkError("Role data requires an ownership integrity review.", 503);
    return NextResponse.json({ data: role }, { headers });
  } catch (error) { return failed(error); }
}
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, roleId } = await params; const session = await auth();
    let body: unknown; let invalidJSON = false; try { body = await request.json(); } catch { invalidJSON = true; }
    const fieldsOnly = body !== null && typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 1 && Object.hasOwn(body, "fieldsUnderPhoto");
    const access = await authorizeChapterAction(session, chapterId, fieldsOnly ? "ppt.edit" : "assignments.manage"); if (!access.ok) return access.response;
    if (!roleId) throw new RoleSlideLinkError("Role not found", 404);
    if (invalidJSON) return NextResponse.json({ error: "Invalid JSON request" }, { status: 400, headers });
    if (fieldsOnly) {
      const fields = updateRoleFieldsUnderPhotoSchema.safeParse(body);
      if (!fields.success) return NextResponse.json({ error: "Invalid fields under photo", details: fields.error.issues }, { status: 400, headers });
      return NextResponse.json({ data: await updateRoleFieldsUnderPhoto(chapterId, roleId, access.actor, fields.data) }, { headers });
    }
    const parsed = updateRoleDefinitionSchema.safeParse(body); if (!parsed.success) return NextResponse.json({ error: "Invalid role request", details: parsed.error.issues }, { status: 400, headers });
    let actor = access.actor; if (parsed.data.mappings !== undefined) { const ppt = await authorizeChapterAction(session, chapterId, "ppt.edit"); if (!ppt.ok) return ppt.response; actor = ppt.actor; }
    return NextResponse.json({ data: await updateRoleDefinition(chapterId, roleId, actor, parsed.data) }, { headers });
  } catch (error) { return failed(error); }
}
export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, roleId } = await params; const access = await authorizeChapterAction(await auth(), chapterId, "roles.manage"); if (!access.ok) return access.response;
    if (!roleId) throw new RoleSlideLinkError("Role not found", 404);
    await deleteRoleDefinition(chapterId, roleId, access.actor); return NextResponse.json({ success: true }, { headers });
  } catch (error) { return failed(error); }
}
function failed(error: unknown) {
  if (error instanceof RoleSlideLinkError) return NextResponse.json({ error: error.message, ...(error.details !== undefined ? { details: error.details } : {}) }, { status: error.status, headers });
  console.error("Role definition request failed", error); return NextResponse.json({ error: "Internal server error" }, { status: 500, headers });
}
