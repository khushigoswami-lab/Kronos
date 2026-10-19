import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { designationCanApproveProfile } from "./profile-review-policy";
import { enforceChapterModulePolicy } from "./chapter-module-action";
import { hasShowrunnerGrant as sharedHasShowrunnerGrant } from "./ppt-generate-access";

export const CHAPTER_ACTIONS = [
  "member.read",
  "traffic-lights.read",
  "traffic-lights.edit",
  "attendance.read",
  "attendance.edit",
  "meeting.registration.read",
  "meeting.build.read",
  "meeting.build.edit",
  "meeting.complete",
  "meeting.report.read",
  "meeting.script.manage",
  "president.todo.read",
  "president.todo.manage",
  "notification.read",
  "notification.acknowledge",
  "ppt.read",
  "ppt.edit",
  "ppt.generate",
  "seating.edit",
  "profile.review.approve",
  "billing.manage",
  "settings.manage",
  "chapter.manage",
  "roles.manage",
  "assignments.manage",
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
  /** Separate paid-module facts; capability proofs share permissionRevision. */
  moduleEntitlementRevision?: string;
  isPresident?: boolean;
  /** Explicit legacy-report audience flags for meeting.report.read only. */
  reportCanManage?: boolean;
  reportCanViewRoleHolders?: boolean;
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
  | "chapter-access.manage"
  | "role-defaults.manage"
  | "chapters.read"
  | "chapters.create"
  | "users.read"
  | "users.manage"
  | "page-plan-map.read"
  | "page-plan-map.manage"
  | "scoring-rules.read"
  | "scoring-rules.manage"
  | "billing-settings.read"
  | "billing-settings.manage"
  | "central-stats.read"
  | "central-stats.manage"
  | "modules.manage"
  | "audit-logs.read";

const SUPER_ADMIN_PLATFORM_ACTIONS: readonly PlatformAction[] = [
  "health.diagnostics",
  "analytics.read",
  "chapter-access.manage",
  "chapters.read",
  "chapters.create",
  "users.read",
  "users.manage",
  "role-defaults.manage",
  "page-plan-map.read",
  "page-plan-map.manage",
  "scoring-rules.manage",
  "billing-settings.read",
  "billing-settings.manage",
  "central-stats.read",
  "central-stats.manage",
  "modules.manage",
  "audit-logs.read",
];

const SHOWRUNNER_CAPABILITIES: ChapterAction[] = [
  "assignments.manage",
  "ppt.read",
  "ppt.edit",
  "ppt.generate",
  "seating.edit",
];

// These list/read contracts predate designation-backed permissions. An active
// LT account with a live primary or supporting-chapter grant may keep reading
// the current chapter even when it has no linked Member row. Write and
// designation capabilities still require the linked, active Member below.
const LT_CHAPTER_READ_CAPABILITIES: ChapterAction[] = [
  "member.read",
  "traffic-lights.read",
  "attendance.read",
  "meeting.registration.read",
];

const ATTENDANCE_EDITOR_SLUGS = new Set([
  "attendance-coordinator",
  "attendance",
  "vice-president",
  "vp",
]);

const MEETING_BUILD_CAPABILITIES: ChapterAction[] = [
  "meeting.build.read",
  "meeting.build.edit",
];

const MEETING_REPORT_CAPABILITIES: ChapterAction[] = ["meeting.report.read"];

const MEETING_SCRIPT_CAPABILITIES: ChapterAction[] = ["meeting.script.manage"];

const PRESIDENT_TODO_CAPABILITIES: ChapterAction[] = [
  "president.todo.read",
  "president.todo.manage",
];

const NOTIFICATION_CAPABILITIES: ChapterAction[] = [
  "notification.read",
  "notification.acknowledge",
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
      activationPending: true,
      chapterId: true,
      memberId: true,
      updatedAt: true,
    },
  });
  const roleIsAllowed =
    SUPER_ADMIN_PLATFORM_ACTIONS.includes(capability) &&
    user?.role === "SUPER_ADMIN";
  const chapterAccessListIsAllowed =
    capability === "chapter-access.list" &&
    (user?.role === "SUPER_ADMIN" || user?.role === "CHAPTER_ADMIN");
  const scoringRulesReadIsAllowed =
    capability === "scoring-rules.read" &&
    (user?.role === "SUPER_ADMIN" ||
      user?.role === "CHAPTER_ADMIN" ||
      user?.role === "LT_MEMBER");
  if (
    !user ||
    user.status !== "ACTIVE" ||
    user.activationPending ||
    (!roleIsAllowed && !chapterAccessListIsAllowed && !scoringRulesReadIsAllowed)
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
async function resolveChapterActionAuthority(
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
      activationPending: true,
      chapterId: true,
      memberId: true,
      allowedPages: true,
      updatedAt: true,
    },
  });
  if (!user || user.status !== "ACTIVE" || user.activationPending) {
    return denied("Forbidden", 403);
  }

  const chapter = await prisma.chapter.findUnique({
    where: { id: targetChapterId },
    select: { id: true, status: true, settings: true, updatedAt: true },
  });
  const mayManageInactiveChapter = user.role === "SUPER_ADMIN" && capability === "chapter.manage";
  if (!chapter || (chapter.status !== "ACTIVE" && !mayManageInactiveChapter)) {
    return denied("Chapter not found", 404);
  }

  const memberId: string | null = user.memberId;

  // Meeting-build operations intentionally preserve the legacy showrunner
  // contract: they are primary-chapter only, and a linked member may manage
  // only with an active Showrunner designation. Do this before the ordinary
  // supporting-grant path so a supporting grant can never become authority.
  if (MEETING_BUILD_CAPABILITIES.includes(capability)) {
    if (user.role !== "SUPER_ADMIN" && user.chapterId !== targetChapterId) {
      return denied("Forbidden", 403);
    }

    let designationRevision = "none";
    let isPresident = user.role === "SUPER_ADMIN";
    let capabilities: ChapterAction[];

    if (user.role === "SUPER_ADMIN") {
      capabilities = [...MEETING_BUILD_CAPABILITIES];
    } else if (user.role !== "CHAPTER_ADMIN" && user.role !== "LT_MEMBER") {
      return denied("Forbidden", 403);
    } else if (!memberId) {
      // A live, same-primary chapter operator account has no member identity
      // to validate and retains the established manage workflow.
      capabilities = [...MEETING_BUILD_CAPABILITIES];
    } else {
      const member = await prisma.member.findFirst({
        where: { id: memberId, chapterId: targetChapterId, status: "ACTIVE" },
        select: { id: true, chapterId: true, status: true },
      });
      if (!member) return denied("Forbidden", 403);

      const designations = await prisma.chapterDesignation.findMany({
        where: {
          chapterId: targetChapterId,
          memberId,
          roleDefinition: { chapterId: targetChapterId, isActive: true },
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
      const isShowrunner = sharedHasShowrunnerGrant(
        user.allowedPages,
        designations.filter((designation) => designation.roleDefinition.isActive)
          .map((designation) => designation.roleDefinition.slug),
      );
      isPresident = designations.some(
        (designation) => designation.roleDefinition.isActive && designation.roleDefinition.slug === "president",
      );
      capabilities = [
        "meeting.build.read",
        ...(isShowrunner ? (["meeting.build.edit"] as ChapterAction[]) : []),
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
          "none",
          designationRevision || "none",
        ].join(":"),
        isPresident,
      },
    };
  }

  // Completing a meeting retains the President or current Chapter Admin
  // contract. A Showrunner designation alone does not confer this action.
  if (capability === "meeting.complete") {
    if (user.role !== "SUPER_ADMIN" && user.chapterId !== targetChapterId) {
      return denied("Forbidden", 403);
    }
    let designationRevision = "none";
    let isPresident = false;
    if (user.role !== "SUPER_ADMIN" && user.role !== "CHAPTER_ADMIN") {
      if (user.role !== "LT_MEMBER" || !memberId) return denied("Forbidden", 403);
      const member = await prisma.member.findFirst({
        where: { id: memberId, chapterId: targetChapterId, status: "ACTIVE" },
        select: { id: true },
      });
      if (!member) return denied("Forbidden", 403);
      const designations = await prisma.chapterDesignation.findMany({
        where: { chapterId: targetChapterId, memberId, roleDefinition: { chapterId: targetChapterId, isActive: true } },
        select: { updatedAt: true, roleDefinition: { select: { slug: true, isActive: true, updatedAt: true } } },
      });
      isPresident = designations.some((row) => row.roleDefinition.isActive && row.roleDefinition.slug === "president");
      if (!isPresident) return denied("Forbidden", 403);
      designationRevision = designations.map((row) => `${revisionPart(row.updatedAt)}:${revisionPart(row.roleDefinition.updatedAt)}`).sort().join(",");
    }
    return { ok: true, actor: {
      userId: user.id, role: user.role, chapterId: targetChapterId, memberId,
      capabilities: ["meeting.complete"], isPresident,
      permissionRevision: [revisionPart(user.updatedAt), revisionPart(chapter.updatedAt), "none", designationRevision || "none"].join(":"),
    } };
  }

  // Meeting reports retain their pre-existing primary-chapter audience
  // contract. In particular, a linked plain Chapter Admin may read only the
  // member-shaped report; it must not inherit the wider President-todo
  // manager audience. Supporting grants never become report authority.
  if (MEETING_REPORT_CAPABILITIES.includes(capability)) {
    if (user.role !== "SUPER_ADMIN" && user.chapterId !== targetChapterId) {
      return denied("Forbidden", 403);
    }

    let designationRevision = "none";
    let reportCanManage: boolean;
    let reportCanViewRoleHolders: boolean;

    if (user.role === "SUPER_ADMIN") {
      reportCanManage = true;
      reportCanViewRoleHolders = true;
    } else if (user.role !== "CHAPTER_ADMIN" && user.role !== "LT_MEMBER") {
      return denied("Forbidden", 403);
    } else if (!memberId) {
      // A live, same-primary operator account retains the full report
      // workflow because it has no linked member audience to constrain.
      reportCanManage = true;
      reportCanViewRoleHolders = true;
    } else {
      const member = await prisma.member.findFirst({
        where: { id: memberId, chapterId: targetChapterId, status: "ACTIVE" },
        select: { id: true, chapterId: true, status: true },
      });
      if (!member) return denied("Forbidden", 403);

      const designations = await prisma.chapterDesignation.findMany({
        where: {
          chapterId: targetChapterId,
          memberId,
          roleDefinition: { chapterId: targetChapterId, isActive: true },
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
      const isRoleHolder = designations.some(
        (designation) => designation.roleDefinition.isActive,
      );
      reportCanManage = isRoleHolder;
      reportCanViewRoleHolders = isRoleHolder;
    }

    return {
      ok: true,
      actor: {
        userId: user.id,
        role: user.role,
        chapterId: targetChapterId,
        memberId,
        capabilities: [...MEETING_REPORT_CAPABILITIES],
        permissionRevision: [
          revisionPart(user.updatedAt),
          revisionPart(chapter.updatedAt),
          "none",
          designationRevision || "none",
        ].join(":"),
        reportCanManage,
        reportCanViewRoleHolders,
      },
    };
  }

  // Meeting scripts are the existing President-dashboard manager workflow.
  // It is primary-chapter only: an active own Chapter Admin remains a manager;
  // an LT account is a manager only when it is an unlinked operator or its
  // linked active member has an active designation in this chapter.
  if (MEETING_SCRIPT_CAPABILITIES.includes(capability)) {
    if (user.role !== "SUPER_ADMIN" && user.chapterId !== targetChapterId) {
      return denied("Forbidden", 403);
    }

    let designationRevision = "none";
    let capabilities: ChapterAction[];

    if (user.role === "SUPER_ADMIN" || user.role === "CHAPTER_ADMIN") {
      capabilities = [...MEETING_SCRIPT_CAPABILITIES];
    } else if (user.role !== "LT_MEMBER") {
      return denied("Forbidden", 403);
    } else if (!memberId) {
      capabilities = [...MEETING_SCRIPT_CAPABILITIES];
    } else {
      const member = await prisma.member.findFirst({
        where: { id: memberId, chapterId: targetChapterId, status: "ACTIVE" },
        select: { id: true, chapterId: true, status: true },
      });
      if (!member) return denied("Forbidden", 403);

      const designations = await prisma.chapterDesignation.findMany({
        where: {
          chapterId: targetChapterId,
          memberId,
          roleDefinition: { chapterId: targetChapterId, isActive: true },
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
      capabilities = designations.some((designation) => designation.roleDefinition.isActive)
        ? [...MEETING_SCRIPT_CAPABILITIES]
        : [];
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
          "none",
          designationRevision || "none",
        ].join(":"),
      },
    };
  }

  // President To-dos are primary-chapter only. Every active LT account may
  // retain the established ALL_MEMBERS read after a linked identity is proven
  // active in this chapter; only an unlinked operator or active role holder may
  // also manage the ROLE_HOLDERS view and mutations.
  if (PRESIDENT_TODO_CAPABILITIES.includes(capability)) {
    if (user.role !== "SUPER_ADMIN" && user.chapterId !== targetChapterId) {
      return denied("Forbidden", 403);
    }

    let designationRevision = "none";
    let capabilities: ChapterAction[];

    if (user.role === "SUPER_ADMIN" || user.role === "CHAPTER_ADMIN") {
      capabilities = [...PRESIDENT_TODO_CAPABILITIES];
    } else if (user.role !== "LT_MEMBER") {
      return denied("Forbidden", 403);
    } else if (!memberId) {
      capabilities = [...PRESIDENT_TODO_CAPABILITIES];
    } else {
      const member = await prisma.member.findFirst({
        where: { id: memberId, chapterId: targetChapterId, status: "ACTIVE" },
        select: { id: true, chapterId: true, status: true },
      });
      if (!member) return denied("Forbidden", 403);

      const designations = await prisma.chapterDesignation.findMany({
        where: {
          chapterId: targetChapterId,
          memberId,
          roleDefinition: { chapterId: targetChapterId, isActive: true },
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
      capabilities = [
        "president.todo.read",
        ...(designations.some((designation) => designation.roleDefinition.isActive)
          ? (["president.todo.manage"] as ChapterAction[])
          : []),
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
          "none",
          designationRevision || "none",
        ].join(":"),
      },
    };
  }

  // Notification delivery is primary-chapter only. A current recipient may
  // list and acknowledge only direct or broadcast notifications in this path
  // chapter; supporting grants and page claims never become notification scope.
  if (NOTIFICATION_CAPABILITIES.includes(capability)) {
    if (
      !["SUPER_ADMIN", "CHAPTER_ADMIN", "LT_MEMBER"].includes(user.role) ||
      (user.role !== "SUPER_ADMIN" && user.chapterId !== targetChapterId)
    ) {
      return denied("Forbidden", 403);
    }

    return {
      ok: true,
      actor: {
        userId: user.id,
        role: user.role,
        chapterId: targetChapterId,
        memberId,
        capabilities: [...NOTIFICATION_CAPABILITIES],
        permissionRevision: [
          revisionPart(user.updatedAt),
          revisionPart(chapter.updatedAt),
          "none",
          "none",
        ].join(":"),
      },
    };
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

  let designationRevision = "none";
  let capabilities: ChapterAction[];

  if (user.role === "SUPER_ADMIN" || user.role === "CHAPTER_ADMIN") {
    capabilities = ADMIN_CAPABILITIES;
  } else if (user.role === "LT_MEMBER") {
    capabilities = [...LT_CHAPTER_READ_CAPABILITIES];

    // No member identity is needed for the established chapter read contract.
    // Do not use a stale or foreign member relation to grant any write action.
    if (memberId) {
      const member = await prisma.member.findFirst({
        where: { id: memberId, chapterId: targetChapterId, status: "ACTIVE" },
        select: { id: true, chapterId: true, status: true },
      });
      if (!member) {
        if (!capabilities.includes(capability)) return denied("Forbidden", 403);
      } else {

        const designations = await prisma.chapterDesignation.findMany({
          where: {
            chapterId: targetChapterId,
            memberId,
            roleDefinition: { chapterId: targetChapterId, isActive: true },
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

        // K1.2: same predicate the header Download PPT button uses.
        const hasShowrunnerGrant = sharedHasShowrunnerGrant(
          user.allowedPages,
          designations
            .filter((designation) => designation.roleDefinition.isActive)
            .map((designation) => designation.roleDefinition.slug),
        );
        const hasProfileReviewGrant = designationCanApproveProfile(
          chapter.settings,
          designations
            .filter((designation) => designation.roleDefinition.isActive)
            .map((designation) => designation.roleDefinition.slug),
        );
        const hasAttendanceEditorGrant = designations.some(
          (designation) =>
            designation.roleDefinition.isActive &&
            ATTENDANCE_EDITOR_SLUGS.has(designation.roleDefinition.slug),
        );

        capabilities = [
          ...capabilities,
          ...(hasShowrunnerGrant ? SHOWRUNNER_CAPABILITIES : []),
          ...(hasAttendanceEditorGrant ? (["attendance.edit"] as ChapterAction[]) : []),
          ...(hasProfileReviewGrant ? (["profile.review.approve"] as ChapterAction[]) : []),
        ];
      }
    }
  } else {
    return denied("Forbidden", 403);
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

/** Live capabilities and module state must both authorize this explicit chapter. */
export async function authorizeChapterAction(
  session: SessionLike,
  chapterId: string | null,
  capability: ChapterAction,
): Promise<AuthorizationResult> {
  const result = await resolveChapterActionAuthority(session, chapterId, capability);
  if (!result.ok) return result;
  return enforceChapterModulePolicy(result.actor, capability);
}

/** Public presentation stats only; shares the live presentation-editor boundary. */
export async function authorizeChapterStatsRead(session: SessionLike, chapterId: string): Promise<AuthorizationResult> {
  return authorizeChapterAction(session, chapterId, "ppt.edit");
}
