"use client";

import { useSession } from "next-auth/react";
import { ShieldCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useChapterContext } from "@/contexts/ChapterContext";
import { getProfileOtpPolicy } from "@/lib/profile-otp-policy";
import { useChapterSettings, useUpdateChapterSettings } from "@/hooks/useChapterSettings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Chapter-scoped policy control. The route remains the authorization source. */
export function ProfileOtpCard() {
  const { selectedChapterId, isSuperAdmin } = useChapterContext();
  const { data: session } = useSession();
  const { data: settings, isLoading } = useChapterSettings(selectedChapterId);
  const updateSettings = useUpdateChapterSettings();
  const canManage = isSuperAdmin || session?.user?.role === "CHAPTER_ADMIN";
  const required = getProfileOtpPolicy(settings).required;

  async function setRequired(next: boolean) {
    if (!selectedChapterId || !canManage) return;
    try {
      await updateSettings.mutateAsync({
        chapterId: selectedChapterId,
        data: { requireProfileOtp: next },
      });
      toast.success(next ? "Profile email verification is enabled" : "Profile email verification is disabled");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update profile verification");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <CardTitle>Member profile verification</CardTitle>
            <CardDescription>
              Require a member&apos;s registered email code before profile details, drafts, uploads, and submissions are available.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground" data-testid="profile-otp-policy-state">
          {isLoading ? "Loading verification policy…" : required ? "Verification is required" : "Verification is not required"}
        </p>
        <Button
          type="button"
          variant={required ? "outline" : "default"}
          disabled={!selectedChapterId || !canManage || isLoading || updateSettings.isPending}
          onClick={() => void setRequired(!required)}
        >
          {updateSettings.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {required ? "Turn verification off" : "Require email verification"}
        </Button>
      </CardContent>
    </Card>
  );
}
