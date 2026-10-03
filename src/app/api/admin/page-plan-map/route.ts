import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { PLAN_KEYS } from "@/lib/plans";
import {
  getPagePlanMap,
  listConfigurablePages,
  savePagePlanMap,
  type PagePlanMap,
} from "@/lib/page-plan-map";

const putSchema = z.object({
  pagePlanMap: z.record(
    z.string().startsWith("/"),
    z.union([z.enum(PLAN_KEYS), z.null(), z.literal("off")])
  ),
});

// GET /api/admin/page-plan-map
export async function GET() {
  const session = await auth();
  const authorization = await authorizePlatformAction(session, "page-plan-map.read");
  if (!authorization.ok) return authorization.response;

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
  const authorization = await authorizePlatformAction(session, "page-plan-map.manage");
  if (!authorization.ok) return authorization.response;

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
    authorization.actor.userId
  );

  return NextResponse.json({
    data: {
      pagePlanMap: saved,
      pages: listConfigurablePages(),
      planKeys: [...PLAN_KEYS],
    },
  });
}
