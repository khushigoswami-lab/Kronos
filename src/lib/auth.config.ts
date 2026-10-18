import type { NextAuthConfig } from "next-auth";
import { NextResponse } from "next/server";
import Credentials from "next-auth/providers/credentials";
import { planForPath, isPathOff } from "@/lib/plans";
import { hasShowrunnerGrant } from "@/lib/authorization/ppt-generate-access";

const SHOWRUNNER_PRESENTATION_PAGES = ["/assignments", "/roles", "/profile-reviews"];

/**
 * Edge-compatible NextAuth configuration.
 * This config is used by middleware and does NOT include:
 * - Prisma client
 * - bcrypt or other Node.js-only modules
 *
 * The authorize function returns null here; actual authentication
 * happens in the full auth.ts config on the server side.
 */
export const authConfig: NextAuthConfig = {
  trustHost: true,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      // Authorize is handled in the full auth.ts config
      // This empty authorize is required for the provider type
      authorize: () => null,
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      // Add user properties to token on initial sign in.
      // NOTE: this edge-compatible config cannot query Prisma for planKeys
      // (see file header) — the real computation happens in auth.ts's jwt
      // callback at actual sign-in; this just mirrors whatever is already on
      // `user` so the shape stays consistent with the other fields above.
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.chapterId = user.chapterId;
        token.chapterSlug = (user as any).chapterSlug ?? null;
        token.firstName = user.firstName;
        token.lastName = user.lastName;
        token.planKeys = user.planKeys ?? [];
        token.moduleEntitlements = user.moduleEntitlements ?? [];
        token.serviceKeys = user.serviceKeys ?? [];
        token.services = user.services ?? [];
        token.renewalDate = user.renewalDate ?? null;
        token.referenceChapterSlugs = user.referenceChapterSlugs ?? [];
        token.renewalLockoutAt = null;
        token.memberId = user.memberId ?? null;
        token.designations = user.designations ?? [];
        token.allowedPages = (user as any).allowedPages ?? [];
        if (user.seatLimitExceeded !== undefined) {
          token.seatLimitExceeded = user.seatLimitExceeded;
        }
        if (user.seatWarningActive !== undefined) {
          token.seatWarningActive = user.seatWarningActive;
        }
        if (user.seatWarningDaysLeft !== undefined) {
          token.seatWarningDaysLeft = user.seatWarningDaysLeft;
        }
        if (user.graceLimit !== undefined) {
          token.graceLimit = user.graceLimit;
        }
        if (user.activeMemberCount !== undefined) {
          token.activeMemberCount = user.activeMemberCount;
        }
        if (user.seatCeiling !== undefined) {
          token.seatCeiling = user.seatCeiling;
        }
        if (user.pptSetupCompleted !== undefined) {
          token.pptSetupCompleted = user.pptSetupCompleted;
        }
        const incomingMap = (user as { pagePlanMap?: Record<string, string | null> }).pagePlanMap;
        if (incomingMap) {
          token.pagePlanMap = incomingMap;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token.isActive === false) {
        return { ...session, user: undefined } as unknown as typeof session;
      }
      // Add token properties to session user
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER";
        session.user.chapterId = token.chapterId as string | null;
        session.user.chapterSlug = (token.chapterSlug as string | null) ?? null;
        session.user.firstName = token.firstName as string;
        session.user.lastName = token.lastName as string;
        session.user.planKeys = (token.planKeys as string[]) ?? [];
        session.user.moduleEntitlements = token.moduleEntitlements ?? [];
        session.user.serviceKeys = token.serviceKeys ?? [];
        session.user.services = token.services ?? [];
        session.user.renewalDate = token.renewalDate ?? null;
        session.user.referenceChapterSlugs = token.referenceChapterSlugs ?? [];
        session.user.pagePlanMap =
          (token.pagePlanMap as Record<string, string | null> | undefined) ?? undefined;
        session.user.renewalLockoutAt = null;
        session.user.pptSetupCompleted = token.pptSetupCompleted;
        session.user.memberId = (token.memberId as string | null) ?? null;
        session.user.pptMemberActive = token.pptMemberActive === true;
        session.user.designations = (token.designations as string[]) ?? [];
        session.user.allowedPages = (token.allowedPages as string[]) ?? [];
        session.user.seatLimitExceeded = (token.seatLimitExceeded as boolean) ?? false;
        session.user.seatWarningActive = (token.seatWarningActive as boolean) ?? false;
        session.user.seatWarningDaysLeft = (token.seatWarningDaysLeft as number | null) ?? null;
        session.user.graceLimit = (token.graceLimit as number | null) ?? null;
        session.user.activeMemberCount = (token.activeMemberCount as number | undefined);
        session.user.seatCeiling = (token.seatCeiling as number | null) ?? null;
        session.user.permissionRevision = (token.permissionRevision as string | undefined) ?? "unknown";
      }
      return session;
    },
    authorized({ auth, request }) {
      const isLoggedIn = !!auth?.user;
      const { pathname } = request.nextUrl;

      // Authenticated users hitting the public home or /dashboard go straight to the app.
      // Super Admin selection is validated by the traffic-lights landing page;
      // middleware cannot read the actor-scoped browser selection or chapter status.
      if ((pathname === "/" || pathname === "/dashboard") && isLoggedIn) {
        if (auth?.user?.role === "SUPER_ADMIN") {
          const target = new URL("/traffic-lights", request.nextUrl);
          target.search = request.nextUrl.search;
          return Response.redirect(target, 307);
        }
        const slug = auth?.user?.chapterSlug;
        const ltAllowed = (auth?.user as any)?.allowedPages;
        const defaultPage = (auth?.user?.role === "LT_MEMBER" && Array.isArray(ltAllowed) && ltAllowed.length > 0)
          ? ltAllowed[0]
          : "/traffic-lights";
        const target = slug ? `/${slug}${defaultPage.startsWith("/") ? defaultPage : `/${defaultPage}`}` : defaultPage;
        return Response.redirect(
          new URL(target, request.nextUrl),
          307,
        );
      }

      // Public routes
      const publicRoutes = [
        "/login",
        "/forgot-password",
        "/reset-password",
        "/",
        "/welcome",
        "/pricing",
        "/signup",
        "/onboarding/purchase",
        "/onboarding/payment/return",
        "/demo",
      ];
      // These four legacy global PPT endpoints are permanently bodyless 410
      // handlers. Let only their exact paths reach the route so every method
      // returns Gone consistently; every functional PPT endpoint remains
      // behind middleware and its live route-level authorization.
      const retiredPptRoutes = new Set([
        "/api/ppt",
        "/api/ppt/members",
        "/api/ppt/stats",
        "/api/ppt/seating-arrangement",
      ]);
      if (
        publicRoutes.includes(pathname) ||
        retiredPptRoutes.has(pathname) ||
        pathname.startsWith("/onboarding/payment/") ||
        pathname.startsWith("/meeting") ||
        pathname === "/profile" ||
        pathname.startsWith("/profile/") ||
        pathname.startsWith("/public")
      ) {
        return true;
      }

      // API clients cannot follow a login redirect safely. Keep the established
      // public, auth, internal, and health API boundaries on their existing
      // matcher/callback treatment; private API calls receive a JSON challenge.
      if (!isLoggedIn) {
        const isPrivateApiRequest =
          pathname.startsWith("/api/") &&
          !pathname.startsWith("/api/auth/") &&
          !pathname.startsWith("/api/public/") &&
          !pathname.startsWith("/api/internal/") &&
          !pathname.startsWith("/api/health");
        if (isPrivateApiRequest) {
          return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        return false;
      }

      // Admin routes require SUPER_ADMIN role
      if (pathname.startsWith("/admin")) {
        return auth?.user?.role === "SUPER_ADMIN";
      }

      const parts = pathname.split("/");

      // Redirect bare dashboard routes without chapterSlug to the user's chapter
      const CHAPTER_DASHBOARD_ROUTES = [
        "traffic-lights",
        "evolution",
        "scoring-system",
        "members",
        "attendance",
        "profile-reviews",
        "post-meeting",
        "assignments",
        "roles",
        "seating",
        "slide-manager",
        "slide-rules",
        "president-dashboard",
        "showrunner",
        "ppt-builder",
        "settings",
        "billing",
        "upload",
        "summary",
      ];
      // Let the Super Admin landing page resolve an active chapter instead of
      // redirecting back to the stale session slug at this second intercept.
      const isSuperAdminLanding = pathname === "/traffic-lights" && auth?.user?.role === "SUPER_ADMIN";
      // This identity-only dispatcher must resolve the active chapter before
      // the chapter route applies Off policy and chooses an enabled fallback.
      if (isSuperAdminLanding) return true;
      if (parts.length >= 2 && parts[1] && CHAPTER_DASHBOARD_ROUTES.includes(parts[1])) {
        if (auth?.user?.chapterSlug) {
          const rest = parts.slice(1).join("/");
          return Response.redirect(new URL(`/${auth.user.chapterSlug}/${rest}`, request.nextUrl), 307);
        }
      }

      // Cross-chapter access protection
      // If the route has a chapter slug prefix, ensure it matches the user's chapter
      const RESERVED_PREFIXES = [
        "api",
        "admin",
        "account",
        "onboarding",
        "public",
        "profile",
        "meeting",
        "layouts",
        "login",
        "signup",
        "welcome",
        "forgot-password",
        "reset-password",
        ...CHAPTER_DASHBOARD_ROUTES,
      ];
      if (
        parts.length >= 2 &&
        parts[1] &&
        !RESERVED_PREFIXES.includes(parts[1]) &&
        auth?.user?.role !== "SUPER_ADMIN"
      ) {
        const routeSlug = parts[1];
        if (auth?.user?.chapterSlug && routeSlug !== auth?.user?.chapterSlug) {
           const rest = parts.slice(2).join("/");
           const target = new URL(`/${auth.user.chapterSlug}/${rest}`, request.nextUrl);
           target.search = request.nextUrl.search;
           return Response.redirect(target, 307);
        }
      }

      // Billing is an operator recovery path, independent of purchased modules,
      // setup fulfillment, seat overflow and configurable page-plan mappings.
      // Its server page/API still enforces the current chapter permission.
      const isBillingPath = pathname === "/account/renew" || /^\/[^/]+\/billing(?:\/|$)/.test(pathname);
      if (isBillingPath) return auth?.user?.role === "SUPER_ADMIN" || auth?.user?.role === "CHAPTER_ADMIN";
      if (auth?.user?.role === "LT_MEMBER" &&
        hasShowrunnerGrant(auth.user.allowedPages, auth.user.designations) &&
        (/^\/[^/]+\/settings(?:\/|$)/.test(pathname) || /^\/api\/chapters\/[^/]+\/settings(?:\/|$)/.test(pathname))) {
        if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        return Response.redirect(new URL("/login?error=AccessDenied", request.nextUrl), 307);
      }
      const pagePlanMap = auth?.user?.pagePlanMap as Record<string, import("@/lib/plans").PagePlanValue> | undefined;

      // Seat limit lockout: if active members exceed chapter seatCeiling + 3 grace,
      // redirect users to /account/seat-limit (or allow payment/order APIs).
      const seatLimitExceeded = auth?.user?.seatLimitExceeded;
      const isSeatLimitAllowedPath =
        pathname === "/account/seat-limit" ||
        pathname === "/onboarding/purchase" ||
        pathname.startsWith("/api/public/") ||
        pathname.startsWith("/api/auth/");
      if (
        seatLimitExceeded &&
        auth?.user?.role !== "SUPER_ADMIN" &&
        !isSeatLimitAllowedPath
      ) {
        return Response.redirect(new URL("/account/seat-limit", request.nextUrl), 307);
      }

      const pptSetupCompleted = auth?.user?.pptSetupCompleted;
      const isPptSetupPath =
        pathname === "/onboarding/ppt-setup" ||
        pathname.startsWith("/api/") ||
        /^\/api\/chapters\/[^/]+\/ppt-setup$/.test(pathname) ||
        /^\/api\/chapters\/[^/]+\/ppt-layout-option$/.test(pathname);
      if (
        pptSetupCompleted === false &&
        auth?.user?.planKeys?.includes("ppt") &&
        planForPath(pathname, pagePlanMap) === "ppt" &&
        auth?.user?.role !== "SUPER_ADMIN" &&
        !isPptSetupPath
      ) {
        return Response.redirect(new URL("/onboarding/ppt-setup", request.nextUrl), 307);
      }

      const isReferenceChapter = (auth?.user?.moduleEntitlements?.some(module => module.provenance === "REFERENCE" && module.state === "ACTIVE") ?? false)
        || (auth?.user?.role === "SUPER_ADMIN" && (auth.user.referenceChapterSlugs?.includes(parts[1]) ?? false));

      // Super Admin can kill a page for every chapter view (except test/demo chapter).
      const modulePagePlanMap = isReferenceChapter && pagePlanMap
        ? Object.fromEntries(Object.entries(pagePlanMap).filter(([, value]) => value !== "off"))
        : pagePlanMap;
      const allowedPages = auth?.user?.allowedPages;
      function availablePageResponse() {
        const role = auth?.user?.role;
        const operator = role === "SUPER_ADMIN" || role === "CHAPTER_ADMIN";
        const candidates = role === "LT_MEMBER" && allowedPages?.length ? allowedPages : ["/members", ...(operator ? ["/billing"] : [])];
        for (const page of candidates) {
          const billing = operator && page === "/billing";
          const plan = planForPath(page, modulePagePlanMap);
          if (!billing && ((!isReferenceChapter && isPathOff(page, pagePlanMap)) || (plan && role !== "SUPER_ADMIN" && !auth?.user?.planKeys?.includes(plan)))) continue;
          // Super Admin chapter navigation follows the resolved URL, never a
          // possibly retired JWT selection. Other actors remain session-bound.
          const chapterSlug = role === "SUPER_ADMIN"
            ? (!RESERVED_PREFIXES.includes(parts[1]) ? parts[1] : null)
            : auth?.user?.chapterSlug;
          const target = page === "/layouts" ? page : chapterSlug ? `/${chapterSlug}${page}` : page;
          if (target !== pathname) return Response.redirect(new URL(target, request.nextUrl));
        }
        if (role === "SUPER_ADMIN") return Response.redirect(new URL("/admin/plan-management", request.nextUrl));
        return NextResponse.json({ error: "No permitted page is available for the current module entitlements" }, { status: 403 });
      }
      if (!isReferenceChapter && isPathOff(pathname, pagePlanMap)) {
        return availablePageResponse();
      }

      // Plan-gated routes require an active subscription to the owning plan.
      // Redirect target is "/members" (not the public landing at "/" — that
      // route serves marketing content; authenticated "/" redirects to
      // "/traffic-lights", which is itself plan-gated, so it's unsafe to use
      // as a fallback here).
      const requiredPlan = planForPath(pathname, modulePagePlanMap);
      if (
        requiredPlan &&
        auth?.user?.role !== "SUPER_ADMIN" &&
        !auth?.user?.planKeys?.includes(requiredPlan)
      ) {
        return availablePageResponse();
      }

      // LT_MEMBER granular page permission gating
      if (
        auth?.user?.role === "LT_MEMBER" &&
        Array.isArray(allowedPages) &&
        allowedPages.length > 0
      ) {
        let pagePath = pathname;
        if (auth?.user?.chapterSlug && pathname.startsWith(`/${auth.user.chapterSlug}`)) {
          pagePath = pathname.slice(`/${auth.user.chapterSlug}`.length) || "/";
        }
        if (!pagePath.startsWith("/")) pagePath = `/${pagePath}`;

        const isChapterPage = CHAPTER_DASHBOARD_ROUTES.some(
          (route) => pagePath === `/${route}` || pagePath.startsWith(`/${route}/`)
        );

        if (isChapterPage) {
          const isShowrunner = hasShowrunnerGrant(allowedPages, auth?.user?.designations);
          const isShowrunnerAllowed =
            isShowrunner &&
            SHOWRUNNER_PRESENTATION_PAGES.some(
              (p) => pagePath === p || pagePath.startsWith(`${p}/`)
            );
          const hasAccess =
            isShowrunnerAllowed ||
            allowedPages.some(
              (p) => pagePath === p || pagePath.startsWith(`${p}/`)
            );
          if (!hasAccess) {
            return availablePageResponse();
          }
        }
      }

      return true;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 24 * 60 * 60, // 24 hours
  },
};
