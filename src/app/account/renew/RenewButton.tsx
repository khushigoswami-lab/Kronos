"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function RenewButton({ chapterId }: { chapterId: string }) {
  const router = useRouter();
  const { update } = useSession();
  const [isPending, setIsPending] = useState(false);

  async function handleRenew() {
    setIsPending(true);
    try {
      const response = await fetch(`/api/chapters/${chapterId}/renew`, { method: "POST" });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to renew");
      }
      toast.success("Subscription renewed");
      // Refresh the JWT so its renewalLockoutAt reflects the just-cleared
      // renewalPaymentFailedAt before navigating — otherwise the middleware's
      // lockout check would bounce us right back here with the stale session.
      await update();
      router.push("/traffic-lights");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to renew");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Button onClick={handleRenew} disabled={isPending} className="w-full">
      {isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />}
      Renew now
    </Button>
  );
}
