"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { LiveImprovementDashboard } from "@/components/members/LiveImprovementDashboard";
import type { TrafficLightMember } from "./TrafficLightsTable";

interface MemberImprovementModalProps {
  memberId: string | null;
  memberName: string;
  company: string;
  rank: number;
  score: TrafficLightMember | null;
  periodMonth: string;
  open: boolean;
  onClose: () => void;
}

export function adaptTrafficLightMemberToMonthlyScore(
  row: TrafficLightMember,
  periodMonth: string
) {
  const m = row.metrics;
  return {
    month: periodMonth,
    totalScore: row.totalScore,
    colorStatus: row.colorStatus,
    meetingsInPeriod: row.meetingsInPeriod,

    // 7 raw & score metric fields
    attendanceRate: m.attendance?.rate ?? m.attendance?.rawValue ?? 0,
    attendanceScore: m.attendance?.score ?? 0,

    oneToOnePerWeek: m.oneToOne?.perWeek ?? m.oneToOne?.rawValue ?? 0,
    oneToOneScore: m.oneToOne?.score ?? 0,

    ceuPerWeek: m.ceu?.perWeek ?? m.ceu?.rawValue ?? 0,
    ceuScore: m.ceu?.score ?? 0,

    referralsPerWeek: m.referral?.perWeek ?? m.referral?.rawValue ?? 0,
    referralScore: m.referral?.score ?? 0,

    tyfcbRatio: m.tyfcb?.ratio ?? m.tyfcb?.rawValue ?? 0,
    tyfcbScore: m.tyfcb?.score ?? 0,

    visitorCount: m.visitor?.count ?? m.visitor?.rawValue ?? 0,
    visitorScore: m.visitor?.score ?? 0,

    sponsorCount: m.sponsor?.count ?? m.sponsor?.rawValue ?? 0,
    sponsorScore: m.sponsor?.score ?? 0,

    // TYFCB & chapter financial fields
    tyfcbValue: m.tyfcb?.tyfcbValue,
    membershipFee: m.tyfcb?.membershipFee,
    currency: m.tyfcb?.currency,

    // Nested metric structures (matching TrafficLightMember.metrics)
    attendance: m.attendance,
    oneToOne: m.oneToOne,
    ceu: m.ceu,
    referral: m.referral,
    tyfcb: m.tyfcb,
    visitor: m.visitor,
    sponsor: m.sponsor,
  };
}

export function MemberImprovementModal({
  memberId,
  memberName,
  company,
  rank,
  score,
  periodMonth,
  open,
  onClose,
}: MemberImprovementModalProps) {
  const hasValidScore = Boolean(
    score && memberId && score.memberId === memberId
  );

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
          <DialogDescription className="sr-only">
            Member improvement details for {memberName}
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          {hasValidScore ? (
            <LiveImprovementDashboard
              monthlyScore={adaptTrafficLightMemberToMonthlyScore(
                score!,
                periodMonth
              )}
            />
          ) : (
            <div className="text-center py-12 text-muted-foreground">
              No score available for the selected period.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default MemberImprovementModal;
