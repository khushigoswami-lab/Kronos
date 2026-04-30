import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createMasterLayoutSchema } from "@/lib/validations/master-layout";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";

// GET /api/master-layout — list MasterLayouts for the current user's chapter.
// SUPER_ADMIN can pass `?chapterId=...` to read another chapter's library.
// Returns the list (without the heavy `document` JSON) plus a `needsBootstrap`
// flag the editor uses to invite the admin to seed the 26 factory defaults.
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const includeArchived = searchParams.get("includeArchived") === "true";

    let chapterId: string | null = null;
    if (session.user.role === "SUPER_ADMIN") {
      chapterId = requestedChapterId ?? session.user.chapterId ?? null;
    } else {
      if (requestedChapterId && requestedChapterId !== session.user.chapterId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      chapterId = session.user.chapterId ?? null;
    }

    if (!chapterId) {
      return NextResponse.json(
        { error: "No chapter context — set chapterId or assign user to a chapter" },
        { status: 400 },
      );
    }

    const layouts = await prisma.masterLayout.findMany({
      where: {
        chapterId,
        ...(includeArchived ? {} : { isArchived: false }),
      },
      select: {
        id: true,
        chapterId: true,
        name: true,
        description: true,
        thumbnailUrl: true,
        schemaVersion: true,
        isArchived: true,
        createdAt: true,
        updatedAt: true,
        // `document` deliberately excluded from list view — it can be large.
        // Detail view at /api/master-layout/[id] returns it.
      },
      orderBy: [{ isArchived: "asc" }, { updatedAt: "desc" }],
    });

    // Editor uses needsBootstrap to decide whether to call POST /bootstrap
    // and seed the chapter with the 26 factory defaults.
    return NextResponse.json({ layouts, needsBootstrap: layouts.length === 0 });
  } catch (err) {
    console.error("[GET /api/master-layout] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// POST /api/master-layout — create a new layout for the current chapter.
// Body: { name, description?, templateKey?, document? }.
// Provide `templateKey` to seed from the factory default, or `document` to
// supply a full layout (for the "Copy" button — clones an existing layout
// document and saves under a new name).
//
// Permissions: CHAPTER_ADMIN of the chapter (or SUPER_ADMIN). Returns 409 if
// (chapterId, name) collides. Document is Zod-validated before insert.
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");

    let chapterId: string | null = null;
    if (session.user.role === "SUPER_ADMIN") {
      chapterId = requestedChapterId ?? session.user.chapterId ?? null;
    } else if (session.user.role === "CHAPTER_ADMIN") {
      if (requestedChapterId && requestedChapterId !== session.user.chapterId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      chapterId = session.user.chapterId ?? null;
    } else {
      return NextResponse.json(
        { error: "Forbidden — admin role required to create layouts" },
        { status: 403 },
      );
    }

    if (!chapterId) {
      return NextResponse.json(
        { error: "No chapter context — set chapterId or assign user to a chapter" },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = createMasterLayoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const input = parsed.data;

    // Document priority: explicit `document` wins over `templateKey`.
    // The schema's refine() guarantees at least one is present.
    const document =
      input.document ?? defaultLayoutDocument(input.templateKey!);

    try {
      const layout = await prisma.masterLayout.create({
        data: {
          chapterId,
          name: input.name,
          description: input.description ?? null,
          document,
          createdBy: session.user.id,
          updatedBy: session.user.id,
        },
      });
      return NextResponse.json({ layout }, { status: 201 });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return NextResponse.json(
          { error: `A layout named "${input.name}" already exists in this chapter` },
          { status: 409 },
        );
      }
      throw err;
    }
  } catch (err) {
    console.error("[POST /api/master-layout] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
