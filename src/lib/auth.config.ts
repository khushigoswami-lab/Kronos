import type { NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";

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
      // Add user properties to token on initial sign in
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.chapterId = user.chapterId;
        token.firstName = user.firstName;
        token.lastName = user.lastName;
      }
      return token;
    },
    async session({ session, token }) {
      // Add token properties to session user
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as "SUPER_ADMIN" | "CHAPTER_ADMIN";
        session.user.chapterId = token.chapterId as string | null;
        session.user.firstName = token.firstName as string;
        session.user.lastName = token.lastName as string;
      }
      return session;
    },
    authorized({ auth, request }) {
      const isLoggedIn = !!auth?.user;
      const { pathname } = request.nextUrl;

      // Public routes
      const publicRoutes = [
        "/login",
        "/forgot-password",
        "/reset-password",
        "/",
        "/welcome",
        "/signup",
        "/onboarding/purchase",
      ];
      if (publicRoutes.includes(pathname)) {
        return true;
      }

      // Protected routes require authentication
      if (!isLoggedIn) {
        return false;
      }

      // Admin routes require SUPER_ADMIN role
      if (pathname.startsWith("/admin")) {
        return auth?.user?.role === "SUPER_ADMIN";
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
  trustHost: true,
};
