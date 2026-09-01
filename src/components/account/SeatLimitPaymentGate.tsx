"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, LogOut, ShieldAlert, Users, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { SeatLimitStatus } from "@/lib/seat-limit";

interface SeatLimitPaymentGateProps {
  status: SeatLimitStatus;
}

export function SeatLimitPaymentGate({ status }: SeatLimitPaymentGateProps) {
  const router = useRouter();
  const [isNavigating, setIsNavigating] = useState(false);

  const handleUpgradePayment = () => {
    setIsNavigating(true);
    router.push(`/onboarding/purchase?chapterId=${status.chapterId}`);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 sm:p-6">
      <Card className="w-full max-w-lg border-border/80 bg-card shadow-lg">
        <CardHeader className="text-center pb-4">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <CardTitle className="text-2xl font-bold tracking-tight text-foreground">
            Member Limit Exceeded
          </CardTitle>
          <CardDescription className="text-muted-foreground mt-1">
            {status.chapterName} has exceeded its plan capacity and 3-member grace allowance.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Member Band Stats Grid */}
          <div className="grid grid-cols-3 gap-3 rounded-lg border border-border bg-muted/30 p-3 text-center">
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground">Plan Limit</span>
              <p className="text-lg font-semibold text-foreground">
                {status.seatCeiling ?? "—"}
              </p>
            </div>
            <div className="space-y-1 border-x border-border">
              <span className="text-xs text-muted-foreground">Grace Allowed</span>
              <p className="text-lg font-semibold text-foreground">
                {status.graceLimit ?? "—"}
              </p>
            </div>
            <div className="space-y-1">
              <span className="text-xs text-destructive font-medium">Active Count</span>
              <p className="text-lg font-bold text-destructive">
                {status.activeMemberCount}
              </p>
            </div>
          </div>

          {/* Explanation Alert */}
          <div className="flex items-start gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3.5 text-xs sm:text-sm text-muted-foreground">
            <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-foreground">Payment &amp; Upgrade Required</p>
              <p>
                Your account allows up to <strong>{status.seatCeiling} members</strong> with a{" "}
                <strong>3-member grace allowance</strong> (maximum {status.graceLimit} members). 
                Because you currently have <strong>{status.activeMemberCount} active members</strong>, 
                full access is paused until the plan is upgraded.
              </p>
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex flex-col gap-2.5 pt-2">
          <Button
            size="lg"
            className="w-full gap-2 text-base font-semibold"
            disabled={isNavigating}
            onClick={handleUpgradePayment}
          >
            <CreditCard className="h-4 w-4" />
            <span>Upgrade &amp; Pay Now</span>
            <ArrowRight className="h-4 w-4 ml-auto" />
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="w-full text-muted-foreground hover:text-foreground"
            onClick={() => signOut({ callbackUrl: "/login" })}
          >
            <LogOut className="h-4 w-4 mr-2" />
            Sign Out
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
