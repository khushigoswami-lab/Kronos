import { UserRole } from "@prisma/client";
import { DefaultSession, DefaultUser } from "next-auth";
import { DefaultJWT } from "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: UserRole;
      chapterId: string | null;
      chapterSlug: string | null;
      firstName: string;
      lastName: string;
      planKeys: string[];
      /** href → plan key | null | "off"; from PlatformSettings when present. */
      pagePlanMap?: Record<string, string | null>;
      renewalLockoutAt: string | null;
      pptSetupCompleted?: boolean;
      memberId?: string | null;
      designations?: string[];
      allowedPages?: string[];
      seatLimitExceeded?: boolean;
      seatWarningActive?: boolean;
      seatWarningDaysLeft?: number | null;
      graceLimit?: number | null;
      activeMemberCount?: number;
      seatCeiling?: number | null;
      permissionRevision: string;
    } & DefaultSession["user"];
  }

  interface User extends DefaultUser {
    id: string;
    role: UserRole;
    chapterId: string | null;
    chapterSlug: string | null;
    firstName: string;
    lastName: string;
    // Optional here: authorize() doesn't compute it — the jwt callback
    // derives it fresh from ChapterModuleSubscription on every sign-in.
    planKeys?: string[];
    renewalLockoutAt?: string | null;
    pptSetupCompleted?: boolean;
    memberId?: string | null;
    designations?: string[];
    allowedPages?: string[];
    seatLimitExceeded?: boolean;
    seatWarningActive?: boolean;
    seatWarningDaysLeft?: number | null;
    graceLimit?: number | null;
    activeMemberCount?: number;
    seatCeiling?: number | null;
    permissionRevision?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT extends DefaultJWT {
    id: string;
    role: UserRole;
    chapterId: string | null;
    chapterSlug: string | null;
    firstName: string;
    lastName: string;
    planKeys: string[];
    pagePlanMap?: Record<string, string | null>;
    renewalLockoutAt: string | null;
    pptSetupCompleted?: boolean;
    memberId?: string | null;
    designations?: string[];
    allowedPages?: string[];
    seatLimitExceeded?: boolean;
    seatWarningActive?: boolean;
    seatWarningDaysLeft?: number | null;
    graceLimit?: number | null;
    activeMemberCount?: number;
    seatCeiling?: number | null;
    permissionRevision?: string;
    isActive?: boolean;
  }
}
