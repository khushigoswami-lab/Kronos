"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useProfileSubmissions } from "@/hooks/useMemberProfiles";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, FileText } from "lucide-react";

export default function SubmissionsPage() {
  const { selectedChapter } = useChapterContext();
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const { data, isLoading } = useProfileSubmissions(selectedChapter?.id || null, statusFilter);
  const router = useRouter();

  const submissions = data?.data || [];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Profile Submissions</h1>
        <p className="text-sm text-gray-400 mt-1">Review and approve member profile changes.</p>
      </div>

      {/* Status filter */}
      <div className="flex gap-2">
        {["PENDING", "APPROVED", "REJECTED"].map((status) => (
          <Button
            key={status}
            variant={statusFilter === status ? "default" : "outline"}
            size="sm"
            onClick={() => setStatusFilter(status)}
          >
            {status.charAt(0) + status.slice(1).toLowerCase()}
          </Button>
        ))}
      </div>

      {submissions.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <FileText className="h-12 w-12 text-gray-500 mx-auto mb-4" />
            <p className="text-gray-400">
              No {statusFilter.toLowerCase()} submissions.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {submissions.map((sub) => (
            <Card
              key={sub.id}
              className="cursor-pointer hover:border-gray-600 transition-colors"
              onClick={() => router.push(`/profiles/submissions/${sub.id}`)}
            >
              <CardContent className="py-4 flex items-center justify-between">
                <div>
                  <p className="font-medium text-white">
                    {sub.memberProfile.member.firstName} {sub.memberProfile.member.lastName}
                  </p>
                  <p className="text-sm text-gray-400">{sub.memberProfile.member.company}</p>
                  <p className="text-xs text-gray-500 mt-1">
                    Submitted {new Date(sub.submittedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge
                    variant="secondary"
                    className={
                      sub.status === "PENDING"
                        ? "bg-yellow-900/50 text-yellow-300"
                        : sub.status === "APPROVED"
                        ? "bg-green-900/50 text-green-300"
                        : "bg-red-900/50 text-red-300"
                    }
                  >
                    {sub.status}
                  </Badge>
                  <span className="text-sm text-gray-400">
                    {Object.keys(sub.submittedData as Record<string, unknown>).length} fields
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
