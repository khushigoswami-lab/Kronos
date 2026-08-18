"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, User, ChevronRight, Building2, CalendarCheck } from "lucide-react";

interface Member {
  id: string;
  name: string;
  company: string;
}

export function MeetingMemberSelector({
  chapterName,
  token,
  members,
  meetingDate,
  meetingDateLabel,
}: {
  chapterName: string;
  token: string;
  members: Member[];
  meetingDate: string;
  meetingDateLabel: string;
}) {
  const [search, setSearch] = useState("");
  const router = useRouter();

  const filtered = search
    ? members.filter(
        (m) =>
          m.name.toLowerCase().includes(search.toLowerCase()) ||
          m.company.toLowerCase().includes(search.toLowerCase()),
      )
    : members;

  return (
    <div className="flex flex-col min-h-screen">
      <div className="bg-card border-b border-border shadow-sm">
        <div className="max-w-2xl mx-auto px-4 py-6 sm:px-6">
          <div className="flex items-center justify-between">
            <img
              src="/images/chapter-logo.png"
              alt="Chapter Logo"
              className="h-16 sm:h-20 w-auto object-contain bg-white rounded-lg p-1"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
            <div className="text-center">
              <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
                Pre-Meeting RSVP
              </h1>
              <p className="text-sm text-muted-foreground mt-1">{chapterName}</p>
            </div>
            <img
              src="/images/bni-logo.png"
              alt="BNI"
              className="h-12 sm:h-14 w-auto object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto w-full px-4 sm:px-6 pt-6">
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm">
          <CalendarCheck className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
          <span>
            Meeting on <span className="font-medium">{meetingDateLabel}</span>
          </span>
        </div>

        <div className="relative mt-4">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search by name or company..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-3 rounded-xl bg-card border border-border text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary/50 transition-all shadow-sm"
          />
        </div>
        <p className="text-xs text-muted-foreground mt-2 ml-1">
          Select your name to confirm your attendance
        </p>
      </div>

      <div className="flex-1 max-w-2xl mx-auto w-full px-4 sm:px-6 py-4 space-y-2">
        {filtered.map((member) => (
          <button
            key={member.id}
            type="button"
            onClick={() =>
              router.push(`/meeting/${token}/${member.id}?date=${meetingDate}`)
            }
            className="group w-full flex items-center gap-3.5 p-4 rounded-xl bg-card border border-border hover:border-primary/30 hover:shadow-md transition-all duration-200 text-left active:scale-[0.99]"
          >
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 text-primary shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">
                {member.name}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <Building2 className="w-3 h-3 text-muted-foreground shrink-0" />
                <p className="text-xs text-muted-foreground truncate">{member.company}</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
          </button>
        ))}

        {filtered.length === 0 && (
          <div className="py-16 text-center">
            <User className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground text-sm">No members found</p>
          </div>
        )}
      </div>

      <div className="px-4 py-6 flex flex-col items-center gap-2 border-t border-border">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
          Powered by
        </p>
        <a href="https://technodoc.in" target="_blank" rel="noopener noreferrer">
          <img
            src="/images/TechnoDoc-Logo.png"
            alt="TechnoDoc Solutions"
            className="h-12 bg-white rounded-lg p-1 opacity-60 hover:opacity-100 transition-opacity"
          />
        </a>
      </div>
    </div>
  );
}
