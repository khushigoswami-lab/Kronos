import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import {
  AutomationCommandConflictError,
  AutomationCommandValidationError,
  BNI_AUTOMATION_ACTIONS,
  executeBniAutomationCommand,
} from "@/lib/bni-automation/commands";

type RouteParams = { params: Promise<{ chapterId: string }> };

const commandSchema = z.object({
  action: z.enum(BNI_AUTOMATION_ACTIONS),
  idempotencyKey: z.string().trim().min(8).max(128),
});

/**
 * Explicit operator commands only. The status endpoints are observers and
 * never call this route implicitly.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;

    const parsed = commandSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid automation command", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const result = await executeBniAutomationCommand({
      chapterId,
      actorId: authorization.actor.userId,
      action: parsed.data.action,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof AutomationCommandConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof AutomationCommandValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Error running BNI automation command:", error);
    return NextResponse.json({ error: "Failed to run automation command" }, { status: 500 });
  }
}
