import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createMasterLayoutSchema } from "@/lib/validations/master-layout";
import { defaultLayoutDocument, defaultLayoutName } from "@/lib/ppt/layout-defaults";
import { TEMPLATE_KEYS } from "@/lib/ppt/template-slots";
import { resolveChapterContext } from "./_chapter";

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

    const ctx = await resolveChapterContext(session, requestedChapterId);
    if (!ctx.ok) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }
    const chapterId = ctx.chapterId;

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
      );
    }

    let layouts = await prisma.masterLayout.findMany({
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
      },
      orderBy: [{ isArchived: "asc" }, { updatedAt: "desc" }],
    });

    // Auto-bootstrap default master layouts if none exist for this chapter yet
    if (layouts.length === 0) {
      for (const templateKey of TEMPLATE_KEYS) {
        const name = defaultLayoutName(templateKey);
        try {
          await prisma.masterLayout.create({
            data: {
              chapterId,
              name,
              description: `Default layout for ${templateKey}`,
              document: defaultLayoutDocument(templateKey),
              createdBy: session.user.id,
              updatedBy: session.user.id,
            },
          });
        } catch {
          // ignore unique constraint collisions
        }
      }

      layouts = await prisma.masterLayout.findMany({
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
        },
        orderBy: [{ isArchived: "asc" }, { updatedAt: "desc" }],
      });
    }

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

    if (
      session.user.role !== "SUPER_ADMIN" &&
      session.user.role !== "CHAPTER_ADMIN"
    ) {
      return NextResponse.json(
        { error: "Forbidden — admin role required to create layouts" },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");

    const ctx = await resolveChapterContext(session, requestedChapterId);
    if (!ctx.ok) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }
    const chapterId = ctx.chapterId;

    if (session.user.role !== "SUPER_ADMIN" && !(session.user.planKeys ?? []).includes("ppt")) {
      return NextResponse.json(
        { error: "This chapter does not have the ppt plan." },
        { status: 403 }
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
