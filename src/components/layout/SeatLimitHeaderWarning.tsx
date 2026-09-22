"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, ShieldAlert } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

export function SeatLimitHeaderWarning() {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);

  if (!session?.user?.seatWarningActive || session?.user?.role === "SUPER_ADMIN") {
    return null;
  }

  const daysLeft = session.user.seatWarningDaysLeft;
  const seatCeiling = session.user.seatCeiling ?? 30;
  const graceLimit = session.user.graceLimit ?? seatCeiling + 3;
  const activeMembers = session.user.activeMemberCount ?? seatCeiling + 1;
  const excess = Math.max(0, activeMembers - seatCeiling);
  const chapterId = session.user.chapterId;
  const hasCountdown = typeof daysLeft === "number";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
          className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400 transition-colors hover:bg-amber-500/20 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
          aria-label="Chapter capacity warning"
        >
          <AlertTriangle className="h-3.5 w-3.5 text-amber-500 animate-pulse" />
          <span>
            {hasCountdown
              ? `Capacity Warning • ${daysLeft}d left`
              : `Capacity Warning • ${excess} over`}
          </span>
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        className="w-80 space-y-3 p-4 border-amber-500/30 bg-card shadow-xl"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
      >
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-foreground">Capacity Warning</h4>
            <p className="text-xs text-muted-foreground mt-0.5">
              {hasCountdown
                ? "Your chapter exceeds the plan limit + 3-member grace allowance."
                : "Your chapter has more active members than your purchased member band."}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted/40 p-2.5 text-center text-xs">
          <div>
            <span className="text-muted-foreground block">Plan</span>
            <span className="font-semibold text-foreground">{seatCeiling}</span>
          </div>
          <div className="border-x border-border">
            <span className="text-muted-foreground block">Grace</span>
            <span className="font-semibold text-foreground">{graceLimit}</span>
          </div>
          <div>
            <span className="text-amber-600 dark:text-amber-400 font-medium block">Active</span>
            <span className="font-bold text-amber-600 dark:text-amber-400">{activeMembers}</span>
          </div>
        </div>

        <div className="rounded-md bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-300">
          {hasCountdown ? (
            <p>
              <strong>
                {daysLeft} day{daysLeft === 1 ? "" : "s"} remaining
              </strong>{" "}
              before full dashboard access is locked to the payment screen.
            </p>
          ) : (
            <p>
              Pay for the remaining <strong>{excess}</strong> seat{excess === 1 ? "" : "s"} to match
              your active membership.
            </p>
          )}
        </div>

        <Button asChild size="sm" className="w-full gap-1.5 text-xs font-semibold">
          <Link href={`/onboarding/purchase?chapterId=${chapterId}`}>
            <span>Upgrade &amp; Pay Now</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </PopoverContent>
    </Popover>
  );
}
