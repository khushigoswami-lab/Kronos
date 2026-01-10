import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

/**
 * Edge-compatible middleware using lightweight auth config.
 * This avoids importing Prisma which fails in Turbopack Edge Runtime.
 */
export default NextAuth(authConfig).auth;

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
