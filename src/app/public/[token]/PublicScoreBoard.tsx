"use client";

import { useState } from "react";
import Link from "next/link";
import { Search, ChevronRight, Trophy, TrendingUp, TrendingDown, Minus, Info } from "lucide-react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

interface MemberScore {
  rank: number;
  memberId: string;
  name: string;
  totalScore: number;
  colorStatus: string;
  previousScore: number | null;
}

const STATUS_CONFIG: Record<string, { bg: string; ring: string; text: string; label: string }> = {
  GREEN: { bg: "bg-traffic-green", ring: "ring-traffic-green/30", text: "text-traffic-green", label: "Green" },
  AMBER: { bg: "bg-traffic-orange", ring: "ring-traffic-orange/30", text: "text-traffic-orange", label: "Amber" },
  RED: { bg: "bg-traffic-red", ring: "ring-traffic-red/30", text: "text-traffic-red", label: "Red" },
  GREY: { bg: "bg-traffic-grey", ring: "ring-traffic-grey/30", text: "text-traffic-grey", label: "Grey" },
};

function formatMonth(month: string): string {
  const [year, m] = month.split("-");
  const date = new Date(Number(year), Number(m) - 1);
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function formatMonthShort(month: string): string {
  const [year, m] = month.split("-");
  const date = new Date(Number(year), Number(m) - 1);
  const short = date.toLocaleDateString("en-US", { month: "short" });
  return `${short} '${year.slice(2)}`;
}

function TrendIndicator({ current, previous }: { current: number; previous: number | null }) {
  if (previous === null) return null;

  const diff = current - previous;

  if (diff > 0) {
    return (
      <span className="flex items-center gap-0.5 text-[10px] font-medium text-traffic-green">
        <TrendingUp className="w-3 h-3" />
        +{diff}
      </span>
    );
  }
  if (diff < 0) {
    return (
      <span className="flex items-center gap-0.5 text-[10px] font-medium text-traffic-red">
        <TrendingDown className="w-3 h-3" />
        {diff}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-0.5 text-[10px] font-medium text-muted-foreground">
      <Minus className="w-3 h-3" />
      0
    </span>
  );
}

function ScoreCircle({ score, colorStatus }: { score: number; colorStatus: string }) {
  const config = STATUS_CONFIG[colorStatus] ?? STATUS_CONFIG.GREY;
  const circumference = 2 * Math.PI * 18;
  const filled = (score / 100) * circumference;

  return (
    <div className="relative w-12 h-12 shrink-0">
      <svg className="w-12 h-12 -rotate-90" viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="3" className="text-border" />
        <circle
          cx="20" cy="20" r="18" fill="none" strokeWidth="3"
          strokeDasharray={`${filled} ${circumference}`}
          strokeLinecap="round"
          className={config.text}
          stroke="currentColor"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-foreground">
        {score}
      </span>
    </div>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="flex items-center justify-center w-7 h-7 rounded-full bg-rank-gold text-white shadow-sm">
        <Trophy className="w-3.5 h-3.5" />
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="flex items-center justify-center w-7 h-7 rounded-full bg-rank-silver text-white text-xs font-bold shadow-sm">
        {rank}
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="flex items-center justify-center w-7 h-7 rounded-full bg-rank-bronze text-white text-xs font-bold shadow-sm">
        {rank}
      </span>
    );
  }
  return (
    <span className="flex items-center justify-center w-7 h-7 text-muted-foreground text-xs font-semibold">
      {rank}
    </span>
  );
}

export function PublicScoreBoard({
  chapterName,
  month,
  earliestMonth,
  members,
  token,
}: {
  chapterName: string;
  month: string;
  earliestMonth: string;
  members: MemberScore[];
  token: string;
}) {
  const [search, setSearch] = useState("");

  const filtered = search
    ? members.filter((m) => m.name.toLowerCase().includes(search.toLowerCase()))
    : members;

  const summary = {
    green: members.filter((m) => m.colorStatus === "GREEN").length,
    amber: members.filter((m) => m.colorStatus === "AMBER").length,
    red: members.filter((m) => m.colorStatus === "RED").length,
    grey: members.filter((m) => m.colorStatus === "GREY").length,
  };

  return (
    <div className="flex flex-col min-h-screen">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-card/95 backdrop-blur-md border-b border-border">
        <div className="px-4 pt-5 pb-3 sm:px-6 lg:px-8">
          <div className="flex items-baseline justify-between">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
                {chapterName}
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                {earliestMonth !== month
                  ? `${formatMonthShort(earliestMonth)} \u2013 ${formatMonthShort(month)}`
                  : formatMonth(month)}
              </p>
            </div>
            <div className="flex items-center gap-2.5 text-xs">
              <span className="text-muted-foreground font-medium">{members.length}</span>
              <span className="text-border">|</span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-traffic-green" />
                <span className="text-muted-foreground">{summary.green}</span>
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-traffic-orange" />
                <span className="text-muted-foreground">{summary.amber}</span>
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-traffic-red" />
                <span className="text-muted-foreground">{summary.red}</span>
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-traffic-grey" />
                <span className="text-muted-foreground">{summary.grey}</span>
              </span>
              <ThemeToggle />
            </div>
          </div>

          {/* Search */}
          <div className="relative mt-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Find your name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-muted border border-border text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/50 focus:border-primary/50 transition-all"
            />
          </div>

          <p className="flex items-start gap-1.5 mt-2 text-[11px] text-muted-foreground leading-tight">
            <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
            Scores include projected attendance for the upcoming meeting. Actual scores may vary based on attendance.
          </p>
        </div>
      </div>

      {/* Member List */}
      <div className="flex-1 px-4 py-3 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
        {filtered.map((member, i) => {
          const config = STATUS_CONFIG[member.colorStatus] ?? STATUS_CONFIG.GREY;
          return (
            <Link
              key={member.memberId}
              href={`/public/${token}/${member.memberId}`}
              className="group flex items-center gap-3 p-3 lg:p-4 rounded-xl transition-all duration-200 active:scale-[0.98] bg-card hover:bg-accent border border-border hover:shadow-md"
              style={{ animationDelay: `${i * 20}ms` }}
            >
              <RankBadge rank={member.rank} />
              <ScoreCircle score={member.totalScore} colorStatus={member.colorStatus} />
              <TrendIndicator current={member.totalScore} previous={member.previousScore} />
              <div className="flex-1 min-w-0">
                <p className="text-sm lg:text-base font-medium text-foreground truncate">
                  {member.name}
                </p>
                <p className={`text-xs ${config.text}`}>
                  {config.label}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors shrink-0" />
            </Link>
          );
        })}

        {filtered.length === 0 && (
          <div className="py-16 text-center col-span-full">
            <p className="text-muted-foreground text-sm">No members found</p>
          </div>
        )}
        </div>
      </div>

      {/* Footer */}
      <div className="px-4 py-6 flex flex-col items-center gap-2">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Powered by</p>
        <a href="https://technodoc.in" target="_blank" rel="noopener noreferrer">
          <img
            src="/images/TechnoDoc-Logo.png"
            alt="TechnoDoc Solutions"
            className="h-16 bg-white rounded-lg p-1 opacity-70 hover:opacity-100 transition-opacity"
          />
        </a>
      </div>
    </div>
  );
}
