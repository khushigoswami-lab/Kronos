import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { presentationSlideDocumentSchema } from "@/lib/ppt/presentation";

type RouteParams = { params: Promise<{ id: string }> };

class ForeignPresentationLayoutError extends Error {
  constructor() {
    super("Presentation layout not found");
  }
}

function presentationHasOnlyChapterLayouts(
  presentation: {
    slides: Array<{ masterLayout?: { chapterId: string } | null }>;
  },
  chapterId: string,
): boolean {
  return presentation.slides.every(
    (slide) => !slide.masterLayout || slide.masterLayout.chapterId === chapterId,
  );
}

// GET /api/presentations/[id] — Fetch full presentation with all slides
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(session, requestedChapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId!;

    const presentation = await prisma.presentation.findFirst({
      where: {
        id,
        chapterId,
      },
      include: {
        slides: {
          orderBy: { displayOrder: "asc" },
          include: {
            masterLayout: {
              select: {
                id: true,
                chapterId: true,
                name: true,
                document: true,
              },
            },
          },
        },
      },
    });

    if (!presentation) {
      return NextResponse.json({ error: "Presentation not found" }, { status: 404 });
    }
    if (!presentationHasOnlyChapterLayouts(presentation, chapterId)) {
      return NextResponse.json({ error: "Presentation not found" }, { status: 404 });
    }

    return NextResponse.json({ presentation });
  } catch (err) {
    console.error("[GET /api/presentations/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// PATCH /api/presentations/[id] — Save presentation updates (name, slides, ordering, elements)
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(session, requestedChapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId!;

    const existing = await prisma.presentation.findFirst({
      where: { id, chapterId },
      include: {
        slides: {
          include: {
            masterLayout: {
              select: { chapterId: true },
            },
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Presentation not found" }, { status: 404 });
    }
    if (!presentationHasOnlyChapterLayouts(existing, chapterId)) {
      return NextResponse.json({ error: "Presentation not found" }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const name = typeof body.name === "string" ? body.name.trim() : undefined;
    const description = typeof body.description === "string" ? body.description.trim() : undefined;
    const isArchived = typeof body.isArchived === "boolean" ? body.isArchived : undefined;

    // Optional full slides sync payload
    const rawSlides = Array.isArray(body.slides) ? body.slides : null;

    let validatedSlides: ReturnType<typeof presentationSlideDocumentSchema.parse>[] | null = null;
    if (rawSlides) {
      validatedSlides = rawSlides.map((s: Record<string, unknown>, idx: number) =>
        presentationSlideDocumentSchema.parse({
          id: s.id,
          title: s.title ?? `Slide ${idx + 1}`,
          masterLayoutId: s.masterLayoutId ?? null,
          displayOrder: typeof s.displayOrder === "number" ? s.displayOrder : idx,
          background: s.background ?? { type: "color", value: "#FFFFFF" },
          elements: s.elements ?? [],
        })
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const masterLayoutIds = [
        ...new Set(
          validatedSlides
            ?.map((slide) => slide.masterLayoutId)
            .filter((id): id is string => typeof id === "string" && id.length > 0) ?? [],
        ),
      ];
      if (masterLayoutIds.length > 0) {
        const ownedLayouts = await tx.masterLayout.findMany({
          where: { chapterId, id: { in: masterLayoutIds } },
          select: { id: true, document: true },
        });
        if (ownedLayouts.length !== masterLayoutIds.length) {
          throw new ForeignPresentationLayoutError();
        }
      }

      if (name !== undefined || description !== undefined || isArchived !== undefined) {
        await tx.presentation.update({
          where: { id },
          data: {
            ...(name !== undefined ? { name } : {}),
            ...(description !== undefined ? { description } : {}),
            ...(isArchived !== undefined ? { isArchived } : {}),
            updatedBy: authorization.actor.userId,
          },
        });
      }

      if (validatedSlides) {
        const ownedLayoutDocuments = new Map(
          (masterLayoutIds.length > 0
            ? await tx.masterLayout.findMany({
                where: { chapterId, id: { in: masterLayoutIds } },
                select: { id: true, document: true },
              })
            : [])
            .map((layout) => [layout.id, layout.document as Prisma.InputJsonValue]),
        );
        const existingSlidesById = new Map(existing.slides.map((slide) => [slide.id, slide]));
        const appliedSnapshotFor = (slide: typeof validatedSlides[number]) => {
          if (!slide.masterLayoutId) return Prisma.DbNull;
          const previous = slide.id ? existingSlidesById.get(slide.id) : null;
          if (
            previous?.masterLayoutId === slide.masterLayoutId &&
            previous.appliedLayoutSnapshot !== null
          ) {
            return previous.appliedLayoutSnapshot as Prisma.InputJsonValue;
          }
          return ownedLayoutDocuments.get(slide.masterLayoutId) ?? Prisma.DbNull;
        };
        // Delete slides not present in updated list
        const updatedSlideIds = new Set(validatedSlides.map((s) => s.id).filter(Boolean));
        const slidesToDelete = existing.slides.filter((s) => !updatedSlideIds.has(s.id));
        if (slidesToDelete.length > 0) {
          await tx.presentationSlide.deleteMany({
            where: { id: { in: slidesToDelete.map((s) => s.id) } },
          });
        }

        // Upsert updated slides
        for (let i = 0; i < validatedSlides.length; i++) {
          const s = validatedSlides[i];
          if (s.id && existing.slides.some((ex) => ex.id === s.id)) {
            await tx.presentationSlide.update({
              where: { id: s.id },
              data: {
                displayOrder: i,
                title: s.title,
                masterLayoutId: s.masterLayoutId,
                appliedLayoutSnapshot: appliedSnapshotFor(s),
                background: s.background,
                elements: s.elements,
              },
            });
          } else {
            await tx.presentationSlide.create({
              data: {
                presentationId: id,
                displayOrder: i,
                title: s.title,
                masterLayoutId: s.masterLayoutId,
                appliedLayoutSnapshot: appliedSnapshotFor(s),
                background: s.background,
                elements: s.elements,
              },
            });
          }
        }
      }

      const presentation = await tx.presentation.findUnique({
        where: { id },
        include: {
          slides: {
            orderBy: { displayOrder: "asc" },
            include: {
              masterLayout: {
                select: {
                  id: true,
                  chapterId: true,
                  name: true,
                  document: true,
                },
              },
            },
          },
        },
      });
      if (!presentation || !presentationHasOnlyChapterLayouts(presentation, chapterId)) {
        throw new ForeignPresentationLayoutError();
      }
      return presentation;
    });

    return NextResponse.json({ presentation: result });
  } catch (err) {
    if (err instanceof ForeignPresentationLayoutError) {
      return NextResponse.json({ error: "Presentation not found" }, { status: 404 });
    }
    console.error("[PATCH /api/presentations/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// DELETE /api/presentations/[id] — Archive/delete presentation
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(session, requestedChapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId!;

    const updated = await prisma.presentation.updateMany({
      where: { id, chapterId },
      data: { isArchived: true, updatedBy: authorization.actor.userId },
    });

    if (updated.count === 0) {
      return NextResponse.json({ error: "Presentation not found" }, { status: 404 });
    }

    const presentation = await prisma.presentation.findFirst({
      where: { id, chapterId },
    });

    return NextResponse.json({ presentation });
  } catch (err) {
    console.error("[DELETE /api/presentations/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
