"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { MemberReviewDecision } from "@/lib/profile-reviews/member-review-decision";

interface ReviewDecisionDialogProps {
  decision: MemberReviewDecision;
  onAcknowledge: () => void;
}

export function ReviewDecisionDialog({
  decision,
  onAcknowledge,
}: ReviewDecisionDialogProps) {
  const approved = decision.status === "APPROVED";

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onAcknowledge(); }}>
      <DialogContent role="alertdialog" aria-describedby="review-decision-copy">
        <DialogHeader>
          <DialogTitle>
            {approved ? "Your name has been approved" : "Your name has been rejected"}
          </DialogTitle>
          <DialogDescription id="review-decision-copy">
            {approved
              ? "The VP approved the name you submitted. It will now appear on chapter materials."
              : decision.rejectReason
                ? `The VP rejected the name you submitted. Reason: ${decision.rejectReason}`
                : "The VP rejected the name you submitted. Please update it to match the BNI roster and save again."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" onClick={onAcknowledge}>
            Got it
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
