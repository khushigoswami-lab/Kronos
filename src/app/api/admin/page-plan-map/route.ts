import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { PLAN_KEYS } from "@/lib/plans";
import {
  getPagePlanMap,
  listConfigurablePages,
  savePagePlanMap,
  type PagePlanMap,
} from "@/lib/page-plan-map";

function requireSuperAdmin(session: Awaited<ReturnType<typeof auth>>) {
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

const putSchema = z.object({
  pagePlanMap: z.record(
    z.string().startsWith("/"),
    z.union([z.enum(PLAN_KEYS), z.null()])
  ),
});

// GET /api/admin/page-plan-map
export async function GET() {
  const session = await auth();
  const denied = requireSuperAdmin(session);
  if (denied) return denied;

  const pagePlanMap = await getPagePlanMap();
  return NextResponse.json({
    data: {
      pagePlanMap,
      pages: listConfigurablePages(),
      planKeys: [...PLAN_KEYS],
    },
  });
}

// PUT /api/admin/page-plan-map
export async function PUT(request: NextRequest) {
  const session = await auth();
  const denied = requireSuperAdmin(session);
  if (denied) return denied;

  const body = await request.json();
  const parsed = putSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation error", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const saved = await savePagePlanMap(
    parsed.data.pagePlanMap as PagePlanMap,
    session!.user.id
  );

  return NextResponse.json({
    data: {
      pagePlanMap: saved,
      pages: listConfigurablePages(),
      planKeys: [...PLAN_KEYS],
    },
  });
}
