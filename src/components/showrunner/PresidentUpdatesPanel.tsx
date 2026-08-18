"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, CheckCircle2, XCircle, Send, GitPullRequest } from "lucide-react";
import { toast } from "sonner";
import {
  usePresidentUpdates,
  useCreatePresidentUpdate,
  useReviewPresidentUpdate,
  type PresidentUpdateProposal,
  type ProposalStatus,
  type ProposalTargetType,
} from "@/hooks/useShowrunner";

const STATUS_META: Record<ProposalStatus, { label: string; variant: "outline" | "orange" | "green" | "red" }> = {
  PENDING: { label: "Pending approval", variant: "orange" },
  APPROVED: { label: "Approved", variant: "green" },
  REJECTED: { label: "Rejected", variant: "red" },
};

function describeChange(proposal: PresidentUpdateProposal): string {
  const c = proposal.suggestedChanges;
  switch (c.action) {
    case "create":
      return `Create ${proposal.targetType === "PRESIDENT_TODO" ? "to-do" : "meeting script"}: ${c.title ?? ""}`;
    case "update":
      return `Update ${proposal.targetType === "PRESIDENT_TODO" ? "to-do" : "script"}${c.title ? ` → ${c.title}` : ""}`;
    case "complete":
      return "Mark to-do as done";
    case "uncomplete":
      return "Re-open to-do";
  }
}

export function PresidentUpdatesPanel({
  chapterId,
  isPresident,
}: {
  chapterId: string;
  isPresident: boolean;
}) {
  const { data, isLoading, isError } = usePresidentUpdates(chapterId);
  const createProposal = useCreatePresidentUpdate(chapterId);
  const reviewProposal = useReviewPresidentUpdate(chapterId);

  const [targetType, setTargetType] = useState<ProposalTargetType>("PRESIDENT_TODO");
  const [action, setAction] = useState<"create" | "update" | "complete" | "uncomplete">("create");
  const [targetId, setTargetId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [changeTitle, setChangeTitle] = useState("");
  const [changeContent, setChangeContent] = useState("");

  const canManage = data?.canManage ?? false;
  const proposals = data?.data ?? [];
  const pendingCount = proposals.filter((p) => p.status === "PENDING").length;

  const resetForm = () => {
    setTargetType("PRESIDENT_TODO");
    setAction("create");
    setTargetId("");
    setTitle("");
    setDescription("");
    setChangeTitle("");
    setChangeContent("");
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      toast.error("Give the proposal a short title");
      return;
    }
    if (action === "create" && !changeTitle.trim()) {
      toast.error("Describe what should be created (change title)");
      return;
    }
    if (action === "update" && !changeTitle.trim() && !changeContent.trim()) {
      toast.error("Describe the change (title or content)");
      return;
    }
    if (action !== "create" && !targetId.trim()) {
      toast.error("Provide the target ID of the item to change");
      return;
    }
    try {
      await createProposal.mutateAsync({
        targetType,
        targetId: action === "create" ? null : targetId.trim(),
        title: title.trim(),
        description: description.trim() || null,
        suggestedChanges: {
          action,
          ...(changeTitle.trim() && { title: changeTitle.trim() }),
          ...(changeContent.trim() && { content: changeContent.trim() }),
        },
      });
      toast.success("Proposal submitted for President approval");
      resetForm();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to submit proposal");
    }
  };

  const handleReview = async (
    proposal: PresidentUpdateProposal,
    status: "APPROVED" | "REJECTED",
  ) => {
    try {
      await reviewProposal.mutateAsync({ proposalId: proposal.id, status });
      toast.success(status === "APPROVED" ? "Change approved and applied" : "Proposal rejected");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to review proposal");
    }
  };

  const isBusy = createProposal.isPending || reviewProposal.isPending;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">President Data Updates</CardTitle>
            <CardDescription>
              Suggest changes to President-owned data and get them approved.
            </CardDescription>
          </div>
          {pendingCount > 0 && (
            <Badge variant="orange" className="shrink-0">
              {pendingCount} pending
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {canManage && (
          <div className="space-y-2 rounded-md border border-border/60 p-3">
            <div className="grid grid-cols-2 gap-2">
              <Select
                value={targetType}
                onValueChange={(v) => setTargetType(v as ProposalTargetType)}
              >
                <SelectTrigger className="h-9" aria-label="Target">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PRESIDENT_TODO">President to-do</SelectItem>
                  <SelectItem value="MEETING_SCRIPT">Meeting script</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={action}
                onValueChange={(v) =>
                  setAction(v as "create" | "update" | "complete" | "uncomplete")
                }
              >
                <SelectTrigger className="h-9" aria-label="Action">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="create">Create</SelectItem>
                  <SelectItem value="update">Update</SelectItem>
                  <SelectItem value="complete">Complete</SelectItem>
                  <SelectItem value="uncomplete">Re-open</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Proposal title (e.g. Mark agenda prep done)"
              className="h-9"
            />
            {action !== "create" && (
              <Input
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                placeholder="Target ID (from the to-do / script)"
                className="h-9"
              />
            )}
            {action === "create" || action === "update" ? (
              <Input
                value={changeTitle}
                onChange={(e) => setChangeTitle(e.target.value)}
                placeholder={
                  targetType === "MEETING_SCRIPT"
                    ? "New script title"
                    : action === "update"
                      ? "New to-do title"
                      : "To-do title to create"
                }
                className="h-9"
              />
            ) : null}
            {targetType === "MEETING_SCRIPT" && action === "create" && (
              <Textarea
                value={changeContent}
                onChange={(e) => setChangeContent(e.target.value)}
                placeholder="Script content"
                rows={2}
              />
            )}
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Why? (optional)"
              className="h-9"
            />
            <Button onClick={handleSubmit} disabled={isBusy} className="gap-2 w-full">
              {createProposal.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              Submit for approval
            </Button>
          </div>
        )}

        {isLoading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
          </div>
        )}
        {isError && (
          <p className="text-sm text-destructive py-6 text-center" role="alert">
            Could not load proposals. Try refreshing the page.
          </p>
        )}
        {!isLoading && !isError && proposals.length === 0 && (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
            <GitPullRequest className="h-8 w-8 mb-2 opacity-50" aria-hidden="true" />
            <p className="text-sm">
              {canManage
                ? "No proposals yet. Suggest a change to President-owned data above."
                : "No proposals awaiting your review."}
            </p>
          </div>
        )}
        {!isLoading && !isError && proposals.length > 0 && (
          <div className="space-y-1.5">
            {proposals.map((proposal) => {
              const meta = STATUS_META[proposal.status];
              return (
                <div key={proposal.id} className="rounded-md border border-border/60 px-3 py-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium">{proposal.title}</span>
                    <Badge variant={meta.variant} className="text-[10px] px-1.5 py-0 h-4 font-normal">
                      {meta.label}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {describeChange(proposal)}
                  </p>
                  {proposal.description && (
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                      {proposal.description}
                    </p>
                  )}
                  {proposal.status === "PENDING" && isPresident && (
                    <div className="flex items-center gap-2 mt-2">
                      <Button
                        size="sm"
                        variant="default"
                        className="gap-1.5 h-8"
                        onClick={() => handleReview(proposal, "APPROVED")}
                        disabled={isBusy}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 h-8"
                        onClick={() => handleReview(proposal, "REJECTED")}
                        disabled={isBusy}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Reject
                      </Button>
                    </div>
                  )}
                  {proposal.reviewNote && (
                    <p className="text-xs text-muted-foreground mt-1 italic">
                      Review note: {proposal.reviewNote}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
