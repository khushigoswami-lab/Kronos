import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { createModuleSchema } from "@/lib/validations/module";

// GET /api/modules - List all modules regardless of status (super admin only)
export async function GET() {
  try {
    const access = await authorizePlatformAction(await auth(), "chapter-access.manage");
    if (!access.ok) return access.response;



    const modules = await prisma.module.findMany({
      orderBy: { displayOrder: "asc" },
      include: {
        subFeatures: { orderBy: { displayOrder: "asc" } },
      },
    });

    return NextResponse.json({
      data: modules.map((m) => ({
        ...m,
        pricePerMemberPerTenure: Number(m.pricePerMemberPerTenure),
      })),
    });
  } catch (error) {
    console.error("Error fetching modules:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/modules - Create a new module (super admin only)
export async function POST(request: NextRequest) {
  try {
    const access = await authorizePlatformAction(await auth(), "chapter-access.manage");
    if (!access.ok) return access.response;



    const body = await request.json();
    const data = createModuleSchema.parse(body);

    const existing = await prisma.module.findUnique({ where: { key: data.key } });
    if (existing) {
      return NextResponse.json(
        { error: "A module with this key already exists" },
        { status: 400 }
      );
    }

    const moduleRecord = await prisma.module.create({ data });

    return NextResponse.json(
      {
        data: {
          ...moduleRecord,
          pricePerMemberPerTenure: Number(moduleRecord.pricePerMemberPerTenure),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: "Validation error", details: error }, { status: 400 });
    }

    console.error("Error creating module:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
