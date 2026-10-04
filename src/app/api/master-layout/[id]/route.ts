import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { updateMasterLayoutSchema } from "@/lib/validations/master-layout";

type RouteParams = { params: Promise<{ id: string }> };

// GET /api/master-layout/[id] â€” full MasterLayout including the JSON document.
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const requestedChapterId = new URL(request.url).searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(await auth(), requestedChapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId;
    if (!chapterId) {
      return NextResponse.json({ error: "An explicit chapter context is required" }, { status: 400 });
    }
    const layout = await prisma.masterLayout.findFirst({
      where: { id, chapterId },
    });
    if (!layout) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

    return NextResponse.json({ layout });
  } catch (err) {
    console.error("[GET /api/master-layout/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// PATCH /api/master-layout/[id] â€” update name / description / document /
// archive flag. Optimistic locking: if `expectedUpdatedAt` is supplied and
// doesn't match the current row, returns 409 with the current snapshot so
// the editor can warn the admin and let them merge. Document is
// Zod-validated before persist.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const requestedChapterId = new URL(request.url).searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(await auth(), requestedChapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId;
    if (!chapterId) {
      return NextResponse.json({ error: "An explicit chapter context is required" }, { status: 400 });
    }
    const existing = await prisma.masterLayout.findFirst({
      where: { id, chapterId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    const parsed = updateMasterLayoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const input = parsed.data;

    if (input.expectedUpdatedAt) {
      const expected = new Date(input.expectedUpdatedAt).getTime();
      const actual = existing.updatedAt.getTime();
      if (!isNaN(expected) && expected !== actual) {
        return NextResponse.json(
          {
            error: "Layout was modified by another session â€” refresh to see latest",
            current: existing,
          },
          { status: 409 },
        );
      }
    }

    const data: Prisma.MasterLayoutUpdateManyMutationInput = { updatedBy: authorization.actor.userId };
    if (input.name !== undefined) data.name = input.name;
    if (input.description !== undefined) data.description = input.description;
    if (input.document !== undefined) data.document = input.document;
    if (input.isArchived !== undefined) data.isArchived = input.isArchived;

    try {
      const layout = input.expectedUpdatedAt
        ? await prisma.$transaction(async (tx) => {
            // The revision check and document write share the same database
            // predicate; a concurrent editor cannot win between a read and Save.
            const written = await tx.masterLayout.updateMany({
              where: { id, chapterId, updatedAt: existing.updatedAt },
              data: {
                ...data,
                updatedAt: new Date(Math.max(Date.now(), existing.updatedAt.getTime() + 1)),
              },
            });
            if (written.count !== 1) return null;
            return tx.masterLayout.findFirst({ where: { id, chapterId } });
          })
        : await prisma.masterLayout.update({
            where: { id, chapterId, updatedAt: existing.updatedAt },
            data: { ...data, updatedAt: new Date(Math.max(Date.now(), existing.updatedAt.getTime() + 1)) },
          });
      if (!layout) {
        const current = await prisma.masterLayout.findFirst({ where: { id, chapterId } });
        return NextResponse.json(
          { error: "Layout was modified by another session — refresh to see latest", current },
          { status: 409 },
        );
      }
      return NextResponse.json({ layout });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        const current = await prisma.masterLayout.findFirst({ where: { id, chapterId } });
        return NextResponse.json({ error: "Layout was modified by another session — refresh to see latest", current }, { status: 409 });
      }
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return NextResponse.json(
          { error: `A layout named "${input.name}" already exists in this chapter` },
          { status: 409 },
        );
      }
      throw err;
    }
  } catch (err) {
    console.error("[PATCH /api/master-layout/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// DELETE /api/master-layout/[id] â€” soft-delete (archives the row). Hard
// delete is intentionally not exposed: SlideDefinition.masterLayoutId
// references this row and we don't want to orphan slides silently.
// Use PATCH { isArchived: false } to restore.
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const requestedChapterId = new URL(request.url).searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(await auth(), requestedChapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId;
    if (!chapterId) {
      return NextResponse.json({ error: "An explicit chapter context is required" }, { status: 400 });
    }
    const existing = await prisma.masterLayout.findFirst({
      where: { id, chapterId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

    const layout = await prisma.masterLayout.update({
      where: { id },
      data: { isArchived: true, updatedBy: authorization.actor.userId },
    });
    return NextResponse.json({ layout });
  } catch (err) {
    console.error("[DELETE /api/master-layout/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
