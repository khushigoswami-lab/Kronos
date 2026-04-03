"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ColorBadge } from "./ColorBadge";
import { Badge } from "@/components/ui/badge";

// Color hex codes for total score
const TOTAL_SCORE_COLORS: Record<string, string> = {
  green: "var(--traffic-green)",
  yellow: "var(--traffic-yellow)",
  orange: "var(--traffic-orange)",
  red: "var(--traffic-red)",
  grey: "var(--traffic-grey)",
};

interface MetricData {
  rawValue: number;
  score: number;
  maxScore: number;
  color: string;
}

interface MemberDetail {
  memberId: string;
  memberName: string;
  company: string;
  totalScore: number;
  colorStatus: string;
  rank: number;
  metrics: {
    attendance: MetricData & { rate: number };
    oneToOne: MetricData & { perWeek: number };
    ceu: MetricData & { perWeek: number };
    referral: MetricData & { perWeek: number };
    tyfcb: MetricData & { ratio: number };
    visitor: MetricData & { count: number };
    sponsor: MetricData & { count: number };
  };
}

interface MemberDetailModalProps {
  member: MemberDetail | null;
  open: boolean;
  onClose: () => void;
}

const METRIC_LABELS = {
  attendance: { label: "Attendance", format: (v: number) => `${v.toFixed(1)}%` },
  oneToOne: { label: "1-2-1 Meetings", format: (v: number) => `${v.toFixed(2)} per week` },
  ceu: { label: "CEUs", format: (v: number) => `${v.toFixed(2)} per week` },
  referral: { label: "Referrals Given", format: (v: number) => `${v.toFixed(2)} per week` },
  tyfcb: { label: "TYFCB Ratio", format: (v: number) => `${v.toFixed(1)}x` },
  visitor: { label: "Visitors Invited", format: (v: number) => v.toString() },
  sponsor: { label: "Sponsors", format: (v: number) => v.toString() },
};

export function MemberDetailModal({
  member,
  open,
  onClose,
}: MemberDetailModalProps) {
  if (!member) return null;

  const metricKeys = Object.keys(METRIC_LABELS) as Array<keyof typeof METRIC_LABELS>;

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between">
            <div>
              <div className="text-lg">{member.memberName}</div>
              <div className="text-sm font-normal text-muted-foreground">
                {member.company}
              </div>
            </div>
            <Badge variant="outline" className="text-sm">
              Rank #{member.rank}
            </Badge>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Total Score */}
          <div className="flex items-center justify-between p-4 bg-muted/30 rounded-lg">
            <span className="font-medium">Total Score</span>
            <ColorBadge
              score={member.totalScore}
              color={TOTAL_SCORE_COLORS[member.colorStatus] || "var(--traffic-grey)"}
              size="lg"
            />
          </div>

          {/* Score Breakdown */}
          <div className="space-y-3">
            <h4 className="text-sm font-medium text-muted-foreground">
              Score Breakdown
            </h4>
            <div className="space-y-2">
              {metricKeys.map((key) => {
                const metricInfo = METRIC_LABELS[key];
                const metric = member.metrics[key as keyof typeof member.metrics] as MetricData & { rate?: number; perWeek?: number; ratio?: number; count?: number };
                const rawValue = metric.rate ?? metric.perWeek ?? metric.ratio ?? metric.count ?? metric.rawValue;

                return (
                  <div
                    key={key}
                    className="flex items-center justify-between py-2 border-b border-border/50 last:border-0"
                  >
                    <div className="flex-1">
                      <div className="font-medium text-sm">{metricInfo.label}</div>
                      <div className="text-xs text-muted-foreground">
                        {metricInfo.format(rawValue)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {metric.score}/{metric.maxScore}
                      </span>
                      <ColorBadge
                        score={metric.score}
                        color={metric.color}
                        size="sm"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Category Totals */}
          <div className="grid grid-cols-2 gap-4 pt-2">
            <div className="p-3 bg-status-info rounded-lg text-center">
              <div className="text-sm text-status-info-text">Participation</div>
              <div className="text-lg font-bold text-status-info-text">
                {member.metrics.attendance.score +
                  member.metrics.oneToOne.score +
                  member.metrics.ceu.score}
                <span className="text-sm font-normal text-status-info-text">/40</span>
              </div>
            </div>
            <div className="p-3 bg-status-success rounded-lg text-center">
              <div className="text-sm text-status-success-text">Contribution</div>
              <div className="text-lg font-bold text-status-success-text">
                {member.metrics.referral.score +
                  member.metrics.tyfcb.score +
                  member.metrics.visitor.score +
                  member.metrics.sponsor.score}
                <span className="text-sm font-normal text-status-success-text">/60</span>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type { MemberDetail };
export default MemberDetailModal;
