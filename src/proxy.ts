import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";
import { NextResponse } from "next/server";

/**
 * Edge-compatible proxy using lightweight auth config.
 * This avoids importing Prisma which fails in Turbopack Edge Runtime.
 */
const authProxy = NextAuth(authConfig).auth;

export default function proxy(request: any) {
  // Redirect root path to login
  if (request.nextUrl.pathname === "/") {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // Apply auth proxy for all other routes
  return authProxy(request);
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
    "/((?!api/auth|api/internal|api/health|_next/static|_next/image|favicon.ico|.*\\..*|$).*)",
  ],
};
