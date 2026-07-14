import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createSubFeatureSchema } from "@/lib/validations/module";

type RouteParams = { params: Promise<{ id: string }> };

// POST /api/modules/:id/sub-features - Add a sub-feature to a module (super admin only)
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const moduleRecord = await prisma.module.findUnique({ where: { id } });
    if (!moduleRecord) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    const body = await request.json();
    const data = createSubFeatureSchema.parse(body);

    const subFeature = await prisma.moduleSubFeature.create({
      data: { ...data, moduleId: id },
    });

    return NextResponse.json({ data: subFeature }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: "Validation error", details: error }, { status: 400 });
    }

    console.error("Error creating sub-feature:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
