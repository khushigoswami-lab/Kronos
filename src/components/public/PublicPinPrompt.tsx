"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lock, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface PublicPinPromptProps {
  token: string;
  chapterName: string;
  onUnlock?: () => void;
}

export function PublicPinPrompt({ token, chapterName, onUnlock }: PublicPinPromptProps) {
  const [pin, setPin] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pin.trim()) return;

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/public/${token}/verify-pin`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ pin: pin.trim() }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Incorrect PIN");
      }

      toast.success("Access granted");
      if (onUnlock) {
        onUnlock();
      } else {
        router.refresh();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Incorrect PIN");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-4">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 mb-2">
            <Lock className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-2xl font-bold tracking-tight">Protected Scoreboard</CardTitle>
          <CardDescription className="text-base">
            Enter the PIN to view the traffic lights report for <strong>{chapterName}</strong>.
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit}>
          <CardContent className="pt-4">
            <div className="space-y-4">
              <div className="space-y-2 text-left">
                <Label htmlFor="pin">Access PIN</Label>
                <Input
                  id="pin"
                  type="password"
                  placeholder="Enter PIN"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  disabled={isSubmitting}
                  required
                  autoFocus
                  className="text-center text-lg tracking-widest h-12"
                />
              </div>
            </div>
          </CardContent>
          <CardFooter className="pb-6">
            <Button type="submit" className="w-full h-11" disabled={isSubmitting || !pin.trim()}>
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                "Unlock Scoreboard"
              )}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
