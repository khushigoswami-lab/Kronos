import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateSubFeatureSchema } from "@/lib/validations/module";

type RouteParams = { params: Promise<{ id: string; subFeatureId: string }> };

// PUT /api/modules/:id/sub-features/:subFeatureId - Update a sub-feature (super admin only)
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id, subFeatureId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.moduleSubFeature.findUnique({ where: { id: subFeatureId } });
    if (!existing || existing.moduleId !== id) {
      return NextResponse.json({ error: "Sub-feature not found" }, { status: 404 });
    }

    const body = await request.json();
    const data = updateSubFeatureSchema.parse(body);

    const subFeature = await prisma.moduleSubFeature.update({
      where: { id: subFeatureId },
      data,
    });

    return NextResponse.json({ data: subFeature });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: "Validation error", details: error }, { status: 400 });
    }

    console.error("Error updating sub-feature:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/modules/:id/sub-features/:subFeatureId - Remove a sub-feature (super admin only)
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id, subFeatureId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.moduleSubFeature.findUnique({ where: { id: subFeatureId } });
    if (!existing || existing.moduleId !== id) {
      return NextResponse.json({ error: "Sub-feature not found" }, { status: 404 });
    }

    const subFeature = await prisma.moduleSubFeature.delete({ where: { id: subFeatureId } });

    return NextResponse.json({ data: subFeature });
  } catch (error) {
    console.error("Error deleting sub-feature:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
