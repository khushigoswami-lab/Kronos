import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { userMayAccessChapterRoute } from "@/lib/chapter-api-access";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { STARTER_THEMES } from "@/lib/ppt/starter-themes";

const bodySchema = z.object({ starterThemeKey: z.string().min(1) });

type RouteParams = { params: Promise<{ chapterId: string }> };

// POST /api/chapters/[chapterId]/master-layout/from-starter-theme
// Copies a starter theme's document into a brand-new MasterLayout row owned
// by this chapter. Never seeds anything ahead of time — only fires on an
// explicit admin click, unlike the old (reverted) bootstrap-seed approach.
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { chapterId } = await params;
    if (session.user.role !== "SUPER_ADMIN" && !(await userMayAccessChapterRoute(session.user, chapterId))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json({ error: "This chapter does not have the ppt plan." }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
    }

    const theme = STARTER_THEMES.find((t) => t.key === parsed.data.starterThemeKey);
    if (!theme) {
      return NextResponse.json({ error: "Unknown starter theme" }, { status: 404 });
    }

    // Auto-suffix on name collision ("Deep Navy" -> "Deep Navy (2)") rather
    // than rejecting — cloning the same starter theme twice is an expected,
    // unremarkable flow. Attempt-then-catch-P2002 (matching the create
    // pattern in /api/master-layout/route.ts) keeps this atomic: a
    // find-then-create pre-check would leave a race window between two
    // concurrent clones of the same theme.
    let name = theme.name;
    let suffix = 2;
    let layout;
    for (;;) {
      try {
        layout = await prisma.masterLayout.create({
          data: {
            chapterId,
            name,
            description: `Started from the "${theme.name}" starter theme.`,
            document: theme.document as object,
            thumbnailUrl: theme.thumbnailUrl,
            createdBy: session.user.id,
            updatedBy: session.user.id,
          },
        });
        break;
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          name = `${theme.name} (${suffix})`;
          suffix += 1;
          continue;
        }
        throw err;
      }
    }

    return NextResponse.json({ layout }, { status: 201 });
  } catch (err) {
    console.error("[POST .../master-layout/from-starter-theme] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
