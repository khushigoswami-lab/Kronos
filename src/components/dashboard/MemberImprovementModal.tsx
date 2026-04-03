"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { LiveImprovementDashboard } from "@/components/members/LiveImprovementDashboard";
import { useMember } from "@/hooks/useMembers";
import { useChapterContext } from "@/contexts/ChapterContext";
import { Loader2, AlertCircle } from "lucide-react";

interface MemberImprovementModalProps {
  memberId: string | null;
  memberName: string;
  company: string;
  rank: number;
  open: boolean;
  onClose: () => void;
}

export function MemberImprovementModal({
  memberId,
  memberName,
  company,
  rank,
  open,
  onClose,
}: MemberImprovementModalProps) {
  const { selectedChapterId } = useChapterContext();
  const { data, isLoading, error } = useMember(selectedChapterId, memberId);

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-[600px] lg:max-w-[900px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between">
            <div>
              <div className="text-lg">{memberName}</div>
              <div className="text-sm font-normal text-muted-foreground">
                {company}
              </div>
            </div>
            <Badge variant="outline" className="text-sm">
              Rank #{rank}
            </Badge>
          </DialogTitle>
        </DialogHeader>

        <div className="py-4">
          {isLoading && (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          )}

          {error && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <AlertCircle className="h-12 w-12 text-destructive mb-4" />
              <p className="text-status-error-text font-medium">
                Failed to load member improvement data
              </p>
              <p className="text-sm text-muted-foreground mt-2">
                {error.message}
              </p>
            </div>
          )}

          {!isLoading &&
            !error &&
            data?.data.monthlyScores &&
            data.data.monthlyScores.length > 0 && (
              <LiveImprovementDashboard
                monthlyScore={data.data.monthlyScores[0]}
              />
            )}

          {!isLoading &&
            !error &&
            (!data?.data.monthlyScores ||
              data.data.monthlyScores.length === 0) && (
              <div className="text-center py-12 text-muted-foreground">
                No scores recorded yet. Scores will appear after data is
                imported.
              </div>
            )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default MemberImprovementModal;
