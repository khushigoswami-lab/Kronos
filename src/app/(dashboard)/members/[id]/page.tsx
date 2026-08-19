"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useMember } from "@/hooks/useMembers";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Loader2, AlertCircle } from "lucide-react";
import { LiveImprovementDashboard } from "@/components/members/LiveImprovementDashboard";
import { MemberConnectionsDialog } from "@/components/members/MemberConnectionsDialog";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function MemberDetailPage({ params }: PageProps) {
  const { id } = use(params);
  const { selectedChapterId: chapterId } = useChapterContext();
  const [connectionsOpen, setConnectionsOpen] = useState(false);

  const { data, isLoading, error } = useMember(chapterId ?? null, id);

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
        <AlertCircle className="h-12 w-12 text-status-warning-text mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">Please select a chapter to view member details.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }

  if (error || !data?.data) {
    return (
      <div className="text-center py-12">
        <p className="text-destructive mb-4">Failed to load member</p>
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
        <Link href="/members">
          <Button variant="ghost" size="sm" className="transition-colors duration-150">
            <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
            Back
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            {member.firstName} {member.lastName}
          </h1>
          <p className="text-muted-foreground">{member.email}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setConnectionsOpen(true)}>
            Connections
          </Button>
          <Badge variant={getStatusBadgeVariant(member.status)}>
            {member.status.replace("_", " ")}
          </Badge>
        </div>
      </div>

      {/* Live Improvement Dashboard */}
      {member.monthlyScores && member.monthlyScores.length > 0 ? (
        <LiveImprovementDashboard monthlyScore={member.monthlyScores[0]} />
      ) : (
        <div className="text-center py-12 text-muted-foreground">
          No scores recorded yet. Scores will appear after data is imported.
        </div>
      )}

      <MemberConnectionsDialog
        open={connectionsOpen}
        onClose={() => setConnectionsOpen(false)}
        chapterId={chapterId}
        memberId={member.id}
        memberName={`${member.firstName} ${member.lastName}`}
      />
    </div>
  );
}
