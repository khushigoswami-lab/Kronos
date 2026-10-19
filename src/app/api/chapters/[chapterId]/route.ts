import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateChapterSchema } from "@/lib/validations/chapter";
import { Prisma } from "@prisma/client";
import { recalculateAllScores } from "@/lib/scoring/calculator";
import {
  sendChapterSettingsChangeEmail,
  type ChapterSettingsChange,
} from "@/lib/email";
import { archivedSlugForSoftDelete } from "@/lib/chapter-access";
import {
  resolveChapterFromRouteParam,
} from "@/lib/chapter-api-access";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { preparePublicPinSettings, decryptPin } from "@/lib/public-pin";

type RouteParams = { params: Promise<{ chapterId: string }> };

const MEETING_DAY_LABELS: Record<string, string> = {
  SUNDAY: "Sunday",
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
};

function displayMeetingDay(day: string | null | undefined): string {
  if (!day) return "—";
  return MEETING_DAY_LABELS[day] ?? day;
}

function pinLabel(settings: unknown): string {
  if (settings && typeof settings === "object" && "publicPin" in settings) {
    const raw = String(
      (settings as Record<string, unknown>).publicPin ?? "",
    ).trim();
    if (!raw) return "None";
    const pin = decryptPin(raw).trim();
    return pin ? "•••• (set)" : "None";
  }
  return "None";
}

// Call only after the handler's existing chapter authorization. Never replace
// the encrypted PIN on the persistence result or its settings object.
function chapterDisplayCopy<T extends { settings: unknown }>(chapter: T) {
  const settings = chapter.settings;
  if (!settings || typeof settings !== "object" || Array.isArray(settings) || !("publicPin" in settings)) {
    return { ...chapter };
  }
  const raw = settings.publicPin;
  if (raw != null && typeof raw !== "string") {
    throw new Error("Invalid public PIN setting");
  }
  return {
    ...chapter,
    settings: { ...settings, publicPin: typeof raw === "string" ? decryptPin(raw) : raw },
  };
}

function isRetainedPermissionAuditConstraint(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2003") {
    return false;
  }
  const fieldName = error.meta?.field_name;
  return typeof fieldName === "string" && fieldName.startsWith("ChapterPermissionAudit_");
}

// GET /api/chapters/:chapterId - Get chapter details
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const resolvedChapter = await resolveChapterFromRouteParam(chapterId);
    if (!resolvedChapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: resolvedChapter.id },
      include: {
        _count: {
          select: {
            members: true,
            users: true,
          },
        },
        users: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            status: true,
            lastLoginAt: true,
          },
        },
      },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const access = await authorizeChapterAction(session, chapter.id, "member.read");
    if (!access.ok) return access.response;
    if (!access.actor.capabilities.includes("settings.manage")) {
      // Chapter readers need metadata, never accounts or raw settings.
      const { id, name, slug, status, tagline, timezone, meetingDay, slipCutoffTimeOfDay, activeMasterLayoutId,
        activeLayoutSnapshot, pptLayoutOption, preferredDeckType, pptSetupCompletedAt, isReferenceChapter } = chapter;
      return NextResponse.json({ data: { id, name, slug, status, tagline, timezone, meetingDay, slipCutoffTimeOfDay,
        activeMasterLayoutId, activeLayoutSnapshot, pptLayoutOption, preferredDeckType, pptSetupCompletedAt, isReferenceChapter } });
    }

    return NextResponse.json({ data: chapterDisplayCopy(chapter) });
  } catch (error) {
    console.error("Error fetching chapter:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// PUT /api/chapters/:chapterId - Update chapter
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;
    const isSuperAdmin = authorization.actor.role === "SUPER_ADMIN";
    const isOwnChapterAdmin = authorization.actor.role === "CHAPTER_ADMIN";

    const body = await request.json();
    const bodyKeys =
      body && typeof body === "object" && !Array.isArray(body)
        ? Object.keys(body)
        : [];

    const allowedAdminKeys = new Set([
      "name",
      "meetingDay",
      "tagline",
      "timezone",
      "publicPin",
    ]);

    if (
      isOwnChapterAdmin &&
      bodyKeys.some((key) => !allowedAdminKeys.has(key))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existingChapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!existingChapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const data = updateChapterSchema.parse(body);

    const oldFee = Number(existingChapter.membershipFee);

    const chapter = await prisma.chapter.update({
      where: { id: chapterId },
      data: {
        ...(data.name && { name: data.name }),
        ...(isSuperAdmin && data.membershipFee !== undefined && { membershipFee: data.membershipFee }),
        ...(isSuperAdmin && data.currency && { currency: data.currency }),
        ...(data.timezone && { timezone: data.timezone }),
        ...(data.meetingDay && { meetingDay: data.meetingDay }),
        ...(data.tagline !== undefined && { tagline: data.tagline }),
        ...(isSuperAdmin && data.status && { status: data.status }),
        ...(data.publicPin !== undefined || (isSuperAdmin && data.settings) ? {
          settings: preparePublicPinSettings(existingChapter.settings, isSuperAdmin ? data.settings : undefined, data.publicPin) as Prisma.InputJsonValue
        } : {}),
        ...(isSuperAdmin && data.isReferenceChapter !== undefined && {
          isReferenceChapter: data.isReferenceChapter,
        }),
      },
      include: {
        _count: {
          select: {
            members: true,
            users: true,
          },
        },
      },
    });

    // If membershipFee changed, recalculate all scores (TYFCB ratio uses fee
    // as denominator). Fire-and-forget; the calculator skips csv-import rows
    // so frozen BNI-published values aren't disturbed.
    if (
      data.membershipFee !== undefined &&
      Number(data.membershipFee) !== oldFee
    ) {
      recalculateAllScores(chapterId).catch((err) =>
        console.error("Score recalculation failed after fee change:", err)
      );
    }

    const changes: ChapterSettingsChange[] = [];
    if (data.name && data.name !== existingChapter.name) {
      changes.push({ field: "Chapter Name", from: existingChapter.name, to: data.name });
    }
    if (data.meetingDay && data.meetingDay !== existingChapter.meetingDay) {
      changes.push({
        field: "Meeting Day",
        from: displayMeetingDay(existingChapter.meetingDay),
        to: displayMeetingDay(data.meetingDay),
      });
    }
    if (data.timezone && data.timezone !== existingChapter.timezone) {
      changes.push({
        field: "Timezone",
        from: existingChapter.timezone,
        to: data.timezone,
      });
    }
    if (data.tagline !== undefined && (data.tagline ?? null) !== (existingChapter.tagline ?? null)) {
      changes.push({
        field: "Tagline",
        from: existingChapter.tagline?.trim() || "—",
        to: data.tagline?.trim() || "—",
      });
    }
    if (data.publicPin !== undefined) {
      const oldPin = pinLabel(existingChapter.settings);
      const newPin = data.publicPin?.trim() ? "•••• (set)" : "None";
      if (oldPin !== newPin) {
        changes.push({ field: "Public Page PIN", from: oldPin, to: newPin });
      }
    }

    if (changes.length > 0) {
      const changedByName =
        [session.user.firstName, session.user.lastName].filter(Boolean).join(" ") ||
        session.user.email ||
        "Chapter Admin";
      sendChapterSettingsChangeEmail({
        chapterName: chapter.name,
        changedByName,
        changedByEmail: session.user.email || "",
        changes,
      }).catch((err) =>
        console.error("Chapter settings change email failed:", err),
      );
    }

    return NextResponse.json({ data: chapterDisplayCopy(chapter) });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      console.log("Zod error:", error);
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    console.error("Error updating chapter:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE /api/chapters/:chapterId
// Default: soft delete (status=INACTIVE).
// SUPER_ADMIN + ?hard=true: permanent purge (cascades related rows).
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;

    // The live chapter-manager gate precedes this retained super-admin-only
    // deletion rule; Chapter Admins may manage a chapter but cannot remove it.
    if (authorization.actor.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existingChapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!existingChapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const hard = request.nextUrl.searchParams.get("hard") === "true";

    if (!hard) {
      // Soft delete - INACTIVE + free slug so recreate can reuse the name
      const chapter = await prisma.$transaction(async (tx) => {
        await tx.userChapterAccess.deleteMany({ where: { chapterId } });
        return tx.chapter.update({
          where: { id: chapterId },
          data: {
            status: "INACTIVE",
            slug: archivedSlugForSoftDelete(existingChapter.slug),
          },
        });
      });
      return NextResponse.json({ data: chapter });
    }

    // Hard delete: clear self-FK + non-cascading children, then delete chapter.
    await prisma.$transaction(async (tx) => {
      await tx.chapter.update({
        where: { id: chapterId },
        data: {
          activeMasterLayoutId: null,
          activeLayoutSnapshot: Prisma.DbNull,
        },
      });

      // Clean up checkouts and notifications
      await tx.$executeRawUnsafe(`DELETE FROM "PendingCheckout" WHERE "chapterId" = $1`, chapterId).catch(() => {});
      await tx.userChapterAccess.deleteMany({ where: { chapterId } });
      await tx.notification.deleteMany({
        where: { user: { chapterId } },
      }).catch(() => {});

      // User.chapterId has no onDelete cascade
      await tx.user.deleteMany({ where: { chapterId } });

      // No Prisma relation / FK on these; remove explicitly
      await tx.profileSnapshot.deleteMany({ where: { chapterId } });
      await tx.seatingArrangement.deleteMany({ where: { chapterId } });

      await tx.chapter.delete({ where: { id: chapterId } });
    });

    return NextResponse.json({
      data: { id: chapterId, slug: existingChapter.slug, hardDeleted: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003' &&
        typeof error.meta?.field_name === 'string' && error.meta.field_name.startsWith('StatsChangeHistory_')) {
      return NextResponse.json({ code: 'STATS_HISTORY_RETAINED', error: 'Chapter cannot be permanently deleted while retained stats history exists' }, { status: 409 });
    }
    if (isRetainedPermissionAuditConstraint(error)) {
      return NextResponse.json(
        { error: "Chapter cannot be permanently deleted while retained permission audit history exists" },
        { status: 409 },
      );
    }
    console.error("Error deleting chapter:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
