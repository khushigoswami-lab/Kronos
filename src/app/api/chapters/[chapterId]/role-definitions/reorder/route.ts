import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { reorderRoleDefinitions } from "@/lib/roles/role-definition-mutations";
import { RoleSlideLinkError } from "@/lib/ppt/role-slide-link-preview";
export async function PUT(request: NextRequest, { params }: { params: Promise<{ chapterId: string }> }) {
  const session = await auth(); const { chapterId } = await params;
  const authorization = await authorizeChapterAction(session, chapterId, "assignments.manage"); if (!authorization.ok) return authorization.response;
  try { await reorderRoleDefinitions(chapterId, authorization.actor, await request.json().catch(() => null)); return NextResponse.json({ success: true }); }
  catch (error) { if (error instanceof RoleSlideLinkError) return NextResponse.json({ error: error.message, details: error.details }, { status: error.status }); console.error("Role reorder failed", error); return NextResponse.json({ error: "Role reorder failed" }, { status: 500 }); }
}