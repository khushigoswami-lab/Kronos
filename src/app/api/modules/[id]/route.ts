import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { createModuleSchema, updateModuleSchema } from "@/lib/validations/module";

type RouteParams = { params: Promise<{ id: string }> };

// GET /api/modules/:id - Get a single module with its sub-features (super admin only)
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const access = await authorizePlatformAction(await auth(), "chapter-access.manage");
    if (!access.ok) return access.response;
    const { id } = await params;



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
    const access = await authorizePlatformAction(await auth(), "chapter-access.manage");
    if (!access.ok) return access.response;
    const { id } = await params;



    const existing = await prisma.module.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    const body = await request.json();
    const data = updateModuleSchema.parse(body);
    createModuleSchema.parse({ ...existing, description: existing.description ?? undefined, pricePerMemberPerTenure: Number(existing.pricePerMemberPerTenure), ...data });
    if (data.billingModel && data.billingModel !== existing.billingModel) {
      const [subscriptions, services] = await Promise.all([prisma.chapterModuleSubscription.count({ where: { moduleId: id } }), prisma.chapterServicePurchase.count({ where: { moduleId: id } })]);
      if (subscriptions || services) return NextResponse.json({ error: "Billing model cannot change after a purchase" }, { status: 409 });
    }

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
    const access = await authorizePlatformAction(await auth(), "chapter-access.manage");
    if (!access.ok) return access.response;
    const { id } = await params;



    const existing = await prisma.module.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    const subscriptionCount = await prisma.chapterModuleSubscription.count({
      where: { moduleId: id },
    });

    const serviceCount = await prisma.chapterServicePurchase.count({ where: { moduleId: id } });
    if (subscriptionCount > 0 || serviceCount > 0) {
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
