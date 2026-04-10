import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";
import { NextResponse } from "next/server";

/**
 * Edge-compatible middleware using lightweight auth config.
 * This avoids importing Prisma which fails in Turbopack Edge Runtime.
 *
 * NOTE: Using middleware.ts instead of proxy.ts due to Next.js 16 bug on Windows.
 * See: https://github.com/vercel/next.js/issues/85243
 */
const authMiddleware = NextAuth(authConfig).auth;

export default function middleware(request: any) {
  // Redirect root path to login
  if (request.nextUrl.pathname === "/") {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // Apply auth middleware for all other routes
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
     */
    "/((?!api/auth|api/internal|api/health|api/ppt|api/profile|profile|_next/static|_next/image|favicon.ico|.*\\..*|$).*)",
  ],
};
