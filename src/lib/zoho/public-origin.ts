import type { NextRequest } from "next/server";

/** Public site origin for payment return URLs (HTTPS in production). */
export function resolvePublicAppOrigin(request: NextRequest): string {
  const fromEnv = process.env.NEXTAUTH_URL?.replace(/\/$/, "");
  if (fromEnv) return fromEnv;

  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || "https";
  if (host) return `${proto}://${host}`;

  return request.nextUrl.origin;
}
