import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";
import { updateBillingSettingsSchema } from "@/lib/validations/billing-settings";

// GET /api/admin/billing-settings - Fetch platform billing settings (super admin only)
export async function GET() {
  const session = await auth();
  const access = await authorizePlatformAction(session, "billing-settings.read");
  if (!access.ok) return access.response;

  const settings = await getPlatformSettings();
  return NextResponse.json({ data: settings });
}

// PATCH /api/admin/billing-settings - Update platform billing settings (super admin only)
export async function PATCH(request: NextRequest) {
  const session = await auth();
  const access = await authorizePlatformAction(session, "billing-settings.manage");
  if (!access.ok) return access.response;

  const body = await request.json();
  const parsed = updateBillingSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation error", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = { ...parsed.data, updatedBy: access.actor.userId };
  const settings = await prisma.platformSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", ...data },
    update: data,
  });

  return NextResponse.json({ data: settings });
}
