import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolvePresidentAccess } from "@/lib/president/authorization";
import { createPresidentTodoSchema } from "@/lib/validations/president-dashboard";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/:chapterId/president-todos
// List the President's to-do items, filtered by the viewer's visibility:
//   - managers / role holders see ALL_MEMBERS + ROLE_HOLDERS items
//   - plain member logins see ALL_MEMBERS items only
// POST — create a to-do (manager only).
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const access = await resolvePresidentAccess(chapterId, session.user);
    if (!access.canView) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const where = access.canViewRoleHolders
      ? { chapterId }
      : { chapterId, visibility: "ALL_MEMBERS" as const };

    const todos = await prisma.presidentTodo.findMany({
      where,
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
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

    return NextResponse.json({ data: todos, canManage: access.canManage });
  } catch (error) {
    console.error("Error fetching president todos:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const access = await resolvePresidentAccess(chapterId, session.user);
    if (!access.canManage) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = createPresidentTodoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const lastTodo = await prisma.presidentTodo.findFirst({
      where: { chapterId },
      orderBy: { displayOrder: "desc" },
      select: { displayOrder: true },
    });

    const todo = await prisma.presidentTodo.create({
      data: {
        chapterId,
        title: parsed.data.title,
        notes: parsed.data.notes ?? null,
        visibility: parsed.data.visibility ?? "ALL_MEMBERS",
        displayOrder: (lastTodo?.displayOrder ?? 0) + 1,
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

    return NextResponse.json({ data: todo }, { status: 201 });
  } catch (error) {
    console.error("Error creating president todo:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
