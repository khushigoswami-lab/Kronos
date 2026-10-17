import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
export async function POST(_request: NextRequest, { params }: { params: Promise<{ chapterId: string }> }) {
  const session = await auth(); const { chapterId } = await params;
  const authorization = await authorizeChapterAction(session, chapterId, "assignments.manage"); if (!authorization.ok) return authorization.response;
  return NextResponse.json({ error: "Automatic missing-role repair is retired. Existing chapter roles and assignments are preserved. Create an explicit role if needed." }, { status: 409 });
}