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
      <Card className="w-full max-w-md shadow-lg border-border/80">
        <CardHeader className="text-center space-y-3 pb-2">
          {/* Chapter & BNI Branding row */}
          <div className="flex items-center justify-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/chapter-logo.png"
              alt="Chapter Logo"
              className="h-9 w-auto object-contain bg-white rounded-md p-1 shadow-2xs border border-border/40"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary shrink-0">
              <Lock className="h-5 w-5" />
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/bni-logo.png"
              alt="BNI Logo"
              className="h-7 w-auto object-contain bg-white/95 dark:bg-white rounded px-1 py-0.5 shadow-2xs border border-border/40"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          </div>

          <div>
            <CardTitle className="text-xl sm:text-2xl font-bold tracking-tight">Protected Scoreboard</CardTitle>
            <CardDescription className="text-sm mt-1">
              Enter the access PIN to view the official traffic lights report for <strong className="text-foreground">{chapterName}</strong>.
            </CardDescription>
          </div>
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
