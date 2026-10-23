"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Download, Loader2, ChevronDown } from "lucide-react";
import { toast } from "sonner";

type ReportType =
  | "PALMS"
  | "SPONSOR"
  | "SLIPS_AUDIT"
  | "CHAPTER_ROSTER"
  | "MEMBER_TRAINING"
  | "VISITOR";

interface FetchButtonProps {
  chapterId: string;
  disabled?: boolean;
  hasCredentials?: boolean;
  onFetchStarted?: (jobId: string) => void;
}

const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  PALMS: "PALMS Report",
  SPONSOR: "Sponsor Report",
  SLIPS_AUDIT: "Slips Audit",
  CHAPTER_ROSTER: "Chapter Roster",
  MEMBER_TRAINING: "Member Training",
  VISITOR: "Visitor Report",
};

export function FetchButton({
  chapterId,
  disabled,
  hasCredentials = true,
  onFetchStarted,
}: FetchButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [selectedTypes, setSelectedTypes] = useState<ReportType[]>([
    "PALMS",
    "SPONSOR",
    "SLIPS_AUDIT",
    "VISITOR",
  ]);

  const toggleReportType = (type: ReportType) => {
    setSelectedTypes((current) =>
      current.includes(type)
        ? current.filter((t) => t !== type)
        : [...current, type]
    );
  };

  const handleFetch = async () => {
    if (selectedTypes.length === 0) {
      toast.error("Please select at least one report type");
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(`/api/chapters/${chapterId}/bni-fetch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportTypes: selectedTypes }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to start fetch");
      }

      // R&T lock: when the server skipped or deferred report types it says so; show that message
      // instead of the generic one so the owner knows what was and was not queued.
      toast.success(
        data.rtLock && typeof data.message === "string"
          ? data.message
          : `Fetch started for ${selectedTypes.join(", ")}`,
      );
      if (data.jobId) onFetchStarted?.(data.jobId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to start fetch");
    } finally {
      setIsLoading(false);
    }
  };

  if (!hasCredentials) {
    return (
      <Button disabled variant="outline">
        <Download className="mr-2 h-4 w-4" />
        Configure credentials first
      </Button>
    );
  }

  return (
    <div className="flex">
      <Button
        onClick={handleFetch}
        disabled={disabled || isLoading || selectedTypes.length === 0}
        className="rounded-r-none"
      >
        {isLoading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Fetching...
          </>
        ) : (
          <>
            <Download className="mr-2 h-4 w-4" />
            Fetch Reports
          </>
        )}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="default"
            className="rounded-l-none border-l px-2"
            disabled={disabled || isLoading}
          >
            <ChevronDown className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {(Object.keys(REPORT_TYPE_LABELS) as ReportType[]).map((type) => (
            <DropdownMenuCheckboxItem
              key={type}
              checked={selectedTypes.includes(type)}
              onCheckedChange={() => toggleReportType(type)}
            >
              {REPORT_TYPE_LABELS[type]}
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator />
          <div className="px-2 py-1.5 text-xs text-muted-foreground">
            {selectedTypes.length} selected
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
