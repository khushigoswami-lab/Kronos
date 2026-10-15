import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  requireNextAuthSecret,
  verifyPassword,
  verifyAutoLoginToken,
} from "@/lib/auth-utils";
import { authConfig } from "./auth.config";
import { PLAN_KEYS, type PlanKey } from "@/lib/plans";
import { loadChapterModuleEntitlements } from "@/lib/billing/module-entitlements";
import { checkChapterSeatLimit } from "@/lib/seat-limit";
import { userCanAccessChapter } from "@/lib/chapter-access";
import { getPagePlanMap, type PagePlanMap } from "@/lib/page-plan-map";
import { normalizeChapterAllowedPages } from "@/lib/roles/allowed-pages";
import { resolvePublicProfileChapterAlias } from "@/lib/profile-chapter-alias";

// Fail closed at auth module load — never start with a missing signing secret (except during static page collection/build).
if (
  process.env.NEXT_PHASE !== "phase-production-build" &&
  process.env.npm_lifecycle_event !== "build" &&
  !process.env.CI
) {
  requireNextAuthSecret();
}

function clearModuleState(token: Record<string, unknown>) {
  token.planKeys = [];
  token.moduleEntitlements = [];
  token.serviceKeys = [];
  token.services = [];
  token.renewalDate = null;
  token.referenceChapterSlugs = [];
  // Retain the old field only for token compatibility. Expiry is per module.
  token.renewalLockoutAt = null;
}

async function refreshModuleState(token: Record<string, unknown>, chapterId: string) {
  const value = await loadChapterModuleEntitlements(prisma, chapterId);
  token.planKeys = value.planKeys;
  token.moduleEntitlements = value.modules.map(module => ({ ...module, currentPeriodStart: module.currentPeriodStart.toISOString(), currentPeriodEnd: module.currentPeriodEnd.toISOString() }));
  token.serviceKeys = value.serviceKeys;
  token.services = value.services;
  token.renewalDate = value.renewalDate?.toISOString() ?? null;
  token.referenceChapterSlugs = [];
  token.renewalLockoutAt = null;
}

function revisionPart(value: Date | null | undefined): string {
  return value ? value.toISOString() : "none";
}

function requestedChapterFromUpdate(
  trigger: string | undefined,
  session: unknown,
): string | null {
  if (
    trigger !== "update" ||
    !session ||
    typeof session !== "object" ||
    typeof (session as { chapterId?: unknown }).chapterId !== "string"
  ) {
    return null;
  }
  const chapterId = (session as { chapterId: string }).chapterId.trim();
  return chapterId || null;
}

async function refreshDesignationToken(
  token: Record<string, unknown>,
  memberId: string | null,
  chapterId: string | null,
): Promise<string> {
  if (!memberId || !chapterId) {
    token.designations = [];
    return "none";
  }

  const designations = await prisma.chapterDesignation.findMany({
    where: {
      memberId,
      chapterId,
      member: { chapterId, status: "ACTIVE" },
      roleDefinition: { chapterId, isActive: true },
    },
    select: {
      updatedAt: true,
      roleDefinition: { select: { slug: true, updatedAt: true } },
    },
  });
  token.designations = designations.map((designation) => designation.roleDefinition.slug);
  return designations
    .map(
      (designation) =>
        `${revisionPart(designation.updatedAt)}:${revisionPart(designation.roleDefinition.updatedAt)}`,
    )
    .sort()
    .join(",") || "none";
}

async function applySeatStatusToToken(
  token: Record<string, unknown>,
  chapterId: string,
): Promise<void> {
  const seatStatus = await checkChapterSeatLimit(chapterId);
  token.seatLimitExceeded = seatStatus.seatLimitExceeded;
  token.seatWarningActive = seatStatus.seatWarningActive;
  token.seatWarningDaysLeft = seatStatus.daysRemaining;
  token.graceLimit = seatStatus.graceLimit;
  token.activeMemberCount = seatStatus.activeMemberCount;
  token.seatCeiling = seatStatus.seatCeiling;
  token.seatStatusCheckedAt = Date.now();
}

/** Re-check seat overflow while the user stays logged in (not only at login). */
const SEAT_STATUS_REFRESH_MS = 30_000;

/**
 * Full NextAuth configuration with Prisma and Node.js-only modules.
 * This config is used for server-side authentication.
 * Middleware uses the lightweight auth.config.ts instead.
 */
export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        autoLoginToken: { label: "Auto Login Token", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.email) {
          return null;
        }

        const email = (credentials.email as string).toLowerCase().trim();

        // 1. Auto-login token flow (e.g. immediately after onboarding payment)
        if (credentials.autoLoginToken) {
          const tokenStr = credentials.autoLoginToken as string;
          const isTokenValid =
            typeof verifyAutoLoginToken === "function" ? verifyAutoLoginToken(tokenStr, email) : false;
          if (isTokenValid) {
            const user = await prisma.user.findUnique({
              where: { email },
              include: { chapter: true },
            });

            if (user && user.status === "ACTIVE" && !user.activationPending) {
              const allowedPages = normalizeChapterAllowedPages(user.allowedPages ?? []);
              if (user.role === "LT_MEMBER" && (user.allowedPages?.length ?? 0) > 0 && allowedPages.length === 0) return null;
              await prisma.user.update({
                where: { id: user.id },
                data: { lastLoginAt: new Date() },
              });

              return {
                id: user.id,
                email: user.email,
                role: user.role,
                chapterId: user.chapterId,
                chapterSlug: user.chapter?.slug ?? null,
                firstName: user.firstName,
                lastName: user.lastName,
                memberId: user.memberId ?? null,
                allowedPages,
              };
            }
          }
          return null;
        }

        if (!credentials?.password) {
          return null;
        }

        const password = credentials.password as string;

        const user = await prisma.user.findUnique({
          where: { email },
          include: { chapter: true },
        });

        if (!user) {
          return null;
        }

        const isValid = await verifyPassword(password, user.passwordHash);
        if (!isValid) {
          return null;
        }

        if (user.status !== "ACTIVE" || user.activationPending) {
          return null;
        }

        const allowedPages = normalizeChapterAllowedPages(user.allowedPages ?? []);
        if (user.role === "LT_MEMBER" && (user.allowedPages?.length ?? 0) > 0 && allowedPages.length === 0) return null;
        await prisma.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        });

        return {
          id: user.id,
          email: user.email,
          role: user.role,
          chapterId: user.chapterId,
          chapterSlug: user.chapter?.slug ?? null,
          firstName: user.firstName,
          lastName: user.lastName,
          memberId: user.memberId ?? null,
          allowedPages,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, trigger, session }) {
      const userId = typeof user?.id === "string" ? user.id : token.id;
      if (typeof userId !== "string" || !userId) return token;

      // JWT claims only identify the actor. Every callback reloads the live
      // account before resolving a chapter, plan, designation, or navigation state.
      const currentUser = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          role: true,
          status: true,
          activationPending: true,
          chapterId: true,
          firstName: true,
          lastName: true,
          memberId: true,
          member: { select: { chapterId: true, status: true } },
          allowedPages: true,
          updatedAt: true,
        },
      });
      const allowedPages = normalizeChapterAllowedPages(currentUser?.allowedPages ?? []);
      // Empty grants have legacy semantics; never turn invalid-only stored
      // grants into an unrestricted LT session by filtering them to [].
      if (!currentUser || currentUser.status !== "ACTIVE" || currentUser.activationPending ||
        (currentUser.role === "LT_MEMBER" && (currentUser.allowedPages?.length ?? 0) > 0 && allowedPages.length === 0)) {
        clearModuleState(token);
        token.isActive = false;
        token.permissionRevision = `inactive:${revisionPart(currentUser?.updatedAt)}`;
        return token;
      }

      token.isActive = true;
      token.id = currentUser.id;
      token.role = currentUser.role;
      token.firstName = currentUser.firstName;
      token.lastName = currentUser.lastName;
      token.memberId = currentUser.memberId ?? null;
      token.allowedPages = allowedPages;

      const switchChapterId = requestedChapterFromUpdate(trigger, session);
      const previousChapterId =
        typeof token.chapterId === "string" ? token.chapterId : null;
      let activeChapterId =
        switchChapterId ??
        previousChapterId ??
        currentUser.chapterId;
      let accessRevision = "none";

      if (currentUser.role === "SUPER_ADMIN") {
        // Chapter selection for a Super Admin belongs to ChapterContext and is
        // intentionally never inferred from a stale session token.
        activeChapterId = currentUser.chapterId;
      } else if (activeChapterId) {
        const canAccess = await userCanAccessChapter(
          currentUser.id,
          currentUser.role,
          activeChapterId,
          currentUser.chapterId,
        );
        if (!canAccess) {
          activeChapterId = currentUser.chapterId;
        }
        if (activeChapterId && activeChapterId !== currentUser.chapterId) {
          const grant = await prisma.userChapterAccess.findUnique({
            where: { userId_chapterId: { userId: currentUser.id, chapterId: activeChapterId } },
            select: { updatedAt: true },
          });
          if (!grant) {
            activeChapterId = currentUser.chapterId;
          } else {
            accessRevision = revisionPart(grant.updatedAt);
          }
        }
      }
      if (currentUser.role !== "SUPER_ADMIN" && activeChapterId) {
        const source = await prisma.chapter.findUnique({
          where: { id: activeChapterId }, select: { id: true, status: true },
        });
        if (source?.status === "INACTIVE") {
          const alias = await resolvePublicProfileChapterAlias(source.id, prisma);
          if (alias.kind === "CANONICAL_REDIRECT") {
            const slug = decodeURIComponent(alias.canonicalUrl.slice("/profile/".length));
            const target = await prisma.chapter.findUnique({
              where: { slug }, select: { id: true, status: true },
            });
            if (target?.status === "ACTIVE" && target.id !== source.id &&
              await userCanAccessChapter(currentUser.id, currentUser.role, target.id, currentUser.chapterId)) {
              const grant = target.id === currentUser.chapterId ? null : await prisma.userChapterAccess.findUnique({
                where: { userId_chapterId: { userId: currentUser.id, chapterId: target.id } },
                select: { updatedAt: true },
              });
              // A merge link establishes identity, never authority. Reload the
              // target grant on every refresh before publishing its slug.
              if (target.id === currentUser.chapterId || grant) {
                activeChapterId = target.id;
                accessRevision = grant ? revisionPart(grant.updatedAt) : "none";
              }
            }
          }
        }
      }
      token.chapterId = activeChapterId ?? null;
      token.pptMemberActive = Boolean(
        currentUser.memberId && activeChapterId &&
        currentUser.member?.chapterId === activeChapterId &&
        currentUser.member.status === "ACTIVE",
      );

      const designationRevision = await refreshDesignationToken(
        token as Record<string, unknown>,
        currentUser.memberId,
        activeChapterId ?? null,
      );
      let chapterRevision = "none";

      if (currentUser.role === "SUPER_ADMIN") {
        clearModuleState(token);
        token.planKeys = [...PLAN_KEYS];
        const references = await prisma.chapter.findMany({ where: { isReferenceChapter: true }, select: { slug: true } });
        token.referenceChapterSlugs = references.map(chapter => chapter.slug);
        token.renewalLockoutAt = null;
        token.pptSetupCompleted = true;
        token.seatLimitExceeded = false;
        token.seatWarningActive = false;
        token.seatWarningDaysLeft = null;
        token.graceLimit = null;
        token.activeMemberCount = 0;
        token.seatCeiling = null;
        token.seatStatusCheckedAt = Date.now();
        if (activeChapterId) {
          const chapter = await prisma.chapter.findUnique({
            where: { id: activeChapterId },
            select: { slug: true, updatedAt: true },
          });
          token.chapterSlug = chapter?.slug ?? null;
          chapterRevision = revisionPart(chapter?.updatedAt);
        } else {
          const firstChapter = await prisma.chapter.findFirst({
            select: { slug: true },
            orderBy: { createdAt: "asc" },
          });
          token.chapterSlug = firstChapter?.slug ?? null;
        }
      } else if (activeChapterId) {
        const chapter = await prisma.chapter.findUnique({
          where: { id: activeChapterId },
          select: {
            pptSetupCompletedAt: true,
            slug: true,
            updatedAt: true,
          },
        });
        token.pptSetupCompleted = Boolean(chapter?.pptSetupCompletedAt);
        token.chapterSlug = chapter?.slug ?? null;
        chapterRevision = revisionPart(chapter?.updatedAt);

        // Expiry/revocation takes effect on every live callback; seat caching
        // must not retain an expired module or a setup service as a page grant.
        await refreshModuleState(token, activeChapterId);

        const lastChecked = typeof token.seatStatusCheckedAt === "number" ? token.seatStatusCheckedAt : 0;
        const shouldRefreshState =
          activeChapterId !== previousChapterId ||
          Boolean(user) ||
          trigger === "update" ||
          Date.now() - lastChecked >= SEAT_STATUS_REFRESH_MS;
        if (shouldRefreshState) {
          await applySeatStatusToToken(token as Record<string, unknown>, activeChapterId);
        }
      } else {
        clearModuleState(token);
        token.pptSetupCompleted = true;
        token.seatLimitExceeded = false;
        token.seatWarningActive = false;
        token.seatWarningDaysLeft = null;
        token.graceLimit = null;
        token.activeMemberCount = 0;
        token.seatCeiling = null;
        token.chapterSlug = null;
        token.seatStatusCheckedAt = Date.now();
      }

      token.permissionRevision = [
        revisionPart(currentUser.updatedAt),
        chapterRevision,
        accessRevision,
        designationRevision,
        // Member eligibility can change without a User/Chapter timestamp or a
        // designation changing (for example, a direct Showrunner page grant).
        // Member replacement must also detach the previous member's lifecycle.
        createHash("sha256").update(JSON.stringify([token.moduleEntitlements, token.services, token.referenceChapterSlugs, token.memberId, token.pptMemberActive])).digest("hex"),
      ].join(":");

      // The map comes only from the server; session.update() must not inject a
      // client-provided navigation policy into the JWT.
      if (user || trigger === "update" || !token.pagePlanMap) {
        try {
          token.pagePlanMap = await getPagePlanMap();
        } catch {
          // Keep the prior token value / leave unset; planForPath falls back to defaults.
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (token.isActive === false) {
        return { ...session, user: undefined } as unknown as typeof session;
      }
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER";
        session.user.chapterId = token.chapterId as string | null;
        session.user.chapterSlug = token.chapterSlug as string | null;
        session.user.firstName = token.firstName as string;
        session.user.lastName = token.lastName as string;
        session.user.planKeys = (token.planKeys as string[]) ?? [];
        session.user.moduleEntitlements = token.moduleEntitlements ?? [];
        session.user.serviceKeys = token.serviceKeys ?? [];
        session.user.services = token.services ?? [];
        session.user.renewalDate = token.renewalDate ?? null;
        session.user.referenceChapterSlugs = token.referenceChapterSlugs ?? [];
        session.user.renewalLockoutAt = null;
        session.user.pptSetupCompleted = token.pptSetupCompleted;
        session.user.memberId = (token.memberId as string | null) ?? null;
        session.user.pptMemberActive = token.pptMemberActive === true;
        session.user.designations = (token.designations as string[]) ?? [];
        session.user.allowedPages = (token.allowedPages as string[]) ?? [];
        session.user.seatLimitExceeded = Boolean(token.seatLimitExceeded);
        session.user.seatWarningActive = Boolean(token.seatWarningActive);
        session.user.seatWarningDaysLeft = (token.seatWarningDaysLeft as number | null) ?? null;
        session.user.graceLimit = (token.graceLimit as number | null) ?? null;
        session.user.activeMemberCount = (token.activeMemberCount as number | undefined);
        session.user.seatCeiling = (token.seatCeiling as number | null) ?? null;
        session.user.pagePlanMap = (token.pagePlanMap as PagePlanMap | undefined) ?? undefined;
        session.user.permissionRevision = (token.permissionRevision as string | undefined) ?? "unknown";
      }
      return session;
    },
  },
});

export async function getCurrentUser() {
  const session = await auth();
  return session?.user;
}

export async function requireAuth() {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Unauthorized");
  }
  return user;
}

export async function requireSuperAdmin() {
  const user = await requireAuth();
  if (user.role !== "SUPER_ADMIN") {
    throw new Error("Forbidden: Super Admin access required");
  }
  return user;
}

export class PlanRequiredError extends Error {
  status = 403;
  constructor(plan: PlanKey) {
    super(`This chapter does not have the ${plan} plan.`);
    this.name = "PlanRequiredError";
  }
}

export async function requirePlan(chapterId: string, plan: PlanKey) {
  const session = await requireAuth();
  if (session.role === "SUPER_ADMIN") return session;
  if (!await userCanAccessChapter(session.id, session.role, chapterId, session.chapterId)) {
    throw new PlanRequiredError(plan);
  }
  const entitlement = await loadChapterModuleEntitlements(prisma, chapterId);
  if (!entitlement.planKeys.includes(plan)) {
    throw new PlanRequiredError(plan);
  }
  return session;
}
