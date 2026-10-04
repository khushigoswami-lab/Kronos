import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { presentationSlideDocumentSchema } from "@/lib/ppt/presentation";

class ForeignPresentationLayoutError extends Error {
  constructor() {
    super("Presentation layout not found");
  }
}

// GET /api/presentations — List presentations for the chapter
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const includeArchived = searchParams.get("includeArchived") === "true";
    const authorization = await authorizeChapterAction(session, requestedChapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId!;

    const presentations = await prisma.presentation.findMany({
      where: {
        chapterId,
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
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(session, requestedChapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId!;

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

    const presentation = await prisma.$transaction(async (tx) => {
      let initialAppliedLayoutSnapshot: Prisma.InputJsonValue | undefined;
      if (initialMasterLayoutId) {
        const ownedLayout = await tx.masterLayout.findFirst({
          where: { id: initialMasterLayoutId, chapterId },
          select: { id: true, document: true },
        });
        if (!ownedLayout) throw new ForeignPresentationLayoutError();
        initialAppliedLayoutSnapshot = ownedLayout.document as Prisma.InputJsonValue;
      }

      return tx.presentation.create({
        data: {
          chapterId,
          name,
          description,
          createdBy: authorization.actor.userId,
          updatedBy: authorization.actor.userId,
          slides: {
            create: {
              displayOrder: initialSlide.displayOrder,
              title: initialSlide.title,
              masterLayoutId: initialSlide.masterLayoutId,
              ...(initialAppliedLayoutSnapshot
                ? { appliedLayoutSnapshot: initialAppliedLayoutSnapshot }
                : {}),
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
    });

    return NextResponse.json({ presentation }, { status: 201 });
  } catch (err) {
    if (err instanceof ForeignPresentationLayoutError) {
      return NextResponse.json({ error: "Presentation layout not found" }, { status: 404 });
    }
    console.error("[POST /api/presentations] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
