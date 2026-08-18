import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveChapterContext } from "../../master-layout/_chapter";
import { presentationSlideDocumentSchema } from "@/lib/ppt/presentation";

type RouteParams = { params: Promise<{ id: string }> };

// GET /api/presentations/[id] — Fetch full presentation with all slides
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");

    const ctx = await resolveChapterContext(session, requestedChapterId);
    if (!ctx.ok) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }

    const presentation = await prisma.presentation.findFirst({
      where: {
        id,
        chapterId: ctx.chapterId,
      },
      include: {
        slides: {
          orderBy: { displayOrder: "asc" },
          include: {
            masterLayout: {
              select: {
                id: true,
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
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");

    const ctx = await resolveChapterContext(session, requestedChapterId);
    if (!ctx.ok) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }

    const existing = await prisma.presentation.findFirst({
      where: { id, chapterId: ctx.chapterId },
      include: { slides: true },
    });

    if (!existing) {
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
      if (name !== undefined || description !== undefined || isArchived !== undefined) {
        await tx.presentation.update({
          where: { id },
          data: {
            ...(name !== undefined ? { name } : {}),
            ...(description !== undefined ? { description } : {}),
            ...(isArchived !== undefined ? { isArchived } : {}),
            updatedBy: session.user.id,
          },
        });
      }

      if (validatedSlides) {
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
                background: s.background,
                elements: s.elements,
              },
            });
          }
        }
      }

      return tx.presentation.findUnique({
        where: { id },
        include: {
          slides: {
            orderBy: { displayOrder: "asc" },
            include: {
              masterLayout: {
                select: {
                  id: true,
                  name: true,
                  document: true,
                },
              },
            },
          },
        },
      });
    });

    return NextResponse.json({ presentation: result });
  } catch (err) {
    console.error("[PATCH /api/presentations/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// DELETE /api/presentations/[id] — Archive/delete presentation
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");

    const ctx = await resolveChapterContext(session, requestedChapterId);
    if (!ctx.ok) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }

    const updated = await prisma.presentation.update({
      where: { id },
      data: { isArchived: true, updatedBy: session.user.id },
    });

    return NextResponse.json({ presentation: updated });
  } catch (err) {
    console.error("[DELETE /api/presentations/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
