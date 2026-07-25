"use client";

import { useSession } from "next-auth/react";
import { differenceInCalendarDays } from "date-fns";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";

export function OverdueBanner() {
  const { data: session } = useSession();
  const renewalLockoutAt = session?.user?.renewalLockoutAt;

  if (!renewalLockoutAt) {
    return null;
  }

  const daysLeft = Math.max(
    0,
    differenceInCalendarDays(new Date(renewalLockoutAt), new Date())
  );

  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-md border border-status-warning/20 bg-status-warning/10 px-4 py-3 text-status-warning-text"
    >
      <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
      <p className="text-sm">
        Subscription renewal overdue — {daysLeft} day{daysLeft === 1 ? "" : "s"} left before access
        is locked.{" "}
        <Link href="/account/renew" className="font-medium underline">
          Renew now
        </Link>
      </p>
    </div>
  );
}

export default OverdueBanner;
