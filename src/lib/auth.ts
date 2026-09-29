import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import {
  requireNextAuthSecret,
  verifyPassword,
  verifyAutoLoginToken,
} from "@/lib/auth-utils";
import { authConfig } from "./auth.config";
import { PLAN_KEYS, type PlanKey } from "@/lib/plans";
import { getPlatformSettings } from "@/lib/billing-settings";
import { checkChapterSeatLimit } from "@/lib/seat-limit";
import { userCanAccessChapter, healSupportingChapterFromPrimary } from "@/lib/chapter-access";
import { revokeUnpaidAddonModuleSubscriptions } from "@/lib/seed-active-modules";
import { getPagePlanMap, type PagePlanMap } from "@/lib/page-plan-map";

// Fail closed at auth module load — never start with a missing signing secret (except during static page collection/build).
if (
  process.env.NEXT_PHASE !== "phase-production-build" &&
  process.env.npm_lifecycle_event !== "build" &&
  !process.env.CI
) {
  requireNextAuthSecret();
}

class AccountInactiveSignin extends CredentialsSignin {
  code = "account_inactive";
}

async function computeRenewalLockoutAt(chapterId: string): Promise<string | null> {
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { renewalPaymentFailedAt: true },
  });
  if (!chapter?.renewalPaymentFailedAt) return null;
  const settings = await getPlatformSettings();
  const lockoutAt = new Date(chapter.renewalPaymentFailedAt);
  lockoutAt.setDate(lockoutAt.getDate() + settings.gracePeriodDays);
  return lockoutAt.toISOString();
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

            if (user && user.status === "ACTIVE") {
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
                allowedPages: user.allowedPages ?? [],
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

        if (user.status !== "ACTIVE") {
          await prisma.user.update({
            where: { id: user.id },
            data: { status: "ACTIVE", lastLoginAt: new Date() },
          });
        } else {
          await prisma.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date() },
          });
        }

        return {
          id: user.id,
          email: user.email,
          role: user.role,
          chapterId: user.chapterId,
          chapterSlug: user.chapter?.slug ?? null,
          firstName: user.firstName,
          lastName: user.lastName,
          memberId: user.memberId ?? null,
          allowedPages: user.allowedPages ?? [],
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.chapterId = user.chapterId;
        token.firstName = user.firstName;
        token.lastName = user.lastName;
        token.memberId = user.memberId ?? null;
        token.allowedPages = (user as any).allowedPages ?? [];

        // Fetch designations if user is linked to a Member
        if (user.memberId) {
          const designations = await prisma.chapterDesignation.findMany({
            where: { memberId: user.memberId },
            include: { roleDefinition: { select: { slug: true } } },
          });
          token.designations = designations.map((d) => d.roleDefinition.slug);
        } else {
          token.designations = [];
        }

        // SUPER_ADMIN must never be gated out of any plan-based page.
        if (user.role === "SUPER_ADMIN") {
          token.planKeys = [...PLAN_KEYS];
          token.renewalLockoutAt = null;
          token.pptSetupCompleted = true;
          token.seatLimitExceeded = false;
          token.seatWarningActive = false;
          token.seatWarningDaysLeft = null;
          token.graceLimit = null;
          token.activeMemberCount = 0;
          token.seatCeiling = null;
          token.seatStatusCheckedAt = Date.now();
          if (user.chapterId) {
            const chapter = await prisma.chapter.findUnique({
              where: { id: user.chapterId },
              select: { slug: true },
            });
            token.chapterSlug = chapter?.slug ?? null;
          } else {
            const firstChapter = await prisma.chapter.findFirst({
              select: { slug: true },
              orderBy: { createdAt: "asc" },
            });
            token.chapterSlug = firstChapter?.slug ?? null;
          }
        } else if (user.chapterId) {
          // Drop Presentation (and other addons) that were gifted by the old
          // full-catalog seed and never paid for — then load real planKeys.
          await revokeUnpaidAddonModuleSubscriptions(prisma, user.chapterId);
          const activeSubs = await prisma.chapterModuleSubscription.findMany({
            where: { chapterId: user.chapterId, status: "ACTIVE" },
            include: { module: true },
          });
          token.planKeys = activeSubs.map((s) => s.module.key);
          token.renewalLockoutAt = await computeRenewalLockoutAt(user.chapterId);
          const chapter = await prisma.chapter.findUnique({
            where: { id: user.chapterId },
            select: { pptSetupCompletedAt: true, slug: true },
          });
          token.pptSetupCompleted = Boolean(chapter?.pptSetupCompletedAt);
          token.chapterSlug = chapter?.slug ?? null;
          await applySeatStatusToToken(token as Record<string, unknown>, user.chapterId);
        } else {
          token.planKeys = [];
          token.renewalLockoutAt = null;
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
      }

      // Supporting Chapters: client calls update({ chapterId }) to switch active chapter
      const switchChapterId =
        trigger === "update" &&
        session &&
        typeof session === "object" &&
        typeof (session as { chapterId?: unknown }).chapterId === "string"
          ? ((session as { chapterId: string }).chapterId).trim()
          : null;

      if (
        switchChapterId &&
        token.role === "CHAPTER_ADMIN" &&
        token.id &&
        switchChapterId !== token.chapterId
      ) {
        const allowed = await userCanAccessChapter(
          token.id as string,
          token.role as string,
          switchChapterId,
        );
        if (allowed) {
          // Backfill modules/creds/roles if this supporting chapter was linked early
          const homeChapterId = await prisma.user.findUnique({
            where: { id: token.id as string },
            select: { chapterId: true },
          });
          if (homeChapterId?.chapterId) {
            await healSupportingChapterFromPrimary(
              token.id as string,
              homeChapterId.chapterId,
              switchChapterId,
            );
          }

          token.chapterId = switchChapterId;
          await revokeUnpaidAddonModuleSubscriptions(prisma, switchChapterId);
          const activeSubs = await prisma.chapterModuleSubscription.findMany({
            where: { chapterId: switchChapterId, status: "ACTIVE" },
            include: { module: true },
          });
          token.planKeys = activeSubs.map((s) => s.module.key);
          token.renewalLockoutAt = await computeRenewalLockoutAt(switchChapterId);
          const chapter = await prisma.chapter.findUnique({
            where: { id: switchChapterId },
            select: { pptSetupCompletedAt: true, slug: true },
          });
          token.pptSetupCompleted = Boolean(chapter?.pptSetupCompletedAt);
          token.chapterSlug = chapter?.slug ?? null;
          await applySeatStatusToToken(token as Record<string, unknown>, switchChapterId);
          return token;
        }
      }

      if (token.chapterId && token.role !== "SUPER_ADMIN") {
        const chapterId = token.chapterId as string;
        const lastChecked = typeof token.seatStatusCheckedAt === "number" ? token.seatStatusCheckedAt : 0;
        const shouldRefreshSeats =
          trigger === "update" || Date.now() - lastChecked >= SEAT_STATUS_REFRESH_MS;

        if (trigger === "update") {
          // Client-triggered session refresh (e.g. after renew, fetch, or role change)
          await revokeUnpaidAddonModuleSubscriptions(prisma, chapterId);
          const activeSubs = await prisma.chapterModuleSubscription.findMany({
            where: { chapterId, status: "ACTIVE" },
            include: { module: true },
          });
          token.planKeys = activeSubs.map((s) => s.module.key);
          token.renewalLockoutAt = await computeRenewalLockoutAt(chapterId);
          const chapter = await prisma.chapter.findUnique({
            where: { id: chapterId },
            select: { pptSetupCompletedAt: true, slug: true },
          });
          token.pptSetupCompleted = Boolean(chapter?.pptSetupCompletedAt);
          token.chapterSlug = chapter?.slug ?? null;

          if (token.memberId) {
            const designations = await prisma.chapterDesignation.findMany({
              where: { memberId: token.memberId as string },
              include: { roleDefinition: { select: { slug: true } } },
            });
            token.designations = designations.map((d) => d.roleDefinition.slug);
          }

          if (token.id) {
            const refreshedUser = await prisma.user.findUnique({
              where: { id: token.id as string },
              select: { allowedPages: true },
            });
            if (refreshedUser) {
              token.allowedPages = refreshedUser.allowedPages ?? [];
            }
          }
        }

        // Keep seat overflow in sync while the user remains logged in so a
        // post-fetch member surge locks them without requiring logout/login.
        if (shouldRefreshSeats) {
          await applySeatStatusToToken(token as Record<string, unknown>, chapterId);
        }
      }

      // Keep page↔module map on the token so edge middleware can gate routes
      // without Prisma. Refresh on sign-in, session.update(), or when missing.
      const mapUpdate =
        trigger === "update" &&
        session &&
        typeof session === "object" &&
        (session as { pagePlanMap?: unknown }).pagePlanMap;
      if (mapUpdate && typeof mapUpdate === "object") {
        token.pagePlanMap = mapUpdate as PagePlanMap;
      } else if (user || trigger === "update" || !token.pagePlanMap) {
        try {
          token.pagePlanMap = await getPagePlanMap();
        } catch {
          // Keep prior token value / leave unset — planForPath falls back to defaults.
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER";
        session.user.chapterId = token.chapterId as string | null;
        session.user.chapterSlug = token.chapterSlug as string | null;
        session.user.firstName = token.firstName as string;
        session.user.lastName = token.lastName as string;
        session.user.planKeys = (token.planKeys as string[]) ?? [];
        session.user.renewalLockoutAt = (token.renewalLockoutAt as string | null) ?? null;
        session.user.pptSetupCompleted = token.pptSetupCompleted;
        session.user.memberId = (token.memberId as string | null) ?? null;
        session.user.designations = (token.designations as string[]) ?? [];
        session.user.allowedPages = (token.allowedPages as string[]) ?? [];
        session.user.seatLimitExceeded = Boolean(token.seatLimitExceeded);
        session.user.seatWarningActive = Boolean(token.seatWarningActive);
        session.user.seatWarningDaysLeft = (token.seatWarningDaysLeft as number | null) ?? null;
        session.user.graceLimit = (token.graceLimit as number | null) ?? null;
        session.user.activeMemberCount = (token.activeMemberCount as number | undefined);
        session.user.seatCeiling = (token.seatCeiling as number | null) ?? null;
        session.user.pagePlanMap = (token.pagePlanMap as PagePlanMap | undefined) ?? undefined;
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
  if (!session.planKeys?.includes(plan)) {
    throw new PlanRequiredError(plan);
  }
  return session;
}
