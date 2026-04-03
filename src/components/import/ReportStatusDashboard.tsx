"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle,
  AlertCircle,
  Clock,
  FileSpreadsheet,
  Users,
  Receipt,
} from "lucide-react";

interface ReportStatusDashboardProps {
  chapterId: string;
}

interface ReportStatus {
  palms: {
    currentMonth: boolean;
    lastImportDate: string | null;
    monthsAvailable: string[];
    monthsNeeded: string[];
    missingForCalculation: string[]; // Need 6 months for current calc
    missingForEvolution: string[]; // Need 18 months for evolution
  };
  sponsor: {
    currentPeriod: boolean;
    lastImportDate: string | null;
  };
  slips: {
    currentWeek: boolean;
    lastImportDate: string | null;
  };
}

async function fetchReportStatus(chapterId: string): Promise<ReportStatus> {
  const response = await fetch(`/api/chapters/${chapterId}/report-status`);
  if (!response.ok) throw new Error("Failed to fetch report status");
  return response.json();
}

export function ReportStatusDashboard({ chapterId }: ReportStatusDashboardProps) {
  const { data: status, isLoading } = useQuery({
    queryKey: ["report-status", chapterId],
    queryFn: () => fetchReportStatus(chapterId),
    staleTime: 60 * 1000, // 1 minute
  });

  if (isLoading) {
    return (
      <div className="grid gap-4 md:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="animate-pulse">
            <CardContent className="py-6">
              <div className="h-20 bg-muted rounded" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (!status) return null;

  const palmsStatus = getPalmsStatus(status.palms);
  const sponsorStatus = getSponsorStatus(status.sponsor);
  const slipsStatus = getSlipsStatus(status.slips);

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {/* PALMS Status */}
      <Card className={`border-l-4 ${palmsStatus.borderColor}`}>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4" />
            PALMS Reports
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 mb-2">
            {palmsStatus.icon}
            <Badge variant={palmsStatus.variant}>{palmsStatus.label}</Badge>
          </div>
          {status.palms.missingForCalculation.length > 0 && (
            <div className="text-xs text-muted-foreground mt-2">
              <span className="font-medium text-status-warning-text">
                Missing for calculations:
              </span>
              <div className="flex flex-wrap gap-1 mt-1">
                {status.palms.missingForCalculation.slice(0, 3).map((m) => (
                  <Badge key={m} variant="outline" className="text-xs">
                    {formatMonth(m)}
                  </Badge>
                ))}
                {status.palms.missingForCalculation.length > 3 && (
                  <Badge variant="outline" className="text-xs">
                    +{status.palms.missingForCalculation.length - 3} more
                  </Badge>
                )}
              </div>
            </div>
          )}
          {status.palms.lastImportDate && (
            <p className="text-xs text-muted-foreground mt-2">
              Last import: {formatDate(status.palms.lastImportDate)}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Sponsor Status */}
      <Card className={`border-l-4 ${sponsorStatus.borderColor}`}>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Users className="h-4 w-4" />
            Sponsor Report
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 mb-2">
            {sponsorStatus.icon}
            <Badge variant={sponsorStatus.variant}>{sponsorStatus.label}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {status.sponsor.currentPeriod
              ? "Current period data available"
              : "Upload sponsor report for this period"}
          </p>
          {status.sponsor.lastImportDate && (
            <p className="text-xs text-muted-foreground mt-1">
              Last import: {formatDate(status.sponsor.lastImportDate)}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Slips Status */}
      <Card className={`border-l-4 ${slipsStatus.borderColor}`}>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Receipt className="h-4 w-4" />
            Slips Audit
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 mb-2">
            {slipsStatus.icon}
            <Badge variant={slipsStatus.variant}>{slipsStatus.label}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {status.slips.currentWeek
              ? "Current week transactions imported"
              : "Upload for current week's transactions"}
          </p>
          {status.slips.lastImportDate && (
            <p className="text-xs text-muted-foreground mt-1">
              Last import: {formatDate(status.slips.lastImportDate)}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function getPalmsStatus(palms: ReportStatus["palms"]) {
  const missingCount = palms.missingForCalculation.length;

  if (missingCount === 0 && palms.currentMonth) {
    return {
      icon: <CheckCircle className="h-4 w-4 text-traffic-green" />,
      label: "Up to date",
      variant: "default" as const,
      borderColor: "border-traffic-green",
    };
  }

  if (missingCount <= 2) {
    return {
      icon: <Clock className="h-4 w-4 text-traffic-orange" />,
      label: `${missingCount} months missing`,
      variant: "secondary" as const,
      borderColor: "border-traffic-orange",
    };
  }

  return {
    icon: <AlertCircle className="h-4 w-4 text-traffic-red" />,
    label: `${missingCount} months missing`,
    variant: "destructive" as const,
    borderColor: "border-traffic-red",
  };
}

function getSponsorStatus(sponsor: ReportStatus["sponsor"]) {
  if (sponsor.currentPeriod) {
    return {
      icon: <CheckCircle className="h-4 w-4 text-traffic-green" />,
      label: "Current",
      variant: "default" as const,
      borderColor: "border-traffic-green",
    };
  }

  return {
    icon: <AlertCircle className="h-4 w-4 text-traffic-orange" />,
    label: "Needs upload",
    variant: "secondary" as const,
    borderColor: "border-traffic-orange",
  };
}

function getSlipsStatus(slips: ReportStatus["slips"]) {
  if (slips.currentWeek) {
    return {
      icon: <CheckCircle className="h-4 w-4 text-traffic-green" />,
      label: "Current week",
      variant: "default" as const,
      borderColor: "border-traffic-green",
    };
  }

  return {
    icon: <Clock className="h-4 w-4 text-traffic-orange" />,
    label: "Pending",
    variant: "secondary" as const,
    borderColor: "border-traffic-orange",
  };
}

function formatMonth(month: string): string {
  const [year, m] = month.split("-");
  const date = new Date(parseInt(year), parseInt(m) - 1);
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
