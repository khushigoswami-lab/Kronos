"use client";

import { useSession } from "next-auth/react";
import { AlertTriangle, ArrowRight } from "lucide-react";
import Link from "next/link";

export function SeatLimitWarningBanner() {
  const { data: session } = useSession();

  if (!session?.user?.seatWarningActive || session?.user?.role === "SUPER_ADMIN") {
    return null;
  }

  const daysLeft = session.user.seatWarningDaysLeft ?? 7;
  const seatCeiling = session.user.seatCeiling ?? 30;
  const graceLimit = session.user.graceLimit ?? seatCeiling + 3;
  const activeMembers = session.user.activeMemberCount ?? graceLimit + 1;
  const chapterId = session.user.chapterId;

  return (
    <div
      role="status"
      className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-amber-700 dark:text-amber-300 shadow-sm"
    >
      <div className="flex items-start sm:items-center gap-3">
        <AlertTriangle className="h-5 w-5 shrink-0 text-amber-500 mt-0.5 sm:mt-0" aria-hidden="true" />
        <p className="text-sm">
          <strong>Chapter Capacity Alert:</strong> Your chapter has{" "}
          <strong>{activeMembers} active members</strong>, exceeding your {seatCeiling}-member plan{" "}
          (+3 grace limit = {graceLimit}).{" "}
          <span className="font-semibold text-foreground">
            {daysLeft} day{daysLeft === 1 ? "" : "s"} left
          </span>{" "}
          before access is locked to the payment screen.
        </p>
      </div>

      <Link
        href={`/onboarding/purchase?chapterId=${chapterId}`}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-amber-700 transition-colors"
      >
        <span>Upgrade Now</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

export default SeatLimitWarningBanner;
