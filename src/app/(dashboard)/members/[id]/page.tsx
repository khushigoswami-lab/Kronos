"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useMember, useUpdateMember, useDeleteMember } from "@/hooks/useMembers";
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
import { MemberForm } from "@/components/forms/MemberForm";
import { formatDate } from "@/lib/utils";
import { ArrowLeft, Edit, Trash2, User, Building2, Loader2, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { MemberEvolutionMini } from "@/components/dashboard/MemberEvolutionMini";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function MemberDetailPage({ params }: PageProps) {
  const { id } = use(params);
  const router = useRouter();
  const { selectedChapterId: chapterId } = useChapterContext();
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  const { data, isLoading, error } = useMember(chapterId ?? null, id);
  const updateMember = useUpdateMember();
  const deleteMember = useDeleteMember();

  const handleUpdateMember = async (formData: {
    firstName: string;
    lastName: string;
    email: string;
    company: string;
    category: string;
    joinDate: string;
    status?: "ACTIVE" | "INACTIVE" | "ON_LEAVE";
  }) => {
    if (!chapterId) return;

    try {
      await updateMember.mutateAsync({ chapterId, id, data: formData });
      setIsEditDialogOpen(false);
      toast.success("Member updated successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update member");
    }
  };

  const handleDeleteMember = async () => {
    if (!chapterId || !data?.data) return;

    const member = data.data;
    if (!confirm(`Are you sure you want to deactivate "${member.firstName} ${member.lastName}"?`)) {
      return;
    }

    try {
      await deleteMember.mutateAsync({ chapterId, id });
      toast.success("Member deactivated successfully");
      router.push("/members");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to deactivate member");
    }
  };

  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case "ACTIVE":
        return "default";
      case "ON_LEAVE":
        return "secondary";
      case "INACTIVE":
        return "outline";
      default:
        return "secondary";
    }
  };

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-yellow-500 mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-gray-500">Please select a chapter to view member details.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" aria-hidden="true" />
      </div>
    );
  }

  if (error || !data?.data) {
    return (
      <div className="text-center py-12">
        <p className="text-red-500 mb-4">Failed to load member</p>
        <Link href="/members">
          <Button variant="outline">Back to Members</Button>
        </Link>
      </div>
    );
  }

  const member = data.data;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-4">
          <Link href="/members">
            <Button variant="ghost" size="sm" className="transition-colors duration-150">
              <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
              Back
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              {member.firstName} {member.lastName}
            </h1>
            <p className="text-gray-500">{member.email}</p>
          </div>
          <Badge variant={getStatusBadgeVariant(member.status)}>
            {member.status.replace("_", " ")}
          </Badge>
        </div>

        <div className="flex gap-2">
          <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" className="transition-colors duration-150">
                <Edit className="h-4 w-4 mr-2" aria-hidden="true" />
                Edit
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Edit Member</DialogTitle>
                <DialogDescription>Update member details.</DialogDescription>
              </DialogHeader>
              <MemberForm
                defaultValues={{
                  firstName: member.firstName,
                  lastName: member.lastName,
                  email: member.email,
                  company: member.company,
                  category: member.category,
                  joinDate: member.joinDate.split("T")[0],
                  status: member.status,
                }}
                onSubmit={handleUpdateMember}
                isLoading={updateMember.isPending}
                submitLabel="Update Member"
                showStatus
              />
            </DialogContent>
          </Dialog>

          {member.status === "ACTIVE" && (
            <Button
              variant="destructive"
              className="transition-colors duration-150"
              onClick={handleDeleteMember}
              disabled={deleteMember.isPending}
            >
              <Trash2 className="h-4 w-4 mr-2" aria-hidden="true" />
              Deactivate
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center gap-4">
            <div className="p-3 bg-blue-100 rounded-lg">
              <User className="h-6 w-6 text-blue-600" aria-hidden="true" />
            </div>
            <div>
              <CardTitle>Member Details</CardTitle>
              <CardDescription>Basic information</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <dl className="space-y-4">
              <div className="flex justify-between">
                <dt className="text-gray-500">Full Name</dt>
                <dd className="font-medium">
                  {member.firstName} {member.lastName}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Email</dt>
                <dd className="font-medium">{member.email}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Category</dt>
                <dd className="font-medium">{member.category}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Join Date</dt>
                <dd className="font-medium">{formatDate(member.joinDate)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Status</dt>
                <dd>
                  <Badge variant={getStatusBadgeVariant(member.status)}>
                    {member.status.replace("_", " ")}
                  </Badge>
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center gap-4">
            <div className="p-3 bg-green-100 rounded-lg">
              <Building2 className="h-6 w-6 text-green-600" aria-hidden="true" />
            </div>
            <div>
              <CardTitle>Company</CardTitle>
              <CardDescription>Business information</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <dl className="space-y-4">
              <div className="flex justify-between">
                <dt className="text-gray-500">Company Name</dt>
                <dd className="font-medium">{member.company}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Category</dt>
                <dd className="font-medium">{member.category}</dd>
              </div>
              {member.bniConnectId && (
                <div className="flex justify-between">
                  <dt className="text-gray-500">BNI Connect ID</dt>
                  <dd className="font-medium">{member.bniConnectId}</dd>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>

        {/* Score Evolution Chart */}
        {member.monthlyScores && member.monthlyScores.length > 0 && (
          <MemberEvolutionMini
            monthlyScores={member.monthlyScores}
            className="lg:col-span-2"
          />
        )}

        {/* Recent Scores Grid */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Score History</CardTitle>
            <CardDescription>Detailed TLR scores by month</CardDescription>
          </CardHeader>
          <CardContent>
            {member.monthlyScores && member.monthlyScores.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
                {[...member.monthlyScores]
                  .sort((a, b) => b.month.localeCompare(a.month))
                  .map((score) => (
                    <div
                      key={score.id}
                      className="text-center p-4 rounded-lg border"
                    >
                      <p className="text-sm text-gray-500">{score.month}</p>
                      <p className="text-2xl font-bold">{score.totalScore}</p>
                      <Badge
                        className="mt-1"
                        variant={
                          score.colorStatus === "GREEN"
                            ? "default"
                            : score.colorStatus === "AMBER"
                            ? "secondary"
                            : "destructive"
                        }
                      >
                        {score.colorStatus}
                      </Badge>
                    </div>
                  ))}
              </div>
            ) : (
              <p className="text-gray-500 text-center py-4">
                No scores recorded yet. Scores will appear after data is imported.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
