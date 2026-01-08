"use client";

import { cn } from "@/lib/utils";
import { ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";

interface TableSortHeaderProps {
  label: string;
  sortKey: string;
  currentSortBy: string;
  currentSortOrder: "asc" | "desc";
  onSort: (sortKey: string, sortOrder: "asc" | "desc") => void;
  className?: string;
}

export function TableSortHeader({
  label,
  sortKey,
  currentSortBy,
  currentSortOrder,
  onSort,
  className,
}: TableSortHeaderProps) {
  const isActive = currentSortBy === sortKey;

  const handleClick = () => {
    if (isActive) {
      // Toggle order if already sorting by this column
      onSort(sortKey, currentSortOrder === "asc" ? "desc" : "asc");
    } else {
      // Default to descending for new column (most want highest first)
      onSort(sortKey, "desc");
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        "flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground transition-colors group",
        isActive && "text-foreground",
        className
      )}
    >
      <span>{label}</span>
      {isActive ? (
        currentSortOrder === "asc" ? (
          <ArrowUp className="h-4 w-4" />
        ) : (
          <ArrowDown className="h-4 w-4" />
        )
      ) : (
        <ArrowUpDown className="h-4 w-4 opacity-0 group-hover:opacity-50 transition-opacity" />
      )}
    </button>
  );
}

export default TableSortHeader;
