"use client";

import { useSession } from "next-auth/react";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useChapterSettings, useUpdateChapterSettings } from "@/hooks/useChapterSettings";
import {
  resolveProfileReviewApprovalRoles,
  type ProfileReviewApprovalRole,
} from "@/lib/authorization/profile-review-policy";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

const ROLE_OPTIONS: ReadonlyArray<{ role: ProfileReviewApprovalRole; label: string }> = [
  { role: "vp", label: "Vice President" },
  { role: "showrunner", label: "Showrunner" },
];

/** The settings route is authoritative; this card sends the canonical one-key patch only. */
export function ProfileReviewPermissionCard() {
  const { selectedChapterId, isSuperAdmin } = useChapterContext();
  const { data: session } = useSession();
  const { data: settings, isLoading } = useChapterSettings(selectedChapterId);
  const updateSettings = useUpdateChapterSettings();
  const canManage = isSuperAdmin || session?.user?.role === "SUPER_ADMIN" || session?.user?.role === "CHAPTER_ADMIN";
  const approvalRoles = resolveProfileReviewApprovalRoles(settings);

  async function setRole(role: ProfileReviewApprovalRole, enabled: boolean) {
    if (!selectedChapterId || !canManage) return;
    const next = ROLE_OPTIONS
      .map((option) => option.role)
      .filter((candidate) => candidate === role ? enabled : approvalRoles.includes(candidate));
    try {
      await updateSettings.mutateAsync({
        chapterId: selectedChapterId,
        data: { profileReviewApprovalRoles: next },
      });
      toast.success("Profile review authority updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update profile review authority");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="shrink-0 rounded-xl border border-primary/20 bg-primary/10 p-2.5 text-primary">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <CardTitle>Profile review authority</CardTitle>
            <CardDescription>
              Choose which active role holders can approve whole-profile submissions. Administrators always retain this authority.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {ROLE_OPTIONS.map(({ role, label }) => {
          const id = `profile-review-${role}`;
          return (
            <div className="flex items-center gap-3" key={role}>
              <Checkbox
                id={id}
                checked={approvalRoles.includes(role)}
                disabled={!selectedChapterId || !canManage || isLoading || updateSettings.isPending}
                onCheckedChange={(checked) => void setRole(role, checked === true)}
              />
              <Label htmlFor={id} className="cursor-pointer">{label}</Label>
            </div>
          );
        })}
        {updateSettings.isPending && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="h-4 w-4 animate-spin" /> Saving review authority…
          </p>
        )}
      </CardContent>
    </Card>
  );
}
