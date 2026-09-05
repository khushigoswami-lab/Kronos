"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useChapter, useUpdateChapter, useDeleteChapter } from "@/hooks/useChapters";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ChapterForm } from "@/components/forms/ChapterForm";
import { formatDate, formatCurrency } from "@/lib/utils";
import { ArrowLeft, Edit, Trash2, Users, Building2, Loader2, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { ChapterScoringRulesForm } from "@/components/forms/ChapterScoringRulesForm";
import { BniAutomationSection } from "@/components/bni-automation";
import {
  isSelectableMeetingDay,
  type SelectableMeetingDay,
} from "@/lib/validations/chapter";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function ChapterDetailPage({ params }: PageProps) {
  const { id } = use(params);
  const router = useRouter();
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  const { data, isLoading, error } = useChapter(id);
  const updateChapter = useUpdateChapter();
  const deleteChapter = useDeleteChapter();

  const handleUpdateChapter = async (formData: {
    name: string;
    membershipFee: number;
    currency: "USD" | "INR" | "GBP" | "EUR" | "AUD" | "CAD";
    timezone: string;
    meetingDay: SelectableMeetingDay;
  }) => {
    try {
      await updateChapter.mutateAsync({ id, data: formData });
      setIsEditDialogOpen(false);
      toast.success("Chapter updated successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update chapter");
    }
  };

  const handleDeleteChapter = async () => {
    if (!data?.data) return;

    if (!confirm(`Are you sure you want to deactivate "${data.data.name}"?`)) {
      return;
    }

    try {
      await deleteChapter.mutateAsync(id);
      toast.success("Chapter deactivated successfully");
      router.push("/admin/chapters");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to deactivate chapter");
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !data?.data) {
    return (
      <div className="text-center py-12">
        <p className="text-destructive mb-4">Failed to load chapter</p>
        <Link href="/admin/chapters">
          <Button variant="outline">Back to Chapters</Button>
        </Link>
      </div>
    );
  }

  const chapter = data.data;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <Link href="/admin/chapters">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-foreground">{chapter.name}</h1>
            <p className="text-muted-foreground">{chapter.slug}</p>
          </div>
          <Badge variant={chapter.status === "ACTIVE" ? "default" : "secondary"}>
            {chapter.status}
          </Badge>
        </div>

        <div className="flex gap-2">
          <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="outline">
                <Edit className="h-4 w-4 mr-2" />
                Edit
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Edit Chapter</DialogTitle>
                <DialogDescription>
                  Update chapter details.
                </DialogDescription>
              </DialogHeader>
              <ChapterForm
                defaultValues={{
                  name: chapter.name,
                  membershipFee: Number(chapter.membershipFee),
                  currency: chapter.currency as "USD" | "INR" | "GBP" | "EUR" | "AUD" | "CAD",
                  timezone: chapter.timezone,
                  meetingDay: isSelectableMeetingDay(chapter.meetingDay)
                    ? chapter.meetingDay
                    : undefined,
                }}
                onSubmit={handleUpdateChapter}
                isLoading={updateChapter.isPending}
                submitLabel="Update Chapter"
              />
            </DialogContent>
          </Dialog>

          {chapter.status === "ACTIVE" && (
            <Link href={`/${chapter.slug}/slide-manager`}>
              <Button variant="outline">
                <SlidersHorizontal className="h-4 w-4 mr-2" />
                Slide Manager
              </Button>
            </Link>
          )}

          {chapter.status === "ACTIVE" && (
            <Button
              variant="destructive"
              onClick={handleDeleteChapter}
              disabled={deleteChapter.isPending}
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Deactivate
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center gap-4">
            <div className="p-3 bg-status-info rounded-lg">
              <Building2 className="h-6 w-6 text-status-info-text" />
            </div>
            <div>
              <CardDescription>Members</CardDescription>
              <CardTitle className="text-3xl">{chapter._count.members}</CardTitle>
            </div>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center gap-4">
            <div className="p-3 bg-status-success rounded-lg">
              <Users className="h-6 w-6 text-status-success-text" />
            </div>
            <div>
              <CardDescription>Admins</CardDescription>
              <CardTitle className="text-3xl">{chapter._count.users}</CardTitle>
            </div>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Membership Fee</CardDescription>
            <CardTitle className="text-3xl">
              {formatCurrency(Number(chapter.membershipFee), chapter.currency)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        <Card>
          <CardHeader>
            <CardTitle>Chapter Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-4">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Meeting Day</dt>
                <dd className="font-medium capitalize">{chapter.meetingDay?.toLowerCase() || "Wednesday"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Timezone</dt>
                <dd className="font-medium">{chapter.timezone}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Currency</dt>
                <dd className="font-medium">{chapter.currency}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Created</dt>
                <dd className="font-medium">{formatDate(chapter.createdAt)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Updated</dt>
                <dd className="font-medium">{formatDate(chapter.updatedAt)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Chapter Admins</CardTitle>
            <CardDescription>Users with access to this chapter</CardDescription>
          </CardHeader>
          <CardContent>
            {chapter.users && chapter.users.length > 0 ? (
              <ul className="space-y-3">
                {chapter.users.map((user) => (
                  <li key={user.id} className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">
                        {user.firstName} {user.lastName}
                      </p>
                      <p className="text-sm text-muted-foreground">{user.email}</p>
                    </div>
                    <Badge variant={user.status === "ACTIVE" ? "default" : "secondary"}>
                      {user.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">No admins assigned to this chapter</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* BNI Automation Section */}
      <div className="mt-6">
        <BniAutomationSection chapterId={id} userRole="SUPER_ADMIN" />
      </div>

      {/* Scoring Rules Section */}
      <div className="mt-6">
        <ChapterScoringRulesForm chapterId={id} chapterName={chapter.name} />
      </div>
    </div>
  );
}
