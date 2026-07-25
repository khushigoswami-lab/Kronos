"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Building2,
  CheckCircle2,
  Clock,
  ArrowLeft,
  Copy,
  Check,
  FileCheck,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export interface MemberStatusItem {
  id: string;
  name: string;
  company: string;
  category: string;
  isCompleted: boolean;
  status: "COMPLETED" | "REMAINING";
  submissionStatus: "PENDING" | "APPROVED" | "REJECTED" | null;
  lastUpdated: string | null;
}

// Members who completed the form before this date are hidden from the list
// (but still counted in the completed/remaining stats above).
const COMPLETION_VISIBILITY_CUTOFF = new Date("2026-07-08T00:00:00Z");

export function ProfileStatusClient({
  chapterName,
  token,
  members,
}: {
  chapterName: string;
  token: string;
  members: MemberStatusItem[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"ALL" | "REMAINING" | "COMPLETED">("ALL");
  const [copied, setCopied] = useState(false);

  const completedCount = members.filter((m) => m.isCompleted).length;
  const remainingCount = members.filter((m) => !m.isCompleted).length;
  const totalCount = members.length;
  const completionPercentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const filteredMembers = members.filter((m) => {
    const isVisible =
      !m.isCompleted ||
      (m.lastUpdated !== null && new Date(m.lastUpdated) > COMPLETION_VISIBILITY_CUTOFF);
    if (!isVisible) return false;

    const matchesSearch =
      search === "" ||
      m.name.toLowerCase().includes(search.toLowerCase()) ||
      m.company.toLowerCase().includes(search.toLowerCase()) ||
      m.category.toLowerCase().includes(search.toLowerCase());

    if (!matchesSearch) return false;

    if (activeTab === "COMPLETED") return m.isCompleted;
    if (activeTab === "REMAINING") return !m.isCompleted;
    return true;
  });

  const handleCopyLink = () => {
    if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-background">
      {/* Header */}
      <div className="bg-card border-b border-border shadow-sm sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push(`/profile/${token}`)}
                className="gap-1.5 text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Back to Members</span>
              </Button>
            </div>
            <div className="text-center flex-1">
              <h1 className="text-lg sm:text-2xl font-bold text-foreground truncate">
                Profile Form Status
              </h1>
              <p className="text-xs text-muted-foreground font-medium">{chapterName}</p>
            </div>
            <Button variant="outline" size="sm" onClick={handleCopyLink} className="gap-1.5">
              {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              <span className="hidden sm:inline">{copied ? "Copied" : "Share Link"}</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Progress & Stat Cards */}
      <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 pt-6 space-y-4">
        {/* Progress Bar */}
        <div className="bg-card border border-border rounded-xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileCheck className="w-5 h-5 text-primary" />
              <span className="text-sm font-semibold text-foreground">Form Completion Progress</span>
            </div>
            <span className="text-base font-bold text-primary font-mono">{completionPercentage}%</span>
          </div>
          <div className="w-full h-3 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-500 rounded-full"
              style={{ width: `${completionPercentage}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-muted-foreground pt-1">
            <span>{completedCount} Completed</span>
            <span>{remainingCount} Remaining</span>
          </div>
        </div>

        {/* Quick Filter Counters */}
        <div className="grid grid-cols-3 gap-3">
          <button
            onClick={() => setActiveTab("ALL")}
            className={`p-3 sm:p-4 rounded-xl border text-left transition-all ${
              activeTab === "ALL"
                ? "border-primary bg-primary/10 shadow-sm"
                : "border-border bg-card hover:border-primary/40"
            }`}
          >
            <p className="text-xs text-muted-foreground font-medium">Total Members</p>
            <p className="text-xl sm:text-2xl font-bold text-foreground mt-1 font-mono">{totalCount}</p>
          </button>

          <button
            onClick={() => setActiveTab("COMPLETED")}
            className={`p-3 sm:p-4 rounded-xl border text-left transition-all ${
              activeTab === "COMPLETED"
                ? "border-emerald-500 bg-emerald-500/10 shadow-sm"
                : "border-border bg-card hover:border-emerald-500/40"
            }`}
          >
            <p className="text-xs text-emerald-600 font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Completed
            </p>
            <p className="text-xl sm:text-2xl font-bold text-emerald-600 mt-1 font-mono">{completedCount}</p>
          </button>

          <button
            onClick={() => setActiveTab("REMAINING")}
            className={`p-3 sm:p-4 rounded-xl border text-left transition-all ${
              activeTab === "REMAINING"
                ? "border-amber-500 bg-amber-500/10 shadow-sm"
                : "border-border bg-card hover:border-amber-500/40"
            }`}
          >
            <p className="text-xs text-amber-600 font-medium flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Remaining
            </p>
            <p className="text-xl sm:text-2xl font-bold text-amber-600 mt-1 font-mono">{remainingCount}</p>
          </button>
        </div>

        {/* Search */}
        <div className="relative pt-2">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search member by name, company, or category..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-3 rounded-xl bg-card border border-border text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary/50 transition-all shadow-sm"
          />
        </div>
      </div>

      {/* Member Status List */}
      <div className="flex-1 max-w-3xl mx-auto w-full px-4 sm:px-6 py-4 space-y-2.5">
        {filteredMembers.map((member) => (
          <div
            key={member.id}
            className={`flex items-center justify-between gap-3 p-4 rounded-xl border transition-all duration-150 ${
              member.isCompleted
                ? "bg-card border-border/80"
                : "bg-amber-500/[0.02] border-amber-500/30 hover:border-amber-500/60"
            }`}
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div
                className={`flex items-center justify-center w-10 h-10 rounded-full shrink-0 ${
                  member.isCompleted
                    ? "bg-emerald-500/10 text-emerald-600"
                    : "bg-amber-500/10 text-amber-600"
                }`}
              >
                {member.isCompleted ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <Clock className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-foreground truncate">{member.name}</p>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5 truncate">
                  <span className="flex items-center gap-1 truncate">
                    <Building2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{member.company}</span>
                  </span>
                  {member.category && (
                    <>
                      <span>•</span>
                      <span className="truncate">{member.category}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Action / Badge */}
            <div className="flex items-center gap-2 shrink-0">
              {member.isCompleted ? (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 text-xs font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Form Completed</span>
                </div>
              ) : (
                <Button
                  size="sm"
                  onClick={() => router.push(`/profile/${token}/${member.id}`)}
                  className="gap-1 bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs shadow-sm"
                >
                  <span>Fill Form</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          </div>
        ))}

        {filteredMembers.length === 0 && (
          <div className="py-16 text-center bg-card border border-border rounded-xl">
            <AlertCircle className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground text-sm font-medium">No members found</p>
            <p className="text-xs text-muted-foreground/70 mt-1">
              Try adjusting your search query or tab filter.
            </p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-6 flex flex-col items-center gap-2 border-t border-border mt-auto">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
          Powered by
        </p>
        <a href="https://technodoc.in" target="_blank" rel="noopener noreferrer">
          <img
            src="/images/TechnoDoc-Logo.png"
            alt="TechnoDoc Solutions"
            className="h-10 bg-white rounded-lg p-1 opacity-60 hover:opacity-100 transition-opacity"
          />
        </a>
      </div>
    </div>
  );
}
