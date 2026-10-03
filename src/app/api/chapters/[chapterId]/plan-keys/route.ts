import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { loadChapterModuleEntitlements } from "@/lib/billing/module-entitlements";
export async function GET(_request: NextRequest, context: { params: Promise<{ chapterId: string }> }) {
  const { chapterId } = await context.params;
  const access = await authorizeChapterAction(await auth(), chapterId, "member.read");
  if (!access.ok) return access.response;
  const data = await loadChapterModuleEntitlements(prisma, chapterId);
  return NextResponse.json({ data: { planKeys: data.planKeys, modules: data.modules, renewalDate: data.renewalDate } });
}
