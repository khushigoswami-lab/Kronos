"use client";

import { memo } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ScoreCell, formatters } from "./ScoreCell";
import { ColorBadge } from "./ColorBadge";
import { TableSortHeader } from "./TableSortHeader";
import { cn } from "@/lib/utils";
import { DEFAULT_SCORING_RULES } from "@/lib/validations/scoring-rules";
import { getTotalScoreBandInfo } from "@/lib/utils/threshold-helpers";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

// Color hex codes for total score
const TOTAL_SCORE_COLORS: Record<string, string> = {
  green: "var(--traffic-green)",
  amber: "var(--traffic-orange)",
  red: "var(--traffic-red)",
  grey: "var(--traffic-grey)",
};

// Accessibility labels for status
const STATUS_LABELS: Record<string, string> = {
  green: "On Track",
  amber: "Needs Attention",
  red: "Critical",
  grey: "No Data",
};

interface MetricData {
  rawValue: number;
  score: number;
  maxScore: number;
  color: string;
}

interface TrafficLightMember {
  rank: number;
  memberId: string;
  memberName: string;
  company: string;
  totalScore: number;
  colorStatus: string;
  // R15 MR-A: actual rolling-window meeting count; null for legacy pre-backfill rows.
  meetingsInPeriod?: number | null;
  metrics: {
    attendance: MetricData & { rate: number };
    oneToOne: MetricData & { perWeek: number };
    ceu: MetricData & { perWeek: number };
    referral: MetricData & { perWeek: number };
    tyfcb: MetricData & { ratio: number; tyfcbValue?: number; membershipFee?: number; currency?: string };
    visitor: MetricData & { count: number };
    sponsor: MetricData & { count: number };
  };
}

interface TrafficLightsTableProps {
  members: TrafficLightMember[];
  sortBy: string;
  sortOrder: "asc" | "desc";
  onSort: (sortBy: string, sortOrder: "asc" | "desc") => void;
  onRowClick?: (memberId: string) => void;
  isLoading?: boolean;
}

// Memoized row component to prevent unnecessary re-renders
const MemberRow = memo(function MemberRow({
  member,
  onRowClick,
}: {
  member: TrafficLightMember;
  onRowClick?: (memberId: string) => void;
}) {
  return (
    <TableRow
      className={cn(
        "hover:bg-muted/30 cursor-pointer transition-colors duration-150 ease-out",
        onRowClick && "cursor-pointer"
      )}
      onClick={() => onRowClick?.(member.memberId)}
      role={onRowClick ? "button" : undefined}
      tabIndex={onRowClick ? 0 : undefined}
      aria-label={onRowClick ? `View details for ${member.memberName}` : undefined}
      onKeyDown={(e) => {
        if (onRowClick && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onRowClick(member.memberId);
        }
      }}
    >
      <TableCell className="text-center font-medium">
        {member.rank}
      </TableCell>
      <TableCell>
        <div>
          <div className="font-medium">{member.memberName}</div>
          {member.company && member.company !== "TBD" && (
            <div className="text-xs text-muted-foreground truncate max-w-[160px]">
              {member.company}
            </div>
          )}
        </div>
      </TableCell>
      <TableCell className="text-center">
        <TooltipProvider delayDuration={300}>
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="inline-block cursor-help">
                <ColorBadge
                  score={member.totalScore}
                  color={TOTAL_SCORE_COLORS[member.colorStatus] || "var(--traffic-grey)"}
                  size="md"
                  statusLabel={STATUS_LABELS[member.colorStatus] || "Unknown"}
                />
              </div>
            </TooltipTrigger>
            <TooltipContent>
              {(() => {
                const bandInfo = getTotalScoreBandInfo(member.totalScore);
                return (
                  <div className="text-xs">
                    <p className="font-semibold mb-1">
                      Total Score: {bandInfo.bandName} Band
                    </p>
                    <p className="text-muted-foreground">
                      Score: {member.totalScore} / 100
                    </p>
                    <p className="text-muted-foreground">
                      Range: {bandInfo.bandRange} points
                    </p>
                    {bandInfo.pointsToNext ? (
                      <p className="text-status-success-text mt-1">
                        🎯 {bandInfo.pointsToNext}
                      </p>
                    ) : (
                      <p className="text-status-success-text mt-1">
                        🏆 Top Tier Achieved!
                      </p>
                    )}
                  </div>
                );
              })()}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </TableCell>
      <TableCell className="text-center">
        <ScoreCell
          score={member.metrics.attendance.score}
          maxScore={member.metrics.attendance.maxScore}
          rawValue={member.metrics.attendance.rate}
          color={member.metrics.attendance.color}
          formatRawValue={formatters.percentage}
          size="sm"
          thresholds={DEFAULT_SCORING_RULES.attendance.thresholds}
          metricLabel="Attendance"
          meetingsInPeriod={member.meetingsInPeriod}
        />
      </TableCell>
      <TableCell className="text-center">
        <ScoreCell
          score={member.metrics.oneToOne.score}
          maxScore={member.metrics.oneToOne.maxScore}
          rawValue={member.metrics.oneToOne.perWeek}
          color={member.metrics.oneToOne.color}
          formatRawValue={formatters.perWeek}
          size="sm"
          thresholds={DEFAULT_SCORING_RULES.one_to_one.thresholds}
          metricLabel="1-2-1s"
          meetingsInPeriod={member.meetingsInPeriod}
        />
      </TableCell>
      <TableCell className="text-center">
        <ScoreCell
          score={member.metrics.ceu.score}
          maxScore={member.metrics.ceu.maxScore}
          rawValue={member.metrics.ceu.perWeek}
          color={member.metrics.ceu.color}
          formatRawValue={formatters.perWeek}
          size="sm"
          thresholds={DEFAULT_SCORING_RULES.ceu.thresholds}
          metricLabel="CEUs"
          meetingsInPeriod={member.meetingsInPeriod}
        />
      </TableCell>
      <TableCell className="text-center">
        <ScoreCell
          score={member.metrics.referral.score}
          maxScore={member.metrics.referral.maxScore}
          rawValue={member.metrics.referral.perWeek}
          color={member.metrics.referral.color}
          formatRawValue={formatters.perWeek}
          size="sm"
          thresholds={DEFAULT_SCORING_RULES.referral.thresholds}
          metricLabel="Referrals"
          meetingsInPeriod={member.meetingsInPeriod}
        />
      </TableCell>
      <TableCell className="text-center hidden md:table-cell">
        <ScoreCell
          score={member.metrics.tyfcb.score}
          maxScore={member.metrics.tyfcb.maxScore}
          rawValue={member.metrics.tyfcb.ratio}
          color={member.metrics.tyfcb.color}
          formatRawValue={formatters.ratio}
          size="sm"
          thresholds={DEFAULT_SCORING_RULES.tyfcb.thresholds}
          metricLabel="TYFCB"
          tyfcbValue={member.metrics.tyfcb.tyfcbValue}
          membershipFee={member.metrics.tyfcb.membershipFee}
          currency={member.metrics.tyfcb.currency}
        />
      </TableCell>
      <TableCell className="text-center hidden md:table-cell">
        <ScoreCell
          score={member.metrics.visitor.score}
          maxScore={member.metrics.visitor.maxScore}
          rawValue={member.metrics.visitor.count}
          color={member.metrics.visitor.color}
          formatRawValue={formatters.count}
          size="sm"
          thresholds={DEFAULT_SCORING_RULES.visitor.thresholds}
          metricLabel="Visitors"
        />
      </TableCell>
      <TableCell className="text-center hidden md:table-cell">
        <ScoreCell
          score={member.metrics.sponsor.score}
          maxScore={member.metrics.sponsor.maxScore}
          rawValue={member.metrics.sponsor.count}
          color={member.metrics.sponsor.color}
          formatRawValue={formatters.count}
          size="sm"
          thresholds={DEFAULT_SCORING_RULES.sponsor.thresholds}
          metricLabel="Sponsors"
        />
      </TableCell>
    </TableRow>
  );
});

export function TrafficLightsTable({
  members,
  sortBy,
  sortOrder,
  onSort,
  onRowClick,
  isLoading = false,
}: TrafficLightsTableProps) {
  return (
    <div className="rounded-md border overflow-hidden">
      {/* Mobile scroll hint — shown below md where columns are hidden */}
      <div className="md:hidden px-4 py-2 text-xs text-muted-foreground text-center bg-muted/30 border-b">
        TYFCB, Visitors, Sponsors hidden on mobile — rotate or use desktop
      </div>
      <div className="overflow-x-auto touch-pan-x">
        <Table>
          <TableHeader className="sticky top-0 bg-background z-10">
            <TableRow className="bg-muted/50">
              <TableHead className="w-[60px] text-center">
                <TableSortHeader
                  label="Rank"
                  sortKey="rank"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                />
              </TableHead>
              <TableHead className="min-w-[180px]">
                <TableSortHeader
                  label="Member"
                  sortKey="memberName"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                />
              </TableHead>
              <TableHead className="w-[80px] text-center">
                <TableSortHeader
                  label="Total"
                  sortKey="totalScore"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                  className="justify-center"
                />
              </TableHead>
              <TableHead className="w-[80px] text-center">
                <TableSortHeader
                  label="Attend"
                  sortKey="attendance"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                  className="justify-center"
                />
              </TableHead>
              <TableHead className="w-[80px] text-center">
                <TableSortHeader
                  label="1-2-1s"
                  sortKey="oneToOne"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                  className="justify-center"
                />
              </TableHead>
              <TableHead className="w-[80px] text-center">
                <TableSortHeader
                  label="CEUs"
                  sortKey="ceu"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                  className="justify-center"
                />
              </TableHead>
              <TableHead className="w-[80px] text-center">
                <TableSortHeader
                  label="Referrals"
                  sortKey="referral"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                  className="justify-center"
                />
              </TableHead>
              <TableHead className="w-[80px] text-center hidden md:table-cell">
                <TableSortHeader
                  label="TYFCB"
                  sortKey="tyfcb"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                  className="justify-center"
                />
              </TableHead>
              <TableHead className="w-[80px] text-center hidden md:table-cell">
                <TableSortHeader
                  label="Visitors"
                  sortKey="visitor"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                  className="justify-center"
                />
              </TableHead>
              <TableHead className="w-[80px] text-center hidden md:table-cell">
                <TableSortHeader
                  label="Sponsors"
                  sortKey="sponsor"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                  className="justify-center"
                />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              // Skeleton rows
              Array.from({ length: 5 }).map((_, index) => (
                <TableRow key={index} className="animate-pulse">
                  <TableCell className="text-center">
                    <div className="h-5 bg-muted rounded w-8 mx-auto" />
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <div className="h-4 bg-muted rounded w-32" />
                      <div className="h-3 bg-muted rounded w-24" />
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="h-6 bg-muted rounded w-10 mx-auto" />
                  </TableCell>
                  {Array.from({ length: 7 }).map((_, i) => (
                    <TableCell key={i} className="text-center">
                      <div className="space-y-1">
                        <div className="h-3 bg-muted rounded w-10 mx-auto" />
                        <div className="h-5 bg-muted rounded w-8 mx-auto" />
                      </div>
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : members.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={10}
                  className="h-24 text-center text-muted-foreground"
                >
                  No members found with score data for this period.
                </TableCell>
              </TableRow>
            ) : (
              members.map((member) => (
                <MemberRow
                  key={member.memberId}
                  member={member}
                  onRowClick={onRowClick}
                />
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export type { TrafficLightMember };
export default TrafficLightsTable;
