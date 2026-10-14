import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { mergeChapterSettingsWithRetry } from "@/lib/chapter-settings-merge";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { updateProfileReviewApprovalPolicy } from "@/lib/chapter-profile-review-policy";
import { z } from "zod";

type RouteParams = { params: Promise<{ chapterId: string }> };

const patchSettingsSchema = z.object({
  maxPerSlide: z.number().int().min(1).max(50).optional(),
  championsMaxSlidePages: z.number().int().min(1).max(20).nullable().optional(),
  requireProfileOtp: z.boolean().optional(),
  profileReviewApprovalRoles: z
    .array(z.enum(["vp", "vice-president", "showrunner"]))
    .max(2)
    .optional(),
  settingsTabVisibility: z
    .object({
      chapter: z.boolean().optional(),
      presentations: z.boolean().optional(),
      automation: z.boolean().optional(),
      rules: z.boolean().optional(),
      account: z.boolean().optional(),
    })
    .optional(),
});

// GET /api/chapters/:chapterId/settings - return the chapter.settings JSON blob
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const authorization = await authorizeChapterAction(session, chapterId, "settings.manage");
    if (!authorization.ok) return authorization.response;

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { settings: true },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const settings = { ...((chapter.settings ?? {}) as Record<string, unknown>) };
    if ("publicPin" in settings && typeof settings.publicPin === "string") {
      const { decryptPin } = await import("@/lib/public-pin");
      settings.publicPin = decryptPin(settings.publicPin);
    }
    return NextResponse.json({ data: settings });
  } catch (error) {
    console.error("Error fetching chapter settings:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/chapters/:chapterId/settings - merge partial settings into chapter.settings
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const authorization = await authorizeChapterAction(session, chapterId, "settings.manage");
    if (!authorization.ok) return authorization.response;

    const body = await request.json();
    const parsed = patchSettingsSchema.parse(body);

    if (parsed.profileReviewApprovalRoles !== undefined) {
      const policyOnly =
        body !== null &&
        typeof body === "object" &&
        !Array.isArray(body) &&
        Object.keys(body).every((key) => key === "profileReviewApprovalRoles");
      if (!policyOnly) {
        return NextResponse.json(
          { error: "Profile-review approval roles must be updated in a dedicated request" },
          { status: 400 },
        );
      }

      const settings = await updateProfileReviewApprovalPolicy({
        chapterId,
        actorUserId: authorization.actor.userId,
        profileReviewApprovalRoles: parsed.profileReviewApprovalRoles,
      });
      if (!settings) {
        return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
      }
      return NextResponse.json({ data: settings });
    }

    // Only Super Admin may change which Settings tabs chapter users can see.
    if (parsed.settingsTabVisibility !== undefined && authorization.actor.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Only Super Admin can update settings visibility" },
        { status: 403 }
      );
    }

    const settings = await mergeChapterSettingsWithRetry(chapterId, parsed);
    if (!settings) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }
    return NextResponse.json({ data: settings });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 }
      );
    }
    console.error("Error updating chapter settings:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
