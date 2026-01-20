"use client";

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
  green: "#4caf50",
  amber: "#ff9800",
  red: "#f44336",
  grey: "#9e9e9e",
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

interface TrafficLightsTableProps {
  members: TrafficLightMember[];
  sortBy: string;
  sortOrder: "asc" | "desc";
  onSort: (sortBy: string, sortOrder: "asc" | "desc") => void;
  onRowClick?: (memberId: string) => void;
  isLoading?: boolean;
}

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
      {/* Mobile scroll hint */}
      <div className="lg:hidden px-4 py-2 text-xs text-muted-foreground text-center bg-muted/30 border-b">
        ← Swipe to view all metrics →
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
              <TableHead className="w-[80px] text-center">
                <TableSortHeader
                  label="TYFCB"
                  sortKey="tyfcb"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                  className="justify-center"
                />
              </TableHead>
              <TableHead className="w-[80px] text-center">
                <TableSortHeader
                  label="Visitors"
                  sortKey="visitor"
                  currentSortBy={sortBy}
                  currentSortOrder={sortOrder}
                  onSort={onSort}
                  className="justify-center"
                />
              </TableHead>
              <TableHead className="w-[80px] text-center">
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
                    <div className="h-5 bg-gray-200 rounded w-8 mx-auto" />
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <div className="h-4 bg-gray-200 rounded w-32" />
                      <div className="h-3 bg-gray-100 rounded w-24" />
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="h-6 bg-gray-200 rounded w-10 mx-auto" />
                  </TableCell>
                  {Array.from({ length: 7 }).map((_, i) => (
                    <TableCell key={i} className="text-center">
                      <div className="space-y-1">
                        <div className="h-3 bg-gray-100 rounded w-10 mx-auto" />
                        <div className="h-5 bg-gray-200 rounded w-8 mx-auto" />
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
                <TableRow
                  key={member.memberId}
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
                      <div className="text-xs text-muted-foreground truncate max-w-[160px]">
                        {member.company}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <TooltipProvider delayDuration={300}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="inline-block cursor-help">
                            <ColorBadge
                              score={member.totalScore}
                              color={TOTAL_SCORE_COLORS[member.colorStatus] || "#9e9e9e"}
                              size="md"
                              statusLabel={STATUS_LABELS[member.colorStatus] || "Unknown"}
                            />
                          </div>
                        </TooltipTrigger>
                        <TooltipContent>
                          {(() => {
                            const bandInfo = getTotalScoreBandInfo(member.totalScore);
                            return (
                              <>
                                <p className="font-semibold text-sm mb-1">
                                  Total Score: {bandInfo.bandName} Band
                                </p>
                                <p className="font-medium">
                                  {member.totalScore} / 100
                                </p>
                                <p className="text-xs text-gray-400">
                                  Range: {bandInfo.bandRange} points
                                </p>
                                {bandInfo.pointsToNext && (
                                  <p className="text-xs text-green-400 mt-1.5 flex items-center gap-1">
                                    <span>🎯</span>
                                    <span>{bandInfo.pointsToNext}</span>
                                  </p>
                                )}
                                {!bandInfo.pointsToNext && member.totalScore >= 70 && (
                                  <p className="text-xs text-green-400 mt-1.5 flex items-center gap-1">
                                    <span>🏆</span>
                                    <span>Top Tier Achieved!</span>
                                  </p>
                                )}
                              </>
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
                    />
                  </TableCell>
                  <TableCell className="text-center">
                    <ScoreCell
                      score={member.metrics.tyfcb.score}
                      maxScore={member.metrics.tyfcb.maxScore}
                      rawValue={member.metrics.tyfcb.ratio}
                      color={member.metrics.tyfcb.color}
                      formatRawValue={formatters.ratio}
                      size="sm"
                      thresholds={DEFAULT_SCORING_RULES.tyfcb.thresholds}
                      metricLabel="TYFCB"
                    />
                  </TableCell>
                  <TableCell className="text-center">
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
                  <TableCell className="text-center">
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
