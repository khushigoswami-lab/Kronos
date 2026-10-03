import { NextRequest } from "next/server";
import { handleRoleSlideLinks } from "@/lib/ppt/role-slide-links-route";
import { slideLinkPreviewRequestSchema } from "@/lib/ppt/role-slide-link-contract";
import { previewRoleSlideLinks } from "@/lib/ppt/role-slide-mapping-service";
export async function POST(request: NextRequest, { params }: { params: Promise<{ chapterId: string }> }) {
  const { chapterId } = await params;
  return handleRoleSlideLinks(request, chapterId, slideLinkPreviewRequestSchema, (actor, input) => previewRoleSlideLinks(chapterId, actor, input));
}
