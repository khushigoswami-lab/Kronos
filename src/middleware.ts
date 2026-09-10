import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";
import { NextResponse } from "next/server";
import { isPublicChapterSlugPath } from "@/lib/public-chapter-slugs";

/**
 * Edge-compatible middleware using lightweight auth config.
 * This avoids importing Prisma which fails in Turbopack Edge Runtime.
 *
 * NOTE: Using middleware.ts instead of proxy.ts due to Next.js 16 bug on Windows.
 * See: https://github.com/vercel/next.js/issues/85243
 */
const authMiddleware = NextAuth(authConfig).auth;

// Simple in-memory rate limiter for public routes
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
const RATE_LIMIT = 120;
const RATE_WINDOW = 60 * 1000;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || now > entry.resetTime) {
    rateLimitMap.set(ip, { count: 1, resetTime: now + RATE_WINDOW });
    return true;
  }

  if (entry.count >= RATE_LIMIT) {
    return false;
  }

  entry.count++;
  return true;
}

export default function middleware(request: any) {
  const { pathname } = request.nextUrl;

  // Enforce HTTPS in production when accessed via plain HTTP
  const proto = request.headers.get("x-forwarded-proto");
  if (process.env.NODE_ENV === "production" && proto === "http") {
    const httpsUrl = request.nextUrl.clone();
    httpsUrl.protocol = "https:";
    return NextResponse.redirect(httpsUrl, 301);
  }

  // Handle public routes — no auth, but rate limit + no-index
  if (
    pathname.startsWith("/public") ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/meeting") ||
    pathname.startsWith("/demo") ||
    pathname.startsWith("/api/public") ||
    isPublicChapterSlugPath(pathname)
  ) {
    const ip =
      request.headers.get("cf-connecting-ip") ||
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";

    if (!checkRateLimit(ip)) {
      return new NextResponse("Too Many Requests", {
        status: 429,
        headers: { "Retry-After": "60" },
      });
    }

    const response = NextResponse.next();
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  // Apply auth middleware for all matched routes (including `/`).
  // Unauthenticated `/` is allowed and renders the public landing.
  // Authenticated `/` is redirected to `/traffic-lights` in auth.config.
  return authMiddleware(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api/auth (NextAuth routes)
     * - api/internal (internal worker endpoints)
     * - api/health (healthcheck endpoint)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files
     *
     * Explicit `/` so the public landing is covered (authenticated visitors
     * are redirected to the dashboard).
     */
    "/",
    "/((?!api/auth|api/internal|api/health|api/ppt|api/profile|profile|_next/static|_next/image|favicon.ico|.*\\..*).*)",
  ],
};
