import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "../auth";
import { authorizeChapterAction } from "../authorization/chapter-action";
import { RoleSlideLinkError } from "./role-slide-link-preview";
import type { ChapterActionActor } from "../authorization/chapter-action";
/** Shared transport for the three bulk endpoints; all authorization remains in the central live guard. */
export async function handleRoleSlideLinks<T>(request: NextRequest, chapterId: string, schema: z.ZodType<T>, action: (actor: ChapterActionActor, input: T) => Promise<unknown>) {
  const session = await auth();
  const roles = await authorizeChapterAction(session, chapterId, "assignments.manage"); if (!roles.ok) return roles.response;
  const ppt = await authorizeChapterAction(session, chapterId, "ppt.edit"); if (!ppt.ok) return ppt.response;
  let body: unknown; try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON request" }, { status: 400 }); }
  const parsed = schema.safeParse(body); if (!parsed.success) return NextResponse.json({ error: "Invalid role slide-link request", details: parsed.error.issues }, { status: 400 });
  try { return NextResponse.json({ data: await action(ppt.actor, parsed.data) }, { headers: { "Cache-Control": "private, no-store" } }); }
  catch (error) {
    if (error instanceof RoleSlideLinkError) {
      const details = error.details;
      const code = details && typeof details === 'object' && 'code' in details && typeof details.code === 'string' ? details.code : undefined;
      return NextResponse.json({ error: error.message, ...(code ? { code } : {}), ...(details !== undefined ? { details } : {}) }, { status: error.status, headers: { "Cache-Control": "private, no-store" } });
    }
    console.error("Role slide-link request failed", error); return NextResponse.json({ error: "Slide links could not be saved. Your selection has been retained." }, { status: 500 });
  }
}
