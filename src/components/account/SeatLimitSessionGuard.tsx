"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Locks the currently logged-in chapter user out of the product as soon as
 * seat overflow is detected in the session — without requiring logout/login.
 */
export function SeatLimitSessionGuard() {
  const { data: session, status, update } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  // Keep seat flags fresh while browsing (pairs with jwt throttle in auth.ts).
  useEffect(() => {
    if (status !== "authenticated") return;
    if (session?.user?.role === "SUPER_ADMIN") return;
    if (!session?.user?.chapterId) return;

    const id = window.setInterval(() => {
      void update({});
    }, 30_000);

    return () => window.clearInterval(id);
  }, [status, session?.user?.role, session?.user?.chapterId, update]);

  useEffect(() => {
    if (status !== "authenticated") return;
    if (session?.user?.role === "SUPER_ADMIN") return;
    if (!session?.user?.seatLimitExceeded) return;

    const allowed =
      pathname === "/account/seat-limit" ||
      pathname === "/onboarding/purchase" ||
      pathname?.startsWith("/login");

    if (!allowed) {
      router.replace("/account/seat-limit");
      router.refresh();
    }
  }, [
    status,
    session?.user?.role,
    session?.user?.seatLimitExceeded,
    pathname,
    router,
  ]);

  return null;
}
