import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveChapterContext } from "../../master-layout/_chapter";
import { presentationSlideDocumentSchema } from "@/lib/ppt/presentation";

// GET /api/presentations — List presentations for the chapter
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

    const presentations = await prisma.presentation.findMany({
      where: {
        chapterId: ctx.chapterId,
        ...(includeArchived ? {} : { isArchived: false }),
      },
      select: {
        id: true,
        chapterId: true,
        name: true,
        description: true,
        isArchived: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { slides: true },
        },
      },
      orderBy: [{ isArchived: "asc" }, { updatedAt: "desc" }],
    });

    return NextResponse.json({ presentations });
  } catch (err) {
    console.error("[GET /api/presentations] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// POST /api/presentations — Create a new presentation with initial slide
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");

    const ctx = await resolveChapterContext(session, requestedChapterId);
    if (!ctx.ok) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }

    const body = await request.json().catch(() => ({}));
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : "Untitled Presentation";
    const description = typeof body.description === "string" ? body.description.trim() : null;
    const initialMasterLayoutId = typeof body.masterLayoutId === "string" ? body.masterLayoutId : null;

    // Validate initial slide schema
    const initialSlide = presentationSlideDocumentSchema.parse({
      displayOrder: 0,
      title: "Slide 1",
      masterLayoutId: initialMasterLayoutId,
      background: { type: "color", value: "#FFFFFF" },
      elements: [],
    });

    const presentation = await prisma.presentation.create({
      data: {
        chapterId: ctx.chapterId,
        name,
        description,
        createdBy: session.user.id,
        updatedBy: session.user.id,
        slides: {
          create: {
            displayOrder: initialSlide.displayOrder,
            title: initialSlide.title,
            masterLayoutId: initialSlide.masterLayoutId,
            background: initialSlide.background,
            elements: initialSlide.elements,
          },
        },
      },
      include: {
        slides: {
          orderBy: { displayOrder: "asc" },
        },
      },
    });

    return NextResponse.json({ presentation }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/presentations] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
