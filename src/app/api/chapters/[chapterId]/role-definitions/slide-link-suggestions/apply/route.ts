import { NextRequest } from "next/server";
import { handleRoleSlideLinks } from "@/lib/ppt/role-slide-links-route";
import { bulkApplyRequestSchema } from "@/lib/ppt/role-slide-link-contract";
import { applyRoleSlideLinks } from "@/lib/ppt/role-slide-mapping-service";
export async function POST(request: NextRequest, { params }: { params: Promise<{ chapterId: string }> }) {
  const { chapterId } = await params;
  return handleRoleSlideLinks(request, chapterId, bulkApplyRequestSchema, (actor, input) => applyRoleSlideLinks(chapterId, actor, input));
}
