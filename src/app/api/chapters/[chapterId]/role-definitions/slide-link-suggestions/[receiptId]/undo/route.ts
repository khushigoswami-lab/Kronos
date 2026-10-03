import { NextRequest } from "next/server";
import { handleRoleSlideLinks } from "@/lib/ppt/role-slide-links-route";
import { slideLinkUndoRequestSchema } from "@/lib/ppt/role-slide-link-contract";
import { undoRoleSlideLinks } from "@/lib/ppt/role-slide-mapping-service";
export async function POST(request: NextRequest, { params }: { params: Promise<{ chapterId: string; receiptId: string }> }) {
  const { chapterId, receiptId } = await params;
  return handleRoleSlideLinks(request, chapterId, slideLinkUndoRequestSchema, (actor, input) => undoRoleSlideLinks(chapterId, actor, receiptId, input.idempotencyKey));
}
