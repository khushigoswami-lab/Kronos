import { UserRole } from "@prisma/client";
import { DefaultSession, DefaultUser } from "next-auth";
import { DefaultJWT } from "next-auth/jwt";
import type { EntitlementProvenance, ModuleEntitlementState } from "@/lib/billing/module-entitlements";

export type SessionModuleEntitlement = {
  key: string;
  state: ModuleEntitlementState;
  provenance: EntitlementProvenance;
  currentPeriodStart: string;
  currentPeriodEnd: string;
};
export type SessionServiceEntitlement = { id: string; key: string; fulfillmentStatus: string };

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
      moduleEntitlements?: SessionModuleEntitlement[];
      serviceKeys?: string[];
      services?: SessionServiceEntitlement[];
      renewalDate?: string | null;
      referenceChapterSlugs?: string[];
      /** href → plan key | null | "off"; from PlatformSettings when present. */
      pagePlanMap?: Record<string, string | null>;
      renewalLockoutAt: string | null;
      pptSetupCompleted?: boolean;
      memberId?: string | null;
      pptMemberActive?: boolean;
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
    moduleEntitlements?: SessionModuleEntitlement[];
    serviceKeys?: string[];
    services?: SessionServiceEntitlement[];
    renewalDate?: string | null;
    referenceChapterSlugs?: string[];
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
    moduleEntitlements?: SessionModuleEntitlement[];
    serviceKeys?: string[];
    services?: SessionServiceEntitlement[];
    renewalDate?: string | null;
    referenceChapterSlugs?: string[];
    pagePlanMap?: Record<string, string | null>;
    renewalLockoutAt: string | null;
    pptSetupCompleted?: boolean;
    memberId?: string | null;
    pptMemberActive?: boolean;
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
