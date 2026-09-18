"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  Search,
  ChevronRight,
  ChevronDown,
  Trophy,
  TrendingUp,
  TrendingDown,
  Minus,
  Info,
  X,
  ArrowUpDown,
} from "lucide-react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

interface MemberScore {
  rank: number;
  memberId: string;
  name: string;
  totalScore: number;
  colorStatus: string;
  previousScore: number | null;
}

const STATUS_CONFIG: Record<
  string,
  { label: string; badgeBg: string; text: string; dot: string }
> = {
  GREEN: {
    label: "Green",
    badgeBg:
      "bg-emerald-50 text-emerald-700 border-emerald-200/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/40",
    dot: "bg-emerald-500",
    text: "text-emerald-600 dark:text-emerald-400",
  },
  AMBER: {
    label: "Amber",
    badgeBg:
      "bg-amber-50 text-amber-700 border-amber-200/60 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/40",
    dot: "bg-amber-500",
    text: "text-amber-600 dark:text-amber-400",
  },
  RED: {
    label: "Red",
    badgeBg:
      "bg-rose-50 text-rose-700 border-rose-200/60 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/40",
    dot: "bg-rose-500",
    text: "text-rose-600 dark:text-rose-400",
  },
  GREY: {
    label: "Gray",
    badgeBg:
      "bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-slate-900/60 dark:text-slate-300 dark:border-slate-800",
    dot: "bg-slate-400",
    text: "text-slate-500 dark:text-slate-400",
  },
  GRAY: {
    label: "Gray",
    badgeBg:
      "bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-slate-900/60 dark:text-slate-300 dark:border-slate-800",
    dot: "bg-slate-400",
    text: "text-slate-500 dark:text-slate-400",
  },
};

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <div
        title="Rank 1"
        className="flex items-center justify-center w-7 h-7 rounded-lg bg-amber-500 text-white shadow-2xs font-bold text-xs ring-2 ring-amber-500/20 shrink-0"
      >
        <Trophy className="w-3.5 h-3.5" strokeWidth={2.5} />
      </div>
    );
  }
  if (rank === 2) {
    return (
      <div
        title="Rank 2"
        className="flex items-center justify-center w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs shadow-2xs ring-1 ring-slate-300 dark:ring-slate-600 shrink-0"
      >
        2
      </div>
    );
  }
  if (rank === 3) {
    return (
      <div
        title="Rank 3"
        className="flex items-center justify-center w-7 h-7 rounded-lg bg-amber-700/80 text-white font-bold text-xs shadow-2xs ring-1 ring-amber-700/30 shrink-0"
      >
        3
      </div>
    );
  }
  return (
    <div className="flex items-center justify-center w-7 h-7 rounded-lg bg-muted text-muted-foreground font-semibold text-xs tabular-nums shrink-0">
      {rank}
    </div>
  );
}

export function PublicScoreBoard({
  chapterName,
  periodLabel,
  members,
  token,
  isProjected = false,
  selectedPeriod,
  periodControls,
}: {
  chapterName: string;
  periodLabel: string;
  members: MemberScore[];
  token: string;
  isProjected?: boolean;
  selectedPeriod?: string;
  periodControls?: React.ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"RANK" | "SCORE" | "CHANGE">("RANK");
  const isMemberGrey = (status?: string | null) => {
    const s = status?.toUpperCase() || "";
    return s === "GREY" || s === "GRAY" || !["GREEN", "AMBER", "RED"].includes(s);
  };

  const filteredAndSorted = useMemo(() => {
    let result = members;

    // Search filter
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter((m) => m.name.toLowerCase().includes(q));
    }

    // Status filter
    if (statusFilter !== "ALL") {
      if (statusFilter === "GREY" || statusFilter === "GRAY") {
        result = result.filter((m) => isMemberGrey(m.colorStatus));
      } else {
        result = result.filter((m) => m.colorStatus?.toUpperCase() === statusFilter);
      }
    }

    // Sorting
    result = [...result].sort((a, b) => {
      if (sortBy === "RANK") {
        return a.rank - b.rank;
      }
      if (sortBy === "SCORE") {
        return b.totalScore - a.totalScore;
      }
      if (sortBy === "CHANGE") {
        const aChange = a.previousScore !== null ? a.totalScore - a.previousScore : 0;
        const bChange = b.previousScore !== null ? b.totalScore - b.previousScore : 0;
        return bChange - aChange; // Highest positive change first
      }
      return 0;
    });

    return result;
  }, [members, search, statusFilter, sortBy]);

  const summary = {
    all: members.length,
    green: members.filter((m) => m.colorStatus?.toUpperCase() === "GREEN").length,
    amber: members.filter((m) => m.colorStatus?.toUpperCase() === "AMBER").length,
    red: members.filter((m) => m.colorStatus?.toUpperCase() === "RED").length,
    grey: members.filter((m) => isMemberGrey(m.colorStatus)).length,
  };

  return (
    <div className="flex flex-col min-h-full">
      {/* Compact Cohesive Dashboard Header Toolbar */}
      <header className="bg-card border border-border/80 rounded-2xl shadow-xs p-3.5 sm:p-5 mb-4 sm:mb-5 transition-all">
        {/* Top Row: Brand, Status, Period Range & Theme Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 sm:pb-4 border-b border-border/60">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {chapterName}
            </h1>

            {isProjected ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted text-muted-foreground border border-border text-[11px] font-semibold uppercase tracking-wider shadow-2xs">
                <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/60 animate-pulse" />
                Projected Forecast
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/40 text-[11px] font-semibold uppercase tracking-wider shadow-2xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live
              </span>
            )}

            {/* Integrated Period Controls or Date Label */}
            {periodControls ? (
              <div className="shrink-0">{periodControls}</div>
            ) : (
              <span className="text-xs font-medium text-muted-foreground bg-muted/60 px-2.5 py-1 rounded-md border border-border/60">
                {periodLabel}
              </span>
            )}
          </div>

          <div className="flex items-center justify-end">
            <ThemeToggle />
          </div>
        </div>

        {/* Toolbar Row: Search, Segmented Status Filter & Sort Dropdown */}
        <div className="pt-3 sm:pt-3.5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 sm:gap-3">
          {/* Compact Search Field */}
          <div className="relative flex-1 min-w-[180px] max-w-full md:max-w-xs lg:max-w-sm">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground/70 pointer-events-none" />
            <input
              type="text"
              placeholder="Find a member..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-8.5 sm:h-9 pl-8.5 pr-7 text-xs sm:text-sm bg-background/50 hover:bg-background/80 focus:bg-card rounded-lg border border-border/80 placeholder:text-muted-foreground/60 text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/60 transition-all shadow-2xs"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted-foreground/60 hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Controls Cluster: Status Segmented Control & Sort Dropdown */}
          <div
            className="flex flex-wrap sm:flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0 hide-scrollbar"
            style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
          >
            {/* Polished Status Segmented Control */}
            <div
              role="group"
              aria-label="Filter members by status"
              className="inline-flex items-center p-0.5 sm:p-1 bg-muted/70 rounded-lg border border-border/60 shrink-0"
            >
              {[
                { id: "ALL", label: "All", count: summary.all, dot: null },
                { id: "GREEN", label: "Green", count: summary.green, dot: "bg-emerald-500" },
                { id: "AMBER", label: "Amber", count: summary.amber, dot: "bg-amber-500" },
                { id: "RED", label: "Red", count: summary.red, dot: "bg-rose-500" },
                { id: "GREY", label: "Gray", count: summary.grey, dot: "bg-slate-400" },
              ].map((filter) => {
                const isActive = statusFilter === filter.id;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => setStatusFilter(filter.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 sm:py-1.5 rounded-md text-xs font-medium transition-all duration-150 cursor-pointer ${
                      isActive
                        ? "bg-card text-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground hover:bg-card/40"
                    }`}
                  >
                    {filter.dot && <span className={`w-1.5 h-1.5 rounded-full ${filter.dot} shrink-0`} />}
                    <span>{filter.label}</span>
                    <span
                      className={`text-[10px] tabular-nums ${
                        isActive ? "text-muted-foreground font-medium" : "text-muted-foreground/70"
                      }`}
                    >
                      ({filter.count})
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Polished Sort Dropdown */}
            <div className="relative shrink-0">
              <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground/70">
                <ArrowUpDown className="w-3.5 h-3.5" />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "RANK" | "SCORE" | "CHANGE")}
                aria-label="Sort members"
                className="appearance-none h-8.5 sm:h-9 pl-8 pr-7 rounded-lg bg-card border border-border/80 text-xs font-medium text-foreground hover:bg-muted/30 focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary/60 transition-all shadow-2xs cursor-pointer"
              >
                <option value="RANK">Sort by Rank</option>
                <option value="SCORE">Sort by Score</option>
                <option value="CHANGE">Sort by Change</option>
              </select>
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground/70">
                <ChevronDown className="w-3 h-3" />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Member Cards Responsive Grid: Full width up to 5-Col on 2XL, 4-Col XL, 3-Col LG */}
      <main className="flex-1 w-full">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3">
          {filteredAndSorted.map((member, i) => {
            const config = STATUS_CONFIG[member.colorStatus] ?? STATUS_CONFIG.GREY;
            const diff = member.previousScore !== null ? member.totalScore - member.previousScore : 0;
            const changeColor =
              diff > 0
                ? "text-emerald-600 dark:text-emerald-400"
                : diff < 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-muted-foreground";
            const ChangeIcon = diff > 0 ? TrendingUp : diff < 0 ? TrendingDown : Minus;

            const podiumClass =
              member.rank === 1
                ? "border-amber-400/50 dark:border-amber-500/40 bg-gradient-to-r from-amber-500/[0.04] via-card to-card hover:border-amber-400/80 shadow-xs"
                : member.rank === 2
                ? "border-slate-300/80 dark:border-slate-700 bg-gradient-to-r from-slate-200/[0.2] via-card to-card hover:border-slate-400 shadow-xs"
                : member.rank === 3
                ? "border-amber-700/25 dark:border-amber-800/30 bg-gradient-to-r from-amber-700/[0.03] via-card to-card hover:border-amber-600/50 shadow-xs"
                : "border-border/80 bg-card hover:border-border-strong hover:border-primary/40 shadow-xs";

            return (
              <Link
                key={member.memberId}
                href={`/public/${token}/${member.memberId}${
                  selectedPeriod ? `?period=${encodeURIComponent(selectedPeriod)}` : ""
                }`}
                prefetch={false}
                className={`group relative flex items-center p-3 sm:p-3.5 rounded-xl border transition-all duration-150 ease-out hover:shadow-md hover:-translate-y-0.5 active:scale-[0.99] ${podiumClass}`}
                style={{ animationDelay: `${Math.min(i * 12, 300)}ms` }}
              >
                {/* Rank Badge */}
                <div className="shrink-0 mr-3">
                  <RankBadge rank={member.rank} />
                </div>

                {/* Primary Info: Member Name & Status */}
                <div className="flex-1 min-w-0 mr-3">
                  <h3 className="text-sm font-semibold text-foreground truncate group-hover:text-primary transition-colors leading-snug">
                    {member.name}
                  </h3>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${config.badgeBg}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
                      {config.label}
                    </span>
                  </div>
                </div>

                {/* Score & Change Section */}
                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="flex flex-col items-end">
                    <span className="text-xl sm:text-2xl font-black tabular-nums tracking-tight text-foreground leading-none">
                      {member.totalScore}
                    </span>

                    {member.previousScore !== null && (
                      <div className="flex items-center gap-1.5 mt-1">
                        <span
                          className={`inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums leading-none ${changeColor}`}
                        >
                          <ChangeIcon className="w-2.5 h-2.5" strokeWidth={3} />
                          {diff > 0 ? `+${diff}` : diff}
                        </span>
                        <span className="text-muted-foreground/30 text-[9px]">•</span>
                        <span className="text-[10px] font-medium text-muted-foreground/70 tabular-nums leading-none">
                          Prev {member.previousScore}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Navigation Chevron */}
                  <ChevronRight className="w-4 h-4 text-muted-foreground/40 group-hover:text-foreground group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
              </Link>
            );
          })}

          {filteredAndSorted.length === 0 && (
            <div className="py-16 text-center col-span-full bg-card rounded-2xl border border-border/80 p-8 shadow-xs">
              <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-muted mb-3">
                <Search className="w-5 h-5 text-muted-foreground" />
              </div>
              <p className="text-foreground font-semibold text-base">No members found</p>
              <p className="text-muted-foreground text-xs mt-1">
                Try adjusting your search query or status filter.
              </p>

              {(search || statusFilter !== "ALL") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("ALL");
                  }}
                  className="mt-3.5 inline-flex items-center px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Clear all filters
                </button>
              )}
            </div>
          )}
        </div>

        {/* Informational Context Banner */}
        {isProjected ? (
          <div className="mt-6 flex items-start gap-2.5 p-3 rounded-xl bg-card border border-border/80 text-xs text-muted-foreground shadow-2xs">
            <Info className="w-4 h-4 shrink-0 text-muted-foreground/80 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-foreground">Projected Analysis:</strong> Scores are forecasted at current
              run-rate pace assuming 100% attendance in future meetings. Oldest month in the rolling 6-month
              window has been dropped.
            </p>
          </div>
        ) : (
          <div className="mt-6 flex items-start gap-2.5 p-3 rounded-xl bg-card border border-border/80 text-xs text-muted-foreground shadow-2xs">
            <Info className="w-4 h-4 shrink-0 text-muted-foreground/70 mt-0.5" />
            <p className="leading-relaxed">
              Attendance for the next meeting is assumed as present. If marked absent, your score may
              decrease.
            </p>
          </div>
        )}
      </main>

      {/* Clean Dashboard Footer */}
      <footer className="mt-12 py-6 flex flex-col items-center gap-2 border-t border-border/60">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
          Powered by Technodoc Solutions
        </p>
        <a
          href="https://technodoc.in"
          target="_blank"
          rel="noopener noreferrer"
          className="opacity-70 hover:opacity-100 transition-opacity"
        >
          <img
            src="/images/TechnoDoc-Logo.png"
            alt="Technodoc Solutions"
            className="h-8 bg-white rounded p-1 shadow-2xs"
          />
        </a>
      </footer>
    </div>
  );
}
