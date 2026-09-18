"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { Search, ChevronRight, Trophy, TrendingUp, TrendingDown, Minus, Info, X, ArrowUpDown } from "lucide-react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

interface MemberScore {
  rank: number;
  memberId: string;
  name: string;
  totalScore: number;
  colorStatus: string;
  previousScore: number | null;
}

const STATUS_CONFIG: Record<string, { bg: string; ring: string; text: string; label: string; dot: string; badgeBg: string }> = {
  GREEN: { bg: "bg-traffic-green", ring: "ring-traffic-green/30", text: "text-traffic-green", label: "Green", dot: "bg-traffic-green", badgeBg: "bg-traffic-green/10" },
  AMBER: { bg: "bg-traffic-orange", ring: "ring-traffic-orange/30", text: "text-traffic-orange", label: "Amber", dot: "bg-traffic-orange", badgeBg: "bg-traffic-orange/10" },
  RED: { bg: "bg-traffic-red", ring: "ring-traffic-red/30", text: "text-traffic-red", label: "Red", dot: "bg-traffic-red", badgeBg: "bg-traffic-red/10" },
  GREY: { bg: "bg-traffic-grey", ring: "ring-traffic-grey/30", text: "text-traffic-grey", label: "Grey", dot: "bg-traffic-grey", badgeBg: "bg-traffic-grey/10" },
};

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <div className="flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-br from-yellow-300 to-yellow-600 text-white shadow-sm ring-2 ring-yellow-500/20">
        <Trophy className="w-4 h-4" />
      </div>
    );
  }
  if (rank === 2) {
    return (
      <div className="flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-br from-slate-300 to-slate-500 text-white text-sm font-bold shadow-sm ring-2 ring-slate-400/20">
        {rank}
      </div>
    );
  }
  if (rank === 3) {
    return (
      <div className="flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-br from-amber-600 to-amber-800 text-white text-sm font-bold shadow-sm ring-2 ring-amber-700/20">
        {rank}
      </div>
    );
  }
  return (
    <div className="flex items-center justify-center w-8 h-8 rounded-full bg-muted/50 text-muted-foreground text-sm font-bold">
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
}: {
  chapterName: string;
  periodLabel: string;
  members: MemberScore[];
  token: string;
  isProjected?: boolean;
  selectedPeriod?: string;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"RANK" | "SCORE" | "CHANGE">("RANK");

  const filteredAndSorted = useMemo(() => {
    let result = members;
    
    // Search filter
    if (search) {
      result = result.filter((m) => m.name.toLowerCase().includes(search.toLowerCase()));
    }
    
    // Status filter
    if (statusFilter !== "ALL") {
      result = result.filter((m) => m.colorStatus === statusFilter);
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
    green: members.filter((m) => m.colorStatus === "GREEN").length,
    amber: members.filter((m) => m.colorStatus === "AMBER").length,
    red: members.filter((m) => m.colorStatus === "RED").length,
  };

  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground">
      {/* Premium Header */}
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-xl border-b border-border shadow-sm">
        <div className="max-w-7xl mx-auto px-4 pt-6 pb-4 sm:px-6 lg:px-8">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <h1 className="text-3xl font-extrabold tracking-tight">
                  {chapterName}
                </h1>
                {isProjected ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground border border-border/80 text-xs font-semibold uppercase tracking-wider shadow-sm">
                    Projected Forecast
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-semibold uppercase tracking-wider">
                    Live
                  </span>
                )}
              </div>
              <p className="text-sm font-medium text-muted-foreground">{periodLabel}</p>
            </div>
            <ThemeToggle />
          </div>

          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="Find a member..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-muted/50 border border-border text-sm placeholder:text-muted-foreground focus:outline-none focus:bg-background focus:ring-2 focus:ring-primary/50 transition-all"
              />
              {search && (
                <button 
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Sort & Filters Toolbar */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 hide-scrollbar" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
              <div className="flex p-1 bg-muted/50 rounded-xl border border-border shrink-0">
                {[
                  { id: "ALL", label: "All", count: summary.all, dot: null },
                  { id: "GREEN", label: "Green", count: summary.green, dot: "bg-traffic-green" },
                  { id: "AMBER", label: "Amber", count: summary.amber, dot: "bg-traffic-orange" },
                  { id: "RED", label: "Red", count: summary.red, dot: "bg-traffic-red" },
                ].map((filter) => (
                  <button
                    key={filter.id}
                    onClick={() => setStatusFilter(filter.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      statusFilter === filter.id 
                        ? "bg-background shadow-sm text-foreground" 
                        : "text-muted-foreground hover:text-foreground hover:bg-background/50"
                    }`}
                  >
                    {filter.dot && <span className={`w-2 h-2 rounded-full ${filter.dot}`} />}
                    {filter.label} <span className="opacity-60 font-normal">({filter.count})</span>
                  </button>
                ))}
              </div>

              <div className="relative shrink-0">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="appearance-none bg-muted/50 border border-border rounded-xl px-3 py-2.5 pr-8 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all cursor-pointer"
                >
                  <option value="RANK">Sort by Rank</option>
                  <option value="SCORE">Sort by Score</option>
                  <option value="CHANGE">Sort by Change</option>
                </select>
                <ArrowUpDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Member List */}
      <div className="flex-1 max-w-7xl mx-auto w-full px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredAndSorted.map((member, i) => {
            const config = STATUS_CONFIG[member.colorStatus] ?? STATUS_CONFIG.GREY;
            const diff = member.previousScore !== null ? member.totalScore - member.previousScore : 0;
            const changeColor = diff > 0 ? "text-traffic-green" : diff < 0 ? "text-traffic-red" : "text-muted-foreground";
            const ChangeIcon = diff > 0 ? TrendingUp : diff < 0 ? TrendingDown : Minus;
            
            const podiumClass = member.rank === 1 ? 'ring-1 ring-yellow-500/40 bg-gradient-to-br from-yellow-500/10 to-transparent shadow-sm' : 
                                member.rank === 2 ? 'ring-1 ring-slate-400/40 bg-gradient-to-br from-slate-400/10 to-transparent shadow-sm' : 
                                member.rank === 3 ? 'ring-1 ring-amber-700/40 bg-gradient-to-br from-amber-700/10 to-transparent shadow-sm' : 
                                'border border-border bg-card';

            return (
              <Link
                key={member.memberId}
                href={`/public/${token}/${member.memberId}${selectedPeriod ? `?period=${encodeURIComponent(selectedPeriod)}` : ""}`}
                prefetch={false}
                className={`group flex items-center p-4 rounded-2xl transition-all duration-200 hover:shadow-lg active:scale-[0.98] ${podiumClass} hover:border-primary/40 relative overflow-hidden`}
                style={{ animationDelay: `${i * 15}ms` }}
              >
                {/* Rank Badge */}
                <div className="shrink-0 mr-4 z-10">
                  <RankBadge rank={member.rank} />
                </div>

                {/* Primary Info */}
                <div className="flex-1 min-w-0 z-10 mr-4">
                  <h3 className="text-base font-bold text-foreground truncate group-hover:text-primary transition-colors">
                    {member.name}
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${config.badgeBg} ${config.text}`}>
                      {config.label}
                    </span>
                  </div>
                </div>

                {/* Score Section */}
                <div className="flex flex-col items-end shrink-0 z-10">
                  <div className="text-2xl font-black tabular-nums tracking-tight text-foreground leading-none">
                    {member.totalScore}
                  </div>
                  
                  {member.previousScore !== null && (
                    <div className="flex items-center gap-2 mt-1.5">
                      <div className="flex flex-col items-end">
                        <span className="text-[9px] uppercase font-semibold tracking-wider text-muted-foreground/70 leading-none mb-0.5">Change</span>
                        <div className={`flex items-center gap-0.5 ${changeColor}`}>
                          <ChangeIcon className="w-2.5 h-2.5" strokeWidth={3} />
                          <span className="text-[11px] font-bold tabular-nums leading-none">
                            {diff > 0 ? `+${diff}` : diff}
                          </span>
                        </div>
                      </div>
                      
                      <div className="w-px h-6 bg-border mx-0.5"></div>
                      
                      <div className="flex flex-col items-end">
                        <span className="text-[9px] uppercase font-semibold tracking-wider text-muted-foreground/70 leading-none mb-0.5">Prev</span>
                        <span className="text-[11px] font-bold tabular-nums text-muted-foreground leading-none mt-0.5">
                          {member.previousScore}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
                
                {/* Navigation Chevron */}
                <div className="ml-3 shrink-0 z-10">
                  <ChevronRight className="w-5 h-5 text-muted-foreground/50 group-hover:text-foreground transition-colors" />
                </div>
              </Link>
            );
          })}

          {filteredAndSorted.length === 0 && (
            <div className="py-20 text-center col-span-full">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-muted mb-4">
                <Search className="w-6 h-6 text-muted-foreground" />
              </div>
              <p className="text-foreground font-semibold text-lg">No members found</p>
              <p className="text-muted-foreground text-sm mt-1">Try adjusting your search or filters.</p>
              
              {(search || statusFilter !== "ALL") && (
                <button 
                  onClick={() => { setSearch(""); setStatusFilter("ALL"); }}
                  className="mt-4 text-sm text-primary font-medium hover:underline"
                >
                  Clear all filters
                </button>
              )}
            </div>
          )}
        </div>
        
        {isProjected ? (
          <div className="mt-8 flex items-start gap-2 p-3 bg-muted/40 rounded-xl border border-border/60 text-xs text-muted-foreground max-w-2xl mx-auto">
            <Info className="w-4 h-4 shrink-0 text-muted-foreground/80 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Projected Analysis:</strong> Scores are forecasted at current run-rate pace assuming 100% attendance in future meetings. Oldest month in the rolling 6-month window has been dropped.
            </p>
          </div>
        ) : (
          <div className="mt-8 flex items-start gap-2 p-3 bg-muted/30 rounded-xl border border-border/50 text-xs text-muted-foreground max-w-2xl mx-auto">
            <Info className="w-4 h-4 shrink-0 text-muted-foreground/70" />
            <p className="leading-relaxed">
              Attendance for the next meeting is assumed as present. If you are marked absent, your score may decrease.
            </p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="mt-auto px-4 py-8 flex flex-col items-center gap-3 border-t border-border/50 bg-muted/10">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">Powered by Technodoc Solutions</p>
        <a href="https://technodoc.in" target="_blank" rel="noopener noreferrer" className="opacity-60 hover:opacity-100 transition-opacity">
          <img
            src="/images/TechnoDoc-Logo.png"
            alt="Technodoc Solutions"
            className="h-10 bg-white rounded p-1 shadow-sm"
          />
        </a>
      </div>
    </div>
  );
}
