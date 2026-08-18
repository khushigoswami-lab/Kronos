import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolvePresidentAccess } from "@/lib/president/authorization";
import { updatePresidentTodoSchema } from "@/lib/validations/president-dashboard";

type RouteParams = { params: Promise<{ chapterId: string; todoId: string }> };

async function guard(chapterId: string) {
  const session = await auth();
  if (!session?.user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const access = await resolvePresidentAccess(chapterId, session.user);
  if (!access.canManage) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { userId: session.user.id };
}

// PATCH /api/chapters/:chapterId/president-todos/:todoId
// Edit title/notes/visibility and toggle completion (manager only).
// Completion transitions stamp completedAt/completedBy; un-completing clears
// both so the item returns cleanly to the open list.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, todoId } = await params;
    const guarded = await guard(chapterId);
    if (guarded.error) return guarded.error;

    const body = await request.json().catch(() => null);
    const parsed = updatePresidentTodoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const existing = await prisma.presidentTodo.findFirst({
      where: { id: todoId, chapterId },
      select: { id: true, isCompleted: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "To-do not found" }, { status: 404 });
    }

    const completionData =
      parsed.data.isCompleted !== undefined
        ? parsed.data.isCompleted
          ? { isCompleted: true, completedAt: new Date(), completedBy: guarded.userId }
          : { isCompleted: false, completedAt: null, completedBy: null }
        : {};

    const todo = await prisma.presidentTodo.update({
      where: { id: todoId },
      data: {
        ...(parsed.data.title !== undefined && { title: parsed.data.title }),
        ...(parsed.data.notes !== undefined && { notes: parsed.data.notes }),
        ...(parsed.data.visibility !== undefined && { visibility: parsed.data.visibility }),
        ...completionData,
      },
      select: {
        id: true,
        title: true,
        notes: true,
        visibility: true,
        isCompleted: true,
        completedAt: true,
        completedBy: true,
        displayOrder: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ data: todo });
  } catch (error) {
    console.error("Error updating president todo:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/chapters/:chapterId/president-todos/:todoId
export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId, todoId } = await params;
    const guarded = await guard(chapterId);
    if (guarded.error) return guarded.error;

    const existing = await prisma.presidentTodo.findFirst({
      where: { id: todoId, chapterId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "To-do not found" }, { status: 404 });
    }

    await prisma.presidentTodo.delete({ where: { id: todoId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting president todo:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
