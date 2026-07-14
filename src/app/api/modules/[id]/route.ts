import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateModuleSchema } from "@/lib/validations/module";

type RouteParams = { params: Promise<{ id: string }> };

// GET /api/modules/:id - Get a single module with its sub-features (super admin only)
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const moduleRecord = await prisma.module.findUnique({
      where: { id },
      include: { subFeatures: { orderBy: { displayOrder: "asc" } } },
    });

    if (!moduleRecord) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    return NextResponse.json({
      data: {
        ...moduleRecord,
        pricePerMemberPerTenure: Number(moduleRecord.pricePerMemberPerTenure),
      },
    });
  } catch (error) {
    console.error("Error fetching module:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/modules/:id - Update a module (super admin only)
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.module.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    const body = await request.json();
    const data = updateModuleSchema.parse(body);

    const moduleRecord = await prisma.module.update({ where: { id }, data });

    return NextResponse.json({
      data: {
        ...moduleRecord,
        pricePerMemberPerTenure: Number(moduleRecord.pricePerMemberPerTenure),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: "Validation error", details: error }, { status: 400 });
    }

    console.error("Error updating module:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/modules/:id - Delete a module (super admin only, blocked if subscriptions exist)
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.module.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    const subscriptionCount = await prisma.chapterModuleSubscription.count({
      where: { moduleId: id },
    });

    if (subscriptionCount > 0) {
      return NextResponse.json(
        { error: "Cannot delete a module with existing chapter subscriptions" },
        { status: 409 }
      );
    }

    const moduleRecord = await prisma.module.delete({ where: { id } });

    return NextResponse.json({
      data: {
        ...moduleRecord,
        pricePerMemberPerTenure: Number(moduleRecord.pricePerMemberPerTenure),
      },
    });
  } catch (error) {
    console.error("Error deleting module:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
