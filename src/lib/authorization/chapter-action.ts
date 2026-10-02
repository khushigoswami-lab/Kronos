import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { designationCanApproveProfile } from "./profile-review-policy";

export const CHAPTER_ACTIONS = [
  "member.read",
  "ppt.read",
  "ppt.edit",
  "ppt.generate",
  "seating.edit",
  "profile.review.approve",
  "billing.manage",
  "settings.manage",
  "chapter.manage",
  "roles.manage",
  "credentials.read",
] as const;

export type ChapterAction = (typeof CHAPTER_ACTIONS)[number];

export type ChapterActionActor = {
  userId: string;
  role: string;
  chapterId: string | null;
  memberId: string | null;
  capabilities: ChapterAction[];
  permissionRevision: string;
};

export type AuthorizationResult =
  | { ok: true; actor: ChapterActionActor }
  | { ok: false; response: NextResponse };

type SessionLike = {
  user?: { id?: string | null; role?: string | null } | null;
} | null | undefined;

export type PlatformAction =
  | "health.diagnostics"
  | "analytics.read"
  | "chapter-access.list"
  | "chapter-access.manage";

const SHOWRUNNER_CAPABILITIES: ChapterAction[] = [
  "ppt.read",
  "ppt.edit",
  "ppt.generate",
  "seating.edit",
];

const ADMIN_CAPABILITIES = [...CHAPTER_ACTIONS];

function denied(error: string, status: number): AuthorizationResult {
  return { ok: false, response: NextResponse.json({ error }, { status }) };
}

function revisionPart(value: Date | null | undefined): string {
  return value ? value.toISOString() : "none";
}

/** Resolves the live platform operator for non-chapter diagnostics. */
export async function authorizePlatformAction(
  session: SessionLike,
  capability: PlatformAction,
): Promise<AuthorizationResult> {
  const userId = session?.user?.id;
  if (!userId) return denied("Unauthorized", 401);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      status: true,
      chapterId: true,
      memberId: true,
      updatedAt: true,
    },
  });
  const roleIsAllowed =
    (capability === "health.diagnostics" ||
      capability === "analytics.read" ||
      capability === "chapter-access.manage") &&
    user?.role === "SUPER_ADMIN";
  const chapterAccessListIsAllowed =
    capability === "chapter-access.list" &&
    (user?.role === "SUPER_ADMIN" || user?.role === "CHAPTER_ADMIN");
  if (
    !user ||
    user.status !== "ACTIVE" ||
    (!roleIsAllowed && !chapterAccessListIsAllowed)
  ) {
    return denied("Forbidden", 403);
  }

  return {
    ok: true,
    actor: {
      userId: user.id,
      role: user.role,
      chapterId: null,
      memberId: user.memberId,
      capabilities: [],
      permissionRevision: `${capability}:${revisionPart(user.updatedAt)}`,
    },
  };
}

/**
 * Resolves a request actor from live database state and authorizes one typed
 * chapter action. Session claims only identify the user; status, role,
 * chapter grants, designation grants and their revisions are read live.
 */
export async function authorizeChapterAction(
  session: SessionLike,
  chapterId: string | null,
  capability: ChapterAction,
): Promise<AuthorizationResult> {
  const userId = session?.user?.id;
  if (!userId) return denied("Unauthorized", 401);

  const targetChapterId = chapterId?.trim();
  if (!targetChapterId) {
    return denied("An explicit chapter context is required", 400);
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      status: true,
      chapterId: true,
      memberId: true,
      allowedPages: true,
      updatedAt: true,
    },
  });
  if (!user || user.status !== "ACTIVE") {
    return denied("Forbidden", 403);
  }

  const chapter = await prisma.chapter.findUnique({
    where: { id: targetChapterId },
    select: { id: true, status: true, settings: true, updatedAt: true },
  });
  if (!chapter || chapter.status !== "ACTIVE") {
    return denied("Chapter not found", 404);
  }

  let accessUpdatedAt: Date | null = null;
  if (user.role !== "SUPER_ADMIN") {
    if (user.chapterId !== targetChapterId) {
      const grant = await prisma.userChapterAccess.findUnique({
        where: { userId_chapterId: { userId: user.id, chapterId: targetChapterId } },
        select: { updatedAt: true },
      });
      if (!grant) return denied("Forbidden", 403);
      accessUpdatedAt = grant.updatedAt;
    }
  }

  const memberId: string | null = user.memberId;
  let designationRevision = "none";
  let capabilities: ChapterAction[];

  if (user.role === "SUPER_ADMIN" || user.role === "CHAPTER_ADMIN") {
    capabilities = ADMIN_CAPABILITIES;
  } else {
    if (!memberId) return denied("Forbidden", 403);
    const member = await prisma.member.findFirst({
      where: { id: memberId, chapterId: targetChapterId, status: "ACTIVE" },
      select: { id: true, chapterId: true, status: true },
    });
    if (!member) return denied("Forbidden", 403);

    const designations = await prisma.chapterDesignation.findMany({
      where: {
        chapterId: targetChapterId,
        memberId,
        roleDefinition: { isActive: true },
      },
      select: {
        updatedAt: true,
        roleDefinition: { select: { slug: true, isActive: true, updatedAt: true } },
      },
    });
    designationRevision = designations
      .map((designation) =>
        `${revisionPart(designation.updatedAt)}:${revisionPart(designation.roleDefinition.updatedAt)}`,
      )
      .sort()
      .join(",");

    const hasShowrunnerGrant =
      user.allowedPages.includes("/showrunner") ||
      designations.some(
        (designation) =>
          designation.roleDefinition.isActive &&
          designation.roleDefinition.slug === "showrunner",
      );
    const hasProfileReviewGrant = designationCanApproveProfile(
      chapter.settings,
      designations
        .filter((designation) => designation.roleDefinition.isActive)
        .map((designation) => designation.roleDefinition.slug),
    );

    capabilities = [
      ...(hasShowrunnerGrant ? SHOWRUNNER_CAPABILITIES : []),
      ...(hasProfileReviewGrant ? (["profile.review.approve"] as ChapterAction[]) : []),
    ];
  }

  if (!capabilities.includes(capability)) return denied("Forbidden", 403);

  return {
    ok: true,
    actor: {
      userId: user.id,
      role: user.role,
      chapterId: targetChapterId,
      memberId,
      capabilities,
      permissionRevision: [
        revisionPart(user.updatedAt),
        revisionPart(chapter.updatedAt),
        revisionPart(accessUpdatedAt),
        designationRevision || "none",
      ].join(":"),
    },
  };
}
