import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { getAuditLogs } from "@/lib/audit/audit-logger";

export async function GET(request: NextRequest) {
  const session = await auth();
  const access = await authorizePlatformAction(session, "audit-logs.read");
  if (!access.ok) {
    return access.response;
  }

  const { searchParams } = new URL(request.url);
  const chapterId = searchParams.get("chapterId") || undefined;
  const entityType = searchParams.get("entityType") || undefined;
  const action = searchParams.get("action") || undefined;
  const actorUserId = searchParams.get("actorUserId") || undefined;
  const page = searchParams.get("page") ? parseInt(searchParams.get("page")!, 10) : 1;
  const limit = searchParams.get("limit") ? parseInt(searchParams.get("limit")!, 10) : 25;

  const result = await getAuditLogs({
    chapterId,
    entityType,
    action,
    actorUserId,
    page: isNaN(page) ? 1 : page,
    limit: isNaN(limit) ? 25 : limit,
  });

  return NextResponse.json(result);
}
