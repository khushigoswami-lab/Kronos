import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadChapterModuleEntitlements } from "@/lib/billing/module-entitlements";
import { mergePagePlanMap } from "@/lib/page-plan-map";
import { isPathOff, planForPath, type PlanKey } from "@/lib/plans";
import type { AuthorizationResult, ChapterAction, ChapterActionActor } from "./chapter-action";

const PPT_ACTIONS = new Set<string>(["ppt.read", "ppt.edit", "ppt.generate", "seating.edit", "profile.review.approve"]);

/**
 * Runs only after live explicit-chapter authorization. This helper never derives
 * actor authority from a cookie, session plan list, or a caller-selected page.
 */
export async function enforceChapterModulePolicy(
  actor: ChapterActionActor,
  capability: ChapterAction,
  canonicalPage?: "/summary" | "/evolution",
): Promise<AuthorizationResult> {
  const chapterId = actor.chapterId?.trim();
  if (!chapterId) return { ok: false, response: NextResponse.json({ error: "An explicit chapter context is required" }, { status: 400 }) };
  // Preserve the already live-authorized platform operator exemption.
  if (actor.role === "SUPER_ADMIN") return { ok: true, actor };

  let moduleKey: PlanKey | null = PPT_ACTIONS.has(capability) ? "ppt" : null;
  const page = capability === "traffic-lights.read" || capability === "traffic-lights.edit"
    ? "/traffic-lights"
    : capability === "member.read" ? canonicalPage : undefined;
  if (page) {
    // getPagePlanMap uses an upsert; authorization must remain read-only.
    const settings = await prisma.platformSettings.findUnique({ where: { id: "singleton" }, select: { pagePlanMap: true } });
    const pageMap = mergePagePlanMap(settings?.pagePlanMap);
    if (isPathOff(page, pageMap)) return { ok: false, response: NextResponse.json({ error: "This page is disabled", code: "PAGE_DISABLED" }, { status: 403 }) };
    moduleKey = planForPath(page, pageMap);
  }
  if (!moduleKey) return { ok: true, actor };

  const entitlements = await loadChapterModuleEntitlements(prisma, chapterId);
  if (!entitlements.modules.some(module => module.key === moduleKey && (module.state === "ACTIVE" || module.state === "GRACE"))) {
    return { ok: false, response: NextResponse.json({ error: "An active module is required", code: "MODULE_REQUIRED", moduleKey }, { status: 403 }) };
  }
  const facts = entitlements.modules.map(module => ({
    key: module.key, state: module.state, provenance: module.provenance,
    currentPeriodStart: module.currentPeriodStart.toISOString(), currentPeriodEnd: module.currentPeriodEnd.toISOString(),
  })).sort((a, b) => a.key.localeCompare(b.key));
  const moduleEntitlementRevision = createHash("sha256").update(JSON.stringify({
    actorRevision: actor.permissionRevision, chapterId, moduleKey, page: page ?? null, modules: facts,
  })).digest("hex");
  // Different capability checks for the same actor must retain one identity
  // revision: signed previews compare roles.manage with ppt.edit authority.
  return { ok: true, actor: { ...actor, moduleEntitlementRevision } };
}
